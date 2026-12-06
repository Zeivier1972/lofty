import { createHash, randomBytes, timingSafeEqual } from "crypto"
import { prisma } from "@/lib/prisma"
import { getHoyItems } from "@/lib/hoy"
import { buildContactSummary } from "@/lib/contact-summary"

// Muse (Meta) custom connector: an MCP server at /api/mcp so Catherine can ask
// Muse about her CRM ("¿a quién llamo hoy?"). Access is one secret key she
// creates in Settings; only its SHA-256 is stored. Muse can read and can add a
// note or a task — it can never text, email, call or delete anything.

const KEY = "muse_connector_token"

type Stored = { hash: string; userId: string | null; createdAt: string }

const sha = (s: string) => createHash("sha256").update(s).digest("hex")

export async function getConnectorInfo(): Promise<{ connected: boolean; createdAt: string | null }> {
  const row = await prisma.setting.findUnique({ where: { key: KEY } }).catch(() => null)
  if (!row) return { connected: false, createdAt: null }
  try { return { connected: true, createdAt: (JSON.parse(row.value) as Stored).createdAt } } catch { return { connected: false, createdAt: null } }
}

/** New key (shown once). Replaces any previous key, which stops working. */
export async function createConnectorToken(userId: string | null): Promise<string> {
  const token = `cgr_${randomBytes(32).toString("base64url")}`
  const value = JSON.stringify({ hash: sha(token), userId, createdAt: new Date().toISOString() } satisfies Stored)
  await prisma.setting.upsert({ where: { key: KEY }, update: { value }, create: { key: KEY, value } })
  return token
}

export async function revokeConnectorToken(): Promise<void> {
  await prisma.setting.delete({ where: { key: KEY } }).catch(() => {})
}

/** The user the key belongs to, or undefined if the bearer token is not valid. */
export async function verifyConnectorToken(authHeader: string | null): Promise<{ userId: string | null } | undefined> {
  const token = (authHeader || "").replace(/^Bearer\s+/i, "").trim()
  if (!token) return undefined
  const row = await prisma.setting.findUnique({ where: { key: KEY } }).catch(() => null)
  if (!row) return undefined
  let stored: Stored
  try { stored = JSON.parse(row.value) } catch { return undefined }
  const a = Buffer.from(sha(token), "hex")
  const b = Buffer.from(stored.hash || "", "hex")
  if (a.length !== b.length || !timingSafeEqual(a, b)) return undefined
  return { userId: stored.userId }
}

// ── Tools ─────────────────────────────────────────────────────────────────────

type Tool = {
  name: string
  description: string
  inputSchema: Record<string, unknown>
  run: (args: any, ctx: { userId: string | null }) => Promise<unknown>
}

const name = (c: { firstName: string; lastName: string | null }) => `${c.firstName} ${c.lastName || ""}`.trim()
const fmtDate = (d: Date) => d.toLocaleString("es-US", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "America/New_York" })

async function findContact(ref: string) {
  const q = String(ref || "").trim()
  if (!q) return null
  const byId = await prisma.contact.findUnique({ where: { id: q }, select: { id: true, firstName: true, lastName: true } }).catch(() => null)
  if (byId) return byId
  const matches = await searchContacts(q, 2)
  return matches.length === 1 ? { id: matches[0].id, firstName: matches[0].firstName, lastName: matches[0].lastName } : null
}

async function searchContacts(q: string, take = 10) {
  const digits = q.replace(/\D/g, "")
  const words = q.split(/\s+/).filter(Boolean)
  const OR: any[] = [
    { email: { contains: q, mode: "insensitive" } },
    ...(digits.length >= 4 ? [{ phone: { contains: digits.slice(-7) } }] : []),
    words.length >= 2
      ? { AND: [{ firstName: { contains: words[0], mode: "insensitive" } }, { lastName: { contains: words.slice(1).join(" "), mode: "insensitive" } }] }
      : { OR: [{ firstName: { contains: q, mode: "insensitive" } }, { lastName: { contains: q, mode: "insensitive" } }] },
  ]
  return prisma.contact.findMany({
    where: { isArchived: false, OR },
    select: { id: true, firstName: true, lastName: true, phone: true, email: true, status: true, leadScore: true, source: true, lastContacted: true },
    orderBy: { updatedAt: "desc" },
    take,
  })
}

