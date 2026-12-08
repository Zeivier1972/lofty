/**
 * Call report: every call in a period — Catherine's dialer calls, Sofía's AI
 * calls and calls logged by hand — with who answered, who didn't, who is
 * interested, and how that ties back to the lead source / campaign and to
 * appointments and deals. One engine for the Reports page, Aria and Muse, so
 * all three always tell the same story.
 *
 * Days are Miami days (America/New_York).
 */

import { prisma } from "@/lib/prisma"

export const TZ = "America/New_York"

export type Outcome = "answered" | "voicemail" | "no_answer" | "busy" | "failed" | "unknown"
export type Interest = "appointment" | "callback" | "not_interested" | "unclassified" | null
export type Caller = "Catherine" | "Sofía (IA)" | "Manual"

export interface CallRow {
  id: string
  at: string // ISO
  caller: Caller
  contactId: string | null
  name: string
  phone: string
  international: boolean
  outcome: Outcome
  disposition: string | null
  interest: Interest
  durationSec: number
  summary: string | null
  source: string
  tags: string[]
}

export interface Bucket {
  key: string
  dials: number
  contacts: number
  answered: number
  voicemail: number
  noAnswer: number
  appointments: number
  callbacks: number
  notInterested: number
  connectRate: number // answered / dials
  interestRate: number // (appointments + callbacks) / answered
  /** Who is behind the numbers (campaign/source/caller tables only): one row per lead. */
  people?: { answered: Person[]; notAnswered: Person[] }
}

export interface Person {
  contactId: string
  name: string
  phone: string
  interest: Interest
}

export interface FollowUp {
  contactId: string
  name: string
  phone: string | null
  detail: string
}

export interface CallReport {
  period: { label: string; from: string; to: string; days: number }
  totals: Bucket & {
    talkMinutes: number
    avgTalkSec: number
    international: number
    unknown: number
    failed: number
  }
  byCaller: Bucket[]
  byDay: Bucket[]
  byHour: (Bucket & { hour: number })[]
  bestHours: { hour: string; dials: number; connectRate: number }[]
  bySource: Bucket[]
  byTag: Bucket[]
  speedToLead: {
    newLeads: number
    calledWithin5Min: number
    calledWithin1Hour: number
    calledSameDay: number
    neverCalled: number
    medianMinutes: number | null
    bySource: { key: string; newLeads: number; called: number; medianMinutes: number | null }[]
  }
  funnel: { contactsCalled: number; reached: number; interested: number; withAppointment: number; underContract: number; closed: number }
  followUps: {
    callbacksPending: FollowUp[]
    answeredNoNextStep: FollowUp[]
    neverReached: FollowUp[]
    newNotCalled: FollowUp[]
  }
  calls: CallRow[]
  notes: string[]
}

// ── Dates ────────────────────────────────────────────────────────────────────

function ymdInTz(d: Date): string {
  return d.toLocaleDateString("en-CA", { timeZone: TZ })
}

/** UTC instant of 00:00 Miami time on the given YYYY-MM-DD. */
export function tzMidnight(ymd: string): Date {
  const [y, m, d] = ymd.split("-").map(Number)
  const guess = new Date(Date.UTC(y, m - 1, d, 5))
  const asTz = new Date(guess.toLocaleString("en-US", { timeZone: TZ }))
  const asUtc = new Date(guess.toLocaleString("en-US", { timeZone: "UTC" }))
  const offsetMs = asUtc.getTime() - asTz.getTime()
  return new Date(Date.UTC(y, m - 1, d) + offsetMs)
}

function addDays(ymd: string, n: number): string {
  const [y, m, d] = ymd.split("-").map(Number)
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10)
}

function hourInTz(d: Date): number {
  return Number(d.toLocaleString("en-US", { timeZone: TZ, hour: "numeric", hour12: false })) % 24
}

export type Period = "today" | "yesterday" | "7d" | "30d" | "90d"

