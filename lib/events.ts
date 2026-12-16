// Shared event config — used by lead intake, the event smart plans, the
// date-anchored reminder cron, the RSVP page and Sofía, so they never drift.
// To add an event: add a row here (tag + formMatch), deploy, then run
// "Seed event plans" once so its nurture plan exists.

export interface EventInfo {
  tag: string        // the utm_content tag the Facebook form applies
  city: string
  dateLabel: string
  isoDate: string    // event start day (for the countdown), Colombia time
  link: string       // Eventbrite ticket link ("" = no Eventbrite: the CRM's own RSVP page registers them)
  venue?: string
  sheetTab: string   // exact Google Sheet tab name event leads sync into
  // Facebook form / campaign / ad name that means "this event", so its leads get
  // the event tag even when the form carries no utm_content.
  formMatch?: RegExp
}

export const EVENTS: EventInfo[] = [
  {
    // Facebook form "Evento Bogotá Enero26" (Dec 2026).
    tag: "Evento Bogota Enero 2027",
    city: "Bogotá",
    dateLabel: "29 y 30 de enero",
    isoDate: "2027-01-29",
    link: "https://www.eventbrite.com/e/2006927147122?aff=oddtdtcreator",
    venue: "Hotel Estelar La Fontana, Salón La Fontana (Av. Calle 127 # 15A-10)",
    sheetTab: "Bogota Enero 29 y 30",
    formMatch: /\bevento\b.*bogot[aá].*\benero|\benero.*bogot[aá]/i, // no \b after \"á\" (not a word char)
  },
  {
    tag: "Evento Septiembre 2026 Bogota",
    city: "Bogotá",
    dateLabel: "25 y 26 de septiembre",
    isoDate: "2026-09-25",
    link: "https://www.eventbrite.com/e/1998107399018?aff=oddtdtcreator",
    sheetTab: "Bogota Septiembre 24 y 25",
  },
  {
    tag: "Evento Medellin Septiembre 2026",
    city: "Medellín",
    dateLabel: "23 de septiembre",
    isoDate: "2026-09-23",
    link: "https://www.eventbrite.com/e/1998110626672?aff=oddtdtcreator",
    venue: "Hotel Dann Carlton, El Poblado",
    sheetTab: "Medellin Septiembre 23",
  },
]

// Click-to-WhatsApp leads carry no form fields — only the ad's headline/body text
// that Meta forwards. Match the event by the city named in that copy so a Medellín
// ad tags the lead for Medellín (accent- and case-insensitive: "Medellin" == "Medellín").
function normalize(s: string): string {
  return (s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
}

/** Events that haven't ended yet (the day after the start still counts, for 2-day events). */
export function upcomingEvents(now = new Date()): EventInfo[] {
  const today = now.toLocaleDateString("en-CA", { timeZone: "America/Bogota" })
  const cutoff = new Date(`${today}T00:00:00Z`).getTime() - 2 * 86400000
  return EVENTS.filter(e => new Date(`${e.isoDate}T00:00:00Z`).getTime() >= cutoff)
}

export function findEventByAdText(...parts: (string | null | undefined)[]): EventInfo | undefined {
  const hay = normalize(parts.filter(Boolean).join(" "))
  if (!hay.trim()) return undefined
  // A city can have several events over time — only an upcoming one counts.
  return upcomingEvents().find(e => hay.includes(normalize(e.city)))
}

/** The event tag a Facebook form/campaign/ad name points at, if any. */
export function eventTagForNames(names: (string | null | undefined)[]): string | null {
  for (const e of EVENTS) if (e.formMatch && names.some(n => n && e.formMatch!.test(n))) return e.tag
  return null
}

/** The CRM's own one-click RSVP page for this contact and event. */
export function rsvpUrl(ev: EventInfo, contactId: string): string {
  const base = process.env.NEXT_PUBLIC_APP_URL || "https://www.catherinegomezrealtor.com"
  return `${base}/api/rsvp?c=${encodeURIComponent(contactId)}&ev=${encodeURIComponent(ev.tag)}`
}

/** URL slug for an event's city: "Bogotá" → "bogota". */
export const eventSlug = (ev: EventInfo) => normalize(ev.city).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")

/** The upcoming event for a short-link slug (/evento/bogota). */
export const findUpcomingEventBySlug = (slug: string) =>
  upcomingEvents().find(e => eventSlug(e) === (slug || "").toLowerCase())

/**
 * Short branded link to the event's Eventbrite page, for texts:
 * catherinegomezrealtor.com/evento/bogota (redirects; see app/evento/[city]).
 */
export function eventShortUrl(ev: EventInfo): string {
  const base = process.env.NEXT_PUBLIC_APP_URL || "https://www.catherinegomezrealtor.com"
  return ev.link ? `${base}/evento/${eventSlug(ev)}` : ""
}

/** Where a lead signs up: Eventbrite (via the short link) when the event has it, else the RSVP page. */
export function signupUrl(ev: EventInfo, contactId: string): string {
  return eventShortUrl(ev) || rsvpUrl(ev, contactId)
}

export function findEventByTag(tag: string): EventInfo | undefined {
  const t = (tag || "").toLowerCase()
  return EVENTS.find(e => e.tag.toLowerCase() === t)
}
