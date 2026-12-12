"use client"

import { useEffect, useState } from "react"
import { Fingerprint, Loader2, Sparkles, Save, Info, CheckCircle2, Pencil } from "lucide-react"

type Question = { key: string; label: string; help: string }
type Pillar = { name: string; description: string; ideas: string[] }
type Guide = {
  positioning: string; elevator: string; pillars: Pillar[]
  toneIs: string[]; toneIsNot: string[]; taglines: string[]; signaturePhrases: string[]
  avoid: string[]; ctas: string[]; proofPoints: string[]
}

const LISTS: { key: keyof Guide; label: string; help: string }[] = [
  { key: "taglines", label: "Frases de firma", help: "Para tu bio, portadas y cierres de video." },
  { key: "signaturePhrases", label: "Tus expresiones", help: "La IA las usa con moderación para que suene a ti." },
  { key: "toneIs", label: "Así suenas", help: "" },
  { key: "toneIsNot", label: "Así NO suenas", help: "" },
  { key: "ctas", label: "Tus llamados a la acción", help: "" },
  { key: "avoid", label: "Nunca decir", help: "" },
  { key: "proofPoints", label: "Datos reales que la IA puede citar", help: "Solo lo que tú escribiste. Si borras uno, la IA deja de usarlo." },
]

const lines = (s: string) => s.split("\n").map(x => x.trim()).filter(Boolean)

