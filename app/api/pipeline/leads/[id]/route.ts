export const dynamic = "force-dynamic"

import { NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { auth } from "@/lib/auth"
import { triggerStageOutreach } from "@/lib/lead-flow"
import { isBadLeadStage, retireBadLead } from "@/lib/bad-lead"

export async function PATCH(req: Request, { params }: { params: { id: string } }) {
  try {
    const session = await auth()
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

    const data = await req.json()
    // Per-deal commission %: null clears it (falls back to the default); keep it sane.
    if ("commissionPct" in data && data.commissionPct != null) {
      const n = Number(data.commissionPct)
      if (!Number.isFinite(n) || n <= 0 || n > 20) {
        return NextResponse.json({ error: "commissionPct must be between 0 and 20" }, { status: 400 })
      }
      data.commissionPct = n
    }
    const lead = await prisma.pipelineLead.update({
      where: { id: params.id },
      data,
      include: { contact: true, stage: true },
    })

    if (data.stageId && lead.contactId) {
      await prisma.activity.create({
        data: {
          type: "PIPELINE_MOVED",
          title: `Moved to ${lead.stage.name}`,
          contactId: lead.contactId,
          userId: session?.user?.id,
        },
      })
      // Manually moving a lead = the agent handled it → clear its notifications
      await prisma.aINotification.updateMany({
        where: { contactId: lead.contactId, isRead: false },
        data: { isRead: true },
      }).catch(() => {})

      // Moving INTO a Contacted stage sends the outreach text+email once
      await triggerStageOutreach(lead.contactId, lead.stage.name)
      // Bad Leads: cancel their tasks, pause Sofía, end every follow-up.
      if (isBadLeadStage(lead.stage.name)) await retireBadLead(lead.contactId).catch(e => console.error("[pipeline] bad lead:", e))
    }

    return NextResponse.json(lead)
  } catch {
    return NextResponse.json({ error: "Failed to update lead" }, { status: 500 })
  }
}
