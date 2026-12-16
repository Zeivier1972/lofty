import type { CheckResult } from "@/lib/health-checks"

export interface MorningCounts { deadline: number; new: number; replied: number; hot: number; task: number; appt: number; uncalled: number; stale: number }

const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

// Morning email written for the realtor, not a technician: who to contact
// today first, and system detail only when something actually needs her.
export function buildReportEmail(checks: CheckResult[], runAt: string, hoyUrl: string, counts: MorningCounts | null, goalLine: string | null = null): string {
  const failed = checks.filter(c => !c.ok)
  const allOk = failed.length === 0

  const parts = counts ? [
    ...(counts.deadline ? [plural(counts.deadline, "fecha de contrato por vencer", "fechas de contrato por vencer")] : []),
    plural(counts.new, "lead nuevo", "leads nuevos"),
    `${plural(counts.replied, "persona te respondió", "personas te respondieron")}`,
    plural(counts.task, "llamada o tarea para hoy", "llamadas y tareas para hoy"),
    ...(counts.appt ? [plural(counts.appt, "cita hoy", "citas hoy")] : []),
    ...(counts.hot ? [plural(counts.hot, "lead caliente", "leads calientes")] : []),
    ...(counts.uncalled ? [plural(counts.uncalled, "lead que nunca has llamado", "leads que nunca has llamado")] : []),
    ...(counts.stale ? [plural(counts.stale, "negocio estancado", "negocios estancados")] : []),
  ] : []
  const total = counts ? counts.deadline + counts.new + counts.replied + counts.hot + counts.task + counts.appt + (counts.uncalled || 0) + (counts.stale || 0) : 0
  const headline = counts
    ? (total > 0 ? `${total} ${total === 1 ? "persona" : "personas"} para contactar hoy` : "Hoy estás al día")
    : "Tu resumen de hoy"

  const statusBlock = allOk
    ? `<tr><td style="background:white;padding:0 32px 24px">
        <p style="margin:0;padding:12px 16px;background:#ecfdf5;border-radius:10px;color:#065f46;font-size:14px;font-weight:600">Todo funcionando ✅</p>
      </td></tr>`
    : `<tr><td style="background:white;padding:0 32px 24px">
        <div style="padding:14px 16px;background:#fef2f2;border:1px solid #fecaca;border-radius:10px">
          <p style="color:#991b1b;font-size:14px;font-weight:700;margin:0 0 8px">⚠️ Necesita tu atención</p>
          <ul style="margin:0;padding-left:18px;color:#7f1d1d;font-size:13px;line-height:1.5">
            ${failed.map(f => `<li><strong>${esc(f.name)}</strong>${f.detail ? ` — ${esc(f.detail)}` : ""}</li>`).join("")}
          </ul>
          <p style="color:#991b1b;font-size:12px;margin:10px 0 0">Todo lo demás está funcionando.</p>
        </div>
      </td></tr>`

  return `<!DOCTYPE html>
<html lang="es"><head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/></head>
<body style="margin:0;padding:0;background:#f3f4f6;font-family:Arial,sans-serif">
<table width="100%" cellpadding="0" cellspacing="0" style="padding:24px 12px;background:#f3f4f6">
<tr><td align="center">
<table width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%">
  <tr><td style="background:#0a1628;border-radius:14px 14px 0 0;padding:26px 32px">
    <p style="color:#c9a84c;font-size:11px;letter-spacing:3px;text-transform:uppercase;margin:0 0 6px">CASAi · Buenos días</p>
    <h1 style="color:white;font-size:22px;font-weight:900;margin:0 0 4px">${headline}</h1>
    <p style="color:#8fa3c4;font-size:13px;margin:0">${esc(runAt)}</p>
  </td></tr>
  <tr><td style="background:white;padding:24px 32px 18px">
    ${parts.length ? `<p style="margin:0 0 18px;font-size:16px;line-height:1.6;color:#111827">${parts.join(" · ")}</p>` : ""}
    ${goalLine ? `<p style="margin:0 0 18px;padding:10px 14px;background:#fffbeb;border-radius:10px;font-size:13px;line-height:1.5;color:#78350f">🎯 ${esc(goalLine)}</p>` : ""}
    <a href="${hoyUrl}" style="display:inline-block;background:#16a34a;color:white;font-weight:700;font-size:15px;text-decoration:none;padding:12px 22px;border-radius:10px">Abrir mi lista de Hoy →</a>
  </td></tr>
  ${statusBlock}
  <tr><td style="background:#f9fafb;border-radius:0 0 14px 14px;padding:14px 24px;text-align:center">
    <a href="${hoyUrl}" style="color:#6b7280;font-size:12px;text-decoration:none">${hoyUrl}</a>
  </td></tr>
</table>
</td></tr>
</table>
</body></html>`
}
