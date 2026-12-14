"use client"

import { useEffect, useMemo, useState } from "react"
import { Loader2, Plus, X, Search, Upload, CheckCircle2, AlertTriangle, Info } from "lucide-react"

type Advertiser = { id: string; name: string }
type Place = { id: string; label: string; reach: number; type: "REGION" | "METRO" | "CITY" | "ZIPCODE" }
type Creative = { id: string; name: string; approval_status: string; approval_details: string | null }

const GOALS = {
  AWARENESS: { label: "Que te conozcan (alcance en TV)", note: "No necesita el pixel de Vibe.", types: { CPM: "Costo por 1,000 vistas (CPM)", COST_PER_UNIQUE_HOUSEHOLD: "Costo por hogar alcanzado" } },
  TRAFFIC: { label: "Visitas a tu sitio web", note: "Para publicarla, el pixel de Vibe debe estar instalado en tu sitio y recibiendo visitas.", types: { COST_PER_SESSION: "Costo por visita" } },
  LEADS: { label: "Leads (formularios)", note: "Para publicarla, el pixel de Vibe debe estar recibiendo visitas y eventos de lead.", types: { COST_PER_LEAD: "Costo por lead" } },
} as const
type Goal = keyof typeof GOALS

const DAYPARTS: Record<string, string> = {
  ANY_TIME_ANY_DAY: "Todo el día, todos los días",
  PRIMETIME: "Horario estelar (prime time)",
  AFTER_WORK: "Después del trabajo",
  WORK_HOURS: "Horario laboral",
  WEEKEND: "Fines de semana",
  WORK_DAYS: "Lunes a viernes",
}
const PLACE_TYPE: Record<string, string> = { REGION: "Estado", METRO: "Área metro (DMA)", CITY: "Ciudad", ZIPCODE: "Código postal" }
const APPROVAL: Record<string, { text: string; cls: string }> = {
  AUTHORIZED: { text: "Aprobado", cls: "text-emerald-700" },
  PENDING_REVIEW: { text: "En revisión de Vibe", cls: "text-purple-700" },
  PROCESSING: { text: "Procesando", cls: "text-blue-700" },
  BLOCKED: { text: "Rechazado", cls: "text-red-700" },
}

const miamiToday = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" })
const addDays = (ymd: string, n: number) => {
  const d = new Date(ymd + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10)
}
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b + "T12:00:00Z") - Date.parse(a + "T12:00:00Z")) / 86_400_000) + 1
const usd = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 })

/** Reads width/height/duration in the browser so a vertical Reel is caught before uploading. */
function probeVideo(file: File): Promise<{ w: number; h: number; secs: number }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const v = document.createElement("video")
    v.preload = "metadata"
    v.onloadedmetadata = () => { resolve({ w: v.videoWidth, h: v.videoHeight, secs: v.duration }); URL.revokeObjectURL(url) }
    v.onerror = () => { reject(new Error("No se pudo leer el video.")); URL.revokeObjectURL(url) }
    v.src = url
  })
}

