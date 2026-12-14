"use client"

/**
 * Rental inquiry form — short on purpose: someone tapping a link from a
 * Marketplace post on their phone gives a name, a number and three one-tap
 * answers, and lands in the CRM (see /api/rentas/lead).
 *
 * A link can name a specific community (`?comunidad=Doral%20Isles`); it is
 * shown and sent with the lead so Catherine knows which post they came from.
 */

import { useEffect, useState } from "react"
import { CheckCircle2, Loader2 } from "lucide-react"
import { trackVibe } from "@/components/vibe-pixel"

const BEDROOMS = ["Estudio", "1", "2", "3", "4+"]
const BUDGETS = ["Menos de $2,000", "$2,000 – $2,500", "$2,500 – $3,000", "$3,000 – $4,000", "Más de $4,000"]
const MOVE_IN = ["Lo antes posible", "En 30 días", "En 1 a 3 meses", "Solo estoy mirando"]

function Choice({ legend, options, value, onChange }: {
  legend: string; options: string[]; value: string; onChange: (v: string) => void
}) {
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-medium text-slate-800">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map(o => {
          const on = value === o
          return (
            <button
              key={o}
              type="button"
              aria-pressed={on}
              onClick={() => onChange(on ? "" : o)}
              className={`rounded-full border px-3.5 py-2 text-sm transition ${on
                ? "border-teal-700 bg-teal-700 text-white"
                : "border-slate-300 bg-white text-slate-700 hover:border-teal-600"}`}
            >
              {o}
            </button>
          )
        })}
      </div>
    </fieldset>
  )
}

