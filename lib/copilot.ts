/**
 * Copiloto de cierre — live objection coaching for dialer calls.
 *
 * Twilio's live transcription posts each finished phrase of the call to
 * /api/copilot/events. When the CLIENT finishes a phrase, Claude reads the
 * last part of the conversation plus the lead's CRM data and, if the client
 * raised an objection or hesitation (or a buying signal), writes a short card
 * for the agent: what to say, a question to move forward, a fact from the
 * CRM, and the next step. Cards are shown only to the agent; nothing is ever
 * spoken to the client. At hang-up, a summary is saved to the contact.
 */
import Anthropic from "@anthropic-ai/sdk"
import twilio from "twilio"
import { prisma } from "@/lib/prisma"
import { PROJECTS } from "@/lib/projects"

const MODEL = process.env.COPILOT_MODEL || "claude-opus-5-5"
const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY || "" })

export type CopilotCardData = {
  kind: "objection" | "step"
  label: string
  respond: string
  ask: string
  fact: string
  next: string
}

export type CopilotSummary = {
  resumen: string
  interes: string
  objeciones: string[]
  acuerdos: string[]
  siguientePaso: string
  fechaSugerida: string
}

// ─── Twilio live transcription ────────────────────────────────────────────────

function twilioClient() {
  if (!process.env.TWILIO_ACCOUNT_SID || !process.env.TWILIO_AUTH_TOKEN) return null
  return twilio(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN)
}

const HINTS = [
  "Catherine", "Sofía", "Brickell", "Doral", "Homestead", "Florida City", "Miramar",
  "Pembroke Pines", "Kendall", "Hialeah", "condo", "townhouse", "HOA", "FHA",
  "pre-aprobación", "preaprobación", "closing", "down payment", "pago inicial", "lender",
  "Parkside", "Domus", "House of Wellness", "Millenia Park", "GZ Tower",
].join(", ")

/**
 * Start Twilio's live transcription on the agent's browser call leg. On that
 * leg Twilio receives the agent's voice (inbound) and sends the client's voice
 * (outbound). COPILOT_SWAP_TRACKS=1 flips the mapping if a real call shows it
 * reversed.
 */
export async function startTranscription(sessionId: string, callSid: string, token: string) {
  const client = twilioClient()
  if (!client) throw new Error("Twilio no está configurado")
  const base = (process.env.NEXT_PUBLIC_APP_URL || "").replace(/\/$/, "")
  if (!base) throw new Error("NEXT_PUBLIC_APP_URL no está configurado")
  const opts: any = {
    name: `copiloto-${sessionId}`,
    track: "both_tracks",
    statusCallbackUrl: `${base}/api/copilot/events?s=${encodeURIComponent(sessionId)}&t=${encodeURIComponent(token)}`,
    statusCallbackMethod: "POST",
    languageCode: process.env.COPILOT_LANGUAGE || "es-US",
    partialResults: false,
    enableAutomaticPunctuation: true,
    hints: HINTS,
  }
  if (process.env.COPILOT_TRANSCRIPTION_ENGINE) opts.transcriptionEngine = process.env.COPILOT_TRANSCRIPTION_ENGINE
  if (process.env.COPILOT_SPEECH_MODEL) opts.speechModel = process.env.COPILOT_SPEECH_MODEL
  const t = await client.calls(callSid).transcriptions.create(opts)
  return t.sid
}

export async function stopTranscription(callSid: string, transcriptionSid: string) {
  const client = twilioClient()
  if (!client) return
  try {
    await client.calls(callSid).transcriptions(transcriptionSid).update({ status: "stopped" } as any)
  } catch { /* the call already ended → Twilio already stopped it */ }
}

/** Twilio track → who spoke. */
export function speakerForTrack(track: string): "agent" | "client" {
  const swap = process.env.COPILOT_SWAP_TRACKS === "1"
  const isInbound = /inbound/i.test(track || "")
  const agent = swap ? !isInbound : isInbound
  return agent ? "agent" : "client"
}

