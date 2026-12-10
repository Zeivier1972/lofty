export const dynamic = "force-dynamic"

import { NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { refreshInstagramToken } from "@/lib/instagram-token"

// Daily: swap the Instagram token for a fresh 60-day one so DMs never stop
// because it expired. If the refresh fails (token already dead, password
// changed…), one bell notice a day says exactly how to fix it.

function authOk(req: Request): boolean {
  const secret = process.env.CRON_SECRET || process.env.MLS_SYNC_SECRET
  if (!secret) return true
  const header = req.headers.get("x-cron-secret") || req.headers.get("authorization")?.replace("Bearer ", "")
  return header === secret || new URL(req.url).searchParams.get("secret") === secret
}

export async function GET(req: Request) {
  if (!authOk(req)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const r = await refreshInstagramToken().catch((e: any) => ({ ok: false, detail: String(e?.message || e) }))
  console.log(`[instagram-token] ${r.ok ? "✓" : "✗"} ${r.detail}`)
  // A brand-new token can't be refreshed until it is 24h old: not a problem.
  if (!r.ok && !/24 hours|too new|not.*old enough/i.test(r.detail) && !/no configurado|Sin conexión/.test(r.detail)) {
    await prisma.aINotification.create({
      data: {
        type: "SOCIAL",
        title: "⚠️ Instagram desconectado: los DMs no se están respondiendo",
        body: `La llave de Instagram del CRM no se pudo renovar (${r.detail.slice(0, 120)}). Genera una nueva en developers.facebook.com → tu app → Instagram → API setup with Instagram login → Generate token, y pégala en Railway como INSTAGRAM_ACCESS_TOKEN.`,
        priority: "HIGH",
      },
    }).catch(() => {})
  }
  return NextResponse.json(r)
}
