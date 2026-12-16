"use client"

import { useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { Target, TrendingUp, FileSignature, CheckCircle2, Info } from "lucide-react"
import { cn } from "@/lib/utils"
import { useToast } from "@/components/ui/use-toast"
import type { GciForecast } from "@/lib/gci"

const money = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`
const MONTHS = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"]
const KIND_LABEL = { closed: "Cerrado", contract: "Bajo contrato", listing: "Listado", pipeline: "Pipeline" } as const

export default function MetasClient({ initial, year, currentYear }: { initial: GciForecast | null; year: number; currentYear: number }) {
  const router = useRouter()
  const { toast } = useToast()
  const [f, setF] = useState<GciForecast | null>(initial)
  const [goalInput, setGoalInput] = useState(initial?.goal ? String(Math.round(initial.goal)) : "")
  const [saving, setSaving] = useState(false)

  async function saveGoal() {
    setSaving(true)
    try {
      const res = await fetch("/api/gci", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ year, goal: goalInput.replace(/[^\d.]/g, "") || null }),
      })
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "Error")
      setF(await res.json())
      toast({ title: "Meta guardada" })
    } catch (e: any) {
      toast({ title: "No se pudo guardar", description: e.message, variant: "destructive" })
    } finally { setSaving(false) }
  }

  if (!f) {
    return <div className="p-6 text-sm text-red-600">No se pudo cargar la proyección. Intenta de nuevo en un momento.</div>
  }

  const goal = f.goal || 0
  const scale = Math.max(goal, f.projected, 1)
  const w = (n: number) => `${Math.min(100, (n / scale) * 100)}%`
  const isCurrent = year === currentYear
  const behind = isCurrent && f.paceTarget != null ? f.paceTarget - f.closed : null
  const maxMonth = Math.max(1, ...f.months.map(m => m.closed + m.projected))
  const open = f.deals.filter(d => d.kind !== "closed")

  return (
    <div className="max-w-4xl mx-auto p-4 sm:p-6 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2"><Target className="w-6 h-6 text-amber-500" /> Meta de comisiones {year}</h1>
          <p className="text-sm text-gray-500 mt-1">Lo que ya cobraste, lo que viene en camino y cuántos cierres te faltan.</p>
        </div>
        <div className="flex gap-1 bg-gray-100 rounded-xl p-1" role="group" aria-label="Año">
          {[currentYear - 1, currentYear, currentYear + 1].map(y => (
            <button key={y} onClick={() => router.push(`/metas?year=${y}`)} aria-pressed={y === year}
              className={cn("px-3 py-1.5 rounded-lg text-sm font-medium", y === year ? "bg-white shadow text-gray-900" : "text-gray-500 hover:text-gray-800")}>
              {y}
            </button>
          ))}
        </div>
      </div>

      {/* Goal */}
      <section className="bg-white border border-gray-200 rounded-2xl p-4 sm:p-5">
        <label htmlFor="goal" className="text-sm font-semibold text-gray-800">Tu meta de comisiones (GCI) para {year}</label>
        <div className="mt-2 flex flex-wrap gap-2">
          <div className="relative">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400">$</span>
            <input id="goal" inputMode="numeric" value={goalInput} onChange={e => setGoalInput(e.target.value)} placeholder="150,000"
              className="w-48 border border-gray-200 rounded-xl pl-7 pr-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-300" />
          </div>
          <button onClick={saveGoal} disabled={saving} className="px-4 py-2 rounded-xl bg-amber-500 text-white text-sm font-semibold hover:bg-amber-600 disabled:opacity-50">
            {saving ? "Guardando…" : "Guardar meta"}
          </button>
        </div>
        <p className="text-xs text-gray-400 mt-2">Comisión bruta antes de splits con tu broker. Comisión por defecto: {f.defaultPct}% (se cambia en Pipeline).</p>
      </section>

      {/* Tiles */}
      <section className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { label: "Cobrado", value: f.closed, icon: CheckCircle2, tone: "text-emerald-600", note: "Cierres de este año" },
          { label: "Bajo contrato", value: f.contract, icon: FileSignature, tone: "text-blue-600", note: "Probable (90%)" },
          { label: "Pipeline ponderado", value: f.weighted, icon: TrendingUp, tone: "text-violet-600", note: "Estimado por etapa" },
          { label: "Proyección del año", value: f.projected, icon: Target, tone: "text-amber-600", note: goal ? `${Math.round((f.projected / goal) * 100)}% de la meta` : "Pon una meta arriba" },
        ].map(t => (
          <div key={t.label} className="bg-white border border-gray-200 rounded-2xl p-4">
            <div className={cn("flex items-center gap-1.5 text-xs font-medium", t.tone)}><t.icon className="w-4 h-4" />{t.label}</div>
            <p className="text-xl font-bold text-gray-900 mt-1">{money(t.value)}</p>
            <p className="text-xs text-gray-400">{t.note}</p>
          </div>
        ))}
      </section>

      {/* Progress */}
      <section className="bg-white border border-gray-200 rounded-2xl p-4 sm:p-5 space-y-3">
        <div className="h-5 w-full bg-gray-100 rounded-full overflow-hidden flex" role="img"
          aria-label={`Cobrado ${money(f.closed)}, bajo contrato ${money(f.contract)}, pipeline ${money(f.weighted)}${goal ? `, meta ${money(goal)}` : ""}`}>
          <div className="bg-emerald-500" style={{ width: w(f.closed) }} />
          <div className="bg-blue-400" style={{ width: w(f.contract) }} />
          <div className="bg-violet-300" style={{ width: w(f.weighted) }} />
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-500">
          <span><span className="inline-block w-2.5 h-2.5 rounded-sm bg-emerald-500 mr-1" />Cobrado</span>
          <span><span className="inline-block w-2.5 h-2.5 rounded-sm bg-blue-400 mr-1" />Bajo contrato</span>
          <span><span className="inline-block w-2.5 h-2.5 rounded-sm bg-violet-300 mr-1" />Pipeline</span>
          {goal > 0 && <span className="ml-auto font-medium text-gray-700">Meta {money(goal)}</span>}
        </div>

        {goal > 0 ? (
          <div className="grid sm:grid-cols-3 gap-3 pt-2">
            <div className="rounded-xl bg-gray-50 p-3">
              <p className="text-xs text-gray-500">Te falta (sin contar el pipeline)</p>
              <p className="text-lg font-bold text-gray-900">{money(f.gap || 0)}</p>
              {behind != null && (
                <p className={cn("text-xs mt-0.5", behind > 0 ? "text-red-600" : "text-emerald-600")}>
                  {behind > 0 ? `${money(behind)} detrás del ritmo para hoy` : `${money(-behind)} adelante del ritmo`}
                </p>
              )}
            </div>
            <div className="rounded-xl bg-gray-50 p-3">
              <p className="text-xs text-gray-500">Cierres que te faltan</p>
              <p className="text-lg font-bold text-gray-900">{f.dealsNeeded ?? 0}</p>
              <p className="text-xs text-gray-400">a {money(f.avgCommission)} por cierre{f.avgIsEstimate ? " (estimado)" : " (tu promedio)"}</p>
            </div>
            <div className="rounded-xl bg-gray-50 p-3">
              <p className="text-xs text-gray-500">Citas que necesitas</p>
              <p className="text-lg font-bold text-gray-900">≈ {f.apptsNeeded ?? 0}</p>
              <p className="text-xs text-gray-400">{f.apptsPerClose} citas por cierre{f.apptsIsEstimate ? " (estimado)" : " (tu historial)"}</p>
            </div>
          </div>
        ) : (
          <p className="text-sm text-gray-600">Pon tu meta arriba y te digo cuántos cierres y citas te faltan.</p>
        )}
      </section>

      {/* Months */}
      <section className="bg-white border border-gray-200 rounded-2xl p-4 sm:p-5">
        <h2 className="text-sm font-semibold text-gray-800 mb-3">Por mes</h2>
        <div className="flex items-end gap-1.5 h-36" role="img" aria-label="Comisiones cobradas y proyectadas por mes">
          {f.months.map(m => (
            <div key={m.month} className="flex-1 flex flex-col items-center gap-1 h-full justify-end" title={`${MONTHS[m.month - 1]}: cobrado ${money(m.closed)}, proyectado ${money(m.projected)}`}>
              <div className="w-full flex flex-col justify-end h-full">
                <div className="w-full bg-violet-300 rounded-t" style={{ height: `${(m.projected / maxMonth) * 100}%` }} />
                <div className={cn("w-full bg-emerald-500", m.projected ? "" : "rounded-t")} style={{ height: `${(m.closed / maxMonth) * 100}%` }} />
              </div>
              <span className="text-[10px] text-gray-400">{MONTHS[m.month - 1]}</span>
            </div>
          ))}
        </div>
      </section>

      {/* Deals */}
      <section className="bg-white border border-gray-200 rounded-2xl p-4 sm:p-5">
        <h2 className="text-sm font-semibold text-gray-800">Los negocios que más pesan</h2>
        <p className="text-xs text-gray-500 mb-3">Ordenados por comisión esperada. Empuja estos primero.</p>
        {open.length === 0 ? (
          <p className="text-sm text-gray-500">Todavía no hay negocios con precio para {year}. Ponle precio a tus negocios en el Pipeline para que cuenten.</p>
        ) : (
          <ul className="divide-y divide-gray-100">
            {open.slice(0, 15).map(d => (
              <li key={d.key} className="py-2.5 flex items-center gap-3">
                <div className="min-w-0 flex-1">
                  <Link href={d.href} className="text-sm font-medium text-gray-900 hover:underline truncate block">{d.name || "Sin nombre"}</Link>
                  <p className="text-xs text-gray-500">{KIND_LABEL[d.kind]} · {d.stage} · {new Date(d.date).toLocaleDateString("es-US", { month: "short", year: "numeric", timeZone: "America/New_York" })}</p>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-sm font-semibold text-gray-900">{money(d.expected)}</p>
                  <p className="text-xs text-gray-400">{money(d.commission)} × {Math.round(d.probability * 100)}%</p>
                </div>
              </li>
            ))}
          </ul>
        )}
        {f.noPriceCount > 0 && (
          <p className="mt-3 text-xs text-amber-700 bg-amber-50 rounded-lg px-3 py-2">
            {f.noPriceCount} negocio{f.noPriceCount === 1 ? "" : "s"} en etapas avanzadas no tiene{f.noPriceCount === 1 ? "" : "n"} precio y no cuenta{f.noPriceCount === 1 ? "" : "n"} en la proyección. <Link href="/pipeline" className="underline font-medium">Ponles precio en el Pipeline</Link>.
          </p>
        )}
      </section>

      <p className="text-xs text-gray-400 flex gap-1.5"><Info className="w-3.5 h-3.5 shrink-0 mt-0.5" />
        La proyección es un estimado. Bajo contrato cuenta al 90%, listados al 50%, y el pipeline según la etapa (Oferta 50%, Showing 25%, Cita 15%, Pre-aprobado 15%, Hot 10%, Warm 5%), salvo que le pongas tu propia probabilidad al negocio.
      </p>
    </div>
  )
}
