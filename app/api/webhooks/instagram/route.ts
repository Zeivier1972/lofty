export const dynamic = "force-dynamic"

import { eventTagForKeyword } from "@/lib/projects"
import { NextResponse } from "next/server"
import { readMetaWebhook } from "@/lib/meta-webhook"
import { prisma } from "@/lib/prisma"
import { captureFromChannelSoon } from "@/lib/appointment-capture"
import { detectKeyword, deliverLeadMagnet } from "@/lib/lead-magnet-delivery"
import {
  sendInstagramDM, replyToComment, verifyWebhookToken, sendCommentGreeting, publicReplyToComment,
  extractEmail, extractPhone, isOptOut, getInstagramUserProfile, logInstagramMessage,
} from "@/lib/instagram"
import { detectProject, projectReply } from "@/lib/projects"
import { handleCommentKeyword, handleOtherComment, postContextFor, isKnownSocialLead, recognizeSocialLead, keywordTopic, topicGreeting, answerKnownLeadKeyword } from "@/lib/comment-keywords"
import { usableName, greetingFor } from "@/lib/known-name"
import { getInstagramMediaCaption, getInstagramMediaInfo } from "@/lib/instagram"
import { startCommentLog } from "@/lib/social-comments"
import { isFormFollowup, findFormLead, contactCampaign, formFollowupReply, formFollowupNotification } from "@/lib/form-followup"
import { ingestLead } from "@/lib/lead-ingest"
import { generateSocialAIReply, getMatchingProperties, getMatchingPreConstruction, notifyCatherineAboutLead } from "@/lib/social-ai-chat"
import { stopOnAbuse } from "@/lib/abusive-message"

/**
 * How quiet a stranded ASKED_NAME conversation must be before a new comment
 * re-sends the greeting. Long enough that somebody commenting on three posts in
 * one sitting is messaged once, short enough to be useful the next day.
 */
const RESEND_GREETING_AFTER_MS = 60 * 60 * 1000

/** The guide/brochure a keyword delivers (lead magnet or campaign PDF), if any. */
async function keywordGuide(text: string, campaign: { keyword: string; pdfUrl: string | null; pdfName: string | null } | null | undefined): Promise<{ title: string; url: string } | null> {
  const kw = await detectKeyword(text).catch(() => null)
  if (kw && kw !== "LISTO") {
    const magnet = await prisma.leadMagnet.findUnique({ where: { keyword: kw } }).catch(() => null)
    if (magnet?.guideUrl) return { title: magnet.title, url: magnet.guideUrl }
  }
  if (campaign?.pdfUrl) return { title: campaign.pdfName || "Documento exclusivo", url: `${process.env.NEXT_PUBLIC_APP_URL || ""}/brochure/${campaign.keyword}` }
  return null
}

const INTENT_TAG_COLORS: Record<string, string> = {
  comprador_vivienda: "#22C55E",
  inversionista_airbnb: "#8B5CF6",
  solo_explorando: "#94A3B8",
}

/** Send a project's page to an Instagram DM and tell Catherine who asked. */
async function answerProjectDM(
  igUserId: string,
  project: NonNullable<ReturnType<typeof detectProject>>,
  contact: { id: string; firstName: string; lastName: string | null } | null,
  convoName: string | null,
) {
  const cfg = await prisma.aIConfig.findFirst({ select: { calendlyUrl: true } }).catch(() => null)
  const bookUrl = cfg?.calendlyUrl || `${process.env.NEXT_PUBLIC_APP_URL || "https://www.catherinegomezrealtor.com"}/book`
  const sent = await sendInstagramDM(igUserId, projectReply(project, contact?.firstName || convoName, bookUrl))
  if (!sent) console.error(`[IG project DM] reply NOT delivered to ${igUserId}`)
  const who = contact ? `${contact.firstName} ${contact.lastName || ""}`.trim() : convoName || "Alguien"
  await prisma.aINotification.create({
    data: {
      type: "INSTAGRAM_REPLY",
      title: `💬 ${who} preguntó por ${project.name} (Instagram)`,
      body: sent ? "Sofía le envió el link del proyecto y el enlace para agendar con Catherine." : "No se pudo enviar el link automáticamente — respóndele desde Instagram.",
      priority: "HIGH",
      ...(contact && { contactId: contact.id }),
    },
  }).catch(() => {})
  if (contact) {
    await prisma.activity.create({
      data: { type: "NOTE", title: `Preguntó por ${project.name} en Instagram — se le envió el link`, contactId: contact.id },
    }).catch(() => {})
  }
}