/** Resolve a named period or a from/to pair (YYYY-MM-DD, inclusive, max 92 days). */
export function resolvePeriod(p?: { period?: string | null; from?: string | null; to?: string | null }) {
  const today = ymdInTz(new Date())
  const isYmd = (s?: string | null) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s)
  let fromYmd: string, toYmd: string, label: string
  if (isYmd(p?.from)) {
    fromYmd = p!.from!
    toYmd = isYmd(p?.to) ? p!.to! : today
    if (toYmd < fromYmd) [fromYmd, toYmd] = [toYmd, fromYmd]
    label = fromYmd === toYmd ? fromYmd : `${fromYmd} a ${toYmd}`
  } else {
    switch (p?.period) {
      case "yesterday": fromYmd = toYmd = addDays(today, -1); label = "Ayer"; break
      case "7d": fromYmd = addDays(today, -6); toYmd = today; label = "Últimos 7 días"; break
      case "30d": fromYmd = addDays(today, -29); toYmd = today; label = "Últimos 30 días"; break
      case "90d": fromYmd = addDays(today, -89); toYmd = today; label = "Últimos 90 días"; break
      default: fromYmd = toYmd = today; label = "Hoy"
    }
  }
  // Cap the window so one request can't scan years of calls.
  if (addDays(fromYmd, 91) < toYmd) fromYmd = addDays(toYmd, -91)
  const from = tzMidnight(fromYmd)
  const to = tzMidnight(addDays(toYmd, 1))
  const days = Math.round((to.getTime() - from.getTime()) / 86400000)
  return { from, to, fromYmd, toYmd, label, days }
}

// ── Classification ───────────────────────────────────────────────────────────

const ANSWERED_DISPOSITIONS = new Set(["REACHED", "NOT_INTERESTED", "CALLBACK", "APPOINTMENT"])

function dialerOutcome(status: string, disposition: string | null): Outcome {
  if (disposition) {
    if (ANSWERED_DISPOSITIONS.has(disposition)) return "answered"
    if (disposition === "VOICEMAIL") return "voicemail"
    if (disposition === "NO_ANSWER") return "no_answer"
    if (disposition === "BUSY") return "busy"
  }
  switch (status) {
    case "COMPLETED": case "ANSWERED": case "IN_PROGRESS": return "answered"
    case "NO_ANSWER": return "no_answer"
    case "BUSY": return "busy"
    case "FAILED": return "failed"
    default: return "unknown"
  }
}

function manualOutcome(description: string | null, metadata: string | null): Outcome {
  let o: string | undefined
  try { o = metadata ? JSON.parse(metadata)?.outcome : undefined } catch { /* ignore */ }
  if (!o) o = (description || "").match(/Llamada manual — (\w+)/)?.[1]
  if (o === "connected") return "answered"
  if (o === "voicemail") return "voicemail"
  if (o === "no_answer") return "no_answer"
  return "unknown"
}

function isInternational(phone: string): boolean {
  const p = phone.replace(/[^\d+]/g, "")
  if (!p.startsWith("+")) return p.replace(/\D/g, "").length > 11
  return !p.startsWith("+1")
}

function emptyBucket(key: string): Bucket {
  return { key, dials: 0, contacts: 0, answered: 0, voicemail: 0, noAnswer: 0, appointments: 0, callbacks: 0, notInterested: 0, connectRate: 0, interestRate: 0 }
}

// Strongest interest wins when one lead was called several times.
const INTEREST_RANK: Record<string, number> = { appointment: 4, callback: 3, not_interested: 2, unclassified: 1 }

