/**
 * Ad Variations: write 6–20 Facebook/Instagram ad variations (hook, primary
 * text, headline, description, CTA, image idea) for one project or a custom
 * offer, and rank them using what has actually worked for Catherine before —
 * the best-performing organic posts and the ad campaigns that brought leads
 * and appointments. The ranking is an AI estimate, never a promise.
 */
import OpenAI from "openai"
import { prisma } from "@/lib/prisma"
import { PROJECTS, projectUrl } from "@/lib/projects"
import { projectKnowledgeFor } from "@/lib/project-knowledge"
import { buildAttributionReport } from "@/lib/attribution-report"
import { brandBlock } from "@/lib/brand"
import { getMetaAdInsights, rankAds, type MetaAdResult } from "@/lib/meta-ad-insights"
import { getCompetitorAds, competitorBlock, competitorTerms, diverseAds, type CompetitorAd } from "@/lib/meta-ad-library"
import { keywordsFor, keywordBlock, type KeywordTrend } from "@/lib/buyer-keywords"

const SITE = process.env.NEXT_PUBLIC_APP_URL || "https://www.catherinegomezrealtor.com"

export const AD_AUDIENCES: Record<string, string> = {
  international: "Inversionistas internacionales de Latinoamérica que compran en Miami/Orlando a distancia",
  colombia: "Inversionistas que viven en Colombia y quieren comprar en EE. UU. a distancia",
  local: "Compradores que ya viven en Florida y buscan su primera vivienda o mudarse",
  hispanic_us: "Hispanohablantes que viven en EE. UU. y quieren invertir en bienes raíces",
  english: "English-speaking investors in the US and Canada",
}

/** Meta's own call-to-action button names. */
export const AD_CTAS = ["LEARN_MORE", "SIGN_UP", "BOOK_NOW", "CONTACT_US", "GET_QUOTE", "SEND_WHATSAPP_MESSAGE", "APPLY_NOW", "DOWNLOAD"] as const

export type AdVariation = {
  angle: string
  hook: string
  primaryText: string
  headline: string
  description: string
  cta: string
  imageIdea: string
  score: number
  why: string
}

export type AdInput = {
  projectHref?: string | null
  custom?: string | null
  audience: string
  count: number
  language: "es" | "en"
  goal?: string | null
  /** Competitor ads Catherine pasted from the Ad Library (optional). */
  competitorText?: string | null
  /** Search the Ad Library again instead of using the 12-hour cache. */
  freshCompetitors?: boolean
}

/** What has worked before, in a few lines the model can learn from. */
export async function performanceContext(): Promise<{ text: string; posts: number; campaigns: number; metaAds: number; metaError?: string }> {
  const since = new Date(Date.now() - 120 * 86400000)
  const posts = await prisma.socialPost.findMany({
    where: { status: "PUBLISHED", publishedAt: { gte: since } },
    select: { platform: true, content: true, reach: true, likes: true, comments: true, shares: true },
    orderBy: { publishedAt: "desc" },
    take: 300,
  })
  const scored = posts
    .map(p => ({ ...p, eng: (p.likes || 0) + 2 * (p.comments || 0) + 3 * (p.shares || 0) }))
    .filter(p => p.eng > 0)
    .sort((a, b) => b.eng - a.eng)
  const top = scored.slice(0, 6)
  const bottom = scored.length > 12 ? scored.slice(-3) : []

  let campaigns: { display: string; leads: number; appointments: number; clients: number }[] = []
  try {
    const rep = await buildAttributionReport("365")
    campaigns = (rep.adCampaigns || []).filter((c: any) => c.leads > 0).slice(0, 8)
  } catch (e) {
    console.error("[ad-variations] attribution:", (e as Error).message)
  }

  const meta = await getMetaAdInsights()
  const { best, worst } = rankAds(meta.ads)

  const clip = (s: string) => s.replace(/\s+/g, " ").slice(0, 220)
  const money = (n: number) => "$" + n.toFixed(2)
  const adLine = (a: MetaAdResult) =>
    `- "${a.adName}" (campaña ${a.campaign}): gastó ${money(a.spend)}, ${a.leads} prospectos` +
    (a.cpl != null ? `, costo por prospecto ${money(a.cpl)}` : "") +
    `, CTR ${a.ctr.toFixed(2)}%` +
    (a.hookRate != null ? `, hook rate (vieron 3 s) ${a.hookRate.toFixed(1)}%` : "") +
    (a.text ? `. Texto: "${clip(a.text)}"` : "")
  const lines: string[] = []
  if (best.length) {
    lines.push("ANUNCIOS REALES EN META, LOS MEJORES (últimos 90 días; datos de Meta, la fuente más importante):")
    for (const a of best) lines.push(adLine(a))
  }
  if (worst.length) {
    lines.push("ANUNCIOS REALES EN META, LOS PEORES (evita lo que tienen en común):")
    for (const a of worst) lines.push(adLine(a))
  }
  if (top.length) {
    lines.push("PUBLICACIONES CON MÁS INTERACCIÓN (últimos 4 meses):")
    for (const p of top) lines.push(`- [${p.platform}] ${p.likes || 0} likes, ${p.comments || 0} comentarios, ${p.shares || 0} compartidos, alcance ${p.reach ?? "?"}: "${clip(p.content)}"`)
  }
  if (bottom.length) {
    lines.push("PUBLICACIONES CON MENOS INTERACCIÓN:")
    for (const p of bottom) lines.push(`- [${p.platform}] ${p.likes || 0} likes, ${p.comments || 0} comentarios: "${clip(p.content)}"`)
  }
  if (campaigns.length) {
    lines.push("CAMPAÑAS DE ANUNCIOS Y LO QUE TRAJERON (último año, del CRM):")
    for (const c of campaigns) lines.push(`- ${c.display}: ${c.leads} prospectos, ${c.appointments} citas, ${c.clients} clientes`)
  }
  return { text: lines.join("\n"), posts: top.length, campaigns: campaigns.length, metaAds: meta.ads.length, metaError: meta.error }
}

