/**
 * Renters → buyers: "with what you pay in rent, you could own."
 *
 * A renter who told us their monthly budget gets a personal comparison: the
 * home price whose full monthly cost (loan + property tax + insurance + FHA
 * mortgage insurance) is about the same as their rent, real MLS homes for sale
 * in their city at that price, and an invitation to talk to Catherine and a
 * lender. Everything is an ESTIMATE and labeled that way — no rate is offered,
 * the actual APR comes from the lender.
 */

export const RVB = {
  ratePct: Number(process.env.RENT_VS_BUY_RATE_PCT) || 6.5, // illustrative 30-yr rate
  years: 30,
  downPct: 0.035,          // FHA minimum
  taxPct: 0.019,           // ~Miami-Dade / Broward effective, homestead not assumed
  insurancePct: 0.008,     // Florida homeowners/condo insurance, per year
  insuranceMinYear: 2400,
  mipPct: 0.0055,          // FHA annual mortgage insurance
  closingPct: 0.03,        // buyer closing costs, rough
  sellPct: 0.06,           // cost of selling (commission + closing), public calculator only
}

/** Optional overrides for the public calculator (/renta-o-compra). */
export interface CostOpts { ratePct?: number; downPct?: number }

/** Monthly principal + interest. */
export function monthlyPI(loan: number, ratePct = RVB.ratePct, years = RVB.years): number {
  const r = ratePct / 100 / 12
  const n = years * 12
  return r === 0 ? loan / n : (loan * r) / (1 - Math.pow(1 + r, -n))
}

export interface OwnCost {
  price: number
  down: number
  loan: number
  principalInterest: number
  tax: number
  insurance: number
  mip: number
  hoa: number
  total: number
}

/** Full monthly cost of owning a home at `price` (HOA added when known). */
export function ownCost(price: number, hoaMonthly = 0, o: CostOpts = {}): OwnCost {
  const downPct = o.downPct ?? RVB.downPct
  const down = price * downPct
  const loan = price - down
  const principalInterest = monthlyPI(loan, o.ratePct ?? RVB.ratePct)
  const tax = (price * RVB.taxPct) / 12
  const insurance = Math.max(RVB.insuranceMinYear, price * RVB.insurancePct) / 12
  // FHA mortgage insurance below 10% down; conventional PMI at 10–19% is
  // similar enough for an estimate; none at 20%+.
  const mip = downPct >= 0.2 ? 0 : (loan * RVB.mipPct) / 12
  const total = principalInterest + tax + insurance + mip + hoaMonthly
  return { price, down, loan, principalInterest, tax, insurance, mip, hoa: hoaMonthly, total }
}

/** The price whose monthly cost (no HOA) ≈ the rent. Rounded down to $5k. */
export function priceForRent(rent: number, hoaMonthly = 0, o: CostOpts = {}): number {
  let lo = 50_000, hi = 3_000_000
  for (let i = 0; i < 50; i++) {
    const mid = (lo + hi) / 2
    if (ownCost(mid, hoaMonthly, o).total > rent) hi = mid
    else lo = mid
  }
  return Math.floor(lo / 5000) * 5000
}

/** Loan principal paid off after `months` of payments — money that stays yours. */
export function principalPaid(loan: number, months: number, ratePct = RVB.ratePct): number {
  const r = ratePct / 100 / 12
  const pay = monthlyPI(loan, ratePct)
  let bal = loan
  for (let m = 0; m < months; m++) bal -= pay - bal * r
  return loan - Math.max(0, bal)
}

export interface CompareInput {
  rent: number
  price: number
  years: number
  hoa?: number
  ratePct?: number
  downPct?: number
  rentGrowthPct?: number   // yearly rent increase
  appreciationPct?: number // yearly home value change
}

export interface CompareResult {
  own: OwnCost
  closing: number
  cashToClose: number
  rentPaid: number           // all rent over the period
  ownPaid: number            // down + closing + every monthly payment
  principal: number          // loan paid down
  homeValue: number          // estimated value at the end
  equity: number             // homeValue − remaining loan
  netOwn: number             // ownPaid − (equity − selling costs): what owning really cost
  advantage: number          // rentPaid − netOwn (> 0 → buying comes out ahead)
  breakEvenYear: number | null
  series: { year: number; rentPaid: number; netOwn: number }[]
}

/**
 * Renting vs. owning the same home over `years`. Owning's real cost is
 * everything paid minus what you would keep if you sold (value − selling
 * costs − loan). Taxes and insurance are held flat — it is an estimate.
 */
export function compareRentBuy(i: CompareInput): CompareResult {
  const o = { ratePct: i.ratePct ?? RVB.ratePct, downPct: i.downPct ?? RVB.downPct }
  const own = ownCost(i.price, i.hoa || 0, o)
  const closing = i.price * RVB.closingPct
  const cashToClose = own.down + closing
  const g = (i.rentGrowthPct ?? 4) / 100
  const a = (i.appreciationPct ?? 3) / 100
  const series: CompareResult["series"] = []
  let rentPaid = 0, breakEvenYear: number | null = null
  for (let y = 1; y <= i.years; y++) {
    rentPaid += i.rent * Math.pow(1 + g, y - 1) * 12
    const paid = cashToClose + own.total * 12 * y
    const value = i.price * Math.pow(1 + a, y)
    const eq = value - (own.loan - principalPaid(own.loan, y * 12, o.ratePct))
    const net = paid - (eq - value * RVB.sellPct)
    series.push({ year: y, rentPaid, netOwn: net })
    if (breakEvenYear == null && net < rentPaid) breakEvenYear = y
  }
  const months = i.years * 12
  const principal = principalPaid(own.loan, months, o.ratePct)
  const homeValue = i.price * Math.pow(1 + a, i.years)
  const equity = homeValue - (own.loan - principal)
  const ownPaid = cashToClose + own.total * months
  const netOwn = ownPaid - (equity - homeValue * RVB.sellPct)
  return { own, closing, cashToClose, rentPaid, ownPaid, principal, homeValue, equity, netOwn, advantage: rentPaid - netOwn, breakEvenYear, series }
}

// Rental form budget buckets → a representative monthly rent.
const BUCKETS: [RegExp, number][] = [
  [/menos de \$?2,?000/i, 1900],
  [/\$?2,?000\s*[–-]\s*\$?2,?500/, 2250],
  [/\$?2,?500\s*[–-]\s*\$?3,?000/, 2750],
  [/\$?3,?000\s*[–-]\s*\$?4,?000/, 3500],
  [/m[aá]s de \$?4,?000/i, 4250],
]

/** Reads "Presupuesto mensual: $2,500 – $3,000" out of the lead's notes. */
export function rentFromNotes(notes: string[]): number | null {
  for (const n of notes) {
    const m = n.match(/Presupuesto mensual:\s*([^|]+)/i)
    if (!m) continue
    for (const [re, v] of BUCKETS) if (re.test(m[1])) return v
    const num = Number(m[1].replace(/[^\d.]/g, ""))
    if (num >= 500 && num <= 20000) return num
  }
  return null
}

export const usd = (n: number) => "$" + Math.round(n).toLocaleString("en-US")
