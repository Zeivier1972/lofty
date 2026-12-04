export const dynamic = "force-dynamic"

import { NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { auth } from "@/lib/auth"

// Emails may be HTML and carry the whole quoted thread; show the new text only.
function emailText(raw: string): string {
  let t = raw
  if (/<[a-z][\s\S]*>/i.test(t)) {
    t = t
      .replace(/<blockquote[\s\S]*$/i, "")
      .replace(/<div class="gmail_quote[\s\S]*$/i, "")
      .replace(/<(br|\/p|\/div)\s*\/?>/gi, "\n")
      .replace(/<[^>]+>/g, "")
      .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#39;/g, "'").replace(/&quot;/g, '"')
  }
  // Drop "On <date> ... wrote:" / "El ... escribió:" and everything quoted after it
  t = t.split(/\n\s*(On .{0,200}wrote:|El .{0,200}escribi[oó]:)/)[0]
  t = t.split("\n").filter(l => !l.trim().startsWith(">")).join("\n")
  return t.replace(/\n{3,}/g, "\n\n").trim().slice(0, 4000)
}

export async function GET(req: Request, { params }: { params: { contactId: string } }) {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { contactId } = params

  const contact = await prisma.contact.findUnique({
    where: { id: contactId },
    select: { id: true, firstName: true, lastName: true, phone: true, email: true, leadScore: true, status: true, facebookPsid: true, instagramIgsid: true },
  })
  if (!contact) return NextResponse.json({ error: "Not found" }, { status: 404 })

  // Instagram DMs by contact, or by their Instagram id (written before they were linked)
  const igWhere = contact.instagramIgsid
    ? { OR: [{ contactId }, { igsid: contact.instagramIgsid }] }
    : { contactId }

  const [smsMessages, waMessages, fbMessages, emails, igMessages] = await Promise.all([
    prisma.sMSMessage.findMany({ where: { contactId }, orderBy: { createdAt: "asc" }, take: 200 }),
    prisma.whatsAppMessage.findMany({ where: { contactId }, orderBy: { createdAt: "asc" }, take: 200 }),
    prisma.facebookMessage.findMany({ where: { contactId }, orderBy: { createdAt: "asc" }, take: 200 }),
    // Email history: everything they wrote, plus the emails Catherine wrote by
    // hand (userId set). Automated alerts/drips have no userId and stay out.
    prisma.email.findMany({
      where: { contactId, OR: [{ direction: "INBOUND" }, { userId: { not: null } }] },
      select: { id: true, subject: true, body: true, direction: true, status: true, createdAt: true },
      orderBy: { createdAt: "desc" }, take: 50,
    }),
    prisma.instagramMessage.findMany({ where: igWhere, orderBy: { createdAt: "desc" }, take: 200 }),
  ])

  const messages = [
    ...smsMessages.map(m => ({ ...m, channel: "sms" })),
    ...waMessages.map(m => ({ ...m, channel: "whatsapp" })),
    ...fbMessages.map(m => ({ ...m, channel: "facebook" })),
    ...igMessages.map(m => ({ ...m, channel: "instagram" })),
    ...emails.map(m => ({
      id: m.id, direction: m.direction, status: m.status, createdAt: m.createdAt,
      subject: m.subject, body: emailText(m.body), channel: "email",
    })),
  ].sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime())

  // Opening the conversation marks its inbound messages as read
  await Promise.all([
    prisma.sMSMessage.updateMany({ where: { contactId, direction: "INBOUND", isRead: false }, data: { isRead: true } }),
    prisma.whatsAppMessage.updateMany({ where: { contactId, direction: "INBOUND", isRead: false }, data: { isRead: true } }),
    prisma.facebookMessage.updateMany({ where: { contactId, direction: "INBOUND", isRead: false }, data: { isRead: true } }),
    prisma.portalMessage.updateMany({ where: { contactId, fromClient: true, isRead: false }, data: { isRead: true } }),
    prisma.email.updateMany({ where: { contactId, direction: "INBOUND", status: "RECEIVED" }, data: { status: "READ" } }),
    prisma.instagramMessage.updateMany({ where: { ...igWhere, direction: "INBOUND", isRead: false }, data: { isRead: true, contactId } }),
  ]).catch(() => {})

  // Instagram only lets a business answer within 24h of the person's last message.
  const lastIgIn = igMessages.find(m => m.direction === "INBOUND")
  const instagramWindowOpen = !!lastIgIn && Date.now() - new Date(lastIgIn.createdAt).getTime() < 24 * 3600 * 1000

  return NextResponse.json({ contact, messages, instagramWindowOpen })
}
