/**
 * What buyers actually type into Google, with monthly volume and the month-by-month
 * pattern, so ad copy can use the words people search for and lean on the phrases
 * that are rising right now.
 *
 * Source: Google Ads Keyword Planner, pulled Dec 2026 (searches per month, Dec 2025 – Nov 2026).
 * These are Google's own rounded ESTIMATES, not exact counts. The CRM has no Google Ads API
 * connection of its own, so this is a snapshot: refresh it a few times a year.
 *
 * Phrases with "baratas"/"económicas" are left out on purpose: they are big searches, but an ad
 * can't promise "cheap" unless the listing really is, and Meta flags it.
 */

export const KEYWORD_SOURCE = "Google Keyword Planner, dic. 2026, estimaciones"

/** Where the searches come from. */
export type KeywordMarket = "es-us" | "es-co" | "en-us"

export type BuyerKeyword = {
  phrase: string
  market: KeywordMarket
  /** Average searches per month (Google's estimate). */
  volume: number
  /** Searches per calendar month, January first. */
  monthly: [number, number, number, number, number, number, number, number, number, number, number, number]
}

// prettier-ignore
export const BUYER_KEYWORDS: BuyerKeyword[] = [
  // Spanish speakers searching from the US
  { market: "es-us", phrase: "condos en miami", volume: 4400, monthly: [6600, 5400, 5400, 5400, 5400, 4400, 4400, 3600, 4400, 4400, 4400, 4400] },
  { market: "es-us", phrase: "casas en venta miami", volume: 1600, monthly: [1900, 1600, 1900, 1900, 1900, 1600, 1900, 1600, 1600, 1300, 1300, 1300] },
  { market: "es-us", phrase: "casas en venta en orlando", volume: 1000, monthly: [880, 720, 880, 1000, 1000, 880, 1000, 1000, 1300, 880, 880, 880] },
  { market: "es-us", phrase: "casas en venta en orlando florida", volume: 720, monthly: [880, 720, 720, 880, 720, 720, 720, 590, 480, 480, 480, 720] },
  { market: "es-us", phrase: "casas en orlando", volume: 590, monthly: [720, 720, 590, 590, 590, 590, 720, 480, 480, 390, 390, 590] },
  { market: "es-us", phrase: "venta de casas en orlando florida", volume: 590, monthly: [590, 590, 720, 590, 590, 590, 590, 590, 480, 390, 390, 480] },
  { market: "es-us", phrase: "apartamentos en venta en miami", volume: 480, monthly: [590, 480, 480, 590, 590, 390, 390, 390, 320, 260, 320, 390] },
  { market: "es-us", phrase: "ventas de casas en miami", volume: 480, monthly: [590, 480, 480, 590, 590, 480, 480, 390, 390, 480, 480, 590] },
  { market: "es-us", phrase: "casas en venta miami florida", volume: 480, monthly: [590, 590, 590, 480, 390, 390, 480, 390, 320, 390, 320, 480] },
  { market: "es-us", phrase: "casas en venta en florida", volume: 390, monthly: [480, 390, 390, 390, 480, 390, 390, 390, 320, 320, 320, 320] },
  { market: "es-us", phrase: "apartamentos en venta miami", volume: 320, monthly: [390, 390, 390, 390, 390, 320, 260, 320, 260, 260, 320, 320] },
  { market: "es-us", phrase: "casas en venta kissimmee", volume: 320, monthly: [480, 320, 390, 320, 390, 390, 390, 320, 260, 210, 210, 390] },
  { market: "es-us", phrase: "apartamentos en venta en orlando florida", volume: 140, monthly: [170, 110, 140, 140, 110, 110, 590, 210, 50, 70, 50, 110] },
  { market: "es-us", phrase: "comprar casa en miami", volume: 110, monthly: [110, 90, 110, 210, 170, 70, 90, 110, 140, 170, 90, 90] },

  // Searching from Colombia
  { market: "es-co", phrase: "casas en estados unidos", volume: 480, monthly: [590, 390, 590, 480, 480, 390, 590, 480, 480, 390, 390, 480] },
  { market: "es-co", phrase: "apartamentos en venta en miami", volume: 170, monthly: [210, 170, 170, 210, 210, 210, 210, 170, 170, 140, 170, 140] },
  { market: "es-co", phrase: "casas en venta en estados unidos", volume: 90, monthly: [110, 70, 90, 90, 110, 70, 90, 90, 70, 70, 70, 70] },
  { market: "es-co", phrase: "casas en orlando", volume: 90, monthly: [140, 140, 90, 110, 110, 90, 70, 90, 90, 70, 90, 50] },
  { market: "es-co", phrase: "casas en venta en orlando florida", volume: 50, monthly: [70, 40, 40, 50, 50, 40, 90, 50, 40, 40, 40, 40] },
  { market: "es-co", phrase: "apartamentos en venta miami", volume: 40, monthly: [40, 50, 40, 40, 50, 30, 40, 30, 70, 30, 20, 30] },
  { market: "es-co", phrase: "invertir en estados unidos", volume: 20, monthly: [30, 20, 20, 30, 10, 10, 20, 20, 10, 10, 10, 20] },
  { market: "es-co", phrase: "comprar apartamento en miami", volume: 20, monthly: [20, 20, 20, 20, 20, 20, 20, 10, 10, 20, 10, 10] },

  // English, US
  { market: "en-us", phrase: "miami condo investment", volume: 2900, monthly: [3600, 2900, 3600, 3600, 3600, 2900, 2900, 2900, 2900, 2400, 2400, 2900] },
  { market: "en-us", phrase: "preconstruction miami", volume: 140, monthly: [170, 170, 210, 210, 140, 90, 90, 90, 90, 110, 90, 170] },
  { market: "en-us", phrase: "orlando investment property", volume: 140, monthly: [170, 110, 260, 210, 260, 110, 90, 90, 110, 70, 90, 140] },
  { market: "en-us", phrase: "real estate investors orlando", volume: 140, monthly: [170, 140, 260, 140, 140, 210, 140, 70, 90, 90, 90, 110] },
  { market: "en-us", phrase: "miami pre construction condos", volume: 110, monthly: [140, 110, 140, 110, 110, 90, 90, 110, 50, 70, 110, 70] },
  { market: "en-us", phrase: "new construction condos miami", volume: 90, monthly: [110, 90, 90, 90, 90, 50, 70, 50, 90, 110, 70, 70] },
  { market: "en-us", phrase: "brickell new construction", volume: 90, monthly: [110, 110, 90, 90, 70, 70, 90, 70, 50, 70, 50, 110] },
  { market: "en-us", phrase: "new buildings in brickell", volume: 90, monthly: [90, 110, 110, 110, 90, 90, 90, 70, 50, 50, 90, 70] },
  { market: "en-us", phrase: "orlando investment properties for sale", volume: 70, monthly: [70, 50, 140, 90, 90, 50, 50, 40, 50, 30, 40, 50] },
  { market: "en-us", phrase: "miami condo investments brickell", volume: 30, monthly: [30, 40, 20, 30, 40, 30, 30, 50, 20, 20, 20, 20] },
]

