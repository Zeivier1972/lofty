import Anthropic from "@anthropic-ai/sdk"
import { spawn } from "child_process"
import { mkdtemp, readFile, rm, writeFile } from "fs/promises"
import { tmpdir } from "os"
import path from "path"
import { prisma } from "@/lib/prisma"
import { brandBlock } from "@/lib/brand"
import { ffmpegPath } from "@/lib/local-video"

/**
 * "Guiones virales" — the script tools in Content Studio:
 *  - transcribeMedia: any uploaded video/audio → text (ffmpeg pulls the audio,
 *    Whisper transcribes it).
 *  - analyzeScript: split a script into hook / tension / value / CTA and say
 *    why it holds attention (viral video) or what it's missing (her own).
 *  - adaptScript: same structure, new script for Catherine's niche and brand.
 *  - generateHooks / voiceToContent.
 * Every writer reads the "Mi Marca" profile (brandBlock) when it exists.
 */

const anthropic = new Anthropic()
const MODEL = "claude-sonnet-4-6"

export type PartType = "hook" | "tension" | "value" | "cta"
export interface ScriptPart { type: PartType; text: string }

export const AUDIENCES = {
  investors: "inversionistas latinoamericanos que quieren comprar preconstrucción o un apartamento en Miami/Orlando desde su país",
  local: "compradores locales de South Florida (familias y primeros compradores) que buscan casa nueva",
  both: "inversionistas latinoamericanos y compradores locales de South Florida",
} as const
export type AudienceKey = keyof typeof AUDIENCES

const RULES = `Reglas fijas:
- Nunca prometas rentabilidad, valorización, ganancias ni "inversión segura". Nada de cifras de mercado inventadas: si no tienes el dato, no pongas número.
- Vivienda justa: habla de propiedades, zonas y números; nunca de qué tipo de personas "deberían" vivir en un lugar, ni "barrio seguro".
- No inventes datos sobre Catherine (años, ventas, premios, clientes). Solo usa los que aparezcan en su marca.
- Español latino natural, frases cortas, para decirse en voz alta a cámara.`

export function scriptsConfigured(): { ai: boolean; transcribe: boolean } {
  return { ai: !!process.env.ANTHROPIC_API_KEY, transcribe: !!process.env.OPENAI_API_KEY && !!ffmpegPath() }
}

// ─── Transcription ───────────────────────────────────────────────────────────

function run(bin: string, args: string[], timeoutMs = 5 * 60000): Promise<void> {
  return new Promise((resolve, reject) => {
    const p = spawn(bin, args, { stdio: ["ignore", "ignore", "pipe"] })
    let err = ""
    p.stderr.on("data", d => { err = (err + d.toString()).slice(-2000) })
    const t = setTimeout(() => { p.kill("SIGKILL"); reject(new Error("ffmpeg timeout")) }, timeoutMs)
    p.on("close", code => { clearTimeout(t); code === 0 ? resolve() : reject(new Error(`ffmpeg exit ${code}: ${err.slice(-400)}`)) })
    p.on("error", e => { clearTimeout(t); reject(e) })
  })
}

