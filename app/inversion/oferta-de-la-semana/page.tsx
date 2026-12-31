export const dynamic = "force-dynamic"

import type { Metadata } from "next"
import { prisma } from "@/lib/prisma"
import { getPublishedDeal, DEAL_ASSUMPTIONS, ZONES, zoneFor, type DealRow } from "@/lib/investor-deal"
import { BAND_LEGEND } from "@/lib/investment-analysis"
import DealSubscribeForm from "./subscribe-form"
import SpeakableLd from "@/components/public/speakable-ld"

const BASE = "https://www.catherinegomezrealtor.com"
const URL_ = `${BASE}/inversion/oferta-de-la-semana`
const TITLE = "Oferta de inversión de la semana en Miami y el Sur de la Florida | Catherine Gomez Realtor"
const DESCRIPTION =
  "Cada semana Catherine Gomez selecciona oportunidades de inversión en el Sur de la Florida: una casa para flujo de caja, una para equilibrio y un proyecto de preconstrucción, con renta, cap rate, flujo con 25% y 35% de inicial y filtros contra riesgos. Gratis por correo."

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
    description: "Flujo de caja, equilibrio y valorización: las oportunidades de la semana seleccionadas por Catherine, con los números.",
    url: URL_,
    type: "website",
    siteName: "Catherine Gomez Realtor",
    locale: "es_US",
  },
  twitter: {
    card: "summary_large_image",
    title: "Oferta de inversión de la semana · Sur de la Florida",
    description: "Renta estimada, cap rate y flujo de caja de las oportunidades de la semana, seleccionadas por Catherine.",
  },
}

const usd = (n: number) => (n < 0 ? "−$" : "$") + Math.abs(Math.round(n)).toLocaleString("en-US")
const A = DEAL_ASSUMPTIONS
const pctTxt = (x: number) => `${Math.round(x * 1000) / 10}%`

const CASHFLOW_ZONES = ZONES.filter(z => z.strategy === "cashflow").map(z => z.city).join(", ")
const BALANCED_ZONES = ZONES.filter(z => z.strategy === "balanced").map(z => z.city).join(", ")

