export const dynamic = "force-dynamic"

import { NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { auth } from "@/lib/auth"

/**
 * Social → Comentarios. GET ?platform=INSTAGRAM|FACEBOOK|YOUTUBE
 * &filter=unanswered|dm &q=text &before=<ISO date> → newest 50 comments, each
 * with the CRM contact behind the commenter when there is one.
 */
export async function GET(req: Request) {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const sp = new URL(req.url).searchParams
  const platform = sp.get("platform")
  const filter = sp.get("filter")
  const q = (sp.get("q") || "").trim()
  const before = sp.get("before")

  const where: any = {}
  if (platform && ["INSTAGRAM", "FACEBOOK", "YOUTUBE"].includes(platform)) where.platform = platform
  if (filter === "unanswered") { where.replyText = null; where.dmSent = false }
  if (filter === "dm") where.dmSent = true
  if (q) where.OR = [
    { text: { contains: q, mode: "insensitive" } },
    { authorName: { contains: q, mode: "insensitive" } },
    { postTitle: { contains: q, mode: "insensitive" } },
  ]
  if (before && !isNaN(Date.parse(before))) where.createdAt = { lt: new Date(before) }

  const PAGE = 50
  const rows = await prisma.socialComment.findMany({ where, orderBy: { createdAt: "desc" }, take: PAGE + 1 })
  const more = rows.length > PAGE
  const list = rows.slice(0, PAGE)

  const igIds = Array.from(new Set(list.filter(r => r.platform === "INSTAGRAM" && r.authorId).map(r => r.authorId!)))
  const fbIds = Array.from(new Set(list.filter(r => r.platform === "FACEBOOK" && r.authorId).map(r => r.authorId!)))
  const contacts = igIds.length || fbIds.length
    ? await prisma.contact.findMany({
        where: { OR: [
          ...(igIds.length ? [{ instagramIgsid: { in: igIds } }] : []),
          ...(fbIds.length ? [{ facebookPsid: { in: fbIds } }] : []),
        ] },
        select: { id: true, firstName: true, lastName: true, instagramIgsid: true, facebookPsid: true },
      }).catch(() => [])
    : []
  const contactFor = (r: (typeof list)[number]) => {
    const c = contacts.find(c =>
      (r.platform === "INSTAGRAM" && c.instagramIgsid === r.authorId) ||
      (r.platform === "FACEBOOK" && c.facebookPsid === r.authorId))
    return c ? { id: c.id, name: [c.firstName, c.lastName].filter(Boolean).join(" ") || "Contacto" } : null
  }

  const since = new Date(Date.now() - 7 * 86400000)
  const [week, weekUnanswered] = await Promise.all([
    prisma.socialComment.count({ where: { createdAt: { gte: since } } }),
    prisma.socialComment.count({ where: { createdAt: { gte: since }, replyText: null, dmSent: false } }),
  ]).catch(() => [0, 0])

  return NextResponse.json({
    comments: list.map(r => ({
      id: r.id, platform: r.platform, author: r.authorName, text: r.text, post: r.postTitle, link: r.link,
      reply: r.replyText, dm: r.dmText, dmSent: r.dmSent, note: r.note, createdAt: r.createdAt, contact: contactFor(r),
    })),
    nextBefore: more ? list[list.length - 1].createdAt : null,
    stats: { week, weekUnanswered },
  })
}
