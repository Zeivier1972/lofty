export const dynamic = "force-dynamic"

import { NextResponse } from "next/server"
import { findUpcomingEventBySlug } from "@/lib/events"

// Short link for texts: /evento/bogota → that city's upcoming event on Eventbrite.
// Falls back to the homepage when the event has passed or has no ticket page.
export async function GET(req: Request, { params }: { params: { city: string } }) {
  const ev = findUpcomingEventBySlug(params.city)
  const base = process.env.NEXT_PUBLIC_APP_URL || "https://www.catherinegomezrealtor.com"
  return NextResponse.redirect(ev?.link || `${base}/site`, 302)
}
