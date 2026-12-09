export const dynamic = "force-dynamic"
export const maxDuration = 300

import { NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { searchReducedListings, fetchListingsByKeys, fetchPrimaryPhotos, buildDisplayAddress } from "@/lib/bridge"
import { sendEmail, wrapEmail, emailClickUrl } from "@/lib/email"
import { sendSMS } from "@/lib/sms"
import { SOFLA_CITIES } from "@/lib/sofla-cities"

// Price-drop alerts. Daily:
//
//  1. Saved homes — a lead who saved a home on the site hears when THAT home
//     drops in price (email; a short SMS only with SMS consent). Catherine gets
//     a bell notice: a price drop on a home someone is watching is the best
//     reason to call them today.
//  2. Price-drop subscriptions (SavedSearch.alertType = "PRICE_DROP", from
//     /bajas-de-precio) — homes in their city and price range that dropped
//     since the last alert, up to 6 per email.
//
// A drop is announced once: the last price seen is stored per listing
// (ListingPriceSnapshot) and saved homes keep theirs on Property.price.
// Never calls. ?dryRun=1 lists what would go out without sending or saving.

const SITE = process.env.NEXT_PUBLIC_APP_URL || "https://www.catherinegomezrealtor.com"
const MIN_DROP = 0.01 // ignore changes under 1% (rounding, fee corrections)

const usd = (n: number) => "$" + Math.round(n).toLocaleString("en-US")
const pct = (from: number, to: number) => Math.round(((from - to) / from) * 1000) / 10
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!))

function authOk(req: Request): boolean {
  const secret = process.env.CRON_SECRET || process.env.MLS_SYNC_SECRET
  if (!secret) return true
  const header = req.headers.get("x-cron-secret") || req.headers.get("authorization")?.replace("Bearer ", "")
  return header === secret || new URL(req.url).searchParams.get("secret") === secret
}

type Drop = { key: string; address: string; city: string; was: number; now: number; photo?: string; beds?: number | null; baths?: number | null }

function homeCard(d: Drop, contactId: string): string {
  const link = emailClickUrl(contactId, `${SITE}/homes/${encodeURIComponent(d.key)}?utm_source=price-drop`, `Baja de precio: ${d.address}`)
  const specs = [d.beds ? `${d.beds} hab` : "", d.baths ? `${d.baths} baños` : ""].filter(Boolean).join(" · ")
  return `<a href="${link}" style="display:block;text-decoration:none;color:inherit;margin:0 0 12px;border:1px solid #e5e7eb;border-radius:8px;overflow:hidden">
    ${d.photo ? `<img src="${esc(d.photo)}" alt="${esc(d.address)}" width="536" style="width:100%;max-width:536px;height:200px;object-fit:cover;display:block"/>` : ""}
    <div style="padding:12px 14px">
      <p style="margin:0;font-size:13px;color:#b91c1c;font-weight:700">Bajó ${pct(d.was, d.now)}% · antes ${usd(d.was)}</p>
      <p style="margin:2px 0 0;font-size:20px;color:#0e1f3d;font-weight:800">${usd(d.now)}</p>
      <p style="margin:4px 0 0;font-size:13px;color:#374151">${esc(d.address)}${specs ? ` · ${specs}` : ""}</p>
    </div>
  </a>`
}

async function bellSummary(type: string, title: string, body: string, contactIds: string[]) {
  if (!contactIds.length) return
  await prisma.aINotification.create({
    data: {
      type, title, body, priority: "HIGH",
      contactId: contactIds.length === 1 ? contactIds[0] : null,
      metadata: JSON.stringify({ contactIds: contactIds.slice(0, 300) }),
    },
  }).catch(e => console.error("[price-drops] bell:", e))
}

