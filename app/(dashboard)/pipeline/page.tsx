export const dynamic = "force-dynamic"

import { prisma } from "@/lib/prisma"
import PipelineClient from "./pipeline-client"

export default async function PipelinePage() {
  let pipeline = null
  let allPipelines: any[] = []
  let defaultCommissionPct = 3

  try {
    ;[allPipelines, pipeline] = await Promise.all([
      prisma.pipeline.findMany({ orderBy: { createdAt: "asc" } }),
      prisma.pipeline.findFirst({
        where: { isDefault: true },
        include: {
          stages: {
            include: {
              leads: {
                include: {
                  // Only the fields the kanban cards render — not the full contact record
                  contact: {
                    select: {
                      id: true, firstName: true, lastName: true, phone: true, email: true,
                      lastContacted: true, source: true, createdAt: true,
                      tags: { include: { tag: true } },
                    },
                  },
                },
                orderBy: { createdAt: "desc" },
              },
            },
            orderBy: { order: "asc" },
          },
        },
      }),
    ])
  } catch (e) {
    console.error("Pipeline page error:", e)
  }
  // Catherine's usual commission (3%), editable on the pipeline page
  const pctRow = await prisma.setting.findUnique({ where: { key: "pipeline_commission_pct" } }).catch(() => null)
  if (Number(pctRow?.value) > 0) defaultCommissionPct = Number(pctRow!.value)

  return (
    <PipelineClient
      pipeline={JSON.parse(JSON.stringify(pipeline))}
      allPipelines={JSON.parse(JSON.stringify(allPipelines))}
      defaultCommissionPct={defaultCommissionPct}
    />
  )
}
