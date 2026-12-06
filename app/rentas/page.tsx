import type { Metadata } from "next"
import { BASE, RentalsPage } from "./rentals-page"

export const revalidate = 3600

const TITLE = "Rentas en Miami y South Florida: apartamentos y casas en renta | Catherine Gomez"
const DESCRIPTION =
  "¿Buscas renta en Miami, Broward o Palm Beach? Dinos tu presupuesto, habitaciones y fecha de mudanza y te enviamos apartamentos y casas disponibles. Ayuda en español con visitas y solicitud. Catherine Gomez Realtor."

export const metadata: Metadata = {
  metadataBase: new URL(BASE),
  title: TITLE,
  description: DESCRIPTION,
  keywords: [
    "rentas en Miami", "apartamentos en renta Miami", "casas en renta South Florida",
    "rentar apartamento en Miami", "renta en Doral", "renta en Kendall", "renta en Hialeah",
    "requisitos para rentar en Florida", "realtor que habla español Miami", "apartments for rent Miami",
  ],
  alternates: { canonical: `${BASE}/rentas` },
  openGraph: {
    title: "Rentas en Miami y South Florida",
    description: "Apartamentos y casas disponibles. Dinos qué buscas y te enviamos opciones según tu presupuesto. En español.",
    url: `${BASE}/rentas`,
    type: "website",
    siteName: "Catherine Gomez Realtor",
    locale: "es_US",
    // opengraph-image.tsx / twitter-image.tsx generate the 1200x630 card.
  },
  twitter: {
    card: "summary_large_image",
    title: "Rentas en Miami y South Florida",
    description: "Apartamentos y casas disponibles según tu presupuesto. En español.",
  },
}

export default function Page() {
  return <RentalsPage />
}
