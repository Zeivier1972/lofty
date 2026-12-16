export const dynamic = "force-dynamic"

import { auth } from "@/lib/auth"
import { getHoyItems, type HoyItem } from "@/lib/hoy"
import { getGciForecast, gciSummaryLine, miamiYear } from "@/lib/gci"
import HoyClient from "./hoy-client"

export const metadata = { title: "Hoy — CASAi" }

export default async function HoyPage() {
  let items: HoyItem[] = []
  let failed = false
  let goalLine: string | null = null
  let hasGoal = false
  try {
    const session = await auth()
    const [list, forecast] = await Promise.all([
      getHoyItems(session?.user?.id as string | undefined),
      getGciForecast(miamiYear()).catch(e => { console.warn("[hoy] goal skip:", e?.message); return null }),
    ])
    items = list
    goalLine = forecast ? gciSummaryLine(forecast) : null
    hasGoal = !!forecast?.goal
  } catch (e) {
    console.error("[hoy] error:", e)
    failed = true
  }
  return <HoyClient items={items} failed={failed} goalLine={goalLine} hasGoal={hasGoal} />
}
