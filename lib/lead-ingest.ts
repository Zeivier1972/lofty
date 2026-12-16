import { prisma } from "@/lib/prisma"
import { scoreContact } from "@/lib/scoring"
import { triggerOutboundCall } from "@/lib/vapi"
import { sendEmail } from "@/lib/email"
import { sendSMS, sendWhatsApp, sendWhatsAppTemplate, toE164 } from "@/lib/sms"
import { sendCapiEvent, type CapiBrowserSignals } from "@/lib/facebook"
import { findEventByTag, rsvpUrl, eventShortUrl } from "@/lib/events"
import { isLabelTag } from "@/lib/facebook-form-tags"
import { appendEventLeadToSheet } from "@/lib/google-sheets"

export interface LeadData {
  firstName: string
  lastName?: string
  email?: string
  phone?: string
  source: string          // FACEBOOK | GOOGLE | ZAPIER | MANYCHAT | WEBSITE | SMS | etc.
  campaign?: string       // ad campaign name if available
  budget?: number | null
  location?: string
  bedroomsMin?: number | null
  propertyType?: string
  message?: string
  notes?: string          // extra context from form answers
  smsConsent?: boolean
  facebookLeadId?: string
  tags?: string[]        // tag names to apply on creation (triggers smart plan enrollment)
  eventDay?: string      // event form answer "¿Qué día quieres atender?" — synced to the event sheet
  /** Skip the automatic welcome SMS + email. For leads captured in a DM
   *  conversation (Instagram/Facebook bots) that have already been thanked and
   *  sent the guide there — the welcome on top made ~5 messages land at once. */
  skipWelcome?: boolean
  /** Looking to rent, not buy. No default buyer search, no for-sale listing
   *  alerts (they would get $400k+ homes they never asked about), and the
   *  welcome talks about rentals. */
  rental?: boolean
  /** Skip the automatic AI (VAPI) call. For people saved by hand from a chat
   *  (e.g. via Muse) who never filled in a form agreeing to be called. */
  skipCall?: boolean
  /** Text the lead only if they ticked the SMS consent box (smsConsent).
   *  For our own web forms, where the box is optional. */
  smsOnlyWithConsent?: boolean
  /** Wants to sell, not buy: no default buyer search or listing alerts, the
   *  welcome talks about selling, and the address/value go on the record. */
  seller?: { address?: string; estimatedValue?: number | null }
  /**
   * Browser signals for the Facebook Lead event, from capiSignalsFromRequest.
   * Optional: a lead that arrives from a webhook or an import has no browser
   * behind it, and the event is still worth sending without them.
   */
  capi?: CapiBrowserSignals
}

/**
 * Apply campaign tags one at a time, de-duplicated. Returns immediately; the
 * work continues in the background so webhook responses stay fast.
 */
