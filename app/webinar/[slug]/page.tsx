import type { Metadata } from "next"
import { notFound } from "next/navigation"
import Link from "next/link"
import { prisma } from "@/lib/prisma"
import { RegisterForm } from "./register-form"
import { findProject } from "@/lib/investment-projects"
import { playfairWebinar, montserratWebinar } from "@/app/fonts"
import { Countdown, StickyCta } from "./landing-client"
import SpeakableLd from "@/components/public/speakable-ld"

export const dynamic = "force-dynamic"

const BASE = "https://www.catherinegomezrealtor.com"
const OG_FALLBACK = `${BASE}/og-webinar.jpg`
const PHONE_DISPLAY = "305.283.0872"
const PHONE_E164 = "+13052830872"

/* ------------------------------------------------------------------ data --- */

async function getWebinar(slug: string) {
  return prisma.webinar.findUnique({
    where: { slug },
    select: {
      slug: true, series: true, title: true, description: true, startsAt: true,
      durationMins: true, timezone: true, language: true, status: true,
      zoomJoinUrl: true, replayUrl: true, coverImageUrl: true, projectSlug: true, autoVideoUrl: true,
    },
  })
}

/**
 * The audience is split between Miami and Colombia, which are not always the
 * same offset — Colombia does not observe DST, so the gap between them is one
 * hour for part of the year and zero for the rest. Showing one time and hoping
 * is how people miss a webinar, so both are rendered.
 */
function timesFor(startsAt: Date, tz: string) {
  const fmt = (timeZone: string) =>
    new Intl.DateTimeFormat("es-US", {
      timeZone, weekday: "long", day: "numeric", month: "long",
      hour: "numeric", minute: "2-digit", hour12: true,
    }).format(startsAt)

  const local = fmt(tz)
  const bogota = fmt("America/Bogota")
  // Only worth showing twice when they actually differ.
  const sameClock =
    new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit" }).format(startsAt) ===
    new Intl.DateTimeFormat("en-US", { timeZone: "America/Bogota", hour: "numeric", minute: "2-digit" }).format(startsAt)

  return { local, bogota, sameClock }
}

/* -------------------------------------------------------------- metadata --- */

export async function generateMetadata({ params }: { params: { slug: string } }): Promise<Metadata> {
  const w = await getWebinar(params.slug)
  if (!w) return { title: "Webinar no encontrado | Catherine Gomez Realtor" }

  const pageUrl = `${BASE}/webinar/${w.slug}`
  const when = new Intl.DateTimeFormat("es-US", {
    timeZone: w.timezone, day: "numeric", month: "long", hour: "numeric", minute: "2-digit", hour12: true,
  }).format(w.startsAt)

  const title = `${w.title} | Webinar gratis con Catherine Gomez`
  const description = `${w.description} Webinar en vivo y gratuito, ${when} (hora de Miami). Cupos limitados — reserva tu lugar.`.slice(0, 300)
  const image = w.coverImageUrl || findProject(w.projectSlug)?.og || OG_FALLBACK

  return {
    title,
    description,
    keywords: [
      "webinar inversión Miami",
      "invertir en Miami desde Colombia",
      "webinar bienes raíces Miami gratis",
      "pre-construcción Miami inversión",
      "comprar propiedad en Miami siendo extranjero",
      "renta corta Airbnb Miami inversión",
      "asesoría inmobiliaria Miami en español",
      w.title,
    ],
    alternates: { canonical: pageUrl },
    openGraph: {
      title,
      description,
      url: pageUrl,
      type: "website",
      siteName: "Catherine Gomez Realtor",
      locale: w.language === "en" ? "en_US" : "es_US",
      images: [{ url: image, width: 1200, height: 630, alt: `${w.title} — webinar de inversión en Miami` }],
    },
    twitter: { card: "summary_large_image", title, description, images: [image] },
  }
}

/* ------------------------------------------------------------------- faq --- */

/**
 * Visible Q&A, mirrored into FAQPage JSON-LD. This is the part answer engines
 * quote, so the answers are written to stand alone — someone reading the answer
 * in an AI overview, with no page around it, should still get a straight reply.
 */
