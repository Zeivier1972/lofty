"use client"

import { useEffect, useRef, useState } from "react"
import { usePathname } from "next/navigation"
import { PROJECTS } from "@/lib/projects"
import { X, Send, Loader2, CalendarDays, Building2, Mic, Square } from "lucide-react"
import SofiaAvatar from "@/components/sofia-avatar"
import { cn } from "@/lib/utils"
import { useSpeechRecognition, speechErrorMessage } from "@/lib/use-speech-recognition"

// Sofía is the LEAD-facing assistant, so she appears ONLY on the public website.
// The CRM backend has its own agent assistant (Aria) and the client portal has
// its own chat — Sofía must never show there. Allowlist of public prefixes
// (fail-closed: anything not listed — incl. all backend routes like /contacts,
// /tasks, /dialer, /smart-plans — hides Sofía).
const PUBLIC_PREFIXES = [
  "/homes", "/search", "/comprar", "/new-construction", "/guias", "/guides",
  "/property", "/book", "/brochure", "/valuacion", "/site", "/capture", "/privacy",
  // Project landing pages — Sofía knows each one (lib/project-knowledge).
  "/domus", "/parkside", "/house-of-wellness", "/inversion", "/proyectos",
  // First-time buyer calculator funnel and the other free buyer tools.
  "/primera-casa", "/renta-o-compra", "/ayuda-pago-inicial", "/bajas-de-precio", "/inversion/oferta-de-la-semana",
]
/** Funnel pages where the chat must not pop open on its own. */
const NO_AUTO_OPEN = ["/primera-casa", "/renta-o-compra", "/ayuda-pago-inicial", "/parkside/colombia"]

function isPublicPage(path: string): boolean {
  if (path === "/") return true
  return PUBLIC_PREFIXES.some(p => path === p || path.startsWith(p + "/"))
}

type Listing = { address: string; city: string; price: number | null; beds: number | null; baths: number | null; photo: string | null; url: string }
type Msg = { role: "user" | "assistant"; content: string; listings?: Listing[]; projectsUrl?: string | null }

// Persist the conversation across page loads/tabs so it continues (not restarts)
// when a lead clicks a listing card. Expires after a few hours of inactivity.
const STORE_KEY = "sofia_chat_v1"
const MAX_AGE_MS = 6 * 60 * 60 * 1000

