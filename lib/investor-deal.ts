import { prisma } from "@/lib/prisma"
import { searchIdxListings, fetchPrimaryPhotos, buildDisplayAddress } from "@/lib/bridge"
import { PROJECTS } from "@/lib/projects"
import { monthlyPayment, band, type Band } from "@/lib/investment-analysis"

/**
 * Investor deal of the week, built the way an investor advisor would:
 *
 *  1. Only searches the South Florida areas where the numbers have a chance
 *     (research: Florida Realtors / Miami Realtors rent and price data):
 *       - "cashflow" zones: lower entry prices, rent demand that keeps up.
 *       - "balanced" zones: steadier, newer homes, more appreciation, less flow.
 *     Coastal Miami condos are an appreciation play, so they are covered by
 *     Catherine's new-construction projects instead (the third pick).
 *  2. Protection filters: no condos built before 2000 (Florida's post-Surfside
 *     milestone/SIRS rules are bringing large special assessments on older
 *     buildings), no homes where the HOA eats more than 20% of the rent, at
 *     least 5 rental comps, insurance estimated by type and age.
 *  3. Shows what an investor actually decides on: cap rate, cash-purchase
 *     return, and cash flow with 25% and with 35% down (typical for foreign
 *     buyers).
 *  4. Catherine approves the week before anything is sent (status PENDING →
 *     APPROVED → SENT). The public page only shows approved weeks.
 *
 * Areas are described by their economics only (prices, rents, jobs), never by
 * who lives there, schools or "safety" — fair housing.
 * Every number is an estimate; the rate is illustrative, not a market rate.
 */

export const DEAL_ASSUMPTIONS = {
  downPct: 0.25,
  foreignDownPct: 0.35,
  ratePct: Number(process.env.INVESTOR_DEAL_RATE_PCT) || 7, // illustrative investment-loan rate
  years: 30,
  closingPct: 0.03,
  vacancyPct: 0.05,
  managementPct: 0.08,
  maintenancePct: 0.05,
  taxPct: 0.018, // property tax after purchase (no homestead), % of price per year
  insuranceCondoMonthly: 100,
  insuranceTownhouseMonthly: 225,
  insuranceHouseNewMonthly: 225, // built 2010+
  insuranceHouseMidMonthly: 275, // built 2000-2009
  insuranceHouseOldMonthly: 350, // older (roof, wiring, wind mitigation)
  minPrice: 150000,
  maxPrice: 650000,
  maxHoaShare: 0.2,
  minCondoYear: 2000,
  minComps: 5,
  compSqftBand: 0.25, // rent comps within ±25% of the home's size
  leasedWithinDays: 180, // leased rentals from the last 6 months
  askingDiscount: 0.05, // when only asking rents exist: rentals lease below asking
  minBalancedCap: 4.5,
}

export type Strategy = "cashflow" | "balanced"

export type Zone = { city: string; aliases?: string[]; strategy: Strategy; why: string }

