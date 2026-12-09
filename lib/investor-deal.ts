import { prisma } from "@/lib/prisma"
import { searchIdxListings, fetchPrimaryPhotos, buildDisplayAddress } from "@/lib/bridge"
import { SOFLA_CITIES } from "@/lib/sofla-cities"
import { monthlyPayment, band, type Band } from "@/lib/investment-analysis"

/**
 * Investor deal of the week: South Florida homes for sale whose estimated
 * long-term rent covers their costs best, ranked by cap rate.
 *
 * Rent is estimated from the MLS itself: the median asking rent of active
 * rentals in the same city with the same bedrooms (and same kind of home —
 * condo vs. house — when there are enough). Every cost is an assumption shown
 * on the page and in the email. Nothing here is a loan offer or a promise of
 * returns; the rate is illustrative, not a current market rate.
 *
 * The pick is computed once per week (Monday) and stored, so the page and the
 * email show the same deal all week.
 */

export const DEAL_ASSUMPTIONS = {
  downPct: 0.25,
  ratePct: Number(process.env.INVESTOR_DEAL_RATE_PCT) || 7, // illustrative investment-loan rate
  years: 30,
  closingPct: 0.03,
  vacancyPct: 0.05,
  managementPct: 0.08,
  maintenancePct: 0.05,
  taxPct: 0.018, // property tax after purchase (no homestead), % of price per year
  insuranceCondoMonthly: 100,
  insuranceHouseMonthly: 275,
  minPrice: 150000,
  maxPrice: 650000,
}

export type DealRow = {
  key: string
  address: string
  city: string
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
  taxMonthly: number
  insMonthly: number
  noiAnnual: number
  capRate: number
  piMonthly: number
  cashFlow: number
  cashNeeded: number
  coc: number
  grossYield: number
  capBand: Band
  cocBand: Band
  photo?: string
  office?: string
  dom?: number | null
}

export type WeeklyDeal = { weekKey: string; generatedAt: string; assumptions: typeof DEAL_ASSUMPTIONS; deals: DealRow[] }

/** Monday (UTC) of the week containing `d`, as YYYY-MM-DD. */
export function weekKeyFor(d = new Date()): string {
  const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()))
  const dow = (x.getUTCDay() + 6) % 7 // Monday = 0
  x.setUTCDate(x.getUTCDate() - dow)
  return x.toISOString().slice(0, 10)
}

// Listings an ordinary buy-and-rent investor can't use, or where rent comps
// don't apply (needs a rebuild, age-restricted, rentals forbidden, auction).
const EXCLUDE = /no (rent|leas)|rentals? (are )?not (allowed|permitted)|cannot be (rented|leased)|can'?t (rent|lease)|55\s*\+|over 55|age[- ]restricted|auction|tear[- ]?down|fixer|cash only|land value|lot value|needs? (tlc|work|repairs)|handyman|investor special/i
const CONDO = /condo|apartment|co-?op/i

function hoaMonthly(l: any): number {
  const fee = Number(l.AssociationFee) || 0
  if (!fee) return 0
  const f = String(l.AssociationFeeFrequency || "Monthly").toLowerCase()
  if (f.startsWith("quarter")) return fee / 3
  if (f.startsWith("semi")) return fee / 6
  if (f.startsWith("annual") || f.startsWith("year")) return fee / 12
  return fee
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b)
  const m = Math.floor(s.length / 2)
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}
const round1 = (n: number) => Math.round(n * 10) / 10

export function scoreListing(l: any, rents: { rent: number; comps: number; low: number; high: number }): DealRow {
  const A = DEAL_ASSUMPTIONS
  const price = Number(l.ListPrice)
  const isCondo = CONDO.test(String(l.PropertySubType || ""))
  const hoa = Math.round(hoaMonthly(l))
  const taxMonthly = Math.round((price * A.taxPct) / 12)
  const insMonthly = isCondo ? A.insuranceCondoMonthly : A.insuranceHouseMonthly
  const opRent = rents.rent * (1 - A.vacancyPct - A.managementPct - A.maintenancePct)
  const noiMonthly = opRent - hoa - taxMonthly - insMonthly
  const noiAnnual = Math.round(noiMonthly * 12)
  const piMonthly = Math.round(monthlyPayment(price * (1 - A.downPct), A.ratePct, A.years))
  const cashFlow = Math.round(noiMonthly - piMonthly)
  const cashNeeded = Math.round(price * (A.downPct + A.closingPct))
  const capRate = round1((noiAnnual / price) * 100)
  const coc = round1(((cashFlow * 12) / cashNeeded) * 100)
  return {
    key: l.ListingKey,
    address: buildDisplayAddress(l),
    city: l.City,
    subType: l.PropertySubType || "",
    isCondo,
    beds: Number(l.BedroomsTotal) || 0,
    baths: l.BathroomsTotalDecimal ?? null,
    sqft: l.LivingArea ? Math.round(l.LivingArea) : null,
    yearBuilt: l.YearBuilt ?? null,
    price,
    hoa,
    rent: Math.round(rents.rent),
    rentComps: rents.comps,
    rentLow: Math.round(rents.low),
    rentHigh: Math.round(rents.high),
    taxMonthly,
    insMonthly,
    noiAnnual,
    capRate,
    piMonthly,
    cashFlow,
    cashNeeded,
    coc,
    grossYield: round1(((rents.rent * 12) / price) * 100),
    capBand: band("capRate", capRate),
    cocBand: band("cashOnCash", coc),
    office: l.ListOfficeName || undefined,
    dom: l.DaysOnMarket ?? null,
  }
}

