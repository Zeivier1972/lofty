import { redirect } from "next/navigation"

// The Facebook keyword bot now lives in Redes sociales → Palabras clave.
export default function FacebookBotPage() {
  redirect("/social?tab=keywords&bot=facebook")
}
