const GRAPH = "https://graph.facebook.com/v25.0"

import crypto from "crypto"

// Page Access Token — used for Messenger, lead form creation, page posts
function token() {
  return process.env.FB_PAGE_ACCESS_TOKEN || process.env.FACEBOOK_PAGE_ACCESS_TOKEN || ""
}

function pageId() {
  return process.env.FACEBOOK_PAGE_ID || process.env.FB_PAGE_ID || ""
}

// The configured token is not necessarily a Page token. A Business Manager System
// User token never expires — which is why we want one — but `me` on it resolves to
// the system user, and a system user has no /messages edge, so Graph answers
// "Object with ID 'me' does not exist" (code 100, subcode 33) on every send.
//
// So never address the page as `me`. Use the page id, and exchange the configured
// token for the page's own token once. A Page token derived from a non-expiring
// System User token does not expire either, so this stays a one-time cost per boot.
let cachedPageToken: string | null = null

export async function pageToken(): Promise<string> {
  if (cachedPageToken) return cachedPageToken
  const configured = token()
  const id = pageId()
  if (!configured || !id) return configured
  try {
    const res = await fetch(`${GRAPH}/${id}?fields=access_token&access_token=${configured}`)
    const data = await res.json()
    if (res.ok && data.access_token) {
      cachedPageToken = data.access_token as string
      console.log("[FB] Derived a Page access token from the configured token")
      return cachedPageToken
    }
    // Already a Page token, or the token cannot read the page node — either way the
    // configured token is the best we have. Not cached, so we retry on the next send.
    console.warn("[FB] Could not derive a Page token, using the configured one:", JSON.stringify(data))
  } catch (e) {
    console.warn("[FB] pageToken exception, using the configured token:", e)
  }
  return configured
}

// A lead form's name (cached), so the webhook can tag by form name.
const formNames = new Map<string, string>()
export async function getFormName(formId: string): Promise<string | null> {
  const id = String(formId)
  if (formNames.has(id)) return formNames.get(id)!
  try {
    const res = await fetch(`${GRAPH}/${id}?fields=name&access_token=${await pageToken()}`, { signal: AbortSignal.timeout(10000) })
    const data = await res.json()
    if (res.ok && data.name) { formNames.set(id, data.name); return data.name }
    console.warn(`[FB] form ${id} name lookup failed:`, JSON.stringify(data).slice(0, 200))
  } catch (e) { console.warn(`[FB] form ${id} name lookup error:`, e) }
  return null
}

// A token-shaped Graph failure — as opposed to a real one like a closed 24h window.
function isTokenError(data: any): boolean {
  const e = data?.error
  if (!e) return false
  return e.code === 190 || e.code === 102 || (e.code === 100 && e.error_subcode === 33) || e.type === "OAuthException"
}

// POST to the page's /messages edge, re-deriving the Page token once if the first
// attempt fails on the token itself.
async function postToPageMessages(body: Record<string, unknown>, label: string): Promise<string | null> {
  if (!token()) { console.error(`[FB] ${label}: FB_PAGE_ACCESS_TOKEN not set`); return null }
  if (!pageId()) { console.error(`[FB] ${label}: FACEBOOK_PAGE_ID not set`); return null }

  const attempt = async () => {
    const res = await fetch(`${GRAPH}/${pageId()}/messages?access_token=${await pageToken()}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    })
    return { ok: res.ok, data: await res.json() }
  }

  try {
    let { ok, data } = await attempt()
    if (!ok && cachedPageToken && isTokenError(data)) {
      // The cached Page token was rejected — drop it and derive a fresh one once.
      cachedPageToken = null
      ;({ ok, data } = await attempt())
    }
    if (!ok) {
      console.error(`[FB] ${label} error:`, JSON.stringify(data))
      return null
    }
    return data.message_id || null
  } catch (e) {
    console.error(`[FB] ${label} exception:`, e)
    return null
  }
}

// Send a private Messenger reply to a Facebook page post commenter
export async function privateReplyToComment(commentId: string, message: string): Promise<boolean> {
  const tok = await pageToken()
  if (!tok) return false
  try {
    const res = await fetch(`${GRAPH}/${commentId}/private_replies?access_token=${tok}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message }),
    })
    const data = await res.json()
    if (!res.ok) {
      console.error("[FB] privateReplyToComment error:", data)
      return false
    }
    return true
  } catch (e) {
    console.error("[FB] privateReplyToComment exception:", e)
    return false
  }
}

