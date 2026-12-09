export const dynamic = "force-dynamic"

import { NextResponse } from "next/server"
import { ingestLead } from "@/lib/lead-ingest"
import { capiSignalsFromRequest } from "@/lib/facebook"
import { isBotSubmission } from "@/lib/spam-guard"
import { COUNTIES, WORK, INCOME, CREDIT, SAVINGS, INCOME_PROOF } from "@/app/ayuda-pago-inicial/programs"

/**
 * The /ayuda-pago-inicial finder — public, no auth.
 *
 * The person already saw which kinds of help to ask about; this saves them
 * with their answers so Catherine (and the lender) start from them. Tagged
 * "Ayuda Pago Inicial" (+ "First-Time Buyer"). The automatic AI call only runs
 * if they ticked the call/text consent box.
 */

const clean = (v: unknown, max: number) =>
  typeof v === "string" ? v.replace(/[\r\n]+/g, " ").trim().slice(0, max) : ""
const pick = <T extends readonly string[]>(v: unknown, allowed: T) =>
  typeof v === "string" && (allowed as readonly string[]).includes(v) ? v : ""

const COUNTY_LOCATION: Record<string, string> = { "Miami-Dade": "Miami-Dade", Broward: "Broward", "Palm Beach": "Palm Beach" }

export async function POST(req: Request) {
  let body: any
  try { body = await req.json() } catch {
    return NextResponse.json({ error: "Solicitud inválida" }, { status: 400 })
  }

  if (clean(body.website, 200)) return NextResponse.json({ ok: true })

  const firstName = clean(body.firstName, 60)
  const lastName = clean(body.lastName, 60)
  const email = clean(body.email, 120).toLowerCase()
  const phone = clean(body.phone, 30)

  if (isBotSubmission({ fields: [firstName, lastName] })) return NextResponse.json({ ok: true })
  if (!firstName) return NextResponse.json({ error: "Escribe tu nombre" }, { status: 400 })
  if (!email && !phone) return NextResponse.json({ error: "Déjanos tu correo o tu WhatsApp" }, { status: 400 })
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json({ error: "El correo no parece válido" }, { status: 400 })
  }

  const a = body.answers || {}
  const firstTime = pick(a.firstTime, ["Sí", "No"] as const)
  const county = pick(a.county, COUNTIES)
  const work = pick(a.work, WORK)
  const income = pick(a.income, INCOME)
  const credit = pick(a.credit, CREDIT)
  const savings = pick(a.savings, SAVINGS)
  const proof = pick(a.proof, INCOME_PROOF)
  const programs = Array.isArray(body.programs)
    ? body.programs.filter((p: unknown) => typeof p === "string").slice(0, 8).map((p: string) => clean(p, 90))
    : []
  const sourceDetail = clean(body.sourceDetail, 300)
  const campaign = clean(body.utmCampaign, 120)

  const answers = [
    "Buscador — Ayuda para el pago inicial (/ayuda-pago-inicial)",
    firstTime && `Primera vivienda: ${firstTime}`,
    county && `Área: ${county}`,
    work && `Trabajo: ${work}`,
    income && `Ingreso del hogar: ${income}`,
    credit && `Crédito: ${credit}`,
    savings && `Ahorros: ${savings}`,
    proof && `Ingresos: ${proof}`,
    programs.length ? `Preguntar primero: ${programs.join("; ")}` : null,
  ].filter(Boolean).join(" | ")

  try {
    const { contactId, isNew } = await ingestLead({
      firstName,
      lastName,
      email: email || undefined,
      phone: phone || undefined,
      source: "AYUDA_PAGO_INICIAL",
      campaign: campaign || "Ayuda Pago Inicial",
      location: COUNTY_LOCATION[county] || undefined,
      message: answers,
      notes: sourceDetail ? `Origen: ${sourceDetail}` : undefined,
      smsConsent: body.smsConsent === true,
      skipCall: body.smsConsent !== true,
      tags: ["Ayuda Pago Inicial", ...(firstTime === "Sí" ? ["First-Time Buyer"] : [])],
      capi: capiSignalsFromRequest(req),
    })
    return NextResponse.json({ ok: true, contactId, isNew })
  } catch (e) {
    console.error("[ayuda-pago-inicial/lead]", e)
    return NextResponse.json(
      { error: "No pudimos guardar tus datos. Escríbenos por WhatsApp y te atendemos de inmediato." },
      { status: 500 },
    )
  }
}
