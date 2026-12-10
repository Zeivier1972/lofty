export const dynamic = "force-dynamic"
export const maxDuration = 60

import { NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { roomPhase, sofiaRoomAnswer } from "@/lib/webinar-room"

/**
 * Chat in the automatic webinar room. Each attendee sees their own questions,
 * the answers to them, and Catherine's messages to everyone. The link token
 * identifies the person; without it there is no chat.
 */

const MAX_PER_PERSON = 40
const CHAT_OPEN_AFTER_END_MINS = 30

async function registrationFor(token: string, slug: string) {
  if (!token || !slug) return null
  const reg = await prisma.webinarRegistration.findUnique({
    where: { watchToken: token.slice(0, 64) },
    select: {
      id: true, firstName: true, contactId: true,
      webinar: { select: { id: true, slug: true, title: true, projectSlug: true, startsAt: true, durationMins: true, status: true, autoVideoUrl: true } },
    },
  })
  if (!reg || reg.webinar.slug !== slug || !reg.webinar.autoVideoUrl) return null
  return reg
}

function shape(m: { id: string; author: string; name: string | null; text: string; createdAt: Date; registrationId: string | null }) {
  return { id: m.id, author: m.author, name: m.name, text: m.text, at: m.createdAt.toISOString(), toAll: !m.registrationId }
}

export async function GET(req: Request) {
  const url = new URL(req.url)
  const reg = await registrationFor(url.searchParams.get("w") || "", url.searchParams.get("slug") || "")
  if (!reg) return NextResponse.json({ messages: [] })
  const rows = await prisma.webinarChat.findMany({
    where: { webinarId: reg.webinar.id, OR: [{ registrationId: reg.id }, { registrationId: null }] },
    orderBy: { createdAt: "asc" },
    take: 200,
  })
  return NextResponse.json({ messages: rows.map(shape) })
}

export async function POST(req: Request) {
  let body: any
  try { body = await req.json() } catch { return NextResponse.json({ error: "Solicitud inválida" }, { status: 400 }) }
  const reg = await registrationFor(String(body?.w || ""), String(body?.slug || ""))
  if (!reg) return NextResponse.json({ error: "Este enlace no es válido para la sala." }, { status: 403 })

  const text = String(body?.text || "").replace(/\s+/g, " ").trim().slice(0, 600)
  if (!text) return NextResponse.json({ error: "Escribe tu pregunta." }, { status: 400 })

  const w = reg.webinar
  const { phase } = roomPhase(w)
  const end = w.startsAt.getTime() + w.durationMins * 60000
  if (phase === "early" || (phase === "ended" && Date.now() > end + CHAT_OPEN_AFTER_END_MINS * 60000) || w.status === "CANCELLED") {
    return NextResponse.json({ error: "El chat no está abierto ahora." }, { status: 400 })
  }

  const mine = await prisma.webinarChat.findMany({
    where: { webinarId: w.id, registrationId: reg.id },
    orderBy: { createdAt: "desc" },
    take: MAX_PER_PERSON,
    select: { author: true, text: true, createdAt: true },
  })
  const asked = mine.filter(m => m.author === "guest")
  if (asked.length >= MAX_PER_PERSON) return NextResponse.json({ error: "Llegaste al límite de mensajes de esta sesión. Catherine te escribe después." }, { status: 429 })
  if (asked[0] && Date.now() - asked[0].createdAt.getTime() < 3000) return NextResponse.json({ error: "Un momento…" }, { status: 429 })

  const first = (reg.firstName || "").split(" ")[0] || ""
  const guestMsg = await prisma.webinarChat.create({
    data: { webinarId: w.id, registrationId: reg.id, author: "guest", name: first || null, text },
  })

  const recent = mine.slice(0, 8).reverse().map(m => `${m.author === "guest" ? first || "Asistente" : m.author === "sofia" ? "Sofía" : "Catherine"}: ${m.text}`)
  const d = await sofiaRoomAnswer({ webinarTitle: w.title, projectSlug: w.projectSlug, firstName: first, question: text, recent })

  const created = [guestMsg]
  if (d.reply) {
    created.push(await prisma.webinarChat.create({
      data: { webinarId: w.id, registrationId: reg.id, author: "sofia", name: "Sofía", text: d.reply },
    }))
  }
  if (d.action === "escalate") {
    await prisma.webinarChat.update({ where: { id: guestMsg.id }, data: { needsCatherine: true } })
    // No contactId on purpose: tapping the notice should open the webinar
    // chat, where she can answer, not the contact page.
    await prisma.aINotification.create({
      data: {
        type: "WEBINAR_QUESTION",
        priority: "HIGH",
        title: `${first || "Alguien"} pregunta en el webinar`,
        body: `${d.note || text}`.slice(0, 300),
        metadata: JSON.stringify({ webinarId: w.id, registrationId: reg.id }),
      },
    }).catch(e => console.error("[webinar-room/chat] bell:", e))
  }
  // Every question goes on the contact's timeline: what someone asks during
  // the presentation is the best brief for the call afterwards.
  if (reg.contactId) {
    await prisma.note.create({
      data: { contactId: reg.contactId, content: `💬 Preguntó en el webinar "${w.title}": ${text}` },
    }).catch(() => {})
  }

  return NextResponse.json({ messages: created.map(shape) })
}
