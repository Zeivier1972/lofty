export const dynamic = "force-dynamic"

import { NextResponse } from "next/server"
import { creditRoomBeat } from "@/lib/webinar-room"

/**
 * Heartbeat from the automatic webinar room: "this person is still in the
 * room while the presentation plays". Public, like the room; the link token is
 * the only credential and all it can do is credit attendance to one
 * registration, against the clock (see creditRoomBeat). Always 204.
 */
export async function POST(req: Request) {
  let body: any
  try { body = await req.json() } catch { return new NextResponse(null, { status: 204 }) }
  const w = typeof body?.w === "string" ? body.w.slice(0, 64) : ""
  const slug = typeof body?.slug === "string" ? body.slug.slice(0, 160) : ""
  // Older pages send no flag: they only beat while the video plays.
  const watching = body?.watching !== false
  if (w && slug) await creditRoomBeat(w, slug, watching).catch(e => console.error("[webinar-room/beat]", e))
  return new NextResponse(null, { status: 204 })
}
