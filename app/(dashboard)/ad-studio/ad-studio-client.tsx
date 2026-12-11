"use client"

import { useEffect, useState } from "react"
import { Sparkles, Loader2, Copy, Check, ImageIcon, Download, Save, Info } from "lucide-react"
import { cn } from "@/lib/utils"
import ListingVideo from "./listing-video"

type Project = { href: string; name: string; place: string; img: string }
type Variation = {
  angle: string; hook: string; primaryText: string; headline: string; description: string
  cta: string; imageIdea: string; score: number; why: string
}
type Result = { variations: Variation[]; link: string; name: string; basedOn: { posts: number; campaigns: number } }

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
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  const [result, setResult] = useState<Result | null>(null)
  const [images, setImages] = useState<Record<number, string>>({})
  const [imgBusy, setImgBusy] = useState<Record<number, boolean>>({})
  const [imgErr, setImgErr] = useState<Record<number, string>>({})
  const [saved, setSaved] = useState<Record<number, boolean>>({})
  const [tab, setTab] = useState<"copy" | "video">("copy")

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

  async function generate() {
    setLoading(true); setError(""); setSaved({}); setImgErr({})
    try {
      const r = await fetch("/api/ads/variations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ projectHref: projectHref || null, custom, audience, language, count, goal }),
      })
      const d = await r.json()
      if (!r.ok) throw new Error(d.error || "Error")
      setResult(d); setImages({})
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

        <div className="flex flex-wrap items-center gap-3">
          <button onClick={generate} disabled={loading}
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
              {" "}{result.basedOn.posts} publicaciones con buena interacción y {result.basedOn.campaigns} campañas con prospectos registradas en el CRM.
              No garantiza resultados: la única forma de saberlo es probar 3–5 a la vez con poco presupuesto y quedarte con la que traiga prospectos más baratos.
              Al crear el anuncio en Meta, elige la categoría especial <b>Vivienda</b>.
            </span>
          </div>

          <div className="grid md:grid-cols-2 gap-4">
            {result.variations.map((v, i) => (
              <div key={i} className="bg-white rounded-xl border p-4 flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wide text-lofty-700">{v.angle}</span>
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
