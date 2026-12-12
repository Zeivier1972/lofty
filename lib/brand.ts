import Anthropic from "@anthropic-ai/sdk"
import { prisma } from "@/lib/prisma"

/**
 * "Mi Marca" — Catherine's personal brand in one place.
 *
 * She answers a short questionnaire (her story, who she serves, what she does
 * differently, real proof points, values, words she uses / avoids). Claude
 * turns it into a brand guide (positioning, content pillars, tone, taglines,
 * signature phrases). Every AI writer in the CRM can read brandBlock() so
 * posts, ads, scripts and videos all sound like the same Catherine.
 *
 * The guide is built ONLY from her answers: nothing about her (years, sales,
 * awards, languages) is ever invented.
 */

const KEY = "brand_profile_v1"
const anthropic = new Anthropic()

export const BRAND_QUESTIONS = [
  { key: "story", label: "Tu historia", help: "¿Cómo llegaste a bienes raíces? ¿De dónde eres? ¿Qué te pasó que te marcó?" },
  { key: "why", label: "Por qué haces esto", help: "¿Qué te mueve? ¿Qué quieres lograr para tus clientes?" },
  { key: "clients", label: "Tus clientes ideales", help: "Ej.: inversionistas en Colombia que quieren su primer apartamento en Miami; familias de South Florida que compran casa nueva." },
  { key: "different", label: "Qué haces diferente", help: "¿Por qué te eligen a ti y no a otro agente? Sé concreta." },
  { key: "proof", label: "Tus pruebas reales", help: "Solo datos verdaderos: años de experiencia, ventas, idiomas, licencias, premios, historias de clientes. Lo que no pongas aquí, la IA nunca lo dirá." },
  { key: "values", label: "Tus valores", help: "Ej.: honestidad sin filtros, educar antes de vender, disponibilidad." },
  { key: "personality", label: "Tu personalidad al hablar", help: "Ej.: cálida, directa, con humor, muy de datos… ¿Tuteas? ¿Usas expresiones de tu país?" },
  { key: "always", label: "Palabras o frases que siempre usas", help: "Separadas por comas." },
  { key: "never", label: "Palabras o cosas que nunca dirías", help: "Ej.: \"oportunidad única\", promesas de rentabilidad, presión para comprar." },
  { key: "markets", label: "Tus mercados y proyectos", help: "Zonas y tipos de propiedad en los que te enfocas." },
] as const

export type BrandAnswers = Partial<Record<(typeof BRAND_QUESTIONS)[number]["key"], string>>

export interface BrandGuide {
  positioning: string            // one sentence: who I help, with what, how I'm different
  elevator: string               // 2-3 sentence bio in first person
  pillars: { name: string; description: string; ideas: string[] }[]
  toneIs: string[]
  toneIsNot: string[]
  taglines: string[]
  signaturePhrases: string[]
  avoid: string[]
  ctas: string[]
  proofPoints: string[]          // copied from her answers only
}

export interface BrandProfile {
  answers: BrandAnswers
  guide: BrandGuide | null
  updatedAt: string | null
}

export async function getBrand(): Promise<BrandProfile> {
  const row = await prisma.setting.findUnique({ where: { key: KEY } }).catch(() => null)
  if (!row?.value) return { answers: {}, guide: null, updatedAt: null }
  try {
    const v = JSON.parse(row.value)
    return { answers: v.answers || {}, guide: v.guide || null, updatedAt: row.updatedAt.toISOString() }
  } catch {
    return { answers: {}, guide: null, updatedAt: null }
  }
}

export async function saveBrand(answers: BrandAnswers, guide: BrandGuide | null): Promise<BrandProfile> {
  const value = JSON.stringify({ answers: cleanAnswers(answers), guide: guide ? cleanGuide(guide) : null })
  const row = await prisma.setting.upsert({ where: { key: KEY }, create: { key: KEY, value }, update: { value } })
  return { answers: cleanAnswers(answers), guide: guide ? cleanGuide(guide) : null, updatedAt: row.updatedAt.toISOString() }
}

function cleanAnswers(a: BrandAnswers): BrandAnswers {
  const out: BrandAnswers = {}
  for (const q of BRAND_QUESTIONS) {
    const v = String((a as any)?.[q.key] ?? "").trim().slice(0, 2000)
    if (v) out[q.key] = v
  }
  return out
}

const strList = (v: unknown, max: number, len = 300) =>
  (Array.isArray(v) ? v : []).map(x => String(x ?? "").trim().slice(0, len)).filter(Boolean).slice(0, max)

export function cleanGuide(g: any): BrandGuide {
  return {
    positioning: String(g?.positioning ?? "").trim().slice(0, 400),
    elevator: String(g?.elevator ?? "").trim().slice(0, 900),
    pillars: (Array.isArray(g?.pillars) ? g.pillars : []).slice(0, 5).map((p: any) => ({
      name: String(p?.name ?? "").trim().slice(0, 80),
      description: String(p?.description ?? "").trim().slice(0, 300),
      ideas: strList(p?.ideas, 5, 200),
    })).filter((p: { name: string }) => p.name),
    toneIs: strList(g?.toneIs, 8, 120),
    toneIsNot: strList(g?.toneIsNot, 8, 120),
    taglines: strList(g?.taglines, 6, 140),
    signaturePhrases: strList(g?.signaturePhrases, 10, 140),
    avoid: strList(g?.avoid, 12, 140),
    ctas: strList(g?.ctas, 6, 160),
    proofPoints: strList(g?.proofPoints, 10, 200),
  }
}

