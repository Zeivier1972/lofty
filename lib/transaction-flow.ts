import { prisma } from "@/lib/prisma"

// What happens around a contract, so no deadline or closing slips:
//  • Under contract → the standard Florida contract checklist is added to the
//    transaction (escrow, inspection, financing, closing…) with estimated
//    dates, and the client's pipeline deal moves to "Under Contract".
//  • Dates change → the checklist's open items move with them.
//  • Closed → the client becomes a past client (home anniversary emails start),
//    buyer drips and queued Sofía calls stop, the pipeline deal moves to
//    Closed, and Catherine gets review/referral follow-up tasks.
// The daily alert (app/api/cron/transaction-deadlines) and Hoy read the
// checklist dates.

export const UNDER_CONTRACT_STATUSES = ["UNDER_CONTRACT", "PENDING", "INSPECTION", "APPRAISAL", "CLEAR_TO_CLOSE"]
const TZ = "America/New_York"
const DAY = 86400000

/** "YYYY-MM-DD" of a moment, in Miami time. */
export function etDay(d: Date): string {
  return d.toLocaleDateString("en-CA", { timeZone: TZ })
}

/** Whole days from today (Miami) to the day of `d`; negative = past. */
export function daysUntil(d: Date, now = new Date()): number {
  return Math.round((Date.parse(etDay(d)) - Date.parse(etDay(now))) / DAY)
}

/**
 * A date from a form. A bare "YYYY-MM-DD" (an <input type="date">) becomes
 * noon Miami time: `new Date("2026-12-15")` is UTC midnight, which is the
 * evening of the 14th in Miami and showed every contract date a day early.
 */
export function parseDay(v: unknown): Date | null {
  if (v === null || v === undefined || v === "") return null
  const s = String(v)
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return new Date(`${s}T16:00:00.000Z`)
  const d = new Date(s)
  return isNaN(d.getTime()) ? null : d
}

/** Noon Miami time on the given Miami day, so the date never shifts a day. */
function noonET(dayStr: string): Date {
  return new Date(`${dayStr}T16:00:00.000Z`)
}
function shift(base: Date, days: number): Date {
  return noonET(etDay(new Date(Date.parse(`${etDay(base)}T12:00:00Z`) + days * DAY)))
}

// Default periods of the Florida Realtors/Florida Bar "AS IS" contract
// (the most used residential contract in Miami). Catherine edits a date if
// her contract says otherwise; the note on each item says it's an estimate.
type Rule =
  | { key: string; name: string; from: "contract"; days: number }
  | { key: string; name: string; from: "close"; days: number }
  | { key: string; name: string; from: "escrow" }

const CHECKLIST: Rule[] = [
  { key: "escrow", name: "Depósito de garantía (escrow) entregado", from: "escrow" },
  { key: "loan-app", name: "Solicitud de préstamo enviada", from: "contract", days: 5 },
  { key: "inspection", name: "Fin del período de inspección", from: "contract", days: 15 },
  { key: "appraisal", name: "Avalúo (appraisal) recibido", from: "contract", days: 21 },
  { key: "loan-approval", name: "Aprobación del préstamo (fin de contingencia de financiamiento)", from: "contract", days: 30 },
  { key: "title", name: "Compromiso de título revisado", from: "close", days: -10 },
  { key: "walkthrough", name: "Recorrido final (walk-through)", from: "close", days: -1 },
  { key: "closing", name: "Cierre", from: "close", days: 0 },
]

export const AUTO_NOTE = "Fecha estimada con los plazos estándar del contrato FR/BAR AS IS. Verifica la fecha real en tu contrato."
const autoNote = (key: string) => `AUTO:${key} · ${AUTO_NOTE}`
const autoKey = (notes: string | null) => notes?.match(/^AUTO:([a-z-]+)/)?.[1] ?? null

type TxDates = { contractDate: Date | null; closeDate: Date | null; earnestMoneyDueDate: Date | null }

function ruleDate(r: Rule, tx: TxDates): Date | null {
  if (r.from === "escrow") {
    if (tx.earnestMoneyDueDate) return noonET(etDay(tx.earnestMoneyDueDate))
    return tx.contractDate ? shift(tx.contractDate, 3) : null
  }
  if (r.from === "contract") return tx.contractDate ? shift(tx.contractDate, r.days) : null
  return tx.closeDate ? shift(tx.closeDate, r.days) : null
}

/**
 * Add the contract checklist if the transaction has none yet. A closing-date
 * item without a closing date is still added (no date) so it's visible.
 * Returns how many items were created.
 */
export async function ensureChecklist(txId: string): Promise<number> {
  const tx = await prisma.transaction.findUnique({
    where: { id: txId },
    select: { contractDate: true, closeDate: true, earnestMoneyDueDate: true, _count: { select: { milestones: true } } },
  })
  if (!tx || tx._count.milestones > 0) return 0
  // Listed in date order (items without a date last).
  const rows = CHECKLIST.map(r => ({ r, due: ruleDate(r, tx) }))
    .sort((a, b) => (a.due?.getTime() ?? Infinity) - (b.due?.getTime() ?? Infinity))
  await prisma.transactionMilestone.createMany({
    data: rows.map(({ r, due }, i) => ({
      transactionId: txId,
      name: r.name,
      dueDate: due,
      notes: autoNote(r.key),
      order: i,
    })),
  })
  return CHECKLIST.length
}

