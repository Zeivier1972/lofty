export const dynamic = "force-dynamic"

import { NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { ensureChecklist, etDay, parseDay } from "@/lib/transaction-flow"

// "Agregar fechas del contrato" on a transaction that has no checklist yet
// (deals that were already under contract before the checklist existed).
export async function POST(_req: Request, { params }: { params: { id: string } }) {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const tx = await prisma.transaction.findUnique({ where: { id: params.id }, select: { contractDate: true } })
  if (!tx) return NextResponse.json({ error: "Not found" }, { status: 404 })
  if (!tx.contractDate) {
    await prisma.transaction.update({ where: { id: params.id }, data: { contractDate: parseDay(etDay(new Date())) } })
  }
  const created = await ensureChecklist(params.id)
  const milestones = await prisma.transactionMilestone.findMany({ where: { transactionId: params.id }, orderBy: { order: "asc" } })
  return NextResponse.json({ created, milestones })
}
