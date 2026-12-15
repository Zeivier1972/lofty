export const dynamic = "force-dynamic"

import { NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { getCreatorInfo, tiktokAccessToken } from "@/lib/tiktok-publish"

// Which TikTok account will post and what it allows (privacy options,
// comments/duet/stitch), asked fresh each time the "Publicar en TikTok"
// screen opens, as TikTok's Direct Post guidelines require.
export async function GET() {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const account = await prisma.socialAccount.findFirst({ where: { platform: "TIKTOK", isConnected: true } })
  if (!account) return NextResponse.json({ error: "TikTok no está conectado — conéctalo en la pestaña Cuentas." }, { status: 400 })

  try {
    const token = await tiktokAccessToken(account.accessToken)
    return NextResponse.json(await getCreatorInfo(token))
  } catch (e: any) {
    console.error("[tiktok/creator-info]", e?.message)
    return NextResponse.json({ error: e?.message || "No se pudo leer la cuenta de TikTok" }, { status: 502 })
  }
}