function applyTagsInBackground(contactId: string, tags: string[], label: string): void {
  const seen = new Set<string>()
  const unique = tags
    .map(t => t.trim())
    .filter(t => {
      if (!t) return false
      const key = t.toLowerCase()
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
  if (!unique.length) return

  void (async () => {
    for (const tagName of unique) {
      await applyTagAndEnroll(contactId, tagName)
        .catch(e => console.error(`[INGEST] ${label} tag apply error:`, e))
    }
  })()
}

export async function checkAndEnrollSmartPlans(contactId: string, tagId: string): Promise<void> {
  const plans = await prisma.smartPlan.findMany({
    where: { isActive: true, trigger: `CONTACT_TAGGED:${tagId}` },
    include: { steps: { where: { order: 0 }, take: 1 } },
  })
  for (const plan of plans) {
    const already = await prisma.smartPlanEnrollment.findFirst({
      where: { contactId, planId: plan.id, status: "ACTIVE" },
    })
    if (!already) {
      const delay = plan.steps[0]?.delay ?? 0
      const nextStepAt = new Date(Date.now() + delay * 86400000)
      await prisma.smartPlanEnrollment.create({
        data: { contactId, planId: plan.id, status: "ACTIVE", currentStep: 0, nextStepAt },
      })
      console.log(`[SMART PLAN] Auto-enrolled ${contactId} in "${plan.name}" via tag ${tagId}`)
    }
  }
}

// Enroll a contact into an active Smart Plan looked up by name (idempotent).
// Used to put ALL Colombia investor leads (Bogotá, Medellín, future cities) into
// the one general educational drip regardless of which city campaign they came
// from — the plan's tag trigger only covers a single tag.
export async function enrollContactInPlanByName(contactId: string, planName: string): Promise<boolean> {
  const plan = await prisma.smartPlan.findFirst({
    where: { isActive: true, name: { contains: planName, mode: "insensitive" } },
    include: { steps: { where: { order: 0 }, take: 1 } },
  })
  if (!plan) return false
  const already = await prisma.smartPlanEnrollment.findFirst({ where: { contactId, planId: plan.id, status: "ACTIVE" } })
  if (already) return false
  const delay = plan.steps[0]?.delay ?? 0
  await prisma.smartPlanEnrollment.create({
    data: { contactId, planId: plan.id, status: "ACTIVE", currentStep: 0, nextStepAt: new Date(Date.now() + delay * 86400000) },
  })
  console.log(`[INGEST] Enrolled ${contactId} in "${plan.name}" by name`)
  return true
}

export async function applyTagAndEnroll(contactId: string, tagName: string): Promise<void> {
  // upsert still races when two callers create the same unique name at once:
  // both see "not found", both insert, the loser gets P2002. Re-read instead.
  let tag
  try {
    tag = await prisma.tag.upsert({
      where: { name: tagName },
      update: {},
      create: { name: tagName, color: "#10B981" },
    })
  } catch {
    tag = await prisma.tag.findUnique({ where: { name: tagName } })
    if (!tag) throw new Error(`No se pudo crear ni encontrar la etiqueta "${tagName}"`)
  }
  await prisma.contactTag.upsert({
    where: { contactId_tagId: { contactId, tagId: tag.id } },
    create: { contactId, tagId: tag.id },
    update: {},
  })
  await checkAndEnrollSmartPlans(contactId, tag.id)
}

export async function ingestLead(data: LeadData): Promise<{ contactId: string; isNew: boolean }> {
  const { firstName, lastName, email, phone, source, campaign, budget, location, bedroomsMin, propertyType, message, notes, smsConsent, facebookLeadId, tags, eventDay, capi, skipWelcome, rental, skipCall, smsOnlyWithConsent, seller } = data
  const noBuyerSearch = !!rental || !!seller

  const phoneDigits = phone ? phone.replace(/\D/g, "").slice(-10) : null

  // Deduplicate by email or phone
  const existing = email
    ? await prisma.contact.findFirst({ where: { email } })
    : phoneDigits
      ? await prisma.contact.findFirst({ where: { phone: { contains: phoneDigits } } })
      : null

  if (existing) {
    // Update with any new info
    await prisma.contact.update({
      where: { id: existing.id },
      data: {
        // Somebody who just filled in a form is not archived any more. Leaving
        // the flag set hides them from the contacts list and from search — the
        // lead arrives, and nobody can find it.
        ...(existing.isArchived && { isArchived: false }),
        // Fill blanks only; never overwrite what is already on the record.
        ...(email && !existing.email && { email }),
        ...(phone && !existing.phone && { phone }),
        ...(smsConsent && { smsTCPAConsent: true, smsTCPAConsentDate: new Date(), smsTCPAConsentMethod: source.toLowerCase() }),
        ...(facebookLeadId && { facebookLeadId }),
        ...(!seller && budget && { buyerBudgetMax: budget }),
        ...(!seller && location && { buyerLocation: location }),
        ...(seller?.address && !existing.sellerAddress && { sellerAddress: seller.address }),
        ...(seller?.estimatedValue && !existing.sellerEstimatedValue && { sellerEstimatedValue: seller.estimatedValue }),
        ...(bedroomsMin && { buyerBedroomsMin: bedroomsMin }),
        ...(propertyType && { buyerPropertyType: propertyType }),
      },
    })
    if (existing.isArchived) {
      console.log(`[INGEST] Un-archived ${existing.id} — returning lead from ${source}`)
    }
    if (message) {
      await prisma.note.create({ data: { content: `[${source}] ${message}`, contactId: existing.id } })
    }

    // A lead already in the system just submitted a form / finished the IG bot.
    // That is a real re-engagement Catherine must not miss — an existing client
    // registering for an event is exactly this case. Previously we returned here
    // silently (no bell, no tags). Now we ring the bell, email the alert (email
    // only, to respect the SMS-off cost choice), apply the campaign/event tags,
    // and log it on the timeline.
    const returningName = `${firstName} ${lastName || existing.lastName || ""}`.trim()

    await prisma.aINotification.create({
      data: {
        type: "RETURNING_LEAD",
        title: `Lead existente volvió: ${returningName} — ${source}`,
        body: [
          "Ya estaba en el sistema y acaba de completar un formulario.",
          campaign ? `Campaña: ${campaign}` : "",
          tags?.length ? `Etiquetas: ${tags.join(", ")}` : "",
          phone ? `Tel: ${phone}` : "",
          email ? `Email: ${email}` : "",
        ].filter(Boolean).join(" · "),
        priority: "HIGH",
        contactId: existing.id,
      },
    }).catch(() => {})

    // Email alert to Catherine (email only — no SMS cost on returning leads).
    prisma.aIConfig.findFirst({ select: { realtorEmail: true, realtorName: true } }).then(cfg => {
      if (!cfg?.realtorEmail) return
      const lines = [
        `Nombre: ${returningName}`,
        phone ? `Tel: ${phone}` : "",
        email ? `Email: ${email}` : "",
        campaign ? `Campaña: ${campaign}` : "",
        tags?.length ? `Etiquetas: ${tags.join(", ")}` : "",
      ].filter(Boolean)
      sendEmail({
        to: cfg.realtorEmail,
        subject: `🔁 Lead existente volvió a registrarse: ${returningName} — ${source}`,
        html: `<p>Hola ${cfg.realtorName || "Catherine"},</p><p><strong>${returningName}</strong> ya estaba en tu sistema y acaba de <strong>completar un formulario</strong> desde <strong>${source}</strong>${campaign ? ` (campaña: ${campaign})` : ""}. Buen momento para un seguimiento personal.</p><ul>${lines.map(l => `<li>${l}</li>`).join("")}</ul><p><a href="${process.env.NEXT_PUBLIC_APP_URL}/contacts/${existing.id}">Ver en el CRM →</a></p>`,
        text: `Lead existente volvió (${source}):\n${lines.join("\n")}\n\nVer en CRM: ${process.env.NEXT_PUBLIC_APP_URL}/contacts/${existing.id}`,
      }).catch(() => {})
    }).catch(() => {})

    await prisma.activity.create({
      data: {
        type: "LEAD_REENGAGED",
        title: `Volvió a registrarse — ${source}`,
        description: [campaign ? `Campaña: ${campaign}` : "", tags?.length ? `Etiquetas: ${tags.join(", ")}` : ""].filter(Boolean).join(" · ") || `Completó un formulario desde ${source}`,
        contactId: existing.id,
      },
    }).catch(() => {})

    // Existing contacts still need the campaign/event tags applied so they enter
    // the right smart plans, get event reminders, and show on the guest list.
    if (tags?.length) applyTagsInBackground(existing.id, tags, "Returning-lead")

    // Sync to the event sheet (only fires for Bogotá/Medellín event leads).
    appendEventLeadToSheet({
      firstName, lastName: lastName || existing.lastName || "", email, phone, tags, eventDay,
    }).catch(() => {})

    return { contactId: existing.id, isNew: false }
  }

  // Create new contact. Every lead gets a working property search from day one:
  // if the form didn't provide an area/budget, default to Miami + Homestead,
  // $400k–$650k, and mark prefs complete so the hourly auto-alerts include them.
  const contact = await prisma.contact.create({
    data: {
      firstName,
      lastName: lastName || "",
      email: email || undefined,
      phone: phone ? toE164(phone) : undefined,
      source,
      status: "LEAD",
      smsTCPAConsent: !!smsConsent,
      smsTCPAConsentDate: smsConsent ? new Date() : undefined,
      smsTCPAConsentMethod: smsConsent ? source.toLowerCase() : undefined,
      facebookLeadId: facebookLeadId || undefined,
      ...(seller ? { sellerAddress: seller.address || undefined, sellerEstimatedValue: seller.estimatedValue || undefined } : {}),
      ...(noBuyerSearch ? {} : {
        buyerBudgetMin: budget ? undefined : 400000,
        buyerBudgetMax: budget || 650000,
        buyerLocation: location || "Miami, Homestead",
        buyerBedroomsMin: bedroomsMin || undefined,
        buyerPropertyType: propertyType || undefined,
        matchPrefsCompletedAt: new Date(),
      }),
    },
  })

  // Kick off their first property alert right away (fire-and-forget) so the
  // lead hears from Sofia with real matching listings, not just a welcome.
  // Event leads (Colombia events) and Eventbrite ticket holders came for the
  // event, not for Miami/Homestead listings at a default budget — no alert.
  const eventLead = source === "EVENTBRITE" || (tags || []).some(t => !!findEventByTag(t))
  if (!noBuyerSearch && !eventLead) import("@/lib/trigger-match-alert")
    .then(m => m.triggerMatchAlert(contact.id))
    .then(r => console.log(`[INGEST] First match alert for ${contact.id}: sent=${r?.sent}`))
    .catch(e => console.error("[INGEST] First match alert failed:", e))

  // Report Lead event to Facebook Conversions API (fire-and-forget).
  //
  // `capi` carries the _fbp/_fbc cookies and the client IP when the lead came
  // from a form on our own site. Facebook needs _fbc to tie the conversion to
  // the ad click that caused it, so a campaign optimising on Lead is working
  // from a much stronger signal when they are present.
  sendCapiEvent("Lead", {
    email,
    phone: contact.phone,
    firstName,
    lastName,
    facebookLeadId,
    ...(capi || {}),
  }, { eventId: contact.id }).catch(() => {})

  // Auto-assign to first stage of default pipeline
  const pipeline = await prisma.pipeline.findFirst({
    where: { isDefault: true },
    include: { stages: { orderBy: { order: "asc" } } },
  })
  const newStage = pipeline?.stages.find(s => s.name === "New Leads") ?? pipeline?.stages[0]
  if (newStage) {
    await prisma.pipelineLead.create({ data: { contactId: contact.id, stageId: newStage.id } })
  }

  // Auto-enroll in Compradores de Primera Vez plan unless international (non-US phone)
  const isInternational = phone ? (phone.startsWith("+") && !phone.startsWith("+1")) : false
  // A lead that arrives with campaign tags (Parkside, Domus, an event…) gets
  // that campaign's plan through the tag; the generic first-time-buyer plan
  // on top sent investors content for a different audience.
  const hasCampaignTags = (tags || []).some(t => t && t.trim() && !isLabelTag(t))
  if (!isInternational && !hasCampaignTags && !seller) {
    prisma.smartPlan.findFirst({ where: { name: { contains: "Compradores de Primera Vez" } } })
      .then(async plan => {
        if (!plan) return
        const already = await prisma.smartPlanEnrollment.findFirst({ where: { contactId: contact.id, planId: plan.id } })
        if (!already) {
          // nextStepAt is required: the smart-plans cron only picks up rows
          // whose nextStepAt has passed, so a null here never fires at all.
          const first = await prisma.smartPlanStep.findFirst({ where: { planId: plan.id }, orderBy: { order: "asc" }, select: { delay: true } })
          await prisma.smartPlanEnrollment.create({
            data: { contactId: contact.id, planId: plan.id, status: "ACTIVE", nextStepAt: new Date(Date.now() + (first?.delay ?? 0) * 86400000) },
          })
          console.log(`[INGEST] Enrolled ${contact.id} in plan: ${plan.name}`)
        }
      })
      .catch(e => console.error("[INGEST] FTBO plan enrollment error:", e))
  }

  // Note with campaign info and form answers
  const noteContent = [
    campaign ? `[Campaña: ${campaign}]` : "",
    message || "",
    notes || "",
  ].filter(Boolean).join(" | ")
  if (noteContent) {
    await prisma.note.create({ data: { content: noteContent, contactId: contact.id } })
  }

  // AI notification
  await prisma.aINotification.create({
    data: {
      type: "NEW_LEAD",
      title: `Nuevo lead: ${firstName} ${lastName || ""} — ${source}`,
      body: [
        campaign ? `Campaña: ${campaign}` : "",
        phone ? `Tel: ${phone}` : "",
        email ? `Email: ${email}` : "",
      ].filter(Boolean).join(" · "),
      priority: "HIGH",
      contactId: contact.id,
    },
  })

  // Alert Catherine (fire and forget)
  prisma.aIConfig.findFirst({ select: { realtorEmail: true, realtorPhone: true, realtorName: true } }).then(cfg => {
    const lines = [
      `Nombre: ${firstName} ${lastName || ""}`.trim(),
      phone ? `Tel: ${phone}` : "",
      email ? `Email: ${email}` : "",
      campaign ? `Campaña: ${campaign}` : "",
      location ? `Área: ${location}` : "",
    ].filter(Boolean)

    if (cfg?.realtorEmail) {
      sendEmail({
        to: cfg.realtorEmail,
        subject: `🆕 Nuevo lead: ${firstName} ${lastName || ""} — ${source}`,
        html: `<p>Hola ${cfg.realtorName || "Catherine"},</p><p>Acaba de llegar un nuevo lead desde <strong>${source}</strong>:</p><ul>${lines.map(l => `<li>${l}</li>`).join("")}</ul><p><a href="${process.env.NEXT_PUBLIC_APP_URL}/contacts/${contact.id}">Ver en el CRM →</a></p>`,
        text: `Nuevo lead (${source}):\n${lines.join("\n")}\n\nVer en CRM: ${process.env.NEXT_PUBLIC_APP_URL}/contacts/${contact.id}`,
      }).catch(() => {})
    }
    if (cfg?.realtorPhone && phone) {
      sendSMS(
        toE164(cfg.realtorPhone),
        `🆕 Nuevo lead (${source}): ${firstName} ${lastName || ""} ${phone ? `· ${phone}` : ""} ${campaign ? `· ${campaign}` : ""}`.trim()
      ).catch(() => {})
    }
  }).catch(() => {})

  // Score (fire and forget)
  scoreContact(contact.id).catch(() => {})

  // Apply tags and auto-enroll in matching CONTACT_TAGGED smart plans
  if (tags?.length) applyTagsInBackground(contact.id, tags, "New-lead")

  // Sync to the event sheet (only fires for Bogotá/Medellín event leads).
  appendEventLeadToSheet({ firstName, lastName, email, phone, tags, eventDay }).catch(() => {})

  // Direct outreach — works without Anthropic API key
  const cfg = await prisma.aIConfig.findFirst()
  const autoSMS   = cfg?.autoRespondSMS   !== false
  const autoEmail = cfg?.autoRespondEmail !== false
  const autoCall  = cfg?.autoCallEnabled  !== false
  // Use real location only — never expose raw campaign names to the lead
  const area = location || "Miami"
  const bookingUrl = (cfg as any)?.calendlyUrl || `${process.env.NEXT_PUBLIC_APP_URL}/book`
  const realtorPhone = cfg?.realtorPhone || "305-283-0872"

  const textOk = !smsOnlyWithConsent || !!smsConsent
  if (phone && autoSMS && !skipWelcome && textOk) {
    const toPhone = phone.startsWith("+") ? phone : `+1${phoneDigits}`
    const isInvestor = tags?.some(t => t.toLowerCase().includes("inversionista") || t.toLowerCase().includes("investor"))
    const waNumber = process.env.TWILIO_WHATSAPP_NUMBER
    const eventInfo = (tags || []).map(t => findEventByTag(t)).find(Boolean)

    if (eventInfo) {
      // Event lead → an IMMEDIATE SMS that NAMES the event, so they instantly
      // recognize what they signed up for (fixes "I don't know how you got my
      // number"). Non-event leads fall through to the investor/regular welcome
      // below, which stays geared to the campaign they came from.
      const smsBody = `Hola ${firstName}, soy Sofia de Catherine Gomez Realtor. Gracias por registrarte en nuestro Evento de Inversion en Miami en ${eventInfo.city} (${eventInfo.dateLabel}). Catherine te contactara pronto. ${eventInfo.link ? `Asegura tu lugar: ${eventShortUrl(eventInfo)}` : `Confirma tu asistencia aqui: ${rsvpUrl(eventInfo, contact.id)}`}`
      // sendSMS resolves to null when the text never left — the automated kill
      // switch, the budget cap, the per-contact cooldown, doNotText, or a Twilio
      // rejection. Only record the activity when it actually went out, and never
      // write our own SMSMessage row: sendSMS already logs one on success, so a
      // second here both duplicates real sends and invents skipped ones.
      sendSMS(toPhone, smsBody, undefined, { automated: true, contactId: contact.id })
        .then(sid => {
          if (!sid) {
            console.warn(`[INGEST] Event welcome SMS NOT sent to ${toPhone} — see the [SMS ...] line above for the reason`)
            return
          }
          console.log(`[INGEST] Event welcome SMS sent to ${toPhone}`)
          prisma.activity.create({ data: { type: "SMS", title: "Sofía sent event welcome SMS", description: smsBody.slice(0, 200), contactId: contact.id } }).catch(() => {})
        })
        .catch(e => console.error("[INGEST] Event welcome SMS failed:", e))
    } else if (isInvestor && waNumber) {
      // Investor leads → WhatsApp via template only.
      // Free-form WhatsApp (sendWhatsApp) requires an open 24h session from a prior inbound message.
      // New leads have no session, so free-form always fails with error 63016.
      // Strategy: use template if configured; otherwise fall back to SMS immediately.
      const templateSid = process.env.TWILIO_WA_INVESTOR_TEMPLATE_SID

      if (templateSid) {
        sendWhatsAppTemplate(toPhone, templateSid, { "1": firstName })
          .then(sid => {
            if (!sid) {
              console.warn(`[INGEST] WhatsApp template NOT sent to investor ${toPhone}`)
              return
            }
            console.log(`[INGEST] WhatsApp template sent to investor ${toPhone}`)
            const sentDescription = `Hola ${firstName}, soy Sofía, asistente de Catherine Gómez Realtor 🏙️ Vi que estás interesado en inversiones inmobiliarias en Miami...`
            prisma.activity.create({
              data: { type: "WHATSAPP", title: "Sofía sent investor welcome via WhatsApp", description: sentDescription, contactId: contact.id },
            }).catch(() => {})
            prisma.whatsAppMessage.create({
              data: { toNumber: `whatsapp:${toPhone}`, fromNumber: `whatsapp:${waNumber}`, body: sentDescription, direction: "OUTBOUND", status: "SENT", contactId: contact.id },
            }).catch(() => {})
          })
          .catch(e => {
            console.error("[INGEST] WhatsApp template failed, falling back to SMS:", e)
            const smsBody = `Hola ${firstName}, soy Sofia de Catherine Gomez Realtor. Gracias por solicitar informacion sobre invertir en Miami. Te muestro los numeros y el plan de pagos? Agenda: ${bookingUrl}`
            sendSMS(toPhone, smsBody, undefined, { automated: true, contactId: contact.id })
              .then(sid => {
                if (!sid) {
                  console.warn(`[INGEST] Investor fallback SMS NOT sent to ${toPhone}`)
                  return
                }
                prisma.activity.create({
                  data: { type: "SMS", title: "Sofía sent investor welcome via SMS (WhatsApp fallback)", description: smsBody.slice(0, 200), contactId: contact.id },
                }).catch(() => {})
              })
              .catch(() => {})
          })
      } else {
        // No template configured — SMS avoids guaranteed 63016 error on cold outbound WhatsApp
        console.log("[INGEST] No TWILIO_WA_INVESTOR_TEMPLATE_SID — sending SMS to investor")
        const smsBody = `Hola ${firstName}, soy Sofia de Catherine Gomez Realtor. Gracias por solicitar informacion sobre invertir en Miami. Te muestro los numeros y el plan de pagos? Agenda: ${bookingUrl}`
        sendSMS(toPhone, smsBody, undefined, { automated: true, contactId: contact.id })
          .then(sid => {
            if (!sid) {
              console.warn(`[INGEST] Investor SMS NOT sent to ${toPhone}`)
              return
            }
            prisma.activity.create({
              data: { type: "SMS", title: "Sofía sent investor welcome via SMS (no WhatsApp template)", description: smsBody.slice(0, 200), contactId: contact.id },
            }).catch(() => {})
          })
          .catch(() => {})
      }
    } else {
      // Regular leads → SMS
      const interest = seller ? "vender tu propiedad" : rental ? `rentas en ${area}` : propertyType === "PRE_CONSTRUCTION" || (campaign || "").toLowerCase().includes("pre")
        ? "preconstruccion"
        : propertyType ? `${propertyType.toLowerCase().replace("_", " ")} en Miami` : "propiedades en Miami"
      const smsBody = `Hola ${firstName}, soy Sofia de Catherine Gomez Realtor. Gracias por solicitar informacion sobre ${interest}. Hablamos? Agenda: ${bookingUrl}`
      sendSMS(toPhone, smsBody, undefined, { automated: true, contactId: contact.id })
        .then(sid => {
          if (!sid) {
            console.warn(`[INGEST] Welcome SMS NOT sent to ${toPhone} — see the [SMS ...] line above for the reason`)
            return
          }
          console.log(`[INGEST] SMS sent to ${toPhone}`)
          prisma.activity.create({
            data: { type: "SMS", title: "Sofía sent welcome SMS", description: smsBody.slice(0, 200), contactId: contact.id },
          }).catch(() => {})
        })
        .catch(e => console.error("[INGEST] SMS failed:", e))
    }
  } else {
    console.log(`[INGEST] SMS skipped — phone=${!!phone} autoSMS=${autoSMS} consentOk=${textOk}`)
  }

  if (email && autoEmail && !skipWelcome) {
    const subject = `Hola ${firstName}! Catherine Gomez Realtor está aquí para ayudarte 🏠`
    const html = `<p>Hola ${firstName},</p><p>Gracias por tu interés en ${seller ? "vender tu propiedad" : `propiedades en <strong>${area}</strong>`}. Soy Sofía, la asistente virtual de <strong>Catherine Gomez Realtor</strong>.</p><p>Catherine tiene más de 20 años de experiencia en Miami y habla español. Estamos listos para ayudarte a encontrar tu hogar ideal.</p><p><a href="${bookingUrl}" style="background:#4F46E5;color:white;padding:12px 24px;border-radius:8px;text-decoration:none;display:inline-block;margin:12px 0">Agendar cita gratis con Catherine →</a></p><p>O llámanos al <strong>${realtorPhone}</strong></p>`
    const fromAddress = process.env.RESEND_FROM || "Sofia <sofia@catherinegomezrealtor.com>"
    sendEmail({ to: email, subject, html, text: `Hola ${firstName}! Catherine Gomez Realtor está aquí para ayudarte. Agenda aquí: ${bookingUrl} · Tel: ${realtorPhone}` })
      .then(() => {
        console.log(`[INGEST] Email sent to ${email}`)
        prisma.email.create({
          data: { subject, body: html, fromAddress, toAddress: email, status: "SENT", sentAt: new Date(), contactId: contact.id },
        }).catch(() => {})
        prisma.activity.create({
          data: { type: "EMAIL_SENT", title: "Sofía sent welcome email", description: subject, contactId: contact.id },
        }).catch(() => {})
      })
      .catch(e => console.error("[INGEST] Email failed:", e))
  } else {
    console.log(`[INGEST] Email skipped — email=${!!email} autoEmail=${autoEmail}`)
  }

  // VAPI outbound call — immediate, or schedule for next business hours
  if (phone && autoCall && !skipCall) {
    const toPhone = phone.startsWith("+") ? phone : `+1${phoneDigits}`
    const callOpts = {
      toPhone,
      contactId: contact.id,
      contactName: `${firstName} ${lastName || ""}`.trim(),
      budgetMax: budget ?? null,
      location: location ?? null,
      bedrooms: bedroomsMin ?? null,
      campaign: campaign ?? null,
      propertyType: propertyType ?? null,
      investorProfile: tags?.includes("Investor_colombia") ? "colombia" as const : undefined,
    }

    // Check if we're in business hours (8am–9pm ET, Mon–Sat)
    const nowET = new Date(new Date().toLocaleString("en-US", { timeZone: "America/New_York" }))
    const hour = nowET.getHours()
    const day = nowET.getDay() // 0=Sun
    const inHours = day !== 0 && hour >= 8 && hour < 21

    if (inHours) {
      console.log(`[INGEST] Triggering VAPI call to ${toPhone}`)
      triggerOutboundCall(callOpts)
        .then(callId => console.log(`[INGEST] VAPI call initiated: ${callId}`))
        .catch(e => console.error("[INGEST] VAPI call failed:", e))
    } else {
      // Schedule for 8am ET next business day
      const next8am = new Date(nowET)
      next8am.setHours(8, 0, 0, 0)
      if (hour >= 21 || day === 0) next8am.setDate(next8am.getDate() + (day === 6 ? 2 : day === 0 ? 1 : 1))
      // Convert back to UTC offset (ET is UTC-4 or UTC-5; use getTimezoneOffset approach)
      const utcOffset = new Date().getTime() - new Date(new Date().toLocaleString("en-US", { timeZone: "America/New_York" })).getTime()
      const scheduledAt = new Date(next8am.getTime() + utcOffset)
      console.log(`[INGEST] Outside business hours — scheduling call for ${next8am.toISOString()} ET`)
      prisma.scheduledCall.create({ data: { contactId: contact.id, scheduledAt, attempt: 1, status: "PENDING" } }).catch(() => {})
    }
  } else {
    console.log(`[INGEST] VAPI call skipped — phone=${!!phone} autoCall=${autoCall} skipCall=${!!skipCall}`)
  }

  // Personalized video page for a new project lead (when turned on in CASAi;
  // capped per day). Dynamic import keeps HeyGen/Cloudinary out of this module.
  import("@/lib/personal-video")
    .then(m => m.maybeAutoPersonalVideo(contact.id, [...(tags || []), campaign, source]))
    .catch(e => console.error("[INGEST] personal video skipped:", e))

  return { contactId: contact.id, isNew: true }
}