/** Rent estimate per bedrooms (+ condo/house when ≥3 comps of that kind). */
function rentTable(leases: any[]) {
  const ok = leases.filter(r => {
    const p = Number(r.ListPrice)
    return p >= 800 && p <= 12000 && r.BedroomsTotal
  })
  return (beds: number, isCondo: boolean) => {
    const same = ok.filter(r => Number(r.BedroomsTotal) === beds)
    const kind = same.filter(r => CONDO.test(String(r.PropertySubType || "")) === isCondo)
    const pool = kind.length >= 3 ? kind : same.length >= 5 ? same : null
    if (!pool) return null
    const prices = pool.map(r => Number(r.ListPrice)).sort((a, b) => a - b)
    // Drop the top and bottom 10% (furnished/seasonal listings skew the top).
    const cut = Math.floor(prices.length / 10)
    const core = prices.slice(cut, prices.length - cut || undefined)
    return { rent: median(core), comps: pool.length, low: core[0], high: core[core.length - 1] }
  }
}

/** Score candidate homes across South Florida. Best cap rate first. */
export async function findInvestorDeals(log: string[] = []): Promise<DealRow[]> {
  const A = DEAL_ASSUMPTIONS
  const rows: DealRow[] = []
  for (const c of SOFLA_CITIES) {
    try {
      const [sales, leases] = await Promise.all([
        searchIdxListings({ city: c.name, minPrice: A.minPrice, maxPrice: A.maxPrice, minBeds: 1, maxBeds: 4, sort: "price_asc", limit: 80 }),
        searchIdxListings({ city: c.name, mode: "rent", minBeds: 1, maxBeds: 4, limit: 200 }),
      ])
      const rentFor = rentTable(leases)
      let n = 0
      for (const l of sales) {
        if (!l.ListPrice || !l.BedroomsTotal) continue
        if (EXCLUDE.test(String(l.PublicRemarks || ""))) continue
        const isCondo = CONDO.test(String(l.PropertySubType || ""))
        const r = rentFor(Number(l.BedroomsTotal), isCondo)
        if (!r) continue
        const d = scoreListing(l, r)
        // A cap rate this high almost always means bad data (wrong rent
        // comps, a missing HOA, a unit that can't be rented). Skip it.
        if (d.capRate < 3 || d.capRate > 12) continue
        if (d.isCondo && !d.hoa) continue
        rows.push(d)
        n++
      }
      log.push(`${c.name}: ${sales.length} en venta, ${leases.length} rentas, ${n} calculadas`)
    } catch (e: any) {
      log.push(`✗ ${c.name}: ${e?.message || e}`)
    }
  }
  rows.sort((a, b) => b.capRate - a.capRate || b.cashFlow - a.cashFlow)
  // Variety: at most 2 per city in the top list.
  const perCity: Record<string, number> = {}
  const picked: DealRow[] = []
  for (const r of rows) {
    if ((perCity[r.city] || 0) >= 2) continue
    perCity[r.city] = (perCity[r.city] || 0) + 1
    picked.push(r)
    if (picked.length >= 6) break
  }
  if (picked.length) {
    const photos = await fetchPrimaryPhotos(picked.map(p => p.key)).catch(() => ({} as Record<string, string>))
    picked.forEach(p => { p.photo = photos[p.key] })
  }
  return picked
}

export async function getWeeklyDeal(weekKey = weekKeyFor()): Promise<WeeklyDeal | null> {
  const row = await prisma.investorDeal.findUnique({ where: { weekKey } }).catch(() => null)
    ?? await prisma.investorDeal.findFirst({ orderBy: { weekKey: "desc" } }).catch(() => null)
  if (!row) return null
  try { return JSON.parse(row.data) as WeeklyDeal } catch { return null }
}

/** Build and store this week's pick (no-op if it exists unless force). */
export async function buildWeeklyDeal(opts: { force?: boolean; log?: string[] } = {}): Promise<WeeklyDeal | null> {
  const weekKey = weekKeyFor()
  const existing = await prisma.investorDeal.findUnique({ where: { weekKey } }).catch(() => null)
  const stored = (() => { try { return existing ? (JSON.parse(existing.data) as WeeklyDeal) : null } catch { return null } })()
  if (stored && !opts.force) return stored
  const deals = await findInvestorDeals(opts.log)
  // MLS down or nothing qualified: keep this week's stored pick if there is one.
  if (!deals.length) return stored
  const data: WeeklyDeal = { weekKey, generatedAt: new Date().toISOString(), assumptions: DEAL_ASSUMPTIONS, deals }
  await prisma.investorDeal.upsert({
    where: { weekKey },
    create: { weekKey, data: JSON.stringify(data) },
    update: { data: JSON.stringify(data) },
  })
  return data
}
