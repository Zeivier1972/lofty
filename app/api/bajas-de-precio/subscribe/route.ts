export const dynamic = "force-dynamic"

import { NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { ingestLead } from "@/lib/lead-ingest"
import { capiSignalsFromRequest } from "@/lib/facebook"
import { isBotSubmission } from "@/lib/spam-guard"
import { SOFLA_CITIES } from "@/lib/sofla-cities"

/**
 * Sign-up for price-drop alerts from /bajas-de-precio — public, no auth.
 * Saves the lead (tag "Bajas de Precio") and a SavedSearch of type
 * PRICE_DROP that the daily price-drops job emails from. One alert per
 * person + city + price + beds; signing up again just reactivates it.
 */

const clean = (v: unknown, max: number) =>
  typeof v === "string" ? v.replace(/[\r\n]+/g, " ").trim().slice(0, max) : ""
const PRICES = [0, 300000, 400000, 500000, 650000, 800000, 1000000]
const usd = (n: number) => "$" + n.toLocaleString("en-US")

export async function POST(req: Request) {
  let body: any
  try { body = await req.json() } catch {
    return NextResponse.json({ error: "Solicitud inválida" }, { status: 400 })
  }
  if (clean(body.website, 200)) return NextResponse.json({ ok: true })

  const firstName = clean(body.firstName, 60)
  const email = clean(body.email, 120).toLowerCase()
  const phone = clean(body.phone, 30)
  if (isBotSubmission({ fields: [firstName] })) return NextResponse.json({ ok: true })
  if (!firstName) return NextResponse.json({ error: "Escribe tu nombre" }, { status: 400 })
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return NextResponse.json({ error: "Escribe un correo válido" }, { status: 400 })

  const city = SOFLA_CITIES.find(c => c.name === body.city)?.name || null
  const maxPrice = PRICES.includes(Number(body.maxPrice)) ? Number(body.maxPrice) : 0
  const minBeds = [0, 1, 2, 3, 4].includes(Number(body.minBeds)) ? Number(body.minBeds) : 0
  const label = [
    city || "Sur de la Florida",
    maxPrice ? `hasta ${usd(maxPrice)}` : "cualquier precio",
    minBeds ? `${minBeds}+ hab` : "",
  ].filter(Boolean).join(" · ")
  const sourceDetail = clean(body.sourceDetail, 300)

  try {
    const { contactId, isNew } = await ingestLead({
      firstName,
      lastName: "",
      email,
      phone: phone || undefined,
      source: "PRICE_DROP_ALERTS",
      campaign: clean(body.utmCampaign, 120) || "Bajas de Precio",
      budget: maxPrice || undefined,
      location: city || undefined,
      bedroomsMin: minBeds || undefined,
      message: `Alerta de bajas de precio (/bajas-de-precio): ${label}`,
      notes: sourceDetail ? `Origen: ${sourceDetail}` : undefined,
      smsConsent: body.smsConsent === true,
      skipCall: body.smsConsent !== true,
      tags: ["Bajas de Precio", ...(city ? [city] : [])],
      capi: capiSignalsFromRequest(req),
    })

    const existing = await prisma.savedSearch.findFirst({
      where: { contactId, alertType: "PRICE_DROP", city, maxPrice: maxPrice || null, minBeds: minBeds || null },
    })
    if (existing) {
      await prisma.savedSearch.update({ where: { id: existing.id }, data: { isActive: true } })
    } else {
      await prisma.savedSearch.create({
        data: {
          contactId, alertType: "PRICE_DROP", label: `Bajas de precio: ${label}`,
          city, maxPrice: maxPrice || null, minBeds: minBeds || null,
        },
      })
    }
    return NextResponse.json({ ok: true, isNew })
  } catch (e) {
    console.error("[bajas-de-precio/subscribe]", e)
    return NextResponse.json({ error: "No pudimos guardar tu alerta. Escríbenos por WhatsApp." }, { status: 500 })
  }
}
