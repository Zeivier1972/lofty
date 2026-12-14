/**
 * Appointment capture — makes sure an appointment a client agrees to with
 * Sofía lands in Catherine's CRM calendar, whatever the channel.
 *
 * Sofía only booked when a lead answered "1"/"2" to offered slots by SMS or
 * WhatsApp, or used the /book page. A plain "nos vemos el jueves a las 4" on
 * WhatsApp, Messenger, Instagram, web chat or a phone call created nothing,
 * so Catherine could miss it.
 *
 * After each exchange, channels call `captureAppointmentFromConversation`.
 * A cheap keyword check skips messages that can't be about a date. Otherwise
 * Claude reads the recent conversation and says whether the client agreed to
 * a specific date and time (in Miami time):
 *  - agreed  → Appointment in the calendar + task + bell notification + SMS/email to Catherine
 *  - only a day or an unconfirmed proposal → "posible cita" notification + task to confirm
 *
 * It never throws, never messages the client and never double-books: an
 * existing appointment for the contact within 2 hours of the time is reused.
 */

import Anthropic from "@anthropic-ai/sdk"
import { prisma } from "@/lib/prisma"
import { AGENT_TZ, easternWallTime, formatEastern } from "@/lib/eastern-time"
import { sendSMS } from "@/lib/sms"
import { sendEmail } from "@/lib/email"
import { handleAppointmentBooked } from "@/lib/lead-flow"

export type ConvoTurn = { from: "client" | "sofia"; text: string; at?: Date }

/** The user whose calendar Catherine sees: her admin login (matches AIConfig.realtorEmail), else the first active admin. */
export async function calendarOwnerId(): Promise<string | null> {
  const cfg = await prisma.aIConfig.findFirst({ select: { realtorEmail: true } }).catch(() => null)
  const email = cfg?.realtorEmail?.trim().toLowerCase()
  if (email) {
    const u = await prisma.user.findFirst({ where: { email: { equals: email, mode: "insensitive" }, isActive: true }, select: { id: true } }).catch(() => null)
    if (u) return u.id
  }
  const admin = await prisma.user.findFirst({ where: { role: "ADMIN", isActive: true }, orderBy: { createdAt: "asc" }, select: { id: true } }).catch(() => null)
  if (admin) return admin.id
  const any = await prisma.user.findFirst({ where: { isActive: true }, orderBy: { createdAt: "asc" }, select: { id: true } }).catch(() => null)
  return any?.id ?? null
}

// Words that show up when people set a date/time (ES + EN). Without one of
// these in the last exchange there is nothing to schedule, so no AI call.
const DATE_HINT = new RegExp(
  [
    "\\b(lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo|hoy|ma[nñ]ana|pasado ma[nñ]ana|semana|fin de semana)\\b",
    "\\b(monday|tuesday|wednesday|thursday|friday|saturday|sunday|today|tomorrow|tonight|weekend|next week)\\b",
    "\\b(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre)\\b",
    "\\b(january|february|march|april|june|july|august|september|october|november|december)\\b",
    "\\b\\d{1,2}(:\\d{2})?\\s*(am|pm|a\\.\\s?m\\.?|p\\.\\s?m\\.?)",
    "\\ba las \\d{1,2}\\b|\\bat \\d{1,2}\\b|\\d{1,2}/\\d{1,2}",
    "\\b(cita|agendar|agendado|agendada|reuni[oó]n|visita|ver la propiedad|showing|appointment|meeting|schedule|llamada|videollamada|zoom)\\b",
  ].join("|"),
  "i",
)

type Extraction = {
  status: "AGREED" | "TENTATIVE" | "NONE"
  date?: string // YYYY-MM-DD (Miami)
  time?: string // HH:mm 24h (Miami)
  durationMinutes?: number
  type?: "CALL" | "SHOWING" | "MEETING" | "VIDEO"
  location?: string
  summary?: string
  evidence?: string
}

const TYPE_MAP: Record<string, { type: string; label: string; location?: string }> = {
  CALL: { type: "BUYER_CONSULTATION", label: "Llamada", location: "Teléfono" },
  VIDEO: { type: "BUYER_CONSULTATION", label: "Videollamada", location: "Videollamada" },
  SHOWING: { type: "SHOWING", label: "Visita" },
  MEETING: { type: "MEETING", label: "Reunión" },
}

let client: Anthropic | null = null
function ai() {
  if (!process.env.ANTHROPIC_API_KEY) return null
  if (!client) client = new Anthropic()
  return client
}

function nowInMiami() {
  const d = new Date()
  return d.toLocaleString("es-US", { timeZone: AGENT_TZ, weekday: "long", year: "numeric", month: "long", day: "numeric", hour: "numeric", minute: "2-digit" })
    + ` (${d.toLocaleDateString("en-CA", { timeZone: AGENT_TZ })})`
}

