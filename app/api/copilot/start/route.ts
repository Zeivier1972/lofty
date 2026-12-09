export const dynamic = "force-dynamic"

import { NextResponse } from "next/server"
import { randomBytes } from "crypto"
import { prisma } from "@/lib/prisma"
import { auth } from "@/lib/auth"
import { startTranscription } from "@/lib/copilot"

/**
 * Turn the Copiloto on for a live dialer call. Called only after the agent
 * taps "Ya avisé": she tells the client herself that the call is recorded
 * and transcribed — nothing is played to the client.
 */
export async function POST(req: Request) {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const { callSid, contactId, dialerCallId } = await req.json().catch(() => ({}))
  if (!callSid || !/^CA[0-9a-f]{32}$/i.test(String(callSid))) {
    return NextResponse.json({ error: "La llamada todavía no está conectada." }, { status: 400 })
  }

  // One session per call: tapping twice returns the same one.
  const existing = await prisma.copilotSession.findFirst({ where: { callSid, status: "ACTIVE" } })
  if (existing) return NextResponse.json({ id: existing.id })

  const s = await prisma.copilotSession.create({
    data: {
      token: randomBytes(24).toString("hex"),
      callSid,
      contactId: contactId || null,
      dialerCallId: dialerCallId || null,
      userId: (session.user as any)?.id || null,
    },
  })
  try {
    const sid = await startTranscription(s.id, callSid, s.token)
    await prisma.copilotSession.update({ where: { id: s.id }, data: { transcriptionSid: sid } })
    return NextResponse.json({ id: s.id })
  } catch (e: any) {
    const msg = e?.message || "No se pudo iniciar la transcripción"
    console.error("[copilot] start failed:", msg)
    await prisma.copilotSession.update({ where: { id: s.id }, data: { status: "ERROR", error: msg.slice(0, 500) } })
    return NextResponse.json({ error: `No se pudo activar el Copiloto: ${msg}` }, { status: 502 })
  }
}
