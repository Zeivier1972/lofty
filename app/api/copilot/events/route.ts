export const dynamic = "force-dynamic"

import { prisma } from "@/lib/prisma"
import { queueCard, speakerForTrack } from "@/lib/copilot"

/**
 * Twilio live-transcription callback. Each finished phrase arrives here with
 * its track (agent or client). Authenticated by the per-session token in the
 * URL, which only Twilio and the CRM know.
 */
export async function POST(req: Request) {
  const url = new URL(req.url)
  const id = url.searchParams.get("s") || ""
  const token = url.searchParams.get("t") || ""
  const s = id ? await prisma.copilotSession.findUnique({ where: { id }, select: { id: true, token: true, status: true, summary: true } }) : null
  if (!s || !token || s.token !== token) return new Response("forbidden", { status: 403 })

  const f = await req.formData().catch(() => null)
  const event = String(f?.get("TranscriptionEvent") || "")

  if (event === "transcription-content") {
    // The last phrase can arrive just after hang-up: keep it for the summary.
    if (String(f?.get("Final") ?? "true") === "false" || s.status === "ERROR" || s.summary) return new Response("ok")
    let text = ""
    try { text = String(JSON.parse(String(f?.get("TranscriptionData") || "{}")).transcript || "") } catch { /* noop */ }
    text = text.trim()
    if (!text) return new Response("ok")
    const who = speakerForTrack(String(f?.get("Track") || ""))
    await prisma.copilotLine.create({ data: { sessionId: s.id, who, text: text.slice(0, 2000) } })
    // Cards react to what the CLIENT says (a few words at least).
    if (s.status === "ACTIVE" && who === "client" && text.split(/\s+/).length >= 3) queueCard(s.id)
  } else if (event === "transcription-error") {
    const err = String(f?.get("TranscriptionError") || f?.get("ErrorMessage") || "Error de transcripción")
    console.error("[copilot] Twilio transcription error:", err)
    await prisma.copilotSession.update({ where: { id: s.id }, data: { status: "ERROR", error: err.slice(0, 500) } }).catch(() => {})
  }
  return new Response("ok")
}
