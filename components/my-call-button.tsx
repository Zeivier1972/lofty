"use client"

import { useEffect, useRef, useState } from "react"
import { Phone, Monitor, X } from "lucide-react"
import { useRouter } from "next/navigation"
import { useToast } from "@/components/ui/use-toast"
import { cn } from "@/lib/utils"

type Outcome = "connected" | "voicemail" | "no_answer"

/**
 * Catherine's own call button. Calls go out from her cell phone (tel:), which
 * the CRM can't see — so after she taps it, the button asks how the call went
 * and saves it on the contact (timeline, call report, Hoy, pipeline). She can
 * also log a call she already made, or use the CRM Dialer instead.
 */
export default function MyCallButton({
  contactId, phone, name, className, iconOnly = true, compact = false, onLogged,
}: {
  contactId: string
  phone?: string | null
  name: string
  className?: string
  iconOnly?: boolean
  /** Small round gray icon (Mensajes header); the menu opens to the left. */
  compact?: boolean
  onLogged?: () => void
}) {
  const [open, setOpen] = useState(false)
  const [asking, setAsking] = useState(false)
  const [note, setNote] = useState("")
  const [saving, setSaving] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const { toast } = useToast()
  const router = useRouter()

  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false) }
    document.addEventListener("mousedown", close)
    document.addEventListener("keydown", esc)
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", esc) }
  }, [open])

  async function save(outcome: Outcome) {
    setSaving(true)
    try {
      const res = await fetch(`/api/contacts/${contactId}/log-call`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ outcome, note: note.trim() || undefined }),
      })
      if (!res.ok) throw new Error()
      toast({
        title: "Llamada guardada",
        description: outcome === "connected"
          ? `${name} no volverá a Hoy por 7 días, salvo que te escriba.`
          : `${name} volverá a Hoy en 3 días si no responde.`,
      })
      setOpen(false); setAsking(false); setNote("")
      onLogged ? onLogged() : router.refresh()
    } catch {
      toast({ title: "No se pudo guardar la llamada", description: "Intenta de nuevo", variant: "destructive" })
    } finally {
      setSaving(false)
    }
  }

  const disabled = !phone
  return (
    <div className={cn("relative", !compact && "flex-1")} ref={box}>
      <button
        type="button"
        onClick={() => !disabled && setOpen(o => !o)}
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
        title={disabled ? "Sin teléfono" : `Llamar a ${name}`}
        className={cn(
          compact
            ? "p-2 hover:bg-gray-100 rounded-full"
            : cn("w-full flex items-center justify-center gap-2 py-2.5 rounded-xl text-white text-sm font-medium transition-colors",
                disabled ? "bg-gray-200 cursor-not-allowed text-gray-400" : "bg-green-500 hover:bg-green-600"),
          className,
        )}
      >
        <Phone className={cn("w-4 h-4", compact && "text-gray-500")} />
        {!iconOnly && <span>Llamar</span>}
      </button>

      {open && (
        <div role="dialog" aria-label={`Llamar a ${name}`}
          className={cn("absolute z-30 mt-2 w-60", compact ? "right-0" : "left-0", "max-w-[calc(100vw-2rem)] bg-white border border-gray-200 rounded-xl shadow-lg p-3 space-y-2")}>
          <div className="flex items-center justify-between">
            <p className="text-sm font-semibold text-gray-900">Llamar a {name}</p>
            <button onClick={() => setOpen(false)} aria-label="Cerrar" className="text-gray-400 hover:text-gray-600"><X className="w-4 h-4" /></button>
          </div>
          {!asking ? (
            <>
              <a href={`tel:${phone}`} onClick={() => setAsking(true)}
                className="flex items-center justify-center gap-2 w-full py-2.5 rounded-lg bg-green-600 text-white text-sm font-medium hover:bg-green-700">
                <Phone className="w-4 h-4" /> Llamar desde mi celular
              </a>
              <a href={`/dialer?contactId=${contactId}`}
                className="flex items-center justify-center gap-2 w-full py-2.5 rounded-lg border border-gray-200 text-gray-700 text-sm hover:bg-gray-50">
                <Monitor className="w-4 h-4" /> Usar el Dialer del CRM
              </a>
              <button onClick={() => setAsking(true)}
                className="w-full text-xs text-gray-500 hover:text-gray-700 underline pt-1">
                Ya le llamé — registrar la llamada
              </button>
            </>
          ) : (
            <>
              <p className="text-xs text-gray-500">¿Cómo fue la llamada?</p>
              <textarea value={note} onChange={e => setNote(e.target.value)} rows={2}
                placeholder="Nota (opcional): qué hablaron, próximo paso…"
                aria-label="Nota de la llamada"
                className="w-full text-sm border border-gray-200 rounded-lg p-2 resize-none focus:outline-none focus:ring-2 focus:ring-green-200" />
              <div className="grid grid-cols-3 gap-2">
                <button disabled={saving} onClick={() => save("connected")} className="text-sm py-2 rounded-lg bg-green-600 text-white hover:bg-green-700 disabled:opacity-50">Contestó</button>
                <button disabled={saving} onClick={() => save("voicemail")} className="text-sm py-2 rounded-lg bg-amber-500 text-white hover:bg-amber-600 disabled:opacity-50">Buzón</button>
                <button disabled={saving} onClick={() => save("no_answer")} className="text-sm py-2 rounded-lg bg-gray-600 text-white hover:bg-gray-700 disabled:opacity-50">No contestó</button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  )
}