// GET — Meta webhook verification handshake
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url)
  const mode = searchParams.get("hub.mode")
  const token = searchParams.get("hub.verify_token")
  const challenge = searchParams.get("hub.challenge")

  if (mode === "subscribe" && token && verifyWebhookToken(token)) {
    console.log("[INSTAGRAM] Webhook verified")
    return new Response(challenge, { status: 200 })
  }
  return NextResponse.json({ error: "Forbidden" }, { status: 403 })
}

// POST — Incoming Instagram events
export async function POST(req: Request) {
  try {
    const read = await readMetaWebhook(req, "instagram")
    if (read.reject) return read.reject
    const body = read.body

    if (body.object !== "instagram") {
      return NextResponse.json({ ok: true })
    }

    const config = await prisma.instagramBotConfig.findFirst()
    if (!config?.isEnabled) return NextResponse.json({ ok: true })

    const igCampaigns = await prisma.instagramBotCampaign.findMany({ where: { isActive: true } })

    const normalize = (s: string) => s.toLowerCase()
      .replace(/[áä]/g, "a").replace(/[éë]/g, "e").replace(/[íï]/g, "i")
      .replace(/[óö]/g, "o").replace(/[úü]/g, "u").replace(/ñ/g, "n")

    const findCampaign = (text: string) => {
      const t = normalize(text)
      return igCampaigns.find(c => {
        const kws = c.keywords
          ? c.keywords.split(",").map(k => k.trim()).filter(Boolean)
          : []
        kws.push(c.keyword)
        return kws.some(kw => t.includes(normalize(kw)))
      })
    }

    const triggerKws = config.triggerKeywords
      .split(",").map((k: string) => k.trim().toLowerCase()).filter(Boolean)

    const matchesKeyword = (text: string) =>
      triggerKws.some(k => normalize(text).includes(normalize(k))) || !!findCampaign(text)

    const buildGreeting = async (
      commentText: string,
      topic?: { label: string; keyword: string } | null,
    ): Promise<{ greeting: string; campaignKeyword: string | null }> => {
      // Auto-Pilot keyword (PARKSIDE, DOMUS, CASA…) from someone who is not a
      // lead yet: name → email → phone first, the link once that is done.
      if (topic) return { greeting: topicGreeting(topic.label), campaignKeyword: topic.keyword }
      const campaign = findCampaign(commentText)
      const leadKeyword = await detectKeyword(commentText).catch(() => null)

      if (campaign?.greeting) {
        return { greeting: campaign.greeting, campaignKeyword: campaign.keyword }
      }

      if (leadKeyword && leadKeyword !== "LISTO") {
        const magnet = await prisma.leadMagnet.findUnique({ where: { keyword: leadKeyword } })
        const topic = magnet?.title ?? leadKeyword
        return {
          greeting: `¡Hola! 🏠 Vi que comentaste en mi video sobre "${topic}". Te envío la guía gratuita ahora mismo — solo necesito un par de datos rápidos. ¿Cuál es tu nombre?`,
          campaignKeyword: leadKeyword,
        }
      }

      return {
        greeting: campaign?.greeting || `¡Hola! 🏠 Quiero enviarte más información. Solo necesito un par de datos rápidos. ¿Cuál es tu nombre?`,
        campaignKeyword: campaign?.keyword || null,
      }
    }

    for (const entry of body.entry || []) {
      // ── Comment events ────────────────────────────────────────────────────
      for (const change of entry.changes || []) {
        if (change.field !== "comments") continue

        const val = change.value
        const commentText: string = val?.text || ""
        const igUserId: string = val?.from?.id
        const igUsername: string = val?.from?.username || ""
        const commentId: string = val?.id

        if (!igUserId || !commentId) continue
        // The account's own comments (Auto-Pilot posts "Comenta MIAMI" under
        // every post) matched the keywords and made the bot DM itself.
        if (igUserId === entry.id || igUserId === process.env.INSTAGRAM_ACCOUNT_ID) continue

        // Social → Comentarios: every comment, with whatever Sofía answers below.
        const mediaId: string | undefined = val?.media?.id
        const clog = startCommentLog({
          platform: "INSTAGRAM",
          commentId,
          authorId: igUserId,
          authorName: igUsername ? `@${igUsername}` : null,
          text: commentText,
          postId: mediaId,
          postInfo: mediaId ? () => getInstagramMediaInfo(mediaId) : undefined,
        })
        const cGreet = clog.dm(m => sendCommentGreeting(commentId, igUserId, m))
        const cPriv = clog.dm(m => replyToComment(commentId, m))
        const cPub = clog.reply(m => publicReplyToComment(commentId, m))

        // Auto-Pilot keywords ("Comenta DOMUS / CASA"): someone who is already a
        // lead gets the link right away; anyone else goes through the sign-up
        // below (name → email → phone) and gets the link at the end.
        // Skipped if Catherine paused Sofía for them.
        const pausedCommenter = await prisma.contact.findFirst({ where: { instagramIgsid: igUserId, sofiaPausedAt: { not: null } }, select: { id: true } })
        if (pausedCommenter) clog.note("Sofía está en pausa para este contacto: respóndele tú")
        let topic: { label: string; keyword: string } | null = null
        if (!pausedCommenter) {
          const kw = await handleCommentKeyword({
            platform: "Instagram",
            userKey: igUserId,
            who: igUsername ? `@${igUsername}` : "Alguien",
            text: commentText,
            sendPrivate: cGreet,
            replyPublic: cPub,
          })
          if (kw && kw.kind === "sent") continue
          if (kw && kw.kind === "signup") topic = kw
        }

        if (!topic && !matchesKeyword(commentText)) {
          // No keyword: Sofía still answers (praise → thanks; a question from
          // an existing lead → the info by DM; a question from anyone else →
          // the sign-up below, info at the end).
          if (!pausedCommenter) {
            const r = await handleOtherComment({
              platform: "Instagram",
              userKey: igUserId,
              who: igUsername ? `@${igUsername}` : "Alguien",
              text: commentText,
              sendPrivate: cGreet,
              replyPublic: cPub,
              postContext: await postContextFor(val?.media?.id, () => getInstagramMediaCaption(val?.media?.id)),
            }).catch(e => { console.error("[IG bot] other-comment reply failed:", e); return undefined })
            if (r && r.kind === "signup") topic = r
          }
          if (!topic) continue
        }

        const existing = await prisma.instagramConversation.findUnique({ where: { igUserId } })

        if (existing) {
          if (existing.state === "OPTED_OUT") continue
          // Mid sign-up and now asking for a keyword topic: that is what they
          // get once they finish.
          if (topic && existing.state.startsWith("ASKED_") && existing.campaignKeyword !== topic.keyword) {
            await prisma.instagramConversation.update({ where: { igUserId }, data: { campaignKeyword: topic.keyword } }).catch(() => {})
          }

          // A conversation still at ASKED_NAME with no name captured means the
          // greeting was never answered — and for everyone who commented during
          // the Aug–Oct token outage it means the greeting was never delivered
          // at all: the row below is created before the DM is attempted, and
          // nothing rolled it back when the send failed. Answering those people
          // "ya te escribí" points them at a DM that does not exist, so re-send
          // the greeting instead. Gated on a quiet period so somebody who
          // comments several times in one sitting is not messaged every time.
          const quietMs = Date.now() - new Date(existing.updatedAt).getTime()
          if (existing.state === "ASKED_NAME" && !existing.firstName && quietMs > RESEND_GREETING_AFTER_MS) {
            const { greeting: retryGreeting } = await buildGreeting(commentText, topic)
            if (await cGreet(retryGreeting)) {
              // Touching the row restarts the quiet window above.
              await prisma.instagramConversation
                .update({ where: { igUserId }, data: { igUsername: igUsername || existing.igUsername } })
                .catch(() => {})
              cPub("¡Hola! Te acabo de enviar un mensaje privado 📩").catch(() => {})
            }
            continue
          }

          const nudge = existing.state === "COMPLETE"
            ? "¡Hola! Ya tenemos tu información 😊 Si tienes preguntas, escríbeme aquí por DM y con gusto te ayudo."
            : "¡Hola! Ya te escribí por mensaje privado 📩 Revisa tu bandeja de DMs para continuar."
          cPriv(nudge).catch(() => {})
          continue
        }

        // An existing lead who commented a campaign/trigger keyword: we already
        // have their details, so send the info instead of the sign-up.
        if (!topic && await isKnownSocialLead("Instagram", igUserId)) {
          await answerKnownLeadKeyword({
            platform: "Instagram",
            userKey: igUserId,
            who: igUsername ? `@${igUsername}` : "Alguien",
            text: commentText,
            guide: await keywordGuide(commentText, findCampaign(commentText)),
            sendPrivate: cGreet,
            replyPublic: cPub,
            postContext: await postContextFor(val?.media?.id, () => getInstagramMediaCaption(val?.media?.id)),
          }).catch(e => console.error("[IG bot] known-lead keyword reply failed:", e))
          continue
        }

        const built = await buildGreeting(commentText, topic)
        const campaignKeyword = built.campaignKeyword
        // Their profile usually already has their name: don't ask for it.
        const profileName = usableName((await getInstagramUserProfile(igUserId).catch(() => null))?.name)
        const g = greetingFor(built.greeting, profileName)
        const greeting = g.greeting

        // Created before the send so two deliveries of the same webhook cannot
        // both start a conversation. Rolled back just below if the DM fails.
        await prisma.instagramConversation.create({
          data: { igUserId, igUsername, state: g.state, firstName: g.firstName, sourceCommentId: commentId, campaignKeyword },
        })

        if (!(await cGreet(greeting))) {
          // Leaving the row behind strands this person: every later comment
          // would take the branch above and answer "ya te escribí" about a DM
          // that never arrived. Roll it back so their next comment starts
          // cleanly, and say nothing publicly — claiming we sent a message we
          // did not send is worse than staying quiet.
          console.error(`[IG bot] greeting NOT delivered to ${igUserId} — rolling back the conversation`)
          await prisma.instagramConversation.delete({ where: { igUserId } }).catch(() => {})
          continue
        }

        // Ring the bell so Catherine can see someone just started the bot (and
        // can DM them personally if they stall before finishing the form).
        // After the send, so a greeting that never landed raises no bell.
        await prisma.aINotification.create({
          data: {
            type: "BOT_STARTED",
            title: `Nuevo interesado en Instagram${igUsername ? `: @${igUsername}` : ""}`,
            body: `Comentó "${(campaignKeyword || commentText || "").slice(0, 40)}" y le escribimos por DM. Esperando su nombre — si no responde, búscalo en Instagram y ayúdale a completar el registro.`,
            priority: "MEDIUM",
          },
        }).catch(() => {})

        // Public, so the commenter sees it on the post: the greeting itself
        // already used the comment's one private reply.
        cPub("¡Hola! Te acabo de enviar un mensaje privado 📩").catch(() => {})
      }

      // ── DM events ─────────────────────────────────────────────────────────
      for (const msg of entry.messaging || []) {
        const igUserId: string = msg.sender?.id
        const text: string = msg.message?.text || ""
        const accountId = process.env.INSTAGRAM_ACCOUNT_ID

        if (!igUserId || igUserId === accountId || msg.message?.is_echo || !text) continue

        // Keep every DM for Mensajes (Catherine reads and answers them there).
        await logInstagramMessage(igUserId, text, "INBOUND", { messageId: msg.message?.mid })

        // Sofía paused for this person (Catherine took over): ring Catherine's
        // bell, but no bot, no project link, no AI reply.
        const pausedFor = await prisma.contact.findFirst({
          where: { instagramIgsid: igUserId, sofiaPausedAt: { not: null } },
          select: { id: true, firstName: true, lastName: true },
        })
        if (pausedFor) {
          await prisma.aINotification.create({
            data: {
              type: "INSTAGRAM_REPLY",
              title: `💬 ${`${pausedFor.firstName} ${pausedFor.lastName || ""}`.trim()} escribió por Instagram (Sofía en pausa)`,
              body: text.slice(0, 200),
              priority: "HIGH",
              contactId: pausedFor.id,
            },
          }).catch(() => {})
          continue
        }

        // Insults or threats: no reply; pause Sofía for the contact and alert Catherine.
        {
          const known = await prisma.contact.findFirst({ where: { instagramIgsid: igUserId }, select: { id: true, firstName: true, lastName: true } })
          const who = known ? `${known.firstName} ${known.lastName || ""}`.trim() : `Instagram ${igUserId}`
          if (await stopOnAbuse({ text, contactId: known?.id, who, channel: "Instagram" })) continue
        }

        let convo = await prisma.instagramConversation.findUnique({ where: { igUserId } })

        // A DM that names one of our projects ("me interesa House of Wellness").
        // Existing leads get the project's page right away. Anyone else gives
        // name → email → phone first and gets the page at the end; mid sign-up,
        // the project becomes what they receive and the pending question is
        // asked again.
        const project = detectProject(text)
        const known = project ? await isKnownSocialLead("Instagram", igUserId) : false
        if (project && convo && convo.state !== "OPTED_OUT" && (known || convo.state === "COMPLETE")) {
          const contact = convo.contactId
            ? await prisma.contact.findUnique({ where: { id: convo.contactId }, select: { id: true, firstName: true, lastName: true } })
            : await prisma.contact.findFirst({ where: { instagramIgsid: igUserId }, select: { id: true, firstName: true, lastName: true } })
          await answerProjectDM(igUserId, project, contact, convo.firstName)
          continue
        }
        if (project && convo && convo.state.startsWith("ASKED_")) {
          const t = await keywordTopic(text)
          if (t) await prisma.instagramConversation.update({ where: { igUserId }, data: { campaignKeyword: t.keyword } }).catch(() => {})
          const first = convo.firstName?.split(" ")[0] || ""
          const question = convo.state === "ASKED_NAME"
            ? "¿Cuál es tu nombre completo?"
            : convo.state === "ASKED_EMAIL"
              ? config.msgAskEmail.replace("{name}", first)
              : config.msgAskPhone.replace("{name}", first)
          await sendInstagramDM(igUserId, `¡Claro! Te envío la información de ${project.name} en cuanto termines este paso 😊\n\n${question}`)
          continue
        }
        if (project && !convo && known) {
          const contact = await prisma.contact.findFirst({ where: { instagramIgsid: igUserId }, select: { id: true, firstName: true, lastName: true } })
          await answerProjectDM(igUserId, project, contact, null)
          continue
        }

        // Meta's pre-filled "Completé el formulario…" after an instant form: we
        // already have their details, so answer from the form instead of
        // starting the bot that asks for their name.
        if (!convo && isFormFollowup(text)) {
          let contact = await prisma.contact.findFirst({ where: { instagramIgsid: igUserId } })
          let campaign: string | null = null
          const profile = await getInstagramUserProfile(igUserId)
          if (!contact) {
            const [first, ...rest] = (profile?.name || "").trim().split(/\s+/)
            const lead = await findFormLead("instagram", first, rest.join(" "))
            if (lead) {
              contact = await prisma.contact.findUnique({ where: { id: lead.id } })
              campaign = lead.campaign
              await prisma.contact.update({
                where: { id: lead.id },
                data: { instagramIgsid: igUserId, ...(profile?.username ? { socialInstagram: profile.username } : {}) },
              }).catch(() => {})
            }
          } else {
            campaign = await contactCampaign(contact.id)
          }

          const sent = await sendInstagramDM(igUserId, await formFollowupReply(contact?.firstName || profile?.name || null, campaign))
          if (!sent) console.error(`[IG form follow-up] reply NOT delivered to ${igUserId}`)
          const name = contact
            ? `${contact.firstName} ${contact.lastName || ""}`.trim()
            : profile?.username ? `@${profile.username}` : "Un lead"
          await prisma.aINotification.create({
            data: { ...formFollowupNotification(name, campaign, "Instagram"), contactId: contact?.id },
          }).catch(() => {})
          if (contact) {
            await prisma.activity.create({
              data: { type: "NOTE", title: "Escribió por Instagram después de llenar el formulario", description: text.slice(0, 120), contactId: contact.id },
            }).catch(() => {})
          }
          continue
        }

        // No conversation — only start one if they used a keyword
        if (!convo) {
          if (isOptOut(text)) continue
          const dmTopic = project ? await keywordTopic(text) : null
          const profile = await getInstagramUserProfile(igUserId).catch(() => null)
          if (!dmTopic) {
            // A plain DM ("hola", "info?") used to get no answer at all, and a
            // keyword DM from an existing lead re-asked their details. Existing
            // leads get the keyword's guide, or Sofía's reply; anyone else is
            // asked for name → email → phone first.
            if (await recognizeSocialLead("Instagram", igUserId, profile?.name)) {
              const guide = matchesKeyword(text) ? await keywordGuide(text, findCampaign(text)) : null
              if (guide) {
                await sendInstagramDM(igUserId, `📚 Aquí está "${guide.title}":\n${guide.url}\n\n¿Tienes alguna pregunta? Escríbeme por aquí 😊`)
                continue
              }
              const lead = await prisma.contact.findFirst({ where: { instagramIgsid: igUserId }, select: { id: true, firstName: true, lastName: true } })
              await prisma.aINotification.create({
                data: {
                  type: "INSTAGRAM_REPLY",
                  title: `💬 ${lead ? `${lead.firstName} ${lead.lastName || ""}`.trim() : "Un lead"} escribió por Instagram`,
                  body: text.slice(0, 200),
                  priority: "HIGH",
                  contactId: lead?.id,
                },
              }).catch(() => {})
              const result = await generateSocialAIReply(text, { firstName: lead?.firstName || null, campaignKeyword: null, platform: "INSTAGRAM" }).catch(() => null)
              if (result && await sendInstagramDM(igUserId, result.reply)) {
                captureFromChannelSoon("instagram", lead?.id || null, "Instagram", result.reply, text)
              }
              continue
            }
          }
          const built = await buildGreeting(text, dmTopic)
          const campaignKeyword = built.campaignKeyword
          const g = greetingFor(built.greeting, usableName(profile?.name))
          const greeting = g.greeting
          convo = await prisma.instagramConversation.create({
            data: { igUserId, igUsername: profile?.username || undefined, state: g.state, firstName: g.firstName, campaignKeyword },
          })
          if (!(await sendInstagramDM(igUserId, greeting))) {
            // Same rollback as the comment path: a row with no greeting behind
            // it makes every later message look like a reply to a question the
            // person never received.
            console.error(`[IG bot] DM greeting NOT delivered to ${igUserId} — rolling back the conversation`)
            await prisma.instagramConversation.delete({ where: { igUserId } }).catch(() => {})
            continue
          }
          // Ring the bell — someone started the bot by DM but hasn't finished.
          await prisma.aINotification.create({
            data: {
              type: "BOT_STARTED",
              title: `Nuevo interesado en Instagram por DM`,
              body: `Escribió "${(campaignKeyword || text || "").slice(0, 40)}" y empezó el registro. Esperando su nombre — si se detiene, búscalo en Instagram y ayúdale a completar.`,
              priority: "MEDIUM",
            },
          }).catch(() => {})
          continue
        }

        if (convo.state === "OPTED_OUT") continue

        // COMPLETE — AI takes over, no more data collection
        if (convo.state === "COMPLETE") {
          const result = await generateSocialAIReply(text, {
            firstName: convo.firstName,
            intent: convo.intent,
            campaignKeyword: convo.campaignKeyword,
            platform: "INSTAGRAM",
          }).catch(() => null)
          if (!result) continue

          await sendInstagramDM(igUserId, result.reply)
          captureFromChannelSoon("instagram", convo.contactId, "Instagram", result.reply, text)

          if (result.sendProperties) {
            const listings = await getMatchingProperties(convo.intent)
            if (listings.length > 0) {
              for (const msg of listings) await sendInstagramDM(igUserId, msg)
            } else {
              await sendInstagramDM(igUserId, "🏠 En este momento estamos actualizando nuestro inventario. Catherine te enviará opciones personalizadas muy pronto.")
            }
          }

          if (result.sendPreConstruction) {
            const aiConfig = await prisma.aIConfig.findFirst()
            const communities = await getMatchingPreConstruction(text, aiConfig?.calendlyUrl || "")
            if (communities.length > 0) {
              await sendInstagramDM(igUserId, "🏗️ Tengo algunas opciones de nueva construcción para ti:")
              for (const msg of communities) await sendInstagramDM(igUserId, msg)
            } else {
              await sendInstagramDM(igUserId, `🏗️ Tengo acceso a desarrollos exclusivos de nueva construcción en Miami. Para conocer los detalles y hacer un tour privado con Catherine sin costo:${(await prisma.aIConfig.findFirst())?.calendlyUrl ? `\n📅 ${(await prisma.aIConfig.findFirst())?.calendlyUrl}` : "\n📱 Escríbele directamente a Catherine."}`)
            }
          }

          if (result.notifyCatherine) {
            const aiConfig = await prisma.aIConfig.findFirst()
            if (aiConfig?.calendlyUrl) {
              await sendInstagramDM(igUserId, `📅 Puedes agendar una llamada con Catherine directamente aquí: ${aiConfig.calendlyUrl}`)
            }
            notifyCatherineAboutLead({
              firstName: convo.firstName,
              phone: convo.phone,
              email: convo.email,
              message: text,
              platform: "INSTAGRAM",
            }).catch(() => {})
          }
          continue
        }

        if (isOptOut(text)) {
          await prisma.instagramConversation.update({ where: { igUserId }, data: { state: "OPTED_OUT" } })
          await sendInstagramDM(igUserId, "Entendido, no te enviaremos más mensajes. ¡Que tengas un buen día! 👋")
          continue
        }

        // ── State machine: ASKED_NAME → ASKED_EMAIL → ASKED_PHONE → COMPLETE ──

        if (convo.state === "ASKED_NAME") {
          const words = text.trim().split(/\s+/)
          const looksLikeName = words.length <= 4
            && text.trim().length <= 40
            && /^[a-zA-ZÀ-ÖØ-öø-ÿ\s'\-.]+$/.test(text.trim())
          if (!looksLikeName) {
            await sendInstagramDM(igUserId, "Solo necesito tu nombre completo, por favor. Ej: María García")
            continue
          }
          const name = words.slice(0, 3).join(" ")
          await prisma.instagramConversation.update({ where: { igUserId }, data: { firstName: name, state: "ASKED_EMAIL" } })
          await sendInstagramDM(igUserId, config.msgAskEmail.replace("{name}", name.split(" ")[0]))

        } else if (convo.state === "ASKED_EMAIL") {
          const email = extractEmail(text)
          const fakeDomains = ["example.com", "test.com", "mail.com", "fake.com", "none.com", "null.com"]
          const isFake = email ? fakeDomains.some(d => email.toLowerCase().endsWith("@" + d)) : false
          if (!email || isFake) {
            await sendInstagramDM(igUserId, "Necesito un email real para enviarte la información. Ej: maria@gmail.com")
            continue
          }
          await prisma.instagramConversation.update({ where: { igUserId }, data: { email, state: "ASKED_PHONE" } })
          await sendInstagramDM(igUserId, config.msgAskPhone.replace("{name}", convo.firstName?.split(" ")[0] || ""))

        } else if (convo.state === "ASKED_PHONE") {
          const phone = extractPhone(text)
          if (!phone) {
            await sendInstagramDM(igUserId, "No encontré un número válido. Ej: +1 786 123 4567")
            continue
          }

          const nameParts = (convo.firstName || convo.igUsername || "Lead").split(/\s+/)

          const { contactId } = await ingestLead({
            firstName: nameParts[0],
            lastName: nameParts.slice(1).join(" "),
            email: convo.email || undefined,
            phone,
            source: "INSTAGRAM",
            campaign: convo.campaignKeyword
              ? `Instagram Bot — ${convo.campaignKeyword}`
              : "Instagram Bot",
            notes: `IG: @${convo.igUsername || igUserId}`,
            smsConsent: true,
            // "Comenta BOGOTA" → the event tag: plan, reminders, guest sheet.
            tags: eventTagForKeyword(convo.campaignKeyword) ? [eventTagForKeyword(convo.campaignKeyword)!] : undefined,
            // Already thanked (and sent the guide) in this DM thread.
            skipWelcome: true,
          })

          // Link the Instagram identity so the thread shows in Mensajes and
          // the person is recognized as a lead next time they comment.
          await prisma.contact.update({
            where: { id: contactId },
            data: { socialInstagram: convo.igUsername || undefined, instagramIgsid: igUserId },
          }).catch(() => {})

          await prisma.activity.create({
            data: {
              type: "NOTE",
              title: "Lead capturado via Instagram",
              description: `Instagram: @${convo.igUsername || igUserId}${convo.campaignKeyword ? ` · Keyword: ${convo.campaignKeyword}` : ""}`,
              contactId,
            },
          })

          await prisma.instagramConversation.update({
            where: { igUserId },
            data: { phone, state: "COMPLETE", contactId },
          })

          // Thank you message
          const thankYou = config.msgThankYou
            .replace("{name}", convo.firstName?.split(" ")[0] || "")
            .replace("{website}", config.websiteUrl || "")
          await sendInstagramDM(igUserId, thankYou)

          // Deliver what they asked for: an Auto-Pilot topic (PARKSIDE, CASA…)
          // gets its page; otherwise the guide/PDF of the campaign.
          const topicReply = convo.campaignKeyword ? await keywordTopic(convo.campaignKeyword) : null
          if (topicReply) {
            await sendInstagramDM(igUserId, topicReply.message)
          } else if (convo.campaignKeyword) {
            const leadKw = await detectKeyword(convo.campaignKeyword).catch(() => null)

            if (leadKw) {
              // LeadMagnet guide: send link directly via IG DM (same token as the whole flow)
              const magnet = await prisma.leadMagnet.findUnique({ where: { keyword: leadKw } })
              if (magnet?.guideUrl) {
                await sendInstagramDM(igUserId,
                  `📚 Aquí está tu guía "${magnet.title}":\n${magnet.guideUrl}\n\n¡Cualquier pregunta, escríbeme aquí! 😊`
                )
              }
              // Email copy of the guide (fire and forget). No SMS: the guide was
              // just sent in the DM, and a text on top only added cost and noise.
              deliverLeadMagnet(leadKw, {
                id: contactId,
                firstName: nameParts[0],
                phone,
                email: convo.email || undefined,
              }, { sms: false, email: !!convo.email, fbDm: false, igDm: false }).catch(e =>
                console.error("[IG bot] SMS/email guide delivery failed:", e)
              )
            } else {
              // External PDF campaign (e.g. BRICKELL) — send brochure link via IG DM
              const campaign = await prisma.instagramBotCampaign.findFirst({
                where: { keyword: convo.campaignKeyword, isActive: true },
              })
              if (campaign?.pdfUrl) {
                const brochureUrl = `${process.env.NEXT_PUBLIC_APP_URL || ""}/brochure/${convo.campaignKeyword}`
                await sendInstagramDM(igUserId, `📄 ${campaign.pdfName || "Documento exclusivo"}:\n${brochureUrl}`)
              }
            }

            await prisma.instagramBotCampaign.update({
              where: { keyword: convo.campaignKeyword },
              data: { leads: { increment: 1 } },
            }).catch(() => {})
          }
        }
      }
    }

    return NextResponse.json({ ok: true })
  } catch (e) {
    console.error("[INSTAGRAM] Webhook error:", e)
    return NextResponse.json({ error: "Internal error" }, { status: 500 })
  }
}