async function extract(turns: ConvoTurn[]): Promise<Extraction | null> {
  const anthropic = ai()
  if (!anthropic) return null
  const transcript = turns.map(t => `${t.from === "client" ? "CLIENTE" : "SOFÍA"}: ${t.text.replace(/\s+/g, " ").slice(0, 600)}`).join("\n")
  const res = await anthropic.messages.create({
    model: "claude-haiku-4-5-20251001",
    max_tokens: 400,
    system: `Lees conversaciones entre Sofía (asistente de la Realtor Catherine Gomez en Miami) y un cliente. Tu única tarea: decidir si quedó acordada una cita con Catherine (llamada, videollamada, visita a una propiedad o reunión).

Fecha y hora actual en Miami: ${nowInMiami()}. Todas las horas son de Miami (America/New_York), salvo que el cliente diga claramente otra zona: en ese caso conviértela a hora de Miami.

Responde SOLO con JSON:
{"status":"AGREED"|"TENTATIVE"|"NONE","date":"YYYY-MM-DD","time":"HH:mm","durationMinutes":30,"type":"CALL"|"VIDEO"|"SHOWING"|"MEETING","location":"","summary":"","evidence":""}

Reglas:
- AGREED: el cliente aceptó o propuso un día Y una hora concretos para la cita, y nadie lo rechazó después. "El jueves a las 4 está bien", "sí, mañana 10am", "nos vemos el sábado a las 2 en la propiedad".
- TENTATIVE: se habló de una cita pero falta la hora o el día, o el cliente no confirmó ("quizás el jueves", "en la tarde", "la semana que viene", Sofía ofreció una hora y el cliente no respondió a eso).
- NONE: no hay intención de cita, o solo se habla de fechas de entrega del proyecto, de cierre, de pagos, de cuándo piensa comprar, etc.
- Si el cliente canceló o pidió cambiar sin dar nueva hora: TENTATIVE.
- "date" y "time" solo si son concretos; "time" en 24h. Si solo dice "mañana a las 4" asume pm salvo que el contexto diga lo contrario (4am no es hora de cita).
- type: CALL por defecto; SHOWING si es ver una propiedad; VIDEO si es Zoom/videollamada; MEETING si es en persona en oficina u otro lugar.
- location: dirección o lugar si se mencionó, si no "".
- summary: una frase en español para Catherine (qué y con qué propósito).
- evidence: la frase exacta del cliente que lo confirma (máx. 150 caracteres).
- No inventes nada que no esté en la conversación.`,
    messages: [{ role: "user", content: transcript }],
  })
  const text = res.content.map(b => (b.type === "text" ? b.text : "")).join("")
  const m = text.match(/\{[\s\S]*\}/)
  if (!m) return null
  try { return JSON.parse(m[0]) as Extraction } catch { return null }
}

function toInstant(date?: string, time?: string): Date | null {
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null
  if (!time || !/^\d{1,2}:\d{2}$/.test(time)) return null
  const [h, mm] = time.split(":")
  const d = easternWallTime(date, `${h.padStart(2, "0")}:${mm}`)
  return isNaN(d.getTime()) ? null : d
}

async function notifyCatherine(subject: string, line: string, contactId: string, phone?: string | null) {
  const cfg = await prisma.aIConfig.findFirst({ select: { realtorEmail: true, realtorPhone: true } }).catch(() => null)
  const phoneTo = cfg?.realtorPhone || process.env.REALTOR_PHONE
  const emailTo = cfg?.realtorEmail || process.env.REALTOR_EMAIL
  if (phoneTo) sendSMS(phoneTo, `${subject}. ${line}${phone ? ` · ${phone}` : ""}`).catch(() => {})
  if (emailTo) {
    const appUrl = process.env.NEXT_PUBLIC_APP_URL || "https://www.catherinegomezrealtor.com"
    sendEmail({
      to: emailTo, transactional: true, subject,
      html: `<p>${line}</p>${phone ? `<p>Tel: ${phone}</p>` : ""}<p><a href="${appUrl}/calendar">Ver calendario →</a> · <a href="${appUrl}/contacts/${contactId}">Ver contacto →</a></p>`,
    }).catch(() => {})
  }
}

export type CaptureResult = { outcome: "skipped" | "none" | "booked" | "existing" | "tentative" | "past"; appointmentId?: string }

/**
 * Look at the latest exchange and, if the client agreed to a date and time,
 * put it in Catherine's calendar. Safe to call after every reply.
 */
