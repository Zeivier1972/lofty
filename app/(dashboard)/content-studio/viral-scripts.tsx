"use client"

import { useEffect, useRef, useState } from "react"
import { Loader2, Upload, Search, Zap, Mic, ClipboardCheck, Copy, Check, Star, Wand2, Info, Save } from "lucide-react"
import { cn } from "@/lib/utils"

type PartType = "hook" | "tension" | "value" | "cta"
type Part = { type: PartType; text: string }
type Analysis = { parts: Part[]; why: string[]; structure: string; score: number | null; missing: string[]; improvedHook: string }
type Adapted = { parts: Part[]; onScreen: string; caption: string; hashtags: string[]; notes: string }
type Hook = { text: string; formula: string }
type VoiceOut = { reel: Adapted; post: string; ideas: string[] }
type Mode = "viral" | "hooks" | "voice" | "check"

const PART_STYLE: Record<PartType, { label: string; border: string; text: string }> = {
  hook: { label: "GANCHO", border: "border-pink-400", text: "text-pink-600" },
  tension: { label: "TENSIÓN", border: "border-amber-400", text: "text-amber-600" },
  value: { label: "VALOR", border: "border-blue-400", text: "text-blue-600" },
  cta: { label: "LLAMADO A LA ACCIÓN", border: "border-emerald-400", text: "text-emerald-600" },
}
const AUDIENCES = [
  { id: "investors", label: "Inversionistas de Latinoamérica" },
  { id: "local", label: "Compradores en South Florida" },
  { id: "both", label: "Ambos" },
]

