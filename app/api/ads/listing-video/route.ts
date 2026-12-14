export const dynamic = "force-dynamic"
export const maxDuration = 120

import { NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { getRenderStatus } from "@/lib/faceless-video"
import { checkUrl, listingVideoConfigured, readListing, startListingVideo, writeListingScript, type ListingInfo } from "@/lib/listing-link-video"

/**
 * Video from a listing link, in three steps so Catherine can check each one:
 *   { action: "read", url }                          → page title, price, details, photos
 *   { action: "script", info, extra, language, style } → editable narration
 *   { action: "render", images, script, language, label, format } → "ff_<id>"
 *     format "horizontal" = 1920×1080 TV spot (Vibe); default vertical 9:16.
 * GET ?id=ff_<id> → render status / video URL.
 */
export async function POST(req: Request) {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const body = await req.json().catch(() => ({}))
  const language = body.language === "en" ? "en" : "es"
  try {
    if (body.action === "read") {
      return NextResponse.json(await readListing(String(body.url || "")))
    }

    if (body.action === "script") {
      const i = body.info || {}
      const info: ListingInfo = {
        url: i.url ? checkUrl(String(i.url)).toString() : "https://www.catherinegomezrealtor.com",
        title: String(i.title || "").slice(0, 200),
        description: String(i.description || "").slice(0, 1200),
        price: String(i.price || "").slice(0, 60),
        details: String(i.details || "").slice(0, 600),
        images: [],
        own: /(^|\.)catherinegomezrealtor\.com$/i.test(i.url ? new URL(String(i.url)).hostname : ""),
      }
      const extra = String(body.extra || "").slice(0, 1500)
      if (!info.title && !info.description && extra.length < 20) {
        return NextResponse.json({ error: "Faltan datos de la propiedad: escribe precio, ubicación y lo más importante." }, { status: 400 })
      }
      const script = await writeListingScript(info, { extra, language, style: body.style === "tour" ? "tour" : "ad" })
      return NextResponse.json({ script })
    }

    if (body.action === "render") {
      const missing = listingVideoConfigured()
      if (missing.length) return NextResponse.json({ error: `Falta configurar: ${missing.join(", ")}` }, { status: 500 })
      const s = body.script || {}
      const script = {
        hook: String(s.hook || "").slice(0, 80), voice: String(s.voice || "").slice(0, 1400),
        cta: String(s.cta || "").slice(0, 60), title: String(s.title || "").slice(0, 80), caption: String(s.caption || "").slice(0, 1200),
      }
      if (script.voice.split(/\s+/).length < 15) return NextResponse.json({ error: "La narración es muy corta." }, { status: 400 })
      const images: string[] = (Array.isArray(body.images) ? body.images : []).map(String)
        .filter((x: string) => { try { checkUrl(x); return true } catch { return false } })
      const renderId = await startListingVideo({ images, script, language, label: String(body.label || ""), place: String(body.place || ""),
        format: body.format === "horizontal" ? "horizontal" : "vertical" })
      return NextResponse.json({ renderId })
    }

    return NextResponse.json({ error: "Acción no válida" }, { status: 400 })
  } catch (e: any) {
    console.error("[ads/listing-video]", e)
    return NextResponse.json({ error: e?.message || "Error" }, { status: 400 })
  }
}

export async function GET(req: Request) {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const id = new URL(req.url).searchParams.get("id") || ""
  if (!/^ff_[a-z0-9]+$/i.test(id)) return NextResponse.json({ error: "id" }, { status: 400 })
  return NextResponse.json(await getRenderStatus(id))
}
