export const dynamic = "force-dynamic"

import { auth } from "@/lib/auth"
import { redirect } from "next/navigation"
import AdStudioClient from "./ad-studio-client"

export default async function AdStudioPage() {
  const session = await auth()
  if (!session) redirect("/login")
  return <AdStudioClient />
}
