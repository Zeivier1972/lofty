export const dynamic = "force-dynamic"

import { getGciForecast, miamiYear, type GciForecast } from "@/lib/gci"
import MetasClient from "./metas-client"

export const metadata = { title: "Metas — CASAi" }

export default async function MetasPage({ searchParams }: { searchParams: { year?: string } }) {
  const now = miamiYear()
  const asked = Number(searchParams.year)
  const year = Number.isInteger(asked) && asked >= now - 5 && asked <= now + 1 ? asked : now
  let forecast: GciForecast | null = null
  try {
    forecast = await getGciForecast(year)
  } catch (e) {
    console.error("[metas] error:", e)
  }
  return <MetasClient initial={forecast} year={year} currentYear={now} />
}
