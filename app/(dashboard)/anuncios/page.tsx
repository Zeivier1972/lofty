export const dynamic = "force-dynamic"

import { redirect } from "next/navigation"
import { auth } from "@/lib/auth"
import AnunciosClient from "./anuncios-client"

export const metadata = { title: "Anuncios · CASAi" }

export default async function AnunciosPage() {
  const session = await auth()
  if (!session) redirect("/login")
  return <AnunciosClient />
}
