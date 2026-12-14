/**
 * Video from a listing link: paste the URL of a listing or project page →
 * read its title, price, details and photos → AI writes a short ad-style
 * narration from those facts only → voiceover → vertical 9:16 video with the
 * listing's own photos, hook, captions and call to action (the same local
 * ffmpeg renderer the faceless Reels use). Runs in the background; poll with
 * getRenderStatus("ff_<id>").
 */
import Anthropic from "@anthropic-ai/sdk"
import { randomUUID } from "crypto"
import { isIP } from "net"
import { prisma } from "@/lib/prisma"
import { PROJECTS } from "@/lib/projects"
import { projectKnowledgeFor } from "@/lib/project-knowledge"
import { brandBlock } from "@/lib/brand"
import { synthesizeVoice, wordTimings, setJob, pickMusic, projectImages } from "@/lib/faceless-video"
import { renderShort, buildCaptions, estimateWords, ffmpegPath, type VideoFormat } from "@/lib/local-video"

const BASE = process.env.NEXT_PUBLIC_APP_URL || "https://www.catherinegomezrealtor.com"
const OWN_HOSTS = ["catherinegomezrealtor.com", "www.catherinegomezrealtor.com"]

export type ListingInfo = {
  url: string
  title: string
  description: string
  price: string
  details: string
  images: string[]
  /** True when the page is one of Catherine's own project pages. */
  own: boolean
}

export type ListingScript = { hook: string; voice: string; cta: string; caption: string; title: string }

// ─── Reading the page ────────────────────────────────────────────────────────

/** Only public http(s) pages: no localhost, private networks or bare internal names. */
export function checkUrl(raw: string): URL {
  let u: URL
  try { u = new URL(raw.trim()) } catch { throw new Error("Ese enlace no es válido. Copia la dirección completa (empieza con https://).") }
  if (!/^https?:$/.test(u.protocol)) throw new Error("El enlace debe empezar con https://")
  const h = u.hostname.toLowerCase()
  const privateIp = isIP(h) && (/^(10\.|127\.|0\.|169\.254\.|192\.168\.)/.test(h) || /^172\.(1[6-9]|2\d|3[01])\./.test(h) || h.includes(":"))
  if (h === "localhost" || h.endsWith(".local") || h.endsWith(".internal") || !h.includes(".") || privateIp) {
    throw new Error("Ese enlace no es una página pública.")
  }
  return u
}

function decode(s: string): string {
  return s
    .replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/\s+/g, " ").trim()
}

function meta(html: string, key: string): string {
  const re = new RegExp(`<meta[^>]+(?:property|name)=["']${key}["'][^>]*>`, "i")
  const tag = html.match(re)?.[0]
  return tag ? decode(tag.match(/content=["']([^"']*)["']/i)?.[1] || "") : ""
}

