"use client"

import { useEffect, useState } from "react"
import { Sparkles, Loader2, Copy, Check, ImageIcon, Download, Save, Info, Megaphone } from "lucide-react"
import { cn } from "@/lib/utils"
import ListingVideo from "./listing-video"

type Project = { href: string; name: string; place: string; img: string }
type Variation = {
  angle: string; hook: string; primaryText: string; headline: string; description: string
  cta: string; imageIdea: string; score: number; why: string
}
type Result = { variations: Variation[]; link: string; name: string; basedOn: { posts: number; campaigns: number; metaAds?: number; metaError?: string | null; competitors?: number; competitorError?: string | null; pasted?: boolean; keywords?: number }; competitors?: { page: string; daysRunning: number; text: string; snapshotUrl: string }[]; keywords?: { phrase: string; volume: number; label: string; season: number; peakMonth: string }[] }

const AUDIENCE_LABELS: Record<string, string> = {
  international: "Inversionistas de Latinoamérica",
  colombia: "Inversionistas en Colombia",
  local: "Compradores en Florida",
  hispanic_us: "Hispanos en EE. UU.",
  english: "Inversionistas de habla inglesa",
}
const CTA_LABELS: Record<string, string> = {
  LEARN_MORE: "Más información", SIGN_UP: "Registrarte", BOOK_NOW: "Reservar", CONTACT_US: "Contáctanos",
  GET_QUOTE: "Solicitar cotización", SEND_WHATSAPP_MESSAGE: "Enviar WhatsApp", APPLY_NOW: "Solicitar ahora", DOWNLOAD: "Descargar",
}
const STORE = "ad-studio:last"

/** Starting locations per audience; Catherine edits them before creating the campaign. */
const DEFAULT_LOCATIONS: Record<string, string> = {
  international: "Colombia; México; Perú; Ecuador; Venezuela",
  colombia: "Colombia",
  local: "Miami, Florida; Fort Lauderdale, Florida; Homestead, Florida",
  hispanic_us: "Florida",
  english: "US; CA",
}

function CopyBtn({ text, label }: { text: string; label?: string }) {
  const [ok, setOk] = useState(false)
  return (
    <button
      type="button"
      onClick={() => { navigator.clipboard?.writeText(text).then(() => { setOk(true); setTimeout(() => setOk(false), 1500) }).catch(() => {}) }}
      className="inline-flex items-center gap-1 text-xs text-gray-500 hover:text-lofty-700"
      title="Copiar"
    >
      {ok ? <Check className="w-3.5 h-3.5 text-green-600" /> : <Copy className="w-3.5 h-3.5" />}{label}
    </button>
  )
}

