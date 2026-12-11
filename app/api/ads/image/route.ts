export const dynamic = "force-dynamic"
export const maxDuration = 120

import { NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import OpenAI from "openai"
import { v2 as cloudinary } from "cloudinary"

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
})

/** One ad image from a variation's image idea: square (feed) or vertical (Stories/Reels). */
export async function POST(req: Request) {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const { idea, format } = await req.json().catch(() => ({}))
  if (!idea || String(idea).trim().length < 5) return NextResponse.json({ error: "Falta la idea de imagen" }, { status: 400 })
  if (!process.env.OPENAI_API_KEY) return NextResponse.json({ error: "Falta OPENAI_API_KEY" }, { status: 500 })
  const size = format === "vertical" ? "1024x1536" : "1024x1024"
  const prompt = `${String(idea).slice(0, 800)}. Real estate advertising photo for Facebook/Instagram, Miami/Florida, photorealistic, bright natural light, aspirational but realistic. No text, letters, logos or watermarks in the image. Do not show recognizable real people.`
  try {
    const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY })
    const r = await client.images.generate({ model: "gpt-image-1", prompt, n: 1, size })
    const b64 = (r.data as any[])?.[0]?.b64_json
    if (!b64) throw new Error("La IA no devolvió imagen")
    const up = await cloudinary.uploader.upload(`data:image/png;base64,${b64}`, { folder: "lofty-crm/ads", resource_type: "image" })
    return NextResponse.json({ url: up.secure_url })
  } catch (e: any) {
    console.error("[ads/image]", e)
    return NextResponse.json({ error: e?.message || "Error generando imagen" }, { status: 500 })
  }
}
