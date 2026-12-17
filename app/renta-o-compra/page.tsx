export const dynamic = "force-dynamic"

import type { Metadata } from "next"
import { prisma } from "@/lib/prisma"
import { RVB, compareRentBuy, priceForRent, usd } from "@/lib/rent-vs-buy"
import Calculator from "./calculator"
import SpeakableLd from "@/components/public/speakable-ld"

/**
 * /renta-o-compra — "¿Me conviene rentar o comprar?" calculator for renters in
 * South Florida (Spanish). The answer shows as they type, no form first; the
 * form after it offers homes at that price and Catherine's calendar. Leads are
 * tagged "Renta vs Compra" and the renters → buyers job follows up 3 days
 * later with real homes for sale near their price.
 *
 * Content rule (same as /primera-casa): no current-rate claims, no program
 * amounts or deadlines. Every number is an estimate and says so.
 */

const BASE = "https://www.catherinegomezrealtor.com"
const PAGE_URL = `${BASE}/renta-o-compra`

const TITLE = "¿Rentar o comprar casa en Miami? Calculadora renta vs. compra en Florida | Catherine Gomez"
const DESCRIPTION =
  "Calculadora gratis en español: compara lo que pagas de renta con lo que pagarías por una casa propia en Miami, Broward y el Sur de la Florida. Descubre qué casa podrías pagar con tu renta, cuánto necesitas de entrada y en cuántos años comprar te sale mejor."

export const metadata: Metadata = {
  metadataBase: new URL(BASE),
  title: TITLE,
  description: DESCRIPTION,
  keywords: [
    "rentar o comprar casa",
    "me conviene rentar o comprar",
    "calculadora renta vs compra",
    "rentar o comprar en Miami",
    "con lo que pago de renta puedo comprar una casa",
    "comprar casa en vez de rentar Florida",
    "pago mensual casa Miami",
    "comprar primera casa Florida",
    "préstamo FHA 3.5% Florida",
    "realtor que habla español Miami",
    "rent vs buy calculator Miami",
  ],
  alternates: { canonical: PAGE_URL },
  openGraph: {
    title: "¿Rentar o comprar? Con lo que pagas de renta podrías tener tu casa",
    description: "Calculadora gratis en español para el Sur de la Florida: tu renta vs. una casa propia, año por año.",
    url: PAGE_URL,
    type: "website",
    siteName: "Catherine Gomez Realtor",
    locale: "es_US",
    // opengraph-image.tsx / twitter-image.tsx generate the 1200x630 card.
  },
  twitter: {
    card: "summary_large_image",
    title: "¿Rentar o comprar? Con lo que pagas de renta podrías tener tu casa",
    description: "Calculadora gratis en español: tu renta vs. una casa propia en el Sur de la Florida.",
  },
}

