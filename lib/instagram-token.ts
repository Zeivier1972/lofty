import { createHash } from "crypto"
import { prisma } from "@/lib/prisma"

/**
 * The Instagram Login token (IGAA…) used for DMs and comment replies.
 *
 * These tokens last 60 days and expire silently: on Dec 8 2026 ours did and
 * every DM reply failed with "Session has expired" until someone noticed. Meta
 * lets a still-valid token (at least 24h old) be exchanged for a fresh 60-day
 * one, so a daily cron refreshes it and keeps the newest copy in the Setting
 * table. INSTAGRAM_ACCESS_TOKEN in Railway stays the source: when someone
 * pastes a new one there, the stored copy (derived from the old one) is
 * ignored and the new env token is used and refreshed from then on.
 */

const KEY = "instagram_access_token"
const fp = (t?: string) => (t ? createHash("sha256").update(t).digest("hex").slice(0, 16) : "")

let cache: { token: string | undefined; at: number } | null = null

type Stored = { token: string; source: string; refreshedAt: string; expiresAt?: string }

async function stored(): Promise<Stored | null> {
  const row = await prisma.setting.findUnique({ where: { key: KEY } }).catch(() => null)
  if (!row) return null
  try { return JSON.parse(row.value) as Stored } catch { return null }
}

export async function getInstagramToken(): Promise<string | undefined> {
  if (cache && Date.now() - cache.at < 5 * 60 * 1000) return cache.token
  const env = process.env.INSTAGRAM_ACCESS_TOKEN
  const s = await stored()
  const token = s?.token && s.source === fp(env) ? s.token : env
  cache = { token, at: Date.now() }
  return token
}

/** Exchange the current token for a fresh 60-day one. Safe to run daily. */
export async function refreshInstagramToken(): Promise<{ ok: boolean; detail: string; expiresAt?: string }> {
  const env = process.env.INSTAGRAM_ACCESS_TOKEN
  if (!env) return { ok: false, detail: "INSTAGRAM_ACCESS_TOKEN no configurado" }
  cache = null
  const current = await getInstagramToken()
  let res: Response
  try {
    res = await fetch(`https://graph.instagram.com/refresh_access_token?grant_type=ig_refresh_token&access_token=${encodeURIComponent(current!)}`)
  } catch (e: any) {
    return { ok: false, detail: `Sin conexión con Instagram: ${e?.message || e}` }
  }
  const data: any = await res.json().catch(() => ({}))
  if (!res.ok || !data?.access_token) {
    return { ok: false, detail: String(data?.error?.message || `HTTP ${res.status}`).slice(0, 300) }
  }
  const expiresAt = data.expires_in ? new Date(Date.now() + Number(data.expires_in) * 1000).toISOString() : undefined
  const value: Stored = { token: data.access_token, source: fp(env), refreshedAt: new Date().toISOString(), expiresAt }
  await prisma.setting.upsert({ where: { key: KEY }, create: { key: KEY, value: JSON.stringify(value) }, update: { value: JSON.stringify(value) } })
  cache = { token: data.access_token, at: Date.now() }
  return { ok: true, detail: `Token renovado${expiresAt ? `, vence ${expiresAt.slice(0, 10)}` : ""}`, expiresAt }
}