export default function MiMarcaClient() {
  const [questions, setQuestions] = useState<Question[]>([])
  const [answers, setAnswers] = useState<Record<string, string>>({})
  const [guide, setGuide] = useState<Guide | null>(null)
  const [updatedAt, setUpdatedAt] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState<"" | "generate" | "save">("")
  const [error, setError] = useState("")
  const [saved, setSaved] = useState(false)
  const [showForm, setShowForm] = useState(false)

  useEffect(() => {
    fetch("/api/brand").then(r => r.json()).then(d => {
      setQuestions(d.questions || [])
      setAnswers(d.answers || {})
      setGuide(d.guide || null)
      setUpdatedAt(d.updatedAt || null)
      setShowForm(!d.guide)
    }).catch(() => setError("No se pudo cargar tu marca.")).finally(() => setLoading(false))
  }, [])

  async function call(action: "generate" | "save") {
    setBusy(action); setError(""); setSaved(false)
    try {
      const r = await fetch("/api/brand", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, answers, guide }),
      })
      const d = await r.json()
      if (!r.ok) throw new Error(d.error || "Error")
      setGuide(d.guide); setUpdatedAt(d.updatedAt); setSaved(true)
      if (action === "generate") setShowForm(false)
    } catch (e: any) {
      setError(e.message)
    } finally {
      setBusy("")
    }
  }

  const filled = questions.filter(q => (answers[q.key] || "").trim()).length
  const setG = (patch: Partial<Guide>) => { setGuide(g => (g ? { ...g, ...patch } : g)); setSaved(false) }

  if (loading) return <div className="p-8 text-gray-400 flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> Cargando…</div>

  return (
    <div className="p-4 md:p-6 max-w-4xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2"><Fingerprint className="w-6 h-6 text-lofty-600" /> Mi Marca</h1>
        <p className="text-sm text-gray-500 mt-1">
          Tu marca personal en un solo lugar. Todas las herramientas de IA del CRM (anuncios, publicaciones, guiones y videos) la usan para que todo suene a ti.
        </p>
      </div>

      <div className="flex gap-2 text-xs text-blue-800 bg-blue-50 border border-blue-100 rounded-lg p-3">
        <Info className="w-4 h-4 shrink-0 mt-0.5" />
        <span>La IA usa <b>solo lo que tú escribes</b>. Nunca inventa años de experiencia, ventas, premios ni resultados. Si un dato no está aquí, no lo menciona.</span>
      </div>

      {guide && !showForm && (
        <button onClick={() => setShowForm(true)} className="inline-flex items-center gap-1.5 text-sm text-lofty-700 hover:underline">
          <Pencil className="w-4 h-4" /> Editar mis respuestas y volver a generar
        </button>
      )}

      {showForm && (
        <div className="bg-white rounded-xl border p-4 md:p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold text-gray-900">Cuestionario ({filled}/{questions.length})</h2>
            <span className="text-xs text-gray-400">Unos 15 minutos. Responde como si le hablaras a un cliente.</span>
          </div>
          {questions.map(q => (
            <label key={q.key} className="block">
              <span className="text-sm font-medium text-gray-700">{q.label}</span>
              <span className="block text-xs text-gray-400">{q.help}</span>
              <textarea value={answers[q.key] || ""} rows={3}
                onChange={e => setAnswers(a => ({ ...a, [q.key]: e.target.value }))}
                className="mt-1 w-full border rounded-lg px-3 py-2 text-sm" />
            </label>
          ))}
          <div className="flex flex-wrap items-center gap-3">
            <button onClick={() => call("generate")} disabled={!!busy || filled < 3}
              className="inline-flex items-center gap-2 bg-lofty-600 hover:bg-lofty-700 disabled:opacity-50 text-white text-sm font-medium px-4 py-2 rounded-lg">
              {busy === "generate" ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
              {guide ? "Volver a generar mi guía" : "Generar mi guía de marca"}
            </button>
            {filled < 3 && <span className="text-xs text-gray-400">Responde al menos 3 preguntas.</span>}
            {busy === "generate" && <span className="text-xs text-gray-500">Tarda unos 30 segundos…</span>}
          </div>
          {guide && <p className="text-xs text-amber-700">Volver a generar reemplaza la guía de abajo, incluidas tus ediciones.</p>}
        </div>
      )}

      {error && <p className="text-sm text-red-600">{error}</p>}

      {guide && (
        <div className="bg-white rounded-xl border p-4 md:p-5 space-y-5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-semibold text-gray-900">Tu guía de marca</h2>
            {updatedAt && <span className="text-xs text-gray-400">Guardada {new Date(updatedAt).toLocaleString("es-US")}</span>}
          </div>

          <label className="block">
            <span className="text-sm font-medium text-gray-700">Posicionamiento</span>
            <span className="block text-xs text-gray-400">A quién ayudas, con qué y por qué eres diferente, en una frase.</span>
            <textarea value={guide.positioning} rows={2} onChange={e => setG({ positioning: e.target.value })}
              className="mt-1 w-full border rounded-lg px-3 py-2 text-sm font-medium" />
          </label>
          <label className="block">
            <span className="text-sm font-medium text-gray-700">Tu bio corta</span>
            <textarea value={guide.elevator} rows={3} onChange={e => setG({ elevator: e.target.value })}
              className="mt-1 w-full border rounded-lg px-3 py-2 text-sm" />
          </label>

          <div>
            <span className="text-sm font-medium text-gray-700">Pilares de contenido</span>
            <span className="block text-xs text-gray-400 mb-2">Los temas que repites cada semana para que te recuerden por algo.</span>
            <div className="grid md:grid-cols-2 gap-3">
              {guide.pillars.map((p, i) => (
                <div key={i} className="border rounded-lg p-3 space-y-2 bg-gray-50">
                  <input value={p.name} onChange={e => setG({ pillars: guide.pillars.map((x, j) => j === i ? { ...x, name: e.target.value } : x) })}
                    className="w-full border rounded px-2 py-1 text-sm font-semibold" />
                  <textarea value={p.description} rows={2}
                    onChange={e => setG({ pillars: guide.pillars.map((x, j) => j === i ? { ...x, description: e.target.value } : x) })}
                    className="w-full border rounded px-2 py-1 text-xs" />
                  <textarea value={p.ideas.join("\n")} rows={4}
                    onChange={e => setG({ pillars: guide.pillars.map((x, j) => j === i ? { ...x, ideas: lines(e.target.value) } : x) })}
                    className="w-full border rounded px-2 py-1 text-xs" />
                  <span className="text-[11px] text-gray-400">Ideas: una por línea</span>
                </div>
              ))}
            </div>
          </div>

          <div className="grid md:grid-cols-2 gap-4">
            {LISTS.map(l => (
              <label key={l.key} className="block">
                <span className="text-sm font-medium text-gray-700">{l.label}</span>
                {l.help && <span className="block text-xs text-gray-400">{l.help}</span>}
                <textarea value={(guide[l.key] as string[]).join("\n")} rows={4}
                  onChange={e => setG({ [l.key]: lines(e.target.value) } as Partial<Guide>)}
                  className="mt-1 w-full border rounded-lg px-3 py-2 text-sm" />
              </label>
            ))}
          </div>
          <p className="text-xs text-gray-400">Una por línea.</p>

          <div className="flex items-center gap-3">
            <button onClick={() => call("save")} disabled={!!busy}
              className="inline-flex items-center gap-2 bg-gray-900 hover:bg-gray-800 disabled:opacity-50 text-white text-sm font-medium px-4 py-2 rounded-lg">
              {busy === "save" ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} Guardar cambios
            </button>
            {saved && <span className="text-sm text-green-700 inline-flex items-center gap-1"><CheckCircle2 className="w-4 h-4" /> Guardado. El CRM ya escribe con esta marca.</span>}
          </div>
        </div>
      )}
    </div>
  )
}
