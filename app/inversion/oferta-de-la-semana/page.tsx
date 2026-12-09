export const dynamic = "force-dynamic"

import type { Metadata } from "next"
import { prisma } from "@/lib/prisma"
import { getWeeklyDeal, DEAL_ASSUMPTIONS, type DealRow } from "@/lib/investor-deal"
import { BAND_LEGEND } from "@/lib/investment-analysis"
import DealSubscribeForm from "./subscribe-form"

const BASE = "https://www.catherinegomezrealtor.com"
const URL_ = `${BASE}/inversion/oferta-de-la-semana`
const TITLE = "Oferta de inversión de la semana en Miami y el Sur de la Florida | Catherine Gomez Realtor"
const DESCRIPTION =
  "Cada semana, la casa en venta del Sur de la Florida cuya renta estimada mejor cubre sus gastos: renta, cap rate, flujo de caja y efectivo para cerrar, calculados con datos del MLS. Gratis por correo cada lunes."

export const metadata: Metadata = {
  metadataBase: new URL(BASE),
  title: TITLE,
  description: DESCRIPTION,
  keywords: [
    "oportunidad de inversión Miami",
    "propiedades de inversión Miami",
    "casas para rentar inversión Florida",
    "cap rate Miami",
    "invertir en bienes raíces Miami",
    "investment property Miami",
    "flujo de caja propiedad Florida",
    "realtor para inversionistas Miami",
  ],
  alternates: { canonical: URL_ },
  openGraph: {
    title: "Oferta de inversión de la semana · Sur de la Florida",
    description: "La casa del MLS cuya renta mejor paga sus gastos, con los números. Gratis cada lunes.",
    url: URL_,
    type: "website",
    siteName: "Catherine Gomez Realtor",
    locale: "es_US",
  },
  twitter: {
    card: "summary_large_image",
    title: "Oferta de inversión de la semana · Sur de la Florida",
    description: "Renta estimada, cap rate y flujo de caja de la mejor oferta del MLS esta semana.",
  },
}

const usd = (n: number) => (n < 0 ? "−$" : "$") + Math.abs(Math.round(n)).toLocaleString("en-US")
const A = DEAL_ASSUMPTIONS
const pctTxt = (x: number) => `${Math.round(x * 1000) / 10}%`

const FAQ: [string, string][] = [
  [
    "¿Cómo eligen la oferta de inversión de la semana?",
    "Cada lunes revisamos en el MLS las casas, townhouses y condominios en venta entre $150,000 y $650,000 en Miami-Dade, Broward y Palm Beach. Para cada una estimamos la renta con las rentas publicadas de casas parecidas en la misma ciudad, le restamos los gastos y elegimos la que tiene el cap rate estimado más alto. Descartamos las que no se pueden rentar, las de 55+, subastas y casas que necesitan reconstrucción.",
  ],
  [
    "¿Qué es el cap rate y qué es un buen cap rate en Miami?",
    `El cap rate es la ganancia neta anual de la renta (después de gastos, antes de la hipoteca) dividida entre el precio. Sirve para comparar propiedades sin importar cómo las financies. Como referencia usamos: ${BAND_LEGEND.capRate}. En Miami-Dade y Broward es común ver cap rates más bajos que en otras partes de Florida, porque los precios son altos en relación con la renta.`,
  ],
  [
    "¿De dónde sale la renta estimada?",
    "Es la mediana de las rentas que están publicadas ahora mismo en el MLS para propiedades con las mismas habitaciones en la misma ciudad (y del mismo tipo, condo o casa, cuando hay suficientes). Quitamos las más caras y las más baratas para que las rentas amuebladas o de temporada no inflen el número. Es una estimación: antes de comprar conviene revisar comparables de esa calle o ese edificio.",
  ],
  [
    "¿Qué gastos incluyen los números?",
    `Vacancia (${pctTxt(A.vacancyPct)} de la renta), administración (${pctTxt(A.managementPct)}), mantenimiento (${pctTxt(A.maintenancePct)}), la cuota de la asociación (HOA) publicada en el MLS, impuestos a la propiedad estimados en ${pctTxt(A.taxPct)} del precio al año y seguro estimado (${usd(A.insuranceCondoMonthly)}/mes en condominio, ${usd(A.insuranceHouseMonthly)}/mes en casa). El flujo de caja supone ${pctTxt(A.downPct)} de pago inicial y una tasa ilustrativa de ${A.ratePct}% a ${A.years} años; no es una tasa actual ni una oferta de préstamo.`,
  ],
  [
    "¿Puedo invertir si vivo fuera de Estados Unidos?",
    "Sí. Una persona extranjera puede comprar propiedades en Florida, al contado o con préstamos para extranjeros (foreign national), que suelen pedir un pago inicial más alto. Catherine trabaja con inversionistas de Latinoamérica y te conecta con prestamistas, abogados y contadores que conocen el proceso.",
  ],
  [
    "¿Cuánto cuesta recibir la oferta cada semana?",
    "Nada. Te llega un correo cada lunes y puedes cancelar con un clic. Si una casa te interesa, Catherine revisa contigo los comparables de renta, la asociación, el seguro real y el financiamiento antes de ofertar.",
  ],
]

