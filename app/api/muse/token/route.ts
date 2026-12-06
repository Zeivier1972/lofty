export const dynamic = "force-dynamic"

import { NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { createConnectorToken, getConnectorInfo, revokeConnectorToken } from "@/lib/muse-connector"

// Settings → Integrations → "Conectar Muse": status, create (shown once), revoke.
export async function GET() {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  return NextResponse.json(await getConnectorInfo())
}

export async function POST() {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const token = await createConnectorToken((session.user?.id as string) || null)
  return NextResponse.json({ token })
}

export async function DELETE() {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  await revokeConnectorToken()
  return NextResponse.json({ ok: true })
}
