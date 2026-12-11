import Anthropic from "@anthropic-ai/sdk"
import { prisma } from "@/lib/prisma"
import { projectKnowledgeFor } from "@/lib/project-knowledge"
import { findProject } from "@/lib/investment-projects"
import { ATTENDED_PCT_THRESHOLD } from "@/lib/webinar"

/**
 * The automatic webinar room: a recorded presentation that starts by itself at
 * the scheduled time, the same moment for everyone, with Sofía answering the
 * chat and Catherine able to step in. It replaces the Zoom meeting for a
 * session that has `autoVideoUrl`; registration, reminders and follow-ups are
 * the same ones a live session uses.
 */

const BASE = process.env.NEXT_PUBLIC_APP_URL || "https://www.catherinegomezrealtor.com"

export type RoomVideo =
  | { kind: "youtube"; id: string }
  | { kind: "vimeo"; id: string }
  | { kind: "video"; src: string }

/**
 * What the room can play in sync. A Zoom share link or a Google Drive page
 * cannot be embedded and started at a given second, so those are rejected when
 * the session is saved rather than leaving a black box on Thursday night.
 */
export function parseRoomVideo(raw: string | null | undefined): RoomVideo | null {
  const url = (raw || "").trim()
  if (!url) return null
  const yt = url.match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|live\/|shorts\/)|youtu\.be\/)([\w-]{6,})/)
  if (yt) return { kind: "youtube", id: yt[1] }
  const vimeo = url.match(/vimeo\.com\/(?:video\/)?(\d+)/)
  if (vimeo) return { kind: "vimeo", id: vimeo[1] }
  // A Dropbox share link serves the file itself with raw=1.
  if (/^https:\/\/(www\.)?dropbox\.com\//i.test(url)) {
    try {
      const u = new URL(url)
      u.searchParams.delete("dl")
      u.searchParams.set("raw", "1")
      return { kind: "video", src: u.toString() }
    } catch { return null }
  }
  if (/^https:\/\/\S+\.(mp4|webm|m4v|mov)(\?|$)/i.test(url)) return { kind: "video", src: url }
  // Local testing only: a file served by the dev server.
  if (process.env.NODE_ENV !== "production" && /^http:\/\/localhost(:\d+)?\/\S+\.(mp4|webm)$/i.test(url)) return { kind: "video", src: url }
  return null
}

export const ROOM_VIDEO_HELP =
  "Usa un enlace de YouTube (puede ser «no listado»), Vimeo, Dropbox o un archivo .mp4. Los enlaces de Zoom o Google Drive no se pueden reproducir dentro de la sala."

export function roomUrl(slug: string, watchToken?: string | null): string {
  const base = `${BASE}/webinar/${slug}/sala`
  return watchToken ? `${base}?w=${encodeURIComponent(watchToken)}` : base
}

/** Second of the recording at which the booking button appears. */
export function ctaAtSecs(w: { ctaAtMins: number | null; durationMins: number }): number {
  if (w.ctaAtMins != null && w.ctaAtMins >= 0) return Math.min(w.ctaAtMins, w.durationMins) * 60
  return Math.round(w.durationMins * 60 * 0.75)
}

/** Doors open this long before the start, for the countdown and the chat. */
export const DOORS_OPEN_MINS = 30

export type RoomPhase = "early" | "waiting" | "playing" | "ended"

export function roomPhase(w: { startsAt: Date; durationMins: number; status: string }, now = Date.now()): { phase: RoomPhase; positionSecs: number } {
  const start = w.startsAt.getTime()
  const end = start + w.durationMins * 60000
  if (w.status === "CANCELLED" || now >= end) return { phase: "ended", positionSecs: w.durationMins * 60 }
  if (now < start - DOORS_OPEN_MINS * 60000) return { phase: "early", positionSecs: 0 }
  if (now < start) return { phase: "waiting", positionSecs: 0 }
  return { phase: "playing", positionSecs: Math.floor((now - start) / 1000) }
}

/**
 * Credit live attendance from a room heartbeat. Same columns a Zoom session
 * fills (attended, secondsAttended, watchedPct), because sitting in the room
 * while it plays IS attending — the follow-up, the reports and the smart plans
 * read those and should not need to know which kind of session it was.
 *
 * Time is credited against the gap since the previous beat (kept in
 * lastLeftAt, "last seen"), capped, so a page that sends beats faster than
 * real time cannot buy more attendance than the clock allows.
 */
export async function creditRoomBeat(watchToken: string, slug: string, watching = true): Promise<boolean> {
  const reg = await prisma.webinarRegistration.findUnique({
    where: { watchToken },
    select: {
      id: true, attended: true, firstJoinedAt: true, lastLeftAt: true, secondsAttended: true,
      webinar: { select: { slug: true, startsAt: true, durationMins: true, status: true, autoVideoUrl: true } },
    },
  })
  if (!reg || reg.webinar.slug !== slug || !reg.webinar.autoVideoUrl) return false
  const now = Date.now()
  const { phase } = roomPhase(reg.webinar, now)
  if (phase === "early") return false
  // Being on the page (waiting room, end screen, or before tapping play)
  // only marks them present, for the CRM's "in the room now" count.
  if (phase !== "playing" || !watching) {
    await prisma.webinarRegistration.update({ where: { id: reg.id }, data: { roomSeenAt: new Date(now) } })
    return false
  }

  const last = reg.lastLeftAt?.getTime() || 0
  const gap = last ? (now - last) / 1000 : 0
  // First beat, or back after a long gap (they left and came back): no credit
  // for the absence, only from here on.
  const credit = gap > 0 && gap <= 45 ? Math.round(gap) : 0
  const total = Math.min(reg.secondsAttended + credit, reg.webinar.durationMins * 60)
  const pct = Math.min(100, Math.round((total / (reg.webinar.durationMins * 60)) * 100))

  await prisma.webinarRegistration.update({
    where: { id: reg.id },
    data: {
      attended: true,
      firstJoinedAt: reg.firstJoinedAt || new Date(now),
      lastLeftAt: new Date(now),
      secondsAttended: total,
      watchedPct: pct,
      roomSeenAt: new Date(now),
    },
  })
  return true
}

