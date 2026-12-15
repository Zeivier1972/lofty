export const dynamic = "force-dynamic"

import { NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { onTransactionStatus, parseDay } from "@/lib/transaction-flow"

export async function POST(req: Request) {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { title, address, city, state, zip, type, status, contactId, salePrice, listPrice, closeDate, contractDate, commissionPercent, commission, mlsNumber, notes, earnestMoney, earnestMoneyDueDate } = await req.json()

  if (!title?.trim() || !address?.trim() || !city?.trim() || !state?.trim() || !zip?.trim()) {
    return NextResponse.json({ error: "title, address, city, state, zip are required" }, { status: 400 })
  }

  const sale = salePrice ? parseFloat(salePrice) : null
  const pct = commissionPercent !== undefined && commissionPercent !== "" && commissionPercent !== null ? parseFloat(commissionPercent) : null
  // GCI = sale price × commission %  (works for both sales and leases, where
  // "sale price" is the monthly rent and the rate is typically 50%). If an
  // explicit commission $ is provided, it wins.
  const gci = commission !== undefined && commission !== "" && commission !== null
    ? parseFloat(commission)
    : (sale != null && pct != null ? Math.round(sale * (pct / 100) * 100) / 100 : null)

  const transaction = await prisma.transaction.create({
    data: {
      title: title.trim(),
      address: address.trim(),
      city: city.trim(),
      state: state.trim(),
      zip: zip.trim(),
      type: type || "BUYER",
      // A buyer transaction starts at the contract; only listings start active.
      status: status || ((type || "BUYER") === "SELLER" ? "ACTIVE_LISTING" : "UNDER_CONTRACT"),
      contactId: contactId || null,
      salePrice: sale,
      listPrice: listPrice ? parseFloat(listPrice) : null,
      commissionPercent: pct,
      commission: gci,
      closeDate: parseDay(closeDate),
      contractDate: parseDay(contractDate),
      earnestMoney: earnestMoney !== undefined && earnestMoney !== "" && earnestMoney !== null ? parseFloat(earnestMoney) : null,
      earnestMoneyDueDate: parseDay(earnestMoneyDueDate),
      mlsNumber: mlsNumber?.trim() || null,
      notes: notes?.trim() || null,
      agentId: (session.user as any)?.id,
    },
  })

  // Under contract → date checklist + pipeline move; closed → past-client flow.
  const flow = await onTransactionStatus(transaction.id, null).catch(e => {
    console.error("[transactions] flow error:", e)
    return null
  })

  return NextResponse.json({ transaction, flow }, { status: 201 })
}