export default async function RentaOCompraPage() {
  const config = await prisma.aIConfig.findFirst().catch(() => null)
  const phone = config?.realtorPhone || "305-283-0872"
  const waDigits = phone.replace(/\D/g, "")
  const whatsappUrl = `https://wa.me/${waDigits.length === 10 ? `1${waDigits}` : waDigits}?text=${encodeURIComponent(
    "Hola, estoy rentando y quiero saber si me conviene comprar una casa.",
  )}`

  // A worked example for the FAQ and the AI answer engines, computed with the
  // same math the calculator uses so the page never contradicts itself.
  const exRent = 2500
  const exPrice = priceForRent(exRent)
  const ex = compareRentBuy({ rent: exRent, price: exPrice, years: 5 })
  const rate = RVB.ratePct

  const FAQ: [string, string][] = [
    [
      "¿Me conviene más rentar o comprar casa en Miami?",
      `Depende sobre todo de cuántos años piensas quedarte. Al comprar pagas más al principio (entrada, gastos de cierre, impuestos y seguro), pero cada mes una parte del pago reduce lo que debes y la casa puede subir de valor. Si te quedas pocos años, rentar suele salir más barato; mientras más años te quedas, más probable es que comprar salga mejor. La calculadora de esta página hace la cuenta año por año con tus números.`,
    ],
    [
      "Con lo que pago de renta, ¿qué casa podría comprar?",
      `Como ejemplo, con una renta de ${usd(exRent)} al mes, el pago total de una casa de unos ${usd(exPrice)} con 3.5% de entrada (préstamo FHA) sería parecido: unos ${usd(ex.own.total)} al mes incluyendo capital, intereses, impuestos, seguro y seguro hipotecario, con una tasa supuesta de ${rate}%. El precio exacto depende de la tasa que te dé el prestamista, de la cuota de condominio (HOA) y de tu crédito.`,
    ],
    [
      "¿Cuánto necesito ahorrado para dejar de rentar y comprar?",
      `Con un préstamo FHA, el pago inicial mínimo es del 3.5% del precio, más entre 2% y 5% de gastos de cierre. En una casa de ${usd(exPrice)}, eso son unos ${usd(ex.own.down)} de entrada y unos ${usd(ex.closing)} de cierre. Hay programas de ayuda para el pago inicial en Florida y el vendedor puede aportar a los gastos de cierre, lo que puede bajar mucho lo que necesitas.`,
    ],
    [
      "¿En cuántos años comprar sale mejor que rentar?",
      ex.breakEvenYear
        ? `En el ejemplo de ${usd(exRent)} de renta y una casa de ${usd(exPrice)}, comprar empieza a salir mejor alrededor del año ${ex.breakEvenYear}, suponiendo que la renta sube 4% al año y la casa se valoriza 3% al año. Con otros supuestos el punto cambia; en la calculadora puedes moverlos.`
        : `Depende de la tasa, de cuánto sube la renta y de cuánto se valoriza la casa. Con supuestos de 4% de aumento de renta y 3% de valorización al año, normalmente se necesitan varios años. En la calculadora puedes cambiar esos supuestos y ver el año exacto.`,
    ],
    [
      "¿Qué gastos tiene ser dueño que no tiene rentar?",
      "Impuestos a la propiedad (en Miami-Dade y Broward, cerca de 1.5% a 2% del precio al año sin exención de homestead), seguro de la casa, seguro hipotecario si das menos del 20%, cuota de condominio o HOA si aplica, y mantenimiento y reparaciones. La calculadora incluye impuestos, seguro, seguro hipotecario y HOA; el mantenimiento depende de cada casa.",
    ],
    [
      "¿Puedo comprar si tengo ITIN, crédito bajo o soy trabajador independiente?",
      "Muchas veces sí. Hay préstamos para personas con ITIN, para trabajadores independientes que demuestran ingresos con estados de cuenta, y préstamos FHA que aceptan puntajes de crédito desde 580 con 3.5% de entrada. Cada caso lo revisa un prestamista; Catherine te conecta con prestamistas que trabajan estos casos en español.",
    ],
    [
      "¿La calculadora es una pre-aprobación o una oferta de préstamo?",
      "No. Es una estimación para planear, con una tasa supuesta. La tasa y la cantidad que calificas solo te las da un prestamista después de revisar tu crédito, tus ingresos y tus documentos.",
    ],
  ]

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
        areaServed: ["Miami-Dade, Florida", "Broward, Florida", "Palm Beach, Florida", "Florida, USA"],
        knowsLanguage: ["es", "en"],
      },
      {
        "@type": "WebApplication",
        name: "Calculadora: ¿Rentar o comprar casa en el Sur de la Florida?",
        url: PAGE_URL,
        applicationCategory: "FinanceApplication",
        operatingSystem: "Web",
        inLanguage: "es",
        offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
        provider: { "@id": `${BASE}#agent` },
      },
      {
        "@type": "FAQPage",
        mainEntity: FAQ.map(([q, ans]) => ({
          "@type": "Question",
          name: q,
          acceptedAnswer: { "@type": "Answer", text: ans },
        })),
      },
    ],
  }

  return (
    <main className="min-h-screen bg-slate-50 text-slate-900">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <SpeakableLd url={PAGE_URL} />

      <header className="bg-gradient-to-b from-teal-900 to-teal-800 px-4 pb-24 pt-10 text-white sm:pt-14">
        <div className="mx-auto max-w-3xl text-center">
          <p className="text-xs font-semibold uppercase tracking-[0.22em] text-teal-200">Calculadora gratis · Sur de la Florida</p>
          <h1 className="mt-4 text-3xl font-bold leading-tight sm:text-5xl">¿Rentar o comprar? Haz la cuenta con tu renta</h1>
          <p className="mx-auto mt-4 max-w-2xl text-base text-teal-50 sm:text-lg">
            Escribe lo que pagas de renta y mira qué casa podrías pagar con lo mismo, cuánto necesitas para empezar y en
            cuántos años comprar te sale mejor. En español, sin registrarte.
          </p>
        </div>
      </header>

      <section className="mx-auto -mt-16 max-w-3xl px-4" aria-label="Calculadora">
        <Calculator ratePct={rate} whatsappUrl={whatsappUrl} />
      </section>

      <section className="mx-auto mt-16 max-w-3xl px-4">
        <h2 className="text-2xl font-bold sm:text-3xl">Cómo hacemos la cuenta</h2>
        <div className="mt-4 space-y-3 text-slate-700">
          <p>
            <strong>Rentar:</strong> sumamos tu renta de cada año, con el aumento anual que elijas (4% si no lo cambias). Ese
            dinero no regresa.
          </p>
          <p>
            <strong>Comprar:</strong> sumamos el pago inicial, los gastos de cierre (aprox. 3%) y cada pago mensual: capital e
            intereses a 30 años, impuestos a la propiedad ({Math.round(RVB.taxPct * 1000) / 10}% del precio al año), seguro de
            la casa ({Math.round(RVB.insurancePct * 1000) / 10}% al año, mínimo {usd(RVB.insuranceMinYear)}), seguro hipotecario
            si das menos del 20% y la cuota de HOA. A eso le restamos lo que te quedaría si vendieras: el valor estimado de la casa,
            menos {Math.round(RVB.sellPct * 100)}% de gastos de venta, menos lo que todavía debes. El resultado es el{" "}
            <em>costo real</em> de comprar.
          </p>
          <p>
            La tasa de {rate}% es un supuesto, no una cotización. No incluimos mantenimiento ni beneficios de impuestos como la
            exención de homestead. Úsalo para planear y confirma los números con un
            prestamista.
          </p>
        </div>
      </section>

      <section className="mx-auto mt-16 max-w-3xl px-4" aria-labelledby="faq">
        <h2 id="faq" className="text-2xl font-bold sm:text-3xl">Preguntas frecuentes</h2>
        <div className="mt-6 space-y-3">
          {FAQ.map(([q, ans]) => (
            <details key={q} className="group rounded-xl bg-white p-5 shadow-sm ring-1 ring-black/5">
              <summary className="cursor-pointer list-none font-semibold text-slate-900">
                <h3 className="inline">{q}</h3>
              </summary>
              <p className="mt-3 text-slate-700">{ans}</p>
            </details>
          ))}
        </div>
      </section>

      <section className="mx-auto mt-16 max-w-3xl px-4 pb-20 text-center">
        <h2 className="text-2xl font-bold">¿Prefieres hablarlo?</h2>
        <p className="mt-2 text-slate-600">
          Escríbenos por WhatsApp en español, o mira también{" "}
          <a href="/primera-casa" className="text-teal-800 underline">cuánta casa puedes comprar con tu ingreso</a> y{" "}
          <a href="/homes" className="text-teal-800 underline">casas en venta</a>.
        </p>
        <a
          href={whatsappUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-5 inline-flex rounded-xl bg-teal-700 px-6 py-3 font-semibold text-white hover:bg-teal-800"
        >
          Escribir por WhatsApp
        </a>
        <p className="mt-10 text-xs leading-relaxed text-slate-500">
          Catherine Gomez Realtors Group · Florida. Las cifras de esta página son estimaciones con fines informativos y no
          constituyen una oferta de crédito, una pre-aprobación ni asesoría financiera o de impuestos. Los programas de
          asistencia están sujetos a requisitos y disponibilidad de fondos.
        </p>
      </section>
    </main>
  )
}
