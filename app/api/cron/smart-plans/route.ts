export const dynamic = "force-dynamic"

import { upcomingEvents, signupUrl } from "@/lib/events"
import { NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { isAssignedToPartner } from "@/lib/referral"
import { sendEmail } from "@/lib/email"
import { sendSMS, sendWhatsApp, toE164 } from "@/lib/sms"
import { nextTextingWindow } from "@/lib/calling-hours"
import { pickTwoTimes, offerQuestion, recordOffer, type OfferedSlot } from "@/lib/slot-offer"
import { sweepBadLeads } from "@/lib/bad-lead"
import { syncPlanTags } from "@/lib/plan-tags"

/**
 * When this contact can next receive an automated text, if not now.
 *
 * sendSMS enforces "one automated text per contact per SMS_MIN_GAP_HOURS"
 * and, when a send falls inside that window, returns null without sending.
 * This cron used to advance the enrollment anyway, so the step was silently
 * lost — and it hit every new lead: the instant welcome text from lead
 * ingest starts the window, and the plan's first step comes due within the
 * hour. Same window, same filter as sendSMS, so the two cannot disagree.
 */
async function textCooldownUntil(contactId: string, phone: string): Promise<Date | null> {
  const gapMs = Number(process.env.SMS_MIN_GAP_HOURS || 20) * 3600 * 1000
  const digits10 = phone.replace(/\D/g, "").slice(-10)
  const last = await prisma.sMSMessage.findFirst({
    where: {
      direction: "OUTBOUND",
      createdAt: { gte: new Date(Date.now() - gapMs) },
      status: { notIn: ["FAILED", "UNDELIVERED", "BLOCKED"] },
      OR: [{ contactId }, ...(digits10.length >= 7 ? [{ toNumber: { contains: digits10 } }] : [])],
    },
    orderBy: { createdAt: "desc" },
    select: { createdAt: true },
  })
  // Five minutes of slack so the retry lands clearly outside the window.
  const cooldown = last ? new Date(last.createdAt.getTime() + gapMs + 5 * 60 * 1000) : null
  // Nurture texts also wait for the lead's daytime (no 3am smart-plan texts).
  const window = nextTextingWindow(phone, cooldown && cooldown > new Date() ? cooldown : new Date())
  if (window.getTime() > Date.now() + 60 * 1000) return window
  return cooldown
}

// GET /api/cron/smart-plans
// Called by Railway cron every hour.
// Fires due smart plan steps: email, SMS, or task creation.
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET
  if (secret) {
    const auth = req.headers.get("authorization") || ""
    if (auth !== `Bearer ${secret}`) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }
  }

  const now = new Date()

  // Anyone sitting in Bad Leads (however they got there) gets their tasks,
  // sequences, calls and Sofía shut off before this run sends anything.
  const badLeadsRetired = await sweepBadLeads().catch(e => { console.error("[smart-plans] bad-lead sweep:", e); return 0 })
  // Everyone in the Parkside plan carries the Parkside tag (lib/plan-tags.ts).
  const planTagsAdded = await syncPlanTags().catch(e => { console.error("[smart-plans] plan tags:", e); return 0 })
  if (planTagsAdded) console.log(`[smart-plans] plan tags added: ${planTagsAdded}`)

  const dueEnrollments = await prisma.smartPlanEnrollment.findMany({
    where: {
      status: "ACTIVE",
      nextStepAt: { lte: now },
    },
    include: {
      contact: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          email: true,
          phone: true,
          doNotEmail: true,
          doNotCall: true,
          doNotText: true,
          sofiaPausedAt: true,
        },
      },
      plan: {
        include: {
          steps: { where: { isActive: true }, orderBy: { order: "asc" } },
        },
      },
    },
    take: 50,
  })

  const aiConfig = await prisma.aIConfig.findFirst()
  const calendlyUrl = aiConfig?.calendlyUrl || `${process.env.NEXT_PUBLIC_APP_URL}/book`

  const results: { enrollmentId: string; contactId: string; status: string; step?: number }[] = []

  for (const enrollment of dueEnrollments) {
    const { contact, plan } = enrollment
    const steps = plan.steps
    const stepIndex = enrollment.currentStep

    if (stepIndex >= steps.length) {
      await prisma.smartPlanEnrollment.update({
        where: { id: enrollment.id },
        data: { status: "COMPLETED", completedAt: now },
      })
      results.push({ enrollmentId: enrollment.id, contactId: contact.id, status: "completed" })
      continue
    }

    const step = steps[stepIndex]

    // Sofía paused for this person: hold the plan, check again tomorrow.
    // (Plans running when she was paused are PAUSED by pauseSofia; this
    // catches ones added later, e.g. by a tag.)
    if (contact.sofiaPausedAt) {
      await prisma.smartPlanEnrollment.update({ where: { id: enrollment.id }, data: { nextStepAt: new Date(now.getTime() + 24 * 3600 * 1000) } }).catch(() => {})
      results.push({ enrollmentId: enrollment.id, contactId: contact.id, status: "held-sofia-paused", step: stepIndex })
      continue
    }

    // Claim this step before sending anything. If two cron runs overlap (or two
    // cron triggers point here) both would read the same ACTIVE enrollment and
    // both would send. Only the run whose conditional update matches wins; the
    // other sees count 0 and skips. Pushing nextStepAt forward also means a
    // crash mid-send is retried next hour rather than instantly.
    const claimed = await prisma.smartPlanEnrollment.updateMany({
      where: { id: enrollment.id, status: "ACTIVE", currentStep: stepIndex, nextStepAt: enrollment.nextStepAt },
      data: { nextStepAt: new Date(now.getTime() + 60 * 60 * 1000) },
    })
    if (claimed.count === 0) {
      results.push({ enrollmentId: enrollment.id, contactId: contact.id, status: "skipped-claimed", step: stepIndex })
      continue
    }

    // {next_webinar_url}: the fixed link of the series this person last
    // registered for. It always lands on the next live session (or the latest
    // recording), so a message sent days later never points at a past date.
    let nextWebinarUrl = `${process.env.NEXT_PUBLIC_APP_URL || "https://www.catherinegomezrealtor.com"}/book`
    if (steps.some(st => /\{next_webinar_url\}/i.test(`${st.content || ""} ${st.subject || ""}`))) {
      const reg = await prisma.webinarRegistration.findFirst({
        where: { contactId: contact.id },
        orderBy: { webinar: { startsAt: "desc" } },
        select: { webinar: { select: { series: true, slug: true } } },
      }).catch(() => null)
      const base = process.env.NEXT_PUBLIC_APP_URL || "https://www.catherinegomezrealtor.com"
      if (reg?.webinar.series) nextWebinarUrl = `${base}/webinar/serie/${encodeURIComponent(reg.webinar.series)}`
      else if (reg?.webinar.slug) nextWebinarUrl = `${base}/webinar/${reg.webinar.slug}`
    }

    // {event_signup_url}: where this lead signs up for the event they're tagged
    // for — Eventbrite when the event has it, else their one-click RSVP page.
    let eventSignup = `${process.env.NEXT_PUBLIC_APP_URL || "https://www.catherinegomezrealtor.com"}/book`
    if (steps.some(st => /\{event_signup_url\}/i.test(`${st.content || ""} ${st.subject || ""}`))) {
      const ct = await prisma.contactTag.findMany({ where: { contactId: contact.id }, select: { tag: { select: { name: true } } } }).catch(() => [])
      const ev = upcomingEvents().find(e => ct.some(t => t.tag.name.toLowerCase() === e.tag.toLowerCase()))
      if (ev) eventSignup = signupUrl(ev, contact.id)
    }

    const fill = (text: string) =>
      text
        .replace(/\{event_signup_url\}/gi, eventSignup)
        .replace(/\{next_webinar_url\}/gi, nextWebinarUrl)
        .replace(/\{first_name\}/gi, contact.firstName)
        .replace(/\{last_name\}/gi, contact.lastName || "")
        .replace(/\{calendly_url\}/gi, calendlyUrl)
        .replace(/\{agent_name\}/gi, aiConfig?.realtorName || "Catherine")
        .replace(/\{agent_phone\}/gi, aiConfig?.realtorPhone || "305-283-0872")
        // Real times are only offered in SMS steps (below), where a "1"/"2"
        // reply can be booked; any other channel gets the plain question.
        .replace(/\{time_options\}/gi, "¿Qué día te queda mejor esta semana?")

    // Set when a text step has to wait out the SMS cooldown: the enrollment
    // stays on this step and retries then, instead of advancing past it.
    let deferUntil: Date | null = null

    try {
      if (step.type === "EMAIL" && step.subject && step.content) {
        if (!contact.doNotEmail && contact.email) {
          await sendEmail({
            to: contact.email,
            subject: fill(step.subject),
            html: fill(step.content),
          })
          await prisma.email.create({
            data: {
              subject: fill(step.subject),
              body: fill(step.content),
              fromAddress: process.env.RESEND_FROM || "sofia@casaicrm.com",
              toAddress: contact.email,
              status: "SENT",
              sentAt: now,
              contactId: contact.id,
            },
          })
          await prisma.activity.create({
            data: {
              type: "EMAIL_SENT",
              title: `Smart Plan: ${fill(step.subject)}`,
              contactId: contact.id,
            },
          })
        }
      } else if (step.type === "SMS" && step.content) {
        // doNotText (not doNotCall) is the correct gate for text messages
        if (!contact.doNotText && contact.phone) {
          deferUntil = await textCooldownUntil(contact.id, contact.phone)
        }
        if (!deferUntil && !contact.doNotText && contact.phone) {
          const toPhone = toE164(contact.phone)
          // {time_options} → two real open times with Catherine; a "1"/"2"
          // reply books the call (lib/slot-offer).
          let offered: OfferedSlot[] = []
          let content = step.content
          if (/\{time_options\}/i.test(content)) {
            offered = await pickTwoTimes().catch(() => [])
            const q = offerQuestion(offered)
            if (q) content = content.replace(/\{time_options\}/gi, q)
          }
          const sid = await sendSMS(toPhone, fill(content), undefined, { automated: true, contactId: contact.id, quietHours: true })
          if (sid && offered.length) await recordOffer(contact.id, offered)
          if (sid) {
            // sendSMS already logged the SMSMessage row.
            await prisma.activity.create({
              data: {
                type: "SMS",
                title: `Smart Plan SMS`,
                description: fill(step.content).slice(0, 120),
                contactId: contact.id,
              },
            })
          }
        }
      } else if (step.type === "WHATSAPP" && step.content) {
        if (!contact.doNotText && contact.phone) {
          const toPhone = toE164(contact.phone)
          const filledContent = fill(step.content)

          // Only use free-form WhatsApp if contact sent an inbound message in the last 24h
          // (open session window). Otherwise go straight to SMS to avoid error 63016.
          const windowStart = new Date(Date.now() - 24 * 60 * 60 * 1000)
          const recentInbound = await prisma.whatsAppMessage.findFirst({
            where: {
              contactId: contact.id,
              direction: "INBOUND",
              createdAt: { gte: windowStart },
            },
          })

          // No open WhatsApp session means this goes out as an SMS, so it is
          // subject to the same cooldown as an SMS step.
          if (!recentInbound) deferUntil = await textCooldownUntil(contact.id, contact.phone)

          let channel: "WHATSAPP" | "SMS" = "SMS"
          if (deferUntil) {
            // Waiting out the SMS cooldown — handled below, nothing sent now.
          } else if (recentInbound) {
            try {
              await sendWhatsApp(toPhone, filledContent, undefined, { automated: true, contactId: contact.id })
              channel = "WHATSAPP"
            } catch (waErr: any) {
              console.warn("[smart-plans] WhatsApp failed despite open session, falling back to SMS:", waErr?.message)
              await sendSMS(toPhone, filledContent, undefined, { automated: true, contactId: contact.id, quietHours: true }).catch(e => console.error("[smart-plans] SMS also failed:", e))
            }
          } else {
            await sendSMS(toPhone, filledContent, undefined, { automated: true, contactId: contact.id, quietHours: true }).catch(e => console.error("[smart-plans] SMS failed:", e))
          }

          if (!deferUntil) await prisma.activity.create({
            data: {
              type: channel,
              title: channel === "WHATSAPP" ? "Smart Plan WhatsApp" : "Smart Plan SMS (no open WA session)",
              description: filledContent.slice(0, 120),
              contactId: contact.id,
            },
          })
        }
      } else if (step.type === "TASK" && step.taskTitle && !(await isAssignedToPartner(contact.id))) {
        const user = await prisma.user.findFirst({ select: { id: true } })
        const dueDate = new Date()
        dueDate.setDate(dueDate.getDate() + 1)
        await prisma.task.create({
          data: {
            title: fill(step.taskTitle),
            description: step.content ? fill(step.content) : undefined,
            type: (step.taskType as any) || "FOLLOW_UP",
            priority: "MEDIUM",
            status: "PENDING",
            contactId: contact.id,
            assignedToId: user?.id,
            dueDate,
          },
        })
        await prisma.activity.create({
          data: {
            type: "AI_TRIGGERED",
            title: `Smart Plan: tarea creada`,
            description: fill(step.taskTitle),
            contactId: contact.id,
          },
        })
      }

      if (deferUntil) {
        await prisma.smartPlanEnrollment.update({
          where: { id: enrollment.id },
          data: { nextStepAt: deferUntil },
        })
        results.push({ enrollmentId: enrollment.id, contactId: contact.id, status: "deferred-sms-cooldown", step: stepIndex })
        continue
      }

      // Advance to next step
      const nextIndex = stepIndex + 1
      const nextStep = steps[nextIndex]
      const isLast = nextIndex >= steps.length

      const nextStepAt = isLast
        ? null
        : (() => {
            const d = new Date()
            d.setDate(d.getDate() + (nextStep.delay || 1))
            return d
          })()

      await prisma.smartPlanEnrollment.update({
        where: { id: enrollment.id },
        data: {
          currentStep: nextIndex,
          nextStepAt,
          status: isLast ? "COMPLETED" : "ACTIVE",
          completedAt: isLast ? now : undefined,
        },
      })

      results.push({
        enrollmentId: enrollment.id,
        contactId: contact.id,
        status: isLast ? "completed" : "advanced",
        step: stepIndex,
      })
    } catch (e) {
      console.error(`[SmartPlan] Error on enrollment ${enrollment.id} step ${stepIndex}:`, e)
      results.push({ enrollmentId: enrollment.id, contactId: contact.id, status: "error" })
    }
  }

  return NextResponse.json({ processed: results.length, badLeadsRetired, results })
}
