/**
 * Social → Comentarios: one row per comment Sofía sees on Instagram,
 * Facebook (posts and ads) and YouTube, with the public reply and private
 * message she sent.
 *
 * The webhooks call startCommentLog() when a comment arrives and wrap their
 * reply functions with it, so whatever path answers the comment (keyword,
 * question, sign-up, nudge) is recorded without each path knowing about the
 * log. Writes are chained so the reply never lands before the row exists, and
 * a failed write never blocks the reply itself.
 */

import { prisma } from "@/lib/prisma"

export type CommentPlatform = "INSTAGRAM" | "FACEBOOK" | "YOUTUBE"

export type CommentLog = {
  /** Wraps a private-reply/DM sender so its text and result are recorded. */
  dm: (send: (msg: string) => Promise<boolean>) => (msg: string) => Promise<boolean>
  /** Wraps a public-reply sender so its text is recorded. */
  reply: <T>(send: (msg: string) => Promise<T>) => (msg: string) => Promise<T>
  note: (note: string) => void
}

export function startCommentLog(c: {
  platform: CommentPlatform
  commentId: string
  authorId?: string | null
  authorName?: string | null
  text: string
  postId?: string | null
  link?: string | null
  /** Looks up the post's title and link after the row is saved. */
  postInfo?: () => Promise<{ title?: string | null; link?: string | null } | null>
}): CommentLog {
  let chain: Promise<unknown> = prisma.socialComment.upsert({
    where: { commentId: c.commentId },
    create: {
      platform: c.platform,
      commentId: c.commentId,
      authorId: c.authorId || null,
      authorName: c.authorName || null,
      text: (c.text || "").slice(0, 2000),
      postId: c.postId || null,
      link: c.link || null,
    },
    update: {},
  }).catch(e => console.error("[social-comments] save failed:", e?.message || e))

  const update = (data: Record<string, unknown>) => {
    chain = chain
      .then(() => prisma.socialComment.update({ where: { commentId: c.commentId }, data }))
      .catch(e => console.error("[social-comments] update failed:", e?.message || e))
  }

  if (c.postInfo) {
    c.postInfo()
      .then(info => {
        if (!info) return
        const data: Record<string, unknown> = {}
        if (info.title) data.postTitle = info.title.replace(/\s+/g, " ").trim().slice(0, 140)
        if (info.link && !c.link) data.link = info.link
        if (Object.keys(data).length) update(data)
      })
      .catch(() => {})
  }

  return {
    dm: send => async msg => {
      const ok = await send(msg)
      update({ dmText: msg.slice(0, 2000), dmSent: !!ok })
      return ok
    },
    reply: send => async msg => {
      update({ replyText: msg.slice(0, 2000) })
      return send(msg)
    },
    note: note => update({ note: note.slice(0, 300) }),
  }
}

/** YouTube is polled, not pushed: one call records the whole outcome. */
export async function recordYouTubeComment(c: {
  commentId: string
  authorId?: string | null
  authorName?: string | null
  text: string
  videoId: string
  videoTitle?: string | null
  link: string
  replyText?: string | null
  note?: string | null
}): Promise<void> {
  const data = {
    platform: "YOUTUBE",
    authorId: c.authorId || null,
    authorName: c.authorName || null,
    text: (c.text || "").slice(0, 2000),
    postId: c.videoId,
    postTitle: c.videoTitle ? c.videoTitle.slice(0, 140) : null,
    link: c.link,
    replyText: c.replyText ? c.replyText.slice(0, 2000) : null,
    note: c.note || null,
  }
  await prisma.socialComment
    .upsert({ where: { commentId: c.commentId }, create: { commentId: c.commentId, ...data }, update: data })
    .catch(e => console.error("[social-comments] YouTube save failed:", e?.message || e))
}
