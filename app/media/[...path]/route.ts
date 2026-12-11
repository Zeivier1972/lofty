export const dynamic = "force-dynamic"

import { NextResponse } from "next/server"

/**
 * Serves Cloudinary media from our own domain:
 *   /media/<cloud>/image/upload/...  →  https://res.cloudinary.com/<cloud>/image/upload/...
 *
 * TikTok only pulls photos from a URL prefix verified in its developer portal,
 * and nobody but Cloudinary can verify res.cloudinary.com. Publishing to TikTok
 * hands it this URL on www.catherinegomezrealtor.com instead.
 *
 * Only Cloudinary image/video delivery paths are proxied — this is not an open
 * proxy.
 */

const ALLOWED = /^[a-z0-9_-]+\/(image|video)\/upload\//i

export async function GET(_req: Request, { params }: { params: { path: string[] } }) {
  const path = (params.path || []).map(s => encodeURIComponent(s).replace(/%2C/gi, ",")).join("/")
  if (!ALLOWED.test(path) || path.includes("..")) {
    return new NextResponse("Not found", { status: 404 })
  }
  const upstream = await fetch(`https://res.cloudinary.com/${path}`, { cache: "no-store" }).catch(() => null)
  if (!upstream || !upstream.ok || !upstream.body) {
    return new NextResponse("Not found", { status: upstream?.status === 404 ? 404 : 502 })
  }
  const headers = new Headers()
  for (const h of ["content-type", "content-length", "etag", "last-modified"]) {
    const v = upstream.headers.get(h)
    if (v) headers.set(h, v)
  }
  headers.set("cache-control", "public, max-age=86400")
  return new NextResponse(upstream.body, { status: 200, headers })
}
