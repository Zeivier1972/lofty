/**
 * The cities /new-construction covers. "All Cities" on that page means these —
 * not the whole MLS. With no city at all the query came back empty (the page
 * opened on "0 new construction listings"), while any single city returned
 * hundreds, so the default search is scoped to this list instead.
 */
export const NEW_CONSTRUCTION_CITIES = [
  "Miami", "Miami Beach", "Doral", "Coral Gables",
  "Aventura", "Sunny Isles Beach", "Brickell", "Edgewater", "Wynwood",
  "Hialeah", "Kendall", "Pinecrest", "South Miami",
  // South and North Miami-Dade, where the builders (Lennar, D.R. Horton…) are
  // building homes and townhomes — the "Comenta CASA" link lands here.
  "Homestead", "Florida City", "Cutler Bay", "Palmetto Bay",
  "Miami Gardens", "Miami Lakes", "Hialeah Gardens", "North Miami", "North Miami Beach",
]

/**
 * Neighborhoods in that list that the MLS doesn't file as a City: their
 * listings say "Miami", so `City eq 'Brickell'` matched nothing and choosing
 * them on /new-construction always showed 0. They're searched by their ZIP
 * codes too (city and ZIP clauses are OR'd), so a listing filed either way
 * shows up.
 */
export const NEIGHBORHOOD_ZIPS: Record<string, string[]> = {
  Brickell: ["33129", "33130", "33131"],
  Edgewater: ["33132", "33137"],
  Wynwood: ["33127", "33137"],
  Kendall: ["33156", "33173", "33176", "33183", "33186", "33193"],
}

/** The location value /api/idx/search gets for a city picked on /new-construction. */
export function newConstructionLocation(city: string): string {
  const zips = NEIGHBORHOOD_ZIPS[city]
  return zips ? [city, ...zips].join(",") : city
}
