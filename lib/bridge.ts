// Dataset is configurable via env so it matches whatever the MLS approved
// (defaults to the MIAMI dataset). Token is always a Railway env var.
// We use the RESO Web API (OData) endpoint, which uses standard $filter/$orderby
// syntax and returns { value: [...] }.
const BRIDGE_DATASET = process.env.BRIDGE_DATASET_ID || "miamire"
const BRIDGE_ODATA_BASE = `https://api.bridgedataoutput.com/api/v2/OData/${BRIDGE_DATASET}`
// The RESO OData Media resource withholds photo URLs for MIAMI (MediaURL null),
// but the Bridge Web API /listings endpoint returns real CDN photo URLs inline.
const BRIDGE_WEBAPI_BASE = `https://api.bridgedataoutput.com/api/v2/${BRIDGE_DATASET}`

// Extract ordered, de-duplicated photo URLs from a Web API listing object.
function photosFromListing(l: any): string[] {
  if (!l) return []
  const media = l.Media || l.Photos || l.photos
  if (Array.isArray(media)) {
    const urls = media
      .map((m: any) => (typeof m === "string" ? m : m?.MediaURL || m?.MediaUrl || m?.Url || m?.url))
      .filter((u: any) => typeof u === "string" && /^https?:\/\//.test(u))
    if (urls.length) return Array.from(new Set(urls))
  }
  // Fallback: pull image URLs straight out of the JSON (order preserved)
  const matches = JSON.stringify(l).match(/https?:\/\/[^"'\\ ]+\.(?:jpe?g|png|webp)(?:\?[^"'\\ ]*)?/gi) || []
  return Array.from(new Set(matches))
}

interface BridgeListing {
  ListingKey: string
  ListingId: string
  UnparsedAddress: string
  City: string
  StateOrProvince: string
  PostalCode: string
  ListPrice: number
  OriginalListPrice?: number
  BedroomsTotal?: number
  BathroomsTotalDecimal?: number
  LivingArea?: number
  LotSizeAcres?: number
  YearBuilt?: number
  PropertyType?: string
  PropertySubType?: string
  StandardStatus: string
  PublicRemarks?: string
  Media?: Array<{ MediaURL: string }>
  InteriorFeatures?: string[]
  GarageSpaces?: number
  PoolPrivateYN?: boolean
  AssociationFee?: number
  TaxAnnualAmount?: number
  OnMarketDate?: string
  ExpirationDate?: string
  DaysOnMarket?: number
  ListAgentFullName?: string
  ListAgentDirectPhone?: string
  ListAgentEmail?: string
  ListOfficeName?: string
  Latitude?: number
  Longitude?: number
}

function mapPropertyType(type?: string, subtype?: string): string {
  const t = (subtype || type || "").toLowerCase()
  if (t.includes("condo") || t.includes("condominium")) return "CONDO"
  if (t.includes("townhouse") || t.includes("townhome")) return "TOWNHOUSE"
  if (t.includes("multi") || t.includes("duplex")) return "MULTI_FAMILY"
  return "SINGLE_FAMILY"
}

export async function fetchListings(params: {
  city?: string
  zipCode?: string
  minPrice?: number
  maxPrice?: number
  minBeds?: number
  propertyType?: string
  limit?: number
  offset?: number
}): Promise<BridgeListing[]> {
  const token = process.env.BRIDGE_SERVER_TOKEN
  if (!token) throw new Error("BRIDGE_SERVER_TOKEN not set")

  // OData $filter (single quotes in string literals are escaped by doubling)
  const esc = (s: string) => s.replace(/'/g, "''")
  // PropertyType eq 'Residential' excludes commercial, land, and rental-only listings
  const filters: string[] = [`StandardStatus eq 'Active'`, `PropertyType eq 'Residential'`]
  if (params.minPrice) filters.push(`ListPrice ge ${params.minPrice}`)
  if (params.maxPrice) filters.push(`ListPrice le ${params.maxPrice}`)
  if (params.minBeds) filters.push(`BedroomsTotal ge ${params.minBeds}`)
  if (params.city) filters.push(`City eq '${esc(params.city)}'`)
  if (params.zipCode) filters.push(`PostalCode eq '${esc(params.zipCode)}'`)

  const query = new URLSearchParams()
  query.set("access_token", token)
  query.set("$top", String(params.limit || 20))
  query.set("$skip", String(params.offset || 0))
  query.set("$filter", filters.join(" and "))
  query.set("$orderby", "ModificationTimestamp desc")
  query.set("$expand", "Media") // pull listing photos inline (RESO nav property)

  const url = `${BRIDGE_ODATA_BASE}/Property?${query.toString()}`
  const res = await fetch(url, { next: { revalidate: 300 } }) // cache 5 min

  if (!res.ok) {
    const err = await res.text()
    throw new Error(`Bridge API error ${res.status}: ${err}`)
  }

  const data = await res.json()
  return data.value || []
}

// Photos: $expand=Media on Property returns media metadata but WITHHOLDS the
// URLs (MediaURL comes back null). The real URLs live on the Media resource,
// queried directly by the listing's ListingKey (= Media.ResourceRecordKey).
export async function fetchListingMediaRaw(listingKey: string): Promise<any[]> {
  const token = process.env.BRIDGE_SERVER_TOKEN
  if (!token || !listingKey) return []

  const query = new URLSearchParams()
  query.set("access_token", token)
  query.set("$filter", `ResourceRecordKey eq '${listingKey.replace(/'/g, "''")}'`)
  query.set("$orderby", "Order")
  query.set("$top", "50")

  try {
    const res = await fetch(`${BRIDGE_ODATA_BASE}/Media?${query.toString()}`, { next: { revalidate: 300 } })
    if (!res.ok) return []
    const data = await res.json()
    return data.value || []
  } catch {
    return []
  }
}

// All photo URLs for a single listing (detail page) — via the Bridge Web API,
// which returns real CDN URLs (the OData Media resource returns null MediaURL).
export async function fetchListingMedia(listingKey: string): Promise<string[]> {
  const token = process.env.BRIDGE_SERVER_TOKEN
  if (!token || !listingKey) return []
  try {
    const res = await fetch(
      `${BRIDGE_WEBAPI_BASE}/listings/${encodeURIComponent(listingKey)}?access_token=${token}`,
      { next: { revalidate: 300 } }
    )
    if (!res.ok) return []
    const data = await res.json()
    const listing = Array.isArray(data.bundle) ? data.bundle[0] : data.bundle
    return photosFromListing(listing)
  } catch {
    return []
  }
}

// The unit as the MLS records it, or null. Kept apart from the address so a
// consumer (the site, Easy Rental) can print it where it needs to.
export function listingUnit(l: any): string | null {
  const unit = l?.UnitNumber == null ? "" : String(l.UnitNumber).trim()
  return unit || null
}

// True when an address string already names a unit ("# 2504", "Unit 12B", "Apt 3").
function namesUnit(address: string, unit: string): boolean {
  const re = new RegExp(`(?:#|\\b(?:unit|apt|apartment|suite|ste|ph)\\b\\.?)\\s*#?\\s*${unit.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i")
  return re.test(address)
}

// Build a display address, falling back to street components when UnparsedAddress
// is missing (some MLS records withhold it).
//
// A condo's UnparsedAddress names its unit only when the listing agent typed
// it there, and in a building of two hundred units the street address alone
// is not an address. So the unit is always written in when the MLS has it.
export function buildDisplayAddress(l: any): string {
  const unit = listingUnit(l)
  const unparsed = l?.UnparsedAddress ? String(l.UnparsedAddress).trim() : ""
  if (unparsed) {
    if (!unit || namesUnit(unparsed, unit)) return unparsed
    // Put the unit after the street, before any ", City, ST zip" that follows.
    const [street, ...rest] = unparsed.split(",")
    return [`${street.trim()} # ${unit}`, ...rest.map(s => s.trim())].join(", ")
  }
  const street = [l?.StreetNumber, l?.StreetDirPrefix, l?.StreetName, l?.StreetSuffix, l?.StreetDirSuffix]
    .filter(Boolean).join(" ").trim()
  const unitPart = unit ? ` # ${unit}` : ""
  const cityState = [l?.City, l?.StateOrProvince].filter(Boolean).join(", ")
  const parts = [street ? street + unitPart : "", cityState, l?.PostalCode].filter(s => s && String(s).trim())
  return parts.join(", ") || "Dirección disponible al contactar"
}

// IDX search — Active, for-sale Residential only (excludes rentals, commercial, land).
export async function searchIdxListings(params: {
  city?: string; cities?: string[]; zip?: string; zips?: string[]; minPrice?: number; maxPrice?: number
  minBeds?: number; maxBeds?: number; minBaths?: number; maxBaths?: number
  minGarage?: number; propertySubType?: string; propertySubTypes?: string[]; propertyTypes?: string[]; mode?: "sale" | "rent"
  minSqft?: number; maxSqft?: number; minYear?: number; maxYear?: number
  maxHoa?: number; maxDom?: number; pool?: boolean; waterfront?: boolean
  minStories?: number; maxStories?: number
  sort?: string; limit?: number; offset?: number; keyword?: string
  /** Leased/sold in the last N days (StandardStatus Closed) instead of active.
   *  Used for rent comps: what units actually leased for, not asking rents. */
  closedWithinDays?: number
}): Promise<any[]> {
  const token = process.env.BRIDGE_SERVER_TOKEN
  if (!token) throw new Error("BRIDGE_SERVER_TOKEN not set")
  const esc = (s: string) => s.replace(/'/g, "''")
  const titleCase = (s: string) => s.trim().toLowerCase().replace(/\b\w/g, c => c.toUpperCase())

  // "rent" → Residential Lease; "sale" (default) → Residential (for-sale).
  //
  // Sale searches may need more than one: duplexes, triplexes and fourplexes are
  // filed as "Residential Income" in RESO, so a query pinned to "Residential"
  // dropped every one of them before PropertySubType was even considered — the
  // MLS had them and CASAi returned nothing. Callers pass the types their
  // selection needs; the subtype filter still pins what comes back.
  const resoTypes = params.mode === "rent"
    ? ["Residential Lease"]
    : (params.propertyTypes && params.propertyTypes.length > 0 ? params.propertyTypes : ["Residential"])

  // InternetEntireListingDisplayYN gates IDX display: listings whose agent/seller
  // opted out must NOT be shown (compliance) — and those are exactly the ones whose
  // photo URLs come back null. Filtering to true fixes both.
  const closedSince = params.closedWithinDays
    ? new Date(Date.now() - params.closedWithinDays * 86400000).toISOString().slice(0, 10)
    : null
  const filters = [
    closedSince ? `StandardStatus eq 'Closed' and CloseDate ge ${closedSince}` : `StandardStatus eq 'Active'`,
    resoTypes.length === 1
      ? `PropertyType eq '${esc(resoTypes[0])}'`
      : `(${resoTypes.map(t => `PropertyType eq '${esc(t)}'`).join(" or ")})`,
    `InternetEntireListingDisplayYN eq true`,
  ]
  if (params.minPrice) filters.push(`ListPrice ge ${params.minPrice}`)
  if (params.maxPrice) filters.push(`ListPrice le ${params.maxPrice}`)
  if (params.minBeds) filters.push(`BedroomsTotal ge ${params.minBeds}`)
  if (params.maxBeds) filters.push(`BedroomsTotal le ${params.maxBeds}`)
  if (params.minBaths) filters.push(`BathroomsTotalDecimal ge ${params.minBaths}`)
  if (params.maxBaths) filters.push(`BathroomsTotalDecimal le ${params.maxBaths}`)
  if (params.minGarage) filters.push(`GarageSpaces ge ${params.minGarage}`)
  if (params.minSqft) filters.push(`LivingArea ge ${params.minSqft}`)
  if (params.maxSqft) filters.push(`LivingArea le ${params.maxSqft}`)
  if (params.minYear) filters.push(`YearBuilt ge ${params.minYear}`)
  if (params.maxYear) filters.push(`YearBuilt le ${params.maxYear}`)
  if (params.maxHoa) filters.push(`AssociationFee le ${params.maxHoa}`)
  if (params.maxDom) filters.push(`DaysOnMarket le ${params.maxDom}`)
  if (params.pool) filters.push(`PoolPrivateYN eq true`)
  if (params.waterfront) filters.push(`WaterfrontYN eq true`)
  // Location: any number of ZIPs and/or cities, OR'd together — a listing in
  // ANY of the given areas matches. (Previously zip AND city were ANDed and
  // only a single zip was supported, so "33032, 33034" returned nothing.)
  const allZips = [
    ...(params.zips || []),
    ...(params.zip ? [params.zip] : []),
  ].map(z => String(z).trim()).filter(z => /^\d{5}$/.test(z))
  // US state abbreviations and country/junk tokens that leak in from malformed
  // buyerLocation strings like "miami,FL, 33158, America,FL" — these are NOT
  // cities and would produce City eq 'Fl' (matches nothing), breaking search.
  const US_STATES = new Set(["al","ak","az","ar","ca","co","ct","de","fl","ga","hi","id","il","in","ia","ks","ky","la","me","md","ma","mi","mn","ms","mo","mt","ne","nv","nh","nj","nm","ny","nc","nd","oh","ok","or","pa","ri","sc","sd","tn","tx","ut","vt","va","wa","wv","wi","wy","dc"])
  const JUNK_LOC = new Set(["america","usa","us","united states","estados unidos","na","n/a","none"])
  const allCities = (params.cities && params.cities.length > 0
    ? params.cities
    : params.city ? [params.city] : []
  ).map(c => String(c).trim())
    .filter(Boolean)
    .filter(c => {
      const low = c.toLowerCase()
      if (US_STATES.has(low)) return false      // "FL" — a state, not a city
      if (JUNK_LOC.has(low)) return false        // "America", "USA"
      if (/^\d+$/.test(c)) return false          // stray numbers that aren't 5-digit zips
      return true
    })

  const locClauses = [
    ...allZips.map(z => `PostalCode eq '${esc(z)}'`),
    // MLS stores city Title-cased; OData eq is case-sensitive — normalize.
    ...allCities.map(c => `City eq '${esc(titleCase(c))}'`),
  ]
  if (locClauses.length === 1) filters.push(locClauses[0])
  else if (locClauses.length > 1) filters.push(`(${locClauses.join(" or ")})`)

  // Multi-type filter: OR across subtypes; falls back to single subtype
  if (params.propertySubTypes && params.propertySubTypes.length > 0) {
    if (params.propertySubTypes.length === 1) {
      filters.push(`PropertySubType eq '${esc(params.propertySubTypes[0])}'`)
    } else {
      const clauses = params.propertySubTypes.map(t => `PropertySubType eq '${esc(t)}'`).join(" or ")
      filters.push(`(${clauses})`)
    }
  } else if (params.propertySubType) {
    filters.push(`PropertySubType eq '${esc(params.propertySubType)}'`)
  }

  // Keyword search: MLS# gets an exact ListingId match; anything else searches address + remarks
  if (params.keyword) {
    const raw = params.keyword.trim()
    const kw = esc(raw)
    const kwLower = esc(raw.toLowerCase())
    // MLS# pattern: letter(s) followed by digits, e.g. A11234567
    if (/^[A-Za-z]\d{5,}$/.test(raw)) {
      filters.push(`ListingId eq '${kw}'`)
    } else {
      // When input looks like a full address (starts with a house number), strip
      // trailing city/state/zip before searching UnparsedAddress. The MLS only
      // stores the street portion (e.g. "11556 SW 234TH ST"), so searching for
      // "11556 sw 234th st homestead fl 33032" would never match.
      let streetSearch = raw
      if (/^\d+\s/.test(raw)) {
        const tokens = raw.split(/\s+/)
        let end = tokens.length
        if (/^\d{5}$/.test(tokens[end - 1])) end--           // strip trailing zip
        if (end > 0 && /^[A-Za-z]{2}$/.test(tokens[end - 1])) end-- // strip state abbrev
        // Keep max 4 tokens = house number + direction + street name + suffix
        streetSearch = tokens.slice(0, Math.min(end, 4)).join(" ")
      }
      const srchLower = esc(streetSearch.toLowerCase())
      // Case-insensitive search using tolower() — OData 4.0 standard
      filters.push(
        `(contains(tolower(UnparsedAddress),'${srchLower}')` +
        ` or contains(tolower(StreetName),'${srchLower}')` +
        ` or contains(tolower(City),'${kwLower}')` +
        ` or contains(tolower(PublicRemarks),'${kwLower}'))`
      )
    }
  }

  // Interior levels / stories (RESO StoriesTotal, integer). Kept in a separate
  // clause list so that, if this dataset doesn't expose StoriesTotal, we can
  // retry WITHOUT it instead of breaking the whole search.
  const storyClauses: string[] = []
  if (params.minStories) storyClauses.push(`StoriesTotal ge ${params.minStories}`)
  if (params.maxStories) storyClauses.push(`StoriesTotal le ${params.maxStories}`)

  const orderBy = closedSince ? "CloseDate desc"
    : params.sort === "price_asc" ? "ListPrice asc"
    : params.sort === "price_desc" ? "ListPrice desc"
    : "ModificationTimestamp desc"

  const execute = async (filterList: string[]) => {
    const query = new URLSearchParams()
    query.set("access_token", token)
    query.set("$top", String(params.limit || 24))
    query.set("$skip", String(params.offset || 0))
    query.set("$filter", filterList.join(" and "))
    query.set("$orderby", orderBy)
    query.set("$count", "true")

    const res = await fetch(`${BRIDGE_ODATA_BASE}/Property?${query.toString()}`, { next: { revalidate: 300 } })
    if (!res.ok) {
      const err = await res.text()
      throw new Error(`Bridge search error ${res.status}: ${err}`)
    }
    const data = await res.json()
    const listings = data.value || []
    ;(listings as any).__total = data["@odata.count"] ?? listings.length
    return listings
  }

  if (storyClauses.length) {
    try {
      return await execute([...filters, ...storyClauses])
    } catch (e: any) {
      // Degrade gracefully — the dataset may not carry StoriesTotal. Log it so
      // we can switch to the RESO `Levels` enum if that's the case.
      console.warn(`[bridge] StoriesTotal filter failed, retrying without it: ${e?.message || e}`)
      return await execute(filters)
    }
  }
  return await execute(filters)
}

// Total count of matching listings (for numbered pagination).
export function idxTotalFromResult(listings: any[]): number {
  return (listings as any).__total ?? listings.length
}

// Area market stats from the whole MLS (not just our listings) — for the homepage
// Market Snapshot. $count gives the true active total; averages from a sample.
export async function fetchAreaStats(city = "Miami"): Promise<{ activeListings: number; avgPrice: number | null; avgDaysOnMarket: number | null }> {
  const token = process.env.BRIDGE_SERVER_TOKEN
  if (!token) return { activeListings: 0, avgPrice: null, avgDaysOnMarket: null }
  const titleCity = city.trim().toLowerCase().replace(/\b\w/g, c => c.toUpperCase())
  const q = new URLSearchParams()
  q.set("access_token", token)
  q.set("$filter", [
    `StandardStatus eq 'Active'`,
    `PropertyType eq 'Residential'`,
    `InternetEntireListingDisplayYN eq true`,
    `City eq '${titleCity.replace(/'/g, "''")}'`,
  ].join(" and "))
  q.set("$select", "ListPrice,DaysOnMarket")
  q.set("$top", "200")
  q.set("$count", "true")
  try {
    const res = await fetch(`${BRIDGE_ODATA_BASE}/Property?${q.toString()}`, { next: { revalidate: 3600 } })
    if (!res.ok) return { activeListings: 0, avgPrice: null, avgDaysOnMarket: null }
    const data = await res.json()
    const rows: any[] = data.value || []
    const count = data["@odata.count"] ?? rows.length
    const avg = (arr: number[]) => (arr.length ? Math.round(arr.reduce((s, x) => s + x, 0) / arr.length) : null)
    const prices = rows.map(r => r.ListPrice).filter((x: any) => typeof x === "number" && x > 0)
    const doms = rows.map(r => r.DaysOnMarket).filter((x: any) => typeof x === "number" && x >= 0)
    return { activeListings: count, avgPrice: avg(prices), avgDaysOnMarket: avg(doms) }
  } catch {
    return { activeListings: 0, avgPrice: null, avgDaysOnMarket: null }
  }
}

// Single listing by ListingKey (detail page).
export async function fetchListingByKey(listingKey: string): Promise<any | null> {
  const token = process.env.BRIDGE_SERVER_TOKEN
  if (!token || !listingKey) return null
  const query = new URLSearchParams()
  query.set("access_token", token)
  query.set("$filter", `ListingKey eq '${listingKey.replace(/'/g, "''")}'`)
  query.set("$top", "1")
  try {
    const res = await fetch(`${BRIDGE_ODATA_BASE}/Property?${query.toString()}`, { next: { revalidate: 300 } })
    if (!res.ok) return null
    const data = await res.json()
    return (data.value && data.value[0]) || null
  } catch {
    return null
  }
}

// First photo per listing for search thumbnails. ONE batched Web API /listings
// query for all keys (photos are returned inline with real CDN URLs).
export async function fetchPrimaryPhotos(listingKeys: string[]): Promise<Record<string, string>> {
  const token = process.env.BRIDGE_SERVER_TOKEN
  if (!token || listingKeys.length === 0) return {}
  const query = new URLSearchParams()
  query.set("access_token", token)
  query.set("ListingKey.in", listingKeys.join(","))
  query.set("limit", String(listingKeys.length))
  try {
    const res = await fetch(`${BRIDGE_WEBAPI_BASE}/listings?${query.toString()}`, { next: { revalidate: 300 } })
    if (!res.ok) return {}
    const data = await res.json()
    const bundle: any[] = Array.isArray(data.bundle) ? data.bundle : []
    const map: Record<string, string> = {}
    for (const l of bundle) {
      const photos = photosFromListing(l)
      if (l.ListingKey && photos[0]) map[l.ListingKey] = photos[0]
    }
    return map
  } catch {
    return {}
  }
}

export function bridgeToProperty(l: BridgeListing) {
  return {
    mlsId: l.ListingKey || l.ListingId,
    address: l.UnparsedAddress || "",
    city: l.City || "Miami",
    state: l.StateOrProvince || "FL",
    zip: l.PostalCode || "",
    price: l.ListPrice || 0,
    originalPrice: l.OriginalListPrice || undefined,
    bedrooms: l.BedroomsTotal || undefined,
    bathrooms: l.BathroomsTotalDecimal || undefined,
    sqft: l.LivingArea ? Math.round(l.LivingArea) : undefined,
    lotSize: l.LotSizeAcres || undefined,
    yearBuilt: l.YearBuilt || undefined,
    propertyType: mapPropertyType(l.PropertyType, l.PropertySubType),
    status: "ACTIVE",
    description: l.PublicRemarks || undefined,
    images: l.Media?.length ? JSON.stringify(l.Media.slice(0, 20).map(m => m.MediaURL)) : undefined,
    garage: l.GarageSpaces ? Math.round(l.GarageSpaces) : undefined,
    pool: !!l.PoolPrivateYN,
    hoa: l.AssociationFee || undefined,
    taxes: l.TaxAnnualAmount || undefined,
    listingDate: l.OnMarketDate ? new Date(l.OnMarketDate) : undefined,
    daysOnMarket: l.DaysOnMarket || undefined,
    agentName: l.ListAgentFullName || undefined,
    agentPhone: l.ListAgentDirectPhone || undefined,
    agentEmail: l.ListAgentEmail || undefined,
    office: l.ListOfficeName || undefined,
    latitude: l.Latitude || undefined,
    longitude: l.Longitude || undefined,
  }
}

// ── Price drops ──────────────────────────────────────────────────────────────

async function odataProperty(filters: string[], orderBy: string, top: number): Promise<any[]> {
  const token = process.env.BRIDGE_SERVER_TOKEN
  if (!token) throw new Error("BRIDGE_SERVER_TOKEN not set")
  const query = new URLSearchParams()
  query.set("access_token", token)
  query.set("$top", String(top))
  query.set("$filter", filters.join(" and "))
  query.set("$orderby", orderBy)
  const res = await fetch(`${BRIDGE_ODATA_BASE}/Property?${query.toString()}`, { next: { revalidate: 900 } })
  if (!res.ok) throw new Error(`Bridge ${res.status}: ${(await res.text()).slice(0, 200)}`)
  const data = await res.json()
  return data.value || []
}

/**
 * Active for-sale homes whose price is below the original list price, newest
 * price change first. Not every MLS dataset supports comparing two fields or
 * sorting by PriceChangeTimestamp, so this degrades: field comparison + price
 * change sort → field comparison + modification sort → plain query filtered
 * here. Whatever the server can do, the result is the same shape.
 */
export async function searchReducedListings(p: {
  cities?: string[]; minPrice?: number; maxPrice?: number; minBeds?: number; limit?: number
}): Promise<any[]> {
  const esc = (s: string) => s.replace(/'/g, "''")
  const titleCase = (s: string) => s.trim().toLowerCase().replace(/\b\w/g, c => c.toUpperCase())
  const limit = p.limit || 24
  const base = [
    `StandardStatus eq 'Active'`,
    `PropertyType eq 'Residential'`,
    `InternetEntireListingDisplayYN eq true`,
  ]
  if (p.minPrice) base.push(`ListPrice ge ${Math.round(p.minPrice)}`)
  if (p.maxPrice) base.push(`ListPrice le ${Math.round(p.maxPrice)}`)
  if (p.minBeds) base.push(`BedroomsTotal ge ${Math.round(p.minBeds)}`)
  const cities = (p.cities || []).map(c => c.trim()).filter(Boolean)
  if (cities.length === 1) base.push(`City eq '${esc(titleCase(cities[0]))}'`)
  else if (cities.length > 1) base.push(`(${cities.map(c => `City eq '${esc(titleCase(c))}'`).join(" or ")})`)

  const reduced = (l: any) => l.OriginalListPrice && l.ListPrice && l.ListPrice < l.OriginalListPrice
  const attempts: [string[], string, number][] = [
    [[...base, "ListPrice lt OriginalListPrice"], "PriceChangeTimestamp desc", limit],
    [[...base, "ListPrice lt OriginalListPrice"], "ModificationTimestamp desc", limit],
    [base, "ModificationTimestamp desc", Math.min(200, limit * 6)],
  ]
  let lastErr: unknown = null
  for (const [f, o, top] of attempts) {
    try {
      const rows = await odataProperty(f, o, top)
      return rows.filter(reduced).slice(0, limit)
    } catch (e) {
      lastErr = e
      console.warn(`[bridge] reduced listings: "${o}" not supported, trying next: ${(e as Error)?.message || e}`)
    }
  }
  throw lastErr
}

/** Current price/status for specific listings (saved homes), 20 keys per call. */
export async function fetchListingsByKeys(keys: string[]): Promise<Record<string, any>> {
  const out: Record<string, any> = {}
  const uniq = Array.from(new Set(keys.filter(Boolean)))
  for (let i = 0; i < uniq.length; i += 20) {
    const chunk = uniq.slice(i, i + 20)
    const filter = `(${chunk.map(k => `ListingKey eq '${k.replace(/'/g, "''")}'`).join(" or ")})`
    try {
      const rows = await odataProperty([filter], "ModificationTimestamp desc", chunk.length)
      for (const r of rows) out[r.ListingKey] = r
    } catch (e) {
      console.warn("[bridge] fetchListingsByKeys chunk failed:", (e as Error)?.message || e)
    }
  }
  return out
}
