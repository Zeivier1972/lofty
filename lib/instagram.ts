// Instagram API with Instagram Login — tokens start with "IGAA" and use graph.instagram.com
import { prisma } from "@/lib/prisma"
import { getInstagramToken } from "@/lib/instagram-token"

const IG_API = "https://graph.instagram.com/v23.0"

// Env token, or the auto-refreshed copy of it (lib/instagram-token.ts).
const getToken = getInstagramToken

/**
 * Save one Instagram DM (in or out) so it shows in Mensajes. Never throws —
 * logging must not break the bot. userId is set only for messages Catherine
 * typed herself (counts as a human touch on Hoy).
 */
export async function logInstagramMessage(
  igsid: string,
  body: string,
  direction: "INBOUND" | "OUTBOUND",
  opts: { status?: string; messageId?: string | null; userId?: string | null; contactId?: string | null } = {},
): Promise<void> {
  if (!igsid || !body) return
  try {
    const contactId = opts.contactId
      ?? (await prisma.contact.findFirst({ where: { instagramIgsid: igsid }, select: { id: true } }))?.id
      ?? null
    await prisma.instagramMessage.create({
      data: {
        igsid, body: body.slice(0, 4000), direction,
        status: opts.status || (direction === "INBOUND" ? "RECEIVED" : "SENT"),
        messageId: opts.messageId || null, contactId, userId: opts.userId || null,
        // Our own outbound messages are never "unread".
        isRead: direction === "OUTBOUND",
      },
    })
  } catch (e: any) {
    console.warn("[INSTAGRAM] log message skip:", e?.message)
  }
}

// Send a DM to an Instagram user (logged to InstagramMessage unless opts.log === false)
export async function sendInstagramDM(igUserId: string, text: string, opts: { userId?: string | null; log?: boolean } = {}): Promise<boolean> {
  const ok = await sendInstagramDMRaw(igUserId, text)
  if (opts.log !== false) await logInstagramMessage(igUserId, text, "OUTBOUND", { status: ok ? "SENT" : "FAILED", userId: opts.userId })
  return ok
}

async function sendInstagramDMRaw(igUserId: string, text: string): Promise<boolean> {
  const token = await getToken()
  if (!token) {
    console.warn("[INSTAGRAM] INSTAGRAM_ACCESS_TOKEN not set")
    return false
  }
  try {
    const res = await fetch(`${IG_API}/me/messages`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${token}`,
      },
      body: JSON.stringify({
        recipient: { id: igUserId },
        message: { text },
      }),
    })
    const data = await res.json()
    if (!res.ok) {
      console.error("[INSTAGRAM] DM error:", data)
      return false
    }
    return true
  } catch (e) {
    console.error("[INSTAGRAM] sendDM exception:", e)
    return false
  }
}

// The sender's display name and @username (Instagram API with Instagram Login).
export async function getInstagramUserProfile(igUserId: string): Promise<{ name: string; username: string } | null> {
  const token = await getToken()
  if (!token) return null
  try {
    const res = await fetch(`${IG_API}/${igUserId}?fields=name,username`, {
      headers: { "Authorization": `Bearer ${token}` },
    })
    if (!res.ok) return null
    const d = await res.json()
    return { name: d.name || "", username: d.username || "" }
  } catch { return null }
}

type QuickReply = { title: string; payload: string }

export async function sendInstagramDMWithQuickReplies(
  igUserId: string,
  text: string,
  quickReplies: QuickReply[],
): Promise<boolean> {
  const token = await getToken()
  if (!token) return false
  try {
    const res = await fetch(`${IG_API}/me/messages`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Authorization": `Bearer ${token}` },
      body: JSON.stringify({
        recipient: { id: igUserId },
        message: {
          text,
          quick_replies: quickReplies.map(qr => ({
            content_type: "text",
            title: qr.title,
            payload: qr.payload,
          })),
        },
      }),
    })
    const data = await res.json()
    if (!res.ok) console.error("[INSTAGRAM] DM with quick replies error:", data)
    const opts = quickReplies.map(q => q.title).join(" · ")
    await logInstagramMessage(igUserId, opts ? `${text}\n[${opts}]` : text, "OUTBOUND", { status: res.ok ? "SENT" : "FAILED" })
    return res.ok
  } catch (e) {
    console.error("[INSTAGRAM] sendDMWithQuickReplies exception:", e)
    return false
  }
}

// Private reply to a comment (sends a DM to the commenter, allowed even if they never DM'd us)
export async function replyToComment(commentId: string, text: string): Promise<boolean> {
  const token = await getToken()
  if (!token) return false
  try {
    const res = await fetch(`${IG_API}/me/messages`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${token}`,
      },
      body: JSON.stringify({
        recipient: { comment_id: commentId },
        message: { text },
      }),
    })
    const data = await res.json()
    if (!res.ok) {
      console.error("[INSTAGRAM] private reply error:", data)
      return false
    }
    return true
  } catch (e) {
    console.error("[INSTAGRAM] replyToComment exception:", e)
    return false
  }
}