function Metric({ label, value, sub, strong }: { label: string; value: string; sub?: string; strong?: boolean }) {
  return (
    <div className="rounded-xl bg-slate-50 p-4 ring-1 ring-slate-200">
      <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</p>
      <p className={`mt-1 text-2xl font-bold ${strong ? "text-emerald-700" : "text-slate-900"}`}>{value}</p>
      {sub && <p className="mt-0.5 text-xs text-slate-500">{sub}</p>}
    </div>
  )
}

function Breakdown({ d }: { d: DealRow }) {
  const lines: [string, number][] = [
    ["Renta estimada", d.rent],
    [`Vacancia (${pctTxt(A.vacancyPct)})`, -d.rent * A.vacancyPct],
    [`Administración (${pctTxt(A.managementPct)})`, -d.rent * A.managementPct],
    [`Mantenimiento (${pctTxt(A.maintenancePct)})`, -d.rent * A.maintenancePct],
    ["Asociación (HOA)", -d.hoa],
    ["Impuestos (estimado)", -d.taxMonthly],
    ["Seguro (estimado)", -d.insMonthly],
  ]
  const noi = d.noiAnnual / 12
  return (
    <table className="w-full text-sm">
      <caption className="sr-only">Cálculo mensual estimado</caption>
      <tbody>
        {lines.map(([k, v]) => (
          <tr key={k} className="border-b border-slate-100">
            <th scope="row" className="py-2 text-left font-normal text-slate-600">{k}</th>
            <td className={`py-2 text-right ${v < 0 ? "text-slate-700" : "font-semibold text-slate-900"}`}>{usd(v)}</td>
          </tr>
        ))}
        <tr className="border-b border-slate-200">
          <th scope="row" className="py-2 text-left font-semibold text-slate-900">Ingreso neto (NOI)</th>
          <td className="py-2 text-right font-semibold text-slate-900">{usd(noi)}</td>
        </tr>
        <tr className="border-b border-slate-100">
          <th scope="row" className="py-2 text-left font-normal text-slate-600">Hipoteca ({pctTxt(A.downPct)} inicial, {A.ratePct}% ilustrativo)</th>
          <td className="py-2 text-right text-slate-700">{usd(-d.piMonthly)}</td>
        </tr>
        <tr>
          <th scope="row" className="py-2 text-left font-bold text-emerald-800">Flujo de caja</th>
          <td className={`py-2 text-right font-bold ${d.cashFlow >= 0 ? "text-emerald-700" : "text-rose-700"}`}>{usd(d.cashFlow)}/mes</td>
        </tr>
      </tbody>
    </table>
  )
}

