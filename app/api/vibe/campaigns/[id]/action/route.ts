export const dynamic = "force-dynamic"

import { NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { VibeError, campaignAction } from "@/lib/vibe"

/** POST { action: "PAUSE" | "ACTIVATE" }. ACTIVATE resumes spending; the UI confirms first. */
export async function POST(req: Request, { params }: { params: { id: string } }) {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const body = await req.json().catch(() => ({}))
  const action = body.action
  if (action !== "PAUSE" && action !== "ACTIVATE") return NextResponse.json({ error: "Acción no válida" }, { status: 400 })
  try {
    const campaign = await campaignAction(params.id, action)
    console.log(`[vibe] ${action} campaign ${params.id} by ${session.user?.email || "user"}`)
    return NextResponse.json({ campaign })
  } catch (e: any) {
    const status = e instanceof VibeError ? e.status : 500
    return NextResponse.json({ error: e?.message || "Error de Vibe" }, { status: status >= 400 && status < 600 ? status : 500 })
  }
}