const FAQ: [string, string][] = [
  [
    "¿Cómo se eligen las oportunidades de inversión de la semana?",
    `Cada lunes revisamos en el MLS las casas, townhouses y condominios en venta entre ${usd(A.minPrice)} y ${usd(A.maxPrice)} en las zonas del Sur de la Florida donde la renta tiene más posibilidades de cubrir los gastos. Para flujo de caja buscamos en ${CASHFLOW_ZONES}; para equilibrio, en ${BALANCED_ZONES}. Calculamos la renta, los gastos y el retorno de cada una, descartamos las que traen riesgos, y Catherine revisa y aprueba la selección antes de publicarla.`,
  ],
  [
    "¿Qué propiedades descartan para proteger al inversionista?",
    "Condominios construidos antes del 2000 (las inspecciones obligatorias de la Florida después de Surfside están trayendo cuotas especiales grandes en edificios viejos), propiedades donde la asociación (HOA) se come más del 20% de la renta, las que tienen menos de 5 rentas comparables, las que no se pueden rentar, las de 55+, subastas, casas que necesitan reconstrucción y anuncios que mencionan cuotas especiales.",
  ],
  [
    "¿Qué es el cap rate y qué es un buen cap rate en Miami?",
    `El cap rate es la ganancia neta anual de la renta (después de gastos, antes de la hipoteca) dividida entre el precio. Sirve para comparar propiedades sin importar cómo las financies. Como referencia usamos: ${BAND_LEGEND.capRate}. En la costa de Miami-Dade y Broward es común ver cap rates más bajos que en el sur de Miami-Dade o en Palm Beach, porque los precios son altos en relación con la renta.`,
  ],
  [
    "¿De dónde sale la renta estimada?",
    `Es la mediana de las rentas que están publicadas ahora mismo en el MLS para propiedades con las mismas habitaciones en la misma ciudad (y del mismo tipo, condo o casa, cuando hay suficientes), con un mínimo de ${A.minComps} comparables. Quitamos las más caras y las más baratas para que las rentas amuebladas o de temporada no inflen el número. Es una estimación: antes de comprar conviene revisar comparables de esa calle o ese edificio.`,
  ],
  [
    "¿Qué gastos incluyen los números?",
    `Vacancia (${pctTxt(A.vacancyPct)} de la renta), administración (${pctTxt(A.managementPct)}), mantenimiento (${pctTxt(A.maintenancePct)}), la cuota de la asociación (HOA) publicada en el MLS, impuestos a la propiedad estimados en ${pctTxt(A.taxPct)} del precio al año y seguro estimado según el tipo y la edad (${usd(A.insuranceCondoMonthly)}/mes en condominio, ${usd(A.insuranceTownhouseMonthly)}/mes en townhouse y de ${usd(A.insuranceHouseNewMonthly)} a ${usd(A.insuranceHouseOldMonthly)}/mes en casa). El flujo de caja se muestra con ${pctTxt(A.downPct)} y con ${pctTxt(A.foreignDownPct)} de inicial y una tasa ilustrativa de ${A.ratePct}% a ${A.years} años; no es una tasa actual ni una oferta de préstamo.`,
  ],
  [
    "¿Puedo invertir si vivo fuera de Estados Unidos?",
    `Sí. Una persona extranjera puede comprar propiedades en Florida, al contado o con préstamos para extranjeros (foreign national), que suelen pedir ${pctTxt(A.foreignDownPct)} o más de inicial; por eso mostramos el flujo con ${pctTxt(A.foreignDownPct)} y el retorno comprando de contado. Catherine trabaja con inversionistas de Latinoamérica y te conecta con prestamistas, abogados y contadores que conocen el proceso.`,
  ],
  [
    "¿Cuánto cuesta recibir las oportunidades cada semana?",
    "Nada. Te llegan por correo cuando Catherine aprueba la selección de la semana y puedes cancelar con un clic. Si una propiedad te interesa, Catherine revisa contigo los comparables de renta, la asociación, el seguro real y el financiamiento antes de ofertar.",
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
          <th scope="row" className="py-2 text-left font-bold text-emerald-800">Flujo de caja ({pctTxt(A.downPct)} inicial)</th>
          <td className={`py-2 text-right font-bold ${d.cashFlow >= 0 ? "text-emerald-700" : "text-rose-700"}`}>{usd(d.cashFlow)}/mes</td>
        </tr>
        <tr>
          <th scope="row" className="py-2 text-left font-semibold text-slate-700">Flujo de caja ({pctTxt(A.foreignDownPct)} inicial)</th>
          <td className={`py-2 text-right font-semibold ${d.cashFlow35 >= 0 ? "text-emerald-700" : "text-rose-700"}`}>{usd(d.cashFlow35)}/mes</td>
        </tr>
      </tbody>
    </table>
  )
}

