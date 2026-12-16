export const dynamic = "force-dynamic"

import { NextResponse } from "next/server"
import { isBotSubmission } from "@/lib/spam-guard"
import { ingestLead } from "@/lib/lead-ingest"
import { capiSignalsFromRequest } from "@/lib/facebook"

/**
 * The website lead form (/capture) — public, no auth.
 *
 * Goes through `ingestLead`, like Facebook forms, Parkside and Domus, so a
 * website lead gets the same treatment: dedupe by email or phone (and
 * un-archive / "returning lead" alert if they were already in the CRM), the
 * New Leads pipeline stage, the bell + email + text to Catherine, scoring,
 * the welcome email, and Sofía's welcome text only if they ticked the SMS box.
 *
 * No automatic AI call: the form's consent box covers text messages only.
 * Catherine calls these leads herself; they sit at the top of Hoy.
 */

const clean = (v: unknown, max: number) =>
  typeof v === "string" ? v.replace(/[\r\n]+/g, " ").trim().slice(0, max) : ""

export async function POST(req: Request) {
  let body: any
  try { body = await req.json() } catch {
    return NextResponse.json({ error: "Solicitud inválida" }, { status: 400 })
  }

  const firstName = clean(body.firstName, 60)
  const lastName = clean(body.lastName, 60)
  const email = clean(body.email, 120).toLowerCase()
  const phone = clean(body.phone, 30)
  const area = clean(body.area, 120)
  const message = typeof body.message === "string" ? body.message.trim().slice(0, 2000) : ""
  const source = clean(body.source, 40) || "WEBSITE"
  const isSeller = body.type === "seller"
  const budgetNum = body.budget ? parseInt(String(body.budget).replace(/\D/g, ""), 10) || null : null

  if (isBotSubmission({ fields: [firstName, lastName] })) {
    console.warn("[leads/capture] bot submission dropped")
    return NextResponse.json({ success: true })
  }
  if (!firstName || (!email && !phone)) {
    return NextResponse.json({ error: "Name and contact info required" }, { status: 400 })
  }
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json({ error: "Email inválido" }, { status: 400 })
  }
  if (phone && phone.replace(/\D/g, "").length < 10) {
    return NextResponse.json({ error: "Teléfono inválido" }, { status: 400 })
  }

  try {
    const { contactId, isNew } = await ingestLead({
      firstName,
      lastName,
      email: email || undefined,
      phone: phone || undefined,
      source,
      message: message || undefined,
      smsConsent: !!body.smsConsent,
      smsOnlyWithConsent: true,
      skipCall: true,
      capi: capiSignalsFromRequest(req),
      ...(isSeller
        ? { seller: { address: area || undefined, estimatedValue: budgetNum } }
        : { budget: budgetNum, location: area || undefined }),
    })
    return NextResponse.json({ success: true, contactId, existing: !isNew })
  } catch (e) {
    console.error("Lead capture error:", e)
    return NextResponse.json({ error: "Failed to save lead" }, { status: 500 })
  }
}