/** Everything useful out of the page's JSON-LD blocks (price, address, rooms, images). */
function jsonLd(html: string): { price?: string; details: string[]; images: string[]; name?: string; description?: string } {
  const out = { details: [] as string[], images: [] as string[] } as { price?: string; details: string[]; images: string[]; name?: string; description?: string }
  const blocks = html.match(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi) || []
  const walk = (n: any, depth = 0) => {
    if (!n || depth > 6) return
    if (Array.isArray(n)) { n.forEach(x => walk(x, depth + 1)); return }
    if (typeof n !== "object") return
    if (n["@graph"]) walk(n["@graph"], depth + 1)
    const type = String(n["@type"] || "")
    if (/FAQPage|BreadcrumbList|Organization|WebSite|RealEstateAgent|Person/i.test(type)) return
    if (!out.name && typeof n.name === "string") out.name = n.name
    if (!out.description && typeof n.description === "string") out.description = n.description
    const offers = Array.isArray(n.offers) ? n.offers[0] : n.offers
    const price = offers?.price ?? offers?.lowPrice ?? n.price
    if (!out.price && price != null && price !== "") out.price = `${offers?.priceCurrency === "USD" || !offers?.priceCurrency ? "$" : offers.priceCurrency + " "}${Number(price) ? Number(price).toLocaleString("en-US") : price}`
    const a = n.address
    if (a && typeof a === "object") out.details.push([a.streetAddress, a.addressLocality, a.addressRegion].filter(Boolean).join(", "))
    if (n.numberOfRooms) out.details.push(`${typeof n.numberOfRooms === "object" ? n.numberOfRooms.value : n.numberOfRooms} habitaciones`)
    if (n.numberOfBedrooms) out.details.push(`${n.numberOfBedrooms} habitaciones`)
    if (n.numberOfBathroomsTotal) out.details.push(`${n.numberOfBathroomsTotal} baños`)
    if (n.floorSize?.value) out.details.push(`${n.floorSize.value} ${n.floorSize.unitText || n.floorSize.unitCode || "pies²"}`)
    const imgs = n.image ? (Array.isArray(n.image) ? n.image : [n.image]) : []
    for (const im of imgs) out.images.push(typeof im === "string" ? im : im?.url || im?.contentUrl || "")
    for (const k of ["itemOffered", "mainEntity", "about", "containsPlace"]) walk(n[k], depth + 1)
  }
  for (const b of blocks) {
    const body = b.replace(/^<script[^>]*>/i, "").replace(/<\/script>$/i, "")
    try { walk(JSON.parse(body)) } catch { /* bad JSON-LD on some sites */ }
  }
  return out
}

