/**
 * Vibe (streaming TV ads) — Developer Platform API client.
 *
 * Auth: OAuth 2.0 client_credentials. The CRM exchanges VIBE_CLIENT_ID /
 * VIBE_CLIENT_SECRET for a ~30 min bearer token at POST /oauth2/token and
 * caches it in memory until shortly before it expires.
 *
 * Every API call sends `X-Vibe-Revision` (VIBE_REVISION, default 2026-06-01).
 * Revision 2027-01-01 is experimental until it ships on 2027-01-01; switch the
 * variable then.
 *
 * This client creates campaign DRAFTS but never publishes them: the app was created without
 * `campaigns:publish`, and there is deliberately no publish helper here.
 */

const BASE = (process.env.VIBE_API_BASE || "https://api.vibe.co").replace(/\/$/, "")

/** Scopes granted to the "Catherine Gomez CRM" Vibe app (no campaigns:publish). */
const DEFAULT_SCOPES = [
  "advertisers:read",
  "attribution:read",
  "audiences:read",
  "campaigns:read",
  "campaigns:write",
  "creatives:read",
  "creatives:write",
  "reporting:read",
].join(" ")

export function vibeConfigured() {
  return Boolean(process.env.VIBE_CLIENT_ID && process.env.VIBE_CLIENT_SECRET)
}

export function vibeRevision() {
  return (process.env.VIBE_REVISION || "2026-06-01").trim()
}

export class VibeError extends Error {
  status: number
  type?: string
  constructor(message: string, status: number, type?: string) {
    super(message)
    this.status = status
    this.type = type
  }
}

let cached: { token: string; expiresAt: number } | null = null

/** Vibe puts field-level problems in error.detail.validation (string[]) on 400/422. */
function validationList(detail: any): string[] {
  const v = detail?.validation
  return Array.isArray(v) ? v.map(String).slice(0, 6) : []
}

/** RFC 6749 §2.3.1: percent-encode id and secret, then base64 "id:secret". */
function basicAuth(id: string, secret: string) {
  const enc = (s: string) => encodeURIComponent(s)
  return "Basic " + Buffer.from(`${enc(id)}:${enc(secret)}`).toString("base64")
}

export async function getVibeToken(force = false): Promise<string> {
  if (!vibeConfigured()) throw new VibeError("Falta VIBE_CLIENT_ID / VIBE_CLIENT_SECRET en Railway.", 503)
  if (!force && cached && cached.expiresAt > Date.now() + 60_000) return cached.token

  const res = await fetch(`${BASE}/oauth2/token`, {
    method: "POST",
    headers: {
      Authorization: basicAuth(process.env.VIBE_CLIENT_ID!.trim(), process.env.VIBE_CLIENT_SECRET!.trim()),
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
    },
    body: new URLSearchParams({
      grant_type: "client_credentials",
      scope: (process.env.VIBE_SCOPES || DEFAULT_SCOPES).trim(),
    }).toString(),
    cache: "no-store",
  })
  const data: any = await res.json().catch(() => ({}))
  if (!res.ok || !data.access_token) {
    cached = null
    const code = data.error as string | undefined
    const msg =
      code === "invalid_client" ? "Vibe rechazó el Client ID o el Client Secret. Revisa VIBE_CLIENT_ID y VIBE_CLIENT_SECRET en Railway."
      : code === "invalid_scope" ? "Vibe no le dio a la app alguno de los permisos pedidos. Revisa los scopes de la app en Vibe (Developer tool → My applications)."
      : `No se pudo iniciar sesión en Vibe (${code || res.status}).`
    console.error("[vibe] token error", res.status, code, data.error_description)
    throw new VibeError(msg, res.status, code)
  }
  const ttl = Number(data.expires_in) > 0 ? Number(data.expires_in) : 1800
  cached = { token: data.access_token, expiresAt: Date.now() + ttl * 1000 }
  return cached.token
}

