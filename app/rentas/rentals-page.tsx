/**
 * Shared body of /rentas and /rentas/[city]: hero, form, how it works, FAQ
 * (mirrored into FAQPage JSON-LD for answer engines) and links to the other
 * cities. Copy follows fair housing rules: it describes homes and the process,
 * never who may or may not live there.
 */

import { prisma } from "@/lib/prisma"
import { SOFLA_CITIES, type SoflaCity } from "@/lib/sofla-cities"
import RentalForm from "./rental-form"
import SpeakableLd from "@/components/public/speakable-ld"

export const BASE = "https://www.catherinegomezrealtor.com"

export function rentalFaq(place: string): [string, string][] {
  return [
    [
      `¿Qué necesito para rentar un apartamento o casa en ${place}?`,
      "Normalmente: una identificación con foto, comprobantes de ingreso (talones de pago, carta de empleo o estados de cuenta), la solicitud del propietario o de la asociación, y el pago de la revisión de crédito y antecedentes. Muchos propietarios piden que el ingreso mensual sea unas 3 veces la renta. Cada propiedad pone sus propios requisitos; te los confirmamos antes de aplicar.",
    ],
    [
      "¿Cuánto dinero necesito para mudarme?",
      "Lo más común es el primer mes de renta más un depósito de seguridad, y en algunos casos también el último mes. Si el edificio tiene asociación (condominio o HOA) puede haber una tarifa de aplicación aparte. Te damos el total exacto de cada opción antes de que decidas.",
    ],
    [
      "¿Puedo rentar si tengo poco historial de crédito o soy nuevo en Estados Unidos?",
      "Muchas veces sí. Algunos propietarios aceptan un depósito mayor, un fiador (co-signer) o pruebas de ahorro en lugar de un historial de crédito largo. Cuéntanos tu caso y buscamos las opciones donde tu solicitud tiene más posibilidades.",
    ],
    [
      "¿Cuánto me cuesta que Catherine me ayude a buscar renta?",
      "En muchas rentas de South Florida la comisión del agente la paga el propietario, así que para ti no tiene costo. Si en alguna propiedad no fuera así, te lo decimos por adelantado, antes de que apliques.",
    ],
    [
      "¿Aceptan mascotas?",
      "Depende de cada propiedad y de las reglas de la asociación: algunas aceptan mascotas con un depósito o cuota mensual, otras no. Dinos qué mascota tienes y filtramos las opciones. Los animales de asistencia y de apoyo emocional se rigen por las leyes de vivienda justa y no se tratan como mascotas.",
    ],
    [
      "¿Cómo funciona la búsqueda?",
      "Llenas el formulario de esta página en un minuto, te contactamos con opciones disponibles que encajan con tu presupuesto, habitaciones y fecha de mudanza, coordinamos las visitas y te acompañamos en la solicitud hasta la firma del contrato. Atención en español y en inglés.",
    ],
  ]
}

