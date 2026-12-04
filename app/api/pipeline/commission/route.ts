export const dynamic = "force-dynamic"

import { NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { auth } from "@/lib/auth"

// Default commission % for the pipeline estimates (per-deal commissionPct overrides it).
const KEY = "pipeline_commission_pct"

export async function GET() {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const row = await prisma.setting.findUnique({ where: { key: KEY } }).catch(() => null)
  const pct = Number(row?.value)
  return NextResponse.json({ pct: pct > 0 ? pct : 3 })
}

export async function PUT(req: Request) {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const { pct } = await req.json().catch(() => ({}))
  const n = Number(pct)
  if (!Number.isFinite(n) || n <= 0 || n > 20) {
    return NextResponse.json({ error: "El porcentaje debe estar entre 0.1 y 20" }, { status: 400 })
  }
  const value = String(Math.round(n * 100) / 100)
  await prisma.setting.upsert({ where: { key: KEY }, update: { value }, create: { key: KEY, value } })
  return NextResponse.json({ pct: Number(value) })
}