export default function NewCampaign({ advertisers, onCreated }: { advertisers: Advertiser[]; onCreated: () => void }) {
  const [open, setOpen] = useState(false)
  const [advertiserId, setAdvertiserId] = useState(advertisers[0]?.id || "")
  const [name, setName] = useState("")
  const [goal, setGoal] = useState<Goal>("AWARENESS")
  const [optType, setOptType] = useState<string>("CPM")
  const [optValue, setOptValue] = useState("")
  const [budget, setBudget] = useState("50")
  const [budgetType, setBudgetType] = useState<"DAILY" | "GLOBAL">("DAILY")
  const [startDate, setStartDate] = useState(addDays(miamiToday(), 1))
  const [endDate, setEndDate] = useState(addDays(miamiToday(), 14))
  const [daypart, setDaypart] = useState("ANY_TIME_ANY_DAY")
  const [q, setQ] = useState("")
  const [searching, setSearching] = useState(false)
  const [results, setResults] = useState<Place[]>([])
  const [places, setPlaces] = useState<Place[]>([])
  const [creatives, setCreatives] = useState<Creative[]>([])
  const [picked, setPicked] = useState<string[]>([])
  const [upload, setUpload] = useState<{ state: "idle" | "busy" | "error"; msg?: string }>({ state: "idle" })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")
  const [done, setDone] = useState<{ name: string } | null>(null)

  useEffect(() => { if (!advertiserId && advertisers[0]) setAdvertiserId(advertisers[0].id) }, [advertisers, advertiserId])
  useEffect(() => { setOptType(Object.keys(GOALS[goal].types)[0]) }, [goal])
  useEffect(() => {
    if (!open || !advertiserId) return
    fetch(`/api/vibe/creatives?advertiserId=${advertiserId}`).then(r => r.json())
      .then(d => setCreatives(d.creatives || [])).catch(() => setCreatives([]))
  }, [open, advertiserId])

  const days = startDate && endDate ? daysBetween(startDate, endDate) : 0
  const budgetN = Number(budget) || 0
  const maxSpend = budgetType === "DAILY" ? budgetN * days : budgetN
  const perDay = budgetType === "DAILY" ? budgetN : days > 0 ? budgetN / days : 0

  const problems = useMemo(() => {
    const p: string[] = []
    if (name.trim().length < 10) p.push("Nombre de al menos 10 caracteres")
    if (!(Number(optValue) >= 1)) p.push("Meta de costo")
    if (!Number.isInteger(budgetN) || budgetN < 1) p.push("Presupuesto en dólares enteros")
    else if (perDay < 50) p.push("Mínimo $50 por día")
    if (!startDate || startDate < miamiToday()) p.push("Inicio hoy o después")
    if (!endDate || days < 1) p.push("Fin después del inicio")
    if (!places.length) p.push("Al menos una zona")
    return p
  }, [name, optValue, budgetN, perDay, startDate, endDate, days, places])

  async function search() {
    if (q.trim().length < 2) return
    setSearching(true); setError("")
    try {
      const d = await fetch(`/api/vibe/geo?q=${encodeURIComponent(q.trim())}`).then(r => r.json())
      if (d.error) throw new Error(d.error)
      setResults(d.places || [])
      if (!(d.places || []).length) setError(`Vibe no encontró zonas para "${q.trim()}".`)
    } catch (e: any) { setError(e.message) } finally { setSearching(false) }
  }

  async function uploadVideo(file: File) {
    setUpload({ state: "busy", msg: "Revisando el video…" })
    try {
      if (file.type !== "video/mp4") throw new Error("Vibe solo acepta MP4.")
      const { w, h, secs } = await probeVideo(file)
      if (w * 9 !== h * 16) throw new Error(`El video es ${w}×${h}. Vibe solo acepta horizontal 16:9 (por ejemplo 1920×1080). Los Reels verticales no sirven para TV.`)
      if (w < 1280) throw new Error(`El video mide ${w} px de ancho; Vibe pide al menos 1280.`)
      if (secs < 5 || secs > 90) throw new Error(`El video dura ${Math.round(secs)} s; Vibe acepta de 5 a 90 segundos.`)

      setUpload({ state: "busy", msg: "Subiendo a Vibe…" })
      const form = new FormData()
      form.append("advertiserId", advertiserId)
      form.append("name", file.name.replace(/\.mp4$/i, "").slice(0, 140))
      form.append("file", file)
      let d = await fetch("/api/vibe/creatives", { method: "POST", body: form }).then(r => r.json())
      if (d.error) throw new Error(d.error)
      const started = Date.now()
      while (d.processing) {
        setUpload({ state: "busy", msg: "Vibe está procesando el video (unos minutos)…" })
        if (Date.now() - started > 15 * 60_000) throw new Error("Vibe tardó demasiado procesando. Revisa el video en Vibe más tarde.")
        await new Promise(r => setTimeout(r, 10_000))
        d = await fetch("/api/vibe/creatives/register", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ advertiserId, name: file.name.replace(/\.mp4$/i, ""), uploadId: d.uploadId || "" }),
        }).then(async r => ({ ...(await r.json()), uploadId: d.uploadId }))
        if (d.error) throw new Error(d.error)
      }
      const c: Creative = d.creative
      setCreatives(cs => [c, ...cs.filter(x => x.id !== c.id)])
      setPicked(p => (p.includes(c.id) ? p : [...p, c.id]))
      setUpload({ state: "idle" })
    } catch (e: any) { setUpload({ state: "error", msg: e.message }) }
  }

  async function submit() {
    if (problems.length) return
    if (!confirm(`¿Crear el borrador "${name.trim()}" en Vibe?\n\nGasto máximo si lo publicas: ${usd(maxSpend)} (${budgetType === "DAILY" ? `${usd(budgetN)}/día × ${days} días` : `total en ${days} días`}).\n\nNo sale al aire ni gasta nada hasta que lo publiques dentro de Vibe.`)) return
    setSaving(true); setError("")
    try {
      const r = await fetch("/api/vibe/campaigns", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          advertiserId, name: name.trim(), goal, optimizationType: optType, optimizationValue: Number(optValue),
          budget: budgetN, budgetType, startDate, endDate, daypart,
          geo: places.map(p => ({ id: p.id, type: p.type })), creativeIds: picked,
        }),
      })
      const d = await r.json()
      if (!r.ok) throw new Error(d.error || "Error")
      setDone({ name: name.trim() }); setOpen(false)
      setName(""); setPlaces([]); setPicked([]); setResults([]); setQ("")
      onCreated()
    } catch (e: any) { setError(e.message) } finally { setSaving(false) }
  }

  const input = "w-full rounded-lg border px-3 py-2 text-sm"
  const label = "block text-xs font-medium text-gray-600 mb-1"

  if (!open) {
    return (
      <div className="space-y-3">
        {done && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900 flex gap-3">
            <CheckCircle2 className="h-5 w-5 shrink-0" />
            <div>Borrador <b>{done.name}</b> creado en Vibe. No sale al aire hasta que lo revises y lo publiques dentro de Vibe (Campaigns → el borrador → Publish).</div>
          </div>
        )}
        <button onClick={() => { setOpen(true); setDone(null) }} disabled={!advertisers.length}
          className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 text-white px-4 py-2 text-sm hover:bg-indigo-700 disabled:opacity-50">
          <Plus className="h-4 w-4" /> Nueva campaña (borrador)
        </button>
      </div>
    )
  }

  return (
    <section className="rounded-xl border bg-white">
      <div className="p-4 border-b flex items-center justify-between">
        <h2 className="font-semibold">Nueva campaña en Vibe — se crea como borrador</h2>
        <button onClick={() => setOpen(false)} aria-label="Cerrar" className="p-1 rounded hover:bg-gray-100"><X className="h-5 w-5" /></button>
      </div>
      <div className="p-4 space-y-5">
        <div className="rounded-lg bg-indigo-50 p-3 text-xs text-indigo-900 flex gap-2">
          <Info className="h-4 w-4 shrink-0" />
          <span>El CRM prepara la campaña completa como <b>borrador</b>. Para salir al aire, ábrela en Vibe, revísala y toca <b>Publish</b>. Vibe exige un método de pago en tu cuenta y un video aprobado.</span>
        </div>

        <div className="grid md:grid-cols-2 gap-4">
          {advertisers.length > 1 && (
            <div>
              <label className={label}>Anunciante</label>
              <select value={advertiserId} onChange={e => setAdvertiserId(e.target.value)} className={input}>
                {advertisers.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            </div>
          )}
          <div className={advertisers.length > 1 ? "" : "md:col-span-2"}>
            <label className={label}>Nombre de la campaña (10–100 caracteres)</label>
            <input value={name} onChange={e => setName(e.target.value)} maxLength={100} placeholder="Parkside Brickell — TV Miami enero" className={input} />
          </div>
          <div>
            <label className={label}>Objetivo</label>
            <select value={goal} onChange={e => setGoal(e.target.value as Goal)} className={input}>
              {Object.entries(GOALS).map(([k, g]) => <option key={k} value={k}>{g.label}</option>)}
            </select>
            <p className="text-xs text-gray-500 mt-1">{GOALS[goal].note}</p>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className={label}>Optimizar por</label>
              <select value={optType} onChange={e => setOptType(e.target.value)} className={input}>
                {Object.entries(GOALS[goal].types).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </div>
            <div>
              <label className={label}>Meta de costo (USD)</label>
              <input type="number" min={1} step="0.01" value={optValue} onChange={e => setOptValue(e.target.value)} placeholder="ej. 30" className={input} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className={label}>Presupuesto (USD, entero)</label>
              <input type="number" min={1} step={1} value={budget} onChange={e => setBudget(e.target.value)} className={input} />
            </div>
            <div>
              <label className={label}>Tipo</label>
              <select value={budgetType} onChange={e => setBudgetType(e.target.value as any)} className={input}>
                <option value="DAILY">Por día</option>
                <option value="GLOBAL">Total de la campaña</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className={label}>Inicio</label>
              <input type="date" min={miamiToday()} value={startDate} onChange={e => setStartDate(e.target.value)} className={input} />
            </div>
            <div>
              <label className={label}>Fin</label>
              <input type="date" min={startDate} value={endDate} onChange={e => setEndDate(e.target.value)} className={input} />
            </div>
          </div>
          <div>
            <label className={label}>Horario</label>
            <select value={daypart} onChange={e => setDaypart(e.target.value)} className={input}>
              {Object.entries(DAYPARTS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </div>
          <div className="rounded-lg bg-gray-50 p-3 text-sm">
            <div className="text-xs text-gray-500">Gasto máximo si la publicas</div>
            <div className="text-lg font-semibold">{usd(maxSpend)}</div>
            <div className="text-xs text-gray-500">{days > 0 ? `${days} días · ${usd(perDay)} por día` : "Revisa las fechas"}{perDay > 0 && perDay < 50 ? " · Vibe pide al menos $50/día" : ""}</div>
          </div>
        </div>

        <div>
          <label className={label}>Zonas (estado, área metro, ciudad o código postal)</label>
          <div className="flex gap-2">
            <input value={q} onChange={e => setQ(e.target.value)} onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); search() } }}
              placeholder="Miami, Broward, Orlando, 33131…" className={input} />
            <button onClick={search} disabled={searching || q.trim().length < 2} className="inline-flex items-center gap-1 rounded-lg border px-3 text-sm hover:bg-gray-50 disabled:opacity-50">
              {searching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />} Buscar
            </button>
          </div>
          {results.length > 0 && (
            <div className="mt-2 max-h-48 overflow-y-auto rounded-lg border divide-y">
              {results.map(r => (
                <button key={r.type + r.id} onClick={() => { setPlaces(p => (p.some(x => x.id === r.id && x.type === r.type) ? p : [...p, r])); }}
                  className="w-full text-left px-3 py-2 text-sm hover:bg-indigo-50 flex justify-between gap-2">
                  <span>{r.label} <span className="text-xs text-gray-400">· {PLACE_TYPE[r.type]}</span></span>
                  <span className="text-xs text-gray-400">{r.reach.toLocaleString("en-US")} {r.type === "ZIPCODE" ? "hogares" : "personas"}</span>
                </button>
              ))}
            </div>
          )}
          {places.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-2">
              {places.map(p => (
                <span key={p.type + p.id} className="inline-flex items-center gap-1 rounded-full bg-indigo-100 text-indigo-800 px-3 py-1 text-xs">
                  {p.label}
                  <button onClick={() => setPlaces(ps => ps.filter(x => !(x.id === p.id && x.type === p.type)))} aria-label={`Quitar ${p.label}`}><X className="h-3 w-3" /></button>
                </span>
              ))}
            </div>
          )}
          <p className="text-xs text-gray-500 mt-1">Para anuncios de vivienda usa zonas amplias (área metro, condado o estado). El CRM no ofrece segmentar por edad, sexo u otros datos personales, por las reglas de vivienda justa.</p>
        </div>

        <div>
          <label className={label}>Video (horizontal 16:9, mínimo 1280 px de ancho, 5–90 segundos, MP4)</label>
          {creatives.length > 0 && (
            <div className="rounded-lg border divide-y mb-2 max-h-48 overflow-y-auto">
              {creatives.map(c => {
                const a = APPROVAL[c.approval_status] || { text: c.approval_status, cls: "text-gray-600" }
                return (
                  <label key={c.id} className="flex items-center gap-3 px-3 py-2 text-sm cursor-pointer hover:bg-gray-50">
                    <input type="checkbox" checked={picked.includes(c.id)} disabled={c.approval_status === "BLOCKED"}
                      onChange={e => setPicked(p => (e.target.checked ? [...p, c.id] : p.filter(x => x !== c.id)))} />
                    <span className="flex-1 truncate">{c.name}</span>
                    <span className={`text-xs ${a.cls}`} title={c.approval_details || ""}>{a.text}</span>
                  </label>
                )
              })}
            </div>
          )}
          <label className={`inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm cursor-pointer hover:bg-gray-50 ${upload.state === "busy" ? "opacity-50 pointer-events-none" : ""}`}>
            {upload.state === "busy" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
            {upload.state === "busy" ? upload.msg : "Subir video MP4"}
            <input type="file" accept="video/mp4" className="hidden" onChange={e => { const f = e.target.files?.[0]; e.target.value = ""; if (f) uploadVideo(f) }} />
          </label>
          {upload.state === "error" && <p className="text-xs text-red-700 mt-1">{upload.msg}</p>}
          <p className="text-xs text-gray-500 mt-1">Puedes crear el borrador sin video y agregarlo después en Vibe. Vibe revisa cada video antes de que pueda salir al aire.</p>
        </div>

        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800 flex gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" /> <div>{error}</div>
          </div>
        )}

        <div className="flex items-center justify-between gap-3 flex-wrap">
          <p className="text-xs text-gray-500">{problems.length ? `Falta: ${problems.join(" · ")}` : "Listo para crear el borrador."}</p>
          <button onClick={submit} disabled={saving || problems.length > 0 || upload.state === "busy"}
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 text-white px-4 py-2 text-sm hover:bg-indigo-700 disabled:opacity-50">
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />} Crear borrador en Vibe
          </button>
        </div>
      </div>
    </section>
  )
}