export const ZONES: Zone[] = [
  { city: "Homestead", strategy: "cashflow", why: "Los precios de compra más bajos de Miami-Dade y demanda de alquiler sostenida por el empleo del sur del condado (agricultura, la base aérea, logística). Las casas más nuevas al este de la US-1 se rentan rápido." },
  { city: "Florida City", strategy: "cashflow", why: "Una de las entradas más asequibles del condado y una de las zonas donde más han subido las rentas en los reportes de Miami Realtors. Precio bajo + renta firme = flujo." },
  { city: "Deerfield Beach", strategy: "cashflow", why: "Entre Boca Raton y Fort Lauderdale, con precios más bajos que ambas y empleo en las dos. Demanda de alquiler todo el año." },
  { city: "Pompano Beach", strategy: "cashflow", why: "Ciudad en plena reurbanización (centro y frente al mar) con precios de compra todavía moderados para Broward y renta sostenida por el empleo del condado." },
  { city: "Lake Worth Beach", aliases: ["Lake Worth"], strategy: "cashflow", why: "Una de las entradas más asequibles del condado Palm Beach, el condado que ha liderado el crecimiento de rentas del Sur de la Florida." },
  { city: "West Palm Beach", strategy: "cashflow", why: "El centro de empleo de Palm Beach: empresas financieras y de servicios que se han mudado del noreste han subido la demanda de alquiler." },
  { city: "Miramar", strategy: "balanced", why: "Casas más nuevas y comunidades planificadas en el suroeste de Broward, con sedes corporativas cerca. Más valorización y menos mantenimiento que flujo inmediato." },
  { city: "Pembroke Pines", strategy: "balanced", why: "Mercado grande y estable de Broward, con casas de los 90 en adelante y demanda familiar constante. Se vende y se renta con facilidad." },
  { city: "Cutler Bay", strategy: "balanced", why: "Entre Kendall y Homestead, con casas más nuevas que el promedio de Miami-Dade y demanda de alquiler estable." },
  { city: "Fort Lauderdale", strategy: "balanced", why: "Mercado de empleo, puerto y turismo. Precios más altos: mejor potencial de valorización que de flujo." },
]

export type DealRow = {
  key: string
  address: string
  city: string
  strategy: Strategy
  subType: string
  isCondo: boolean
  beds: number
  baths: number | null
  sqft: number | null
  yearBuilt: number | null
  price: number
  hoa: number
  rent: number
  rentComps: number
  rentLow: number
  rentHigh: number
  /** "leased": rentals that actually leased; "asking": active asking rents, discounted. */
  rentSource?: "leased" | "asking"
  /** The rentals behind the estimate (closest in size first), for Catherine's review. */
  rentCompList?: RentComp[]
  taxMonthly: number
  insMonthly: number
  noiAnnual: number
  capRate: number
  cashReturn: number
  piMonthly: number
  cashFlow: number
  cashNeeded: number
  cashFlow35: number
  cashNeeded35: number
  coc: number
  grossYield: number
  capBand: Band
  cocBand: Band
  photo?: string
  office?: string
  dom?: number | null
}

export type RentComp = { address: string; rent: number; beds: number; baths: number | null; sqft: number | null; kind: Kind; date?: string }
export type Kind = "condo" | "townhouse" | "house"

export type ProjectPick = { name: string; place: string; href: string; img: string; alt: string; summary: string; highlight: string }

export type WeeklyDeal = {
  weekKey: string
  generatedAt: string
  assumptions: typeof DEAL_ASSUMPTIONS
  /** Ranked candidates per strategy; the first one is this week's pick (swappable). */
  cashflow: DealRow[]
  balanced: DealRow[]
  project: ProjectPick | null
  /** Legacy/flat list for the page: every candidate, best cap rate first. */
  deals: DealRow[]
  /** The system's original ranking per slot (listing keys), so the options
   *  always show in the same order and Catherine can go back to any of them. */
  rank?: Partial<Record<Strategy, string[]>>
  /** Homes Catherine took out; she can put any of them back. */
  removed?: Partial<Record<Strategy, DealRow[]>>
}

export type WeeklyState = WeeklyDeal & { status: string; note: string | null; approvedAt: string | null; sentAt: string | null }

export const zoneFor = (city: string) => ZONES.find(z => z.city === city || z.aliases?.includes(city))

/** Monday (UTC) of the week containing `d`, as YYYY-MM-DD. */
export function weekKeyFor(d = new Date()): string {
  const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()))
  const dow = (x.getUTCDay() + 6) % 7 // Monday = 0
  x.setUTCDate(x.getUTCDate() - dow)
  return x.toISOString().slice(0, 10)
}

