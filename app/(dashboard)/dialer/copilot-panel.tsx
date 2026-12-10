"use client"

import { useEffect, useRef, useState } from "react"
import { Brain, Loader2, ThumbsUp } from "lucide-react"
import { cn } from "@/lib/utils"

type Card = {
  id: string
  liked: boolean
  kind: "objection" | "step"
  label: string
  respond: string
  ask: string
  fact: string
  next: string
}
type Summary = {
  resumen: string
  interes: string
  objeciones: string[]
  acuerdos: string[]
  siguientePaso: string
  fechaSugerida: string
}
type Line = { id: string; who: "agent" | "client"; text: string }

const STORAGE_KEY = "copilot-enabled"

/**
 * Copiloto de cierre panel for the dialer. The agent turns it on once (it is
 * remembered on this device). On each answered call she tells the client the
 * call is recorded and transcribed, then taps "Ya avisé" — only then does the
 * live transcription start. Cards appear when the client raises an objection.
 * At hang-up the summary is saved to the contact automatically.
 */
export default function CopilotPanel({
  callStatus,
  getCallSid,
  contactId,
  contactName,
  dialerCallId,
}: {
  callStatus: "idle" | "calling" | "connected" | "ended"
  getCallSid: () => string | null
  contactId: string | null
  contactName: string
  dialerCallId: string | null
}) {
  const [enabled, setEnabled] = useState(false)
  const [sessionId, setSessionId] = useState<string | null>(null)
  const [starting, setStarting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [lines, setLines] = useState<Line[]>([])
  const [cards, setCards] = useState<Card[]>([])
  const [finishing, setFinishing] = useState(false)
  const [summary, setSummary] = useState<{ name: string; data: Summary | null } | null>(null)
  const sessionRef = useRef<string | null>(null)
  const nameRef = useRef(contactName)
  const transcriptRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    try { setEnabled(localStorage.getItem(STORAGE_KEY) === "1") } catch { /* private mode */ }
  }, [])
  function toggle(v: boolean) {
    setEnabled(v)
    try { localStorage.setItem(STORAGE_KEY, v ? "1" : "0") } catch { /* noop */ }
  }

  // A new call starts → clear the last call's cards and summary.
  useEffect(() => {
    if (callStatus === "calling") { setSummary(null); setError(null); setLines([]); setCards([]) }
  }, [callStatus])

  // The call ended (any way) with the Copiloto running → finish + summary.
  useEffect(() => {
    const id = sessionRef.current
    if (!id || callStatus === "connected") return
    sessionRef.current = null
    setSessionId(null)
    setFinishing(true)
    const name = nameRef.current
    fetch(`/api/copilot/${id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "finish" }),
    })
      .then(r => r.json())
      .then(d => setSummary({ name, data: d?.summary || null }))
      .catch(() => setSummary({ name, data: null }))
      .finally(() => setFinishing(false))
  }, [callStatus])

  // Live updates while the Copiloto runs.
  useEffect(() => {
    if (!sessionId) return
    let stop = false
    const tick = async () => {
      try {
        const r = await fetch(`/api/copilot/${sessionId}`)
        if (!r.ok) return
        const d = await r.json()
        if (stop) return
        setLines(d.lines || [])
        setCards(d.cards || [])
        if (d.status === "ERROR") setError(`La transcripción se detuvo: ${d.error || "error de Twilio"}`)
      } catch { /* try again next tick */ }
    }
    tick()
    const t = setInterval(tick, 1500)
    return () => { stop = true; clearInterval(t) }
  }, [sessionId])

  useEffect(() => {
    transcriptRef.current?.scrollTo({ top: transcriptRef.current.scrollHeight })
  }, [lines])

  async function start() {
    const callSid = getCallSid()
    if (!callSid) { setError("La llamada todavía no está conectada."); return }
    setStarting(true); setError(null)
    try {
      const r = await fetch("/api/copilot/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ callSid, contactId, dialerCallId }),
      })
      const d = await r.json()
      if (!r.ok || !d.id) { setError(d.error || "No se pudo activar el Copiloto"); return }
      sessionRef.current = d.id
      nameRef.current = contactName
      setSessionId(d.id)
    } catch {
      setError("Sin conexión: no se pudo activar el Copiloto")
    } finally {
      setStarting(false)
    }
  }

  async function like(c: Card) {
    setCards(cs => cs.map(x => x.id === c.id ? { ...x, liked: !x.liked } : x))
    fetch(`/api/copilot/${sessionId}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "like", cardId: c.id, liked: !c.liked }),
    }).catch(() => {})
  }

  const latest = cards[0]
  const older = cards.slice(1, 4)

  return (
    <div className="mt-4 border border-violet-200 rounded-xl bg-violet-50/40">
      <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-violet-100">
        <span className="flex items-center gap-2 text-sm font-semibold text-violet-800">
          <Brain className="w-4 h-4" /> Copiloto de cierre
          {sessionId && <span className="text-[11px] font-medium text-green-700 bg-green-100 rounded-full px-2 py-0.5">● escuchando</span>}
        </span>
        <label className="flex items-center gap-2 text-xs text-gray-600 cursor-pointer select-none">
          <input type="checkbox" checked={enabled} onChange={e => toggle(e.target.checked)} className="rounded" />
          {enabled ? "Activado" : "Apagado"}
        </label>
      </div>

      <div className="p-3 space-y-3">
        {!enabled && !summary && !finishing && (
          <p className="text-xs text-gray-500">
            Actívalo para recibir sugerencias en vivo cuando el cliente ponga una objeción. Solo tú las ves.
          </p>
        )}

        {/* Connected, not started yet: she says the notice, then taps. */}
        {enabled && callStatus === "connected" && !sessionId && (
          <div className="space-y-2">
            <p className="text-sm text-gray-700">
              Antes de activarlo, avísale al cliente, por ejemplo:{" "}
              <em>"Te comento que esta llamada se graba y se transcribe para darte un mejor servicio, ¿está bien?"</em>
            </p>
            <button
              onClick={start}
              disabled={starting}
              className="w-full flex items-center justify-center gap-2 px-4 py-3 bg-violet-600 text-white rounded-xl hover:bg-violet-700 font-semibold disabled:opacity-60"
            >
              {starting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Brain className="w-4 h-4" />}
              Ya avisé, activar el Copiloto
            </button>
          </div>
        )}

        {enabled && (callStatus === "idle" || callStatus === "calling") && !summary && !finishing && (
          <p className="text-xs text-gray-500">Cuando el cliente conteste, te aparecerá el botón para activarlo.</p>
        )}

        {error && <p className="text-xs text-red-600">{error}</p>}

        {/* Live: newest card big, a few earlier ones small, transcript below. */}
        {sessionId && (
          <>
            {latest ? (
              <CardView card={latest} big onLike={() => like(latest)} />
            ) : (
              <p className="text-xs text-gray-500">Escuchando… las sugerencias aparecen cuando el cliente ponga una objeción o muestre interés.</p>
            )}
            {older.map(c => <CardView key={c.id} card={c} onLike={() => like(c)} />)}
            {lines.length > 0 && (
              <div ref={transcriptRef} className="max-h-28 overflow-y-auto rounded-lg bg-white border border-gray-100 p-2 space-y-1">
                {lines.map(l => (
                  <p key={l.id} className="text-xs text-gray-600">
                    <span className={cn("font-semibold", l.who === "client" ? "text-violet-700" : "text-gray-500")}>
                      {l.who === "client" ? "Cliente" : "Tú"}:
                    </span>{" "}
                    {l.text}
                  </p>
                ))}
              </div>
            )}
          </>
        )}

        {finishing && (
          <p className="text-sm text-gray-600 flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> Preparando el resumen de la llamada…</p>
        )}

        {summary && !finishing && (
          summary.data ? (
            <div className="rounded-lg bg-white border border-violet-100 p-3 space-y-1.5 text-sm">
              <p className="font-semibold text-violet-800">🧠 Resumen: {summary.name} <span className="font-normal text-gray-500">(interés {summary.data.interes})</span></p>
              <p className="text-gray-700">{summary.data.resumen}</p>
              {summary.data.objeciones.length > 0 && <p className="text-gray-600"><strong>Objeciones:</strong> {summary.data.objeciones.join("; ")}</p>}
              {summary.data.acuerdos.length > 0 && <p className="text-gray-600"><strong>Acordado:</strong> {summary.data.acuerdos.join("; ")}</p>}
              {summary.data.siguientePaso && (
                <p className="text-gray-800"><strong>➡️ Siguiente paso:</strong> {summary.data.siguientePaso}{summary.data.fechaSugerida ? ` (${summary.data.fechaSugerida})` : ""}</p>
              )}
              <p className="text-[11px] text-green-700">✓ Guardado en las notas del contacto</p>
            </div>
          ) : (
            <p className="text-xs text-gray-500">La llamada fue muy corta para hacer un resumen.</p>
          )
        )}
      </div>
    </div>
  )
}