export const TOOLS: Tool[] = [
  {
    name: "hoy",
    description: "Lista de Hoy: a quién contactar ahora (leads nuevos sin llamar, personas que respondieron, leads calientes, tareas y citas de hoy), en orden de prioridad. Today's who-to-contact list.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    run: async (_a, ctx) => {
      const items = await getHoyItems(ctx.userId || undefined)
      const label = { new: "Lead nuevo", replied: "Respondió", hot: "Caliente", task: "Tarea", appt: "Cita" } as const
      return {
        total: items.length,
        items: items.slice(0, 40).map(i => ({ tipo: label[i.kind], nombre: i.name, contactId: i.contactId, telefono: i.phone, motivo: i.reason })),
      }
    },
  },
  {
    name: "buscar_contacto",
    description: "Buscar contactos por nombre, teléfono o email. Search contacts by name, phone or email.",
    inputSchema: { type: "object", properties: { query: { type: "string", description: "Nombre, teléfono o email" } }, required: ["query"], additionalProperties: false },
    run: async a => {
      const rows = await searchContacts(String(a.query || ""))
      return rows.map(c => ({
        contactId: c.id, nombre: name(c), telefono: c.phone, email: c.email, estado: c.status,
        score: c.leadScore, fuente: c.source, ultimoContacto: c.lastContacted ? fmtDate(c.lastContacted) : null,
      }))
    },
  },
  {
    name: "resumen_contacto",
    description: "Resumen de un contacto (quién es, de dónde vino, último mensaje, próximo paso), sus últimas notas y sus próximas tareas. Pasa el contactId o el nombre completo.",
    inputSchema: { type: "object", properties: { contacto: { type: "string", description: "contactId o nombre completo" } }, required: ["contacto"], additionalProperties: false },
    run: async a => {
      const c = await findContact(a.contacto)
      if (!c) return { error: "No encontré un único contacto con ese nombre. Usa buscar_contacto primero." }
      const [summary, notes, tasks, full] = await Promise.all([
        buildContactSummary(c.id),
        prisma.note.findMany({ where: { contactId: c.id }, orderBy: { createdAt: "desc" }, take: 5, select: { content: true, createdAt: true } }),
        prisma.task.findMany({ where: { contactId: c.id, status: { in: ["PENDING", "IN_PROGRESS"] } }, orderBy: { dueDate: "asc" }, take: 5, select: { title: true, dueDate: true } }),
        prisma.contact.findUnique({ where: { id: c.id }, select: { phone: true, email: true, status: true, leadScore: true } }),
      ])
      return {
        contactId: c.id, nombre: name(c), telefono: full?.phone, email: full?.email, estado: full?.status, score: full?.leadScore,
        resumen: summary?.text, proximoPaso: summary?.nextStep,
        notas: notes.map(n => ({ fecha: fmtDate(n.createdAt), texto: n.content.slice(0, 500) })),
        tareas: tasks.map(t => ({ titulo: t.title, vence: t.dueDate ? fmtDate(t.dueDate) : null })),
      }
    },
  },
  {
    name: "mensajes_sin_leer",
    description: "Mensajes recibidos sin leer (SMS, WhatsApp, Messenger, Instagram, email), el más reciente por persona. Unread inbound messages.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    run: async () => {
      const sel = { contactId: true, body: true, createdAt: true } as const
      const unread = { direction: "INBOUND", isRead: false, contactId: { not: null } }
      const [sms, wa, fb, ig, mail] = await Promise.all([
        prisma.sMSMessage.findMany({ where: unread, select: sel, orderBy: { createdAt: "desc" }, take: 50 }),
        prisma.whatsAppMessage.findMany({ where: unread, select: sel, orderBy: { createdAt: "desc" }, take: 50 }),
        prisma.facebookMessage.findMany({ where: unread, select: sel, orderBy: { createdAt: "desc" }, take: 50 }),
        prisma.instagramMessage.findMany({ where: unread, select: sel, orderBy: { createdAt: "desc" }, take: 50 }),
        prisma.email.findMany({ where: { direction: "INBOUND", status: "RECEIVED", contactId: { not: null } }, select: { contactId: true, subject: true, createdAt: true }, orderBy: { createdAt: "desc" }, take: 50 }),
      ])
      const latest = new Map<string, { canal: string; texto: string; at: Date }>()
      const add = (canal: string, rows: { contactId: string | null; text: string; createdAt: Date }[]) => {
        for (const r of rows) {
          if (!r.contactId) continue
          const cur = latest.get(r.contactId)
          if (!cur || r.createdAt > cur.at) latest.set(r.contactId, { canal, texto: r.text, at: r.createdAt })
        }
      }
      add("SMS", sms.map(m => ({ contactId: m.contactId, text: m.body, createdAt: m.createdAt })))
      add("WhatsApp", wa.map(m => ({ contactId: m.contactId, text: m.body, createdAt: m.createdAt })))
      add("Messenger", fb.map(m => ({ contactId: m.contactId, text: m.body, createdAt: m.createdAt })))
      add("Instagram", ig.map(m => ({ contactId: m.contactId, text: m.body, createdAt: m.createdAt })))
      add("Email", mail.map(m => ({ contactId: m.contactId, text: m.subject, createdAt: m.createdAt })))
      const ids = Array.from(latest.keys())
      const contacts = await prisma.contact.findMany({ where: { id: { in: ids } }, select: { id: true, firstName: true, lastName: true } })
      return contacts
        .map(c => ({ c, m: latest.get(c.id)! }))
        .sort((x, y) => y.m.at.getTime() - x.m.at.getTime())
        .map(({ c, m }) => ({ contactId: c.id, nombre: name(c), canal: m.canal, mensaje: m.texto.slice(0, 300), recibido: fmtDate(m.at) }))
    },
  },
  {
    name: "agenda",
    description: "Citas de los próximos días (por defecto hoy y mañana). Upcoming appointments.",
    inputSchema: { type: "object", properties: { dias: { type: "number", description: "Cuántos días hacia adelante (1-14)" } }, additionalProperties: false },
    run: async a => {
      const days = Math.min(Math.max(Number(a.dias) || 2, 1), 14)
      const start = new Date(); start.setHours(0, 0, 0, 0)
      const end = new Date(start.getTime() + days * 86400000)
      const appts = await prisma.appointment.findMany({
        where: { startTime: { gte: start, lt: end }, status: { in: ["SCHEDULED", "CONFIRMED"] } },
        orderBy: { startTime: "asc" },
        include: { contact: { select: { id: true, firstName: true, lastName: true, phone: true } } },
        take: 50,
      })
      return appts.map((x: any) => ({
        cuando: fmtDate(x.startTime), titulo: x.title, lugar: x.location || null,
        contacto: x.contact ? name(x.contact) : null, contactId: x.contact?.id || null, telefono: x.contact?.phone || null,
      }))
    },
  },
  {
    name: "pipeline",
    description: "Resumen del pipeline: cuántos negocios hay en cada etapa, valor y comisión estimada. Pipeline summary.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    run: async () => {
      const [pipeline, pctRow] = await Promise.all([
        prisma.pipeline.findFirst({
          where: { isDefault: true },
          include: { stages: { orderBy: { order: "asc" }, include: { leads: { select: { value: true, commissionPct: true } } } } },
        }),
        prisma.setting.findUnique({ where: { key: "pipeline_commission_pct" } }).catch(() => null),
      ])
      if (!pipeline) return { error: "No hay pipeline" }
      const def = Number(pctRow?.value) > 0 ? Number(pctRow!.value) : 3
      return {
        comisionNormal: `${def}%`,
        etapas: pipeline.stages.map(s => {
          const valor = s.leads.reduce((t, l) => t + (l.value || 0), 0)
          const comision = s.leads.reduce((t, l) => t + (l.value || 0) * ((l.commissionPct && l.commissionPct > 0) ? l.commissionPct : def) / 100, 0)
          return { etapa: s.name, negocios: s.leads.length, valor: Math.round(valor), comisionEstimada: Math.round(comision) }
        }),
      }
    },
  },
  {
    name: "agregar_nota",
    description: "Agregar una nota a un contacto (por ejemplo, lo que se habló en una llamada). Add a note to a contact.",
    inputSchema: {
      type: "object",
      properties: { contacto: { type: "string", description: "contactId o nombre completo" }, nota: { type: "string" } },
      required: ["contacto", "nota"], additionalProperties: false,
    },
    run: async (a, ctx) => {
      const c = await findContact(a.contacto)
      if (!c) return { error: "No encontré un único contacto con ese nombre. Usa buscar_contacto primero." }
      const text = String(a.nota || "").trim().slice(0, 4000)
      if (!text) return { error: "La nota está vacía" }
      await prisma.note.create({ data: { content: `${text}\n\n— vía Muse`, contactId: c.id, ...(ctx.userId ? { authorId: ctx.userId } : {}) } })
      await prisma.activity.create({ data: { type: "NOTE_ADDED", title: "Nota agregada desde Muse", description: text.slice(0, 120), contactId: c.id } }).catch(() => {})
      return { ok: true, contacto: name(c) }
    },
  },
  {
    name: "crear_tarea",
    description: "Crear una tarea o recordatorio (por ejemplo, 'llamar a Ana el viernes'). Create a task. fecha en formato AAAA-MM-DD.",
    inputSchema: {
      type: "object",
      properties: {
        titulo: { type: "string" },
        fecha: { type: "string", description: "AAAA-MM-DD (opcional, por defecto hoy)" },
        contacto: { type: "string", description: "contactId o nombre completo (opcional)" },
        tipo: { type: "string", enum: ["CALL", "FOLLOW_UP", "EMAIL", "MEETING"], description: "Por defecto FOLLOW_UP" },
      },
      required: ["titulo"], additionalProperties: false,
    },
    run: async (a, ctx) => {
      const title = String(a.titulo || "").trim().slice(0, 200)
      if (!title) return { error: "Falta el título" }
      let contactId: string | null = null
      let who: string | null = null
      if (a.contacto) {
        const c = await findContact(a.contacto)
        if (!c) return { error: "No encontré un único contacto con ese nombre. Usa buscar_contacto primero." }
        contactId = c.id; who = name(c)
      }
      const due = /^\d{4}-\d{2}-\d{2}$/.test(String(a.fecha || "")) ? new Date(`${a.fecha}T14:00:00Z`) : new Date()
      const type = ["CALL", "FOLLOW_UP", "EMAIL", "MEETING"].includes(a.tipo) ? a.tipo : "FOLLOW_UP"
      await prisma.task.create({
        data: { title, type, dueDate: due, contactId, description: "Creada desde Muse", ...(ctx.userId ? { assignedToId: ctx.userId } : {}) },
      })
      return { ok: true, titulo: title, contacto: who, vence: fmtDate(due) }
    },
  },
]
