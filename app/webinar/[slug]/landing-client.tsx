"use client"

import { useEffect, useState } from "react"

/** Live countdown to the start, in the green-chip style of the landing page. */
export function Countdown({ startsAt }: { startsAt: string }) {
  const target = new Date(startsAt).getTime()
  const [now, setNow] = useState<number | null>(null)
  useEffect(() => {
    setNow(Date.now())
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [])
  // Rendered only after mount, so the server and browser clocks never disagree.
  if (now === null) return <div className="h-9" aria-hidden />
  const left = Math.max(0, target - now)
  if (left === 0) return <p className="text-sm font-bold text-[#135E4B]">¡Ya empezó!</p>
  const s = Math.floor(left / 1000)
  const parts: [number, string][] = [[Math.floor(s / 86400), "d"], [Math.floor((s % 86400) / 3600), "h"], [Math.floor((s % 3600) / 60), "m"], [s % 60, "s"]]
  return (
    <p className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 font-bold text-slate-700" aria-live="off">
      <span className="mr-1">Empieza en</span>
      {parts.map(([n, u]) => (
        <span key={u} className="inline-flex items-baseline gap-0.5">
          <span className="rounded-md bg-[#135E4B] px-1.5 py-0.5 font-extrabold tabular-nums text-white">{String(n).padStart(2, "0")}</span>
          <span className="text-sm">{u}</span>
        </span>
      ))}
    </p>
  )
}

/** "Faltan N días" — computed in the browser so a cached page never lies. */
export function DaysLeft({ startsAt }: { startsAt: string }) {
  const [label, setLabel] = useState<string | null>(null)
  useEffect(() => {
    const ms = new Date(startsAt).getTime() - Date.now()
    if (ms <= 0) return setLabel("Hoy")
    const days = Math.floor(ms / 86400000)
    setLabel(days === 0 ? "Es hoy" : days === 1 ? "Falta 1 día" : `Faltan ${days} días`)
  }, [startsAt])
  return label ? <>{label} · </> : null
}

/** Bottom bar with the date and the CTA, always within thumb reach on a phone. */
export function StickyCta({ startsAt, when }: { startsAt: string; when: string }) {
  return (
    <div className="fixed inset-x-0 bottom-0 z-40 border-t border-black/5 bg-[#FAF7F0]/95 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2.5 backdrop-blur">
      <div className="mx-auto max-w-xl">
        <p className="mb-2 text-center text-[13px] font-bold text-black sm:text-sm">
          <DaysLeft startsAt={startsAt} />{when}
        </p>
        <a
          href="#registro"
          className="block rounded-xl bg-[#135E4B] py-3.5 text-center text-sm font-extrabold uppercase tracking-[0.14em] text-white shadow-lg shadow-[#135E4B]/25 hover:bg-[#0E4A3B]"
        >
          Quiero mi cupo gratis
        </a>
      </div>
    </div>
  )
}
