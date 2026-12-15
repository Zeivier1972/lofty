import { prisma } from "@/lib/prisma"
import { handleCallOutcome } from "@/lib/lead-flow"
import { clearBellFor } from "@/lib/hoy"
import { etDay } from "@/lib/transaction-flow"

export type CallOutcome = "connected" | "voicemail" | "no_answer"
export const CALL_OUTCOMES: CallOutcome[] = ["connected", "voicemail", "no_answer"]
const OUTCOME_LABEL: Record<CallOutcome, string> = {
  connected: "contestó", voicemail: "buzón de voz", no_answer: "no contestó",
}

/**
 * Catherine closed every open call task for this person that was due today or
 * earlier: she just handled them, so those tasks would only bring the same
 * person back to Hoy. Tasks for later dates stay.
 */
export async function closeDueCallTasks(contactId: string, exceptTaskId?: string): Promise<number> {
  const end = new Date(`${etDay(new Date())}T23:59:59.999-05:00`)
  const r = await prisma.task.updateMany({
    where: {
      contactId, type: "CALL", status: { in: ["PENDING", "IN_PROGRESS"] }, dueDate: { lte: end },
      ...(exceptTaskId && { id: { not: exceptTaskId } }),
    },
    data: { status: "COMPLETED", completedAt: new Date() },
  })
  return r.count
}

/**
 * A call Catherine made herself (from her phone, Hoy, the contact page or
 * Mensajes). Logs it on the contact's timeline, closes today's call tasks for
 * them, and runs the pipeline/Sofía follow-up as a call she made — so she
 * gets no "urgent follow-up" task for someone she just talked to.
 */
export async function logMyCall(opts: {
  contactId: string
  outcome: CallOutcome
  userId: string | null
  note?: string | null
  callerName?: string
}): Promise<void> {
  const { contactId, outcome, userId } = opts
  const label = OUTCOME_LABEL[outcome]
  await prisma.activity.create({
    data: {
      type: "CALL",
      title: `Llamada (${opts.callerName || "Catherine"}) — ${label}`,
      description: opts.note?.trim() || null,
      metadata: JSON.stringify({ outcome }),
      contactId,
      userId,
    },
  })
  await prisma.contact.update({ where: { id: contactId }, data: { lastContacted: new Date() } })
  await closeDueCallTasks(contactId)
  await clearBellFor(contactId)
  const endedReason =
    outcome === "connected" ? "customer-ended-call" :
    outcome === "voicemail" ? "voicemail" :
    "customer-did-not-answer"
  handleCallOutcome(contactId, endedReason, outcome === "connected" ? 60 : 0, true)
    .catch(e => console.error("[my-call] handleCallOutcome error:", e))
}
