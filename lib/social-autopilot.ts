/**
 * Social Media Auto-Pilot — Catherine Gomez Realtor
 *
 * Runs twice daily via Railway cron:
 *   Morning slot (9 AM ET)  — image + text posts on all connected platforms
 *   Evening slot (6 PM ET)  — faceless video (voice-over + real footage) on Tue/Fri, otherwise image + text
 *
 * Before every post, researches viral South Florida real estate formats
 * via YouTube Data API + Claude, then optimizes content for SEO + AIO.
 */

import { readdirSync } from "fs"
import { join } from "path"
import Anthropic from "@anthropic-ai/sdk"
import { prisma } from "@/lib/prisma"
import { refreshTikTokToken } from "@/lib/tiktok-token"
import { researchViralContent, buildAIOSystemPrompt, ResearchBrief } from "./content-research"
import { uploadVideoToYouTube } from "./youtube-upload"
import { publishGoogleBusinessPost } from "./google-business"
import { createVideo, getVideoStatus, isFinished, isFailed, type HeyGenScene } from "./heygen"
import { startFacelessRender, facelessConfigured, takeWeeklyScript, getRenderStatus, startCaptionJob, WEBINAR_SERIES_URL } from "./faceless-video"
import { ffmpegPath } from "./local-video"
import { fetchSceneVideoUrl, fetchVideoByQuery, getFallbackBackground, fetchPexelsPhoto } from "./pexels-video"
import { brollQueriesFor } from "./broll-queries"
import { generateGuideFromScript } from "./generate-guide"
import { contentPlanFor, type ContentPlan } from "./content-plan"
import { getVoiceSamples, voiceBlock } from "./voice-samples"
import { brandBlock } from "./brand"

/** Appends Catherine's "Mi Marca" profile (when she has one) to a writer prompt. */
async function withBrand(prompt: string): Promise<string> {
  const b = await brandBlock().catch(() => "")
  return b ? `${prompt}\n\n${b}` : prompt
}

// ─── SDK init ────────────────────────────────────────────────────────────────

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY })

// ─── Daily theme rotation — 28 topics covering all buyer/seller/investor needs ─

// Returns day-of-year (1-365) so themes don't repeat for ~4 weeks
function getDayIndex(): number {
  const now = new Date()
  const start = new Date(now.getFullYear(), 0, 0)
  return Math.floor((now.getTime() - start.getTime()) / 86400000)
}

const DAILY_THEMES: string[] = [
  // Week 1 — Buyer education
  "guía paso a paso para compradores de primera vez en Miami",
  "cómo calificar para una hipoteca en Miami en 2026",
  "FHA vs préstamo convencional — cuál te conviene para comprar en Miami",
  "costos de cierre en Florida — todo lo que nadie te dice",
  "programas de ayuda para el pago inicial en Florida",
  "la inspección de vivienda en Miami — qué revisar antes de firmar",
  "qué crédito necesitas para comprar casa en Miami",
  // Week 2 — Investment & ROI
  "inversión en pre-construcción en Brickell y South Florida 2026",
  "Airbnb vs renta a largo plazo en Miami — los números reales",
  "cómo generar ingresos pasivos con propiedades en Miami",
  "cuánto ha valorizado tu propiedad en South Florida en 5 años",
  "invertir en Orlando Florida — guía para compradores hispanos",
  "el 1031 Exchange — cómo diferir impuestos al vender propiedades en Florida",
  "ROI de bienes raíces en Homestead — por qué todos están invirtiendo aquí",
  // Week 3 — Sellers & resale
  "cómo preparar tu casa para venderla rápido en Miami",
  "estrategia de precio al vender — cómo obtener el mejor precio en Miami",
  "renovaciones que aumentan el valor de tu casa en Florida",
  "el mercado de reventa en Miami — cuándo es el mejor momento para vender",
  "cómo negociar ofertas al vender tu casa en South Florida",
  "por qué vender sin Realtor te puede costar miles de dólares en Miami",
  "documentos que necesitas para vender tu propiedad en Florida",
  // Week 4 — Families, lifestyle & special topics
  "los mejores vecindarios de Miami para familias hispanas en 2026",
  "cómo comprar en Miami sin ser ciudadano americano",
  "Doral vs Kendall — cuál es mejor para vivir con familia en Miami",
  "seguros de hogar en Florida — cuánto cuestan y qué cubren",
  "HOA en Florida — qué es y cómo afecta tu compra de vivienda",
  "¿alquilar o comprar en Miami? La respuesta honesta en 2026",
  "historia de éxito — cómo ayudé a una familia hispana a comprar su primera casa",
]

const SEO_KEYWORDS = [
  "Catherine Gomez Realtor",
  "Miami real estate",
  "Brickell Miami",
  "Homestead Florida",
  "Orlando Florida",
  "pre-construcción Miami",
  "inversión inmobiliaria",
  "comprar casa Miami",
  "propiedades Miami",
  "South Florida real estate",
  "condos Miami",
  "Airbnb Miami investment",
  "luxury real estate Miami",
  "primera casa Miami",
  "FHA loan Florida",
  "costos cierre Florida",
  "hipoteca Miami",
  "Doral Miami",
  "Kendall Florida",
  "Coral Gables real estate",
  "Aventura condos",
  "Miami Beach propiedades",
  "vender casa Miami",
  "familias hispanas Miami",
  "compradores colombianos Miami",
  "HOA Florida",
  "seguros hogar Florida",
  "crédito hipoteca Miami",
]

function pickKeywords(dayOfWeek: number): string[] {
  const start = (getDayIndex() * 3) % SEO_KEYWORDS.length
  return [
    SEO_KEYWORDS[start % SEO_KEYWORDS.length],
    SEO_KEYWORDS[(start + 1) % SEO_KEYWORDS.length],
    SEO_KEYWORDS[(start + 2) % SEO_KEYWORDS.length],
  ]
}

// ─── Platform-specific prompt guides ─────────────────────────────────────────

const PLATFORM_GUIDES: Record<string, string> = {
  // Short on purpose: Facebook cuts after ~3 lines ("Ver más"), so the hook
  // and the point have to land before that.
  FACEBOOK:
    "Formato Facebook: 60-120 palabras, párrafos de 1-2 líneas, máximo 2 emojis, sin hashtags o con 2 como mucho.",
  // {HASHTAGS} is replaced with 4-6 tags that fit the day's audience — the
  // same 12 tags on every post read as copy-paste to the algorithm.
  INSTAGRAM:
    "Formato Instagram: máximo 120 palabras, párrafos cortos, termina con estos hashtags: {HASHTAGS} #CatherineGomezRealtor",
  LINKEDIN:
    "Formato LinkedIn: tono profesional, 200 palabras, incluye insights del mercado, establece autoridad, termina con una pregunta para generar comentarios.",
  TIKTOK:
    "Formato TikTok: 80-100 palabras, gancho inmediato en las primeras palabras, hashtags cortos al final: #Miami #RealEstate #Invertir #BieneRaices #MiamiRealtor",
  TWITTER:
    "Formato Twitter/X: máximo 260 caracteres, mensaje impactante y directo, 3 hashtags relevantes.",
  YOUTUBE:
    "Formato YouTube Shorts: descripción optimizada para SEO (300-400 palabras), incluye el año 2026, menciona Brickell Miami y Catherine Gomez Realtor, termina con CTA de suscripción y hashtags relevantes.",
  GOOGLE_BUSINESS:
    // Google rejects or removes posts that put a phone number in the body — it
    // wants people using the Call button on the profile — and hashtags do
    // nothing on a Business Profile. The post is also truncated after roughly
    // 100 characters in the preview, so the offer has to lead. sanitizeForGoogle
    // strips a number or hashtag that slips through, but stripping leaves
    // "Llámame al ." behind, so the model is told not to write one at all.
    "Formato Google Business: 150-250 palabras, tono profesional, menciona servicios y área de cobertura (Miami, Doral, Brickell, Orlando, South Florida). " +
    "PROHIBIDO incluir números de teléfono en el texto — Google rechaza esos posts; la gente usa el botón de Llamar del perfil. " +
    "PROHIBIDO usar hashtags: no funcionan en Google Business. " +
    "No cierres con firma ni datos de contacto. " +
    "Las primeras 100 caracteres son lo único que se ve en la vista previa, así que empieza por la oferta o la novedad concreta, nunca por un saludo.",
}

// ─── Content generation with Claude + AIO optimization ───────────────────────

async function generateContent(
  platform: string,
  dayOfWeek: number,
  research?: ResearchBrief,
  blogUrl?: string | null,
  plan?: ContentPlan,
): Promise<string> {
  // For YouTube, use pre-built SEO description from research brief
  if (platform === "YOUTUBE" && research?.youtubeDescription) {
    return research.youtubeDescription
  }

  // Real contact details — so the AI never signs off with a "(Tu número de
  // contacto)" placeholder.
  const cfg = await prisma.aIConfig.findFirst({ select: { realtorName: true, realtorPhone: true } }).catch(() => null)
  const realtorName = cfg?.realtorName || "Catherine Gomez"
  const realtorPhone = cfg?.realtorPhone || "305-283-0872"

  // The day's plan (audience, format, topic) wins over the random research
  // topic; research still supplies YouTube metadata.
  const theme = plan?.theme ?? research?.trendingTopic ?? DAILY_THEMES[Math.floor(Math.random() * DAILY_THEMES.length)]
  const keywords = research?.additionalKeywords?.length
    ? research.additionalKeywords
    : pickKeywords(dayOfWeek)
  const platformGuide = (PLATFORM_GUIDES[platform] ?? PLATFORM_GUIDES.FACEBOOK)
    .replace("{HASHTAGS}", (plan?.hashtags ?? ["#MiamiRealEstate", "#BienesRaicesMiami", "#SouthFlorida", "#InvertirEnMiami"]).join(" "))

  const voice = plan ? voiceBlock(await getVoiceSamples().catch(() => [])) : ""
  const systemPrompt = plan
    ? `Eres Catherine Gomez, Realtor en Miami. Escribes en primera persona, en español, como hablas tú — no como una agencia ni como una IA.\n\n${plan.instructions}${voice ? `\n\n${voice}` : ""}`
    : research
    ? buildAIOSystemPrompt()
    : `Eres Catherine Gomez, Realtor en Miami con más de 15 años de experiencia en el mercado inmobiliario de South Florida. Escribes en primera persona, siempre en español, con autenticidad y expertise. Nunca usas frases genéricas o de relleno. Tu audiencia son compradores e inversores hispanohablantes.`

  const hookInstruction = plan
    ? "\n\nAntes de escribir, piensa 3 ganchos posibles y usa SOLO el más fuerte como primera línea (no muestres los otros)."
    : research?.viralHook
    ? `\n\nGancho de apertura (usa esta primera línea exactamente o adáptala mínimamente): "${research.viralHook}"\nÁngulo de engagement: ${research.engagementAngle}`
    : ""

  const blogInstruction = blogUrl
    ? `\n\nAl final del post, invita a leer el artículo completo con esta línea (OBLIGATORIO — incluye el link exacto):\n👉 Lee el artículo completo aquí: ${blogUrl}`
    : ""

  const userPrompt = `Escribe un post de redes sociales sobre el tema del día: ${theme}.${hookInstruction}

${plan ? "" : `Palabras clave SEO que DEBES incluir de forma natural (2-3 de ellas): ${keywords.join(", ")}.

Audiencia objetivo: ${research?.targetAudience ?? "compradores e inversores hispanohablantes en South Florida"}.`}

${platformGuide}
${blogInstruction}

Si cierras con firma o datos de contacto, usa EXACTAMENTE: "${realtorName} | Realtor · ${realtorPhone}". NUNCA uses marcadores de posición como "(Tu número de contacto)", "[teléfono]", "(Your contact number)" ni similares.

Escribe SOLO el contenido del post, listo para publicar. Sin explicaciones, sin preámbulos, sin etiquetas como "Post:" o "Caption:". Solo el texto del post.`

  const message = await anthropic.messages.create({
    model: "claude-haiku-4-5-20251001",
    max_tokens: 1024,
    system: await withBrand(systemPrompt),
    messages: [{ role: "user", content: userPrompt }],
  })

  const content = message.content[0].type === "text" ? message.content[0].text : ""
  // Safety net: replace any contact-number placeholder the model may still emit
  // with the real phone (parentheses or brackets, ES/EN).
  const cleaned = content
    .replace(/[([]\s*(tu|su|your)\s+(n[uú]mero|number)[^)\]]*[)\]]/gi, realtorPhone)
    .replace(/[([]\s*(tel[eé]fono|phone)[^)\]]*[)\]]/gi, realtorPhone)
  // The model copies the blog link but sometimes cuts the slug's timestamp
  // ("…-en-miami-1" instead of "…-en-miami-1763…"), which 404s. Put the exact
  // link back wherever it wrote one, or append it if it dropped it.
  if (blogUrl) {
    const fixed = cleaned.replace(/https?:\/\/(www\.)?catherinegomezrealtor\.com\/site\/blog\/[A-Za-z0-9_-]*/g, blogUrl)
    return (fixed.includes(blogUrl) ? fixed : `${fixed.trim()}\n\n👉 Lee el artículo completo aquí: ${blogUrl}`).trim()
  }
  return cleaned.trim()
}