async function api(body: object) {
  const r = await fetch("/api/scripts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
  const d = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(d.error || "Error")
  return d
}

function CopyBtn({ text, label = "Copiar" }: { text: string; label?: string }) {
  const [ok, setOk] = useState(false)
  return (
    <button onClick={() => { navigator.clipboard.writeText(text); setOk(true); setTimeout(() => setOk(false), 1500) }}
      className="inline-flex items-center gap-1 text-xs text-gray-500 hover:text-purple-700">
      {ok ? <Check className="w-3.5 h-3.5 text-green-600" /> : <Copy className="w-3.5 h-3.5" />}{label}
    </button>
  )
}

function Parts({ parts }: { parts: Part[] }) {
  return (
    <div className="space-y-2">
      {parts.map((p, i) => (
        <div key={i} className={cn("border-l-4 bg-white rounded-r-lg px-4 py-2.5", PART_STYLE[p.type].border)}>
          <div className={cn("text-[11px] font-bold tracking-wide", PART_STYLE[p.type].text)}>{PART_STYLE[p.type].label}</div>
          <div className="text-sm text-gray-800 whitespace-pre-wrap">{p.text}</div>
        </div>
      ))}
    </div>
  )
}

const scriptText = (parts: Part[]) => parts.map(p => p.text).join("\n\n")

function AdaptedView({ a, title }: { a: Adapted; title: string }) {
  const caption = `${a.caption}${a.hashtags.length ? `\n\n${a.hashtags.join(" ")}` : ""}`
  return (
    <div className="bg-purple-50/40 border border-purple-100 rounded-xl p-4 space-y-3">
      <div className="flex items-center justify-between">
        <h4 className="font-semibold text-gray-900">{title}</h4>
        <CopyBtn text={scriptText(a.parts)} label="Copiar guion" />
      </div>
      {a.onScreen && <p className="text-sm"><span className="text-gray-500">Texto en pantalla:</span> <b>{a.onScreen}</b></p>}
      <Parts parts={a.parts} />
      {a.notes && <p className="text-xs text-gray-500">🎬 {a.notes}</p>}
      {a.caption && (
        <div className="bg-white border rounded-lg p-3">
          <div className="flex items-center justify-between mb-1">
            <span className="text-xs font-medium text-gray-500">Descripción para publicar</span>
            <CopyBtn text={caption} />
          </div>
          <p className="text-sm whitespace-pre-wrap">{caption}</p>
        </div>
      )}
    </div>
  )
}

/** Upload a video/audio file and get its transcript. */
function MediaInput({ onText, label }: { onText: (t: string) => void; label: string }) {
  const ref = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState("")
  async function upload(f: File) {
    setBusy(true); setErr("")
    try {
      if (f.size > 200 * 1024 * 1024) throw new Error("El archivo pesa más de 200 MB.")
      const form = new FormData()
      form.append("file", f)
      const r = await fetch("/api/scripts/transcribe", { method: "POST", body: form })
      const d = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(d.error || "No se pudo transcribir.")
      onText(d.text)
    } catch (e: any) {
      setErr(e.message)
    } finally {
      setBusy(false)
      if (ref.current) ref.current.value = ""
    }
  }
  return (
    <div>
      <input ref={ref} type="file" accept="video/*,audio/*" className="hidden" onChange={e => e.target.files?.[0] && upload(e.target.files[0])} />
      <button onClick={() => ref.current?.click()} disabled={busy}
        className="inline-flex items-center gap-2 border border-dashed border-purple-300 bg-white hover:bg-purple-50 text-purple-700 text-sm font-medium px-4 py-2.5 rounded-lg disabled:opacity-60">
        {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
        {busy ? "Transcribiendo… (hasta 1-2 minutos)" : label}
      </button>
      {err && <p className="text-xs text-red-600 mt-1">{err}</p>}
    </div>
  )
}

function AudienceLang({ audience, setAudience, language, setLanguage }: {
  audience: string; setAudience: (v: string) => void; language: string; setLanguage: (v: string) => void
}) {
  return (
    <div className="grid sm:grid-cols-2 gap-3">
      <label className="block">
        <span className="text-sm font-medium text-gray-700">Público</span>
        <select value={audience} onChange={e => setAudience(e.target.value)} className="mt-1 w-full border rounded-lg px-3 py-2 text-sm">
          {AUDIENCES.map(a => <option key={a.id} value={a.id}>{a.label}</option>)}
        </select>
      </label>
      <label className="block">
        <span className="text-sm font-medium text-gray-700">Idioma del guion</span>
        <select value={language} onChange={e => setLanguage(e.target.value)} className="mt-1 w-full border rounded-lg px-3 py-2 text-sm">
          <option value="es">Español</option>
          <option value="en">English</option>
        </select>
      </label>
    </div>
  )
}

const btn = "inline-flex items-center gap-2 bg-purple-600 hover:bg-purple-700 disabled:opacity-50 text-white text-sm font-medium px-4 py-2 rounded-lg"

// ─── 1. Video que funcionó ───────────────────────────────────────────────────

function ViralTool() {
  const [transcript, setTranscript] = useState("")
  const [analysis, setAnalysis] = useState<Analysis | null>(null)
  const [topic, setTopic] = useState("")
  const [audience, setAudience] = useState("investors")
  const [language, setLanguage] = useState("es")
  const [adapted, setAdapted] = useState<Adapted | null>(null)
  const [busy, setBusy] = useState<"" | "analyze" | "adapt">("")
  const [err, setErr] = useState("")

  async function analyze() {
    setBusy("analyze"); setErr(""); setAnalysis(null); setAdapted(null)
    try { setAnalysis(await api({ action: "analyze", text: transcript, mode: "viral" })) } catch (e: any) { setErr(e.message) } finally { setBusy("") }
  }
  async function adapt() {
    setBusy("adapt"); setErr(""); setAdapted(null)
    try {
      setAdapted(await api({ action: "adapt", source: transcript, structure: analysis?.structure, topic, audience, language }))
    } catch (e: any) { setErr(e.message) } finally { setBusy("") }
  }

  return (
    <div className="space-y-4">
      <div className="bg-white border rounded-xl p-4 space-y-3">
        <h3 className="font-semibold text-gray-900">1. El video que funcionó</h3>
        <p className="text-xs text-gray-500">
          Guarda el Reel o TikTok en tu teléfono (o grábalo con la grabadora de pantalla) y súbelo aquí. TikTok e Instagram no dejan que otros servidores descarguen sus videos por enlace, así que subir el archivo es lo confiable.
        </p>
        <MediaInput onText={t => { setTranscript(t); setAnalysis(null); setAdapted(null) }} label="Subir video o audio" />
        <label className="block">
          <span className="text-xs text-gray-500">…o pega aquí lo que dice el video</span>
          <textarea value={transcript} onChange={e => setTranscript(e.target.value)} rows={5}
            className="mt-1 w-full border rounded-lg px-3 py-2 text-sm" placeholder="Transcripción del video" />
        </label>
        <button onClick={analyze} disabled={!!busy || transcript.trim().length < 40} className={btn}>
          {busy === "analyze" ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />} Ver por qué funcionó
        </button>
      </div>

      {analysis && (
        <div className="bg-white border rounded-xl p-4 space-y-3">
          <h3 className="font-semibold text-gray-900">2. Por qué funcionó</h3>
          <Parts parts={analysis.parts} />
          {analysis.why.length > 0 && (
            <ul className="text-sm text-gray-700 list-disc pl-5 space-y-1">{analysis.why.map((w, i) => <li key={i}>{w}</li>)}</ul>
          )}
          {analysis.structure && <p className="text-sm"><span className="text-gray-500">Fórmula:</span> <b>{analysis.structure}</b></p>}
        </div>
      )}

      {analysis && (
        <div className="bg-white border rounded-xl p-4 space-y-3">
          <h3 className="font-semibold text-gray-900">3. Adáptalo a tu negocio</h3>
          <label className="block">
            <span className="text-sm font-medium text-gray-700">¿De qué quieres hablar?</span>
            <input value={topic} onChange={e => setTopic(e.target.value)} className="mt-1 w-full border rounded-lg px-3 py-2 text-sm"
              placeholder="Ej.: cómo comprar en preconstrucción desde Colombia con 20% de inicial" />
            <span className="text-xs text-gray-400">Si lo dejas vacío, la IA elige un tema según tu marca. Si das cifras, que sean reales.</span>
          </label>
          <AudienceLang audience={audience} setAudience={setAudience} language={language} setLanguage={setLanguage} />
          <button onClick={adapt} disabled={!!busy} className={btn}>
            {busy === "adapt" ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wand2 className="w-4 h-4" />} Escribir mi guion
          </button>
        </div>
      )}

      {err && <p className="text-sm text-red-600">{err}</p>}
      {adapted && <AdaptedView a={adapted} title="Tu guion, listo para grabar" />}
    </div>
  )
}

// ─── 2. Ganchos ──────────────────────────────────────────────────────────────

function HooksTool({ saved, setSaved }: { saved: Hook[]; setSaved: (h: Hook[]) => void }) {
  const [topic, setTopic] = useState("")
  const [audience, setAudience] = useState("investors")
  const [language, setLanguage] = useState("es")
  const [hooks, setHooks] = useState<Hook[]>([])
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState("")
  const savedSet = new Set(saved.map(h => h.text))

  async function gen() {
    setBusy(true); setErr("")
    try { setHooks((await api({ action: "hooks", topic, audience, language, count: 10 })).hooks) } catch (e: any) { setErr(e.message) } finally { setBusy(false) }
  }
  async function toggle(h: Hook) {
    try { setSaved((await api({ action: "saveHook", hook: h })).savedHooks) } catch { /* keep list */ }
  }
  const Row = ({ h }: { h: Hook }) => (
    <div className="flex items-start gap-3 bg-white border rounded-lg px-3 py-2">
      <button onClick={() => toggle(h)} title={savedSet.has(h.text) ? "Quitar de guardados" : "Guardar"}>
        <Star className={cn("w-4 h-4 mt-0.5", savedSet.has(h.text) ? "fill-amber-400 text-amber-400" : "text-gray-300 hover:text-amber-400")} />
      </button>
      <div className="flex-1">
        <p className="text-sm text-gray-900">{h.text}</p>
        {h.formula && <p className="text-[11px] text-gray-400">{h.formula}</p>}
      </div>
      <CopyBtn text={h.text} label="" />
    </div>
  )

  return (
    <div className="space-y-4">
      <div className="bg-white border rounded-xl p-4 space-y-3">
        <label className="block">
          <span className="text-sm font-medium text-gray-700">Tema del video</span>
          <input value={topic} onChange={e => setTopic(e.target.value)} className="mt-1 w-full border rounded-lg px-3 py-2 text-sm"
            placeholder="Ej.: errores al comprar en preconstrucción" />
        </label>
        <AudienceLang audience={audience} setAudience={setAudience} language={language} setLanguage={setLanguage} />
        <button onClick={gen} disabled={busy || topic.trim().length < 3} className={btn}>
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Zap className="w-4 h-4" />} Crear 10 ganchos
        </button>
        {err && <p className="text-sm text-red-600">{err}</p>}
      </div>
      {hooks.length > 0 && <div className="space-y-2">{hooks.map((h, i) => <Row key={i} h={h} />)}</div>}
      <div>
        <h3 className="font-semibold text-gray-900 mb-2 flex items-center gap-1.5"><Star className="w-4 h-4 fill-amber-400 text-amber-400" /> Mis ganchos guardados ({saved.length})</h3>
        {saved.length === 0
          ? <p className="text-sm text-gray-400">Toca la ⭐ de un gancho para guardarlo aquí.</p>
          : <div className="space-y-2">{saved.map((h, i) => <Row key={i} h={h} />)}</div>}
      </div>
    </div>
  )
}

// ─── 3. Nota de voz ──────────────────────────────────────────────────────────

function VoiceTool() {
  const [transcript, setTranscript] = useState("")
  const [audience, setAudience] = useState("both")
  const [language, setLanguage] = useState("es")
  const [out, setOut] = useState<VoiceOut | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState("")
  const [draft, setDraft] = useState<"" | "saving" | "saved" | "error">("")

  async function run() {
    setBusy(true); setErr(""); setOut(null); setDraft("")
    try { setOut(await api({ action: "voice", transcript, audience, language })) } catch (e: any) { setErr(e.message) } finally { setBusy(false) }
  }
  async function saveDraft() {
    if (!out) return
    setDraft("saving")
    const r = await fetch("/api/social/posts", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ platform: "FACEBOOK", content: out.post, aiGenerated: true, prompt: "Nota de voz → publicación" }),
    }).catch(() => null)
    setDraft(r?.ok ? "saved" : "error")
  }

  return (
    <div className="space-y-4">
      <div className="bg-white border rounded-xl p-4 space-y-3">
        <p className="text-sm text-gray-600">Graba una nota de voz hablando de un tema (2-3 minutos), o sube una clase o un podcast. Recibes un guion para reel, una publicación e ideas de más videos, usando solo lo que dijiste.</p>
        <MediaInput onText={t => { setTranscript(t); setOut(null) }} label="Subir nota de voz, audio o video" />
        <label className="block">
          <span className="text-xs text-gray-500">…o escribe / pega el texto</span>
          <textarea value={transcript} onChange={e => setTranscript(e.target.value)} rows={5} className="mt-1 w-full border rounded-lg px-3 py-2 text-sm" />
        </label>
        <AudienceLang audience={audience} setAudience={setAudience} language={language} setLanguage={setLanguage} />
        <button onClick={run} disabled={busy || transcript.trim().length < 40} className={btn}>
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wand2 className="w-4 h-4" />} Convertir en contenido
        </button>
        {err && <p className="text-sm text-red-600">{err}</p>}
      </div>
      {out && (
        <>
          <AdaptedView a={out.reel} title="Guion para reel" />
          <div className="bg-white border rounded-xl p-4 space-y-2">
            <div className="flex items-center justify-between">
              <h4 className="font-semibold text-gray-900">Publicación</h4>
              <div className="flex items-center gap-3">
                <CopyBtn text={out.post} />
                <button onClick={saveDraft} disabled={draft === "saving" || draft === "saved"}
                  className="inline-flex items-center gap-1 text-xs text-gray-500 hover:text-purple-700 disabled:opacity-60">
                  {draft === "saving" ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                  {draft === "saved" ? "Guardada en Redes sociales" : draft === "error" ? "No se pudo guardar" : "Guardar como borrador"}
                </button>
              </div>
            </div>
            <p className="text-sm whitespace-pre-wrap">{out.post}</p>
          </div>
          {out.ideas.length > 0 && (
            <div className="bg-white border rounded-xl p-4">
              <h4 className="font-semibold text-gray-900 mb-2">Más videos que salen de esta nota</h4>
              <ul className="text-sm text-gray-700 list-disc pl-5 space-y-1">{out.ideas.map((x, i) => <li key={i}>{x}</li>)}</ul>
            </div>
          )}
        </>
      )}
    </div>
  )
}

