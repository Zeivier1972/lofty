export const dynamic = "force-dynamic"
export const maxDuration = 120

import { NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { getBrand } from "@/lib/brand"
import {
  AUDIENCES, adaptScript, analyzeScript, generateHooks, getSavedHooks, scriptsConfigured, toggleSavedHook, voiceToContent,
  type AudienceKey,
} from "@/lib/viral-scripts"

/**
 * Guiones virales.
 * GET → saved hooks, whether the brand profile exists, what's configured.
 * POST { action: "analyze", text, mode: "viral"|"own" }
 *      { action: "adapt", source, structure, topic, audience, language }
 *      { action: "hooks", topic, audience, language, count }
 *      { action: "voice", transcript, audience, language }
 *      { action: "saveHook", hook }   (toggles)
 */
export async function GET() {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const brand = await getBrand()
  return NextResponse.json({ configured: scriptsConfigured(), hasBrand: !!brand.guide, savedHooks: await getSavedHooks() })
}

export async function POST(req: Request) {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const body = await req.json().catch(() => ({}))
  const audience: AudienceKey = body.audience in AUDIENCES ? body.audience : "both"
  const language = body.language === "en" ? "en" : "es"
  try {
    if (body.action === "saveHook") return NextResponse.json({ savedHooks: await toggleSavedHook(body.hook) })
    if (!scriptsConfigured().ai) return NextResponse.json({ error: "Falta ANTHROPIC_API_KEY en Railway." }, { status: 503 })
    switch (body.action) {
      case "analyze":
        return NextResponse.json(await analyzeScript(String(body.text || ""), body.mode === "own" ? "own" : "viral"))
      case "adapt":
        return NextResponse.json(await adaptScript({
          source: String(body.source || ""), structure: String(body.structure || "").slice(0, 300),
          topic: String(body.topic || ""), audience, language,
        }))
      case "hooks":
        return NextResponse.json({ hooks: await generateHooks({ topic: String(body.topic || ""), audience, language, count: Number(body.count) || 10 }) })
      case "voice":
        return NextResponse.json(await voiceToContent({ transcript: String(body.transcript || ""), audience, language }))
      default:
        return NextResponse.json({ error: "Acción no válida" }, { status: 400 })
    }
  } catch (e: any) {
    console.error("[scripts]", body.action, e?.message)
    const msg = String(e?.message || "Error")
    return NextResponse.json({ error: msg }, { status: /corto|Falta|Escribe/.test(msg) ? 400 : 500 })
  }
}
