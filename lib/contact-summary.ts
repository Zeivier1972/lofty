import { prisma } from "@/lib/prisma"
import { HUMAN_TOUCH } from "@/lib/hoy"

// Sofía's 5-second summary at the top of a contact: who they are, where they
// came from, what they did, when Catherine last reached them, and the next
// step. Built only from data already in the CRM — no AI call, no cost.

export interface ContactSummary {
  text: string
  nextStep: string
}

const PURPOSE: Record<string, string> = {
  invest: "Inversionista", investor: "Inversionista", investment: "Inversionista", inversion: "Inversionista", "inversión": "Inversionista",
  live: "Comprador para vivir", primary: "Comprador para vivir", vivir: "Comprador para vivir",
  airbnb: "Inversionista Airbnb", rent: "Inversionista de renta",
}

const SOURCE: Record<string, string> = {
  FACEBOOK: "Facebook", INSTAGRAM: "Instagram", WEBSITE: "la web", REFERRAL: "un referido",
  ZILLOW: "Zillow", IMPORT: "una lista importada", WEBINAR: "el webinar", OPEN_HOUSE: "un open house",
}

const CH: Record<string, string> = { sms: "SMS", whatsapp: "WhatsApp", facebook: "Messenger", instagram: "Instagram", email: "email" }

