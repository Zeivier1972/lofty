export const dynamic = "force-dynamic"

import { auth } from "@/lib/auth"
import { getHoyItems, type HoyItem } from "@/lib/hoy"
import HoyClient from "./hoy-client"

export const metadata = { title: "Hoy — CASAi" }

export default async function HoyPage() {
  let items: HoyItem[] = []
  let failed = false
  try {
    const session = await auth()
    items = await getHoyItems(session?.user?.id as string | undefined)
  } catch (e) {
    console.error("[hoy] error:", e)
    failed = true
  }
  return <HoyClient items={items} failed={failed} />
}
