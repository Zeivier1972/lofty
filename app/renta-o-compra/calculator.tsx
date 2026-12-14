"use client"

/**
 * The /renta-o-compra calculator. The answer is on screen from the first
 * keystroke — no form in front of it — because that is what people share and
 * what search engines can see. The form comes after, as an offer: "send me
 * homes at this price" and Catherine's calendar.
 */

import { useMemo, useState } from "react"
import { Loader2, ArrowRight, CheckCircle2, TrendingUp, Home, Wallet } from "lucide-react"
import { compareRentBuy, priceForRent, usd, RVB } from "@/lib/rent-vs-buy"
import { SOFLA_CITIES } from "@/lib/sofla-cities"
import BookingForm from "../primera-casa/booking-form"
import { trackVibe } from "@/components/vibe-pixel"

const DOWN = [
  [0.035, "3.5% (FHA)"],
  [0.05, "5%"],
  [0.1, "10%"],
  [0.2, "20%"],
] as const
const YEARS = [3, 5, 7, 10]

function campaignDetail(): { detail: string; utmCampaign: string } {
  if (typeof window === "undefined") return { detail: "", utmCampaign: "" }
  const q = new URLSearchParams(window.location.search)
  const keys = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term", "fbclid"]
  const parts = keys.map(k => (q.get(k) ? `${k}=${q.get(k)}` : "")).filter(Boolean)
  if (!parts.length && document.referrer) parts.push(`referrer=${document.referrer}`)
  return { detail: ["pagina=/renta-o-compra", ...parts].join(" · "), utmCampaign: q.get("utm_campaign") || "" }
}

const num = (s: string) => {
  const n = Number(s.replace(/[^\d.]/g, ""))
  return Number.isFinite(n) ? n : 0
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="text-sm font-medium text-slate-700">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-slate-500">{hint}</span>}
    </label>
  )
}

const input = "mt-1 w-full rounded-lg border border-slate-300 bg-white px-4 py-3 text-base outline-none focus:border-teal-700"

