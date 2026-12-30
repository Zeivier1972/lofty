import { wrapEmail, emailClickUrl } from "@/lib/email"
import { zoneFor, picksForBudget, type DealRow, type WeeklyState, type ProjectPick } from "@/lib/investor-deal"

/**
 * The weekly investor email (and Catherine's preview of it). One renderer so
 * what she approves is exactly what subscribers get.
 */

const SITE = (process.env.NEXT_PUBLIC_APP_URL || "https://www.catherinegomezrealtor.com").replace(/\/$/, "")
export const DEAL_PAGE = `${SITE}/inversion/oferta-de-la-semana`
export const REVIEW_PAGE = `${SITE}/oferta-semanal`

const usd = (n: number) => (n < 0 ? "−$" : "$") + Math.abs(Math.round(n)).toLocaleString("en-US")
const esc = (s: string) => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!))
const abs = (u: string) => (u.startsWith("http") ? u : `${SITE}${u.startsWith("/") ? "" : "/"}${u}`)
const flow = (n: number) => `<span style="color:${n >= 0 ? "#047857" : "#b91c1c"};font-weight:700">${n >= 0 ? "+" : ""}${usd(n)}/mes</span>`

function row(k: string, v: string, strong = false) {
  return `<tr><td style="padding:5px 0;color:#4b5563;font-size:14px;border-bottom:1px solid #f3f4f6">${k}</td><td style="padding:5px 0;text-align:right;font-size:14px;border-bottom:1px solid #f3f4f6;${strong ? "font-weight:800;color:#065f46" : "color:#111827"}">${v}</td></tr>`
}

function sectionTitle(emoji: string, title: string, sub: string) {
  return `<p style="margin:26px 0 2px;font-size:12px;letter-spacing:1.5px;font-weight:800;color:#065f46">${emoji} ${title}</p>
  <p style="margin:0 0 10px;font-size:13px;color:#6b7280">${sub}</p>`
}

function homeCard(d: DealRow, contactId: string | null, A: WeeklyState["assumptions"]) {
  const link = emailClickUrl(contactId, `${DEAL_PAGE}?utm_source=email&utm_campaign=oferta-semanal#${encodeURIComponent(d.key)}`, `Oferta de inversión: ${d.address}`)
  const zone = zoneFor(d.city)
  const facts = [`${d.beds} hab`, d.baths ? `${d.baths} baños` : "", d.sqft ? `${d.sqft.toLocaleString("en-US")} pies²` : "", d.yearBuilt ? `construida en ${d.yearBuilt}` : ""].filter(Boolean).join(" · ")
  const warn = d.cashFlow < 0
    ? `<p style="margin:10px 0 0;padding:10px 12px;background:#fef2f2;border-radius:6px;font-size:13px;color:#7f1d1d"><strong>Ojo:</strong> con préstamo y ${Math.round(A.downPct * 100)}% de inicial la renta no cubre la hipoteca (${usd(d.cashFlow)}/mes). Tiene sentido para quien compra de contado o pone más de la mitad de inicial, buscando valorización.</p>`
    : ""
  return `<div style="border:1px solid #e5e7eb;border-radius:10px;overflow:hidden;margin:0 0 6px">
    ${d.photo ? `<a href="${link}"><img src="${esc(d.photo)}" alt="${esc(`${d.subType || "Casa"} en venta en ${d.address}`)}" width="536" style="width:100%;max-width:536px;height:230px;object-fit:cover;display:block;border:0"/></a>` : ""}
    <div style="padding:14px 16px">
      <p style="margin:0;font-size:24px;color:#0e1f3d;font-weight:800">${usd(d.price)}</p>
      <p style="margin:2px 0 2px;font-size:14px;color:#111827;font-weight:600">${esc(d.address)}</p>
      <p style="margin:0 0 10px;font-size:13px;color:#6b7280">${esc(d.subType)}${d.subType ? " · " : ""}${facts}${d.hoa ? ` · HOA ${usd(d.hoa)}/mes` : ""}</p>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
        ${row("Renta estimada", `${usd(d.rent)}/mes <span style="color:#6b7280;font-size:12px">(${d.rentComps} ${d.rentSource === "leased" ? "rentas alquiladas" : "rentas comparables"}, ${usd(d.rentLow)}–${usd(d.rentHigh)})</span>`)}
        ${row("Cap rate estimado", `${d.capRate}% · ${d.capBand}`, true)}
        ${row("Retorno comprando de contado", `${d.cashReturn}%`)}
        ${row(`Flujo con ${Math.round(A.downPct * 100)}% de inicial`, flow(d.cashFlow))}
        ${row(`Flujo con ${Math.round(A.foreignDownPct * 100)}% de inicial <span style="color:#6b7280;font-size:12px">(típico extranjero)</span>`, flow(d.cashFlow35))}
        ${row("Efectivo para cerrar", `${usd(d.cashNeeded)} <span style="color:#6b7280;font-size:12px">(25%)</span> · ${usd(d.cashNeeded35)} <span style="color:#6b7280;font-size:12px">(35%)</span>`)}
      </table>
      ${warn}
      ${zone ? `<p style="margin:12px 0 0;padding:10px 12px;background:#f0fdf4;border-radius:6px;font-size:13px;color:#14532d"><strong>Por qué ${esc(zone.city)}:</strong> ${esc(zone.why)}</p>` : ""}
      <p style="margin:12px 0 0"><a href="${link}" style="font-size:14px;font-weight:700;color:#047857;text-decoration:none">Ver la casa y el desglose completo →</a></p>
    </div>
  </div>`
}

