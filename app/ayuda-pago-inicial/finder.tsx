"use client"

/**
 * The /ayuda-pago-inicial finder: 7 one-tap questions → the kinds of help to
 * ask about, ranked, on screen with no form in front of it. Then the offer:
 * "check my case with a lender" (saves the lead) and Catherine's calendar.
 */

import { useMemo, useState } from "react"
import { ArrowLeft, ArrowRight, Loader2, CheckCircle2, AlertCircle, RotateCcw } from "lucide-react"
import BookingForm from "../primera-casa/booking-form"
import {
  COUNTIES, WORK, INCOME, CREDIT, SAVINGS, INCOME_PROOF, FIT_LABEL,
  findHelp, headsUp, type Answers, type Fit,
} from "./programs"
import { trackVibe } from "@/components/vibe-pixel"

function campaignDetail(): { detail: string; utmCampaign: string } {
  if (typeof window === "undefined") return { detail: "", utmCampaign: "" }
  const q = new URLSearchParams(window.location.search)
  const keys = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term", "fbclid"]
  const parts = keys.map(k => (q.get(k) ? `${k}=${q.get(k)}` : "")).filter(Boolean)
  if (!parts.length && document.referrer) parts.push(`referrer=${document.referrer}`)
  return { detail: ["pagina=/ayuda-pago-inicial", ...parts].join(" · "), utmCampaign: q.get("utm_campaign") || "" }
}

function Choice({ label, active, onClick }: { label: string; active: boolean; onClick: () => void }) {
  return (
    <button
      type="button" onClick={onClick} aria-pressed={active}
      className={[
        "w-full rounded-xl border-2 px-5 py-4 text-left text-base font-medium transition",
        active ? "border-indigo-700 bg-indigo-50 text-indigo-900" : "border-slate-200 bg-white text-slate-800 hover:border-indigo-400",
      ].join(" ")}
    >
      {label}
    </button>
  )
}

const FIT_STYLE: Record<Fit, string> = {
  alta: "bg-emerald-100 text-emerald-900",
  posible: "bg-sky-100 text-sky-900",
  revisar: "bg-slate-100 text-slate-700",
}

const input = "mt-1 w-full rounded-lg border border-slate-300 bg-white px-4 py-3 text-base outline-none focus:border-indigo-700"
const EMPTY: Answers = { firstTime: "", county: "", work: "", income: "", credit: "", savings: "", proof: "" }

