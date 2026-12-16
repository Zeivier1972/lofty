import { prisma } from "@/lib/prisma"
import { getDueItems, dueLabel } from "@/lib/transaction-flow"
import { computeBuyerIntent } from "@/lib/buyer-intent"

// "Hoy" — one ranked list of who Catherine should contact right now.
// Every row gets a priority (see rank()) from what is most likely to cost or
// close a deal today: contract dates, an appointment about to start, a person
// waiting on a reply, a lead minutes old, buyers showing real intent — then
// boosted by how far along the deal is and whether they can buy (pre-approved
// or cash). Each row says why it is where it is.

export type HoyKind = "deadline" | "new" | "replied" | "hot" | "task" | "appt" | "uncalled" | "stale"

export interface HoyItem {
  key: string
  kind: HoyKind
  contactId: string | null
  name: string
  phone: string | null
  email: string | null
  reason: string
  at: string
  /** Higher = sooner. The list is sorted by this. */
  priority: number
  /** Short "why it's here at this position" label. */
  why: string
  /** Pipeline stage, when the person has a deal in the pipeline. */
  stage?: string | null
  taskId?: string
  appointmentId?: string
  milestoneId?: string
  transactionId?: string
  doNotText?: boolean
}

// A human touch = something Catherine did herself. Automations (Sofía, smart
// plans, alerts) also write activities and bump lastContacted, so neither
// lastContacted nor "any activity" can tell us whether she reached the person.
export const HUMAN_TOUCH = {
  OR: [
    { type: "HOY_DONE" },
    { type: "CALL", title: { startsWith: "Llamada (" } },
    // A call she placed from the CRM's Dialer.
    { type: "CALL_MADE", userId: { not: null } },
    { type: { in: ["SMS", "WHATSAPP", "FACEBOOK", "INSTAGRAM", "EMAIL_SENT", "TASK_COMPLETED"] }, userId: { not: null } },
  ],
}

// Call spacing. After Catherine reaches out herself, the automatic lists
// (hot leads, "llamar hoy" tasks) leave that person alone for a few days
// instead of putting them back on Hoy every morning:
//  - she talked to them → 7 days
//  - no answer, voicemail, a text, "Listo" → 3 days
// New replies from the person still show up right away, and tasks she sets
// for a date still show on that date.
export const SPACING_TALKED_DAYS = 7
export const SPACING_TRIED_DAYS = 3

/** Ids (of the given contacts) that Catherine reached out to recently enough to leave alone today. */
export async function recentlyHandled(contactIds: string[], now = new Date()): Promise<Set<string>> {
  const ids = Array.from(new Set(contactIds.filter(Boolean)))
  if (!ids.length) return new Set()
  const talkedSince = new Date(now.getTime() - SPACING_TALKED_DAYS * 86400000)
  const triedSince = new Date(now.getTime() - SPACING_TRIED_DAYS * 86400000)
  const rows = await prisma.activity.findMany({
    where: { contactId: { in: ids }, createdAt: { gte: talkedSince }, ...HUMAN_TOUCH },
    select: { contactId: true, createdAt: true, metadata: true },
  })
  const out = new Set<string>()
  for (const r of rows) {
    if (!r.contactId) continue
    const talked = !!r.metadata && /"outcome"\s*:\s*"connected"/.test(r.metadata)
    if (talked || r.createdAt >= triedSince) out.add(r.contactId)
  }
  return out
}

/**
 * Catherine handled this person (Listo on Hoy, a reply from Mensajes, a logged
 * call): mark their unread bell alerts as read so the bell only counts what is
 * still new. Alerts not tied to a contact (budget, YouTube, system) stay.
 */
export async function clearBellFor(contactId: string | null | undefined): Promise<void> {
  if (!contactId) return
  await prisma.aINotification.updateMany({
    where: { contactId, isRead: false },
    data: { isRead: true },
  }).catch(e => console.warn("[hoy] clear bell skip:", e?.message))
}

const NEW_LEAD_WINDOW_DAYS = 14
const REPLY_WINDOW_HOURS = 72

