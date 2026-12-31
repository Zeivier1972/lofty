"use client"

import { useEffect, useState } from "react"
import { TrendingUp, Loader2, CheckCircle2, Mail, RefreshCw, Trash2, ArrowUp, ExternalLink, ShieldCheck } from "lucide-react"

type Deal = {
  key: string; address: string; city: string; subType: string; beds: number; baths: number | null; yearBuilt: number | null
  price: number; hoa: number; rent: number; rentComps: number; capRate: number; cashReturn: number; cashFlow: number; cashFlow35: number
  cashNeeded: number; photo?: string; sqft?: number | null
  rentSource?: "leased" | "asking"; rentLow?: number; rentHigh?: number
  rentCompList?: { address: string; rent: number; beds: number; baths: number | null; sqft: number | null; kind: string; date?: string }[]
}
type State = {
  weekKey: string; status: string; note: string | null; approvedAt: string | null; sentAt: string | null
  cashflow: Deal[]; balanced: Deal[]
  rank?: { cashflow?: string[]; balanced?: string[] }; removed?: { cashflow?: Deal[]; balanced?: Deal[] }
  project: { name: string; place: string; highlight: string; summary: string; img: string; href: string } | null
}
type Payload = { weekKey: string; state: State | null; subscribers: number; crmInvestors: number; sending?: boolean; previewEmail: string | null; log?: string[]; emailed?: number; skipped?: number; error?: string }

const usd = (n: number) => (n < 0 ? "−$" : "$") + Math.abs(Math.round(n)).toLocaleString("en-US")
const flowCls = (n: number) => (n >= 0 ? "text-emerald-700" : "text-red-600")

