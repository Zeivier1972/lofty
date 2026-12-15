export const dynamic = "force-dynamic"

import { NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { logMyCall, CALL_OUTCOMES, type CallOutcome } from "@/lib/my-call"

// POST: log a call Catherine made herself and run the lead flow.
// body: { outcome: "connected"|"voicemail"|"no_answer", note?: string, callerName?: string }
export async function POST(req: Request, { params }: { params: { id: string } }) {
  // Logged-in users only: a call log moves the lead through the pipeline and
  // starts Sofía's follow-up, so an anonymous request must not be able to.
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  try {
    const { outcome, note, callerName } = await req.json()
    if (!CALL_OUTCOMES.includes(outcome)) {
      return NextResponse.json({ error: "invalid outcome" }, { status: 400 })
    }
    const exists = await prisma.contact.findUnique({ where: { id: params.id }, select: { id: true } })
    if (!exists) return NextResponse.json({ error: "Not found" }, { status: 404 })
    await logMyCall({
      contactId: params.id,
      outcome: outcome as CallOutcome,
      note: typeof note === "string" ? note : null,
      callerName: typeof callerName === "string" && callerName.trim() ? callerName.trim() : undefined,
      userId: (session.user?.id as string) || null,
    })
    return NextResponse.json({ logged: true })
  } catch (e: any) {
    console.error("[log-call] error:", e)
    return NextResponse.json({ error: "Failed to log call" }, { status: 500 })
  }
}
