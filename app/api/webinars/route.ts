export const dynamic = "force-dynamic"

import { NextResponse } from "next/server"
import { parseRoomVideo, ROOM_VIDEO_HELP, cleanLiveQaUrl } from "@/lib/webinar-room"
import { prisma } from "@/lib/prisma"
import { auth } from "@/lib/auth"
import { createMeeting, zoomConfigured } from "@/lib/zoom"
import { findProject } from "@/lib/investment-projects"
import { REPLAY_ENGAGED_PCT } from "@/lib/webinar"
import { parseTags } from "@/lib/webinar-invite"

/**
 * Webinars, from the dashboard. Authenticated — the public side is
 * /api/webinar/register, which is a different route on purpose.
 *
 * A webinar used to be a row somebody had to insert by hand, which made the
 * whole system unusable without database access.
 */

/** "Invertir en Millenia Park" → "invertir-en-millenia-park". */
function slugify(raw: string): string {
  return (raw || "")
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
}

export async function GET() {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const webinars = await prisma.webinar.findMany({
    orderBy: { startsAt: "desc" },
    take: 100,
    select: {
      id: true, slug: true, series: true, title: true, description: true,
      startsAt: true, durationMins: true, timezone: true, status: true,
      zoomJoinUrl: true, zoomMeetingId: true, replayUrl: true, projectSlug: true, coverImageUrl: true,
      invitedAt: true, invitedTags: true, repeatWeekly: true, autoInviteTags: true, autoVideoUrl: true, ctaAtMins: true, liveQaUrl: true,
      _count: { select: { registrations: true } },
    },
  })

  // Attendance per webinar in one pass, rather than a query each.
  const attended = await prisma.webinarRegistration.groupBy({
    by: ["webinarId"],
    where: { attended: true },
    _count: { _all: true },
  })
  const attendedBy = new Map(attended.map(a => [a.webinarId, a._count._all]))

  // People who watched the recording far enough to count. Separate from live
  // attendance on purpose: for an evergreen session this is the number that
  // keeps moving long after the night itself, and averaging the two into one
  // figure would hide exactly that.
  const watched = await prisma.webinarRegistration.groupBy({
    by: ["webinarId"],
    where: { replayPct: { gte: REPLAY_ENGAGED_PCT } },
    _count: { _all: true },
  })
  const watchedBy = new Map(watched.map(a => [a.webinarId, a._count._all]))

  // Questions in an automatic room still waiting for Catherine.
  const waiting = await prisma.webinarChat.groupBy({
    by: ["webinarId"],
    where: { needsCatherine: true },
    _count: { _all: true },
  })
  const waitingBy = new Map(waiting.map(a => [a.webinarId, a._count._all]))

  return NextResponse.json({
    zoomConfigured: zoomConfigured(),
    webinars: webinars.map(w => ({
      ...w,
      registrations: w._count.registrations,
      attendedCount: attendedBy.get(w.id) ?? 0,
      replayWatchedCount: watchedBy.get(w.id) ?? 0,
      questionsWaiting: waitingBy.get(w.id) ?? 0,
    })),
  })
}