function DealSection({ d, label, blurb }: { d: DealRow; label: string; blurb: string }) {
  const zone = zoneFor(d.city)
  return (
    <article id={d.key} className="overflow-hidden rounded-2xl bg-white shadow-lg ring-1 ring-black/5" aria-label={`${label}: ${d.address}`}>
      <div className="grid md:grid-cols-2">
        <a href={`/homes/${encodeURIComponent(d.key)}`} className="relative block aspect-[4/3] bg-slate-200 md:aspect-auto">
          {d.photo && <img src={d.photo} alt={`${d.subType || "Casa"} en venta en ${d.address}, ${d.city}: propiedad de inversión`} className="h-full w-full object-cover" />}
          <span className="absolute left-3 top-3 rounded-full bg-emerald-700 px-3 py-1 text-xs font-bold text-white">{label}</span>
        </a>
        <div className="p-5 sm:p-7">
          <p className="text-sm text-slate-500">{blurb}</p>
          <p className="mt-2 text-3xl font-bold">{usd(d.price)}</p>
          <h3 className="mt-1 text-lg font-semibold text-slate-800">{d.address}</h3>
          <p className="text-sm text-slate-500">
            {[d.subType, `${d.beds} hab`, d.baths ? `${d.baths} baños` : "", d.sqft ? `${d.sqft.toLocaleString("en-US")} pies²` : "", d.yearBuilt ? `construida en ${d.yearBuilt}` : ""].filter(Boolean).join(" · ")}
          </p>
          <div className="mt-5 grid grid-cols-2 gap-3">
            <Metric label="Renta estimada" value={`${usd(d.rent)}/mes`} sub={`${d.rentComps} ${d.rentSource === "leased" ? "rentas alquiladas" : "rentas parecidas"}: ${usd(d.rentLow)}–${usd(d.rentHigh)}`} />
            <Metric label="Cap rate estimado" value={`${d.capRate}%`} sub={d.capBand} strong />
            <Metric label="Comprando de contado" value={`${d.cashReturn}%`} sub="retorno anual estimado" />
            <Metric label={`Flujo con ${pctTxt(A.downPct)}`} value={`${usd(d.cashFlow)}/mes`} sub={`con ${pctTxt(A.foreignDownPct)}: ${usd(d.cashFlow35)}/mes`} />
          </div>
          <p className="mt-3 text-sm text-slate-600">Efectivo para cerrar: <strong>{usd(d.cashNeeded)}</strong> ({pctTxt(A.downPct)}) · <strong>{usd(d.cashNeeded35)}</strong> ({pctTxt(A.foreignDownPct)})</p>
          {d.cashFlow < 0 && (
            <p className="mt-3 rounded-lg bg-rose-50 p-3 text-sm text-rose-900">Ojo: con préstamo y {pctTxt(A.downPct)} de inicial la renta no cubre la hipoteca. Tiene sentido para quien compra de contado o pone más de la mitad, buscando valorización.</p>
          )}
          <a href={`/homes/${encodeURIComponent(d.key)}`} className="mt-5 inline-flex w-full items-center justify-center rounded-xl bg-emerald-700 px-5 py-3 font-semibold text-white hover:bg-emerald-800">
            Ver la propiedad y las fotos
          </a>
          {d.office && <p className="mt-3 truncate text-[10px] text-slate-400">Cortesía de {d.office}</p>}
        </div>
      </div>
      <div className="grid gap-6 border-t border-slate-100 p-5 sm:p-7 md:grid-cols-2">
        <div>
          <h4 className="text-base font-bold">Cómo salen los números (por mes, estimado)</h4>
          <div className="mt-3"><Breakdown d={d} /></div>
        </div>
        {zone && (
          <div className="rounded-xl bg-emerald-50 p-4 text-sm text-emerald-950 self-start">
            <h4 className="font-bold">Por qué {zone.city}</h4>
            <p className="mt-1">{zone.why}</p>
          </div>
        )}
      </div>
    </article>
  )
}