/** Call the Vibe API with token + revision headers. Retries once with a fresh token on 401. */
export async function vibeFetch<T = any>(path: string, init: { method?: string; body?: unknown; query?: Record<string, string | number | string[] | undefined> } = {}): Promise<T> {
  const url = new URL(BASE + path)
  for (const [k, v] of Object.entries(init.query || {})) {
    if (v === undefined || v === "") continue
    if (Array.isArray(v)) v.forEach(x => url.searchParams.append(k, x))
    else url.searchParams.set(k, String(v))
  }

  const send = async (token: string) => fetch(url, {
    method: init.method || "GET",
    headers: {
      Authorization: `Bearer ${token}`,
      "X-Vibe-Revision": vibeRevision(),
      Accept: "application/json",
      ...(init.body !== undefined ? { "Content-Type": "application/json" } : {}),
    },
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    cache: "no-store",
  })

  let res = await send(await getVibeToken())
  if (res.status === 401) res = await send(await getVibeToken(true))

  const text = await res.text()
  let data: any = null
  try { data = text ? JSON.parse(text) : null } catch { data = null }
  if (!res.ok) {
    const err = data?.error || {}
    const msg =
      res.status === 403 && err.type === "insufficient_scope"
        ? `La app de Vibe no tiene el permiso "${err.detail?.required || "?"}".`
      : res.status === 429 ? "Vibe está limitando las solicitudes. Intenta de nuevo en un minuto."
      : res.status === 422 ? `Vibe no lo aceptó: ${[err.message, ...validationList(err.detail)].filter(Boolean).join(" · ") || "datos no válidos"}.`
      : res.status === 404 ? "Vibe no encontró ese recurso."
      : [err.message, ...validationList(err.detail)].filter(Boolean).join(" · ") || `Error de Vibe (${res.status}).`
    console.error("[vibe]", init.method || "GET", path, res.status, err.type, err.request_id)
    throw new VibeError(msg, res.status, err.type)
  }
  return data as T
}

// ─── Types (revision 2026-06-01) ───────────────────────────────────────────

export type VibeAdvertiser = { id: string; name: string; url: string; industry: string }
export type VibeStrategy = { id: string; name: string; active: boolean; state: string | null; start_date: string; end_date: string | null }
export type VibeCampaign = {
  id: string; advertiser_id: string; name: string; goal: string | null
  status: "DRAFT" | "PUBLISHED" | "ARCHIVED" | "DELETED"
  state: string | null; active: boolean
  start_date: string | null; end_date: string | null; budget: number | null
  strategies?: VibeStrategy[]; publication_date: string | null; created_at: string
}
type Page<T> = { data: T[]; total: number; limit: number; offset: number }

async function listAll<T>(path: string, query: Record<string, string | string[] | undefined> = {}, max = 500): Promise<T[]> {
  const out: T[] = []
  for (let offset = 0; offset < max; offset += 100) {
    const page = await vibeFetch<Page<T>>(path, { query: { ...query, limit: 100, offset } })
    out.push(...(page?.data || []))
    if (!page || out.length >= page.total || (page.data || []).length === 0) break
  }
  return out
}

export const listAdvertisers = () => listAll<VibeAdvertiser>("/advertisers")

export const listCampaigns = (advertiserId?: string) =>
  listAll<VibeCampaign>("/campaigns", { advertiser_id: advertiserId })

/** PAUSE stops delivery; ACTIVATE resumes it (spends money — callers must confirm). */
export function campaignAction(campaignId: string, action: "PAUSE" | "ACTIVATE") {
  if (!/^[0-9a-f-]{36}$/i.test(campaignId)) throw new VibeError("ID de campaña no válido.", 400)
  return vibeFetch<VibeCampaign>(`/campaigns/${campaignId}/actions`, { method: "POST", body: { action } })
}

// ─── Reporting ─────────────────────────────────────────────────────────────

/** Additive metrics only, so per-day rows can be summed per campaign. */
export const REPORT_METRICS = [
  "spend", "impressions", "completed_views", "number_of_page_views",
  "number_of_sessions", "number_of_leads", "number_of_signups",
] as const

export type VibeReport = {
  id: string; status: "CREATED" | "PROCESSING" | "READY" | "FAILED"
  download_url?: string | null; failure_reason?: { code: string; message: string } | null
}

function ymd(d: Date) { return d.toISOString().slice(0, 10) }