function ago(d: Date): string {
  const mins = Math.max(1, Math.round((Date.now() - d.getTime()) / 60000))
  if (mins < 60) return `hace ${mins} min`
  const h = Math.round(mins / 60)
  if (h < 48) return `hace ${h} h`
  return `hace ${Math.round(h / 24)} días`
}

const clip = (s: string, n = 70) => {
  const t = s.replace(/\s+/g, " ").trim()
  return t.length > n ? `${t.slice(0, n - 1)}…` : t
}

const CHANNEL_LABEL: Record<string, string> = { sms: "SMS", whatsapp: "WhatsApp", facebook: "Messenger", instagram: "Instagram", email: "email" }

// Speed to lead: a lead called in the first minutes is far likelier to
// become a client than one called the next day.
function newLeadRank(createdAt: Date, now: Date): { priority: number; why: string } {
  const hours = (now.getTime() - createdAt.getTime()) / 3600000
  if (hours < 1) return { priority: 890, why: "Lead de hace minutos — llámale ya, antes de que se enfríe" }
  if (hours < 24) return { priority: 800, why: "Lead nuevo de hoy sin llamar" }
  return { priority: Math.max(600, 720 - Math.floor(hours / 24) * 10), why: "Lead nuevo que todavía nadie ha llamado" }
}

function apptRank(start: Date, now: Date): { priority: number; why: string } {
  const hours = (start.getTime() - now.getTime()) / 3600000
  if (hours <= 2) return { priority: 940, why: "Cita en menos de 2 horas — prepárala" }
  return { priority: Math.max(600, 700 - Math.round(hours * 5)), why: "Cita de hoy" }
}

// How far along the deal is. A client in Showing or Under Contract is worth
// more of today's time than someone just browsing.
const STAGE_BONUS: Record<string, number> = {
  "Under Contract": 140, "Offer": 130, "Showing": 120, "Appointment Set": 110, "Pre approval": 90, "Hot": 80, "Warm": 40,
}

// Deals that stopped moving. Days a deal may sit in a stage without Catherine
// reaching out before it shows up on Hoy, and the next step to suggest.
// Under Contract is covered by the contract dates above.
export const STALE_RULES: Record<string, { days: number; next: string }> = {
  "Offer": { days: 3, next: "revisa cómo va la oferta" },
  "Appointment Set": { days: 3, next: "confirma la cita o agenda la próxima" },
  "Showing": { days: 5, next: "pregúntale qué casa le gustó y si quiere hacer una oferta" },
  "Hot": { days: 5, next: "llámale para agendar visitas" },
  "Pre approval": { days: 7, next: "agenda visitas mientras la aprobación está vigente" },
  "Warm": { days: 14, next: "un mensaje corto para que no se enfríe" },
}

/** Deals stuck in a stage with no touch from Catherine for longer than STALE_RULES allows. */
export async function getStaleDeals(now = new Date()): Promise<{ contactId: string; stage: string; days: number; quietDays: number | null; next: string }[]> {
  const minDays = Math.min(...Object.values(STALE_RULES).map(r => r.days))
  const leads = await prisma.pipelineLead.findMany({
    where: {
      stage: { name: { in: Object.keys(STALE_RULES) } },
      enteredAt: { lt: new Date(now.getTime() - minDays * 86400000) },
      contact: {
        isArchived: false,
        appointments: { none: { startTime: { gte: now }, status: { in: ["SCHEDULED", "CONFIRMED"] } } },
      },
    },
    orderBy: { updatedAt: "desc" },
    take: 300,
    select: { contactId: true, enteredAt: true, stage: { select: { name: true } } },
  })
  const byContact = new Map<string, { stage: string; enteredAt: Date }>()
  for (const l of leads) if (!byContact.has(l.contactId)) byContact.set(l.contactId, { stage: l.stage.name, enteredAt: l.enteredAt })
  const ids = Array.from(byContact.keys())
  if (!ids.length) return []
  // Moves logged before enteredAt was kept up to date still date the stage.
  const [touches, moves] = await Promise.all([
    prisma.activity.findMany({ where: { contactId: { in: ids }, ...HUMAN_TOUCH }, orderBy: { createdAt: "desc" }, select: { contactId: true, createdAt: true } }),
    prisma.activity.findMany({ where: { contactId: { in: ids }, type: "PIPELINE_MOVED" }, orderBy: { createdAt: "desc" }, select: { contactId: true, createdAt: true } }),
  ])
  const last = (rows: { contactId: string | null; createdAt: Date }[]) => {
    const m = new Map<string, Date>()
    for (const r of rows) if (r.contactId && !m.has(r.contactId)) m.set(r.contactId, r.createdAt)
    return m
  }
  const lastTouch = last(touches)
  const lastMove = last(moves)
  const out: { contactId: string; stage: string; days: number; quietDays: number | null; next: string }[] = []
  for (const [contactId, { stage, enteredAt }] of Array.from(byContact.entries())) {
    const rule = STALE_RULES[stage]
    const movedAt = lastMove.get(contactId)
    const since = movedAt && movedAt > enteredAt ? movedAt : enteredAt
    const days = Math.floor((now.getTime() - since.getTime()) / 86400000)
    if (days < rule.days) continue
    const touch = lastTouch.get(contactId)
    const quietDays = touch ? Math.floor((now.getTime() - touch.getTime()) / 86400000) : null
    if (quietDays !== null && quietDays < rule.days) continue
    out.push({ contactId, stage, days, quietDays, next: rule.next })
  }
  return out
}

