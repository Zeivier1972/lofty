import { prisma } from "@/lib/prisma"
import { sendEmail } from "@/lib/email"
import { getWeekState, type WeeklyState } from "@/lib/investor-deal"
import { renderInvestorEmail, REVIEW_PAGE } from "@/lib/investor-deal-email"

const usd = (n: number) => "$" + Math.round(n).toLocaleString("en-US")

async function agent() {
  const cfg = await prisma.aIConfig.findFirst({ select: { realtorName: true, realtorPhone: true, realtorEmail: true } }).catch(() => null)
  return { name: cfg?.realtorName || "Catherine Gomez", phone: cfg?.realtorPhone || undefined, email: cfg?.realtorEmail || null }
}

/** Email Catherine the real email with a "review and approve" banner + bell notice. */
export async function sendPreview(s: WeeklyState, log: string[] = []): Promise<{ sentTo: string | null }> {
  const a = await agent()
  const { subscribers: subs, crmInvestors } = await audienceCounts()
  let sentTo: string | null = null
  if (a.email) {
    const { subject, html } = renderInvestorEmail(s, { firstName: a.name.split(" ")[0], agentName: a.name, agentPhone: a.phone, preview: true })
    const ok = await sendEmail({ to: a.email, subject, html }).catch(() => false)
    if (ok) sentTo = a.email
    log.push(ok ? `✓ vista previa → ${a.email}` : `✗ vista previa → ${a.email}`)
  } else {
    log.push("– sin correo de realtor en la configuración de IA; solo aviso en la campana")
  }
  const top = s.cashflow[0] || s.balanced[0]
  await prisma.aINotification.create({
    data: {
      type: "INVESTOR_DEAL_REVIEW",
      title: "🏠 Oferta de inversión lista para aprobar",
      body: `${top ? `${top.city}: ${usd(top.price)}, cap rate est. ${top.capRate}%. ` : ""}Revísala y apruébala para enviarla a ${subs} suscriptor${subs === 1 ? "" : "es"}${crmInvestors ? ` (y, si quieres, a ${crmInvestors} inversionistas de tu CRM)` : ""}. Nada se envía sin tu aprobación.`,
      priority: "HIGH",
      metadata: JSON.stringify({ weekKey: s.weekKey, href: "/oferta-semanal" }),
    },
  }).catch(e => console.error("[investor-deal] bell:", e))
  return { sentTo }
}

/**
 * Investor leads already in the CRM (not signed up on the page): a tag with
 * "invers"/"investor" in it (Inversionista, Inversionista Bogota,
 * Investor_colombia, Inversión en Miami…) or an investment buyer purpose.
 */
export const CRM_INVESTOR_WHERE = {
  isArchived: false,
  doNotEmail: false,
  email: { not: null },
  OR: [
    { tags: { some: { tag: { name: { contains: "invers", mode: "insensitive" as const } } } } },
    { tags: { some: { tag: { name: { contains: "investor", mode: "insensitive" as const } } } } },
    { buyerPurpose: { contains: "invers", mode: "insensitive" as const } },
    { buyerPurpose: { contains: "invest", mode: "insensitive" as const } },
  ],
}

/** How many people approving would reach: page subscribers + CRM investors not already subscribed. */
export async function audienceCounts() {
  const [subscribers, crmInvestors] = await Promise.all([
    prisma.savedSearch.count({ where: { isActive: true, alertType: "INVESTOR_DEAL", contact: { isArchived: false } } }).catch(() => 0),
    prisma.contact.count({ where: { ...CRM_INVESTOR_WHERE, savedSearches: { none: { isActive: true, alertType: "INVESTOR_DEAL" } } } }).catch(() => 0),
  ])
  return { subscribers, crmInvestors }
}

type Recipient = { contactId: string; firstName: string; email: string | null; doNotEmail: boolean; maxPrice: number | null; savedSearchId?: string; lastNotifiedAt?: Date; createdAt?: Date }

/**
 * Send the approved week to every INVESTOR_DEAL subscriber, and — when
 * includeCrm — to the CRM's investor leads too (email only, never calls or
 * texts; each email has the unsubscribe link). Claims the week first so a
 * double-click can't send twice.
 */