// Public reply under a comment (visible on the post). Used for the short
// "check your DMs" note — the greeting itself goes by private reply above.
export async function publicReplyToComment(commentId: string, text: string): Promise<boolean> {
  const token = await getToken()
  if (!token) return false
  try {
    const res = await fetch(`${IG_API}/${commentId}/replies`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Authorization": `Bearer ${token}` },
      body: JSON.stringify({ message: text }),
    })
    if (!res.ok) console.error("[INSTAGRAM] public comment reply error:", await res.json().catch(() => ({})))
    return res.ok
  } catch (e) {
    console.error("[INSTAGRAM] publicReplyToComment exception:", e)
    return false
  }
}

/**
 * Deliver the bot greeting to someone who commented.
 *
 * A plain DM (recipient.id) to somebody who has never written to the account
 * is rejected by Instagram — production logs showed "greeting NOT delivered"
 * for most first-time commenters. The private reply (recipient.comment_id) is
 * the channel Instagram allows for exactly this case, so it goes first; the
 * plain DM stays as the fallback for people who already have an open thread.
 */
export async function sendCommentGreeting(commentId: string, igUserId: string, text: string): Promise<boolean> {
  if (await replyToComment(commentId, text)) {
    await logInstagramMessage(igUserId, text, "OUTBOUND")
    return true
  }
  return sendInstagramDM(igUserId, text)
}

// Verify webhook signature
export function verifyWebhookToken(token: string): boolean {
  return token === (process.env.INSTAGRAM_WEBHOOK_VERIFY_TOKEN || "lofty_ig_verify")
}

// Extract email from text
export function extractEmail(text: string): string | null {
  const match = text.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/)
  return match ? match[0].toLowerCase() : null
}

// Extract phone from text
export function extractPhone(text: string): string | null {
  const cleaned = text.replace(/[^\d+\s()-]/g, " ")
  const match = cleaned.match(/(\+?1?\s?)?(\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4})/)
  if (!match) return null
  const digits = match[0].replace(/\D/g, "").slice(-10)
  return digits.length === 10 ? digits : null
}

// Check if message is an opt-out (whole words only, so "teléfono"/"número" don't match "no")
export function isOptOut(text: string): boolean {
  const lower = text.toLowerCase().trim()
  if (lower === "no" || lower === "no gracias" || lower === "no, gracias") return true
  return ["stop", "unsubscribe", "detener", "parar", "basta", "remove"].some(w =>
    new RegExp(`\\b${w}\\b`).test(lower)
  )
}

// Parse buyer intent from an A/B/C qualification reply
export function parseIntent(text: string): string | null {
  const lower = text.toLowerCase().trim()
  const first = lower.charAt(0)
  if (first === "a" && lower.length <= 3) return "comprador_vivienda"
  if (first === "b" && lower.length <= 3) return "inversionista_airbnb"
  if (first === "c" && lower.length <= 3) return "solo_explorando"
  if (/vivir|comprar para|para vivir|vivienda/.test(lower)) return "comprador_vivienda"
  if (/airbnb|invertir|inversi[oó]n|renta/.test(lower)) return "inversionista_airbnb"
  if (/explorando|explorar|curios|solo/.test(lower)) return "solo_explorando"
  return null
}

/** Caption of one of our own Instagram media (for context-aware comment replies). */
export async function getInstagramMediaCaption(mediaId: string): Promise<string | null> {
  const token = await getToken()
  if (!token || !mediaId) return null
  try {
    const res = await fetch(`${IG_API}/${mediaId}?fields=caption`, { headers: { Authorization: `Bearer ${token}` } })
    const d = await res.json()
    return typeof d.caption === "string" ? d.caption : null
  } catch { return null }
}

/** Caption and public link of one of our own Instagram media (Social → Comentarios). */
export async function getInstagramMediaInfo(mediaId: string): Promise<{ title: string | null; link: string | null } | null> {
  const token = await getToken()
  if (!token || !mediaId) return null
  try {
    const res = await fetch(`${IG_API}/${mediaId}?fields=caption,permalink`, { headers: { Authorization: `Bearer ${token}` } })
    const d = await res.json()
    return { title: typeof d.caption === "string" ? d.caption : null, link: typeof d.permalink === "string" ? d.permalink : null }
  } catch { return null }
}