// ─── 4. Revisar mi guion ─────────────────────────────────────────────────────

function CheckTool() {
  const [text, setText] = useState("")
  const [a, setA] = useState<Analysis | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState("")
  async function run() {
    setBusy(true); setErr(""); setA(null)
    try { setA(await api({ action: "analyze", text, mode: "own" })) } catch (e: any) { setErr(e.message) } finally { setBusy(false) }
  }
  const color = (s: number) => (s >= 8 ? "text-green-600" : s >= 6 ? "text-amber-600" : "text-red-600")
  return (
    <div className="space-y-4">
      <div className="bg-white border rounded-xl p-4 space-y-3">
        <p className="text-sm text-gray-600">Pega un guion que ya escribiste y mira qué le falta antes de grabar.</p>
        <textarea value={text} onChange={e => setText(e.target.value)} rows={8} className="w-full border rounded-lg px-3 py-2 text-sm" placeholder="Tu guion" />
        <button onClick={run} disabled={busy || text.trim().length < 40} className={btn}>
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <ClipboardCheck className="w-4 h-4" />} Revisar
        </button>
        {err && <p className="text-sm text-red-600">{err}</p>}
      </div>
      {a && (
        <div className="bg-white border rounded-xl p-4 space-y-3">
          {a.score !== null && (
            <p className="text-sm">Calificación estimada por la IA: <span className={cn("text-2xl font-bold", color(a.score))}>{a.score}/10</span></p>
          )}
          <Parts parts={a.parts} />
          {a.missing.length > 0 && (
            <div>
              <h4 className="font-semibold text-gray-900 text-sm">Qué le falta</h4>
              <ul className="text-sm text-gray-700 list-disc pl-5 space-y-1">{a.missing.map((x, i) => <li key={i}>{x}</li>)}</ul>
            </div>
          )}
          {a.why.length > 0 && (
            <div>
              <h4 className="font-semibold text-gray-900 text-sm">Lo que ya funciona</h4>
              <ul className="text-sm text-gray-700 list-disc pl-5 space-y-1">{a.why.map((x, i) => <li key={i}>{x}</li>)}</ul>
            </div>
          )}
          {a.improvedHook && (
            <div className="border-l-4 border-pink-400 bg-pink-50/40 rounded-r-lg px-4 py-2.5 flex items-start justify-between gap-3">
              <div>
                <div className="text-[11px] font-bold tracking-wide text-pink-600">GANCHO MÁS FUERTE</div>
                <div className="text-sm text-gray-800">{a.improvedHook}</div>
              </div>
              <CopyBtn text={a.improvedHook} label="" />
            </div>
          )}
        </div>
      )}
    </div>
  )
}