/** Move the open checklist items when the contract, closing or escrow date changes. */
export async function recomputeChecklist(txId: string): Promise<void> {
  const tx = await prisma.transaction.findUnique({
    where: { id: txId },
    select: { contractDate: true, closeDate: true, earnestMoneyDueDate: true, milestones: { select: { id: true, notes: true, status: true } } },
  })
  if (!tx) return
  for (const m of tx.milestones) {
    if (m.status === "COMPLETED") continue
    const rule = CHECKLIST.find(r => r.key === autoKey(m.notes))
    if (!rule) continue
    await prisma.transactionMilestone.update({ where: { id: m.id }, data: { dueDate: ruleDate(rule, tx) } })
  }
}

/** Move the contact's pipeline deal(s) to the first stage whose name matches. */
async function moveDeal(contactId: string, patterns: RegExp[]): Promise<string | null> {
  const leads = await prisma.pipelineLead.findMany({
    where: { contactId },
    select: { id: true, stageId: true, stage: { select: { pipelineId: true } } },
  })
  let moved: string | null = null
  for (const lead of leads) {
    const stages = await prisma.pipelineStage.findMany({ where: { pipelineId: lead.stage.pipelineId }, select: { id: true, name: true } })
    let target: { id: string; name: string } | undefined
    for (const rx of patterns) {
      target = stages.find(s => rx.test(s.name.trim()))
      if (target) break
    }
    if (!target || target.id === lead.stageId) continue
    await prisma.pipelineLead.update({ where: { id: lead.id }, data: { stageId: target.id, enteredAt: new Date() } })
    moved = target.name
  }
  return moved
}

const UNDER_CONTRACT_STAGE = [/^under\s*contract$/i, /bajo\s*contrato/i, /^pending$/i, /pendiente/i, /under\s*contract/i]
const CLOSED_STAGE = [/^closed$/i, /^cerrad[oa]s?$/i, /^won$/i, /^ganad[oa]s?$/i, /closed|cerrad|won/i]

export interface FlowResult { checklist: number; stage: string | null; tasks: number; stopped: number }

/**
 * Run after a transaction is created or its status changes. `prevStatus` is
 * null on create. Safe to call twice: every step checks before it acts.
 */
