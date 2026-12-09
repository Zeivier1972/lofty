export const dynamic = "force-dynamic"
export const maxDuration = 300

import { NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { buildWeeklyDeal, findInvestorDeals } from "@/lib/investor-deal"
import { sendPreview } from "@/lib/investor-deal-send"

// Investor deal of the week — the build half. Monday morning it picks this
// week's homes (cash-flow and balanced zones, protection filters) plus a
// rotating project, stores them as PENDING, and sends Catherine a preview of
// the exact email with a "review and approve" button, plus a bell notice.
//
// Nothing goes to subscribers from here: they get it only when Catherine
// approves the week in the CRM (/oferta-semanal → /api/investor-deal).
//
// ?build=1  run at startup: builds this week's picks only if none exist yet
//           (and previews them). A restart mid-week does nothing.
// ?dryRun=1 computes the picks and shows the per-city log; saves and sends nothing.

function authOk(req: Request): boolean {
  const secret = process.env.CRON_SECRET || process.env.MLS_SYNC_SECRET
  if (!secret) return true
  const header = req.headers.get("x-cron-secret") || req.headers.get("authorization")?.replace("Bearer ", "")
  return header === secret || new URL(req.url).searchParams.get("secret") === secret
}

export async function GET(req: Request) {
  if (!authOk(req)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const sp = new URL(req.url).searchParams
  const log: string[] = []

  if (sp.get("dryRun") === "1") {
    const { cashflow, balanced } = await findInvestorDeals(log)
    const subs = await prisma.savedSearch.count({ where: { isActive: true, alertType: "INVESTOR_DEAL" } })
    const brief = (d: any) => ({ address: d.address, city: d.city, price: d.price, rent: d.rent, comps: d.rentComps, capRate: d.capRate, cashFlow: d.cashFlow, cashFlow35: d.cashFlow35 })
    return NextResponse.json({ ok: true, dryRun: true, subscribers: subs, cashflow: cashflow.map(brief), balanced: balanced.map(brief), log })
  }

  // Monday: rebuild a still-PENDING week with fresh listings. Startup: only if missing.
  const { state, created } = await buildWeeklyDeal({ force: sp.get("build") !== "1", log })
  if (!state) return NextResponse.json({ ok: false, error: "No se encontraron casas que pasen los filtros esta semana", log })
  let preview: string | null = null
  if (created) preview = (await sendPreview(state, log)).sentTo
  return NextResponse.json({ ok: true, week: state.weekKey, status: state.status, created, preview, cashflow: state.cashflow.length, balanced: state.balanced.length, project: state.project?.name || null, log })
}
