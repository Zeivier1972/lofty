import { redirect } from "next/navigation"

// The Instagram keyword bot now lives in Redes sociales → Palabras clave.
export default function InstagramBotPage() {
  redirect("/social?tab=keywords&bot=instagram")
}