// ─── Context for Claude ───────────────────────────────────────────────────────

const money = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`

function monthlyPI(loan: number, ratePct = 7, years = 30) {
  const i = ratePct / 1200
  const n = years * 12
  return (loan * i) / (1 - Math.pow(1 + i, -n))
}

/** Example monthly payment for a price — clearly labeled an estimate. */
export function paymentExample(price: number) {
  const tax = (price * 0.018) / 12
  const ins = 225
  const fha = monthlyPI(price * 0.965) + tax + ins + (price * 0.965 * 0.0055) / 12 // + mortgage insurance
  const conv = monthlyPI(price * 0.8) + tax + ins
  return (
    `Casa de ${money(price)}: con FHA (3.5% de entrada, ${money(price * 0.035)}) ≈ ${money(fha)}/mes; ` +
    `con 20% de entrada (${money(price * 0.2)}) ≈ ${money(conv)}/mes. ` +
    `(Estimado con tasa de EJEMPLO 7% a 30 años, impuestos ~1.8%/año y seguro ~$225/mes; no es una oferta de préstamo.)`
  )
}

async function contactContext(contactId: string | null) {
  if (!contactId) return "Sin datos del contacto."
  const c: any = await prisma.contact.findUnique({ where: { id: contactId } }).catch(() => null)
  if (!c) return "Sin datos del contacto."
  const notes = await prisma.note.findMany({
    where: { contactId }, orderBy: { createdAt: "desc" }, take: 4, select: { content: true, createdAt: true },
  }).catch(() => [] as { content: string; createdAt: Date }[])
  const lines: string[] = []
  lines.push(`Nombre: ${[c.firstName, c.lastName].filter(Boolean).join(" ") || "—"}`)
  if (c.city) lines.push(`Ciudad: ${c.city}`)
  if (c.source) lines.push(`Fuente del lead: ${c.source}`)
  if (c.status) lines.push(`Estado en el CRM: ${c.status}`)
  if (c.buyerPurpose) lines.push(`Propósito: ${c.buyerPurpose}`)
  if (c.buyerPropertyType) lines.push(`Tipo de propiedad: ${c.buyerPropertyType}`)
  if (c.buyerLocation) lines.push(`Zona que busca: ${c.buyerLocation}`)
  if (c.buyerBedroomsMin) lines.push(`Habitaciones: ${c.buyerBedroomsMin}+`)
  if (c.buyerBudgetMin || c.buyerBudgetMax) {
    lines.push(`Presupuesto: ${c.buyerBudgetMin ? money(c.buyerBudgetMin) : "?"} – ${c.buyerBudgetMax ? money(c.buyerBudgetMax) : "?"}`)
    const p = c.buyerBudgetMax || c.buyerBudgetMin
    if (p && p >= 50000) lines.push(`Pago de ejemplo: ${paymentExample(p)}`)
  }
  if (c.buyerTimelineMonths) lines.push(`Plazo para comprar: ${c.buyerTimelineMonths} meses`)
  for (const n of notes) {
    lines.push(`Nota (${n.createdAt.toISOString().slice(0, 10)}): ${String(n.content).replace(/\s+/g, " ").slice(0, 300)}`)
  }
  return lines.join("\n")
}

const PROJECTS_TEXT = PROJECTS
  .filter(p => !/gu[ií]a/i.test(p.name))
  .map(p => `- ${p.name} (${p.place}): ${p.summary} ${p.highlight}`)
  .join("\n")

// ─── Prompts ──────────────────────────────────────────────────────────────────

const CARD_SYSTEM = `Eres el "Copiloto de cierre" de Catherine Gómez, realtor en el Sur de la Florida (Miami-Dade, Broward y Palm Beach), en una llamada telefónica EN VIVO con un cliente. Solo Catherine ve lo que escribes; el cliente nunca lo ve ni lo oye.

Tu trabajo: cuando el cliente acaba de expresar una objeción, una duda, una preocupación o una señal de compra, darle a Catherine en segundos qué decir para generar confianza y avanzar al siguiente paso.