// Listings an ordinary buy-and-rent investor can't use, or where rent comps
// don't apply (needs a rebuild, age-restricted, rentals forbidden, auction).
const EXCLUDE = /no (rent|leas)|rentals? (are )?not (allowed|permitted)|cannot be (rented|leased)|can'?t (rent|lease)|55\s*\+|over 55|age[- ]restricted|auction|tear[- ]?down|fixer|cash only|land value|lot value|needs? (tlc|work|repairs)|handyman|investor special|special assessment/i
const CONDO = /condo|apartment|co-?op/i
const TOWNHOUSE = /town|villa/i
const kindOf = (subType: string): Kind => CONDO.test(subType) ? "condo" : TOWNHOUSE.test(subType) ? "townhouse" : "house"
// Furnished, seasonal or all-inclusive rentals ask more than an unfurnished
// yearly lease, which is what an investor's tenant pays.
const PREMIUM_LEASE = /(?<!un)furnished|seasonal|short[- ]term|vacation|month[- ]to[- ]month|utilities included|all[- ]inclusive/i

function hoaMonthly(l: any): number {
  const fee = Number(l.AssociationFee) || 0
  if (!fee) return 0
  const f = String(l.AssociationFeeFrequency || "Monthly").toLowerCase()
  if (f.startsWith("quarter")) return fee / 3
  if (f.startsWith("semi")) return fee / 6
  if (f.startsWith("annual") || f.startsWith("year")) return fee / 12
  return fee
}

function insuranceFor(isCondo: boolean, subType: string, year: number | null): number {
  const A = DEAL_ASSUMPTIONS
  if (isCondo) return A.insuranceCondoMonthly
  if (TOWNHOUSE.test(subType)) return A.insuranceTownhouseMonthly
  if (year && year >= 2010) return A.insuranceHouseNewMonthly
  if (year && year >= 2000) return A.insuranceHouseMidMonthly
  return A.insuranceHouseOldMonthly
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b)
  const m = Math.floor(s.length / 2)
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}
const round1 = (n: number) => Math.round(n * 10) / 10

export function scoreListing(l: any, rents: { rent: number; comps: number; low: number; high: number; list?: RentComp[] }, strategy: Strategy, source?: "leased" | "asking"): DealRow {
  const A = DEAL_ASSUMPTIONS
  const price = Number(l.ListPrice)
  const subType = String(l.PropertySubType || "")
  const isCondo = CONDO.test(subType)
  const yearBuilt = Number(l.YearBuilt) || null
  const hoa = Math.round(hoaMonthly(l))
  const taxMonthly = Math.round((price * A.taxPct) / 12)
  const insMonthly = insuranceFor(isCondo, subType, yearBuilt)
  const opRent = rents.rent * (1 - A.vacancyPct - A.managementPct - A.maintenancePct)
  const noiMonthly = opRent - hoa - taxMonthly - insMonthly
  const noiAnnual = Math.round(noiMonthly * 12)
  const piMonthly = Math.round(monthlyPayment(price * (1 - A.downPct), A.ratePct, A.years))
  const pi35 = Math.round(monthlyPayment(price * (1 - A.foreignDownPct), A.ratePct, A.years))
  const cashFlow = Math.round(noiMonthly - piMonthly)
  const cashFlow35 = Math.round(noiMonthly - pi35)
  const cashNeeded = Math.round(price * (A.downPct + A.closingPct))
  const cashNeeded35 = Math.round(price * (A.foreignDownPct + A.closingPct))
  const capRate = round1((noiAnnual / price) * 100)
  const coc = round1(((cashFlow * 12) / cashNeeded) * 100)
  return {
    key: l.ListingKey,
    address: buildDisplayAddress(l),
    city: l.City,
    strategy,
    subType,
    isCondo,
    beds: Number(l.BedroomsTotal) || 0,
    baths: l.BathroomsTotalDecimal ?? null,
    sqft: l.LivingArea ? Math.round(l.LivingArea) : null,
    yearBuilt,
    price,
    hoa,
    rent: Math.round(rents.rent),
    rentComps: rents.comps,
    rentLow: Math.round(rents.low),
    rentHigh: Math.round(rents.high),
    rentSource: source,
    rentCompList: rents.list,
    taxMonthly,
    insMonthly,
    noiAnnual,
    capRate,
    cashReturn: round1((noiAnnual / (price * (1 + A.closingPct))) * 100),
    piMonthly,
    cashFlow,
    cashNeeded,
    cashFlow35,
    cashNeeded35,
    coc,
    grossYield: round1(((rents.rent * 12) / price) * 100),
    capBand: band("capRate", capRate),
    cocBand: band("cashOnCash", coc),
    office: l.ListOfficeName || undefined,
    dom: l.DaysOnMarket ?? null,
  }
}

