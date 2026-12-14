export const dynamic = "force-dynamic"

import { NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { VibeError, searchGeo } from "@/lib/vibe"

/** GET ?q=miami → places Vibe can target (state, metro, city, zip). */
export async function GET(req: Request) {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const q = new URL(req.url).searchParams.get("q") || ""
  try {
    return NextResponse.json({ places: await searchGeo(q) })
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || "Error de Vibe" }, { status: e instanceof VibeError ? e.status : 500 })
  }
}
