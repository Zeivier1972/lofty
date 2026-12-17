export const dynamic = "force-dynamic"

import type { Metadata } from "next"
import { prisma } from "@/lib/prisma"
import Finder from "./finder"
import SpeakableLd from "@/components/public/speakable-ld"

/**
 * /ayuda-pago-inicial — down-payment help finder for South Florida buyers
 * (Spanish). Seven one-tap questions → the kinds of help to ask about first,
 * shown with no form in front; then "check my case" saves the lead and opens
 * Catherine's calendar.
 *
 * Content rule: no amounts, income limits, rates or deadlines — they change by
 * county and during the year. Programs are described by type; the lender
 * confirms eligibility and funding.
 */

const BASE = "https://www.catherinegomezrealtor.com"
const PAGE_URL = `${BASE}/ayuda-pago-inicial`

const TITLE = "Ayuda para el pago inicial en Florida: encuentra programas para tu primera casa | Catherine Gomez"
const DESCRIPTION =
  "Buscador gratis en español: responde 7 preguntas y descubre qué ayudas para el pago inicial y los gastos de cierre revisar en Miami-Dade, Broward y Palm Beach — programas del estado, del condado, Hometown Heroes, VA, FHA con regalo de familia y más."

export const metadata: Metadata = {
  metadataBase: new URL(BASE),
  title: TITLE,
  description: DESCRIPTION,
  keywords: [
    "ayuda para el pago inicial Florida",
    "asistencia pago inicial Miami",
    "programas para comprar primera casa Florida",
    "down payment assistance Miami-Dade",
    "Florida Hometown Heroes en español",
    "ayuda gastos de cierre Florida",
    "programa primera vivienda Broward",
    "comprar casa sin dinero para la entrada",
    "préstamo VA sin pago inicial",
    "realtor que habla español Miami",
  ],
  alternates: { canonical: PAGE_URL },
  openGraph: {
    title: "¿No tienes para la entrada? Encuentra ayuda para el pago inicial en Florida",
    description: "Buscador gratis en español: 7 preguntas y ves qué programas de ayuda revisar para tu primera casa.",
    url: PAGE_URL,
    type: "website",
    siteName: "Catherine Gomez Realtor",
    locale: "es_US",
  },
  twitter: {
    card: "summary_large_image",
    title: "¿No tienes para la entrada? Encuentra ayuda para el pago inicial en Florida",
    description: "Buscador gratis en español: qué programas de ayuda revisar para tu primera casa.",
  },
}

const FAQ: [string, string][] = [
  [
    "¿Existe ayuda para el pago inicial en Florida?",
    "Sí. Hay programas del estado (a través de Florida Housing), de los condados como Miami-Dade, Broward y Palm Beach, y de algunas ciudades, que ayudan con el pago inicial y los gastos de cierre a compradores de primera vez. La mayoría funciona como un segundo préstamo a 0% o diferido que se paga al vender o refinanciar, y algunos son subsidios que no se devuelven. Cada uno tiene límites de ingreso, de precio y de crédito.",
  ],
  [
    "¿Quién califica para la ayuda de pago inicial?",
    "Normalmente compradores de primera vez (no haber sido dueño de vivienda en los últimos 3 años) que vivirán en la casa, con ingreso dentro del límite de su condado para el tamaño de su hogar, un puntaje de crédito mínimo que fija el prestamista y un curso de educación para compradores. Los veteranos y algunas zonas tienen excepciones a la regla de primera vez.",
  ],
  [
    "¿Qué es Florida Hometown Heroes?",
    "Es un programa del estado de Florida para personas que trabajan tiempo completo para un empleador en Florida —maestros, personal de salud, policías, bomberos y muchas otras ocupaciones— que compran su primera casa. Ayuda con el pago inicial y los gastos de cierre. Abre por rondas y los fondos se pueden agotar, así que un prestamista participante confirma si hay fondos en ese momento.",
  ],
  [
    "¿Tengo que devolver la ayuda para el pago inicial?",
    "Depende del programa. Muchos son segundos préstamos sin pagos mensuales que se devuelven al vender, refinanciar o dejar de vivir en la casa; otros se perdonan después de cierto número de años, y algunos son subsidios que no se devuelven. Pregunta siempre cuál es tu caso antes de firmar.",
  ],
  [
    "¿Puedo usar dinero regalado por mi familia para la entrada?",
    "Sí. Con un préstamo FHA y con muchos préstamos convencionales, todo o parte del pago inicial puede ser un regalo de un familiar, documentado con una carta de regalo y el rastro del dinero. También puedes pedir en la oferta que el vendedor pague parte de tus gastos de cierre.",
  ],
  [
    "¿Hay ayuda para el pago inicial si tengo ITIN?",
    "Los programas de gobierno casi siempre piden número de seguro social. Con ITIN hay préstamos de bancos y prestamistas privados, normalmente con más entrada; el regalo de familia y los aportes del vendedor al cierre pueden ayudar a reducir lo que necesitas.",
  ],
  [
    "¿El buscador me dice si califico?",
    "No. Te dice qué tipos de ayuda vale la pena revisar según tus respuestas. Los requisitos y los fondos cambian durante el año; solo un prestamista participante confirma si calificas y cuánto recibirías.",
  ],
]

