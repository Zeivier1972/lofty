"use client"

import { useEffect, useState } from "react"
import { X, Loader2 } from "lucide-react"

/**
 * "Publicar en TikTok" — what TikTok's Direct Post guidelines ask for before
 * each post: the account that will post, a preview, an editable caption,
 * privacy chosen by the person (no default), interaction settings (off by
 * default), commercial content disclosure, and the Music Usage Confirmation.
 */

type Post = { id: string; content: string; mediaUrl?: string | null; status: string; errorMessage?: string | null }

type Creator = {
  avatarUrl: string | null
  username: string
  nickname: string
  privacyOptions: string[]
  commentDisabled: boolean
  duetDisabled: boolean
  stitchDisabled: boolean
}

const PRIVACY_LABELS: Record<string, string> = {
  PUBLIC_TO_EVERYONE: "Todos (público)",
  MUTUAL_FOLLOW_FRIENDS: "Amigos (seguidores mutuos)",
  FOLLOWER_OF_CREATOR: "Mis seguidores",
  SELF_ONLY: "Solo yo",
}

const isVideo = (url: string) => /\.(mp4|mov|webm)(\?|$)/i.test(url) || /\/video\/upload\//.test(url)

export default function TikTokPublishDialog({ post, onClose, onDone }: { post: Post; onClose: () => void; onDone: (p: any) => void }) {
  const [creator, setCreator] = useState<Creator | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [title, setTitle] = useState(post.content)
  const [privacy, setPrivacy] = useState("")
  const [allowComment, setAllowComment] = useState(false)
  const [allowDuet, setAllowDuet] = useState(false)
  const [allowStitch, setAllowStitch] = useState(false)
  const [disclose, setDisclose] = useState(false)
  const [yourBrand, setYourBrand] = useState(false)
  const [branded, setBranded] = useState(false)
  const [consent, setConsent] = useState(false)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    fetch("/api/social/tiktok/creator-info")
      .then(async r => { const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.error || "No se pudo leer la cuenta de TikTok"); return d })
      .then(setCreator)
      .catch(e => setLoadError(e.message))
  }, [])

  const media = post.mediaUrl || ""
  const video = isVideo(media)
  // Branded content can't be private (TikTok rule), so "Solo yo" is unavailable then.
  const privacyOptions = (creator?.privacyOptions || []).filter(o => !(branded && o === "SELF_ONLY"))
  useEffect(() => { if (branded && privacy === "SELF_ONLY") setPrivacy("") }, [branded, privacy])

  const discloseIncomplete = disclose && !yourBrand && !branded
  const canPublish = !!creator && !!privacy && consent && !!media && !discloseIncomplete && !sending && title.trim().length > 0

  const consentText = branded
    ? "Al publicar, aceptas la Política de contenido de marca y la Confirmación de uso de música de TikTok."
    : "Al publicar, aceptas la Confirmación de uso de música de TikTok."

  async function publish() {
    setSending(true); setError(null)
    try {
      const res = await fetch("/api/social/tiktok/publish", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          postId: post.id, title, privacyLevel: privacy,
          allowComment, allowDuet: video && allowDuet, allowStitch: video && allowStitch,
          brandOrganic: disclose && yourBrand, brandedContent: disclose && branded, consent,
        }),
      })
      const d = await res.json().catch(() => ({}))
      if (d?.id) {
        onDone(d)
        if (d.status === "PUBLISHED") onClose()
        else setError(d.errorMessage || "TikTok no pudo publicarlo")
      } else setError(d?.error || "No se pudo publicar")
    } finally { setSending(false) }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="tt-title">
      <div className="bg-white rounded-2xl w-full max-w-lg max-h-[92vh] overflow-y-auto shadow-xl">
        <div className="flex items-center justify-between px-5 py-4 border-b">
          <h2 id="tt-title" className="text-lg font-semibold text-gray-900">Publicar en TikTok</h2>
          <button onClick={onClose} aria-label="Cerrar" className="p-1 text-gray-400 hover:text-gray-700"><X className="w-5 h-5" /></button>
        </div>

        <div className="p-5 space-y-5">
          {!creator && !loadError && <p className="flex items-center gap-2 text-sm text-gray-500"><Loader2 className="w-4 h-4 animate-spin" /> Leyendo tu cuenta de TikTok…</p>}
          {loadError && <p className="text-sm text-red-600 bg-red-50 rounded-lg px-3 py-2">{loadError}</p>}

          {creator && (
            <div className="flex items-center gap-3 bg-gray-50 rounded-xl p-3">
              {creator.avatarUrl
                ? <img src={creator.avatarUrl} alt={`Foto de perfil de ${creator.nickname}`} className="w-10 h-10 rounded-full object-cover" />
                : <div className="w-10 h-10 rounded-full bg-black text-white flex items-center justify-center text-sm font-bold">TT</div>}
              <div className="text-sm">
                <p className="text-gray-500">Se publicará en la cuenta</p>
                <p className="font-semibold text-gray-900">{creator.nickname}{creator.username && <span className="font-normal text-gray-500"> @{creator.username}</span>}</p>
              </div>
            </div>
          )}

          <div>
            <p className="text-sm font-medium text-gray-700 mb-2">Vista previa</p>
            {!media && <p className="text-sm text-red-600">Esta publicación no tiene foto ni video; TikTok los necesita.</p>}
            {media && video && <video src={media} controls className="w-full max-h-80 rounded-xl bg-black" />}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {media && !video && <img src={media} alt="Foto que se publicará en TikTok" className="w-full max-h-80 object-contain rounded-xl bg-gray-100" />}
          </div>

          <div>
            <label htmlFor="tt-caption" className="text-sm font-medium text-gray-700">Texto</label>
            <textarea id="tt-caption" value={title} onChange={e => setTitle(e.target.value)} rows={4}
              maxLength={video ? 2200 : 4000}
              className="mt-1 w-full border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-lofty-500" />
          </div>

          <div>
            <label htmlFor="tt-privacy" className="text-sm font-medium text-gray-700">¿Quién puede verlo? <span className="text-red-500">*</span></label>
            <select id="tt-privacy" value={privacy} onChange={e => setPrivacy(e.target.value)} disabled={!creator}
              className="mt-1 w-full border rounded-lg px-3 py-2 text-sm bg-white">
              <option value="">Elige una opción</option>
              {privacyOptions.map(o => <option key={o} value={o}>{PRIVACY_LABELS[o] || o}</option>)}
            </select>
            {branded && <p className="text-xs text-gray-500 mt-1">El contenido de marca no puede ser privado.</p>}
          </div>

          <fieldset>
            <legend className="text-sm font-medium text-gray-700 mb-2">Permitir a otros</legend>
            <div className="flex flex-wrap gap-4 text-sm">
              <label className={`flex items-center gap-2 ${creator?.commentDisabled ? "text-gray-400" : ""}`}>
                <input type="checkbox" checked={allowComment} disabled={!creator || creator.commentDisabled} onChange={e => setAllowComment(e.target.checked)} /> Comentarios
              </label>
              {video && <>
                <label className={`flex items-center gap-2 ${creator?.duetDisabled ? "text-gray-400" : ""}`}>
                  <input type="checkbox" checked={allowDuet} disabled={!creator || creator.duetDisabled} onChange={e => setAllowDuet(e.target.checked)} /> Dúo
                </label>
                <label className={`flex items-center gap-2 ${creator?.stitchDisabled ? "text-gray-400" : ""}`}>
                  <input type="checkbox" checked={allowStitch} disabled={!creator || creator.stitchDisabled} onChange={e => setAllowStitch(e.target.checked)} /> Stitch
                </label>
              </>}
            </div>
          </fieldset>

          <div className="border rounded-xl p-3 space-y-2">
            <label className="flex items-center justify-between text-sm font-medium text-gray-700">
              Divulgar contenido comercial
              <input type="checkbox" checked={disclose} onChange={e => { setDisclose(e.target.checked); if (!e.target.checked) { setYourBrand(false); setBranded(false) } }} />
            </label>
            <p className="text-xs text-gray-500">Actívalo si esta publicación promociona tu negocio o a un tercero.</p>
            {disclose && (
              <div className="space-y-2 pt-1 text-sm">
                <label className="flex items-start gap-2">
                  <input type="checkbox" className="mt-0.5" checked={yourBrand} onChange={e => setYourBrand(e.target.checked)} />
                  <span><b>Tu marca</b> — promocionas tu propio negocio. Se etiquetará como "Contenido promocional".</span>
                </label>
                <label className="flex items-start gap-2">
                  <input type="checkbox" className="mt-0.5" checked={branded} onChange={e => setBranded(e.target.checked)} />
                  <span><b>Contenido de marca</b> — colaboración pagada con un tercero. Se etiquetará como "Colaboración pagada".</span>
                </label>
                {discloseIncomplete && <p className="text-xs text-amber-700">Elige al menos una opción para indicar qué estás promocionando.</p>}
              </div>
            )}
          </div>

          <label className="flex items-start gap-2 text-sm text-gray-700">
            <input type="checkbox" className="mt-0.5" checked={consent} onChange={e => setConsent(e.target.checked)} />
            <span>
              {consentText}{" "}
              <a href="https://www.tiktok.com/legal/page/global/music-usage-confirmation/en" target="_blank" rel="noopener noreferrer" className="text-lofty-600 underline">Leer</a>
            </span>
          </label>

          <p className="text-xs text-gray-500">Después de publicar, TikTok puede tardar unos minutos en procesar la publicación y mostrarla en tu perfil.</p>

          {error && <p className="text-sm text-red-600 bg-red-50 rounded-lg px-3 py-2">{error}</p>}
        </div>

        <div className="flex justify-end gap-2 px-5 py-4 border-t">
          <button onClick={onClose} className="px-4 py-2 text-sm rounded-lg border text-gray-700 hover:bg-gray-50">Cancelar</button>
          <button onClick={publish} disabled={!canPublish}
            className="px-4 py-2 text-sm rounded-lg bg-black text-white font-medium disabled:opacity-40 flex items-center gap-2">
            {sending && <Loader2 className="w-4 h-4 animate-spin" />} Publicar en TikTok
          </button>
        </div>
      </div>
    </div>
  )
}
