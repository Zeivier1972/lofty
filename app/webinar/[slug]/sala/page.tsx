import type { Metadata } from "next"
import { notFound, redirect } from "next/navigation"
import { prisma } from "@/lib/prisma"
import { RegisterForm } from "../register-form"
import { RoomClient } from "./room-client"
import { parseRoomVideo, ctaAtSecs } from "@/lib/webinar-room"
import { auth } from "@/lib/auth"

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
      autoVideoUrl: true, ctaAtMins: true, replayUrl: true,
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
      <main className="min-h-screen bg-slate-50 px-4 py-10">
        <div className="mx-auto max-w-md rounded-2xl border border-slate-200 bg-white p-6">
          <h1 className="text-xl font-bold text-slate-900">{w.title}</h1>
          <p className="mt-1 text-sm capitalize text-slate-600">{when} · hora de Miami</p>
          {!video ? (
            <p className="mt-4 text-sm text-slate-700">La sala no está disponible en este momento. Escríbele a Catherine al 305-283-0872.</p>
          ) : (
            <>
              <p className="mt-4 text-sm text-slate-700">Para entrar a la sala, regístrate gratis. Te damos tu enlace personal enseguida y te lo enviamos por correo.</p>
              <div className="mt-4"><RegisterForm slug={w.slug} joinUrlKnown /></div>
            </>
          )}
        </div>
      </main>
    )
  }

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
      replayUrl={`/webinar/${w.slug}/replay?w=${encodeURIComponent(token)}`}
    />
  )
}