type Lease = { rent: number; beds: number; baths: number | null; sqft: number | null; kind: Kind; address: string; date?: string }

/** Clean MLS lease rows: plausible monthly rent, no furnished/seasonal rentals. */
export function toLeases(rows: any[], leased: boolean): Lease[] {
  const out: Lease[] = []
  for (const r of rows) {
    const rent = Number((leased && r.ClosePrice) || r.ListPrice)
    const beds = Number(r.BedroomsTotal)
    if (!(rent >= 800 && rent <= 12000) || !beds) continue
    if (PREMIUM_LEASE.test(`${r.Furnished || ""} ${r.LeaseTerm || ""} ${r.PublicRemarks || ""}`)) continue
    out.push({
      rent, beds,
      baths: Number(r.BathroomsTotalDecimal) || null,
      sqft: Number(r.LivingArea) || null,
      kind: kindOf(String(r.PropertySubType || "")),
      address: buildDisplayAddress(r) || String(r.UnparsedAddress || ""),
      date: leased && r.CloseDate ? String(r.CloseDate).slice(0, 10) : undefined,
    })
  }
  return out
}

/**
 * Rent estimate for one home, from rentals of the SAME kind (condo, townhouse
 * or house — a townhouse is never priced off houses) and, when sizes are known,
 * within ±25% of its square footage. Tries, in order:
 *   1. same kind + same bedrooms + similar size
 *   2. same kind + same bedrooms (any size)
 *   3. same kind + bedrooms ±1 + similar size
 * With sizes, the estimate is the median rent per sq ft × the home's size,
 * kept inside the comps' range; otherwise the median rent. Top/bottom 10% dropped.
 */
export function estimateRent(leases: Lease[], home: { beds: number; kind: Kind; sqft: number | null }, discount = 0) {
  const A = DEAL_ASSUMPTIONS
  const kind = leases.filter(l => l.kind === home.kind)
  const near = (l: Lease) => !home.sqft || (!!l.sqft && Math.abs(l.sqft - home.sqft) <= home.sqft * A.compSqftBand)
  const tries = [
    kind.filter(l => l.beds === home.beds && near(l)),
    kind.filter(l => l.beds === home.beds),
    home.sqft ? kind.filter(l => Math.abs(l.beds - home.beds) <= 1 && near(l)) : [],
  ]
  const pool = tries.find(t => t.length >= A.minComps)
  if (!pool) return null
  const trim = <T,>(xs: T[], v: (x: T) => number) => {
    const s = [...xs].sort((a, b) => v(a) - v(b))
    const cut = Math.floor(s.length / 10)
    return s.slice(cut, s.length - cut || undefined)
  }
  const core = trim(pool, l => l.rent)
  const low = core[0].rent, high = core[core.length - 1].rent
  let rent = median(core.map(l => l.rent))
  const sized = pool.filter(l => l.sqft)
  if (home.sqft && sized.length >= A.minComps) {
    const ppsf = median(trim(sized, l => l.rent / l.sqft!).map(l => l.rent / l.sqft!))
    rent = Math.min(high, Math.max(low, ppsf * home.sqft))
  }
  rent *= 1 - discount
  const byClose = [...pool].sort((a, b) => Math.abs((a.sqft || 0) - (home.sqft || 0)) - Math.abs((b.sqft || 0) - (home.sqft || 0)))
  const list: RentComp[] = byClose.slice(0, 10).map(l => ({ address: l.address, rent: Math.round(l.rent), beds: l.beds, baths: l.baths, sqft: l.sqft, kind: l.kind, date: l.date }))
  return { rent, comps: pool.length, low: low * (1 - discount), high: high * (1 - discount), list }
}

