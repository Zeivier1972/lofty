"use client"

/**
 * Reporte de llamadas — every call in a period (dialer, Sofía AI, logged by
 * hand): who answered, who didn't, who is interested, by source/campaign, best
 * hours, speed-to-lead, funnel to closing, and follow-up lists that load
 * straight into the dialer. Same numbers Aria reads (lib/call-report.ts).
 */

import { Fragment, useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from "recharts"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Download, Loader2, PhoneCall, PhoneOff, Voicemail, CalendarCheck, PhoneIncoming, XCircle, Clock, Zap, ChevronDown, ChevronRight, Users } from "lucide-react"
import type { CallReport, Bucket, FollowUp, CallRow, Person } from "@/lib/call-report"

const PERIODS = [
  { v: "today", l: "Hoy" }, { v: "yesterday", l: "Ayer" }, { v: "7d", l: "7 días" }, { v: "30d", l: "30 días" }, { v: "90d", l: "90 días" },
]
const OUTCOME: Record<string, { l: string; c: string }> = {
  answered: { l: "Contestó", c: "bg-green-100 text-green-800" },
  voicemail: { l: "Buzón", c: "bg-amber-100 text-amber-800" },
  no_answer: { l: "No contestó", c: "bg-red-100 text-red-700" },
  busy: { l: "Ocupado", c: "bg-orange-100 text-orange-800" },
  failed: { l: "Falló", c: "bg-gray-200 text-gray-700" },
  unknown: { l: "Sin resultado", c: "bg-gray-100 text-gray-600" },
}
const INTEREST: Record<string, { l: string; c: string }> = {
  appointment: { l: "Cita", c: "bg-emerald-100 text-emerald-800" },
  callback: { l: "Devolver llamada", c: "bg-blue-100 text-blue-800" },
  not_interested: { l: "No interesado", c: "bg-gray-200 text-gray-700" },
  unclassified: { l: "Sin clasificar", c: "bg-gray-100 text-gray-500" },
}

const fmtTime = (iso: string, multiDay: boolean) =>
  new Date(iso).toLocaleString("es-US", {
    timeZone: "America/New_York", hour: "numeric", minute: "2-digit",
    ...(multiDay ? { month: "short", day: "numeric" } : {}),
  })
const fmtHour = (h: number) => `${((h + 11) % 12) + 1}${h < 12 ? "am" : "pm"}`
const fmtMins = (m: number | null) => (m == null ? "—" : m < 60 ? `${m} min` : m < 1440 ? `${Math.round(m / 60)} h` : `${Math.round(m / 1440)} d`)

function Kpi({ label, value, sub, icon: Icon, tone }: { label: string; value: string | number; sub?: string; icon: any; tone: string }) {
  return (
    <Card className="border-0 shadow-sm">
      <CardContent className="p-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-xs text-gray-500">{label}</p>
            <p className="mt-1 text-2xl font-bold text-gray-900">{value}</p>
            {sub && <p className="text-xs text-gray-500 mt-0.5">{sub}</p>}
          </div>
          <div className={`flex h-9 w-9 items-center justify-center rounded-xl ${tone}`}><Icon className="h-4 w-4" /></div>
        </div>
      </CardContent>
    </Card>
  )
}

const INTEREST_BADGE: Record<string, { label: string; cls: string }> = {
  appointment: { label: "Cita", cls: "bg-emerald-100 text-emerald-700" },
  callback: { label: "Devolver llamada", cls: "bg-blue-100 text-blue-700" },
  not_interested: { label: "No interesado", cls: "bg-gray-100 text-gray-600" },
}