export default function ReviewClient() {
  const [data, setData] = useState<Payload | null>(null)
  const [note, setNote] = useState("")
  const [includeCrm, setIncludeCrm] = useState(true)
  const [busy, setBusy] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)

  const load = async () => {
    const r = await fetch("/api/investor-deal").then(r => r.json()).catch(() => null)
    if (r) { setData(r); setNote(r.state?.note || "") }
  }
  useEffect(() => { load() }, [])
  // While the emails go out in the background, refresh until it says SENT.
  useEffect(() => {
    if (data?.state?.status !== "APPROVED" && data?.state?.status !== "SENDING") return
    const t = setTimeout(load, 5000)
    return () => clearTimeout(t)
  }, [data])

  const act = async (action: string, extra: Record<string, any> = {}, done?: string) => {
    setBusy(action + (extra.key || extra.slot || "")); setErr(null); setMsg(null)
    const r: Payload | null = await fetch("/api/investor-deal", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, ...extra }),
    }).then(r => r.json()).catch(() => null)
    setBusy(null)
    if (!r || r.error) { setErr(r?.error || "No se pudo completar. Intenta de nuevo."); return }
    setData(r); setNote(r.state?.note || note)
    if (action === "approve") setMsg("Aprobada. Se está enviando ahora; en unos minutos verás aquí cuántos la recibieron y te llega un aviso en la campana.")
    else if (done) setMsg(done)
  }

  if (!data) return <div className="p-8 flex items-center gap-2 text-gray-500"><Loader2 className="w-4 h-4 animate-spin" /> Cargando…</div>
  const s = data.state
  const pending = s?.status === "PENDING"

  const slot = (key: "cashflow" | "balanced", title: string, sub: string) => {
    const list = s?.[key] || []
    const [pick, ...alts] = list
    const removed = s?.removed?.[key] || []
    const order = s?.rank?.[key] || []
    const pos = (k: string) => { const i = order.indexOf(k); return i < 0 ? 999 : i }
    const all = [...list, ...removed].sort((a, b) => pos(a.key) - pos(b.key))
    return (
      <section className="bg-white rounded-xl border border-gray-200 p-4">
        <h2 className="font-bold text-gray-900">{title}</h2>
        <p className="text-sm text-gray-500 mb-3">{sub}</p>
        {!pick ? (
          <div className="text-sm text-gray-500">
            <p>No hay casa para esta estrategia; esa sección no saldrá en el correo.</p>
            {pending && removed.length > 0 && (
              <ul className="mt-2 space-y-1">
                {removed.map(d => (
                  <li key={d.key} className="flex items-center gap-2">
                    <span className="flex-1 truncate">{d.city} · {usd(d.price)} · cap {d.capRate}%</span>
                    <button onClick={() => act("restore", { slot: key, key: d.key }, "Casa recuperada y elegida.")} disabled={!!busy} className="text-xs font-semibold text-emerald-700 hover:underline">Volver a usar</button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : (
          <>
            <div className="flex flex-col sm:flex-row gap-3">
              {pick.photo && <img src={pick.photo} alt={`${pick.subType || "Casa"} en ${pick.address}`} className="w-full sm:w-48 h-32 object-cover rounded-lg" />}
              <div className="text-sm flex-1 min-w-0">
                <p className="text-lg font-bold">{usd(pick.price)} <span className="text-sm font-normal text-gray-500">· {pick.city}</span></p>
                <p className="text-gray-700 truncate">{pick.address}</p>
                <p className="text-gray-500">{pick.subType} · {pick.beds} hab{pick.baths ? ` · ${pick.baths} baños` : ""}{pick.sqft ? ` · ${pick.sqft.toLocaleString("en-US")} sq ft` : ""}{pick.yearBuilt ? ` · ${pick.yearBuilt}` : ""}{pick.hoa ? ` · HOA ${usd(pick.hoa)}` : ""}</p>
                <p className="mt-1">Renta est. <b>{usd(pick.rent)}</b> ({pick.rentComps} {pick.rentSource === "leased" ? "rentas alquiladas" : pick.rentSource === "asking" ? "rentas pedidas, −5%" : "comps"}) · Cap rate <b>{pick.capRate}%</b> · Contado {pick.cashReturn}%</p>
                <p>Flujo 25%: <b className={flowCls(pick.cashFlow)}>{usd(pick.cashFlow)}/mes</b> · 35%: <b className={flowCls(pick.cashFlow35)}>{usd(pick.cashFlow35)}/mes</b></p>
                {pick.rentCompList?.length ? (
                  <details className="mt-1">
                    <summary className="cursor-pointer text-emerald-700 font-semibold">Ver comparables de renta</summary>
                    <p className="text-xs text-gray-500 mt-1">
                      {pick.rentSource === "leased" ? "Rentas que se alquilaron en los últimos 6 meses" : "Rentas que se piden hoy (la estimación les resta 5%)"}, mismo tipo de propiedad
                      {pick.sqft ? " y tamaño parecido" : ""}. Rango: {usd(pick.rentLow || 0)}–{usd(pick.rentHigh || 0)}.
                    </p>
                    <ul className="mt-1 text-xs space-y-0.5">
                      {pick.rentCompList.map((c, i) => (
                        <li key={i} className="flex gap-2">
                          <b className="w-14 shrink-0">{usd(c.rent)}</b>
                          <span className="truncate text-gray-600">{c.address} · {c.beds} hab{c.baths ? `/${c.baths} b` : ""}{c.sqft ? ` · ${c.sqft.toLocaleString("en-US")} sq ft` : ""}{c.date ? ` · ${c.date}` : ""}</span>
                        </li>
                      ))}
                    </ul>
                  </details>
                ) : (
                  <p className="text-xs text-gray-400 mt-1">Calculada con el método anterior. Pulsa «Recalcular casas» arriba para recalcular con comparables del mismo tipo y tamaño.</p>
                )}
              </div>
            </div>
            {pending && (
              <button onClick={() => act("drop", { slot: key }, "Casa quitada.")} disabled={!!busy}
                className="mt-3 inline-flex items-center gap-1 text-sm text-red-600 hover:underline disabled:opacity-50">
                <Trash2 className="w-4 h-4" /> Quitar esta casa{alts.length ? " (pasa a la siguiente; la puedes recuperar)" : " (la puedes recuperar)"}
              </button>
            )}
            {pending && (alts.length > 0 || removed.length > 0) && (
              <div className="mt-3 border-t pt-3">
                <p className="text-xs font-semibold text-gray-500 mb-2">Todas las opciones, en el orden que las sugerí. Puedes cambiar y volver a cualquiera.</p>
                <ul className="space-y-1">
                  {all.map((d, i) => {
                    const isPick = d.key === pick.key
                    const isRemoved = removed.some(r => r.key === d.key)
                    return (
                      <li key={d.key} className={`flex items-center gap-2 text-sm px-2 py-1.5 rounded ${isPick ? "bg-emerald-50 ring-1 ring-emerald-200" : ""}`}>
                        <span className="w-6 shrink-0 text-xs text-gray-400">#{i + 1}</span>
                        <span className={`flex-1 min-w-0 truncate ${isRemoved ? "text-gray-400 line-through" : ""}`}>
                          {d.city} · {usd(d.price)} · {d.beds} hab · cap {d.capRate}% · flujo <span className={isRemoved ? "" : flowCls(d.cashFlow)}>{usd(d.cashFlow)}</span>
                        </span>
                        {isPick ? (
                          <span className="shrink-0 text-xs font-semibold text-emerald-700">✓ En el correo</span>
                        ) : isRemoved ? (
                          <button onClick={() => act("restore", { slot: key, key: d.key }, "Casa recuperada y elegida.")} disabled={!!busy}
                            className="shrink-0 text-xs font-semibold text-emerald-700 hover:underline disabled:opacity-50">Volver a usar</button>
                        ) : (
                          <button onClick={() => act("swap", { slot: key, key: d.key }, "Casa cambiada.")} disabled={!!busy}
                            className="shrink-0 inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline disabled:opacity-50">
                            <ArrowUp className="w-3 h-3" /> Usar esta
                          </button>
                        )}
                      </li>
                    )
                  })}
                </ul>
              </div>
            )}
          </>
        )}
      </section>
    )
  }

  return (
    <div className="p-4 md:p-6 max-w-3xl mx-auto space-y-4">
      <div className="flex items-start gap-3">
        <TrendingUp className="w-7 h-7 text-emerald-700 mt-1" />
        <div>
          <h1 className="text-xl font-bold text-gray-900">Oferta de inversión de la semana</h1>
          <p className="text-sm text-gray-500">Semana del {data.weekKey}. Revisa las casas, escribe tu nota y aprueba. Nadie la recibe hasta que la apruebes.</p>
        </div>
      </div>

      {msg && <div className="p-3 rounded-lg bg-emerald-50 text-emerald-800 text-sm">{msg}</div>}
      {err && <div className="p-3 rounded-lg bg-red-50 text-red-700 text-sm">{err}</div>}

      {!s ? (
        <div className="bg-white rounded-xl border p-6 text-sm text-gray-600">
          Todavía no hay selección para esta semana. Se prepara sola los lunes por la mañana.
          <button onClick={() => act("rebuild", {}, "Selección lista.")} disabled={!!busy} className="ml-2 inline-flex items-center gap-1 px-3 py-1.5 bg-emerald-700 text-white rounded-lg disabled:opacity-50">
            {busy === "rebuild" ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />} Buscar casas ahora
          </button>
        </div>
      ) : (
        <>
          <div className={`p-3 rounded-lg text-sm ${pending ? "bg-amber-50 text-amber-900" : "bg-emerald-50 text-emerald-900"}`}>
            {pending ? <>⏳ Esperando tu aprobación.{" "}
              <button onClick={() => { if (confirm("¿Buscar casas de nuevo con los datos de hoy? Se reemplazan las opciones de esta semana.")) act("rebuild", {}, "Casas recalculadas con los comparables de hoy.") }} disabled={!!busy}
                className="ml-1 inline-flex items-center gap-1 font-semibold underline disabled:opacity-50">
                {busy === "rebuild" ? <Loader2 className="w-3 h-3 animate-spin" /> : <RefreshCw className="w-3 h-3" />} Recalcular casas
              </button></> : s.status === "SENT" ? `✅ Enviada el ${new Date(s.sentAt!).toLocaleString("es-US")}. Mira quién la recibió en el aviso de la campana.` : "📤 Enviando los correos…"}
          </div>

          <section className="bg-white rounded-xl border border-gray-200 p-4">
            <h2 className="font-bold text-gray-900">Tu nota de la semana <span className="font-normal text-gray-400 text-sm">(opcional, sale arriba del correo)</span></h2>
            <textarea value={note} onChange={e => setNote(e.target.value)} disabled={!pending} rows={3} maxLength={1000}
              placeholder="Ej.: Esta semana me gusta Florida City porque las rentas siguen subiendo y la casa es del 2008."
              className="mt-2 w-full border rounded-lg p-2 text-sm disabled:bg-gray-50" />
            {pending && <button onClick={() => act("note", { note }, "Nota guardada.")} disabled={!!busy} className="mt-1 text-sm text-emerald-700 hover:underline disabled:opacity-50">Guardar nota</button>}
          </section>

          {slot("cashflow", "💵 Flujo de caja", "Zonas de entrada baja (Homestead, Florida City, Deerfield, Pompano, Lake Worth Beach, West Palm). Debe dejar flujo positivo con préstamo.")}
          {slot("balanced", "⚖️ Equilibrio", "Zonas estables con casas más nuevas (Miramar, Pembroke Pines, Cutler Bay, Fort Lauderdale). Cap rate de 4.5% o más.")}

          <section className="bg-white rounded-xl border border-gray-200 p-4">
            <h2 className="font-bold text-gray-900">📈 Valorización — proyecto de la semana</h2>
            {s.project ? (
              <div className="flex gap-3 mt-2 text-sm">
                <img src={s.project.img} alt={s.project.name} className="w-32 h-24 object-cover rounded-lg" />
                <div><p className="font-semibold">{s.project.name} · {s.project.place}</p><p className="text-emerald-700">{s.project.highlight}</p><p className="text-gray-600">{s.project.summary}</p>
                  <a href={s.project.href} target="_blank" className="inline-flex items-center gap-1 text-emerald-700 hover:underline">Ver página <ExternalLink className="w-3 h-3" /></a></div>
              </div>
            ) : <p className="text-sm text-gray-500">Sin proyecto esta semana.</p>}
            <p className="text-xs text-gray-400 mt-2">Los proyectos rotan cada semana.</p>
          </section>

          <div className="p-3 rounded-lg bg-blue-50 text-blue-900 text-xs flex gap-2">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            Filtros aplicados: sin condos de antes del 2000, sin casas donde la HOA pase del 20% de la renta, mínimo 5 rentas comparables, seguro estimado por tipo y año.
          </div>

          {pending && (
            <section className="bg-white rounded-xl border border-gray-200 p-4 text-sm">
              <h2 className="font-bold text-gray-900">¿A quién se envía?</h2>
              <p className="mt-1 text-gray-700">✓ {data.subscribers} suscriptor{data.subscribers === 1 ? "" : "es"} de la página (siempre).</p>
              <label className="mt-2 flex items-start gap-2 cursor-pointer">
                <input type="checkbox" checked={includeCrm} onChange={e => setIncludeCrm(e.target.checked)} className="mt-0.5 h-4 w-4 accent-emerald-700" />
                <span>También a mis <b>{data.crmInvestors} inversionistas del CRM</b> <span className="text-gray-500">(contactos con etiqueta de inversionista o inversión, o con propósito de inversión, que tienen email y no se han dado de baja)</span></span>
              </label>
              <p className="mt-2 text-xs text-gray-500">Cada uno recibe las casas dentro de su presupuesto. Todos los correos llevan el enlace para darse de baja. Nunca se llama ni se envían textos.</p>
            </section>
          )}

          {pending && (
            <div className="flex flex-col sm:flex-row gap-2 sticky bottom-2">
              <button onClick={() => act("preview", {}, data.previewEmail ? `Vista previa enviada a ${data.previewEmail}.` : "No hay correo de realtor en la configuración de IA.")} disabled={!!busy}
                className="flex-1 inline-flex justify-center items-center gap-2 px-4 py-3 rounded-lg border bg-white font-semibold disabled:opacity-50">
                {busy === "preview" ? <Loader2 className="w-4 h-4 animate-spin" /> : <Mail className="w-4 h-4" />} Enviarme la vista previa
              </button>
              <button onClick={() => { const n = data.subscribers + (includeCrm ? data.crmInvestors : 0); if (confirm(`¿Aprobar y enviar a ${n} personas?`)) act("approve", { note, includeCrm }) }} disabled={!!busy || (!s.cashflow.length && !s.balanced.length && !s.project)}
                className="flex-1 inline-flex justify-center items-center gap-2 px-4 py-3 rounded-lg bg-emerald-700 text-white font-semibold disabled:opacity-50">
                {busy === "approve" ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />} Aprobar y enviar ({data.subscribers + (includeCrm ? data.crmInvestors : 0)})
              </button>
            </div>
          )}
          {pending && (
            <button onClick={() => act("rebuild", {}, "Selección actualizada con casas nuevas del MLS.")} disabled={!!busy} className="text-xs text-gray-500 hover:underline inline-flex items-center gap-1">
              <RefreshCw className="w-3 h-3" /> Volver a buscar casas en el MLS
            </button>
          )}
        </>
      )}
    </div>
  )
}