export async function sendApprovedWeek(weekKey: string, log: string[] = [], opts: { includeCrm?: boolean } = {}): Promise<{ emailed: number; skipped: number }> {
  const claimed = await prisma.investorDeal.updateMany({ where: { weekKey, status: "APPROVED" }, data: { status: "SENDING" } })
  if (!claimed.count) { log.push("La semana no está aprobada o ya se envió."); return { emailed: 0, skipped: 0 } }
  const s = await getWeekState(weekKey)
  if (!s) return { emailed: 0, skipped: 0 }
  const a = await agent()
  const fiveDaysAgo = Date.now() - 5 * 24 * 3600 * 1000
  const sentTo: string[] = []
  let skipped = 0
  try {
    const subs = await prisma.savedSearch.findMany({
      where: { isActive: true, alertType: "INVESTOR_DEAL", contact: { isArchived: false } },
      include: { contact: { select: { id: true, firstName: true, email: true, doNotEmail: true } } },
      take: 3000,
    })
    const recipients: Recipient[] = subs.map(sub => ({
      contactId: sub.contact.id, firstName: sub.contact.firstName, email: sub.contact.email, doNotEmail: sub.contact.doNotEmail,
      maxPrice: sub.maxPrice, savedSearchId: sub.id, lastNotifiedAt: sub.lastNotifiedAt, createdAt: sub.createdAt,
    }))
    if (opts.includeCrm) {
      const seen = new Set(recipients.map(r => r.contactId))
      const crm = await prisma.contact.findMany({
        where: CRM_INVESTOR_WHERE,
        select: { id: true, firstName: true, email: true, doNotEmail: true, buyerBudgetMax: true },
        take: 3000,
      })
      // Skip anyone who already got an investor email in the last 5 days.
      const recent = new Set((await prisma.activity.findMany({
        where: { type: "INVESTOR_DEAL_EMAIL", createdAt: { gte: new Date(fiveDaysAgo) }, contactId: { in: crm.map(c => c.id) } },
        select: { contactId: true },
      }).catch(() => [])).map(x => x.contactId))
      for (const c of crm) {
        if (seen.has(c.id)) continue
        if (recent.has(c.id)) { skipped++; continue }
        seen.add(c.id)
        recipients.push({ contactId: c.id, firstName: c.firstName, email: c.email, doNotEmail: c.doNotEmail, maxPrice: c.buyerBudgetMax || null })
      }
      log.push(`Inversionistas del CRM incluidos: ${recipients.length - subs.length}`)
    }

    for (const r of recipients) {
      if (!r.email || r.doNotEmail) { skipped++; continue }
      // Subscriber already got one this week (a brand-new signup's lastNotifiedAt ≈ createdAt).
      if (r.lastNotifiedAt && r.createdAt && r.lastNotifiedAt.getTime() > fiveDaysAgo && r.lastNotifiedAt.getTime() > r.createdAt.getTime() + 60_000) { skipped++; continue }
      const mail = renderInvestorEmail(s, { firstName: r.firstName, contactId: r.contactId, email: r.email, maxPrice: r.maxPrice, agentName: a.name, agentPhone: a.phone })
      if (!mail.hasContent) { skipped++; log.push(`– ${r.email}: nada dentro de su presupuesto`); continue }
      const ok = await sendEmail({ to: r.email, subject: mail.subject, html: mail.html }).catch(() => false)
      if (!ok) { log.push(`✗ ${r.email}`); continue }
      sentTo.push(r.contactId)
      if (r.savedSearchId) await prisma.savedSearch.update({ where: { id: r.savedSearchId }, data: { lastNotifiedAt: new Date() } }).catch(() => {})
      await prisma.activity.create({
        data: {
          type: "INVESTOR_DEAL_EMAIL", contactId: r.contactId, title: "Recibió las oportunidades de inversión de la semana",
          description: mail.top ? `${mail.top.address}: ${usd(mail.top.price)}, renta est. ${usd(mail.top.rent)}/mes, cap rate ${mail.top.capRate}%.` : `Proyecto: ${s.project?.name || ""}`,
        },
      }).catch(() => {})
    }
  } finally {
    // Even if a send blew up midway: never leave the week stuck in SENDING,
    // and never send it twice (the 5-day checks cover a manual re-send).
    await prisma.investorDeal.update({ where: { weekKey }, data: { status: "SENT", sentAt: new Date() } })
  }
  if (sentTo.length) {
    await prisma.aINotification.create({
      data: {
        type: "INVESTOR_DEAL",
        title: `🏠 Oferta de inversión enviada a ${sentTo.length} inversionista${sentTo.length === 1 ? "" : "s"}`,
        body: "Llama a quien responda o abra el correo: es el momento de ofrecer revisar los números juntos.",
        priority: "MEDIUM",
        contactId: sentTo.length === 1 ? sentTo[0] : null,
        metadata: JSON.stringify({ contactIds: sentTo.slice(0, 300) }),
      },
    }).catch(e => console.error("[investor-deal] bell:", e))
  }
  log.push(`Enviado a ${sentTo.length}, omitidos ${skipped}. Revisión: ${REVIEW_PAGE}`)
  console.log(`[investor-deal] ${weekKey}: enviado a ${sentTo.length}, omitidos ${skipped}`)
  return { emailed: sentTo.length, skipped }
}