// ─── Container ───────────────────────────────────────────────────────────────

export default function ViralScripts() {
  const [mode, setMode] = useState<Mode>("viral")
  const [hasBrand, setHasBrand] = useState(true)
  const [saved, setSaved] = useState<Hook[]>([])
  useEffect(() => {
    fetch("/api/scripts").then(r => r.json()).then(d => { setHasBrand(!!d.hasBrand); setSaved(d.savedHooks || []) }).catch(() => {})
  }, [])

  return (
    <div className="space-y-5">
      {!hasBrand && (
        <div className="flex gap-2 text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-3">
          <Info className="w-4 h-4 shrink-0 mt-0.5" />
          <span>Tus guiones sonarán mucho más a ti cuando completes <a href="/mi-marca" className="font-semibold underline">Mi Marca</a>. Mientras tanto se usa una descripción general.</span>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {([
          { id: "viral", label: "Video que funcionó", icon: Search },
          { id: "hooks", label: "Creador de ganchos", icon: Zap },
          { id: "voice", label: "Nota de voz a contenido", icon: Mic },
          { id: "check", label: "Revisar mi guion", icon: ClipboardCheck },
        ] as const).map(({ id, label, icon: Icon }) => (
          <button key={id} onClick={() => setMode(id)}
            className={cn("inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm border",
              mode === id ? "bg-purple-600 text-white border-purple-600" : "bg-white text-gray-600 hover:bg-gray-50")}>
            <Icon className="w-3.5 h-3.5" /> {label}
          </button>
        ))}
      </div>
      {mode === "viral" && <ViralTool />}
      {mode === "hooks" && <HooksTool saved={saved} setSaved={setSaved} />}
      {mode === "voice" && <VoiceTool />}
      {mode === "check" && <CheckTool />}
    </div>
  )
}
