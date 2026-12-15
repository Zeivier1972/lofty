export const dynamic = "force-dynamic"
export const maxDuration = 60

import { NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import {
  checkTikTokChoices, getCreatorInfo, getPublishStatus, publishToTikTokDirect, tiktokAccessToken,
} from "@/lib/tiktok-publish"

/**
 * "Publicar en TikTok": the only way a post reaches TikTok. Body:
 * { postId, title, privacyLevel, allowComment, allowDuet, allowStitch,
 *   brandOrganic, brandedContent, consent }
 * The choices are checked against TikTok's creator_info right before sending.
 * Always answers with the post (status PUBLISHED or FAILED with the reason).
 */
export async function POST(req: Request) {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const b = await req.json().catch(() => ({}))
  const postId = typeof b.postId === "string" ? b.postId : ""
  if (!postId) return NextResponse.json({ error: "postId required" }, { status: 400 })

  const post = await prisma.socialPost.findUnique({ where: { id: postId } })
  if (!post || post.platform !== "TIKTOK") return NextResponse.json({ error: "Publicación de TikTok no encontrada" }, { status: 404 })
  if (post.status === "PUBLISHED" || post.status === "PUBLISHING") return NextResponse.json(post)

  const account = await prisma.socialAccount.findFirst({ where: { platform: "TIKTOK", isConnected: true } })
  if (!account) return NextResponse.json({ error: "TikTok no está conectado — conéctalo en la pestaña Cuentas." }, { status: 400 })

  const input = {
    mediaUrl: post.mediaUrl || "",
    title: typeof b.title === "string" ? b.title : post.content,
    privacyLevel: typeof b.privacyLevel === "string" ? b.privacyLevel : "",
    allowComment: b.allowComment === true,
    allowDuet: b.allowDuet === true,
    allowStitch: b.allowStitch === true,
    brandOrganic: b.brandOrganic === true,
    brandedContent: b.brandedContent === true,
  }

  let token: string
  let info
  try {
    token = await tiktokAccessToken(account.accessToken)
    info = await getCreatorInfo(token)
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || "No se pudo leer la cuenta de TikTok" }, { status: 502 })
  }
  // An option TikTok turned off for this account can't be switched on.
  if (info.commentDisabled) input.allowComment = false
  if (info.duetDisabled) input.allowDuet = false
  if (info.stitchDisabled) input.allowStitch = false

  const problems = checkTikTokChoices(input, info, b.consent === true)
  if (problems.length) return NextResponse.json({ error: problems.join(" ") }, { status: 400 })

  // Claim it, so two clicks can't post it twice.
  const claim = await prisma.socialPost.updateMany({
    where: { id: postId, status: { in: ["DRAFT", "SCHEDULED", "FAILED", "TIKTOK_REVIEW"] } },
    data: { status: "PUBLISHING", errorMessage: null, accountId: account.id, content: input.title.trim() || post.content },
  })
  if (claim.count === 0) return NextResponse.json(await prisma.socialPost.findUnique({ where: { id: postId } }))

  try {
    const publishId = await publishToTikTokDirect(token, input)
    // TikTok publishes asynchronously; give it a few seconds to report a failure.
    let note: string | null = null
    for (let i = 0; i < 4; i++) {
      await new Promise(r => setTimeout(r, 3000))
      const st = await getPublishStatus(token, publishId).catch(() => null)
      if (!st) break
      if (st.status === "FAILED") throw new Error(`TikTok no pudo publicarlo: ${st.reason || "sin detalle"}`)
      if (st.status === "PUBLISH_COMPLETE") { note = null; break }
      note = "TikTok la está procesando; puede tardar unos minutos en aparecer en tu perfil."
    }
    console.log(`[tiktok/publish] ${postId} → ${publishId} (${input.privacyLevel})`)
    const updated = await prisma.socialPost.update({
      where: { id: postId },
      data: { status: "PUBLISHED", publishedAt: new Date(), externalId: publishId, errorMessage: note },
    })
    return NextResponse.json(updated)
  } catch (e: any) {
    const msg = String(e?.message || "TikTok publish failed").slice(0, 500)
    console.error(`[tiktok/publish] ${postId}: ${msg}`)
    const failed = await prisma.socialPost.update({ where: { id: postId }, data: { status: "FAILED", errorMessage: msg } })
    return NextResponse.json(failed, { status: 502 })
  }
}
