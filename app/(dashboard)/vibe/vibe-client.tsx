"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { Tv, Loader2, RefreshCw, Pause, Play, AlertTriangle, Info, BarChart3 } from "lucide-react"
import NewCampaign from "./new-campaign"

type Advertiser = { id: string; name: string; url: string }
type Campaign = {
  id: string; advertiser_id: string; name: string; goal: string | null
  status: string; state: string | null; active: boolean
  start_date: string | null; end_date: string | null; budget: number | null
}
type CampaignTotals = {
  campaign_id: string; campaign_name: string; spend: number; impressions: number; completed_views: number
  sessions: number; leads: number; cpm: number | null; cost_per_lead: number | null; completion_rate: number | null
}
type Summary = {
  campaigns: CampaignTotals[]
  totals: { spend: number; impressions: number; completed_views: number; sessions: number; leads: number }
  days: { date: string; spend: number; impressions: number }[]
}

const STATE_LABEL: Record<string, { text: string; cls: string }> = {
  DELIVERING: { text: "Al aire", cls: "bg-emerald-100 text-emerald-700" },
  UPCOMING: { text: "Programada", cls: "bg-blue-100 text-blue-700" },
  PAUSED: { text: "En pausa", cls: "bg-amber-100 text-amber-700" },
  PENDING_REVIEW: { text: "En revisión", cls: "bg-purple-100 text-purple-700" },
  COMPLETED: { text: "Terminada", cls: "bg-gray-100 text-gray-600" },
  INACTIVE: { text: "Inactiva", cls: "bg-gray-100 text-gray-600" },
  ARCHIVED: { text: "Archivada", cls: "bg-gray-100 text-gray-500" },
  BLOCKED: { text: "Bloqueada", cls: "bg-red-100 text-red-700" },
  PAYMENT_ISSUE: { text: "Problema de pago", cls: "bg-red-100 text-red-700" },
}

const usd = (n: number | null | undefined) =>
  n == null ? "—" : n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 })
const num = (n: number) => Math.round(n).toLocaleString("en-US")
const date = (s: string | null) => (s ? new Date(s).toLocaleDateString("es-US", { month: "short", day: "numeric", year: "numeric" }) : "—")

