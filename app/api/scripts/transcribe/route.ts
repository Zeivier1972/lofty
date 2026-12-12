export const dynamic = "force-dynamic"
export const maxDuration = 300

import { NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { scriptsConfigured, transcribeMedia } from "@/lib/viral-scripts"

const MAX_BYTES = 200 * 1024 * 1024

/** multipart "file" (video or audio) → { text, language, seconds } */
export async function POST(req: Request) {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  if (!scriptsConfigured().transcribe) {
    return NextResponse.json({ error: "La transcripción no está disponible (falta OPENAI_API_KEY o ffmpeg)." }, { status: 503 })
  }
  const len = Number(req.headers.get("content-length") || 0)
  if (len > MAX_BYTES) return NextResponse.json({ error: "El archivo pesa más de 200 MB." }, { status: 413 })
  try {
    const form = await req.formData()
    const file = form.get("file")
    if (!file || typeof file === "string") return NextResponse.json({ error: "Sube un archivo de video o audio." }, { status: 400 })
    if (file.size > MAX_BYTES) return NextResponse.json({ error: "El archivo pesa más de 200 MB." }, { status: 413 })
    if (file.type && !/^(video|audio)\//.test(file.type)) {
      return NextResponse.json({ error: "Ese archivo no es un video ni un audio." }, { status: 400 })
    }
    const buf = Buffer.from(await file.arrayBuffer())
    return NextResponse.json(await transcribeMedia(buf, file.name || "file"))
  } catch (e: any) {
    console.error("[scripts/transcribe]", e?.message)
    return NextResponse.json({ error: e?.message || "No se pudo transcribir." }, { status: 500 })
  }
}