export default async function InvestorDealPage() {
  const [weekly, config] = await Promise.all([getWeeklyDeal(), prisma.aIConfig.findFirst().catch(() => null)])
  const phone = config?.realtorPhone || "305-283-0872"
  const deals = weekly?.deals || []
  const top = deals[0]
  const rest = deals.slice(1)
  const weekOf = weekly ? new Date(weekly.weekKey + "T12:00:00Z").toLocaleDateString("es-US", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }) : ""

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
      ...(deals.length
        ? [{
            "@type": "ItemList",
            name: "Ofertas de inversión de la semana en el Sur de la Florida",
            url: URL_,
            numberOfItems: deals.length,
            itemListElement: deals.map((d, i) => ({
              "@type": "ListItem",
              position: i + 1,
              url: `${BASE}/homes/${encodeURIComponent(d.key)}`,
              item: {
                "@type": "Residence",
                name: d.address,
                address: { "@type": "PostalAddress", streetAddress: d.address, addressLocality: d.city, addressRegion: "FL", addressCountry: "US" },
                ...(d.photo ? { image: d.photo } : {}),
                ...(d.beds ? { numberOfRooms: d.beds } : {}),
                ...(d.sqft ? { floorSize: { "@type": "QuantitativeValue", value: d.sqft, unitCode: "FTK" } } : {}),
              },
            })),
          }]
        : []),
      {
        "@type": "FAQPage",
        mainEntity: FAQ.map(([q, ans]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: ans } })),
      },
    ],
  }

  return (
    <main className="min-h-screen bg-slate-50 text-slate-900">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />

      <header className="bg-gradient-to-b from-emerald-950 to-emerald-800 px-4 pb-16 pt-10 text-white sm:pt-14">
        <div className="mx-auto max-w-4xl text-center">
          <p className="text-xs font-semibold uppercase tracking-[0.22em] text-emerald-200">
            Para inversionistas · Miami-Dade · Broward · Palm Beach{weekOf ? ` · Semana del ${weekOf}` : ""}
          </p>
          <h1 className="mt-4 text-3xl font-bold leading-tight sm:text-5xl">Oferta de inversión de la semana</h1>
          <p className="mx-auto mt-4 max-w-2xl text-base text-emerald-50 sm:text-lg">
            La casa en venta del Sur de la Florida cuya renta estimada mejor cubre sus gastos, con todos los números a la vista.
            Calculada con datos del MLS y enviada gratis cada lunes.
          </p>
        </div>
      </header>

      <div className="mx-auto -mt-8 max-w-5xl px-4">
        {top ? (
          <article className="overflow-hidden rounded-2xl bg-white shadow-lg ring-1 ring-black/5" aria-labelledby="deal-title">
            <div className="grid md:grid-cols-2">
              <a href={`/homes/${encodeURIComponent(top.key)}`} className="relative block aspect-[4/3] bg-slate-200 md:aspect-auto">
                {top.photo && <img src={top.photo} alt={`${top.address}, ${top.city}: propiedad de inversión en venta`} className="h-full w-full object-cover" />}
                <span className="absolute left-3 top-3 rounded-full bg-emerald-700 px-3 py-1 text-xs font-bold text-white">Oferta de la semana</span>
              </a>
              <div className="p-5 sm:p-7">
                <p className="text-3xl font-bold">{usd(top.price)}</p>
                <h2 id="deal-title" className="mt-1 text-lg font-semibold text-slate-800">{top.address}</h2>
                <p className="text-sm text-slate-500">
                  {[top.subType, `${top.beds} hab`, top.baths ? `${top.baths} baños` : "", top.sqft ? `${top.sqft.toLocaleString("en-US")} pies²` : "", top.yearBuilt ? `construida en ${top.yearBuilt}` : ""].filter(Boolean).join(" · ")}
                </p>
                <div className="mt-5 grid grid-cols-2 gap-3">
                  <Metric label="Renta estimada" value={`${usd(top.rent)}/mes`} sub={`${top.rentComps} rentas parecidas: ${usd(top.rentLow)}–${usd(top.rentHigh)}`} />
                  <Metric label="Cap rate estimado" value={`${top.capRate}%`} sub={top.capBand} strong />
                  <Metric label="Flujo de caja" value={`${usd(top.cashFlow)}/mes`} sub={`Cash-on-cash ${top.coc}%`} />
                  <Metric label="Efectivo para cerrar" value={usd(top.cashNeeded)} sub={`${pctTxt(A.downPct)} inicial + cierre aprox.`} />
                </div>
                <a href={`/homes/${encodeURIComponent(top.key)}`} className="mt-5 inline-flex w-full items-center justify-center rounded-xl bg-emerald-700 px-5 py-3 font-semibold text-white hover:bg-emerald-800">
                  Ver la propiedad y las fotos
                </a>
                {top.office && <p className="mt-3 truncate text-[10px] text-slate-400">Cortesía de {top.office}</p>}
              </div>
            </div>
            <div className="border-t border-slate-100 p-5 sm:p-7">
              <h3 className="text-base font-bold">Cómo salen los números (por mes, estimado)</h3>
              <div className="mt-3 max-w-xl"><Breakdown d={top} /></div>
            </div>
          </article>
        ) : (
          <p className="rounded-2xl bg-white p-8 text-center text-slate-600 shadow-lg ring-1 ring-black/5">
            Estamos preparando la oferta de esta semana. Suscríbete abajo y te llega el lunes por correo.
          </p>
        )}
      </div>

      <section className="mx-auto mt-10 max-w-2xl px-4" aria-label="Suscripción a la oferta semanal">
        <DealSubscribeForm />
      </section>

      {rest.length > 0 && (
        <section className="mx-auto mt-14 max-w-6xl px-4" aria-labelledby="otras">
          <h2 id="otras" className="text-2xl font-bold sm:text-3xl">Otras oportunidades de esta semana</h2>
          <ul className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {rest.map(d => (
              <li key={d.key} className="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-black/5">
                <a href={`/homes/${encodeURIComponent(d.key)}`} className="block">
                  <div className="relative aspect-[4/3] bg-slate-200">
                    {d.photo && <img src={d.photo} alt={`${d.address}, ${d.city}: propiedad de inversión en venta`} loading="lazy" className="h-full w-full object-cover" />}
                    <span className="absolute left-3 top-3 rounded-full bg-emerald-700 px-3 py-1 text-xs font-bold text-white">Cap rate {d.capRate}%</span>
                  </div>
                  <div className="p-4">
                    <p className="text-2xl font-bold">{usd(d.price)}</p>
                    <p className="mt-1 text-sm text-slate-700">{d.address}</p>
                    <p className="text-xs text-slate-500">{[`${d.beds} hab`, d.baths ? `${d.baths} baños` : "", d.subType].filter(Boolean).join(" · ")}</p>
                    <p className="mt-2 text-sm text-slate-700">Renta est. <strong>{usd(d.rent)}/mes</strong> · flujo <strong className={d.cashFlow >= 0 ? "text-emerald-700" : "text-rose-700"}>{usd(d.cashFlow)}/mes</strong></p>
                    {d.office && <p className="mt-2 truncate text-[10px] text-slate-400">Cortesía de {d.office}</p>}
                  </div>
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}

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
          Mira también las <a href="/bajas-de-precio" className="text-emerald-800 underline">casas que bajaron de precio</a> esta semana.
        </p>
        <p className="mt-8 text-xs leading-relaxed text-slate-500">
          Catherine Gomez Realtors Group · Florida. Números estimados con fines informativos; no son una oferta de préstamo, una
          tasación ni una promesa de rentabilidad. La renta es la mediana de rentas publicadas en el MLS para propiedades
          parecidas; impuestos, seguro, gastos y la tasa son supuestos. Información del MLS considerada confiable pero no
          garantizada; precios y disponibilidad pueden cambiar. Consulta a tu prestamista, contador y abogado antes de invertir.
        </p>
      </section>
    </main>
  )
}