export default function RentalForm({ citySlug, cityName, waUrl }: {
  citySlug?: string; cityName?: string; waUrl: string
}) {
  const [f, setF] = useState({
    firstName: "", lastName: "", phone: "", email: "", bedrooms: "", budget: "", moveIn: "", message: "", website: "",
  })
  const [community, setCommunity] = useState("")
  const [smsConsent, setSmsConsent] = useState(false)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState(false)
  const set = (k: keyof typeof f) => (v: string) => setF(p => ({ ...p, [k]: v }))

  useEffect(() => {
    const c = new URLSearchParams(window.location.search).get("comunidad")
    if (c) setCommunity(c.replace(/[\r\n<>]+/g, " ").trim().slice(0, 80))
  }, [])

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    if (!f.firstName.trim()) return setError("Escribe tu nombre.")
    if (!f.phone.trim() && !f.email.trim()) return setError("Déjanos un teléfono o un correo para contactarte.")
    const digits = f.phone.replace(/\D/g, "")
    // Ten digits is a US number; anything typed with "+" keeps its own prefix.
    const phone = !digits ? "" : f.phone.trim().startsWith("+") ? `+${digits}` : digits.length === 10 ? `+1${digits}` : `+${digits}`

    const q = new URLSearchParams(window.location.search)
    const parts = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "fbclid"]
      .map(k => (q.get(k) ? `${k}=${q.get(k)}` : "")).filter(Boolean)
    if (!parts.length && document.referrer) parts.push(`referrer=${document.referrer}`)

    setSending(true)
    try {
      const res = await fetch("/api/rentas/lead", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...f, phone, smsConsent, city: citySlug || "", community,
          sourceDetail: [`pagina=${window.location.pathname}`, ...parts].join(" · "),
          utmSource: q.get("utm_source") || "",
          utmCampaign: q.get("utm_campaign") || "",
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || "No pudimos enviar tu solicitud.")
      try { (window as any).fbq?.("track", "Lead", { content_name: `Rentas ${cityName || "South Florida"}` }) } catch {}
      trackVibe("lead")
      setDone(true)
    } catch (err: any) {
      setError(err.message || "No pudimos enviar tu solicitud.")
    } finally {
      setSending(false)
    }
  }

  if (done) {
    return (
      <div className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200 sm:p-8" role="status">
        <CheckCircle2 className="h-10 w-10 text-teal-700" aria-hidden="true" />
        <h3 className="mt-4 text-xl font-semibold text-slate-900">
          ¡Gracias, {f.firstName.trim().split(" ")[0]}! Recibimos tu solicitud.
        </h3>
        <p className="mt-2 text-slate-600">
          Te contactamos pronto con opciones de renta{cityName ? ` en ${cityName}` : ""} que encajen con lo que buscas.
          Si prefieres, escríbenos ahora mismo por WhatsApp.
        </p>
        <a href={waUrl} className="mt-5 inline-flex rounded-full bg-teal-700 px-5 py-3 text-sm font-semibold text-white hover:bg-teal-800">
          Escribir por WhatsApp
        </a>
      </div>
    )
  }

  const input = "w-full rounded-xl border border-slate-300 bg-white px-3.5 py-3 text-[15px] outline-none focus:border-teal-700"
  return (
    <form onSubmit={submit} noValidate className="space-y-5 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200 sm:p-8">
      {community && (
        <p className="rounded-xl bg-teal-50 px-4 py-3 text-sm text-teal-900">
          Preguntas por: <strong>{community}</strong>
        </p>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1.5 block text-sm font-medium text-slate-800">Nombre *</span>
          <input className={input} autoComplete="given-name" value={f.firstName} onChange={e => set("firstName")(e.target.value)} required />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-sm font-medium text-slate-800">Apellido</span>
          <input className={input} autoComplete="family-name" value={f.lastName} onChange={e => set("lastName")(e.target.value)} />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-sm font-medium text-slate-800">Teléfono / WhatsApp</span>
          <input type="tel" inputMode="tel" className={input} autoComplete="tel" placeholder="305 555 1234" value={f.phone} onChange={e => set("phone")(e.target.value)} />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-sm font-medium text-slate-800">Correo</span>
          <input type="email" className={input} autoComplete="email" value={f.email} onChange={e => set("email")(e.target.value)} />
        </label>
      </div>

      <Choice legend="¿Cuántas habitaciones?" options={BEDROOMS} value={f.bedrooms} onChange={set("bedrooms")} />
      <Choice legend="Presupuesto mensual" options={BUDGETS} value={f.budget} onChange={set("budget")} />
      <Choice legend="¿Cuándo te quieres mudar?" options={MOVE_IN} value={f.moveIn} onChange={set("moveIn")} />

      <label className="block">
        <span className="mb-1.5 block text-sm font-medium text-slate-800">¿Algo más? (opcional)</span>
        <textarea rows={3} className={`${input} resize-none`} value={f.message} onChange={e => set("message")(e.target.value)} />
      </label>

      {/* Honeypot — hidden from people, filled in by bots. */}
      <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
        <label>No llenar <input tabIndex={-1} autoComplete="off" value={f.website} onChange={e => set("website")(e.target.value)} /></label>
      </div>

      <label className="flex items-start gap-3 text-sm leading-relaxed text-slate-600">
        <input type="checkbox" className="mt-1 h-4 w-4 shrink-0" checked={smsConsent} onChange={e => setSmsConsent(e.target.checked)} />
        <span>
          Acepto que Catherine Gomez Realtors Group me contacte por WhatsApp, mensaje de texto o llamada
          sobre esta solicitud. Puedo cancelar en cualquier momento respondiendo STOP.
        </span>
      </label>

      {error && <p className="text-sm text-red-700" role="alert">{error}</p>}

      <button
        type="submit"
        disabled={sending}
        className="flex w-full items-center justify-center gap-2 rounded-full bg-teal-700 px-6 py-4 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
      >
        {sending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
        {sending ? "Enviando…" : "Quiero ver rentas disponibles"}
      </button>
      <p className="text-xs text-slate-500">
        Tus datos se usan solo para atender esta solicitud. <a href="/privacy" className="underline">Política de privacidad</a>.
      </p>
    </form>
  )
}