function pageImages(html: string): string[] {
  const out: string[] = []
  for (const m of Array.from(html.matchAll(/<img\b[^>]*>/gi))) {
    const tag = m[0]
    const srcset = tag.match(/\s(?:data-)?srcset=["']([^"']+)["']/i)?.[1]
    // Largest candidate from srcset, else src / data-src.
    const fromSet = srcset ? srcset.split(",").map(x => x.trim().split(/\s+/)).sort((a, b) => (parseInt(b[1]) || 0) - (parseInt(a[1]) || 0))[0]?.[0] : ""
    const src = fromSet || tag.match(/\s(?:data-src|src)=["']([^"']+)["']/i)?.[1] || ""
    const alt = (tag.match(/\salt=["']([^"']*)["']/i)?.[1] || "").toLowerCase()
    const w = Number(tag.match(/\swidth=["']?(\d+)/i)?.[1] || 0)
    if (!src || /logo|icon|avatar|sprite|badge|favicon|placeholder|pixel|tracking/i.test(src + " " + alt)) continue
    if (w && w < 300) continue
    out.push(src)
  }
  return out
}

function cleanImages(list: string[], base: URL): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const raw of list) {
    if (!raw || raw.startsWith("data:")) continue
    let abs: string
    try { abs = new URL(decode(raw), base).toString() } catch { continue }
    // Generated share cards (opengraph-image) carry text overlays: not photos.
    if (!/^https?:/.test(abs) || /\.(svg|gif)(\?|$)/i.test(abs) || /opengraph-image|twitter-image/i.test(abs)) continue
    // Next.js image optimizer → original file.
    try {
      const u = new URL(abs)
      if (u.pathname === "/_next/image" && u.searchParams.get("url")) abs = new URL(u.searchParams.get("url")!, base).toString()
    } catch { /* keep */ }
    const key = abs.replace(/[?#].*$/, "")
    if (seen.has(key)) continue
    seen.add(key)
    out.push(abs)
  }
  return out
}

export async function readListing(rawUrl: string): Promise<ListingInfo> {
  const u = checkUrl(rawUrl)
  const own = OWN_HOSTS.includes(u.hostname.toLowerCase())
  const project = own ? PROJECTS.find(p => u.pathname.replace(/\/+$/, "") === p.href) : undefined

  let html = ""
  try {
    const res = await fetch(u.toString(), {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36",
        Accept: "text/html,application/xhtml+xml",
        "Accept-Language": "es-US,es;q=0.9,en;q=0.8",
      },
      redirect: "follow",
      signal: AbortSignal.timeout(20000),
    })
    if (!res.ok) throw new Error(String(res.status))
    html = (await res.text()).slice(0, 3_000_000)
  } catch (e: any) {
    if (!project) {
      throw new Error(`No pude abrir esa página (${e?.message || "error"}). Algunos portales como Zillow o Realtor.com bloquean la lectura automática: pega los datos y las fotos a mano abajo.`)
    }
  }

  const ld = html ? jsonLd(html) : { details: [], images: [] as string[] }
  const title = ld.name || meta(html, "og:title") || decode(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || "") || project?.name || ""
  const description = meta(html, "og:description") || meta(html, "description") || ld.description || project?.summary || ""
  const price = ld.price || meta(html, "product:price:amount") || ""

  let images = cleanImages([
    meta(html, "og:image"), meta(html, "og:image:url"), meta(html, "twitter:image"),
    ...ld.images, ...pageImages(html),
  ], u)
  if (project) images = Array.from(new Set([...projectImages(project.img), ...images]))

  return {
    url: u.toString(),
    title: title.slice(0, 200),
    description: description.slice(0, 1200),
    price,
    details: Array.from(new Set(ld.details.filter(Boolean))).join(" · ").slice(0, 600),
    images: images.slice(0, 15),
    own,
  }
}

// ─── Script ──────────────────────────────────────────────────────────────────

const anthropic = new Anthropic()

export async function writeListingScript(info: ListingInfo, opts: { extra?: string; language: "es" | "en"; style: "ad" | "tour" }): Promise<ListingScript> {
  const project = info.own ? PROJECTS.find(p => new URL(info.url).pathname.replace(/\/+$/, "") === p.href) : undefined
  const facts = [
    project ? projectKnowledgeFor(project.href, `${BASE}/book`) : "",
    `Título de la página: ${info.title}`,
    info.price && `Precio: ${info.price}`,
    info.details && `Detalles: ${info.details}`,
    info.description && `Descripción: ${info.description}`,
    opts.extra && `Datos que agregó Catherine: ${opts.extra}`,
  ].filter(Boolean).join("\n")

  const es = opts.language === "es"
  const brand = await brandBlock().catch(() => "")
  const msg = await anthropic.messages.create({
    model: "claude-haiku-4-5-20251001",
    max_tokens: 900,
    system: `Eres guionista de anuncios en video vertical (Reels, TikTok, Facebook) para Catherine Gomez, Realtor con licencia en Florida. ${es ? "Escribe en español latino neutro (tú)." : "Write in natural US English."}
El video es voz en off sobre las fotos de la propiedad (no aparece nadie). Estilo: ${opts.style === "ad" ? "anuncio directo — gancho fuerte, 2 o 3 beneficios concretos y una llamada a la acción clara" : "recorrido — presenta la propiedad espacio por espacio, cálido y descriptivo"}.

Reglas:
- Usa SOLO los DATOS. No inventes precio, metros, habitaciones, amenidades, fechas, rentabilidad ni valorización. Si un dato no está, no lo menciones.
- Vivienda justa: describe la propiedad y la zona; nada sobre quién "debería" vivir ahí (familias, jóvenes, religión, origen, etc.) ni "barrio seguro".
- Los primeros 3 segundos deciden todo: abre con el precio, un detalle sorprendente o una pregunta.
- Frases cortas. Nada de saludos.
- En la narración (<voice>) escribe los números como se dicen en voz alta. En <hook> usa cifras ("$450K", "3 hab").
- Menciona una vez a "Catherine Gomez, Realtor${es ? " en Miami" : " in Miami"}" en tercera persona.
- Cierra invitando a escribirle o agendar una visita/llamada.${brand ? `\n\n${brand}` : ""}`,
    messages: [{
      role: "user",
      content: `DATOS:\n${facts}\n\nDevuelve SOLO estas etiquetas:
<hook>texto en pantalla de los primeros 3 segundos, máximo 8 palabras</hook>
<voice>narración de 70 a 90 palabras (unos 35 segundos)</voice>
<cta>texto final en pantalla, máximo 6 palabras (por ejemplo: "${es ? "Agenda tu visita" : "Book your tour"}")</cta>
<title>título corto del video, máximo 60 caracteres</title>
<caption>texto para publicar con el video: 2 o 3 frases, 3 a 5 hashtags relevantes</caption>`,
    }],
  })
  const text = msg.content[0]?.type === "text" ? msg.content[0].text : ""
  const pick = (t: string) => (text.match(new RegExp(`<${t}>([\\s\\S]*?)</${t}>`, "i"))?.[1] || "").trim()
  const voice = pick("voice")
  if (!voice) throw new Error("La IA no devolvió el guion. Intenta de nuevo.")
  return {
    hook: pick("hook").slice(0, 80) || info.title.slice(0, 60),
    voice,
    cta: pick("cta").slice(0, 60) || (es ? "Agenda tu visita" : "Book your tour"),
    title: pick("title").slice(0, 80) || info.title.slice(0, 60),
    caption: pick("caption").slice(0, 1200),
  }
}

// ─── Render ──────────────────────────────────────────────────────────────────

export function listingVideoConfigured(): string[] {
  const missing: string[] = []
  if (!ffmpegPath()) missing.push("ffmpeg")
  if (!process.env.ANTHROPIC_API_KEY) missing.push("ANTHROPIC_API_KEY")
  if (!process.env.ELEVENLABS_API_KEY && !process.env.OPENAI_API_KEY) missing.push("ELEVENLABS_API_KEY")
  return missing
}

/** Starts the render in the background; returns "ff_<id>" for getRenderStatus. */
export async function startListingVideo(opts: {
  images: string[]
  script: ListingScript
  language: "es" | "en"
  label: string
  place?: string
  /** "horizontal" = 1920×1080 for TV (Vibe), YouTube; default vertical Reels/TikTok. */
  format?: VideoFormat
}): Promise<string> {
  const images = opts.images.slice(0, 12)
  if (images.length < 3) throw new Error("Hacen falta al menos 3 fotos para el video.")
  const format: VideoFormat = opts.format === "horizontal" ? "horizontal" : "vertical"
  const voice = await synthesizeVoice(opts.script.voice)
  const total = Math.round((voice.seconds + 1.2) * 10) / 10
  // Vibe (TV) accepts spots of 5–90 seconds; refuse before spending a render.
  if (format === "horizontal" && total > 90) {
    throw new Error(`La narración dura ${Math.round(total)} segundos y los anuncios de TV en Vibe pueden durar hasta 90. Acorta el guion.`)
  }
  const slots = Math.max(4, Math.min(images.length, Math.round(total / 3.5)))
  const id = randomUUID().replace(/-/g, "").slice(0, 20)
  await setJob(id, { status: "rendering", startedAt: new Date().toISOString() })
  void (async () => {
    try {
      const words = await wordTimings(voice.data, voice.ext, opts.language).catch(() => null)
      const captions = buildCaptions(words && words.length ? words : estimateWords(opts.script.voice, voice.seconds))
      const music = await pickMusic().catch(() => undefined)
      const p = (opts.place || "").toUpperCase()
      const title = /BRICKELL/.test(p) ? "BRICKELL" : /ORLANDO/.test(p) ? "ORLANDO" : "MIAMI"
      const mp4 = await renderShort({
        visuals: images.slice(0, slots).map(source => ({ type: "image" as const, source })),
        audio: voice.data, audioExt: voice.ext, seconds: total,
        hook: opts.script.hook, captions, cta: opts.script.cta,
        title, label: opts.label.slice(0, 40) || "Catherine Gomez Realtor",
        music,
        format,
      })
      const row = await prisma.generatedMedia.create({ data: { mimeType: "video/mp4", data: mp4 } })
      await setJob(id, { status: "succeeded", url: `${BASE}/api/media/${row.id}.mp4` })
      console.log(`[listing-video] ${id} done — ${format}, ${(mp4.length / 1e6).toFixed(1)} MB, ${total}s, voice ${voice.provider}`)
    } catch (e: any) {
      console.error(`[listing-video] ${id} failed:`, e)
      await setJob(id, { status: "failed", error: String(e?.message || e).slice(0, 300) })
    }
  })()
  console.log(`[listing-video] ${id} started — ${slots} photos, ${total}s`)
  return `ff_${id}`
}
