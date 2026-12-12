export const dynamic = "force-dynamic"
export const maxDuration = 120

import { NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { BRAND_QUESTIONS, brandConfigured, cleanGuide, generateBrandGuide, getBrand, saveBrand } from "@/lib/brand"

/** GET → questions + saved profile. POST { action: "generate", answers } | { action: "save", answers, guide }. */
export async function GET() {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  return NextResponse.json({ questions: BRAND_QUESTIONS, configured: brandConfigured(), ...(await getBrand()) })
}

export async function POST(req: Request) {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const body = await req.json().catch(() => ({}))
  const answers = body.answers && typeof body.answers === "object" ? body.answers : {}
  try {
    if (body.action === "generate") {
      if (!brandConfigured()) return NextResponse.json({ error: "Falta ANTHROPIC_API_KEY en Railway." }, { status: 503 })
      const guide = await generateBrandGuide(answers)
      return NextResponse.json(await saveBrand(answers, guide))
    }
    if (body.action === "save") {
      return NextResponse.json(await saveBrand(answers, body.guide ? cleanGuide(body.guide) : null))
    }
    return NextResponse.json({ error: "Acción no válida" }, { status: 400 })
  } catch (e: any) {
    console.error("[brand]", e?.message)
    return NextResponse.json({ error: e?.message || "Error" }, { status: 500 })
  }
}
