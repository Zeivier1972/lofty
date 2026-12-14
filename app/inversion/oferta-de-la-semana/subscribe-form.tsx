"use client"

import { useState } from "react"
import { Loader2, Mail, CheckCircle2 } from "lucide-react"
import { trackVibe } from "@/components/vibe-pixel"

const BUDGETS: [string, number][] = [
  ["Hasta $250,000", 250000],
  ["Hasta $350,000", 350000],
  ["Hasta $450,000", 450000],
  ["Hasta $650,000", 650000],
  ["Cualquier precio", 0],
]

const input = "mt-1 w-full rounded-lg border border-slate-300 bg-white px-4 py-3 text-base outline-none focus:border-emerald-700"

export default function DealSubscribeForm() {
  const [maxPrice, setMaxPrice] = useState(0)
  const [c, setC] = useState({ firstName: "", email: "", phone: "", website: "" })
  const [consent, setConsent] = useState(false)
  const [saving, setSaving] = useState(false)
  const [done, setDone] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async (ev: React.FormEvent) => {
    ev.preventDefault()
    setError(null)
    if (!c.firstName.trim()) return setError("Escribe tu nombre.")
    if (!c.email.trim()) return setError("Escribe tu correo para recibir la oferta.")
    setSaving(true)
    try {
      const q = new URLSearchParams(window.location.search)
      const src = ["pagina=" + window.location.pathname, ...["utm_source", "utm_medium", "utm_campaign", "fbclid"].map(k => (q.get(k) ? `${k}=${q.get(k)}` : "")).filter(Boolean)].join(" · ")
      const res = await fetch("/api/inversion/oferta-semanal/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...c, maxPrice, smsConsent: consent, sourceDetail: src, utmCampaign: q.get("utm_campaign") || "" }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || "No pudimos guardar tu suscripción.")
      try { (window as any).fbq?.("track", "Lead", { content_name: "Oferta de inversión semanal" }) } catch {}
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
        <div className="flex items-start gap-3 text-emerald-900">
          <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-emerald-700" aria-hidden="true" />
          <div>
            <p className="font-semibold">Listo, {c.firstName}. Estás suscrito.</p>
            <p className="mt-1 text-sm text-slate-600">
              Cada semana te llegan por correo las oportunidades de inversión seleccionadas por Catherine
              {maxPrice ? ` de hasta $${maxPrice.toLocaleString("en-US")}` : ""}, con la renta estimada y los números.
            </p>
          </div>
        </div>
      </div>
    )
  }

  return (
    <form onSubmit={submit} className="space-y-4 rounded-2xl bg-white p-5 shadow-lg ring-1 ring-black/5 sm:p-7">
      <div className="flex items-center gap-2">
        <Mail className="h-5 w-5 text-emerald-700" aria-hidden="true" />
        <h2 className="text-lg font-bold text-slate-900 sm:text-xl">Recibe las oportunidades de inversión cada semana</h2>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block"><span className="text-sm font-medium text-slate-700">Nombre *</span>
          <input required autoComplete="given-name" value={c.firstName} onChange={e => setC({ ...c, firstName: e.target.value })} className={input} /></label>
        <label className="block"><span className="text-sm font-medium text-slate-700">Correo electrónico *</span>
          <input required type="email" autoComplete="email" value={c.email} onChange={e => setC({ ...c, email: e.target.value })} className={input} /></label>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block"><span className="text-sm font-medium text-slate-700">Presupuesto</span>
          <select value={maxPrice} onChange={e => setMaxPrice(Number(e.target.value))} className={input}>
            {BUDGETS.map(([l, v]) => <option key={l} value={v}>{l}</option>)}
          </select>
        </label>
        <label className="block"><span className="text-sm font-medium text-slate-700">WhatsApp / Celular (opcional)</span>
          <input type="tel" autoComplete="tel" inputMode="tel" value={c.phone} onChange={e => setC({ ...c, phone: e.target.value })} className={input} /></label>
      </div>
      <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
        <label>No llenar <input tabIndex={-1} autoComplete="off" value={c.website} onChange={e => setC({ ...c, website: e.target.value })} /></label>
      </div>
      <label className="flex items-start gap-3 text-sm leading-relaxed text-slate-600">
        <input type="checkbox" className="mt-1 h-4 w-4 shrink-0" checked={consent} onChange={e => setConsent(e.target.checked)} />
        <span>
          Acepto que Catherine Gomez Realtors Group me contacte por WhatsApp, mensaje de texto o llamada sobre oportunidades de
          inversión. Puedo cancelar en cualquier momento respondiendo STOP. No es necesario para recibir el correo semanal.
        </span>
      </label>
      {error && <p className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">{error}</p>}
      <button type="submit" disabled={saving} className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-6 py-4 text-base font-semibold text-white hover:bg-emerald-800 disabled:opacity-60">
        {saving ? <><Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" /> Guardando…</> : "Suscribirme gratis"}
      </button>
    </form>
  )
}
