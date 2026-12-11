import { prisma } from "@/lib/prisma"

/**
 * TikTok access tokens last 24 hours; the refresh token that comes with them
 * lasts 365 days. Without renewal, posting stopped working the day after
 * Catherine connected. The daily cron and every publish exchange the refresh
 * token for a fresh pair and store both on the TIKTOK SocialAccount.
 */

type Result = { ok: boolean; detail: string; accessToken?: string }

export async function refreshTikTokToken(): Promise<Result> {
  const clientKey = process.env.TIKTOK_CLIENT_KEY
  const clientSecret = process.env.TIKTOK_CLIENT_SECRET
  if (!clientKey || !clientSecret) return { ok: false, detail: "TikTok no configurado (faltan llaves)" }

  const account = await prisma.socialAccount.findFirst({ where: { platform: "TIKTOK", isConnected: true } })
  if (!account) return { ok: false, detail: "Sin conexión de TikTok" }
  if (!account.refreshToken) return { ok: false, detail: "La conexión de TikTok no tiene refresh token" }

  const res = await fetch("https://open.tiktokapis.com/v2/oauth/token/", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_key: clientKey,
      client_secret: clientSecret,
      grant_type: "refresh_token",
      refresh_token: account.refreshToken,
    }),
  })
  const raw = await res.text()
  let data: any = {}
  try { data = JSON.parse(raw) } catch {
    return { ok: false, detail: `TikTok respondió HTTP ${res.status} sin JSON` }
  }
  const d = data.data ?? data
  if (data.error && data.error !== "ok" && typeof data.error === "string") {
    return { ok: false, detail: `${data.error}: ${data.error_description ?? ""}`.trim() }
  }
  if (!d.access_token) return { ok: false, detail: `TikTok no devolvió access_token (HTTP ${res.status})` }

  await prisma.socialAccount.update({
    where: { id: account.id },
    data: { accessToken: d.access_token, refreshToken: d.refresh_token ?? account.refreshToken },
  })
  const hours = d.expires_in ? Math.round(d.expires_in / 3600) : 24
  return { ok: true, detail: `Token de TikTok renovado (vale ${hours} h)`, accessToken: d.access_token }
}
