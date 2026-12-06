import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { cityBySlug, SOFLA_CITIES } from "@/lib/sofla-cities"
import { BASE, RentalsPage } from "../rentals-page"

export const revalidate = 3600
// Only the cities in our list exist; anything else is a 404, so nobody can
// mint indexable pages by typing a new slug.
export const dynamicParams = false

export function generateStaticParams() {
  return SOFLA_CITIES.map(c => ({ city: c.slug }))
}

export function generateMetadata({ params }: { params: { city: string } }): Metadata {
  const c = cityBySlug(params.city)
  if (!c) return {}
  const url = `${BASE}/rentas/${c.slug}`
  const title = `Rentas en ${c.name}, FL: apartamentos y casas en renta | Catherine Gomez`
  const description = `¿Buscas renta en ${c.name} (${c.county} County)? Dinos tu presupuesto, habitaciones y fecha de mudanza y te enviamos apartamentos y casas disponibles en ${c.name}. Ayuda en español con visitas y solicitud.`
  return {
    metadataBase: new URL(BASE),
    title,
    description,
    keywords: [
      `rentas en ${c.name}`, `apartamentos en renta ${c.name}`, `casas en renta ${c.name}`,
      `rentar en ${c.name} FL`, `${c.name} apartments for rent`, `renta ${c.county} County`,
      "realtor que habla español", "requisitos para rentar en Florida",
    ],
    alternates: { canonical: url },
    openGraph: {
      title: `Rentas en ${c.name}, FL`,
      description: `Apartamentos y casas disponibles en ${c.name}. Te enviamos opciones según tu presupuesto. En español.`,
      url,
      type: "website",
      siteName: "Catherine Gomez Realtor",
      locale: "es_US",
    },
    twitter: {
      card: "summary_large_image",
      title: `Rentas en ${c.name}, FL`,
      description: `Apartamentos y casas disponibles en ${c.name}, según tu presupuesto. En español.`,
    },
  }
}

export default function Page({ params }: { params: { city: string } }) {
  const c = cityBySlug(params.city)
  if (!c) notFound()
  return <RentalsPage city={c} />
}
