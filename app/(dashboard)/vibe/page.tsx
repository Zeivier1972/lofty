export const dynamic = "force-dynamic"

import { auth } from "@/lib/auth"
import { redirect } from "next/navigation"
import VibeClient from "./vibe-client"

export default async function VibePage() {
  const session = await auth()
  if (!session) redirect("/login")
  return <VibeClient />
}
