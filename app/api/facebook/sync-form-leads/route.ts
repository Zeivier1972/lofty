export const dynamic = "force-dynamic"

import { NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { ingestLead } from "@/lib/lead-ingest"
import { tagsForFormLead, formNameTag, isLabelTag, campaignLabelTag, misappliedFormTags } from "@/lib/facebook-form-tags"
import { normalizeLeadFields, pageToken, getAdInfo, describeLeadAd } from "@/lib/facebook"
import { applyTagAndEnroll } from "@/lib/lead-ingest"
import { prisma } from "@/lib/prisma"

const GRAPH = "https://graph.facebook.com/v25.0"

function token() {
  return process.env.FB_PAGE_ACCESS_TOKEN || process.env.FACEBOOK_PAGE_ACCESS_TOKEN || ""
}

export async function POST(req: Request) {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { formId, formName } = await req.json()
  if (!formId) return NextResponse.json({ error: "formId required" }, { status: 400 })

  // The configured token can be a Business-Manager system-user token, which
  // Graph refuses for /{form}/leads ("Object ... does not exist", code 100/33).
  // Use the Page's own token: the connected account's (the one that lists the
  // forms on Integrations), else the Page token derived from the configured one.
  const account = await prisma.socialAccount.findFirst({
    where: { platform: "FACEBOOK", isConnected: true, accessToken: { not: null } },
    select: { accessToken: true },
  }).catch(() => null)
  const candidates = Array.from(new Set([account?.accessToken, await pageToken().catch(() => ""), token()].filter(Boolean))) as string[]
  // First token that Graph accepts for this form's leads.
  let tok = candidates[0] || ""
  for (const t of candidates) {
    const probe = await fetch(`${GRAPH}/${formId}/leads?limit=1&access_token=${t}`).catch(() => null)
    if (probe?.ok) { tok = t; break }
  }
  if (!tok) return NextResponse.json({ error: "FB_PAGE_ACCESS_TOKEN not configured" }, { status: 500 })

  let imported = 0
  let skipped = 0
  let repaired = 0
  let retagged = 0
  let withCampaign = 0
  let cursor: string | null = null

  // Ask for each lead's campaign/ad set/ad too (to tell apart campaigns that
  // share this form); if Facebook refuses those fields, fall back to the basics.
  let withAdFields = true
  // Paginate through all leads in the form
  do {
    const url = new URL(`${GRAPH}/${formId}/leads`)
    url.searchParams.set("access_token", tok)
    url.searchParams.set("fields", withAdFields
      ? "field_data,created_time,ad_id,ad_name,adset_name,campaign_name,platform"
      : "field_data,created_time")
    url.searchParams.set("limit", "100")
    if (cursor) url.searchParams.set("after", cursor)

    let res = await fetch(url.toString())
    if (!res.ok && withAdFields) {
      withAdFields = false
      url.searchParams.set("fields", "field_data,created_time")
      res = await fetch(url.toString())
    }
    if (!res.ok) {
      const err = await res.json().catch(() => ({}))
      console.error("[sync-form-leads] FB API error:", res.status, JSON.stringify(err))
      return NextResponse.json({ error: "Facebook API error — token may be expired", detail: err }, { status: 502 })
    }

    const data = await res.json()
    const leads: any[] = data.data || []
    cursor = data.paging?.cursors?.after && data.paging?.next ? data.paging.cursors.after : null

    for (const lead of leads) {
      const fields: Record<string, string> = {}
      for (const f of lead.field_data || []) fields[f.name] = f.values?.[0] || ""
      Object.assign(fields, normalizeLeadFields({ ...fields }))

      const fullName = fields["full_name"] || fields["name"] || ""
      const nameParts = fullName.trim().split(" ")
      const firstName = fields["first_name"] || nameParts[0] || "Facebook"
      const lastName = fields["last_name"] || nameParts.slice(1).join(" ") || undefined
      const email = fields["email"] || fields["email_address"] || undefined
      const phone = fields["phone_number"] || fields["phone"] || undefined

      if (!firstName && !email && !phone) { skipped++; continue }

      // Which campaign/ad set/ad this lead came from (lead fields, else the ad).
      const adInfo = lead.campaign_name || !lead.ad_id
        ? { campaignName: lead.campaign_name, adsetName: lead.adset_name, adName: lead.ad_name, platform: lead.platform }
        : await getAdInfo(String(lead.ad_id))
      const campaignName: string | undefined = adInfo.campaignName || undefined
      if (campaignName) withCampaign++

      // Extract any UTM / hidden tag fields from the form submission
      const utmCampaign = fields["utm_campaign"] || undefined
      const autoTagsFor = (_l: any): string[] => {
        const hiddenTag = fields["tag"] || fields["source_tag"] || fields["hidden_tag"] || fields["custom_tag"] || undefined
        const t: string[] = []
        if (utmCampaign) t.push(utmCampaign)
        if (hiddenTag) t.push(hiddenTag)
        // Always tag with formName so campaign-triggered smart plans can fire
        // (unless the form has a label tag of its own, e.g. "Local Miami").
        if (formName && !formNameTag(formName)) t.push(formName)
        for (const x of tagsForFormLead(formId, [formName, utmCampaign, campaignName, adInfo.adName])) if (!t.includes(x)) t.push(x)
        const campTag = campaignLabelTag(campaignName)
        if (campTag && !t.includes(campTag)) t.push(campTag)
        return t
      }
      const autoTags = autoTagsFor(lead)

      // Already in the CRM from the webhook: fill in what an earlier version
      // missed (Spanish-named fields left name/phone/email empty) instead of
      // creating a duplicate, and take it out of the generic first-time-buyer
      // plan it was wrongly given.
      const existing = await prisma.contact.findFirst({
        where: { facebookLeadId: lead.id },
        select: { id: true, firstName: true, lastName: true, email: true, phone: true },
      })
      if (existing) {
        const fix: Record<string, string> = {}
        if (phone && !existing.phone) fix.phone = phone
        if (email && !existing.email) fix.email = email
        if (firstName && firstName !== "Facebook" && (!existing.firstName || existing.firstName === "Facebook")) fix.firstName = firstName
        if (lastName && (!existing.lastName || existing.lastName === "Lead")) fix.lastName = lastName
        if (Object.keys(fix).length) {
          await prisma.contact.update({ where: { id: existing.id }, data: fix }).catch(e => console.error("[sync-form-leads] repair failed:", e))
          repaired++
          console.log(`[sync-form-leads] repaired ${existing.id}: ${Object.keys(fix).join(", ")}`)
        }
        // The form's default project tag was wrong for this campaign (e.g. a
        // House of Wellness lead tagged "Parkside"): take that tag off and
        // stop the plan it started.
        for (const wrong of misappliedFormTags(formId, [formName, utmCampaign, campaignName, adInfo.adName])) {
          const tag = await prisma.tag.findUnique({ where: { name: wrong } })
          if (!tag) continue
          const removed = await prisma.contactTag.deleteMany({ where: { contactId: existing.id, tagId: tag.id } })
          await prisma.smartPlanEnrollment.deleteMany({
            where: { contactId: existing.id, status: "ACTIVE", plan: { trigger: `CONTACT_TAGGED:${tag.id}` } },
          }).catch(() => {})
          if (removed.count) {
            retagged++
            console.log(`[sync-form-leads] ${existing.id}: removed "${wrong}" (campaign: ${campaignName})`)
          }
        }
        if (autoTagsFor(lead).length) {
          // Campaign tags bring their own plan; label-only tags keep the generic one.
          if (autoTagsFor(lead).some(t => !isLabelTag(t))) await prisma.smartPlanEnrollment.deleteMany({
            where: { contactId: existing.id, plan: { name: { contains: "Compradores de Primera Vez" } } },
          }).catch(() => {})
          for (const t of autoTagsFor(lead)) await applyTagAndEnroll(existing.id, t).catch(() => {})
        }
        skipped++
        continue
      }


      try {
        await ingestLead({
          firstName,
          lastName,
          email,
          phone,
          source: "FACEBOOK",
          campaign: campaignName || formName || undefined,
          notes: describeLeadAd(adInfo) || undefined,
          facebookLeadId: lead.id,
          smsConsent: !!phone,
          tags: autoTags.length > 0 ? autoTags : undefined,
        })
        imported++
      } catch (e: any) {
        // Duplicate leadId — already in CRM
        if (e?.code === "P2002") { skipped++; continue }
        console.error("[sync-form-leads] ingestLead error:", e)
        skipped++
      }
    }
  } while (cursor)

  return NextResponse.json({ imported, skipped, repaired, retagged, withCampaign })
}