export default async function AyudaPagoInicialPage() {
  const config = await prisma.aIConfig.findFirst().catch(() => null)
  const phone = config?.realtorPhone || "305-283-0872"
  const waDigits = phone.replace(/\D/g, "")
  const whatsappUrl = `https://wa.me/${waDigits.length === 10 ? `1${waDigits}` : waDigits}?text=${encodeURIComponent(
    "Hola, quiero saber qué ayuda para el pago inicial me aplica para comprar mi casa.",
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
        areaServed: ["Miami-Dade, Florida", "Broward, Florida", "Palm Beach, Florida", "Florida, USA"],
        knowsLanguage: ["es", "en"],
      },
      {
        "@type": "WebApplication",
        name: "Buscador de ayuda para el pago inicial en Florida",
        url: PAGE_URL,
        applicationCategory: "FinanceApplication",
        operatingSystem: "Web",
        inLanguage: "es",
        offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
        provider: { "@id": `${BASE}#agent` },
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
      <SpeakableLd url={PAGE_URL} />

      <header className="bg-gradient-to-b from-indigo-950 to-indigo-900 px-4 pb-24 pt-10 text-white sm:pt-14">
        <div className="mx-auto max-w-3xl text-center">
          <p className="text-xs font-semibold uppercase tracking-[0.22em] text-indigo-200">Buscador gratis · Sur de la Florida</p>
          <h1 className="mt-4 text-3xl font-bold leading-tight sm:text-5xl">Ayuda para el pago inicial: encuentra la tuya</h1>
          <p className="mx-auto mt-4 max-w-2xl text-base text-indigo-50 sm:text-lg">
            ¿Lo que te frena es la entrada? Responde 7 preguntas y mira qué programas del estado, del condado y de préstamo
            vale la pena revisar para tu primera casa. En español, sin registrarte.
          </p>
        </div>
      </header>

      <section className="mx-auto -mt-16 max-w-2xl px-4" aria-label="Buscador">
        <Finder whatsappUrl={whatsappUrl} />
      </section>

      <section className="mx-auto mt-16 max-w-3xl px-4">
        <h2 className="text-2xl font-bold sm:text-3xl">Los tipos de ayuda que existen</h2>
        <ul className="mt-4 space-y-3 text-slate-700">
          <li><strong>Del estado (Florida Housing):</strong> ayuda para la entrada y el cierre con un prestamista participante, para compradores de primera vez dentro de los límites de ingreso de su condado.</li>
          <li><strong>Florida Hometown Heroes:</strong> para quienes trabajan tiempo completo en Florida y compran su primera casa, cuando hay fondos.</li>
          <li><strong>Del condado y la ciudad:</strong> Miami-Dade, Broward, Palm Beach y algunas ciudades tienen sus propios programas, que a veces se combinan con los del estado.</li>
          <li><strong>Del préstamo:</strong> VA sin entrada para veteranos, FHA con 3.5% que acepta regalo de familia, y aportes del vendedor a los gastos de cierre.</li>
        </ul>
        <p className="mt-4 text-slate-700">
          ¿Quieres ver los números? Calcula <a href="/renta-o-compra" className="text-indigo-800 underline">si te conviene rentar o comprar</a>{" "}
          o <a href="/primera-casa" className="text-indigo-800 underline">cuánta casa puedes comprar con tu ingreso</a>.
        </p>
      </section>

      <section className="mx-auto mt-16 max-w-3xl px-4" aria-labelledby="faq">
        <h2 id="faq" className="text-2xl font-bold sm:text-3xl">Preguntas frecuentes</h2>
        <div className="mt-6 space-y-3">
          {FAQ.map(([q, ans]) => (
            <details key={q} className="group rounded-xl bg-white p-5 shadow-sm ring-1 ring-black/5">
              <summary className="cursor-pointer list-none font-semibold text-slate-900"><h3 className="inline">{q}</h3></summary>
              <p className="mt-3 text-slate-700">{ans}</p>
            </details>
          ))}
        </div>
      </section>

      <section className="mx-auto mt-16 max-w-3xl px-4 pb-20 text-center">
        <h2 className="text-2xl font-bold">¿Prefieres preguntarnos directamente?</h2>
        <p className="mt-2 text-slate-600">Escríbenos por WhatsApp y te respondemos en español.</p>
        <a href={whatsappUrl} target="_blank" rel="noopener noreferrer" className="mt-5 inline-flex rounded-xl bg-indigo-700 px-6 py-3 font-semibold text-white hover:bg-indigo-800">
          Escribir por WhatsApp
        </a>
        <p className="mt-10 text-xs leading-relaxed text-slate-500">
          Catherine Gomez Realtors Group · Florida. Esta página es informativa: no es una oferta de crédito, una pre-aprobación
          ni una determinación de elegibilidad. Los programas de asistencia están sujetos a requisitos, límites y disponibilidad
          de fondos, y los confirma un prestamista participante.
        </p>
      </section>
    </main>
  )
}
