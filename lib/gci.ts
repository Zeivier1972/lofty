import { prisma } from "@/lib/prisma"
import { UNDER_CONTRACT_STATUSES } from "@/lib/transaction-flow"

// Commission goal + forecast (GCI = gross commission income, before splits).
//
// Money in a year comes from three places:
//  1. deals that CLOSED that year (real money);
//  2. deals under contract, expected to close that year (very likely);
//  3. listings and pipeline deals, weighted by how likely they are to close.
// The weights are rules of thumb, not history: the page labels them as
// estimates, and a deal's own "probability" (set on the pipeline card) wins.

const DAY = 86400000
export const DEFAULT_PCT = 3

/** Chance a deal at this stage closes, and roughly how many days until it does. */
export const STAGE_ODDS: Record<string, { p: number; days: number }> = {
  "Offer": { p: 0.5, days: 45 },
  "Showing": { p: 0.25, days: 75 },
  "Appointment Set": { p: 0.15, days: 90 },
  "Pre approval": { p: 0.15, days: 90 },
  "Hot": { p: 0.1, days: 120 },
  "Warm": { p: 0.05, days: 180 },
}
const CONTRACT_P = 0.9
const CLEAR_TO_CLOSE_P = 0.97
const LISTING_P = 0.5
const LISTING_DAYS = 90
const CONTRACT_DAYS = 30
/** Used only when there is no closed deal to learn from. */
const FALLBACK_PRICE = 400000
const FALLBACK_APPTS_PER_CLOSE = 5

export const goalKey = (year: number) => `gci_goal_${year}`

export async function getDefaultPct(): Promise<number> {
  const row = await prisma.setting.findUnique({ where: { key: "pipeline_commission_pct" } }).catch(() => null)
  const n = Number(row?.value)
  return n > 0 ? n : DEFAULT_PCT
}

export async function getGoal(year: number): Promise<number | null> {
  const row = await prisma.setting.findUnique({ where: { key: goalKey(year) } }).catch(() => null)
  const n = Number(row?.value)
  return n > 0 ? n : null
}

export async function setGoal(year: number, amount: number | null): Promise<void> {
  if (!amount) {
    await prisma.setting.deleteMany({ where: { key: goalKey(year) } })
    return
  }
  const value = String(Math.round(amount))
  await prisma.setting.upsert({ where: { key: goalKey(year) }, update: { value }, create: { key: goalKey(year), value } })
}

type TxLike = { commission: number | null; commissionPercent: number | null; salePrice: number | null; listPrice: number | null }

/** Commission on a transaction: the amount entered, else price × %. */
export function txCommission(t: TxLike, defaultPct: number): number {
  if (t.commission && t.commission > 0) return t.commission
  const price = t.salePrice || t.listPrice || 0
  const pct = t.commissionPercent && t.commissionPercent > 0 ? t.commissionPercent : defaultPct
  return (price * pct) / 100
}

export type ForecastDeal = {
  key: string
  kind: "closed" | "contract" | "listing" | "pipeline"
  contactId: string | null
  name: string
  stage: string
  commission: number
  probability: number
  expected: number
  date: string
  href: string
}

export type GciForecast = {
  year: number
  goal: number | null
  defaultPct: number
  closed: number
  contract: number
  weighted: number
  projected: number
  /** Share of the year gone (1 for past years, 0 for future ones). */
  yearElapsed: number
  /** Where she "should" be by today to stay on pace for the goal. */
  paceTarget: number | null
  gap: number | null
  avgCommission: number
  avgIsEstimate: boolean
  dealsNeeded: number | null
  apptsPerClose: number
  apptsIsEstimate: boolean
  apptsNeeded: number | null
  noPriceCount: number
  months: { month: number; closed: number; projected: number }[]
  deals: ForecastDeal[]
}

const nameOf = (c: { firstName: string; lastName: string | null } | null | undefined) =>
  c ? `${c.firstName} ${c.lastName || ""}`.trim() : ""