/** Video or audio file → transcript. Audio is squeezed to mono 32 kbps so up to ~90 minutes fits Whisper's 25 MB. */
export async function transcribeMedia(file: Buffer, filename: string): Promise<{ text: string; language: string; seconds: number }> {
  if (!process.env.OPENAI_API_KEY) throw new Error("Falta OPENAI_API_KEY para transcribir.")
  const ff = ffmpegPath()
  if (!ff) throw new Error("El servidor no tiene ffmpeg para leer el audio.")
  const dir = await mkdtemp(path.join(tmpdir(), "tx-"))
  try {
    const ext = (path.extname(filename).toLowerCase().replace(/[^.a-z0-9]/g, "") || ".bin").slice(0, 6)
    const input = path.join(dir, `in${ext}`)
    const audio = path.join(dir, "audio.mp3")
    await writeFile(input, file)
    await run(ff, ["-y", "-i", input, "-vn", "-ac", "1", "-ar", "16000", "-b:a", "32k", "-t", "5400", audio])
    const mp3 = await readFile(audio)
    if (mp3.length > 25 * 1024 * 1024) throw new Error("El audio es demasiado largo (máximo unos 90 minutos).")
    const form = new FormData()
    form.append("file", new Blob([new Uint8Array(mp3)], { type: "audio/mpeg" }), "audio.mp3")
    form.append("model", "whisper-1")
    form.append("response_format", "verbose_json")
    const res = await fetch("https://api.openai.com/v1/audio/transcriptions", {
      method: "POST", headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}` }, body: form,
      signal: AbortSignal.timeout(180000),
    }).catch(() => { throw new Error("No se pudo conectar con el servicio de transcripción. Inténtalo de nuevo en un momento.") })
    if (!res.ok) throw new Error(`No se pudo transcribir (${res.status}).`)
    const d = await res.json()
    const text = String(d.text || "").trim()
    if (!text) throw new Error("No se escuchó ninguna voz en el archivo.")
    return { text, language: String(d.language || ""), seconds: Number(d.duration) || 0 }
  } catch (e: any) {
    if (/Invalid data|could not find codec|does not contain any stream|matches no streams/i.test(String(e?.message))) {
      throw new Error("No se encontró audio en ese archivo. Sube un video o audio con voz.")
    }
    throw e
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {})
  }
}

// ─── Claude helpers ──────────────────────────────────────────────────────────

async function askJson<T>(system: string, user: string, maxTokens = 2000): Promise<T> {
  const msg = await anthropic.messages.create({
    model: MODEL, max_tokens: maxTokens, system, messages: [{ role: "user", content: user }],
  })
  const out = msg.content.map(c => (c.type === "text" ? c.text : "")).join("")
  const start = out.search(/[[{]/)
  const end = Math.max(out.lastIndexOf("}"), out.lastIndexOf("]"))
  try { return JSON.parse(out.slice(start, end + 1)) as T } catch { throw new Error("La IA no devolvió una respuesta válida. Inténtalo de nuevo.") }
}

const PART_TYPES: PartType[] = ["hook", "tension", "value", "cta"]
function cleanParts(v: unknown): ScriptPart[] {
  return (Array.isArray(v) ? v : [])
    .map((p: any) => ({ type: String(p?.type) as PartType, text: String(p?.text ?? "").trim().slice(0, 1500) }))
    .filter(p => PART_TYPES.includes(p.type) && p.text)
    .slice(0, 12)
}
const strs = (v: unknown, max: number, len = 400) =>
  (Array.isArray(v) ? v : []).map(x => String(x ?? "").trim().slice(0, len)).filter(Boolean).slice(0, max)

async function brandOrDefault(): Promise<string> {
  const b = await brandBlock().catch(() => "")
  return b || "Catherine Gomez es Realtor con licencia en Florida, especializada en preconstrucción en Miami y Orlando para inversionistas latinoamericanos y en casas nuevas para compradores de South Florida. No cites años de experiencia ni cifras de ventas suyas."
}

// ─── Analyze ─────────────────────────────────────────────────────────────────

export interface ScriptAnalysis {
  parts: ScriptPart[]
  why: string[]            // viral: why it held attention
  structure: string        // reusable formula, e.g. "Error común → historia → cambio → pregunta"
  score: number | null     // own script: 1-10
  missing: string[]        // own script: what's weak or missing
  improvedHook: string     // own script: a stronger first line
}

export async function analyzeScript(transcript: string, mode: "viral" | "own"): Promise<ScriptAnalysis> {
  const t = transcript.trim().slice(0, 12000)
  if (t.length < 40) throw new Error("El guion es muy corto para analizarlo.")
  const own = mode === "own"
  const r = await askJson<any>(
    `Eres director de contenido para videos cortos (Reels, TikTok, Shorts). Analizas guiones y los separas en sus partes:
- hook (gancho): lo que detiene el scroll en los primeros 1-3 segundos.
- tension (tensión): lo que mantiene a la gente viendo (problema, historia, curiosidad, contraste).
- value (valor): lo que la persona aprende o recibe.
- cta (llamado a la acción): lo que convierte a quien mira en cliente o seguidor.
Copia el texto TAL CUAL en cada parte, en orden; una parte puede repetirse si el guion vuelve a ella. Si una parte no existe, no la inventes.
${own
  ? `Es un guion de Catherine Gomez (Realtor) ANTES de grabarlo. Califícalo de 1 a 10 por su capacidad de retener y convertir, di en "missing" qué le falta o qué está débil (concreto, máximo 5 puntos) y propone un gancho más fuerte en "improvedHook". Deja "why" con lo que sí funciona.`
  : `Es un video que funcionó (de otra persona). En "why" explica en 3-5 puntos concretos por qué retuvo a la gente. En "structure" resume la fórmula reutilizable en una línea (ej.: "Error común → caso real → el cambio → pregunta"). "score" null, "missing" [] e "improvedHook" "".`}
Responde en español. Devuelve SOLO JSON: {"parts":[{"type":"hook|tension|value|cta","text":""}],"why":[""],"structure":"","score":null,"missing":[""],"improvedHook":""}`,
    `GUION / TRANSCRIPCIÓN:\n${t}`,
  )
  const score = Number(r?.score)
  return {
    parts: cleanParts(r?.parts),
    why: strs(r?.why, 6),
    structure: String(r?.structure ?? "").trim().slice(0, 300),
    score: own && score >= 1 && score <= 10 ? Math.round(score) : null,
    missing: own ? strs(r?.missing, 6) : [],
    improvedHook: own ? String(r?.improvedHook ?? "").trim().slice(0, 300) : "",
  }
}

// ─── Adapt ───────────────────────────────────────────────────────────────────

export interface AdaptedScript {
  parts: ScriptPart[]
  onScreen: string        // text overlay for the first seconds
  caption: string
  hashtags: string[]
  notes: string           // filming tip
}

export async function adaptScript(opts: {
  source: string; structure?: string; topic: string; audience: AudienceKey; language: "es" | "en"
}): Promise<AdaptedScript> {
  const source = opts.source.trim().slice(0, 10000)
  if (source.length < 40) throw new Error("Falta el guion original.")
  const topic = opts.topic.trim().slice(0, 500)
  const brand = await brandOrDefault()
  const r = await askJson<any>(
    `Eres el guionista de Catherine Gomez para videos cortos a cámara (Reels, TikTok, Shorts).
Te dan un video que funcionó de otra persona. Escribes un guion NUEVO para Catherine con la MISMA estructura (mismo tipo de gancho, misma forma de crear tensión, mismo tipo de cierre), pero con su tema, su público y su voz. NO copies frases del original: solo la estructura.
Público: ${AUDIENCES[opts.audience]}.
${opts.language === "en" ? "Write the script in natural US English." : "Escribe en español latino, tuteando."}
Duración: 30 a 60 segundos hablados (80 a 150 palabras en total).

${brand}

${RULES}

Devuelve SOLO JSON: {"parts":[{"type":"hook|tension|value|cta","text":""}],"onScreen":"texto en pantalla de los primeros segundos, máx. 8 palabras","caption":"descripción para publicar, 2-4 líneas, con una pregunta o CTA","hashtags":["5-8 hashtags relevantes de Miami/bienes raíces"],"notes":"un consejo corto para grabarlo"}`,
    `VIDEO ORIGINAL (transcripción):\n${source}\n\n${opts.structure ? `ESTRUCTURA DETECTADA: ${opts.structure}\n\n` : ""}TEMA PARA CATHERINE: ${topic || "elige el tema más útil para su público según su marca"}`,
  )
  return cleanAdapted(r)
}

function cleanAdapted(r: any): AdaptedScript {
  return {
    parts: cleanParts(r?.parts),
    onScreen: String(r?.onScreen ?? "").trim().slice(0, 120),
    caption: String(r?.caption ?? "").trim().slice(0, 2200),
    hashtags: strs(r?.hashtags, 10, 60).map(h => (h.startsWith("#") ? h : `#${h}`).replace(/\s+/g, "")),
    notes: String(r?.notes ?? "").trim().slice(0, 400),
  }
}

// ─── Hooks ───────────────────────────────────────────────────────────────────

export interface Hook { text: string; formula: string }

export async function generateHooks(opts: { topic: string; audience: AudienceKey; language: "es" | "en"; count?: number }): Promise<Hook[]> {
  const topic = opts.topic.trim().slice(0, 500)
  if (topic.length < 3) throw new Error("Escribe el tema del video.")
  const count = Math.min(15, Math.max(5, opts.count || 10))
  const brand = await brandOrDefault()
  const r = await askJson<any>(
    `Escribes ganchos (la primera frase, 1-3 segundos) para videos cortos de Catherine Gomez, Realtor.
Público: ${AUDIENCES[opts.audience]}. ${opts.language === "en" ? "Write in natural US English." : "Español latino, tuteando."}
Cada gancho usa una fórmula distinta que funciona en videos virales en español: error común, pregunta incómoda, cifra concreta, contraste ("todos dicen X, pero…"), historia en una frase, advertencia, "lo que nadie te dice", comparación, lista ("3 cosas…"), confesión, mito vs. realidad, etc.
Máximo 15 palabras cada uno. Que se puedan decir a cámara. Sin clickbait engañoso.

${brand}

${RULES}

Devuelve SOLO JSON: [{"text":"","formula":"nombre corto de la fórmula"}]`,
    `TEMA: ${topic}\nCantidad: ${count}`,
    1500,
  )
  return (Array.isArray(r) ? r : [])
    .map((h: any) => ({ text: String(h?.text ?? "").trim().slice(0, 200), formula: String(h?.formula ?? "").trim().slice(0, 60) }))
    .filter(h => h.text)
    .slice(0, count)
}

const HOOKS_KEY = "saved_hooks_v1"

export async function getSavedHooks(): Promise<(Hook & { at: string })[]> {
  const row = await prisma.setting.findUnique({ where: { key: HOOKS_KEY } }).catch(() => null)
  try { return row?.value ? JSON.parse(row.value) : [] } catch { return [] }
}

export async function toggleSavedHook(hook: Hook): Promise<(Hook & { at: string })[]> {
  const text = String(hook?.text ?? "").trim().slice(0, 200)
  if (!text) return getSavedHooks()
  const list = await getSavedHooks()
  const exists = list.some(h => h.text === text)
  const next = exists
    ? list.filter(h => h.text !== text)
    : [{ text, formula: String(hook?.formula ?? "").slice(0, 60), at: new Date().toISOString() }, ...list].slice(0, 200)
  const value = JSON.stringify(next)
  await prisma.setting.upsert({ where: { key: HOOKS_KEY }, create: { key: HOOKS_KEY, value }, update: { value } })
  return next
}

// ─── Voice note → content ────────────────────────────────────────────────────

export interface VoiceContent {
  reel: AdaptedScript
  post: string            // Facebook/Instagram post
  ideas: string[]         // more video ideas from the same note
}

export async function voiceToContent(opts: { transcript: string; audience: AudienceKey; language: "es" | "en" }): Promise<VoiceContent> {
  const t = opts.transcript.trim().slice(0, 15000)
  if (t.length < 40) throw new Error("La nota es muy corta. Habla al menos 20-30 segundos.")
  const brand = await brandOrDefault()
  const r = await askJson<any>(
    `Catherine Gomez (Realtor) grabó una nota de voz, una clase o un podcast. Conviértelo en contenido en SU voz, usando SOLO las ideas y datos que ella dijo (no agregues cifras ni hechos nuevos).
Público: ${AUDIENCES[opts.audience]}. ${opts.language === "en" ? "Write in natural US English." : "Español latino, tuteando."}

${brand}

${RULES}

Devuelve SOLO JSON:
{"reel":{"parts":[{"type":"hook|tension|value|cta","text":""}],"onScreen":"","caption":"","hashtags":[""],"notes":""},
 "post":"publicación para Facebook/Instagram en primera persona, 80-180 palabras, con gancho en la primera línea y una pregunta o CTA al final",
 "ideas":["3-5 ideas de otros videos que salen de esta misma nota"]}`,
    `TRANSCRIPCIÓN:\n${t}`,
    2500,
  )
  return {
    reel: cleanAdapted(r?.reel),
    post: String(r?.post ?? "").trim().slice(0, 3000),
    ideas: strs(r?.ideas, 6, 300),
  }
}
