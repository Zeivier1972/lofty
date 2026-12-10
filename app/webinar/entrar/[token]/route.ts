export const dynamic = "force-dynamic"

import { NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { zoomJoinWithName } from "@/lib/webinar"
import { roomUrl } from "@/lib/webinar-room"

const BASE = process.env.NEXT_PUBLIC_APP_URL || "https://www.catherinegomezrealtor.com"

/**
 * Personal "Entrar al webinar" link. Sends the person on to Zoom with their
 * registered name pre-filled, so attendance can be matched even when they are
 * not signed in to Zoom (Zoom only reports an email for signed-in users).
 * Anything unexpected falls back to the public webinar page, never an error.
 */
export async function GET(_req: Request, { params }: { params: { token: string } }) {
  try {
    const reg = await prisma.webinarRegistration.findUnique({
      where: { watchToken: params.token },
      select: { firstName: true, lastName: true, webinar: { select: { slug: true, zoomJoinUrl: true, autoVideoUrl: true } } },
    })
    if (!reg) return NextResponse.redirect(BASE, 302)
    // Automatic session: the room on the website, not Zoom.
    if (reg.webinar.autoVideoUrl) return NextResponse.redirect(roomUrl(reg.webinar.slug, params.token), 302)
    if (!reg.webinar.zoomJoinUrl) return NextResponse.redirect(`${BASE}/webinar/${reg.webinar.slug}`, 302)
    const name = `${reg.firstName || ""} ${reg.lastName || ""}`.trim()
    return NextResponse.redirect(zoomJoinWithName(reg.webinar.zoomJoinUrl, name), 302)
  } catch (e) {
    console.error("[webinar/entrar]", e)
    return NextResponse.redirect(BASE, 302)
  }
}