export async function POST(req: Request) {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  let body: any
  try { body = await req.json() } catch {
    return NextResponse.json({ error: "Solicitud inválida" }, { status: 400 })
  }

  const title = String(body.title || "").trim()
  const description = String(body.description || "").trim()
  if (!title) return NextResponse.json({ error: "Falta el título" }, { status: 400 })
  if (!description) return NextResponse.json({ error: "Falta la descripción — es lo que se ve en la página y en Google" }, { status: 400 })

  // A session recorded on its own, with no live audience — the evergreen half
  // of the series. It is a real session that already happened, so it is stored
  // as one: dated now and already ENDED. That matters beyond tidiness, because
  // "ended, in this series, has a recording" is exactly what the confirmation
  // mail looks for when it offers somebody the previous session rather than
  // making them wait until Thursday.
  //
  // Before this existed the only way to file one was to invent a past date,
  // which is a workaround dressed up as a feature, and the recording field
  // only appears on a session that has already happened — so anyone looking
  // for it on an upcoming webinar found nothing and had no way to know why.
  const recorded = body.recorded === true

  const startsAt = recorded ? new Date(Date.now() - 60000) : new Date(String(body.startsAt || ""))
  if (isNaN(startsAt.getTime())) return NextResponse.json({ error: "Fecha inválida" }, { status: 400 })

  // Automatic session: a recording the room plays at the start time, no Zoom.
  const autoVideoUrl = recorded ? "" : String(body.autoVideoUrl || "").trim()
  if (autoVideoUrl && !parseRoomVideo(autoVideoUrl)) {
    return NextResponse.json({ error: `Ese enlace de video no se puede reproducir en la sala. ${ROOM_VIDEO_HELP}` }, { status: 400 })
  }
  const ctaAtMins = body.ctaAtMins === undefined || body.ctaAtMins === null || body.ctaAtMins === "" ? null : Math.max(0, Math.min(480, Math.round(Number(body.ctaAtMins)) || 0))
  const liveQa = autoVideoUrl ? cleanLiveQaUrl(body.liveQaUrl) : null
  if (liveQa === "invalid") {
    return NextResponse.json({ error: "El enlace de preguntas en vivo debe empezar con https:// (Zoom, Google Meet, YouTube Live…)." }, { status: 400 })
  }

  const wantedProject = String(body.projectSlug || "").trim()
  const project = findProject(wantedProject)
  if (wantedProject && !project) {
    return NextResponse.json(
      { error: `No existe el proyecto "${wantedProject}". Elígelo de la lista.` },
      { status: 400 },
    )
  }

  // A slug has to be unique and it is what gets shared, so collisions are
  // resolved by suffixing rather than by refusing the whole create — two
  // sessions of the same series legitimately share a title.
  const base = slugify(body.slug || title) || "webinar"
  let slug = base
  for (let i = 2; i < 50; i++) {
    const taken = await prisma.webinar.findUnique({ where: { slug }, select: { id: true } })
    if (!taken) break
    slug = `${base}-${i}`
  }

  const webinar = await prisma.webinar.create({
    data: {
      slug,
      title,
      description,
      startsAt,
      // ENDED keeps it out of the reminder job's way: that job only creates
      // Zoom meetings for SCHEDULED sessions in the future, so a recording
      // never books a meeting nobody is going to attend.
      ...(recorded ? { status: "ENDED" } : {}),
      // A weekly series needs a series name: it is what the fixed link
      // (/webinar/serie/<series>) and the hand-off between weeks go by.
      series: body.series ? slugify(String(body.series)) || null : (body.repeatWeekly === true && !recorded ? slugify(title) : null),
      repeatWeekly: body.repeatWeekly === true && !recorded,
      autoInviteTags: JSON.stringify(body.repeatWeekly === true && !recorded ? parseTags(body.autoInviteTags) : []),
      // Validated rather than trusted: an unknown slug used to be rendered
      // into a link that 404'd for every visitor to the public page.
      projectSlug: project?.slug ?? null,
      durationMins: Math.max(10, Math.min(480, Number(body.durationMins) || 60)),
      timezone: String(body.timezone || "America/New_York"),
      language: String(body.language || "es"),
      // Falls back to the project's own social card, so a webinar about a
      // project never goes out as a bare link with no picture.
      coverImageUrl: String(body.coverImageUrl || "").trim() || project?.og || null,
      autoVideoUrl: autoVideoUrl || null,
      ctaAtMins,
      liveQaUrl: liveQa,
    },
  })

  // Create the Zoom meeting now when it is close enough that the cron would
  // not get to it first — the cron only looks three days ahead, so a webinar
  // scheduled for tomorrow would otherwise sit without a link.
  let zoomNote: string | null = null
  if (autoVideoUrl) {
    zoomNote = "Sesión automática: la presentación se reproduce sola en la sala del sitio web. No usa Zoom."
  } else if (zoomConfigured() && startsAt.getTime() - Date.now() < 3 * 86400000) {
    const res = await createMeeting({
      topic: title,
      startsAt,
      durationMins: webinar.durationMins,
      timezone: webinar.timezone,
      agenda: description,
    })
    if (res.ok) {
      await prisma.webinar.update({
        where: { id: webinar.id },
        data: { zoomMeetingId: res.meetingId, zoomJoinUrl: res.joinUrl, zoomStartUrl: res.startUrl },
      })
      zoomNote = "Reunión de Zoom creada."
    } else {
      zoomNote = `El webinar quedó creado, pero Zoom falló: ${res.error}`
    }
  } else if (!zoomConfigured()) {
    zoomNote = "Zoom no está configurado — el webinar toma registros, pero sin enlace."
  } else {
    zoomNote = "La reunión de Zoom se crea sola 3 días antes."
  }

  return NextResponse.json({ ok: true, id: webinar.id, slug: webinar.slug, series: webinar.series, zoomNote })
}
