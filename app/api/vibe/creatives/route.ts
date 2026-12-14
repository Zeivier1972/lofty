export const dynamic = "force-dynamic"
export const maxDuration = 300

import { NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { VibeError, getCreativeUploadUrl, listCreatives, registerVideoCreative, uploadVideoToVibe } from "@/lib/vibe"

const MAX_VIDEO = 300 * 1024 * 1024
const err = (e: any) =>
  NextResponse.json({ error: e?.message || "Error de Vibe" }, { status: e instanceof VibeError && e.status >= 400 && e.status < 600 ? e.status : 500 })

/** GET ?advertiserId= → the advertiser's videos in Vibe, with approval status. */
export async function GET(req: Request) {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const advertiserId = new URL(req.url).searchParams.get("advertiserId") || ""
  try {
    const creatives = await listCreatives(advertiserId)
    return NextResponse.json({ creatives: creatives.filter(c => c.type === "VIDEO") })
  } catch (e: any) { return err(e) }
}

/**
 * POST multipart {advertiserId, name, file} → upload the MP4 to Vibe and
 * register it. Returns {creative} or, while Vibe transcodes, {processing, uploadId}
 * (the page then polls /api/vibe/creatives/register).
 */
export async function POST(req: Request) {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const form = await req.formData().catch(() => null)
  const file = form?.get("file")
  const advertiserId = String(form?.get("advertiserId") || "")
  const name = String(form?.get("name") || "").trim() || "Video CRM"
  if (!file || typeof file === "string") return NextResponse.json({ error: "Falta el video" }, { status: 400 })
  if (file.type && file.type !== "video/mp4") return NextResponse.json({ error: "Vibe solo acepta videos MP4." }, { status: 400 })
  if (file.size < 100 * 1024 || file.size > MAX_VIDEO) return NextResponse.json({ error: "El video debe pesar entre 100 KB y 300 MB." }, { status: 400 })

  try {
    const target = await getCreativeUploadUrl(advertiserId)
    await uploadVideoToVibe(target, file, "video.mp4")
    console.log(`[vibe] video uploaded upload_id=${target.upload_id} by ${session.user?.email}`)
    const r = await registerVideoCreative(advertiserId, name, target.upload_id)
    return NextResponse.json(r.processing ? { processing: true, uploadId: target.upload_id } : { creative: r.creative })
  } catch (e: any) {
    console.error("[vibe] video upload failed", e?.message)
    return err(e)
  }
}
