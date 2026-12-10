import type { Metadata } from "next"
import { notFound, redirect } from "next/navigation"
import { prisma } from "@/lib/prisma"
import { RegisterForm } from "../register-form"
import { RoomClient } from "./room-client"
import { parseRoomVideo, ctaAtSecs } from "@/lib/webinar-room"
import { auth } from "@/lib/auth"
import { playfairWebinar, montserratWebinar } from "@/app/fonts"
import { findProject } from "@/lib/investment-projects"

export const dynamic = "force-dynamic"

/**
 * The automatic webinar room. A personal page (the link carries the person's
 * token), so it is kept out of search: the public, indexed pages are the
 * webinar page and its replay.
 */
export const metadata: Metadata = {
  title: "Sala del webinar | Catherine Gomez Realtor",
  robots: { index: false, follow: false },
}

export default async function RoomPage({ params, searchParams }: { params: { slug: string }; searchParams: { w?: string } }) {
  const w = await prisma.webinar.findUnique({
    where: { slug: params.slug },
    select: {
      id: true, slug: true, title: true, startsAt: true, durationMins: true, timezone: true, status: true,
      autoVideoUrl: true, ctaAtMins: true, replayUrl: true, liveQaUrl: true, projectSlug: true, coverImageUrl: true,
    },
  })
  if (!w) notFound()
  // A live Zoom session has no room: its page has the Zoom link.
  if (!w.autoVideoUrl) redirect(`/webinar/${w.slug}`)
  const video = parseRoomVideo(w.autoVideoUrl)

  const token = typeof searchParams.w === "string" ? searchParams.w.slice(0, 64) : ""
  const reg = token
    ? await prisma.webinarRegistration.findUnique({ where: { watchToken: token }, select: { webinarId: true, firstName: true } })
    : null
  const valid = !!reg && reg.webinarId === w.id

  const when = new Intl.DateTimeFormat("es-US", {
    timeZone: w.timezone, weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit", hour12: true,
  }).format(w.startsAt)

  // Catherine (signed in to the CRM) can open the room without a personal link,
  // to check the video and the button before Thursday. No chat, no attendance.
  const preview = !valid && !!video && !!(await auth().catch(() => null))

  if ((!valid && !preview) || !video) {
    return (
      <main className={`${playfairWebinar.variable} ${montserratWebinar.variable} min-h-screen bg-[#FAF7F0] px-4 py-10 [font-family:var(--wb-sans)]`}>
        <div className="mx-auto max-w-md overflow-hidden rounded-3xl border-t-[6px] border-[#135E4B] bg-white shadow-2xl shadow-black/10">
          <div className="bg-black px-6 py-7 text-center text-white">
            <p className="text-xs font-bold uppercase tracking-[0.3em] text-white/85">Sala del webinar</p>
            <h1 className="mt-2 text-2xl font-extrabold leading-tight">{w.title}</h1>
          </div>
          <div className="p-6">
            <div className="mb-5 rounded-2xl bg-[#F3E9DD] px-4 py-4 text-center">
              <p className="font-extrabold first-letter:uppercase">{when}</p>
              <p className="text-sm font-semibold text-[#3D3A35]">hora de Miami · presentación grabada con chat en vivo</p>
            </div>
            {!video ? (
              <p className="text-sm text-slate-700">La sala no está disponible en este momento. Escríbele a Catherine al 305-283-0872.</p>
            ) : (
              <>
                <p className="mb-4 text-[#3D3A35]">Para entrar a la sala, regístrate gratis. Te damos tu enlace personal enseguida y te lo enviamos por correo.</p>
                <RegisterForm slug={w.slug} joinUrlKnown brand auto />
              </>
            )}
          </div>
        </div>
      </main>
    )
  }

  const project = findProject(w.projectSlug)
  const projectName = project?.name.split(" — ")[0] || ""
  const cover = project?.hero || w.coverImageUrl || null
  const learn = [
    `${projectName ? `${projectName}: ` : "El proyecto: "}ubicación, precios por unidad y plan de pagos.`,
    "Los números: renta estimada, gastos y el retorno después de gastos.",
    "Cómo compra un extranjero en Florida: pasaporte, ITIN, financiamiento y cierre.",
  ]

  return (
    <RoomClient
      slug={w.slug}
      title={w.title}
      when={when}
      startsAt={w.startsAt.toISOString()}
      durationMins={w.durationMins}
      ctaAtSecs={ctaAtSecs(w)}
      cancelled={w.status === "CANCELLED"}
      video={video}
      token={token}
      firstName={preview ? "Catherine" : (reg!.firstName || "").split(" ")[0]}
      preview={preview}
      serverNow={Date.now()}
      bookUrl="/book"
      liveQaUrl={w.liveQaUrl}
      cover={cover}
      learn={learn}
      replayUrl={`/webinar/${w.slug}/replay?w=${encodeURIComponent(token)}`}
    />
  )
}
