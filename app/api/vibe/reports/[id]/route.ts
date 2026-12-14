export const dynamic = "force-dynamic"

import { NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { VibeError, getReport, summarizeReport } from "@/lib/vibe"

/** GET → report status; when READY, the per-campaign and per-day totals. Client polls every 10s. */
export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  try {
    const report = await getReport(params.id)
    if (report.status === "FAILED") {
      return NextResponse.json({ status: "FAILED", error: report.failure_reason?.message || "Vibe no pudo generar el reporte." })
    }
    if (report.status !== "READY" || !report.download_url) return NextResponse.json({ status: report.status })
    return NextResponse.json({ status: "READY", ...(await summarizeReport(report.download_url)) })
  } catch (e: any) {
    const status = e instanceof VibeError ? e.status : 500
    return NextResponse.json({ error: e?.message || "Error de Vibe" }, { status: status >= 400 && status < 600 ? status : 500 })
  }
}
