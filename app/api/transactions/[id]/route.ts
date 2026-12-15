export const dynamic = "force-dynamic"

import { NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { onTransactionStatus, parseDay, recomputeChecklist } from "@/lib/transaction-flow"

export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const transaction = await prisma.transaction.findUnique({
    where: { id: params.id },
    include: {
      milestones: { orderBy: { order: "asc" } },
      documents: { orderBy: { uploadedAt: "desc" } },
      contact: { select: { id: true, firstName: true, lastName: true, email: true, phone: true } },
    },
  })
  if (!transaction) return NextResponse.json({ error: "Not found" }, { status: 404 })
  return NextResponse.json({ transaction })
}

export async function PATCH(req: Request, { params }: { params: { id: string } }) {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const body = await req.json()
  const allowed = ["status", "salePrice", "listPrice", "closeDate", "contractDate", "listingDate", "expirationDate", "notes", "title", "address", "city", "state", "zip", "mlsNumber", "commission", "commissionPercent", "earnestMoney", "earnestMoneyDueDate", "contactId"]
  const numeric = new Set(["salePrice", "listPrice", "commission", "commissionPercent", "earnestMoney"])
  const data: any = {}
  for (const key of allowed) {
    if (body[key] !== undefined) {
      if (key.includes("Date")) data[key] = parseDay(body[key])
      else if (numeric.has(key)) data[key] = body[key] === "" || body[key] === null ? null : parseFloat(body[key])
      else if (key === "contactId") data[key] = body[key] || null
      else data[key] = body[key]
    }
  }

  // Keep GCI in sync: if sale price or % changed but commission $ wasn't set
  // explicitly, recompute it (sale × % / 100).
  if (data.commission === undefined && (data.salePrice !== undefined || data.commissionPercent !== undefined)) {
    const existing = await prisma.transaction.findUnique({ where: { id: params.id }, select: { salePrice: true, commissionPercent: true } })
    const sale = data.salePrice !== undefined ? data.salePrice : existing?.salePrice ?? null
    const pct = data.commissionPercent !== undefined ? data.commissionPercent : existing?.commissionPercent ?? null
    if (sale != null && pct != null) data.commission = Math.round(sale * (pct / 100) * 100) / 100
  }

  const before = await prisma.transaction.findUnique({ where: { id: params.id }, select: { status: true } })
  if (!before) return NextResponse.json({ error: "Not found" }, { status: 404 })
  const transaction = await prisma.transaction.update({ where: { id: params.id }, data })

  // Dates moved → move the open checklist items with them. Status (or the
  // client link) changed → run the under-contract / closed steps.
  if (data.contractDate !== undefined || data.closeDate !== undefined || data.earnestMoneyDueDate !== undefined) {
    await recomputeChecklist(params.id).catch(e => console.error("[transactions] recompute error:", e))
  }
  let flow = null
  if (data.status !== undefined && data.status !== before.status) {
    flow = await onTransactionStatus(params.id, before.status).catch(e => { console.error("[transactions] flow error:", e); return null })
  } else if (data.contactId) {
    // A client linked after the fact still gets the pipeline move / past-client steps.
    flow = await onTransactionStatus(params.id, null).catch(e => { console.error("[transactions] flow error:", e); return null })
  }
  return NextResponse.json({ transaction, flow })
}
