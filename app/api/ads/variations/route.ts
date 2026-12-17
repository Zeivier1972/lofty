export const dynamic = "force-dynamic"
export const maxDuration = 120

import { NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { PROJECTS } from "@/lib/projects"
import { AD_AUDIENCES, generateAdVariations } from "@/lib/ad-variations"

export async function GET() {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  return NextResponse.json({
    projects: PROJECTS.map(p => ({ href: p.href, name: p.name, place: p.place, img: p.img })),
    audiences: AD_AUDIENCES,
  })
}

export async function POST(req: Request) {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const body = await req.json().catch(() => ({}))
  const projectHref = typeof body.projectHref === "string" && body.projectHref ? body.projectHref : null
  const custom = typeof body.custom === "string" ? body.custom.trim() : ""
  if (projectHref && !PROJECTS.some(p => p.href === projectHref)) {
    return NextResponse.json({ error: "Proyecto no encontrado" }, { status: 400 })
  }
  if (!projectHref && custom.length < 20) {
    return NextResponse.json({ error: "Elige un proyecto o describe la oferta (precio, ubicación, lo que la hace especial)." }, { status: 400 })
  }
  if (!process.env.OPENAI_API_KEY) return NextResponse.json({ error: "Falta OPENAI_API_KEY" }, { status: 500 })
  try {
    const out = await generateAdVariations({
      projectHref,
      custom,
      audience: String(body.audience || "international"),
      count: Number(body.count) || 12,
      language: body.language === "en" ? "en" : "es",
      goal: typeof body.goal === "string" ? body.goal.slice(0, 300) : null,
      competitorText: typeof body.competitorText === "string" ? body.competitorText.slice(0, 4000) : null,
      freshCompetitors: body.freshCompetitors === true,
    })
    if (!out.variations.length) return NextResponse.json({ error: "La IA no devolvió variaciones. Intenta de nuevo." }, { status: 502 })
    return NextResponse.json(out)
  } catch (e: any) {
    console.error("[ads/variations]", e)
    return NextResponse.json({ error: e?.message || "Error generando variaciones" }, { status: 500 })
  }
}