export async function captureAppointmentFromConversation(opts: {
  contactId: string | null | undefined
  channel: string // "WhatsApp", "SMS", "Messenger", "Instagram", "chat del sitio", "llamada"
  turns: ConvoTurn[] // oldest first; include Sofía's latest reply
  /** Whole conversation at once (a finished phone call): check all of it, not just the last exchange. */
  wholeConversation?: boolean
}): Promise<CaptureResult> {
  try {
    const { contactId, channel } = opts
    const turns = opts.turns.filter(t => t.text && t.text.trim()).slice(opts.wholeConversation ? -60 : -14)
    if (!contactId || turns.length === 0) return { outcome: "skipped" }

    // Only the last exchange decides whether to look at all (a call: all of it).
    const recent = (opts.wholeConversation ? turns : turns.slice(-3)).map(t => t.text).join(" ")
    if (!DATE_HINT.test(recent)) return { outcome: "skipped" }

    // The slot-offer flow may have just booked this same exchange.
    const justBooked = await prisma.activity.findFirst({
      where: { contactId, type: "APPOINTMENT_SCHEDULED", createdAt: { gte: new Date(Date.now() - 10 * 60_000) } },
      select: { id: true },
    })
    if (justBooked) return { outcome: "skipped" }

    const x = await extract(turns)
    if (!x || x.status === "NONE") return { outcome: "none" }

    const contact = await prisma.contact.findUnique({
      where: { id: contactId },
      select: { id: true, firstName: true, lastName: true, phone: true },
    })
    if (!contact) return { outcome: "skipped" }
    const name = `${contact.firstName || ""} ${contact.lastName || ""}`.trim() || "Cliente"
    const kind = TYPE_MAP[x.type || "CALL"] || TYPE_MAP.CALL
    const start = x.status === "AGREED" ? toInstant(x.date, x.time) : null
    const ownerId = await calendarOwnerId()

    if (x.status === "AGREED" && start) {
      if (start.getTime() < Date.now() - 30 * 60_000) return { outcome: "past" }

      // Same contact, within 2h of that time → already on the calendar.
      const existing = await prisma.appointment.findFirst({
        where: {
          contactId, status: { not: "CANCELLED" },
          startTime: { gte: new Date(start.getTime() - 2 * 3600_000), lte: new Date(start.getTime() + 2 * 3600_000) },
        },
        select: { id: true },
      })
      if (existing) return { outcome: "existing", appointmentId: existing.id }

      const minutes = Math.min(180, Math.max(15, Number(x.durationMinutes) || (kind.type === "SHOWING" ? 60 : 30)))
      const end = new Date(start.getTime() + minutes * 60_000)
      const clash = await prisma.appointment.findFirst({
        where: { status: { not: "CANCELLED" }, startTime: { lt: end }, endTime: { gt: start }, ...(ownerId ? { OR: [{ userId: ownerId }, { userId: null }] } : {}) },
        select: { title: true },
      })
      const when = formatEastern(start)

      const appt = await prisma.appointment.create({
        data: {
          title: `${kind.label} con ${name} (Sofía)`,
          description: [
            x.summary,
            x.evidence ? `Cliente: "${x.evidence}"` : "",
            `Acordada con Sofía por ${channel}. Confírmala con el cliente.`,
            clash ? `⚠️ Choca con: ${clash.title}` : "",
          ].filter(Boolean).join("\n"),
          startTime: start,
          endTime: end,
          type: kind.type,
          status: "SCHEDULED",
          location: x.location?.trim() || kind.location || null,
          contactId,
          ...(ownerId && { userId: ownerId }),
        },
      })

      await prisma.activity.create({
        data: {
          type: "APPOINTMENT_SCHEDULED",
          title: `Cita acordada con Sofía por ${channel}`,
          description: `${kind.label} — ${when}${x.evidence ? `. Cliente: "${x.evidence}"` : ""}`,
          contactId,
          ...(ownerId && { userId: ownerId }),
        },
      }).catch(() => {})

      await prisma.task.create({
        data: {
          title: `${kind.label} con ${name} — ${when}`,
          description: `Acordada con Sofía por ${channel}.${x.summary ? `\n${x.summary}` : ""}${contact.phone ? `\nTel: ${contact.phone}` : ""}${clash ? `\n⚠️ Choca con: ${clash.title}` : ""}`,
          priority: "HIGH", type: "APPOINTMENT", contactId, dueDate: start,
          ...(ownerId && { assignedToId: ownerId }),
        },
      }).catch(() => {})

      await prisma.aINotification.create({
        data: {
          type: "APPOINTMENT_REQUEST", priority: "HIGH", contactId,
          title: `📅 ${name}: ${kind.label.toLowerCase()} ${when}`,
          body: `Acordada con Sofía por ${channel}. Ya está en tu calendario.${clash ? ` ⚠️ Choca con: ${clash.title}.` : ""}`,
          metadata: JSON.stringify({ appointmentId: appt.id, source: "sofia-capture", channel }),
        },
      }).catch(() => {})

      notifyCatherine(`📅 Nueva cita: ${name} — ${when}`, `${kind.label} acordada con Sofía por ${channel}.${clash ? ` ⚠️ Choca con: ${clash.title}.` : ""}`, contactId, contact.phone)
      await handleAppointmentBooked(contactId).catch(e => console.error("[appointment-capture] post-booking flow failed:", e))
      console.log(`[appointment-capture] booked ${appt.id} for ${contactId} via ${channel} at ${start.toISOString()}`)
      return { outcome: "booked", appointmentId: appt.id }
    }

    // TENTATIVE (or AGREED without a usable time): ask Catherine to confirm, once a day per contact.
    const recentNote = await prisma.aINotification.findFirst({
      where: { contactId, type: "APPOINTMENT_POSSIBLE", createdAt: { gte: new Date(Date.now() - 24 * 3600_000) } },
      select: { id: true },
    })
    if (recentNote) return { outcome: "tentative" }
    const hint = [x.date, x.time].filter(Boolean).join(" ")
    await prisma.aINotification.create({
      data: {
        type: "APPOINTMENT_POSSIBLE", priority: "HIGH", contactId,
        title: `🕒 Posible cita con ${name}`,
        body: `${x.summary || "Habló de reunirse"}${hint ? ` (${hint})` : ""}. Falta confirmar día y hora — por ${channel}.`,
        metadata: JSON.stringify({ source: "sofia-capture", channel, evidence: x.evidence || "" }),
      },
    }).catch(() => {})
    await prisma.task.create({
      data: {
        title: `Confirmar cita con ${name}`,
        description: `Habló con Sofía por ${channel} de una ${kind.label.toLowerCase()} pero falta confirmar día y hora.${x.evidence ? `\nCliente: "${x.evidence}"` : ""}${contact.phone ? `\nTel: ${contact.phone}` : ""}`,
        priority: "HIGH", type: "FOLLOW_UP", contactId, dueDate: new Date(Date.now() + 2 * 3600_000),
        ...(ownerId && { assignedToId: ownerId }),
      },
    }).catch(() => {})
    return { outcome: "tentative" }
  } catch (e: any) {
    console.error("[appointment-capture]", e?.message || e)
    return { outcome: "skipped" }
  }
}