export default function VibeClient() {
  const [loading, setLoading] = useState(true)
  const [configured, setConfigured] = useState(true)
  const [error, setError] = useState("")
  const [advertisers, setAdvertisers] = useState<Advertiser[]>([])
  const [campaigns, setCampaigns] = useState<Campaign[]>([])
  const [busyId, setBusyId] = useState("")
  const [days, setDays] = useState(30)
  const [report, setReport] = useState<{ state: "idle" | "running" | "ready" | "error"; msg?: string; data?: Summary }>({ state: "idle" })
  const poll = useRef<ReturnType<typeof setTimeout> | null>(null)

  const load = useCallback(async () => {
    setLoading(true); setError("")
    try {
      const r = await fetch("/api/vibe")
      const d = await r.json()
      setConfigured(d.configured !== false)
      if (!r.ok) throw new Error(d.error || "No se pudo conectar con Vibe.")
      setAdvertisers(d.advertisers || []); setCampaigns(d.campaigns || [])
    } catch (e: any) { setError(e.message) } finally { setLoading(false) }
  }, [])

  useEffect(() => { load(); return () => { if (poll.current) clearTimeout(poll.current) } }, [load])

  async function act(c: Campaign, action: "PAUSE" | "ACTIVATE") {
    if (action === "ACTIVATE" && !confirm(`¿Reactivar "${c.name}"? La campaña vuelve a salir al aire y a gastar presupuesto.`)) return
    if (action === "PAUSE" && !confirm(`¿Pausar "${c.name}"? Deja de salir al aire hasta que la reactives.`)) return
    setBusyId(c.id); setError("")
    try {
      const r = await fetch(`/api/vibe/campaigns/${c.id}/action`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action }),
      })
      const d = await r.json()
      if (!r.ok) throw new Error(d.error || "Error")
      setCampaigns(cs => cs.map(x => (x.id === c.id ? { ...x, ...d.campaign } : x)))
    } catch (e: any) { setError(e.message) } finally { setBusyId("") }
  }

  async function runReport() {
    if (poll.current) clearTimeout(poll.current)
    setReport({ state: "running", msg: "Pidiendo el reporte a Vibe…" })
    try {
      const r = await fetch("/api/vibe/reports", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ days }),
      })
      const d = await r.json()
      if (!r.ok) throw new Error(d.error || "Error")
      const id = d.report.id as string
      const started = Date.now()
      const check = async () => {
        try {
          const s = await fetch(`/api/vibe/reports/${id}`).then(x => x.json())
          if (s.error) throw new Error(s.error)
          if (s.status === "READY") return setReport({ state: "ready", data: s })
          if (Date.now() - started > 15 * 60 * 1000) throw new Error("Vibe tardó demasiado. Intenta de nuevo en unos minutos.")
          setReport({ state: "running", msg: "Vibe está preparando el reporte (suele tardar 1–3 minutos)…" })
          poll.current = setTimeout(check, 10_000) // Vibe: no más de una consulta cada 10 s
        } catch (e: any) { setReport({ state: "error", msg: e.message }) }
      }
      poll.current = setTimeout(check, 10_000)
    } catch (e: any) { setReport({ state: "error", msg: e.message }) }
  }

  const advName = (id: string) => advertisers.find(a => a.id === id)?.name || ""
  const visible = campaigns.filter(c => c.status !== "DELETED")

  return (
    <div className="p-4 md:p-6 max-w-6xl mx-auto space-y-6">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><Tv className="h-6 w-6 text-indigo-600" /> Vibe — anuncios en TV</h1>
          <p className="text-sm text-gray-500 mt-1">Tus campañas de TV por streaming: crea borradores, mira resultados y pausa o reactiva. Publicar (salir al aire) se hace dentro de Vibe.</p>
        </div>
        <button onClick={load} disabled={loading} className="inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm hover:bg-gray-50 disabled:opacity-50">
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /> Actualizar
        </button>
      </div>

      {!configured && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 flex gap-3">
          <Info className="h-5 w-5 shrink-0" />
          <div>Falta conectar Vibe. Agrega <b>VIBE_CLIENT_ID</b> y <b>VIBE_CLIENT_SECRET</b> en Railway (Variables) con las credenciales de tu app en Vibe → Developer tool → My applications.</div>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800 flex gap-3">
          <AlertTriangle className="h-5 w-5 shrink-0" /> <div>{error}</div>
        </div>
      )}

      {configured && (
        <>
          {advertisers.length > 0 && <NewCampaign advertisers={advertisers} onCreated={load} />}

          <section className="rounded-xl border bg-white">
            <div className="p-4 border-b flex items-center justify-between">
              <h2 className="font-semibold">Campañas {advertisers.length > 0 && <span className="text-gray-400 font-normal text-sm">· {advertisers.map(a => a.name).join(", ")}</span>}</h2>
              <span className="text-xs text-gray-400">{visible.length} en total</span>
            </div>
            {loading ? (
              <div className="p-8 flex justify-center"><Loader2 className="h-6 w-6 animate-spin text-gray-400" /></div>
            ) : visible.length === 0 ? (
              <p className="p-6 text-sm text-gray-500">{error ? "" : "Todavía no tienes campañas en Vibe."}</p>
            ) : (
              <div className="divide-y">
                {visible.map(c => {
                  const st = STATE_LABEL[c.state || ""] || { text: c.status === "DRAFT" ? "Borrador" : c.state || c.status, cls: "bg-gray-100 text-gray-600" }
                  const ended = !!c.end_date && new Date(c.end_date).getTime() < Date.now()
                  const canPause = c.status === "PUBLISHED" && c.active && !ended
                  const canResume = c.status === "PUBLISHED" && !c.active && !ended
                  return (
                    <div key={c.id} className="p-4 flex flex-col md:flex-row md:items-center gap-3">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-medium truncate">{c.name}</span>
                          <span className={`text-xs rounded-full px-2 py-0.5 ${st.cls}`}>{st.text}</span>
                        </div>
                        <div className="text-xs text-gray-500 mt-1">
                          {advertisers.length > 1 && <>{advName(c.advertiser_id)} · </>}
                          {date(c.start_date)} → {date(c.end_date)} · Presupuesto {usd(c.budget)}{c.goal ? ` · Objetivo ${c.goal}` : ""}
                        </div>
                      </div>
                      <div className="flex gap-2">
                        {canPause && (
                          <button onClick={() => act(c, "PAUSE")} disabled={busyId === c.id} className="inline-flex items-center gap-1 rounded-lg border px-3 py-1.5 text-sm hover:bg-amber-50 disabled:opacity-50">
                            {busyId === c.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Pause className="h-4 w-4" />} Pausar
                          </button>
                        )}
                        {canResume && (
                          <button onClick={() => act(c, "ACTIVATE")} disabled={busyId === c.id} className="inline-flex items-center gap-1 rounded-lg border px-3 py-1.5 text-sm hover:bg-emerald-50 disabled:opacity-50">
                            {busyId === c.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />} Reactivar
                          </button>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </section>

          <section className="rounded-xl border bg-white">
            <div className="p-4 border-b flex items-center justify-between gap-3 flex-wrap">
              <h2 className="font-semibold flex items-center gap-2"><BarChart3 className="h-5 w-5 text-indigo-600" /> Resultados</h2>
              <div className="flex items-center gap-2">
                <select value={days} onChange={e => setDays(Number(e.target.value))} className="rounded-lg border px-2 py-1.5 text-sm" aria-label="Periodo">
                  <option value={7}>Últimos 7 días</option>
                  <option value={14}>Últimos 14 días</option>
                  <option value={30}>Últimos 30 días</option>
                  <option value={45}>Últimos 45 días</option>
                </select>
                <button onClick={runReport} disabled={report.state === "running" || advertisers.length === 0} className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 text-white px-3 py-1.5 text-sm hover:bg-indigo-700 disabled:opacity-50">
                  {report.state === "running" ? <Loader2 className="h-4 w-4 animate-spin" /> : <BarChart3 className="h-4 w-4" />} Ver resultados
                </button>
              </div>
            </div>
            <div className="p-4">
              {report.state === "idle" && <p className="text-sm text-gray-500">Elige el periodo y toca “Ver resultados”. Vibe prepara el reporte en 1–3 minutos.</p>}
              {report.state === "running" && <p className="text-sm text-gray-600 flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" /> {report.msg}</p>}
              {report.state === "error" && <p className="text-sm text-red-700">{report.msg}</p>}
              {report.state === "ready" && report.data && (
                report.data.campaigns.length === 0 ? <p className="text-sm text-gray-500">Sin impresiones en este periodo.</p> : (
                  <div className="space-y-4">
                    <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
                      {[
                        ["Gasto", usd(report.data.totals.spend)],
                        ["Impresiones", num(report.data.totals.impressions)],
                        ["Vistas completas", num(report.data.totals.completed_views)],
                        ["Visitas al sitio", num(report.data.totals.sessions)],
                        ["Leads", num(report.data.totals.leads)],
                      ].map(([k, v]) => (
                        <div key={k} className="rounded-lg bg-gray-50 p-3">
                          <div className="text-xs text-gray-500">{k}</div>
                          <div className="text-lg font-semibold">{v}</div>
                        </div>
                      ))}
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="text-left text-xs text-gray-500 border-b">
                            <th className="py-2 pr-3">Campaña</th><th className="py-2 pr-3 text-right">Gasto</th>
                            <th className="py-2 pr-3 text-right">Impresiones</th><th className="py-2 pr-3 text-right">CPM</th>
                            <th className="py-2 pr-3 text-right">% vista completa</th><th className="py-2 pr-3 text-right">Visitas</th>
                            <th className="py-2 pr-3 text-right">Leads</th><th className="py-2 text-right">Costo por lead</th>
                          </tr>
                        </thead>
                        <tbody>
                          {report.data.campaigns.map(c => (
                            <tr key={c.campaign_id} className="border-b last:border-0">
                              <td className="py-2 pr-3">{c.campaign_name}</td>
                              <td className="py-2 pr-3 text-right">{usd(c.spend)}</td>
                              <td className="py-2 pr-3 text-right">{num(c.impressions)}</td>
                              <td className="py-2 pr-3 text-right">{usd(c.cpm)}</td>
                              <td className="py-2 pr-3 text-right">{c.completion_rate == null ? "—" : `${c.completion_rate}%`}</td>
                              <td className="py-2 pr-3 text-right">{num(c.sessions)}</td>
                              <td className="py-2 pr-3 text-right">{num(c.leads)}</td>
                              <td className="py-2 text-right">{usd(c.cost_per_lead)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <p className="text-xs text-gray-400">Datos de Vibe, hora de Nueva York. Visitas y leads dependen del pixel de Vibe en tu sitio y se atribuyen con una ventana de 7 días.</p>
                  </div>
                )
              )}
            </div>
          </section>
        </>
      )}
    </div>
  )
}
