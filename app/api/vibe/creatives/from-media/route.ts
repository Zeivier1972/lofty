export const dynamic = "force-dynamic"
export const maxDuration = 300

import { NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { VibeError, getCreativeUploadUrl, listAdvertisers, registerVideoCreative, uploadVideoToVibe } from "@/lib/vibe"

/**
 * POST {mediaUrl, name} → send a video the CRM rendered (/api/media/<id>.mp4)
 * to Vibe as a creative. Only CRM-made videos are accepted: the file is read
 * from the database by id, never fetched from an arbitrary URL.
 * Returns {creative} or {processing, uploadId, advertiserId}; poll
 * /api/vibe/creatives/register until Vibe finishes processing.
 */
export async function POST(req: Request) {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const b = await req.json().catch(() => ({}))

  let id = ""
  try { id = new URL(String(b.mediaUrl || ""), "http://x").pathname.match(/^\/api\/media\/([a-z0-9]+)(\.mp4)?$/i)?.[1] || "" } catch { /* bad url */ }
  if (!id) return NextResponse.json({ error: "Ese video no es del CRM." }, { status: 400 })
  const media = await prisma.generatedMedia.findUnique({ where: { id } }).catch(() => null)
  if (!media || media.mimeType !== "video/mp4") return NextResponse.json({ error: "No encontré ese video (el CRM guarda los videos 14 días)." }, { status: 404 })
  if (media.data.length < 100 * 1024) return NextResponse.json({ error: "El video es demasiado pequeño para Vibe." }, { status: 400 })

  try {
    const advertisers = await listAdvertisers()
    const advertiserId = advertisers[0]?.id
    if (!advertiserId) return NextResponse.json({ error: "Tu cuenta de Vibe no tiene anunciante todavía. Créalo en Vibe primero." }, { status: 400 })
    const name = String(b.name || "").trim().slice(0, 140) || "Video CRM"
    const target = await getCreativeUploadUrl(advertiserId)
    await uploadVideoToVibe(target, new Blob([new Uint8Array(media.data)], { type: "video/mp4" }), "video.mp4")
    console.log(`[vibe] CRM video ${id} sent upload_id=${target.upload_id} by ${session.user?.email}`)
    const r = await registerVideoCreative(advertiserId, name, target.upload_id)
    return NextResponse.json(r.processing ? { processing: true, uploadId: target.upload_id, advertiserId } : { creative: r.creative })
  } catch (e: any) {
    console.error("[vibe] send CRM video failed", e?.message)
    return NextResponse.json({ error: e?.message || "Error de Vibe" }, { status: e instanceof VibeError && e.status >= 400 && e.status < 600 ? e.status : 500 })
  }
}
