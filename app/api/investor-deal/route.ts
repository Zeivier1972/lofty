export const dynamic = "force-dynamic"
export const maxDuration = 300

import { NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { auth } from "@/lib/auth"
import { weekKeyFor, getWeekState, buildWeeklyDeal, swapPick, dropPick, restorePick, type Strategy } from "@/lib/investor-deal"
import { sendPreview, sendApprovedWeek } from "@/lib/investor-deal-send"

// Catherine's review of the investor email (CRM page /oferta-semanal).
// GET  → this week's picks + status.
// POST { action: "note", note } | { action: "swap", slot, key } | { action: "drop", slot } | { action: "restore", slot, key }
//      | { action: "preview" } (email me the preview again) | { action: "rebuild" }
//      | { action: "approve", note? } → approves and sends to subscribers.

async function payload(weekKey: string) {
  const [state, subscribers, cfg] = await Promise.all([
    getWeekState(weekKey),
    prisma.savedSearch.count({ where: { isActive: true, alertType: "INVESTOR_DEAL", contact: { isArchived: false } } }).catch(() => 0),
    prisma.aIConfig.findFirst({ select: { realtorEmail: true } }).catch(() => null),
  ])
  return { weekKey, state, subscribers, previewEmail: cfg?.realtorEmail || null }
}

export async function GET() {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  return NextResponse.json(await payload(weekKeyFor()))
}

export async function POST(req: Request) {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const body = await req.json().catch(() => ({}))
  const weekKey = weekKeyFor()
  const log: string[] = []
  const slot: Strategy = body.slot === "balanced" ? "balanced" : "cashflow"
  const note = typeof body.note === "string" ? body.note.slice(0, 1000) : undefined

  const current = await getWeekState(weekKey)
  if (body.action === "rebuild") {
    if (current && current.status !== "PENDING") return NextResponse.json({ error: "Esta semana ya fue aprobada." }, { status: 400 })
    const { state } = await buildWeeklyDeal({ force: true, log })
    if (!state) return NextResponse.json({ error: "El MLS no devolvió casas que pasen los filtros. Intenta más tarde.", log }, { status: 502 })
    return NextResponse.json({ ...(await payload(weekKey)), log })
  }
  if (!current) return NextResponse.json({ error: "Todavía no hay selección esta semana. Pulsa «Buscar casas ahora»." }, { status: 404 })
  if (current.status !== "PENDING" && body.action !== "preview") {
    return NextResponse.json({ error: "Esta semana ya fue aprobada y enviada." }, { status: 400 })
  }

  switch (body.action) {
    case "note":
      await prisma.investorDeal.update({ where: { weekKey }, data: { note: note?.trim() || null } })
      break
    case "swap":
      await swapPick(weekKey, slot, String(body.key || ""))
      break
    case "drop":
      await dropPick(weekKey, slot)
      break
    case "restore":
      await restorePick(weekKey, slot, String(body.key || ""))
      break
    case "preview": {
      const s = await getWeekState(weekKey)
      if (s) await sendPreview(s, log)
      break
    }
    case "approve": {
      const s = await getWeekState(weekKey)
      if (!s || (!s.cashflow.length && !s.balanced.length && !s.project)) return NextResponse.json({ error: "No hay nada que enviar." }, { status: 400 })
      const upd = await prisma.investorDeal.updateMany({
        where: { weekKey, status: "PENDING" },
        data: { status: "APPROVED", approvedAt: new Date(), ...(note !== undefined ? { note: note.trim() || null } : {}) },
      })
      if (!upd.count) return NextResponse.json({ error: "Ya estaba aprobada." }, { status: 409 })
      const r = await sendApprovedWeek(weekKey, log)
      return NextResponse.json({ ...(await payload(weekKey)), emailed: r.emailed, skipped: r.skipped, log })
    }
    default:
      return NextResponse.json({ error: "Acción desconocida" }, { status: 400 })
  }
  return NextResponse.json({ ...(await payload(weekKey)), log })
}
