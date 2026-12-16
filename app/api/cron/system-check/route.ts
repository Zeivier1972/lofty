export const dynamic = "force-dynamic"
export const maxDuration = 60

import { NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { sendEmail } from "@/lib/email"
import { runAllChecks } from "@/lib/health-checks"
import { persistAndAlert } from "@/lib/health-monitor"
import { getHoyItems } from "@/lib/hoy"
import { buildReportEmail, type MorningCounts } from "@/lib/daily-email"
import { getGciForecast, gciSummaryLine, miamiYear } from "@/lib/gci"

function isAuthorized(req: Request): boolean {
  const secret = process.env.CRON_SECRET
  if (!secret) return true
  const header = req.headers.get("x-cron-secret") || req.headers.get("authorization")?.replace("Bearer ", "")
  const param = new URL(req.url).searchParams.get("secret")
  return header === secret || param === secret
}

export async function GET(req: Request) {
  if (!isAuthorized(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  const runAt = new Date().toLocaleString("en-US", {
    timeZone: "America/New_York",
    weekday: "long", year: "numeric", month: "long", day: "numeric",
    hour: "2-digit", minute: "2-digit", timeZoneName: "short",
  })

  const checks = await runAllChecks()

  // ALWAYS persist state + fire instant SMS/email alerts on any transition
  // (a service breaking or recovering). This is what catches outages fast.
  const monitor = await persistAndAlert(checks).catch(e => {
    console.error("[system-check] persistAndAlert failed:", e?.message || e)
    return { transitions: [], alerted: false }
  })

  const allOk = checks.every(c => c.ok)

  // The full status-report email is opt-in (?report=1, e.g. the daily run) so the
  // frequent 20-min checks don't email a report every time — they only alert on
  // transitions above. Default keeps the old behavior for existing callers.
  const sendReport = new URL(req.url).searchParams.get("report") !== "0"

  const aiConfig = await prisma.aIConfig.findFirst({
    select: { realtorEmail: true, realtorName: true },
  }).catch(() => null)

  const toEmail = aiConfig?.realtorEmail
    || process.env.REALTOR_EMAIL
    || process.env.AGENT_EMAIL

  if (sendReport && toEmail) {
    // Counts come from the same list the Hoy screen shows. Best-effort: a
    // failure here must never stop the system report from going out.
    let counts: MorningCounts | null = null
    try {
      const items = await getHoyItems()
      counts = { deadline: 0, new: 0, replied: 0, hot: 0, task: 0, appt: 0, uncalled: 0, stale: 0 }
      for (const i of items) counts[i.kind]++
    } catch (e: any) {
      console.error("[system-check] Hoy counts failed:", e?.message || e)
    }
    const goalLine = await getGciForecast(miamiYear()).then(gciSummaryLine).catch(() => null)
    const dateEs = new Date().toLocaleDateString("es-US", { timeZone: "America/New_York", weekday: "long", day: "numeric", month: "long" })
    const summary = counts
      ? `${counts.new} nuevos · ${counts.replied} respondieron · ${counts.task} llamadas`
      : "Tu resumen"
    try {
      await sendEmail({
        to: toEmail,
        subject: allOk
          ? `☀️ Hoy: ${summary} · Todo funcionando ✅`
          : `⚠️ Hoy: ${summary} · Algo necesita tu atención`,
        html: buildReportEmail(checks, dateEs.charAt(0).toUpperCase() + dateEs.slice(1), "https://www.catherinegomezrealtor.com/hoy", counts, goalLine),
        transactional: true,
      })
    } catch (e: any) {
      console.error("[system-check] Failed to send report email:", e.message)
    }
  }

  return NextResponse.json({
    ok: allOk,
    runAt,
    checks,
    transitions: monitor.transitions,
    alerted: monitor.alerted,
    reportEmailSent: sendReport && !!toEmail,
  })
}
