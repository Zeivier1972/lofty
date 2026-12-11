export const dynamic = "force-dynamic"

import { NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { auth } from "@/lib/auth"

const LIVE_WINDOW_MS = 60_000

/**
 * Catherine's side of the automatic room's chat: every conversation, and a way
 * to answer one person or write to everyone in the room.
 */
export async function GET(_req: Request, { params }: { params: { id: string } }) {
  if (!(await auth())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const rows = await prisma.webinarChat.findMany({
    where: { webinarId: params.id },
    orderBy: { createdAt: "asc" },
    take: 1000,
  })
  const regIds = Array.from(new Set(rows.map(r => r.registrationId).filter((x): x is string => !!x)))
  const regs = regIds.length
    ? await prisma.webinarRegistration.findMany({
        where: { id: { in: regIds } },
        select: { id: true, firstName: true, lastName: true, contactId: true, watchedPct: true },
      })
    : []
  const byId = new Map(regs.map(r => [r.id, r]))
  const threads = regIds.map(id => {
    const r = byId.get(id)
    const msgs = rows.filter(m => m.registrationId === id)
    return {
      registrationId: id,
      name: r ? `${r.firstName || ""} ${r.lastName || ""}`.trim() || "Asistente" : "Asistente",
      contactId: r?.contactId || null,
      watchedPct: r?.watchedPct || 0,
      waiting: msgs.some(m => m.needsCatherine),
      lastAt: msgs[msgs.length - 1]?.createdAt.toISOString() || null,
      messages: msgs.map(m => ({ id: m.id, author: m.author, text: m.text, at: m.createdAt.toISOString(), needsCatherine: m.needsCatherine })),
    }
  }).sort((a, b) => Number(b.waiting) - Number(a.waiting) || String(b.lastAt).localeCompare(String(a.lastAt)))
  const toAll = rows.filter(m => !m.registrationId).map(m => ({ id: m.id, text: m.text, at: m.createdAt.toISOString() }))

  // Who is in the room right now: pages beat every 15 s, so anyone seen in
  // the last minute is still there. Only Catherine sees this, never guests.
  const since = new Date(Date.now() - LIVE_WINDOW_MS)
  const present = await prisma.webinarRegistration.findMany({
    where: { webinarId: params.id, roomSeenAt: { gte: since } },
    select: { firstName: true, lastName: true, lastLeftAt: true },
    orderBy: { firstName: "asc" },
  })
  const live = {
    inRoom: present.length,
    watching: present.filter(r => r.lastLeftAt && r.lastLeftAt >= since).length,
    names: present.map(r => `${r.firstName || ""} ${r.lastName || ""}`.trim() || "Asistente"),
  }
  return NextResponse.json({ threads, toAll, live })
}

export async function POST(req: Request, { params }: { params: { id: string } }) {
  if (!(await auth())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  let body: any
  try { body = await req.json() } catch { return NextResponse.json({ error: "Solicitud inválida" }, { status: 400 }) }
  const text = String(body?.text || "").trim().slice(0, 1000)
  if (!text) return NextResponse.json({ error: "Escribe el mensaje." }, { status: 400 })
  const registrationId = body?.registrationId ? String(body.registrationId) : null
  if (registrationId) {
    const ok = await prisma.webinarRegistration.findFirst({ where: { id: registrationId, webinarId: params.id }, select: { id: true } })
    if (!ok) return NextResponse.json({ error: "Esa persona no está en este webinar." }, { status: 404 })
  }
  const msg = await prisma.webinarChat.create({
    data: { webinarId: params.id, registrationId, author: "catherine", name: "Catherine", text },
  })
  if (registrationId) {
    await prisma.webinarChat.updateMany({ where: { webinarId: params.id, registrationId, needsCatherine: true }, data: { needsCatherine: false } })
  }
  return NextResponse.json({ ok: true, id: msg.id })
}
