export const dynamic = "force-dynamic"

import { NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { publishManualPost } from "@/lib/social-publish"

// "Publish now" / "Retry" from Redes sociales. Always answers with the post;
// when the platform refused, status is FAILED and errorMessage says why.
export async function POST(req: Request) {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { postId } = await req.json()
  if (!postId) return NextResponse.json({ error: "postId required" }, { status: 400 })

  try {
    const post = await publishManualPost(postId)
    if (!post) return NextResponse.json({ error: "Post not found" }, { status: 404 })
    if (post.status === "FAILED") console.error(`[social/publish] ${post.platform} ${post.id}: ${post.errorMessage}`)
    return NextResponse.json(post, { status: post.status === "FAILED" ? 502 : 200 })
  } catch (e: any) {
    console.error("[social/publish]", e)
    return NextResponse.json({ error: e?.message || "Publish failed" }, { status: 500 })
  }
}
