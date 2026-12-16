export const dynamic = "force-dynamic"

import { NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { getGciForecast, setGoal, miamiYear } from "@/lib/gci"

function parseYear(v: unknown): number | null {
  const y = Number(v)
  const now = miamiYear()
  return Number.isInteger(y) && y >= now - 5 && y <= now + 2 ? y : null
}

// GET /api/gci?year=2027 — commission goal and forecast for the year.
export async function GET(req: Request) {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const year = parseYear(new URL(req.url).searchParams.get("year") ?? miamiYear())
  if (!year) return NextResponse.json({ error: "Año inválido" }, { status: 400 })
  return NextResponse.json(await getGciForecast(year))
}

// PUT { year, goal } — set (or clear, with goal 0/null) the year's GCI goal.
export async function PUT(req: Request) {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const body = await req.json().catch(() => ({}))
  const year = parseYear(body.year)
  if (!year) return NextResponse.json({ error: "Año inválido" }, { status: 400 })
  const goal = body.goal == null || body.goal === "" ? null : Number(body.goal)
  if (goal !== null && (!Number.isFinite(goal) || goal < 0 || goal > 100_000_000)) {
    return NextResponse.json({ error: "Meta inválida" }, { status: 400 })
  }
  await setGoal(year, goal || null)
  return NextResponse.json(await getGciForecast(year))
}