export function engagedInRoom(pct: number): boolean {
  return pct >= ATTENDED_PCT_THRESHOLD
}

// ── Sofía in the room chat ───────────────────────────────────────────────

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY })

type Decision = { action: "answer" | "escalate" | "skip"; reply: string; note: string }

/**
 * Sofía's answer to one chat message. Same rules as her Zoom chat helper
 * (app/api/zoom-sofia/answer): only the project's real data, nothing invented,
 * personal or negotiation questions go to Catherine. The difference is the
 * framing: the presentation is a recording, and she says so if asked.
 */
export async function sofiaRoomAnswer(opts: {
  webinarTitle: string
  projectSlug: string | null
  firstName: string
  question: string
  recent: string[]
}): Promise<Decision> {
  const bookUrl = `${BASE}/book`
  const project = opts.projectSlug ? findProject(opts.projectSlug) : null
  // The webinar's own project when it has one; otherwise the list of all of
  // Catherine's projects, so a general investment session still has facts.
  const knowledge = projectKnowledgeFor(project?.path || null, bookUrl) || projectKnowledgeFor("/proyectos", bookUrl)

  const system = `Eres Sofía, la asistente de Catherine Gomez (Realtor en Miami, licencia de Florida #3320405). Estás en el CHAT de la sala del webinar "${opts.webinarTitle}". La presentación es una GRABACIÓN de Catherine que se está reproduciendo ahora para todos; Catherine está conectada al chat y puede entrar a responder. Si alguien pregunta si es en vivo, di con naturalidad que la presentación está grabada y que el chat sí es en vivo.

${knowledge}

CÓMO DECIDIR (responde SOLO un JSON):
- "answer" también para SALUDOS y comentarios ("hola", "buenas noches", "desde Bogotá", "listo", "se ve bien"): responde con una bienvenida corta y cálida por su nombre (si dice desde dónde nos ve, menciónalo) e invítale a escribir aquí cualquier pregunta durante la presentación. Nadie debe quedarse sin respuesta.
- "skip": SOLO si el mensaje es únicamente un emoji o "ok"/"gracias" justo después de que ya le respondiste. reply vacío.
- "answer": puedes contestarla con los datos de arriba. Responde tú.
- "escalate": necesita a Catherine: negociación o descuentos, disponibilidad o precio de una unidad específica, su situación personal (crédito, impuestos, visa, estructura legal), quejas, o cualquier dato que NO esté arriba. reply = una frase corta y cálida diciendo que Catherine le responde aquí mismo en un momento; note = la pregunta resumida para Catherine.

REGLAS:
- Español (inglés si te escriben en inglés). Máximo 2–3 frases: es un chat.
- Llama a la persona por su primer nombre.
- NUNCA inventes precios, fechas, rentabilidad, ocupación ni condiciones. No prometas ingresos ni aprobación de crédito. Ninguna presión.
- Si encaja, invita a agendar 20 minutos con Catherine, sin compromiso, con el botón que aparece debajo del video o aquí: ${bookUrl}

Formato exacto: {"action":"answer|escalate|skip","reply":"...","note":"..."}`

  const user = [
    opts.recent.length ? `CONVERSACIÓN PREVIA CON ESTA PERSONA:\n${opts.recent.join("\n")}` : "",
    `MENSAJE NUEVO de ${opts.firstName || "un asistente"}: ${opts.question}`,
  ].filter(Boolean).join("\n\n")

  try {
    const res = await anthropic.messages.create({
      model: process.env.WEBINAR_ROOM_MODEL || "claude-haiku-4-5-20251001",
      max_tokens: 300,
      system,
      messages: [{ role: "user", content: user }],
    })
    const text = res.content.find(b => b.type === "text")
    const raw = text?.type === "text" ? text.text : ""
    const d = JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1)) as Partial<Decision>
    const action = d.action === "answer" || d.action === "escalate" ? d.action : "skip"
    return { action, reply: action === "skip" ? "" : String(d.reply || "").slice(0, 700), note: String(d.note || "").slice(0, 400) }
  } catch (e) {
    console.error("[webinar-room] sofia failed:", e)
    // Never leave a question hanging: hand it to Catherine.
    const name = opts.firstName ? `${opts.firstName}, ` : ""
    return { action: "escalate", reply: `¡Gracias, ${name}ya lo recibimos! Catherine te responde aquí mismo en un momento.`, note: opts.question.slice(0, 400) }
  }
}

/** A live Q&A link must be a plain https URL (Zoom, Meet, YouTube Live…). */
export function cleanLiveQaUrl(raw: unknown): string | null | "invalid" {
  const v = String(raw ?? "").trim()
  if (!v) return null
  try {
    const u = new URL(v)
    if (u.protocol !== "https:") return "invalid"
    return u.toString()
  } catch { return "invalid" }
}