export default function Calculator({ ratePct, whatsappUrl }: { ratePct: number; whatsappUrl: string }) {
  const [rentText, setRentText] = useState("2,500")
  const [priceText, setPriceText] = useState("")       // "" → follow the rent
  const [hoaText, setHoaText] = useState("0")
  const [city, setCity] = useState("")
  const [downPct, setDownPct] = useState<number>(RVB.downPct)
  const [years, setYears] = useState(5)
  const [advanced, setAdvanced] = useState(false)
  const [rateText, setRateText] = useState(String(ratePct))
  const [growthText, setGrowthText] = useState("4")
  const [apprText, setApprText] = useState("3")

  const rent = Math.min(50_000, num(rentText))
  const hoa = Math.min(5_000, num(hoaText))
  const rate = Math.min(15, Math.max(0, num(rateText))) || ratePct
  const opts = { ratePct: rate, downPct }
  const matchPrice = rent >= 500 ? priceForRent(rent, hoa, opts) : 0
  const price = priceText ? Math.min(10_000_000, num(priceText)) : matchPrice

  const r = useMemo(
    () => (rent >= 500 && price >= 50_000
      ? compareRentBuy({
          rent, price, years, hoa, ratePct: rate, downPct,
          rentGrowthPct: Math.min(15, num(growthText)),
          appreciationPct: Math.min(15, Math.max(-10, Number(apprText) || 0)),
        })
      : null),
    [rent, price, years, hoa, rate, downPct, growthText, apprText],
  )

  // ── lead form ──
  const [contact, setContact] = useState({ firstName: "", lastName: "", email: "", phone: "", website: "" })
  const [consent, setConsent] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [source, setSource] = useState({ detail: "", utmCampaign: "" })

  const submit = async (ev: React.FormEvent) => {
    ev.preventDefault()
    setError(null)
    if (!contact.firstName.trim()) return setError("Escribe tu nombre.")
    if (!contact.email.trim() && !contact.phone.trim()) return setError("Déjanos tu correo o tu WhatsApp.")
    const src = campaignDetail()
    setSource(src)
    setSaving(true)
    try {
      const res = await fetch("/api/renta-o-compra/lead", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...contact,
          smsConsent: consent,
          rent, price, city, years, downPct,
          monthly: r ? Math.round(r.own.total) : null,
          advantage: r ? Math.round(r.advantage) : null,
          sourceDetail: src.detail,
          utmCampaign: src.utmCampaign,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || "No pudimos guardar tus datos.")
      try { (window as any).fbq?.("track", "Lead", { content_name: "Renta o compra — calculadora" }) } catch {}
      trackVibe("lead")
      setSaved(true)
      setTimeout(() => document.getElementById("agenda")?.scrollIntoView({ behavior: "smooth" }), 50)
    } catch (err: any) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  const max = r ? Math.max(...r.series.map(s => Math.max(s.rentPaid, s.netOwn, 0)), 1) : 1
  const buyWins = r ? r.advantage >= 0 : false

  return (
    <div className="space-y-6">
      {/* Inputs */}
      <div className="rounded-2xl bg-white p-5 shadow-lg ring-1 ring-black/5 sm:p-8">
        <h2 className="text-xl font-bold text-slate-900 sm:text-2xl">Tus números</h2>
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <Field label="¿Cuánto pagas de renta al mes?">
            <div className="relative">
              <span className="pointer-events-none absolute left-4 top-1/2 mt-0.5 -translate-y-1/2 text-slate-500">$</span>
              <input inputMode="numeric" value={rentText} onChange={e => setRentText(e.target.value)} className={`${input} pl-8`} aria-describedby="rent-hint" />
            </div>
          </Field>
          <Field label="¿Dónde te gustaría vivir?">
            <select value={city} onChange={e => setCity(e.target.value)} className={input}>
              <option value="">Sur de la Florida</option>
              {SOFLA_CITIES.map(c => <option key={c.slug} value={c.name}>{c.name}</option>)}
            </select>
          </Field>
          <Field label="Precio de la casa" hint={priceText ? "Borra el precio para volver al que iguala tu renta." : "Calculado para que el pago se parezca a tu renta. Puedes cambiarlo."}>
            <div className="relative">
              <span className="pointer-events-none absolute left-4 top-1/2 mt-0.5 -translate-y-1/2 text-slate-500">$</span>
              <input
                inputMode="numeric"
                value={priceText}
                placeholder={matchPrice ? matchPrice.toLocaleString("en-US") : ""}
                onChange={e => setPriceText(e.target.value)}
                className={`${input} pl-8`}
              />
            </div>
          </Field>
          <Field label="Cuota de condominio / HOA al mes" hint="0 si es casa sin asociación.">
            <div className="relative">
              <span className="pointer-events-none absolute left-4 top-1/2 mt-0.5 -translate-y-1/2 text-slate-500">$</span>
              <input inputMode="numeric" value={hoaText} onChange={e => setHoaText(e.target.value)} className={`${input} pl-8`} />
            </div>
          </Field>
        </div>

        <fieldset className="mt-5">
          <legend className="text-sm font-medium text-slate-700">Pago inicial</legend>
          <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {DOWN.map(([v, l]) => (
              <button
                key={v} type="button" onClick={() => setDownPct(v)} aria-pressed={downPct === v}
                className={`rounded-lg border px-3 py-2.5 text-sm font-medium ${downPct === v ? "border-teal-700 bg-teal-700 text-white" : "border-slate-300 bg-white text-slate-700 hover:border-teal-700"}`}
              >{l}</button>
            ))}
          </div>
        </fieldset>

        <fieldset className="mt-5">
          <legend className="text-sm font-medium text-slate-700">¿Cuántos años piensas quedarte?</legend>
          <div className="mt-2 grid grid-cols-4 gap-2">
            {YEARS.map(y => (
              <button
                key={y} type="button" onClick={() => setYears(y)} aria-pressed={years === y}
                className={`rounded-lg border px-3 py-2.5 text-sm font-medium ${years === y ? "border-teal-700 bg-teal-700 text-white" : "border-slate-300 bg-white text-slate-700 hover:border-teal-700"}`}
              >{y} años</button>
            ))}
          </div>
        </fieldset>

        <button type="button" onClick={() => setAdvanced(a => !a)} className="mt-5 text-sm font-medium text-teal-800 underline" aria-expanded={advanced}>
          {advanced ? "Ocultar supuestos" : "Cambiar supuestos (tasa, aumento de renta, valor de la casa)"}
        </button>
        {advanced && (
          <div className="mt-4 grid gap-4 sm:grid-cols-3">
            <Field label="Tasa de interés (%)" hint="Supuesto, no una cotización.">
              <input inputMode="decimal" value={rateText} onChange={e => setRateText(e.target.value)} className={input} />
            </Field>
            <Field label="Aumento de la renta al año (%)">
              <input inputMode="decimal" value={growthText} onChange={e => setGrowthText(e.target.value)} className={input} />
            </Field>
            <Field label="Cambio del valor de la casa al año (%)" hint="Puede ser negativo.">
              <input inputMode="decimal" value={apprText} onChange={e => setApprText(e.target.value)} className={input} />
            </Field>
          </div>
        )}
      </div>

      {/* Result */}
      {!r ? (
        <p id="rent-hint" className="rounded-2xl bg-white p-6 text-center text-slate-600 shadow-sm ring-1 ring-black/5">
          Escribe una renta de al menos $500 al mes para ver la comparación.
        </p>
      ) : (
        <section aria-live="polite" aria-label="Resultado" className="space-y-6">
          <div className="rounded-2xl bg-teal-900 p-6 text-white sm:p-8">
            <p className="text-sm font-semibold uppercase tracking-[0.18em] text-teal-200">En {years} años{city ? ` en ${city}` : ""}</p>
            <h2 className="mt-3 text-2xl font-bold leading-tight sm:text-4xl">
              {buyWins
                ? <>Comprar te saldría unos {usd(r.advantage)} mejor que rentar</>
                : <>Rentar te saldría unos {usd(-r.advantage)} mejor que comprar</>}
            </h2>
            <p className="mt-3 text-teal-50">
              {buyWins
                ? r.breakEvenYear && r.breakEvenYear > 1
                  ? <>Comprar empieza a ganarle a rentar a partir del año {r.breakEvenYear}, cuando lo que pagaste de más al comprar ya se recuperó con lo que la casa vale y lo que debes de menos.</>
                  : <>Desde el primer año, lo que ganas en la casa compensa lo que pagas de más.</>
                : <>Con estos números y este plazo, rentar cuesta menos. Si te quedas más años, con más entrada o una casa a otro precio, el resultado puede cambiar — prueba con otros valores.</>}
            </p>
            <dl className="mt-6 grid gap-3 text-sm sm:grid-cols-3">
              <div className="rounded-xl bg-white/10 p-4">
                <dt className="flex items-center gap-2 text-teal-200"><Wallet className="h-4 w-4" aria-hidden="true" /> Renta pagada</dt>
                <dd className="mt-1 text-xl font-semibold">{usd(r.rentPaid)}</dd>
                <dd className="text-xs text-teal-100">No regresa.</dd>
              </div>
              <div className="rounded-xl bg-white/10 p-4">
                <dt className="flex items-center gap-2 text-teal-200"><Home className="h-4 w-4" aria-hidden="true" /> Costo real de comprar</dt>
                <dd className="mt-1 text-xl font-semibold">{usd(r.netOwn)}</dd>
                <dd className="text-xs text-teal-100">Todo lo pagado menos lo que te quedaría al vender.</dd>
              </div>
              <div className="rounded-xl bg-white/10 p-4">
                <dt className="flex items-center gap-2 text-teal-200"><TrendingUp className="h-4 w-4" aria-hidden="true" /> Tu patrimonio</dt>
                <dd className="mt-1 text-xl font-semibold">{usd(r.equity)}</dd>
                <dd className="text-xs text-teal-100">Valor estimado {usd(r.homeValue)} menos lo que debes.</dd>
              </div>
            </dl>
          </div>

          {/* Year-by-year bars */}
          <div className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-black/5 sm:p-6">
            <h3 className="font-semibold text-slate-900">Año por año: lo que te cuesta cada opción</h3>
            <div className="mt-2 flex gap-4 text-xs text-slate-600">
              <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-sm bg-slate-400" /> Rentar</span>
              <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-sm bg-teal-700" /> Comprar (costo real)</span>
            </div>
            <ul className="mt-4 space-y-3">
              {r.series.map(s => (
                <li key={s.year} className="grid grid-cols-[3.5rem_1fr] items-center gap-3 text-xs">
                  <span className="font-medium text-slate-600">Año {s.year}</span>
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <div className="h-3 rounded-sm bg-slate-400" style={{ width: `${(s.rentPaid / max) * 80}%` }} />
                      <span className="tabular-nums text-slate-600">{usd(s.rentPaid)}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="h-3 rounded-sm bg-teal-700" style={{ width: `${(Math.max(0, s.netOwn) / max) * 80}%` }} />
                      <span className="tabular-nums text-slate-600">{usd(s.netOwn)}</span>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </div>

          {/* Monthly + cash */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-black/5 sm:p-6">
              <h3 className="font-semibold text-slate-900">Pago mensual de una casa de {usd(price)}</h3>
              <dl className="mt-3 space-y-1.5 text-sm">
                {[
                  ["Capital e intereses", r.own.principalInterest],
                  ["Impuestos a la propiedad", r.own.tax],
                  ["Seguro de la casa", r.own.insurance],
                  ...(r.own.mip > 0 ? [["Seguro hipotecario", r.own.mip] as [string, number]] : []),
                  ...(r.own.hoa > 0 ? [["HOA / condominio", r.own.hoa] as [string, number]] : []),
                ].map(([k, v]) => (
                  <div key={k as string} className="flex justify-between gap-4 text-slate-600"><dt>{k}</dt><dd className="tabular-nums">{usd(v as number)}</dd></div>
                ))}
                <div className="flex justify-between gap-4 border-t border-slate-200 pt-2 font-semibold text-slate-900">
                  <dt>Total al mes</dt><dd className="tabular-nums">{usd(r.own.total)}</dd>
                </div>
                <div className="flex justify-between gap-4 text-slate-500"><dt>Tu renta hoy</dt><dd className="tabular-nums">{usd(rent)}</dd></div>
              </dl>
            </div>
            <div className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-black/5 sm:p-6">
              <h3 className="font-semibold text-slate-900">Lo que necesitas para empezar</h3>
              <dl className="mt-3 space-y-1.5 text-sm">
                <div className="flex justify-between gap-4 text-slate-600"><dt>Pago inicial ({Math.round(downPct * 1000) / 10}%)</dt><dd className="tabular-nums">{usd(r.own.down)}</dd></div>
                <div className="flex justify-between gap-4 text-slate-600"><dt>Gastos de cierre (aprox. 3%)</dt><dd className="tabular-nums">{usd(r.closing)}</dd></div>
                <div className="flex justify-between gap-4 border-t border-slate-200 pt-2 font-semibold text-slate-900"><dt>Total aprox.</dt><dd className="tabular-nums">{usd(r.cashToClose)}</dd></div>
              </dl>
              <p className="mt-3 text-sm text-slate-600">
                En Florida hay programas de ayuda para el pago inicial y los gastos de cierre para compradores de primera vez, y el vendedor
                puede aportar al cierre.{" "}
                <a href="/ayuda-pago-inicial" className="font-medium text-teal-800 underline">Mira qué ayuda podría aplicarte</a>.
              </p>
            </div>
          </div>

          {/* Offer */}
          <div className="rounded-2xl bg-white p-5 shadow-lg ring-2 ring-teal-700/20 sm:p-8">
            {!saved ? (
              <form onSubmit={submit} className="space-y-4">
                <div>
                  <h2 className="text-xl font-bold text-slate-900 sm:text-2xl">¿Quieres ver casas en venta a este precio?</h2>
                  <p className="mt-2 text-sm text-slate-600">
                    Catherine te envía casas reales{city ? ` en ${city}` : ""} cerca de {usd(price)} y, si quieres, te conecta con un prestamista
                    para saber cuánto calificas. Gratis y sin compromiso.
                  </p>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Nombre *">
                    <input required autoComplete="given-name" value={contact.firstName} onChange={e => setContact({ ...contact, firstName: e.target.value })} className={input} />
                  </Field>
                  <Field label="Apellido">
                    <input autoComplete="family-name" value={contact.lastName} onChange={e => setContact({ ...contact, lastName: e.target.value })} className={input} />
                  </Field>
                  <Field label="WhatsApp / Celular">
                    <input type="tel" autoComplete="tel" inputMode="tel" value={contact.phone} onChange={e => setContact({ ...contact, phone: e.target.value })} className={input} />
                  </Field>
                  <Field label="Correo electrónico">
                    <input type="email" autoComplete="email" value={contact.email} onChange={e => setContact({ ...contact, email: e.target.value })} className={input} />
                  </Field>
                </div>
                <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
                  <label>No llenar <input tabIndex={-1} autoComplete="off" value={contact.website} onChange={e => setContact({ ...contact, website: e.target.value })} /></label>
                </div>
                <label className="flex items-start gap-3 text-sm leading-relaxed text-slate-600">
                  <input type="checkbox" className="mt-1 h-4 w-4 shrink-0" checked={consent} onChange={e => setConsent(e.target.checked)} />
                  <span>
                    Acepto que Catherine Gomez Realtors Group me contacte por WhatsApp, mensaje de texto o llamada sobre casas y
                    financiamiento. Puedo cancelar en cualquier momento respondiendo STOP. No es requisito para comprar.
                  </span>
                </label>
                {error && <p className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">{error}</p>}
                <button type="submit" disabled={saving} className="flex w-full items-center justify-center gap-2 rounded-xl bg-teal-700 px-6 py-4 text-base font-semibold text-white hover:bg-teal-800 disabled:opacity-60">
                  {saving ? <><Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" /> Enviando…</> : <>Quiero ver casas a este precio <ArrowRight className="h-5 w-5" aria-hidden="true" /></>}
                </button>
                <p className="text-center text-sm text-slate-500">
                  ¿Prefieres escribir? <a href={whatsappUrl} target="_blank" rel="noopener noreferrer" className="font-medium text-teal-800 underline">WhatsApp</a>
                </p>
              </form>
            ) : (
              <div id="agenda" className="scroll-mt-6 space-y-5">
                <div className="flex items-start gap-3 rounded-xl bg-teal-50 p-4 text-teal-900">
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
                  <p className="text-sm">
                    Listo, {contact.firstName}. Catherine te enviará casas cerca de {usd(price)}. Si quieres adelantar, elige un horario para una
                    llamada de 15 a 30 minutos.
                  </p>
                </div>
                <BookingForm
                  prefill={{
                    firstName: contact.firstName,
                    lastName: contact.lastName,
                    email: contact.email,
                    phone: contact.phone,
                    summary: `Renta ${usd(rent)}/mes → casa ${usd(price)}${city ? ` en ${city}` : ""} con ${Math.round(downPct * 1000) / 10}% de entrada, pago aprox. ${usd(r.own.total)}/mes. En ${years} años: ${buyWins ? `comprar ~${usd(r.advantage)} mejor` : `rentar ~${usd(-r.advantage)} mejor`}.`,
                  }}
                  sourceDetail={source.detail}
                  topic="Rentar o comprar — plan de compra"
                  source="RENTA_O_COMPRA"
                />
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  )
}
