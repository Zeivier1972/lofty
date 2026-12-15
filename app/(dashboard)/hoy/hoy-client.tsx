"use client"

import { useMemo, useState } from "react"
import Link from "next/link"
import { Phone, MessageSquare, Check, Sparkles, Flame, Reply, UserPlus, CalendarClock, ListChecks, BarChart3, FileSignature } from "lucide-react"
import { cn } from "@/lib/utils"
import { useToast } from "@/components/ui/use-toast"
import type { HoyItem, HoyKind } from "@/lib/hoy"

const SECTIONS: { kind: HoyKind; title: string; hint: string; icon: React.ElementType; tone: string }[] = [
  { kind: "deadline", title: "Fechas de contrato", hint: "Escrow, inspección, financiamiento y cierre que vencen pronto. Marca Listo cuando se cumpla.", icon: FileSignature, tone: "text-rose-700 bg-rose-50" },
  { kind: "new", title: "Leads nuevos sin llamar", hint: "Llama primero a los que llevan más tiempo esperando", icon: UserPlus, tone: "text-blue-700 bg-blue-50" },
  { kind: "replied", title: "Te respondieron", hint: "Escribieron y esperan una respuesta tuya", icon: Reply, tone: "text-green-700 bg-green-50" },
  { kind: "hot", title: "Leads calientes", hint: "Vieron propiedades, asistieron al webinar o tienen score alto", icon: Flame, tone: "text-red-700 bg-red-50" },
  { kind: "task", title: "Llamadas y tareas de hoy", hint: "Pendientes con fecha de hoy o atrasadas", icon: ListChecks, tone: "text-amber-700 bg-amber-50" },
  { kind: "appt", title: "Citas de hoy", hint: "", icon: CalendarClock, tone: "text-purple-700 bg-purple-50" },
]

function WhatsAppIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M17.47 14.38c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.17-.17.2-.35.22-.64.07-.3-.15-1.26-.46-2.4-1.48-.89-.79-1.49-1.77-1.66-2.07-.17-.3-.02-.46.13-.6.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.03-.52-.07-.15-.67-1.6-.92-2.2-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.79.37-.27.3-1.04 1.02-1.04 2.48 0 1.46 1.07 2.88 1.21 3.07.15.2 2.1 3.2 5.08 4.49.71.31 1.26.49 1.69.62.71.23 1.36.2 1.87.12.57-.08 1.76-.72 2-1.41.25-.7.25-1.29.17-1.41-.07-.13-.27-.2-.57-.35M12.05 21.5h-.01a9.4 9.4 0 0 1-4.8-1.31l-.34-.2-3.57.93.95-3.48-.22-.36a9.4 9.4 0 0 1-1.44-5.02c0-5.2 4.23-9.43 9.44-9.43a9.38 9.38 0 0 1 9.43 9.44c0 5.2-4.24 9.43-9.44 9.43M20.08 3.9A11.3 11.3 0 0 0 12.05.58C5.79.58.7 5.67.7 11.93c0 2 .52 3.95 1.52 5.67L.6 23.5l6.03-1.58a11.3 11.3 0 0 0 5.42 1.38h.01c6.25 0 11.35-5.09 11.35-11.35 0-3.03-1.18-5.88-3.33-8.03"/>
    </svg>
  )
}

