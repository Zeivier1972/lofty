import { cityBySlug } from "@/lib/sofla-cities"
import { rentalCard, size as cardSize } from "../og-card"

export const runtime = "nodejs"
export const alt = "Rentas en South Florida: apartamentos y casas disponibles — Catherine Gomez Realtor"
export const size = cardSize
export const contentType = "image/png"

export default function Image({ params }: { params: { city: string } }) {
  return rentalCard(cityBySlug(params.city)?.name || "South Florida")
}
