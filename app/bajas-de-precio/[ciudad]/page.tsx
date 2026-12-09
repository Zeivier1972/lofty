export const dynamic = "force-dynamic"

import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { cityBySlug } from "@/lib/sofla-cities"
import PriceDropsView, { BASE } from "../view"

export function generateMetadata({ params }: { params: { ciudad: string } }): Metadata {
  const c = cityBySlug(params.ciudad)
  if (!c) return { title: "Casas que bajaron de precio — Catherine Gomez Realtor" }
  const url = `${BASE}/bajas-de-precio/${c.slug}`
  const title = `Casas que bajaron de precio en ${c.name}, FL | Catherine Gomez Realtor`
  const description = `Casas en venta con precio rebajado en ${c.name} (${c.county}), ordenadas por la rebaja más grande y actualizadas del MLS. Activa alertas gratis cuando baje una casa en ${c.name}.`
  return {
    metadataBase: new URL(BASE),
    title,
    description,
    keywords: [`casas que bajaron de precio ${c.name}`, `casas rebajadas ${c.name}`, `price drop homes ${c.name}`, `casas en venta ${c.name} FL`],
    alternates: { canonical: url },
    openGraph: { title: `Casas que bajaron de precio en ${c.name}`, description, url, type: "website", siteName: "Catherine Gomez Realtor", locale: "es_US" },
    twitter: { card: "summary_large_image", title: `Casas que bajaron de precio en ${c.name}`, description },
  }
}

export default function CityPriceDropsPage({ params }: { params: { ciudad: string } }) {
  const c = cityBySlug(params.ciudad)
  if (!c) notFound()
  return <PriceDropsView city={c} />
}
