export const dynamic = "force-dynamic"

import { NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { auth } from "@/lib/auth"
import { handleCallOutcome } from "@/lib/lead-flow"
import { clearBellFor } from "@/lib/hoy"

// "Listo" on a Hoy row. Records that Catherine handled this person (the
// HOY_DONE activity is what takes the row off the list), and, when she says
// how the call went, runs the same pipeline/Sofía follow-up as a logged call.
// body: { contactId?, taskId?, appointmentId?, milestoneId?, outcome?: "connected"|"voicemail"|"no_answer" }
const OUTCOME_LABEL: Record<string, string> = {
  connected: "contestó", voicemail: "buzón de voz", no_answer: "no contestó",
}

export async function POST(req: Request) {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const userId = (session.user?.id as string) || null

  const { contactId, taskId, appointmentId, milestoneId, outcome } = await req.json()
  if (!contactId && !taskId && !appointmentId && !milestoneId) {
    return NextResponse.json({ error: "contactId, taskId or appointmentId required" }, { status: 400 })
  }
  if (outcome && !OUTCOME_LABEL[outcome]) {
    return NextResponse.json({ error: "invalid outcome" }, { status: 400 })
  }

  if (taskId) {
    const task = await prisma.task.update({ where: { id: taskId }, data: { status: "COMPLETED", completedAt: new Date() } })
    if (!contactId) await clearBellFor(task.contactId)
  }
  // A contract date: "Listo" means the step is done (escrow received,
  // inspection finished…). It doesn't count as a call to the client.
  if (milestoneId) {
    await prisma.transactionMilestone.update({ where: { id: milestoneId }, data: { status: "COMPLETED", completedDate: new Date() } })
    return NextResponse.json({ ok: true })
  }
  // Appointments have no "completed" state; they drop off Hoy on their own
  // an hour after they start, so "Listo" on one only hides it client-side.

  if (contactId) {
    await clearBellFor(contactId)
    await prisma.activity.create({
      data: {
        type: "HOY_DONE",
        title: outcome ? `Llamada desde Hoy — ${OUTCOME_LABEL[outcome]}` : "Marcado como hecho en Hoy",
        contactId,
        userId,
      },
    })
    if (outcome) {
      await prisma.activity.create({
        data: { type: "CALL", title: "Llamada (Catherine)", description: `Llamada manual — ${outcome}`, metadata: JSON.stringify({ outcome }), contactId, userId },
      })
      await prisma.contact.update({ where: { id: contactId }, data: { lastContacted: new Date() } })
      handleCallOutcome(contactId, outcome === "connected" ? "customer-ended-call" : outcome === "voicemail" ? "voicemail" : "customer-did-not-answer", outcome === "connected" ? 60 : 0)
        .catch(e => console.error("[hoy/done] handleCallOutcome error:", e))
    }
  }

  return NextResponse.json({ ok: true })
}