function projectCard(p: ProjectPick, contactId: string | null) {
  const link = emailClickUrl(contactId, `${abs(p.href)}?utm_source=email&utm_campaign=oferta-semanal`, `Proyecto: ${p.name}`)
  return `<div style="border:1px solid #e5e7eb;border-radius:10px;overflow:hidden">
    <a href="${link}"><img src="${esc(abs(p.img))}" alt="${esc(p.alt)}" width="536" style="width:100%;max-width:536px;height:230px;object-fit:cover;display:block;border:0"/></a>
    <div style="padding:14px 16px">
      <p style="margin:0;font-size:20px;color:#0e1f3d;font-weight:800">${esc(p.name)}</p>
      <p style="margin:2px 0 8px;font-size:13px;color:#6b7280">${esc(p.place)} · <strong style="color:#065f46">${esc(p.highlight)}</strong></p>
      <p style="margin:0;font-size:14px;color:#374151;line-height:1.5">${esc(p.summary)}</p>
      <p style="margin:10px 0 0;font-size:13px;color:#6b7280">Preconstrucción: pagas por etapas mientras se construye y la ganancia principal es la valorización a la entrega. Pide el plan de pagos y las reglas de alquiler antes de reservar.</p>
      <p style="margin:12px 0 0"><a href="${link}" style="font-size:14px;font-weight:700;color:#047857;text-decoration:none">Ver precios, plan de pagos y fotos →</a></p>
    </div>
  </div>`
}

