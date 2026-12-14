export const dynamic = "force-dynamic"

import { NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { VibeError, registerVideoCreative } from "@/lib/vibe"

/** POST {advertiserId, name, uploadId} → repeat until Vibe finishes transcoding. */
export async function POST(req: Request) {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const b = await req.json().catch(() => ({}))
  try {
    const r = await registerVideoCreative(String(b.advertiserId || ""), String(b.name || "Video CRM"), String(b.uploadId || ""))
    return NextResponse.json(r.processing ? { processing: true } : { creative: r.creative })
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || "Error de Vibe" }, { status: e instanceof VibeError ? e.status : 500 })
  }
}