export async function createCampaignReport(advertiserIds: string[], days: number) {
  const span = Math.min(45, Math.max(1, Math.round(days)))
  const end = new Date(Date.now() + 24 * 3600 * 1000) // end_date is exclusive: include today
  const start = new Date(end.getTime() - span * 24 * 3600 * 1000)
  return vibeFetch<VibeReport>("/reports", {
    method: "POST",
    body: {
      start_date: ymd(start),
      end_date: ymd(end),
      timezone: "America/New_York",
      advertiser_ids: advertiserIds,
      dimensions: ["campaign_id", "campaign_name"],
      metrics: [...REPORT_METRICS],
      granularity: "DAY",
      attribution_window: "7 days",
      format: "JSON",
    },
  })
}

export const getReport = (id: string) => {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new VibeError("ID de reporte no válido.", 400)
  return vibeFetch<VibeReport>(`/reports/${id}`)
}

export type CampaignTotals = {
  campaign_id: string; campaign_name: string
  spend: number; impressions: number; completed_views: number; page_views: number
  sessions: number; leads: number; signups: number
  cpm: number | null; cost_per_lead: number | null; completion_rate: number | null
}
export type DayTotals = { date: string; spend: number; impressions: number; sessions: number; leads: number }

/** Download a READY report (pre-signed URL, no auth header) and total it per campaign and per day. */
export async function summarizeReport(downloadUrl: string) {
  const u = new URL(downloadUrl)
  if (u.protocol !== "https:") throw new VibeError("URL de reporte no válida.", 502)
  const res = await fetch(downloadUrl, { cache: "no-store" })
  if (!res.ok) throw new VibeError(`No se pudo descargar el reporte de Vibe (${res.status}).`, 502)
  const rows: any[] = await res.json().catch(() => [])
  const n = (v: any) => (typeof v === "number" ? v : Number(v) || 0)

  const byCampaign = new Map<string, CampaignTotals>()
  const byDay = new Map<string, DayTotals>()
  for (const r of Array.isArray(rows) ? rows : []) {
    const id = String(r.campaign_id || "")
    const c = byCampaign.get(id) || {
      campaign_id: id, campaign_name: String(r.campaign_name || "Sin nombre"),
      spend: 0, impressions: 0, completed_views: 0, page_views: 0, sessions: 0, leads: 0, signups: 0,
      cpm: null, cost_per_lead: null, completion_rate: null,
    }
    c.spend += n(r.spend); c.impressions += n(r.impressions); c.completed_views += n(r.completed_views)
    c.page_views += n(r.number_of_page_views); c.sessions += n(r.number_of_sessions)
    c.leads += n(r.number_of_leads); c.signups += n(r.number_of_signups)
    byCampaign.set(id, c)

    const date = String(r.impression_date || "")
    const d = byDay.get(date) || { date, spend: 0, impressions: 0, sessions: 0, leads: 0 }
    d.spend += n(r.spend); d.impressions += n(r.impressions); d.sessions += n(r.number_of_sessions); d.leads += n(r.number_of_leads)
    byDay.set(date, d)
  }

  const r2 = (x: number) => Math.round(x * 100) / 100
  const campaigns = Array.from(byCampaign.values()).map(c => ({
    ...c,
    spend: r2(c.spend),
    cpm: c.impressions > 0 ? r2((c.spend / c.impressions) * 1000) : null,
    cost_per_lead: c.leads > 0 ? r2(c.spend / c.leads) : null,
    completion_rate: c.impressions > 0 ? r2((c.completed_views / c.impressions) * 100) : null,
  })).sort((a, b) => b.spend - a.spend)

  const totals = campaigns.reduce((t, c) => ({
    spend: r2(t.spend + c.spend), impressions: t.impressions + c.impressions,
    completed_views: t.completed_views + c.completed_views, sessions: t.sessions + c.sessions, leads: t.leads + c.leads,
  }), { spend: 0, impressions: 0, completed_views: 0, sessions: 0, leads: 0 })

  const days = Array.from(byDay.values()).map(d => ({ ...d, spend: r2(d.spend) })).sort((a, b) => a.date.localeCompare(b.date))
  return { campaigns, totals, days }
}

// ─── Campaign drafts (never published from the CRM) ────────────────────────

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const isUuid = (s: unknown): s is string => typeof s === "string" && UUID.test(s)