type Source = "sms" | "whatsapp" | "facebook" | "instagram"

/**
 * Recent conversation for a contact from the channel's message table, oldest
 * first. Pass `latestReply` when Sofía's answer may not be saved yet.
 */
export async function turnsFromChannel(source: Source, contactId: string, latestReply?: string | null, latestClientText?: string | null, limit = 14): Promise<ConvoTurn[]> {
  const q = { where: { contactId }, orderBy: { createdAt: "desc" as const }, take: limit, select: { body: true, direction: true, createdAt: true } }
  let rows: { body: string; direction: string; createdAt: Date }[] = []
  try {
    rows =
      source === "sms" ? await prisma.sMSMessage.findMany(q)
      : source === "whatsapp" ? await prisma.whatsAppMessage.findMany(q)
      : source === "facebook" ? await prisma.facebookMessage.findMany(q)
      : await prisma.instagramMessage.findMany(q)
  } catch { rows = [] }
  const turns: ConvoTurn[] = rows.reverse().map(r => ({ from: r.direction === "INBOUND" ? "client" : "sofia", text: r.body || "", at: r.createdAt }))
  const said = latestClientText?.trim()
  if (said && !turns.slice(-4).some(t => t.from === "client" && t.text.trim() === said)) turns.push({ from: "client", text: said })
  const reply = latestReply?.trim()
  if (reply && !turns.slice(-3).some(t => t.from === "sofia" && t.text.trim() === reply)) turns.push({ from: "sofia", text: reply })
  return turns
}

/** Fire-and-forget wrapper for webhook handlers: never blocks or throws. */
export function captureFromChannelSoon(source: Source, contactId: string | null | undefined, channel: string, latestReply?: string | null, latestClientText?: string | null) {
  if (!contactId) return
  turnsFromChannel(source, contactId, latestReply, latestClientText)
    .then(turns => captureAppointmentFromConversation({ contactId, channel, turns }))
    .catch(e => console.error("[appointment-capture]", e?.message || e))
}

/** Vapi transcript ("AI: …\nUser: …") → turns. */
export function turnsFromCallTranscript(transcript: string): ConvoTurn[] {
  const turns: ConvoTurn[] = []
  for (const raw of transcript.split(/\n+/)) {
    const m = raw.match(/^\s*(AI|Assistant|Bot|Sof[ií]a|User|Customer|Cliente)\s*:\s*(.*)$/i)
    if (m) turns.push({ from: /^(user|customer|cliente)$/i.test(m[1]) ? "client" : "sofia", text: m[2] })
    else if (turns.length && raw.trim()) turns[turns.length - 1].text += " " + raw.trim()
  }
  return turns
}