export async function getGciForecast(year: number, now = new Date()): Promise<GciForecast> {
  const start = new Date(Date.UTC(year, 0, 1, 5)) // midnight in Miami
  const end = new Date(Date.UTC(year + 1, 0, 1, 5))
  const inYear = (d: Date) => d >= start && d < end
  const defaultPct = await getDefaultPct()

  const [goal, closedTx, openTx, recentClosed, leads] = await Promise.all([
    getGoal(year),
    prisma.transaction.findMany({
      where: { status: "CLOSED", closeDate: { gte: start, lt: end } },
      select: { id: true, title: true, address: true, closeDate: true, commission: true, commissionPercent: true, salePrice: true, listPrice: true, contactId: true, contact: { select: { firstName: true, lastName: true } } },
    }),
    prisma.transaction.findMany({
      where: { status: { in: [...UNDER_CONTRACT_STATUSES, "ACTIVE_LISTING"] } },
      select: { id: true, title: true, address: true, status: true, closeDate: true, commission: true, commissionPercent: true, salePrice: true, listPrice: true, contactId: true, contact: { select: { firstName: true, lastName: true } } },
    }),
    prisma.transaction.findMany({
      where: { status: "CLOSED", closeDate: { gte: new Date(now.getTime() - 730 * DAY) } },
      select: { commission: true, commissionPercent: true, salePrice: true, listPrice: true, contactId: true, closeDate: true },
    }),
    prisma.pipelineLead.findMany({
      where: { stage: { name: { in: Object.keys(STAGE_ODDS) } }, contact: { isArchived: false } },
      select: { id: true, contactId: true, value: true, probability: true, expectedClose: true, commissionPct: true, stage: { select: { name: true } }, contact: { select: { firstName: true, lastName: true } } },
    }),
  ])

  const deals: ForecastDeal[] = []

  for (const t of closedTx) {
    const c = txCommission(t, defaultPct)
    deals.push({
      key: `tx-${t.id}`, kind: "closed", contactId: t.contactId, name: nameOf(t.contact) || t.title || t.address,
      stage: "Cerrado", commission: c, probability: 1, expected: c, date: (t.closeDate as Date).toISOString(), href: "/transactions",
    })
  }

  // Contacts with an open or closed transaction are counted there, not again in the pipeline.
  const txContacts = new Set<string>([...closedTx, ...openTx, ...recentClosed].map(t => t.contactId).filter((x): x is string => !!x))

  for (const t of openTx) {
    const listing = t.status === "ACTIVE_LISTING"
    const p = listing ? LISTING_P : t.status === "CLEAR_TO_CLOSE" ? CLEAR_TO_CLOSE_P : CONTRACT_P
    const when = t.closeDate && t.closeDate > now ? t.closeDate : new Date(now.getTime() + (listing ? LISTING_DAYS : CONTRACT_DAYS) * DAY)
    if (!inYear(when)) continue
    const c = txCommission(t, defaultPct)
    if (!c) continue
    deals.push({
      key: `tx-${t.id}`, kind: listing ? "listing" : "contract", contactId: t.contactId, name: nameOf(t.contact) || t.title || t.address,
      stage: listing ? "Listado activo" : t.status.replace(/_/g, " ").toLowerCase().replace(/^\w/, s => s.toUpperCase()),
      commission: c, probability: p, expected: c * p, date: when.toISOString(), href: "/transactions",
    })
  }

  let noPriceCount = 0
  const seenLead = new Set<string>()
  for (const l of leads) {
    if (txContacts.has(l.contactId) || seenLead.has(l.contactId)) continue
    seenLead.add(l.contactId)
    if (!l.value || l.value <= 0) { noPriceCount++; continue }
    const odds = STAGE_ODDS[l.stage.name]
    const p = l.probability != null && l.probability > 0 ? Math.min(l.probability, 100) / 100 : odds.p
    const when = l.expectedClose && l.expectedClose > now ? l.expectedClose : new Date(now.getTime() + odds.days * DAY)
    if (!inYear(when)) continue
    const c = (l.value * (l.commissionPct && l.commissionPct > 0 ? l.commissionPct : defaultPct)) / 100
    deals.push({
      key: `lead-${l.id}`, kind: "pipeline", contactId: l.contactId, name: nameOf(l.contact),
      stage: l.stage.name, commission: c, probability: p, expected: c * p, date: when.toISOString(), href: `/contacts/${l.contactId}`,
    })
  }

  const sum = (k: ForecastDeal["kind"][]) => deals.filter(d => k.includes(d.kind)).reduce((t, d) => t + d.expected, 0)
  const closed = sum(["closed"])
  const contract = sum(["contract"])
  const weighted = sum(["listing", "pipeline"])
  const projected = closed + contract + weighted

  const yearElapsed = Math.max(0, Math.min(1, (now.getTime() - start.getTime()) / (end.getTime() - start.getTime())))
  const paceTarget = goal ? goal * yearElapsed : null

  // Average commission per closed deal (last 2 years), or an estimate.
  const recentComms = recentClosed.map(t => txCommission(t, defaultPct)).filter(c => c > 0)
  const avgIsEstimate = recentComms.length < 2
  const avgCommission = avgIsEstimate
    ? (FALLBACK_PRICE * defaultPct) / 100
    : recentComms.reduce((a, b) => a + b, 0) / recentComms.length

  // Appointments per closed deal over the last year, or an estimate.
  const yearAgo = new Date(now.getTime() - 365 * DAY)
  const [apptCount, closeCount] = await Promise.all([
    prisma.appointment.count({ where: { startTime: { gte: yearAgo, lte: now }, status: { not: "CANCELLED" }, contactId: { not: null } } }),
    prisma.transaction.count({ where: { status: "CLOSED", closeDate: { gte: yearAgo } } }),
  ])
  const apptsIsEstimate = closeCount < 3 || apptCount < closeCount
  const apptsPerClose = apptsIsEstimate ? FALLBACK_APPTS_PER_CLOSE : Math.round((apptCount / closeCount) * 10) / 10

  const gap = goal ? Math.max(0, goal - closed - contract) : null
  const dealsNeeded = gap != null ? Math.ceil(gap / Math.max(avgCommission, 1)) : null
  const apptsNeeded = dealsNeeded != null ? Math.ceil(dealsNeeded * apptsPerClose) : null

  const months = Array.from({ length: 12 }, (_, m) => ({ month: m + 1, closed: 0, projected: 0 }))
  for (const d of deals) {
    const m = new Date(new Date(d.date).getTime() - 5 * 3600000).getUTCMonth()
    if (d.kind === "closed") months[m].closed += d.expected
    else months[m].projected += d.expected
  }

  deals.sort((a, b) => (a.kind === "closed" ? 1 : 0) - (b.kind === "closed" ? 1 : 0) || b.expected - a.expected)

  return {
    year, goal, defaultPct, closed, contract, weighted, projected, yearElapsed, paceTarget, gap,
    avgCommission, avgIsEstimate, dealsNeeded, apptsPerClose, apptsIsEstimate, apptsNeeded, noPriceCount, months, deals,
  }
}

/** Current year in Miami. */
export function miamiYear(now = new Date()): number {
  return new Date(now.getTime() - 5 * 3600000).getUTCFullYear()
}

/** One line for Hoy and the morning email, or null when no goal is set. */
export function gciSummaryLine(f: GciForecast): string | null {
  if (!f.goal) return null
  const k = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`
  const pct = Math.round(((f.closed) / f.goal) * 100)
  return `Meta ${f.year}: ${k(f.closed)} cobrado de ${k(f.goal)} (${pct}%) · ${k(f.contract)} bajo contrato · proyección ${k(f.projected)}`
}
