export const dynamic = "force-dynamic"

import { startCommentLog } from "@/lib/social-comments"

import { tagsForFormLead, campaignLabelTag } from "@/lib/facebook-form-tags"
import { eventTagForKeyword } from "@/lib/projects"
import { NextResponse } from "next/server"
import { readMetaWebhook } from "@/lib/meta-webhook"
import { prisma } from "@/lib/prisma"
import { captureFromChannelSoon } from "@/lib/appointment-capture"
import { detectKeyword, deliverLeadMagnet } from "@/lib/lead-magnet-delivery"
import {
  getFacebookUserProfile,
  fetchFacebookLeadData,
  sendFacebookMessage,
  sendFacebookMessageWithQuickReplies,
  privateReplyToComment,
  postPublicCommentReply,
  extractEmail,
  extractPhone,
  isOptOut,
  parseIntent,
} from "@/lib/facebook"
import { ingestLead, enrollContactInPlanByName } from "@/lib/lead-ingest"
import { detectProject, projectReply, type Project } from "@/lib/projects"
import { handleCommentKeyword, handleOtherComment, postContextFor, isKnownSocialLead, recognizeSocialLead, keywordTopic, topicGreeting, answerKnownLeadKeyword } from "@/lib/comment-keywords"
import { usableName, greetingFor } from "@/lib/known-name"
import { getFacebookPostMessage, getFormName, getLeadAdInfo, describeLeadAd } from "@/lib/facebook"
import { isFormFollowup, findFormLead, contactCampaign, formFollowupReply, formFollowupNotification } from "@/lib/form-followup"
import { generateSocialAIReply, getMatchingProperties, getMatchingPreConstruction, notifyCatherineAboutLead } from "@/lib/social-ai-chat"
import { stopOnAbuse } from "@/lib/abusive-message"

/** See the Instagram webhook: how quiet a stranded ASKED_NAME conversation must
 *  be before a new comment re-sends the greeting. */
const RESEND_GREETING_AFTER_MS = 60 * 60 * 1000

function greetingQuickReplies(config: any) {
  return (config.greetingButtons || "Sí, me interesa,Quiero más info")
    .split(",").map((t: string) => t.trim()).filter(Boolean)
    .map((title: string) => ({ title, payload: "OPTIN" }))
}

function intentQuickReplies(config: any) {
  return [
    { title: config.intentButtonA || "Comprar para vivir", payload: "A" },
    { title: config.intentButtonB || "Invertir / Airbnb", payload: "B" },
    { title: config.intentButtonC || "Solo explorando", payload: "C" },
  ]
}

const INTENT_TAG_COLORS: Record<string, string> = {
  comprador_vivienda: "#22C55E",
  inversionista: "#8B5CF6",
  explorando: "#94A3B8",
}

const normKw = (s: string) => s.toLowerCase()
  .replace(/[áä]/g, "a").replace(/[éë]/g, "e").replace(/[íï]/g, "i")
  .replace(/[óö]/g, "o").replace(/[úü]/g, "u").replace(/ñ/g, "n")

// Match an incoming message to an active campaign / lead-magnet trigger keyword.
// Returns the canonical campaign keyword (so we deliver the right PDF).
/** Sofía's reply to a DM that names one of our projects: its page + a call. */
async function projectAnswer(p: Project, firstName: string | null | undefined): Promise<string> {
  const cfg = await prisma.aIConfig.findFirst({ select: { calendlyUrl: true } }).catch(() => null)
  const bookUrl = cfg?.calendlyUrl || `${process.env.NEXT_PUBLIC_APP_URL || "https://www.catherinegomezrealtor.com"}/book`
  return projectReply(p, firstName, bookUrl)
}

async function matchTriggerKeyword(text: string): Promise<string | null> {
  const t = normKw(text)
  try {
    const campaigns = await prisma.facebookBotCampaign.findMany({ where: { isActive: true }, select: { keyword: true, keywords: true } })
    for (const c of campaigns) {
      const kws = (c.keywords ? c.keywords.split(",") : []).map((k: string) => k.trim()).filter(Boolean)
      kws.push(c.keyword)
      if (kws.some((kw: string) => kw && t.includes(normKw(kw)))) return c.keyword
    }
  } catch { /* ignore */ }
  const lm = await detectKeyword(text).catch(() => null)
  return lm && lm !== "LISTO" ? lm : null
}

// Deliver the PDF/guide for a keyword over Messenger/Instagram DM. Returns true
// if something was sent. Aligned to the keyword — no generic property dump.
async function deliverKeywordPdfDM(psid: string, keyword: string): Promise<boolean> {
  try {
    const magnet = await prisma.leadMagnet.findUnique({ where: { keyword } }).catch(() => null)
    if (magnet?.guideUrl) {
      await sendFacebookMessage(psid, `📚 Aquí está tu guía "${magnet.title}":\n${magnet.guideUrl}\n\n¿Tienes alguna pregunta sobre esto? Escríbeme aquí 😊`)
      return true
    }
    const campaign = await prisma.facebookBotCampaign.findUnique({ where: { keyword } }).catch(() => null)
    if (campaign?.pdfUrl) {
      const brochureUrl = `${process.env.NEXT_PUBLIC_APP_URL || ""}/brochure/${keyword}`
      await sendFacebookMessage(psid, `📄 ${campaign.pdfName || "Documento exclusivo"}:\n${brochureUrl}\n\n¿Tienes alguna pregunta? Escríbeme aquí 😊`)
      return true
    }
  } catch (e) {
    console.error("[FB bot] deliverKeywordPdfDM failed:", e)
  }
  return false
}

// GET — Meta webhook verification
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url)
  const mode = searchParams.get("hub.mode")
  const verifyToken = searchParams.get("hub.verify_token")
  const challenge = searchParams.get("hub.challenge")

  const expectedToken = process.env.FB_VERIFY_TOKEN || process.env.FACEBOOK_VERIFY_TOKEN
  if (mode === "subscribe" && verifyToken === expectedToken) {
    return new Response(challenge || "", { status: 200 })
  }
  return new Response("Forbidden", { status: 403 })
}