Cuándo mostrar una tarjeta (show=true):
- Objeción o duda: precio, tasas/"prefiero esperar", "lo tengo que pensar", "lo hablo con mi esposo/a o familia", "ya tengo agente", "no estoy listo", pago inicial o crédito, "el mercado va a bajar", seguro/HOA/assessments de condos, riesgo de inversión, "¿y si no se renta?", comprar desde el extranjero, desconfianza, comisión.
- Señal de compra ("¿cuándo la puedo ver?", "¿cuánto necesito para empezar?") → kind="step" con el paso concreto para cerrar la cita.
- Si la última intervención del cliente es neutral (saludo, sí/no, datos sueltos) o la tarjeta ya se mostró para esa misma objeción sin información nueva → show=false (deja los demás campos vacíos).

Cómo escribir (frases habladas, cortas, para leer de un vistazo):
- label: nombre corto de la objeción o señal (máx. 5 palabras).
- respond: lo que Catherine puede decir, máx. 2 frases. Primero valida lo que siente el cliente, luego reencuadra con un beneficio para ÉL.
- ask: UNA pregunta abierta que descubra la razón real o avance.
- fact: un dato concreto SOLO del CONTEXTO que te doy (presupuesto, pago de ejemplo, proyectos). Si no hay uno útil, "". Nunca inventes precios, tasas, estadísticas ni propiedades.
- next: el siguiente paso concreto a proponer (cita, visita, precalificación con un lender, Zoom del proyecto, enviar opciones por WhatsApp), con una propuesta de día si aplica.
- Escribe en el idioma en que habla el cliente (español o inglés).

Reglas que nunca rompes:
- Nada de presión, urgencia falsa, escasez inventada ni manipulación. El objetivo es confianza.
- No prometas rentabilidad, valorización ni aprobación de préstamo. Todo número es "estimado".
- No des tasas de interés actuales como hecho; usa solo la "tasa de ejemplo" del contexto. Para dudas legales o de impuestos, sugiere un abogado o CPA.
- Vivienda justa (Fair Housing): nunca hables de escuelas, "zonas seguras", quién vive en un área, religión, nacionalidad, familia o cualquier grupo protegido. Describe zonas solo por precio, renta, trabajos y números.