/** Goals the CRM offers, with the optimization types Vibe accepts for each. */
export const DRAFT_GOALS = {
  AWARENESS: ["CPM", "COST_PER_UNIQUE_HOUSEHOLD"],
  TRAFFIC: ["COST_PER_SESSION"],
  LEADS: ["COST_PER_LEAD"],
} as const
export type DraftGoal = keyof typeof DRAFT_GOALS

export const DAYPART_PRESETS = ["ANY_TIME_ANY_DAY", "PRIMETIME", "AFTER_WORK", "WORK_HOURS", "WEEKEND", "WORK_DAYS"] as const
const GEO_KEYS = { REGION: "regions", CITY: "cities", METRO: "metro_codes", ZIPCODE: "zip_codes" } as const
export type GeoType = keyof typeof GEO_KEYS
export type GeoPick = { id: string; type: GeoType; label?: string }

export type VibeGeo = { id: string; label: string; reach: number; type: string }

/** Search places Vibe can target. Only types a strategy's geo targeting accepts. */
export async function searchGeo(search: string): Promise<VibeGeo[]> {
  const q = search.trim()
  if (q.length < 2) return []
  const page = await vibeFetch<Page<VibeGeo>>("/geo/locations", { query: { search: q.slice(0, 80), limit: 40 } })
  return (page?.data || []).filter(g => g.type in GEO_KEYS)
}

export type VibeCreative = {
  id: string; advertiser_id: string; name: string; type: "VIDEO" | "VAST"
  approval_status: "PROCESSING" | "PENDING_REVIEW" | "AUTHORIZED" | "BLOCKED"
  approval_details: string | null; asset_url: string | null; created_at: string
}

export const listCreatives = (advertiserId: string) =>
  listAll<VibeCreative>("/creatives", { advertiser_id: advertiserId }, 300)

/** Step 1 of a video creative: get a presigned S3 POST target. */
export function getCreativeUploadUrl(advertiserId: string) {
  if (!isUuid(advertiserId)) throw new VibeError("Anunciante no válido.", 400)
  return vibeFetch<{ upload_url: string; fields: Record<string, string>; upload_id: string; expires_at: string }>(
    "/creatives/upload-url", { query: { advertiser_id: advertiserId } })
}

/** Step 2: multipart POST to S3 — policy fields, then Content-Type once, then the file last. */
export async function uploadVideoToVibe(target: { upload_url: string; fields: Record<string, string> }, video: Blob, filename: string) {
  const u = new URL(target.upload_url)
  if (u.protocol !== "https:" && !["localhost", "127.0.0.1"].includes(u.hostname)) throw new VibeError("URL de subida no válida.", 502)
  const form = new FormData()
  for (const [k, v] of Object.entries(target.fields || {})) if (k.toLowerCase() !== "content-type") form.append(k, v)
  form.append("Content-Type", "video/mp4")
  form.append("file", video, filename)
  const res = await fetch(target.upload_url, { method: "POST", body: form, cache: "no-store" })
  if (res.status !== 204 && !res.ok) {
    const t = (await res.text().catch(() => "")).slice(0, 300)
    console.error("[vibe] S3 upload", res.status, t.replace(/<[^>]+>/g, " ").trim())
    throw new VibeError(`Vibe no aceptó el archivo de video (${res.status}). Debe ser MP4 de 100 KB a 500 MB.`, 502)
  }
}

/** Step 3: register the creative. Vibe answers {status:"processing"} (202) until transcoding ends. */
export async function registerVideoCreative(advertiserId: string, name: string, uploadId: string) {
  if (!isUuid(advertiserId) || !isUuid(uploadId)) throw new VibeError("Datos de video no válidos.", 400)
  const data = await vibeFetch<VibeCreative | { status: "processing"; upload_id: string }>("/creatives/video", {
    method: "POST", body: { advertiser_id: advertiserId, name: name.slice(0, 150) || "Video CRM", upload_id: uploadId },
  })
  if ((data as any)?.status === "processing") return { processing: true as const }
  return { processing: false as const, creative: data as VibeCreative }
}

export type DraftInput = {
  advertiserId: string
  name: string
  goal: DraftGoal
  optimizationType: string
  optimizationValue: number
  budget: number
  budgetType: "DAILY" | "GLOBAL"
  startsAt: string // ISO
  endsAt: string | null // ISO
  geo: GeoPick[]
  daypart: (typeof DAYPART_PRESETS)[number]
  creativeIds: string[]
}