export default function Finder({ whatsappUrl }: { whatsappUrl: string }) {
  const [step, setStep] = useState(0)
  const [a, setA] = useState<Answers>(EMPTY)

  const choose = <K extends keyof Answers>(k: K, v: Answers[K]) => {
    setA(prev => ({ ...prev, [k]: v }))
    setStep(s => s + 1)
  }

  const QUESTIONS: { title: string; hint?: string; body: React.ReactNode }[] = [
    {
      title: "¿Has sido dueño de una vivienda en los últimos 3 años?",
      hint: "Si no, cuentas como comprador de primera vez aunque hayas tenido casa antes.",
      body: (["No, sería mi primera casa", "Sí"] as const).map(l => (
        <Choice key={l} label={l} active={a.firstTime === (l === "Sí" ? "No" : "Sí")} onClick={() => choose("firstTime", l === "Sí" ? "No" : "Sí")} />
      )),
    },
    { title: "¿Dónde quieres comprar?", body: COUNTIES.map(v => <Choice key={v} label={v} active={a.county === v} onClick={() => choose("county", v)} />) },
    {
      title: "¿Alguno de estos aplica a ti?",
      hint: "Hay programas para veteranos y para personas que trabajan tiempo completo en Florida.",
      body: WORK.map(v => <Choice key={v} label={v} active={a.work === v} onClick={() => choose("work", v)} />),
    },
    {
      title: "¿Cuánto gana tu hogar al año, antes de impuestos?",
      hint: "De todos los que estarían en el préstamo. Los programas tienen límites de ingreso.",
      body: INCOME.map(v => <Choice key={v} label={v} active={a.income === v} onClick={() => choose("income", v)} />),
    },
    {
      title: "¿Cuál es tu puntaje de crédito aproximado?",
      hint: "Si no lo sabes, no pasa nada.",
      body: CREDIT.map(v => <Choice key={v} label={v} active={a.credit === v} onClick={() => choose("credit", v)} />),
    },
    { title: "¿Cuánto tienes ahorrado para la compra?", body: SAVINGS.map(v => <Choice key={v} label={v} active={a.savings === v} onClick={() => choose("savings", v)} />) },
    {
      title: "¿Cómo compruebas tus ingresos?",
      hint: "Cambia qué préstamos y programas puedes usar.",
      body: INCOME_PROOF.map(v => <Choice key={v} label={v} active={a.proof === v} onClick={() => choose("proof", v)} />),
    },
  ]
  const done = step >= QUESTIONS.length
  const programs = useMemo(() => (done ? findHelp(a) : []), [done, a])
  const notes = useMemo(() => (done ? headsUp(a) : []), [done, a])

  // ── lead form ──
  const [contact, setContact] = useState({ firstName: "", lastName: "", email: "", phone: "", website: "" })
  const [consent, setConsent] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [source, setSource] = useState({ detail: "", utmCampaign: "" })

  const top = programs.filter(p => p.fit === "alta").map(p => p.name)

  const submit = async (ev: React.FormEvent) => {
    ev.preventDefault()
    setError(null)
    if (!contact.firstName.trim()) return setError("Escribe tu nombre.")
    if (!contact.email.trim() && !contact.phone.trim()) return setError("Déjanos tu correo o tu WhatsApp.")
    const src = campaignDetail()
    setSource(src)
    setSaving(true)
    try {
      const res = await fetch("/api/ayuda-pago-inicial/lead", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...contact, smsConsent: consent, answers: a, programs: top, sourceDetail: src.detail, utmCampaign: src.utmCampaign }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || "No pudimos guardar tus datos.")
      try { (window as any).fbq?.("track", "Lead", { content_name: "Ayuda pago inicial — buscador" }) } catch {}
      trackVibe("lead")
      setSaved(true)
      setTimeout(() => document.getElementById("agenda")?.scrollIntoView({ behavior: "smooth" }), 50)
    } catch (err: any) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  if (!done) {
    const pct = Math.round((step / QUESTIONS.length) * 100)
    return (
      <div className="rounded-2xl bg-white p-5 shadow-lg ring-1 ring-black/5 sm:p-8">
        <div className="flex items-center justify-between text-xs font-medium text-slate-500">
          <span>Pregunta {step + 1} de {QUESTIONS.length}</span>
          <span>{pct}%</span>
        </div>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
          <div className="h-full rounded-full bg-indigo-700 transition-all" style={{ width: `${pct}%` }} />
        </div>
        <div className="mt-6">
          <h2 className="text-xl font-bold text-slate-900 sm:text-2xl">{QUESTIONS[step].title}</h2>
          {QUESTIONS[step].hint && <p className="mt-2 text-sm text-slate-500">{QUESTIONS[step].hint}</p>}
          <div className="mt-5 space-y-3">{QUESTIONS[step].body}</div>
        </div>
        {step > 0 && (
          <button type="button" onClick={() => setStep(s => s - 1)} className="mt-5 inline-flex items-center gap-1 text-sm font-medium text-slate-500 hover:text-slate-800">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Atrás
          </button>
        )}
      </div>
    )
  }

  return (
    <div className="space-y-6" aria-live="polite">
      <div className="rounded-2xl bg-indigo-900 p-6 text-white sm:p-8">
        <p className="text-sm font-semibold uppercase tracking-[0.18em] text-indigo-200">Tu resultado</p>
        <h2 className="mt-3 text-2xl font-bold leading-tight sm:text-3xl">
          {top.length} {top.length === 1 ? "tipo de ayuda" : "tipos de ayuda"} para preguntar primero
        </h2>
        <p className="mt-3 text-indigo-50">
          Según tus respuestas, estas son las ayudas que vale la pena revisar con un prestamista. Esto no es una aprobación: cada
          programa confirma sus requisitos y si tiene fondos en este momento.
        </p>
        <button type="button" onClick={() => { setA(EMPTY); setStep(0); setSaved(false) }} className="mt-4 inline-flex items-center gap-1.5 text-sm text-indigo-200 underline">
          <RotateCcw className="h-4 w-4" aria-hidden="true" /> Volver a empezar
        </button>
      </div>

      {notes.length > 0 && (
        <ul className="space-y-3">
          {notes.map(n => (
            <li key={n} className="flex gap-3 rounded-xl bg-amber-50 p-4 text-sm text-amber-900">
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" /><span>{n}</span>
            </li>
          ))}
        </ul>
      )}

      <ol className="space-y-4">
        {programs.map(p => (
          <li key={p.id} className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-black/5 sm:p-6">
            <span className={`inline-flex rounded-full px-3 py-1 text-xs font-semibold ${FIT_STYLE[p.fit]}`}>{FIT_LABEL[p.fit]}</span>
            <h3 className="mt-3 text-lg font-semibold text-slate-900">{p.name}</h3>
            <p className="mt-2 text-sm text-slate-700">{p.what}</p>
            <dl className="mt-3 space-y-2 text-sm">
              <div><dt className="inline font-semibold text-slate-900">Para quién: </dt><dd className="inline text-slate-600">{p.who}</dd></div>
              <div><dt className="inline font-semibold text-slate-900">Qué revisar: </dt><dd className="inline text-slate-600">{p.check}</dd></div>
            </dl>
          </li>
        ))}
      </ol>

      <div className="rounded-2xl bg-white p-5 shadow-lg ring-2 ring-indigo-700/20 sm:p-8">
        {!saved ? (
          <form onSubmit={submit} className="space-y-4">
            <div>
              <h2 className="text-xl font-bold text-slate-900 sm:text-2xl">¿Quieres saber cuáles te aplican de verdad?</h2>
              <p className="mt-2 text-sm text-slate-600">
                Catherine revisa tu caso con un prestamista que trabaja estos programas y te dice cuáles tienen fondos hoy y cuánto
                efectivo necesitarías. Gratis, en español y sin compromiso.
              </p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block"><span className="text-sm font-medium text-slate-700">Nombre *</span>
                <input required autoComplete="given-name" value={contact.firstName} onChange={e => setContact({ ...contact, firstName: e.target.value })} className={input} /></label>
              <label className="block"><span className="text-sm font-medium text-slate-700">Apellido</span>
                <input autoComplete="family-name" value={contact.lastName} onChange={e => setContact({ ...contact, lastName: e.target.value })} className={input} /></label>
              <label className="block"><span className="text-sm font-medium text-slate-700">WhatsApp / Celular</span>
                <input type="tel" autoComplete="tel" inputMode="tel" value={contact.phone} onChange={e => setContact({ ...contact, phone: e.target.value })} className={input} /></label>
              <label className="block"><span className="text-sm font-medium text-slate-700">Correo electrónico</span>
                <input type="email" autoComplete="email" value={contact.email} onChange={e => setContact({ ...contact, email: e.target.value })} className={input} /></label>
            </div>
            <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
              <label>No llenar <input tabIndex={-1} autoComplete="off" value={contact.website} onChange={e => setContact({ ...contact, website: e.target.value })} /></label>
            </div>
            <label className="flex items-start gap-3 text-sm leading-relaxed text-slate-600">
              <input type="checkbox" className="mt-1 h-4 w-4 shrink-0" checked={consent} onChange={e => setConsent(e.target.checked)} />
              <span>
                Acepto que Catherine Gomez Realtors Group me contacte por WhatsApp, mensaje de texto o llamada sobre programas de
                ayuda y casas. Puedo cancelar en cualquier momento respondiendo STOP. No es requisito para comprar.
              </span>
            </label>
            {error && <p className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">{error}</p>}
            <button type="submit" disabled={saving} className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-700 px-6 py-4 text-base font-semibold text-white hover:bg-indigo-800 disabled:opacity-60">
              {saving ? <><Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" /> Enviando…</> : <>Revisar mi caso <ArrowRight className="h-5 w-5" aria-hidden="true" /></>}
            </button>
            <p className="text-center text-sm text-slate-500">
              ¿Prefieres escribir? <a href={whatsappUrl} target="_blank" rel="noopener noreferrer" className="font-medium text-indigo-800 underline">WhatsApp</a>
            </p>
          </form>
        ) : (
          <div id="agenda" className="scroll-mt-6 space-y-5">
            <div className="flex items-start gap-3 rounded-xl bg-indigo-50 p-4 text-indigo-900">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
              <p className="text-sm">Listo, {contact.firstName}. Si quieres adelantar, elige un horario para una llamada de 15 a 30 minutos con Catherine.</p>
            </div>
            <BookingForm
              prefill={{
                firstName: contact.firstName, lastName: contact.lastName, email: contact.email, phone: contact.phone,
                summary: `Ayuda pago inicial: ${[a.county, a.work, a.income, `crédito ${a.credit}`, `ahorros ${a.savings}`, a.proof].join(" · ")}. Preguntar primero: ${top.join("; ")}.`,
              }}
              sourceDetail={source.detail}
              topic="Ayuda para el pago inicial — revisar programas"
              source="AYUDA_PAGO_INICIAL"
            />
          </div>
        )}
      </div>
    </div>
  )
}