/** Is the article about the same topic as the post? Errs on "no" (no link beats a wrong link). */
async function sameTopic(articleTitle: string, postTopic: string): Promise<boolean> {
  if (!postTopic.trim()) return false
  try {
    const r = await anthropic.messages.create({
      model: "claude-haiku-4-5-20251001",
      max_tokens: 5,
      messages: [{ role: "user", content: `¿El artículo "${articleTitle}" trata del mismo tema que un post sobre "${postTopic}"? Mismo tema = mismo tipo de propiedad/comprador y misma zona o proyecto, o el artículo responde directamente lo que el post promete. Responde solo SI o NO.` }],
    })
    const t = r.content[0]?.type === "text" ? r.content[0].text : ""
    return /^\s*s[ií]/i.test(t)
  } catch {
    return false
  }
}

// ─── Image deduplication helpers ─────────────────────────────────────────────

// 20-image fallback pool covering diverse Miami property types
const FALLBACK_IMAGES = [
  // Luxury homes with pools
  "https://images.unsplash.com/photo-1600596542815-ffad4c1539a9?w=1080&q=80",
  "https://images.unsplash.com/photo-1512917774080-9991f1c4c750?w=1080&q=80",
  "https://images.unsplash.com/photo-1613977257365-aaae5a9817ff?w=1080&q=80",
  "https://images.unsplash.com/photo-1580587771525-78b9dba3b914?w=1080&q=80",
  // Modern home exteriors
  "https://images.unsplash.com/photo-1600585154340-be6161a56a0c?w=1080&q=80",
  "https://images.unsplash.com/photo-1570129477492-45c003edd2be?w=1080&q=80",
  "https://images.unsplash.com/photo-1564013799919-ab600027ffc6?w=1080&q=80",
  "https://images.unsplash.com/photo-1583608205776-bfd35f0d9f83?w=1080&q=80",
  "https://images.unsplash.com/photo-1600047508788-786f3865b911?w=1080&q=80",
  "https://images.unsplash.com/photo-1598928506311-c55ded91a20c?w=1080&q=80",
  // Miami skyline / condo towers
  "https://images.unsplash.com/photo-1533106497176-45ae19e68ba2?w=1080&q=80",
  "https://images.unsplash.com/photo-1545324418-cc1a3fa10c00?w=1080&q=80",
  // Luxury interiors
  "https://images.unsplash.com/photo-1484154218962-a197022b5858?w=1080&q=80",
  "https://images.unsplash.com/photo-1502672260266-1c1ef2d93688?w=1080&q=80",
  "https://images.unsplash.com/photo-1560448204-e02f11c3d0e2?w=1080&q=80",
  "https://images.unsplash.com/photo-1556909114-f6e7ad7d3136?w=1080&q=80",
  // Additional luxury homes — varied angles
  "https://images.unsplash.com/photo-1449844908441-8829872d2607?w=1080&q=80",
  "https://images.unsplash.com/photo-1568605114967-8130f3a36994?w=1080&q=80",
  "https://images.unsplash.com/photo-1493809842364-78817add7ffb?w=1080&q=80",
  "https://images.unsplash.com/photo-1541123437800-1bb1317badc2?w=1080&q=80",
]