function faqsFor(w: { title: string; durationMins: number; autoVideoUrl?: string | null }) {
  const auto = !!w.autoVideoUrl
  return [
    {
      q: "¿El webinar tiene costo?",
      a: auto
        ? "No. Es gratuito. Es una presentación grabada de Catherine Gomez que empieza a la hora indicada para todos, con chat en vivo donde Catherine y su asistente responden tus preguntas. Solo necesitas registrarte con tu correo para recibir el enlace de la sala."
        : "No. Es gratuito y en vivo. Solo necesitas registrarte con tu correo para recibir el enlace de Zoom.",
    },
    {
      q: "¿Necesito tener residencia o visa americana para invertir en Miami?",
      a: "No. Un extranjero puede comprar propiedad en Florida sin residencia ni visa. Se necesita pasaporte, un ITIN para temas fiscales y, si se financia, un préstamo para extranjeros, que normalmente pide entre 30% y 40% de enganche. En el webinar se explica el proceso completo paso a paso.",
    },
    {
      q: "¿Puedo ver la grabación si no puedo asistir en vivo?",
      a: auto
        ? "Sí. Regístrate igual y te enviamos la grabación por correo esa misma noche. Aun así conviene entrar a la hora, porque durante la presentación puedes hacer tus preguntas en el chat."
        : "Sí. Regístrate igual y te enviamos la grabación por correo al día siguiente. Aun así conviene asistir en vivo, porque la sesión de preguntas no queda en la grabación.",
    },
    {
      q: `¿Cuánto dura?`,
      a: `Alrededor de ${w.durationMins} minutos: la presentación del proyecto con los números, y después preguntas abiertas.`,
    },
    {
      q: "¿Me van a llamar para venderme algo?",
      a: "El webinar es informativo. Si al final quieres hablar de un proyecto en concreto puedes agendar una llamada uno a uno con Catherine; si no, no pasa nada.",
    },
    {
      q: "¿En qué idioma es?",
      a: "En español.",
    },
  ]
}

/* ------------------------------------------------------------------ page --- */

const GREEN = "#135E4B"