export default function AdStudioClient() {
  const [projects, setProjects] = useState<Project[]>([])
  const [projectHref, setProjectHref] = useState("/parkside")
  const [custom, setCustom] = useState("")
  const [audience, setAudience] = useState("international")
  const [language, setLanguage] = useState<"es" | "en">("es")
  const [count, setCount] = useState(12)
  const [goal, setGoal] = useState("")
  const [competitorText, setCompetitorText] = useState("")
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  const [result, setResult] = useState<Result | null>(null)
  const [images, setImages] = useState<Record<number, string>>({})
  const [imgBusy, setImgBusy] = useState<Record<number, boolean>>({})
  const [imgErr, setImgErr] = useState<Record<number, string>>({})
  const [saved, setSaved] = useState<Record<number, boolean>>({})
  const [tab, setTab] = useState<"copy" | "video">("copy")
  const [chosen, setChosen] = useState<Record<number, boolean>>({})
  const [campName, setCampName] = useState("")
  const [objective, setObjective] = useState<"OUTCOME_LEADS" | "OUTCOME_TRAFFIC">("OUTCOME_LEADS")
  const [budget, setBudget] = useState("15")
  const [locations, setLocations] = useState(DEFAULT_LOCATIONS.international)
  const [startDate, setStartDate] = useState("")
  const [creating, setCreating] = useState(false)
  const [campMsg, setCampMsg] = useState<{ ok: boolean; text: string } | null>(null)

  useEffect(() => {
    fetch("/api/ads/variations").then(r => r.json()).then(d => setProjects(d.projects || [])).catch(() => {})
    try {
      const last = localStorage.getItem(STORE)
      if (last) { const j = JSON.parse(last); setResult(j.result || null); setImages(j.images || {}) }
    } catch {}
  }, [])

  useEffect(() => {
    try { if (result) localStorage.setItem(STORE, JSON.stringify({ result, images })) } catch {}
  }, [result, images])

  const project = projects.find(p => p.href === projectHref) || null

  async function generate(freshCompetitors = false) {
    setLoading(true); setError(""); setSaved({}); setImgErr({})
    try {
      const r = await fetch("/api/ads/variations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ projectHref: projectHref || null, custom, audience, language, count, goal, competitorText, freshCompetitors }),
      })
      const d = await r.json()
      if (!r.ok) throw new Error(d.error || "Error")
      setResult(d); setImages({}); setChosen({}); setCampMsg(null)
      setCampName(`${d.name} — ${AUDIENCE_LABELS[audience] || audience} — ${new Date().toLocaleDateString("es-US")}`)
      setLocations(DEFAULT_LOCATIONS[audience] || "")
    } catch (e: any) {
      setError(e.message || "Error")
    } finally {
      setLoading(false)
    }
  }

  async function makeImage(i: number, format: "square" | "vertical") {
    if (!result) return
    setImgBusy(b => ({ ...b, [i]: true })); setImgErr(e => ({ ...e, [i]: "" }))
    try {
      const r = await fetch("/api/ads/image", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idea: result.variations[i].imageIdea, format }),
      })
      const d = await r.json()
      if (!r.ok) throw new Error(d.error || "Error")
      setImages(m => ({ ...m, [i]: d.url }))
    } catch (e: any) {
      setImgErr(m => ({ ...m, [i]: e.message || "Error" }))
    } finally {
      setImgBusy(b => ({ ...b, [i]: false }))
    }
  }

  async function saveDraft(i: number) {
    if (!result) return
    const v = result.variations[i]
    const media = images[i] || (project ? new URL(project.img, window.location.origin).toString() : undefined)
    const r = await fetch("/api/social/posts", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        platform: "FACEBOOK",
        content: `${v.primaryText}\n\n${v.headline}\n👉 ${result.link}`,
        mediaUrl: media,
        aiGenerated: true,
        prompt: `Variación de anuncio (${result.name}): ${v.angle}`,
      }),
    })
    if (r.ok) setSaved(s => ({ ...s, [i]: true }))
  }

  const chosenIdx = result ? result.variations.map((_, i) => i).filter(i => chosen[i]) : []

  async function createCampaign() {
    if (!result || !chosenIdx.length) return
    setCreating(true); setCampMsg(null)
    try {
      const r = await fetch("/api/ads/campaign", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: campName, objective, dailyBudget: Number(budget), link: result.link, startDate: startDate || undefined,
          locations: locations.split(/[;\n]+/).map(x => x.trim()).filter(Boolean),
          variations: chosenIdx.map(i => ({
            ...result.variations[i],
            mediaUrl: images[i] || (project ? new URL(project.img, "https://www.catherinegomezrealtor.com").toString() : ""),
          })),
        }),
      })
      const d = await r.json()
      if (!r.ok) throw new Error(d.error || "Error")
      setCampMsg({ ok: true, text: `Campaña creada EN PAUSA con ${d.adIds?.length || chosenIdx.length} anuncios. Ubicaciones: ${(d.locations || []).join(" · ")}. Revísala y actívala en Meta Ads Manager cuando quieras.` })
    } catch (e: any) {
      setCampMsg({ ok: false, text: e.message || "Error" })
    } finally { setCreating(false) }
  }

  function fullText(v: Variation) {
    return `Texto principal:\n${v.primaryText}\n\nTítulo: ${v.headline}\nDescripción: ${v.description}\nBotón: ${CTA_LABELS[v.cta] || v.cta}\nEnlace: ${result?.link || ""}`
  }

  return (
    <div className="p-4 md:p-6 max-w-6xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2"><Sparkles className="w-6 h-6 text-lofty-600" /> Variaciones de anuncios</h1>
        <p className="text-sm text-gray-500 mt-1">
          Genera muchas versiones de un anuncio para Facebook e Instagram y ve cuáles conviene probar primero, según lo que ya te ha funcionado. Nada se publica ni se gasta en anuncios desde aquí.
        </p>
      </div>

      <div className="flex gap-2 border-b">
        {([["copy", "Variaciones de texto"], ["video", "Video desde un enlace"]] as const).map(([k, l]) => (
          <button key={k} onClick={() => setTab(k)}
            className={cn("px-4 py-2 text-sm font-medium border-b-2 -mb-px", tab === k ? "border-lofty-600 text-lofty-700" : "border-transparent text-gray-500 hover:text-gray-700")}>{l}</button>
        ))}
      </div>

      {tab === "video" ? <ListingVideo /> : (<>
      <div className="bg-white rounded-xl border p-4 md:p-5 space-y-4">
        <div className="grid md:grid-cols-2 gap-4">
          <label className="block">
            <span className="text-sm font-medium text-gray-700">Proyecto</span>
            <select value={projectHref} onChange={e => setProjectHref(e.target.value)} className="mt-1 w-full border rounded-lg px-3 py-2 text-sm">
              {projects.map(p => <option key={p.href} value={p.href}>{p.name} — {p.place}</option>)}
              <option value="">Otra oferta (la describo yo)</option>
            </select>
          </label>
          <label className="block">
            <span className="text-sm font-medium text-gray-700">Público</span>
            <select value={audience} onChange={e => setAudience(e.target.value)} className="mt-1 w-full border rounded-lg px-3 py-2 text-sm">
              {Object.entries(AUDIENCE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
        </div>

        {!projectHref && (
          <label className="block">
            <span className="text-sm font-medium text-gray-700">Describe la oferta</span>
            <textarea value={custom} onChange={e => setCustom(e.target.value)} rows={4}
              placeholder="Ej.: Casa nueva en Homestead, 3 habitaciones, desde $450,000, con incentivos del constructor para gastos de cierre…"
              className="mt-1 w-full border rounded-lg px-3 py-2 text-sm" />
            <span className="text-xs text-gray-400">La IA solo usa lo que escribas aquí: incluye precio, ubicación y lo que la hace especial.</span>
          </label>
        )}

        <div className="grid md:grid-cols-3 gap-4">
          <label className="block">
            <span className="text-sm font-medium text-gray-700">Idioma</span>
            <select value={language} onChange={e => setLanguage(e.target.value as "es" | "en")} className="mt-1 w-full border rounded-lg px-3 py-2 text-sm">
              <option value="es">Español</option>
              <option value="en">Inglés</option>
            </select>
          </label>
          <label className="block">
            <span className="text-sm font-medium text-gray-700">Cuántas variaciones</span>
            <select value={count} onChange={e => setCount(Number(e.target.value))} className="mt-1 w-full border rounded-lg px-3 py-2 text-sm">
              {[6, 10, 12, 16, 20].map(n => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="text-sm font-medium text-gray-700">Objetivo (opcional)</span>
            <input value={goal} onChange={e => setGoal(e.target.value)} placeholder="Ej.: que agenden llamada"
              className="mt-1 w-full border rounded-lg px-3 py-2 text-sm" />
          </label>
        </div>

        <details className="rounded-lg border border-gray-200 bg-gray-50 px-3 py-2">
          <summary className="cursor-pointer text-sm font-medium text-gray-700">
            Anuncios de la competencia (opcional)
          </summary>
          <p className="mt-2 text-xs text-gray-500">
            El CRM busca solo en la Biblioteca de anuncios de Meta. Si quieres sumar otros, abre{" "}
            <a href="https://www.facebook.com/ads/library/?ad_type=housing_ads&country=US" target="_blank" rel="noreferrer" className="text-lofty-600 underline">la Biblioteca de anuncios</a>,
            busca p. ej. &quot;preconstrucción Miami&quot;, y pega aquí el texto de los que llevan más tiempo activos (dice &quot;En circulación desde…&quot;).
            La IA estudia sus ángulos; nunca copia su texto ni sus datos.
          </p>
          <textarea value={competitorText} onChange={e => setCompetitorText(e.target.value)} rows={4}
            placeholder="Pega aquí uno o varios anuncios, uno por párrafo. Si puedes, agrega cuántos días lleva activo."
            className="mt-2 w-full border rounded-lg px-3 py-2 text-sm bg-white" />
        </details>

        <div className="flex flex-wrap items-center gap-3">
          <button onClick={() => generate()} disabled={loading}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-lofty-600 hover:bg-lofty-700 text-white text-sm font-medium disabled:opacity-60">
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            {loading ? "Generando… (unos 30 segundos)" : "Generar variaciones"}
          </button>
          {error && <span className="text-sm text-red-600">{error}</span>}
        </div>
      </div>

      {result && (
        <div className="space-y-4">
          <div className="flex items-start gap-2 text-xs text-gray-500 bg-amber-50 border border-amber-100 rounded-lg p-3">
            <Info className="w-4 h-4 text-amber-500 flex-shrink-0 mt-0.5" />
            <span>
              <b>{result.name}.</b> Ordenadas de mayor a menor puntaje. El puntaje es una <b>estimación de la IA</b>, basada en
              {" "}{result.basedOn.metaAds ? <><b>{result.basedOn.metaAds} anuncios reales de Meta</b> (costo por prospecto, clics y hook rate de los últimos 90 días), </> : null}
              {result.basedOn.posts} publicaciones con buena interacción y {result.basedOn.campaigns} campañas con prospectos registradas en el CRM.
              {!result.basedOn.metaAds && (
                <> Todavía no se pudieron leer tus resultados de Meta{result.basedOn.metaError ? ` (${result.basedOn.metaError})` : ""}.</>
              )}
              {result.basedOn.competitors ? (
                <> También estudió <b>{result.basedOn.competitors} anuncios de la competencia</b> activos en la Biblioteca de anuncios de Meta.</>
              ) : (
                <> No se pudo leer la Biblioteca de anuncios de Meta{result.basedOn.competitorError ? ` (${result.basedOn.competitorError})` : ""}{result.basedOn.pasted ? "; usó los anuncios que pegaste" : ""}.</>
              )}
              No garantiza resultados: la única forma de saberlo es probar 3–5 a la vez con poco presupuesto y quedarte con la que traiga prospectos más baratos.
              Al crear el anuncio en Meta, elige la categoría especial <b>Vivienda</b>.
            </span>
          </div>

          {!!result.keywords?.length && (
            <div className="mb-4 rounded-lg border border-gray-200 bg-white p-3">
              <p className="mb-2 text-sm font-medium text-gray-800">
                Búsquedas en Google que usó ({result.keywords.length})
                <span className="ml-1 text-xs font-normal text-gray-500">· búsquedas al mes, estimación de Google Keyword Planner (dic. 2026)</span>
              </p>
              <div className="flex flex-wrap gap-1.5">
                {result.keywords.map(k => (
                  <span key={k.phrase} title={`Pico de búsquedas en ${k.peakMonth}`}
                    className={`rounded-full px-2.5 py-1 text-xs ${k.label === "subiendo" ? "bg-green-50 text-green-800 ring-1 ring-green-200" : "bg-gray-100 text-gray-700"}`}>
                    {k.phrase} · {k.volume.toLocaleString("en-US")}{k.label === "subiendo" ? " ↑" : ""}
                  </span>
                ))}
              </div>
            </div>
          )}
          {!!result.competitors?.length && (
            <details className="bg-white rounded-xl border p-4">
              <summary className="cursor-pointer text-sm font-semibold text-gray-800">
                Lo que está corriendo la competencia ({result.competitors.length})
              </summary>
              <ul className="mt-3 space-y-3">
                {result.competitors.map((c, i) => (
                  <li key={i} className="text-xs text-gray-600 border-l-2 border-gray-200 pl-3">
                    <p className="font-medium text-gray-800">
                      {c.page} · {c.daysRunning} días activo
                      {c.snapshotUrl && (
                        <> · <a href={c.snapshotUrl} target="_blank" rel="noreferrer" className="text-lofty-600 underline">ver anuncio</a></>
                      )}
                    </p>
                    <p className="mt-0.5">{c.text}</p>
                  </li>
                ))}
              </ul>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button type="button" onClick={() => generate(true)} disabled={loading}
                  className="text-xs px-3 py-1.5 rounded-lg border border-lofty-600 text-lofty-700 hover:bg-lofty-50 disabled:opacity-50">
                  {loading ? "Buscando…" : "Buscar competencia de nuevo y regenerar"}
                </button>
                <span className="text-xs text-gray-500">La lista se guarda 12 horas; este botón busca otra vez en la Biblioteca de anuncios de Meta.</span>
              </div>
            </details>
          )}

          <div className="bg-white rounded-xl border p-4 md:p-5 space-y-3">
            <p className="text-sm font-semibold text-gray-900 flex items-center gap-2"><Megaphone className="w-4 h-4 text-lofty-600" /> Crear campaña en Facebook e Instagram</p>
            <p className="text-xs text-gray-500">Marca de 1 a 6 variaciones (casilla junto al ángulo). Se crea una campaña <b>en pausa</b>, categoría Vivienda, con un anuncio por variación. No gasta nada hasta que la actives en Meta Ads Manager.</p>
            <div className="grid md:grid-cols-2 gap-3">
              <label className="block md:col-span-2"><span className="text-xs font-medium text-gray-600">Nombre de la campaña</span>
                <input value={campName} onChange={e => setCampName(e.target.value)} className="mt-1 w-full border rounded-lg px-3 py-2 text-sm" /></label>
              <label className="block"><span className="text-xs font-medium text-gray-600">Objetivo</span>
                <select value={objective} onChange={e => setObjective(e.target.value as any)} className="mt-1 w-full border rounded-lg px-3 py-2 text-sm">
                  <option value="OUTCOME_LEADS">Prospectos (formulario de Facebook)</option>
                  <option value="OUTCOME_TRAFFIC">Visitas a la página</option>
                </select></label>
              <label className="block"><span className="text-xs font-medium text-gray-600">Presupuesto diario (USD)</span>
                <input type="number" min={5} max={500} value={budget} onChange={e => setBudget(e.target.value)} className="mt-1 w-full border rounded-lg px-3 py-2 text-sm" /></label>
              <label className="block"><span className="text-xs font-medium text-gray-600">Ubicaciones (separa con ;)</span>
                <input value={locations} onChange={e => setLocations(e.target.value)} className="mt-1 w-full border rounded-lg px-3 py-2 text-sm" /></label>
              <label className="block"><span className="text-xs font-medium text-gray-600">Fecha de inicio (opcional)</span>
                <input type="date" value={startDate} onChange={e => setStartDate(e.target.value)} className="mt-1 w-full border rounded-lg px-3 py-2 text-sm" /></label>
            </div>
            <p className="text-xs text-gray-500">Enlace: {result.link}</p>
            <button onClick={createCampaign} disabled={creating || !chosenIdx.length}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium disabled:opacity-50">
              {creating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Megaphone className="w-4 h-4" />}
              {creating ? "Creando en Meta…" : `Crear campaña en pausa (${chosenIdx.length} anuncio${chosenIdx.length === 1 ? "" : "s"})`}
            </button>
            {campMsg && <p className={cn("text-sm", campMsg.ok ? "text-green-700" : "text-red-600")}>{campMsg.text}</p>}
          </div>

          <div className="grid md:grid-cols-2 gap-4">
            {result.variations.map((v, i) => (
              <div key={i} className="bg-white rounded-xl border p-4 flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={!!chosen[i]} disabled={!chosen[i] && chosenIdx.length >= 6}
                      onChange={e => setChosen(c => ({ ...c, [i]: e.target.checked }))} className="w-4 h-4" title="Incluir en la campaña de Facebook" />
                    <span className="text-xs font-semibold uppercase tracking-wide text-lofty-700">{v.angle}</span>
                  </label>
                  <span className={cn("text-xs font-bold px-2 py-0.5 rounded-full",
                    v.score >= 8 ? "bg-green-100 text-green-700" : v.score >= 6 ? "bg-amber-100 text-amber-700" : "bg-gray-100 text-gray-600")}>
                    {v.score}/10
                  </span>
                </div>
                <p className="text-xs text-gray-500 italic">{v.why}</p>

                <div className="rounded-lg border bg-gray-50 overflow-hidden">
                  <div className="p-3 text-sm text-gray-800 whitespace-pre-wrap">{v.primaryText}</div>
                  {(images[i] || project) && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={images[i] || project!.img} alt={`Imagen del anuncio: ${v.imageIdea}`} className="w-full max-h-72 object-cover" />
                  )}
                  <div className="p-3 bg-white border-t flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-gray-900 truncate">{v.headline}</p>
                      <p className="text-xs text-gray-500 truncate">{v.description}</p>
                    </div>
                    <span className="flex-shrink-0 text-xs font-medium bg-gray-200 text-gray-800 rounded px-2 py-1">{CTA_LABELS[v.cta] || v.cta}</span>
                  </div>
                </div>

                <div className="text-xs text-gray-500">
                  <span className="font-medium text-gray-600">Idea de imagen:</span> {v.imageIdea}
                  {!images[i] && project && <span className="block mt-0.5">Se muestra la foto real del proyecto; puedes generar otra.</span>}
                </div>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-1 border-t">
                  <CopyBtn text={fullText(v)} label="Copiar todo" />
                  <CopyBtn text={v.primaryText} label="Texto" />
                  <CopyBtn text={v.headline} label="Título" />
                  <button type="button" disabled={imgBusy[i]} onClick={() => makeImage(i, "square")}
                    className="inline-flex items-center gap-1 text-xs text-gray-500 hover:text-lofty-700 disabled:opacity-50">
                    {imgBusy[i] ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ImageIcon className="w-3.5 h-3.5" />} Imagen cuadrada
                  </button>
                  <button type="button" disabled={imgBusy[i]} onClick={() => makeImage(i, "vertical")}
                    className="inline-flex items-center gap-1 text-xs text-gray-500 hover:text-lofty-700 disabled:opacity-50">
                    <ImageIcon className="w-3.5 h-3.5" /> Vertical (Stories)
                  </button>
                  {images[i] && (
                    <a href={images[i]} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-gray-500 hover:text-lofty-700">
                      <Download className="w-3.5 h-3.5" /> Descargar
                    </a>
                  )}
                  <button type="button" disabled={saved[i]} onClick={() => saveDraft(i)}
                    className="inline-flex items-center gap-1 text-xs text-gray-500 hover:text-lofty-700 disabled:text-green-600">
                    {saved[i] ? <Check className="w-3.5 h-3.5" /> : <Save className="w-3.5 h-3.5" />} {saved[i] ? "Guardado en Redes sociales" : "Guardar como borrador"}
                  </button>
                </div>
                {imgErr[i] && <p className="text-xs text-red-600">{imgErr[i]}</p>}
              </div>
            ))}
          </div>
        </div>
      )}
      </>)}
    </div>
  )
}