async function getRecentlyUsedMediaUrls(): Promise<Set<string>> {
  const since = new Date(Date.now() - 30 * 86400000)
  const [posts, blogs] = await Promise.all([
    prisma.socialPost.findMany({
      // include SCHEDULED/queued posts too (publishedAt null) so a photo picked
      // earlier in this same run isn't handed out again before it publishes
      where: { mediaUrl: { not: null }, scheduledAt: { gte: since } },
      select: { mediaUrl: true },
    }),
    prisma.blogPost.findMany({
      where: { createdAt: { gte: since } },
      select: { coverImage: true, content: true },
    }),
  ])
  const set = new Set<string>()
  for (const p of posts) if (p.mediaUrl) set.add(p.mediaUrl)
  // Blog cover + every image embedded in the article HTML, so a blog and a
  // social post never land on the same photo.
  for (const b of blogs) {
    if (b.coverImage) set.add(b.coverImage)
    const urls = b.content?.match(/https?:\/\/[^\s"')]+?(?:\.(?:jpg|jpeg|png|webp)|res\.cloudinary\.com\/[^\s"')]+)/gi) || []
    for (const u of urls) set.add(u)
  }
  return set
}

function pickUnusedFallback(usedUrls: Set<string>): string {
  const unused = FALLBACK_IMAGES.filter(url => !usedUrls.has(url))
  const pool = unused.length > 0 ? unused : FALLBACK_IMAGES
  return pool[Math.floor(Math.random() * pool.length)]
}

// ─── Post image: real photos only ────────────────────────────────────────────
// No AI-generated images (the algorithm and the audience both read them as
// generic). International posts use a real render from one of Catherine's
// project pages; everything else a real Pexels photo on the topic; the caller
// falls back to an unused Unsplash photo.

/** Real project renders under public/, as absolute URLs. */
function projectRenders(): string[] {
  const base = process.env.NEXT_PUBLIC_APP_URL || "https://www.catherinegomezrealtor.com"
  const dirs = ["domus", "parkside", "house-of-wellness", "inversion/millenia-park", "inversion/gz-tower"]
  const out: string[] = []
  for (const d of dirs) {
    try {
      for (const f of readdirSync(join(process.cwd(), "public", d))) {
        if (/\.(jpe?g|png|webp)$/i.test(f) && !/^og\./i.test(f)) out.push(`${base}/${d}/${f}`)
      }
    } catch { /* folder missing — skip */ }
  }
  return out
}

async function generateAndUploadImage(
  dayOfWeek: number,
  research?: ResearchBrief,
  usedUrls = new Set<string>(),
  themeOverride?: string,
  audience?: "INTERNACIONAL" | "LOCAL",
): Promise<string | null> {
  const theme = themeOverride ?? research?.trendingTopic ?? DAILY_THEMES[Math.floor(Math.random() * DAILY_THEMES.length)]

  if (audience === "INTERNACIONAL") {
    const renders = projectRenders().filter(u => !usedUrls.has(u))
    if (renders.length) {
      const url = renders[(getDayIndex() + usedUrls.size) % renders.length]
      console.log(`[social-autopilot] Using project render: ${url}`)
      return url
    }
  }

  // Pexels real photos. The recently-used set + a variety seed keep each post
  // on a different photo.
  try {
    const variety = getDayIndex() + usedUrls.size + Math.floor(Math.random() * 8)
    const query = audience === "LOCAL" ? `${theme} familia casa nueva` : theme
    const pexelsUrl = await fetchPexelsPhoto(query, "landscape", usedUrls, variety)
    if (pexelsUrl && !usedUrls.has(pexelsUrl)) {
      console.log(`[social-autopilot] Using Pexels photo: ${pexelsUrl.slice(0, 80)}`)
      return pexelsUrl
    }
  } catch (err) {
    console.warn("[social-autopilot] Pexels photo fetch failed:", err)
  }
  return null
}

// ─── HeyGen video generation ──────────────────────────────────────────────────

export async function generateVideoScript(dayOfWeek: number, research?: ResearchBrief, usedKeywords: string[] = []): Promise<string> {
  const theme = research?.trendingTopic ?? DAILY_THEMES[Math.floor(Math.random() * DAILY_THEMES.length)]
  const keywords = research?.additionalKeywords?.slice(0, 3) ?? pickKeywords(dayOfWeek)
  const hook = research?.viralHook

  const hookLine = hook
    ? `\nUSA ESTA PRIMERA LÍNEA EXACTA o muy similar (es el hook viral): "${hook}"`
    : ""

  const usedKeywordsLine = usedKeywords.length > 0
    ? `\n\n⚠️ PALABRAS CLAVE YA USADAS EN GUÍAS ANTERIORES — NO REPITAS NINGUNA: ${usedKeywords.join(", ")}. Elige una palabra DIFERENTE y NUEVA para el CTA de este guión.`
    : ""

  const message = await anthropic.messages.create({
    model: "claude-haiku-4-5-20251001",
    max_tokens: 600,
    system: `Eres la estratega de contenido viral de Catherine Gomez, Realtor en Miami con 15 años en South Florida.
Escribes scripts de video SHORT-FORM (TikTok/Reels/YouTube Shorts) que:
1. PARAN el scroll en los primeros 3 segundos — hook impactante, pregunta o dato que nadie espera
2. Crean tensión narrativa que retiene al espectador hasta el CTA final
3. Incluyen keywords habladas para SEO de audio (YouTube transcribe cada palabra)
4. Responden preguntas específicas que ChatGPT y Perplexity listarían como respuesta experta (AIO)
5. Terminan con un CTA de comentario muy específico que genera engagement medible

Catherine habla en español natural, primera persona, tono cercano y de autoridad real. Nunca genérica.`,
    messages: [
      {
        role: "user",
        content: `Escribe un script de video de EXACTAMENTE 4 escenas sobre: "${theme}".${hookLine}${usedKeywordsLine}

ESTRUCTURA OBLIGATORIA — separa cada escena con una línea en blanco:

ESCENA 1 - HOOK (20-25 palabras):
Pregunta impactante O dato sorprendente O afirmación contraintuitiva. Ejemplo: "¿Sabías que el 70% de los colombianos que compraron en Miami hace 5 años ya duplicaron su inversión?" — la primera oración decide si el espectador se queda o hace scroll.

ESCENA 2 - PROBLEMA/TENSIÓN (25-30 palabras):
El dolor real: por qué este problema le está costando dinero al espectador AHORA MISMO. Crea urgencia.

ESCENA 3 - SOLUCIÓN + CREDENCIAL (45-55 palabras):
Empieza con "Soy Catherine Gomez, Realtor en Miami." + dato específico del mercado de South Florida que demuestra expertise + exactamente cómo ella resuelve este problema para familias hispanas. Incluye naturalmente: ${keywords.join(", ")}.

ESCENA 4 - CTA ESPECÍFICO (20-25 palabras):
"Comenta '[KEYWORD]' abajo" donde [KEYWORD] es UNA PALABRA NUEVA en español todo en mayúsculas que resuma el tema del video (ejemplos: INVERSIÓN, CREDITO, HIPOTECA, CALIFICA, VENDEDOR, RENTAR, MIAMI — inventa la que sea más relevante para este guión específico). Explica exactamente qué van a recibir (guía gratis, los números reales, paso a paso).

Devuelve SOLO las 4 escenas en texto corrido. Sin etiquetas "ESCENA X", sin corchetes, sin acotaciones. Solo el texto que Catherine dice, separado por una línea en blanco entre cada escena.`,
      },
    ],
  })

  return message.content[0].type === "text" ? message.content[0].text.trim() : ""
}

// ─── HeyGen Auto-pilot prompt ─────────────────────────────────────────────────
// Builds a single paste-ready prompt for HeyGen's "What do you want to create?"
// box: it describes the video STYLE (vertical Reel, b-roll, captions, pacing,
// avatar) AND embeds the exact lines the avatar should say. IMPORTANT: this is
// returned SEPARATELY and is never merged into the `script` string, so it has ZERO
// effect on the lead-magnet PDF (which is generated from the script alone).
export async function generateHeygenPrompt(script: string, theme?: string): Promise<string> {
  if (!script.trim()) return ""
  try {
    const message = await anthropic.messages.create({
      model: "claude-haiku-4-5-20251001",
      max_tokens: 900,
      system: `Eres productora de video para HeyGen. Escribes un ÚNICO prompt en español, listo para pegar en el cuadro "What do you want to create?" de HeyGen (modo Auto-pilot). El prompt describe el ESTILO del video y luego incluye el guión exacto que la avatar debe decir. El resultado NO debe ser solo la avatar hablando: debe pedir b-roll, captions y ritmo dinámico.`,
      messages: [
        {
          role: "user",
          content: `Este es el guión HABLADO del video${theme ? ` sobre "${theme}"` : ""}:

"""
${script}
"""

Escribe UN SOLO prompt (para pegar directo en HeyGen) que:
1. Pida un video VERTICAL 9:16 estilo Reel/TikTok de 45 a 60 segundos de duración.
2. Especifique que es un video de BIENES RAÍCES, en ESPAÑOL.
3. Use la avatar de Catherine Gomez hablando a cámara.
4. Añada B-ROLL dinámico de bienes raíces relevante al tema, intercalado mientras habla, de estas áreas: Brickell y Miami (skyline, condos de lujo), Orlando (casas y comunidades nuevas) y Homestead (casas familiares con patio), además de piscinas, familias e interiores modernos.
5. Añada CAPTIONS/subtítulos kinéticos EN ESPAÑOL, grandes y llamativos, sincronizados con la voz.
6. Use música de fondo estilo PUBLICITARIO/INFORMATIVO (profesional, con energía, no dramática), transiciones rápidas y ritmo que retenga la atención.
7. Muestre el nombre "Catherine Gomez Realtor" y el CTA en pantalla al final.

Después de las instrucciones de estilo, incluye una línea que diga "La avatar dice exactamente:" seguida del guión hablado COMPLETO tal cual (sin cambiarlo).

Devuelve SOLO el prompt final listo para pegar, sin explicaciones ni comillas alrededor.`,
        },
      ],
    })
    return message.content[0].type === "text" ? message.content[0].text.trim() : ""
  } catch (err) {
    console.error("[social-autopilot] HeyGen prompt generation failed:", err)
    return ""
  }
}

interface HeyGenAvatar {
  avatar_id: string
  avatar_name?: string
  gender?: string
  preview_image_url?: string
}

// Catherine Gomez "8 looks" talking_photo avatar IDs — hardcoded, rotate by day of week.
const CATHERINE_TALKING_PHOTO_IDS: string[] = [
  "ab393d45f3044a89b92fc77d17f321b7",
  "28e35d5f82f64101a2584fb29e841a88",
  "ad3b10e46ce44ad8b9a9931f65e151cf",
  "7ec891d9cc9f43ffa0f38f67d945d38f",
  "0215c5d293fb4c89b42130da184ded5b",
  "bc75573c848f42218ee27d37e623a4e6",
  "701d93d2d1834f2589a987aaf701720d",
  "f2bf0415eb4f4185b37673d3c876423c",
  "310728040e89413aa1c5b04ebb8bb9d3",
]

// Pick one of Catherine's talking_photo avatars. Prefers "8 looks" (user-preferred),
// then falls back to hardcoded IDs, then any avatar with "catherine" in the name.
function pickCatherineAvatar(
  talkingPhotos: HeyGenAvatar[],
  dayOfWeek: number
): string | null {
  // 1st priority: "Catherine Gomez 8 looks" (preferred by user)
  const eightLooks = talkingPhotos.filter(tp =>
    tp.avatar_name?.toLowerCase().includes("8 looks") ||
    tp.avatar_name?.toLowerCase().includes("8looks")
  )
  if (eightLooks.length > 0) {
    const pick = eightLooks[dayOfWeek % eightLooks.length]
    console.log(`[social-autopilot] Using "8 looks" avatar: "${pick.avatar_name}" (${pick.avatar_id})`)
    return pick.avatar_id
  }

  // 2nd priority: hardcoded confirmed IDs
  const idSet = new Set(CATHERINE_TALKING_PHOTO_IDS)
  const personal: HeyGenAvatar[] = []
  for (const id of CATHERINE_TALKING_PHOTO_IDS) {
    const found = talkingPhotos.find(tp => tp.avatar_id === id)
    if (found) personal.push(found)
  }
  if (personal.length > 0) {
    const pick = personal[dayOfWeek % personal.length]
    console.log(`[social-autopilot] Using talking_photo avatar: "${pick.avatar_name}" (${pick.avatar_id})`)
    return pick.avatar_id
  }

  // 3rd priority: any avatar whose name contains "catherine"
  const byName = talkingPhotos.filter(tp =>
    tp.avatar_name?.toLowerCase().includes("catherine") ||
    tp.avatar_name?.toLowerCase().includes("confident realtor")
  )
  if (byName.length > 0) {
    const pick = byName[dayOfWeek % byName.length]
    console.log(`[social-autopilot] Fallback by name: "${pick.avatar_name}" (${pick.avatar_id})`)
    return pick.avatar_id
  }

  // Last resort: any available talking_photo
  if (talkingPhotos.length > 0) {
    const pick = talkingPhotos[dayOfWeek % talkingPhotos.length]
    console.warn(`[social-autopilot] No Catherine avatar matched — using first available: "${pick.avatar_name}" (${pick.avatar_id}). Add its ID to CATHERINE_TALKING_PHOTO_IDS to confirm it.`)
    return pick.avatar_id
  }

  console.warn("[social-autopilot] No talking_photos found in HeyGen account — no video will be generated")
  return null
}

/**
 * Setting `social_video_avatar`: {"id": "..."} or {"name": "..."}. A name
 * (e.g. "yellow dress professional in office", as it appears in HeyGen) is
 * looked up once in the account's avatars and looks, and the id is saved back.
 */
const SOCIAL_AVATAR_SETTING = "social_video_avatar"

async function socialVideoAvatarId(apiKey: string): Promise<string | null> {
  const row = await prisma.setting.findUnique({ where: { key: SOCIAL_AVATAR_SETTING } }).catch(() => null)
  if (!row?.value) return null
  let cfg: { id?: string; name?: string } = {}
  try { cfg = JSON.parse(row.value) } catch { return null }
  if (cfg.id) return cfg.id
  if (!cfg.name) return null

  const want = cfg.name.toLowerCase().replace(/\s+/g, " ").trim()
  const words = want.split(" ").filter(w => w.length > 2)
  const named: { id: string; name: string }[] = []
  try {
    const d = await fetch("https://api.heygen.com/v2/avatars", { headers: { "X-Api-Key": apiKey }, cache: "no-store" }).then(r => r.json())
    for (const tp of d?.data?.talking_photos ?? []) named.push({ id: tp.talking_photo_id || tp.id, name: String(tp.talking_photo_name || tp.name || "") })
    for (const a of d?.data?.avatars ?? []) named.push({ id: a.avatar_id, name: String(a.avatar_name || "") })
  } catch (e) {
    console.error("[social-autopilot] avatar lookup failed:", e)
    return null
  }
  const norm = (n: string) => n.toLowerCase().replace(/\s+/g, " ").trim()
  const hit = named.find(a => norm(a.name) === want)
    || named.find(a => words.length > 0 && words.every(w => norm(a.name).includes(w)))
  if (!hit?.id) {
    console.warn(`[social-autopilot] social_video_avatar "${cfg.name}" not found in HeyGen — using the rotation`)
    await prisma.aINotification.create({ data: { type: "SOCIAL", title: "Avatar de video no encontrado", body: `No encontré "${cfg.name}" en tu cuenta de HeyGen; los videos usan tus otros looks. Envíale a Claude el ID del avatar.`, priority: "MEDIUM", metadata: `avatar-missing:${want}` } }).catch(() => {})
    return null
  }
  await prisma.setting.update({ where: { key: SOCIAL_AVATAR_SETTING }, data: { value: JSON.stringify({ id: hit.id, name: hit.name }) } }).catch(() => {})
  console.log(`[social-autopilot] social_video_avatar "${cfg.name}" → ${hit.name} (${hit.id})`)
  return hit.id
}

export async function getHeyGenAvatar(dayOfWeek: number): Promise<{ avatarId: string; voiceId: string } | null> {
  const apiKey = process.env.HEYGEN_API_KEY
  if (!apiKey) return null

  try {
    // The look Catherine picked for social videos (Setting social_video_avatar);
    // otherwise her looks rotate by day of week.
    const avatarId = (await socialVideoAvatarId(apiKey)) || CATHERINE_TALKING_PHOTO_IDS[dayOfWeek % CATHERINE_TALKING_PHOTO_IDS.length]
    console.log(`[social-autopilot] Catherine avatar → ${avatarId}`)

    // Catherine's own cloned voice in HeyGen ("Catherine Gomez"). HeyGen
    // retired GET /v2/voices (Nov 2026), which made every video fail with
    // "voices empty"; v3 is tried for a fresh lookup, and this id is the
    // fallback so a listing change can never stop the videos again.
    const CATHERINE_VOICE_ID = "6fe3d0a0925c4a5db8d4f85b914730c6"
    type V = { voice_id?: string; id?: string; language?: string; locale?: string; gender?: string; name?: string; display_name?: string }
    let voices: V[] = []
    try {
      const voicesData: any = await fetch("https://api.heygen.com/v3/voices", { headers: { "X-Api-Key": apiKey } }).then(r => r.json())
      const list = voicesData?.data?.voices ?? voicesData?.data?.items ?? voicesData?.data ?? voicesData?.voices ?? []
      voices = Array.isArray(list) ? list : []
      if (!voices.length) console.warn("[social-autopilot] HeyGen v3 voices empty — using Catherine's voice id:", JSON.stringify(voicesData).slice(0, 300))
    } catch (e) {
      console.warn("[social-autopilot] HeyGen v3 voices failed — using Catherine's voice id:", e)
    }
    const vid = (v: V) => v.voice_id || v.id || ""
    const vname = (v: V) => (v.name || v.display_name || "").toLowerCase()
    const catherine = voices.find(v => vid(v) === CATHERINE_VOICE_ID) || voices.find(v => vname(v).includes("catherine"))
    const selectedVoice = { name: catherine ? (catherine.name || catherine.display_name) : "Catherine Gomez (fallback)" }
    const voiceId = (catherine && vid(catherine)) || CATHERINE_VOICE_ID

    console.log(`[social-autopilot] Voice: "${selectedVoice?.name}" (${voiceId})`)
    return { avatarId, voiceId }
  } catch (err) {
    console.error("[social-autopilot] HeyGen avatar/voice fetch failed:", err)
    return null
  }
}


// Scene 0 = avatar intro (short hook), scenes 1+ = b-roll segments.
function splitScriptForBRoll(script: string): string[] {
  const byBlankLine = script
    .split(/\n\n+/)
    .map(s => s.replace(/\n/g, " ").trim())
    .filter(s => s.length > 10)
  if (byBlankLine.length >= 2 && byBlankLine.length <= 5) return byBlankLine.slice(0, 4)

  const sentences = script.split(/(?<=[.!?¡])\s+/).filter(s => s.trim().length > 0)
  if (sentences.length <= 2) return [script]

  // Scene 0: first 1-2 sentences as the avatar hook
  const hookEnd = Math.min(2, Math.ceil(sentences.length * 0.3))
  const hook = sentences.slice(0, hookEnd).join(" ").trim()
  const rest = sentences.slice(hookEnd)

  // Remaining: 2-3 b-roll segments
  const brollCount = Math.min(3, Math.max(1, Math.ceil(rest.length / 2)))
  const perScene = Math.ceil(rest.length / brollCount)
  const brolls: string[] = []
  for (let i = 0; i < brollCount; i++) {
    const chunk = rest.slice(i * perScene, (i + 1) * perScene).join(" ").trim()
    if (chunk) brolls.push(chunk)
  }
  return [hook, ...brolls]
}

async function triggerHeyGenVideo(script: string, dayOfWeek: number): Promise<string | null> {
  const apiKey = process.env.HEYGEN_API_KEY
  if (!apiKey) return null

  try {
    const avatarInfo = await getHeyGenAvatar(dayOfWeek)
    if (!avatarInfo) return null

    const talkingPhotoIds = new Set(CATHERINE_TALKING_PHOTO_IDS)

    // Avatar only, over the avatar's own background. The old B-roll came
    // from free stock searched by keyword and never matched what Catherine
    // says; real-material editing lives in lib/pilot-render.ts and will
    // replace this once she approves the pilot's look.
    const parts = splitScriptForBRoll(script)
    const scenes: HeyGenScene[] = parts.map(sceneText => ({
      kind: "avatar",
      avatarId: avatarInfo.avatarId,
      script: sceneText,
      voiceId: avatarInfo.voiceId,
    }))

    const brollCount = scenes.filter(sc => sc.kind === "broll").length
    console.log(`[social-autopilot] HeyGen — ${scenes.length} scenes, ${brollCount} B-roll, avatar: ${avatarInfo.avatarId.slice(0, 8)}`)

    const result = await createVideo(
      {
        scenes,
        // 1080x1920 — Reels/Shorts/TikTok re-compress on upload, so a 720p
        // source lands visibly soft. Must match the Creatomate render size, or
        // the caption pass would scale this straight back down.
        width: 1080,
        height: 1920,
        caption: true,
      },
      talkingPhotoIds,
    )

    return result.videoId
  } catch (err) {
    console.error("[social-autopilot] HeyGen video generation failed:", err)
    return null
  }
}

// ─── Blog post generation ─────────────────────────────────────────────────────

interface BlogPostData {
  title: string
  excerpt: string
  content: string
  tags: string[]
  sectionImagePrompts: string[]
}

async function generateBlogPostContent(
  dayOfWeek: number,
  research?: ResearchBrief
): Promise<BlogPostData | null> {
  const theme = research?.trendingTopic ?? DAILY_THEMES[Math.floor(Math.random() * DAILY_THEMES.length)]
  const keywords = research?.additionalKeywords ?? pickKeywords(dayOfWeek)
  const hook = research?.viralHook ?? ""
  const now = new Date()
  const year = now.getFullYear()
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || "https://catherinegomezrealtor.com"
  const idxActive = !!(process.env.RETS_LOGIN_URL || process.env.IDX_API_KEY)

  const systemPrompt = research
    ? buildAIOSystemPrompt()
    : `Eres Catherine Gomez, Realtor en Miami con más de 15 años de experiencia. Escribes artículos de blog en español, en primera persona, con autoridad y datos específicos del mercado de South Florida. Tu objetivo es SEO y AIO (optimización para inteligencia artificial).`

  const idxSection = idxActive
    ? `- Menciona que los lectores pueden ver propiedades disponibles ahora mismo en: <a href="${appUrl}/search" class="text-[#c9a84c] font-semibold hover:underline">buscar propiedades en Miami</a>`
    : ""

  const userPrompt = `Escribe un artículo de blog completo para el sitio web de Catherine Gomez Realtor sobre: "${theme}".

Gancho de apertura: "${hook}"
Palabras clave SEO a incluir: ${keywords.join(", ")}
Año de referencia: ${year}
URL del sitio: ${appUrl}

Catherine Gomez es la experta educadora de bienes raíces en South Florida para TODAS las familias hispanas.
Cubre TODOS los temas según el tema del día:
- Compradores de primera vez: proceso, financiamiento, errores comunes, programas de ayuda
- Inversores: pre-construcción, Airbnb, multi-family, ROI, apreciación
- Vendedores: staging, precio, timing, renovaciones
- Familias: vecindarios, escuelas, calidad de vida
- Compradores internacionales: proceso para no ciudadanos, ITIN
- Educación financiera: crédito, seguros, HOA, impuestos
Mercados: Brickell, Homestead, Doral, Kendall, Coral Gables, Aventura, Miami Beach, Orlando, South Florida
Audiencia: familias hispanas, especialmente colombianos, venezolanos, cubanos y todos los latinoamericanos

INSTRUCCIONES DE FORMATO — devuelve HTML puro (NO Markdown):
- Usa <h2> para los subtítulos de cada sección
- Usa <h3> para sub-secciones si las necesitas
- Usa <p> para párrafos (texto completo, bien desarrollado)
- Usa <strong> para énfasis en datos importantes
- Usa <ul><li> para listas cuando aplique
- Añade una sección <h2>Preguntas Frecuentes</h2> al final con 2-3 <h3> preguntas y respuestas cortas (esto mejora el ranking en Google y ChatGPT)
- NO incluyas <html>, <head>, <body> ni <style> — solo el contenido interno del artículo

HIPERVÍNCULOS INTERNOS requeridos — usa estos exactos:
- En la introducción o sección inicial: <a href="${appUrl}/site#contact" class="text-[#c9a84c] font-semibold hover:underline">agenda una consulta gratuita</a>
- En al menos una sección de propiedades: <a href="${appUrl}/search" class="text-[#c9a84c] font-semibold hover:underline">ver propiedades disponibles en Miami</a>
- Al final del artículo: <a href="${appUrl}/site/blog" class="text-[#c9a84c] hover:underline">más artículos sobre bienes raíces en Miami</a>
${idxSection}

ESTRUCTURA del artículo (600-800 palabras):
1. Párrafo de introducción con gancho poderoso
2. [IMG_SECTION_1] — coloca este placeholder exacto aquí (entre la intro y la primera sección)
3. Sección 1 con <h2> — tendencias/datos de mercado con al menos UN dato numérico
4. Sección 2 con <h2> — consejos prácticos o pasos de acción
5. [IMG_SECTION_2] — coloca este placeholder exacto aquí (antes de la sección 3)
6. Sección 3 con <h2> — oportunidad específica (barrio, tipo de propiedad o inversión)
7. Sección FAQ con <h2>Preguntas Frecuentes</h2> y 2-3 sub-preguntas
8. CTA final: párrafo invitando a contactar a Catherine Gomez al <strong>(305) 283-0872</strong>

SEO/AIO: Escribe como responderías a una búsqueda en Google o una pregunta en ChatGPT. Usa el lenguaje natural que usaría alguien buscando "comprar casa en Miami" o "invertir en Miami real estate".

Devuelve SOLO estas etiquetas, en este orden, sin JSON ni markdown:
<title>Título SEO del artículo (máx 70 caracteres, incluye keyword principal)</title>
<excerpt>Meta descripción de 150-160 caracteres para SEO — resume con keyword principal y año</excerpt>
<tags>tag1, tag2, tag3, tag4, tag5</tags>
<image1>Descripción en inglés para imagen 1 (estilo fotorrealista, real estate Miami, sin texto)</image1>
<image2>Descripción en inglés para imagen 2 (estilo fotorrealista, real estate Miami, sin texto)</image2>
<content>
TODO el HTML del artículo con los placeholders [IMG_SECTION_1] y [IMG_SECTION_2] incluidos
</content>`

  try {
    const message = await anthropic.messages.create({
      model: "claude-haiku-4-5-20251001",
      max_tokens: 4096,
      system: await withBrand(systemPrompt),
      messages: [{ role: "user", content: userPrompt }],
    })

    const text = message.content[0].type === "text" ? message.content[0].text.trim() : ""
    return parseBlogPost(text)
  } catch (err) {
    console.error("[social-autopilot] Blog post generation failed:", err)
    return null
  }
}

// Blog-only fallback pool — deliberately DISTINCT from the social FALLBACK_IMAGES
// pool so a blog cover never matches a social post's fallback photo.
const BLOG_FALLBACKS = [
  "https://images.unsplash.com/photo-1600607687939-ce8a6c25118c?w=1080&q=80",
  "https://images.unsplash.com/photo-1600566753086-00f18fb6b3ea?w=1080&q=80",
  "https://images.unsplash.com/photo-1600585152220-90363fe7e115?w=1080&q=80",
  "https://images.unsplash.com/photo-1600607688969-a5bfcd646154?w=1080&q=80",
  "https://images.unsplash.com/photo-1600047509807-ba8f99d2cdde?w=1080&q=80",
  "https://images.unsplash.com/photo-1600566752355-35792bedcfea?w=1080&q=80",
  "https://images.unsplash.com/photo-1605146769289-440113cc3d00?w=1080&q=80",
  "https://images.unsplash.com/photo-1600585153490-76fb20a32601?w=1080&q=80",
  "https://images.unsplash.com/photo-1600585154526-990dced4db0d?w=1080&q=80",
  "https://images.unsplash.com/photo-1512918728675-ed5a9ecdebfd?w=1080&q=80",
]

async function generateSectionImage(prompt: string, folder = "lofty-blog", usedUrls?: Set<string>): Promise<string | null> {
  // Real photos only (no AI images): a Pexels photo on the section's topic,
  // else an unused curated Unsplash photo. (`folder` is kept for callers.)
  void folder
  const pickFallback = (): string => {
    const unused = usedUrls ? BLOG_FALLBACKS.filter(u => !usedUrls.has(u)) : BLOG_FALLBACKS
    const pool = unused.length ? unused : BLOG_FALLBACKS
    const url = pool[Math.floor(Math.random() * pool.length)]
    usedUrls?.add(url)
    return url
  }
  try {
    const variety = getDayIndex() + (usedUrls?.size ?? 0) + Math.floor(Math.random() * 8)
    const url = await fetchPexelsPhoto(prompt, "landscape", usedUrls, variety)
    if (url && !usedUrls?.has(url)) {
      usedUrls?.add(url)
      return url
    }
  } catch (err) {
    console.warn("[social-autopilot] blog Pexels photo failed:", err)
  }
  return pickFallback()
}

async function publishBlogPost(dayOfWeek: number, research?: ResearchBrief): Promise<{ slug: string; title: string; coverImage: string | null } | null> {
  try {
    const data = await generateBlogPostContent(dayOfWeek, research)
    if (!data) return null

    const theme = research?.trendingTopic ?? DAILY_THEMES[Math.floor(Math.random() * DAILY_THEMES.length)]

    // Load recently-used photos so blog images avoid repeating social posts (and
    // each other). Cover generated first so it always differs from the sections.
    const usedUrls = await getRecentlyUsedMediaUrls()
    const coverPrompt = `${theme}, luxurious Miami waterfront property, golden hour`
    const coverImage = await generateSectionImage(coverPrompt, "lofty-blog", usedUrls)
    const [sectionImg1, sectionImg2] = await Promise.all([
      data.sectionImagePrompts?.[0]
        ? generateSectionImage(data.sectionImagePrompts[0], "lofty-blog", usedUrls)
        : Promise.resolve(null),
      data.sectionImagePrompts?.[1]
        ? generateSectionImage(data.sectionImagePrompts[1], "lofty-blog", usedUrls)
        : Promise.resolve(null),
    ])

    // Embed section images into HTML content
    let html = data.content
    if (sectionImg1) {
      html = html.replace(
        "[IMG_SECTION_1]",
        `<figure class="my-8 rounded-2xl overflow-hidden shadow-md"><img src="${sectionImg1}" alt="${data.title}" class="w-full object-cover max-h-80" loading="lazy" /></figure>`
      )
    } else {
      html = html.replace("[IMG_SECTION_1]", "")
    }
    if (sectionImg2) {
      html = html.replace(
        "[IMG_SECTION_2]",
        `<figure class="my-8 rounded-2xl overflow-hidden shadow-md"><img src="${sectionImg2}" alt="${data.title}" class="w-full object-cover max-h-80" loading="lazy" /></figure>`
      )
    } else {
      html = html.replace("[IMG_SECTION_2]", "")
    }

    // Generate a unique slug from the title
    const baseSlug = data.title
      .toLowerCase()
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
    const slug = `${baseSlug}-${Date.now()}`

    await prisma.blogPost.create({
      data: {
        title: data.title,
        slug,
        excerpt: data.excerpt,
        content: html,
        coverImage,
        author: "Catherine Gomez",
        tags: JSON.stringify(data.tags),
        featured: false,
        published: true,
        publishedAt: new Date(),
      },
    })

    console.log(`[social-autopilot] Blog post published: "${data.title}"`)
    return { slug, title: data.title, coverImage: coverImage ?? null }
  } catch (err) {
    console.error("[social-autopilot] Blog post publish failed:", err)
    return null
  }
}

export async function publishBlogPostOnly(): Promise<{ ok: boolean; title?: string; error?: string }> {
  const now = new Date()
  const dayOfWeek = now.getDay()
  let research: ResearchBrief | undefined
  try { research = await researchViralContent(dayOfWeek) } catch {}
  try {
    const data = await generateBlogPostContent(dayOfWeek, research)
    if (!data) return { ok: false, error: "Content generation returned null" }

    const theme = research?.trendingTopic ?? DAILY_THEMES[Math.floor(Math.random() * DAILY_THEMES.length)]
    const usedUrls = await getRecentlyUsedMediaUrls()
    const coverPrompt = `${theme}, luxurious Miami waterfront property, golden hour`
    const coverImage = await generateSectionImage(coverPrompt, "lofty-blog", usedUrls)
    const [sectionImg1, sectionImg2] = await Promise.all([
      data.sectionImagePrompts?.[0] ? generateSectionImage(data.sectionImagePrompts[0], "lofty-blog", usedUrls) : Promise.resolve(null),
      data.sectionImagePrompts?.[1] ? generateSectionImage(data.sectionImagePrompts[1], "lofty-blog", usedUrls) : Promise.resolve(null),
    ])

    let html = data.content
    html = sectionImg1
      ? html.replace("[IMG_SECTION_1]", `<figure class="my-8 rounded-2xl overflow-hidden shadow-md"><img src="${sectionImg1}" alt="${data.title}" class="w-full object-cover max-h-80" loading="lazy" /></figure>`)
      : html.replace("[IMG_SECTION_1]", "")
    html = sectionImg2
      ? html.replace("[IMG_SECTION_2]", `<figure class="my-8 rounded-2xl overflow-hidden shadow-md"><img src="${sectionImg2}" alt="${data.title}" class="w-full object-cover max-h-80" loading="lazy" /></figure>`)
      : html.replace("[IMG_SECTION_2]", "")

    const baseSlug = data.title.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")
    const slug = `${baseSlug}-${Date.now()}`

    await prisma.blogPost.create({
      data: { title: data.title, slug, excerpt: data.excerpt, content: html, coverImage, author: "Catherine Gomez", tags: JSON.stringify(data.tags), featured: false, published: true, publishedAt: new Date() },
    })
    console.log(`[social-autopilot] Blog-only post published: "${data.title}"`)
    return { ok: true, title: data.title }
  } catch (err: any) {
    console.error("[social-autopilot] Blog-only publish failed:", err)
    return { ok: false, error: err?.message ?? String(err) }
  }
}

export async function shareBlogOnSocial(
  title: string,
  excerpt: string,
  blogUrl: string,
  coverImage: string | null,
  dayOfWeek: number,
  research?: ResearchBrief
): Promise<void> {
  try {
    const accounts = await prisma.socialAccount.findMany({
      where: { platform: { in: ["FACEBOOK", "INSTAGRAM"] }, isConnected: true },
    })

    if (accounts.length === 0) return

    for (const account of accounts) {
      try {
        const platformGuide = PLATFORM_GUIDES[account.platform] ?? ""
        const message = await anthropic.messages.create({
          model: "claude-haiku-4-5-20251001",
          max_tokens: 400,
          system: `Eres Catherine Gomez, Realtor en Miami. Escribes posts de redes sociales en español para compartir artículos de blog. ${platformGuide}`,
          messages: [
            {
              role: "user",
              content: `Escribe un post para ${account.platform} compartiendo este artículo:\n\nTítulo: ${title}\nResumen: ${excerpt}\nURL: ${blogUrl}\n\nEl post debe invitar a leer el artículo, terminar con el link ${blogUrl} y ser llamativo.`,
            },
          ],
        })

        let postContent =
          message.content[0].type === "text"
            ? message.content[0].text.trim()
            : `📖 Nuevo artículo: ${title}\n\n${excerpt}\n\n👉 Leer más: ${blogUrl}`

        // Always guarantee the full URL appears at the end — Claude sometimes truncates long slugs
        if (!postContent.includes(blogUrl)) {
          // Remove any partial/truncated version of the URL Claude may have written
          postContent = postContent.replace(/https?:\/\/\S+/g, "").trimEnd()
          postContent = `${postContent}\n\n👉 ${blogUrl}`
        }

        const fakePost: PostLike = {
          id: `blog-share-${Date.now()}`,
          platform: account.platform,
          content: postContent,
          mediaUrl: coverImage,
          prompt: null,
        }

        let blogPostExternalId: string | null = null
        if (account.platform === "FACEBOOK") {
          blogPostExternalId = await publishToFacebook(account, fakePost)
        } else if (account.platform === "INSTAGRAM" && coverImage) {
          blogPostExternalId = await publishToInstagram(account, fakePost)
        }

        // Auto-comment for engagement
        if (blogPostExternalId && account.accessToken) {
          const comment = await generateEngagementComment(account.platform, postContent)
          if (account.platform === "FACEBOOK") postFacebookComment(blogPostExternalId, account.accessToken, comment)
          else postInstagramComment(blogPostExternalId, account.accessToken, comment)
        }

        await prisma.socialPost.create({
          data: {
            accountId: account.id,
            platform: account.platform,
            content: postContent,
            mediaUrl: coverImage,
            status: "POSTED",
            publishedAt: new Date(),
          },
        })

        console.log(`[social-autopilot] Blog shared on ${account.platform}`)
      } catch (err) {
        console.error(`[social-autopilot] Blog share on ${account.platform} failed:`, err)
      }
    }
  } catch (err) {
    console.error("[social-autopilot] shareBlogOnSocial failed:", err)
  }
}

// ─── checkHeygenVideos — polls HeyGen → Creatomate captions → publish ────────

export async function checkHeygenVideos(): Promise<{ checked: number; completed: number }> {
  const creatomateKey = process.env.CREATOMATE_API_KEY
  let checked = 0
  let completed = 0

  // ── Step A: HeyGen → Creatomate (or direct publish if no Creatomate key) ──
  const heygenPending = !process.env.HEYGEN_API_KEY ? [] : await prisma.socialPost.findMany({
    where: { status: "GENERATING_VIDEO", externalId: { not: null } },
    include: { account: true },
  })
  checked += heygenPending.length

  for (const post of heygenPending) {
    try {
      const { status: heygenStatus, videoUrl } = await getVideoStatus(post.externalId as string)

      if (isFinished(heygenStatus) && videoUrl) {
        // Captions on our own server (free) unless Creatomate is chosen.
        if (ffmpegPath() && process.env.VIDEO_RENDERER !== "creatomate") {
          const renderId = await startCaptionJob(videoUrl, String(post.externalId))
          await prisma.socialPost.update({
            where: { id: post.id },
            data: { status: "CAPTIONS_PENDING", externalId: `cm_${renderId}`, mediaUrl: videoUrl },
          })
          console.log(`[social-autopilot] HeyGen done → captions on our server (${renderId}) for post ${post.id}`)
        } else if (creatomateKey) {
          // Pipe through Creatomate for kinetic captions before publishing
          const ctRes = await fetch("https://api.creatomate.com/v1/renders", {
            method: "POST",
            headers: { "Content-Type": "application/json", Authorization: `Bearer ${creatomateKey}` },
            body: JSON.stringify({
              source: {
                output_format: "mp4",
                frame_rate: 30,
                // Keep in step with the HeyGen dimension above — this caption pass
                // is the final output, so a smaller size here silently undoes it.
                width: 1080,
                height: 1920,
                elements: [
                  { id: "main-video", type: "video", source: videoUrl, fit: "cover", time: 0, duration: "auto" },
                  {
                    type: "text",
                    transcript: true,
                    transcript_source: "main-video",
                    transcript_effect: "highlight",
                    transcript_placement: "word",
                    transcript_highlight_color: "#FFD700",
                    font_family: "Montserrat",
                    font_weight: "800",
                    font_size: "7.5vh",
                    fill_color: "#FFFFFF",
                    stroke_color: "#000000",
                    stroke_width: "0.04em",
                    text_transform: "uppercase",
                    x: "50%",
                    y: "82%",
                    width: "88%",
                    height: "auto",
                  },
                ],
              },
            }),
          })
          const ctData = await ctRes.json()
          const ctRender = Array.isArray(ctData) ? ctData[0] : ctData
          if (ctRender?.id) {
            await prisma.socialPost.update({
              where: { id: post.id },
              data: { status: "CAPTIONS_PENDING", externalId: `cm_${ctRender.id}`, mediaUrl: videoUrl },
            })
            console.log(`[social-autopilot] HeyGen done → Creatomate captions started (${ctRender.id}) for post ${post.id}`)
          } else {
            // Creatomate submission failed — publish raw HeyGen video as fallback
            console.warn("[social-autopilot] Creatomate submission failed, publishing HeyGen video directly")
            await prisma.socialPost.update({ where: { id: post.id }, data: { status: "SCHEDULED", mediaUrl: videoUrl } })
            if (post.account) await publishPost({ ...post, mediaUrl: videoUrl }, post.account)
            completed++
          }
        } else {
          // No Creatomate key — publish HeyGen video directly
          await prisma.socialPost.update({ where: { id: post.id }, data: { status: "SCHEDULED", mediaUrl: videoUrl } })
          if (post.account) await publishPost({ ...post, mediaUrl: videoUrl }, post.account)
          completed++
        }
      } else if (isFailed(heygenStatus)) {
        await prisma.socialPost.update({ where: { id: post.id }, data: { status: "FAILED" } })
      }
    } catch (err) {
      console.error(`[social-autopilot] HeyGen check failed for post ${post.id}:`, err)
    }
  }

  // ── Step B: Poll renders (our own ffmpeg renderer or Creatomate) and publish
  {
    const captionsPending = await prisma.socialPost.findMany({
      where: { status: "CAPTIONS_PENDING", externalId: { startsWith: "cm_" } },
      include: { account: true },
    })
    checked += captionsPending.length

    for (const post of captionsPending) {
      try {
        const renderId = post.externalId!.replace(/^cm_/, "")
        if (!renderId.startsWith("ff_") && !creatomateKey) continue
        const st = await getRenderStatus(renderId)

        if (st.status === "succeeded" && st.url) {
          await prisma.socialPost.update({ where: { id: post.id }, data: { status: "SCHEDULED", mediaUrl: st.url } })
          if (post.account) await publishPost({ ...post, mediaUrl: st.url }, post.account)
          console.log(`[social-autopilot] Video ready → published post ${post.id}`)
          completed++
        } else if (st.status === "failed") {
          console.warn(`[social-autopilot] Video render failed for post ${post.id}: ${st.error || ""}`)
          if (post.account && post.mediaUrl) await publishPost(post, post.account)
          else await prisma.socialPost.update({ where: { id: post.id }, data: { status: "FAILED", errorMessage: `Video: ${st.error || "render failed"}`.slice(0, 500) } })
          completed++
        }
      } catch (err) {
        console.error(`[social-autopilot] Video render check failed for post ${post.id}:`, err)
      }
    }
  }

  // ── Step C: Instagram Reels still processing → publish once FINISHED ─────
  {
    const igPending = await prisma.socialPost.findMany({
      where: { status: "IG_PROCESSING", externalId: { startsWith: "igc_" } },
      include: { account: true },
    })
    checked += igPending.length
    for (const post of igPending) {
      const token = post.account?.accessToken
      const pageId = post.account?.pageId
      if (!token || !pageId) continue
      const containerId = post.externalId!.slice(4)
      try {
        const st = await fetch(`https://graph.facebook.com/v19.0/${containerId}?fields=status_code,status&access_token=${token}`).then(r => r.json())
        console.log(`[social-autopilot] Instagram container ${containerId} (post ${post.id}): ${st.status_code || "?"} ${st.status || st.error?.message || ""}`)
        if (st.status_code === "FINISHED") {
          const pub = await fetch(`https://graph.facebook.com/v19.0/${pageId}/media_publish`, {
            method: "POST", body: new URLSearchParams({ creation_id: containerId, access_token: token }),
          }).then(r => r.json())
          if (pub.error) throw new Error(pub.error.message)
          await prisma.socialPost.update({ where: { id: post.id }, data: { status: "PUBLISHED", publishedAt: new Date(), externalId: pub.id } })
          const comment = await generateEngagementComment("INSTAGRAM", post.content)
          postInstagramComment(pub.id, token, comment)
          console.log(`[social-autopilot] Instagram Reel published from container ${containerId} (post ${post.id})`)
          completed++
        } else if (st.status_code === "ERROR" || st.status_code === "EXPIRED" || st.error || Date.now() - post.updatedAt.getTime() > 6 * 3600000) {
          await prisma.socialPost.update({ where: { id: post.id }, data: { status: "FAILED", errorMessage: `Instagram container ${st.status_code || "timeout"}: ${st.status || ""}`.slice(0, 500) } })
          completed++
        }
      } catch (err) {
        console.error(`[social-autopilot] Instagram container check failed for post ${post.id}:`, err)
      }
    }
  }

  return { checked, completed }
}

// ─── publishPost — platform-specific publishing ───────────────────────────────

type AccountLike = {
  platform: string
  accountId: string | null
  accessToken: string | null
  refreshToken: string | null
  pageId: string | null
}

type PostLike = {
  id: string
  platform: string
  content: string
  mediaUrl: string | null
  prompt: string | null
}

async function publishToFacebook(account: AccountLike, post: PostLike): Promise<string> {
  if (!account.accessToken || !account.pageId) throw new Error("Facebook: missing credentials")

  const isVideo = !!(post.mediaUrl?.match(/\.(mp4|mov|avi|m4v)(\?|$)/i) || post.mediaUrl?.includes("heygen") || post.mediaUrl?.includes("creatomate"))
  const isImage = !!(post.mediaUrl && !isVideo)

  let res: Response

  if (isVideo) {
    const body = new URLSearchParams({
      access_token: account.accessToken,
      description: post.content,
      file_url: post.mediaUrl!,
    })
    res = await fetch(`https://graph.facebook.com/v19.0/${account.pageId}/videos`, { method: "POST", body })
  } else if (isImage) {
    const isPexels = post.mediaUrl!.includes("pexels.com") || post.mediaUrl!.includes("images.pexels")
    const isUnsplash = post.mediaUrl!.includes("unsplash.com")

    if (isPexels || isUnsplash) {
      // Public CDN — Facebook fetches these fine with url parameter
      const body = new URLSearchParams({
        access_token: account.accessToken,
        caption: post.content,
        url: post.mediaUrl!,
      })
      res = await fetch(`https://graph.facebook.com/v19.0/${account.pageId}/photos`, { method: "POST", body })
    } else {
      // Cloudinary or other: download and re-upload as binary to avoid code 324
      try {
        const imgRes = await fetch(post.mediaUrl!)
        if (!imgRes.ok) throw new Error(`Image fetch ${imgRes.status}`)
        const imgBuffer = await imgRes.arrayBuffer()
        const contentType = imgRes.headers.get("content-type") || "image/jpeg"
        const formData = new FormData()
        formData.append("access_token", account.accessToken)
        formData.append("caption", post.content)
        formData.append("source", new Blob([imgBuffer], { type: contentType }), "photo.jpg")
        res = await fetch(`https://graph.facebook.com/v19.0/${account.pageId}/photos`, { method: "POST", body: formData })
      } catch (imgErr) {
        // Fallback: use a guaranteed-public Unsplash URL so post always has an image
        console.warn("[facebook] Binary upload failed, using Unsplash fallback:", imgErr)
        const fallbackUrl = "https://images.unsplash.com/photo-1600596542815-ffad4c1539a9?w=1080&q=80"
        res = await fetch(`https://graph.facebook.com/v19.0/${account.pageId}/photos`, {
          method: "POST",
          body: new URLSearchParams({ access_token: account.accessToken, caption: post.content, url: fallbackUrl }),
        })
      }
    }
  } else {
    res = await fetch(`https://graph.facebook.com/v19.0/${account.pageId}/feed`, {
      method: "POST",
      body: new URLSearchParams({ access_token: account.accessToken, message: post.content }),
    })
  }

  const data = await res.json()
  if (data.error) throw new Error(`Facebook API: ${data.error.message} (code ${data.error.code})`)
  return (data.post_id ?? data.id) as string
}

/** Instagram is still processing the video; publish later from the container. */
class IgProcessingError extends Error {
  constructor(public containerId: string) { super(`Instagram still processing container ${containerId}`) }
}

async function publishToInstagram(account: AccountLike, post: PostLike): Promise<string> {
  if (!account.accessToken || !account.pageId) throw new Error("Instagram: missing credentials")

  // Detect video by extension OR common video CDN patterns (HeyGen, Creatomate, etc.)
  const isVideo = !!(
    post.mediaUrl?.match(/\.(mp4|mov|avi|m4v)(\?|$)/i) ||
    post.mediaUrl?.includes("heygen") ||
    post.mediaUrl?.includes("creatomate") ||
    post.mediaUrl?.includes("video")
  )

  const containerParams: Record<string, string> = {
    caption: post.content,
    access_token: account.accessToken,
  }

  if (isVideo && post.mediaUrl) {
    // Instagram requires REELS media_type for video content (VIDEO type is deprecated)
    containerParams.media_type = "REELS"
    containerParams.video_url = post.mediaUrl
    containerParams.share_to_feed = "true"
  } else if (post.mediaUrl) {
    containerParams.image_url = post.mediaUrl
  } else {
    throw new Error("Instagram: media URL required")
  }

  // Trial Reels: Instagram shows the video ONLY to non-followers first, and
  // shares it with followers if it performs well (SS_PERFORMANCE). Catherine
  // asked for this (Nov 2026) to reach new people. Setting
  // "instagram_trial_reels" = "off" turns it off. If Instagram rejects the
  // trial parameters, the video is posted as a normal Reel and she is told.
  const trialSetting = isVideo
    ? await prisma.setting.findUnique({ where: { key: "instagram_trial_reels" } }).catch(() => null)
    : null
  const tryTrial = isVideo && trialSetting?.value !== "off"
  const createContainer = (params: Record<string, string>, version: string) =>
    fetch(`https://graph.facebook.com/${version}/${account.pageId}/media`, { method: "POST", body: new URLSearchParams(params) })
      .then(r => r.json())

  let container: any
  if (tryTrial) {
    const trialParams = { ...containerParams, trial_params: JSON.stringify({ graduation_strategy: "SS_PERFORMANCE" }) }
    delete (trialParams as Record<string, string>).share_to_feed
    container = await createContainer(trialParams, "v23.0")
    if (container.error) {
      const why = `${container.error.message} (code ${container.error.code})`
      console.warn(`[instagram] Trial Reel rejected — posting as a normal Reel: ${why}`)
      await prisma.aINotification.create({ data: { type: "SOCIAL", title: "Instagram no aceptó el Trial Reel", body: `El video se publicó como Reel normal (lo ven tus seguidores). Motivo de Instagram: ${why.slice(0, 200)}`, priority: "LOW", metadata: "ig-trial-reel-rejected" } }).catch(() => {})
      container = await createContainer(containerParams, "v19.0")
    } else {
      console.log(`[instagram] Trial Reel container ${container.id} (non-followers first)`)
    }
  } else {
    container = await createContainer(containerParams, "v19.0")
  }
  if (container.error) {
    throw new Error(`Instagram API: ${container.error.message} (code ${container.error.code}, subcode ${container.error.error_subcode ?? "n/a"})`)
  }
  if (!container.id) throw new Error("Instagram: container creation returned no ID")

  // Poll until container is FINISHED — videos can take 30-60s to process
  let attempts = 0
  while (attempts < 20) {
    await new Promise(r => setTimeout(r, 5000))
    const statusRes = await fetch(
      `https://graph.facebook.com/v19.0/${container.id}?fields=status_code,status&access_token=${account.accessToken}`
    )
    const statusData = await statusRes.json()
    console.log(`[instagram] Container ${container.id} status: ${statusData.status_code}`)
    if (statusData.status_code === "FINISHED") break
    if (statusData.status_code === "ERROR" || statusData.status_code === "EXPIRED") {
      throw new Error(`Instagram container failed: ${statusData.status_code} — ${statusData.status ?? "check video URL is publicly accessible"}`)
    }
    attempts++
  }
  // Longer Reels can take several minutes on Instagram's side. Hand the
  // container to the hourly check instead of failing the post.
  if (attempts >= 20) throw new IgProcessingError(container.id)

  const publishRes = await fetch(
    `https://graph.facebook.com/v19.0/${account.pageId}/media_publish`,
    {
      method: "POST",
      body: new URLSearchParams({
        creation_id: container.id,
        access_token: account.accessToken,
      }),
    }
  )
  const published = await publishRes.json()
  if (published.error) throw new Error(`Instagram publish: ${published.error.message} (code ${published.error.code})`)
  return published.id as string
}

// ─── Post a comment after publishing (engagement boost) ──────────────────────

export async function postFacebookComment(postId: string, accessToken: string, message: string): Promise<void> {
  try {
    const res = await fetch(`https://graph.facebook.com/v19.0/${postId}/comments`, {
      method: "POST",
      body: new URLSearchParams({ message, access_token: accessToken }),
    })
    const data = await res.json()
    if (data.error) console.error("[social-autopilot] Facebook comment failed:", data.error.message)
    else console.log(`[social-autopilot] Facebook comment posted on ${postId}`)
  } catch (e) {
    console.error("[social-autopilot] Facebook comment error:", e)
  }
}

export async function postInstagramComment(mediaId: string, accessToken: string, text: string): Promise<void> {
  try {
    const res = await fetch(`https://graph.facebook.com/v19.0/${mediaId}/comments`, {
      method: "POST",
      body: new URLSearchParams({ message: text, access_token: accessToken }),
    })
    const data = await res.json()
    if (data.error) console.error("[social-autopilot] Instagram comment failed:", data.error.message)
    else console.log(`[social-autopilot] Instagram comment posted on ${mediaId}`)
  } catch (e) {
    console.error("[social-autopilot] Instagram comment error:", e)
  }
}

async function generateEngagementComment(platform: string, postContent: string): Promise<string> {
  // Posts end with "Comenta DOMUS / CASA…", which the DM automation answers
  // (lib/projects commentKeywordReply). Echo that keyword instead of inventing
  // a different one the automation doesn't know.
  const kw = postContent.match(/Comenta\s+([A-ZÁÉÍÓÚÑ]{2,})\b/)?.[1]
  if (kw) return `👇 Comenta ${kw} aquí y te llega la información por mensaje privado.`
  try {
    const res = await anthropic.messages.create({
      model: "claude-haiku-4-5-20251001",
      max_tokens: 120,
      messages: [{
        role: "user",
        content: `Escribe UN comentario corto en español (máx 2 oraciones) para publicar justo después de este post en ${platform}. El objetivo es generar engagement: debe hacer UNA pregunta directa al lector o pedirles que comenten algo específico (ej: "¿SÍ o NO?", "¿Cuál es tu duda?"). Solo el texto del comentario, sin comillas.\n\nPost: ${postContent.slice(0, 300)}`,
      }],
    })
    return res.content[0].type === "text" ? res.content[0].text.trim() : "¿Tienes preguntas sobre el mercado de Miami? ¡Comenta abajo! 👇"
  } catch {
    return "¿Tienes preguntas sobre el mercado de Miami? ¡Comenta abajo! 👇"
  }
}

/**
 * Publish a photo post to TikTok.
 *
 * The old code POSTed to `/v2/post/publish/text/init/` with `source:
 * "FILE_UPLOAD"` and a video size of zero. That endpoint does not exist —
 * TikTok has no text-only posting, it is a video and photo platform — so the
 * request hit a 404 HTML page and the failure surfaced as
 * `Unexpected token '<', "<html>` when the response was parsed as JSON. It
 * could never have worked, on any token.
 *
 * The real endpoint for a still image is `/v2/post/publish/content/init/` with
 * `media_type: "PHOTO"` and `source: "PULL_FROM_URL"`, which is why a post
 * with no image is refused here instead of attempted.
 *
 * TWO THINGS LIVE OUTSIDE THIS CODE and will still reject the request:
 *
 *  - The image URL's domain has to be verified in the TikTok for Developers
 *    portal (their Media Transfer Guide). Our images come from Cloudinary, so
 *    `res.cloudinary.com` — or whatever CDN host the upload returns — needs a
 *    URL-prefix verification there.
 *  - An unaudited app can only post with SELF_ONLY visibility. Until TikTok
 *    audits the app, `PUBLIC_TO_EVERYONE` is rejected; `TIKTOK_PRIVACY_LEVEL`
 *    exists so posts can at least land privately in the meantime.
 *
 * Both produce a real JSON error now rather than an HTML parse failure, so the
 * reason shows up in the post's errorMessage instead of being a mystery.
 */
/**
 * The photo URL TikTok is told to pull. TikTok only pulls from a URL prefix
 * verified in its developer portal, so Cloudinary images go through our own
 * domain (app/media/[...path]) and are converted to JPEG, which TikTok accepts
 * (it refuses PNG). Our own hosts are normalized to the www domain.
 */
export function tiktokPhotoUrl(url: string): string {
  const site = (process.env.TIKTOK_MEDIA_BASE || "https://www.catherinegomezrealtor.com").replace(/\/$/, "")
  let u: URL
  try { u = new URL(url) } catch { return url }
  if (u.hostname === "res.cloudinary.com") {
    let path = u.pathname.replace(/^\//, "")
    path = path.replace(/\/image\/upload\//, "/image/upload/f_jpg/")
    return `${site}/media/${path}`
  }
  if (u.hostname === "lofty-production.up.railway.app" || /(^|\.)catherinegomezrealtor\.com$/.test(u.hostname)) {
    return `${site}${u.pathname}${u.search}`
  }
  return url
}

async function publishToTikTok(account: AccountLike, post: PostLike): Promise<string> {
  if (!post.mediaUrl) {
    throw new Error("TikTok: no admite publicaciones de solo texto — este post necesita una imagen")
  }
  // Access tokens last 24h: renew from the refresh token before every post.
  const fresh = await refreshTikTokToken().catch(() => null)
  const accessToken = fresh?.accessToken || account.accessToken
  if (!accessToken) throw new Error("TikTok: missing access token")

  const res = await fetch("https://open.tiktokapis.com/v2/post/publish/content/init/", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json; charset=UTF-8",
    },
    body: JSON.stringify({
      media_type: "PHOTO",
      post_mode: "DIRECT_POST",
      post_info: {
        title: post.content.slice(0, 90),
        description: post.content.slice(0, 4000),
        privacy_level: process.env.TIKTOK_PRIVACY_LEVEL || "PUBLIC_TO_EVERYONE",
        disable_comment: false,
        auto_add_music: true,
      },
      source_info: {
        source: "PULL_FROM_URL",
        photo_cover_index: 0,
        photo_images: [tiktokPhotoUrl(post.mediaUrl)],
      },
    }),
  })

  // Read as text first. A non-JSON body is exactly how the old bug presented,
  // and `res.json()` on an HTML error page throws a parse error that says
  // nothing about what TikTok actually refused.
  const raw = await res.text()
  let data: any = {}
  try { data = JSON.parse(raw) } catch {
    throw new Error(`TikTok respondió HTTP ${res.status} sin JSON: ${raw.slice(0, 200)}`)
  }

  if (!res.ok || (data.error?.code && data.error.code !== "ok")) {
    const code = data.error?.code || `HTTP ${res.status}`
    const msg = data.error?.message || "TikTok publish failed"
    throw new Error(`TikTok (${code}): ${msg}`)
  }

  const publishId = data.data?.publish_id
  if (!publishId) throw new Error(`TikTok no devolvió publish_id: ${raw.slice(0, 200)}`)
  // Publishing is asynchronous; publish_id is what /v2/post/publish/status/fetch/
  // takes if the status is ever polled.
  return publishId as string
}

async function publishToLinkedIn(account: AccountLike, post: PostLike): Promise<string> {
  if (!account.accessToken || !account.accountId) throw new Error("LinkedIn: missing credentials")

  const text = post.mediaUrl
    ? `${post.content}\n\n${post.mediaUrl}`
    : post.content

  const body = {
    author: `urn:li:person:${account.accountId}`,
    lifecycleState: "PUBLISHED",
    specificContent: {
      "com.linkedin.ugc.ShareContent": {
        shareCommentary: { text },
        shareMediaCategory: "NONE",
      },
    },
    visibility: {
      "com.linkedin.ugc.MemberNetworkVisibility": "PUBLIC",
    },
  }

  const res = await fetch("https://api.linkedin.com/v2/ugcPosts", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${account.accessToken}`,
      "Content-Type": "application/json",
      "X-Restli-Protocol-Version": "2.0.0",
    },
    body: JSON.stringify(body),
  })
  const data = await res.json()
  if (data.status && data.status >= 400) throw new Error(data.message ?? "LinkedIn publish failed")
  return data.id as string
}

async function publishToYouTube(account: AccountLike, post: PostLike): Promise<string> {
  if (!account.refreshToken) throw new Error("YouTube: missing refresh token — re-authorize via Accounts tab")
  if (!post.mediaUrl) throw new Error("YouTube: no video URL to upload")
  // Guard: only upload actual video files — reject images passed by mistake
  const looksLikeImage = /\.(png|jpg|jpeg|webp|gif|svg)(\?|$)/i.test(post.mediaUrl)
  if (looksLikeImage) throw new Error("YouTube: mediaUrl is an image, not a video — skipping to avoid failed upload")

  // Parse YouTube metadata stored in the prompt field
  let youtubeTitle = `Mercado Inmobiliario Miami ${new Date().getFullYear()} — Catherine Gomez Realtor`
  let youtubeDescription = post.content
  let youtubeTags: string[] = ["miami real estate", "catherine gomez realtor", "brickell miami", "south florida real estate"]
  let privacyStatus: "public" | "unlisted" = "public"

  try {
    const meta = JSON.parse(post.prompt ?? "{}")
    if (meta.youtubeTitle) youtubeTitle = meta.youtubeTitle
    if (meta.youtubeDescription) youtubeDescription = meta.youtubeDescription
    if (Array.isArray(meta.youtubeTags) && meta.youtubeTags.length > 0) youtubeTags = meta.youtubeTags
    // The test video from /social goes up unlisted: only people with the link see it.
    if (meta.test) privacyStatus = "unlisted"
  } catch {
    // prompt not JSON — use defaults
  }

  // uploadVideoToYouTube throws with a specific reason on failure (expired token,
  // missing env vars, download failure, etc.) — let it propagate to errorMessage.
  const youtubeUrl = await uploadVideoToYouTube({
    videoUrl: post.mediaUrl,
    title: youtubeTitle,
    description: youtubeDescription,
    tags: youtubeTags,
    refreshToken: account.refreshToken,
    privacyStatus,
  })

  return youtubeUrl
}

/**
 * Google Business Profile. `accountId` holds the location resource name
 * ("accounts/x/locations/y") that the OAuth callback resolved — Local Posts are
 * created under a location, not a user.
 *
 * The call to action points at the site rather than at a phone number, since a
 * number in the body is what gets these posts removed. The profile already
 * carries the Call button.
 */
async function publishToGoogleBusiness(account: AccountLike, post: PostLike): Promise<string> {
  if (!account.refreshToken) throw new Error("Google Business: falta el refresh token — reconecta la cuenta")
  if (!account.accountId) throw new Error("Google Business: falta la ubicación del perfil — reconecta la cuenta")

  const site = process.env.NEXT_PUBLIC_APP_URL || "https://www.catherinegomezrealtor.com"
  return publishGoogleBusinessPost({
    locationName: account.accountId,
    refreshToken: account.refreshToken,
    content: post.content,
    mediaUrl: post.mediaUrl,
    ctaUrl: site,
  })
}

export async function publishPost(post: PostLike, account: AccountLike, opts: { engagementComment?: boolean } = {}): Promise<void> {
  let externalId: string | undefined

  try {
    if (post.platform === "FACEBOOK") {
      externalId = await publishToFacebook(account, post)
    } else if (post.platform === "INSTAGRAM") {
      externalId = await publishToInstagram(account, post)
    } else if (post.platform === "TIKTOK") {
      externalId = await publishToTikTok(account, post)
    } else if (post.platform === "LINKEDIN") {
      externalId = await publishToLinkedIn(account, post)
    } else if (post.platform === "YOUTUBE") {
      externalId = await publishToYouTube(account, post)
    } else if (post.platform === "GOOGLE_BUSINESS") {
      externalId = await publishToGoogleBusiness(account, post)
    } else {
      console.log(`[social-autopilot] Skipping unsupported platform: ${post.platform}`)
      return
    }

    await prisma.socialPost.update({
      where: { id: post.id },
      data: { status: "PUBLISHED", publishedAt: new Date(), externalId },
    })

    // Auto-comment for engagement (fire-and-forget, non-fatal)
    if (opts.engagementComment !== false && externalId && account.accessToken && (post.platform === "FACEBOOK" || post.platform === "INSTAGRAM")) {
      const comment = await generateEngagementComment(post.platform, post.content)
      if (post.platform === "FACEBOOK") {
        postFacebookComment(externalId, account.accessToken, comment)
      } else {
        postInstagramComment(externalId, account.accessToken, comment)
      }
    }
  } catch (err) {
    if (err instanceof IgProcessingError) {
      console.log(`[social-autopilot] Instagram still processing post ${post.id} — will publish from the hourly check`)
      await prisma.socialPost.update({
        where: { id: post.id },
        data: { status: "IG_PROCESSING", externalId: `igc_${err.containerId}` },
      })
      return
    }
    const msg = err instanceof Error ? err.message : String(err)
    console.error(`[social-autopilot] Publish failed for ${post.platform} (post ${post.id}): ${msg}`)
    await prisma.socialPost.update({
      where: { id: post.id },
      data: { status: "FAILED", errorMessage: msg.slice(0, 500) },
    })
  }
}

// ─── runAutopilot — main entry point ─────────────────────────────────────────

export interface AutopilotResult {
  posted: number
  failed: number
  videoQueued: number
  skipped: number
  heygenError?: string
}

/** test: only YouTube, uploaded unlisted (the "Video de prueba" button on /social). */
export async function triggerVideoOnly(opts: { test?: boolean } = {}): Promise<{ videoId: string | null; error?: string }> {
  const apiKey = process.env.HEYGEN_API_KEY
  if (!apiKey) return { videoId: null, error: "HEYGEN_API_KEY not set" }
  if (opts.test && !(await prisma.socialAccount.findFirst({ where: { platform: "YOUTUBE", isConnected: true } }))) {
    return { videoId: null, error: "YouTube no está conectado: conéctalo en Social → Cuentas" }
  }

  try {
    const now = new Date()
    const dayOfWeek = now.getDay()
    let research: ResearchBrief | undefined
    try { research = await researchViralContent(dayOfWeek) } catch { /* use defaults */ }

    const videoScript = await generateVideoScript(dayOfWeek, research)
    generateGuideFromScript(videoScript).catch(e => console.error("[social-autopilot] Guide generation failed:", e))
    const videoId = await triggerHeyGenVideo(videoScript, dayOfWeek)

    if (!videoId) return { videoId: null, error: "HeyGen returned no video_id — check Railway logs" }

    // Store a pending SocialPost record for each connected account so checkHeygenVideos can publish it later
    const accounts = await prisma.socialAccount.findMany({ where: { isConnected: true, ...(opts.test ? { platform: "YOUTUBE" } : {}) } })
    const promptMeta = research || opts.test
      ? JSON.stringify({ theme: research?.trendingTopic, youtubeTitle: research?.youtubeTitle, youtubeDescription: research?.youtubeDescription, youtubeTags: research?.youtubeTags, ...(opts.test ? { test: true } : {}) })
      : "manual video trigger"

    for (const account of accounts) {
      const content = await generateContent(account.platform, dayOfWeek, research)
      await prisma.socialPost.create({
        data: {
          platform: account.platform,
          content,
          postType: "POST",
          status: "GENERATING_VIDEO",
          scheduledAt: now,
          aiGenerated: true,
          accountId: account.id,
          externalId: videoId,
          prompt: promptMeta,
        },
      })
    }

    console.log(`[social-autopilot] Manual video trigger — videoId: ${videoId}, pending posts: ${accounts.length}`)
    return { videoId }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    console.error("[social-autopilot] triggerVideoOnly failed:", err)
    return { videoId: null, error: msg }
  }
}

export async function runAutopilot(slot: "morning" | "evening"): Promise<AutopilotResult> {
  const result: AutopilotResult = { posted: 0, failed: 0, videoQueued: 0, skipped: 0 }

  // 0. Check if auto-pilot is enabled
  const config = await prisma.socialAutoPilotConfig.findFirst()
  if (!config?.isEnabled) {
    console.log("[social-autopilot] Auto-pilot is disabled — skipping")
    return result
  }

  // 1. Get all connected accounts
  const accounts = await prisma.socialAccount.findMany({
    where: { isConnected: true },
  })

  if (accounts.length === 0) {
    console.log("[social-autopilot] No connected accounts — skipping")
    return result
  }

  const now = new Date()
  const dayOfWeek = now.getDay() // 0=Sun … 6=Sat

  // 2. Research viral formats for today (non-fatal — falls back gracefully)
  let research: ResearchBrief | undefined
  try {
    research = await researchViralContent(dayOfWeek)
    console.log(`[social-autopilot] Research brief ready — hook: "${research.viralHook}"`)
  } catch (err) {
    console.warn("[social-autopilot] Content research failed, using default themes:", err)
  }

  // 3. Morning slot: publish one blog post and capture its URL for social posts
  let morningBlogUrl: string | null = null
  let morningBlogTitle: string | null = null
  if (slot === "morning") {
    try {
      const blogResult = await publishBlogPost(dayOfWeek, research)
      if (blogResult) {
        const appUrl = process.env.NEXT_PUBLIC_APP_URL || "https://catherinegomezrealtor.com"
        morningBlogUrl = `${appUrl}/site/blog/${blogResult.slug}`
        morningBlogTitle = blogResult.title
        console.log(`[social-autopilot] Blog post published: "${blogResult.title}" → ${morningBlogUrl}`)
      } else {
        console.warn("[social-autopilot] Blog post publish returned null — check logs")
      }
    } catch (err) {
      console.error("[social-autopilot] Blog post publish threw:", err)
    }
  }

  // 4. Is this a video slot? Evening + (Tuesday=2 or Friday=5) + videoEnabled toggle
  const isVideoSlot = slot === "evening"
    && (dayOfWeek === 2 || dayOfWeek === 5)
    && ((config as any).videoEnabled !== false)

  // 5. One faceless video (voice-over + real renders/footage) shared by all video platforms.
  let sharedVideoId: string | null = null
  let videoTitle: string | null = null
  const videoPlan = contentPlanFor(now, slot)
  if (isVideoSlot) {
    const cfg = facelessConfigured()
    if (!cfg.ok) {
      result.heygenError = `Video sin configurar: falta ${cfg.missing.join(", ")}`
      console.warn(`[social-autopilot] ${result.heygenError}`)
    } else {
      try {
        // Tuesday uses the script emailed to Catherine on Monday, so they match.
        const preset = dayOfWeek === 2 ? await takeWeeklyScript() : undefined
        const r = await startFacelessRender(research, videoPlan, preset)
        sharedVideoId = `cm_${r.renderId}`
        videoTitle = r.script.title
        console.log(`[social-autopilot] Faceless video queued — ${sharedVideoId} "${r.script.title}"`)
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err)
        console.error("[social-autopilot] Faceless video failed:", err)
        result.heygenError = msg
      }
    }
  }

  // 5b. Today's plan for this slot: audience, format, topic, comment keyword.
  const plan = videoPlan
  console.log(`[social-autopilot] Plan ${slot}: ${plan.audience} · ${plan.format} · Comenta ${plan.commentKeyword} · ${plan.theme.slice(0, 80)}`)

  // 6. Build prompt metadata to store with each post (YouTube uses this for title/tags)
  const promptMeta = research
    ? JSON.stringify({
        theme: plan.theme,
        audience: plan.audience,
        format: plan.format,
        commentKeyword: plan.commentKeyword,
        youtubeTitle: videoTitle || research.youtubeTitle,
        youtubeDescription: research.youtubeDescription,
        youtubeTags: research.youtubeTags,
      })
    : DAILY_THEMES[Math.floor(Math.random() * DAILY_THEMES.length)]

  // 7. Fetch recently used images once — shared across all accounts this run
  const usedMediaUrls = await getRecentlyUsedMediaUrls()

  // 7. Process each connected account independently
  // Link the day's article only when it is about the same thing as the post
  // (Catherine, Nov 2026: a "casas nuevas" post linked a Coral Gables article).
  if (morningBlogUrl && morningBlogTitle) {
    const postTopic = plan?.theme ?? research?.trendingTopic ?? ""
    const same = await sameTopic(morningBlogTitle, postTopic)
    console.log(`[social-autopilot] Blog link ${same ? "kept" : "left out"} — article "${morningBlogTitle}" vs post "${postTopic.slice(0, 80)}"`)
    if (!same) morningBlogUrl = null
  }

  for (const account of accounts) {
    try {
      // YouTube only gets real HeyGen MP4 videos — skip it on non-video slots
      // Also skip if it IS a video slot but HeyGen failed to generate a video
      if (account.platform === "YOUTUBE" && (!isVideoSlot || (isVideoSlot && !sharedVideoId))) {
        if (!isVideoSlot) {
          console.log("[social-autopilot] Skipping YouTube — no video today (use Tue/Fri evening slot)")
        } else {
          console.log("[social-autopilot] Skipping YouTube — video generation failed this slot")
        }
        result.skipped++
        continue
      }
      // 7a. Generate platform-specific content (research-enriched + AIO optimized)
      // The plan's "Comenta X" is only answered on Facebook and Instagram
      // (lib/comment-keywords), so other platforms keep their own prompt.
      const usesPlan = account.platform === "FACEBOOK" || account.platform === "INSTAGRAM"
      let content = await generateContent(account.platform, dayOfWeek, research, morningBlogUrl, usesPlan ? plan : undefined)
      // Every Short points somewhere that turns a viewer into a lead.
      if (account.platform === "YOUTUBE" && sharedVideoId) {
        content = `${content}\n\n📅 Webinar gratis en vivo, todos los jueves 7 PM (hora de Colombia): ${WEBINAR_SERIES_URL}` +
          (plan.project ? `\n🏙️ ${plan.project.name}: ${(process.env.NEXT_PUBLIC_APP_URL || "https://www.catherinegomezrealtor.com")}${plan.project.href}` : "")
      }

      // 7b. Determine media handling
      let mediaUrl: string | null = null
      let postStatus = "SCHEDULED"
      let externalId: string | null = null
      let useVideoFlow = false

      if (isVideoSlot && sharedVideoId) {
        // Creatomate render in flight — the hourly check publishes it.
        externalId = sharedVideoId
        postStatus = "CAPTIONS_PENDING"
        useVideoFlow = true
      }

      if (!useVideoFlow) {
        // A post about a real project shows that project's real render — an
        // AI picture of "Domus" would not be Domus. Otherwise: stock/AI image
        // on the day's topic, falling back to an unused Unsplash photo.
        const appUrl = process.env.NEXT_PUBLIC_APP_URL || "https://www.catherinegomezrealtor.com"
        mediaUrl = usesPlan && plan.project
          ? `${appUrl}${plan.project.img}`
          : await generateAndUploadImage(dayOfWeek, research, usedMediaUrls, plan.theme, usesPlan ? plan.audience : undefined)
        if (!mediaUrl) {
          mediaUrl = pickUnusedFallback(usedMediaUrls)
          console.log("[social-autopilot] Using fallback Unsplash image (AI image generation failed):", mediaUrl)
        }
        // Track this URL so subsequent accounts in the same run don't repeat it
        if (mediaUrl) usedMediaUrls.add(mediaUrl)
      }

      // 7c. Create SocialPost record
      const post = await prisma.socialPost.create({
        data: {
          platform: account.platform,
          content,
          mediaUrl,
          postType: "POST",
          status: postStatus,
          scheduledAt: now,
          aiGenerated: true,
          accountId: account.id,
          externalId,
          prompt: promptMeta,
        },
      })

      if (useVideoFlow) {
        result.videoQueued++
        console.log(`[social-autopilot] Video queued for ${account.platform} (videoId: ${externalId})`)
      } else {
        // Publish immediately
        await publishPost(post, account)

        const updated = await prisma.socialPost.findUnique({ where: { id: post.id } })
        if (updated?.status === "PUBLISHED") {
          result.posted++
        } else {
          result.failed++
        }
      }
    } catch (err) {
      console.error(
        `[social-autopilot] Failed to process account ${account.platform} (${account.id}):`,
        err
      )
      result.failed++
    }
  }

  console.log(`[social-autopilot] Done — slot=${slot} day=${dayOfWeek}`, result)
  return result
}

/**
 * The blog article comes back as tagged sections, not JSON: an article is
 * HTML full of class="…" quotes, and one unescaped quote inside a JSON
 * string threw away the whole post (SyntaxError at position 4302). JSON is
 * still accepted in case the model answers in the old shape.
 */
function parseBlogPost(text: string): BlogPostData | null {
  const pick = (tag: string) => {
    const m = text.match(new RegExp(`<${tag}>([\\s\\S]*?)(?:</${tag}>|$)`, "i"))
    return m ? m[1].trim() : ""
  }
  const title = pick("title")
  const content = pick("content")
  if (title && content) {
    return {
      title,
      excerpt: pick("excerpt"),
      content,
      tags: pick("tags").split(",").map(t => t.trim()).filter(Boolean).slice(0, 8),
      sectionImagePrompts: [pick("image1"), pick("image2")].filter(Boolean),
    } as BlogPostData
  }
  const clean = text.replace(/^```(?:json)?\n?/, "").replace(/\n?```$/, "").trim()
  try { return JSON.parse(clean) as BlogPostData } catch {}
  console.error("[social-autopilot] Blog post: could not read the model's answer")
  return null
}