export async function getHoyItems(userId?: string): Promise<HoyItem[]> {
  const now = new Date()
  const newSince = new Date(now.getTime() - NEW_LEAD_WINDOW_DAYS * 86400000)
  const replySince = new Date(now.getTime() - REPLY_WINDOW_HOURS * 3600000)
  const hotQuietSince = new Date(now.getTime() - SPACING_TRIED_DAYS * 86400000)
  const sevenDaysAgo = new Date(now.getTime() - 7 * 86400000)
  const thirtyDaysAgo = new Date(now.getTime() - 30 * 86400000)
  const endOfDay = new Date(now); endOfDay.setHours(23, 59, 59, 999)
  const startOfDay = new Date(now); startOfDay.setHours(0, 0, 0, 0)

  const contactSelect = {
    id: true, firstName: true, lastName: true, phone: true, email: true,
    source: true, doNotText: true, createdAt: true, leadScore: true,
  } as const

  const [newLeads, sms, wa, fb, ig, mail, hotScore, hotAlerts, webinarAttended, tasks, appts] = await Promise.all([
    prisma.contact.findMany({
      where: {
        isArchived: false, createdAt: { gte: newSince }, activities: { none: HUMAN_TOUCH },
        // CSV imports are old lists, not fresh inquiries — keep them off "new leads"
        OR: [{ source: null }, { source: { not: "IMPORT" } }],
      },
      orderBy: { createdAt: "asc" },
      take: 25,
      select: { ...contactSelect, tags: { select: { tag: { select: { name: true } } }, take: 3 } },
    }),
    prisma.sMSMessage.findMany({ where: { direction: "INBOUND", createdAt: { gte: replySince }, contactId: { not: null } }, orderBy: { createdAt: "desc" }, take: 100, select: { contactId: true, body: true, createdAt: true } }),
    prisma.whatsAppMessage.findMany({ where: { direction: "INBOUND", createdAt: { gte: replySince }, contactId: { not: null } }, orderBy: { createdAt: "desc" }, take: 100, select: { contactId: true, body: true, createdAt: true } }),
    prisma.facebookMessage.findMany({ where: { direction: "INBOUND", createdAt: { gte: replySince }, contactId: { not: null } }, orderBy: { createdAt: "desc" }, take: 100, select: { contactId: true, body: true, createdAt: true } }),
    prisma.instagramMessage.findMany({ where: { direction: "INBOUND", createdAt: { gte: replySince }, contactId: { not: null } }, orderBy: { createdAt: "desc" }, take: 100, select: { contactId: true, body: true, createdAt: true } }),
    prisma.email.findMany({ where: { direction: "INBOUND", createdAt: { gte: replySince }, contactId: { not: null } }, orderBy: { createdAt: "desc" }, take: 100, select: { contactId: true, subject: true, createdAt: true } }),
    prisma.contact.findMany({
      where: {
        isArchived: false, leadScore: { gte: 40 },
        OR: [{ hotLeadDismissedAt: null }, { hotLeadDismissedAt: { lt: thirtyDaysAgo } }],
        activities: { none: { ...HUMAN_TOUCH, createdAt: { gte: hotQuietSince } } },
      },
      orderBy: { leadScore: "desc" },
      take: 15,
      select: { ...contactSelect, propertyViews: { where: { createdAt: { gte: sevenDaysAgo } }, select: { id: true } } },
    }),
    prisma.aINotification.findMany({
      where: { type: "HOT_ALERT", isRead: false, contactId: { not: null }, createdAt: { gte: sevenDaysAgo } },
      orderBy: { createdAt: "desc" }, take: 15,
      select: { contactId: true, title: true, body: true, createdAt: true },
    }),
    prisma.webinarRegistration.findMany({
      where: { attended: true, contactId: { not: null }, firstJoinedAt: { gte: sevenDaysAgo } },
      orderBy: { firstJoinedAt: "desc" }, take: 25,
      select: { contactId: true, watchedPct: true, firstJoinedAt: true, webinar: { select: { title: true } } },
    }),
    prisma.task.findMany({
      where: {
        status: { in: ["PENDING", "IN_PROGRESS"] },
        dueDate: { lte: endOfDay },
        ...(userId && { OR: [{ assignedToId: userId }, { assignedToId: null }] }),
      },
      orderBy: [{ dueDate: "asc" }],
      take: 30,
      include: { contact: { select: contactSelect } },
    }),
    prisma.appointment.findMany({
      // Upcoming today, or started within the last hour
      where: { startTime: { gte: new Date(Math.max(startOfDay.getTime(), now.getTime() - 3600000)), lte: endOfDay }, status: { in: ["SCHEDULED", "CONFIRMED"] } },
      orderBy: { startTime: "asc" },
      include: { contact: { select: contactSelect } },
    }),
  ])

  const items: HoyItem[] = []
  const seen = new Set<string>()

  // 0 — contract dates (escrow, inspection, financing, closing) due within 3
  // days or overdue. First, because a missed one can cost the whole deal.
  const due = await getDueItems(3).catch(e => { console.warn("[hoy] deadlines skip:", e?.message); return [] })
  for (const d of due) {
    items.push({
      key: `deadline-${d.milestoneId}`, kind: "deadline", milestoneId: d.milestoneId, transactionId: d.transactionId,
      contactId: d.contactId, name: d.clientName || d.address, phone: d.phone, email: d.email, doNotText: d.doNotText,
      at: d.dueDate.toISOString(),
      reason: `${d.days < 0 ? "⚠️ " : "📅 "}${d.name} ${dueLabel(d.days)} · ${clip(d.address, 40)}`,
      priority: d.days < 0 ? 1000 + Math.min(-d.days, 20) : d.days === 0 ? 960 : d.days === 1 ? 900 : 860,
      why: d.days <= 0 ? "Fecha de contrato vencida o de hoy — puede costar el negocio" : "Fecha de contrato próxima",
    })
  }
  const name = (c: { firstName: string; lastName: string | null }) => `${c.firstName} ${c.lastName || ""}`.trim()

  // 1 — new leads nobody has called, oldest first (they have waited longest)
  for (const c of newLeads) {
    seen.add(c.id)
    const tags = c.tags.map(t => t.tag.name).filter(n => !/^campa(ñ|n)a:/i.test(n)).slice(0, 2)
    const from = [c.source, ...tags].filter(Boolean).join(" · ")
    items.push({
      key: `new-${c.id}`, kind: "new", contactId: c.id, name: name(c), phone: c.phone, email: c.email,
      doNotText: c.doNotText, at: c.createdAt.toISOString(),
      reason: `Lead nuevo ${ago(c.createdAt)}${from ? ` (${clip(from, 50)})` : ""} — todavía nadie le ha llamado.`,
      ...newLeadRank(c.createdAt, now),
    })
  }

  // 2 — people who wrote in and haven't heard from Catherine since
  const latestReply = new Map<string, { channel: string; text: string; at: Date }>()
  const consider = (channel: string, rows: { contactId: string | null; text: string; createdAt: Date }[]) => {
    for (const r of rows) {
      if (!r.contactId) continue
      const cur = latestReply.get(r.contactId)
      if (!cur || r.createdAt > cur.at) latestReply.set(r.contactId, { channel, text: r.text, at: r.createdAt })
    }
  }
  consider("sms", sms.map(m => ({ contactId: m.contactId, text: m.body, createdAt: m.createdAt })))
  consider("whatsapp", wa.map(m => ({ contactId: m.contactId, text: m.body, createdAt: m.createdAt })))
  consider("facebook", fb.map(m => ({ contactId: m.contactId, text: m.body, createdAt: m.createdAt })))
  consider("instagram", ig.map(m => ({ contactId: m.contactId, text: m.body, createdAt: m.createdAt })))
  consider("email", mail.map(m => ({ contactId: m.contactId, text: m.subject, createdAt: m.createdAt })))

  const replyIds = Array.from(latestReply.keys()).filter(id => !seen.has(id))
  if (replyIds.length) {
    const [contacts, touches] = await Promise.all([
      prisma.contact.findMany({ where: { id: { in: replyIds }, isArchived: false }, select: contactSelect }),
      prisma.activity.findMany({
        where: { contactId: { in: replyIds }, createdAt: { gte: replySince }, ...HUMAN_TOUCH },
        select: { contactId: true, createdAt: true },
      }),
    ])
    const lastTouch = new Map<string, Date>()
    for (const t of touches) {
      if (!t.contactId) continue
      const cur = lastTouch.get(t.contactId)
      if (!cur || t.createdAt > cur) lastTouch.set(t.contactId, t.createdAt)
    }
    const rows = contacts
      .map(c => ({ c, r: latestReply.get(c.id)! }))
      .filter(({ c, r }) => !(lastTouch.get(c.id) && lastTouch.get(c.id)! > r.at))
      .sort((a, b) => a.r.at.getTime() - b.r.at.getTime())
    for (const { c, r } of rows) {
      seen.add(c.id)
      items.push({
        key: `replied-${c.id}`, kind: "replied", contactId: c.id, name: name(c), phone: c.phone, email: c.email,
        doNotText: c.doNotText, at: r.at.toISOString(),
        reason: `Respondió por ${CHANNEL_LABEL[r.channel]} ${ago(r.at)}: “${clip(r.text, 60)}”`,
        priority: 820 + Math.min((now.getTime() - r.at.getTime()) / 3600000, 24) * 2,
        why: "Te escribió y está esperando tu respuesta",
      })
    }
  }

  // 3 — hot: alerts, webinar attendees, high score with recent property views
  const hot = new Map<string, { reason: string; weight: number; at: Date }>()
  const addHot = (id: string | null, reason: string, weight: number, at: Date) => {
    if (!id || seen.has(id)) return
    const cur = hot.get(id)
    if (!cur || weight > cur.weight) hot.set(id, { reason, weight, at })
  }
  for (const a of hotAlerts) addHot(a.contactId, clip(a.title || a.body, 90), 300, a.createdAt)
  for (const w of webinarAttended) {
    addHot(w.contactId, `Asistió al webinar “${clip(w.webinar.title, 40)}” (vio ${w.watchedPct}%) — llámale mientras está caliente.`, 200 + w.watchedPct, w.firstJoinedAt || new Date())
  }
  // Buyers showing real intent (saved homes, repeat visits, timeline, replies).
  const intent = await computeBuyerIntent(now).catch(e => { console.warn("[hoy] intent skip:", e?.message); return [] })
  const intentById = new Map(intent.map(i => [i.contactId, i]))
  for (const i of intent) {
    if (i.level !== "HOT" || i.upcomingAppointment) continue
    addHot(i.contactId, `Listo(a) para comprar — ${clip(i.reasons.join(", "), 80)}.`, 250 + i.points, now)
  }
  for (const c of hotScore) {
    const views = c.propertyViews.length
    addHot(c.id, views > 0
      ? `Score ${c.leadScore} — vio ${views} propiedad${views === 1 ? "" : "es"} esta semana.`
      : `Score ${c.leadScore} — de tus leads más activos.`, 100 + c.leadScore + views * 5, c.createdAt)
  }
  const hotIds = Array.from(hot.keys())
  if (hotIds.length) {
    const recentlyTouched = await recentlyHandled(hotIds, now)
    const contacts = await prisma.contact.findMany({ where: { id: { in: hotIds }, isArchived: false }, select: contactSelect })
    contacts
      .filter(c => !recentlyTouched.has(c.id))
      .sort((a, b) => hot.get(b.id)!.weight - hot.get(a.id)!.weight)
      .slice(0, 12)
      .forEach(c => {
        const h = hot.get(c.id)!
        seen.add(c.id)
        items.push({
          key: `hot-${c.id}`, kind: "hot", contactId: c.id, name: name(c), phone: c.phone, email: c.email,
          doNotText: c.doNotText, at: h.at.toISOString(), reason: h.reason,
          priority: 540 + Math.min(h.weight, 400) / 2,
          why: h.weight >= 300 ? "Señales fuertes de compra esta semana" : "Lead activo — buen momento para llamar",
        })
      })
  }

  // 3b — older leads (2 weeks to 2 months) that nobody ever called. They used
  // to drop off Hoy after 14 days even though Catherine never reached them.
  const uncalled = await prisma.contact.findMany({
    where: {
      isArchived: false, doNotCall: false, phone: { not: null },
      createdAt: { lt: newSince, gte: new Date(now.getTime() - 60 * 86400000) },
      activities: { none: HUMAN_TOUCH },
      dialerCalls: { none: { agentId: { not: null } } },
      OR: [{ source: null }, { source: { not: "IMPORT" } }],
      NOT: { pipelineLeads: { some: { stage: { name: { in: ["Closed", "Lost", "Bad Leads", "Do Not Contact", "Unqualified", "Realtor"] } } } } },
    },
    orderBy: [{ leadScore: "desc" }, { createdAt: "desc" }],
    take: 8,
    select: contactSelect,
  }).catch(e => { console.warn("[hoy] uncalled skip:", e?.message); return [] })
  for (const c of uncalled) {
    if (seen.has(c.id)) continue
    seen.add(c.id)
    const days = Math.floor((now.getTime() - c.createdAt.getTime()) / 86400000)
    items.push({
      key: `uncalled-${c.id}`, kind: "uncalled", contactId: c.id, name: name(c), phone: c.phone, email: c.email,
      doNotText: c.doNotText, at: c.createdAt.toISOString(),
      reason: `Llegó hace ${days} días${c.source ? ` (${clip(c.source, 30)})` : ""} y nunca le has llamado tú — solo Sofía.`,
      priority: 480 - days + Math.min(c.leadScore || 0, 60) / 2,
      why: "Nunca le has llamado personalmente",
    })
  }

  // 3c — deals that stopped moving: in a late stage too long, and Catherine
  // hasn't reached out in that time. Each says what the next step is.
  const stale = await getStaleDeals(now).catch(e => { console.warn("[hoy] stale skip:", e?.message); return [] })
  const staleIds = stale.map(s => s.contactId).filter(id => !seen.has(id))
  if (staleIds.length) {
    const [contacts, handled] = await Promise.all([
      prisma.contact.findMany({ where: { id: { in: staleIds } }, select: contactSelect }),
      recentlyHandled(staleIds, now),
    ])
    const byId = new Map(contacts.map(c => [c.id, c]))
    stale
      .filter(s => byId.has(s.contactId) && !handled.has(s.contactId) && !seen.has(s.contactId))
      .sort((a, b) => (b.days - STALE_RULES[b.stage].days) - (a.days - STALE_RULES[a.stage].days))
      .slice(0, 10)
      .forEach(s => {
        const c = byId.get(s.contactId)!
        seen.add(c.id)
        const over = s.days - STALE_RULES[s.stage].days
        items.push({
          key: `stale-${c.id}`, kind: "stale", contactId: c.id, name: name(c), phone: c.phone, email: c.email,
          doNotText: c.doNotText, at: new Date(now.getTime() - s.days * 86400000).toISOString(),
          reason: `Lleva ${s.days} días en ${s.stage}${s.quietDays === null ? " y nunca le has contactado tú" : ` y no le contactas hace ${s.quietDays} días`} — ${s.next}.`,
          priority: 560 + Math.min(over * 6, 90),
          why: "Negocio estancado — se puede perder",
        })
      })
  }

  // 4 — today's tasks (calls first) and appointments
  const sortedTasks = [...tasks].sort((a, b) => Number(b.type === "CALL") - Number(a.type === "CALL"))
  for (const t of sortedTasks) {
    const c = t.contact
    // One row per person: if they're already on the list above, a call task
    // for them would just be the same call twice.
    if (c && t.type === "CALL" && seen.has(c.id)) continue
    const overdue = t.dueDate && t.dueDate < startOfDay
    items.push({
      key: `task-${t.id}`, kind: "task", taskId: t.id, contactId: c?.id || null,
      name: c ? name(c) : t.title, phone: c?.phone || null, email: c?.email || null, doNotText: c?.doNotText,
      at: (t.dueDate || t.createdAt).toISOString(),
      reason: `${t.type === "CALL" ? "📞 Llamada" : "Tarea"}${overdue ? " atrasada" : " de hoy"}: ${clip(t.title, 70)}`,
      priority: (t.type === "CALL" ? (overdue ? 700 : 660) : (overdue ? 560 : 520)) + (t.priority === "HIGH" ? 30 : 0),
      why: overdue ? "Tarea atrasada" : "Tarea para hoy",
    })
  }
  for (const a of appts) {
    const c = a.contact
    const time = a.startTime.toLocaleTimeString("es-US", { hour: "numeric", minute: "2-digit", timeZone: "America/New_York" })
    items.push({
      key: `appt-${a.id}`, kind: "appt", appointmentId: a.id, contactId: c?.id || null,
      name: c ? name(c) : a.title, phone: c?.phone || null, email: c?.email || null, doNotText: c?.doNotText,
      at: a.startTime.toISOString(),
      reason: `Cita a las ${time}: ${clip(a.title, 60)}${a.location ? ` · ${clip(a.location, 40)}` : ""}`,
      ...apptRank(a.startTime, now),
    })
  }

  return rank(items, intentById)
}

