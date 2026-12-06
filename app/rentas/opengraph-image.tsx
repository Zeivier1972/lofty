import { rentalCard, size as cardSize } from "./og-card"

export const runtime = "nodejs"
export const alt = "Rentas en Miami y South Florida: apartamentos y casas disponibles — Catherine Gomez Realtor"
export const size = cardSize
export const contentType = "image/png"

export default function Image() {
  return rentalCard("Miami")
}