export function renderInvestorEmail(s: WeeklyState, opts: {
  firstName?: string | null
  contactId?: string | null
  email?: string | null
  maxPrice?: number | null
  agentName: string
  agentPhone?: string
  preview?: boolean
}): { subject: string; html: string; preheader: string; hasContent: boolean; top: DealRow | null } {
  const A = s.assumptions
  const { cashflow, balanced } = picksForBudget(s, opts.maxPrice)
  const contactId = opts.contactId || null
  const top = cashflow || balanced
  const hasContent = !!(cashflow || balanced || s.project)
  const first = (opts.agentName || "Catherine").split(" ")[0]

  const banner = opts.preview ? `<div style="margin:0 0 16px;padding:12px 14px;background:#fef9c3;border:1px solid #fde047;border-radius:8px;font-size:14px;color:#713f12">
      <strong>VISTA PREVIA — solo tú ves esto.</strong> Ningún suscriptor lo recibe hasta que lo apruebes. Puedes cambiar una casa, quitarla o escribir tu nota.
      <br/><a href="${REVIEW_PAGE}" style="display:inline-block;margin-top:8px;padding:9px 16px;background:#065f46;color:#fff;border-radius:6px;font-weight:700;text-decoration:none">Revisar y aprobar</a>
    </div>` : ""

  const note = s.note?.trim()
    ? `<div style="margin:14px 0;padding:12px 14px;border-left:4px solid #065f46;background:#f9fafb;font-size:14px;color:#111827;line-height:1.5"><strong>Nota de ${esc(first)}:</strong> ${esc(s.note.trim()).replace(/\n/g, "<br/>")}</div>`
    : opts.preview ? `<div style="margin:14px 0;padding:12px 14px;border:1px dashed #9ca3af;font-size:13px;color:#6b7280">Aquí va tu nota de la semana (opcional). Escríbela en la página de aprobación.</div>` : ""

  const body = `${banner}
    <div style="background:#064e3b;border-radius:10px;padding:18px 18px;color:#fff">
      <p style="margin:0;font-size:20px;font-weight:800">Oportunidades de inversión de la semana</p>
      <p style="margin:4px 0 0;font-size:13px;color:#a7f3d0">Seleccionadas por ${esc(opts.agentName)} · Sur de la Florida</p>
    </div>
    <p style="font-size:15px;color:#111827;margin:16px 0 6px">Hola ${esc(opts.firstName || "")},</p>
    <p style="font-size:15px;color:#111827;margin:0;line-height:1.5">Cada semana reviso las casas en venta en las zonas del Sur de la Florida donde los números de alquiler tienen sentido, descarto las que traen riesgos y te mando las mejores para cada estrategia${opts.maxPrice ? `, dentro de tu presupuesto (hasta ${usd(opts.maxPrice)})` : ""}.</p>
    ${note}
    ${cashflow ? sectionTitle("💵", "FLUJO DE CAJA", "Para quien quiere que la renta pague la hipoteca y deje algo cada mes.") + homeCard(cashflow, contactId, A) : ""}
    ${balanced ? sectionTitle("⚖️", "EQUILIBRIO", "Casas más nuevas en zonas estables: menos flujo, más valorización y menos dolores de cabeza.") + homeCard(balanced, contactId, A) : ""}
    ${s.project ? sectionTitle("📈", "VALORIZACIÓN", "Preconstrucción con plan de pagos, para crecer el capital a mediano plazo.") + projectCard(s.project, contactId) : ""}
    <div style="margin:24px 0 0;padding:14px 16px;background:#eff6ff;border-radius:10px;font-size:13px;color:#1e3a8a;line-height:1.55">
      <strong style="font-size:14px">🛡️ Cómo te protejo</strong><br/>
      • No incluyo condominios construidos antes del 2000: las nuevas inspecciones obligatorias de la Florida están trayendo cuotas especiales de decenas de miles de dólares en edificios viejos.<br/>
      • Descarto casas donde la asociación (HOA) se come más del 20% de la renta.<br/>
      • La renta sale de al menos 5 alquileres comparables en la misma ciudad, no de un promedio general.<br/>
      • Antes de ofertar en un condominio pido la inspección de seguridad del edificio, el estudio de reservas (SIRS) y si hay cuotas especiales aprobadas o en discusión.
    </div>
    <p style="font-size:15px;color:#111827;margin:20px 0 0;line-height:1.5">¿Te interesa alguna? <strong>Responde a este correo</strong> y la reviso contigo: comparables de renta, la asociación, el seguro real y el financiamiento${opts.agentPhone ? `, o llámame al ${esc(opts.agentPhone)}` : ""}.</p>
    <p style="font-size:11px;color:#6b7280;margin-top:18px;line-height:1.5"><strong>Cómo calculamos:</strong> renta = mediana de alquileres publicados en el MLS para casas parecidas en la misma ciudad (sin el 10% más alto y más bajo). Gastos: ${Math.round(A.vacancyPct * 100)}% vacancia, ${Math.round(A.managementPct * 100)}% administración, ${Math.round(A.maintenancePct * 100)}% mantenimiento, impuestos ${(A.taxPct * 100).toFixed(1)}% del precio al año, seguro estimado por tipo y año de la casa, y la HOA del MLS. Préstamo a 30 años con tasa ilustrativa de ${A.ratePct}% (no es la tasa de hoy). Son estimados para orientarte, no una oferta de préstamo ni una promesa de rentabilidad; verifica cada número antes de ofertar. Información del MLS considerada confiable pero no garantizada.</p>`

  const preheader = top
    ? `${top.city}: ${usd(top.price)}, renta est. ${usd(top.rent)}/mes, cap rate ${top.capRate}%`
    : s.project ? `${s.project.name}: ${s.project.highlight}` : "Oportunidades de inversión de la semana"
  const subject = `${opts.preview ? "[VISTA PREVIA] " : ""}🏠 Inversión de la semana${top ? `: ${top.city}, cap rate ${top.capRate}%` : ""} · seleccionada por ${first}`
  const html = wrapEmail(body, {
    agentName: opts.agentName,
    agentPhone: opts.agentPhone,
    unsubscribeUrl: opts.email ? `${SITE}/api/email/unsubscribe?e=${encodeURIComponent(opts.email)}` : undefined,
    preheader,
    // No hero override: the home photos are in the cards; repeating one on
    // top reads like a template.
  })
  return { subject, html, preheader, hasContent, top }
}