/** Why a listing was left out, or null if it passes the protection filters. */
export function protectionReject(l: any, d: DealRow): string | null {
  const A = DEAL_ASSUMPTIONS
  if (d.isCondo && (!d.yearBuilt || d.yearBuilt < A.minCondoYear)) return "condo antes de 2000"
  if (d.isCondo && !d.hoa) return "condo sin cuota HOA en el MLS"
  if (d.hoa > d.rent * A.maxHoaShare) return "HOA > 20% de la renta"
  if (d.capRate < 3 || d.capRate > 12) return "cap rate fuera de rango (datos dudosos)"
  if (EXCLUDE.test(String(l.PublicRemarks || ""))) return "comentarios del MLS"
  return null
}

async function searchCity(zone: Zone, log: string[]): Promise<DealRow[]> {
  const A = DEAL_ASSUMPTIONS
  const out: DealRow[] = []
  for (const name of [zone.city, ...(zone.aliases || [])]) {
    try {
      const [sales, closed, active] = await Promise.all([
        searchIdxListings({ city: name, minPrice: A.minPrice, maxPrice: A.maxPrice, minBeds: 1, maxBeds: 4, sort: "price_asc", limit: 80 }),
        // What rentals actually leased for. If the feed doesn't expose closed
        // leases, fall back to asking rents (discounted).
        searchIdxListings({ city: name, mode: "rent", minBeds: 1, maxBeds: 5, limit: 200, closedWithinDays: A.leasedWithinDays })
          .catch(e => { log.push(`  ${name}: rentas alquiladas no disponibles (${String(e?.message || e).slice(0, 80)})`); return [] as any[] }),
        searchIdxListings({ city: name, mode: "rent", minBeds: 1, maxBeds: 5, limit: 200 }),
      ])
      if (!sales.length && !closed.length && !active.length) { log.push(`– ${name}: sin datos en el MLS`); continue }
      const leased = toLeases(closed, true)
      const asking = toLeases(active, false)
      const rejected: Record<string, number> = {}
      let n = 0, nLeased = 0
      for (const l of sales) {
        if (!l.ListPrice || !l.BedroomsTotal) continue
        const home = { beds: Number(l.BedroomsTotal), kind: kindOf(String(l.PropertySubType || "")), sqft: Number(l.LivingArea) || null }
        let source: "leased" | "asking" = "leased"
        let r = estimateRent(leased, home)
        if (!r) { r = estimateRent(asking, home, A.askingDiscount); source = "asking" }
        if (!r) { rejected["< 5 rentas comparables"] = (rejected["< 5 rentas comparables"] || 0) + 1; continue }
        if (source === "leased") nLeased++
        const d = scoreListing(l, r, zone.strategy, source)
        d.city = zone.city
        const why = protectionReject(l, d)
        if (why) { rejected[why] = (rejected[why] || 0) + 1; continue }
        out.push(d)
        n++
      }
      const rej = Object.entries(rejected).map(([k, v]) => `${v} ${k}`).join(", ")
      log.push(`${name}: ${sales.length} en venta, ${leased.length} rentas alquiladas + ${asking.length} pedidas, ${n} pasan (${nLeased} con rentas alquiladas)${rej ? ` (descartadas: ${rej})` : ""}`)
    } catch (e: any) {
      log.push(`✗ ${name}: ${e?.message || e}`)
    }
  }
  return out
}

/** Variety: at most `per` homes from the same city. */
function spread(rows: DealRow[], per: number, max: number): DealRow[] {
  const perCity: Record<string, number> = {}
  const out: DealRow[] = []
  for (const r of rows) {
    if ((perCity[r.city] || 0) >= per) continue
    perCity[r.city] = (perCity[r.city] || 0) + 1
    out.push(r)
    if (out.length >= max) break
  }
  return out
}