// Post a public comment reply on a Facebook post comment
export async function postPublicCommentReply(commentId: string, message: string): Promise<boolean> {
  const tok = await pageToken()
  if (!tok) return false
  try {
    const res = await fetch(`${GRAPH}/${commentId}/comments?access_token=${tok}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message }),
    })
    const data = await res.json()
    if (!res.ok) {
      console.error("[FB] postPublicCommentReply error:", data)
      return false
    }
    return true
  } catch (e) {
    console.error("[FB] postPublicCommentReply exception:", e)
    return false
  }
}

// Extract a valid email address from free-form text
export function extractEmail(text: string): string | null {
  const match = text.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/)
  return match ? match[0].toLowerCase() : null
}

// Extract a phone number from text and normalise to +1XXXXXXXXXX
export function extractPhone(text: string): string | null {
  const cleaned = text.replace(/[^\d+\s()-]/g, " ")
  const match = cleaned.match(/(\+?1?\s?)?(\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4})/)
  if (!match) return null
  const digits = match[0].replace(/\D/g, "").slice(-10)
  if (digits.length !== 10) return null
  return `+1${digits}`
}

// Check if message is an opt-out request
export function isOptOut(text: string): boolean {
  const lower = text.toLowerCase().trim()
  if (lower === "no" || lower === "no gracias" || lower === "no, gracias") return true
  return ["stop", "unsubscribe", "detener", "parar", "basta", "remove"].some(w =>
    new RegExp(`\\b${w}\\b`).test(lower)
  )
}

// Parse buyer intent from an A/B/C qualification reply
export function parseIntent(text: string): string | null {
  const lower = text.toLowerCase().trim()
  const first = lower.charAt(0)
  if (first === "a" && lower.length <= 3) return "comprador_vivienda"
  if (first === "b" && lower.length <= 3) return "inversionista"
  if (first === "c" && lower.length <= 3) return "explorando"
  if (/vivir|comprar para|para vivir|vivienda/.test(lower)) return "comprador_vivienda"
  if (/airbnb|invertir|inversi[oó]n|renta/.test(lower)) return "inversionista"
  if (/explorando|explorar|curios|solo/.test(lower)) return "explorando"
  return null
}

// User Access Token — required for ad account operations (campaigns, ad sets, creatives, ads)
export function userToken() {
  return process.env.FB_USER_ACCESS_TOKEN || token()
}

export async function sendFacebookMessage(psid: string, text: string): Promise<string | null> {
  return postToPageMessages({
    recipient: { id: psid },
    message: { text },
    messaging_type: "RESPONSE",
  }, "sendFacebookMessage")
}

type QuickReply = { title: string; payload: string }

export async function sendFacebookMessageWithQuickReplies(
  psid: string,
  text: string,
  quickReplies: QuickReply[],
): Promise<string | null> {
  return postToPageMessages({
    recipient: { id: psid },
    message: {
      text,
      quick_replies: quickReplies.map(qr => ({
        content_type: "text",
        title: qr.title,
        payload: qr.payload,
      })),
    },
    messaging_type: "RESPONSE",
  }, "sendWithQuickReplies")
}

export async function getFacebookUserProfile(psid: string): Promise<{ firstName: string; lastName: string } | null> {
  if (!token()) return null
  try {
    const res = await fetch(`${GRAPH}/${psid}?fields=first_name,last_name&access_token=${await pageToken()}`)
    if (!res.ok) return null
    const d = await res.json()
    return { firstName: d.first_name || "Facebook", lastName: d.last_name || "Lead" }
  } catch { return null }
}

// Fetch a submitted lead's field data from Meta, returning the exact error when
// it fails so the caller can log it AND surface it in the CRM (a webhook can be
// delivered while lead RETRIEVAL still fails — that's the `leads_retrieval`
// permission, a separate grant from webhook delivery).
/**
 * Lead-form answers keyed the way the rest of the CRM reads them.
 *
 * Meta names a form's standard questions in the form's language: a Spanish
 * form sends "nombre_completo", "número_de_teléfono", "correo_electrónico"
 * instead of full_name / phone_number / email. Read as-is, those leads arrived
 * with no name, phone or email (the Parkside form, Nov 2026), so no text,
 * email or WhatsApp could reach them. Aliases are copied onto the standard
 * keys and the originals dropped (so they don't repeat in the notes);
 * everything else is kept untouched.
 */
const LEAD_FIELD_ALIASES: Record<string, string> = {
  nombre_completo: "full_name", nombre_y_apellido: "full_name", nombre: "full_name",
  primer_nombre: "first_name", apellido: "last_name", apellidos: "last_name",
  numero_de_telefono: "phone_number", telefono: "phone_number", celular: "phone_number",
  numero_de_celular: "phone_number", whatsapp: "phone_number", numero_de_whatsapp: "phone_number",
  correo_electronico: "email", correo: "email", email_address: "email",
  ciudad: "city", codigo_postal: "zip_code",
}
const fieldKey = (k: string) => k.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "")

export function normalizeLeadFields(raw: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [k, v] of Object.entries(raw)) {
    const std = LEAD_FIELD_ALIASES[fieldKey(k)]
    if (std) { if (v && !out[std]) out[std] = v }
    else if (!(k in out) || !out[k]) out[k] = v
  }
  // Phone typed by the person, when the form only had Meta's prefilled one.
  if (!out.phone_number && !out.phone && out.user_provided_phone_number) out.phone_number = out.user_provided_phone_number
  return out
}

export async function fetchFacebookLeadData(
  leadgenId: string,
): Promise<{ data: Record<string, string> | null; error: string | null }> {
  if (!token()) {
    const error = "FB_PAGE_ACCESS_TOKEN is not set"
    console.error("[FB] getFacebookLeadData:", error)
    return { data: null, error }
  }
  try {
    const res = await fetch(`${GRAPH}/${leadgenId}?fields=field_data&access_token=${await pageToken()}`)
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}))
      const g = errData?.error || errData
      const error = `HTTP ${res.status} — ${g?.message || JSON.stringify(g)}${g?.code ? ` (code ${g.code})` : ""}`
      console.error("[FB] getFacebookLeadData failed — likely token/permission:", error)
      return { data: null, error }
    }
    const d = await res.json()
    const result: Record<string, string> = {}
    for (const f of d.field_data || []) result[f.name] = f.values?.[0] || ""
    return { data: normalizeLeadFields(result), error: null }
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e)
    console.error("[FB] getFacebookLeadData exception:", error)
    return { data: null, error }
  }
}

export interface LeadAdInfo {
  campaignName?: string
  adsetName?: string
  adName?: string
  platform?: string   // "fb" | "ig"
  isOrganic?: boolean
}

const adInfoCache = new Map<string, LeadAdInfo>()

/** Campaign / ad set / ad names for an ad id (cached per ad). Never throws. */
export async function getAdInfo(adId: string): Promise<LeadAdInfo> {
  const hit = adInfoCache.get(adId)
  if (hit) return hit
  try {
    const r = await fetch(`${GRAPH}/${adId}?fields=name,adset{name},campaign{name}&access_token=${await pageToken()}`, { signal: AbortSignal.timeout(5000) })
    if (!r.ok) {
      const e = await r.json().catch(() => ({}))
      console.warn("[FB] getAdInfo:", r.status, e?.error?.message || "")
      return {}
    }
    const a = await r.json()
    const info: LeadAdInfo = { adName: a?.name, adsetName: a?.adset?.name, campaignName: a?.campaign?.name }
    if (info.campaignName) adInfoCache.set(adId, info)
    return info
  } catch { return {} }
}

/**
 * Which campaign / ad set / ad a lead came from. Best-effort: the lead's own
 * ad fields first, then the ad itself (by ad_id from the webhook). Never
 * throws — a lead is ingested even when Facebook won't return these.
 */
export async function getLeadAdInfo(leadgenId: string, adId?: string | null): Promise<LeadAdInfo> {
  if (!token()) return {}
  const tok = await pageToken()
  const get = async (url: string) => {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(5000) })
      if (!r.ok) {
        const e = await r.json().catch(() => ({}))
        console.warn("[FB] getLeadAdInfo:", r.status, e?.error?.message || "")
        return null
      }
      return await r.json()
    } catch { return null }
  }
  const lead = await get(`${GRAPH}/${leadgenId}?fields=ad_id,ad_name,adset_name,campaign_name,platform,is_organic&access_token=${tok}`)
  const info: LeadAdInfo = {
    campaignName: lead?.campaign_name || undefined,
    adsetName: lead?.adset_name || undefined,
    adName: lead?.ad_name || undefined,
    platform: lead?.platform || undefined,
    isOrganic: typeof lead?.is_organic === "boolean" ? lead.is_organic : undefined,
  }
  const ad = adId || lead?.ad_id
  if (!info.campaignName && ad) {
    const a = await getAdInfo(String(ad))
    info.campaignName = a.campaignName
    info.adsetName = info.adsetName || a.adsetName
    info.adName = info.adName || a.adName
  }
  return info
}

/** One line for the contact's notes, e.g. "Anuncio: Camp › Set › Ad (Instagram)". */
export function describeLeadAd(i: LeadAdInfo): string {
  const path = [i.campaignName, i.adsetName, i.adName].filter(Boolean).join(" › ")
  if (!path) return ""
  const where = i.platform === "ig" ? "Instagram" : i.platform === "fb" ? "Facebook" : ""
  return `Anuncio: ${path}${where ? ` (${where})` : ""}`
}

// Back-compat wrapper — returns just the field map (or null on failure).
export async function getFacebookLeadData(leadgenId: string): Promise<Record<string, string> | null> {
  const { data } = await fetchFacebookLeadData(leadgenId)
  return data
}

// ─── Meta Marketing API ───────────────────────────────────────────────────────

export interface MediaItem {
  type: "image" | "video"
  url: string        // publicly accessible URL
  thumbnail?: string // optional preview URL (for video thumbnails)
}

export interface FbAdPayload {
  campaignName: string
  objective: "OUTCOME_LEADS" | "OUTCOME_TRAFFIC" | "OUTCOME_AWARENESS"
  primaryText: string
  headline: string
  description: string
  imageUrl: string       // legacy single-image (kept for backward compat)
  mediaItems?: MediaItem[] // multi-image / video support
  destinationUrl: string
  ctaType: string
  dailyBudgetCents: number
  startTime: string
  endTime?: string
  targetLocations: string[]
  privacyPolicyUrl?: string
  advantagePlus?: boolean
  interests?: { id: string; name: string }[]
  /** One ad per entry, each with its own text and media (Ad Studio variations). */
  ads?: AdSpec[]
}

export interface AdSpec {
  primaryText: string
  headline: string
  description: string
  ctaType: string
  media: MediaItem
}

async function createLeadForm(pageId: string, campaignName: string, privacyPolicyUrl: string, destinationUrl: string) {
  let privacyUrl = privacyPolicyUrl
  if (!privacyUrl || !privacyUrl.startsWith("http")) {
    privacyUrl = destinationUrl.startsWith("http") ? destinationUrl : `https://${destinationUrl}`
  }

  const res = await fetch(`${GRAPH}/${pageId}/leadgen_forms?access_token=${token()}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: `${campaignName} — Lead Form ${Date.now()}`,
      questions: [
        { type: "FULL_NAME" },
        { type: "EMAIL" },
        { type: "PHONE" },
      ],
      privacy_policy: { url: privacyUrl },
      follow_up_action_url: destinationUrl,
      locale: "EN_US",
    }),
  })
  const data = await res.json()
  if (data.error) {
    console.error("[FB Lead Form full error]", JSON.stringify(data.error))
    const detail = data.error.error_user_msg || data.error.message || "Unknown error"
    const subcode = data.error.error_subcode ? ` (subcode ${data.error.error_subcode})` : ""
    throw new Error(`Lead Form error ${data.error.code}${subcode}: ${detail}`)
  }
  return data.id as string
}

// Upload an image URL to adimages and return the hash
async function uploadImageHash(base: string, imageUrl: string): Promise<string | null> {
  const res = await fetch(`${base}/adimages`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url: imageUrl, access_token: userToken() }),
  })
  const data = await res.json() as any
  const images = (data.images || {}) as Record<string, { hash: string }>
  return images?.bytes?.hash || Object.values(images)[0]?.hash || null
}

// Upload a video URL to advideos and return the video ID
async function uploadVideoId(base: string, videoUrl: string, name: string): Promise<string | null> {
  const res = await fetch(`${base}/advideos`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name, file_url: videoUrl, access_token: userToken() }),
  })
  const data = await res.json() as any
  if (data.error) {
    console.error("[FB video upload]", JSON.stringify(data.error))
    return null
  }
  return data.id as string || null
}

/**
 * "Miami, Florida" / "Florida" / "Colombia" / "Bogotá, Colombia" → Meta geo
 * targeting, via the targeting search API. Housing ads (special category) only
 * allow countries, regions and cities with at least a 15-mile radius, which is
 * what this builds. Throws with the names Meta couldn't find, so a typo never
 * silently becomes "all of the US".
 */
export async function resolveGeoTargets(names: string[]): Promise<{ targeting: any; matched: string[] }> {
  const geo: { countries: string[]; regions: { key: string }[]; cities: { key: string; radius: number; distance_unit: string }[] } = { countries: [], regions: [], cities: [] }
  const matched: string[] = []
  const missing: string[] = []
  for (const raw of names.map(n => n.trim()).filter(Boolean).slice(0, 25)) {
    if (/^[A-Z]{2}$/.test(raw)) { geo.countries.push(raw); matched.push(raw); continue }
    const q = new URLSearchParams({
      type: "adgeolocation", q: raw, location_types: JSON.stringify(["city", "region", "country"]), limit: "1", access_token: userToken(),
    })
    const res = await fetch(`${GRAPH}/search?${q}`)
    const data = await res.json().catch(() => ({})) as any
    if (data.error) throw new Error(`Búsqueda de ubicación (${raw}): ${data.error.message}`)
    const hit = data.data?.[0]
    if (!hit) { missing.push(raw); continue }
    if (hit.type === "country") geo.countries.push(hit.country_code || hit.key)
    else if (hit.type === "region") geo.regions.push({ key: String(hit.key) })
    else if (hit.type === "city") geo.cities.push({ key: String(hit.key), radius: 15, distance_unit: "mile" })
    else { missing.push(raw); continue }
    matched.push([hit.name, hit.region, hit.country_name].filter(Boolean).join(", "))
  }
  if (missing.length) throw new Error(`Meta no encontró estas ubicaciones: ${missing.join("; ")}. Escríbelas como "Ciudad, Estado" o el nombre del país.`)
  const geo_locations: any = {}
  if (geo.countries.length) geo_locations.countries = Array.from(new Set(geo.countries))
  if (geo.regions.length) geo_locations.regions = geo.regions
  if (geo.cities.length) geo_locations.cities = geo.cities
  if (!Object.keys(geo_locations).length) geo_locations.countries = ["US"]
  return { targeting: { geo_locations }, matched }
}

export async function createFacebookAdCampaign(payload: FbAdPayload) {
  const rawAccountId = process.env.FACEBOOK_AD_ACCOUNT_ID || process.env.FB_AD_ACCOUNT_ID
  const pageId = process.env.FACEBOOK_PAGE_ID || process.env.FB_PAGE_ID
  if (!rawAccountId || !pageId || !userToken()) {
    throw new Error("FACEBOOK_AD_ACCOUNT_ID, FACEBOOK_PAGE_ID and FB_USER_ACCESS_TOKEN (or FB_PAGE_ACCESS_TOKEN) must be set")
  }
  const adAccountId = rawAccountId.startsWith("act_") ? rawAccountId : `act_${rawAccountId}`
  const base = `${GRAPH}/${adAccountId}`
  const isLeadAd = payload.objective === "OUTCOME_LEADS"

  // Resolve locations first: a bad city name should fail before anything is
  // created in the ad account.
  const { targeting, matched: locations } = await resolveGeoTargets(payload.targetLocations || [])
  if (!payload.advantagePlus && payload.interests?.length) {
    targeting.flexible_spec = [{ interests: payload.interests.map(i => ({ id: i.id, name: i.name })) }]
  }

  // Build the media list — prefer mediaItems, fall back to legacy imageUrl
  const mediaList: MediaItem[] =
    payload.mediaItems?.length
      ? payload.mediaItems
      : payload.imageUrl
        ? [{ type: "image", url: payload.imageUrl }]
        : [{ type: "image", url: "" }]

  // 1. Lead form (for lead ads)
  let leadFormId: string | null = null
  if (isLeadAd) {
    const privacyUrl = payload.privacyPolicyUrl
      || `${process.env.NEXT_PUBLIC_APP_URL || payload.destinationUrl}/privacy`
    leadFormId = await createLeadForm(pageId, payload.campaignName, privacyUrl, payload.destinationUrl)
  }

  // 2. Campaign
  const campRes = await fetch(`${base}/campaigns`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: payload.campaignName,
      objective: payload.objective,
      status: "PAUSED",
      special_ad_categories: ["HOUSING"],
      is_adset_budget_sharing_enabled: false,
      access_token: userToken(),
    }),
  })
  const campData = await campRes.json()
  if (campData.error) {
    console.error("[FB campaign full error]", JSON.stringify(campData.error))
    const userMsg = campData.error.error_user_msg || campData.error.message || "Unknown error"
    const code = campData.error.code
    const sub = campData.error.error_subcode ? `/${campData.error.error_subcode}` : ""
    throw new Error(`Campaign ${code}${sub}: ${userMsg}`)
  }
  const campaignId = campData.id

  // 3. Ad Set
  const adsetBody: any = {
    name: `${payload.campaignName} — Ad Set`,
    campaign_id: campaignId,
    billing_event: "IMPRESSIONS",
    optimization_goal: isLeadAd ? "LEAD_GENERATION" : "REACH",
    bid_strategy: "LOWEST_COST_WITHOUT_CAP",
    daily_budget: payload.dailyBudgetCents,
    targeting,
    status: "PAUSED",
    start_time: payload.startTime,
    access_token: userToken(),
  }
  if (isLeadAd) {
    adsetBody.promoted_object = { page_id: pageId }
    adsetBody.destination_type = "ON_AD"
  }
  if (payload.endTime) adsetBody.end_time = payload.endTime

  const adsetRes = await fetch(`${base}/adsets`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(adsetBody),
  })
  const adsetData = await adsetRes.json()
  if (adsetData.error) {
    console.error("[FB adset full error]", JSON.stringify(adsetData.error))
    const msg = adsetData.error.error_user_msg || adsetData.error.message || "Unknown"
    const sub = adsetData.error.error_subcode ? `/${adsetData.error.error_subcode}` : ""
    // Don't leave an empty campaign behind in Ads Manager.
    await fetch(`${GRAPH}/${campaignId}?access_token=${encodeURIComponent(userToken())}`, { method: "DELETE" }).catch(() => null)
    throw new Error(`Ad Set ${adsetData.error.code}${sub}: ${msg}`)
  }
  const adSetId = adsetData.id

  // 4 & 5. For each media item: create one creative + one ad
  const adIds: string[] = []
  const creativeIds: string[] = []

  const specs: AdSpec[] = payload.ads?.length
    ? payload.ads
    : mediaList.map(media => ({ media, primaryText: payload.primaryText, headline: payload.headline, description: payload.description, ctaType: payload.ctaType }))

  for (let i = 0; i < specs.length; i++) {
    const spec = specs[i]
    const media = spec.media
    const label = `${payload.campaignName} — ${i + 1}`
    let storySpec: any

    if (media.type === "video" && media.url) {
      // ── Video creative ────────────────────────────────────────────────────
      const videoId = await uploadVideoId(base, media.url, label)
      if (!videoId) throw new Error(`Video ${i + 1}: failed to upload video`)

      const cta = isLeadAd && leadFormId
        ? { type: "SIGN_UP", value: { lead_gen_form_id: leadFormId } }
        : { type: spec.ctaType, value: { link: payload.destinationUrl } }

      storySpec = {
        page_id: pageId,
        video_data: {
          video_id: videoId,
          message: spec.primaryText,
          title: spec.headline,
          link_description: spec.description,
          call_to_action: cta,
        },
      }
    } else {
      // ── Image creative ────────────────────────────────────────────────────
      const linkData: any = {
        message: spec.primaryText,
        name: spec.headline,
        description: spec.description,
        link: payload.destinationUrl,
      }
      if (media.url) {
        const hash = await uploadImageHash(base, media.url)
        if (hash) linkData.image_hash = hash
      }
      linkData.call_to_action = isLeadAd && leadFormId
        ? { type: "SIGN_UP", value: { lead_gen_form_id: leadFormId } }
        : { type: spec.ctaType, value: { link: payload.destinationUrl } }

      storySpec = { page_id: pageId, link_data: linkData }
    }

    // Create creative
    const creativeRes = await fetch(`${base}/adcreatives`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: `${label} — Creative`,
        object_story_spec: storySpec,
        access_token: userToken(),
      }),
    })
    const creativeData = await creativeRes.json()
    if (creativeData.error) {
      console.error("[FB creative full error]", JSON.stringify(creativeData.error))
      const msg = creativeData.error.error_user_msg || creativeData.error.message || "Unknown"
      const sub = creativeData.error.error_subcode ? `/${creativeData.error.error_subcode}` : ""
      throw new Error(`Creative ${i + 1} — ${creativeData.error.code}${sub}: ${msg}`)
    }
    creativeIds.push(creativeData.id)

    // Create ad
    const adRes = await fetch(`${base}/ads`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: `${label} — Ad`,
        adset_id: adSetId,
        creative: { creative_id: creativeData.id },
        status: "PAUSED",
        access_token: userToken(),
      }),
    })
    const adData = await adRes.json()
    if (adData.error) {
      console.error("[FB ad full error]", JSON.stringify(adData.error))
      const msg = adData.error.error_user_msg || adData.error.message || "Unknown"
      const sub = adData.error.error_subcode ? `/${adData.error.error_subcode}` : ""
      throw new Error(`Ad ${i + 1} — ${adData.error.code}${sub}: ${msg}`)
    }
    adIds.push(adData.id)
  }

  return { campaignId, adSetId, creativeIds, adIds, leadFormId, locations }
}

// ─── Conversions API (CAPI) — server-side event reporting ────────────────────
// Sends real CRM signals to Facebook so ad campaigns optimise for quality leads
// rather than volume. All PII is SHA-256 hashed before transmission.

function sha256(value: string): string {
  return crypto.createHash("sha256").update(value.trim().toLowerCase()).digest("hex")
}

export type CapiEventName =
  | "Lead"           // new contact ingested
  | "Contact"        // contact became active / booked a call
  | "Schedule"       // appointment scheduled
  | "Purchase"       // deal closed

/**
 * The browser signals Facebook uses to match a server-side event back to a
 * real person and, with `_fbc`, to the specific ad click that produced it.
 *
 * Without them a Lead still registers, but loosely attributed: the campaign
 * optimises on weaker signal and the reported cost per lead looks worse than
 * it is. The cookies ride along with any same-origin fetch, so this only has
 * to read them off the request — nothing is needed from the client.
 */
export type CapiBrowserSignals = {
  clientIp: string | null
  clientUserAgent: string | null
  fbp: string | null
  fbc: string | null
}

export function capiSignalsFromRequest(req: Request): CapiBrowserSignals {
  const cookie = req.headers.get("cookie") || ""
  return {
    clientIp: req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || null,
    clientUserAgent: req.headers.get("user-agent") || null,
    fbp: cookie.match(/_fbp=([^;]+)/)?.[1] || null,
    fbc: cookie.match(/_fbc=([^;]+)/)?.[1] || null,
  }
}

interface CapiUserData {
  email?: string | null
  phone?: string | null
  firstName?: string | null
  lastName?: string | null
  facebookLeadId?: string | null
  // Browser signals — improve event match quality score significantly
  clientIp?: string | null
  clientUserAgent?: string | null
  fbp?: string | null   // _fbp cookie — ties server event to browser session
  fbc?: string | null   // _fbc cookie — ties to a specific Facebook ad click
}

export async function sendCapiEvent(
  eventName: CapiEventName,
  userData: CapiUserData,
  opts: { value?: number; currency?: string; eventId?: string } = {}
): Promise<void> {
  const pixelId = process.env.FACEBOOK_PIXEL_ID
  const capiToken = process.env.FACEBOOK_CAPI_TOKEN
  if (!pixelId || !capiToken) {
    console.log(`[CAPI] Skipped ${eventName} — FACEBOOK_PIXEL_ID or FACEBOOK_CAPI_TOKEN not set`)
    return
  }

  const ud: Record<string, string | string[]> = {}
  if (userData.email)           ud.em           = [sha256(userData.email)]
  if (userData.phone)           ud.ph           = [sha256(userData.phone.replace(/\D/g, ""))]
  if (userData.firstName)       ud.fn           = [sha256(userData.firstName)]
  if (userData.lastName)        ud.ln           = [sha256(userData.lastName)]
  if (userData.facebookLeadId)  ud.lead_id      = userData.facebookLeadId
  if (userData.clientIp)        ud.client_ip_address  = userData.clientIp
  if (userData.clientUserAgent) ud.client_user_agent  = userData.clientUserAgent
  if (userData.fbp)             ud.fbp          = userData.fbp
  if (userData.fbc)             ud.fbc          = userData.fbc

  const event: Record<string, unknown> = {
    event_name: eventName,
    event_time: Math.floor(Date.now() / 1000),
    action_source: "crm",
    user_data: ud,
  }
  if (opts.value !== undefined) {
    event.custom_data = { value: opts.value, currency: opts.currency ?? "USD" }
  }
  if (opts.eventId) event.event_id = opts.eventId

  try {
    const res = await fetch(
      `https://graph.facebook.com/v19.0/${pixelId}/events?access_token=${capiToken}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ data: [event] }),
      }
    )
    const data = await res.json()
    if (data.error) {
      console.error(`[CAPI] ${eventName} error:`, data.error.message)
    } else {
      console.log(`[CAPI] ${eventName} sent — events_received: ${data.events_received}`)
    }
  } catch (err) {
    console.error(`[CAPI] ${eventName} failed:`, err)
  }
}

/** Text of one of the Page's posts (for context-aware comment replies). */
export async function getFacebookPostMessage(postId: string): Promise<string | null> {
  if (!postId) return null
  try {
    const tok = await pageToken()
    const res = await fetch(`${GRAPH}/${postId}?fields=message&access_token=${tok}`)
    const d = await res.json()
    return typeof d.message === "string" ? d.message : null
  } catch { return null }
}