/**
 * Final order: each row's own urgency, plus how far along the person's deal
 * is and whether they can buy now (pre-approved or cash). Highest first.
 */
async function rank(items: HoyItem[], intentById: Map<string, { reasons: string[] }>): Promise<HoyItem[]> {
  const ids = Array.from(new Set(items.map(i => i.contactId).filter((x): x is string => !!x)))
  const leads = ids.length
    ? await prisma.pipelineLead.findMany({
        where: { contactId: { in: ids } },
        orderBy: { updatedAt: "desc" },
        select: { contactId: true, stage: { select: { name: true } } },
      }).catch(() => [])
    : []
  // Lender-confirmed pre-approvals count as "can buy" too.
  const approved = ids.length
    ? await prisma.note.findMany({ where: { contactId: { in: ids }, content: { startsWith: "Pre-aprobado: sí" } }, select: { contactId: true } }).catch(() => [])
    : []
  const approvedIds = new Set(approved.map(a => a.contactId))
  const stageOf = new Map<string, string>()
  for (const l of leads) if (!stageOf.has(l.contactId)) stageOf.set(l.contactId, l.stage.name)

  for (const i of items) {
    if (!i.contactId) continue
    const stage = stageOf.get(i.contactId) || null
    i.stage = stage
    // Contract dates and appointments are already timed; the bonus is for
    // choosing between people.
    if (i.kind === "deadline" || i.kind === "appt") continue
    const bonus = (stage && STAGE_BONUS[stage]) || 0
    const canBuy = approvedIds.has(i.contactId) || intentById.get(i.contactId)?.reasons.some(r => /pre-aprobado|contado/.test(r)) || false
    i.priority += bonus + (canBuy ? 60 : 0)
    if (bonus >= 110) i.why = `${i.why} · ya está en ${stage}`
    else if (canBuy) i.why = `${i.why} · pre-aprobado o de contado`
  }
  return items.sort((a, b) => b.priority - a.priority || a.at.localeCompare(b.at))
}
