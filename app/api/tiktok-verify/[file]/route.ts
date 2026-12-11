export const dynamic = "force-dynamic"

import { NextResponse } from "next/server"

/**
 * TikTok's "URL prefix" verification asks for a signature file such as
 * /tiktokAbC123.txt at the site root. next.config.js rewrites those paths
 * here; Railway variables hold the file:
 *   TIKTOK_VERIFY_FILENAME  e.g. tiktokAbC123.txt
 *   TIKTOK_VERIFY_CONTENT   the text inside the downloaded file
 */
export async function GET(_req: Request, { params }: { params: { file: string } }) {
  const file = params.file || ""
  const name = (process.env.TIKTOK_VERIFY_FILENAME || "").trim()
  const content = process.env.TIKTOK_VERIFY_CONTENT
  if (!name || !content || file !== name) return new NextResponse("Not found", { status: 404 })
  return new NextResponse(content.trim(), {
    headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
  })
}
