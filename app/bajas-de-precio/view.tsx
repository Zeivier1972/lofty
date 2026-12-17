import { prisma } from "@/lib/prisma"
import { searchReducedListings, fetchPrimaryPhotos, buildDisplayAddress } from "@/lib/bridge"
import { SOFLA_CITIES, type SoflaCity } from "@/lib/sofla-cities"
import SubscribeForm from "./subscribe-form"
import SpeakableLd from "@/components/public/speakable-ld"

/**
 * Shared body of /bajas-de-precio and /bajas-de-precio/[ciudad]: homes for
 * sale in South Florida whose price is below the original list price, biggest
 * cut first, from the MLS — plus the sign-up for price-drop alerts.
 */

export const BASE = "https://www.catherinegomezrealtor.com"
const usd = (n: number) => "$" + Math.round(n).toLocaleString("en-US")
const pct = (from: number, to: number) => Math.round(((from - to) / from) * 1000) / 10

export function faqFor(where: string): [string, string][] {
  return [
    [
      `¿Dónde veo casas que bajaron de precio en ${where}?`,
      `En esta página: son casas en venta en ${where} cuyo precio actual está por debajo del precio con el que salieron al mercado, según el MLS, ordenadas por la rebaja más grande. Se actualiza varias veces al día.`,
    ],
    [
      "¿Una casa que bajó de precio es una buena oportunidad?",
      "Muchas veces sí: una rebaja suele indicar un vendedor con más disposición a negociar. Pero no siempre significa que el precio nuevo esté por debajo del valor de mercado; puede que el precio original estuviera alto. Por eso conviene comparar con ventas recientes de casas parecidas en la zona antes de ofertar.",
    ],
    [
      "¿Cómo recibo alertas cuando una casa baje de precio?",
      "Deja tu correo en el formulario de esta página con la ciudad y el precio máximo que te interesan. Cada mañana revisamos el MLS y, si alguna casa de tu búsqueda bajó de precio desde la última vez, te llega un correo con la casa, el precio anterior y el nuevo. Puedes cancelar cuando quieras.",
    ],
    [
      "¿Puedo ofrecer menos del precio rebajado?",
      "Sí. El precio publicado es un punto de partida. Cuánto ofrecer depende de las ventas recientes, cuántos días lleva en el mercado, el estado de la casa y si hay otras ofertas. Catherine prepara un análisis de comparables gratis antes de que hagas tu oferta.",
    ],
    [
      "¿Cuesta algo recibir las alertas o que Catherine me represente?",
      "Las alertas son gratis. Como compradora o comprador, la comisión del agente que te representa se negocia y muchas veces la paga el vendedor; Catherine te lo explica por escrito antes de empezar.",
    ],
  ]
}

export async function reducedHomes(city?: SoflaCity) {
  try {
    const rows = await searchReducedListings({ cities: city ? [city.name] : SOFLA_CITIES.map(c => c.name), limit: 36 })
    const homes = rows
      .map(r => ({
        key: r.ListingKey as string,
        address: buildDisplayAddress(r),
        city: r.City as string,
        price: r.ListPrice as number,
        original: r.OriginalListPrice as number,
        drop: pct(r.OriginalListPrice, r.ListPrice),
        beds: r.BedroomsTotal as number | undefined,
        baths: r.BathroomsTotalDecimal as number | undefined,
        sqft: r.LivingArea as number | undefined,
        office: r.ListOfficeName as string | undefined,
      }))
      .filter(h => h.drop >= 1)
      .sort((a, b) => b.drop - a.drop)
      .slice(0, 24)
    const photos = await fetchPrimaryPhotos(homes.map(h => h.key)).catch(() => ({} as Record<string, string>))
    return homes.map(h => ({ ...h, photo: photos[h.key] as string | undefined }))
  } catch (e) {
    console.error("[bajas-de-precio] MLS:", e)
    return []
  }
}

