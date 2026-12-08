export const dynamic = "force-dynamic"

import { NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { sendEmail, wrapEmail } from "@/lib/email"
import { buildCallReport, type CallRow, type FollowUp, type Bucket } from "@/lib/call-report"
import { AGENT_TZ } from "@/lib/eastern-time"

// Every evening (~7pm ET): the day's calls in one email for Catherine —
// how many, who answered and who didn't, who is interested, and who still
// needs a call tomorrow. Built on the same report as /reports/llamadas.
// Days with zero calls and zero new leads send nothing (no empty emails).

const MAX_ROWS = 25

const esc = (s: string) => s.replace(/[&<>"]/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[ch] as string))
const time = (iso: string) => new Date(iso).toLocaleTimeString("es-US", { timeZone: AGENT_TZ, hour: "numeric", minute: "2-digit" })

const OUTCOME: Record<CallRow["outcome"], string> = {
  answered: "Contestó", voicemail: "Buzón", no_answer: "No contestó", busy: "Ocupado", failed: "Falló", unknown: "—",
}
const INTEREST: Record<string, string> = {
  appointment: "📅 Cita", callback: "🔁 Devolver llamada", not_interested: "✖ No interesado", unclassified: "Sin clasificar",
}

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET || process.env.MLS_SYNC_SECRET
  const header = req.headers.get("x-cron-secret") || req.headers.get("authorization")?.replace("Bearer ", "")
  if (secret && header !== secret) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const cfg = await prisma.aIConfig.findFirst({ select: { realtorEmail: true, realtorName: true } }).catch(() => null)
  if (!cfg?.realtorEmail) return NextResponse.json({ ok: false, reason: "no realtorEmail in AI settings" })

  const url = new URL(req.url)
  const period = url.searchParams.get("period") === "yesterday" ? "yesterday" : "today"
  const preview = url.searchParams.get("preview") === "1" // show the email instead of sending it
  const force = preview || url.searchParams.get("force") === "1"

  const r = await buildCallReport({ period, maxCalls: 500 })
  const t = r.totals
  if (!force && t.dials === 0 && r.speedToLead.newLeads === 0) {
    return NextResponse.json({ ok: true, skipped: "no calls and no new leads" })
  }

  const appUrl = process.env.NEXT_PUBLIC_APP_URL || "https://www.catherinegomezrealtor.com"
  const link = (id: string | null, name: string) =>
    id ? `<a href="${appUrl}/contacts/${id}" style="color:#0e1f3d;font-weight:600;text-decoration:none">${esc(name)}</a>` : `<strong>${esc(name)}</strong>`
  const tel = (p: string | null) => (p ? ` <a href="tel:${esc(p)}" style="color:#6b7280;text-decoration:none">${esc(p)}</a>` : "")
  const section = (title: string, body: string) =>
    `<h3 style="color:#0e1f3d;font-size:16px;margin:24px 0 10px;padding-bottom:6px;border-bottom:2px solid #c9a84c">${title}</h3>${body}`
  const empty = (s: string) => `<p style="margin:0;font-size:14px;color:#6b7280">${s}</p>`
  const p = (s: string) => `<p style="margin:0 0 6px;font-size:14px">${s}</p>`
  const more = (n: number) => (n > MAX_ROWS ? p(`<span style="color:#6b7280">…y ${n - MAX_ROWS} más en el reporte.</span>`) : "")

  const callLine = (c: CallRow) =>
    p(`<span style="color:#6b7280">${time(c.at)}</span> ${link(c.contactId, c.name)}${tel(c.phone)} <span style="color:#6b7280">· ${esc(c.caller)} · ${esc(c.source)}${c.durationSec ? ` · ${Math.round(c.durationSec / 60) || "<1"} min` : ""}</span>${c.summary ? `<br><span style="color:#374151;font-size:13px">${esc(c.summary.slice(0, 160))}</span>` : ""}`)

  const answered = r.calls.filter(c => c.outcome === "answered")
  const notAnswered = r.calls.filter(c => c.outcome !== "answered")
  const interested = answered.filter(c => c.interest === "appointment" || c.interest === "callback")
  const notInterested = answered.filter(c => c.interest === "not_interested")

  const interestedHtml = interested.length
    ? interested.slice(0, MAX_ROWS).map(c => p(`${INTEREST[c.interest || "unclassified"]} — ${link(c.contactId, c.name)}${tel(c.phone)} <span style="color:#6b7280">· ${esc(c.source)}</span>`)).join("") + more(interested.length)
    : empty("Nadie quedó con cita o para devolver la llamada hoy.")

  const answeredHtml = answered.length
    ? answered.slice(0, MAX_ROWS).map(c => callLine({ ...c, name: `${c.name}${c.interest && c.interest !== "unclassified" ? ` (${INTEREST[c.interest]})` : ""}` })).join("") + more(answered.length)
    : empty("Nadie contestó hoy.")

  // One line per person for no-answers (a person dialed 3 times shows once).
  const seen = new Set<string>()
  const notAnsweredUnique = notAnswered.filter(c => {
    const k = c.contactId || c.phone
    if (seen.has(k)) return false
    seen.add(k)
    return !answered.some(a => (a.contactId && a.contactId === c.contactId) || a.phone === c.phone)
  })
  const notAnsweredHtml = notAnsweredUnique.length
    ? notAnsweredUnique.slice(0, MAX_ROWS).map(c => p(`${link(c.contactId, c.name)}${tel(c.phone)} <span style="color:#6b7280">· ${OUTCOME[c.outcome]} · ${esc(c.source)}</span>`)).join("") + more(notAnsweredUnique.length)
    : empty("Todos los que llamaste contestaron. 🎉")

  const notInterestedHtml = notInterested.length
    ? notInterested.slice(0, MAX_ROWS).map(c => p(`${link(c.contactId, c.name)} <span style="color:#6b7280">· ${esc(c.source)}</span>`)).join("") + more(notInterested.length)
    : ""

  const fuList = (list: FollowUp[], none: string) =>
    list.length
      ? list.slice(0, MAX_ROWS).map(f => p(`${link(f.contactId, f.name)}${tel(f.phone)} <span style="color:#6b7280">· ${esc(f.detail)}</span>`)).join("") + more(list.length)
      : empty(none)

  const tomorrowIds = Array.from(new Set([
    ...r.followUps.callbacksPending, ...r.followUps.newNotCalled, ...r.followUps.answeredNoNextStep,
  ].map(f => f.contactId))).slice(0, 50)
  const dialerLink = tomorrowIds.length
    ? `<p style="margin:10px 0 0"><a href="${appUrl}/dialer?queue=${tomorrowIds.join(",")}" style="display:inline-block;background:#0e1f3d;color:#fff;padding:8px 14px;border-radius:6px;font-size:13px;text-decoration:none">📞 Poner a los ${tomorrowIds.length} en el marcador</a></p>`
    : ""

  const sourceRows = r.bySource.filter((b: Bucket) => b.dials > 0).slice(0, 8)
  const sourceHtml = sourceRows.length
    ? `<table style="width:100%;border-collapse:collapse;font-size:13px">
        <tr style="color:#6b7280;text-align:left"><th style="padding:4px 6px">Fuente</th><th style="padding:4px 6px">Llamadas</th><th style="padding:4px 6px">Contestaron</th><th style="padding:4px 6px">Interesados</th></tr>
        ${sourceRows.map(b => `<tr style="border-top:1px solid #e5e7eb"><td style="padding:4px 6px">${esc(b.key)}</td><td style="padding:4px 6px">${b.dials}</td><td style="padding:4px 6px">${b.answered} (${b.connectRate}%)</td><td style="padding:4px 6px">${b.appointments + b.callbacks}</td></tr>`).join("")}
      </table>`
    : ""

  const s = r.speedToLead
  const speedHtml = s.newLeads
    ? p(`Entraron <strong>${s.newLeads}</strong> leads nuevos: ${s.calledWithin5Min} llamados en 5 min, ${s.calledWithin1Hour} en 1 hora, <strong>${s.neverCalled}</strong> sin llamar todavía.${s.medianMinutes != null ? ` Tiempo medio a la primera llamada: ${s.medianMinutes} min.` : ""}`)
    : ""

  const callerLine = r.byCaller.filter(b => b.dials > 0).map(b => `${esc(b.key)}: ${b.dials} (${b.answered} contestaron)`).join(" · ")

  const first = (cfg.realtorName || "Catherine").split(" ")[0]
  const dayWord = period === "yesterday" ? "Ayer" : "Hoy"
  const html = wrapEmail(`
    <p style="color:#374151;font-size:15px;margin:0 0 8px">Hola ${esc(first)} 🌙 — así quedaron las llamadas de ${esc(r.period.label.toLowerCase())}.</p>
    <table style="width:100%;border-collapse:collapse;margin:8px 0 4px;text-align:center">
      <tr>
        <td style="padding:10px;background:#f3f4f6;border-radius:6px"><div style="font-size:22px;font-weight:700;color:#0e1f3d">${t.dials}</div><div style="font-size:12px;color:#6b7280">llamadas</div></td>
        <td style="width:6px"></td>
        <td style="padding:10px;background:#ecfdf5;border-radius:6px"><div style="font-size:22px;font-weight:700;color:#047857">${t.answered}</div><div style="font-size:12px;color:#6b7280">contestaron (${t.connectRate}%)</div></td>
        <td style="width:6px"></td>
        <td style="padding:10px;background:#fff7ed;border-radius:6px"><div style="font-size:22px;font-weight:700;color:#c2410c">${t.appointments + t.callbacks}</div><div style="font-size:12px;color:#6b7280">interesados</div></td>
        <td style="width:6px"></td>
        <td style="padding:10px;background:#f3f4f6;border-radius:6px"><div style="font-size:22px;font-weight:700;color:#0e1f3d">${t.talkMinutes}</div><div style="font-size:12px;color:#6b7280">min hablados</div></td>
      </tr>
    </table>
    ${callerLine ? `<p style="margin:6px 0 0;font-size:13px;color:#6b7280">${callerLine}</p>` : ""}
    ${section("🔥 Interesados", interestedHtml)}
    ${section("✅ Contestaron", answeredHtml)}
    ${section("📵 No contestaron", notAnsweredHtml)}
    ${notInterestedHtml ? section("✖ No interesados", notInterestedHtml) : ""}
    ${section("📋 Para llamar mañana", `
      <p style="margin:0 0 4px;font-size:13px;font-weight:600;color:#374151">Pidieron que les devuelvas la llamada</p>${fuList(r.followUps.callbacksPending, "Ninguno pendiente.")}
      <p style="margin:10px 0 4px;font-size:13px;font-weight:600;color:#374151">Leads nuevos sin llamar</p>${fuList(r.followUps.newNotCalled, "Todos los nuevos ya fueron llamados.")}
      <p style="margin:10px 0 4px;font-size:13px;font-weight:600;color:#374151">Contestaron pero sin próximo paso</p>${fuList(r.followUps.answeredNoNextStep, "Ninguno.")}
      ${dialerLink}`)}
    ${speedHtml ? section("⚡ Velocidad de respuesta", speedHtml) : ""}
    ${sourceHtml ? section("📊 Por fuente", sourceHtml) : ""}
    ${r.bestHours.length ? `<p style="margin:16px 0 0;font-size:13px;color:#374151">Mejores horas para llamar (últimos datos): ${r.bestHours.slice(0, 3).map(h => `${esc(h.hour)} (${h.connectRate}%)`).join(", ")}</p>` : ""}
    <p style="margin:24px 0 0"><a href="${appUrl}/reports/llamadas" style="color:#0e1f3d;font-weight:600">Ver el reporte completo →</a></p>
    <p style="color:#6b7280;font-size:12px;margin:12px 0 0">También puedes preguntarle a Aria: "¿Cómo me fue con las llamadas esta semana?"</p>
  `, { agentName: cfg.realtorName || "Catherine" })

  const text = [
    `${dayWord}: ${t.dials} llamadas, ${t.answered} contestaron (${t.connectRate}%), ${t.appointments + t.callbacks} interesados.`,
    interested.length ? `Interesados: ${interested.map(c => c.name).join(", ")}` : "",
    `Reporte: ${appUrl}/reports/llamadas`,
  ].filter(Boolean).join("\n")

  if (preview) return new NextResponse(html, { headers: { "Content-Type": "text/html; charset=utf-8" } })

  const ok = await sendEmail({
    to: cfg.realtorEmail,
    transactional: true,
    subject: `📞 ${dayWord}: ${t.dials} llamadas · ${t.answered} contestaron · ${t.appointments + t.callbacks} interesados`,
    html,
    text,
  }).catch(() => false)

  return NextResponse.json({ ok, dials: t.dials, answered: t.answered, interested: interested.length, followUps: tomorrowIds.length })
}
