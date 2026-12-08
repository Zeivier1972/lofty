export const dynamic = "force-dynamic"
export const maxDuration = 60

import { NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { buildCallReport, TZ } from "@/lib/call-report"

/** GET ?period=today|yesterday|7d|30d|90d (or from/to=YYYY-MM-DD) [&format=csv] */
export async function GET(req: Request) {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const q = new URL(req.url).searchParams
  try {
    const report = await buildCallReport({ period: q.get("period"), from: q.get("from"), to: q.get("to"), maxCalls: q.get("format") === "csv" ? 10000 : 500 })
    if (q.get("format") !== "csv") return NextResponse.json(report)

    const OUT: Record<string, string> = { answered: "Contestó", voicemail: "Buzón de voz", no_answer: "No contestó", busy: "Ocupado", failed: "Falló", unknown: "Sin resultado" }
    const INT: Record<string, string> = { appointment: "Cita", callback: "Devolver llamada", not_interested: "No interesado", unclassified: "Sin clasificar" }
    const esc = (v: unknown) => {
      const s = String(v ?? "")
      // Leading = + - @ would run as a formula in Excel/Sheets.
      // A bare phone number like +13055550101 can't run anything, so it stays as is.
      const safe = /^[=+\-@]/.test(s) && !/^\+?\d[\d\s()-]*$/.test(s) ? `'${s}` : s
      return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
    }
    const header = ["Fecha", "Hora", "Quién llamó", "Contacto", "Teléfono", "Internacional", "Resultado", "Interés", "Segundos", "Fuente", "Etiquetas", "Resumen / notas"]
    const lines = report.calls.map(c => {
      const d = new Date(c.at)
      return [
        d.toLocaleDateString("en-CA", { timeZone: TZ }),
        d.toLocaleTimeString("es-US", { timeZone: TZ, hour: "numeric", minute: "2-digit" }),
        c.caller, c.name, c.phone, c.international ? "Sí" : "No",
        OUT[c.outcome] || c.outcome, c.interest ? INT[c.interest] : "", c.durationSec, c.source, c.tags.join("; "), c.summary || "",
      ].map(esc).join(",")
    })
    const csv = "﻿" + [header.join(","), ...lines].join("\n")
    return new Response(csv, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="llamadas_${report.period.from}_${report.period.to}.csv"`,
      },
    })
  } catch (e) {
    console.error("[reports/calls]", e)
    return NextResponse.json({ error: "No se pudo generar el reporte" }, { status: 500 })
  }
}
