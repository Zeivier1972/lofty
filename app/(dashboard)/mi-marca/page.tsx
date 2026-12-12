export const dynamic = "force-dynamic"

import { auth } from "@/lib/auth"
import { redirect } from "next/navigation"
import MiMarcaClient from "./mi-marca-client"

export default async function MiMarcaPage() {
  const session = await auth()
  if (!session) redirect("/login")
  return <MiMarcaClient />
}
