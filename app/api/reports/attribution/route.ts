export const dynamic = "force-dynamic"
export const maxDuration = 60

import { NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { buildAttributionReport } from "@/lib/attribution-report"

// ROI / attribution — the computation lives in lib/attribution-report.ts.

export async function GET(req: Request) {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const range = new URL(req.url).searchParams.get("range") || "365"
  return NextResponse.json(await buildAttributionReport(range))
}

// Save/update manual spend for a source or campaign label.
export async function POST(req: Request) {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const body = await req.json().catch(() => ({}))
  const display = String(body.label || "").trim()
  const amount = Number(body.amount)
  if (!display) return NextResponse.json({ error: "label required" }, { status: 400 })
  if (!isFinite(amount) || amount < 0) return NextResponse.json({ error: "invalid amount" }, { status: 400 })

  const label = display.toLowerCase()
  await prisma.marketingSpend.upsert({
    where: { label },
    update: { amount, display },
    create: { label, display, amount },
  })
  return NextResponse.json({ ok: true, label, amount })
}