/** Catherine's new-construction projects, one per week in rotation. */
export function projectForWeek(weekKey: string): ProjectPick | null {
  const list = PROJECTS.filter(p => !/^gu[ií]a/i.test(p.name))
  if (!list.length) return null
  const weekNo = Math.floor(new Date(weekKey + "T00:00:00Z").getTime() / (7 * 24 * 3600 * 1000))
  const p = list[weekNo % list.length]
  return { name: p.name, place: p.place, href: p.href, img: p.img, alt: p.alt, summary: p.summary, highlight: p.highlight }
}

export async function findInvestorDeals(log: string[] = []): Promise<{ cashflow: DealRow[]; balanced: DealRow[] }> {
  const A = DEAL_ASSUMPTIONS
  const all: DealRow[] = []
  for (const z of ZONES) all.push(...(await searchCity(z, log)))
  const byCap = (a: DealRow, b: DealRow) => b.capRate - a.capRate || b.cashFlow - a.cashFlow
  // Cash-flow pick must make money every month WITH a loan (25% down).
  // If nothing does this week, fall back to 35% down, never to a losing deal.
  const cfZone = all.filter(r => r.strategy === "cashflow")
  let cashflow = cfZone.filter(r => r.cashFlow > 0).sort(byCap)
  if (!cashflow.length) {
    cashflow = cfZone.filter(r => r.cashFlow35 > 0).sort(byCap)
    if (cashflow.length) log.push("Ninguna casa con flujo positivo al 25%; se usan las que dan flujo al 35% de inicial.")
  }
  const balanced = all.filter(r => r.strategy === "balanced" && r.capRate >= A.minBalancedCap).sort(byCap)
  const cf = spread(cashflow, 2, 5)
  const bal = spread(balanced, 2, 5)
  const picked = [...cf, ...bal]
  if (picked.length) {
    const photos = await fetchPrimaryPhotos(picked.map(p => p.key)).catch(() => ({} as Record<string, string>))
    picked.forEach(p => { p.photo = photos[p.key] })
  }
  return { cashflow: cf, balanced: bal }
}

function parse(row: { weekKey: string; data: string; status?: string | null; note?: string | null; approvedAt?: Date | null; sentAt?: Date | null } | null): WeeklyState | null {
  if (!row) return null
  try {
    const d = JSON.parse(row.data) as WeeklyDeal
    // Weeks stored before the strategy split had only `deals`.
    if (!d.cashflow) { d.cashflow = d.deals || []; d.balanced = []; d.project = null }
    return {
      ...d,
      status: row.status || "PENDING",
      note: row.note ?? null,
      approvedAt: row.approvedAt ? row.approvedAt.toISOString() : null,
      sentAt: row.sentAt ? row.sentAt.toISOString() : null,
    }
  } catch { return null }
}

/** This week's state (any status) — for the CRM. */
export async function getWeekState(weekKey = weekKeyFor()): Promise<WeeklyState | null> {
  return parse(await prisma.investorDeal.findUnique({ where: { weekKey } }).catch(() => null))
}

/** What the public sees: the latest week Catherine approved. */
export async function getPublishedDeal(): Promise<WeeklyState | null> {
  return parse(await prisma.investorDeal.findFirst({ where: { status: { in: ["APPROVED", "SENT"] } }, orderBy: { weekKey: "desc" } }).catch(() => null))
}

/**
 * Build and store this week's picks as PENDING. Returns { state, created } —
 * `created` is true when new picks were stored (so the caller sends Catherine
 * the preview). An approved/sent week is never rebuilt.
 */
