export const dynamic = "force-dynamic"

import { NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { refreshTikTokToken } from "@/lib/tiktok-token"

// Daily: TikTok access tokens expire after 24h, so renew it from the stored
// refresh token. If renewal fails, one bell notice says how to reconnect.

function authOk(req: Request): boolean {
  const secret = process.env.CRON_SECRET || process.env.MLS_SYNC_SECRET
  if (!secret) return true
  const header = req.headers.get("x-cron-secret") || req.headers.get("authorization")?.replace("Bearer ", "")
  return header === secret || new URL(req.url).searchParams.get("secret") === secret
}

export async function GET(req: Request) {
  if (!authOk(req)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const r = await refreshTikTokToken().catch((e: any) => ({ ok: false, detail: String(e?.message || e) }))
  console.log(`[tiktok-token] ${r.ok ? "✓" : "✗"} ${r.detail}`)
  if (!r.ok && !/no configurado|Sin conexión/.test(r.detail)) {
    await prisma.aINotification.create({
      data: {
        type: "SOCIAL",
        title: "⚠️ TikTok desconectado: no se pueden publicar posts",
        body: `La conexión de TikTok no se pudo renovar (${r.detail.slice(0, 120)}). Ve a Redes sociales → TikTok → Disconnect y luego "Authorize with TikTok" para conectarla otra vez.`,
        priority: "HIGH",
      },
    }).catch(() => {})
  }
  return NextResponse.json({ ok: r.ok, detail: r.detail })
}