export function brandConfigured(): boolean {
  return !!process.env.ANTHROPIC_API_KEY
}

/** Turns her questionnaire into a brand guide. Throws on empty answers. */
export async function generateBrandGuide(answers: BrandAnswers): Promise<BrandGuide> {
  const a = cleanAnswers(answers)
  const filled = BRAND_QUESTIONS.filter(q => a[q.key])
  if (filled.length < 3) throw new Error("Responde al menos 3 preguntas (las más importantes: tu historia, tus clientes y qué haces diferente).")

  const text = filled.map(q => `## ${q.label}\n${a[q.key]}`).join("\n\n")
  const msg = await anthropic.messages.create({
    model: "claude-sonnet-4-6",
    max_tokens: 2500,
    system: `Eres estratega de marca personal para agentes inmobiliarios. Trabajas para Catherine Gomez, Realtor con licencia en Florida, cuya audiencia es bilingüe (español primero): inversionistas latinoamericanos y compradores locales de South Florida.

Con SUS respuestas construyes su guía de marca personal. Reglas estrictas:
- Usa SOLO lo que ella escribió. No inventes años de experiencia, cantidad de ventas, premios, idiomas, títulos, clientes ni resultados. Si algo no está, no lo pongas.
- "proofPoints" son copias fieles (puedes acortarlas) de datos reales que ella dio en "Tus pruebas reales" u otras respuestas. Si no dio ninguno, devuelve [].
- Nada de promesas de rentabilidad, valorización o ganancias. Cumple vivienda justa: no hables de qué tipo de personas "deberían" vivir en un lugar.
- Escribe en español latino natural, en primera persona cuando sea su voz ("elevator", taglines, frases, CTAs).
- Que suene a una persona real y distinta, no a una agencia. Evita clichés como "tu sueño hecho realidad", "oportunidad única", "experiencia de lujo".
- Los pilares son 3 a 5 temas de contenido que repetirá cada semana; cada uno con 3 a 5 ideas concretas de publicaciones o reels.

Devuelve SOLO un JSON con esta forma:
{"positioning":"una frase: a quién ayudo, con qué, y por qué soy diferente","elevator":"bio de 2-3 frases en primera persona","pillars":[{"name":"","description":"","ideas":[""]}],"toneIs":["así sueno"],"toneIsNot":["así no sueno"],"taglines":["3-6 frases cortas de firma"],"signaturePhrases":["expresiones suyas para repetir"],"avoid":["palabras/temas a evitar"],"ctas":["3-6 llamados a la acción en su voz"],"proofPoints":["datos reales que dio"]}`,
    messages: [{ role: "user", content: `RESPUESTAS DE CATHERINE:\n\n${text}` }],
  })
  const out = msg.content.map(c => (c.type === "text" ? c.text : "")).join("")
  const json = out.slice(out.indexOf("{"), out.lastIndexOf("}") + 1)
  try {
    return cleanGuide(JSON.parse(json))
  } catch {
    throw new Error("La IA no devolvió una guía válida. Inténtalo de nuevo.")
  }
}

/**
 * The brand, as a prompt block for any AI writer. Empty string when she
 * hasn't built her guide yet, so callers can always append it.
 */
export async function brandBlock(): Promise<string> {
  const { answers, guide } = await getBrand()
  if (!guide) return ""
  const lines = [
    "MARCA PERSONAL DE CATHERINE (manda sobre cualquier otra descripción de ella en estas instrucciones):",
    guide.positioning && `Posicionamiento: ${guide.positioning}`,
    guide.elevator && `Quién es: ${guide.elevator}`,
    answers.clients && `Sus clientes ideales: ${answers.clients}`,
    guide.pillars.length && `Pilares de contenido: ${guide.pillars.map(p => `${p.name} (${p.description})`).join("; ")}`,
    guide.toneIs.length && `Su tono ES: ${guide.toneIs.join(", ")}`,
    guide.toneIsNot.length && `Su tono NO ES: ${guide.toneIsNot.join(", ")}`,
    guide.signaturePhrases.length && `Expresiones suyas (úsalas con moderación, no todas a la vez): ${guide.signaturePhrases.join(" | ")}`,
    guide.avoid.length && `Nunca uses: ${guide.avoid.join(", ")}`,
    guide.ctas.length && `Llamados a la acción en su voz: ${guide.ctas.join(" | ")}`,
    guide.proofPoints.length
      ? `Datos reales sobre ella que puedes citar (SOLO estos; no inventes otros): ${guide.proofPoints.join(" | ")}`
      : "No cites años de experiencia, cifras de ventas ni premios de Catherine: no hay datos confirmados.",
  ]
  return lines.filter(Boolean).join("\n")
}
