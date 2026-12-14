export const dynamic = "force-dynamic"

import { NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { calendarOwnerId } from "@/lib/appointment-capture"
import { isAssignedToPartner } from "@/lib/referral"
import { applyTagAndEnroll } from "@/lib/lead-ingest"
import { sendEmail } from "@/lib/email"
import { sendSMS } from "@/lib/sms"
import { handleAppointmentBooked } from "@/lib/lead-flow"
import { easternWallTime, formatEastern, AGENT_TZ } from "@/lib/eastern-time"
import { sendCapiEvent, capiSignalsFromRequest } from "@/lib/facebook"
import { sendAppointmentMessage, whenFor } from "@/lib/appointment-message"

/** Promised to Parkside / Colombia bookings (app/parkside/colombia/trust.tsx). */
const GUIDE_URL = "https://www.catherinegomezrealtor.com/guias/guia-comprador-colombiano-miami.pdf"

export async function POST(req: Request) {
  try {
    const {
      date, time, slotMinutes = 30,
      firstName, lastName, email, phone,
      topic, message, type = "BUYER_CONSULTATION",
      meetingType = "PHONE",
      source, sourceDetail,
    } = await req.json()

    // Landing pages that run their own campaign nurture. The tag is what
    // enrols the lead in the matching CONTACT_TAGGED smart plan, so it has to
    // match the Facebook form's utm_campaign / utm_content exactly. Fixed
    // allowlist: this endpoint is public, so a caller cannot invent tags.
    const CAMPAIGN_TAGS: Record<string, string> = {
      HOUSE_OF_WELLNESS: "House of Wellness",
      DOMUS: "Domus Brickell Center",
      PRIMERA_CASA: "Primera Casa",
      RENTA_O_COMPRA: "Renta vs Compra",
      AYUDA_PAGO_INICIAL: "Ayuda Pago Inicial",
      PARKSIDE: "Parkside",
    }

    // Landing pages (e.g. /house-of-wellness) tag the lead with their own
    // source so campaign leads are countable. Anything else keeps "WEBSITE".
    // Sanitised because this endpoint is public.
    const safeSource = typeof source === "string"
      ? source.toUpperCase().replace(/[^A-Z0-9_]/g, "").slice(0, 40) || null
      : null
    const safeDetail = typeof sourceDetail === "string"
      ? sourceDetail.replace(/[\r\n]+/g, " ").slice(0, 300)
      : ""


    if (!date || !time || !firstName || !lastName) {
      return NextResponse.json({ error: "Faltan campos requeridos" }, { status: 400 })
    }

    // The slot is Catherine's (Miami) wall-clock time, not the server's.
    const startTime = easternWallTime(date, time)
    const endTime = new Date(startTime.getTime() + slotMinutes * 60000)

    if (isNaN(startTime.getTime())) {
      return NextResponse.json({ error: "Fecha/hora inválida" }, { status: 400 })
    }

    // Find or create contact
    let contact = null
    if (email) {
      contact = await prisma.contact.findFirst({ where: { email } })
    }
    if (!contact && phone) {
      // Match on the last 10 digits: the same person is often saved as
      // "+1 305…" in one place and "305-…" in another.
      const digits10 = String(phone).replace(/\D/g, "").slice(-10)
      contact = digits10.length >= 10
        ? await prisma.contact.findFirst({ where: { phone: { contains: digits10 } } })
        : await prisma.contact.findFirst({ where: { phone } })
    }
    if (!contact) {
      contact = await prisma.contact.create({
        data: {
          firstName,
          lastName,
          email: email || null,
          phone: phone || null,
          status: "LEAD",
          source: safeSource || "WEBSITE",
          leadScore: 40,
          notes: (message || safeDetail) ? {
            create: {
              content: [
                message ? `Mensaje al agendar cita: ${message}` : "",
                safeDetail ? `Origen de la campaña: ${safeDetail}` : "",
              ].filter(Boolean).join("\n"),
            },
          } : undefined,
        },
      })
    }

    // Catherine's login, so the booking shows in her calendar
    const agent = await calendarOwnerId().then(id => (id ? { id } : null))
    const aiCfg = await prisma.aIConfig.findFirst({ select: { realtorEmail: true, realtorPhone: true, realtorName: true, zoomLink: true } })
    const zoomLink = aiCfg?.zoomLink || "https://zoom.us/j/9840963033"
    const meetingLocation = meetingType === "ZOOM" ? `Zoom — ${zoomLink}` : "Teléfono"

    // Create appointment
    const appointment = await prisma.appointment.create({
      data: {
        title: `${topic || "Consulta"} — ${firstName} ${lastName}`,
        description: message || `Cita agendada en línea. Tema: ${topic || "General"}`,
        startTime,
        endTime,
        type,
        status: "SCHEDULED",
        location: meetingLocation,
        contactId: contact.id,
        ...(agent && { userId: agent.id }),
      },
    })

    // Tell Facebook a real appointment was booked. "Schedule" is the event the
    // ads can optimise for, so campaigns learn to find people who book — not
    // just people who fill a form. The appointment id de-duplicates retries.
    sendCapiEvent("Schedule", {
      email: email || contact.email,
      phone: phone || contact.phone,
      firstName,
      lastName,
      ...capiSignalsFromRequest(req),
    }, { eventId: `schedule_${appointment.id}` }).catch(e => console.error("[BOOKING] CAPI Schedule failed:", e))

    // Booked: stop the "¿agendamos?" sequences and move to Appointment Set.
    await handleAppointmentBooked(contact.id).catch(e => console.error("[BOOKING] post-booking flow failed:", e))

    // Tag campaign leads so they enter that campaign's smart plan — the same
    // sequence Facebook leads land in. Never blocks the booking.
    const campaignTag = safeSource ? CAMPAIGN_TAGS[safeSource] : undefined
    if (campaignTag) {
      await applyTagAndEnroll(contact.id, campaignTag)
        .catch(e => console.error("[BOOKING] Campaign tag failed:", e))
    }

    // Log activity
    await prisma.activity.create({
      data: {
        type: "APPOINTMENT_SCHEDULED",
        title: `Cita agendada: ${topic || "Consulta general"}`,
        description: `${firstName} ${lastName} agendó una cita para el ${date} a las ${time}`,
        contactId: contact.id,
        ...(agent && { userId: agent.id }),
      },
    })

    // Create task for Catherine — unless the lead belongs to a partner realtor.
    if (!(await isAssignedToPartner(contact.id))) {
      await prisma.task.create({
        data: {
          title: `Cita con ${firstName} ${lastName} — ${time}`,
          description: `Tema: ${topic || "Consulta"}\n${message ? `Mensaje: ${message}` : ""}`,
          priority: "HIGH",
          type: "APPOINTMENT",
          contactId: contact.id,
          dueDate: startTime,
          ...(agent && { assignedToId: agent.id }),
        },
      })
    }

    // Notify Catherine by email and SMS
    const cfg = aiCfg
    const appUrl = process.env.NEXT_PUBLIC_APP_URL || "https://lofty-production.up.railway.app"
    const formattedDateCath = new Date(startTime).toLocaleDateString("es-US", { timeZone: AGENT_TZ,
      weekday: "long", year: "numeric", month: "long", day: "numeric",
    })

    if (cfg?.realtorEmail) {
      const lines = [
        `Nombre: ${firstName} ${lastName}`,
        email ? `Email: ${email}` : "",
        phone ? `Tel: ${phone}` : "",
        `Tema: ${topic || "Consulta general"}`,
        `Fecha: ${formattedDateCath} a las ${time}`,
        message ? `Mensaje: ${message}` : "",
      ].filter(Boolean)

      sendEmail({
        to: cfg.realtorEmail,
        transactional: true,
        subject: `📅 Nueva cita: ${firstName} ${lastName} — ${formattedDateCath} ${time}`,
        html: `<p>Hola ${cfg.realtorName || "Catherine"},</p><p>Tienes una nueva cita agendada en línea:</p><ul>${lines.map(l => `<li>${l}</li>`).join("")}</ul><p><a href="${appUrl}/contacts/${contact.id}">Ver contacto en el CRM →</a></p>`,
        text: `Nueva cita:\n${lines.join("\n")}\n\nVer CRM: ${appUrl}/contacts/${contact.id}`,
      }).catch(e => console.error("[BOOKING] Realtor email failed:", e))
    }

    // Notify Catherine
    await prisma.aINotification.create({
      data: {
        title: `📅 Nueva cita: ${firstName} ${lastName}`,
        body: `${topic || "Consulta"} el ${new Date(startTime).toLocaleDateString("es-US", { timeZone: AGENT_TZ, weekday: "long", month: "long", day: "numeric" })} a las ${time}`,
        type: "APPOINTMENT_REQUEST",
        priority: "HIGH",
        contactId: contact.id,
        metadata: JSON.stringify({ date, time, topic, message }),
      },
    })

    // Text confirmation — a confirmed time in their messages is the single
    // best show-rate lever. Not automated: it answers their own booking.
    const when = formatEastern(startTime)
    // International numbers (Colombia) get it on WhatsApp when the template
    // is configured — see lib/appointment-message.ts.
    if (phone) {
      const how = meetingType === "ZOOM" ? `Zoom: ${zoomLink}` : "Ella te llamara a este numero."
      sendAppointmentMessage({
        kind: "confirm",
        phone,
        contactId: contact.id,
        firstName,
        start: startTime,
        how,
        smsText: `Hola ${firstName}, tu cita con ${cfg?.realtorName || "Catherine"} quedo confirmada para el ${whenFor(startTime, phone)}. ${how} Si necesitas cambiarla, responde a este mensaje.`,
      }).catch(e => console.error("[BOOKING] confirmation message failed:", e))
    }
    if (cfg?.realtorPhone) {
      sendSMS(cfg.realtorPhone, `📅 Nueva cita: ${firstName} ${lastName} — ${when}. ${topic || "Consulta"}${phone ? ` · ${phone}` : ""}`)
        .catch(() => {})
    }

    // Send confirmation email to lead
    if (email) {
      const formattedDate = new Date(startTime).toLocaleDateString("es-US", { timeZone: AGENT_TZ,
        weekday: "long", year: "numeric", month: "long", day: "numeric",
      })
      try {
        await sendEmail({
          to: email,
          transactional: true,
          subject: `✅ Cita Confirmada con Catherine / Your Appointment is Confirmed`,
          html: `
<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto">
  <div style="background:linear-gradient(135deg,#4F46E5,#7C3AED);padding:32px;border-radius:16px 16px 0 0;text-align:center">
    <h1 style="color:white;margin:0;font-size:24px">¡Cita Confirmada! 🎉</h1>
    <p style="color:#c4b5fd;margin:8px 0 0">Appointment Confirmed</p>
  </div>
  <div style="background:white;padding:32px;border-radius:0 0 16px 16px;border:1px solid #e5e7eb">
    <p style="color:#374151">Hola <strong>${firstName}</strong>,</p>
    <p style="color:#374151">Tu cita ha sido confirmada. Aquí están los detalles:</p>
    <div style="background:#F3F4F6;border-radius:12px;padding:20px;margin:20px 0">
      <p style="margin:0 0 8px;color:#6B7280;font-size:14px">📅 Fecha / Date</p>
      <p style="margin:0 0 16px;font-weight:bold;color:#111827">${formattedDate}</p>
      <p style="margin:0 0 8px;color:#6B7280;font-size:14px">⏰ Hora / Time</p>
      <p style="margin:0 0 16px;font-weight:bold;color:#111827">${time}</p>
      <p style="margin:0 0 8px;color:#6B7280;font-size:14px">📋 Tema / Topic</p>
      <p style="margin:0;font-weight:bold;color:#111827">${topic || "Consulta general"}</p>
    </div>
    ${meetingType === "ZOOM"
      ? `<div style="background:#EFF6FF;border:1px solid #BFDBFE;border-radius:12px;padding:16px;margin:16px 0">
          <p style="margin:0 0 8px;font-weight:bold;color:#1E40AF">📹 Tu enlace de Zoom / Your Zoom Link</p>
          <a href="${zoomLink}" style="color:#2563EB;word-break:break-all">${zoomLink}</a>
          <p style="margin:8px 0 0;font-size:13px;color:#3B82F6">Guarda este enlace — lo usarás el día de la cita.</p>
        </div>`
      : `<p style="color:#374151">Catherine te llamará al número que proporcionaste el día de la cita.</p>`
    }
    ${safeSource === "PARKSIDE" ? `<div style="background:#F6F3EC;border-left:3px solid #B59A6A;padding:16px;margin:16px 0">
      <p style="margin:0 0 6px;font-weight:bold;color:#1E2B23">📘 Su guía del comprador colombiano en Miami</p>
      <p style="margin:0 0 8px;color:#374151;font-size:14px">Cómo se protegen sus depósitos, cómo enviar los dólares, a nombre de quién comprar y qué declarar en Colombia.</p>
      <a href="${GUIDE_URL}" style="color:#2E4236;font-weight:bold">Descargar la guía (PDF)</a>
    </div>` : ""}
    <p style="color:#374151">Si necesitas cambiar o cancelar tu cita, por favor responde a este correo.</p>
    <hr style="border:none;border-top:1px solid #E5E7EB;margin:24px 0"/>
    <p style="color:#374151">Hi <strong>${firstName}</strong>, your appointment has been confirmed for ${formattedDate} at ${time}. ${meetingType === "ZOOM" ? `Join via Zoom: <a href="${zoomLink}">${zoomLink}</a>` : "Catherine will call you at the number you provided."}</p>
  </div>
</div>`,
        })
      } catch (e) {
        console.error("Confirmation email failed:", e)
      }
    }

    return NextResponse.json({
      success: true,
      appointmentId: appointment.id,
      message: "¡Cita confirmada! Te enviaremos un correo de confirmación.",
      ...(meetingType === "ZOOM" && { zoomLink }),
    })
  } catch (e) {
    console.error("Booking error:", e)
    return NextResponse.json({ error: "Error al agendar la cita" }, { status: 500 })
  }
}
