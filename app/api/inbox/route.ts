export const dynamic = "force-dynamic"

import { NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { auth } from "@/lib/auth"

// DMs from people who became contacts after they wrote (the bot links
// Contact.instagramIgsid later): attach those messages to the contact now.
async function linkInstagramMessages() {
  try {
    const loose = await prisma.instagramMessage.findMany({
      where: { contactId: null }, distinct: ["igsid"], select: { igsid: true }, take: 300,
    })
    if (loose.length === 0) return
    const contacts = await prisma.contact.findMany({
      where: { instagramIgsid: { in: loose.map(l => l.igsid) } },
      select: { id: true, instagramIgsid: true },
    })
    for (const c of contacts) {
      if (!c.instagramIgsid) continue
      await prisma.instagramMessage.updateMany({ where: { igsid: c.instagramIgsid, contactId: null }, data: { contactId: c.id } })
    }
  } catch (e: any) {
    console.warn("[inbox] instagram link skip:", e?.message)
  }
}

export async function GET(req: Request) {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { searchParams } = new URL(req.url)
  const channel = searchParams.get("channel") || "all"

  const only = (c: string) => channel === "all" || channel === c

  if (only("instagram")) await linkInstagramMessages()

  const [smsMessages, waMessages, fbMessages, portalMessages, emailMessages, igMessages] = await Promise.all([
    only("sms")
      ? prisma.sMSMessage.findMany({ where: { contactId: { not: null } }, orderBy: { createdAt: "desc" }, take: 500 })
      : [],
    only("whatsapp")
      ? prisma.whatsAppMessage.findMany({ where: { contactId: { not: null } }, orderBy: { createdAt: "desc" }, take: 500 })
      : [],
    only("facebook")
      ? prisma.facebookMessage.findMany({ where: { contactId: { not: null } }, orderBy: { createdAt: "desc" }, take: 500 })
      : [],
    only("portal")
      ? prisma.portalMessage.findMany({ where: { fromClient: true }, orderBy: { createdAt: "desc" }, take: 500 })
      : [],
    // Email: only people who actually wrote to us start a thread — outbound
    // alerts/drips alone would flood the inbox with one-way blasts.
    // Inbound emails have no isRead column: status RECEIVED = unread, READ = read.
    only("email")
      ? prisma.email.findMany({
          where: { direction: "INBOUND", contactId: { not: null } },
          select: { contactId: true, subject: true, body: true, status: true, createdAt: true },
          orderBy: { createdAt: "desc" }, take: 500,
        })
      : [],
    only("instagram")
      ? prisma.instagramMessage.findMany({ where: { contactId: { not: null } }, orderBy: { createdAt: "desc" }, take: 500 })
      : [],
  ])

  const threadMap = new Map<string, any>()

  for (const msg of smsMessages as any[]) {
    if (!msg.contactId) continue
    if (!threadMap.has(msg.contactId)) {
      threadMap.set(msg.contactId, {
        contactId: msg.contactId, lastMessage: msg.body, lastMessageAt: msg.createdAt,
        lastDirection: msg.direction, channel: "sms", unread: msg.direction === "INBOUND" && !msg.isRead,
      })
    } else if (msg.direction === "INBOUND" && !msg.isRead) {
      threadMap.get(msg.contactId).unread = true
    }
  }

  for (const msg of waMessages as any[]) {
    if (!msg.contactId) continue
    const existing = threadMap.get(msg.contactId)
    if (!existing) {
      threadMap.set(msg.contactId, {
        contactId: msg.contactId, lastMessage: msg.body, lastMessageAt: msg.createdAt,
        lastDirection: msg.direction, channel: "whatsapp", unread: msg.direction === "INBOUND" && !msg.isRead,
      })
    } else {
      if (msg.createdAt > existing.lastMessageAt) {
        Object.assign(existing, { lastMessage: msg.body, lastMessageAt: msg.createdAt, lastDirection: msg.direction, channel: "whatsapp" })
      }
      if (msg.direction === "INBOUND" && !msg.isRead) existing.unread = true
    }
  }

  for (const msg of fbMessages as any[]) {
    if (!msg.contactId) continue
    const existing = threadMap.get(msg.contactId)
    if (!existing) {
      threadMap.set(msg.contactId, {
        contactId: msg.contactId, lastMessage: msg.body, lastMessageAt: msg.createdAt,
        lastDirection: msg.direction, channel: "facebook", unread: msg.direction === "INBOUND" && !msg.isRead,
      })
    } else {
      if (msg.createdAt > existing.lastMessageAt) {
        Object.assign(existing, { lastMessage: msg.body, lastMessageAt: msg.createdAt, lastDirection: msg.direction, channel: "facebook" })
      }
      if (msg.direction === "INBOUND" && !msg.isRead) existing.unread = true
    }
  }

  for (const msg of portalMessages as any[]) {
    if (!msg.contactId) continue
    const existing = threadMap.get(msg.contactId)
    if (!existing) {
      threadMap.set(msg.contactId, {
        contactId: msg.contactId, lastMessage: msg.content, lastMessageAt: msg.createdAt,
        lastDirection: "INBOUND", channel: "portal", unread: !msg.isRead,
      })
    } else {
      if (msg.createdAt > existing.lastMessageAt) {
        Object.assign(existing, { lastMessage: msg.content, lastMessageAt: msg.createdAt, lastDirection: "INBOUND", channel: "portal" })
      }
      if (!msg.isRead) existing.unread = true
    }
  }

  for (const msg of emailMessages as any[]) {
    if (!msg.contactId) continue
    const preview = `✉️ ${msg.subject}`
    const unread = msg.status === "RECEIVED"
    const existing = threadMap.get(msg.contactId)
    if (!existing) {
      threadMap.set(msg.contactId, {
        contactId: msg.contactId, lastMessage: preview, lastMessageAt: msg.createdAt,
        lastDirection: "INBOUND", channel: "email", unread,
      })
    } else {
      if (msg.createdAt > existing.lastMessageAt) {
        Object.assign(existing, { lastMessage: preview, lastMessageAt: msg.createdAt, lastDirection: "INBOUND", channel: "email" })
      }
      if (unread) existing.unread = true
    }
  }

  for (const msg of igMessages as any[]) {
    if (!msg.contactId) continue
    const unread = msg.direction === "INBOUND" && !msg.isRead
    const existing = threadMap.get(msg.contactId)
    if (!existing) {
      threadMap.set(msg.contactId, {
        contactId: msg.contactId, lastMessage: msg.body, lastMessageAt: msg.createdAt,
        lastDirection: msg.direction, channel: "instagram", unread,
      })
    } else {
      if (msg.createdAt > existing.lastMessageAt) {
        Object.assign(existing, { lastMessage: msg.body, lastMessageAt: msg.createdAt, lastDirection: msg.direction, channel: "instagram" })
      }
      if (unread) existing.unread = true
    }
  }

  const contactIds = Array.from(threadMap.keys())
  const contacts = contactIds.length > 0
    ? await prisma.contact.findMany({
        where: { id: { in: contactIds } },
        select: { id: true, firstName: true, lastName: true, phone: true, email: true, leadScore: true, facebookPsid: true },
      })
    : []

  const contactMap = new Map(contacts.map(c => [c.id, c]))

  const threads = Array.from(threadMap.values())
    .map(t => ({ ...t, contact: contactMap.get(t.contactId) }))
    .filter(t => t.contact)
    .sort((a, b) => new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime())

  const unreadSms = (smsMessages as any[]).filter(m => m.direction === "INBOUND" && !m.isRead).length
  const unreadWa = (waMessages as any[]).filter(m => m.direction === "INBOUND" && !m.isRead).length
  const unreadFb = (fbMessages as any[]).filter(m => m.direction === "INBOUND" && !m.isRead).length
  const unreadPortal = (portalMessages as any[]).filter(m => !m.isRead).length
  const unreadEmail = (emailMessages as any[]).filter(m => m.status === "RECEIVED").length
  const unreadIg = (igMessages as any[]).filter(m => m.direction === "INBOUND" && !m.isRead).length

  return NextResponse.json({ threads, unreadSms, unreadWa, unreadFb, unreadPortal, unreadEmail, unreadIg })
}

// PATCH — mark all inbox messages as read
export async function PATCH() {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  await Promise.all([
    prisma.sMSMessage.updateMany({ where: { direction: "INBOUND", isRead: false }, data: { isRead: true } }),
    prisma.whatsAppMessage.updateMany({ where: { direction: "INBOUND", isRead: false }, data: { isRead: true } }),
    prisma.facebookMessage.updateMany({ where: { direction: "INBOUND", isRead: false }, data: { isRead: true } }),
    prisma.portalMessage.updateMany({ where: { fromClient: true, isRead: false }, data: { isRead: true } }),
    prisma.email.updateMany({ where: { direction: "INBOUND", status: "RECEIVED" }, data: { status: "READ" } }),
    prisma.instagramMessage.updateMany({ where: { direction: "INBOUND", isRead: false }, data: { isRead: true } }),
  ])

  return NextResponse.json({ ok: true })
}