function CardView({ card, big, onLike }: { card: Card; big?: boolean; onLike: () => void }) {
  if (!big) {
    return (
      <div className="rounded-lg bg-white/70 border border-gray-100 px-3 py-2 text-xs text-gray-600">
        <span className="font-semibold text-gray-700">{card.kind === "step" ? "🟢" : "🟡"} {card.label}:</span> {card.respond}
      </div>
    )
  }
  return (
    <div className={cn("rounded-xl border-2 p-3 space-y-2 bg-white", card.kind === "step" ? "border-green-300" : "border-amber-300")}>
      <div className="flex items-center justify-between gap-2">
        <span className={cn("text-xs font-bold uppercase tracking-wide", card.kind === "step" ? "text-green-700" : "text-amber-700")}>
          {card.kind === "step" ? "🟢 Señal de compra" : "🟡 Objeción"}: {card.label}
        </span>
        <button
          onClick={onLike}
          title="Me sirvió: el Copiloto aprende de las respuestas que te funcionan"
          className={cn("p-1.5 rounded-lg border", card.liked ? "bg-violet-600 border-violet-600 text-white" : "border-gray-200 text-gray-400 hover:text-violet-600")}
        >
          <ThumbsUp className="w-4 h-4" />
        </button>
      </div>
      <p className="text-base text-gray-900"><strong>Responde:</strong> {card.respond}</p>
      {card.ask && <p className="text-sm text-gray-800"><strong>Pregunta:</strong> {card.ask}</p>}
      {card.fact && <p className="text-sm text-gray-600"><strong>Dato:</strong> {card.fact}</p>}
      {card.next && <p className="text-sm text-violet-800"><strong>➡️ Siguiente paso:</strong> {card.next}</p>}
    </div>
  )
}