export async function buildWeeklyDeal(opts: { force?: boolean; log?: string[] } = {}): Promise<{ state: WeeklyState | null; created: boolean }> {
  const weekKey = weekKeyFor()
  const existing = await getWeekState(weekKey)
  if (existing && (!opts.force || existing.status !== "PENDING")) return { state: existing, created: false }
  const { cashflow, balanced } = await findInvestorDeals(opts.log)
  // MLS down or nothing qualified: keep what's stored.
  if (!cashflow.length && !balanced.length) return { state: existing, created: false }
  const deals = [...cashflow, ...balanced].sort((a, b) => b.capRate - a.capRate)
  const data: WeeklyDeal = { weekKey, generatedAt: new Date().toISOString(), assumptions: DEAL_ASSUMPTIONS, cashflow, balanced, project: projectForWeek(weekKey), deals, rank: { cashflow: cashflow.map(d => d.key), balanced: balanced.map(d => d.key) }, removed: {} }
  await prisma.investorDeal.upsert({
    where: { weekKey },
    create: { weekKey, data: JSON.stringify(data), status: "PENDING" },
    update: { data: JSON.stringify(data), status: "PENDING", approvedAt: null },
  })
  return { state: await getWeekState(weekKey), created: true }
}

/** The pick first, the rest of the options in the system's original order. */
function ordered(list: DealRow[], chosenKey: string | null, rank: string[] | undefined): DealRow[] {
  const pos = (k: string) => { const i = rank?.indexOf(k) ?? -1; return i < 0 ? 999 : i }
  const rest = list.filter(d => d.key !== chosenKey).sort((a, b) => pos(a.key) - pos(b.key))
  const chosen = list.find(d => d.key === chosenKey)
  return chosen ? [chosen, ...rest] : rest
}

async function saveSlots(s: WeeklyState) {
  s.deals = [...s.cashflow, ...s.balanced].sort((a, b) => b.capRate - a.capRate)
  const { status, note, approvedAt, sentAt, ...data } = s
  await prisma.investorDeal.update({ where: { weekKey: s.weekKey }, data: { data: JSON.stringify(data) } })
}

function withRank(s: WeeklyState) {
  // Weeks built before the ranking was stored: today's order is the ranking.
  s.rank = s.rank || {}
  s.rank.cashflow = s.rank.cashflow || [...s.cashflow, ...(s.removed?.cashflow || [])].map(d => d.key)
  s.rank.balanced = s.rank.balanced || [...s.balanced, ...(s.removed?.balanced || [])].map(d => d.key)
  s.removed = s.removed || {}
  return s
}

/** Use another option for a slot. The previous pick stays in the options. */
export async function swapPick(weekKey: string, slot: Strategy, key: string): Promise<WeeklyState | null> {
  const s = await getWeekState(weekKey)
  if (!s || s.status !== "PENDING") return s
  withRank(s)
  if (!s[slot].some(d => d.key === key)) return s
  s[slot] = ordered(s[slot], key, s.rank![slot])
  await saveSlots(s)
  return getWeekState(weekKey)
}

/** Take the current pick out (it goes to "removed", from where it can come back). */
export async function dropPick(weekKey: string, slot: Strategy): Promise<WeeklyState | null> {
  const s = await getWeekState(weekKey)
  if (!s || s.status !== "PENDING") return s
  withRank(s)
  const [gone, ...rest] = s[slot]
  if (!gone) return s
  s.removed![slot] = [...(s.removed![slot] || []), gone]
  // Next pick = the best remaining option in the original order.
  s[slot] = ordered(rest, null, s.rank![slot])
  await saveSlots(s)
  return getWeekState(weekKey)
}

/** Put a removed home back and make it the pick again. */
export async function restorePick(weekKey: string, slot: Strategy, key: string): Promise<WeeklyState | null> {
  const s = await getWeekState(weekKey)
  if (!s || s.status !== "PENDING") return s
  withRank(s)
  const back = (s.removed![slot] || []).find(d => d.key === key)
  if (!back) return s
  s.removed![slot] = (s.removed![slot] || []).filter(d => d.key !== key)
  s[slot] = ordered([...s[slot], back], key, s.rank![slot])
  await saveSlots(s)
  return getWeekState(weekKey)
}

/** For a subscriber's budget: the best pick per slot that fits. */
export function picksForBudget(s: WeeklyDeal, maxPrice?: number | null) {
  const fit = (list: DealRow[]) => list.find(d => !maxPrice || d.price <= maxPrice) || null
  return { cashflow: fit(s.cashflow), balanced: fit(s.balanced) }
}
