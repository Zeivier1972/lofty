export const dynamic = "force-dynamic"

import { NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { getLoanOfficer } from "@/lib/lender-auth"
import { handlePreApproved } from "@/lib/lead-flow"

const VALID_STATUSES = ["NEW", "CONTACTED", "PRE_APPROVED", "DOCS_REQUESTED", "CLOSED", "LOST"]

// PATCH — loan officer updates their progress status on a paid lead
export async function PATCH(req: Request, { params }: { params: { id: string } }) {
  const partner = await getLoanOfficer()
  if (!partner) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { loStatus } = await req.json()
  if (!VALID_STATUSES.includes(loStatus)) {
    return NextResponse.json({ error: "Estado inválido" }, { status: 400 })
  }

  const share = await prisma.leadShare.findUnique({ where: { id: params.id } })
  const canAccess = share && share.loanOfficerId === partner.id &&
    (share.status === "PAID" || share.status === "ACTIVE")
  if (!canAccess) return NextResponse.json({ error: "Lead no encontrado" }, { status: 404 })

  await prisma.leadShare.update({ where: { id: share.id }, data: { loStatus } })

  await prisma.activity.create({
    data: {
      type: "NOTE",
      title: `${partner.name} actualizó el estado del préstamo`,
      description: `Estado: ${loStatus.replace(/_/g, " ")}`,
      contactId: share.contactId,
    },
  }).catch(() => {})

  if (loStatus === "PRE_APPROVED" && share.loStatus !== "PRE_APPROVED") {
    await handlePreApproved(share.contactId, partner.name || "El prestamista")
      .catch(e => console.error("[lender] pre-approval flow failed:", e))
  }

  return NextResponse.json({ success: true })
}