export async function RentalsPage({ city }: { city?: SoflaCity }) {
  const place = city ? `${city.name}, FL` : "South Florida"
  const pageUrl = city ? `${BASE}/rentas/${city.slug}` : `${BASE}/rentas`
  const faq = rentalFaq(place)

  const config = await prisma.aIConfig.findFirst().catch(() => null)
  const phone = config?.realtorPhone || "305-283-0872"
  const waDigits = phone.replace(/\D/g, "")
  const waUrl = `https://wa.me/${waDigits.length === 10 ? `1${waDigits}` : waDigits}?text=${encodeURIComponent(
    `Hola, busco una renta en ${place}.`,
  )}`

  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "RealEstateAgent",
        "@id": `${BASE}#agent`,
        name: "Catherine Gomez Realtors Group",
        url: BASE,
        telephone: phone,
        email: "info@catherinegomezrealtor.com",
        areaServed: city
          ? [`${city.name}, Florida`, `${city.county} County, Florida`]
          : ["Miami-Dade, Florida", "Broward, Florida", "Palm Beach, Florida"],
        knowsLanguage: ["es", "en"],
      },
      {
        "@type": "Service",
        name: `Búsqueda de rentas en ${place}`,
        serviceType: "Real estate rental search",
        url: pageUrl,
        inLanguage: "es",
        areaServed: city ? `${city.name}, ${city.county} County, Florida` : "South Florida",
        provider: { "@id": `${BASE}#agent` },
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Inicio", item: BASE },
          { "@type": "ListItem", position: 2, name: "Rentas", item: `${BASE}/rentas` },
          ...(city ? [{ "@type": "ListItem", position: 3, name: city.name, item: pageUrl }] : []),
        ],
      },
      {
        "@type": "FAQPage",
        mainEntity: faq.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })),
      },
    ],
  }

  return (
    <main className="min-h-screen bg-slate-50 text-slate-900">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <SpeakableLd url={pageUrl} />

      <header className="bg-gradient-to-b from-teal-900 to-teal-800 px-4 pb-10 pt-10 text-white sm:pt-14">
        <div className="mx-auto max-w-3xl">
          <nav aria-label="Ruta" className="text-xs text-teal-200">
            <a href="/" className="hover:underline">Inicio</a> · <a href="/rentas" className="hover:underline">Rentas</a>
            {city && <> · <span>{city.name}</span></>}
          </nav>
          <h1 className="mt-3 text-3xl font-bold leading-tight sm:text-4xl">
            Rentas en {city ? city.name : "Miami y South Florida"}: apartamentos y casas disponibles
          </h1>
          <p className="mt-3 text-lg text-teal-50/90">
            Dinos qué buscas y te enviamos opciones de renta {city ? `en ${city.name} (${city.county} County)` : "en Miami-Dade, Broward y Palm Beach"} que
            encajan con tu presupuesto. Te acompañamos en las visitas y la solicitud, en español.
          </p>
        </div>
      </header>

      <section className="mx-auto -mt-4 max-w-3xl px-4" aria-labelledby="form-title">
        <h2 id="form-title" className="sr-only">Solicita opciones de renta</h2>
        <RentalForm citySlug={city?.slug} cityName={city?.name} waUrl={waUrl} />
      </section>

      <section className="mx-auto max-w-3xl px-4 py-12">
        <h2 className="text-2xl font-semibold">Cómo te ayudamos a rentar{city ? ` en ${city.name}` : ""}</h2>
        <ol className="mt-5 grid gap-4 sm:grid-cols-3">
          {[
            ["1. Cuéntanos qué buscas", "Habitaciones, presupuesto y fecha de mudanza. Un minuto."],
            ["2. Recibe opciones", "Te enviamos rentas disponibles que encajan, con el costo total para mudarte."],
            ["3. Visita y aplica", "Coordinamos las visitas y te guiamos en la solicitud hasta firmar."],
          ].map(([t, d]) => (
            <li key={t} className="rounded-2xl bg-white p-5 ring-1 ring-slate-200">
              <h3 className="font-semibold text-slate-900">{t}</h3>
              <p className="mt-1 text-sm text-slate-600">{d}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="mx-auto max-w-3xl px-4 pb-12" aria-labelledby="faq-title">
        <h2 id="faq-title" className="text-2xl font-semibold">Preguntas frecuentes sobre rentar en {place}</h2>
        <div className="mt-5 space-y-3">
          {faq.map(([q, a]) => (
            <details key={q} className="rounded-2xl bg-white p-5 ring-1 ring-slate-200">
              <summary className="cursor-pointer font-medium text-slate-900">{q}</summary>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">{a}</p>
            </details>
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-3xl px-4 pb-12">
        <h2 className="text-lg font-semibold">Rentas en otras ciudades de South Florida</h2>
        <div className="mt-3 flex flex-wrap gap-2">
          {SOFLA_CITIES.filter(c => c.slug !== city?.slug).map(c => (
            <a key={c.slug} href={`/rentas/${c.slug}`}
              className="rounded-full border border-teal-200 bg-white px-3 py-1.5 text-xs text-teal-800 hover:bg-teal-50">
              Rentas en {c.name}
            </a>
          ))}
        </div>
        <p className="mt-6 text-sm text-slate-600">
          ¿Quieres comprar en vez de rentar? <a href={city ? `/comprar/${city.slug}` : "/homes"} className="text-teal-800 underline">
            Ver casas en venta{city ? ` en ${city.name}` : ""}</a> o compara <a href="/renta-o-compra" className="text-teal-800 underline">tu renta con el pago de una casa propia</a>.
        </p>
      </section>

      <footer className="border-t border-slate-200 bg-white px-4 py-6 text-center text-xs text-slate-500">
        Catherine Gomez Realtors Group · {phone} · Igualdad de oportunidades de vivienda (Equal Housing Opportunity).
      </footer>
    </main>
  )
}