function facts(input: AdInput): { text: string; link: string; name: string } {
  const p = input.projectHref ? PROJECTS.find(x => x.href === input.projectHref) : null
  if (p) {
    const book = p.href === "/parkside" ? `${SITE}/parkside/colombia/agendar` : `${SITE}/book`
    return { text: projectKnowledgeFor(p.href, book), link: projectUrl(p), name: p.name }
  }
  return { text: `OFERTA (escrita por Catherine; no inventes datos fuera de esto):\n${(input.custom || "").slice(0, 3000)}`, link: `${SITE}/book`, name: "Oferta personalizada" }
}

export type CompetitorSummary = { page: string; daysRunning: number; text: string; snapshotUrl: string }

export async function generateAdVariations(input: AdInput): Promise<{
  variations: AdVariation[]
  link: string
  name: string
  basedOn: { posts: number; campaigns: number; metaAds: number; metaError: string | null; competitors: number; competitorError: string | null; pasted: boolean; keywords: number }
  competitors: CompetitorSummary[]
  keywords: KeywordTrend[]
}> {
  const f = facts(input)
  const [perf, comp] = await Promise.all([
    performanceContext(),
    getCompetitorAds(competitorTerms(`${f.name}\n${f.text}`, input.language), !!input.freshCompetitors).catch((e): { ads: CompetitorAd[]; error?: string } => ({ ads: [], error: (e as Error).message })),
  ])
  const pasted = (input.competitorText || "").trim().slice(0, 4000)
  const compText = [
    competitorBlock(comp.ads),
    pasted ? `ANUNCIOS DE LA COMPETENCIA QUE CATHERINE COPIÓ DE LA BIBLIOTECA DE ANUNCIOS:\n${pasted}` : "",
  ].filter(Boolean).join("\n\n")
  const keywords = keywordsFor(input.audience, input.language)
  const kwText = keywordBlock(keywords)
  const brand = await brandBlock().catch(() => "")
  const count = Math.max(4, Math.min(20, Math.round(input.count || 12)))
  const audience = AD_AUDIENCES[input.audience] || AD_AUDIENCES.international
  const lang = input.language === "en" ? "inglés (en-US)" : "español latino neutro"

  const system = `Eres el redactor de anuncios de Facebook e Instagram de Catherine Gomez, Realtor con licencia en Florida (N.º 3320405; nunca escribas el número con "#", Facebook e Instagram lo vuelven hashtag), especialista en preconstrucción en Miami y Orlando.
Escribe ${count} variaciones de anuncio DISTINTAS entre sí, en ${lang}, para: ${audience}.
Cada variación usa un ÁNGULO diferente (por ejemplo: precio de entrada, plan de pagos, ubicación, estilo de vida, proceso fácil a distancia, confianza/licencia, escasez real, comparación de mercado, pregunta directa, historia corta). No repitas el mismo gancho con otras palabras.

REGLAS (obligatorias):
- Usa SOLO los datos de la sección DATOS. No inventes precios, fechas, rentabilidad, ocupación ni ingresos. Nunca prometas ganancias ni "renta garantizada" salvo que los DATOS lo digan literalmente.
- Vivienda justa (Fair Housing / categoría especial de Meta "Vivienda"): describe la propiedad, la ubicación y los números. No menciones ni excluyas a nadie por raza, color, religión, sexo, discapacidad, situación familiar, nacionalidad u origen. Nada de "ideal para familias", "perfecto para jóvenes", "barrio seguro" ni similares.
- Escasez solo si es verdadera según los DATOS.
- Límites de Meta: primaryText máximo 400 caracteres y que las primeras ~125 enganchen solas; headline máximo 40 caracteres; description máximo 30 caracteres.
- hook = la primera línea del primaryText (también sirve como texto sobre la imagen o primeros 2 segundos de un Reel).
- cta = uno de: ${AD_CTAS.join(", ")}.
- imageIdea = una idea de imagen o video corto, en español, sin texto dentro de la imagen. Para un proyecto, prefiere escenas de estilo de vida, la zona o el interior; no "inventes" la fachada del edificio.
- Un emoji como máximo por variación.

PUNTAJE (estimación, no promesa):
- score de 1 a 10 = qué tan probable es que esta variación consiga prospectos BARATOS, comparada con las otras, según lo que ha funcionado antes (sección RESULTADOS) y buenas prácticas de anuncios de bienes raíces.
- Los ANUNCIOS REALES EN META pesan más que las publicaciones orgánicas: un anuncio con bajo costo por prospecto es la mejor prueba de qué gancho y ángulo funciona con este público. Varias variaciones deben partir de los ángulos y la estructura de los mejores anuncios (sin copiar su texto) y ninguna debe parecerse a los peores. Un hook rate alto significa que la primera línea o los primeros 2 segundos enganchan.
- why = una frase corta y concreta de por qué ese puntaje, citando el resultado previo que se parece cuando lo haya. Si no hay resultados previos, dilo ("sin datos previos; basado en buenas prácticas").

COMPETENCIA (si hay sección COMPETENCIA):
- Estudia qué ángulos, ganchos y estructuras usan los anuncios que llevan más tiempo corriendo y en qué se repiten. Úsalo como inspiración de ángulo y formato, nunca como fuente de datos.
- NUNCA copies su texto, frases, nombres de marca, de edificios ni de agentes. Ningún precio, cifra ni promesa de la competencia: los datos salen SOLO de DATOS.
- Cuando una variación se inspire en un patrón de la competencia, dilo en why (p. ej. "patrón de pregunta directa que usan 3 anuncios de la competencia con 60+ días").

BÚSQUEDAS EN GOOGLE (si hay sección BÚSQUEDAS):
- Son las frases exactas que este público escribe en Google, con su volumen mensual (estimación de Google). Úsalas para hablar con las palabras del comprador: al menos la mitad de las variaciones deben llevar una de estas frases (o una forma natural de ella) en el hook o el headline.
- Prioriza las de más volumen y las marcadas SUBIENDO: es lo que más gente está buscando en estas semanas.
- Escríbelas de forma natural, nunca una lista de palabras clave ni dos frases forzadas en la misma oración. Solo si encajan con los DATOS (no hables de "casas" si el proyecto son condos, ni de Orlando si es Miami).
- Cuando una variación use una búsqueda, dilo en why (p. ej. "usa 'condos en miami', 4,400 búsquedas/mes, subiendo en enero").

Responde SOLO JSON: {"variations":[{"angle","hook","primaryText","headline","description","cta","imageIdea","score","why"}]}`

  const user = `DATOS:\n${f.text}\n\nEnlace del anuncio: ${f.link}\n${input.goal ? `Objetivo de Catherine: ${input.goal}\n` : ""}\nRESULTADOS:\n${perf.text || "(todavía no hay resultados guardados en el CRM)"}${compText ? `\n\nCOMPETENCIA:\n${compText}` : ""}${kwText ? `\n\nBÚSQUEDAS:\n${kwText}` : ""}`

  const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY || "" })
  const r = await client.chat.completions.create({
    model: "gpt-4o",
    temperature: 0.9,
    response_format: { type: "json_object" },
    messages: [{ role: "system", content: brand ? `${system}\n\n${brand}` : system }, { role: "user", content: user }],
  })
  const raw = JSON.parse(r.choices[0]?.message?.content || "{}")
  const list: any[] = Array.isArray(raw.variations) ? raw.variations : []
  const s = (v: any, max: number) => String(v ?? "").trim().slice(0, max)
  const variations: AdVariation[] = list.map(v => ({
    angle: s(v.angle, 60),
    hook: s(v.hook, 200),
    primaryText: s(v.primaryText, 600),
    headline: s(v.headline, 60),
    description: s(v.description, 60),
    cta: (AD_CTAS as readonly string[]).includes(String(v.cta)) ? String(v.cta) : "LEARN_MORE",
    imageIdea: s(v.imageIdea, 400),
    score: Math.max(1, Math.min(10, Math.round(Number(v.score) || 5))),
    why: s(v.why, 240),
  })).filter(v => v.primaryText && v.headline)
    .sort((a, b) => b.score - a.score)

  return { variations, link: f.link, name: f.name, basedOn: {
      posts: perf.posts,
      campaigns: perf.campaigns,
      metaAds: perf.metaAds,
      metaError: perf.metaError ?? null,
      competitors: comp.ads.length,
      competitorError: comp.ads.length ? null : comp.error ?? null,
      pasted: !!pasted,
      keywords: keywords.length,
    },
    keywords,
    competitors: diverseAds(comp.ads).slice(0, 8).map(a => ({ page: a.page, daysRunning: a.daysRunning, text: a.text.slice(0, 300), snapshotUrl: a.snapshotUrl })),
  }
}
