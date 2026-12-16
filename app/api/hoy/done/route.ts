export const dynamic = "force-dynamic"

import { NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { auth } from "@/lib/auth"
import { clearBellFor } from "@/lib/hoy"
import { handleShowingDone } from "@/lib/lead-flow"
import { logMyCall, closeDueCallTasks, CALL_OUTCOMES, type CallOutcome } from "@/lib/my-call"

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
  if (outcome && !CALL_OUTCOMES.includes(outcome)) {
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
  // "Listo" on an appointment that has started = it happened. Mark it
  // completed; a property visit moves the deal to Showing.
  if (appointmentId) {
    const appt = await prisma.appointment.findUnique({ where: { id: appointmentId }, select: { startTime: true, type: true, contactId: true, status: true } })
    if (appt && appt.startTime <= new Date() && appt.status !== "CANCELLED") {
      await prisma.appointment.update({ where: { id: appointmentId }, data: { status: "COMPLETED" } })
      if (appt.type === "SHOWING" && appt.contactId) {
        await handleShowingDone(appt.contactId).catch(e => console.error("[hoy] showing move failed:", e))
      }
    }
  }

  if (contactId) {
    await prisma.activity.create({
      data: {
        type: "HOY_DONE",
        title: outcome ? `Llamada desde Hoy — ${OUTCOME_LABEL[outcome]}` : "Marcado como hecho en Hoy",
        contactId,
        userId,
      },
    })
    if (outcome) {
      // Logs the call, closes today's call tasks for them, runs the lead flow.
      await logMyCall({ contactId, outcome: outcome as CallOutcome, userId })
    } else {
      await clearBellFor(contactId)
      await closeDueCallTasks(contactId)
    }
  }

  return NextResponse.json({ ok: true })
}