function aggregate(rows: CallRow[], keyOf: (r: CallRow) => string | string[], withPeople = false): Bucket[] {
  const map = new Map<string, { b: Bucket; contacts: Set<string>; people: Map<string, Person & { answered: boolean }> }>()
  for (const r of rows) {
    const keys = keyOf(r)
    for (const k of Array.isArray(keys) ? keys : [keys]) {
      let e = map.get(k)
      if (!e) { e = { b: emptyBucket(k), contacts: new Set(), people: new Map() }; map.set(k, e) }
      addTo(e.b, r)
      e.contacts.add(r.contactId || r.phone)
      if (withPeople && r.contactId) {
        const prev = e.people.get(r.contactId)
        const answered = r.outcome === "answered"
        if (!prev) e.people.set(r.contactId, { contactId: r.contactId, name: r.name, phone: r.phone, interest: r.interest, answered })
        else {
          prev.answered = prev.answered || answered
          if ((INTEREST_RANK[r.interest || ""] || 0) > (INTEREST_RANK[prev.interest || ""] || 0)) prev.interest = r.interest
        }
      }
    }
  }
  return Array.from(map.values()).map(({ b, contacts, people }) => {
    const out = finish({ ...b, contacts: contacts.size })
    if (withPeople) {
      const list = Array.from(people.values())
      const strip = ({ answered: _a, ...p }: Person & { answered: boolean }) => p
      out.people = {
        answered: list.filter(p => p.answered).map(strip),
        notAnswered: list.filter(p => !p.answered).map(strip),
      }
    }
    return out
  })
}

function addTo(b: Bucket, r: CallRow) {
  b.dials++
  if (r.outcome === "answered") b.answered++
  if (r.outcome === "voicemail") b.voicemail++
  if (r.outcome === "no_answer" || r.outcome === "busy") b.noAnswer++
  if (r.interest === "appointment") b.appointments++
  if (r.interest === "callback") b.callbacks++
  if (r.interest === "not_interested") b.notInterested++
}

function finish(b: Bucket): Bucket {
  const pct = (n: number, d: number) => (d > 0 ? Math.round((n / d) * 1000) / 10 : 0)
  return { ...b, connectRate: pct(b.answered, b.dials), interestRate: pct(b.appointments + b.callbacks, b.answered) }
}

const median = (xs: number[]) => {
  if (!xs.length) return null
  const s = [...xs].sort((a, b) => a - b)
  const m = Math.floor(s.length / 2)
  return Math.round(s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2)
}

const fullName = (c: { firstName?: string | null; lastName?: string | null } | null | undefined) =>
  c ? [c.firstName, c.lastName].filter(Boolean).join(" ").trim() || "Sin nombre" : "Desconocido"

// ── Build ────────────────────────────────────────────────────────────────────

const contactSelect = {
  id: true, firstName: true, lastName: true, phone: true, source: true, doNotCall: true, createdAt: true,
  tags: { select: { tag: { select: { name: true } } } },
} as const

