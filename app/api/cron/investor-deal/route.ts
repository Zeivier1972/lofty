export const dynamic = "force-dynamic"
export const maxDuration = 300

import { NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { sendEmail, wrapEmail, emailClickUrl } from "@/lib/email"
import { buildWeeklyDeal, findInvestorDeals, type DealRow } from "@/lib/investor-deal"

// Investor deal of the week. Monday morning:
//   1. Picks this week's deals from the MLS (best estimated cap rate) and
//      stores them, so /inversion/oferta-de-la-semana shows the same pick all
//      week.
//   2. Emails each INVESTOR_DEAL subscriber the best deal within their budget.
//      Email only — never calls or texts.
//   3. One bell notice for Catherine with who got it.
//
// ?build=1  only builds/stores this week's pick (no email) — run at startup so
//           the page has a deal before the first Monday.
// ?dryRun=1 computes the deals and lists who would get what; sends and saves
//           nothing.

const SITE = process.env.NEXT_PUBLIC_APP_URL || "https://www.catherinegomezrealtor.com"
const PAGE = `${SITE}/inversion/oferta-de-la-semana`
const usd = (n: number) => (n < 0 ? "−$" : "$") + Math.abs(Math.round(n)).toLocaleString("en-US")
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!))

function authOk(req: Request): boolean {
  const secret = process.env.CRON_SECRET || process.env.MLS_SYNC_SECRET
  if (!secret) return true
  const header = req.headers.get("x-cron-secret") || req.headers.get("authorization")?.replace("Bearer ", "")
  return header === secret || new URL(req.url).searchParams.get("secret") === secret
}

function dealCard(d: DealRow, contactId: string): string {
  const link = emailClickUrl(contactId, `${PAGE}?utm_source=email&utm_campaign=oferta-semanal`, `Oferta de inversión: ${d.address}`)
  const row = (k: string, v: string, strong = false) =>
    `<tr><td style="padding:5px 0;color:#4b5563;font-size:14px">${k}</td><td style="padding:5px 0;text-align:right;font-size:14px;${strong ? "font-weight:800;color:#065f46" : "color:#111827"}">${v}</td></tr>`
  return `<a href="${link}" style="display:block;text-decoration:none;color:inherit;border:1px solid #e5e7eb;border-radius:8px;overflow:hidden;margin:0 0 14px">
    ${d.photo ? `<img src="${esc(d.photo)}" alt="${esc(d.address)}" width="536" style="width:100%;max-width:536px;height:220px;object-fit:cover;display:block"/>` : ""}
    <div style="padding:14px 16px">
      <p style="margin:0;font-size:22px;color:#0e1f3d;font-weight:800">${usd(d.price)}</p>
      <p style="margin:2px 0 10px;font-size:13px;color:#374151">${esc(d.address)} · ${d.beds} hab${d.baths ? ` · ${d.baths} baños` : ""}</p>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
        ${row("Renta estimada", `${usd(d.rent)}/mes`)}
        ${row("Cap rate estimado", `${d.capRate}% (${d.capBand})`, true)}
        ${row("Flujo de caja estimado", `${usd(d.cashFlow)}/mes`)}
        ${row("Efectivo para cerrar (aprox.)", usd(d.cashNeeded))}
      </table>
      <p style="margin:12px 0 0;font-size:14px;font-weight:700;color:#047857">Ver todos los números →</p>
    </div>
  </a>`
}