// The people behind one row: who answered / who didn't, and one tap to send
// them to Contacts (bulk email, text, Smart Plan, tag) or to the dialer.
function PeoplePanel({ b }: { b: Bucket }) {
  const [tab, setTab] = useState<"answered" | "notAnswered">("answered")
  const people: Person[] = b.people?.[tab] || []
  const ids = people.map(p => p.contactId).slice(0, 300)
  const label = `${tab === "answered" ? "Contestaron" : "No contestaron"} — ${b.key}`
  const [downloading, setDownloading] = useState(false)
  async function downloadList() {
    setDownloading(true)
    try {
      const r = await fetch("/api/reports/calls/people", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ label, people: people.map(p => ({ contactId: p.contactId, interest: p.interest })) }),
      })
      if (!r.ok) return
      const blob = await r.blob()
      const name = /filename="([^"]+)"/.exec(r.headers.get("Content-Disposition") || "")?.[1] || "lista.csv"
      const url = URL.createObjectURL(blob)
      const a = document.createElement("a")
      a.href = url; a.download = name
      document.body.appendChild(a); a.click(); a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } finally {
      setDownloading(false)
    }
  }
  return (
    <div className="rounded-lg bg-gray-50 p-3">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        {(["answered", "notAnswered"] as const).map(t => (
          <button key={t} type="button" onClick={() => setTab(t)}
            className={`rounded-full px-3 py-1 text-xs font-semibold ${tab === t ? "bg-lofty-600 text-white" : "bg-white text-gray-600 border"}`}>
            {t === "answered" ? `Contestaron (${b.people?.answered.length || 0})` : `No contestaron (${b.people?.notAnswered.length || 0})`}
          </button>
        ))}
        {ids.length > 0 && (
          <div className="ml-auto flex flex-wrap gap-2">
            <Link href={`/contacts?ids=${ids.join(",")}&idsLabel=${encodeURIComponent(label)}`}
              className="inline-flex items-center gap-1 rounded-lg bg-lofty-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-lofty-700"
              title="Ábrelos en Contactos, selecciona todos y envíales un email, un texto, una etiqueta o un Smart Plan">
              <Users className="h-3.5 w-3.5" /> Enviar a campaña ({ids.length})
            </Link>
            <Link href={`/dialer?queue=${ids.join(",")}`}
              className="inline-flex items-center gap-1 rounded-lg border bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-100">
              <PhoneCall className="h-3.5 w-3.5" /> Llamar a todos
            </Link>
            <button type="button" onClick={downloadList} disabled={downloading}
              title="Descarga esta lista (una fila por persona) para subirla a Facebook, Mailchimp u otra herramienta"
              className="inline-flex items-center gap-1 rounded-lg border bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-100 disabled:opacity-50">
              {downloading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />} Descargar lista
            </button>
          </div>
        )}
      </div>
      {people.length === 0 ? (
        <p className="py-2 text-sm text-gray-400">Nadie en esta lista.</p>
      ) : (
        <ul className="grid gap-x-6 sm:grid-cols-2">
          {people.slice(0, 200).map(p => (
            <li key={p.contactId} className="flex items-center justify-between gap-2 border-b border-gray-200/70 py-1.5 last:border-0">
              <Link href={`/contacts/${p.contactId}`} className="truncate font-medium text-gray-900 hover:underline">{p.name}</Link>
              <span className="flex shrink-0 items-center gap-2">
                {p.interest && INTEREST_BADGE[p.interest] && (
                  <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${INTEREST_BADGE[p.interest].cls}`}>{INTEREST_BADGE[p.interest].label}</span>
                )}
                {p.phone && <a href={`tel:${p.phone}`} className="text-xs text-gray-500 hover:underline">{p.phone}</a>}
              </span>
            </li>
          ))}
        </ul>
      )}
      {people.length > 200 && <p className="mt-1 text-xs text-gray-500">…y {people.length - 200} más — ábrelos todos con “Enviar a campaña”.</p>}
    </div>
  )
}

function BucketTable({ title, rows, firstCol, hint }: { title: string; rows: Bucket[]; firstCol: string; hint?: string }) {
  const [open, setOpen] = useState<string | null>(null)
  if (!rows.length) return null
  const clickable = rows.some(r => r.people)
  return (
    <Card className="border-0 shadow-sm">
      <CardHeader className="pb-2">
        <CardTitle className="text-base font-semibold">{title}</CardTitle>
        {hint && <p className="text-xs text-gray-500">{hint}</p>}
        {clickable && <p className="text-xs text-lofty-700">Toca una fila para ver quién contestó y enviarlos a una campaña.</p>}
      </CardHeader>
      <CardContent className="overflow-x-auto">
        <table className="w-full min-w-[560px] text-sm">
          <thead>
            <tr className="border-b text-left text-xs text-gray-500">
              <th className="py-2 pr-2">{firstCol}</th><th className="px-2 text-right">Llamadas</th><th className="px-2 text-right">Personas</th>
              <th className="px-2 text-right">Contestaron</th><th className="px-2 text-right">% contestó</th><th className="px-2 text-right">Citas</th>
              <th className="px-2 text-right">Devolver</th><th className="px-2 text-right">No interesados</th><th className="pl-2 text-right">% interés</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(b => {
              const isOpen = open === b.key
              return (
                <Fragment key={b.key}>
                  <tr
                    className={`border-b last:border-0 ${b.people ? "cursor-pointer hover:bg-gray-50" : ""} ${isOpen ? "bg-gray-50" : ""}`}
                    onClick={b.people ? () => setOpen(isOpen ? null : b.key) : undefined}
                  >
                    <td className="py-2 pr-2 font-medium text-gray-800">
                      <span className="inline-flex items-center gap-1">
                        {b.people && (isOpen ? <ChevronDown className="h-3.5 w-3.5 text-gray-400" /> : <ChevronRight className="h-3.5 w-3.5 text-gray-400" />)}
                        {b.key}
                      </span>
                    </td>
                    <td className="px-2 text-right">{b.dials}</td><td className="px-2 text-right">{b.contacts}</td>
                    <td className={`px-2 text-right ${b.people ? "font-semibold text-lofty-700 underline decoration-dotted" : ""}`}>{b.answered}</td>
                    <td className={`px-2 text-right font-medium ${b.connectRate >= 30 ? "text-green-700" : b.connectRate < 15 && b.dials >= 10 ? "text-red-600" : ""}`}>{b.connectRate}%</td>
                    <td className="px-2 text-right">{b.appointments}</td><td className="px-2 text-right">{b.callbacks}</td>
                    <td className="px-2 text-right">{b.notInterested}</td><td className="pl-2 text-right">{b.interestRate}%</td>
                  </tr>
                  {isOpen && b.people && (
                    <tr className="border-b"><td colSpan={9} className="pb-3"><PeoplePanel b={b} /></td></tr>
                  )}
                </Fragment>
              )
            })}
          </tbody>
        </table>
      </CardContent>
    </Card>
  )
}

function FollowUpList({ title, hint, items, tone }: { title: string; hint: string; items: FollowUp[]; tone: string }) {
  const ids = items.map(i => i.contactId).join(",")
  return (
    <Card className="border-0 shadow-sm">
      <CardHeader className="pb-2">
        <div className="flex items-start justify-between gap-2">
          <div>
            <CardTitle className="text-base font-semibold"><span className={`mr-2 inline-block h-2 w-2 rounded-full ${tone}`} />{title} ({items.length})</CardTitle>
            <p className="text-xs text-gray-500 mt-0.5">{hint}</p>
          </div>
          {items.length > 0 && (
            <Link href={`/dialer?queue=${ids}`} className="shrink-0 rounded-lg bg-lofty-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-lofty-700">
              Llamar a todos
            </Link>
          )}
        </div>
      </CardHeader>
      <CardContent>
        {items.length === 0 ? <p className="text-sm text-gray-400">Nadie por ahora 👍</p> : (
          <ul className="divide-y">
            {items.map(i => (
              <li key={i.contactId} className="flex items-center justify-between gap-3 py-2">
                <div className="min-w-0">
                  <Link href={`/contacts/${i.contactId}`} className="font-medium text-gray-900 hover:underline">{i.name}</Link>
                  <p className="truncate text-xs text-gray-500">{i.detail}</p>
                </div>
                {i.phone && <a href={`/dialer?contactId=${i.contactId}`} className="shrink-0 text-xs text-lofty-700 hover:underline">{i.phone}</a>}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}

export default function CallReportClient() {
  const [period, setPeriod] = useState("today")
  const [data, setData] = useState<CallReport | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [filter, setFilter] = useState<string>("all")

  useEffect(() => {
    let cancelled = false
    setLoading(true); setError(null)
    fetch(`/api/reports/calls?period=${period}`)
      .then(async r => { const j = await r.json(); if (!r.ok) throw new Error(j.error || "Error"); return j })
      .then(j => { if (!cancelled) setData(j) })
      .catch(e => { if (!cancelled) setError(e.message || "No se pudo cargar") })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [period])

  const multiDay = (data?.period.days || 1) > 1
  const calls = useMemo(() => {
    const all = data?.calls || []
    if (filter === "all") return all
    if (filter === "interested") return all.filter(c => c.interest === "appointment" || c.interest === "callback")
    if (filter === "not_interested") return all.filter(c => c.interest === "not_interested")
    if (filter === "not_reached") return all.filter(c => c.outcome !== "answered")
    return all.filter(c => c.outcome === filter)
  }, [data, filter])

  const t = data?.totals
  const s = data?.speedToLead
  const f = data?.funnel

  return (
    <div className="space-y-5 p-4 sm:p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Reporte de llamadas</h1>
          <p className="text-sm text-gray-500">Tus llamadas del dialer, las de Sofía (IA) y las que registras a mano — quién contestó, quién está interesado y de qué campaña vienen.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-lg border bg-white p-0.5">
            {PERIODS.map(p => (
              <button key={p.v} onClick={() => setPeriod(p.v)}
                className={`whitespace-nowrap rounded-md px-3 py-1.5 text-sm ${period === p.v ? "bg-lofty-600 text-white" : "text-gray-600 hover:bg-gray-50"}`}>{p.l}</button>
            ))}
          </div>
          <a href={`/api/reports/calls?period=${period}&format=csv`} className="inline-flex items-center gap-1.5 rounded-lg border bg-white px-3 py-2 text-sm text-gray-700 hover:bg-gray-50">
            <Download className="h-4 w-4" /> CSV
          </a>
        </div>
      </div>

      {loading && <div className="flex items-center gap-2 text-gray-500"><Loader2 className="h-4 w-4 animate-spin" /> Cargando…</div>}
      {error && <p className="text-sm text-red-600">{error}</p>}

      {data && t && s && f && !loading && (
        <>
          <p className="text-xs text-gray-500">
            {data.period.label} · {data.period.from}{data.period.from !== data.period.to ? ` → ${data.period.to}` : ""} · hora de Miami.
            {" "}Pregúntale a Aria: <em>“dame el reporte de llamadas de hoy”</em>.
          </p>

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 xl:grid-cols-7">
            <Kpi label="Llamadas" value={t.dials} sub={`${t.contacts} personas${t.international ? ` · ${t.international} intl.` : ""}`} icon={PhoneCall} tone="bg-blue-50 text-blue-600" />
            <Kpi label="Contestaron" value={t.answered} sub={`${t.connectRate}% de las llamadas`} icon={PhoneIncoming} tone="bg-green-50 text-green-600" />
            <Kpi label="No contestaron" value={t.noAnswer} sub={`+ ${t.voicemail} buzón`} icon={PhoneOff} tone="bg-red-50 text-red-600" />
            <Kpi label="Citas" value={t.appointments} sub={`${t.interestRate}% interés de los que contestaron`} icon={CalendarCheck} tone="bg-emerald-50 text-emerald-600" />
            <Kpi label="Devolver llamada" value={t.callbacks} icon={Voicemail} tone="bg-sky-50 text-sky-600" />
            <Kpi label="No interesados" value={t.notInterested} icon={XCircle} tone="bg-gray-100 text-gray-600" />
            <Kpi label="Minutos hablados" value={t.talkMinutes} sub={t.avgTalkSec ? `promedio ${Math.round(t.avgTalkSec / 60 * 10) / 10} min` : undefined} icon={Clock} tone="bg-purple-50 text-purple-600" />
          </div>

          {data.notes.length > 0 && (
            <ul className="rounded-lg bg-amber-50 px-4 py-2 text-xs text-amber-900">{data.notes.map(n => <li key={n}>• {n}</li>)}</ul>
          )}

          {/* Follow-ups first: what to do next */}
          <div className="grid gap-4 lg:grid-cols-2">
            <FollowUpList title="Pidieron que les devuelvas la llamada" hint="Últimos 30 días, sin cita todavía" items={data.followUps.callbacksPending} tone="bg-blue-500" />
            <FollowUpList title="Contestaron, pero sin próximo paso" hint="Sin cita ni tarea pendiente — no los dejes enfriar" items={data.followUps.answeredNoNextStep} tone="bg-emerald-500" />
            <FollowUpList title="Leads nuevos sin llamar" hint="Llegaron en los últimos 7 días y nadie los ha llamado" items={data.followUps.newNotCalled} tone="bg-red-500" />
            <FollowUpList title="Nunca contestaron (3+ intentos)" hint="Cambia de canal: WhatsApp o SMS" items={data.followUps.neverReached} tone="bg-amber-500" />
          </div>

          {/* Sales funnel + speed to lead */}
          <div className="grid gap-4 lg:grid-cols-2">
            <Card className="border-0 shadow-sm">
              <CardHeader className="pb-2"><CardTitle className="text-base font-semibold">Embudo de ventas (personas llamadas en el periodo)</CardTitle></CardHeader>
              <CardContent className="space-y-2">
                {[
                  ["Llamados", f.contactsCalled], ["Contestaron", f.reached], ["Interesados (cita o devolver)", f.interested],
                  ["Con cita", f.withAppointment], ["Bajo contrato", f.underContract], ["Cerrados", f.closed],
                ].map(([l, n], i) => {
                  const w = f.contactsCalled ? Math.max(4, Math.round((Number(n) / f.contactsCalled) * 100)) : 0
                  return (
                    <div key={String(l)}>
                      <div className="flex justify-between text-xs text-gray-600"><span>{l}</span><span className="font-semibold text-gray-900">{n}</span></div>
                      <div className="mt-1 h-2 rounded bg-gray-100"><div className="h-2 rounded bg-lofty-500" style={{ width: `${w}%`, opacity: 1 - i * 0.12 }} /></div>
                    </div>
                  )
                })}
              </CardContent>
            </Card>
            <Card className="border-0 shadow-sm">
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center gap-2 text-base font-semibold"><Zap className="h-4 w-4 text-amber-500" /> Velocidad de respuesta a leads nuevos</CardTitle>
                <p className="text-xs text-gray-500">Llamar en los primeros 5 minutos multiplica las probabilidades de hablar con el lead.</p>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
                  <div><p className="text-xs text-gray-500">Leads nuevos</p><p className="text-xl font-bold">{s.newLeads}</p></div>
                  <div><p className="text-xs text-gray-500">≤ 5 min</p><p className="text-xl font-bold">{s.calledWithin5Min}</p></div>
                  <div><p className="text-xs text-gray-500">≤ 1 hora</p><p className="text-xl font-bold">{s.calledWithin1Hour}</p></div>
                  <div><p className="text-xs text-gray-500">Nunca llamados</p><p className={`text-xl font-bold ${s.neverCalled ? "text-red-600" : ""}`}>{s.neverCalled}</p></div>
                </div>
                <p className="mt-2 text-xs text-gray-500">Tiempo típico hasta la primera llamada: <strong>{fmtMins(s.medianMinutes)}</strong></p>
                {s.bySource.length > 0 && (
                  <table className="mt-3 w-full text-xs">
                    <thead><tr className="text-left text-gray-500"><th className="py-1">Fuente</th><th className="text-right">Nuevos</th><th className="text-right">Llamados</th><th className="text-right">Tiempo típico</th></tr></thead>
                    <tbody>{s.bySource.slice(0, 8).map(r => (
                      <tr key={r.key} className="border-t"><td className="py-1">{r.key}</td><td className="text-right">{r.newLeads}</td><td className="text-right">{r.called}</td><td className="text-right">{fmtMins(r.medianMinutes)}</td></tr>
                    ))}</tbody>
                  </table>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Charts */}
          <div className="grid gap-4 lg:grid-cols-2">
            {multiDay && (
              <Card className="border-0 shadow-sm">
                <CardHeader className="pb-2"><CardTitle className="text-base font-semibold">Llamadas por día</CardTitle></CardHeader>
                <CardContent className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.byDay.map(d => ({ dia: d.key.slice(5), Contestaron: d.answered, "No contestaron": d.dials - d.answered, Citas: d.appointments }))}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                      <XAxis dataKey="dia" fontSize={11} /><YAxis fontSize={11} allowDecimals={false} /><Tooltip /><Legend />
                      <Bar dataKey="Contestaron" stackId="a" fill="#10B981" />
                      <Bar dataKey="No contestaron" stackId="a" fill="#FCA5A5" />
                      <Bar dataKey="Citas" fill="#0e8fe9" />
                    </BarChart>
                  </ResponsiveContainer>
                </CardContent>
              </Card>
            )}
            <Card className="border-0 shadow-sm">
              <CardHeader className="pb-2">
                <CardTitle className="text-base font-semibold">¿A qué hora contestan más?</CardTitle>
                <p className="text-xs text-gray-500">
                  {data.bestHours.length
                    ? <>Mejores horas: {data.bestHours.map(b => `${b.hour} (${b.connectRate}%)`).join(" · ")}</>
                    : "Se necesitan al menos 5 llamadas por hora para recomendar horarios — elige 30 o 90 días."}
                </p>
              </CardHeader>
              <CardContent className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.byHour.map(h => ({ hora: fmtHour(h.hour), Llamadas: h.dials, Contestaron: h.answered }))}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                    <XAxis dataKey="hora" fontSize={11} /><YAxis fontSize={11} allowDecimals={false} /><Tooltip /><Legend />
                    <Bar dataKey="Llamadas" fill="#CBD5E1" />
                    <Bar dataKey="Contestaron" fill="#10B981" />
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
          </div>

          {/* Marketing connection */}
          <BucketTable title="Por fuente del lead (marketing)" firstCol="Fuente" rows={data.bySource}
            hint="¿Qué fuentes traen leads que contestan y se interesan? Rojo = menos de 15% contesta. Para inversión y ROI ve a Resultados por campaña." />
          <BucketTable title="Por campaña / etiqueta" firstCol="Etiqueta" rows={data.byTag} />
          <BucketTable title="Por quién llamó" firstCol="Quién" rows={data.byCaller} />
          <p className="text-xs text-gray-500">
            Para gasto en anuncios, costo por lead y ROI: <Link href="/attribution" className="text-lofty-700 underline">Resultados por campaña</Link>.
          </p>

          {/* Call-by-call log */}
          <Card className="border-0 shadow-sm">
            <CardHeader className="pb-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle className="text-base font-semibold">Todas las llamadas ({calls.length})</CardTitle>
                <select value={filter} onChange={e => setFilter(e.target.value)} className="rounded-lg border px-2 py-1.5 text-sm">
                  <option value="all">Todas</option>
                  <option value="answered">Contestaron</option>
                  <option value="not_reached">No contestaron / buzón</option>
                  <option value="interested">Interesados</option>
                  <option value="not_interested">No interesados</option>
                  <option value="unknown">Sin resultado</option>
                </select>
              </div>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              {calls.length === 0 ? <p className="text-sm text-gray-400">No hay llamadas en este periodo.</p> : (
                <table className="w-full min-w-[720px] text-sm">
                  <thead>
                    <tr className="border-b text-left text-xs text-gray-500">
                      <th className="py-2 pr-2">Hora</th><th className="px-2">Contacto</th><th className="px-2">Quién</th>
                      <th className="px-2">Resultado</th><th className="px-2">Interés</th><th className="px-2 text-right">Min</th>
                      <th className="px-2">Fuente</th><th className="pl-2">Resumen / notas</th>
                    </tr>
                  </thead>
                  <tbody>
                    {calls.map((c: CallRow) => (
                      <tr key={c.id} className="border-b align-top last:border-0">
                        <td className="whitespace-nowrap py-2 pr-2 text-gray-600">{fmtTime(c.at, multiDay)}</td>
                        <td className="px-2">
                          {c.contactId ? <Link href={`/contacts/${c.contactId}`} className="font-medium text-gray-900 hover:underline">{c.name}</Link> : c.name}
                          <div className="text-xs text-gray-400">{c.phone}{c.international ? " 🌎" : ""}</div>
                        </td>
                        <td className="px-2 text-gray-600">{c.caller}</td>
                        <td className="px-2"><span className={`rounded-full px-2 py-0.5 text-xs ${OUTCOME[c.outcome]?.c}`}>{OUTCOME[c.outcome]?.l}</span></td>
                        <td className="px-2">{c.interest && <span className={`rounded-full px-2 py-0.5 text-xs ${INTEREST[c.interest]?.c}`}>{INTEREST[c.interest]?.l}</span>}</td>
                        <td className="px-2 text-right text-gray-600">{c.durationSec ? Math.round(c.durationSec / 6) / 10 : ""}</td>
                        <td className="px-2 text-gray-600">{c.source}</td>
                        <td className="max-w-xs pl-2 text-xs text-gray-600">{c.summary}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  )
}
