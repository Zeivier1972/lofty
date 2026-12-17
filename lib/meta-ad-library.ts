/**
 * Competitor ads from Meta's Ad Library: housing ads running in the US right
 * now for Miami/Orlando preconstruction and real-estate investment searches.
 *
 * Ads that have been running for a long time are usually the ones paying for
 * themselves (advertisers turn off losers fast), so days-running is the
 * signal. Used by Ad Variations to study angles and hooks that work in this
 * market. The AI is told to never copy them.
 *
 * Meta's Ad Library API (ads_archive) documents ad_type=HOUSING_ADS, but its
 * US coverage and the token it accepts (identity-confirmed user) are not
 * guaranteed. Any failure returns an empty list with the reason, and
 * Catherine can paste competitor ads by hand on the Variaciones page instead.
 */
import { userToken } from "@/lib/facebook"

const GRAPH = "https://graph.facebook.com/v25.0"

export type CompetitorAd = {
  page: string
  text: string
  title: string
  daysRunning: number
  snapshotUrl: string
}

export type CompetitorAds = { ads: CompetitorAd[]; error?: string }

const DEFAULT_TERMS = [
  "preconstrucción Miami",
  "preconstruction Miami",
  "condo Miami investment",
  "invertir en Miami",
  "preconstrucción Orlando",
  "Orlando investment property",
]

// Catherine's own Page should not count as a competitor.
const OWN_PAGE = /catherine\s*gomez/i

let cache: { at: number; key: string; data: CompetitorAds } | null = null
const TTL = 12 * 3600_000

function libraryToken(): string {
  // A token from an identity-confirmed Facebook user may be needed for the
  // Ad Library API; allow a dedicated one, else use the CRM's Meta token.
  return process.env.META_AD_LIBRARY_TOKEN || userToken()
}

async function search(term: string, token: string): Promise<any[]> {
  const params = new URLSearchParams({
    search_terms: term,
    ad_type: "HOUSING_ADS",
    ad_reached_countries: JSON.stringify(["US"]),
    ad_active_status: "ACTIVE",
    fields: "page_name,ad_creative_bodies,ad_creative_link_titles,ad_delivery_start_time,ad_snapshot_url",
    limit: "50",
    access_token: token,
  })
  const r = await fetch(`${GRAPH}/ads_archive?${params}`, { cache: "no-store", signal: AbortSignal.timeout(20000) })
  const j = await r.json().catch(() => ({}))
  if (!r.ok || j.error) throw new Error(j.error?.message || `Meta ${r.status}`)
  return j.data || []
}

/** Active competitor housing ads, longest-running first. Cached 12h. */
export async function getCompetitorAds(terms: string[] = DEFAULT_TERMS): Promise<CompetitorAds> {
  const key = terms.join("|")
  if (cache && cache.key === key && Date.now() - cache.at < TTL) return cache.data
  const token = libraryToken()
  if (!token) return { ads: [], error: "Falta el token de Meta" }

  const seen = new Set<string>()
  const ads: CompetitorAd[] = []
  let lastError: string | undefined
  for (const term of terms) {
    try {
      for (const r of await search(term, token)) {
        const page = String(r.page_name || "").trim()
        const text = String(r.ad_creative_bodies?.[0] || "").replace(/\s+/g, " ").trim()
        if (!text || OWN_PAGE.test(page)) continue
        const dedupe = text.slice(0, 120).toLowerCase()
        if (seen.has(dedupe)) continue
        seen.add(dedupe)
        const start = r.ad_delivery_start_time ? Date.parse(r.ad_delivery_start_time) : NaN
        ads.push({
          page,
          text,
          title: String(r.ad_creative_link_titles?.[0] || "").trim(),
          daysRunning: Number.isFinite(start) ? Math.max(0, Math.floor((Date.now() - start) / 86400000)) : 0,
          snapshotUrl: String(r.ad_snapshot_url || ""),
        })
      }
    } catch (e) {
      lastError = (e as Error).message
      console.error("[meta-ad-library]", term, lastError)
      // A permission error will repeat for every term; stop early.
      if (/permission|access|token|OAuth|identity/i.test(lastError)) break
    }
  }

  ads.sort((a, b) => b.daysRunning - a.daysRunning)
  const data: CompetitorAds = ads.length ? { ads } : { ads, error: lastError || "Meta no devolvió anuncios para estas búsquedas" }
  // Don't cache a failure for 12h; a fixed token should work on the next try.
  if (ads.length) cache = { at: Date.now(), key, data }
  return data
}

/** Lines for the AI prompt: the longest-running ads (likely profitable). */
export function competitorBlock(ads: CompetitorAd[], max = 8): string {
  const clip = (s: string) => s.slice(0, 260)
  const top = ads.filter(a => a.daysRunning >= 14).slice(0, max)
  const list = top.length ? top : ads.slice(0, Math.min(4, max))
  if (!list.length) return ""
  return [
    "ANUNCIOS DE LA COMPETENCIA ACTIVOS AHORA EN META (Biblioteca de anuncios; los que llevan más días corriendo suelen ser los rentables):",
    ...list.map(a => `- ${a.page}, ${a.daysRunning} días corriendo: "${clip(a.text)}"${a.title ? ` | título: "${a.title}"` : ""}`),
  ].join("\n")
}