export default async function PriceDropsView({ city }: { city?: SoflaCity }) {
  const where = city ? city.name : "el Sur de la Florida"
  const pageUrl = `${BASE}/bajas-de-precio${city ? `/${city.slug}` : ""}`
  const [homes, config] = await Promise.all([
    reducedHomes(city),
    prisma.aIConfig.findFirst().catch(() => null),
  ])
  const phone = config?.realtorPhone || "305-283-0872"
  const FAQ = faqFor(where)

  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "RealEstateAgent",
        "@id": `${BASE}#agent`,
        name: "Catherine Gomez Realtors Group",
        url: BASE,
        telephone: phone,
        areaServed: ["Miami-Dade, Florida", "Broward, Florida", "Palm Beach, Florida"],
        knowsLanguage: ["es", "en"],
      },
      {
        "@type": "ItemList",
        name: `Casas que bajaron de precio en ${where}`,
        url: pageUrl,
        numberOfItems: homes.length,
        itemListElement: homes.slice(0, 20).map((h, i) => ({
          "@type": "ListItem",
          position: i + 1,
          url: `${BASE}/homes/${encodeURIComponent(h.key)}`,
          item: {
            "@type": "Residence",
            name: h.address,
            address: { "@type": "PostalAddress", streetAddress: h.address, addressLocality: h.city, addressRegion: "FL", addressCountry: "US" },
            ...(h.photo ? { image: h.photo } : {}),
          },
        })),
      },
      {
        "@type": "FAQPage",
        mainEntity: FAQ.map(([q, ans]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: ans } })),
      },
    ],
  }

  return (
    <main className="min-h-screen bg-slate-50 text-slate-900">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <SpeakableLd url={pageUrl} />

      <header className="bg-gradient-to-b from-rose-900 to-rose-800 px-4 pb-20 pt-10 text-white sm:pt-14">
        <div className="mx-auto max-w-4xl text-center">
          <p className="text-xs font-semibold uppercase tracking-[0.22em] text-rose-200">Actualizado del MLS · {city ? `${city.name}, ${city.county}` : "Miami-Dade · Broward · Palm Beach"}</p>
          <h1 className="mt-4 text-3xl font-bold leading-tight sm:text-5xl">Casas que bajaron de precio en {where}</h1>
          <p className="mx-auto mt-4 max-w-2xl text-base text-rose-50 sm:text-lg">
            Casas en venta cuyo precio hoy está por debajo del precio con el que salieron al mercado, empezando por la rebaja
            más grande. Recibe un aviso cuando baje una casa de tu búsqueda.
          </p>
        </div>
      </header>

      <section className="mx-auto -mt-12 max-w-2xl px-4" aria-label="Alertas de bajas de precio">
        <SubscribeForm defaultCity={city?.name || ""} />
      </section>

      <section className="mx-auto mt-12 max-w-6xl px-4" aria-labelledby="lista">
        <h2 id="lista" className="text-2xl font-bold sm:text-3xl">
          {homes.length ? `${homes.length} rebajas destacadas` : "Rebajas de precio"}
        </h2>
        <nav aria-label="Ciudades" className="mt-4 flex flex-wrap gap-2 text-sm">
          <a href="/bajas-de-precio" className={`rounded-full px-3 py-1.5 ring-1 ${!city ? "bg-rose-800 text-white ring-rose-800" : "bg-white text-slate-700 ring-slate-200 hover:ring-rose-400"}`}>Todo el Sur de la Florida</a>
          {SOFLA_CITIES.map(c => (
            <a key={c.slug} href={`/bajas-de-precio/${c.slug}`} className={`rounded-full px-3 py-1.5 ring-1 ${city?.slug === c.slug ? "bg-rose-800 text-white ring-rose-800" : "bg-white text-slate-700 ring-slate-200 hover:ring-rose-400"}`}>{c.name}</a>
          ))}
        </nav>

        {homes.length === 0 ? (
          <p className="mt-8 rounded-2xl bg-white p-8 text-center text-slate-600 shadow-sm ring-1 ring-black/5">
            Ahora mismo no encontramos rebajas para mostrar aquí. Deja tu correo arriba y te avisamos en cuanto baje una casa de tu búsqueda.
          </p>
        ) : (
          <ul className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {homes.map(h => (
              <li key={h.key} className="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-black/5">
                <a href={`/homes/${encodeURIComponent(h.key)}`} className="block">
                  <div className="relative aspect-[4/3] bg-slate-200">
                    {h.photo && <img src={h.photo} alt={`${h.address}, ${h.city} — casa en venta con precio rebajado`} loading="lazy" className="h-full w-full object-cover" />}
                    <span className="absolute left-3 top-3 rounded-full bg-rose-700 px-3 py-1 text-xs font-bold text-white">−{h.drop}%</span>
                  </div>
                  <div className="p-4">
                    <p className="text-xs text-slate-500 line-through">Antes {usd(h.original)}</p>
                    <p className="text-2xl font-bold text-slate-900">{usd(h.price)}</p>
                    <p className="mt-1 text-sm font-medium text-rose-700">Bajó {usd(h.original - h.price)}</p>
                    <p className="mt-2 text-sm text-slate-700">{h.address}</p>
                    <p className="text-xs text-slate-500">
                      {[h.beds ? `${h.beds} hab` : "", h.baths ? `${h.baths} baños` : "", h.sqft ? `${Math.round(h.sqft).toLocaleString("en-US")} pies²` : ""].filter(Boolean).join(" · ")}
                    </p>
                    {h.office && <p className="mt-2 truncate text-[10px] text-slate-400">Cortesía de {h.office}</p>}
                  </div>
                </a>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mx-auto mt-16 max-w-3xl px-4" aria-labelledby="faq">
        <h2 id="faq" className="text-2xl font-bold sm:text-3xl">Preguntas frecuentes</h2>
        <div className="mt-6 space-y-3">
          {FAQ.map(([q, ans]) => (
            <details key={q} className="rounded-xl bg-white p-5 shadow-sm ring-1 ring-black/5">
              <summary className="cursor-pointer list-none font-semibold text-slate-900"><h3 className="inline">{q}</h3></summary>
              <p className="mt-3 text-slate-700">{ans}</p>
            </details>
          ))}
        </div>
      </section>

      <section className="mx-auto mt-16 max-w-3xl px-4 pb-20 text-center">
        <p className="text-slate-600">
          ¿Primera casa? Mira <a href="/renta-o-compra" className="text-rose-800 underline">si te conviene rentar o comprar</a> y{" "}
          <a href="/ayuda-pago-inicial" className="text-rose-800 underline">qué ayuda para el pago inicial podría aplicarte</a>.{" "}
          ¿Inversionista? Mira la <a href="/inversion/oferta-de-la-semana" className="text-rose-800 underline">oferta de inversión de la semana</a>.
        </p>
        <p className="mt-8 text-xs leading-relaxed text-slate-500">
          Catherine Gomez Realtors Group · Florida. Información del MLS considerada confiable pero no garantizada; precios y
          disponibilidad pueden cambiar. Una rebaja de precio no implica que el precio esté por debajo del valor de mercado.
        </p>
      </section>
    </main>
  )
}