export async function onTransactionStatus(txId: string, prevStatus: string | null): Promise<FlowResult> {
  const out: FlowResult = { checklist: 0, stage: null, tasks: 0, stopped: 0 }
  const tx = await prisma.transaction.findUnique({
    where: { id: txId },
    select: {
      id: true, status: true, type: true, address: true, contractDate: true, closeDate: true, contactId: true, agentId: true,
      contact: { select: { firstName: true, lastName: true } },
    },
  })
  if (!tx || tx.status === prevStatus) return out
  const who = tx.contact ? `${tx.contact.firstName} ${tx.contact.lastName || ""}`.trim() : null

  if (UNDER_CONTRACT_STATUSES.includes(tx.status)) {
    // The checklist counts from the contract date; use today when it's missing.
    if (!tx.contractDate) await prisma.transaction.update({ where: { id: txId }, data: { contractDate: noonET(etDay(new Date())) } })
    out.checklist = await ensureChecklist(txId)
    if (tx.contactId) out.stage = await moveDeal(tx.contactId, UNDER_CONTRACT_STAGE)
    if (tx.contactId && (out.checklist || out.stage)) {
      await prisma.activity.create({
        data: {
          type: "TRANSACTION",
          title: `Bajo contrato: ${tx.address}`,
          description: [
            out.checklist ? `Se agregó la lista de fechas del contrato (${out.checklist} pasos).` : "",
            out.stage ? `Pipeline → ${out.stage}.` : "",
          ].filter(Boolean).join(" "),
          contactId: tx.contactId,
        },
      }).catch(() => {})
    }
  }

  if (tx.status === "CLOSED") {
    // Marked closed with no closing date, or before the planned one: it closed today.
    const today = noonET(etDay(new Date()))
    const closedAt = tx.closeDate && daysUntil(tx.closeDate) <= 0 ? tx.closeDate : today
    if (closedAt !== tx.closeDate) await prisma.transaction.update({ where: { id: txId }, data: { closeDate: closedAt } })

    if (tx.contactId) {
      const bought = tx.type === "BUYER" || tx.type === "DUAL"
      await prisma.contact.update({
        where: { id: tx.contactId },
        // homeClosedAt drives the yearly home-anniversary email (cron/soi-check)
        // and the "likely to sell" insight; only buyers have a new home.
        data: { status: "PAST_CLIENT", ...(bought && { homeClosedAt: closedAt }) },
      })

      // They're done shopping: stop buyer drips and queued Sofía calls.
      const plans = await prisma.smartPlanEnrollment.updateMany({
        where: { contactId: tx.contactId, status: { in: ["ACTIVE", "PAUSED"] } },
        data: { status: "COMPLETED", completedAt: new Date() },
      })
      const calls = await prisma.scheduledCall.updateMany({
        where: { contactId: tx.contactId, status: "PENDING" },
        data: { status: "CANCELLED" },
      })
      out.stopped = plans.count + calls.count

      out.stage = await moveDeal(tx.contactId, CLOSED_STAGE)

      // Past clients are the cheapest next deal: a review now, referrals later.
      const first = tx.contact?.firstName || "el cliente"
      const existing = await prisma.task.count({ where: { contactId: tx.contactId, title: { startsWith: "Post-cierre:" } } })
      if (existing === 0) {
        const now = new Date()
        await prisma.task.createMany({
          data: [
            {
              title: `Post-cierre: llama a ${first} para felicitarle por su casa y pídele una reseña en Google`,
              description: `Cerró ${tx.address}. Una reseña recién cerrado es la que más convierte.`,
              dueDate: shift(now, 3), priority: "HIGH", type: "CALL", contactId: tx.contactId, assignedToId: tx.agentId,
            },
            {
              title: `Post-cierre: pregúntale a ${first} si conoce a alguien que quiera comprar o vender`,
              description: `Un mes después del cierre de ${tx.address}. Pide 1-2 nombres concretos.`,
              dueDate: shift(now, 30), priority: "MEDIUM", type: "CALL", contactId: tx.contactId, assignedToId: tx.agentId,
            },
            {
              title: `Post-cierre: check-in de 6 meses con ${first}`,
              description: `¿Cómo va la casa? Ofrece un análisis de valor gratis y vuelve a pedir referidos.`,
              dueDate: shift(now, 182), priority: "LOW", type: "CALL", contactId: tx.contactId, assignedToId: tx.agentId,
            },
          ],
        })
        out.tasks = 3
      }

      await prisma.activity.create({
        data: {
          type: "TRANSACTION",
          title: `🎉 Cerrado: ${tx.address}`,
          description: [
            "Ahora es cliente pasado.",
            bought ? "Recibirá el email de aniversario de su casa cada año." : "",
            out.stopped ? `Se detuvieron ${out.stopped} secuencia(s)/llamada(s) automática(s).` : "",
            out.stage ? `Pipeline → ${out.stage}.` : "",
            out.tasks ? "Se crearon 3 tareas de seguimiento (reseña, referidos, 6 meses)." : "",
          ].filter(Boolean).join(" "),
          contactId: tx.contactId,
        },
      }).catch(() => {})
    }

    await prisma.aINotification.create({
      data: {
        type: "TRANSACTION_CLOSED",
        title: `🎉 Cerrado: ${tx.address}`,
        body: who ? `${who} ya es cliente pasado. Tareas de reseña y referidos creadas.` : "Vincula un cliente para activar el seguimiento post-cierre.",
        priority: "MEDIUM",
        contactId: tx.contactId,
      },
    }).catch(() => {})
  }

  return out
}

export interface DueItem {
  milestoneId: string
  name: string
  dueDate: Date
  days: number
  transactionId: string
  address: string
  contactId: string | null
  clientName: string | null
  phone: string | null
  email: string | null
  doNotText: boolean
}

/** Open checklist items due within `withinDays` (overdue included) on live contracts. */
export async function getDueItems(withinDays: number, now = new Date()): Promise<DueItem[]> {
  const until = new Date(now.getTime() + (withinDays + 1) * DAY)
  const rows = await prisma.transactionMilestone.findMany({
    where: {
      status: { not: "COMPLETED" },
      dueDate: { not: null, lte: until },
      transaction: { status: { in: UNDER_CONTRACT_STATUSES } },
    },
    orderBy: { dueDate: "asc" },
    take: 50,
    select: {
      id: true, name: true, dueDate: true,
      transaction: {
        select: {
          id: true, address: true,
          contact: { select: { id: true, firstName: true, lastName: true, phone: true, email: true, doNotText: true } },
        },
      },
    },
  })
  return rows
    .map(m => {
      const c = m.transaction.contact
      return {
        milestoneId: m.id,
        name: m.name,
        dueDate: m.dueDate!,
        days: daysUntil(m.dueDate!, now),
        transactionId: m.transaction.id,
        address: m.transaction.address,
        contactId: c?.id ?? null,
        clientName: c ? `${c.firstName} ${c.lastName || ""}`.trim() : null,
        phone: c?.phone ?? null,
        email: c?.email ?? null,
        doNotText: !!c?.doNotText,
      }
    })
    .filter(i => i.days <= withinDays)
}

export function dueLabel(days: number): string {
  if (days < 0) return `venció hace ${-days} día${days === -1 ? "" : "s"}`
  if (days === 0) return "vence HOY"
  if (days === 1) return "vence mañana"
  return `vence en ${days} días`
}