const MONTHS_ES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"]

export type KeywordTrend = {
  phrase: string
  market: KeywordMarket
  volume: number
  /** Searches this month and next vs the yearly average (1.0 = normal). */
  season: number
  label: "subiendo" | "normal" | "bajando"
  peakMonth: string
}

/** Seasonal read for one keyword, based on the calendar month of `now`. */
export function keywordTrend(k: BuyerKeyword, now = new Date()): KeywordTrend {
  const avg = k.monthly.reduce((a, b) => a + b, 0) / 12 || 1
  const m = now.getMonth()
  const season = Math.max(k.monthly[m], k.monthly[(m + 1) % 12]) / avg
  const peak = k.monthly.indexOf(Math.max(...k.monthly))
  return {
    phrase: k.phrase,
    market: k.market,
    volume: k.volume,
    season: Math.round(season * 100) / 100,
    label: season >= 1.15 ? "subiendo" : season <= 0.85 ? "bajando" : "normal",
    peakMonth: MONTHS_ES[peak],
  }
}

/** Which search markets fit an ad audience (see AD_AUDIENCES in lib/ad-variations.ts). */
export function marketsFor(audience: string, language: "es" | "en"): KeywordMarket[] {
  if (language === "en" || audience === "english") return ["en-us"]
  if (audience === "colombia") return ["es-co", "es-us"]
  if (audience === "international") return ["es-co", "es-us"]
  return ["es-us"]
}

/** The phrases to feed the ad writer: biggest first, rising ones pulled up. */
export function keywordsFor(audience: string, language: "es" | "en", now = new Date(), max = 10): KeywordTrend[] {
  const markets = marketsFor(audience, language)
  const seen = new Set<string>()
  return BUYER_KEYWORDS
    .filter(k => markets.includes(k.market))
    .map(k => keywordTrend(k, now))
    // Primary market first, then by volume weighted by season.
    .sort((a, b) => (markets.indexOf(a.market) - markets.indexOf(b.market)) || (b.volume * b.season - a.volume * a.season))
    .filter(t => (seen.has(t.phrase) ? false : (seen.add(t.phrase), true)))
    .slice(0, max)
}

const MARKET_LABEL: Record<KeywordMarket, string> = {
  "es-us": "desde EE. UU., en español",
  "es-co": "desde Colombia",
  "en-us": "desde EE. UU., en inglés",
}

/** Prompt block for the ad writer. */
export function keywordBlock(list: KeywordTrend[]): string {
  if (!list.length) return ""
  const lines = list.map(t => {
    const trend = t.label === "subiendo" ? `SUBIENDO ahora (${Math.round((t.season - 1) * 100)}% sobre su promedio)` : t.label === "bajando" ? "temporada baja ahora" : "estable"
    return `- "${t.phrase}" — ${t.volume.toLocaleString("en-US")} búsquedas/mes ${MARKET_LABEL[t.market]}; ${trend}; pico en ${t.peakMonth}`
  })
  return `LO QUE LA GENTE BUSCA EN GOOGLE (${KEYWORD_SOURCE}):\n${lines.join("\n")}`
}
