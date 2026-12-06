export const dynamic = "force-dynamic"

import { NextResponse } from "next/server"
import { ingestLead } from "@/lib/lead-ingest"
import { capiSignalsFromRequest } from "@/lib/facebook"
import { clientIp, rateLimit } from "@/lib/spam-guard"
import { cityBySlug } from "@/lib/sofla-cities"

/**
 * Rental inquiry form on /rentas and /rentas/[city] — public, no auth.
 *
 * Built for links posted on Facebook Marketplace (and anywhere else): those
 * inquiries otherwise land in Catherine's personal Messenger, where the CRM
 * never sees them. Same path as every other campaign (ingestLead), so dedupe,
 * welcome, notifications and tag-based smart plans behave the same. Tags are
 * "Rentas", the city, the specific community when the link names one, and
 * "Marketplace" when the link came from there.
 */

const BEDROOMS = ["Estudio", "1", "2", "3", "4+"]
const BUDGETS = ["Menos de $2,000", "$2,000 – $2,500", "$2,500 – $3,000", "$3,000 – $4,000", "Más de $4,000"]
const MOVE_IN = ["Lo antes posible", "En 30 días", "En 1 a 3 meses", "Solo estoy mirando"]

const pick = (v: unknown, allowed: string[]) =>
  typeof v === "string" && allowed.includes(v) ? v : ""
const clean = (v: unknown, max: number) =>
  typeof v === "string" ? v.replace(/[\r\n]+/g, " ").trim().slice(0, max) : ""

export async function POST(req: Request) {
  let body: any
  try { body = await req.json() } catch {
    return NextResponse.json({ error: "Solicitud inválida" }, { status: 400 })
  }

  // Honeypot: a value means a bot. Answer as if it worked.
  if (clean(body.website, 200)) return NextResponse.json({ ok: true })

  if (!rateLimit(`rentas:${clientIp(req)}`, 8, 60 * 60 * 1000).ok) {
    return NextResponse.json({ error: "Demasiados intentos. Escríbenos por WhatsApp." }, { status: 429 })
  }

  const firstName = clean(body.firstName, 60)
  const lastName = clean(body.lastName, 60)
  const email = clean(body.email, 120).toLowerCase()
  const phone = clean(body.phone, 30)

  if (!firstName) return NextResponse.json({ error: "Escribe tu nombre" }, { status: 400 })
  if (!email && !phone) {
    return NextResponse.json({ error: "Déjanos un teléfono o un correo para contactarte" }, { status: 400 })
  }
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json({ error: "El correo no parece válido" }, { status: 400 })
  }
  const digits = phone.replace(/\D/g, "")
  if (phone && (digits.length < 10 || digits.length > 15)) {
    return NextResponse.json({ error: "El teléfono no parece válido" }, { status: 400 })
  }

  // City comes from our own list only; the community (a building or
  // neighborhood named in the Marketplace link) is free text, kept short.
  const city = cityBySlug(clean(body.city, 40))?.name || ""
  const community = clean(body.community, 80)
  const bedrooms = pick(body.bedrooms, BEDROOMS)
  const budget = pick(body.budget, BUDGETS)
  const moveIn = pick(body.moveIn, MOVE_IN)
  const message = clean(body.message, 600)
  const sourceDetail = clean(body.sourceDetail, 300)
  const utmSource = clean(body.utmSource, 60).toLowerCase()
  const campaign = clean(body.utmCampaign, 120)
  const marketplace = utmSource.includes("marketplace")

  const where = [community, city].filter(Boolean).join(", ")
  const answers = [
    `Busca renta${where ? ` en ${where}` : " en South Florida"}`,
    bedrooms && `Habitaciones: ${bedrooms}`,
    budget && `Presupuesto mensual: ${budget}`,
    moveIn && `Mudanza: ${moveIn}`,
    message && `Mensaje: ${message}`,
  ].filter(Boolean).join(" | ")

  try {
    const { contactId, isNew } = await ingestLead({
      firstName,
      lastName,
      email: email || undefined,
      phone: phone || undefined,
      source: marketplace ? "MARKETPLACE" : "RENTAL",
      campaign: campaign || `Rentas${where ? ` — ${where}` : ""}`,
      location: city ? `${city}, FL` : undefined,
      bedroomsMin: bedrooms === "Estudio" ? 0 : bedrooms ? parseInt(bedrooms, 10) : undefined,
      message: answers,
      notes: sourceDetail ? `Origen: ${sourceDetail}` : undefined,
      smsConsent: body.smsConsent === true,
      rental: true,
      // The checkbox covers calls too; without it, no automatic AI call.
      skipCall: body.smsConsent !== true,
      tags: ["Rentas", city, community, marketplace ? "Marketplace" : ""].filter(Boolean),
      capi: capiSignalsFromRequest(req),
    })
    return NextResponse.json({ ok: true, contactId, isNew })
  } catch (e) {
    console.error("[rentas/lead]", e)
    return NextResponse.json(
      { error: "No pudimos registrar tu solicitud. Escríbenos por WhatsApp y te atendemos de inmediato." },
      { status: 500 },
    )
  }
}
