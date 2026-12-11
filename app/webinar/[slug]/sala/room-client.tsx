"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import type { RoomVideo } from "@/lib/webinar-room"
import { renderWaitingMusic } from "@/lib/waiting-music"

/**
 * The automatic webinar room.
 *
 * The recording plays like television: everyone is at the same second, worked
 * out from the scheduled start, so somebody arriving late joins where it is and
 * nobody can skip ahead to the end. It needs one tap to start, because browsers
 * do not allow video with sound to start on its own; the tap is "Entrar".
 *
 * It is labelled as a recording, on purpose. The chat beside it is the live
 * part: Sofía answers there and Catherine can step in.
 */

type Msg = { id: string; author: string; name: string | null; text: string; at: string; toAll: boolean }

type Props = {
  slug: string
  title: string
  when: string
  startsAt: string
  durationMins: number
  ctaAtSecs: number
  cancelled: boolean
  video: RoomVideo
  token: string
  firstName: string
  serverNow: number
  bookUrl: string
  replayUrl: string
  /** Zoom/Meet link where Catherine answers questions live after the video. */
  liveQaUrl?: string | null
  /** Project photo behind the waiting screen. */
  cover?: string | null
  /** What the presentation covers, shown while people wait. */
  learn?: string[]
  /** Catherine checking the room from the CRM: no chat, no attendance. */
  preview?: boolean
}

const BEAT_MS = 15000
const CHAT_POLL_MS = 5000
const DOORS_OPEN_MINS = 30
/** How long after the recording ends the "join live" button stays up. */
const LIVE_QA_MINS = 60

/** Turns https links in Catherine's chat messages into tappable links. */
function Linkified({ text }: { text: string }) {
  const parts = text.split(/(https:\/\/[^\s]+)/g)
  return (
    <>
      {parts.map((part, i) => /^https:\/\//.test(part)
        ? <a key={i} href={part} target="_blank" rel="noopener noreferrer" className="font-semibold underline">{part}</a>
        : <span key={i}>{part}</span>)}
    </>
  )
}
const MAX_DRIFT_SECS = 4

function loadYouTubeApi(): Promise<any> {
  const w = window as any
  if (w.YT && w.YT.Player) return Promise.resolve(w.YT)
  return new Promise(resolve => {
    const prev = w.onYouTubeIframeAPIReady
    w.onYouTubeIframeAPIReady = () => {
      if (typeof prev === "function") prev()
      resolve(w.YT)
    }
    if (!document.getElementById("yt-iframe-api")) {
      const s = document.createElement("script")
      s.id = "yt-iframe-api"
      s.src = "https://www.youtube.com/iframe_api"
      document.body.appendChild(s)
    }
  })
}

function two(n: number) { return String(n).padStart(2, "0") }
function countdown(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000))
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60
  return h ? `${h}:${two(m)}:${two(sec)}` : `${m}:${two(sec)}`
}

