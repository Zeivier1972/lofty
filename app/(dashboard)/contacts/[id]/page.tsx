export const dynamic = "force-dynamic"

import { prisma } from "@/lib/prisma"
import { notFound } from "next/navigation"
import ContactDetailClient from "./contact-detail-client"
import { buildContactSummary } from "@/lib/contact-summary"
import { HUMAN_TOUCH } from "@/lib/hoy"

export default async function ContactDetailPage({ params }: { params: { id: string } }) {
  const contact = await prisma.contact.findUnique({
    where: { id: params.id },
    include: {
      tags: { include: { tag: true } },
      notes: { include: { author: { select: { name: true } } }, orderBy: [{ isPinned: "desc" }, { createdAt: "desc" }] },
      tasks: { include: { assignedTo: { select: { name: true } } }, orderBy: { createdAt: "desc" } },
      activities: { orderBy: { createdAt: "desc" }, take: 30 },
      emails: { orderBy: { createdAt: "desc" }, take: 20 },
      dialerCalls: { orderBy: { createdAt: "desc" }, take: 20 },
      appointments: { orderBy: { startTime: "desc" }, take: 5 },
      transactions: { orderBy: { createdAt: "desc" } },
      pipelineLeads: { include: { stage: { include: { pipeline: true } } }, orderBy: { updatedAt: "desc" } },
      enrollments: { include: { plan: true } },
      propertyInterests: { include: { property: true } },
      propertySaves: { include: { property: true }, where: { isActive: true }, orderBy: { createdAt: "desc" } },
      assignedTo: { select: { id: true, name: true, email: true } },
      leadReferrals: {
        include: {
          partner: { select: { id: true, name: true, brokerage: true, phone: true, email: true } },
          updates: { orderBy: { createdAt: "desc" } },
        },
        orderBy: { sentAt: "desc" },
      },
    },
  })

  if (!contact) notFound()

  // Opening a lead = implicit acknowledgment: clear their unread notifications
  // so the bell badge reflects only leads Catherine hasn't looked at yet.
  await prisma.aINotification.updateMany({
    where: { contactId: params.id, isRead: false },
    data: { isRead: true },
  }).catch(() => {})

  // Properties Sofia sent via match-alert emails
  const rawAlerts = await prisma.propertyAlertSent.findMany({
    where: { contactId: params.id },
    orderBy: { sentAt: "desc" },
    take: 30,
  })
  const alertPropertyIds = rawAlerts.map(a => a.propertyId)
  const alertProperties = alertPropertyIds.length > 0
    ? await prisma.property.findMany({
        where: { id: { in: alertPropertyIds } },
        select: { id: true, address: true, city: true, state: true, price: true, bedrooms: true, bathrooms: true, images: true, mlsId: true },
      })
    : []
  const alertsSent = rawAlerts
    .map(a => ({ ...a, property: alertProperties.find(p => p.id === a.propertyId) || null }))
    .filter(a => a.property !== null)

  const [smsMessages, whatsAppMessages, myActivities] = await Promise.all([
    prisma.sMSMessage.findMany({
      where: { contactId: params.id },
      orderBy: { createdAt: "desc" },
      take: 50,
    }),
    prisma.whatsAppMessage.findMany({
      where: { contactId: params.id },
      orderBy: { createdAt: "desc" },
      take: 50,
    }),
    // Catherine's own calls/texts/"Listo" — loaded on their own so Sofía's
    // automatic activity can never push them out of the latest 30.
    prisma.activity.findMany({
      where: { contactId: params.id, ...HUMAN_TOUCH },
      orderBy: { createdAt: "desc" },
      take: 50,
    }),
  ])
  const seenActivity = new Set(contact.activities.map(a => a.id))
  const activities = [...contact.activities, ...myActivities.filter(a => !seenActivity.has(a.id))]
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())

  const pipeline = await prisma.pipeline.findFirst({
    where: { isDefault: true },
    include: { stages: { orderBy: { order: "asc" } } },
  })

  // Sofía's one-paragraph summary; never let it break the page.
  const summary = await buildContactSummary(params.id).catch(e => {
    console.error("[contact-summary]", e)
    return null
  })

  return <ContactDetailClient
    summary={summary}
    contact={JSON.parse(JSON.stringify({ ...contact, activities }))}
    smsMessages={JSON.parse(JSON.stringify(smsMessages))}
    whatsAppMessages={JSON.parse(JSON.stringify(whatsAppMessages))}
    stages={JSON.parse(JSON.stringify(pipeline?.stages || []))}
    pipelineId={pipeline?.id || ""}
    alertsSent={JSON.parse(JSON.stringify(alertsSent))}
  />
}
