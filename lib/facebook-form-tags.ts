import { eventTagForNames } from "@/lib/events"

/**
 * Tags a Facebook lead-form lead must get from WHICH form or ad it came from,
 * so the right smart plan enrolls it.
 *
 * The webhook only tags from tracking parameters (utm_campaign/utm_content/tag)
 * set inside the form, and a published form can't be edited to add them. So
 * forms are also mapped here by id, and any campaign/ad/form name that says
 * "Parkside" gets the Parkside tag (the Parkside smart plan's trigger).
 */

/**
 * Form id → DEFAULT tags, used only when the lead's campaign/ad name doesn't
 * name a project (see PROJECT_TAGS). Add a row when a new form should feed a
 * specific plan.
 */
const FORM_TAGS: Record<string, string[]> = {
  // "Proyectos 1 - Leads" (created 2026-11-23) — Parkside campaign.
  "994892339879659": ["Parkside"],
}

/**
 * Form name → tag. The webhook looks the form's name up on Facebook, so a new
 * form only needs a matching name here (no id needed).
 */
const FORM_NAME_TAGS: { match: RegExp; tag: string }[] = [
  // "Local - Miami" (Dec 2026) — local buyers.
  { match: /\blocal\s*-?\s*miami\b/i, tag: "Local Miami" },
]

/**
 * Tags that only LABEL a lead (for filtering). Unlike campaign tags such as
 * "Parkside", they don't replace the generic "Compradores de Primera Vez" plan.
 */
const LABEL_TAGS = new Set(FORM_NAME_TAGS.map(r => r.tag.toLowerCase()))
export const isLabelTag = (t: string) =>
  LABEL_TAGS.has(t.trim().toLowerCase()) || /^campa(ñ|n)a:/i.test(t.trim())

/**
 * "Campaña: <Facebook campaign name>" — tells apart leads from different
 * campaigns that share the same form. A label tag: it never changes the plan.
 */
export const campaignLabelTag = (campaignName?: string | null) => {
  const n = (campaignName || "").replace(/\s+/g, " ").trim()
  return n ? `Campaña: ${n.slice(0, 80)}` : null
}

/** The label tag a form name maps to, if any. */
export const formNameTag = (name?: string | null) =>
  (name && FORM_NAME_TAGS.find(r => r.match.test(name))?.tag) || null

/**
 * Campaign/ad name → project tag. One form can serve several campaigns
 * ("Proyectos 1 - Leads" runs Parkside, House of Wellness and Domus), so the
 * campaign decides the project; the form's own default only applies when no
 * campaign/ad name points at a project.
 */
const PROJECT_TAGS: { match: RegExp; tag: string }[] = [
  { match: /\bpark\s?side\b/i, tag: "Parkside" },
  { match: /\bhouse\s*(of\s*)?wellness\b|\bwellness\b/i, tag: "House of Wellness" },
  { match: /\bdomus\b/i, tag: "Domus" },
]

export function tagsForFormLead(formId?: string | null, names: (string | null | undefined)[] = []): string[] {
  const tags = new Set<string>()
  // An event form/campaign ("Evento Bogotá Enero26") → that event's tag, which
  // triggers its nurture plan, reminders, RSVP and guest sheet (lib/events.ts).
  const ev = eventTagForNames(names)
  if (ev) tags.add(ev)
  for (const r of PROJECT_TAGS) if (names.some(n => n && r.match.test(n))) tags.add(r.tag)
  // No campaign named a project → fall back to the form's default (if any).
  if (!tags.size && formId) for (const t of FORM_TAGS[String(formId)] ?? []) tags.add(t)
  for (const n of names) { const t = formNameTag(n); if (t) tags.add(t) }
  return Array.from(tags)
}

/**
 * Form-default tags a lead should NOT have, because its campaign names a
 * different project (e.g. a House of Wellness lead on the Parkside form got
 * "Parkside" before campaigns were read). Used by Importar to repair them.
 */
export function misappliedFormTags(formId?: string | null, names: (string | null | undefined)[] = []): string[] {
  if (!formId) return []
  const keep = new Set(tagsForFormLead(formId, names))
  return (FORM_TAGS[String(formId)] ?? []).filter(t => !keep.has(t))
}
