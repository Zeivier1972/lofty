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
  const subs = await prisma.savedSearch.count({ where: { isActive: true, alertType: "INVESTOR_DEAL" } }).catch(() => 0)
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
      body: `${top ? `${top.city}: ${usd(top.price)}, cap rate est. ${top.capRate}%. ` : ""}Revísala y apruébala para enviarla a ${subs} suscriptor${subs === 1 ? "" : "es"}. Nada se envía sin tu aprobación.`,
      priority: "HIGH",
      metadata: JSON.stringify({ weekKey: s.weekKey, href: "/oferta-semanal" }),
    },
  }).catch(e => console.error("[investor-deal] bell:", e))
  return { sentTo }
}

/**
 * Send the approved week to every INVESTOR_DEAL subscriber (email only — never
 * calls or texts). Claims the week first so a double-click can't send twice.
 */
export async function sendApprovedWeek(weekKey: string, log: string[] = []): Promise<{ emailed: number; skipped: number }> {
  const claimed = await prisma.investorDeal.updateMany({ where: { weekKey, status: "APPROVED" }, data: { status: "SENDING" } })
  if (!claimed.count) { log.push("La semana no está aprobada o ya se envió."); return { emailed: 0, skipped: 0 } }
  const s = await getWeekState(weekKey)
  if (!s) return { emailed: 0, skipped: 0 }
  const a = await agent()
  const subs = await prisma.savedSearch.findMany({
    where: { isActive: true, alertType: "INVESTOR_DEAL", contact: { isArchived: false } },
    include: { contact: { select: { id: true, firstName: true, email: true, doNotEmail: true } } },
    take: 3000,
  })
  const fiveDaysAgo = Date.now() - 5 * 24 * 3600 * 1000
  const sentTo: string[] = []
  let skipped = 0
  try {
  for (const sub of subs) {
    const c = sub.contact
    if (!c.email || c.doNotEmail) { skipped++; continue }
    // Already got one this week (a brand-new signup's lastNotifiedAt ≈ createdAt).
    if (sub.lastNotifiedAt.getTime() > fiveDaysAgo && sub.lastNotifiedAt.getTime() > sub.createdAt.getTime() + 60_000) { skipped++; continue }
    const mail = renderInvestorEmail(s, { firstName: c.firstName, contactId: c.id, email: c.email, maxPrice: sub.maxPrice, agentName: a.name, agentPhone: a.phone })
    if (!mail.hasContent) { skipped++; log.push(`– ${c.email}: nada dentro de su presupuesto`); continue }
    const ok = await sendEmail({ to: c.email, subject: mail.subject, html: mail.html }).catch(() => false)
    if (!ok) { log.push(`✗ ${c.email}`); continue }
    sentTo.push(c.id)
    await prisma.savedSearch.update({ where: { id: sub.id }, data: { lastNotifiedAt: new Date() } }).catch(() => {})
    await prisma.activity.create({
      data: {
        type: "INVESTOR_DEAL_EMAIL", contactId: c.id, title: "Recibió las oportunidades de inversión de la semana",
        description: mail.top ? `${mail.top.address}: ${usd(mail.top.price)}, renta est. ${usd(mail.top.rent)}/mes, cap rate ${mail.top.capRate}%.` : `Proyecto: ${s.project?.name || ""}`,
      },
    }).catch(() => {})
  }
  } finally {
    // Even if a send blew up midway: never leave the week stuck in SENDING,
    // and never send it twice (the 5-day check covers a manual re-send).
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
  return { emailed: sentTo.length, skipped }
}
