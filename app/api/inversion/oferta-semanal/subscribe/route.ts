export const dynamic = "force-dynamic"

import { NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { ingestLead } from "@/lib/lead-ingest"
import { capiSignalsFromRequest } from "@/lib/facebook"
import { isBotSubmission } from "@/lib/spam-guard"

/**
 * Sign-up for the weekly investor deal email (/inversion/oferta-de-la-semana).
 * Saves the lead (tag "Oferta Inversión Semanal") and a SavedSearch of type
 * INVESTOR_DEAL that the weekly job emails from. One per person; signing up
 * again updates the budget and reactivates it.
 */

const clean = (v: unknown, max: number) =>
  typeof v === "string" ? v.replace(/[\r\n]+/g, " ").trim().slice(0, max) : ""
const BUDGETS = [0, 250000, 350000, 450000, 650000]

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

  const maxPrice = BUDGETS.includes(Number(body.maxPrice)) ? Number(body.maxPrice) : 0
  const budgetLabel = maxPrice ? `hasta $${maxPrice.toLocaleString("en-US")}` : "cualquier precio"
  const sourceDetail = clean(body.sourceDetail, 300)

  try {
    const { contactId, isNew } = await ingestLead({
      firstName,
      lastName: "",
      email,
      phone: phone || undefined,
      source: "INVESTOR_DEAL_WEEKLY",
      campaign: clean(body.utmCampaign, 120) || "Oferta Inversión Semanal",
      budget: maxPrice || undefined,
      message: `Suscripción a la oferta de inversión de la semana (/inversion/oferta-de-la-semana): ${budgetLabel}`,
      notes: sourceDetail ? `Origen: ${sourceDetail}` : undefined,
      smsConsent: body.smsConsent === true,
      skipCall: body.smsConsent !== true,
      tags: ["Oferta Inversión Semanal", "Inversionista"],
      capi: capiSignalsFromRequest(req),
    })

    const existing = await prisma.savedSearch.findFirst({ where: { contactId, alertType: "INVESTOR_DEAL" } })
    const data = { isActive: true, maxPrice: maxPrice || null, label: `Oferta de inversión semanal: ${budgetLabel}` }
    if (existing) await prisma.savedSearch.update({ where: { id: existing.id }, data })
    else await prisma.savedSearch.create({ data: { ...data, contactId, alertType: "INVESTOR_DEAL" } })

    return NextResponse.json({ ok: true, isNew })
  } catch (e) {
    console.error("[inversion/oferta-semanal/subscribe]", e)
    return NextResponse.json({ error: "No pudimos guardar tu suscripción. Escríbenos por WhatsApp." }, { status: 500 })
  }
}