function money(n: number): string {
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(n % 1_000_000 ? 1 : 0)}M`
  if (n >= 1000) return `$${Math.round(n / 1000)}K`
  return `$${Math.round(n)}`
}

function daysAgo(d: Date): string {
  const days = Math.floor((Date.now() - d.getTime()) / 86400000)
  if (days <= 0) return "hoy"
  if (days === 1) return "ayer"
  return `hace ${days} días`
}

function clip(s: string, n: number): string {
  const t = s.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim()
  return t.length > n ? `${t.slice(0, n - 1)}…` : t
}

export async function buildContactSummary(contactId: string): Promise<ContactSummary | null> {
  const now = new Date()
  const contact = await prisma.contact.findUnique({
    where: { id: contactId },
    select: {
      firstName: true, source: true, city: true, country: true,
      buyerBudgetMin: true, buyerBudgetMax: true, buyerLocation: true, buyerPurpose: true,
      tags: { select: { tag: { select: { name: true } } } },
    },
  })
  if (!contact) return null

  const [webinar, sms, wa, fb, ig, mail, lastTouch, callCount, plan, appt] = await Promise.all([
    prisma.webinarRegistration.findFirst({
      where: { contactId }, orderBy: { createdAt: "desc" },
      select: { attended: true, watchedPct: true, replayPct: true },
    }),
    prisma.sMSMessage.findFirst({ where: { contactId, direction: "INBOUND" }, orderBy: { createdAt: "desc" }, select: { body: true, createdAt: true } }),
    prisma.whatsAppMessage.findFirst({ where: { contactId, direction: "INBOUND" }, orderBy: { createdAt: "desc" }, select: { body: true, createdAt: true } }),
    prisma.facebookMessage.findFirst({ where: { contactId, direction: "INBOUND" }, orderBy: { createdAt: "desc" }, select: { body: true, createdAt: true } }),
    prisma.instagramMessage.findFirst({ where: { contactId, direction: "INBOUND" }, orderBy: { createdAt: "desc" }, select: { body: true, createdAt: true } }),
    prisma.email.findFirst({ where: { contactId, direction: "INBOUND" }, orderBy: { createdAt: "desc" }, select: { subject: true, createdAt: true } }),
    prisma.activity.findFirst({ where: { contactId, ...HUMAN_TOUCH }, orderBy: { createdAt: "desc" }, select: { createdAt: true } }),
    // Calls Catherine made herself (log-call / Hoy). Dialer calls count too.
    prisma.activity.count({ where: { contactId, type: "CALL", title: { startsWith: "Llamada (" } } }),
    prisma.smartPlanEnrollment.findFirst({
      where: { contactId, status: "ACTIVE" }, orderBy: { enrolledAt: "desc" },
      select: { plan: { select: { name: true } } },
    }),
    prisma.appointment.findFirst({
      where: { contactId, startTime: { gte: now }, status: { in: ["SCHEDULED", "CONFIRMED"] } },
      orderBy: { startTime: "asc" }, select: { startTime: true },
    }),
  ])
  const dialerCalls = await prisma.dialerCall.count({ where: { contactId, status: { not: "QUEUED" } } }).catch(() => 0)

  const parts: string[] = []

  // Who: purpose, where from, budget, where they're looking
  const purposeKey = (contact.buyerPurpose || "").toLowerCase().trim()
  const who = PURPOSE[purposeKey] || (contact.buyerPurpose ? clip(contact.buyerPurpose, 30) : "")
  const from = contact.city || contact.country
  const budget = contact.buyerBudgetMax || contact.buyerBudgetMin
  const whoLine = [
    who ? `${who}${from ? ` de ${from}` : ""}` : from ? `de ${from}` : "",
    budget ? `~${money(budget)}` : "",
    contact.buyerLocation ? `busca en ${clip(contact.buyerLocation, 40)}` : "",
  ].filter(Boolean).join(", ")
  if (whoLine) parts.push(whoLine)

  // Where they came from: project tags + "Campaña: X" label
  const tagNames = contact.tags.map(t => t.tag.name)
  const campaign = tagNames.find(n => /^campa(ñ|n)a:/i.test(n))?.replace(/^campa(ñ|n)a:\s*/i, "")
  const projects = tagNames.filter(n => /parkside|wellness|domus/i.test(n))
  const src = contact.source ? (SOURCE[contact.source.toUpperCase()] || contact.source.toLowerCase()) : ""
  const cameFrom = [
    projects.length ? `vino por ${projects.join(" y ")}` : src ? `vino de ${src}` : "",
    campaign ? `(campaña '${clip(campaign, 50)}')` : "",
  ].filter(Boolean).join(" ")
  if (cameFrom) parts.push(cameFrom)

  // What they did
  if (webinar) {
    if (webinar.attended) parts.push(`asistió al webinar (vio ${webinar.watchedPct}%)`)
    else if (webinar.replayPct > 0) parts.push(`no asistió en vivo pero vio ${webinar.replayPct}% de la grabación`)
    else parts.push("se registró al webinar pero no asistió")
  }

  const inbound = [
    sms ? { ch: "sms", text: sms.body, at: sms.createdAt } : null,
    wa ? { ch: "whatsapp", text: wa.body, at: wa.createdAt } : null,
    fb ? { ch: "facebook", text: fb.body, at: fb.createdAt } : null,
    ig ? { ch: "instagram", text: ig.body, at: ig.createdAt } : null,
    mail ? { ch: "email", text: mail.subject, at: mail.createdAt } : null,
  ].filter((x): x is { ch: string; text: string; at: Date } => x !== null)
  const lastIn = inbound.sort((a, b) => b.at.getTime() - a.at.getTime())[0]
  if (lastIn) parts.push(`escribió por ${CH[lastIn.ch]} ${daysAgo(lastIn.at)}: “${clip(lastIn.text, 70)}”`)

  if (plan) parts.push(`está en el plan "${clip(plan.plan.name, 40)}"`)

  let text = parts.length ? parts.join(", ") : "Sin datos de perfil todavía"
  text = `${text.charAt(0).toUpperCase()}${text.slice(1)}.`
  text += lastTouch ? ` Último contacto tuyo: ${daysAgo(lastTouch.createdAt)}.` : " Todavía no has hablado con esta persona."

  // Next step, first rule that applies
  const name = contact.firstName
  let nextStep: string
  if (appt) {
    const when = appt.startTime.toLocaleString("es-US", { weekday: "long", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "America/New_York" })
    nextStep = `Prepárate para la cita del ${when}.`
  } else if (lastIn && (!lastTouch || lastTouch.createdAt < lastIn.at)) {
    nextStep = `Contestarle a ${name}: escribió y espera tu respuesta.`
  } else if (callCount + dialerCalls === 0) {
    nextStep = `Llamar a ${name} para presentarte.`
  } else if (webinar?.attended) {
    nextStep = `Llamar a ${name} para agendar una cita.`
  } else {
    nextStep = `Seguimiento con ${name}.`
  }

  return { text, nextStep }
}
