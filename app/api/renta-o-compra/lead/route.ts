export const dynamic = "force-dynamic"

import { NextResponse } from "next/server"
import { ingestLead } from "@/lib/lead-ingest"
import { capiSignalsFromRequest } from "@/lib/facebook"
import { isBotSubmission } from "@/lib/spam-guard"
import { SOFLA_CITIES } from "@/lib/sofla-cities"

/**
 * The /renta-o-compra calculator — public, no auth.
 *
 * The person already saw their comparison on screen; this saves them with the
 * numbers so Catherine opens the record knowing them. Tagged "Renta vs Compra"
 * (plus their city, when it is one of ours): the renters → buyers job picks
 * that tag up 3 days later and emails the same comparison with real homes for
 * sale near their price. "Presupuesto mensual:" is the line that job reads the
 * rent from.
 */

const clean = (v: unknown, max: number) =>
  typeof v === "string" ? v.replace(/[\r\n]+/g, " ").trim().slice(0, max) : ""
const money = (v: unknown, max: number) => {
  const n = Math.round(Number(v))
  return Number.isFinite(n) && n >= 0 && n <= max ? n : null
}
const usd = (n: number | null) => (n == null ? "—" : `$${n.toLocaleString("en-US")}`)

export async function POST(req: Request) {
  let body: any
  try { body = await req.json() } catch {
    return NextResponse.json({ error: "Solicitud inválida" }, { status: 400 })
  }

  // Honeypot — silent "ok" so a bot learns nothing.
  if (clean(body.website, 200)) return NextResponse.json({ ok: true })

  const firstName = clean(body.firstName, 60)
  const lastName = clean(body.lastName, 60)
  const email = clean(body.email, 120).toLowerCase()
  const phone = clean(body.phone, 30)

  if (isBotSubmission({ fields: [firstName, lastName] })) return NextResponse.json({ ok: true })

  if (!firstName) return NextResponse.json({ error: "Escribe tu nombre" }, { status: 400 })
  if (!email && !phone) {
    return NextResponse.json({ error: "Déjanos tu correo o tu WhatsApp" }, { status: 400 })
  }
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json({ error: "El correo no parece válido" }, { status: 400 })
  }

  const rent = money(body.rent, 50_000)
  const price = money(body.price, 10_000_000)
  const monthly = money(body.monthly, 100_000)
  const years = money(body.years, 30)
  const downPct = Number(body.downPct)
  const advantage = Math.round(Number(body.advantage))
  const city = SOFLA_CITIES.find(c => c.name === body.city)?.name || ""
  const sourceDetail = clean(body.sourceDetail, 300)
  const campaign = clean(body.utmCampaign, 120)

  const answers = [
    "Calculadora — ¿Rentar o comprar? (/renta-o-compra)",
    `Presupuesto mensual: ${usd(rent)}`,
    city && `Ciudad: ${city}`,
    price && `Casa comparada: ${usd(price)}${Number.isFinite(downPct) ? ` con ${Math.round(downPct * 1000) / 10}% de entrada` : ""}`,
    monthly && `Pago estimado de la casa: ${usd(monthly)}/mes`,
    years && Number.isFinite(advantage)
      ? `En ${years} años: ${advantage >= 0 ? `comprar sale ~${usd(advantage)} mejor` : `rentar sale ~${usd(-advantage)} mejor`}`
      : null,
  ].filter(Boolean).join(" | ")

  try {
    const { contactId, isNew } = await ingestLead({
      firstName,
      lastName,
      email: email || undefined,
      phone: phone || undefined,
      source: "RENTA_O_COMPRA",
      campaign: campaign || "Renta vs Compra",
      budget: price,
      location: city || undefined,
      message: answers,
      notes: sourceDetail ? `Origen: ${sourceDetail}` : undefined,
      smsConsent: body.smsConsent === true,
      // The automatic AI call only for someone who ticked the call/text box.
      skipCall: body.smsConsent !== true,
      tags: ["Renta vs Compra", ...(city ? [city] : [])],
      capi: capiSignalsFromRequest(req),
    })
    return NextResponse.json({ ok: true, contactId, isNew })
  } catch (e) {
    console.error("[renta-o-compra/lead]", e)
    return NextResponse.json(
      { error: "No pudimos guardar tus datos. Escríbenos por WhatsApp y te atendemos de inmediato." },
      { status: 500 },
    )
  }
}