function listingKeyFrom(path: string): string | null {
  const m = path.match(/^\/(?:homes|new-construction)\/([^/?#]+)/)
  return m ? decodeURIComponent(m[1]) : null
}

/** First message when the chat opens — project pages get their own. */
function greetingFor(path: string): string {
  if (path.startsWith("/primera-casa")) {
    return "¡Hola! 👋 Soy Sofía, la asistente de Catherine Gómez. ¿Estás pensando en comprar tu primera casa? Te explico cuánto necesitas de entrada, qué crédito piden o cómo funcionan los programas de ayuda, y si quieres te agendo una llamada con Catherine. 🏡"
  }
  if (path.startsWith("/domus")) {
    return "¡Hola! 👋 Soy Sofía, la asistente de Catherine Gómez. ¿Te interesa Domus Brickell Center? Te cuento precios por unidad, el plan de depósitos (10% al contrato) o cómo funciona el alquiler, y si quieres te ayudo a agendar una llamada con Catherine. 🏙️"
  }
  if (path.startsWith("/proyectos")) {
    return "¡Hola! 👋 Soy Sofía, la asistente de Catherine Gómez. ¿Qué proyecto te llamó la atención? Te cuento precios, planes de pago y cuál encaja mejor con lo que buscas. 🏙️"
  }
  const project = PROJECTS.find(p => path === p.href || path.startsWith(p.href + "/"))
  if (project) {
    return `¡Hola! 👋 Soy Sofía, la asistente de Catherine Gómez. ¿Te interesa ${project.name}? Te cuento precios, el plan de pagos y lo que incluye, y si quieres te ayudo a agendar una llamada con Catherine. 🏙️`
  }
  return "¡Hola! 👋 Soy Sofía, la asistente de Catherine Gómez. ¿Buscas invertir o vivir en Miami/Orlando? Cuéntame qué estás buscando y te ayudo — presupuesto, zonas, financiamiento para extranjeros, lo que sea. 🏙️"
}

function pageContextFrom(path: string): string {
  if (/^\/homes\/[^/]+/.test(path) || /^\/(site\/)?listing\//.test(path)) return "El visitante está viendo la ficha de una propiedad."
  if (path.startsWith("/new-construction")) return "El visitante está viendo proyectos de preconstrucción."
  if (path.startsWith("/comprar/")) return `El visitante busca propiedades en ${decodeURIComponent(path.split("/")[2] || "").replace(/-/g, " ")}.`
  if (path.startsWith("/homes") || path.startsWith("/search")) return "El visitante está buscando propiedades."
  if (path.startsWith("/primera-casa")) return "El visitante está en la calculadora para compradores de primera vez (¿cuánta casa puedo comprar?). Ayúdale con pago inicial, crédito, préstamos FHA y programas de asistencia (sin inventar montos ni tasas actuales) y ofrécele agendar con Catherine."
  if (path.startsWith("/renta-o-compra")) return "El visitante está en la calculadora ¿rentar o comprar? (compara su renta con el pago de una casa propia). Ayúdale a entender el resultado, el pago inicial y los programas de ayuda (sin inventar montos ni tasas actuales) y ofrécele ver casas a ese precio o agendar con Catherine."
  if (path.startsWith("/ayuda-pago-inicial")) return "El visitante está en el buscador de ayuda para el pago inicial. Explícale los tipos de ayuda (estado, condado, Hometown Heroes, VA, FHA con regalo, aportes del vendedor) sin inventar montos, límites ni fechas, y ofrécele revisar su caso con Catherine y un prestamista."
  if (path.startsWith("/inversion/oferta-de-la-semana")) return "El visitante está viendo la oferta de inversión de la semana (renta estimada, cap rate y flujo de caja calculados con datos del MLS y supuestos). Explícale los números como estimaciones, sin prometer rentabilidad ni dar tasas actuales, y ofrécele revisar la propiedad con Catherine (comparables de renta, asociación, seguro, financiamiento, también para extranjeros)."
  if (path.startsWith("/bajas-de-precio")) return "El visitante está viendo casas que bajaron de precio. Ayúdale a encontrar oportunidades, explícale cómo negociar una casa rebajada y ofrécele activar alertas o ver una casa con Catherine."
  if (path.startsWith("/guias")) return "El visitante está leyendo una guía de inversión."
  if (path.startsWith("/proyectos")) return "El visitante está viendo la lista de proyectos de inversión de Catherine."
  const project = PROJECTS.find(p => path === p.href || path.startsWith(p.href + "/"))
  if (project) return `El visitante está viendo la página del proyecto ${project.name}.`
  return "El visitante está explorando el sitio."
}

/** Catherine's real photo for the bubble (public/catherine-chat.jpg); the
 *  illustrated avatar stays as the fallback if the file is missing. The chat
 *  itself is Sofía, an AI assistant, and the header says so — the photo is
 *  Catherine's because she is the person behind it and reads every chat. */
const AGENT_PHOTO = "/catherine-chat.jpg"

function AgentPhoto({ size }: { size: number }) {
  const [failed, setFailed] = useState(false)
  if (failed) return <SofiaAvatar size={size} className="rounded-full ring-2 ring-white/70" />
  return (
    /* eslint-disable-next-line @next/next/no-img-element */
    <img
      src={AGENT_PHOTO}
      alt="Catherine Gomez, Realtor"
      width={size}
      height={size}
      onError={() => setFailed(true)}
      className="rounded-full object-cover ring-2 ring-white/70"
      style={{ width: size, height: size }}
    />
  )
}

function WhatsAppIcon({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
      <path d="M17.47 14.38c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.17-.17.2-.35.22-.65.07-.3-.15-1.26-.46-2.4-1.48-.89-.79-1.49-1.77-1.66-2.07-.17-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.08-.15-.67-1.62-.92-2.22-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.79.37-.27.3-1.04 1.02-1.04 2.48 0 1.46 1.07 2.88 1.21 3.08.15.2 2.1 3.2 5.08 4.49.71.31 1.26.49 1.69.63.71.23 1.36.2 1.87.12.57-.08 1.76-.72 2.01-1.42.25-.7.25-1.29.17-1.42-.07-.13-.27-.2-.57-.35M12.05 21.5h-.01a9.4 9.4 0 0 1-4.8-1.31l-.34-.2-3.57.94.95-3.48-.22-.36a9.4 9.4 0 0 1-1.45-5.03c0-5.2 4.24-9.43 9.45-9.43a9.4 9.4 0 0 1 6.68 2.77 9.37 9.37 0 0 1 2.76 6.67c0 5.2-4.24 9.43-9.45 9.43m8.04-17.47A11.3 11.3 0 0 0 12.05.7C5.78.7.68 5.8.68 12.06c0 2 .52 3.96 1.52 5.68L.6 23.3l5.7-1.5a11.3 11.3 0 0 0 5.74 1.47h.01c6.27 0 11.37-5.1 11.37-11.37 0-3.04-1.18-5.9-3.33-8.05" />
    </svg>
  )
}

/** Prefilled WhatsApp text: names the project page they are on, so Sofía (and the Parkside tag) pick it up. */
function waTextFor(path: string): string {
  const project = PROJECTS.find(p => path === p.href || path.startsWith(p.href + "/"))
  return project
    ? `Hola Catherine, vengo de tu página web y quiero información sobre ${project.name}.`
    : "Hola Catherine, vengo de tu página web y tengo una pregunta."
}

export default function SofiaChat({ waNumber = "13052830872" }: { waNumber?: string }) {
  const pathname = usePathname() || "/"
  const hidden = !isPublicPage(pathname)
  const compactLauncher = NO_AUTO_OPEN.some(p => pathname === p || pathname.startsWith(p + "/"))

  const [open, setOpen] = useState(false)
  const [messages, setMessages] = useState<Msg[]>([])
  const [input, setInput] = useState("")
  const [loading, setLoading] = useState(false)
  const [contactId, setContactId] = useState<string | null>(null)
  const [bookUrl, setBookUrl] = useState("https://www.catherinegomezrealtor.com/book")
  const scrollRef = useRef<HTMLDivElement>(null)

  // Restore an in-progress conversation (persisted across page loads / new tabs)
  // so clicking a listing card continues the chat instead of restarting it.
  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORE_KEY)
      if (raw) {
        const s = JSON.parse(raw)
        if (s && Array.isArray(s.messages) && s.ts && Date.now() - s.ts < MAX_AGE_MS) {
          if (s.messages.length) setMessages(s.messages)
          if (s.contactId) setContactId(s.contactId)
          if (s.bookUrl) setBookUrl(s.bookUrl)
        }
      }
    } catch { /* noop */ }
    // Known lead id from the URL (?sofia= / ?lead=) — e.g. a property-email link.
    try {
      const p = new URLSearchParams(window.location.search)
      const id = p.get("sofia") || p.get("lead")
      if (id) setContactId(id)
    } catch { /* noop */ }
  }, [])

  // Persist the conversation whenever it changes.
  useEffect(() => {
    try {
      if (messages.length) localStorage.setItem(STORE_KEY, JSON.stringify({ messages, contactId, bookUrl, ts: Date.now() }))
    } catch { /* noop */ }
  }, [messages, contactId, bookUrl])

  useEffect(() => { scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" }) }, [messages, loading])

  function openChat() {
    setOpen(true)
    try { sessionStorage.setItem("sofia_seen", "1") } catch { /* noop */ }
    // Only seed the greeting if there's no conversation yet (functional update so
    // a restored conversation is never overwritten).
    setMessages(prev => prev.length ? prev : [{ role: "assistant", content: greetingFor(pathname) }])
  }

  // Pop the chat open automatically the first time a visitor lands (once per
  // session, so it doesn't re-open on every page they browse).
  useEffect(() => {
    if (hidden) return
    // Funnel pages: the quiz is the conversation. An auto-opened chat covers
    // it on a phone, so there Sofía waits behind her bubble.
    if (NO_AUTO_OPEN.some(p => pathname === p || pathname.startsWith(p + "/"))) return
    let seen = false
    try { seen = !!sessionStorage.getItem("sofia_seen") } catch { /* noop */ }
    if (seen) return
    const t = setTimeout(() => openChat(), 1200)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hidden])

  // Dictation. The transcript lands in the box rather than sending itself:
  // speech recognition mishears names and numbers often enough that firing a
  // message the visitor never read would cost more than the tap it saves.
  const [interim, setInterim] = useState("")
  const speech = useSpeechRecognition({
    onResult: text => {
      setInterim("")
      setInput(prev => (prev.trim() ? `${prev.trim()} ${text}` : text))
    },
    onInterim: setInterim,
  })
  const speechHint = speechErrorMessage(speech.error)

  async function send() {
    const text = input.trim()
    if (!text || loading) return
    const next = [...messages, { role: "user" as const, content: text }]
    setMessages(next)
    setInput("")
    setInterim("")
    setLoading(true)
    try {
      const res = await fetch("/api/site/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: next, contactId, pageContext: pageContextFrom(pathname), pagePath: pathname, listingKey: listingKeyFrom(pathname) }),
      })
      const data = await res.json()
      if (data.contactId) setContactId(data.contactId)
      if (data.bookUrl) setBookUrl(data.bookUrl)
      setMessages(m => [...m, { role: "assistant", content: data.reply || "¿Puedes repetirlo?", listings: data.listings || [], projectsUrl: data.projectsUrl || null }])
    } catch {
      setMessages(m => [...m, { role: "assistant", content: "Disculpa, tuve un problema de conexión. ¿Puedes intentarlo otra vez?" }])
    } finally {
      setLoading(false)
    }
  }

  if (hidden) return null

  return (
    <>
      {/* WhatsApp shortcut beside the bubble: most of Catherine's audience
          would rather write on WhatsApp than in a website chat. Funnel pages
          already show their own WhatsApp link, so it stays off there. */}
      {!open && !compactLauncher && (
        <a
          href={`https://wa.me/${waNumber}?text=${encodeURIComponent(waTextFor(pathname))}`}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Escríbenos por WhatsApp"
          className="fixed bottom-20 right-5 z-[60] flex h-12 w-12 items-center justify-center rounded-full bg-[#25D366] text-white shadow-xl hover:brightness-105"
        >
          <WhatsAppIcon className="h-6 w-6" />
        </a>
      )}

      {/* Launcher */}
      {!open && (
        <button
          onClick={openChat}
          aria-label="¿Preguntas? Escríbeme — chat con Sofía, asistente virtual de Catherine"
          className={cn("fixed bottom-5 right-5 z-[60] flex items-center gap-2.5 rounded-full bg-[#12315c] pl-1.5 py-1.5 text-white shadow-xl hover:bg-[#0b1f3a] transition-colors", compactLauncher ? "pr-1.5 sm:pr-5" : "pr-5")}
        >
          <span className="relative">
            <AgentPhoto size={40} />
            <span className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-green-400 ring-2 ring-[#12315c]" />
          </span>
          {/* On funnel pages the label hides on phones: the full pill covered
              the quiz's answers. The avatar alone stays tappable. */}
          <span className={cn("font-semibold text-sm", compactLauncher && "hidden sm:inline")}>¿Preguntas? Escríbeme</span>
        </button>
      )}

      {/* Panel */}
      {open && (
        <div className="fixed bottom-5 right-5 z-[60] w-[92vw] max-w-sm h-[70vh] max-h-[560px] flex flex-col rounded-2xl bg-white shadow-2xl border border-gray-200 overflow-hidden">
          <div className="flex items-center justify-between bg-gradient-to-r from-[#12315c] to-[#1e40af] text-white px-4 py-3">
            <div className="flex items-center gap-2">
              <AgentPhoto size={38} />
              <div>
                <div className="font-bold text-sm leading-tight">Sofía · asistente virtual de Catherine</div>
                <div className="text-[11px] text-blue-100 leading-tight flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-green-400 inline-block" /> Catherine revisa cada conversación
                </div>
              </div>
            </div>
            <button onClick={() => setOpen(false)} aria-label="Cerrar" className="p-1 rounded-lg hover:bg-white/10"><X className="w-5 h-5" /></button>
          </div>

          <a
            href={`https://wa.me/${waNumber}?text=${encodeURIComponent(waTextFor(pathname))}`}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center justify-center gap-2 bg-[#e8f8ee] px-4 py-2 text-xs font-semibold text-[#128c4a] hover:bg-[#d7f3e2]"
          >
            <WhatsAppIcon className="h-4 w-4" /> ¿Prefieres WhatsApp? Escríbenos aquí
          </a>

          <div ref={scrollRef} className="flex-1 overflow-y-auto p-3 space-y-2.5 bg-gray-50">
            {messages.map((m, i) => (
              <div key={i} className="space-y-2">
                <div className={m.role === "user" ? "flex justify-end" : "flex justify-start"}>
                  <div className={`max-w-[85%] rounded-2xl px-3.5 py-2 text-sm leading-relaxed ${m.role === "user" ? "bg-[#12315c] text-white rounded-br-sm" : "bg-white text-gray-800 border border-gray-200 rounded-bl-sm"}`}>
                    {m.content}
                  </div>
                </div>
                {/* Resale listing cards */}
                {!!m.listings?.length && (
                  <div className="space-y-2">
                    {m.listings.map((l, j) => (
                      <a key={j} href={l.url} target="_blank" rel="noopener noreferrer" className="flex gap-2.5 rounded-xl bg-white border border-gray-200 p-2 hover:border-[#12315c] transition-colors">
                        {l.photo ? (
                          /* eslint-disable-next-line @next/next/no-img-element */
                          <img src={l.photo} alt={l.address} className="w-20 h-16 rounded-lg object-cover flex-shrink-0" />
                        ) : (
                          <div className="w-20 h-16 rounded-lg bg-gray-100 flex items-center justify-center flex-shrink-0 text-2xl">🏠</div>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="font-bold text-sm text-[#12315c]">{l.price != null ? `$${Number(l.price).toLocaleString()}` : "Consultar"}</div>
                          <div className="text-xs text-gray-600 truncate">{l.address}{l.city ? `, ${l.city}` : ""}</div>
                          <div className="text-[11px] text-gray-400 mt-0.5">{[l.beds != null ? `${l.beds} hab` : null, l.baths != null ? `${l.baths} baños` : null].filter(Boolean).join(" · ")}</div>
                        </div>
                      </a>
                    ))}
                  </div>
                )}
                {/* Pre-construction projects link */}
                {m.projectsUrl && (
                  <a href={m.projectsUrl} target="_blank" rel="noopener noreferrer" className="flex items-center justify-center gap-2 rounded-xl border-2 border-[#12315c] text-[#12315c] text-sm font-semibold py-2 hover:bg-blue-50">
                    <Building2 className="w-4 h-4" /> Ver proyectos de pre-construcción
                  </a>
                )}
              </div>
            ))}
            {loading && (
              <div className="flex justify-start">
                <div className="bg-white border border-gray-200 rounded-2xl rounded-bl-sm px-3.5 py-2"><Loader2 className="w-4 h-4 animate-spin text-gray-400" /></div>
              </div>
            )}
          </div>

          <a href={bookUrl} target="_blank" rel="noopener noreferrer" className="flex items-center justify-center gap-2 bg-emerald-600 text-white text-sm font-semibold py-2.5 hover:bg-emerald-700">
            <CalendarDays className="w-4 h-4" /> Agenda una llamada con Catherine
          </a>

          <div className="border-t border-gray-200">
            {(speech.listening || interim || speechHint) && (
              <p aria-live="polite" className="px-4 pt-2 text-xs text-gray-500">
                {speech.listening
                  ? <span className="text-[#12315c] font-medium">{interim || "Escuchando…"}</span>
                  : speechHint}
              </p>
            )}
            <form onSubmit={e => { e.preventDefault(); send() }} className="flex items-center gap-2 p-2">
              <input
                value={input}
                onChange={e => setInput(e.target.value)}
                placeholder={speech.listening ? "Habla ahora…" : "Escribe tu mensaje…"}
                className="flex-1 rounded-full border border-gray-300 px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#12315c]"
              />
              {/* Only rendered where the browser actually supports dictation —
                  Firefox keeps the plain text box instead of a dead button. */}
              {speech.supported && (
                <button
                  type="button"
                  onClick={speech.toggle}
                  disabled={loading}
                  aria-label={speech.listening ? "Detener dictado" : "Hablar"}
                  aria-pressed={speech.listening}
                  title={speech.listening ? "Detener" : "Hablar"}
                  className={`flex-shrink-0 w-10 h-10 rounded-full flex items-center justify-center transition-colors disabled:opacity-50 ${
                    speech.listening
                      ? "bg-red-600 text-white hover:bg-red-700 animate-pulse"
                      : "bg-gray-100 text-[#12315c] hover:bg-gray-200"
                  }`}
                >
                  {speech.listening ? <Square className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                </button>
              )}
              <button type="submit" disabled={loading || !input.trim()} aria-label="Enviar" className="flex-shrink-0 w-10 h-10 rounded-full bg-[#12315c] text-white flex items-center justify-center hover:bg-[#0b1f3a] disabled:opacity-50">
                <Send className="w-4 h-4" />
              </button>
            </form>
          </div>
        </div>
      )}
    </>
  )
}
