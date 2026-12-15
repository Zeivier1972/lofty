export const dynamic = "force-dynamic"

import { NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { sendEmail } from "@/lib/email"
import { sendSMS, toE164 } from "@/lib/sms"
import { getDueItems, dueLabel, etDay } from "@/lib/transaction-flow"

// Every morning: contract checklist items that are overdue or due within 2
// days, on every deal under contract → one text + one email to Catherine and a
// bell alert per item. Once per Miami day (a redeploy or a second run won't
// text her twice).
const WINDOW_DAYS = 2

export async function GET(req: Request) {
  if (req.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  const today = etDay(new Date())
  const last = await prisma.setting.findUnique({ where: { key: "tx_deadline_alert_day" } })
  if (last?.value === today) return NextResponse.json({ ok: true, skipped: "already sent today" })

  const items = await getDueItems(WINDOW_DAYS)
  await prisma.setting.upsert({
    where: { key: "tx_deadline_alert_day" },
    create: { key: "tx_deadline_alert_day", value: today },
    update: { value: today },
  })
  if (items.length === 0) return NextResponse.json({ ok: true, items: 0 })

  const base = process.env.NEXT_PUBLIC_APP_URL || ""
  const line = (i: (typeof items)[number]) =>
    `${i.name} — ${i.address}${i.clientName ? ` (${i.clientName})` : ""}: ${dueLabel(i.days)}`

  for (const i of items) {
    await prisma.aINotification.create({
      data: {
        type: "DEADLINE",
        title: `${i.days < 0 ? "⚠️ Vencido" : "📅 Fecha de contrato"}: ${i.name}`,
        body: `${i.address}${i.clientName ? ` · ${i.clientName}` : ""} · ${dueLabel(i.days)}`,
        priority: i.days <= 0 ? "HIGH" : "MEDIUM",
        contactId: i.contactId,
        metadata: JSON.stringify({ transactionId: i.transactionId, milestoneId: i.milestoneId }),
      },
    }).catch(() => {})
  }

  const cfg = await prisma.aIConfig.findFirst({ select: { realtorEmail: true, realtorPhone: true, realtorName: true } })
  const overdue = items.filter(i => i.days < 0).length
  let sms = false
  let email = false

  if (cfg?.realtorPhone) {
    const top = items.slice(0, 4).map(i => `• ${line(i)}`).join("\n")
    const more = items.length > 4 ? `\n+${items.length - 4} más` : ""
    const head = overdue ? `⚠️ ${overdue} fecha(s) de contrato VENCIDA(S)` : `📅 Fechas de contrato próximas`
    sms = await sendSMS(toE164(cfg.realtorPhone), `${head}:\n${top}${more}\n${base}/transactions`).then(r => !!r).catch(() => false)
  }
  if (cfg?.realtorEmail) {
    const rows = items.map(i =>
      `<li><strong>${i.name}</strong> — <a href="${base}/transactions/${i.transactionId}">${i.address}</a>${i.clientName ? ` (${i.clientName})` : ""}: <strong style="color:${i.days <= 0 ? "#b91c1c" : "#92400e"}">${dueLabel(i.days)}</strong></li>`
    ).join("")
    email = await sendEmail({
      to: cfg.realtorEmail,
      subject: overdue ? `⚠️ ${overdue} fecha(s) de contrato vencida(s)` : `📅 ${items.length} fecha(s) de contrato en los próximos ${WINDOW_DAYS} días`,
      html: `<p>Hola ${cfg.realtorName || "Catherine"},</p><p>Estas fechas de tus contratos vencen pronto o ya vencieron:</p><ul>${rows}</ul><p>Márcalas como hechas en la transacción o en <a href="${base}/hoy">Hoy</a>. Las fechas automáticas son estimadas con los plazos estándar FR/BAR: si tu contrato dice otra cosa, cámbiala en la transacción.</p>`,
      text: `Fechas de contrato:\n${items.map(line).join("\n")}\n\n${base}/transactions`,
    }).catch(() => false)
  }

  return NextResponse.json({ ok: true, items: items.length, overdue, sms, email })
}
