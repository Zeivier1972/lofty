export const dynamic = "force-dynamic"

import { NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { sendEmail, wrapEmail } from "@/lib/email"
import { sendSMS } from "@/lib/sms"
import { searchIdxListings, fetchPrimaryPhotos, buildDisplayAddress } from "@/lib/bridge"
import { SOFLA_CITIES } from "@/lib/sofla-cities"
import { RVB, ownCost, priceForRent, principalPaid, rentFromNotes, usd } from "@/lib/rent-vs-buy"

// Renters → buyers. Daily: every rental lead (tag "Rentas" / source RENTAL or
// MARKETPLACE) gets a personal "with your rent you could own" comparison —
// 3+ days after they came in, then one reminder 30 days later if they are
// still a lead and haven't booked. Email always (with unsubscribe); a short
// SMS only when they gave SMS consent. Never calls.
//
// ?preview=1&contactId=…  → shows the email for one lead, sends nothing
// ?dryRun=1               → lists who would get it today, sends nothing

const TAG = "Renta→Compra"
const PER_RUN = 15
const FIRST_AFTER_DAYS = 3
const REMINDER_AFTER_DAYS = 30
const DEFAULT_RENT = 2500
const SITE = "https://www.catherinegomezrealtor.com"

const esc = (s: string) => s.replace(/[&<>"]/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[ch] as string))
const DAY = 86400000

type Lead = {
  id: string; firstName: string; email: string | null; phone: string | null
  smsTCPAConsent: boolean; doNotText: boolean; doNotEmail: boolean
  city: string | null; tags: { tag: { name: string } }[]; notes: { content: string }[]
}

function cityOf(c: Lead): string | null {
  for (const t of c.tags) {
    const hit = SOFLA_CITIES.find(x => x.name.toLowerCase() === t.tag.name.toLowerCase())
    if (hit) return hit.name
  }
  const own = SOFLA_CITIES.find(x => x.name.toLowerCase() === (c.city || "").toLowerCase())
  return own?.name || null
}

function bedsOf(c: Lead): number | null {
  for (const n of c.notes) {
    const m = n.content.match(/Habitaciones:\s*(\d)/i)
    if (m) return Number(m[1])
  }
  return null
}

async function homesFor(city: string | null, price: number, beds: number | null) {
  if (!city || !process.env.BRIDGE_SERVER_TOKEN) return []
  try {
    const rows = await searchIdxListings({
      city, mode: "sale", minPrice: Math.round(price * 0.7), maxPrice: Math.round(price * 1.05),
      minBeds: beds && beds > 0 ? beds : undefined, sort: "price_desc", limit: 6,
    })
    // Keep the ones whose own monthly cost (with their real HOA) is closest to the rent budget.
    const picked = rows.slice(0, 3)
    const photos = await fetchPrimaryPhotos(picked.map((l: any) => l.ListingKey)).catch(() => ({} as Record<string, string>))
    return picked.map((l: any) => ({
      key: l.ListingKey as string,
      price: Number(l.ListPrice) || 0,
      beds: l.BedroomsTotal ?? null,
      baths: l.BathroomsTotalDecimal ?? null,
      sqft: l.LivingArea ?? null,
      hoa: Number(l.AssociationFee) || 0,
      address: buildDisplayAddress(l),
      photo: photos[l.ListingKey] || null,
    }))
  } catch (e: any) {
    console.error("[rent-to-buy] MLS search failed:", e?.message || e)
    return []
  }
}

async function buildMessage(c: Lead, step: 1 | 2) {
  const rentKnown = rentFromNotes(c.notes.map(n => n.content))
  const rent = rentKnown || DEFAULT_RENT
  const price = priceForRent(rent)
  const cost = ownCost(price)
  const city = cityOf(c)
  const beds = bedsOf(c)
  const homes = await homesFor(city, price, beds)
  const where = city || "el Sur de la Florida"
  const first = (c.firstName || "").split(" ")[0] || "Hola"
  const rent5y = rent * 60
  const equity5y = principalPaid(cost.loan, 60)
  const cashToClose = cost.down + price * RVB.closingPct
  const bookUrl = `${SITE}/book?utm_source=rent-vs-buy&utm_campaign=renta-a-compra`
  const unsub = c.email ? `${SITE}/api/email/unsubscribe?e=${encodeURIComponent(c.email)}` : undefined

  const row = (label: string, value: string, bold = false) =>
    `<tr><td style="padding:5px 0;font-size:14px;color:#374151">${label}</td><td style="padding:5px 0;font-size:14px;text-align:right;${bold ? "font-weight:700;color:#0e1f3d" : "color:#374151"}">${value}</td></tr>`

  const homesHtml = homes.length
    ? `<h3 style="color:#0e1f3d;font-size:16px;margin:26px 0 10px;padding-bottom:6px;border-bottom:2px solid #c9a84c">Casas en venta en ${esc(where)} cerca de ese precio</h3>
       ${homes.map(h => {
         const m = ownCost(h.price, h.hoa)
         return `<a href="${SITE}/homes/${encodeURIComponent(h.key)}?utm_source=rent-vs-buy" style="display:block;text-decoration:none;color:inherit;margin:0 0 12px;border:1px solid #e5e7eb;border-radius:8px;overflow:hidden">
           ${h.photo ? `<img src="${esc(h.photo)}" alt="Casa en venta: ${esc(h.address)}" width="100%" style="display:block;width:100%;max-height:220px;object-fit:cover">` : ""}
           <div style="padding:10px 12px">
             <p style="margin:0;font-size:16px;font-weight:700;color:#0e1f3d">${usd(h.price)}</p>
             <p style="margin:2px 0 0;font-size:13px;color:#374151">${[h.beds != null ? `${h.beds} hab` : "", h.baths != null ? `${h.baths} baños` : "", h.sqft ? `${Number(h.sqft).toLocaleString("en-US")} pies²` : ""].filter(Boolean).join(" · ")}</p>
             <p style="margin:2px 0 0;font-size:13px;color:#6b7280">${esc(h.address)}</p>
             <p style="margin:6px 0 0;font-size:13px;color:#047857">≈ ${usd(m.total)}/mes estimado${h.hoa ? ` (incluye HOA ${usd(h.hoa)})` : ""}</p>
           </div></a>`
       }).join("")}`
    : ""

  const intro = step === 1
    ? `<p style="color:#374151;font-size:15px;margin:0 0 10px">Hola ${esc(first)} 👋 Soy Sofía, del equipo de Catherine Gomez.</p>
       <p style="color:#374151;font-size:15px;margin:0 0 10px">Mientras buscas renta, quería mostrarte algo que a muchos les sorprende: ${rentKnown ? `con lo que planeas pagar de renta (alrededor de <strong>${usd(rent)}/mes</strong>)` : `si pagas alrededor de <strong>${usd(rent)}/mes</strong> de renta`}, podrías estar pagando <strong>tu propia casa</strong>.</p>`
    : `<p style="color:#374151;font-size:15px;margin:0 0 10px">Hola ${esc(first)}, te escribo de nuevo con los números actualizados.</p>
       <p style="color:#374151;font-size:15px;margin:0 0 10px">Cada mes de renta son <strong>${usd(rent)}</strong> que no vuelven. Con ese mismo pago, esto es lo que podrías tener:</p>`

  const html = wrapEmail(`
    ${intro}
    <div style="background:#f9fafb;border:1px solid #e5e7eb;border-radius:10px;padding:14px 16px;margin:14px 0">
      <p style="margin:0 0 6px;font-size:13px;color:#6b7280;text-transform:uppercase;letter-spacing:.04em">Tu renta vs. ser dueño (estimado)</p>
      <table style="width:100%;border-collapse:collapse">
        ${row("Tu renta", `${usd(rent)}/mes`)}
        ${row(`Precio de casa con un pago similar`, usd(price), true)}
        ${row(`Pago mensual estimado (préstamo, impuestos, seguro y seguro FHA)`, `${usd(cost.total)}/mes`)}
        ${row(`Entrada FHA (3.5%)`, usd(cost.down))}
      </table>
    </div>
    <p style="color:#374151;font-size:14px;margin:0 0 8px">En 5 años: <strong>${usd(rent5y)}</strong> pagados de renta que no regresan, contra unos <strong>${usd(equity5y)}</strong> de tu préstamo ya pagados — dinero que se queda en tu casa.</p>
    <p style="color:#374151;font-size:14px;margin:0 0 8px">¿Y la entrada? Necesitarías alrededor de <strong>${usd(cashToClose)}</strong> entre entrada y gastos de cierre, pero en Miami-Dade y Broward hay <strong>programas de ayuda para la entrada</strong> para quienes compran su primera casa, y a veces el vendedor paga parte del cierre. Catherine te dice cuáles aplican a tu caso.</p>
    ${homesHtml}
    <p style="text-align:center;margin:24px 0 8px">
      <a href="${bookUrl}" style="display:inline-block;background:#0e1f3d;color:#fff;padding:12px 22px;border-radius:8px;font-size:15px;font-weight:600;text-decoration:none">Quiero saber cuánto califico</a>
    </p>
    <p style="color:#6b7280;font-size:13px;text-align:center;margin:0 0 18px">Es una llamada corta con Catherine y un prestamista. Sin costo y sin compromiso. O simplemente responde este correo.</p>
    <p style="color:#9ca3af;font-size:11px;margin:18px 0 0;line-height:1.5">Números ilustrativos, no son una oferta de préstamo. Supuestos: tasa fija a 30 años de ${RVB.ratePct}%, 3.5% de entrada (FHA), impuestos de propiedad ~${(RVB.taxPct * 100).toFixed(1)}% al año, seguro estimado y seguro hipotecario FHA. La tasa real, el APR y la aprobación dependen del prestamista y de tu crédito. HOA no incluido salvo donde se indica.</p>
  `, {
    agentName: "Catherine Gomez",
    unsubscribeUrl: unsub,
    preheader: `Con ${usd(rent)}/mes de renta podrías pagar una casa de ~${usd(price)}`,
  })

  const subject = step === 1
    ? `${first}, con ${usd(rent)} de renta podrías tener tu propia casa`
    : `${first}, ¿seguimos rentando? Mira los números otra vez`

  const sms = `Hola ${first}, soy Sofia del equipo de Catherine Gomez. Con lo que pagas de renta (~${usd(rent)}/mes) podrias pagar una casa de ~${usd(price)} en ${where} con 3.5% de entrada (estimado). Quieres que un prestamista te diga cuanto calificas, sin compromiso? Responde SI. STOP para salir.`

  return { html, subject, sms, rent, rentKnown: !!rentKnown, price, city, homes: homes.length }
}

const LEAD_SELECT = {
  id: true, firstName: true, email: true, phone: true, smsTCPAConsent: true, doNotText: true, doNotEmail: true, city: true,
  tags: { select: { tag: { select: { name: true } } } },
  notes: { select: { content: true }, orderBy: { createdAt: "desc" as const }, take: 20 },
}

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET || process.env.MLS_SYNC_SECRET
  const header = req.headers.get("x-cron-secret") || req.headers.get("authorization")?.replace("Bearer ", "")
  if (secret && header !== secret) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const url = new URL(req.url)

  // Preview one lead's email
  const previewId = url.searchParams.get("contactId")
  if (url.searchParams.get("preview") === "1" && previewId) {
    const c = await prisma.contact.findUnique({ where: { id: previewId }, select: LEAD_SELECT })
    if (!c) return NextResponse.json({ error: "contact not found" }, { status: 404 })
    const step = url.searchParams.get("step") === "2" ? 2 : 1
    const m = await buildMessage(c as Lead, step)
    return new NextResponse(m.html, { headers: { "Content-Type": "text/html; charset=utf-8" } })
  }

  const now = Date.now()
  const renters = {
    isArchived: false,
    status: { in: ["LEAD", "PROSPECT"] },
    OR: [
      { source: { in: ["RENTAL", "MARKETPLACE"] } },
      { tags: { some: { tag: { name: "Rentas" } } } },
      // People who used the /renta-o-compra calculator: 3 days later they get
      // the same comparison with real homes for sale near their price.
      { tags: { some: { tag: { name: "Renta vs Compra" } } } },
    ],
  }

  // Who already got step 1 / step 2
  const sent = await prisma.activity.findMany({
    where: { type: "RENT_VS_BUY", contactId: { not: null } },
    select: { contactId: true, metadata: true, createdAt: true },
  })
  const step1At = new Map<string, Date>()
  const step2 = new Set<string>()
  for (const a of sent) {
    let s = 1
    try { s = JSON.parse(a.metadata || "{}").step || 1 } catch { /* noop */ }
    if (s === 2) step2.add(a.contactId!)
    else step1At.set(a.contactId!, a.createdAt)
  }

  // Step 1: renters 3+ days old who never got it
  const firstWave = await prisma.contact.findMany({
    where: {
      ...renters,
      createdAt: { lte: new Date(now - FIRST_AFTER_DAYS * DAY) },
      id: { notIn: Array.from(step1At.keys()) },
    },
    select: LEAD_SELECT,
    orderBy: { createdAt: "desc" }, // newest renters first — warmest
    take: PER_RUN * 3,
  })

  // Step 2: got step 1 30+ days ago, no reminder yet, still a lead, no appointment since
  const dueReminder = Array.from(step1At.entries())
    .filter(([id, at]) => !step2.has(id) && now - at.getTime() >= REMINDER_AFTER_DAYS * DAY)
    .map(([id]) => id)
  const secondWave = dueReminder.length
    ? await prisma.contact.findMany({
        where: { ...renters, id: { in: dueReminder.slice(0, 200) } },
        select: { ...LEAD_SELECT, appointments: { select: { createdAt: true }, orderBy: { createdAt: "desc" as const }, take: 1 } },
      })
    : []

  const queue: { c: Lead; step: 1 | 2 }[] = []
  for (const c of firstWave) queue.push({ c: c as Lead, step: 1 })
  for (const c of secondWave as any[]) {
    const at = step1At.get(c.id)!
    if (c.appointments?.[0] && c.appointments[0].createdAt > at) continue
    queue.push({ c, step: 2 })
  }
  // Reachable: an email we may use, or an SMS-consented phone
  const reachable = queue.filter(({ c }) => (c.email && !c.doNotEmail) || (c.phone && c.smsTCPAConsent && !c.doNotText)).slice(0, PER_RUN)

  if (url.searchParams.get("dryRun") === "1") {
    return NextResponse.json({ ok: true, wouldSend: reachable.map(({ c, step }) => ({ id: c.id, name: c.firstName, step, email: !!c.email, sms: c.smsTCPAConsent })) })
  }

  let tag = await prisma.tag.findUnique({ where: { name: TAG } }).catch(() => null)
  if (!tag) tag = await prisma.tag.create({ data: { name: TAG, color: "#059669" } }).catch(() => null)

  const done: string[] = []
  for (const { c, step } of reachable) {
    try {
      const m = await buildMessage(c, step)
      let emailed = false, texted = false
      if (c.email && !c.doNotEmail) {
        emailed = await sendEmail({ to: c.email, subject: m.subject, html: m.html }).catch(() => false)
      }
      if (c.phone && c.smsTCPAConsent && !c.doNotText) {
        texted = !!(await sendSMS(c.phone, m.sms, undefined, { automated: true, contactId: c.id, quietHours: true }).catch(() => null))
      }
      if (!emailed && !texted) continue
      await prisma.activity.create({
        data: {
          type: "RENT_VS_BUY",
          contactId: c.id,
          title: `Comparativo renta vs. compra enviado (${step}/2)`,
          description: `Renta ~${usd(m.rent)}/mes → casa ~${usd(m.price)}${m.city ? ` en ${m.city}` : ""}. ${[emailed && "Email", texted && "SMS"].filter(Boolean).join(" + ")}.`,
          metadata: JSON.stringify({ step, rent: m.rent, price: m.price, city: m.city, emailed, texted }),
        },
      })
      // So Sofía has context if they reply
      await prisma.note.create({
        data: {
          contactId: c.id,
          content: `🏠 Sofía le envió el comparativo renta vs. compra (${step}/2): renta ~${usd(m.rent)}/mes → podría pagar una casa de ~${usd(m.price)}${m.city ? ` en ${m.city}` : ""} con FHA 3.5%. Si responde con interés: ofrecer llamada con Catherine y un prestamista para precalificar.`,
        },
      })
      if (tag) await prisma.contactTag.upsert({ where: { contactId_tagId: { contactId: c.id, tagId: tag.id } }, create: { contactId: c.id, tagId: tag.id }, update: {} }).catch(() => {})
      done.push(c.id)
    } catch (e: any) {
      console.error("[rent-to-buy]", c.id, e?.message || e)
    }
  }

  if (done.length) {
    await prisma.aINotification.create({
      data: {
        type: "RENT_TO_BUY",
        title: `🏠 Renta → compra: ${done.length} ${done.length === 1 ? "rentador recibió" : "rentadores recibieron"} su comparativo`,
        body: "Les mostré cuánta casa pueden pagar con lo que pagan de renta. Si responden, Sofía les ofrece una llamada contigo y un prestamista.",
        priority: "LOW",
        metadata: JSON.stringify({ contactIds: done }),
      },
    }).catch(() => {})
  }

  return NextResponse.json({ ok: true, sent: done.length, considered: reachable.length })
}
