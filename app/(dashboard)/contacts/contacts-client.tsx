"use client"

import { useState, useEffect, useRef } from "react"
import { useRouter } from "next/navigation"
import Link from "next/link"
import {
  Handshake,
  Users, Plus, Search, Download, Upload,
  Phone, Mail, ChevronLeft, ChevronRight, ChevronUp, ChevronDown, MoreVertical,
  Trash2, Edit, Eye, MessageSquare, X, Send, CheckSquare,
  FileText, AlertCircle, CheckCircle2, Zap, Settings2, MoveRight, Loader2,
  PhoneCall, PhoneOff, SkipForward, CheckCircle, Clock, Tag, Voicemail, Home,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem,
  DropdownMenuTrigger, DropdownMenuSeparator, DropdownMenuCheckboxItem,
} from "@/components/ui/dropdown-menu"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { cn, formatPhone, getInitials, normalizePhone, type PhoneHint } from "@/lib/utils"
import { useToast } from "@/components/ui/use-toast"
import HelpPanel from "@/components/help-panel"

const STATUSES = [
  { value: "LEAD", label: "Lead" },
  { value: "PROSPECT", label: "Prospect" },
  { value: "ACTIVE_CLIENT", label: "Active Client" },
  { value: "PAST_CLIENT", label: "Past Client" },
  { value: "SPHERE_OF_INFLUENCE", label: "Sphere" },
]

const SOURCES = [
  "WEBSITE", "REFERRAL", "ZILLOW", "REALTOR", "FACEBOOK",
  "INSTAGRAM", "GOOGLE", "OPEN_HOUSE", "COLD_CALL", "OTHER",
]

interface Stage {
  id: string
  name: string
  color: string
  order: number
}

interface ContactsClientProps {
  contacts: any[]
  total: number
  page: number
  pageSize: number
  tags: any[]
  filters: { status?: string; statusNot?: string; search?: string; source?: string; tags?: string; tagMode?: string; smartPlanId?: string; smartPlanEnrolled?: string; ids?: string; idsLabel?: string }
  activeTab: string
  stageCounts: Record<string, number>
  stages: Stage[]
  pipelineId: string
}

function PipelineSettingsModal({
  stages: initialStages,
  pipelineId,
  onClose,
  onSaved,
}: {
  stages: Stage[]
  pipelineId: string
  onClose: () => void
  onSaved: (stages: Stage[]) => void
}) {
  const [stages, setStages] = useState<Stage[]>(initialStages)
  const [newName, setNewName] = useState("")
  const [saving, setSaving] = useState(false)
  const { toast } = useToast()

  async function addStage() {
    if (!newName.trim()) return
    try {
      const res = await fetch("/api/pipeline/stages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pipelineId, name: newName.trim(), color: "#3B82F6" }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      setStages(s => [...s, data])
      setNewName("")
    } catch (e: any) {
      toast({ title: e.message || "Failed to add stage", variant: "destructive" })
    }
  }

  async function deleteStage(id: string) {
    try {
      const res = await fetch(`/api/pipeline/stages/${id}`, { method: "DELETE" })
      if (!res.ok) throw new Error("Failed to delete")
      setStages(s => s.filter(x => x.id !== id))
    } catch (e: any) {
      toast({ title: e.message || "Failed to delete stage", variant: "destructive" })
    }
  }

  // Move a stage up/down; persists the full order (order = array index)
  async function moveStage(id: string, dir: -1 | 1) {
    const idx = stages.findIndex(s => s.id === id)
    const j = idx + dir
    if (idx < 0 || j < 0 || j >= stages.length) return
    const next = [...stages]
    ;[next[idx], next[j]] = [next[j], next[idx]]
    setStages(next)
    try {
      const res = await fetch("/api/pipeline/stages", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pipelineId, stageIds: next.map(s => s.id) }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error)
    } catch (e: any) {
      toast({ title: e.message || "Failed to reorder stages", variant: "destructive" })
    }
  }

  function handleSave() {
    onSaved(stages)
    onClose()
  }

  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md">
        <div className="flex items-center justify-between p-5 border-b">
          <h2 className="font-bold text-gray-900 uppercase tracking-wide text-sm">Pipeline Settings</h2>
          <button onClick={onClose} className="p-1.5 hover:bg-gray-100 rounded-lg">
            <X className="w-4 h-4 text-gray-500" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Add new stage */}
          <div className="flex gap-2">
            <input
              value={newName}
              onChange={e => setNewName(e.target.value)}
              onKeyDown={e => e.key === "Enter" && addStage()}
              placeholder="Add new pipeline stage"
              className="flex-1 border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-lofty-500 outline-none"
            />
            <Button onClick={addStage} disabled={!newName.trim()} size="sm" className="bg-lofty-100 text-lofty-700 hover:bg-lofty-200 border-0 font-semibold">
              OK
            </Button>
          </div>

          {/* Stage list */}
          <div className="max-h-72 overflow-y-auto space-y-1.5 pr-1">
            {stages.length === 0 && (
              <p className="text-sm text-gray-400 text-center py-4">No stages yet. Add one above.</p>
            )}
            {stages.map((stage, i) => (
              <div key={stage.id} className="flex items-center gap-2 border border-gray-200 rounded-lg px-3 py-2.5 bg-white hover:bg-gray-50">
                <div className="flex flex-col">
                  <button
                    onClick={() => moveStage(stage.id, -1)}
                    disabled={i === 0}
                    title="Move up"
                    className="p-0.5 rounded text-gray-400 hover:text-lofty-600 hover:bg-lofty-50 disabled:opacity-25 disabled:hover:bg-transparent"
                  >
                    <ChevronUp className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => moveStage(stage.id, 1)}
                    disabled={i === stages.length - 1}
                    title="Move down"
                    className="p-0.5 rounded text-gray-400 hover:text-lofty-600 hover:bg-lofty-50 disabled:opacity-25 disabled:hover:bg-transparent"
                  >
                    <ChevronDown className="w-4 h-4" />
                  </button>
                </div>
                <span className="flex-1 text-sm font-medium text-gray-800">{stage.name}</span>
                <button onClick={() => deleteStage(stage.id)} className="p-1 hover:bg-red-50 rounded text-gray-400 hover:text-red-500 transition-colors">
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        </div>

        <div className="flex gap-3 p-5 border-t bg-gray-50 rounded-b-2xl">
          <Button onClick={handleSave} className="flex-1 bg-lofty-600 hover:bg-lofty-700">Save</Button>
          <Button onClick={onClose} variant="outline" className="flex-1">Cancel</Button>
        </div>
      </div>
    </div>
  )
}

