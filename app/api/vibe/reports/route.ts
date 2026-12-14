export const dynamic = "force-dynamic"

import { NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { VibeError, createCampaignReport, listAdvertisers } from "@/lib/vibe"

/** POST { days } → starts an async Vibe report for all advertisers. Poll GET /api/vibe/reports/:id. */
export async function POST(req: Request) {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const body = await req.json().catch(() => ({}))
  const days = [7, 14, 30, 45].includes(Number(body.days)) ? Number(body.days) : 30
  try {
    const advertisers = await listAdvertisers()
    if (!advertisers.length) return NextResponse.json({ error: "Tu cuenta de Vibe todavía no tiene anunciantes." }, { status: 404 })
    const report = await createCampaignReport(advertisers.map(a => a.id), days)
    return NextResponse.json({ report })
  } catch (e: any) {
    const status = e instanceof VibeError ? e.status : 500
    return NextResponse.json({ error: e?.message || "Error de Vibe" }, { status: status >= 400 && status < 600 ? status : 500 })
  }
}
