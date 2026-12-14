"use client"

import { useState } from "react"
import { Loader2, BellRing, CheckCircle2 } from "lucide-react"
import { SOFLA_CITIES } from "@/lib/sofla-cities"
import { trackVibe } from "@/components/vibe-pixel"

const MAX_PRICES: [string, number][] = [
  ["Hasta $300,000", 300000],
  ["Hasta $400,000", 400000],
  ["Hasta $500,000", 500000],
  ["Hasta $650,000", 650000],
  ["Hasta $800,000", 800000],
  ["Hasta $1,000,000", 1000000],
  ["Cualquier precio", 0],
]

const input = "mt-1 w-full rounded-lg border border-slate-300 bg-white px-4 py-3 text-base outline-none focus:border-rose-700"

export default function SubscribeForm({ defaultCity }: { defaultCity: string }) {
  const [city, setCity] = useState(defaultCity)
  const [maxPrice, setMaxPrice] = useState(500000)
  const [beds, setBeds] = useState(0)
  const [c, setC] = useState({ firstName: "", email: "", phone: "", website: "" })
  const [consent, setConsent] = useState(false)
  const [saving, setSaving] = useState(false)
  const [done, setDone] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async (ev: React.FormEvent) => {
    ev.preventDefault()
    setError(null)
    if (!c.firstName.trim()) return setError("Escribe tu nombre.")
    if (!c.email.trim()) return setError("Escribe tu correo para recibir las alertas.")
    setSaving(true)
    try {
      const q = new URLSearchParams(window.location.search)
      const src = ["pagina=" + window.location.pathname, ...["utm_source", "utm_medium", "utm_campaign", "fbclid"].map(k => (q.get(k) ? `${k}=${q.get(k)}` : "")).filter(Boolean)].join(" · ")
      const res = await fetch("/api/bajas-de-precio/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...c, city, maxPrice, minBeds: beds, smsConsent: consent, sourceDetail: src, utmCampaign: q.get("utm_campaign") || "" }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || "No pudimos guardar tu alerta.")
      try { (window as any).fbq?.("track", "Lead", { content_name: "Bajas de precio — alerta" }) } catch {}
      trackVibe("lead")
      setDone(true)
    } catch (err: any) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  if (done) {
    return (
      <div className="rounded-2xl bg-white p-6 shadow-lg ring-1 ring-black/5">
        <div className="flex items-start gap-3 text-rose-900">
          <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-rose-700" aria-hidden="true" />
          <div>
            <p className="font-semibold">Listo, {c.firstName}. Tu alerta está activa.</p>
            <p className="mt-1 text-sm text-slate-600">
              Cada mañana revisamos el MLS y te escribimos cuando baje de precio una casa{city ? ` en ${city}` : ""}
              {maxPrice ? ` de hasta $${maxPrice.toLocaleString("en-US")}` : ""}. Mientras, mira las rebajas de abajo.
            </p>
          </div>
        </div>
      </div>
    )
  }

  return (
    <form onSubmit={submit} className="space-y-4 rounded-2xl bg-white p-5 shadow-lg ring-1 ring-black/5 sm:p-7">
      <div className="flex items-center gap-2">
        <BellRing className="h-5 w-5 text-rose-700" aria-hidden="true" />
        <h2 className="text-lg font-bold text-slate-900 sm:text-xl">Avísame cuando baje una casa de mi búsqueda</h2>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="block"><span className="text-sm font-medium text-slate-700">Ciudad</span>
          <select value={city} onChange={e => setCity(e.target.value)} className={input}>
            <option value="">Todo el Sur de la Florida</option>
            {SOFLA_CITIES.map(x => <option key={x.slug} value={x.name}>{x.name}</option>)}
          </select>
        </label>
        <label className="block"><span className="text-sm font-medium text-slate-700">Precio</span>
          <select value={maxPrice} onChange={e => setMaxPrice(Number(e.target.value))} className={input}>
            {MAX_PRICES.map(([l, v]) => <option key={l} value={v}>{l}</option>)}
          </select>
        </label>
        <label className="block"><span className="text-sm font-medium text-slate-700">Habitaciones</span>
          <select value={beds} onChange={e => setBeds(Number(e.target.value))} className={input}>
            <option value={0}>Cualquiera</option>
            {[1, 2, 3, 4].map(n => <option key={n} value={n}>{n}+</option>)}
          </select>
        </label>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block"><span className="text-sm font-medium text-slate-700">Nombre *</span>
          <input required autoComplete="given-name" value={c.firstName} onChange={e => setC({ ...c, firstName: e.target.value })} className={input} /></label>
        <label className="block"><span className="text-sm font-medium text-slate-700">Correo electrónico *</span>
          <input required type="email" autoComplete="email" value={c.email} onChange={e => setC({ ...c, email: e.target.value })} className={input} /></label>
      </div>
      <label className="block"><span className="text-sm font-medium text-slate-700">WhatsApp / Celular (opcional)</span>
        <input type="tel" autoComplete="tel" inputMode="tel" value={c.phone} onChange={e => setC({ ...c, phone: e.target.value })} className={input} /></label>
      <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
        <label>No llenar <input tabIndex={-1} autoComplete="off" value={c.website} onChange={e => setC({ ...c, website: e.target.value })} /></label>
      </div>
      <label className="flex items-start gap-3 text-sm leading-relaxed text-slate-600">
        <input type="checkbox" className="mt-1 h-4 w-4 shrink-0" checked={consent} onChange={e => setConsent(e.target.checked)} />
        <span>
          Acepto que Catherine Gomez Realtors Group me contacte por WhatsApp, mensaje de texto o llamada sobre estas casas.
          Puedo cancelar en cualquier momento respondiendo STOP. No es necesario para recibir las alertas por correo.
        </span>
      </label>
      {error && <p className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">{error}</p>}
      <button type="submit" disabled={saving} className="flex w-full items-center justify-center gap-2 rounded-xl bg-rose-700 px-6 py-4 text-base font-semibold text-white hover:bg-rose-800 disabled:opacity-60">
        {saving ? <><Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" /> Guardando…</> : "Activar mi alerta gratis"}
      </button>
    </form>
  )
}