export default function HoyClient({ items: initial, failed }: { items: HoyItem[]; failed: boolean }) {
  const [items, setItems] = useState(initial)
  const [askOutcome, setAskOutcome] = useState<string | null>(null)
  const { toast } = useToast()

  const groups = useMemo(() => SECTIONS.map(s => ({ ...s, rows: items.filter(i => i.kind === s.kind) })), [items])
  const callableIds = Array.from(new Set(items.filter(i => i.phone && i.contactId && i.kind !== "appt" && i.kind !== "deadline").map(i => i.contactId!)))

  const today = new Date().toLocaleDateString("es-US", { weekday: "long", day: "numeric", month: "long", timeZone: "America/New_York" })
  const hour = Number(new Date().toLocaleString("en-US", { hour: "numeric", hour12: false, timeZone: "America/New_York" }))
  const greeting = hour < 12 ? "Buenos días" : hour < 19 ? "Buenas tardes" : "Buenas noches"

  async function done(item: HoyItem, outcome?: "connected" | "voicemail" | "no_answer") {
    setAskOutcome(null)
    setItems(prev => prev.filter(i => i.key !== item.key))
    try {
      const res = await fetch("/api/hoy/done", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contactId: item.milestoneId ? undefined : item.contactId, taskId: item.taskId, appointmentId: item.appointmentId, milestoneId: item.milestoneId, outcome }),
      })
      if (!res.ok) throw new Error()
    } catch {
      setItems(prev => [...prev, item])
      toast({ title: "No se pudo guardar", description: "Intenta de nuevo", variant: "destructive" })
    }
  }

  // Calls can carry an outcome (runs the same follow-up as a logged call);
  // the other kinds are simply marked done.
  const wantsOutcome = (i: HoyItem) => !!i.contactId && (i.kind === "new" || i.kind === "hot" || (i.kind === "task" && /llamada/i.test(i.reason)))

  return (
    <div className="max-w-3xl mx-auto px-4 py-5 md:py-8">
      <div className="mb-5">
        <h1 className="text-2xl font-bold text-gray-900">{greeting}, Catherine</h1>
        <p className="text-sm text-gray-500 capitalize">{today}</p>
      </div>

      <div className="flex items-center gap-2 flex-wrap mb-6">
        <div className="flex-1 min-w-[200px] text-sm text-gray-700">
          {items.length === 0
            ? "No hay nadie pendiente ahora mismo."
            : <><span className="font-bold text-gray-900">{items.length}</span> pendientes para hoy, en el orden en que conviene atenderlos.</>}
        </div>
        {callableIds.length > 0 && (
          <Link
            href={`/dialer?queue=${callableIds.join(",")}`}
            className="flex items-center gap-1.5 text-sm font-semibold bg-green-600 text-white px-4 py-2 rounded-xl hover:bg-green-700"
          >
            <Phone className="w-4 h-4" /> Llamar a todos ({callableIds.length})
          </Link>
        )}
        <Link href="/dashboard" className="flex items-center gap-1.5 text-sm text-gray-600 border border-gray-200 px-3 py-2 rounded-xl hover:bg-gray-50">
          <BarChart3 className="w-4 h-4" /> Gráficas
        </Link>
      </div>

      {failed && (
        <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">No se pudo cargar la lista. Recarga la página.</div>
      )}

      <div className="space-y-6">
        {groups.filter(g => g.rows.length > 0).map(g => (
          <section key={g.kind} aria-labelledby={`hoy-${g.kind}`}>
            <div className="flex items-center gap-2 mb-2">
              <span className={cn("p-1.5 rounded-lg", g.tone)}><g.icon className="w-4 h-4" /></span>
              <h2 id={`hoy-${g.kind}`} className="font-semibold text-gray-900">{g.title}</h2>
              <span className="text-xs text-gray-500 bg-gray-100 px-2 py-0.5 rounded-full">{g.rows.length}</span>
            </div>
            {g.hint && <p className="text-xs text-gray-500 mb-2 ml-9">{g.hint}</p>}
            <ul className="space-y-2">
              {g.rows.map(item => {
                const textHref = item.contactId ? `/inbox?contact=${item.contactId}&via=sms` : null
                const waHref = item.contactId ? `/inbox?contact=${item.contactId}&via=whatsapp` : null
                return (
                  <li key={item.key} className="bg-white border border-gray-200 rounded-2xl p-3 md:p-4 shadow-sm">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        {item.transactionId ? (
                          <Link href={`/transactions/${item.transactionId}`} className="font-semibold text-gray-900 hover:underline">{item.name}</Link>
                        ) : item.contactId ? (
                          <Link href={`/contacts/${item.contactId}`} className="font-semibold text-gray-900 hover:underline">{item.name}</Link>
                        ) : (
                          <span className="font-semibold text-gray-900">{item.name}</span>
                        )}
                        <p className="text-sm text-gray-600 mt-0.5 flex gap-1.5">
                          <Sparkles className="w-3.5 h-3.5 text-lofty-500 flex-shrink-0 mt-0.5" aria-label="Sofía" />
                          <span>{item.reason}</span>
                        </p>
                      </div>
                    </div>

                    {askOutcome === item.key ? (
                      <div className="mt-3 flex flex-wrap gap-2 items-center">
                        <span className="text-xs text-gray-500 w-full sm:w-auto">¿Cómo fue la llamada?</span>
                        <button onClick={() => done(item, "connected")} className="text-sm px-3 py-2 rounded-xl bg-green-600 text-white hover:bg-green-700">Contestó</button>
                        <button onClick={() => done(item, "voicemail")} className="text-sm px-3 py-2 rounded-xl bg-amber-500 text-white hover:bg-amber-600">Buzón</button>
                        <button onClick={() => done(item, "no_answer")} className="text-sm px-3 py-2 rounded-xl bg-gray-600 text-white hover:bg-gray-700">No contestó</button>
                        <button onClick={() => done(item)} className="text-sm px-3 py-2 rounded-xl border border-gray-200 text-gray-600 hover:bg-gray-50">Solo marcar hecho</button>
                        <button onClick={() => setAskOutcome(null)} className="text-sm px-2 py-2 text-gray-400 hover:text-gray-600">Cancelar</button>
                      </div>
                    ) : (
                      <div className="mt-3 grid grid-cols-4 gap-2">
                        <a
                          href={item.phone ? `tel:${item.phone}` : undefined}
                          onClick={() => { if (item.phone && wantsOutcome(item)) setAskOutcome(item.key) }}
                          aria-disabled={!item.phone}
                          className={cn("flex items-center justify-center gap-1.5 text-sm font-medium py-2.5 rounded-xl",
                            item.phone ? "bg-green-600 text-white hover:bg-green-700" : "bg-gray-100 text-gray-400 pointer-events-none")}
                        >
                          <Phone className="w-4 h-4" /> <span className="hidden sm:inline">Llamar</span>
                        </a>
                        <Link
                          href={textHref && item.phone && !item.doNotText ? textHref : "#"}
                          aria-disabled={!textHref || !item.phone || item.doNotText}
                          title={item.doNotText ? "Pidió no recibir mensajes" : "Enviar SMS"}
                          className={cn("flex items-center justify-center gap-1.5 text-sm font-medium py-2.5 rounded-xl",
                            textHref && item.phone && !item.doNotText ? "bg-blue-500 text-white hover:bg-blue-600" : "bg-gray-100 text-gray-400 pointer-events-none")}
                        >
                          <MessageSquare className="w-4 h-4" /> <span className="hidden sm:inline">Texto</span>
                        </Link>
                        <Link
                          href={waHref && item.phone ? waHref : "#"}
                          aria-disabled={!waHref || !item.phone}
                          className={cn("flex items-center justify-center gap-1.5 text-sm font-medium py-2.5 rounded-xl",
                            waHref && item.phone ? "bg-emerald-500 text-white hover:bg-emerald-600" : "bg-gray-100 text-gray-400 pointer-events-none")}
                        >
                          <WhatsAppIcon className="w-4 h-4" /> <span className="hidden sm:inline">WhatsApp</span>
                        </Link>
                        <button
                          onClick={() => (wantsOutcome(item) ? setAskOutcome(item.key) : done(item))}
                          className="flex items-center justify-center gap-1.5 text-sm font-medium py-2.5 rounded-xl border border-gray-300 text-gray-700 hover:bg-gray-50"
                        >
                          <Check className="w-4 h-4" /> <span className="hidden sm:inline">Listo</span>
                        </button>
                      </div>
                    )}
                  </li>
                )
              })}
            </ul>
          </section>
        ))}
      </div>

      {items.length === 0 && !failed && (
        <div className="text-center py-16 text-gray-400">
          <Check className="w-12 h-12 mx-auto mb-3 text-green-400" />
          <p className="font-medium text-gray-600">¡Todo al día!</p>
          <p className="text-sm">Sofía te avisará cuando alguien nuevo necesite una llamada.</p>
        </div>
      )}
    </div>
  )
}
