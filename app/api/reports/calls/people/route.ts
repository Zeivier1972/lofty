export const dynamic = "force-dynamic"

import { prisma } from "@/lib/prisma"
import { auth } from "@/lib/auth"

const TZ = "America/New_York"
const INT: Record<string, string> = { appointment: "Cita", callback: "Devolver llamada", not_interested: "No interesado", unclassified: "Sin clasificar" }

// Leading = + - @ would run as a formula in Excel/Sheets (a phone number stays as is).
function esc(v: unknown) {
  const s = String(v ?? "")
  const safe = /^[=+\-@]/.test(s) && !/^\+?\d[\d\s()-]*$/.test(s) ? `'${s}` : s
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
}

/**
 * POST { label, people: [{ contactId, interest }] } → CSV, one row per person,
 * ready to upload to a marketing tool (Facebook audiences, Mailchimp…).
 */
export async function POST(req: Request) {
  const session = await auth()
  if (!session) return new Response("Unauthorized", { status: 401 })
  const body = await req.json().catch(() => ({}))
  const people: { contactId: string; interest?: string }[] = Array.isArray(body.people) ? body.people.slice(0, 5000) : []
  const ids = Array.from(new Set(people.map(p => String(p.contactId)).filter(Boolean)))
  if (!ids.length) return new Response("Sin personas", { status: 400 })
  const interest = new Map(people.map(p => [String(p.contactId), p.interest || ""]))

  const [contacts, calls] = await Promise.all([
    prisma.contact.findMany({
      where: { id: { in: ids } },
      select: { id: true, firstName: true, lastName: true, email: true, phone: true, city: true, source: true, doNotEmail: true, doNotText: true },
    }),
    prisma.dialerCall.groupBy({ by: ["contactId"], where: { contactId: { in: ids } }, _max: { createdAt: true } }).catch(() => [] as any[]),
  ])
  const last = new Map<string, Date | null>(calls.map((c: any) => [c.contactId, c._max?.createdAt || null]))
  const byId = new Map(contacts.map(c => [c.id, c]))
  const campaign = String(body.label || "").replace(/^(No contestaron|Contestaron)\s*—\s*/, "")

  const header = ["Nombre", "Apellido", "Email", "Teléfono", "Ciudad", "Interés", "Última llamada", "Fuente", "Campaña", "Acepta emails", "Acepta textos", "ID CRM"]
  const rows = ids.map(id => byId.get(id)).filter(Boolean).map(c => {
    const d = last.get(c!.id)
    return [
      c!.firstName, c!.lastName, c!.email || "", c!.phone || "", c!.city || "",
      INT[interest.get(c!.id) || ""] || "",
      d ? d.toLocaleDateString("en-CA", { timeZone: TZ }) : "",
      c!.source || "", campaign,
      c!.doNotEmail ? "No" : "Sí", c!.doNotText ? "No" : "Sí",
      c!.id,
    ].map(esc).join(",")
  })
  const csv = "﻿" + [header.join(","), ...rows].join("\n")
  const name = (String(body.label || "lista").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-zA-Z0-9]+/g, "_").replace(/^_|_$/g, "") || "lista").slice(0, 60)
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${name}.csv"`,
    },
  })
}
