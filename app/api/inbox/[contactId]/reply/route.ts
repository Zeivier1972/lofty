export const dynamic = "force-dynamic"

import { NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { auth } from "@/lib/auth"
import { sendSMS, sendWhatsApp, sendWhatsAppTemplate, toE164 } from "@/lib/sms"
import { sendFacebookMessage } from "@/lib/facebook"
import { sendInstagramDM } from "@/lib/instagram"
import { clearBellFor } from "@/lib/hoy"
import { sendEmail, wrapEmail } from "@/lib/email"

export async function POST(req: Request, { params }: { params: { contactId: string } }) {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { message, channel = "sms", templateSid, mediaUrl } = await req.json()
  if (!message?.trim()) return NextResponse.json({ error: "Message required" }, { status: 400 })

  const contact = await prisma.contact.findUnique({
    where: { id: params.contactId },
    select: { id: true, phone: true, email: true, firstName: true, lastName: true, facebookPsid: true, instagramIgsid: true },
  })
  if (!contact) return NextResponse.json({ error: "Contact not found" }, { status: 404 })

  // ── Instagram DM ────────────────────────────────────────────────────────────
  if (channel === "instagram") {
    if (!contact.instagramIgsid) {
      return NextResponse.json({ error: "Este contacto no tiene Instagram vinculado" }, { status: 400 })
    }
    const ok = await sendInstagramDM(contact.instagramIgsid, message.trim(), { userId: (session.user?.id as string) || null })
    if (!ok) {
      return NextResponse.json({
        error: "Instagram no lo entregó. Solo se puede responder dentro de 24 horas desde su último mensaje — usa SMS, WhatsApp o email.",
      }, { status: 502 })
    }
    await Promise.all([
      prisma.activity.create({
        data: { type: "INSTAGRAM", title: "Mensaje enviado por Instagram", description: message.slice(0, 120), contactId: contact.id, userId: session.user?.id as string },
      }),
      prisma.contact.update({ where: { id: contact.id }, data: { lastContacted: new Date() } }),
    ])
    await clearBellFor(contact.id)
    return NextResponse.json({ success: true })
  }

  // ── Email ───────────────────────────────────────────────────────────────────
  if (channel === "email") {
    if (!contact.email) return NextResponse.json({ error: "Este contacto no tiene email" }, { status: 400 })
    // Reply in the same thread: reuse the subject of their last email.
    const lastIn = await prisma.email.findFirst({
      where: { contactId: contact.id, direction: "INBOUND" },
      orderBy: { createdAt: "desc" }, select: { subject: true },
    })
    const subject = lastIn?.subject
      ? (/^re:/i.test(lastIn.subject) ? lastIn.subject : `Re: ${lastIn.subject}`)
      : `${contact.firstName}, un mensaje de Catherine`
    const html = wrapEmail(
      message.trim().split(/\n{2,}/).map((p: string) => `<p>${p.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/\n/g, "<br>")}</p>`).join(""),
      { agentName: "Catherine Gómez", preheader: subject },
    )
    let ok = false
    try { ok = await sendEmail({ to: contact.email, subject, html, transactional: true }) } catch (e: any) { console.error("[inbox/reply email]", e?.message) }
    await prisma.email.create({
      data: {
        subject, body: message.trim(),
        fromAddress: process.env.RESEND_FROM || process.env.SMTP_FROM || "",
        toAddress: contact.email, direction: "OUTBOUND",
        status: ok ? "SENT" : "FAILED", sentAt: ok ? new Date() : null,
        contactId: contact.id, userId: (session.user?.id as string) || null,
      },
    })
    if (!ok) return NextResponse.json({ error: "No se pudo enviar el email" }, { status: 502 })
    await Promise.all([
      prisma.activity.create({
        data: { type: "EMAIL_SENT", title: `Email enviado: ${subject}`, description: message.slice(0, 120), contactId: contact.id, userId: session.user?.id as string },
      }),
      prisma.contact.update({ where: { id: contact.id }, data: { lastContacted: new Date() } }),
    ])
    await clearBellFor(contact.id)
    return NextResponse.json({ success: true })
  }

  // ── Facebook Messenger ───────────────────────────────────────────────────────
  if (channel === "facebook") {
    if (!contact.facebookPsid) {
      return NextResponse.json({ error: "Este contacto no tiene cuenta de Facebook Messenger vinculada" }, { status: 400 })
    }
    const msgId = await sendFacebookMessage(contact.facebookPsid, message)
    await prisma.facebookMessage.create({
      data: {
        psid: contact.facebookPsid,
        pageId: process.env.FACEBOOK_PAGE_ID || process.env.FB_PAGE_ID || "",
        body: message,
        direction: "OUTBOUND",
        status: msgId ? "SENT" : "FAILED",
        messageId: msgId || undefined,
        contactId: contact.id,
      },
    })
    await Promise.all([
      prisma.activity.create({
        data: {
          type: "FACEBOOK",
          title: "Mensaje enviado por Messenger",
          description: message.slice(0, 120),
          contactId: contact.id,
          userId: session.user?.id as string,
        },
      }),
      prisma.contact.update({ where: { id: contact.id }, data: { lastContacted: new Date() } }),
    ])
    await clearBellFor(contact.id)
    return NextResponse.json({ success: true })
  }

  // ── Require phone for SMS / WhatsApp ─────────────────────────────────────────
  if (!contact.phone) return NextResponse.json({ error: "Contact has no phone number" }, { status: 400 })

  const toNumber = toE164(contact.phone)
  const fromNumber = process.env.TWILIO_PHONE_NUMBER || ""
  const waFromNumber = process.env.TWILIO_WHATSAPP_NUMBER || fromNumber

  // ── WhatsApp ─────────────────────────────────────────────────────────────────
  if (channel === "whatsapp") {
    if (!process.env.TWILIO_ACCOUNT_SID || !process.env.TWILIO_AUTH_TOKEN) {
      return NextResponse.json({ error: "WhatsApp not configured: TWILIO credentials missing" }, { status: 503 })
    }
    try {
      if (templateSid) {
        await sendWhatsAppTemplate(toNumber, templateSid, { "1": contact.firstName })
      } else {
        // sendWhatsApp logs the outbound row itself.
        await sendWhatsApp(toNumber, message, mediaUrl || undefined, { contactId: contact.id })
      }
    } catch (e: any) {
      return NextResponse.json(
        { error: `WhatsApp falló: ${e?.message}. Usa una plantilla aprobada para iniciar contacto.` },
        { status: 502 }
      )
    }
    if (templateSid) {
      await prisma.whatsAppMessage.create({
        data: { body: message, fromNumber: waFromNumber, toNumber, direction: "OUTBOUND", status: "SENT", contactId: contact.id },
      })
    }
  } else {
    // ── SMS ───────────────────────────────────────────────────────────────────
    // sendSMS logs the outbound row itself.
    await sendSMS(toNumber, message, mediaUrl ? [mediaUrl] : undefined, { contactId: contact.id })
  }

  await Promise.all([
    prisma.activity.create({
      data: {
        type: channel === "whatsapp" ? "WHATSAPP" : "SMS",
        title: channel === "whatsapp" ? "WhatsApp enviado" : "SMS enviado",
        description: message.slice(0, 120),
        contactId: contact.id,
        userId: session.user?.id as string,
      },
    }),
    prisma.contact.update({ where: { id: contact.id }, data: { lastContacted: new Date() } }),
  ])

  await clearBellFor(contact.id)
  return NextResponse.json({ success: true })
}
