export const dynamic = "force-dynamic"
export const maxDuration = 120

import { NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { createFacebookAdCampaign, type AdSpec } from "@/lib/facebook"

/**
 * Ad Studio → one PAUSED Facebook/Instagram campaign (Housing category) with
 * one ad per chosen variation. Nothing spends until Catherine turns it on in
 * Ads Manager.
 */
const LINK_CTAS = new Set(["LEARN_MORE", "SIGN_UP", "BOOK_NOW", "CONTACT_US", "GET_QUOTE", "APPLY_NOW", "DOWNLOAD"])

export async function POST(req: Request) {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const b = await req.json().catch(() => ({}))

  const variations: any[] = Array.isArray(b.variations) ? b.variations.slice(0, 6) : []
  if (!variations.length) return NextResponse.json({ error: "Elige al menos una variación." }, { status: 400 })
  const name = String(b.name || "").trim().slice(0, 120)
  const link = String(b.link || "").trim()
  const locations: string[] = (Array.isArray(b.locations) ? b.locations : []).map((x: any) => String(x).trim()).filter(Boolean)
  const budget = Number(b.dailyBudget)
  if (!name) return NextResponse.json({ error: "Ponle un nombre a la campaña." }, { status: 400 })
  if (!/^https:\/\//.test(link)) return NextResponse.json({ error: "Falta el enlace del anuncio (https://…)." }, { status: 400 })
  if (!locations.length) return NextResponse.json({ error: "Escribe al menos una ubicación." }, { status: 400 })
  if (!(budget >= 5 && budget <= 500)) return NextResponse.json({ error: "El presupuesto diario debe estar entre $5 y $500." }, { status: 400 })

  const ads: AdSpec[] = variations.map(v => ({
    primaryText: String(v.primaryText || "").slice(0, 2000),
    headline: String(v.headline || "").slice(0, 80),
    description: String(v.description || "").slice(0, 60),
    ctaType: LINK_CTAS.has(String(v.cta)) ? String(v.cta) : "LEARN_MORE",
    media: { type: /\.(mp4|mov)(\?|$)/i.test(String(v.mediaUrl || "")) ? "video" : "image", url: String(v.mediaUrl || "") },
  }))
  if (ads.some(a => !a.primaryText || !a.headline)) return NextResponse.json({ error: "Cada variación necesita texto y título." }, { status: 400 })

  const start = b.startDate ? new Date(`${b.startDate}T09:00:00-05:00`) : new Date(Date.now() + 10 * 60000)
  try {
    const result = await createFacebookAdCampaign({
      campaignName: name,
      objective: b.objective === "OUTCOME_TRAFFIC" ? "OUTCOME_TRAFFIC" : "OUTCOME_LEADS",
      primaryText: ads[0].primaryText,
      headline: ads[0].headline,
      description: ads[0].description,
      imageUrl: ads[0].media.url,
      destinationUrl: link,
      ctaType: ads[0].ctaType,
      dailyBudgetCents: Math.round(budget * 100),
      startTime: (start.getTime() < Date.now() ? new Date(Date.now() + 10 * 60000) : start).toISOString(),
      targetLocations: locations,
      advantagePlus: true,
      ads,
    })
    await prisma.marketingCampaign.create({
      data: { name, type: "FACEBOOK", status: "SENT", subject: ads[0].headline, content: ads.map(a => a.primaryText).join("\n\n---\n\n"), sentAt: new Date() },
    }).catch(() => null)
    return NextResponse.json({ success: true, ...result })
  } catch (e: any) {
    console.error("[ads/campaign]", e)
    return NextResponse.json({ error: e?.message || "Error creando la campaña" }, { status: 500 })
  }
}
