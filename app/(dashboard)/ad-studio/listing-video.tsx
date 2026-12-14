"use client"

import { useEffect, useRef, useState } from "react"
import { Link2, Loader2, Clapperboard, Check, X, Download, Save, Wand2, Info, Tv } from "lucide-react"
import { cn } from "@/lib/utils"

type Info = { url: string; title: string; description: string; price: string; details: string; images: string[]; own: boolean }
type Script = { hook: string; voice: string; cta: string; title: string; caption: string }

export default function ListingVideo() {
  const [url, setUrl] = useState("")
  const [reading, setReading] = useState(false)
  const [error, setError] = useState("")
  const [info, setInfo] = useState<Info | null>(null)
  const [picked, setPicked] = useState<string[]>([])
  const [extraPhotos, setExtraPhotos] = useState("")
  const [extra, setExtra] = useState("")
  const [language, setLanguage] = useState<"es" | "en">("es")
  const [style, setStyle] = useState<"ad" | "tour">("ad")
  const [writing, setWriting] = useState(false)
  const [script, setScript] = useState<Script | null>(null)
  const [renderId, setRenderId] = useState("")
  const [videoUrl, setVideoUrl] = useState("")
  const [status, setStatus] = useState("")
  const [saved, setSaved] = useState(false)
  const [format, setFormat] = useState<"vertical" | "horizontal">("vertical")
  const [madeFormat, setMadeFormat] = useState<"vertical" | "horizontal">("vertical")
  const [vibe, setVibe] = useState<{ state: "idle" | "busy" | "done" | "error"; msg?: string }>({ state: "idle" })
  const timer = useRef<ReturnType<typeof setInterval> | null>(null)

  useEffect(() => () => { if (timer.current) clearInterval(timer.current) }, [])

  async function call(body: any) {
    const r = await fetch("/api/ads/listing-video", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
    const d = await r.json().catch(() => ({}))
    if (!r.ok) throw new Error(d.error || "Error")
    return d
  }

  async function read() {
    setReading(true); setError(""); setInfo(null); setScript(null); setVideoUrl(""); setRenderId(""); setSaved(false)
    try {
      const d: Info = await call({ action: "read", url })
      setInfo(d); setPicked(d.images.slice(0, 8))
      if (d.images.length < 3) setError("Encontré pocas fotos en esa página. Agrega enlaces de fotos abajo (una por línea).")
    } catch (e: any) {
      setError(e.message)
      setInfo({ url, title: "", description: "", price: "", details: "", images: [], own: false })
      setPicked([])
    } finally { setReading(false) }
  }

  const allPhotos = () => [...picked, ...extraPhotos.split(/\s+/).map(s => s.trim()).filter(s => /^https?:\/\//.test(s))]

  async function write() {
    if (!info) return
    setWriting(true); setError(""); setScript(null)
    try {
      const d = await call({ action: "script", info, extra, language, style })
      setScript(d.script)
    } catch (e: any) { setError(e.message) } finally { setWriting(false) }
  }

  async function render() {
    if (!script || !info) return
    setError(""); setVideoUrl(""); setSaved(false); setVibe({ state: "idle" }); setStatus("rendering"); setMadeFormat(format)
    try {
      const d = await call({ action: "render", images: allPhotos(), script, language, label: info.title.split(/[|–—-]/)[0].trim(), place: `${info.title} ${info.details}`, format })
      setRenderId(d.renderId)
      if (timer.current) clearInterval(timer.current)
      timer.current = setInterval(async () => {
        const r = await fetch(`/api/ads/listing-video?id=${encodeURIComponent(d.renderId)}`).then(x => x.json()).catch(() => null)
        if (!r) return
        if (r.status === "succeeded" && r.url) { setVideoUrl(r.url); setStatus("done"); clearInterval(timer.current!) }
        else if (r.status === "failed") { setError(r.error || "El video falló"); setStatus(""); clearInterval(timer.current!) }
      }, 5000)
    } catch (e: any) { setError(e.message); setStatus("") }
  }

  async function saveDraft() {
    if (!videoUrl || !script) return
    const r = await fetch("/api/social/posts", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ platform: "INSTAGRAM", postType: "REEL", content: `${script.caption}\n\n👉 ${info?.url || ""}`.trim(), mediaUrl: videoUrl, aiGenerated: true, prompt: `Video desde enlace: ${info?.title || ""}` }),
    })
    if (r.ok) setSaved(true)
  }

  /** Upload the finished horizontal video to Vibe as a TV creative (Vibe reviews it before it can air). */
  async function sendToVibe() {
    if (!videoUrl) return
    setVibe({ state: "busy", msg: "Enviando a Vibe…" })
    try {
      const name = `${(info?.title || "Video CRM").split(/[|–—-]/)[0].trim()} — TV`.slice(0, 140)
      const post = (u: string, body: any) => fetch(u, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
        .then(async r => { const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.error || "Error de Vibe"); return d })
      const first = await post("/api/vibe/creatives/from-media", { mediaUrl: videoUrl, name })
      let d = first
      const started = Date.now()
      while (d.processing) {
        setVibe({ state: "busy", msg: "Vibe está procesando el video (unos minutos)…" })
        if (Date.now() - started > 15 * 60_000) throw new Error("Vibe tardó demasiado. Revisa el video en Vibe más tarde.")
        await new Promise(r => setTimeout(r, 10_000))
        d = await post("/api/vibe/creatives/register", { advertiserId: first.advertiserId, name, uploadId: first.uploadId })
      }
      setVibe({ state: "done", msg: d.creative?.approval_status === "AUTHORIZED" ? "Aprobado por Vibe." : "Vibe lo está revisando antes de que pueda salir al aire." })
    } catch (e: any) { setVibe({ state: "error", msg: e.message }) }
  }

  const toggle = (img: string) => setPicked(p => p.includes(img) ? p.filter(x => x !== img) : [...p, img])

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-xl border p-4 md:p-5 space-y-3">
        <label className="block">
          <span className="text-sm font-medium text-gray-700">Enlace de la propiedad o del proyecto</span>
          <div className="mt-1 flex flex-col sm:flex-row gap-2">
            <input value={url} onChange={e => setUrl(e.target.value)} placeholder="https://www.catherinegomezrealtor.com/parkside"
              className="flex-1 border rounded-lg px-3 py-2 text-sm" />
            <button onClick={read} disabled={reading || !url.trim()}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-lofty-600 hover:bg-lofty-700 text-white text-sm font-medium disabled:opacity-60">
              {reading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Link2 className="w-4 h-4" />} Leer página
            </button>
          </div>
        </label>
        <p className="text-xs text-gray-500 flex gap-1.5"><Info className="w-3.5 h-3.5 flex-shrink-0 mt-0.5" />
          Usa tus propios listados, tus páginas de proyectos o propiedades con permiso del agente del listado: las fotos de otros listados del MLS no se pueden usar en anuncios sin permiso.</p>
        {error && <p className="text-sm text-red-600">{error}</p>}
      </div>

      {info && (
        <div className="bg-white rounded-xl border p-4 md:p-5 space-y-4">
          <div className="grid md:grid-cols-2 gap-3">
            <label className="block"><span className="text-xs font-medium text-gray-600">Título</span>
              <input value={info.title} onChange={e => setInfo({ ...info, title: e.target.value })} className="mt-1 w-full border rounded-lg px-3 py-2 text-sm" /></label>
            <label className="block"><span className="text-xs font-medium text-gray-600">Precio</span>
              <input value={info.price} onChange={e => setInfo({ ...info, price: e.target.value })} placeholder="$450,000" className="mt-1 w-full border rounded-lg px-3 py-2 text-sm" /></label>
            <label className="block md:col-span-2"><span className="text-xs font-medium text-gray-600">Detalles</span>
              <input value={info.details} onChange={e => setInfo({ ...info, details: e.target.value })} placeholder="3 habitaciones · 2 baños · Homestead, FL" className="mt-1 w-full border rounded-lg px-3 py-2 text-sm" /></label>
            <label className="block md:col-span-2"><span className="text-xs font-medium text-gray-600">Descripción</span>
              <textarea value={info.description} onChange={e => setInfo({ ...info, description: e.target.value })} rows={3} className="mt-1 w-full border rounded-lg px-3 py-2 text-sm" /></label>
            <label className="block md:col-span-2"><span className="text-xs font-medium text-gray-600">Algo más que deba decir el video (opcional)</span>
              <input value={extra} onChange={e => setExtra(e.target.value)} placeholder="Ej.: el constructor paga $10,000 de gastos de cierre" className="mt-1 w-full border rounded-lg px-3 py-2 text-sm" /></label>
          </div>

          <div>
            <p className="text-sm font-medium text-gray-700">Fotos ({allPhotos().length} elegidas — mínimo 3; toca para quitar o agregar)</p>
            {info.images.length > 0 && (
              <div className="mt-2 grid grid-cols-3 sm:grid-cols-5 gap-2">
                {info.images.map(img => (
                  <button key={img} type="button" onClick={() => toggle(img)}
                    className={cn("relative aspect-square rounded-lg overflow-hidden border-2", picked.includes(img) ? "border-lofty-600" : "border-transparent opacity-40")}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={img} alt="Foto de la propiedad" className="w-full h-full object-cover" />
                    {picked.includes(img) && <Check className="absolute top-1 right-1 w-4 h-4 text-white bg-lofty-600 rounded-full p-0.5" />}
                  </button>
                ))}
              </div>
            )}
            <textarea value={extraPhotos} onChange={e => setExtraPhotos(e.target.value)} rows={2}
              placeholder="Más fotos: pega enlaces de imágenes, uno por línea (puedes subirlas con 📎 en Redes sociales y copiar el enlace)"
              className="mt-2 w-full border rounded-lg px-3 py-2 text-xs" />
          </div>

          <div className="flex flex-wrap items-end gap-3">
            <label className="block"><span className="text-xs font-medium text-gray-600">Idioma</span>
              <select value={language} onChange={e => setLanguage(e.target.value as "es" | "en")} className="mt-1 block border rounded-lg px-3 py-2 text-sm">
                <option value="es">Español</option><option value="en">Inglés</option></select></label>
            <label className="block"><span className="text-xs font-medium text-gray-600">Estilo</span>
              <select value={style} onChange={e => setStyle(e.target.value as "ad" | "tour")} className="mt-1 block border rounded-lg px-3 py-2 text-sm">
                <option value="ad">Anuncio directo</option><option value="tour">Recorrido</option></select></label>
            <label className="block"><span className="text-xs font-medium text-gray-600">Formato</span>
              <select value={format} onChange={e => setFormat(e.target.value as "vertical" | "horizontal")} className="mt-1 block border rounded-lg px-3 py-2 text-sm">
                <option value="vertical">Vertical 9:16 — Reels, TikTok</option><option value="horizontal">Horizontal 16:9 — TV (Vibe), YouTube</option></select></label>
            <button onClick={write} disabled={writing}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-lofty-600 hover:bg-lofty-700 text-white text-sm font-medium disabled:opacity-60">
              {writing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wand2 className="w-4 h-4" />} {script ? "Escribir otro guion" : "Escribir guion"}
            </button>
          </div>
        </div>
      )}

      {script && (
        <div className="bg-white rounded-xl border p-4 md:p-5 space-y-3">
          <p className="text-sm font-medium text-gray-700">Guion (puedes editarlo antes de crear el video)</p>
          <label className="block"><span className="text-xs font-medium text-gray-600">Texto en pantalla al inicio</span>
            <input value={script.hook} onChange={e => setScript({ ...script, hook: e.target.value })} className="mt-1 w-full border rounded-lg px-3 py-2 text-sm" /></label>
          <label className="block"><span className="text-xs font-medium text-gray-600">Narración (voz en off)</span>
            <textarea value={script.voice} onChange={e => setScript({ ...script, voice: e.target.value })} rows={5} className="mt-1 w-full border rounded-lg px-3 py-2 text-sm" /></label>
          <div className="grid md:grid-cols-2 gap-3">
            <label className="block"><span className="text-xs font-medium text-gray-600">Texto final en pantalla</span>
              <input value={script.cta} onChange={e => setScript({ ...script, cta: e.target.value })} className="mt-1 w-full border rounded-lg px-3 py-2 text-sm" /></label>
            <label className="block"><span className="text-xs font-medium text-gray-600">Texto para publicar</span>
              <textarea value={script.caption} onChange={e => setScript({ ...script, caption: e.target.value })} rows={2} className="mt-1 w-full border rounded-lg px-3 py-2 text-sm" /></label>
          </div>
          <button onClick={render} disabled={status === "rendering" || allPhotos().length < 3}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-lofty-600 hover:bg-lofty-700 text-white text-sm font-medium disabled:opacity-60">
            {status === "rendering" ? <Loader2 className="w-4 h-4 animate-spin" /> : <Clapperboard className="w-4 h-4" />}
            {status === "rendering" ? "Creando video… (2 a 4 minutos)" : "Crear video"}
          </button>
          {allPhotos().length < 3 && <p className="text-xs text-red-600">Elige o agrega al menos 3 fotos.</p>}
        </div>
      )}

      {videoUrl && (
        <div className="bg-white rounded-xl border p-4 md:p-5 flex flex-col md:flex-row gap-4">
          <video src={videoUrl} controls className={cn("w-full rounded-lg bg-black", madeFormat === "horizontal" ? "md:w-[28rem] aspect-video" : "md:w-64 aspect-[9/16]")} />
          <div className="space-y-2 text-sm">
            <p className="font-medium text-gray-900">{madeFormat === "horizontal" ? "¡Video listo! (horizontal 16:9 para TV en Vibe y YouTube)" : "¡Video listo! (vertical 9:16 para Reels, TikTok y Facebook)"}</p>
            <p className="text-xs text-gray-500">Descárgalo: el CRM lo guarda solo 14 días.</p>
            <a href={videoUrl} download target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-lofty-700 hover:underline"><Download className="w-4 h-4" /> Descargar video</a>
            {madeFormat === "horizontal" && (
              <div className="space-y-1">
                <button onClick={sendToVibe} disabled={vibe.state === "busy" || vibe.state === "done"}
                  className="inline-flex items-center gap-1.5 text-indigo-700 hover:underline disabled:no-underline disabled:text-gray-500">
                  {vibe.state === "busy" ? <Loader2 className="w-4 h-4 animate-spin" /> : vibe.state === "done" ? <Check className="w-4 h-4 text-green-600" /> : <Tv className="w-4 h-4" />}
                  {vibe.state === "busy" ? vibe.msg : vibe.state === "done" ? "Enviado a Vibe" : "Enviar a Vibe (anuncio de TV)"}
                </button>
                {vibe.state === "done" && <p className="text-xs text-gray-500">{vibe.msg} Elígelo en Marketing → Vibe (TV) → Nueva campaña.</p>}
                {vibe.state === "error" && <p className="text-xs text-red-600">{vibe.msg}</p>}
              </div>
            )}
            {madeFormat === "vertical" && <div>
              <button onClick={saveDraft} disabled={saved} className="inline-flex items-center gap-1.5 text-lofty-700 hover:underline disabled:text-green-600">
                {saved ? <Check className="w-4 h-4" /> : <Save className="w-4 h-4" />} {saved ? "Guardado como borrador en Redes sociales" : "Guardar como borrador (Instagram Reel)"}
              </button>
            </div>}
          </div>
        </div>
      )}
      {renderId && status === "rendering" && <p className="text-xs text-gray-400 flex items-center gap-1"><X className="w-3 h-3 hidden" />Puedes seguir trabajando; esta página te muestra el video cuando esté listo.</p>}
    </div>
  )
}