function ImportModal({ onClose, onImported }: { onClose: () => void; onImported: () => void }) {
  const [csv, setCsv] = useState("")
  const [importing, setImporting] = useState(false)
  const [result, setResult] = useState<{ imported: number; updated?: number; stagePlaced?: number; stageMoved?: number; referred?: number; emailsSent?: number; skipped: number; errors: string[]; total: number; dryRunMode?: boolean; found?: number; missing?: number; wouldFixEmail?: number; missingSamples?: string[] } | null>(null)
  const [progress, setProgress] = useState<{ done: number; total: number; imported: number } | null>(null)
  const [preview, setPreview] = useState<{ headers: string[]; rows: string[][] } | null>(null)
  const [partners, setPartners] = useState<{ id: string; name: string }[]>([])
  const [assignToPartnerId, setAssignToPartnerId] = useState("")
  const { toast } = useToast()

  // Load referral partners so imported leads can be assigned to one (e.g. Bryan).
  useEffect(() => {
    fetch("/api/referral-partners")
      .then(r => r.ok ? r.json() : [])
      .then((data) => Array.isArray(data) && setPartners(data.map((p: any) => ({ id: p.id, name: p.name }))))
      .catch(() => {})
  }, [])

  function parsePreview(raw: string) {
    const lines = raw.trim().split(/\r?\n/).filter(l => l.trim()).slice(0, 6)
    if (lines.length < 2) return null
    const parseRow = (row: string): string[] => {
      const result: string[] = []
      let cur = "", inQ = false
      for (const ch of row) {
        if (ch === '"') { inQ = !inQ }
        else if (ch === ',' && !inQ) { result.push(cur.trim()); cur = "" }
        else { cur += ch }
      }
      result.push(cur.trim())
      return result
    }
    const headers = parseRow(lines[0])
    const rows = lines.slice(1).map(parseRow)
    return { headers, rows }
  }

  function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = ev => {
      const text = ev.target?.result as string
      setCsv(text)
      setPreview(parsePreview(text))
    }
    reader.readAsText(file)
  }

  function handlePaste(text: string) {
    setCsv(text)
    setPreview(parsePreview(text))
  }

  async function handleImport(dryRun = false) {
    if (!csv.trim()) return
    setImporting(true)
    setProgress(null)

    const lines = csv.trim().split(/\r?\n/).filter((l: string) => l.trim())
    const header = lines[0]
    const dataRows = lines.slice(1)
    const CHUNK = 500
    const chunks: string[] = []
    for (let i = 0; i < dataRows.length; i += CHUNK) {
      chunks.push([header, ...dataRows.slice(i, i + CHUNK)].join("\n"))
    }

    const totals = {
      imported: 0, updated: 0, stagePlaced: 0, stageMoved: 0, referred: 0, skipped: 0, emailsSent: 0,
      errors: [] as string[], total: dataRows.length,
      dryRunMode: dryRun, found: 0, missing: 0, wouldFixEmail: 0, missingSamples: [] as string[],
    }

    async function sendChunk(chunkCsv: string, attempt = 1): Promise<any> {
      const res = await fetch("/api/contacts/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ csv: chunkCsv, dryRun, assignToPartnerId: assignToPartnerId || undefined }),
      })
      const data = await res.json()
      if (!res.ok) {
        if (attempt < 3) {
          await new Promise(r => setTimeout(r, 2000 * attempt))
          return sendChunk(chunkCsv, attempt + 1)
        }
        throw new Error(data.error || `HTTP ${res.status}`)
      }
      return data
    }

    try {
      for (let i = 0; i < chunks.length; i++) {
        const rowsDone = i * CHUNK
        setProgress({ done: rowsDone, total: dataRows.length, imported: totals.imported })
        const data = await sendChunk(chunks[i])
        totals.imported   += data.imported   || 0
        totals.stagePlaced += data.stagePlaced || 0
        totals.stageMoved  += data.stageMoved  || 0
        totals.referred   += data.referred   || 0
        totals.updated    += data.updated    || 0
        totals.skipped    += data.skipped    || 0
        totals.emailsSent += data.emailsSent || 0
        totals.found      += data.found      || 0
        totals.missing    += data.missing    || 0
        totals.wouldFixEmail += data.wouldFixEmail || 0
        totals.missingSamples.push(...(data.missingSamples || []).slice(0, 25 - totals.missingSamples.length))
        totals.errors.push(...(data.errors || []))
      }
      setProgress(null)
      setResult(totals)
      if (!dryRun && totals.imported > 0) onImported()
    } catch (e: any) {
      setProgress(null)
      toast({ title: e.message || "Import failed", variant: "destructive" })
    } finally {
      setImporting(false)
    }
  }

  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between p-5 border-b">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 bg-lofty-100 rounded-lg flex items-center justify-center">
              <Upload className="w-4 h-4 text-lofty-600" />
            </div>
            <div>
              <h2 className="font-bold text-gray-900">Importar Leads (CSV)</h2>
              <p className="text-xs text-gray-500">Compatible con exportaciones de Casai · Lead Type: Buyer, Seller, Rental</p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 hover:bg-gray-100 rounded-lg">
            <X className="w-4 h-4 text-gray-500" />
          </button>
        </div>

        {result?.dryRunMode ? (
          <div className="p-6 space-y-4">
            <div className={`flex items-start gap-3 p-4 rounded-xl border ${(result.missing ?? 0) === 0 ? "bg-green-50 border-green-200" : "bg-amber-50 border-amber-200"}`}>
              <CheckCircle2 className={`w-6 h-6 flex-shrink-0 ${(result.missing ?? 0) === 0 ? "text-green-600" : "text-amber-600"}`} />
              <div>
                <p className={`font-semibold ${(result.missing ?? 0) === 0 ? "text-green-800" : "text-amber-800"}`}>
                  Verificación completa — {(result.missing ?? 0) === 0 ? "todos los leads están en el CRM ✓" : `faltan ${result.missing} leads`}
                </p>
                <p className="text-sm text-gray-600 mt-1">
                  ✓ {result.found} de {(result.found ?? 0) + (result.missing ?? 0)} leads encontrados en el CRM (por email o teléfono)
                </p>
                {(result.skipped ?? 0) > 0 && (
                  <p className="text-sm text-gray-500">↷ {result.skipped} filas sin email ni teléfono (no importables)</p>
                )}
                {(result.wouldFixEmail ?? 0) > 0 && (
                  <p className="text-sm text-amber-700">✉️ {result.wouldFixEmail} contactos existen sin email — reimporta el archivo para completarlos</p>
                )}
              </div>
            </div>
            {(result.missingSamples?.length ?? 0) > 0 && (
              <div className="p-3 bg-gray-50 border border-gray-200 rounded-lg max-h-48 overflow-y-auto">
                <p className="text-xs font-medium text-gray-600 mb-1">Leads del archivo que NO están en el CRM ({result.missing}) — reimporta para agregarlos:</p>
                {result.missingSamples!.map((m, i) => <p key={i} className="text-xs text-gray-500">• {m}</p>)}
                {(result.missing ?? 0) > result.missingSamples!.length && (
                  <p className="text-xs text-gray-400 mt-1">...y {(result.missing ?? 0) - result.missingSamples!.length} más</p>
                )}
              </div>
            )}
            <div className="flex gap-3">
              <Button onClick={() => { setResult(null); handleImport(false) }} className="flex-1 bg-lofty-600 hover:bg-lofty-700">
                Importar ahora (corrige todo)
              </Button>
              <Button onClick={onClose} variant="outline">Cerrar</Button>
            </div>
          </div>
        ) : result ? (
          <div className="p-6 space-y-4">
            <div className="flex items-center gap-3 p-4 bg-green-50 border border-green-200 rounded-xl">
              <CheckCircle2 className="w-6 h-6 text-green-600 flex-shrink-0" />
              <div>
                <p className="font-semibold text-green-800">Importación completa</p>
                <p className="text-sm text-green-700">{result.imported} nuevos · {result.updated ?? 0} actualizados · {result.skipped} omitidos · {result.total} total</p>
                {((result.stagePlaced ?? 0) > 0 || (result.stageMoved ?? 0) > 0) && (
                  <p className="text-sm text-green-700">📊 Pipeline: {result.stagePlaced ?? 0} agregados a su etapa · {result.stageMoved ?? 0} movidos a la etapa correcta</p>
                )}
                {(result.referred ?? 0) > 0 && (
                  <p className="text-sm text-green-700">🤝 {result.referred} leads asignados al socio</p>
                )}
                {result.emailsSent != null && result.emailsSent > 0 && (
                  <p className="text-sm text-green-700">📧 {result.emailsSent} correos de bienvenida enviados</p>
                )}
              </div>
            </div>
            {result.errors.length > 0 && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-lg">
                <p className="text-xs font-medium text-red-700 mb-1">Errores ({result.errors.length}):</p>
                {result.errors.map((e, i) => <p key={i} className="text-xs text-red-600">{e}</p>)}
              </div>
            )}
            <Button onClick={onClose} className="w-full bg-lofty-600 hover:bg-lofty-700">Listo</Button>
          </div>
        ) : progress ? (
          <div className="p-8 text-center space-y-5">
            <Loader2 className="w-10 h-10 text-lofty-600 animate-spin mx-auto" />
            <div>
              <p className="font-semibold text-gray-900 mb-1">Importando contactos...</p>
              <p className="text-sm text-gray-500">
                {progress.done.toLocaleString()} / {progress.total.toLocaleString()} filas · {progress.imported.toLocaleString()} importados
              </p>
              <p className="text-xs text-gray-400 mt-1">No cierres esta pantalla</p>
            </div>
            <div className="w-full bg-gray-100 rounded-full h-2.5">
              <div
                className="bg-lofty-600 h-2.5 rounded-full transition-all duration-500"
                style={{ width: `${Math.round((progress.done / Math.max(progress.total, 1)) * 100)}%` }}
              />
            </div>
            <p className="text-xs text-gray-400">{Math.round((progress.done / Math.max(progress.total, 1)) * 100)}%</p>
          </div>
        ) : (
          <div className="p-5 space-y-4">
            {/* Assign imported leads to a referral partner (optional) */}
            {partners.length > 0 && (
              <div className="bg-amber-50 border border-amber-100 rounded-xl p-3">
                <label className="text-xs font-semibold text-amber-800 block mb-1.5">Asignar estos leads a un socio (opcional)</label>
                <select
                  value={assignToPartnerId}
                  onChange={e => setAssignToPartnerId(e.target.value)}
                  className="w-full border border-amber-200 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-amber-300"
                >
                  <option value="">— No asignar (solo importar) —</option>
                  {partners.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
                <p className="text-[11px] text-amber-700 mt-1">Cada lead importado se asignará a este socio (aparece en su portal). No duplica si ya está asignado.</p>
              </div>
            )}

            {/* Upload zone */}
            <div className="border-2 border-dashed border-gray-200 rounded-xl p-5 text-center hover:border-lofty-400 transition-colors">
              <FileText className="w-8 h-8 text-gray-300 mx-auto mb-2" />
              <p className="text-sm font-medium text-gray-700 mb-1">Arrastra tu CSV aquí o haz clic para seleccionar</p>
              <p className="text-xs text-gray-400 mb-3">Formatos soportados: exportación Casai · CSV simple</p>
              <label className="cursor-pointer">
                <span className="bg-lofty-600 text-white text-sm px-4 py-2 rounded-lg hover:bg-lofty-700 transition-colors">Seleccionar archivo</span>
                <input type="file" accept=".csv,.txt" onChange={handleFile} className="hidden" />
              </label>
            </div>

            {/* Supported columns info */}
            <div className="bg-blue-50 border border-blue-100 rounded-xl p-3">
              <p className="text-xs font-semibold text-blue-700 mb-1.5">Columnas reconocidas del export de Lofty:</p>
              <div className="flex flex-wrap gap-1">
                {["First Name","Last Name","Email","Phone","Lead Type","Mailing Street Addr.","Mailing City","Mailing State","Mailing Zip Code","Source","Tag","Group1","Group2","Pipeline","Birthday","Max Price","Min Price","Min Bedroom","Property Type","Inquired City","Unsubscribed","Phone DNC status","Number Consent","Buyer Timeframe","Pre-Qualified","Family Member First Name"].map(col => (
                  <span key={col} className="text-[10px] px-1.5 py-0.5 bg-white border border-blue-200 rounded text-blue-600">{col}</span>
                ))}
              </div>
            </div>

            {/* Preview table */}
            {preview && (
              <div>
                <p className="text-xs font-medium text-gray-600 mb-1.5">Vista previa — primeras {preview.rows.length} filas:</p>
                <div className="overflow-x-auto border border-gray-200 rounded-xl">
                  <table className="text-xs w-full">
                    <thead className="bg-gray-50 border-b border-gray-200">
                      <tr>
                        {preview.headers.slice(0, 8).map((h, i) => (
                          <th key={i} className="px-2 py-1.5 text-left text-gray-500 font-medium whitespace-nowrap">{h}</th>
                        ))}
                        {preview.headers.length > 8 && <th className="px-2 py-1.5 text-gray-400">+{preview.headers.length - 8} más</th>}
                      </tr>
                    </thead>
                    <tbody>
                      {preview.rows.map((row, ri) => (
                        <tr key={ri} className="border-b border-gray-100 last:border-0">
                          {row.slice(0, 8).map((cell, ci) => (
                            <td key={ci} className="px-2 py-1 text-gray-700 max-w-[120px] truncate">{cell}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="text-xs text-gray-400 mt-1">{csv.trim().split(/\r?\n/).length - 1} filas en total (sin encabezado)</p>
              </div>
            )}

            {/* Paste fallback */}
            {!preview && (
              <div>
                <label className="text-sm font-medium text-gray-700 block mb-1.5">O pega el CSV directamente</label>
                <textarea
                  value={csv}
                  onChange={e => handlePaste(e.target.value)}
                  rows={6}
                  placeholder="First Name,Last Name,Email,Phone,Lead Type..."
                  className="w-full border border-gray-300 rounded-xl px-4 py-3 text-xs font-mono focus:ring-2 focus:ring-lofty-500 outline-none resize-none"
                />
              </div>
            )}

            {csv && preview && (
              <button onClick={() => { setCsv(""); setPreview(null) }} className="text-xs text-gray-400 hover:text-red-500 transition-colors">
                × Borrar y elegir otro archivo
              </button>
            )}

            <div className="flex gap-3">
              <Button onClick={() => handleImport(false)} disabled={importing || !csv.trim()} className="flex-1 bg-lofty-600 hover:bg-lofty-700 gap-2">
                {importing ? <><Loader2 className="w-4 h-4 animate-spin" /> Procesando...</> : `Importar${preview ? ` ${csv.trim().split(/\r?\n/).length - 1} leads` : ""}`}
              </Button>
              <Button onClick={() => handleImport(true)} disabled={importing || !csv.trim()} variant="outline" className="gap-1.5"
                title="Compara el archivo con el CRM sin cambiar nada — reporta quién falta y quién no tiene email">
                🔍 Verificar (sin cambios)
              </Button>
              <Button onClick={onClose} variant="outline">Cancelar</Button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

function BulkSMSModal({ contactIds, onClose }: { contactIds: string[]; onClose: () => void }) {
  const [message, setMessage] = useState("")
  const [sending, setSending] = useState(false)
  const { toast } = useToast()

  async function send() {
    if (!message.trim()) return
    setSending(true)
    try {
      const res = await fetch("/api/bulk/sms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contactIds, message }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      toast({ title: `Text sent to ${data.sent} contact${data.sent !== 1 ? "s" : ""}` })
      onClose()
    } catch (e: any) {
      toast({ title: e.message || "Failed to send", variant: "destructive" })
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md">
        <div className="flex items-center justify-between p-5 border-b">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 bg-green-100 rounded-lg flex items-center justify-center">
              <MessageSquare className="w-4 h-4 text-green-600" />
            </div>
            <div>
              <h2 className="font-bold text-gray-900">Bulk Text Message</h2>
              <p className="text-xs text-gray-500">{contactIds.length} recipients</p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 hover:bg-gray-100 rounded-lg">
            <X className="w-4 h-4 text-gray-500" />
          </button>
        </div>
        <div className="p-5 space-y-4">
          <div>
            <label className="text-sm font-medium text-gray-700 mb-1.5 block">Message</label>
            <textarea
              value={message}
              onChange={e => setMessage(e.target.value)}
              rows={5}
              placeholder="Type your message here..."
              className="w-full border border-gray-300 rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-lofty-500 outline-none resize-none"
            />
            <p className="text-xs text-gray-400 mt-1">{message.length} characters</p>
          </div>
        </div>
        <div className="flex gap-3 p-5 border-t bg-gray-50 rounded-b-2xl">
          <Button onClick={send} disabled={sending || !message.trim()} className="flex-1 bg-green-600 hover:bg-green-700 gap-2">
            <Send className="w-4 h-4" />
            {sending ? "Sending..." : `Send to ${contactIds.length}`}
          </Button>
          <Button onClick={onClose} variant="outline" className="flex-1">Cancel</Button>
        </div>
      </div>
    </div>
  )
}

function BulkEmailModal({ contactIds, tags, onClose }: { contactIds: string[]; tags: any[]; onClose: () => void }) {
  const [tagIds, setTagIds] = useState<string[]>([])
  const [subject, setSubject] = useState("")
  const [body, setBody] = useState("")
  const [sending, setSending] = useState(false)
  const [imageUrl, setImageUrl] = useState<string | null>(null)
  const [uploading, setUploading] = useState(false)
  const { toast } = useToast()

  async function pickImage(file: File) {
    setUploading(true)
    try {
      const fd = new FormData()
      fd.append("file", file)
      const res = await fetch("/api/upload", { method: "POST", body: fd })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "No se pudo subir la imagen")
      setImageUrl(data.url)
    } catch (e: any) {
      toast({ title: e.message || "No se pudo subir la imagen", variant: "destructive" })
    } finally {
      setUploading(false)
    }
  }

  const hasRecipients = contactIds.length > 0 || tagIds.length > 0

  async function send() {
    if (!subject.trim() || !body.trim() || !hasRecipients) return
    setSending(true)
    try {
      const res = await fetch("/api/bulk/email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contactIds, tagIds, subject, body, imageUrl }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      toast({ title: `Email sent to ${data.sent} contact${data.sent !== 1 ? "s" : ""}` })
      onClose()
    } catch (e: any) {
      toast({ title: e.message || "Failed to send", variant: "destructive" })
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg">
        <div className="flex items-center justify-between p-5 border-b">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 bg-blue-100 rounded-lg flex items-center justify-center">
              <Mail className="w-4 h-4 text-blue-600" />
            </div>
            <div>
              <h2 className="font-bold text-gray-900">Bulk Email</h2>
              <p className="text-xs text-gray-500">{contactIds.length} selected{tagIds.length > 0 ? ` + ${tagIds.length} tag${tagIds.length > 1 ? "s" : ""}` : ""} · Use {"{first_name}"} for personalization</p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 hover:bg-gray-100 rounded-lg">
            <X className="w-4 h-4 text-gray-500" />
          </button>
        </div>
        <div className="p-5 space-y-4 max-h-[70vh] overflow-y-auto">
          {tags.length > 0 && (
            <div>
              <label className="text-sm font-medium text-gray-700 mb-1.5 block">Send to tags (optional, pick several)</label>
              <div className="flex flex-wrap gap-1.5">
                {tags.map((t: any) => {
                  const on = tagIds.includes(t.id)
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setTagIds(prev => on ? prev.filter(x => x !== t.id) : [...prev, t.id])}
                      className={`px-2.5 py-1 rounded-full text-xs font-medium border transition-colors ${on ? "bg-lofty-600 text-white border-lofty-600" : "bg-white text-gray-600 border-gray-300 hover:bg-gray-50"}`}
                    >
                      {t.name}
                    </button>
                  )
                })}
              </div>
            </div>
          )}
          <div>
            <label className="text-sm font-medium text-gray-700 mb-1.5 block">Subject</label>
            <input
              value={subject}
              onChange={e => setSubject(e.target.value)}
              placeholder="Email subject..."
              className="w-full border border-gray-300 rounded-xl px-4 py-2.5 text-sm focus:ring-2 focus:ring-lofty-500 outline-none"
            />
          </div>
          <div>
            <label className="text-sm font-medium text-gray-700 mb-1.5 block">Message</label>
            <textarea
              value={body}
              onChange={e => setBody(e.target.value)}
              rows={7}
              placeholder={"Hi {first_name},\n\nYour message here..."}
              className="w-full border border-gray-300 rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-lofty-500 outline-none resize-none"
            />
          </div>

          <div>
            <label className="text-sm font-medium text-gray-700 mb-1.5 block">
              Imagen <span className="font-normal text-gray-400">— va arriba del correo, en vez de la foto genérica</span>
            </label>
            {imageUrl ? (
              <div className="flex items-center gap-3 rounded-xl border border-gray-200 p-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={imageUrl} alt="Imagen del correo" className="h-16 w-28 rounded-lg object-cover" />
                <button
                  type="button"
                  onClick={() => setImageUrl(null)}
                  className="text-sm font-semibold text-red-600 hover:text-red-700"
                >
                  Quitar
                </button>
              </div>
            ) : (
              <label className="flex cursor-pointer items-center justify-center rounded-xl border-2 border-dashed border-gray-300 px-4 py-5 text-sm text-gray-500 hover:border-gray-400 hover:bg-gray-50">
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={e => { const f = e.target.files?.[0]; if (f) pickImage(f) }}
                />
                {uploading ? "Subiendo…" : "Elegir una imagen (máx. 10 MB)"}
              </label>
            )}
          </div>
        </div>
        <div className="flex gap-3 p-5 border-t bg-gray-50 rounded-b-2xl">
          <Button onClick={send} disabled={sending || uploading || !hasRecipients || !subject.trim() || !body.trim()} className="flex-1 bg-lofty-600 hover:bg-lofty-700 gap-2">
            <Send className="w-4 h-4" />
            {sending ? "Sending..." : tagIds.length ? "Send" : `Send to ${contactIds.length}`}
          </Button>
          <Button onClick={onClose} variant="outline" className="flex-1">Cancel</Button>
        </div>
      </div>
    </div>
  )
}

// ── Auto Power Dialer ─────────────────────────────────────────────────────────
const DEFAULT_VM = "Hola, soy Sofía de Catherine Gomez Realtor en Miami. Te llamé porque mostraste interés en propiedades y quería platicar contigo. Por favor llámanos al 305-283-0872 o agenda una consulta gratuita en nuestra página web. ¡Que tengas un excelente día!"

function PowerDialerModal({ contactIds, contacts: contactList, contactCount, onClose }: {
  contactIds: string[]
  contacts: any[]
  contactCount: number
  onClose: () => void
}) {
  const { toast } = useToast()
  const [phase, setPhase] = useState<"config" | "templates" | "running" | "done">("config")
  const [callerType, setCallerType] = useState<"sofia" | "catherine">("sofia")
  const [voicemailMsg, setVoicemailMsg] = useState(DEFAULT_VM)
  const [starting, setStarting] = useState(false)
  const [sessionId, setSessionId] = useState<string | null>(null)
  const [sessionData, setSessionData] = useState<any>(null)
  // Catherine manual dialer state
  const [manualIndex, setManualIndex] = useState(0)
  const [manualNote, setManualNote] = useState("")
  const [manualLog, setManualLog] = useState<{ name: string; outcome: string }[]>([])
  const manualContacts = contactList.filter(c => c.phone)
  // Swallows a double-click on an outcome button. The queue now advances
  // synchronously, so without this a fast second click lands on the contact
  // after the one it was meant for and skips them.
  const lastAdvanceRef = useRef(0)

  // Twilio browser softphone state
  const [twilioDevice, setTwilioDevice] = useState<any>(null)
  const [activeCall, setActiveCall] = useState<any>(null)
  // Mirrored into a ref so the advance-to-next-contact effect below can hang the
  // call up. It cannot read `activeCall` directly: adding it to that effect's
  // deps would fire the effect the instant a call connects and kill it.
  const activeCallRef = useRef<any>(null)
  const [callStatus, setCallStatus] = useState<"idle" | "connecting" | "connected">("idle")
  const [callSeconds, setCallSeconds] = useState(0)
  const [deviceReady, setDeviceReady] = useState(false)
  const [browserCallFailed, setBrowserCallFailed] = useState(false)

  // Voicemail template state
  type VmTemplate = { id: string; name: string; text: string; audioUrl?: string }
  const [templates, setTemplates] = useState<VmTemplate[]>([])
  const [selectedTplId, setSelectedTplId] = useState<string | null>(null)
  // What the one-click "Dejar mensaje y siguiente" button sends: whatever is
  // picked in the panel below, else the first message that has audio. Falling
  // back like this is the point — the button has to work the moment the
  // greeting starts, with no panel opened and nothing picked.
  const quickVmTemplate =
    templates.find(t => t.id === selectedTplId && t.audioUrl) ||
    templates.find(t => t.audioUrl) ||
    null
  const [tplForm, setTplForm] = useState<Partial<VmTemplate> | null>(null)
  const [uploadingAudio, setUploadingAudio] = useState(false)
  const [savingTpl, setSavingTpl] = useState(false)
  const [showScript, setShowScript] = useState(false)
  // In-browser recording state
  const [recording, setRecording] = useState(false)
  const [recordSecs, setRecordSecs] = useState(0)
  const mediaRecorderRef = useRef<MediaRecorder | null>(null)
  const recordChunksRef = useRef<Blob[]>([])

  // Fetch templates on mount
  useEffect(() => {
    fetch("/api/settings/voicemail-templates")
      .then(r => r.json())
      .then(data => { if (Array.isArray(data)) setTemplates(data) })
      .catch(() => {})
  }, [])

  const selectTemplate = (tpl: VmTemplate) => {
    setSelectedTplId(tpl.id)
    setVoicemailMsg(tpl.text)
  }

  const saveTemplate = async () => {
    if (!tplForm?.name?.trim() || !tplForm?.text?.trim()) return
    setSavingTpl(true)
    try {
      const res = await fetch("/api/settings/voicemail-templates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(tplForm),
      })
      const saved = await res.json()
      setTemplates(prev => {
        const idx = prev.findIndex(t => t.id === saved.id)
        if (idx >= 0) { const next = [...prev]; next[idx] = saved; return next }
        return [...prev, saved]
      })
      setTplForm(null)
      toast({ title: "Mensaje guardado" })
    } catch {
      toast({ title: "Error al guardar", variant: "destructive" })
    } finally { setSavingTpl(false) }
  }

  const deleteTemplate = async (id: string) => {
    if (!confirm("¿Eliminar este mensaje?")) return
    await fetch(`/api/settings/voicemail-templates?id=${id}`, { method: "DELETE" })
    setTemplates(prev => prev.filter(t => t.id !== id))
    if (selectedTplId === id) setSelectedTplId(null)
    toast({ title: "Mensaje eliminado" })
  }

  const uploadAudio = async (file: File) => {
    setUploadingAudio(true)
    try {
      const form = new FormData()
      form.append("file", file)
      const res = await fetch("/api/upload", { method: "POST", body: form })
      const data = await res.json()
      if (data.url) setTplForm(prev => prev ? { ...prev, audioUrl: data.url } : prev)
      else toast({ title: "Error al subir audio", variant: "destructive" })
    } catch {
      toast({ title: "Error al subir audio", variant: "destructive" })
    } finally { setUploadingAudio(false) }
  }

  /** Hang the browser call up and clear the softphone state. */
  const releaseLine = () => {
    activeCallRef.current?.disconnect()
    activeCallRef.current = null
    setCallStatus("idle")
    setActiveCall(null)
  }

  /**
   * Move to the next contact. Synchronous on purpose.
   *
   * Nothing here waits on a request. Every path that advances the queue used to
   * `await` its POST first, which on a phone reads as the dialer being stuck on
   * the call you just finished: the outcome buttons sat disabled and the next
   * contact did not appear until the round trip came back. Logging an outcome
   * and sending a recording are both things the server can finish on its own,
   * so they are started and left to run.
   */
  const advanceQueue = (
    contact: { firstName: string; lastName: string },
    outcome: string,
  ): boolean => {
    const now = Date.now()
    if (now - lastAdvanceRef.current < 500) return false
    lastAdvanceRef.current = now

    releaseLine()
    const newLog = [...manualLog, { name: `${contact.firstName} ${contact.lastName}`, outcome }]
    setManualLog(newLog)
    if (manualIndex + 1 >= manualContacts.length) {
      setSessionData({ callLog: newLog.map(e => ({ ...e, at: new Date().toISOString() })), totalCount: manualContacts.length })
      setPhase("done")
    } else {
      setManualIndex(i => i + 1)
      setManualNote("")
    }
    return true
  }

  /**
   * Drop a pre-recorded message and move on immediately.
   *
   * Two things were wrong here. The browser call was still up when the drop was
   * requested, and the drop is a SECOND, independent Twilio call to the same
   * number (`client.calls.create` in app/api/dialer/voicemail-drop) — so it was
   * dialling a line the agent's own call was occupying, and the carrier
   * answers that with busy. The live call was only hung up afterwards, by the
   * `manualIndex` effect, once both POSTs had come back.
   *
   * So: release the line first, give the carrier a moment to let go of it, and
   * only then ask Twilio to place the drop. `machineDetection:
   * "DetectMessageEnd"` means Twilio sits through the greeting and plays after
   * the beep, which is the entire point — nobody has to listen to it. The
   * queue advances on the click, before any of that happens.
   */
  const dropVoicemail = async (phone: string, audioUrl: string, contactId?: string) => {
    const contact = manualContacts[manualIndex]
    const who = contact ? contact.firstName : "el contacto"
    const note = manualNote

    // advanceQueue doubles as the double-click guard: a second press inside half
    // a second returns false, so nothing below runs twice for one contact. The
    // guard is that half-second and nothing more — deliberately not an
    // in-flight flag, which would swallow the next contact's drop while this
    // one is still waiting out the settle below.
    if (contact) {
      if (!advanceQueue(contact, "voicemail")) return
    } else {
      releaseLine()
    }
    logCallOutcome(contact?.id ?? contactId, "voicemail", note)
    toast({ title: "Mensaje grabado en camino ✓", description: "Twilio lo deja después del pitido." })

    try {
      // The PSTN leg takes a moment to tear down after disconnect(); dialling
      // into it before then is what produced the busy signal.
      await new Promise(r => setTimeout(r, 1200))
      const res = await fetch("/api/dialer/voicemail-drop", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone, audioUrl, contactId }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || data.ok === false) throw new Error(data.error || "Twilio no aceptó la llamada")
    } catch (e: any) {
      // Already on the next contact, so the toast has to say who it failed for.
      toast({
        title: `No se pudo dejar el mensaje a ${who}`,
        description: e.message || "Inténtalo de nuevo desde su ficha.",
        variant: "destructive",
      })
    }
  }

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const mr = new MediaRecorder(stream)
      recordChunksRef.current = []
      mr.ondataavailable = e => { if (e.data.size > 0) recordChunksRef.current.push(e.data) }
      mr.onstop = async () => {
        stream.getTracks().forEach(t => t.stop())
        const blob = new Blob(recordChunksRef.current, { type: "audio/webm" })
        const file = new File([blob], "voicemail.webm", { type: "audio/webm" })
        await uploadAudio(file)
      }
      mr.start()
      mediaRecorderRef.current = mr
      setRecording(true)
      setRecordSecs(0)
    } catch {
      toast({ title: "No se pudo acceder al micrófono", variant: "destructive" })
    }
  }

  // Timer while recording
  useEffect(() => {
    if (!recording) return
    const t = setInterval(() => setRecordSecs(s => s + 1), 1000)
    return () => clearInterval(t)
  }, [recording])

  const stopRecording = () => {
    mediaRecorderRef.current?.stop()
    mediaRecorderRef.current = null
    setRecording(false)
  }

  // Initialize Twilio Device when Catherine mode starts
  useEffect(() => {
    if (phase !== "running" || callerType !== "catherine") return
    let device: any = null
    ;(async () => {
      try {
        const tokenRes = await fetch("/api/twilio/token")
        const { token, error } = await tokenRes.json()
        if (error) { setBrowserCallFailed(true); return }
        const { Device } = await import("@twilio/voice-sdk")
        device = new Device(token, { codecPreferences: ["opus", "pcmu"] as any })
        device.on("error", () => { setCallStatus("idle"); setActiveCall(null) })
        setTwilioDevice(device)
        setDeviceReady(true)
      } catch { setBrowserCallFailed(true) }
    })()
    return () => { device?.destroy(); setTwilioDevice(null); setDeviceReady(false) }
  }, [phase, callerType])

  useEffect(() => { activeCallRef.current = activeCall }, [activeCall])

  // Timer while on a call
  useEffect(() => {
    if (callStatus !== "connected") { setCallSeconds(0); return }
    const t = setInterval(() => setCallSeconds(s => s + 1), 1000)
    return () => clearInterval(t)
  }, [callStatus])

  // Backstop for the line never outliving the contact it belongs to. Every
  // path that advances the queue releases it itself, in the click handler, so
  // the audio stops the moment the button is pressed rather than one render
  // later; this covers an index change from anywhere else. Leaving the line up
  // across contacts was the original bug: the UI offered "Llamar a <next>"
  // while the device was still busy with the previous contact's voicemail
  // greeting, and the Colgar button was gone.
  //
  // The selected template is deliberately NOT cleared. It used to be, because
  // the preview <audio> was keyed by template id in a list that does not change
  // between contacts, so React reused the DOM node and playback carried over.
  // That cost two clicks on every contact — expand the panel, re-pick the
  // message — for the one action meant to be a single click. The <audio> is
  // keyed by contact as well now, so it remounts and the playback stops, which
  // lets the choice stick. `showScript` is left alone for the same reason.
  useEffect(() => {
    releaseLine()
  }, [manualIndex])

  const startBrowserCall = async (phone: string, hint?: PhoneHint) => {
    if (!twilioDevice) return
    setCallStatus("connecting")
    try {
      const e164 = normalizePhone(phone, hint)
      const call = await twilioDevice.connect({ params: { To: e164 } })
      setActiveCall(call)
      call.on("accept", () => setCallStatus("connected"))
      call.on("disconnect", () => { setCallStatus("idle"); setActiveCall(null) })
      call.on("cancel", () => { setCallStatus("idle"); setActiveCall(null) })
      call.on("error", () => { setCallStatus("idle"); setActiveCall(null) })
    } catch {
      setCallStatus("idle")
      toast({ title: "No se pudo conectar la llamada", variant: "destructive" })
    }
  }

  const hangUp = () => releaseLine()

  const fmtTime = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`

  // Poll session status every 3s while running
  useEffect(() => {
    if (phase !== "running" || !sessionId) return
    const interval = setInterval(async () => {
      try {
        const res = await fetch(`/api/power-dial/${sessionId}`)
        const data = await res.json()
        setSessionData(data)
        if (data.status === "COMPLETED" || data.status === "STOPPED") {
          setPhase("done")
          clearInterval(interval)
        }
      } catch { /* retry next tick */ }
    }, 3000)
    return () => clearInterval(interval)
  }, [phase, sessionId])

  const startSession = async () => {
    setStarting(true)
    try {
      const res = await fetch("/api/power-dial", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contactIds, voicemailMsg }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      setSessionId(data.sessionId)
      setSessionData({ currentIndex: 0, totalCount: data.totalCount, callLog: [], status: "ACTIVE" })
      setPhase("running")
      if (data.skipped > 0) toast({ title: `${data.skipped} contactos sin teléfono fueron omitidos` })
    } catch (e: any) {
      toast({ title: e.message || "No se pudo iniciar la sesión", variant: "destructive" })
    } finally { setStarting(false) }
  }

  const stopSession = async () => {
    if (!sessionId) return
    await fetch(`/api/power-dial/${sessionId}`, { method: "DELETE" })
    setPhase("done")
    toast({ title: "Sesión de marcación detenida" })
  }

  /**
   * Record the outcome against the contact. Not awaited by anything that
   * advances the queue — a failure is surfaced as a toast instead, because
   * silently losing the note is worse than a late one.
   */
  const logCallOutcome = (contactId: string | undefined, outcome: string, note?: string) => {
    if (!contactId || outcome === "skip") return
    fetch(`/api/contacts/${contactId}/log-call`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ outcome, note: note?.trim() || undefined, callerName: "Catherine" }),
    })
      .then(res => { if (!res.ok) throw new Error(String(res.status)) })
      .catch(() => toast({ title: "No se pudo guardar el resultado de la llamada", variant: "destructive" }))
  }

  const logManualCall = (outcome: "connected" | "voicemail" | "no_answer" | "skip") => {
    const contact = manualContacts[manualIndex]
    if (!contact) return
    const note = manualNote
    if (!advanceQueue(contact, outcome)) return
    logCallOutcome(contact.id, outcome, note)
  }

  const outcomeIcon = (outcome: string) => {
    if (outcome === "connected") return <CheckCircle className="w-3.5 h-3.5 text-green-500" />
    if (outcome === "voicemail") return <MessageSquare className="w-3.5 h-3.5 text-blue-500" />
    return <PhoneOff className="w-3.5 h-3.5 text-gray-400" />
  }
  const outcomeLabel = (outcome: string) => {
    if (outcome === "connected") return "Conectado"
    if (outcome === "voicemail") return "Buzón de voz"
    return "Sin respuesta"
  }

  return (
    <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] flex flex-col">

        {/* Header */}
        <div className="flex items-center justify-between p-5 border-b bg-gray-900 rounded-t-2xl flex-shrink-0">
          <div className="flex items-center gap-3">
            {phase === "templates" && (
              <button onClick={() => setPhase("config")} className="p-1.5 hover:bg-white/10 rounded-lg text-gray-400 hover:text-white mr-1">
                <ChevronLeft className="w-4 h-4" />
              </button>
            )}
            <div className="w-9 h-9 bg-green-500 rounded-xl flex items-center justify-center">
              {phase === "templates" ? <Voicemail className="w-5 h-5 text-white" /> : <PhoneCall className="w-5 h-5 text-white" />}
            </div>
            <div>
              <h2 className="font-bold text-white text-sm">
                {phase === "templates" ? "Mensajes pre-grabados" :
                 callerType === "sofia" ? "Auto Dialer — Sofía" : "Manual Dialer — Catherine"}
              </h2>
              <p className="text-gray-400 text-xs">
                {phase === "templates" ? `${templates.length} mensaje${templates.length !== 1 ? "s" : ""} guardado${templates.length !== 1 ? "s" : ""}` :
                 phase === "config" ? `${contactCount} contactos seleccionados` :
                 phase === "running" && callerType === "sofia" ? `Llamada ${(sessionData?.currentIndex ?? 0) + 1} de ${sessionData?.totalCount ?? "…"}` :
                 phase === "running" ? `${manualIndex + 1} de ${manualContacts.length}` :
                 `Sesión completada`}
              </p>
            </div>
          </div>
          {phase !== "running" && (
            <button onClick={phase === "templates" ? () => setPhase("config") : onClose} className="p-1.5 hover:bg-white/10 rounded-lg text-gray-400 hover:text-white">
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Progress bar */}
        {phase === "running" && sessionData && (
          <div className="h-1.5 bg-gray-200 flex-shrink-0">
            <div
              className="h-1.5 bg-green-500 transition-all duration-1000"
              style={{ width: `${Math.round(((sessionData.completedCount ?? 0) / (sessionData.totalCount || 1)) * 100)}%` }}
            />
          </div>
        )}

        <div className="overflow-y-auto flex-1">
          {/* Config phase */}
          {phase === "config" && (
            <div className="p-6 space-y-5">
              {/* Caller selector */}
              <div>
                <label className="text-xs font-semibold text-gray-600 mb-2 block">¿Quién hace las llamadas?</label>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setCallerType("sofia")}
                    className={cn(
                      "flex flex-col items-center gap-2 p-4 rounded-xl border-2 transition-all text-left",
                      callerType === "sofia" ? "border-green-500 bg-green-50" : "border-gray-200 hover:border-gray-300"
                    )}
                  >
                    <div className="w-10 h-10 bg-gradient-to-br from-green-400 to-emerald-600 rounded-xl flex items-center justify-center">
                      <span className="text-white text-lg">🤖</span>
                    </div>
                    <div>
                      <p className="font-semibold text-gray-900 text-sm">Sofía (IA)</p>
                      <p className="text-xs text-gray-500 mt-0.5">Auto-llama · Deja buzón · Sola</p>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setCallerType("catherine")}
                    className={cn(
                      "flex flex-col items-center gap-2 p-4 rounded-xl border-2 transition-all text-left",
                      callerType === "catherine" ? "border-indigo-500 bg-indigo-50" : "border-gray-200 hover:border-gray-300"
                    )}
                  >
                    <div className="w-10 h-10 bg-gradient-to-br from-indigo-500 to-purple-600 rounded-xl flex items-center justify-center">
                      <span className="text-white text-lg">👩</span>
                    </div>
                    <div>
                      <p className="font-semibold text-gray-900 text-sm">Catherine (Manual)</p>
                      <p className="text-xs text-gray-500 mt-0.5">Click-to-call · Tú controlas</p>
                    </div>
                  </button>
                </div>
              </div>

              {/* Sofia config */}
              {callerType === "sofia" && (
                <>
                  <div className="bg-green-50 border border-green-200 rounded-xl p-3 text-xs text-green-700 space-y-1">
                    <p className="font-semibold">Sofía llama automáticamente:</p>
                    <p>• Si contesta → conversación de ventas, agenda cita</p>
                    <p>• Si buzón → deja el mensaje de abajo y pasa al siguiente</p>
                    <p>• Pipeline se actualiza automáticamente tras cada llamada</p>
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <label className="text-xs font-semibold text-gray-600">Mensaje para buzón de voz</label>
                      <button
                        onClick={() => setPhase("templates")}
                        className="text-xs text-indigo-600 hover:text-indigo-800 flex items-center gap-1"
                      >
                        <Voicemail className="w-3 h-3" /> Administrar mensajes
                      </button>
                    </div>
                    {templates.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 mb-2">
                        {templates.map(t => (
                          <button
                            key={t.id}
                            onClick={() => selectTemplate(t)}
                            className={cn(
                              "text-xs px-2.5 py-1 rounded-full border transition-colors",
                              selectedTplId === t.id
                                ? "bg-indigo-600 border-indigo-600 text-white"
                                : "border-gray-300 text-gray-600 hover:border-indigo-400 hover:text-indigo-700"
                            )}
                          >
                            {t.name}
                          </button>
                        ))}
                      </div>
                    )}
                    <textarea
                      value={voicemailMsg}
                      onChange={e => { setVoicemailMsg(e.target.value); setSelectedTplId(null) }}
                      rows={3}
                      className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:ring-2 focus:ring-indigo-500 outline-none resize-none"
                    />
                    <p className="text-xs text-gray-400 mt-1">{voicemailMsg.length} caracteres</p>
                  </div>
                  <Button onClick={startSession} disabled={starting} className="w-full bg-green-600 hover:bg-green-700 text-white gap-2 h-11">
                    {starting ? <Loader2 className="w-4 h-4 animate-spin" /> : <PhoneCall className="w-4 h-4" />}
                    {starting ? "Iniciando…" : `Iniciar con Sofía (${contactCount} contactos)`}
                  </Button>
                </>
              )}

              {/* Catherine config */}
              {callerType === "catherine" && (
                <>
                  <div className="bg-indigo-50 border border-indigo-200 rounded-xl p-3 text-xs text-indigo-700 space-y-1">
                    <p className="font-semibold">Catherine llama manualmente:</p>
                    <p>• Se muestra un contacto a la vez con su número</p>
                    <p>• Toca el número para llamar desde tu teléfono</p>
                    <p>• Registra el resultado → pipeline se actualiza solo</p>
                    <p>• Sofía continuará con los follow-ups automáticos</p>
                  </div>
                  {manualContacts.length === 0 ? (
                    <p className="text-sm text-red-500 text-center py-4">Ninguno de los contactos seleccionados tiene número de teléfono.</p>
                  ) : (
                    <Button
                      onClick={() => setPhase("running")}
                      className="w-full bg-indigo-600 hover:bg-indigo-700 text-white gap-2 h-11"
                    >
                      <PhoneCall className="w-4 h-4" /> Iniciar con Catherine ({manualContacts.length} contactos)
                    </Button>
                  )}
                </>
              )}
            </div>
          )}

          {/* Template manager phase */}
          {phase === "templates" && (
            <div className="p-5 space-y-4 overflow-y-auto flex-1">
              {/* Saved templates list */}
              {templates.length > 0 && (
                <div className="space-y-2">
                  {templates.map(t => (
                    <div key={t.id} className="border border-gray-200 rounded-xl p-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex-1 min-w-0">
                          <p className="font-semibold text-gray-900 text-sm">{t.name}</p>
                          <p className="text-xs text-gray-500 mt-0.5 line-clamp-2">{t.text}</p>
                          {t.audioUrl && (
                            <audio src={t.audioUrl} controls className="mt-2 w-full h-8" />
                          )}
                        </div>
                        <div className="flex gap-1 flex-shrink-0">
                          <button
                            onClick={() => setTplForm({ id: t.id, name: t.name, text: t.text, audioUrl: t.audioUrl })}
                            className="p-1.5 text-gray-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg"
                          >
                            <Edit className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => deleteTemplate(t.id)}
                            className="p-1.5 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-lg"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              {templates.length === 0 && !tplForm && (
                <p className="text-sm text-gray-400 text-center py-4">No hay mensajes guardados aún.</p>
              )}

              {/* Add / Edit form */}
              {tplForm ? (
                <div className="border border-indigo-200 rounded-xl p-4 bg-indigo-50 space-y-3">
                  <p className="text-xs font-semibold text-indigo-700">{tplForm.id ? "Editar mensaje" : "Nuevo mensaje"}</p>
                  <input
                    type="text"
                    placeholder="Nombre del mensaje (ej: Buzón estándar)"
                    value={tplForm.name || ""}
                    onChange={e => setTplForm(p => p ? { ...p, name: e.target.value } : p)}
                    className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none bg-white"
                  />
                  <textarea
                    placeholder="Escribe el mensaje aquí..."
                    value={tplForm.text || ""}
                    onChange={e => setTplForm(p => p ? { ...p, text: e.target.value } : p)}
                    rows={3}
                    className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none resize-none bg-white"
                  />
                  <div>
                    <p className="text-xs font-semibold text-gray-600 mb-1.5">Grabación de audio (opcional)</p>
                    {tplForm.audioUrl ? (
                      <div className="flex items-center gap-2">
                        <audio src={tplForm.audioUrl} controls className="flex-1 h-8" />
                        <button onClick={() => setTplForm(p => p ? { ...p, audioUrl: undefined } : p)}
                          className="p-1.5 text-red-400 hover:text-red-600 rounded-lg hover:bg-red-50">
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : uploadingAudio ? (
                      <div className="flex items-center gap-2 px-3 py-2 rounded-lg border border-gray-200 bg-white text-xs text-gray-500">
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-600" /> Subiendo audio…
                      </div>
                    ) : recording ? (
                      <div className="flex items-center justify-between px-3 py-2.5 rounded-lg border border-red-300 bg-red-50">
                        <div className="flex items-center gap-2 text-xs text-red-700 font-semibold">
                          <div className="w-2 h-2 bg-red-500 rounded-full animate-pulse" />
                          Grabando… {Math.floor(recordSecs / 60)}:{String(recordSecs % 60).padStart(2, "0")}
                        </div>
                        <button
                          onClick={stopRecording}
                          className="flex items-center gap-1.5 px-3 py-1.5 bg-red-600 hover:bg-red-700 text-white text-xs font-semibold rounded-lg transition-colors"
                        >
                          <PhoneOff className="w-3 h-3" /> Detener
                        </button>
                      </div>
                    ) : (
                      <div className="flex gap-2">
                        <button
                          onClick={startRecording}
                          className="flex-1 flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg border border-red-300 bg-red-50 hover:bg-red-100 text-xs text-red-700 font-semibold transition-colors"
                        >
                          <div className="w-2 h-2 bg-red-500 rounded-full" /> Grabar ahora
                        </button>
                        <label className="flex-1 flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg border border-dashed border-gray-300 hover:border-indigo-400 hover:text-indigo-600 text-xs text-gray-500 cursor-pointer bg-white transition-colors">
                          <Voicemail className="w-3.5 h-3.5" /> Subir archivo
                          <input type="file" accept="audio/*" className="hidden"
                            onChange={e => { if (e.target.files?.[0]) uploadAudio(e.target.files[0]) }} />
                        </label>
                      </div>
                    )}
                  </div>
                  <div className="flex gap-2">
                    <Button onClick={saveTemplate} disabled={savingTpl || !tplForm.name?.trim() || !tplForm.text?.trim()}
                      className="flex-1 bg-indigo-600 hover:bg-indigo-700 text-white h-9 text-sm">
                      {savingTpl ? <Loader2 className="w-4 h-4 animate-spin" /> : "Guardar mensaje"}
                    </Button>
                    <Button variant="outline" onClick={() => setTplForm(null)} className="h-9 text-sm">
                      Cancelar
                    </Button>
                  </div>
                </div>
              ) : (
                <button
                  onClick={() => setTplForm({ name: "", text: DEFAULT_VM })}
                  className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl border-2 border-dashed border-gray-300 text-sm text-gray-500 hover:border-indigo-400 hover:text-indigo-600 transition-colors"
                >
                  <Plus className="w-4 h-4" /> Agregar nuevo mensaje
                </button>
              )}

              <Button onClick={() => setPhase("config")} variant="outline" className="w-full h-9 text-sm">
                ← Volver al dialer
              </Button>
            </div>
          )}

          {/* Catherine browser softphone running */}
          {phase === "running" && callerType === "catherine" && (() => {
            const contact = manualContacts[manualIndex]
            if (!contact) return null
            return (
              <div className="p-6 space-y-4">
                {/* Contact card */}
                <div className="flex items-center gap-4 p-4 bg-gray-50 border border-gray-200 rounded-xl">
                  <div className="w-14 h-14 bg-gradient-to-br from-indigo-500 to-purple-600 rounded-2xl flex items-center justify-center text-white font-bold text-lg flex-shrink-0">
                    {contact.firstName?.[0]}{contact.lastName?.[0]}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs text-gray-500 font-semibold mb-0.5">{manualIndex + 1} de {manualContacts.length}</p>
                    <h3 className="font-bold text-gray-900">{contact.firstName} {contact.lastName}</h3>
                    <p className="text-sm text-gray-500 mt-0.5">{contact.phone}</p>
                  </div>
                </div>

                {/* Softphone call control */}
                {browserCallFailed ? (
                  /* Fallback: show tel: link when browser calling isn't configured */
                  <div className="space-y-2">
                    <p className="text-xs text-amber-600 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                      Llamada por navegador no configurada — usa tu teléfono.
                    </p>
                    <a href={`tel:${contact.phone}`}
                      className="flex items-center justify-center gap-2 w-full py-3 rounded-xl bg-green-500 hover:bg-green-600 text-white font-semibold transition-colors">
                      <Phone className="w-5 h-5" /> Llamar {contact.phone}
                    </a>
                  </div>
                ) : callStatus === "idle" ? (
                  <button
                    onClick={() => startBrowserCall(contact.phone, contact as any)}
                    disabled={!deviceReady}
                    className="flex items-center justify-center gap-2 w-full py-3 rounded-xl bg-green-500 hover:bg-green-600 disabled:opacity-50 text-white font-semibold transition-colors"
                  >
                    {!deviceReady ? <Loader2 className="w-5 h-5 animate-spin" /> : <Phone className="w-5 h-5" />}
                    {deviceReady ? `Llamar a ${contact.firstName}` : "Iniciando teléfono…"}
                  </button>
                ) : callStatus === "connecting" ? (
                  <div className="flex items-center justify-between gap-3 p-4 bg-amber-50 border border-amber-200 rounded-xl">
                    <div className="flex items-center gap-3">
                      <Loader2 className="w-5 h-5 text-amber-600 animate-spin" />
                      <span className="font-semibold text-amber-700 text-sm">Marcando…</span>
                    </div>
                    <button onClick={hangUp} className="text-red-600 hover:text-red-700 p-1.5 rounded-lg hover:bg-red-50">
                      <PhoneOff className="w-5 h-5" />
                    </button>
                  </div>
                ) : (
                  /* connected */
                  <div className="flex items-center justify-between gap-3 p-4 bg-green-50 border border-green-200 rounded-xl">
                    <div className="flex items-center gap-3">
                      <div className="w-2.5 h-2.5 bg-green-500 rounded-full animate-pulse" />
                      <span className="font-semibold text-green-700 text-sm">En llamada — {fmtTime(callSeconds)}</span>
                    </div>
                    <button onClick={hangUp} className="flex items-center gap-1.5 bg-red-500 hover:bg-red-600 text-white text-sm font-semibold px-3 py-1.5 rounded-lg transition-colors">
                      <PhoneOff className="w-4 h-4" /> Colgar
                    </button>
                  </div>
                )}

                {/*
                  The button for the moment the greeting starts playing: hang
                  up, let Twilio leave the recording after the beep on its own
                  call, go to the next contact. It sits here, under the call
                  controls, because that is where the cursor already is — it
                  used to live at the bottom of the collapsed "Mensajes
                  pre-grabados" panel, which meant expanding it and picking a
                  message again on every single contact.
                */}
                {quickVmTemplate && (
                  <button
                    onClick={() => dropVoicemail(contact.phone, quickVmTemplate.audioUrl!, contact.id)}
                    className="w-full flex flex-col items-center justify-center gap-0.5 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white transition-colors"
                  >
                    <span className="flex items-center gap-2 font-semibold">
                      <Voicemail className="w-5 h-5" /> Dejar mensaje y siguiente
                    </span>
                    <span className="text-[11px] text-blue-100">
                      No esperes el saludo — {quickVmTemplate.name}
                    </span>
                  </button>
                )}

                {/* Notes */}
                <div>
                  <label className="text-xs font-semibold text-gray-500 mb-1.5 block">Notas (opcional)</label>
                  <textarea
                    value={manualNote}
                    onChange={e => setManualNote(e.target.value)}
                    rows={2}
                    placeholder="Interesado en Doral, llama de vuelta el martes..."
                    className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:ring-2 focus:ring-indigo-500 outline-none resize-none"
                  />
                </div>

                {/* Outcome buttons (always visible so Catherine can log even if call was via phone) */}
                <div className="grid grid-cols-2 gap-2">
                  <button onClick={() => logManualCall("connected")}
                    className="flex flex-col items-center gap-1.5 p-3 rounded-xl bg-green-50 hover:bg-green-100 border border-green-200 text-green-700 transition-colors disabled:opacity-50">
                    <CheckCircle className="w-5 h-5" /><span className="text-xs font-semibold">Contestó</span>
                  </button>
                  <button onClick={() => logManualCall("voicemail")}
                    className="flex flex-col items-center gap-1.5 p-3 rounded-xl bg-blue-50 hover:bg-blue-100 border border-blue-200 text-blue-700 transition-colors disabled:opacity-50">
                    <MessageSquare className="w-5 h-5" /><span className="text-xs font-semibold">Buzón, sin mensaje</span>
                  </button>
                  <button onClick={() => logManualCall("no_answer")}
                    className="flex flex-col items-center gap-1.5 p-3 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-700 transition-colors disabled:opacity-50">
                    <Clock className="w-5 h-5" /><span className="text-xs font-semibold">No contestó</span>
                  </button>
                  <button onClick={() => logManualCall("skip")}
                    className="flex flex-col items-center gap-1.5 p-3 rounded-xl bg-gray-50 hover:bg-gray-100 border border-gray-200 text-gray-600 transition-colors">
                    <SkipForward className="w-5 h-5" /><span className="text-xs font-semibold">Omitir</span>
                  </button>
                </div>

                {/* Voicemail drop section */}
                {templates.length > 0 && (
                  <div className="border border-gray-200 rounded-xl overflow-hidden">
                    <button
                      onClick={() => setShowScript(s => !s)}
                      className="w-full flex items-center justify-between px-3 py-2.5 text-xs font-semibold text-gray-600 hover:bg-gray-50 transition-colors"
                    >
                      <span className="flex items-center gap-2">
                        <Voicemail className="w-3.5 h-3.5 text-blue-600" />
                        Mensajes pre-grabados
                      </span>
                      {showScript ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                    </button>
                    {showScript && (
                      <div className="border-t border-gray-100 p-3 space-y-2">
                        {templates.map(t => {
                          const isSel = selectedTplId === t.id
                          return (
                            <div
                              key={t.id}
                              onClick={() => setSelectedTplId(isSel ? null : t.id)}
                              className={cn(
                                "p-2.5 rounded-lg border cursor-pointer transition-colors",
                                isSel ? "border-blue-400 bg-blue-50" : "border-gray-200 hover:bg-gray-50"
                              )}
                            >
                              <p className="text-xs font-semibold text-gray-800">{t.name}</p>
                              <p className="text-xs text-gray-500 mt-0.5 line-clamp-2">{t.text}</p>
                              {isSel && t.audioUrl && (
                                <audio key={`${t.id}-${contact.id}`} src={t.audioUrl} controls className="mt-2 w-full h-8" />
                              )}
                              {isSel && t.audioUrl && (
                                <p className="mt-1.5 text-xs text-blue-700 font-semibold">
                                  Este es el que deja el botón azul de arriba.
                                </p>
                              )}
                              {isSel && !t.audioUrl && (
                                <p className="mt-1.5 text-xs text-gray-400 italic">Lee este mensaje en el buzón de voz</p>
                              )}
                            </div>
                          )
                        })}
                        <button
                          onClick={() => setPhase("templates")}
                          className="w-full text-xs text-indigo-600 hover:text-indigo-800 py-1.5"
                        >
                          + Administrar mensajes
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* Queue dots */}
                <div className="flex gap-1.5 justify-center">
                  {manualContacts.map((_, i) => (
                    <div key={i} className={cn("w-2 h-2 rounded-full transition-colors",
                      i < manualIndex ? "bg-gray-300" : i === manualIndex ? "bg-indigo-600" : "bg-gray-200")} />
                  ))}
                </div>
              </div>
            )
          })()}

          {/* Sofia running phase */}
          {phase === "running" && callerType === "sofia" && sessionData && (
            <div className="p-6 space-y-5">
              {/* Current call */}
              <div className="bg-gray-50 border border-gray-200 rounded-xl p-4 flex items-center gap-4">
                <div className="w-12 h-12 bg-gradient-to-br from-green-400 to-emerald-600 rounded-xl flex items-center justify-center flex-shrink-0">
                  <div className="w-3 h-3 bg-white rounded-full animate-pulse" />
                </div>
                <div>
                  <p className="text-xs font-semibold text-gray-500 mb-0.5">Llamando ahora</p>
                  <p className="font-bold text-gray-900">{sessionData.currentContact?.name ?? "—"}</p>
                  <p className="text-sm text-gray-500">{sessionData.currentContact?.phone ?? ""}</p>
                </div>
              </div>

              {/* Call log */}
              {sessionData.callLog?.length > 0 && (
                <div>
                  <p className="text-xs font-semibold text-gray-500 mb-2">Historial de llamadas</p>
                  <div className="space-y-1.5 max-h-48 overflow-y-auto">
                    {[...sessionData.callLog].reverse().map((entry: any, i: number) => (
                      <div key={i} className="flex items-center gap-3 py-1.5 px-2 rounded-lg bg-gray-50 text-sm">
                        {outcomeIcon(entry.outcome)}
                        <span className="flex-1 font-medium text-gray-800 truncate">{entry.name}</span>
                        <span className="text-xs text-gray-400 flex-shrink-0">{outcomeLabel(entry.outcome)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <Button
                onClick={stopSession}
                variant="outline"
                className="w-full border-red-200 text-red-600 hover:bg-red-50 gap-2"
              >
                <PhoneOff className="w-4 h-4" /> Detener sesión
              </Button>
            </div>
          )}

          {/* Done phase */}
          {phase === "done" && sessionData && (
            <div className="p-6 space-y-4">
              <div className="text-center py-4">
                <div className="w-14 h-14 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-3">
                  <CheckCircle className="w-7 h-7 text-green-600" />
                </div>
                <h3 className="text-lg font-bold text-gray-900">Sesión completada</h3>
                <p className="text-gray-500 text-sm mt-1">
                  {sessionData.callLog?.length ?? 0} de {sessionData.totalCount} contactos procesados
                </p>
              </div>

              {/* Summary counts */}
              <div className="grid grid-cols-3 gap-3">
                {["connected", "voicemail", "no_answer"].map(type => {
                  const count = (sessionData.callLog || []).filter((e: any) => e.outcome === type).length
                  return (
                    <div key={type} className="text-center bg-gray-50 rounded-xl p-3">
                      <p className="text-xl font-bold text-gray-900">{count}</p>
                      <p className="text-xs text-gray-500">{outcomeLabel(type)}</p>
                    </div>
                  )
                })}
              </div>

              <Button onClick={onClose} className="w-full bg-indigo-600 hover:bg-indigo-700">Cerrar</Button>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

function relativeTime(date: string | null) {
  if (!date) return "—"
  const ms = Date.now() - new Date(date).getTime()
  const d = Math.floor(ms / 86400000)
  if (d === 0) return "Today"
  if (d === 1) return "Yesterday"
  if (d < 7) return `${d}d ago`
  if (d < 30) return `${Math.floor(d / 7)}w ago`
  return `${Math.floor(d / 30)}mo ago`
}

// Where a lead came from → a short label + color, so a fresh Facebook lead is
// obvious next to a website or imported one (no tag-filtering needed).
function sourceBadge(source: string | null | undefined): { label: string; bg: string; color: string } {
  const s = (source || "").toUpperCase()
  if (s.includes("FACEBOOK") || s === "FB") return { label: "Facebook", bg: "#E7F0FF", color: "#1877F2" }
  if (s.includes("INSTAGRAM") || s === "IG") return { label: "Instagram", bg: "#FCE7F3", color: "#C2185B" }
  if (s.includes("GOOGLE")) return { label: "Google", bg: "#FCE8E6", color: "#D93025" }
  // Genuine website / IDX signups come in as IDX_HOMES. A plain "WEBSITE" source
  // comes from the CSV import (that column said "website") → show it as Import.
  if (s.includes("IDX") || s.includes("HOMES")) return { label: "Website", bg: "#E6F4EA", color: "#137333" }
  if (s.includes("WEBSITE") || s === "WEB") return { label: "Import", bg: "#F1F5F9", color: "#475569" }
  if (s.includes("ZAPIER")) return { label: "Zapier", bg: "#FEEFE6", color: "#EA580C" }
  if (s.includes("MANYCHAT")) return { label: "ManyChat", bg: "#E0F2FE", color: "#0369A1" }
  if (s.includes("WHATSAPP")) return { label: "WhatsApp", bg: "#E6F4EA", color: "#128C7E" }
  if (s.includes("SMS") || s.includes("TEXT")) return { label: "SMS", bg: "#EDE9FE", color: "#6D28D9" }
  if (s.includes("IMPORT") || s.includes("CSV")) return { label: "Import", bg: "#F1F5F9", color: "#475569" }
  if (s.includes("REFERRAL")) return { label: "Referral", bg: "#FEF3C7", color: "#B45309" }
  if (!s || s === "MANUAL") return { label: "Manual", bg: "#F1F5F9", color: "#64748B" }
  return { label: source!.charAt(0) + source!.slice(1).toLowerCase(), bg: "#F1F5F9", color: "#475569" }
}

// Compact arrival date: "Added today" / "Added Jul 8"; isNew = came in ≤ 2 days ago
function addedInfo(date: string | null | undefined): { label: string; isNew: boolean } | null {
  if (!date) return null
  const d = Math.floor((Date.now() - new Date(date).getTime()) / 86400000)
  const isNew = d <= 2
  if (d === 0) return { label: "Added today", isNew }
  if (d === 1) return { label: "Added yesterday", isNew }
  return { label: `Added ${new Date(date).toLocaleDateString("en-US", { month: "short", day: "numeric" })}`, isNew }
}

export default function ContactsClient({ contacts, total, page, pageSize, tags, smartPlans = [], filters, activeTab, stageCounts, stages: initialStages, pipelineId }: ContactsClientProps & { smartPlans?: { id: string; name: string }[] }) {
  const router = useRouter()
  const { toast } = useToast()
  const [search, setSearch] = useState(filters.search || "")
  const getInitialCategory = () => {
    if (filters.source) return "source"
    if (filters.status || filters.statusNot) return "status"
    if (filters.tags) return "tag"
    return ""
  }
  const [filterCategory, setFilterCategory] = useState<string>(getInitialCategory)
  const [selected, setSelected] = useState<Set<string>>(() => {
    if (typeof window === "undefined") return new Set()
    try { return new Set<string>(JSON.parse(sessionStorage.getItem("contacts_selection") || "[]")) } catch { return new Set() }
  })
  const [showBulkSMS, setShowBulkSMS] = useState(false)
  const [showBulkEmail, setShowBulkEmail] = useState(false)
  const [showImport, setShowImport] = useState(false)
  const [showPipelineSettings, setShowPipelineSettings] = useState(false)
  const [stages, setStages] = useState<Stage[]>(initialStages)
  const [updatingStage, setUpdatingStage] = useState<string | null>(null)
  const [deletingContact, setDeletingContact] = useState<string | null>(null)
  const [bulkDeleting, setBulkDeleting] = useState(false)
  const [bulkMoving, setBulkMoving] = useState(false)
  const [bulkTagging, setBulkTagging] = useState(false)
  const [bulkReferring, setBulkReferring] = useState(false)
  const [referralPartners, setReferralPartners] = useState<{ id: string; name: string; brokerage: string | null }[]>([])
  const [bulkEnrolling, setBulkEnrolling] = useState(false)
  const [bulkInviting, setBulkInviting] = useState(false)
  const [globalSelectAll, setGlobalSelectAll] = useState(false)
  const [showPowerDialer, setShowPowerDialer] = useState(false)

  const totalPages = Math.ceil(total / pageSize)
  const allSelected = contacts.length > 0 && contacts.every(c => selected.has(c.id))
  const someSelected = selected.size > 0

  const goTab = (tabId: string) => {
    const params = new URLSearchParams()
    if (tabId !== "all") params.set("tab", tabId)
    if (filters.search) params.set("search", filters.search)
    if (filters.tags) params.set("tags", filters.tags)
    router.push(`/contacts?${params.toString()}`)
  }

  const assignStage = async (contactId: string, stageId: string) => {
    setUpdatingStage(contactId)
    try {
      const res = await fetch("/api/pipeline/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contactId, stageId, pipelineId }),
      })
      if (!res.ok) throw new Error("Failed")
      router.refresh()
    } catch {
      toast({ title: "Failed to update stage", variant: "destructive" })
    } finally {
      setUpdatingStage(null)
    }
  }

  const deleteContact = async (id: string, name: string) => {
    if (!confirm(`Delete ${name}? This cannot be undone.`)) return
    setDeletingContact(id)
    try {
      await fetch(`/api/contacts/${id}`, { method: "DELETE" })
      toast({ title: "Contact deleted" })
      router.refresh()
    } catch {
      toast({ title: "Failed to delete", variant: "destructive" })
    } finally {
      setDeletingContact(null)
    }
  }

  // Selection survives searching for more names, paging, and navigation
  useEffect(() => {
    try { sessionStorage.setItem("contacts_selection", JSON.stringify(Array.from(selected))) } catch {}
  }, [selected])

  // Remember EXACTLY which list view is open (stage tab, filters, page) so
  // that saving an edit or deleting a contact returns here — not to the
  // unfiltered list, which forced re-navigating the pipeline every time.
  useEffect(() => {
    try { sessionStorage.setItem("contactsReturnUrl", `/contacts${window.location.search}`) } catch {}
  }, [filters, activeTab, page])

  const toggleSelect = (id: string) => {
    setSelected(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const toggleAll = () => {
    if (allSelected) {
      // Unselect only the visible contacts — keep ones picked in other searches/pages
      setSelected(prev => {
        const next = new Set(prev)
        contacts.forEach(c => next.delete(c.id))
        return next
      })
      setGlobalSelectAll(false)
    } else {
      // Add the visible contacts to whatever is already selected
      setSelected(prev => new Set([...Array.from(prev), ...contacts.map(c => c.id)]))
    }
  }

  const bulkDeleteContacts = async () => {
    if (!selected.size) return
    if (!confirm(`Permanently delete ${selected.size} contact${selected.size !== 1 ? "s" : ""}? This cannot be undone.`)) return
    setBulkDeleting(true)
    try {
      const res = await fetch("/api/contacts/bulk", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: Array.from(selected) }),
      })
      if (!res.ok) throw new Error()
      toast({ title: `${selected.size} contacts deleted` })
      setSelected(new Set())
      router.refresh()
    } catch {
      toast({ title: "Failed to delete contacts", variant: "destructive" })
    } finally { setBulkDeleting(false) }
  }

  const bulkMoveToStage = async (stageId: string, stageName: string) => {
    if (!selected.size && !globalSelectAll) return
    setBulkMoving(true)
    try {
      let contactIds = Array.from(selected)
      // "Select all" across the whole filtered set → fetch every matching id
      if (globalSelectAll) {
        const idsRes = await fetch(`/api/contacts/ids?${buildParams()}`)
        const idsData = await idsRes.json()
        if (!idsRes.ok) throw new Error(idsData.error)
        contactIds = idsData.ids
      }
      const res = await fetch("/api/pipeline/leads/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contactIds, stageId }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      const n = data.total ?? ((data.moved || 0) + (data.added || 0))
      toast({ title: `${n} lead${n !== 1 ? "s" : ""} movido${n !== 1 ? "s" : ""} a ${stageName}` })
      setSelected(new Set())
      setGlobalSelectAll(false)
      router.refresh()
    } catch (e: any) {
      toast({ title: e.message || "No se pudo mover los contactos", variant: "destructive" })
    } finally { setBulkMoving(false) }
  }

  const bulkEnrollPlan = async (planId: string, planName: string) => {
    if (!selected.size && !globalSelectAll) return
    setBulkEnrolling(true)
    try {
      let contactIds = Array.from(selected)

      // In global-select mode, fetch all matching IDs from the server first
      if (globalSelectAll) {
        const params = buildParams()
        const idsRes = await fetch(`/api/contacts/ids?${params}`)
        const idsData = await idsRes.json()
        if (!idsRes.ok) throw new Error(idsData.error)
        contactIds = idsData.ids
      }

      const res = await fetch("/api/smart-plans/bulk-enroll", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planId, contactIds }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      toast({ title: `${data.enrolled} contact${data.enrolled !== 1 ? "s" : ""} enrolled in "${planName}"` })
      setSelected(new Set())
      setGlobalSelectAll(false)
      router.refresh()
    } catch {
      toast({ title: "Failed to enroll contacts", variant: "destructive" })
    } finally { setBulkEnrolling(false) }
  }

  const bulkPortalInvite = async () => {
    if (!selected.size && !globalSelectAll) return
    let contactIds = Array.from(selected)
    if (globalSelectAll) {
      try {
        const idsRes = await fetch(`/api/contacts/ids?${buildParams()}`)
        const idsData = await idsRes.json()
        if (!idsRes.ok) throw new Error(idsData.error)
        contactIds = idsData.ids
      } catch {
        toast({ title: "No se pudieron cargar los contactos", variant: "destructive" }); return
      }
    }
    if (!confirm(`Enviar la invitación al Portal CASAi a ${contactIds.length} contacto${contactIds.length !== 1 ? "s" : ""}? Cada uno recibe su enlace personal de acceso. (Se omiten los que no tienen email o marcados No Enviar Email.)`)) return
    setBulkInviting(true)
    try {
      const res = await fetch("/api/bulk/portal-invite", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contactIds }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      toast({ title: `✅ ${data.sent} invitación${data.sent !== 1 ? "es" : ""} enviada${data.sent !== 1 ? "s" : ""}${data.skipped ? ` · ${data.skipped} omitido${data.skipped !== 1 ? "s" : ""} (sin email)` : ""}${data.failed ? ` · ${data.failed} fallaron` : ""}` })
      setSelected(new Set())
      setGlobalSelectAll(false)
    } catch (e: any) {
      toast({ title: e.message || "No se pudieron enviar las invitaciones", variant: "destructive" })
    } finally { setBulkInviting(false) }
  }

  const bulkApplyTag = async (tagId: string, tagName: string) => {
    if (!selected.size) return
    setBulkTagging(true)
    try {
      const res = await fetch("/api/contacts/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: Array.from(selected), tagId }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      toast({ title: `Tag "${tagName}" applied to ${data.tagged} contact${data.tagged !== 1 ? "s" : ""}` })
      router.refresh()
    } catch {
      toast({ title: "Failed to apply tag", variant: "destructive" })
    } finally { setBulkTagging(false) }
  }

  const activeTagIds = filters.tags ? filters.tags.split(",").filter(Boolean) : []

  const buildParams = (overrides: Record<string, string | undefined> = {}) => {
    const base: Record<string, string | undefined> = {
      search: filters.search,
      status: filters.status,
      statusNot: filters.statusNot,
      source: filters.source,
      tags: filters.tags,
      tagMode: filters.tagMode,
      smartPlanId: filters.smartPlanId,
      smartPlanEnrolled: filters.smartPlanEnrolled,
      ids: filters.ids,
      idsLabel: filters.idsLabel,
      tab: activeTab !== "all" ? activeTab : undefined,
    }
    const merged = { ...base, ...overrides }
    const params = new URLSearchParams()
    for (const [k, v] of Object.entries(merged)) {
      if (v && v !== "ALL") params.set(k, v)
    }
    params.delete("page")
    return params
  }

  const updateFilter = (key: string, value: string) => {
    const params = buildParams({ [key]: value !== "ALL" ? value : undefined })
    router.push(`/contacts?${params.toString()}`)
  }

  const toggleTagFilter = (tagId: string) => {
    const next = activeTagIds.includes(tagId)
      ? activeTagIds.filter(id => id !== tagId)
      : [...activeTagIds, tagId]
    const params = buildParams({ tags: next.length > 0 ? next.join(",") : undefined })
    router.push(`/contacts?${params.toString()}`)
  }

  const clearTagFilter = () => {
    const params = buildParams({ tags: undefined })
    router.push(`/contacts?${params.toString()}`)
  }

  const clearAllFilters = () => {
    setFilterCategory("")
    const params = buildParams({ source: undefined, status: undefined, statusNot: undefined, tags: undefined, tagMode: undefined, smartPlanId: undefined, smartPlanEnrolled: undefined })
    router.push(`/contacts?${params.toString()}`)
  }

  const hasActiveFilter = !!(filters.source || filters.status || filters.statusNot || filters.tags || filters.smartPlanId || filters.ids)

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault()
    const params = buildParams({ search: search || undefined })
    router.push(`/contacts?${params.toString()}`)
  }

  // Pagination that keeps the current stage tab, search, and filters
  const gotoPage = (p: number) => {
    const params = buildParams()
    if (p > 1) params.set("page", String(p))
    router.push(`/contacts?${params.toString()}`)
  }

  // Referral partners for the bulk "Refer to Partner" action
  useEffect(() => {
    fetch("/api/referral-partners")
      .then(r => r.json())
      .then(d => { if (Array.isArray(d)) setReferralPartners(d.filter((p: any) => p.isActive)) })
      .catch(() => {})
  }, [])

  const bulkReferToPartner = async (partnerId: string, partnerName: string) => {
    if (!selected.size) return
    if (globalSelectAll) {
      toast({ title: "Select specific contacts to refer (select-all not supported for referrals)", variant: "destructive" })
      return
    }
    if (!confirm(`Assign ${selected.size} lead${selected.size !== 1 ? "s" : ""} to ${partnerName}? They'll get one email with all the leads and see them in their portal.`)) return
    setBulkReferring(true)
    try {
      const res = await fetch("/api/referrals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contactIds: Array.from(selected), partnerId }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "Failed to assign leads")
      toast({
        title: `✅ ${data.referred} lead${data.referred !== 1 ? "s" : ""} assigned to ${partnerName}`,
        description: data.alreadyAssigned > 0 ? `${data.alreadyAssigned} already assigned — skipped` : undefined,
      })
      setSelected(new Set())
      router.refresh()
    } catch (e: any) {
      toast({ title: e.message || "Failed to assign leads", variant: "destructive" })
    } finally { setBulkReferring(false) }
  }

  // Live search: apply automatically 500ms after the user stops typing
  useEffect(() => {
    const t = setTimeout(() => {
      if ((search || "") !== (filters.search || "")) {
        const params = buildParams({ search: search || undefined })
        router.push(`/contacts?${params.toString()}`)
      }
    }, 500)
    return () => clearTimeout(t)
  }, [search])

  const selectedIds = Array.from(selected)

  return (
    <div className="p-4 md:p-6 space-y-4 md:space-y-5 animate-fade-in">
      {showImport && <ImportModal onClose={() => setShowImport(false)} onImported={() => router.refresh()} />}
      {showBulkSMS && <BulkSMSModal contactIds={selectedIds} onClose={() => setShowBulkSMS(false)} />}
      {showBulkEmail && <BulkEmailModal contactIds={selectedIds} tags={tags} onClose={() => setShowBulkEmail(false)} />}
      {showPowerDialer && (
        <PowerDialerModal
          contactIds={Array.from(selected)}
          contacts={contacts.filter(c => selected.has(c.id))}
          contactCount={selected.size}
          onClose={() => { setShowPowerDialer(false); setSelected(new Set()); router.refresh() }}
        />
      )}

      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Contactos</h1>
          <p className="text-gray-500 text-sm mt-0.5">{total.toLocaleString()} total contacts</p>
        </div>
        <div className="flex gap-2 items-center">
          <HelpPanel section="contacts" />
          <Button variant="outline" size="sm" className="gap-2" onClick={() => setShowImport(true)}>
            <Upload className="w-4 h-4" /> Import
          </Button>
          <Button variant="outline" size="sm" className="gap-2">
            <Download className="w-4 h-4" /> Export
          </Button>
          <Button asChild size="sm" className="bg-lofty-600 hover:bg-lofty-700 gap-2">
            <Link href="/contacts/new">
              <Plus className="w-4 h-4" /> Add Contact
            </Link>
          </Button>
        </div>
      </div>

      {/* Pipeline filter tabs — dynamic from DB */}
      <div className="border-b border-gray-200 -mx-6 px-6 overflow-x-auto">
        <div className="flex gap-0 items-end min-w-max">
          {/* All Leads tab */}
          <button onClick={() => goTab("all")}
            className={cn(
              "px-4 py-2.5 text-sm font-medium border-b-2 whitespace-nowrap transition-colors",
              activeTab === "all" ? "border-lofty-600 text-lofty-600" : "border-transparent text-gray-500 hover:text-gray-700"
            )}>
            All Leads
            <span className={cn("ml-1.5 text-xs px-1.5 py-0.5 rounded-full",
              activeTab === "all" ? "bg-lofty-100 text-lofty-700" : "bg-gray-100 text-gray-500")}>
              {total.toLocaleString()}
            </span>
          </button>

          {/* Per-stage tabs */}
          {stages.map(stage => {
            const count = stageCounts[stage.id] ?? 0
            return (
              <button key={stage.id} onClick={() => goTab(stage.id)}
                className={cn(
                  "px-4 py-2.5 text-sm font-medium border-b-2 whitespace-nowrap transition-colors",
                  activeTab === stage.id ? "border-lofty-600 text-lofty-600" : "border-transparent text-gray-500 hover:text-gray-700"
                )}>
                {stage.name}
                {count > 0 && (
                  <span className={cn("ml-1.5 text-xs px-1.5 py-0.5 rounded-full",
                    activeTab === stage.id ? "bg-lofty-100 text-lofty-700" : "bg-gray-100 text-gray-500")}>
                    {count.toLocaleString()}
                  </span>
                )}
              </button>
            )
          })}

          {/* Pipeline settings gear */}
          <button
            onClick={() => setShowPipelineSettings(true)}
            className="ml-2 mb-2 p-1.5 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-lg transition-colors"
            title="Pipeline Settings"
          >
            <Settings2 className="w-4 h-4" />
          </button>
        </div>
      </div>

      {showPipelineSettings && (
        <PipelineSettingsModal
          stages={stages}
          pipelineId={pipelineId}
          onClose={() => setShowPipelineSettings(false)}
          onSaved={updated => { setStages(updated); router.refresh() }}
        />
      )}

      {/* Bulk action bar */}
      {someSelected && (
        <div className="bg-gray-900 text-white rounded-xl px-5 py-3 flex flex-wrap items-center gap-3 shadow-lg">
          <div className="flex items-center gap-2 flex-wrap">
            <CheckSquare className="w-4 h-4" />
            <span className="font-semibold text-sm">
              {globalSelectAll ? `All ${total.toLocaleString()} contacts selected` : `${selected.size} selected`}
            </span>
            {allSelected && !globalSelectAll && total > contacts.length && (
              <button
                onClick={() => setGlobalSelectAll(true)}
                className="text-xs underline text-blue-300 hover:text-blue-100"
              >
                Select all {total.toLocaleString()} contacts
              </button>
            )}
            {globalSelectAll && (
              <button
                onClick={() => setGlobalSelectAll(false)}
                className="text-xs underline text-blue-300 hover:text-blue-100"
              >
                Clear global selection
              </button>
            )}
          </div>
          <div className="w-px h-5 bg-white/20 hidden sm:block" />
          <div className="flex flex-wrap gap-2 ml-auto">
            {/* Move to stage */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button size="sm" className="bg-white/10 hover:bg-white/20 text-white border-white/20 gap-1.5" disabled={bulkMoving}>
                  {bulkMoving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <MoveRight className="w-3.5 h-3.5" />}
                  Move to Stage
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-48">
                {stages.map(s => (
                  <DropdownMenuItem key={s.id} onClick={() => bulkMoveToStage(s.id, s.name)} className="gap-2">
                    <div className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ backgroundColor: s.color }} />
                    {s.name}
                  </DropdownMenuItem>
                ))}
                {stages.length === 0 && (
                  <DropdownMenuItem disabled className="text-gray-400 text-xs">No stages configured</DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>

            {/* Tag contacts */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button size="sm" className="bg-white/10 hover:bg-white/20 text-white border-white/20 gap-1.5" disabled={bulkTagging}>
                  {bulkTagging ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Tag className="w-3.5 h-3.5" />}
                  Tag
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-48 max-h-64 overflow-y-auto">
                {tags.length > 0 ? tags.map((t: any) => (
                  <DropdownMenuItem key={t.id} onClick={() => bulkApplyTag(t.id, t.name)} className="gap-2">
                    <div className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ backgroundColor: t.color || "#6366F1" }} />
                    {t.name}
                  </DropdownMenuItem>
                )) : (
                  <DropdownMenuItem disabled className="text-gray-400 text-xs">No tags created yet</DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>

            {/* Refer to Partner */}
            {referralPartners.length > 0 && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button size="sm" className="bg-white/10 hover:bg-white/20 text-white border-white/20 gap-1.5" disabled={bulkReferring}>
                    {bulkReferring ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Handshake className="w-3.5 h-3.5" />}
                    Refer to Partner
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="w-56">
                  {referralPartners.map(p => (
                    <DropdownMenuItem key={p.id} onClick={() => bulkReferToPartner(p.id, p.name)} className="gap-2">
                      <Handshake className="w-3.5 h-3.5 text-lofty-600 flex-shrink-0" />
                      <span className="text-sm truncate">{p.name}{p.brokerage ? ` — ${p.brokerage}` : ""}</span>
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            )}

            {/* Enroll in Smart Plan */}
            {smartPlans.length > 0 && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button size="sm" className="bg-white/10 hover:bg-white/20 text-white border-white/20 gap-1.5" disabled={bulkEnrolling}>
                    {bulkEnrolling ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Zap className="w-3.5 h-3.5" />}
                    Enroll in Plan
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="w-64 max-h-72 overflow-y-auto">
                  {smartPlans.map((plan) => (
                    <DropdownMenuItem key={plan.id} onClick={() => bulkEnrollPlan(plan.id, plan.name)} className="gap-2">
                      <Zap className="w-3.5 h-3.5 text-yellow-500 flex-shrink-0" />
                      <span className="text-sm truncate">{plan.name}</span>
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            )}

            <Button
              size="sm"
              onClick={() => setShowPowerDialer(true)}
              className="bg-green-500 hover:bg-green-600 text-white gap-1.5"
            >
              <PhoneCall className="w-3.5 h-3.5" /> Power Dial
            </Button>
            <Button
              size="sm"
              onClick={() => setShowBulkSMS(true)}
              className="bg-white/10 hover:bg-white/20 text-white border-white/20 gap-1.5"
            >
              <MessageSquare className="w-3.5 h-3.5" /> Bulk Text
            </Button>
            <Button
              size="sm"
              onClick={() => setShowBulkEmail(true)}
              className="bg-white/10 hover:bg-white/20 text-white border-white/20 gap-1.5"
            >
              <Mail className="w-3.5 h-3.5" /> Bulk Email
            </Button>
            <Button
              size="sm"
              onClick={bulkPortalInvite}
              disabled={bulkInviting}
              title="Envía a cada contacto seleccionado su enlace personal para acceder al Portal CASAi"
              className="bg-emerald-500/90 hover:bg-emerald-500 text-white border-white/20 gap-1.5"
            >
              {bulkInviting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Home className="w-3.5 h-3.5" />}
              Invitar al Portal
            </Button>
            <Button
              size="sm"
              onClick={bulkDeleteContacts}
              disabled={bulkDeleting}
              className="bg-red-500 hover:bg-red-600 text-white gap-1.5"
            >
              {bulkDeleting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
              Delete
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => { setSelected(new Set()); setGlobalSelectAll(false) }}
              className="text-white/60 hover:text-white hover:bg-white/10"
            >
              <X className="w-4 h-4" />
            </Button>
          </div>
        </div>
      )}

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-2">
        {/* Search */}
        <form onSubmit={handleSearch} className="relative flex-1 min-w-0 sm:min-w-60">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
          <Input
            placeholder="Search by name, email, phone..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9 h-9"
          />
        </form>

        {/* One-click shortcut: fresh Facebook leads still in New Leads */}
        {(() => {
          const newLeadsStage = stages.find(s => /new\s*lead/i.test(s.name))
          if (!newLeadsStage) return null
          const isActive = filters.source === "FACEBOOK" && activeTab === newLeadsStage.id
          return (
            <button
              onClick={() => {
                if (isActive) { router.push("/contacts"); return }
                const params = buildParams({ source: "FACEBOOK", tab: newLeadsStage.id })
                router.push(`/contacts?${params.toString()}`)
              }}
              title="Show only Facebook leads still in the New Leads stage"
              className={cn(
                "h-9 px-3 rounded-lg text-sm font-semibold border flex items-center gap-1.5 whitespace-nowrap transition-colors",
                isActive
                  ? "bg-[#1877F2] text-white border-[#1877F2]"
                  : "bg-[#E7F0FF] text-[#1877F2] border-[#c8ddfb] hover:bg-[#d8e8fd]"
              )}
            >
              🔵 New Facebook leads
              {isActive && <X className="w-3.5 h-3.5" />}
            </button>
          )
        })()}

        {/* Two-step filter: category → value */}
        <div className="flex gap-2 items-center">
          {/* Step 1: what to filter by */}
          <Select
            value={filterCategory || "none"}
            onValueChange={(v) => {
              if (v === "none") { clearAllFilters(); return }
              if (v !== filterCategory) {
                // Clear existing filter value when switching category
                const params = buildParams({ source: undefined, status: undefined, statusNot: undefined, tags: undefined, tagMode: undefined })
                router.push(`/contacts?${params.toString()}`)
              }
              setFilterCategory(v)
            }}
          >
            <SelectTrigger className={cn("w-36 h-9", hasActiveFilter && "border-lofty-500 text-lofty-700 bg-lofty-50")}>
              <SelectValue placeholder="Filter by..." />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">All leads</SelectItem>
              <SelectItem value="source">Source</SelectItem>
              <SelectItem value="status">Status</SelectItem>
              <SelectItem value="tag">Tag</SelectItem>
            </SelectContent>
          </Select>

          {/* Step 2: the specific value */}
          {filterCategory === "source" && (
            <Select value={filters.source || "ALL"} onValueChange={(v) => updateFilter("source", v)}>
              <SelectTrigger className="w-44 h-9">
                <SelectValue placeholder="Select source..." />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Sources</SelectItem>
                {SOURCES.map((s) => (
                  <SelectItem key={s} value={s}>{s.replace(/_/g, " ").toLowerCase().replace(/\b\w/g, c => c.toUpperCase())}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}

          {filterCategory === "status" && (
            <>
              {/* Excluding is its own question, and the one she actually had:
                  "everyone except the leads" cannot be expressed by picking one
                  status, and picking four is not the same list. */}
              <Select
                value={filters.statusNot ? "not" : "is"}
                onValueChange={(v) => {
                  const current = filters.statusNot || filters.status
                  router.push(`/contacts?${buildParams(
                    v === "not" ? { status: undefined, statusNot: current } : { statusNot: undefined, status: current },
                  )}`)
                }}
              >
                <SelectTrigger className="w-32 h-9"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="is">Que sean</SelectItem>
                  <SelectItem value="not">Que NO sean</SelectItem>
                </SelectContent>
              </Select>

              <Select
                value={filters.statusNot || filters.status || "ALL"}
                onValueChange={(v) => {
                  const key = filters.statusNot ? "statusNot" : "status"
                  router.push(`/contacts?${buildParams({ [key]: v !== "ALL" ? v : undefined })}`)
                }}
              >
                <SelectTrigger className="w-44 h-9">
                  <SelectValue placeholder="Select status..." />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">All Statuses</SelectItem>
                  {STATUSES.map((s) => (
                    <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </>
          )}

          {filterCategory === "tag" && (
            <>
              {/* Checkboxes, not a picker. The multi-tag query and
                  toggleTagFilter were both already here and correct — the
                  single Select above them threw the selection away on every
                  click, so picking a second tag replaced the first. */}
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" size="sm" className="h-9 w-56 justify-between font-normal">
                    <span className="truncate">
                      {activeTagIds.length === 0
                        ? "Select tags..."
                        : activeTagIds.length === 1
                        ? tags.find((t: any) => t.id === activeTagIds[0])?.name || "1 tag"
                        : `${activeTagIds.length} tags`}
                    </span>
                    <ChevronDown className="w-4 h-4 opacity-50 flex-shrink-0" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="w-56 max-h-72 overflow-y-auto">
                  {tags.length > 0 ? tags.map((t: any) => (
                    <DropdownMenuCheckboxItem
                      key={t.id}
                      checked={activeTagIds.includes(t.id)}
                      onCheckedChange={() => toggleTagFilter(t.id)}
                      onSelect={e => e.preventDefault()}
                    >
                      <div className="flex items-center gap-2">
                        <div className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: t.color || "#6366F1" }} />
                        {t.name}
                      </div>
                    </DropdownMenuCheckboxItem>
                  )) : (
                    <DropdownMenuItem disabled className="text-gray-400 text-xs">No tags created yet</DropdownMenuItem>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>

              {/* Only means anything once there are two. */}
              {activeTagIds.length > 1 && (
                <Select
                  value={filters.tagMode === "all" ? "all" : "any"}
                  onValueChange={(v) => router.push(`/contacts?${buildParams({ tagMode: v === "all" ? "all" : undefined })}`)}
                >
                  <SelectTrigger className="w-44 h-9"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="any">Con cualquiera</SelectItem>
                    <SelectItem value="all">Con todas</SelectItem>
                  </SelectContent>
                </Select>
              )}
            </>
          )}

          {/* Clear button */}
          {hasActiveFilter && (
            <button
              onClick={clearAllFilters}
              className="h-9 px-2 text-gray-400 hover:text-gray-700 transition-colors"
              title="Clear filter"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Active filter pill */}
      {hasActiveFilter && (
        <div className="flex flex-wrap gap-2 -mt-1">
          {filters.ids && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-amber-100 text-amber-800">
              🔔 {filters.idsLabel || "Desde notificaciones"} · {filters.ids.split(",").filter(Boolean).length}
              <a href="/contacts" className="hover:opacity-70" aria-label="Ver todos los contactos"><X className="w-3 h-3" /></a>
            </span>
          )}
          {filters.source && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-lofty-100 text-lofty-700">
              Source: {filters.source.replace(/_/g, " ").toLowerCase().replace(/\b\w/g, (c: string) => c.toUpperCase())}
              <button onClick={clearAllFilters} className="hover:opacity-70"><X className="w-3 h-3" /></button>
            </span>
          )}
          {(filters.status || filters.statusNot) && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-lofty-100 text-lofty-700">
              {filters.statusNot ? "NO son: " : "Status: "}
              {STATUSES.find(s => s.value === (filters.statusNot || filters.status))?.label || filters.statusNot || filters.status}
              <button onClick={clearAllFilters} className="hover:opacity-70"><X className="w-3 h-3" /></button>
            </span>
          )}
          {activeTagIds.map(tagId => {
            const tag = tags.find((t: any) => t.id === tagId)
            if (!tag) return null
            return (
              <span key={tagId} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium"
                style={{ backgroundColor: (tag.color || "#6366F1") + "20", color: tag.color || "#6366F1" }}>
                Tag: {tag.name}
                <button onClick={clearAllFilters} className="hover:opacity-70"><X className="w-3 h-3" /></button>
              </span>
            )
          })}
        </div>
      )}

      {/* Contact list */}
      <div className="bg-white rounded-xl border border-gray-200 overflow-hidden shadow-sm">

        {contacts.length === 0 ? (
          <div className="py-16 text-center">
            <Users className="w-12 h-12 text-gray-300 mx-auto mb-3" />
            <p className="text-gray-500 font-medium">No contacts found</p>
            <p className="text-gray-400 text-sm mt-1">Try adjusting your filters or add a new contact</p>
            <Button asChild className="mt-4 bg-lofty-600 hover:bg-lofty-700">
              <Link href="/contacts/new"><Plus className="w-4 h-4 mr-2" />Add Contact</Link>
            </Button>
          </div>
        ) : (
          <>
            {/* ── Mobile card view ──────────────────────────────────────── */}
            <div className="md:hidden divide-y divide-gray-100">
              {contacts.map((contact) => {
                const pipelineStage = contact.pipelineLeads?.[0]?.stage
                const lastTouch = contact.lastContacted || contact.updatedAt
                const isBuyer = contact.buyerBudgetMax != null || contact.buyerLocation != null
                const isSeller = contact.sellerAddress != null || contact.sellerEstimatedValue != null
                return (
                  <div
                    key={contact.id}
                    className={cn(
                      "flex items-center gap-3 px-4 py-3 hover:bg-gray-50 transition-colors",
                      selected.has(contact.id) && "bg-lofty-50"
                    )}
                  >
                    <input
                      type="checkbox"
                      checked={selected.has(contact.id)}
                      onChange={() => toggleSelect(contact.id)}
                      className="w-4 h-4 rounded border-gray-300 text-lofty-600 focus:ring-lofty-500 cursor-pointer flex-shrink-0"
                    />
                    <Link href={`/contacts/${contact.id}`} className="flex items-center gap-3 flex-1 min-w-0">
                      <Avatar className="w-10 h-10 flex-shrink-0">
                        <AvatarFallback className="bg-lofty-100 text-lofty-700 text-sm font-semibold">
                          {getInitials(`${contact.firstName} ${contact.lastName}`)}
                        </AvatarFallback>
                      </Avatar>
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold text-gray-900 truncate text-sm">
                          {contact.firstName} {contact.lastName}
                        </p>
                        <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                          {pipelineStage && (
                            <span className="flex items-center gap-1 text-xs text-gray-500">
                              <span className="w-1.5 h-1.5 rounded-full flex-shrink-0" style={{ backgroundColor: pipelineStage.color }} />
                              {pipelineStage.name}
                            </span>
                          )}
                          <span className="text-xs text-gray-400">{relativeTime(lastTouch)}</span>
                          {isBuyer && <span className="text-[10px] px-1.5 py-0 rounded-full bg-blue-100 text-blue-700 font-medium">Buyer</span>}
                          {isSeller && <span className="text-[10px] px-1.5 py-0 rounded-full bg-green-100 text-green-700 font-medium">Seller</span>}
                          {(() => {
                            const sb = sourceBadge(contact.source)
                            const added = addedInfo(contact.createdAt)
                            const inNewStage = !pipelineStage?.name || /new\s*lead/i.test(pipelineStage.name)
                            return (
                              <>
                                <span className="text-[10px] px-1.5 py-0 rounded-full font-medium" style={{ backgroundColor: sb.bg, color: sb.color }}>{sb.label}</span>
                                {added && <span className="text-[10px] text-gray-400">· {added.label}</span>}
                                {added?.isNew && inNewStage && <span className="text-[9px] font-bold px-1 py-0 rounded-full bg-green-100 text-green-700 uppercase tracking-wide">New</span>}
                              </>
                            )
                          })()}
                          {contact.leadReferrals?.[0]?.partner && !["RETURNED"].includes(contact.leadReferrals[0].status) && (
                            <span className={cn(
                              "text-[10px] px-1.5 py-0 rounded-full font-medium",
                              ["CLOSED", "LOST"].includes(contact.leadReferrals[0].status)
                                ? "bg-gray-100 text-gray-500"
                                : "bg-emerald-100 text-emerald-700"
                            )}>
                              🤝 {contact.leadReferrals[0].partner.name}
                            </span>
                          )}
                        </div>
                        {contact.phone && (
                          <a
                            href={`/dialer?contactId=${contact.id}`}
                            onClick={e => e.stopPropagation()}
                            className="text-xs text-green-600 mt-0.5 block"
                          >
                            {contact.phone}
                          </a>
                        )}
                      </div>
                    </Link>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon" className="w-8 h-8 flex-shrink-0">
                          <MoreVertical className="w-4 h-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem asChild>
                          <Link href={`/contacts/${contact.id}`} className="flex items-center gap-2">
                            <Eye className="w-4 h-4" /> View
                          </Link>
                        </DropdownMenuItem>
                        <DropdownMenuItem asChild>
                          <Link href={`/contacts/${contact.id}/edit`} className="flex items-center gap-2">
                            <Edit className="w-4 h-4" /> Edit
                          </Link>
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                          className="text-red-600 flex items-center gap-2"
                          onClick={() => deleteContact(contact.id, `${contact.firstName} ${contact.lastName || ""}`.trim())}
                        >
                          <Trash2 className="w-4 h-4" /> Delete
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                )
              })}
            </div>

            {/* ── Desktop table view ────────────────────────────────────── */}
            <div className="hidden md:block overflow-x-auto">
              {/* Table header */}
              <div className="grid grid-cols-[40px_2.5fr_1.5fr_1fr_1fr_1.2fr_1fr_80px] gap-3 px-4 py-3 bg-gray-50 border-b border-gray-200 text-xs font-semibold text-gray-500 uppercase tracking-wide min-w-[900px]">
                <div className="flex items-center justify-center">
                  <input type="checkbox" checked={allSelected} onChange={toggleAll}
                    className="w-4 h-4 rounded border-gray-300 text-lofty-600 focus:ring-lofty-500 cursor-pointer" />
                </div>
                <div>Name</div>
                <div>Pipeline</div>
                <div>Last Touch</div>
                <div>Communications</div>
                <div>Smart Plan</div>
                <div>Tags</div>
                <div></div>
              </div>
              <div className="divide-y divide-gray-100">
                {contacts.map((contact) => {
                  const isBuyer = contact.buyerBudgetMax != null || contact.buyerLocation != null
                  const isSeller = contact.sellerAddress != null || contact.sellerEstimatedValue != null
                  const pipelineStage = contact.pipelineLeads?.[0]?.stage
                  const enrollment = contact.enrollments?.[0]
                  const lastTouch = contact.lastContacted || contact.updatedAt

                  return (
                    <div
                      key={contact.id}
                      className={cn(
                        "grid grid-cols-[40px_2.5fr_1.5fr_1fr_1fr_1.2fr_1fr_80px] gap-3 px-4 py-3.5 hover:bg-gray-50 transition-colors items-center min-w-[900px]",
                        selected.has(contact.id) && "bg-lofty-50 hover:bg-lofty-50"
                      )}
                    >
                      {/* Checkbox */}
                      <div className="flex items-center justify-center">
                        <input
                          type="checkbox"
                          checked={selected.has(contact.id)}
                          onChange={() => toggleSelect(contact.id)}
                          className="w-4 h-4 rounded border-gray-300 text-lofty-600 focus:ring-lofty-500 cursor-pointer"
                        />
                      </div>

                      {/* Name */}
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Avatar className="w-8 h-8 flex-shrink-0">
                          <AvatarFallback className="bg-lofty-100 text-lofty-700 text-xs font-semibold">
                            {getInitials(`${contact.firstName} ${contact.lastName}`)}
                          </AvatarFallback>
                        </Avatar>
                        <div className="min-w-0">
                          <Link
                            href={`/contacts/${contact.id}`}
                            className="font-medium text-gray-900 hover:text-lofty-600 transition-colors truncate block text-sm"
                          >
                            {contact.firstName} {contact.lastName}
                          </Link>
                          <div className="flex gap-1 mt-0.5 items-center flex-wrap">
                            {isBuyer && <span className="text-[10px] px-1.5 py-0 rounded-full bg-blue-100 text-blue-700 font-medium">Buyer</span>}
                            {isSeller && <span className="text-[10px] px-1.5 py-0 rounded-full bg-green-100 text-green-700 font-medium">Seller</span>}
                            {!isBuyer && !isSeller && <span className="text-[10px] px-1.5 py-0 rounded-full bg-gray-100 text-gray-500 font-medium">{contact.status?.replace(/_/g, " ")}</span>}
                            {(() => {
                              const sb = sourceBadge(contact.source)
                              const added = addedInfo(contact.createdAt)
                              // Only a lead still sitting in "New Leads" is truly new —
                              // once moved to another stage it's been worked, so no NEW badge.
                              const inNewStage = !pipelineStage?.name || /new\s*lead/i.test(pipelineStage.name)
                              return (
                                <>
                                  <span className="text-[10px] px-1.5 py-0 rounded-full font-medium" style={{ backgroundColor: sb.bg, color: sb.color }}>{sb.label}</span>
                                  {added && <span className="text-[10px] text-gray-400">· {added.label}</span>}
                                  {added?.isNew && inNewStage && <span className="text-[9px] font-bold px-1 py-0 rounded-full bg-green-100 text-green-700 uppercase tracking-wide">New</span>}
                                </>
                              )
                            })()}
                          </div>
                        </div>
                      </div>

                      {/* Pipeline */}
                      <div className="min-w-0">
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <button className={cn(
                              "flex items-center gap-1.5 text-sm hover:bg-gray-100 rounded-lg px-1.5 py-1 transition-colors w-full text-left",
                              updatingStage === contact.id && "opacity-50"
                            )}>
                              <div className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: pipelineStage?.color || "#94a3b8" }} />
                              <span className="truncate">{pipelineStage?.name || "Set stage"}</span>
                              <svg className="w-3 h-3 text-gray-400 flex-shrink-0 ml-auto" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" /></svg>
                            </button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="start" className="w-48">
                            {stages.map(s => (
                              <DropdownMenuItem key={s.id} onClick={() => assignStage(contact.id, s.id)} className={cn("flex items-center gap-2", pipelineStage?.id === s.id && "bg-lofty-50")}>
                                <div className="w-2 h-2 rounded-full" style={{ backgroundColor: s.color }} />
                                {s.name}
                              </DropdownMenuItem>
                            ))}
                            {stages.length === 0 && <DropdownMenuItem disabled className="text-gray-400 text-xs">No stages — open Pipeline Settings</DropdownMenuItem>}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>

                      {/* Last Touch */}
                      <div><span className="text-sm text-gray-600">{relativeTime(lastTouch)}</span></div>

                      {/* Communications */}
                      <div className="flex items-center gap-2">
                        <div className="flex items-center gap-1 text-xs text-gray-500">
                          <Phone className="w-3.5 h-3.5 text-gray-400" />
                          <span>{contact._count?.dialerCalls ?? 0}</span>
                        </div>
                        <div className="flex items-center gap-1 text-xs text-gray-500">
                          <Mail className="w-3.5 h-3.5 text-gray-400" />
                          <span>{contact._count?.emails ?? 0}</span>
                        </div>
                        <div className="flex items-center gap-1 text-xs text-gray-500">
                          <MessageSquare className="w-3.5 h-3.5 text-gray-400" />
                          <span>{contact._count?.notes ?? 0}</span>
                        </div>
                      </div>

                      {/* Smart Plan */}
                      <div className="min-w-0">
                        {enrollment ? (
                          <div>
                            <div className="flex items-center gap-1.5">
                              <Zap className="w-3.5 h-3.5 text-amber-500 flex-shrink-0" />
                              <span className="text-sm text-gray-700 truncate">{enrollment.plan?.name}</span>
                            </div>
                            <span className="text-[10px] px-1.5 py-0 rounded-full bg-green-100 text-green-700 font-medium">Running</span>
                          </div>
                        ) : (
                          <span className="text-sm text-gray-400">None</span>
                        )}
                      </div>

                      {/* Tags */}
                      <div className="flex flex-wrap gap-1 items-center">
                        {contact.tags.slice(0, 2).map((ct: any) => (
                          <span key={ct.tagId} className="inline-flex items-center px-1.5 py-0 text-[10px] rounded-full font-medium"
                            style={{ backgroundColor: ct.tag.color + "20", color: ct.tag.color }}>
                            {ct.tag.name}
                          </span>
                        ))}
                        {contact.tags.length > 2 && <span className="text-[10px] text-gray-400">+{contact.tags.length - 2}</span>}
                        {contact.tags.length === 0 && <span className="text-xs text-gray-300">—</span>}
                      </div>

                      {/* Actions */}
                      <div className="flex justify-end">
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon" className="w-8 h-8">
                              <MoreVertical className="w-4 h-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem asChild>
                              <Link href={`/contacts/${contact.id}`} className="flex items-center gap-2"><Eye className="w-4 h-4" /> View</Link>
                            </DropdownMenuItem>
                            <DropdownMenuItem asChild>
                              <Link href={`/contacts/${contact.id}/edit`} className="flex items-center gap-2"><Edit className="w-4 h-4" /> Edit</Link>
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem
                              className="text-red-600 flex items-center gap-2"
                              disabled={deletingContact === contact.id}
                              onClick={() => deleteContact(contact.id, `${contact.firstName} ${contact.lastName || ""}`.trim())}
                            >
                              <Trash2 className="w-4 h-4" /> Delete
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          </>
        )}

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between px-5 py-3 border-t border-gray-100">
            <p className="text-sm text-gray-500">
              Showing {((page - 1) * pageSize) + 1}–{Math.min(page * pageSize, total)} of {total}
            </p>
            <div className="flex gap-1">
              <Button
                variant="outline"
                size="sm"
                disabled={page === 1}
                onClick={() => gotoPage(page - 1)}
              >
                <ChevronLeft className="w-4 h-4" />
              </Button>
              {(() => {
                const start = Math.max(1, Math.min(page - 2, totalPages - 4))
                const end = Math.min(totalPages, start + 4)
                return Array.from({ length: end - start + 1 }, (_, i) => start + i)
              })().map((p) => (
                <Button
                  key={p}
                  variant={p === page ? "default" : "outline"}
                  size="sm"
                  onClick={() => gotoPage(p)}
                  className={p === page ? "bg-lofty-600 hover:bg-lofty-700" : ""}
                >
                  {p}
                </Button>
              ))}
              <Button
                variant="outline"
                size="sm"
                disabled={page === totalPages}
                onClick={() => gotoPage(page + 1)}
              >
                <ChevronRight className="w-4 h-4" />
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
