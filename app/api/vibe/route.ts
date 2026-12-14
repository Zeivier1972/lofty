export const dynamic = "force-dynamic"

import { NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { VibeError, listAdvertisers, listCampaigns, vibeConfigured, vibeRevision } from "@/lib/vibe"

/** GET → connection status, advertisers and campaigns. */
export async function GET() {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  if (!vibeConfigured()) return NextResponse.json({ configured: false, revision: vibeRevision() })
  try {
    const advertisers = await listAdvertisers()
    const campaigns = await listCampaigns()
    return NextResponse.json({ configured: true, revision: vibeRevision(), advertisers, campaigns })
  } catch (e: any) {
    const status = e instanceof VibeError ? e.status : 500
    return NextResponse.json({ configured: true, error: e?.message || "Error de Vibe" }, { status: status >= 400 && status < 600 ? status : 500 })
  }
}