export async function GET(req: Request) {
  if (!authOk(req)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const dryRun = new URL(req.url).searchParams.get("dryRun") === "1"
  const cfg = await prisma.aIConfig.findFirst({ select: { realtorName: true, realtorPhone: true } }).catch(() => null)
  const agentName = cfg?.realtorName || "Catherine Gomez"
  const log: string[] = []

  // ── 1. Saved homes ───────────────────────────────────────────────────────
  const saves = await prisma.propertySave.findMany({
    where: { isActive: true, property: { mlsId: { not: null } }, contact: { isArchived: false } },
    select: {
      contact: { select: { id: true, firstName: true, lastName: true, email: true, phone: true, doNotEmail: true, doNotText: true, smsTCPAConsent: true } },
      property: { select: { id: true, mlsId: true, address: true, city: true, price: true, bedrooms: true, bathrooms: true } },
    },
    take: 2000,
  })
  const current = await fetchListingsByKeys(saves.map(s => s.property.mlsId!))
  const droppedProps = new Map<string, Drop>()
  for (const s of saves) {
    const l = current[s.property.mlsId!]
    if (!l || l.StandardStatus !== "Active" || !l.ListPrice || !s.property.price) continue
    if (l.ListPrice <= s.property.price * (1 - MIN_DROP)) {
      droppedProps.set(s.property.id, {
        key: l.ListingKey, address: buildDisplayAddress(l) || s.property.address, city: l.City || s.property.city,
        was: s.property.price, now: l.ListPrice, beds: l.BedroomsTotal ?? s.property.bedrooms, baths: l.BathroomsTotalDecimal ?? s.property.bathrooms,
      })
    }
  }
  if (droppedProps.size) {
    const photos = await fetchPrimaryPhotos(Array.from(droppedProps.values()).map(d => d.key)).catch(() => ({} as Record<string, string>))
    droppedProps.forEach(d => { d.photo = photos[d.key] })
  }

  const savedWatchers: string[] = []
  const savedLines: string[] = []
  for (const s of saves) {
    const d = droppedProps.get(s.property.id)
    if (!d) continue
    const c = s.contact
    savedWatchers.push(c.id)
    savedLines.push(`${c.firstName} ${c.lastName || ""}`.trim() + ` — ${d.address} ${usd(d.was)} → ${usd(d.now)}`)
    if (dryRun) { log.push(`[dry] saved home ${d.address} ${usd(d.was)}→${usd(d.now)} → ${c.email || c.phone}`); continue }

    let emailed = false, texted = false
    if (c.email && !c.doNotEmail) {
      const unsub = `${SITE}/api/email/unsubscribe?e=${encodeURIComponent(c.email)}`
      const html = wrapEmail(`
        <p style="font-size:15px;color:#111827">Hola ${esc(c.firstName)},</p>
        <p style="font-size:15px;color:#111827">Buenas noticias: la casa que guardaste <strong>bajó de precio</strong>.</p>
        ${homeCard(d, c.id)}
        <p style="font-size:14px;color:#374151">Cuando una casa baja de precio suele haber más espacio para negociar. Si quieres verla o que te diga si el precio nuevo está bien para la zona, responde a este correo o escríbeme.</p>
      `, { agentName, agentPhone: cfg?.realtorPhone || undefined, unsubscribeUrl: unsub, preheader: `${d.address}: ahora ${usd(d.now)} (antes ${usd(d.was)})`, heroImage: d.photo })
      emailed = await sendEmail({ to: c.email, subject: `🔻 Bajó de precio: ${d.address}`, html }).catch(() => false)
    }
    if (c.phone && c.smsTCPAConsent && !c.doNotText) {
      texted = !!(await sendSMS(c.phone, `Hola ${c.firstName}, la casa que guardaste en ${d.city} bajo a ${usd(d.now)} (antes ${usd(d.was)}). Quieres verla? ${SITE}/homes/${encodeURIComponent(d.key)} - Catherine Gomez. STOP para salir.`, undefined, { automated: true, contactId: c.id, quietHours: true })
        .catch(() => null))
    }
    await prisma.activity.create({
      data: {
        type: "PRICE_DROP_ALERT", contactId: c.id,
        title: "Alerta: bajó de precio una casa que guardó",
        description: `${d.address}: ${usd(d.was)} → ${usd(d.now)} (−${pct(d.was, d.now)}%). ${[emailed && "Email", texted && "SMS"].filter(Boolean).join(" + ") || "Sin envío (sin email/consentimiento)"}.`,
      },
    }).catch(() => {})
    log.push(`✓ saved home ${d.address} → ${c.email || c.phone}`)
  }
  if (!dryRun) {
    for (const [propertyId, d] of Array.from(droppedProps.entries())) {
      await prisma.property.update({ where: { id: propertyId }, data: { price: d.now } }).catch(() => {})
    }
    await bellSummary(
      "PRICE_DROP",
      savedWatchers.length === 1 ? `🔻 Bajó de precio la casa que guardó ${savedLines[0].split(" — ")[0]}` : `🔻 ${savedWatchers.length} leads: bajó de precio una casa que guardaron`,
      `Buen motivo para llamar hoy. ${savedLines.slice(0, 5).join(" · ")}${savedLines.length > 5 ? " …" : ""}`,
      Array.from(new Set(savedWatchers)),
    )
  }

  // ── 2. Price-drop subscriptions ──────────────────────────────────────────
  const subs = await prisma.savedSearch.findMany({
    where: { isActive: true, alertType: "PRICE_DROP", contact: { isArchived: false } },
    include: { contact: { select: { id: true, firstName: true, email: true, doNotEmail: true } } },
    take: 500,
  })
  // One MLS query per distinct (city, price, beds) — subscriptions often repeat.
  const cache = new Map<string, any[]>()
  const seen = new Map<string, number>() // listingKey → current price, for snapshots
  const subWatchers: string[] = []
  for (const s of subs) {
    if (!s.contact?.email || s.contact.doNotEmail) continue
    const k = `${s.city || ""}|${s.minPrice || ""}|${s.maxPrice || ""}|${s.minBeds || ""}`
    let rows = cache.get(k)
    if (!rows) {
      rows = await searchReducedListings({ cities: s.city ? [s.city] : undefined, minPrice: s.minPrice || undefined, maxPrice: s.maxPrice || undefined, minBeds: s.minBeds || undefined, limit: 40 })
        .catch(e => { log.push(`✗ search ${k}: ${e.message}`); return [] as any[] })
      cache.set(k, rows)
    }
    const keys = rows.map(r => r.ListingKey)
    const snaps = keys.length ? await prisma.listingPriceSnapshot.findMany({ where: { listingKey: { in: keys } } }) : []
    const snap = new Map(snaps.map(x => [x.listingKey, x.price]))
    const since = s.lastNotifiedAt.getTime()
    const fresh: Drop[] = []
    for (const r of rows) {
      seen.set(r.ListingKey, r.ListPrice)
      const before = snap.get(r.ListingKey)
      const changedAt = r.PriceChangeTimestamp ? new Date(r.PriceChangeTimestamp).getTime() : 0
      // Dropped since we last looked, or (first time we see it) the MLS says
      // the price changed after this person's last alert.
      const isNew = before != null ? r.ListPrice <= before * (1 - MIN_DROP) : changedAt > since
      if (isNew) {
        fresh.push({
          key: r.ListingKey, address: buildDisplayAddress(r), city: r.City,
          was: before != null ? before : r.OriginalListPrice, now: r.ListPrice, beds: r.BedroomsTotal, baths: r.BathroomsTotalDecimal,
        })
      }
    }
    if (!fresh.length) continue
    const top = fresh.sort((a, b) => pct(b.was, b.now) - pct(a.was, a.now)).slice(0, 6)
    subWatchers.push(s.contactId)
    if (dryRun) { log.push(`[dry] subscription ${s.label}: ${fresh.length} → ${s.contact.email}`); continue }

    const photos = await fetchPrimaryPhotos(top.map(d => d.key)).catch(() => ({} as Record<string, string>))
    top.forEach(d => { d.photo = photos[d.key] })
    const slug = SOFLA_CITIES.find(c => c.name === s.city)?.slug
    const pageUrl = emailClickUrl(s.contactId, `${SITE}/bajas-de-precio${slug ? `/${slug}` : ""}?utm_source=price-drop`, "Bajas de precio: ver todas")
    const unsub = `${SITE}/api/email/unsubscribe?e=${encodeURIComponent(s.contact.email)}`
    const html = wrapEmail(`
      <p style="font-size:15px;color:#111827">Hola ${esc(s.contact.firstName)},</p>
      <p style="font-size:15px;color:#111827"><strong>${fresh.length} ${fresh.length === 1 ? "casa bajó" : "casas bajaron"} de precio</strong> en tu búsqueda: ${esc(s.label)}.</p>
      ${top.map(d => homeCard(d, s.contactId)).join("")}
      <p style="text-align:center;margin:20px 0"><a href="${pageUrl}" style="display:inline-block;background:#0e1f3d;color:#fff;padding:12px 26px;border-radius:10px;text-decoration:none;font-weight:700">Ver todas las bajas de precio</a></p>
      <p style="font-size:13px;color:#6b7280">¿Alguna te interesa? Responde este correo y la vemos, o te digo si el precio nuevo está bien para la zona.</p>
    `, { agentName, agentPhone: cfg?.realtorPhone || undefined, unsubscribeUrl: unsub, preheader: `${top[0].address}: ahora ${usd(top[0].now)} (antes ${usd(top[0].was)})` })
    const ok = await sendEmail({ to: s.contact.email, subject: `🔻 ${fresh.length} ${fresh.length === 1 ? "casa bajó" : "casas bajaron"} de precio${s.city ? ` en ${s.city}` : ""}`, html }).catch(() => false)
    await prisma.savedSearch.update({ where: { id: s.id }, data: { lastNotifiedAt: new Date() } }).catch(() => {})
    await prisma.activity.create({
      data: { type: "PRICE_DROP_ALERT", contactId: s.contactId, title: `Alerta: ${fresh.length} bajas de precio`, description: `${s.label}${ok ? "" : " (email no enviado)"}` },
    }).catch(() => {})
    log.push(`✓ subscription ${s.label}: ${fresh.length} → ${s.contact.email}`)
  }

  if (!dryRun) {
    for (const [listingKey, price] of Array.from(seen.entries())) {
      await prisma.listingPriceSnapshot.upsert({ where: { listingKey }, create: { listingKey, price }, update: { price } }).catch(() => {})
    }
    if (subWatchers.length >= 3) {
      await bellSummary("PRICE_DROP", `🔻 ${subWatchers.length} leads recibieron bajas de precio`, "Les llegó el correo de bajas de precio de su búsqueda. Los que abran o respondan son los más calientes.", Array.from(new Set(subWatchers)))
    }
  }

  return NextResponse.json({
    ok: true, dryRun,
    savedHomes: { watched: saves.length, dropped: droppedProps.size, alerted: savedWatchers.length },
    subscriptions: { total: subs.length, alerted: subWatchers.length },
    log: log.slice(0, 200),
  })
}
