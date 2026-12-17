"use client"

import { useState } from "react"
import Link from "next/link"
import { Target, Sparkles, Tv, BarChart3, Info, ArrowRight } from "lucide-react"
import { FacebookAdModal } from "./facebook-ad-modal"

const LINKS = [
  { href: "/ad-studio", icon: Sparkles, title: "Variaciones de anuncios", desc: "Genera varias versiones del texto e imagen para probar cuál funciona mejor." },
  { href: "/vibe", icon: Tv, title: "Vibe (TV)", desc: "Anuncios en televisión conectada (streaming) con tu video." },
  { href: "/attribution", icon: BarChart3, title: "Resultados por campaña", desc: "Cuántos leads y negocios trajo cada campaña o anuncio." },
]

export default function AnunciosClient() {
  const [showFbAd, setShowFbAd] = useState(false)

  return (
    <div className="p-6 space-y-5 animate-fade-in max-w-5xl">
      {showFbAd && <FacebookAdModal onClose={() => setShowFbAd(false)} onCreated={() => setShowFbAd(false)} />}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Facebook e Instagram Ads</h1>
          <p className="text-gray-500 text-sm mt-0.5">Crea campañas pagadas y encuentra todo lo de anuncios en un solo lugar.</p>
        </div>
        <button
          onClick={() => setShowFbAd(true)}
          className="flex items-center gap-2 px-4 py-2 rounded-xl font-semibold text-sm text-white shadow-sm hover:shadow-md transition-shadow"
          style={{ background: "linear-gradient(135deg,#0866ff,#a855f7)" }}
        >
          <Target className="w-4 h-4" /> Nueva campaña de anuncios
        </button>
      </div>

      <div className="bg-blue-50 border border-blue-100 rounded-xl p-4 flex items-start gap-3">
        <Info className="w-5 h-5 text-blue-500 flex-shrink-0 mt-0.5" />
        <p className="text-sm text-blue-900">
          Las campañas se crean <strong>en pausa</strong>. No se gasta nada hasta que las revises y las actives en
          Meta Ads Manager. Los leads de tus formularios de Facebook entran solos al CRM.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {LINKS.map(l => (
          <Link key={l.href} href={l.href} className="group rounded-xl border border-gray-100 bg-white p-4 shadow-sm hover:shadow-md transition-shadow">
            <l.icon className="w-5 h-5 text-indigo-600" />
            <p className="mt-2 font-semibold text-gray-900 flex items-center gap-1">
              {l.title} <ArrowRight className="w-3.5 h-3.5 opacity-0 group-hover:opacity-100 transition-opacity" />
            </p>
            <p className="text-xs text-gray-500 mt-1">{l.desc}</p>
          </Link>
        ))}
      </div>
    </div>
  )
}