export default async function InvestorDealPage() {
  const [weekly, config] = await Promise.all([getPublishedDeal(), prisma.aIConfig.findFirst().catch(() => null)])
  const phone = config?.realtorPhone || "305-283-0872"
  const agentFirst = (config?.realtorName || "Catherine").split(" ")[0]
  const cashflow = weekly?.cashflow?.[0] || null
  const balanced = weekly?.balanced?.[0] || null
  const project = weekly?.project || null
  const deals = [cashflow, balanced].filter(Boolean) as DealRow[]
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
            name: "Oportunidades de inversión de la semana en el Sur de la Florida",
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
      <SpeakableLd url={URL_} />

      <header className="bg-gradient-to-b from-emerald-950 to-emerald-800 px-4 pb-16 pt-10 text-white sm:pt-14">
        <div className="mx-auto max-w-4xl text-center">
          <p className="text-xs font-semibold uppercase tracking-[0.22em] text-emerald-200">
            Para inversionistas · Miami-Dade · Broward · Palm Beach{weekOf ? ` · Semana del ${weekOf}` : ""}
          </p>
          <h1 className="mt-4 text-3xl font-bold leading-tight sm:text-5xl">Oportunidades de inversión de la semana</h1>
          <p className="mx-auto mt-4 max-w-2xl text-base text-emerald-50 sm:text-lg">
            Seleccionadas por {agentFirst} Gómez en las zonas del Sur de la Florida donde los números de alquiler tienen sentido:
            una para flujo de caja, una para equilibrio y un proyecto para valorización, con todos los números a la vista.
          </p>
        </div>
      </header>

      <div className="mx-auto -mt-8 max-w-5xl space-y-8 px-4">
        {weekly?.note && (
          <div className="rounded-2xl bg-white p-5 shadow-lg ring-1 ring-black/5">
            <p className="text-sm font-bold text-emerald-800">Nota de {agentFirst}</p>
            <p className="mt-1 whitespace-pre-line text-slate-800">{weekly.note}</p>
          </div>
        )}
        {cashflow && <DealSection d={cashflow} label="💵 Flujo de caja" blurb="Para que la renta pague la hipoteca y deje algo cada mes." />}
        {balanced && <DealSection d={balanced} label="⚖️ Equilibrio" blurb="Casa más nueva en zona estable: menos flujo, más valorización." />}
        {project && (
          <article className="overflow-hidden rounded-2xl bg-white shadow-lg ring-1 ring-black/5" aria-label={`Valorización: ${project.name}`}>
            <div className="grid md:grid-cols-2">
              <a href={project.href} className="relative block aspect-[4/3] bg-slate-200 md:aspect-auto">
                <img src={project.img} alt={project.alt} className="h-full w-full object-cover" />
                <span className="absolute left-3 top-3 rounded-full bg-emerald-700 px-3 py-1 text-xs font-bold text-white">📈 Valorización</span>
              </a>
              <div className="p-5 sm:p-7">
                <p className="text-sm text-slate-500">Preconstrucción con plan de pagos, para crecer el capital a mediano plazo.</p>
                <h3 className="mt-2 text-2xl font-bold">{project.name}</h3>
                <p className="text-sm text-slate-500">{project.place} · <strong className="text-emerald-700">{project.highlight}</strong></p>
                <p className="mt-3 text-slate-700">{project.summary}</p>
                <a href={project.href} className="mt-5 inline-flex w-full items-center justify-center rounded-xl bg-emerald-700 px-5 py-3 font-semibold text-white hover:bg-emerald-800">Ver precios, plan de pagos y fotos</a>
              </div>
            </div>
          </article>
        )}
        {!weekly && (
          <p className="rounded-2xl bg-white p-8 text-center text-slate-600 shadow-lg ring-1 ring-black/5">
            Estamos preparando la selección de esta semana. Suscríbete abajo y te llega por correo en cuanto {agentFirst} la apruebe.
          </p>
        )}
        <div className="rounded-2xl bg-blue-50 p-5 text-sm text-blue-950 ring-1 ring-blue-100">
          <h2 className="text-base font-bold">🛡️ Cómo protegemos al inversionista</h2>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            <li>Sin condominios construidos antes del 2000: las inspecciones obligatorias de la Florida están trayendo cuotas especiales grandes en edificios viejos.</li>
            <li>Sin propiedades donde la asociación (HOA) se come más del 20% de la renta.</li>
            <li>La renta sale de al menos {A.minComps} alquileres comparables en la misma ciudad.</li>
            <li>Antes de ofertar en un condominio pedimos la inspección de seguridad del edificio, el estudio de reservas (SIRS) y si hay cuotas especiales aprobadas.</li>
          </ul>
        </div>
      </div>

      <section className="mx-auto mt-10 max-w-2xl px-4" aria-label="Suscripción a la oferta semanal">
        <DealSubscribeForm />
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
