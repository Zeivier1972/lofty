import { prisma } from "@/lib/prisma"

/**
 * Everyone in a project's Smart Plan also carries that project's tag, so
 * filters, lists and the contact summary find them however they were enrolled
 * (Facebook form, bulk enroll, by hand, Sofía…). Only some of those paths
 * tag; this fills the gap. It only ever adds tags, never removes them.
 *
 * Adding the tag here writes ContactTag directly, so it does not re-trigger
 * the plan's CONTACT_TAGGED auto-enrollment.
 */
const PLAN_TAGS: { plan: RegExp; tag: string }[] = [
  { plan: /park\s?side/i, tag: "Parkside" },
]

/** Tag the people enrolled in matching plans. Pass planId to sync just one plan. */
export async function syncPlanTags(planId?: string): Promise<number> {
  const plans = await prisma.smartPlan.findMany({
    where: planId ? { id: planId } : {},
    select: { id: true, name: true },
  })
  let added = 0
  for (const rule of PLAN_TAGS) {
    const ids = plans.filter(p => rule.plan.test(p.name)).map(p => p.id)
    if (!ids.length) continue
    const enrolled = await prisma.smartPlanEnrollment.findMany({
      where: { planId: { in: ids } },
      select: { contactId: true },
      distinct: ["contactId"],
    })
    if (!enrolled.length) continue
    const tag = await prisma.tag.upsert({ where: { name: rule.tag }, create: { name: rule.tag }, update: {} })
    const r = await prisma.contactTag.createMany({
      data: enrolled.map(e => ({ contactId: e.contactId, tagId: tag.id })),
      skipDuplicates: true,
    })
    added += r.count
  }
  return added
}