PROYECTOS DE CATHERINE (puedes mencionarlos si encajan):
${PROJECTS_TEXT}`

const SUMMARY_SYSTEM = `Resumes llamadas de Catherine Gómez, realtor en el Sur de la Florida, para su CRM. Escribe en español, breve y concreto, solo con lo que se dijo en la transcripción (no inventes nada). La transcripción viene de reconocimiento de voz y puede tener errores.`

const CARD_SCHEMA = {
  type: "object",
  properties: {
    show: { type: "boolean" },
    kind: { type: "string", enum: ["objection", "step"] },
    label: { type: "string" },
    respond: { type: "string" },
    ask: { type: "string" },
    fact: { type: "string" },
    next: { type: "string" },
  },
  required: ["show", "kind", "label", "respond", "ask", "fact", "next"],
  additionalProperties: false,
}

const SUMMARY_SCHEMA = {
  type: "object",
  properties: {
    resumen: { type: "string" },
    interes: { type: "string", enum: ["alto", "medio", "bajo", "no interesado"] },
    objeciones: { type: "array", items: { type: "string" } },
    acuerdos: { type: "array", items: { type: "string" } },
    siguientePaso: { type: "string" },
    fechaSugerida: { type: "string" },
  },
  required: ["resumen", "interes", "objeciones", "acuerdos", "siguientePaso", "fechaSugerida"],
  additionalProperties: false,
}

/**
 * One JSON-returning Claude call. Uses structured outputs, low effort for
 * speed, the server-side refusal fallback, and a cached system prompt. If the
 * API rejects one of the newer request fields, retries once with the plain
 * request (JSON is then parsed from the text).
 */
async function askJson(system: string, user: string, schema: object, effort: "low" | "medium", maxTokens: number) {
  const full: any = {
    model: MODEL,
    max_tokens: maxTokens,
    system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }],
    messages: [{ role: "user", content: user }],
    output_config: { effort, format: { type: "json_schema", schema } },
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
  }
  let res: any
  try {
    res = await (anthropic.beta.messages.create as any)(full)
  } catch (e) {
    if (!(e instanceof Anthropic.BadRequestError)) throw e
    console.warn("[copilot] full request rejected, retrying plain:", (e as any)?.message)
    const { output_config, betas, fallbacks, ...plain } = full
    plain.messages = [{ role: "user", content: `${user}\n\nResponde SOLO con un objeto JSON con estas claves: ${Object.keys((schema as any).properties).join(", ")}.` }]
    res = await (anthropic.messages.create as any)(plain)
  }
  if (res?.stop_reason === "refusal") return null
  const text = (res?.content || []).filter((b: any) => b.type === "text").map((b: any) => b.text).join("")
  const m = text.match(/\{[\s\S]*\}/)
  if (!m) return null
  try { return JSON.parse(m[0]) } catch { return null }
}

// ─── Cards ────────────────────────────────────────────────────────────────────

const running = new Map<string, { again: boolean }>()

/**
 * Write a card for the latest client phrase. One at a time per call: if the
 * client says more while a card is being written, it runs once more after.
 */
export function queueCard(sessionId: string) {
  const r = running.get(sessionId)
  if (r) { r.again = true; return }
  const state = { again: false }
  running.set(sessionId, state)
  ;(async () => {
    try {
      do {
        state.again = false
        await makeCard(sessionId)
      } while (state.again)
    } catch (e) {
      console.error("[copilot] card failed:", (e as any)?.message || e)
    } finally {
      running.delete(sessionId)
    }
  })()
}

async function transcriptText(sessionId: string, take: number) {
  const lines = await prisma.copilotLine.findMany({
    where: { sessionId }, orderBy: { createdAt: "desc" }, take,
  })
  return lines.reverse().map(l => `${l.who === "agent" ? "Catherine" : "Cliente"}: ${l.text}`).join("\n")
}

async function makeCard(sessionId: string) {
  const s = await prisma.copilotSession.findUnique({ where: { id: sessionId } })
  if (!s || s.status !== "ACTIVE") return
  const [ctx, transcript, shown, liked] = await Promise.all([
    contactContext(s.contactId),
    transcriptText(sessionId, 16),
    prisma.copilotCard.findMany({ where: { sessionId }, orderBy: { createdAt: "asc" }, select: { data: true } }),
    prisma.copilotCard.findMany({ where: { liked: true }, orderBy: { createdAt: "desc" }, take: 6, select: { data: true } }),
  ])
  if (!transcript) return
  const label = (d: string) => { try { return JSON.parse(d).label } catch { return "" } }
  const likedText = liked.map(l => {
    try { const d = JSON.parse(l.data); return `- ${d.label}: "${d.respond}" / "${d.ask}"` } catch { return "" }
  }).filter(Boolean).join("\n")

  const user = [
    `CONTEXTO DEL CLIENTE (del CRM):\n${ctx}`,
    likedText ? `RESPUESTAS QUE A CATHERINE LE HAN FUNCIONADO (úsalas como estilo):\n${likedText}` : "",
    shown.length ? `TARJETAS YA MOSTRADAS EN ESTA LLAMADA: ${shown.map(x => label(x.data)).filter(Boolean).join("; ")}` : "",
    `TRANSCRIPCIÓN (las últimas frases, la más reciente al final):\n${transcript}`,
    `¿La última intervención del Cliente merece una tarjeta? Responde en JSON.`,
  ].filter(Boolean).join("\n\n")

  const out = await askJson(CARD_SYSTEM, user, CARD_SCHEMA, "low", 2000)
  if (!out?.show || !out.respond) return
  const data: CopilotCardData = {
    kind: out.kind === "step" ? "step" : "objection",
    label: String(out.label || "").slice(0, 80),
    respond: String(out.respond || "").slice(0, 600),
    ask: String(out.ask || "").slice(0, 300),
    fact: String(out.fact || "").slice(0, 400),
    next: String(out.next || "").slice(0, 300),
  }
  // Re-check: the call may have ended while Claude was writing.
  const still = await prisma.copilotSession.findUnique({ where: { id: sessionId }, select: { status: true } })
  if (still?.status !== "ACTIVE") return
  await prisma.copilotCard.create({ data: { sessionId, kind: data.kind, data: JSON.stringify(data) } })
}

// ─── Summary at hang-up ───────────────────────────────────────────────────────

export function formatSummaryNote(s: CopilotSummary) {
  const parts = [`🧠 Resumen del Copiloto (interés: ${s.interes})`, s.resumen]
  if (s.objeciones?.length) parts.push(`Objeciones: ${s.objeciones.join("; ")}`)
  if (s.acuerdos?.length) parts.push(`Acordado: ${s.acuerdos.join("; ")}`)
  if (s.siguientePaso) parts.push(`Siguiente paso: ${s.siguientePaso}${s.fechaSugerida ? ` (${s.fechaSugerida})` : ""}`)
  return parts.join("\n")
}

/**
 * End the session: stop the transcription, summarize, and save the summary as
 * a note on the contact. Safe to call twice — the second call returns the
 * summary already saved.
 */
export async function finishSession(sessionId: string, authorId?: string | null): Promise<CopilotSummary | null> {
  const s = await prisma.copilotSession.findUnique({ where: { id: sessionId } })
  if (!s) return null
  if (s.summary) { try { return JSON.parse(s.summary) } catch { return null } }
  const claimed = await prisma.copilotSession.updateMany({
    where: { id: sessionId, status: { in: ["ACTIVE", "ERROR"] } },
    data: { status: "ENDED" },
  })
  if (!claimed.count) return null // another request is already finishing it
  if (s.callSid && s.transcriptionSid) await stopTranscription(s.callSid, s.transcriptionSid)
  // Let the last phrase (spoken right before hang-up) arrive from Twilio.
  await new Promise(r => setTimeout(r, 2500))

  const transcript = await transcriptText(sessionId, 400)
  if (!transcript || transcript.split("\n").length < 2) return null
  const today = new Date().toLocaleDateString("es-US", { timeZone: "America/New_York", weekday: "long", year: "numeric", month: "long", day: "numeric" })
  const out = await askJson(
    SUMMARY_SYSTEM,
    `Hoy es ${today}.\n\nTRANSCRIPCIÓN DE LA LLAMADA:\n${transcript}\n\nDevuelve: resumen (2-3 frases), interes, objeciones (lista corta), acuerdos (lista corta), siguientePaso (concreto) y fechaSugerida (texto corto como "jueves 12 de diciembre" o "" si no aplica).`,
    SUMMARY_SCHEMA,
    "medium",
    4000,
  ).catch(e => { console.error("[copilot] summary failed:", e?.message || e); return null })
  if (!out?.resumen) return null
  const summary: CopilotSummary = {
    resumen: String(out.resumen),
    interes: String(out.interes || ""),
    objeciones: Array.isArray(out.objeciones) ? out.objeciones.map(String) : [],
    acuerdos: Array.isArray(out.acuerdos) ? out.acuerdos.map(String) : [],
    siguientePaso: String(out.siguientePaso || ""),
    fechaSugerida: String(out.fechaSugerida || ""),
  }
  await prisma.copilotSession.update({ where: { id: sessionId }, data: { summary: JSON.stringify(summary) } })
  if (s.contactId) {
    await prisma.note.create({
      data: { contactId: s.contactId, content: formatSummaryNote(summary), authorId: authorId || s.userId || undefined },
    }).catch(e => console.error("[copilot] note save failed:", e?.message || e))
  }
  return summary
}