/** "jue 17 dic", "7:00 p. m." and the calendar-chip parts, in a time zone. */
function dateParts(d: Date, timeZone: string) {
  const get = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("es-CO", { timeZone, ...o }).format(d).replace(".", "")
  const weekday = get({ weekday: "short" })
  const day = get({ day: "numeric" })
  const month = get({ month: "short" })
  const time = new Intl.DateTimeFormat("es-CO", { timeZone, hour: "numeric", minute: "2-digit", hour12: true }).format(d)
  return { weekday, day, month, time }
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** Black circle with a white check, as in the reference style. */
function Check() {
  return (
    <span aria-hidden className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-black text-white">
      <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="3"><path d="M4 10.5l4 4 8-9" strokeLinecap="round" strokeLinejoin="round" /></svg>
    </span>
  )
}

function Eyebrow({ children, light = false }: { children: React.ReactNode; light?: boolean }) {
  return (
    <p className={`text-[13px] font-bold uppercase tracking-[0.3em] ${light ? "text-[#D9CBB3]" : "text-[#6B6255]"}`}>{children}</p>
  )
}

export default async function WebinarPage({ params }: { params: { slug: string } }) {
  const w = await getWebinar(params.slug)
  if (!w) notFound()

  const pageUrl = `${BASE}/webinar/${w.slug}`
  const { local, bogota, sameClock } = timesFor(w.startsAt, w.timezone)
  const faqs = faqsFor(w)
  const project = findProject(w.projectSlug)
  const projectName = project ? project.name.split(" — ")[0] : null
  // The project's own photography is a far better cover than a generic card,
  // and it is already on disk under /public.
  const cover = w.coverImageUrl || project?.hero || OG_FALLBACK
  const gallery = project?.gallery?.length ? project.gallery : []
  const isPast = w.status === "ENDED" || w.startsAt.getTime() < Date.now()
  const endsAt = new Date(w.startsAt.getTime() + w.durationMins * 60000)
  const auto = !!w.autoVideoUrl
  const how = auto ? "Presentación grabada con chat en vivo" : "En vivo por Zoom"

  const mia = dateParts(w.startsAt, w.timezone)
  const col = dateParts(w.startsAt, "America/Bogota")
  const tzLabel = w.timezone === "America/Bogota" ? "COL" : "Miami"
  const shortWhen = `${cap(mia.weekday)} ${mia.day} ${mia.month} · ${mia.time} ${tzLabel}`
  const longDate = cap(local.replace(/,?\s*\d{1,2}:\d{2}.*$/, ""))

  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Event",
        name: w.title,
        description: w.description,
        startDate: w.startsAt.toISOString(),
        endDate: endsAt.toISOString(),
        eventAttendanceMode: "https://schema.org/OnlineEventAttendanceMode",
        eventStatus: w.status === "CANCELLED"
          ? "https://schema.org/EventCancelled"
          : "https://schema.org/EventScheduled",
        inLanguage: w.language === "en" ? "en" : "es",
        url: pageUrl,
        location: { "@type": "VirtualLocation", url: pageUrl },
        image: [cover.startsWith("http") ? cover : `${BASE}${cover}`],
        offers: {
          "@type": "Offer",
          price: 0,
          priceCurrency: "USD",
          availability: "https://schema.org/InStock",
          url: pageUrl,
          validFrom: new Date().toISOString(),
        },
        organizer: { "@type": "RealEstateAgent", name: "Catherine Gomez Realtor", url: BASE, telephone: PHONE_E164 },
        performer: { "@type": "Person", name: "Catherine Gomez" },
      },
      {
        "@type": "FAQPage",
        mainEntity: faqs.map(f => ({
          "@type": "Question",
          name: f.q,
          acceptedAnswer: { "@type": "Answer", text: f.a },
        })),
      },
    ],
  }

  const learn = [
    ["El proyecto completo:", `${projectName ? `${projectName}: ` : ""}ubicación, precios por unidad y plan de pagos.`],
    ["Los números reales:", "renta estimada, gastos y el retorno después de gastos, no antes."],
    ["Cómo compra un extranjero en Florida:", "pasaporte, ITIN, financiamiento y cierre."],
    ["Tus preguntas,", auto ? "respondidas en el chat durante la presentación." : "respondidas en vivo al final."],
  ]

  const forYou = [
    ["Vives fuera de Estados Unidos", "y quieres una propiedad en Florida, a tu nombre y en dólares."],
    ["Quieres ver los números", "antes de decidir: cuánto necesitas, cuándo y qué puedes esperar de renta."],
    ["Te interesa comprar en un proyecto nuevo", "pero no quieres firmar a ciegas."],
    ["Quieres resolver tus dudas", "con una realtor en Miami, en español."],
  ]

  const steps = [
    { t: "Te registras gratis", d: "Dejas tu correo y tu WhatsApp. Te llega la confirmación y te recordamos un día antes y una hora antes." },
    { t: auto ? "Ves la presentación" : "Te conectas en vivo", d: auto
        ? `${cap(mia.weekday)} ${mia.day} de ${mia.month} a las ${mia.time} empieza para todos al mismo tiempo. Escribes tus preguntas en el chat y te respondemos ahí mismo.`
        : `${cap(mia.weekday)} ${mia.day} de ${mia.month} a las ${mia.time} por Zoom. Al final hay preguntas abiertas.` },
    { t: "Agendas tu cita, si quieres", d: "Si un proyecto te interesa, reservas una llamada de 20 minutos con Catherine para ver tu caso. Si no, no pasa nada." },
  ]
  const stepImgs = gallery.length >= 3 ? gallery.slice(0, 3) : [cover, cover, cover]

  const Cta = ({ label: given }: { label?: string }) => {
    const label = isPast ? (w.replayUrl ? "Ver la grabación" : "Avísame del próximo") : given || "Quiero mi cupo gratis"
    return (
    <a href="#registro" className="block rounded-xl py-5 text-center font-extrabold uppercase tracking-[0.14em] text-white shadow-xl shadow-black/20 hover:brightness-110" style={{ background: GREEN }}>
      {label}
    </a>
  )}
  const ctaNote = auto ? "Gratis · En este sitio web · El enlace llega a tu correo" : "Gratis · En vivo por Zoom · El enlace llega a tu correo"

  return (
    <main className={`${playfairWebinar.variable} ${montserratWebinar.variable} min-h-screen bg-[#FAF7F0] pb-36 text-black [font-family:var(--wb-sans)]`}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <SpeakableLd url={pageUrl} lang={w.language === "en" ? "en" : "es"} />

      {/* ── Hero ── */}
      <header className="relative isolate overflow-hidden">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={cover} alt={projectName ? `${projectName}, el proyecto del webinar` : `Miami, ${w.title}`} className="absolute inset-0 -z-10 h-full w-full object-cover" loading="eager" />
        <div className="absolute inset-0 -z-10 bg-gradient-to-b from-black/55 via-black/35 to-black/70" />
        <div className="mx-auto max-w-3xl px-5 pb-14 pt-10 sm:pb-20 sm:pt-14">
          <p className="inline-block border border-white/70 px-3 py-1.5 text-[15px] tracking-[0.25em] text-white [font-family:var(--wb-serif)]">
            CATHERINE GOMEZ <span className="block text-[8px] tracking-[0.4em] text-white/80">REALTOR · MIAMI</span>
          </p>
          <p className="mt-10 text-xs font-bold uppercase leading-relaxed tracking-[0.3em] text-white sm:text-sm">
            Webinar {auto ? "" : "en vivo "}· Gratis · {longDate}
          </p>
          <h1 className="mt-4 text-[44px] font-bold leading-[1.02] text-white [font-family:var(--wb-serif)] sm:text-7xl">
            {w.title}
          </h1>
          {projectName && (
            <p className="mt-4 text-3xl italic text-[#9FE0C8] [font-family:var(--wb-serif)] sm:text-4xl">{projectName}</p>
          )}
        </div>
      </header>

      {/* ── Headline + signup ── */}
      <section className="mx-auto max-w-xl px-5 pt-10">
        <p className="inline-block rounded-full bg-black px-6 py-3 text-xs font-bold uppercase leading-relaxed tracking-[0.25em] text-white">
          Gratis · En español · Con registro
        </p>
        <p className="mt-7 text-[40px] font-extrabold leading-[1.08] tracking-tight sm:text-5xl">
          Conoce los números completos{" "}
          <span className="box-decoration-clone px-2 text-white" style={{ background: GREEN }}>antes de decidir.</span>
        </p>
        <p className="mt-6 text-lg leading-relaxed text-[#3D3A35]">{w.description}</p>
        {project && (
          <p className="mt-4">
            <Link href={project.path} className="font-semibold underline" style={{ color: GREEN }}>
              Ver los números de {projectName} antes del webinar →
            </Link>
          </p>
        )}

        <div id="registro" className="mt-10 scroll-mt-4 overflow-hidden rounded-3xl border-t-[6px] bg-white shadow-2xl shadow-black/10" style={{ borderTopColor: GREEN }}>
          <div className="bg-black px-6 py-7 text-center">
            <p className="text-xs font-bold uppercase tracking-[0.3em] text-white/85">{isPast ? "Este webinar ya pasó" : auto ? "Webinar gratis" : "Webinar en vivo"}</p>
            <h2 className="mt-2 text-4xl font-extrabold leading-tight text-white">{isPast ? (w.replayUrl ? "Mira la grabación" : "Avísame del próximo") : "Quiero mi cupo gratis"}</h2>
          </div>
          <div className="p-6">
            {!isPast && (
              <div className="mb-6 rounded-2xl bg-[#F3E9DD] px-4 py-5 text-center">
                <p className="text-lg font-extrabold leading-snug">{cap(local)}</p>
                <p className="font-extrabold">hora de Miami</p>
                {!sameClock && <p className="mt-1 text-sm font-semibold text-[#3D3A35]">{cap(bogota)} hora de Colombia</p>}
                <p className="mb-3 mt-1 text-sm font-semibold text-[#3D3A35]">{how}</p>
                <Countdown startsAt={w.startsAt.toISOString()} />
              </div>
            )}
            {isPast && w.replayUrl ? (
              <div className="text-center">
                <p className="text-[#3D3A35]">La grabación está disponible.</p>
                <Link href={`/webinar/${w.slug}/replay`} className="mt-4 block rounded-xl py-4 font-extrabold uppercase tracking-[0.12em] text-white" style={{ background: GREEN }}>
                  Ver la grabación
                </Link>
              </div>
            ) : (
              <>
                {isPast && <p className="mb-4 text-center text-[#3D3A35]">Déjanos tus datos y te avisamos del próximo, con la grabación de este.</p>}
                <RegisterForm slug={w.slug} joinUrlKnown={!isPast && !!(w.zoomJoinUrl || w.autoVideoUrl)} brand auto={auto} />
              </>
            )}
          </div>
        </div>
      </section>

      {/* ── What you'll learn ── */}
      <section className="mx-auto max-w-xl px-5 pt-14">
        <Eyebrow>En el webinar vas a saber:</Eyebrow>
        <ul className="mt-6 space-y-6">
          {learn.map(([b, t]) => (
            <li key={b} className="flex gap-4 text-xl leading-snug"><Check /><span><strong className="font-extrabold">{b}</strong> <span className="text-[#3D3A35]">{t}</span></span></li>
          ))}
        </ul>
      </section>

      {/* ── Date + host ── */}
      <section className="mx-auto max-w-xl space-y-5 px-5 pt-14">
        <div className="flex items-center gap-5 rounded-3xl border-2 border-black bg-white p-5">
          <div className="flex w-28 shrink-0 flex-col items-center rounded-2xl py-4 text-white" style={{ background: GREEN }}>
            <span className="text-sm font-bold uppercase tracking-[0.2em]">{mia.weekday}</span>
            <span className="text-5xl font-extrabold leading-none">{mia.day}</span>
            <span className="text-sm font-bold uppercase tracking-[0.2em]">{mia.month}</span>
          </div>
          <div>
            <p className="text-2xl font-extrabold leading-tight">{longDate}</p>
            <p className="text-3xl font-extrabold">{mia.time}</p>
            <p className="font-bold text-[#3D3A35]">hora de Miami{!sameClock ? ` · ${col.time} Colombia` : ""}</p>
            <p className="mt-1 text-[#3D3A35]">{how} · Gratis con registro</p>
          </div>
        </div>

        <div className="flex items-center gap-5 rounded-3xl bg-[#F3E9DD] p-5">
          <div className="h-36 w-28 shrink-0 overflow-hidden rounded-t-full border-[3px] border-black">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/catherine-chat.jpg" alt="Catherine Gomez, realtor en Miami" className="h-full w-full object-cover" />
          </div>
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.3em] text-[#6B6255]">Anfitriona</p>
            <p className="mt-1 text-2xl font-extrabold">Catherine Gomez</p>
            <p className="text-[#3D3A35]">Realtor en Miami · Asesoría en español para compradores e inversionistas.</p>
          </div>
        </div>
      </section>

      {/* ── Dark band ── */}
      <section className="mt-14 bg-[#0B0B0B] px-5 py-14 text-center text-white">
        <Eyebrow light>Te guía Catherine Gomez</Eyebrow>
        <div className="mx-auto mt-8 max-w-md divide-y divide-white/15">
          {[
            ["Gratis", "Sin costo y sin compromiso"],
            [`~${w.durationMins} min`, auto ? "Presentación y chat de preguntas" : "Presentación y preguntas en vivo"],
            ["En español", "Con una realtor en Miami"],
          ].map(([big, small]) => (
            <div key={big} className="py-6">
              <p className="text-5xl font-extrabold">{big}</p>
              <p className="mt-2 text-xl text-[#E8DFD0]">{small}</p>
            </div>
          ))}
        </div>
      </section>
      {gallery.length >= 4 && (
        <div className="grid grid-cols-2">
          {gallery.slice(0, 4).map((src, i) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={src} src={src} alt={`${projectName}: foto ${i + 1} del proyecto`} className="aspect-[4/3] w-full object-cover" loading="lazy" />
          ))}
        </div>
      )}

      {/* ── How it works ── */}
      <section className="bg-[#0B0B0B] px-5 py-14 text-white">
        <div className="mx-auto max-w-xl">
          <div className="text-center"><Eyebrow light>Cómo funciona</Eyebrow></div>
          <h2 className="mt-5 text-center text-5xl leading-[1.1] [font-family:var(--wb-serif)]">
            Te registras hoy. Decides con los números en la mano.
          </h2>
          <div className="mt-10 space-y-8">
            {steps.map((st, i) => (
              <div key={st.t} className="overflow-hidden rounded-3xl border border-white/15 bg-[#141414]">
                <div className="relative">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={stepImgs[i]} alt={projectName ? `${projectName}, imagen de referencia` : "Imagen de referencia"} className="aspect-[4/3] w-full object-cover" loading="lazy" />
                  <span className="absolute left-4 top-4 rounded-full px-6 py-2.5 text-lg font-extrabold tracking-[0.12em] text-white" style={{ background: GREEN }}>PASO {i + 1}</span>
                </div>
                <div className="p-7">
                  <h3 className="text-3xl font-extrabold">{st.t}</h3>
                  <p className="mt-3 text-xl leading-relaxed text-[#E8DFD0]">{st.d}</p>
                </div>
              </div>
            ))}
          </div>
          {gallery.length > 0 && <p className="mt-8 text-center text-[#A59E92]">Imágenes de referencia (renders y fotos del proyecto). Precios y planes de pago cambian según cada proyecto y la disponibilidad.</p>}
          <div className="mt-10"><Cta /></div>
          <p className="mt-4 text-center text-lg text-[#D9CBB3]">{ctaNote}</p>
        </div>
      </section>

      {/* ── For you if ── */}
      <section className="mx-auto max-w-xl px-5 pt-14">
        <div className="rounded-t-full border-2 border-black p-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={gallery[0] || cover} alt={projectName ? `${projectName}, imagen del proyecto` : "Miami"} className="aspect-[4/4] w-full rounded-t-full object-cover" loading="lazy" />
        </div>
        <div className="mt-10"><Eyebrow>Este webinar es para ti si…</Eyebrow></div>
        <h2 className="mt-4 text-5xl leading-[1.08] [font-family:var(--wb-serif)]">Quieres invertir en Florida y hacerlo bien</h2>
        <ul className="mt-8 space-y-7">
          {forYou.map(([b, t]) => (
            <li key={b} className="flex gap-4 text-xl leading-snug"><Check /><span><strong className="font-extrabold">{b}</strong> <span className="text-[#3D3A35]">{t}</span></span></li>
          ))}
        </ul>
        <div className="mt-10"><Cta label="Quiero asistir" /></div>
        <p className="mt-4 text-lg text-[#6B6255]">{ctaNote}</p>
      </section>

      {/* ── FAQ ── */}
      <section className="mx-auto max-w-xl px-5 pt-20" aria-labelledby="faq-heading">
        <div className="text-center"><Eyebrow>Preguntas frecuentes</Eyebrow></div>
        <h2 id="faq-heading" className="mt-4 text-center text-5xl [font-family:var(--wb-serif)]">Antes de registrarte</h2>
        <div className="mt-8 space-y-4">
          {faqs.map(f => (
            <details key={f.q} className="group rounded-3xl border border-[#E8DCC8] bg-[#FFFDF8] px-7 py-6">
              <summary className="flex cursor-pointer list-none items-start justify-between gap-4 text-xl font-bold leading-snug [&::-webkit-details-marker]:hidden">
                {f.q}<span aria-hidden className="text-3xl leading-none transition-transform group-open:rotate-45">+</span>
              </summary>
              <p className="mt-4 text-lg leading-relaxed text-[#3D3A35]">{f.a}</p>
            </details>
          ))}
        </div>
      </section>

      {/* ── Closing ── */}
      <section className="mt-20 bg-gradient-to-b from-[#1F2A30] to-[#0B0B0B] px-5 py-16 text-center text-white">
        <p className="text-sm font-bold uppercase tracking-[0.3em] text-[#9FE0C8]">{longDate} · {mia.time} Miami</p>
        <p className="mx-auto mt-5 max-w-lg text-4xl leading-tight [font-family:var(--wb-serif)]">{w.title}</p>
        <div className="mx-auto mt-8 max-w-xl"><Cta /></div>
        <footer className="mt-12 text-sm text-white/70">
          <p className="font-bold text-white">Catherine Gomez, Realtor</p>
          <p className="mt-1">
            <a href={`tel:${PHONE_E164}`} className="hover:text-white">{PHONE_DISPLAY}</a>
            {" · "}
            <Link href="/" className="hover:text-white">catherinegomezrealtor.com</Link>
          </p>
        </footer>
      </section>

      {!isPast && <StickyCta startsAt={w.startsAt.toISOString()} when={shortWhen} />}
    </main>
  )
}