export async function GET(req: Request) {
  if (!authOk(req)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const sp = new URL(req.url).searchParams
  const dryRun = sp.get("dryRun") === "1"
  const buildOnly = sp.get("build") === "1"
  const log: string[] = []

  if (dryRun) {
    const deals = await findInvestorDeals(log)
    const subs = await prisma.savedSearch.count({ where: { isActive: true, alertType: "INVESTOR_DEAL" } })
    return NextResponse.json({ ok: true, dryRun: true, subscribers: subs, deals: deals.map(d => ({ address: d.address, city: d.city, price: d.price, rent: d.rent, comps: d.rentComps, capRate: d.capRate, cashFlow: d.cashFlow })), log })
  }

  // Monday's run replaces whatever an earlier startup build stored this week.
  const weekly = await buildWeeklyDeal({ force: !buildOnly, log })
  if (!weekly) return NextResponse.json({ ok: false, error: "No se encontraron ofertas esta semana", log })
  if (buildOnly) return NextResponse.json({ ok: true, built: weekly.weekKey, deals: weekly.deals.length, log })

  const cfg = await prisma.aIConfig.findFirst({ select: { realtorName: true, realtorPhone: true } }).catch(() => null)
  const agentName = cfg?.realtorName || "Catherine Gomez"
  const subs = await prisma.savedSearch.findMany({
    where: { isActive: true, alertType: "INVESTOR_DEAL", contact: { isArchived: false } },
    include: { contact: { select: { id: true, firstName: true, lastName: true, email: true, doNotEmail: true } } },
    take: 2000,
  })
  const fiveDaysAgo = Date.now() - 5 * 24 * 3600 * 1000
  const sentTo: string[] = []
  for (const s of subs) {
    const c = s.contact
    if (!c.email || c.doNotEmail) continue
    if (s.lastNotifiedAt.getTime() > fiveDaysAgo && s.lastNotifiedAt.getTime() > s.createdAt.getTime() + 60_000) continue // already got this week's
    const fits = weekly.deals.filter(d => !s.maxPrice || d.price <= s.maxPrice)
    if (!fits.length) { log.push(`– ${c.email}: ninguna oferta dentro de ${s.maxPrice}`); continue }
    const [top, ...rest] = fits
    const unsub = `${SITE}/api/email/unsubscribe?e=${encodeURIComponent(c.email)}`
    const html = wrapEmail(`
      <p style="font-size:15px;color:#111827">Hola ${esc(c.firstName)},</p>
      <p style="font-size:15px;color:#111827">Esta es la <strong>oferta de inversión de la semana</strong>: la casa en venta del Sur de la Florida${s.maxPrice ? ` dentro de tu presupuesto` : ""} cuya renta estimada mejor cubre sus gastos.</p>
      ${dealCard(top, c.id)}
      ${rest.length ? `<p style="font-size:14px;color:#374151;margin:16px 0 6px"><strong>También esta semana:</strong></p>
      <ul style="font-size:14px;color:#374151;padding-left:18px;margin:0">${rest.slice(0, 3).map(d => `<li>${esc(d.city)}: ${usd(d.price)} · renta est. ${usd(d.rent)}/mes · cap rate ${d.capRate}%</li>`).join("")}</ul>` : ""}
      <p style="font-size:14px;color:#374151;margin-top:16px">Si quieres que revise una de estas casas contigo (comparables de renta, la asociación, el seguro y el financiamiento), responde a este correo.</p>
      <p style="font-size:11px;color:#6b7280;margin-top:16px">Números estimados para orientarte, no una oferta de préstamo ni una promesa de rentabilidad. La renta es la mediana de rentas publicadas en el MLS para casas parecidas en la misma ciudad; impuestos, seguro, gastos y la tasa de ${weekly.assumptions.ratePct}% son supuestos. Verifica cada número antes de ofertar.</p>
    `, { agentName, agentPhone: cfg?.realtorPhone || undefined, unsubscribeUrl: unsub, preheader: `${top.city}: ${usd(top.price)}, renta est. ${usd(top.rent)}/mes, cap rate ${top.capRate}%`, heroImage: top.photo })
    const ok = await sendEmail({ to: c.email, subject: `🏠 Oferta de inversión de la semana: ${top.city}, cap rate ${top.capRate}%`, html }).catch(() => false)
    if (!ok) { log.push(`✗ ${c.email}`); continue }
    sentTo.push(c.id)
    await prisma.savedSearch.update({ where: { id: s.id }, data: { lastNotifiedAt: new Date() } }).catch(() => {})
    await prisma.activity.create({
      data: { type: "INVESTOR_DEAL_EMAIL", contactId: c.id, title: "Recibió la oferta de inversión de la semana", description: `${top.address}: ${usd(top.price)}, renta est. ${usd(top.rent)}/mes, cap rate ${top.capRate}%.` },
    }).catch(() => {})
    log.push(`✓ ${c.email} → ${top.address}`)
  }

  if (sentTo.length) {
    const top = weekly.deals[0]
    await prisma.aINotification.create({
      data: {
        type: "INVESTOR_DEAL",
        title: `🏠 Oferta de inversión enviada a ${sentTo.length} inversionista${sentTo.length === 1 ? "" : "s"}`,
        body: `Esta semana: ${top.address} (${usd(top.price)}, cap rate est. ${top.capRate}%). Llama a quien abra el correo.`,
        priority: "MEDIUM",
        contactId: sentTo.length === 1 ? sentTo[0] : null,
        metadata: JSON.stringify({ contactIds: sentTo.slice(0, 300) }),
      },
    }).catch(e => console.error("[investor-deal] bell:", e))
  }

  return NextResponse.json({ ok: true, week: weekly.weekKey, deals: weekly.deals.length, emailed: sentTo.length, log })
}
