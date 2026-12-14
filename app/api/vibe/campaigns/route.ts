export const dynamic = "force-dynamic"

import { NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { easternWallTime } from "@/lib/eastern-time"
import { DAYPART_PRESETS, DraftGoal, GeoPick, VibeError, checkDraft, createDraftCampaign } from "@/lib/vibe"

const YMD = /^\d{4}-\d{2}-\d{2}$/

/**
 * POST → create a DRAFT campaign + strategy in Vibe. Never publishes: the CRM's
 * Vibe app has no campaigns:publish permission. Catherine reviews and launches
 * it inside Vibe.
 */
export async function POST(req: Request) {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const b = await req.json().catch(() => ({}))

  const startDate = String(b.startDate || ""), endDate = b.endDate ? String(b.endDate) : ""
  if (!YMD.test(startDate) || (endDate && !YMD.test(endDate))) return NextResponse.json({ error: "Fechas no válidas." }, { status: 400 })
  const todayMiami = new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" })
  if (startDate < todayMiami) return NextResponse.json({ error: "La fecha de inicio no puede ser antes de hoy." }, { status: 400 })

  const input = {
    advertiserId: String(b.advertiserId || ""),
    name: String(b.name || ""),
    goal: String(b.goal || "") as DraftGoal,
    optimizationType: String(b.optimizationType || ""),
    optimizationValue: Number(b.optimizationValue),
    budget: Number(b.budget),
    budgetType: b.budgetType === "GLOBAL" ? ("GLOBAL" as const) : ("DAILY" as const),
    startsAt: easternWallTime(startDate, "00:00").toISOString(),
    endsAt: endDate ? easternWallTime(endDate, "23:59", "59").toISOString() : null,
    geo: (Array.isArray(b.geo) ? b.geo : []).slice(0, 100).map((g: any) => ({ id: String(g?.id || ""), type: String(g?.type || "") })) as GeoPick[],
    daypart: ((DAYPART_PRESETS as readonly string[]).includes(b.daypart) ? b.daypart : "ANY_TIME_ANY_DAY") as (typeof DAYPART_PRESETS)[number],
    creativeIds: (Array.isArray(b.creativeIds) ? b.creativeIds : []).slice(0, 20).map(String),
  }
  const problems = checkDraft(input)
  if (problems.length) return NextResponse.json({ error: problems.join(" ") }, { status: 400 })

  try {
    const r = await createDraftCampaign(input)
    console.log(`[vibe] DRAFT campaign ${r.campaign.id} "${input.name}" $${input.budget} ${input.budgetType} by ${session.user?.email}`)
    return NextResponse.json(r)
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || "Error de Vibe" }, { status: e instanceof VibeError && e.status >= 400 && e.status < 600 ? e.status : 500 })
  }
}