// POST — Receive Messenger messages, Lead Ad submissions, and page comment events
export async function POST(req: Request) {
  const read = await readMetaWebhook(req, "facebook")
  if (read.reject) return read.reject
  const body = read.body

  if (body.object !== "page") return NextResponse.json({ ok: true })

  // Load bot config once
  const botConfig = await prisma.facebookBotConfig.findFirst()

  for (const entry of body.entry || []) {
    const pageId = entry.id as string

    // ── changes: leadgen + feed (page comments) ───────────────────────────────
    for (const change of entry.changes || []) {

      // ── Lead Ad form submissions ─────────────────────────────────────────────
      if (change.field === "leadgen") {
        const { leadgen_id, form_id, ad_id } = change.value || {}
        if (!leadgen_id) continue
        // The webhook carries only ids — look up which campaign/ad set/ad it
        // came from, so leads from different campaigns on the same form can
        // be told apart.
        const adInfo = await getLeadAdInfo(leadgen_id, ad_id)
        const campaign_name = adInfo.campaignName
        const ad_name = adInfo.adName
        console.log(`[FB webhook leadgen] received leadgen_id=${leadgen_id} campaign=${campaign_name || "?"} adset=${adInfo.adsetName || "?"} ad=${ad_name || "?"}`)

        try {
          const { data: fields, error: fetchErr } = await fetchFacebookLeadData(leadgen_id)
          if (!fields) {
            // A webhook was delivered but CASAi could not DOWNLOAD the lead's
            // data (usually the Page token is missing `leads_retrieval`). Never
            // drop it silently — log the exact Graph error and raise a visible
            // CRM alert so a real lead is never lost without a trace.
            console.error(`[FB webhook leadgen] could not fetch lead ${leadgen_id}: ${fetchErr}`)
            await prisma.aINotification.create({
              data: {
                type: "NEW_LEAD",
                priority: "HIGH",
                title: "⚠️ Lead de Facebook no se pudo descargar",
                body: `Facebook envió un lead (id ${leadgen_id}) pero CASAi no pudo descargar sus datos. Suele ser el permiso "leads_retrieval" del token de la página. Error de Facebook: ${fetchErr || "desconocido"}`,
              },
            }).catch(() => {})
            continue
          }
          console.log(`[FB webhook leadgen] fetched fields for ${leadgen_id}: ${Object.keys(fields).join(", ") || "(empty)"}`)

          const fullName = fields["full_name"] || fields["name"] || ""
          const nameParts = fullName.trim().split(" ")
          const firstName = fields["first_name"] || nameParts[0] || "Facebook"
          const lastName = fields["last_name"] || nameParts.slice(1).join(" ") || undefined

          const email = fields["email"] || fields["email_address"] || undefined
          const phone = fields["phone_number"] || fields["phone"] || undefined

          const budgetRaw = fields["budget"] || fields["budget_range"] || fields["max_budget"] || fields["price_range"]
          const budget = budgetRaw ? parseInt(budgetRaw.replace(/\D/g, "")) || undefined : undefined

          const location =
            fields["city"] || fields["zip_code"] || fields["location"] ||
            fields["area_of_interest"] || fields["interested_area"] ||
            fields["neighborhood"] || fields["area"] || fields["zone"] || undefined

          const bedroomsRaw = fields["bedrooms"] || fields["num_bedrooms"] || fields["bedroom_count"] || fields["cuartos"]
          const bedroomsMin = bedroomsRaw ? parseInt(bedroomsRaw) || undefined : undefined

          const propertyType = fields["property_type"] || fields["home_type"] || fields["type_of_property"] || fields["tipo"] || undefined

          const notes = [
            fields["timeline"] ? `Timeline: ${fields["timeline"]}` : "",
            fields["when_to_buy"] ? `Cuándo comprar: ${fields["when_to_buy"]}` : "",
            fields["pre_approved"] ? `Pre-aprobado: ${fields["pre_approved"]}` : "",
            fields["message"] || fields["comments"] || fields["notes"] || "",
          ].filter(Boolean).join(" | ") || undefined

          const hiddenTag = fields["tag"] || fields["source_tag"] || fields["hidden_tag"] || fields["custom_tag"] || undefined

          // UTM / tracking parameters (set in Facebook form → Settings → Tracking parameters)
          const utmCampaign = fields["utm_campaign"] || undefined
          const utmSource = fields["utm_source"] || undefined
          const utmMedium = fields["utm_medium"] || undefined
          const utmContent = fields["utm_content"] || undefined

          // Apply utm_campaign AND utm_content as CRM tags so smart plans can
          // trigger on either — utm_campaign = the audience/campaign (e.g.
          // "Inversionista Bogota"), utm_content = the specific event/creative
          // (e.g. "Evento Septiembre 2026"), so leads are segmentable per event.
          const tags: string[] = []
          if (utmCampaign) tags.push(utmCampaign)
          if (utmContent) tags.push(utmContent)
          if (hiddenTag) tags.push(hiddenTag)
          // Tags from the form itself (e.g. the Parkside form → "Parkside").
          const formName = form_id ? await getFormName(form_id) : null
          for (const t of tagsForFormLead(form_id, [campaign_name, ad_name, utmCampaign, utmContent, formName])) {
            if (!tags.includes(t)) tags.push(t)
          }
          // "Campaña: <name>" label tag — filters leads by campaign without
          // changing which smart plan they get.
          const campTag = campaignLabelTag(campaign_name)
          if (campTag && !tags.includes(campTag)) tags.push(campTag)

          // Append UTM data to notes for visibility in the contact timeline
          const utmNote = [
            utmSource   ? `Source: ${utmSource}`     : "",
            utmCampaign ? `Campaign: ${utmCampaign}` : "",
            utmMedium   ? `Medium: ${utmMedium}`     : "",
            utmContent  ? `Content: ${utmContent}`   : "",
          ].filter(Boolean).join(" | ")

          // Capture ANY custom form question (anything that isn't a standard
          // contact/UTM field) so the answers to questions you add — e.g.
          // "¿Cuándo planeas invertir?" — are saved on the contact.
          const RESERVED = new Set([
            "full_name", "name", "first_name", "last_name", "email", "email_address",
            "phone_number", "phone", "budget", "budget_range", "max_budget", "price_range",
            "city", "zip_code", "location", "area_of_interest", "interested_area",
            "neighborhood", "area", "zone", "bedrooms", "num_bedrooms", "bedroom_count",
            "cuartos", "property_type", "home_type", "type_of_property", "tipo", "timeline",
            "when_to_buy", "pre_approved", "message", "comments", "notes", "tag", "source_tag",
            "hidden_tag", "custom_tag", "utm_campaign", "utm_source", "utm_medium", "utm_content",
          ])
          const customAnswers = Object.entries(fields)
            .filter(([k, v]) => !RESERVED.has(k.toLowerCase()) && v && String(v).trim())
            .map(([k, v]) => `${k.replace(/_/g, " ")}: ${String(v).trim()}`)
            .join(" | ")

          const allNotes = [notes, customAnswers, utmNote, describeLeadAd(adInfo)].filter(Boolean).join(" | ") || undefined

          // The event day the lead picked ("¿Qué día quieres atender?") — feeds
          // the event sheet's "Registered At" column.
          const dayEntry = Object.entries(fields).find(([k]) => /d[ií]a|atender|asistir|fecha|\bday\b/i.test(k))
          const eventDay = dayEntry && dayEntry[1] ? String(dayEntry[1]).trim() : undefined

          const { contactId, isNew } = await ingestLead({
            firstName,
            lastName,
            email,
            phone,
            source: "FACEBOOK",
            campaign: campaign_name || ad_name || utmCampaign || undefined,
            budget,
            location,
            bedroomsMin,
            propertyType,
            notes: allNotes,
            facebookLeadId: leadgen_id,
            smsConsent: !!phone,
            tags: tags.length > 0 ? tags : undefined,
            eventDay,
          })
          console.log(`[FB webhook leadgen] ${isNew ? "created" : "merged into existing"} contact=${contactId} tags=[${tags.join(", ")}]`)

          // ALL Colombia investor leads (Bogotá, Medellín, future cities) get the
          // one general educational drip — its tag trigger only covers Bogotá, so
          // enroll by name for any "Inversionista …" campaign.
          if (tags.some(t => /inversionista/i.test(t))) {
            await enrollContactInPlanByName(contactId, "Invierte en Florida desde Colombia").catch(() => {})
          }
        } catch (e) {
          console.error("[FB webhook leadgen]", e)
        }
        continue
      }

      // ── Feed (page post comments) ────────────────────────────────────────────
      if (change.field === "feed") {
        const val = change.value || {}
        if (val.item !== "comment" || val.verb !== "add") continue

        const commentId: string = val.comment_id || val.id
        const commentText: string = val.message || ""
        const commenterId: string = val.from?.id

        if (!commentId || !commenterId || !commentText) continue
        // Skip comments posted by the page itself (prevents processing bot's own replies)
        if (commenterId === pageId) continue

        // Social → Comentarios: every comment, with whatever Sofía answers below.
        const clog = startCommentLog({
          platform: "FACEBOOK",
          commentId,
          authorId: commenterId,
          authorName: val.from?.name,
          text: commentText,
          postId: val.post_id,
          link: val.post_id ? `https://www.facebook.com/${val.post_id}` : null,
          postInfo: val.post_id ? async () => ({ title: await getFacebookPostMessage(val.post_id) }) : undefined,
        })
        const cPriv = clog.dm(m => privateReplyToComment(commentId, m))
        const cPub = clog.reply(m => postPublicCommentReply(commentId, m))
        if (!botConfig?.isEnabled) { clog.note("Sofía está apagada en Facebook"); continue }

        // Auto-Pilot keywords ("Comenta DOMUS / CASA"): someone who is already a
        // lead gets the link right away; anyone else goes through the sign-up
        // below (name → email → phone) and gets the link at the end.
        // Skipped if Sofía is paused for them.
        const pausedCommenter = await prisma.contact.findFirst({ where: { facebookPsid: commenterId, sofiaPausedAt: { not: null } }, select: { id: true } })
        if (pausedCommenter) clog.note("Sofía está en pausa para este contacto: respóndele tú")
        let topic: { label: string; keyword: string } | null = null
        if (!pausedCommenter) {
          const kw = await handleCommentKeyword({
            platform: "Facebook",
            userKey: commenterId,
            who: val.from?.name || "Alguien",
            text: commentText,
            sendPrivate: cPriv,
            replyPublic: cPub,
          })
          if (kw && kw.kind === "sent") continue
          if (kw && kw.kind === "signup") topic = kw
        }

        // Accent-insensitive normalize for matching
        const normFb = (s: string) => s.toLowerCase()
          .replace(/[áä]/g, "a").replace(/[éë]/g, "e").replace(/[íï]/g, "i")
          .replace(/[óö]/g, "o").replace(/[úü]/g, "u").replace(/ñ/g, "n")

        // Check campaign keywords first (higher priority), then general keywords
        const campaigns = await prisma.facebookBotCampaign.findMany({ where: { isActive: true } })
        const t = normFb(commentText)
        const matchedCampaign = campaigns.find(c => {
          const allKws = c.keywords ? c.keywords.split(",").map((k: string) => k.trim()).filter(Boolean) : []
          allKws.push(c.keyword)
          return allKws.some((kw: string) => t.includes(normFb(kw)))
        })

        const generalKeywords = botConfig.triggerKeywords
          .split(",").map((k: string) => k.trim().toLowerCase()).filter(Boolean)
        const matchesGeneral = generalKeywords.some(k => t.includes(normFb(k)))

        if (!topic && !matchedCampaign && !matchesGeneral) {
          // No keyword: Sofía still answers (praise → thanks; a question from
          // an existing lead → the info by DM; a question from anyone else →
          // the sign-up below, info at the end).
          if (!pausedCommenter) {
            const r = await handleOtherComment({
              platform: "Facebook",
              userKey: commenterId,
              who: val.from?.name || "Alguien",
              text: commentText,
              sendPrivate: cPriv,
              replyPublic: cPub,
              postContext: await postContextFor(val.post_id, () => getFacebookPostMessage(val.post_id)),
            }).catch(e => { console.error("[FB bot] other-comment reply failed:", e); return undefined })
            if (r && r.kind === "signup") topic = r
          }
          if (!topic) continue
        }

        // Build topic-specific greeting: prefer campaign greeting, then magnet title, then generic
        const leadKeyword = topic ? null : await detectKeyword(commentText).catch(() => null)
        let greeting: string
        if (topic) {
          greeting = topicGreeting(topic.label)
        } else if (matchedCampaign?.greeting) {
          greeting = matchedCampaign.greeting
        } else if (leadKeyword && leadKeyword !== "LISTO") {
          const magnet = await prisma.leadMagnet.findUnique({ where: { keyword: leadKeyword } })
          const topic = magnet?.title ?? leadKeyword
          greeting = `¡Hola! 🏠 Vi que comentaste en mi video sobre "${topic}". Te envío la guía gratuita ahora mismo — solo necesito un par de datos rápidos. ¿Cuál es tu nombre?`
        } else {
          greeting = `¡Hola! 🏠 Vi tu comentario y quiero enviarte más información. Solo necesito un par de datos rápidos. ¿Cuál es tu nombre?`
        }

        const fbCampaignKeyword = topic?.keyword || leadKeyword || matchedCampaign?.keyword || null

        try {
          console.log(`[FB bot] Comment from ${commenterId}: "${commentText.slice(0, 50)}" — campaign: ${matchedCampaign?.keyword || "none"}, general: ${matchesGeneral}`)

          const existing = await prisma.facebookBotConversation.findUnique({
            where: { psid: commenterId },
          })

          // If person already has a conversation, reply contextually but don't restart
          if (existing) {
            if (existing.state === "OPTED_OUT") continue
            // Mid sign-up and now asking for a keyword topic: that is what they
            // get once they finish.
            if (topic && existing.state.startsWith("ASKED_") && existing.campaignKeyword !== topic.keyword) {
              await prisma.facebookBotConversation.update({ where: { psid: commenterId }, data: { campaignKeyword: topic.keyword } }).catch(() => {})
            }
            // Already-completed lead commented a KEYWORD → re-send that PDF (not
            // just a generic "we have your info" nudge). Their info is captured,
            // so they get the guide straight away.
            const reKw = topic ? null : matchedCampaign?.keyword || fbCampaignKeyword
            if (existing.state === "COMPLETE" && reKw) {
              const magnet = await prisma.leadMagnet.findUnique({ where: { keyword: reKw } }).catch(() => null)
              const campaign = matchedCampaign || await prisma.facebookBotCampaign.findUnique({ where: { keyword: reKw } }).catch(() => null)
              const url = magnet?.guideUrl || (campaign?.pdfUrl ? `${process.env.NEXT_PUBLIC_APP_URL || ""}/brochure/${reKw}` : null)
              if (url) {
                await cPriv(`📚 Aquí está tu guía "${magnet?.title || campaign?.pdfName || reKw}": ${url}\n\n¿Tienes alguna pregunta? Escríbeme por aquí 😊`)
                continue
              }
            }
            // Still at ASKED_NAME with no name captured means the greeting was
            // never answered — and often never delivered, since the row below is
            // created before the send and nothing rolled it back on failure.
            // Re-send rather than answering "ya te escribí" about a message that
            // never arrived. Gated on a quiet period so repeat commenters are not
            // messaged every time.
            const quietMs = Date.now() - new Date(existing.updatedAt).getTime()
            if (existing.state === "ASKED_NAME" && !existing.firstName && quietMs > RESEND_GREETING_AFTER_MS) {
              if (await cPriv(greeting)) {
                // Touching the row restarts the quiet window above.
                await prisma.facebookBotConversation
                  .update({ where: { psid: commenterId }, data: { sourceCommentId: commentId } })
                  .catch(() => {})
              }
              continue
            }

            const nudge = existing.state === "COMPLETE"
              ? "¡Hola! Ya tenemos tu información 😊 Si tienes preguntas, escríbeme aquí por DM y con gusto te ayudo."
              : "¡Hola! Ya te escribí por mensaje privado 📩 Revisa tu bandeja de mensajes para continuar."
            await cPriv(nudge)
            continue
          }

          // An existing lead who commented a campaign/trigger keyword: we already
          // have their details, so send the info instead of the sign-up.
          if (!topic && await recognizeSocialLead("Facebook", commenterId, val.from?.name)) {
            const magnet = leadKeyword ? await prisma.leadMagnet.findUnique({ where: { keyword: leadKeyword } }).catch(() => null) : null
            const guide = magnet?.guideUrl
              ? { title: magnet.title, url: magnet.guideUrl }
              : matchedCampaign?.pdfUrl
                ? { title: matchedCampaign.pdfName || "Documento exclusivo", url: `${process.env.NEXT_PUBLIC_APP_URL || ""}/brochure/${matchedCampaign.keyword}` }
                : null
            await answerKnownLeadKeyword({
              platform: "Facebook",
              userKey: commenterId,
              who: val.from?.name || "Alguien",
              text: commentText,
              guide,
              sendPrivate: cPriv,
              replyPublic: cPub,
              postContext: await postContextFor(val.post_id, () => getFacebookPostMessage(val.post_id)),
            }).catch(e => console.error("[FB bot] known-lead keyword reply failed:", e))
            continue
          }

          const keyword = matchedCampaign?.keyword || fbCampaignKeyword || "INFO"

          // Try private reply first (works on regular posts, fails on Reels)
          // Private reply sends greeting directly to Messenger — best UX, no click needed
          // Facebook sends the commenter's name with the comment: use it.
          const g = greetingFor(greeting, usableName(val.from?.name))
          greeting = g.greeting
          await prisma.facebookBotConversation.create({
            data: { psid: commenterId, pageId, state: g.state, firstName: g.firstName, sourceCommentId: commentId, campaignKeyword: fbCampaignKeyword },
          })
          // Ring the bell — someone started the Facebook bot from a comment.
          await prisma.aINotification.create({
            data: {
              type: "BOT_STARTED",
              title: `Nuevo interesado en Facebook (comentario)`,
              body: `Comentó "${(keyword || "").slice(0, 40)}" y le escribimos por Messenger. Esperando su nombre — si no responde, búscalo en Facebook y ayúdale a completar el registro.`,
              priority: "MEDIUM",
            },
          }).catch(() => {})
          const privateOk = await cPriv(greeting)
          console.log(`[FB bot] privateReplyToComment result: ${privateOk}`)

          if (!privateOk) {
            // Roll the conversation back. Two things go wrong if it stays: every
            // later comment answers "ya te escribí" about a message that never
            // arrived, and the m.me link below pre-fills the keyword, so the DM
            // handler would record "INFO" as the person's first name. Without
            // the row, that same tap starts a clean conversation that asks for
            // the name properly.
            console.error(`[FB bot] greeting NOT delivered to ${commenterId} — rolling back the conversation`)
            await prisma.facebookBotConversation.delete({ where: { psid: commenterId } }).catch(() => {})

            // Reel or missing permission — fall back to public reply with one-tap m.me link
            const meLink = `https://m.me/${pageId}?text=${encodeURIComponent(keyword.toUpperCase())}`
            cPub(
              `¡Hola! 👋 Toca aquí para recibir la info gratis en un solo clic 👉 ${meLink}`
            ).catch(e => console.error("[FB] postPublicCommentReply:", e))
          }
        } catch (e) {
          console.error("[FB webhook feed comment]", e)
        }
        continue
      }
    }

    // Instagram DMs are handled by the SAME state machine below as Messenger
    // (the messaging loop processes IG events too). We used to short-circuit IG
    // here and fire the PDF immediately WITHOUT capturing the lead's info — that
    // undercut the whole funnel (goal: keyword → capture name/email/phone →
    // deliver PDF → AI → properties → schedule). Removed so IG uses the full
    // capture flow like Facebook.

    // ── Messenger + Instagram DMs ─────────────────────────────────────────────
    for (const event of entry.messaging || []) {
      if (!event.message || event.message.is_echo) continue

      const psid = event.sender.id as string
      const text = (event.message.text as string) || ""
      const quickReplyPayload: string = event.message.quick_reply?.payload || ""
      const fbMid = event.message.mid as string | undefined

      if (!text) continue

      // Sofía paused for this person (Catherine took over): log the message and
      // ring Catherine's bell, but no bot, no project link, no AI reply.
      const pausedFor = await prisma.contact.findFirst({
        where: { facebookPsid: psid, sofiaPausedAt: { not: null } },
        select: { id: true, firstName: true, lastName: true },
      })
      if (pausedFor) {
        await prisma.facebookMessage.create({
          data: { psid, pageId, body: text, direction: "INBOUND", status: "RECEIVED", messageId: fbMid, contactId: pausedFor.id },
        }).catch(() => {})
        await prisma.aINotification.create({
          data: {
            type: "FACEBOOK_REPLY",
            title: `💬 ${`${pausedFor.firstName} ${pausedFor.lastName || ""}`.trim()} escribió por Messenger (Sofía en pausa)`,
            body: text.slice(0, 200),
            priority: "HIGH",
            contactId: pausedFor.id,
          },
        }).catch(() => {})
        continue
      }

      // Insults or threats: no reply; pause Sofía for the contact and alert Catherine.
      {
        const known = await prisma.contact.findFirst({ where: { facebookPsid: psid }, select: { id: true, firstName: true, lastName: true } })
        const who = known ? `${known.firstName} ${known.lastName || ""}`.trim() : `Messenger ${psid}`
        if (await stopOnAbuse({ text, contactId: known?.id, who, channel: "Messenger" })) {
          await prisma.facebookMessage.create({
            data: { psid, pageId, body: text, direction: "INBOUND", status: "RECEIVED", messageId: fbMid, contactId: known?.id },
          }).catch(() => {})
          continue
        }
      }

      // A DM that names one of our projects ("me interesa House of Wellness").
      // Existing leads get the project's page right away. Anyone else gives
      // name → email → phone first and gets the page at the end.
      const project = detectProject(text)
      const knownLead = project ? await isKnownSocialLead("Facebook", psid) : false

      // Check if this PSID has an active bot conversation
      let convo = await prisma.facebookBotConversation.findUnique({ where: { psid } })
      if (project && convo && convo.state.startsWith("ASKED_")) {
        if (knownLead) {
          // Already a lead: drop the questionnaire and answer them (handled as
          // a regular DM below).
          await prisma.facebookBotConversation.delete({ where: { psid } }).catch(() => {})
          convo = null
        } else if (botConfig?.isEnabled) {
          // Mid sign-up: the project becomes what they receive at the end, and
          // the pending question is asked again.
          await prisma.facebookMessage.create({
            data: { psid, pageId, body: text, direction: "INBOUND", status: "RECEIVED", messageId: fbMid, contactId: convo.contactId || undefined },
          }).catch(() => {})
          const t = await keywordTopic(text)
          if (t) await prisma.facebookBotConversation.update({ where: { psid }, data: { campaignKeyword: t.keyword } }).catch(() => {})
          const first = convo.firstName?.split(" ")[0] || ""
          const question = convo.state === "ASKED_NAME"
            ? "¿Cuál es tu nombre completo?"
            : convo.state === "ASKED_EMAIL"
              ? botConfig.msgAskEmail.replace("{name}", first)
              : botConfig.msgAskPhone.replace("{name}", first)
          await sendFacebookMessage(psid, `¡Claro! Te envío la información de ${project.name} en cuanto termines este paso 😊\n\n${question}`)
          continue
        }
      }

      if (botConfig?.isEnabled && convo) {
        // ── Bot conversation state machine ──────────────────────────────────
        await prisma.facebookMessage.create({
          data: { psid, pageId, body: text, direction: "INBOUND", status: "RECEIVED", messageId: fbMid, contactId: convo.contactId || undefined },
        }).catch(() => {})

        if (convo.state === "OPTED_OUT") continue

        if (convo.state === "COMPLETE") {
          // Ping Catherine that this (already-captured) lead just replied by
          // Messenger, so she can respond from the Inbox and not miss it.
          if (convo.contactId) {
            await prisma.aINotification.create({
              data: {
                type: "FACEBOOK_REPLY",
                title: `💬 ${convo.firstName || "Un lead"} respondió por Messenger`,
                body: text.slice(0, 200),
                priority: "HIGH",
                contactId: convo.contactId,
              },
            }).catch(() => {})
          }

          // Keyword re-trigger: a SHORT message that is a campaign/lead-magnet
          // keyword delivers THAT PDF (aligned with the keyword) instead of a
          // generic AI reply + property dump. Longer questions still go to the
          // AI. This is the designed behavior: keyword → its PDF.
          const shortMsg = text.trim().split(/\s+/).length <= 4 && text.trim().length <= 40
          if (shortMsg) {
            const reKw = await matchTriggerKeyword(text)
            if (reKw) {
              const sent = await deliverKeywordPdfDM(psid, reKw)
              if (sent) {
                if (reKw !== convo.campaignKeyword) {
                  await prisma.facebookBotConversation.update({ where: { psid }, data: { campaignKeyword: reKw } }).catch(() => {})
                }
                continue
              }
            }
          }

          if (project) {
            await sendFacebookMessage(psid, await projectAnswer(project, convo.firstName))
            continue
          }

          const result = await generateSocialAIReply(text, {
            firstName: convo.firstName,
            intent: convo.intent,
            campaignKeyword: convo.campaignKeyword,
            platform: "FACEBOOK",
          }).catch(() => null)
          if (!result) continue

          await sendFacebookMessage(psid, result.reply)
          captureFromChannelSoon("facebook", convo.contactId, "Messenger", result.reply, text)

          if (result.sendPreConstruction) {
            const aiConfig = await prisma.aIConfig.findFirst()
            const communities = await getMatchingPreConstruction(text, aiConfig?.calendlyUrl || "")
            if (communities.length > 0) {
              await sendFacebookMessage(psid, "🏗️ Tengo algunas opciones de nueva construcción para ti:")
              for (const msg of communities) await sendFacebookMessage(psid, msg)
            } else {
              await sendFacebookMessage(psid, `🏗️ Tengo acceso a desarrollos exclusivos de nueva construcción en Miami. Para conocer los detalles y hacer un tour privado con Catherine sin costo:${aiConfig?.calendlyUrl ? `\n📅 ${aiConfig.calendlyUrl}` : "\n📱 Escríbele directamente a Catherine."}`)
            }
          }

          if (result.sendProperties) {
            const listings = await getMatchingProperties(convo.intent)
            if (listings.length > 0) {
              for (const msg of listings) await sendFacebookMessage(psid, msg)
            } else {
              await sendFacebookMessage(psid, "🏠 En este momento estamos actualizando nuestro inventario. Catherine te enviará opciones personalizadas muy pronto.")
            }
          }

          if (result.notifyCatherine) {
            const aiConfig = await prisma.aIConfig.findFirst()
            if (aiConfig?.calendlyUrl) {
              await sendFacebookMessage(psid, `📅 Puedes agendar una llamada con Catherine directamente aquí: ${aiConfig.calendlyUrl}`)
            }
            notifyCatherineAboutLead({
              firstName: convo.firstName,
              phone: convo.phone,
              email: convo.email,
              message: text,
              platform: "FACEBOOK",
            }).catch(() => {})
          }
          continue
        }

        if (isOptOut(text)) {
          await prisma.facebookBotConversation.update({ where: { psid }, data: { state: "OPTED_OUT" } })
          await sendFacebookMessage(psid, "Entendido, no te enviaremos más mensajes. ¡Que tengas un buen día! 👋")
          continue
        }

        if (convo.state === "ASKED_NAME") {
          const words = text.trim().split(/\s+/)
          const isValidName = words.length <= 4 && text.trim().length <= 40 && /^[a-zA-ZÀ-ÖØ-öø-ÿ\s'\-.]+$/.test(text.trim())
          if (!isValidName) {
            await sendFacebookMessage(psid, "Solo necesito tu nombre completo, por favor. Ej: María García")
            continue
          }
          const name = words.slice(0, 3).join(" ")
          const nextMsg = botConfig.msgAskEmail.replace("{name}", name.split(" ")[0])
          await prisma.facebookBotConversation.update({ where: { psid }, data: { firstName: name, state: "ASKED_EMAIL" } })
          await sendFacebookMessage(psid, nextMsg)

        } else if (convo.state === "ASKED_EMAIL") {
          const email = extractEmail(text)
          const fakeDomains = ["example.com", "test.com", "mail.com", "fake.com", "none.com", "noemail.com", "no.com", "null.com"]
          const isFakeDomain = email ? fakeDomains.some(d => email.toLowerCase().endsWith("@" + d)) : false
          if (!email || isFakeDomain) {
            await sendFacebookMessage(psid, "Hmm, necesito un email real para enviarte la información. ¿Cuál es tu correo? Ej: maria@gmail.com")
            continue
          }
          const nextMsg = botConfig.msgAskPhone.replace("{name}", convo.firstName?.split(" ")[0] || "")
          await prisma.facebookBotConversation.update({ where: { psid }, data: { email, state: "ASKED_PHONE" } })
          await sendFacebookMessage(psid, nextMsg)

        } else if (convo.state === "ASKED_PHONE") {
          const phone = extractPhone(text)
          if (!phone) {
            await sendFacebookMessage(psid, "No encontré un número válido. ¿Puedes enviarlo de nuevo? Ej: +1 786 123 4567")
            continue
          }

          const nameParts = (convo.firstName || "Facebook Lead").split(/\s+/)

          // Ingest the lead
          const { contactId } = await ingestLead({
            firstName: nameParts[0],
            lastName: nameParts.slice(1).join(" "),
            email: convo.email || undefined,
            phone,
            source: "FACEBOOK",
            campaign: convo.intent ? `Facebook Bot — ${convo.intent.replace(/_/g, " ")}` : convo.campaignKeyword ? `Facebook Bot — ${convo.campaignKeyword}` : "Facebook Bot",
            notes: `FB Comment Bot · PSID: ${psid}${convo.intent ? ` | Interés: ${convo.intent.replace(/_/g, " ")}` : ""}`,
            smsConsent: true,
            tags: eventTagForKeyword(convo.campaignKeyword) ? [eventTagForKeyword(convo.campaignKeyword)!] : undefined,
            // Already thanked (and sent the guide) in this DM thread.
            skipWelcome: true,
          })

          // Intent tag
          if (convo.intent) {
            const tag = await prisma.tag.upsert({
              where: { name: convo.intent },
              update: {},
              create: { name: convo.intent, color: INTENT_TAG_COLORS[convo.intent] || "#3B82F6" },
            })
            await prisma.contactTag.upsert({
              where: { contactId_tagId: { contactId, tagId: tag.id } },
              update: {},
              create: { contactId, tagId: tag.id },
            }).catch(() => {})
          }

          await prisma.activity.create({
            data: {
              type: "NOTE",
              title: "Lead capturado via Facebook Comment Bot",
              description: `Facebook PSID: ${psid}${convo.intent ? ` · Interés: ${convo.intent.replace(/_/g, " ")}` : ""}`,
              contactId,
            },
          }).catch(() => {})

          // Mark conversation complete
          await prisma.facebookBotConversation.update({
            where: { psid },
            data: { phone, state: "COMPLETE", contactId },
          })

          // Link the Messenger identity to the contact so this thread shows in
          // the CASAi Inbox AND Catherine can reply to Messenger from CASAi (the
          // reply route requires facebookPsid). Also attach the earlier bot
          // messages that were logged before the contact existed.
          await prisma.contact.update({ where: { id: contactId }, data: { facebookPsid: psid } }).catch(() => {})
          await prisma.facebookMessage.updateMany({ where: { psid, contactId: null }, data: { contactId } }).catch(() => {})

          // Thank you message
          const thankYou = botConfig.msgThankYou
            .replace("{name}", convo.firstName?.split(" ")[0] || "")
            .replace("{website}", botConfig.websiteUrl || "")
          await sendFacebookMessage(psid, thankYou)

          // Deliver what they asked for: an Auto-Pilot topic (PARKSIDE, CASA…)
          // gets its page; otherwise the guide/PDF — single path to avoid duplicates.
          const topicReply = convo.campaignKeyword ? await keywordTopic(convo.campaignKeyword) : null
          if (topicReply) {
            await sendFacebookMessage(psid, topicReply.message)
          } else if (convo.campaignKeyword) {
            const lmKeyword = await detectKeyword(convo.campaignKeyword).catch(() => null)
            if (lmKeyword) {
              // LeadMagnet guide: send link via FB DM directly, SMS + email via deliverLeadMagnet
              const magnet = await prisma.leadMagnet.findUnique({ where: { keyword: lmKeyword } })
              if (magnet?.guideUrl) {
                await sendFacebookMessage(psid,
                  `📚 Aquí está tu guía "${magnet.title}":\n${magnet.guideUrl}\n\n¡Cualquier pregunta, escríbeme aquí! 😊`
                )
              }
              deliverLeadMagnet(lmKeyword, {
                id: contactId,
                firstName: convo.firstName?.split(" ")[0] || "",
                phone,
                email: convo.email || undefined,
              }, { sms: false, email: !!convo.email, fbDm: false, igDm: false }).catch(e =>
                console.error("[FB bot] SMS/email guide delivery failed:", e)
              )
            } else {
              // External PDF campaign — send brochure link
              const campaign = await prisma.facebookBotCampaign.findUnique({ where: { keyword: convo.campaignKeyword } })
              if (campaign?.pdfUrl) {
                const brochureUrl = `${process.env.NEXT_PUBLIC_APP_URL || ""}/brochure/${convo.campaignKeyword}`
                await sendFacebookMessage(psid, `📄 ${campaign.pdfName || "Documento exclusivo"}:\n${brochureUrl}`)
              }
            }
            await prisma.facebookBotCampaign.update({
              where: { keyword: convo.campaignKeyword },
              data: { leads: { increment: 1 } },
            }).catch(() => {})
          }

          // Send matching property listings if enabled
          if (botConfig.sendListings) {
            try {
              type PropertyWhereClause = {
                status: string
                price?: { gte?: number; lte?: number }
              }
              const where: PropertyWhereClause = { status: "ACTIVE" }
              if (convo.intent === "inversionista") {
                where.price = { gte: 300000 }
              } else if (convo.intent === "comprador_vivienda") {
                where.price = { gte: 150000, lte: 800000 }
              }

              const listings = await prisma.property.findMany({
                where,
                take: 3,
                orderBy: { createdAt: "desc" },
              })

              if (listings.length > 0) {
                for (const prop of listings) {
                  const appUrl = process.env.NEXT_PUBLIC_APP_URL || ""
                  const priceStr = prop.price.toLocaleString("en-US")
                  const details = [
                    prop.bedrooms != null ? `${prop.bedrooms}bd` : null,
                    prop.bathrooms != null ? `${prop.bathrooms}ba` : null,
                    prop.sqft != null ? `${prop.sqft}ft²` : null,
                  ].filter(Boolean).join(" · ")
                  const listingMsg =
                    `🏠 ${prop.address}, ${prop.city}\n` +
                    `💰 $${priceStr}\n` +
                    (details ? `🛏 ${details}\n` : "") +
                    `🔗 Ver detalles: ${appUrl}/site/listing/${prop.id}`
                  await sendFacebookMessage(psid, listingMsg)
                }
              } else {
                await sendFacebookMessage(psid, "Pronto tendremos nuevas propiedades disponibles. ¡Catherine te las enviará personalmente!")
              }
            } catch (e) {
              console.error("[FB bot] listings send error:", e)
            }
          }
        }

      } else {
        // ── No active bot convo (or the bot is switched off) ──
        // This branch used to require the bot to be on, so with it off every
        // Messenger DM was dropped: no Inbox row, no bell, no reply. Now the
        // keyword start below stays gated on the bot, and everything else falls
        // through to the regular DM handling (logged + Catherine notified).
        const botOn = !!botConfig?.isEnabled
        const normDm = (s: string) => s.toLowerCase()
          .replace(/[áä]/g, "a").replace(/[éë]/g, "e").replace(/[íï]/g, "i")
          .replace(/[óö]/g, "o").replace(/[úü]/g, "u").replace(/ñ/g, "n")
        const tDm = normDm(text)
        const campaigns = await prisma.facebookBotCampaign.findMany({ where: { isActive: true } })
        const matchedCampaign = campaigns.find(c => {
          const allKws = c.keywords ? c.keywords.split(",").map((k: string) => k.trim()).filter(Boolean) : []
          allKws.push(c.keyword)
          return allKws.some((kw: string) => tDm.includes(normDm(kw)))
        })
        const generalKeywords = (botConfig?.triggerKeywords || "")
          .split(",").map((k: string) => k.trim().toLowerCase()).filter(Boolean)
        const matchesGeneral = generalKeywords.some(k => tDm.includes(normDm(k)))
        // Meta's pre-filled "Completé el formulario…" after an instant form: we
        // already have their details, so never start the name-asking bot on it.
        const formFollowup = isFormFollowup(text)

        const dmTopic = project && !knownLead ? await keywordTopic(text) : null
        // Anyone who is not a lead yet (plain DM or keyword) is asked
        // name → email → phone first. Existing leads are answered below
        // (keyword → its PDF, anything else → Sofía), never re-asked.
        const plainDmCheck = botOn && !convo && !formFollowup && !dmTopic && !isOptOut(text)
        const fbProfile = plainDmCheck ? await getFacebookUserProfile(psid).catch(() => null) : null
        const notALead = plainDmCheck
          && !(await recognizeSocialLead("Facebook", psid, fbProfile ? `${fbProfile.firstName} ${fbProfile.lastName}` : null))
        if (botOn && !convo && !formFollowup && (dmTopic || notALead)) {
          const profileForName = fbProfile || await getFacebookUserProfile(psid).catch(() => null)
          const g = greetingFor(
            (dmTopic ? topicGreeting(dmTopic.label) : null)
              || matchedCampaign?.greeting
              || `¡Hola! 🏠 Quiero enviarte más información. Solo necesito un par de datos rápidos. ¿Cuál es tu nombre?`,
            usableName([profileForName?.firstName, profileForName?.lastName].filter(Boolean).join(" ")),
          )
          const greeting = g.greeting
          await prisma.facebookBotConversation.create({
            data: {
              psid,
              pageId,
              state: g.state,
              firstName: g.firstName,
              campaignKeyword: dmTopic?.keyword || matchedCampaign?.keyword || null,
            },
          })
          // Ring the bell — someone started the Facebook bot by DM.
          await prisma.aINotification.create({
            data: {
              type: "BOT_STARTED",
              title: `Nuevo interesado en Facebook por mensaje`,
              body: `Escribió "${(dmTopic?.keyword || matchedCampaign?.keyword || text || "").slice(0, 40)}" y empezó el registro. Esperando su nombre — si se detiene, búscalo en Facebook y ayúdale a completar.`,
              priority: "MEDIUM",
            },
          }).catch(() => {})
          // If Facebook refuses the greeting, the row would otherwise sit in
          // ASKED_NAME forever and the lead would see nothing, so roll it back
          // and let their next message start the conversation properly.
          const greetingSent = await sendFacebookMessage(psid, greeting)
          if (!greetingSent) {
            console.error(`[FB bot] greeting NOT delivered to ${psid} — rolling back the conversation`)
            await prisma.facebookBotConversation.delete({ where: { psid } }).catch(() => {})
          }
        } else {
        // ── Non-bot Messenger DM handling ───────────────────────────────────
        let contact = await prisma.contact.findFirst({ where: { facebookPsid: psid } })
        let formCampaign: string | null = null

        if (!contact) {
          // Avoid duplicates: click-to-Messenger leads already exist as a
          // lead-form contact (matched by email/phone). If this message carries
          // an email/phone that matches one, link the Messenger identity to THAT
          // contact instead of creating a second one.
          const msgEmail = extractEmail(text)
          const msgPhone = extractPhone(text)
          const msgPhoneDigits = msgPhone ? msgPhone.replace(/\D/g, "").slice(-10) : null
          if (msgEmail) contact = await prisma.contact.findFirst({ where: { email: msgEmail } })
          if (!contact && msgPhoneDigits) contact = await prisma.contact.findFirst({ where: { phone: { contains: msgPhoneDigits } } })

          const profile = contact ? null : await getFacebookUserProfile(psid)
          if (!contact && formFollowup) {
            // The form gave no Messenger id, so match by the profile name.
            const lead = await findFormLead("facebook", profile?.firstName, profile?.lastName)
            if (lead) {
              contact = await prisma.contact.findUnique({ where: { id: lead.id } })
              formCampaign = lead.campaign
            }
          }

          if (contact) {
            await prisma.contact.update({ where: { id: contact.id }, data: { facebookPsid: psid } }).catch(() => {})
          } else {
            contact = await prisma.contact.create({
              data: {
                firstName: profile?.firstName || "Facebook",
                lastName: profile?.lastName || "Lead",
                facebookPsid: psid,
                source: "FACEBOOK",
              },
            })
          }
        }

        await prisma.facebookMessage.create({
          data: {
            psid,
            pageId,
            body: text,
            direction: "INBOUND",
            status: "RECEIVED",
            messageId: fbMid,
            contactId: contact.id,
          },
        })

        await Promise.all([
          prisma.activity.create({
            data: {
              type: "FACEBOOK",
              title: "Mensaje de Facebook Messenger",
              description: text.slice(0, 120),
              contactId: contact.id,
            },
          }),
          prisma.contact.update({
            where: { id: contact.id },
            data: { lastContacted: new Date() },
          }),
        ])

        // Ping Catherine that a lead messaged/replied by Messenger, so she can
        // respond from the Inbox without missing it.
        if (formFollowup && !formCampaign) formCampaign = await contactCampaign(contact.id)
        const contactName = `${contact.firstName} ${contact.lastName || ""}`.trim() || "Un lead"
        await prisma.aINotification.create({
          data: formFollowup
            ? { ...formFollowupNotification(contactName, formCampaign, "Messenger"), contactId: contact.id }
            : {
                type: "FACEBOOK_REPLY",
                title: project
                  ? `💬 ${contactName} preguntó por ${project.name} (Messenger)`
                  : `💬 ${contactName} escribió por Messenger`,
                body: text.slice(0, 200),
                priority: "HIGH",
                contactId: contact.id,
              },
        }).catch(() => {})

        // Answer them. Until now this branch logged the message, rang the bell and
        // stopped — so anyone whose DM did not contain a campaign or trigger keyword
        // got total silence from Sofía, which is most organic replies. Facebook's
        // 24h messaging window is open (they just wrote to us), so a free-form reply
        // is allowed here.
        // An existing lead who wrote a keyword gets that keyword's guide/PDF.
        const keywordKw = botOn && !project && !formFollowup && !isOptOut(text) && (matchedCampaign || matchesGeneral)
          ? matchedCampaign?.keyword || await matchTriggerKeyword(text)
          : null
        const keywordPdfSent = keywordKw ? await deliverKeywordPdfDM(psid, keywordKw) : false
        if (!botOn) {
          // Bot switched off: the message is in the Inbox and Catherine has been
          // notified above; nobody answers automatically.
        } else if (keywordPdfSent) {
          // Guide sent above.
        } else if (isOptOut(text)) {
          await sendFacebookMessage(psid, "Entendido, no te enviaremos más mensajes. ¡Que tengas un buen día! 👋").catch(() => {})
        } else if (project && !formFollowup) {
          // Named a project: send its page, no questions.
          const reply = await projectAnswer(project, contact.firstName)
          const sentId = await sendFacebookMessage(psid, reply)
          await prisma.facebookMessage.create({
            data: {
              psid, pageId, body: reply, direction: "OUTBOUND",
              status: sentId ? "SENT" : "FAILED",
              messageId: sentId || undefined,
              contactId: contact.id,
            },
          }).catch(() => {})
          if (!sentId) console.error(`[FB project DM] reply NOT delivered to ${psid}`)
        } else if (formFollowup) {
          // Pick up from the form: their info and a booking link, no questions.
          const reply = await formFollowupReply(contact.firstName, formCampaign)
          const sentId = await sendFacebookMessage(psid, reply)
          await prisma.facebookMessage.create({
            data: {
              psid, pageId, body: reply, direction: "OUTBOUND",
              status: sentId ? "SENT" : "FAILED",
              messageId: sentId || undefined,
              contactId: contact.id,
            },
          }).catch(() => {})
          if (!sentId) console.error(`[FB form follow-up] reply NOT delivered to ${psid}`)
        } else {
          const result = await generateSocialAIReply(text, {
            firstName: contact.firstName,
            campaignKeyword: null,
            platform: "FACEBOOK",
          }).catch(e => { console.error("[FB non-bot DM] AI reply failed:", e); return null })

          if (result) {
            // sendFacebookMessage returns the message id on success and null when
            // Facebook rejects the send (an expired page token, for instance). Only
            // record it as SENT if it actually left — otherwise the Inbox shows a
            // reply the lead never received, and Catherine thinks they were answered.
            const sentId = await sendFacebookMessage(psid, result.reply)
            await prisma.facebookMessage.create({
              data: {
                psid, pageId, body: result.reply, direction: "OUTBOUND",
                status: sentId ? "SENT" : "FAILED",
                messageId: sentId || undefined,
                contactId: contact.id,
              },
            }).catch(() => {})

            if (!sentId) {
              // Logged, not escalated. While pages_messaging sits at Standard access
              // every send is refused, so a per-message alert is pure noise — the
              // FACEBOOK_REPLY notification above already tells Catherine the lead
              // wrote in, and the Inbox row records the reply as FAILED.
              console.error(`[FB non-bot DM] reply NOT delivered to ${psid} — see the [FB] error above`)
              continue
            }
            captureFromChannelSoon("facebook", contact.id, "Messenger", result.reply, text)

            // Follow through on what the reply promised, so Sofía does not say she
            // is sending options and then send nothing.
            if (result.sendPreConstruction) {
              const aiConfig = await prisma.aIConfig.findFirst()
              const communities = await getMatchingPreConstruction(text, aiConfig?.calendlyUrl || "").catch(() => [])
              for (const msg of communities) await sendFacebookMessage(psid, msg).catch(() => {})
            }
            if (result.sendProperties) {
              const listings = await getMatchingProperties(null).catch(() => [])
              for (const msg of listings) await sendFacebookMessage(psid, msg).catch(() => {})
            }
            if (result.notifyCatherine) {
              notifyCatherineAboutLead({
                firstName: contact.firstName,
                phone: contact.phone,
                email: contact.email,
                message: text,
                platform: "FACEBOOK",
              }).catch(() => {})
            }
          }
        }
        } // end non-bot DM
      }
    }
  }

  return NextResponse.json({ ok: true })
}