export async function buildCallReport(opts?: { period?: string | null; from?: string | null; to?: string | null; maxCalls?: number }): Promise<CallReport> {
  const P = resolvePeriod(opts)
  const range = { gte: P.from, lt: P.to }

  const [dialerCalls, manualCalls] = await Promise.all([
    prisma.dialerCall.findMany({
      where: { createdAt: range, status: { not: "QUEUED" } },
      select: {
        id: true, createdAt: true, startedAt: true, status: true, disposition: true, duration: true, phoneNumber: true,
        agentId: true, aiSummary: true, notes: true, contactId: true, contact: { select: contactSelect },
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.activity.findMany({
      where: { type: "CALL", createdAt: range, title: { startsWith: "Llamada (" } },
      select: { id: true, createdAt: true, description: true, metadata: true, contactId: true, contact: { select: contactSelect } },
      orderBy: { createdAt: "desc" },
    }),
  ])

  type C = NonNullable<(typeof dialerCalls)[number]["contact"]>
  const contacts = new Map<string, C>()
  for (const c of [...dialerCalls, ...manualCalls]) if (c.contact) contacts.set(c.contact.id, c.contact)
  const contactIds = Array.from(contacts.keys())

  // Appointments created for these contacts from the period start onward:
  // a call that is followed by a booked appointment within 7 days counts as
  // having produced it (that is how Sofía's AI calls, which have no manual
  // disposition, still get credit).
  const [appts, txs] = await Promise.all([
    contactIds.length
      ? prisma.appointment.findMany({ where: { contactId: { in: contactIds }, createdAt: { gte: P.from } }, select: { contactId: true, createdAt: true } })
      : Promise.resolve([] as { contactId: string | null; createdAt: Date }[]),
    contactIds.length
      ? prisma.transaction.findMany({ where: { contactId: { in: contactIds } }, select: { contactId: true, status: true } })
      : Promise.resolve([] as { contactId: string | null; status: string }[]),
  ])
  const apptsBy = new Map<string, Date[]>()
  for (const a of appts) if (a.contactId) (apptsBy.get(a.contactId) || apptsBy.set(a.contactId, []).get(a.contactId)!).push(a.createdAt)
  const hadApptAfter = (contactId: string | null, at: Date) =>
    !!contactId && (apptsBy.get(contactId) || []).some(d => d >= new Date(at.getTime() - 5 * 60000) && d <= new Date(at.getTime() + 7 * 86400000))

  const tagNames = (c?: C | null) => (c?.tags || []).map(t => t.tag?.name).filter((n): n is string => !!n && !/^ticket:/i.test(n))

  const rows: CallRow[] = []
  for (const d of dialerCalls) {
    const at = d.startedAt || d.createdAt
    const outcome = dialerOutcome(d.status, d.disposition)
    let interest: Interest = null
    if (d.disposition === "APPOINTMENT") interest = "appointment"
    else if (d.disposition === "CALLBACK") interest = "callback"
    else if (d.disposition === "NOT_INTERESTED") interest = "not_interested"
    else if (outcome === "answered") {
      interest = hadApptAfter(d.contactId, at) ? "appointment" : d.contact?.doNotCall ? "not_interested" : "unclassified"
    }
    rows.push({
      id: d.id, at: at.toISOString(), caller: d.agentId ? "Catherine" : "Sofía (IA)",
      contactId: d.contactId, name: fullName(d.contact), phone: d.phoneNumber, international: isInternational(d.phoneNumber),
      outcome, disposition: d.disposition, interest, durationSec: outcome === "answered" ? d.duration || 0 : 0,
      summary: (d.aiSummary || d.notes || "").slice(0, 280) || null,
      source: d.contact?.source || "Sin fuente", tags: tagNames(d.contact),
    })
  }
  for (const m of manualCalls) {
    const outcome = manualOutcome(m.description, m.metadata)
    const phone = m.contact?.phone || ""
    const note = (m.description || "").startsWith("Llamada manual — ") ? null : m.description
    rows.push({
      id: m.id, at: m.createdAt.toISOString(), caller: "Manual",
      contactId: m.contactId, name: fullName(m.contact), phone, international: phone ? isInternational(phone) : false,
      outcome, disposition: null,
      interest: outcome === "answered" ? (hadApptAfter(m.contactId, m.createdAt) ? "appointment" : m.contact?.doNotCall ? "not_interested" : "unclassified") : null,
      durationSec: 0, summary: note ? note.slice(0, 280) : null,
      source: m.contact?.source || "Sin fuente", tags: tagNames(m.contact),
    })
  }
  rows.sort((a, b) => b.at.localeCompare(a.at))

  // ── Aggregates ──
  const all = aggregate(rows, () => "total")[0] || finish(emptyBucket("total"))
  const answeredRows = rows.filter(r => r.outcome === "answered")
  const talkSec = answeredRows.reduce((s, r) => s + r.durationSec, 0)
  const timedAnswered = answeredRows.filter(r => r.durationSec > 0)

  const byDay: Bucket[] = []
  for (let i = 0; i < P.days; i++) {
    const ymd = addDays(P.fromYmd, i)
    const b = emptyBucket(ymd)
    const cs = new Set<string>()
    for (const r of rows) if (ymdInTz(new Date(r.at)) === ymd) { addTo(b, r); cs.add(r.contactId || r.phone) }
    byDay.push(finish({ ...b, contacts: cs.size }))
  }

  const byHour = aggregate(rows, r => String(hourInTz(new Date(r.at))))
    .map(b => ({ ...b, hour: Number(b.key) }))
    .sort((a, b) => a.hour - b.hour)
  const fmtHour = (h: number) => `${((h + 11) % 12) + 1}${h < 12 ? "am" : "pm"}`
  const bestHours = byHour
    .filter(b => b.dials >= 5)
    .sort((a, b) => b.connectRate - a.connectRate || b.dials - a.dials)
    .slice(0, 3)
    .map(b => ({ hour: `${fmtHour(b.hour)}–${fmtHour((b.hour + 1) % 24)}`, dials: b.dials, connectRate: b.connectRate }))

  const byDials = (a: Bucket, b: Bucket) => b.dials - a.dials
  const byCaller = aggregate(rows, r => r.caller, true).sort(byDials)
  const bySource = aggregate(rows, r => r.source, true).sort(byDials)
  const byTag = aggregate(rows.filter(r => r.tags.length), r => r.tags, true).sort(byDials).slice(0, 30)

  // ── Funnel (sales) for the contacts called in the period ──
  const calledIds = new Set(rows.map(r => r.contactId).filter((x): x is string => !!x))
  const reachedIds = new Set(answeredRows.map(r => r.contactId).filter((x): x is string => !!x))
  const interestedIds = new Set(rows.filter(r => r.interest === "appointment" || r.interest === "callback").map(r => r.contactId).filter((x): x is string => !!x))
  const apptIds = new Set(Array.from(calledIds).filter(id => (apptsBy.get(id) || []).length > 0))
  const ucIds = new Set(txs.filter(t => t.contactId && ["UNDER_CONTRACT", "PENDING", "CLOSED"].includes(t.status)).map(t => t.contactId!))
  const closedIds = new Set(txs.filter(t => t.contactId && t.status === "CLOSED").map(t => t.contactId!))

  // ── Speed to lead: leads created in the period, time to their first call ──
  const newLeads = await prisma.contact.findMany({
    where: { createdAt: range, isArchived: false, phone: { not: null } },
    select: { id: true, createdAt: true, source: true },
  })
  const newIds = newLeads.map(c => c.id)
  const [firstDialer, firstManual] = newIds.length
    ? await Promise.all([
        prisma.dialerCall.groupBy({ by: ["contactId"], where: { contactId: { in: newIds }, status: { not: "QUEUED" } }, _min: { createdAt: true } }),
        prisma.activity.groupBy({ by: ["contactId"], where: { contactId: { in: newIds }, type: "CALL", title: { startsWith: "Llamada (" } }, _min: { createdAt: true } }),
      ])
    : [[], []]
  const firstCall = new Map<string, Date>()
  for (const g of [...firstDialer, ...firstManual]) {
    const t = g._min.createdAt
    if (!g.contactId || !t) continue
    const prev = firstCall.get(g.contactId)
    if (!prev || t < prev) firstCall.set(g.contactId, t)
  }
  const waits: number[] = []
  const srcWaits = new Map<string, { n: number; called: number; waits: number[] }>()
  let w5 = 0, w60 = 0, sameDay = 0
  for (const c of newLeads) {
    const s = c.source || "Sin fuente"
    const e = srcWaits.get(s) || { n: 0, called: 0, waits: [] }
    e.n++
    const fc = firstCall.get(c.id)
    if (fc) {
      const mins = Math.max(0, (fc.getTime() - c.createdAt.getTime()) / 60000)
      waits.push(mins); e.called++; e.waits.push(mins)
      if (mins <= 5) w5++
      if (mins <= 60) w60++
      if (ymdInTz(fc) === ymdInTz(c.createdAt)) sameDay++
    }
    srcWaits.set(s, e)
  }

  // ── Follow-up lists (state as of now) ──
  const since30 = new Date(Date.now() - 30 * 86400000)
  const [recentDialer, recentManual, newUncalled] = await Promise.all([
    prisma.dialerCall.findMany({
      where: { createdAt: { gte: since30 }, contactId: { not: null }, status: { not: "QUEUED" } },
      select: { contactId: true, createdAt: true, status: true, disposition: true, contact: { select: { firstName: true, lastName: true, phone: true, doNotCall: true, isArchived: true } } },
      orderBy: { createdAt: "asc" },
    }),
    prisma.activity.findMany({
      where: { createdAt: { gte: since30 }, type: "CALL", title: { startsWith: "Llamada (" }, contactId: { not: null } },
      select: { contactId: true, createdAt: true, description: true, metadata: true, contact: { select: { firstName: true, lastName: true, phone: true, doNotCall: true, isArchived: true } } },
      orderBy: { createdAt: "asc" },
    }),
    prisma.contact.findMany({
      where: {
        createdAt: { gte: new Date(Date.now() - 7 * 86400000) }, isArchived: false, doNotCall: false, phone: { not: null },
        dialerCalls: { none: {} }, activities: { none: { type: "CALL", title: { startsWith: "Llamada (" } } },
      },
      select: { id: true, firstName: true, lastName: true, phone: true, source: true, createdAt: true },
      orderBy: { createdAt: "asc" },
      take: 25,
    }),
  ])
  type Hist = { name: string; phone: string | null; skip: boolean; attempts: number; answered: number; last: Date; lastDisposition: string | null; lastAnswered: Date | null }
  const hist = new Map<string, Hist>()
  const track = (id: string, c: any, at: Date, outcome: Outcome, disposition: string | null) => {
    const h = hist.get(id) || { name: fullName(c), phone: c?.phone || null, skip: !!(c?.doNotCall || c?.isArchived), attempts: 0, answered: 0, last: at, lastDisposition: null, lastAnswered: null }
    h.attempts++
    if (outcome === "answered") { h.answered++; h.lastAnswered = at }
    if (at >= h.last) { h.last = at; h.lastDisposition = disposition }
    hist.set(id, h)
  }
  for (const d of recentDialer) track(d.contactId!, d.contact, d.createdAt, dialerOutcome(d.status, d.disposition), d.disposition)
  for (const m of recentManual) track(m.contactId!, m.contact, m.createdAt, manualOutcome(m.description, m.metadata), null)

  const histIds = Array.from(hist.keys())
  const [futureAppts, openTasks] = histIds.length
    ? await Promise.all([
        prisma.appointment.findMany({ where: { contactId: { in: histIds }, startTime: { gte: new Date() } }, select: { contactId: true } }),
        prisma.task.findMany({ where: { contactId: { in: histIds }, status: { in: ["PENDING", "IN_PROGRESS"] } }, select: { contactId: true } }),
      ])
    : [[], []]
  const hasAppt = new Set(futureAppts.map(a => a.contactId))
  const hasTask = new Set(openTasks.map(t => t.contactId))
  const dayLabel = (d: Date) => d.toLocaleDateString("es-US", { timeZone: TZ, day: "numeric", month: "short" })

  const callbacksPending: FollowUp[] = []
  const answeredNoNextStep: FollowUp[] = []
  const neverReached: FollowUp[] = []
  for (const [id, h] of Array.from(hist.entries())) {
    if (h.skip) continue
    if (h.lastDisposition === "CALLBACK" && !hasAppt.has(id)) {
      callbacksPending.push({ contactId: id, name: h.name, phone: h.phone, detail: `Pidió que le devolvieras la llamada (${dayLabel(h.last)})` })
    } else if (h.answered > 0 && h.lastDisposition !== "NOT_INTERESTED" && !hasAppt.has(id) && !hasTask.has(id)) {
      answeredNoNextStep.push({ contactId: id, name: h.name, phone: h.phone, detail: `Contestó el ${dayLabel(h.lastAnswered!)} — sin cita ni tarea pendiente` })
    } else if (h.answered === 0 && h.attempts >= 3) {
      neverReached.push({ contactId: id, name: h.name, phone: h.phone, detail: `${h.attempts} intentos, nunca contestó — prueba WhatsApp o SMS` })
    }
  }
  const newNotCalled: FollowUp[] = newUncalled.map(c => ({
    contactId: c.id, name: fullName(c), phone: c.phone,
    detail: `Lead nuevo de ${c.source || "fuente desconocida"} (${dayLabel(c.createdAt)}) — nunca llamado`,
  }))

  const notes: string[] = []
  const unknown = rows.filter(r => r.outcome === "unknown").length
  if (unknown) notes.push(`${unknown} llamada(s) sin resultado guardado (se cortó la pestaña o no se marcó el resultado).`)
  if (answeredRows.some(r => r.interest === "unclassified")) {
    notes.push("“Sin clasificar” = contestó pero no se marcó interés ni hay cita después; las llamadas de Sofía (IA) no tienen marcador de interés.")
  }

  return {
    period: { label: P.label, from: P.fromYmd, to: P.toYmd, days: P.days },
    totals: {
      ...all,
      talkMinutes: Math.round(talkSec / 60),
      avgTalkSec: timedAnswered.length ? Math.round(timedAnswered.reduce((s, r) => s + r.durationSec, 0) / timedAnswered.length) : 0,
      international: rows.filter(r => r.international).length,
      unknown,
      failed: rows.filter(r => r.outcome === "failed").length,
    },
    byCaller,
    byDay,
    byHour,
    bestHours,
    bySource,
    byTag,
    speedToLead: {
      newLeads: newLeads.length,
      calledWithin5Min: w5,
      calledWithin1Hour: w60,
      calledSameDay: sameDay,
      neverCalled: newLeads.length - waits.length,
      medianMinutes: median(waits),
      bySource: Array.from(srcWaits.entries())
        .map(([key, e]) => ({ key, newLeads: e.n, called: e.called, medianMinutes: median(e.waits) }))
        .sort((a, b) => b.newLeads - a.newLeads),
    },
    funnel: {
      contactsCalled: calledIds.size,
      reached: reachedIds.size,
      interested: interestedIds.size,
      withAppointment: apptIds.size,
      underContract: Array.from(calledIds).filter(id => ucIds.has(id)).length,
      closed: Array.from(calledIds).filter(id => closedIds.has(id)).length,
    },
    followUps: {
      callbacksPending: callbacksPending.slice(0, 25),
      answeredNoNextStep: answeredNoNextStep.slice(0, 25),
      neverReached: neverReached.slice(0, 25),
      newNotCalled,
    },
    calls: rows.slice(0, opts?.maxCalls ?? 500),
    notes,
  }
}

/** Short version for an assistant (Aria / Muse): no call-by-call log beyond `logRows`. */
export function compactCallReport(r: CallReport, logRows = 30) {
  const t = r.totals
  const strip = (b: Bucket) => ({
    clave: b.key, llamadas: b.dials, personas: b.contacts, contestaron: b.answered, buzon: b.voicemail, no_contestaron: b.noAnswer,
    citas: b.appointments, devolver_llamada: b.callbacks, no_interesados: b.notInterested,
    tasa_contesto_pct: b.connectRate, tasa_interes_pct: b.interestRate,
  })
  return {
    periodo: r.period,
    resumen: {
      llamadas: t.dials, personas: t.contacts, contestaron: t.answered, buzon: t.voicemail, no_contestaron: t.noAnswer,
      fallidas: t.failed, sin_resultado: t.unknown, tasa_contesto_pct: t.connectRate,
      citas: t.appointments, devolver_llamada: t.callbacks, no_interesados: t.notInterested, tasa_interes_pct: t.interestRate,
      minutos_hablados: t.talkMinutes, promedio_llamada_seg: t.avgTalkSec, internacionales: t.international,
    },
    por_quien_llamo: r.byCaller.map(strip),
    por_fuente: r.bySource.slice(0, 10).map(strip),
    por_etiqueta_campana: r.byTag.slice(0, 10).map(strip),
    mejores_horas: r.bestHours,
    por_dia: r.period.days > 1 ? r.byDay.map(b => ({ dia: b.key, llamadas: b.dials, contestaron: b.answered, citas: b.appointments })) : undefined,
    velocidad_de_respuesta: r.speedToLead,
    embudo: r.funnel,
    seguimientos: r.followUps,
    llamadas_detalle: r.calls.slice(0, logRows).map(c => ({
      hora: new Date(c.at).toLocaleString("es-US", { timeZone: TZ, month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }),
      quien: c.caller, contacto: c.name, contactId: c.contactId, resultado: c.outcome, interes: c.interest,
      segundos: c.durationSec, fuente: c.source, resumen: c.summary,
    })),
    notas: r.notes,
  }
}
