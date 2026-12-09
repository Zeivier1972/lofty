export const dynamic = "force-dynamic"

import type { Metadata } from "next"
import PriceDropsView, { BASE } from "./view"

const TITLE = "Casas que bajaron de precio en Miami y el Sur de la Florida | Catherine Gomez Realtor"
const DESCRIPTION =
  "Casas en venta con precio rebajado en Miami-Dade, Broward y Palm Beach, ordenadas por la rebaja más grande y actualizadas del MLS. Activa alertas gratis por correo cuando baje una casa de tu búsqueda."

export const metadata: Metadata = {
  metadataBase: new URL(BASE),
  title: TITLE,
  description: DESCRIPTION,
  keywords: [
    "casas que bajaron de precio Miami",
    "casas rebajadas Miami",
    "price drop homes Miami",
    "reducción de precio casas Florida",
    "casas en venta con descuento Miami",
    "alertas de bajas de precio",
    "oportunidades inmobiliarias Miami",
    "realtor que habla español Miami",
  ],
  alternates: { canonical: `${BASE}/bajas-de-precio` },
  openGraph: {
    title: "Casas que bajaron de precio en el Sur de la Florida",
    description: "Rebajas de precio del MLS, ordenadas por la más grande. Alertas gratis por correo.",
    url: `${BASE}/bajas-de-precio`,
    type: "website",
    siteName: "Catherine Gomez Realtor",
    locale: "es_US",
  },
  twitter: {
    card: "summary_large_image",
    title: "Casas que bajaron de precio en el Sur de la Florida",
    description: "Rebajas de precio del MLS y alertas gratis por correo.",
  },
}

export default function PriceDropsPage() {
  return <PriceDropsView />
}
