/**
 * Real results of Catherine's Facebook/Instagram ads, straight from Meta:
 * spend, cost per lead, click rate and (for video) hook rate per ad, plus the
 * ad's own text. Used by Ad Variations so the AI learns which hooks actually
 * brought cheap leads, not only which organic posts got likes.
 *
 * Read-only (insights + creative). Needs FACEBOOK_AD_ACCOUNT_ID and a token
 * with ads_read or ads_management. Any failure returns an empty result with a
 * reason, so ad generation keeps working without it.
 */
import { userToken } from "@/lib/facebook"

const GRAPH = "https://graph.facebook.com/v25.0"

export type MetaAdResult = {
  adId: string
  adName: string
  campaign: string
  spend: number
  impressions: number
  ctr: number // %
  leads: number
  cpl: number | null // cost per lead, USD
  hookRate: number | null // % of impressions that watched 3s (video only)
  text: string
}

export type MetaAdInsights = { ads: MetaAdResult[]; error?: string }

const LEAD_TYPES = ["lead", "onsite_conversion.lead_grouped", "offsite_conversion.fb_pixel_lead", "leadgen_grouped"]

let cache: { at: number; data: MetaAdInsights } | null = null
const TTL = 6 * 3600_000

function adAccount(): string | null {
  const raw = process.env.FACEBOOK_AD_ACCOUNT_ID || process.env.FB_AD_ACCOUNT_ID
  if (!raw) return null
  return raw.startsWith("act_") ? raw : `act_${raw}`
}

async function gj(url: string): Promise<any> {
  const r = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(20000) })
  const j = await r.json().catch(() => ({}))
  if (!r.ok || j.error) throw new Error(j.error?.message || `Meta ${r.status}`)
  return j
}

function sumActions(list: any[] | undefined, types: string[]): number {
  if (!Array.isArray(list)) return 0
  // Meta can report the same lead under several types; take the largest, never the sum.
  let best = 0
  for (const a of list) if (types.includes(a.action_type)) best = Math.max(best, Number(a.value) || 0)
  return best
}

function creativeText(c: any): string {
  if (!c) return ""
  const oss = c.object_story_spec || {}
  const afs = c.asset_feed_spec || {}
  return String(
    c.body ||
      oss.link_data?.message ||
      oss.video_data?.message ||
      afs.bodies?.[0]?.text ||
      c.title ||
      ""
  ).replace(/\s+/g, " ").trim()
}

/** Ads with real spend in the last 90 days, with their numbers and text. Cached 6h. */
export async function getMetaAdInsights(): Promise<MetaAdInsights> {
  if (cache && Date.now() - cache.at < TTL) return cache.data
  const act = adAccount()
  const token = userToken()
  if (!act || !token) return { ads: [], error: "Falta FACEBOOK_AD_ACCOUNT_ID o el token de Meta" }

  try {
    const fields = "ad_id,ad_name,campaign_name,spend,impressions,ctr,actions"
    const rows: any[] = []
    let url: string | null =
      `${GRAPH}/${act}/insights?level=ad&date_preset=last_90d&fields=${fields}&limit=200&access_token=${encodeURIComponent(token)}`
    for (let page = 0; url && page < 5; page++) {
      const j: any = await gj(url)
      rows.push(...(j.data || []))
      url = j.paging?.next || null
    }

    const ads: MetaAdResult[] = rows
      .map(r => {
        const spend = Number(r.spend) || 0
        const impressions = Number(r.impressions) || 0
        const leads = sumActions(r.actions, LEAD_TYPES)
        const views3s = sumActions(r.actions, ["video_view"])
        return {
          adId: String(r.ad_id),
          adName: String(r.ad_name || ""),
          campaign: String(r.campaign_name || ""),
          spend,
          impressions,
          ctr: Number(r.ctr) || 0,
          leads,
          cpl: leads > 0 ? spend / leads : null,
          hookRate: views3s > 0 && impressions > 0 ? (100 * views3s) / impressions : null,
          text: "",
        }
      })
      // Too little spend says nothing about an ad.
      .filter(a => a.spend >= 10 && a.impressions >= 1000)

    // Fetch the ad text in batches of 50.
    for (let i = 0; i < ads.length; i += 50) {
      const ids = ads.slice(i, i + 50).map(a => a.adId).join(",")
      try {
        const j = await gj(
          `${GRAPH}/?ids=${ids}&fields=creative{body,title,object_story_spec,asset_feed_spec}&access_token=${encodeURIComponent(token)}`
        )
        for (const a of ads.slice(i, i + 50)) a.text = creativeText(j[a.adId]?.creative)
      } catch (e) {
        console.error("[meta-ad-insights] creative:", (e as Error).message)
      }
    }

    const data = { ads }
    cache = { at: Date.now(), data }
    return data
  } catch (e) {
    const msg = (e as Error).message
    console.error("[meta-ad-insights]", msg)
    return { ads: [], error: msg }
  }
}

/** Best and worst ads by cost per lead (ads with no leads rank by click rate, below those with leads). */
export function rankAds(ads: MetaAdResult[]): { best: MetaAdResult[]; worst: MetaAdResult[] } {
  const withLeads = ads.filter(a => a.cpl != null).sort((a, b) => (a.cpl as number) - (b.cpl as number))
  const noLeads = ads.filter(a => a.cpl == null).sort((a, b) => b.ctr - a.ctr)
  const ordered = [...withLeads, ...noLeads]
  const best = ordered.slice(0, 6)
  // Worst: highest cost per lead, or spent the most without a single lead.
  const worstPool = [
    ...noLeads.filter(a => a.spend >= 30).sort((a, b) => b.spend - a.spend),
    ...withLeads.slice().reverse(),
  ].filter(a => !best.includes(a))
  return { best, worst: ordered.length > 9 ? worstPool.slice(0, 3) : [] }
}
