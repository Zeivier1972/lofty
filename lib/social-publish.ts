import { prisma } from "@/lib/prisma"
import { publishPost } from "@/lib/social-autopilot"

/**
 * Publish one post written by hand in Redes sociales (now, or when its
 * scheduled time arrives). Uses the same platform code as the autopilot —
 * images/videos on Instagram, Reels, YouTube, Google Business — and always
 * stores the reason when a platform refuses, so the page can show it.
 * Returns the post as it ended up.
 */
export async function publishManualPost(postId: string) {
  const post = await prisma.socialPost.findUnique({ where: { id: postId }, include: { account: true } })
  if (!post) return null

  // Claim it, so the scheduler and a click can't publish the same post twice.
  const claim = await prisma.socialPost.updateMany({
    where: { id: postId, status: { in: ["DRAFT", "SCHEDULED", "FAILED"] } },
    data: { status: "PUBLISHING", errorMessage: null },
  })
  if (claim.count === 0) return prisma.socialPost.findUnique({ where: { id: postId } })

  const fail = (msg: string) => prisma.socialPost.update({ where: { id: postId }, data: { status: "FAILED", errorMessage: msg.slice(0, 500) } })

  // The account picked when the post was written, else the connected one now.
  const account = post.account?.isConnected
    ? post.account
    : await prisma.socialAccount.findFirst({ where: { platform: post.platform, isConnected: true }, orderBy: { updatedAt: "desc" } })
  if (!account) return fail(`${post.platform} no está conectado — conéctalo en la pestaña Cuentas.`)
  if (post.platform === "INSTAGRAM" && !post.mediaUrl) return fail("Instagram necesita una foto o un video — agrega el enlace de la imagen y vuelve a intentar.")
  if ((post.platform === "YOUTUBE" || post.platform === "TIKTOK") && !post.mediaUrl) return fail(`${post.platform === "YOUTUBE" ? "YouTube" : "TikTok"} necesita un video.`)
  if (account.id !== post.accountId) await prisma.socialPost.update({ where: { id: postId }, data: { accountId: account.id } })

  // Manual posts: no automatic "engagement" comment under Catherine's own post.
  await publishPost(post, account, { engagementComment: false })

  const after = await prisma.socialPost.findUnique({ where: { id: postId } })
  // publishPost skips platforms it doesn't support without touching the post.
  if (after?.status === "PUBLISHING") return fail(`No se puede publicar en ${post.platform} desde aquí todavía.`)
  return after
}

/** Every manual post whose scheduled time has come (last 3 days), oldest first. */
export async function publishDueScheduledPosts(): Promise<{ published: number; failed: number }> {
  const now = new Date()
  const due = await prisma.socialPost.findMany({
    where: {
      status: "SCHEDULED",
      aiGenerated: false, // autopilot posts publish themselves
      scheduledAt: { lte: now, gte: new Date(now.getTime() - 3 * 86400000) },
    },
    select: { id: true },
    orderBy: { scheduledAt: "asc" },
    take: 20,
  })
  let published = 0, failed = 0
  for (const p of due) {
    const r = await publishManualPost(p.id).catch(e => { console.error("[social-scheduled]", p.id, e); return null })
    if (r?.status === "PUBLISHED" || r?.status === "IG_PROCESSING") published++
    else failed++
  }
  if (due.length) console.log(`[social-scheduled] due=${due.length} published=${published} failed=${failed}`)
  return { published, failed }
}