/** Checks the CRM can make before calling Vibe; returns Spanish problems. */
export function checkDraft(d: DraftInput): string[] {
  const p: string[] = []
  if (!isUuid(d.advertiserId)) p.push("Elige el anunciante.")
  if (!d.name || d.name.trim().length < 10 || d.name.trim().length > 100) p.push("El nombre debe tener entre 10 y 100 caracteres.")
  const types = DRAFT_GOALS[d.goal] as readonly string[] | undefined
  if (!types) p.push("Objetivo no válido.")
  else if (!types.includes(d.optimizationType)) p.push("Ese tipo de optimización no corresponde al objetivo.")
  if (!(d.optimizationValue >= 1) || Math.round(d.optimizationValue * 100) !== d.optimizationValue * 100) p.push("La meta de costo debe ser al menos $1 (máx. 2 decimales).")
  if (!Number.isInteger(d.budget) || d.budget < 1) p.push("El presupuesto debe ser un número entero en dólares.")
  const start = Date.parse(d.startsAt), end = d.endsAt ? Date.parse(d.endsAt) : NaN
  if (!Number.isFinite(start)) p.push("Fecha de inicio no válida.")
  if (d.endsAt && !(end > start)) p.push("La fecha de fin debe ser después del inicio.")
  if (d.budgetType === "GLOBAL" && !d.endsAt) p.push("Con presupuesto total necesitas fecha de fin.")
  if (Number.isFinite(start) && Number.isFinite(end)) {
    const days = Math.round((end - start) / 86_400_000) // start 00:00 → end 23:59 ≈ whole days
    const perDay = d.budgetType === "DAILY" ? d.budget : d.budget / Math.max(1, days)
    if (perDay < 50) p.push(`Vibe pide al menos $50 por día (este plan da ${perDay.toFixed(2)} por día).`)
  } else if (d.budgetType === "DAILY" && d.budget < 50) p.push("Vibe pide al menos $50 por día.")
  if (!d.geo.length) p.push("Agrega al menos una zona.")
  if (d.geo.some(g => !(g.type in GEO_KEYS) || !g.id)) p.push("Zona no válida.")
  if (!DAYPART_PRESETS.includes(d.daypart)) p.push("Horario no válido.")
  if (d.creativeIds.some(id => !isUuid(id))) p.push("Video no válido.")
  return p
}

function geoTargeting(geo: GeoPick[]) {
  const out: Record<string, { include: string[] }> = {}
  for (const g of geo) {
    const key = GEO_KEYS[g.type]
    ;(out[key] ||= { include: [] }).include.push(g.id)
  }
  return out
}

/**
 * Create a DRAFT campaign plus one strategy (budget, dates, areas, schedule,
 * videos). Nothing airs or spends until someone publishes it inside Vibe.
 * If the strategy is refused, the empty draft is deleted again.
 */
export async function createDraftCampaign(d: DraftInput) {
  const problems = checkDraft(d)
  if (problems.length) throw new VibeError(problems.join(" "), 400)

  const campaign = await vibeFetch<VibeCampaign>("/campaigns", {
    method: "POST",
    body: {
      advertiser_id: d.advertiserId,
      name: d.name.trim(),
      goal: d.goal,
      optimization_goal: { type: d.optimizationType, value: d.optimizationValue },
      countries: ["USA"],
      attribution_window: "SEVEN_DAYS",
    },
  })

  try {
    const strategy = await vibeFetch<{ id: string; name: string; creative_ids: string[] }>("/strategies", {
      method: "POST",
      body: {
        campaign_id: campaign.id,
        name: `${d.name.trim()} — TV`.slice(0, 100),
        budget: d.budget,
        budget_type: d.budgetType,
        starts_at: d.startsAt,
        ends_at: d.endsAt,
        targeting: {
          geo: geoTargeting(d.geo),
          devices: ["TV"],
          dayparting: { preset: d.daypart },
        },
        creative_ids: d.creativeIds,
      },
    })
    return { campaign, strategy }
  } catch (e) {
    try { await vibeFetch(`/campaigns/${campaign.id}`, { method: "DELETE" }) }
    catch { console.error("[vibe] could not delete empty draft", campaign.id) }
    throw e
  }
}