export function RoomClient(p: Props) {
  // Server clock, so a phone whose clock is a few minutes off still lands on
  // the same second as everyone else.
  const skew = useRef(p.serverNow - Date.now())
  const now = () => Date.now() + skew.current
  // Preview only: pretend the session started at a chosen moment, to check the
  // video and the button without waiting for Thursday.
  const [simStart, setSimStart] = useState<number | null>(null)
  const start = simStart ?? new Date(p.startsAt).getTime()
  const end = start + p.durationMins * 60000

  const [tick, setTick] = useState(now())
  useEffect(() => { const t = setInterval(() => setTick(now()), 1000); return () => clearInterval(t) }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const [joined, setJoined] = useState(false)
  const [videoEnded, setVideoEnded] = useState(false)
  const phase =
    (p.cancelled && simStart == null) || tick >= end || videoEnded ? "ended"
    : tick < start - DOORS_OPEN_MINS * 60000 ? "early"
    : tick < start ? "waiting"
    : "playing"
  const position = Math.max(0, Math.floor((tick - start) / 1000))
  const showCta = phase === "ended" || (phase === "playing" && position >= p.ctaAtSecs)

  // ── Player ──────────────────────────────────────────────────────────────
  const mountRef = useRef<HTMLDivElement | null>(null)
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const ytRef = useRef<any>(null)
  const expected = () => Math.max(0, (now() - start) / 1000)

  const enter = () => setJoined(true)

  // ── Waiting-room music (starts from a tap; browsers block sound otherwise) ──
  const musicRef = useRef<HTMLAudioElement | null>(null)
  const [musicSrc, setMusicSrc] = useState<string | null>(null)
  const [musicOn, setMusicOn] = useState(false)
  const stopMusic = () => { musicRef.current?.pause(); setMusicOn(false) }
  const toggleMusic = () => {
    const a = musicRef.current
    if (!a || !musicSrc) return
    if (musicOn) { stopMusic(); return }
    a.volume = 0.6
    a.play().then(() => setMusicOn(true)).catch(() => setMusicOn(false))
  }

  // Preview: restart the clock at a chosen second. The old player is thrown
  // away so a fresh one is built at the new position; without this, a second
  // test left a dead player (black box) because one already "existed".
  const dropPlayer = () => {
    try { ytRef.current?.destroy?.() } catch {}
    ytRef.current = null
    if (mountRef.current) mountRef.current.innerHTML = ""
  }
  useEffect(() => {
    if (phase === "playing" || phase === "ended") stopMusic()
  }, [phase]) // eslint-disable-line react-hooks/exhaustive-deps
  // Render the loop ahead of time, so the tap can start it at once.
  const waitingPhase = phase === "early" || phase === "waiting"
  useEffect(() => {
    if (!waitingPhase || musicSrc) return
    let url: string | null = null
    renderWaitingMusic().then(u => { url = u; if (u) setMusicSrc(u) }).catch(() => {})
    return () => { if (url && !musicRef.current) URL.revokeObjectURL(url) }
  }, [waitingPhase]) // eslint-disable-line react-hooks/exhaustive-deps

  const simulateWait = () => {
    dropPlayer()
    setVideoEnded(false)
    setJoined(false)
    setSimStart(now() + 3 * 60000)
  }
  const simulateAt = (secs: number) => {
    dropPlayer()
    setVideoEnded(false)
    setSimStart(now() - Math.max(0, secs) * 1000)
    setJoined(true)
  }

  // Load YouTube's player script ahead of the tap, so the video can start
  // inside the moment the browser allows sound after a click.
  useEffect(() => { if (p.video.kind === "youtube") loadYouTubeApi().catch(() => {}) }, [p.video.kind])

  // YouTube: build the player on entry, at the live second.
  useEffect(() => {
    if (!joined || phase !== "playing" || p.video.kind !== "youtube") return
    if (ytRef.current) return
    let cancelled = false
    const id = p.video.id
    loadYouTubeApi().then(YT => {
      if (cancelled || !mountRef.current) return
      // YouTube swaps the element it is given for its iframe, so it gets a
      // throwaway child, never a node React manages.
      mountRef.current.innerHTML = ""
      const el = document.createElement("div")
      el.style.width = "100%"; el.style.height = "100%"
      mountRef.current.appendChild(el)
      ytRef.current = new YT.Player(el, {
        videoId: id,
        host: "https://www.youtube-nocookie.com",
        playerVars: { start: Math.floor(expected()), autoplay: 1, controls: 0, disablekb: 1, rel: 0, modestbranding: 1, playsinline: 1, fs: 1 },
        events: {
          onReady: (e: any) => { e.target.seekTo(expected(), true); e.target.playVideo() },
          onStateChange: (e: any) => {
            if (e.data === YT.PlayerState.ENDED) setVideoEnded(true)
            // It is a live session: a pause (a tap on the video) resumes at once, on the live second.
            if (e.data === YT.PlayerState.PAUSED) { e.target.seekTo(expected(), true); e.target.playVideo() }
          },
        },
      })
    })
    return () => { cancelled = true }
  }, [joined, phase, simStart]) // eslint-disable-line react-hooks/exhaustive-deps

  // The mount <div> goes away whenever the room leaves "playing"; the player
  // tied to it must go too, or it is never rebuilt.
  useEffect(() => { if (phase !== "playing") dropPlayer() }, [phase]) // eslint-disable-line react-hooks/exhaustive-deps

  // Direct file: start at the live second.
  useEffect(() => {
    if (!joined || phase !== "playing" || p.video.kind !== "video") return
    const v = videoRef.current
    if (!v) return
    const go = () => { try { v.currentTime = expected() } catch {} ; v.play().catch(() => {}) }
    if (v.readyState >= 1) go()
    else v.addEventListener("loadedmetadata", go, { once: true })
    const onEnd = () => setVideoEnded(true)
    // It is a live session: a pause resumes at once, on the live second.
    const onPause = () => { if (v.ended) return; try { v.currentTime = expected() } catch {} v.play().catch(() => {}) }
    v.addEventListener("ended", onEnd)
    v.addEventListener("pause", onPause)
    return () => { v.removeEventListener("ended", onEnd); v.removeEventListener("pause", onPause) }
  }, [joined, phase, simStart]) // eslint-disable-line react-hooks/exhaustive-deps

  // Keep everyone on the same second: if the player drifts (buffering, a
  // pause, someone dragging the bar), put it back on the live second.
  useEffect(() => {
    if (!joined || phase !== "playing") return
    const t = setInterval(() => {
      const want = expected()
      if (p.video.kind === "youtube" && ytRef.current?.getCurrentTime) {
        const at = ytRef.current.getCurrentTime()
        if (Math.abs(at - want) > MAX_DRIFT_SECS) ytRef.current.seekTo(want, true)
        if (ytRef.current.getPlayerState?.() === 2) ytRef.current.playVideo()
      } else if (p.video.kind === "video" && videoRef.current) {
        const v = videoRef.current
        if (Math.abs(v.currentTime - want) > MAX_DRIFT_SECS) { try { v.currentTime = want } catch {} }
        if (v.paused && !v.ended) v.play().catch(() => {})
      }
    }, 5000)
    return () => clearInterval(t)
  }, [joined, phase, simStart]) // eslint-disable-line react-hooks/exhaustive-deps

  // Heartbeat while the page is open in the room: it marks the person as
  // present (only Catherine sees the count, in the CRM), and while the video
  // plays for them it also credits attendance.
  const inRoom = phase === "waiting" || phase === "playing" || (phase === "ended" && tick < end + 30 * 60000)
  useEffect(() => {
    if (!inRoom || p.preview || !p.token) return
    const watching = joined && phase === "playing"
    const beat = () => fetch("/api/webinar-room/beat", {
      method: "POST", headers: { "Content-Type": "application/json" }, keepalive: true,
      body: JSON.stringify({ w: p.token, slug: p.slug, watching }),
    }).catch(() => {})
    beat()
    const t = setInterval(beat, BEAT_MS)
    return () => clearInterval(t)
  }, [inRoom, joined, phase, p.token, p.slug]) // eslint-disable-line react-hooks/exhaustive-deps

  // ── Chat ────────────────────────────────────────────────────────────────
  const [msgs, setMsgs] = useState<Msg[]>([])
  const [text, setText] = useState("")
  const [sending, setSending] = useState(false)
  const [chatErr, setChatErr] = useState<string | null>(null)
  const listRef = useRef<HTMLDivElement | null>(null)
  const chatOpen = !p.preview && (phase === "waiting" || phase === "playing" || (phase === "ended" && tick < end + 30 * 60000))

  const load = useCallback(async () => {
    try {
      const r = await fetch(`/api/webinar-room/chat?slug=${encodeURIComponent(p.slug)}&w=${encodeURIComponent(p.token)}`, { cache: "no-store" })
      const d = await r.json()
      if (Array.isArray(d.messages)) setMsgs(d.messages)
    } catch {}
  }, [p.slug, p.token])

  useEffect(() => {
    if (phase === "early") return
    load()
    const t = setInterval(load, CHAT_POLL_MS)
    return () => clearInterval(t)
  }, [phase === "early", load]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { listRef.current?.scrollTo({ top: listRef.current.scrollHeight }) }, [msgs.length])

  async function send(e: React.FormEvent) {
    e.preventDefault()
    const t = text.trim()
    if (!t || sending) return
    setSending(true); setChatErr(null)
    const temp: Msg = { id: `tmp-${Date.now()}`, author: "guest", name: p.firstName, text: t, at: new Date().toISOString(), toAll: false }
    setMsgs(m => [...m, temp]); setText("")
    try {
      const r = await fetch("/api/webinar-room/chat", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slug: p.slug, w: p.token, text: t }),
      })
      const d = await r.json().catch(() => ({}))
      if (!r.ok) { setChatErr(d.error || "No se pudo enviar."); setMsgs(m => m.filter(x => x.id !== temp.id)); setText(t) }
      else await load()
    } finally { setSending(false) }
  }

  const liveQaOpen = !!p.liveQaUrl && !p.cancelled && phase === "ended" && (!!p.preview || tick < end + LIVE_QA_MINS * 60000)
  const liveQaBox = p.liveQaUrl && (
    <div className="rounded-2xl border-2 border-red-500 bg-red-50 p-4 text-center sm:p-5">
      <p className="text-base font-bold text-slate-900 sm:text-lg"><span className="mr-1 inline-block h-2.5 w-2.5 animate-pulse rounded-full bg-red-600 align-middle" /> Catherine está en vivo respondiendo preguntas</p>
      <p className="mt-1 text-sm text-slate-700">Entra con cámara o solo escuchando. Trae tus dudas sobre la presentación.</p>
      <a href={p.liveQaUrl} target="_blank" rel="noopener noreferrer"
        className="mt-3 inline-block rounded-full bg-red-600 px-6 py-3 text-sm font-bold text-white hover:bg-red-700">
        Entrar a las preguntas en vivo →
      </a>
    </div>
  )

  // ── Layout ──────────────────────────────────────────────────────────────
  const ctaBox = (
    <div className="rounded-2xl border-2 border-sky-600 bg-sky-50 p-4 text-center sm:p-5">
      <p className="text-base font-bold text-slate-900 sm:text-lg">{p.firstName ? `${p.firstName}, ¿vemos tu caso?` : "¿Vemos tu caso?"}</p>
      <p className="mt-1 text-sm text-slate-700">20 minutos con Catherine, por teléfono o Zoom. Sin compromiso.</p>
      <a href={p.bookUrl} target="_blank" rel="noopener"
        className="mt-3 inline-block rounded-full bg-sky-700 px-6 py-3 text-sm font-bold text-white hover:bg-sky-800">
        Agenda tu cita de 20 minutos con Catherine →
      </a>
    </div>
  )

  return (
    <main className="min-h-screen bg-slate-900 text-white">
      <div className="mx-auto max-w-6xl px-4 py-5 sm:py-8">
        <header className="mb-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-sky-300">💬 Chat en vivo con Catherine y Sofía</p>
          {p.preview && <p className="mt-2 inline-block rounded-full bg-amber-400 px-3 py-1 text-xs font-bold text-slate-900">Vista previa: así la ven los asistentes. El chat se contesta desde el CRM.</p>}
          <h1 className="mt-1 text-xl font-bold sm:text-2xl">{p.title}</h1>
          <p className="text-sm text-slate-400 first-letter:uppercase">{p.when} · hora de Miami</p>
        </header>

        <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
          <section className="space-y-4">
            <div className="relative overflow-hidden rounded-2xl bg-black pt-[56.25%]">
              <div className="absolute inset-0 flex items-center justify-center">
                {(phase === "early" || phase === "waiting") && (
                  <>
                    {p.cover && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={p.cover} alt={`Proyecto de la presentación: ${p.title}`} className="absolute inset-0 h-full w-full motion-safe:animate-roomzoom object-cover" />
                    )}
                    <div className="absolute inset-0 bg-gradient-to-b from-black/70 via-black/55 to-black/80" />
                    <div className="relative px-6 text-center">
                      <p className="text-[11px] font-bold uppercase tracking-[0.25em] text-white/80 sm:text-xs">Catherine Gomez · Realtor · Miami</p>
                      <p className="mt-2 text-sm text-white/80 sm:text-base">{phase === "early" ? "La sala abre 30 minutos antes. Empieza en" : "La presentación empieza en"}</p>
                      <p className="mt-1 text-4xl font-bold tabular-nums sm:text-6xl">{countdown(start - tick)}</p>
                      {phase === "waiting" && <p className="mt-2 hidden text-sm text-white/85 sm:block">Mientras tanto, escribe en el chat de dónde nos ves 👋</p>}
                      {musicSrc && <audio ref={musicRef} src={musicSrc} loop preload="auto" />}
                      <button onClick={toggleMusic} disabled={!musicSrc} className="mt-3 disabled:opacity-50 rounded-full bg-white/15 px-4 py-2 text-xs font-bold backdrop-blur hover:bg-white/25 sm:text-sm">
                        {musicOn ? "🔇 Quitar música" : "🔊 Música de espera"}
                      </button>
                    </div>
                  </>
                )}
                {phase === "playing" && !joined && (
                  <button onClick={enter} className="rounded-full bg-sky-600 px-8 py-4 text-lg font-bold hover:bg-sky-500">
                    ▶ Entrar a la presentación
                  </button>
                )}
                {phase === "ended" && (
                  <div className="px-6 text-center">
                    <p className="text-lg font-semibold">{p.cancelled ? "Esta sesión fue cancelada." : "La presentación terminó. ¡Gracias por acompañarnos!"}</p>
                    {liveQaOpen && (
                      <a href={p.liveQaUrl!} target="_blank" rel="noopener noreferrer" className="mt-3 inline-block rounded-full bg-red-600 px-6 py-3 text-sm font-bold text-white hover:bg-red-500">
                        🔴 Entrar con Catherine en vivo
                      </a>
                    )}
                    {!p.cancelled && <a href={p.replayUrl} className="mt-2 block text-sm text-sky-300 underline">Ver la grabación</a>}
                  </div>
                )}
              </div>
              {joined && phase === "playing" && p.video.kind === "youtube" && (
                <div className="absolute inset-0"><div ref={mountRef} className="h-full w-full" /></div>
              )}
              {joined && phase === "playing" && p.video.kind === "video" && (
                // eslint-disable-next-line jsx-a11y/media-has-caption
                <video ref={videoRef} src={p.video.src} playsInline controls controlsList="nodownload noplaybackrate" className="absolute inset-0 h-full w-full bg-black" />
              )}
              {joined && phase === "playing" && p.video.kind === "vimeo" && (
                <iframe
                  src={`https://player.vimeo.com/video/${p.video.id}?autoplay=1&controls=0#t=${position}s`}
                  className="absolute inset-0 h-full w-full" allow="autoplay; fullscreen; picture-in-picture" title={p.title}
                />
              )}
            </div>
            {p.preview && (
              <div className="flex flex-wrap items-center gap-2 rounded-xl bg-amber-400/15 px-3 py-2">
                <span className="text-xs font-semibold text-amber-200">Vista previa:</span>
                <button onClick={simulateWait} className="rounded-full bg-amber-400 px-4 py-2 text-xs font-bold text-slate-900">Probar la espera</button>
                <button onClick={() => simulateAt(0)} className="rounded-full bg-amber-400 px-4 py-2 text-xs font-bold text-slate-900">Probar desde el inicio</button>
                <button onClick={() => simulateAt(p.ctaAtSecs - 10)} className="rounded-full bg-amber-400 px-4 py-2 text-xs font-bold text-slate-900">Probar en el botón de cita (min {Math.floor(p.ctaAtSecs / 60)})</button>
              </div>
            )}
            {phase === "playing" && joined && (
              <p className="text-xs text-slate-400">Si se corta, recarga la página: vuelves al mismo punto que todos.{p.liveQaUrl ? " Al terminar el video, Catherine responde preguntas en vivo: quédate en esta página." : ""}</p>
            )}
            {(phase === "early" || phase === "waiting") && !!p.learn?.length && (
              <div className="rounded-2xl bg-white/5 p-4 ring-1 ring-white/10 sm:p-5">
                <p className="text-sm font-bold uppercase tracking-wide text-sky-300">En esta presentación vas a ver</p>
                <ul className="mt-2 space-y-1.5 text-sm text-slate-200">
                  {p.learn.map(t => <li key={t} className="flex gap-2"><span className="text-emerald-400">✓</span><span>{t}</span></li>)}
                </ul>
                <p className="mt-3 text-xs text-slate-400">Duración: unos {p.durationMins} minutos. Escribe tus preguntas en el chat{p.liveQaUrl ? "; al final Catherine responde preguntas en vivo por Zoom" : ""}.</p>
              </div>
            )}
            {liveQaOpen && liveQaBox}
            {showCta && ctaBox}
          </section>

          <aside className="flex h-[60vh] flex-col rounded-2xl bg-white text-slate-900 lg:h-[520px]">
            <div className="border-b border-slate-200 px-4 py-3">
              <p className="text-sm font-bold">💬 Chat en vivo</p>
              <p className="text-xs text-slate-500">Tus preguntas solo las ven Catherine y Sofía.</p>
            </div>
            <div ref={listRef} className="flex-1 space-y-2 overflow-y-auto px-4 py-3">
              {!msgs.length && (
                <p className="text-sm text-slate-500">{chatOpen ? "Pregunta lo que quieras sobre la presentación. Sofía te responde enseguida y Catherine entra cuando haga falta." : "El chat abre 30 minutos antes de empezar."}</p>
              )}
              {msgs.map(m => (
                <div key={m.id} className={m.author === "guest" ? "flex justify-end" : "flex justify-start"}>
                  <div className={`max-w-[85%] rounded-2xl px-3 py-2 text-sm ${
                    m.author === "guest" ? "bg-sky-600 text-white"
                    : m.author === "catherine" ? "bg-amber-100 text-slate-900"
                    : "bg-slate-100 text-slate-900"}`}>
                    {m.author !== "guest" && (
                      <p className="mb-0.5 text-[11px] font-bold">{m.author === "catherine" ? (m.toAll ? "Catherine · para todos" : "Catherine") : "Sofía · asistente de Catherine"}</p>
                    )}
                    <p className="whitespace-pre-wrap break-words">{m.author === "catherine" ? <Linkified text={m.text} /> : m.text}</p>
                  </div>
                </div>
              ))}
            </div>
            <form onSubmit={send} className="border-t border-slate-200 p-3">
              {chatErr && <p className="mb-2 text-xs text-red-600">{chatErr}</p>}
              <div className="flex gap-2">
                <input
                  value={text} onChange={e => setText(e.target.value)} maxLength={600} disabled={!chatOpen}
                  placeholder={chatOpen ? "Escribe tu pregunta…" : "Chat cerrado"}
                  aria-label="Escribe tu pregunta"
                  className="min-w-0 flex-1 rounded-full border border-slate-300 px-4 py-2 text-sm outline-none focus:border-sky-500 disabled:bg-slate-100"
                />
                <button disabled={!chatOpen || sending || !text.trim()} className="rounded-full bg-sky-700 px-4 py-2 text-sm font-bold text-white disabled:opacity-40">
                  Enviar
                </button>
              </div>
            </form>
          </aside>
        </div>
      </div>
    </main>
  )
}
