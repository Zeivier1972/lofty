"use client"

/**
 * Social → Comentarios: every comment on Instagram, Facebook (posts and ads)
 * and YouTube, what Sofía answered in public and by private message, and a
 * link to open it on the platform. Data: GET /api/social/comments.
 */

import { useCallback, useEffect, useState } from "react"
import Link from "next/link"
import { Facebook, Instagram, Youtube, ExternalLink, Loader2, MessageCircle, Search, Send, User, AlertCircle, RefreshCw } from "lucide-react"
import { cn } from "@/lib/utils"

type Comment = {
  id: string
  platform: "INSTAGRAM" | "FACEBOOK" | "YOUTUBE"
  author: string | null
  text: string
  post: string | null
  link: string | null
  reply: string | null
  dm: string | null
  dmSent: boolean
  note: string | null
  createdAt: string
  contact: { id: string; name: string } | null
}

const PLATFORMS = {
  INSTAGRAM: { label: "Instagram", Icon: Instagram, cls: "bg-pink-50 text-pink-600" },
  FACEBOOK: { label: "Facebook", Icon: Facebook, cls: "bg-blue-50 text-blue-600" },
  YOUTUBE: { label: "YouTube", Icon: Youtube, cls: "bg-red-50 text-red-600" },
} as const

function when(iso: string) {
  const d = new Date(iso)
  const mins = Math.floor((Date.now() - d.getTime()) / 60000)
  if (mins < 1) return "ahora"
  if (mins < 60) return `hace ${mins} min`
  if (mins < 1440) return `hace ${Math.floor(mins / 60)} h`
  return d.toLocaleDateString("es-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })
}

export default function CommentsTab() {
  const [comments, setComments] = useState<Comment[]>([])
  const [stats, setStats] = useState<{ week: number; weekUnanswered: number } | null>(null)
  const [nextBefore, setNextBefore] = useState<string | null>(null)
  const [platform, setPlatform] = useState("")
  const [filter, setFilter] = useState("")
  const [q, setQ] = useState("")
  const [query, setQuery] = useState("")
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")

  const load = useCallback(async (before?: string) => {
    setLoading(true)
    setError("")
    const sp = new URLSearchParams()
    if (platform) sp.set("platform", platform)
    if (filter) sp.set("filter", filter)
    if (query) sp.set("q", query)
    if (before) sp.set("before", before)
    try {
      const res = await fetch(`/api/social/comments?${sp}`)
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const data = await res.json()
      setComments(prev => before ? [...prev, ...data.comments] : data.comments)
      setNextBefore(data.nextBefore)
      setStats(data.stats)
    } catch {
      setError("No se pudieron cargar los comentarios. Intenta de nuevo.")
    } finally {
      setLoading(false)
    }
  }, [platform, filter, query])

  useEffect(() => { load() }, [load])

  return (
    <div className="max-w-4xl mx-auto space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-gray-900">Comentarios</h2>
          <p className="text-sm text-gray-500">
            Todos los comentarios en Instagram, Facebook (publicaciones y anuncios) y YouTube, y lo que Sofía respondió.
          </p>
        </div>
        {stats && (
          <div className="flex gap-2 text-xs">
            <span className="rounded-full bg-gray-100 px-3 py-1 text-gray-700">{stats.week} esta semana</span>
            {stats.weekUnanswered > 0 && (
              <button onClick={() => setFilter("unanswered")} className="rounded-full bg-amber-100 px-3 py-1 font-medium text-amber-800 hover:bg-amber-200">
                {stats.weekUnanswered} sin respuesta
              </button>
            )}
          </div>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        {[["", "Todos"], ["INSTAGRAM", "Instagram"], ["FACEBOOK", "Facebook"], ["YOUTUBE", "YouTube"]].map(([id, label]) => (
          <button key={id} onClick={() => setPlatform(id)}
            className={cn("rounded-lg px-3 py-1.5 text-sm", platform === id ? "bg-lofty-600 text-white" : "bg-white text-gray-600 ring-1 ring-gray-200 hover:bg-gray-50")}>
            {label}
          </button>
        ))}
        <select value={filter} onChange={e => setFilter(e.target.value)} aria-label="Filtrar comentarios"
          className="rounded-lg bg-white px-2 py-1.5 text-sm text-gray-700 ring-1 ring-gray-200">
          <option value="">Todas las respuestas</option>
          <option value="unanswered">Sin respuesta de Sofía</option>
          <option value="dm">Recibieron mensaje privado</option>
        </select>
        <form onSubmit={e => { e.preventDefault(); setQuery(q.trim()) }} className="flex min-w-[200px] flex-1 items-center gap-2 rounded-lg bg-white px-2 ring-1 ring-gray-200">
          <Search className="h-4 w-4 text-gray-400" />
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="Buscar persona, texto o publicación"
            aria-label="Buscar comentarios" className="w-full bg-transparent py-1.5 text-sm outline-none" />
        </form>
        <button onClick={() => load()} aria-label="Actualizar" className="rounded-lg bg-white p-2 text-gray-500 ring-1 ring-gray-200 hover:bg-gray-50">
          <RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} />
        </button>
      </div>

      {error && <p className="flex items-center gap-2 rounded-lg bg-red-50 p-3 text-sm text-red-700"><AlertCircle className="h-4 w-4" />{error}</p>}

      {!loading && !error && comments.length === 0 && (
        <div className="rounded-xl border border-dashed border-gray-300 bg-white p-8 text-center text-sm text-gray-500">
          <MessageCircle className="mx-auto mb-2 h-6 w-6 text-gray-300" />
          {platform || filter || query
            ? "No hay comentarios con estos filtros."
            : "Aún no hay comentarios registrados. Desde hoy, cada comentario nuevo aparece aquí con la respuesta de Sofía."}
        </div>
      )}

      <ul className="space-y-3">
        {comments.map(c => {
          const p = PLATFORMS[c.platform] || PLATFORMS.FACEBOOK
          const answered = !!c.reply || c.dmSent
          return (
            <li key={c.id} className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-gray-100">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium", p.cls)}>
                  <p.Icon className="h-3.5 w-3.5" /> {p.label}
                </span>
                <span className="font-medium text-gray-900">{c.author || "Alguien"}</span>
                {c.contact && (
                  <Link href={`/contacts/${c.contact.id}`} className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700 hover:bg-emerald-100">
                    <User className="h-3 w-3" /> {c.contact.name}
                  </Link>
                )}
                <span className="text-xs text-gray-400">{when(c.createdAt)}</span>
                {!answered && (
                  <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800">Sin respuesta</span>
                )}
                {c.link && (
                  <a href={c.link} target="_blank" rel="noopener noreferrer"
                    className="ml-auto inline-flex items-center gap-1 text-xs font-medium text-lofty-600 hover:underline">
                    Abrir en {p.label} <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>

              {c.post && <p className="mt-1 truncate text-xs text-gray-400">En: {c.post}</p>}
              <p className="mt-2 whitespace-pre-wrap text-sm text-gray-800">“{c.text}”</p>

              {(c.reply || c.dm || c.note) && (
                <div className="mt-3 space-y-2 border-l-2 border-lofty-100 pl-3 text-sm">
                  {c.reply && (
                    <p className="text-gray-700"><span className="font-medium text-gray-900">Sofía respondió: </span>{c.reply}</p>
                  )}
                  {c.dm && (
                    <p className="text-gray-700">
                      <span className="inline-flex items-center gap-1 font-medium text-gray-900"><Send className="h-3 w-3" /> Mensaje privado{c.dmSent ? "" : " (no se pudo enviar)"}: </span>
                      <span className="whitespace-pre-wrap">{c.dm.length > 280 ? `${c.dm.slice(0, 280)}…` : c.dm}</span>
                    </p>
                  )}
                  {c.note && <p className="text-xs text-gray-500">{c.note}</p>}
                </div>
              )}
            </li>
          )
        })}
      </ul>

      {loading && <p className="flex items-center justify-center gap-2 py-4 text-sm text-gray-500"><Loader2 className="h-4 w-4 animate-spin" /> Cargando…</p>}
      {!loading && nextBefore && (
        <div className="text-center">
          <button onClick={() => load(nextBefore)} className="rounded-lg bg-white px-4 py-2 text-sm text-gray-700 ring-1 ring-gray-200 hover:bg-gray-50">Ver más</button>
        </div>
      )}
    </div>
  )
}
