export const dynamic = "force-dynamic"

import { NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { auth } from "@/lib/auth"
import { finishSession } from "@/lib/copilot"

/** Live state for the dialer panel: transcript, cards, summary. */
export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const s = await prisma.copilotSession.findUnique({ where: { id: params.id } })
  if (!s) return NextResponse.json({ error: "Not found" }, { status: 404 })
  const [lines, cards] = await Promise.all([
    prisma.copilotLine.findMany({ where: { sessionId: s.id }, orderBy: { createdAt: "desc" }, take: 12 }),
    prisma.copilotCard.findMany({ where: { sessionId: s.id }, orderBy: { createdAt: "desc" }, take: 10 }),
  ])
  return NextResponse.json({
    status: s.status,
    error: s.error,
    summary: s.summary ? JSON.parse(s.summary) : null,
    lines: lines.reverse().map(l => ({ id: l.id, who: l.who, text: l.text })),
    cards: cards.map(c => ({ id: c.id, liked: c.liked, ...JSON.parse(c.data) })),
  })
}

/** { action: "like", cardId } — or { action: "finish" } at hang-up. */
export async function POST(req: Request, { params }: { params: { id: string } }) {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const body = await req.json().catch(() => ({}))
  if (body.action === "like" && body.cardId) {
    await prisma.copilotCard.updateMany({ where: { id: body.cardId, sessionId: params.id }, data: { liked: !!(body.liked ?? true) } })
    return NextResponse.json({ ok: true })
  }
  if (body.action === "finish") {
    const summary = await finishSession(params.id, (session.user as any)?.id)
    return NextResponse.json({ ok: true, summary })
  }
  return NextResponse.json({ error: "Unknown action" }, { status: 400 })
}
