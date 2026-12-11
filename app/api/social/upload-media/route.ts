export const dynamic = "force-dynamic"

import { NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { v2 as cloudinary } from "cloudinary"

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
})

const MAX_IMAGE = 20 * 1024 * 1024
const MAX_VIDEO = 100 * 1024 * 1024

/**
 * Upload a photo or video from the Social hub's post box to Cloudinary and
 * return its permanent URL, which fills the post's Media URL.
 */
export async function POST(req: Request) {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const form = await req.formData().catch(() => null)
  const file = form?.get("file")
  if (!file || typeof file === "string") return NextResponse.json({ error: "Falta el archivo" }, { status: 400 })

  const isImage = file.type.startsWith("image/")
  const isVideo = file.type.startsWith("video/")
  if (!isImage && !isVideo) return NextResponse.json({ error: "Solo fotos o videos" }, { status: 400 })
  if (file.size > (isImage ? MAX_IMAGE : MAX_VIDEO)) {
    return NextResponse.json({ error: isImage ? "La foto pasa de 20 MB" : "El video pasa de 100 MB" }, { status: 400 })
  }

  try {
    const buf = Buffer.from(await file.arrayBuffer())
    const url = await new Promise<string>((resolve, reject) => {
      cloudinary.uploader
        .upload_stream({ folder: "lofty-crm/social", resource_type: isImage ? "image" : "video" }, (err, res) => {
          if (err || !res?.secure_url) reject(err || new Error("Cloudinary no devolvió URL"))
          else resolve(res.secure_url)
        })
        .end(buf)
    })
    return NextResponse.json({ url, kind: isImage ? "image" : "video" })
  } catch (e: any) {
    console.error("[social upload-media]", e)
    return NextResponse.json({ error: e?.message || "No se pudo subir" }, { status: 500 })
  }
}
