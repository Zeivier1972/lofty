import { refreshTikTokToken } from "@/lib/tiktok-token"

/**
 * TikTok Direct Post, done the way TikTok's Content Sharing Guidelines ask:
 * the person sees which account will post (creator_info), chooses the privacy
 * level from the options TikTok returns (no default), chooses the interaction
 * settings, discloses commercial content, agrees to the Music Usage
 * Confirmation, and only then clicks Publish. The autopilot never posts to
 * TikTok on its own; its TikTok posts wait for that click (status
 * TIKTOK_REVIEW).
 *
 * The media is pulled by TikTok from our own verified URL prefix
 * (https://www.catherinegomezrealtor.com/), see tiktokMediaUrl.
 */

const API = process.env.TIKTOK_API_BASE || "https://open.tiktokapis.com/v2"

export type CreatorInfo = {
  avatarUrl: string | null
  username: string
  nickname: string
  privacyOptions: string[]
  commentDisabled: boolean
  duetDisabled: boolean
  stitchDisabled: boolean
  maxVideoSeconds: number | null
}

export type TikTokPublishInput = {
  mediaUrl: string
  title: string
  privacyLevel: string
  allowComment: boolean
  allowDuet: boolean
  allowStitch: boolean
  /** "Your brand": promoting Catherine's own business. */
  brandOrganic: boolean
  /** "Branded content": paid partnership with a third party. */
  brandedContent: boolean
}

async function call(path: string, accessToken: string, body: unknown) {
  const res = await fetch(`${API}${path}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json; charset=UTF-8" },
    body: JSON.stringify(body ?? {}),
  })
  const raw = await res.text()
  let data: any = {}
  try { data = JSON.parse(raw) } catch {
    throw new Error(`TikTok respondió HTTP ${res.status} sin JSON: ${raw.slice(0, 200)}`)
  }
  if (!res.ok || (data.error?.code && data.error.code !== "ok")) {
    throw new Error(`TikTok (${data.error?.code || `HTTP ${res.status}`}): ${data.error?.message || "solicitud rechazada"}`)
  }
  return data.data ?? {}
}

/** Fresh access token: they last 24 h, so renew from the refresh token first. */
export async function tiktokAccessToken(fallback?: string | null): Promise<string> {
  const fresh = await refreshTikTokToken().catch(() => null)
  const token = fresh?.accessToken || fallback
  if (!token) throw new Error("TikTok no está conectado — conéctalo en la pestaña Cuentas.")
  return token
}

export async function getCreatorInfo(accessToken: string): Promise<CreatorInfo> {
  const d = await call("/post/publish/creator_info/query/", accessToken, {})
  return {
    avatarUrl: d.creator_avatar_url || null,
    username: d.creator_username || "",
    nickname: d.creator_nickname || d.creator_username || "",
    privacyOptions: Array.isArray(d.privacy_level_options) ? d.privacy_level_options : [],
    commentDisabled: !!d.comment_disabled,
    duetDisabled: !!d.duet_disabled,
    stitchDisabled: !!d.stitch_disabled,
    maxVideoSeconds: typeof d.max_video_post_duration_sec === "number" ? d.max_video_post_duration_sec : null,
  }
}

export function isVideoUrl(url: string): boolean {
  return /\.(mp4|mov|webm)(\?|$)/i.test(url) || /\/video\/upload\//.test(url)
}

/**
 * The URL TikTok is told to pull. TikTok only pulls from a URL prefix verified
 * in its developer portal, so Cloudinary media goes through our own domain
 * (app/media/[...path]); images are converted to JPEG, which TikTok accepts
 * (it refuses PNG). Our own hosts are normalized to the www domain.
 */
export function tiktokMediaUrl(url: string): string {
  const site = (process.env.TIKTOK_MEDIA_BASE || "https://www.catherinegomezrealtor.com").replace(/\/$/, "")
  let u: URL
  try { u = new URL(url) } catch { return url }
  if (u.hostname === "res.cloudinary.com") {
    let path = u.pathname.replace(/^\//, "")
    path = path.replace(/\/image\/upload\//, "/image/upload/f_jpg/")
    return `${site}/media/${path}`
  }
  if (u.hostname === "lofty-production.up.railway.app" || /(^|\.)catherinegomezrealtor\.com$/.test(u.hostname)) {
    return `${site}${u.pathname}${u.search}`
  }
  return url
}

/** Problems with the choices, in Spanish, before anything is sent to TikTok. */
export function checkTikTokChoices(input: TikTokPublishInput, info: CreatorInfo, consent: boolean): string[] {
  const p: string[] = []
  if (!input.privacyLevel) p.push("Elige quién puede ver la publicación.")
  else if (!info.privacyOptions.includes(input.privacyLevel)) p.push("Esa opción de privacidad no está disponible para esta cuenta.")
  if (input.brandedContent && input.privacyLevel === "SELF_ONLY") p.push("El contenido de marca no puede ser privado (Solo yo).")
  if (!consent) p.push("Debes aceptar la Confirmación de uso de música de TikTok.")
  if (!input.mediaUrl) p.push("TikTok necesita una foto o un video.")
  return p
}

/** Sends the post; returns TikTok's publish_id. */
export async function publishToTikTokDirect(accessToken: string, input: TikTokPublishInput): Promise<string> {
  const media = tiktokMediaUrl(input.mediaUrl)
  const title = input.title.trim()
  const commercial = { brand_organic_toggle: input.brandOrganic, brand_content_toggle: input.brandedContent }

  if (isVideoUrl(input.mediaUrl)) {
    const d = await call("/post/publish/video/init/", accessToken, {
      post_info: {
        title: title.slice(0, 2200),
        privacy_level: input.privacyLevel,
        disable_comment: !input.allowComment,
        disable_duet: !input.allowDuet,
        disable_stitch: !input.allowStitch,
        ...commercial,
      },
      source_info: { source: "PULL_FROM_URL", video_url: media },
    })
    if (!d.publish_id) throw new Error("TikTok no devolvió publish_id")
    return d.publish_id
  }

  const d = await call("/post/publish/content/init/", accessToken, {
    media_type: "PHOTO",
    post_mode: "DIRECT_POST",
    post_info: {
      title: title.slice(0, 90),
      description: title.slice(0, 4000),
      privacy_level: input.privacyLevel,
      disable_comment: !input.allowComment,
      auto_add_music: true,
      ...commercial,
    },
    source_info: { source: "PULL_FROM_URL", photo_cover_index: 0, photo_images: [media] },
  })
  if (!d.publish_id) throw new Error("TikTok no devolvió publish_id")
  return d.publish_id
}

/** PROCESSING_UPLOAD | PROCESSING_DOWNLOAD | SEND_TO_USER_INBOX | PUBLISH_COMPLETE | FAILED */
export async function getPublishStatus(accessToken: string, publishId: string): Promise<{ status: string; reason?: string }> {
  const d = await call("/post/publish/status/fetch/", accessToken, { publish_id: publishId })
  return { status: d.status || "UNKNOWN", reason: d.fail_reason || undefined }
}
