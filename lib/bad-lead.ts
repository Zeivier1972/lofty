import { prisma } from "@/lib/prisma"
import { pauseSofia } from "@/lib/sofia-control"

/**
 * A lead in the "Bad Leads" stage is done: nothing more should reach them and
 * nothing should ask Catherine to work them.
 *
 * Retiring one:
 *  - cancels their open tasks (pending / in progress), so they leave Tareas;
 *  - pauses Sofía for them (no automatic texts, calls, emails or DM replies)
 *    and cancels her scheduled calls;
 *  - ends every follow-up sequence (active or paused) for good, so moving
 *    them back out of the stage later does not restart old drips.
 *
 * Catherine can still write to or call them herself from the CRM. Moving the
 * lead back out of Bad Leads does NOT turn Sofía back on by itself: she uses
 * "Reactivar a Sofía" on the contact if she wants that.
 */

export const BAD_LEAD_STAGE_RX = /^bad\s*leads?$/i

export function isBadLeadStage(name: string | null | undefined): boolean {
  return BAD_LEAD_STAGE_RX.test(String(name || "").trim())
}

export async function retireBadLead(contactId: string, by = "Bad Leads"): Promise<{ tasks: number; plans: number; calls: number }> {
  const now = new Date()
  const tasks = await prisma.task.updateMany({
    where: { contactId, status: { in: ["PENDING", "IN_PROGRESS"] } },
    data: { status: "CANCELLED", completedAt: now },
  })

  const contact = await prisma.contact.findUnique({ where: { id: contactId }, select: { sofiaPausedAt: true } })
  let calls = 0
  if (contact && !contact.sofiaPausedAt) {
    const r = await pauseSofia(contactId, by, "Movido a Bad Leads: sin más seguimiento.")
    calls = r.cancelledCalls
  } else {
    calls = (await prisma.scheduledCall.updateMany({ where: { contactId, status: "PENDING" }, data: { status: "CANCELLED" } })).count
  }

  // pauseSofia leaves sequences PAUSED so they can resume; for a bad lead they
  // are finished instead.
  const plans = await prisma.smartPlanEnrollment.updateMany({
    where: { contactId, status: { in: ["ACTIVE", "PAUSED"] } },
    data: { status: "CANCELLED" },
  })

  if (tasks.count || plans.count || calls) {
    await prisma.activity.create({
      data: {
        type: "BAD_LEAD_RETIRED",
        title: "Bad Lead: sin más seguimiento",
        description: `Se cancelaron ${tasks.count} tarea(s), ${plans.count} secuencia(s) y ${calls} llamada(s) programada(s). Sofía queda en pausa.`,
        contactId,
      },
    }).catch(() => {})
  }
  return { tasks: tasks.count, plans: plans.count, calls }
}

export async function retireBadLeads(contactIds: string[], by?: string): Promise<number> {
  let n = 0
  for (const id of Array.from(new Set(contactIds))) {
    await retireBadLead(id, by).then(() => { n++ }).catch(e => console.error("[bad-lead] retire failed:", id, e))
  }
  return n
}

/**
 * Catch-all sweep: anyone sitting in Bad Leads who still has open tasks,
 * running sequences or Sofía on — however they got there (an import, the AI
 * assistant, the partner API, or before this existed). Runs from the
 * smart-plans cron, which is also what would otherwise send their next step.
 */
export async function sweepBadLeads(limit = 200): Promise<number> {
  const rows = await prisma.pipelineLead.findMany({
    where: {
      stage: { OR: [{ name: { equals: "Bad Leads", mode: "insensitive" } }, { name: { equals: "Bad Lead", mode: "insensitive" } }] },
      contact: {
        OR: [
          { sofiaPausedAt: null },
          { tasks: { some: { status: { in: ["PENDING", "IN_PROGRESS"] } } } },
          { enrollments: { some: { status: { in: ["ACTIVE", "PAUSED"] } } } },
          { scheduledCalls: { some: { status: "PENDING" } } },
        ],
      },
    },
    select: { contactId: true },
    take: limit,
  })
  return retireBadLeads(rows.map(r => r.contactId), "Bad Leads")
}
