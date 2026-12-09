export const dynamic = "force-dynamic"

import { NextResponse } from "next/server"
import { publishDueScheduledPosts } from "@/lib/social-publish"

// Every 5 min: publish the posts Catherine scheduled in Redes sociales.
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET || process.env.MLS_SYNC_SECRET
  const header = req.headers.get("x-cron-secret") || req.headers.get("authorization")?.replace("Bearer ", "")
  if (secret && header !== secret) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  return NextResponse.json({ ok: true, ...(await publishDueScheduledPosts()) })
}
