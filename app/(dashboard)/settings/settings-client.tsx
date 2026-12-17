"use client"

import { useState, useEffect, useRef } from "react"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { z } from "zod"
import {
  User, Bell, Shield, Tag, GitBranch, Globe, Save, Loader2,
  Plus, Trash2, Edit, Database, CheckCircle, ExternalLink,
  X, Key, MessageSquare, Mail, Calendar, FileSignature, Home,
  Check, Clock, Copy, Link, Upload, Phone, Voicemail, FileText,
  Send, FlaskConical, ChevronUp, ChevronDown,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Switch } from "@/components/ui/switch"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Separator } from "@/components/ui/separator"
import { Badge } from "@/components/ui/badge"
import { useToast } from "@/components/ui/use-toast"
import { getInitials } from "@/lib/utils"
import { cn } from "@/lib/utils"
import MuseConnectCard from "@/components/muse-connect-card"

const profileSchema = z.object({
  name: z.string().min(1),
  email: z.string().email(),
  phone: z.string().optional(),
  title: z.string().optional(),
  bio: z.string().optional(),
  timezone: z.string().optional(),
})

interface SettingsClientProps {
  user: any
  tags: any[]
  pipelines: any[]
  websiteConfig?: any
}

// ─── Integration connect modal ────────────────────────────────────────────────
const INTEGRATIONS = [
  {
    id: "twilio", name: "Twilio", desc: "SMS & voice calls", icon: MessageSquare, color: "bg-red-500",
    fields: [
      { key: "accountSid", label: "Account SID", placeholder: "ACxxxxxxxxxxxxxxxx" },
      { key: "authToken", label: "Auth Token", placeholder: "Your Twilio auth token", type: "password" },
      { key: "phoneNumber", label: "Twilio Phone Number", placeholder: "+13055550100" },
    ],
  },
  {
    id: "sendgrid", name: "SendGrid", desc: "Email delivery service", icon: Mail, color: "bg-blue-500",
    fields: [
      { key: "apiKey", label: "API Key", placeholder: "SG.xxxxxxxxxxxxxxxx", type: "password" },
      { key: "fromEmail", label: "From Email", placeholder: "noreply@yourdomain.com" },
      { key: "fromName", label: "From Name", placeholder: "Your Name" },
    ],
  },
  {
    id: "google_calendar", name: "Google Calendar", desc: "Sync appointments", icon: Calendar, color: "bg-green-500",
    fields: [
      { key: "clientId", label: "Client ID", placeholder: "Google OAuth Client ID" },
      { key: "clientSecret", label: "Client Secret", placeholder: "Google OAuth Client Secret", type: "password" },
      { key: "calendarId", label: "Calendar ID", placeholder: "primary" },
    ],
  },
  {
    id: "zillow", name: "Zillow", desc: "Import Zillow leads", icon: Home, color: "bg-blue-400",
    fields: [
      { key: "apiKey", label: "Zillow API Key", placeholder: "Your Zillow API key", type: "password" },
      { key: "techConnectKey", label: "Tech Connect Key", placeholder: "Zillow Tech Connect key" },
    ],
  },
  {
    id: "realtor", name: "Realtor.com", desc: "Sync Realtor.com leads", icon: Home, color: "bg-red-600",
    fields: [
      { key: "apiKey", label: "API Key", placeholder: "Realtor.com API key", type: "password" },
      { key: "leadEmail", label: "Lead Email Address", placeholder: "leads@yourdomain.com" },
    ],
  },
  {
    id: "docusign", name: "DocuSign", desc: "Electronic signatures", icon: FileSignature, color: "bg-yellow-500",
    fields: [
      { key: "integrationKey", label: "Integration Key", placeholder: "DocuSign Integration Key" },
      { key: "userId", label: "DocuSign User ID", placeholder: "Your DocuSign user ID" },
      { key: "accountId", label: "Account ID", placeholder: "Your DocuSign account ID" },
    ],
  },
]

function IntegrationModal({ integration, onClose }: { integration: typeof INTEGRATIONS[0]; onClose: () => void }) {
  const [values, setValues] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const { toast } = useToast()
  const Icon = integration.icon

  async function handleSave() {
    setSaving(true)
    try {
      await fetch("/api/settings/integrations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: integration.id, config: values }),
      })
      setSaved(true)
      toast({ title: `${integration.name} connected successfully` })
      setTimeout(onClose, 1200)
    } catch {
      toast({ title: "Failed to save", variant: "destructive" })
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md">
        <div className="flex items-center justify-between p-5 border-b">
          <div className="flex items-center gap-3">
            <div className={cn("w-9 h-9 rounded-xl flex items-center justify-center", integration.color)}>
              <Icon className="w-5 h-5 text-white" />
            </div>
            <div>
              <h2 className="font-bold text-gray-900">Connect {integration.name}</h2>
              <p className="text-xs text-gray-500">{integration.desc}</p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 hover:bg-gray-100 rounded-lg">
            <X className="w-4 h-4 text-gray-500" />
          </button>
        </div>
        <div className="p-5 space-y-4">
          {integration.fields.map(field => (
            <div key={field.key}>
              <Label className="mb-1.5 block">{field.label}</Label>
              <Input
                type={field.type || "text"}
                placeholder={field.placeholder}
                value={values[field.key] || ""}
                onChange={e => setValues(v => ({ ...v, [field.key]: e.target.value }))}
              />
            </div>
          ))}
        </div>
        <div className="flex gap-3 p-5 border-t bg-gray-50 rounded-b-2xl">
          <Button onClick={handleSave} disabled={saving || saved} className="flex-1 bg-lofty-600 hover:bg-lofty-700 gap-2">
            {saved ? <><Check className="w-4 h-4" /> Connected</> : saving ? "Saving..." : <><Key className="w-4 h-4" /> Save Credentials</>}
          </Button>
          <Button onClick={onClose} variant="outline" className="flex-1">Cancel</Button>
        </div>
      </div>
    </div>
  )
}

// ─── Availability Settings component ─────────────────────────────────────────
const DAY_NAMES = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"]

function AvailabilitySettings() {
  const { toast } = useToast()
  const [schedule, setSchedule] = useState([
    { dayOfWeek: 0, startTime: "09:00", endTime: "17:00", isAvailable: false, slotMinutes: 30 },
    { dayOfWeek: 1, startTime: "09:00", endTime: "17:00", isAvailable: true,  slotMinutes: 30 },
    { dayOfWeek: 2, startTime: "09:00", endTime: "17:00", isAvailable: true,  slotMinutes: 30 },
    { dayOfWeek: 3, startTime: "09:00", endTime: "17:00", isAvailable: true,  slotMinutes: 30 },
    { dayOfWeek: 4, startTime: "09:00", endTime: "17:00", isAvailable: true,  slotMinutes: 30 },
    { dayOfWeek: 5, startTime: "09:00", endTime: "17:00", isAvailable: true,  slotMinutes: 30 },
    { dayOfWeek: 6, startTime: "10:00", endTime: "14:00", isAvailable: false, slotMinutes: 30 },
  ])
  const [saving, setSaving] = useState(false)
  const [copied, setCopied] = useState(false)

  useState(() => {
    fetch("/api/appointments/availability")
      .then(r => r.json())
      .then(data => { if (Array.isArray(data) && data.length === 7) setSchedule(data) })
      .catch(() => {})
  })

  const bookingUrl = typeof window !== "undefined" ? `${window.location.origin}/book` : "/book"

  const copyLink = () => {
    navigator.clipboard.writeText(bookingUrl)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const updateDay = (idx: number, field: string, value: any) => {
    setSchedule(s => s.map((d, i) => i === idx ? { ...d, [field]: value } : d))
  }

  const save = async () => {
    setSaving(true)
    try {
      const res = await fetch("/api/appointments/availability", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ schedule }),
      })
      if (!res.ok) throw new Error("Failed")
      toast({ title: "✅ Disponibilidad guardada" })
    } catch {
      toast({ title: "Error al guardar", variant: "destructive" })
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card className="border-0 shadow-sm">
      <CardHeader>
        <CardTitle className="text-base flex items-center gap-2">
          <Clock className="w-4 h-4" />Disponibilidad para Citas
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-5">
        {/* Booking link */}
        <div className="bg-indigo-50 border border-indigo-100 rounded-xl p-4">
          <p className="text-sm font-semibold text-indigo-900 mb-1">Tu enlace de reserva</p>
          <p className="text-xs text-indigo-600 mb-3">Comparte este enlace con clientes para que agenden citas contigo directamente.</p>
          <div className="flex gap-2">
            <div className="flex-1 bg-white border border-indigo-200 rounded-lg px-3 py-2 text-sm text-indigo-700 font-mono truncate">
              {bookingUrl}
            </div>
            <Button size="sm" onClick={copyLink} variant="outline" className="border-indigo-300 text-indigo-700 gap-1.5">
              {copied ? <Check className="w-3.5 h-3.5 text-green-600" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? "Copiado!" : "Copiar"}
            </Button>
            <Button size="sm" asChild className="bg-indigo-600 hover:bg-indigo-700 gap-1.5">
              <a href="/book" target="_blank"><Link className="w-3.5 h-3.5" />Abrir</a>
            </Button>
          </div>
        </div>

        {/* Slot duration */}
        <div>
          <label className="text-sm font-semibold text-gray-700 mb-2 block">Duración de citas</label>
          <div className="flex gap-2">
            {[15, 30, 45, 60].map(min => (
              <button
                key={min}
                onClick={() => setSchedule(s => s.map(d => ({ ...d, slotMinutes: min })))}
                className={`px-4 py-2 rounded-lg text-sm font-medium border transition-colors ${
                  schedule[1]?.slotMinutes === min
                    ? "bg-indigo-600 text-white border-indigo-600"
                    : "border-gray-200 text-gray-700 hover:border-indigo-300"
                }`}
              >
                {min} min
              </button>
            ))}
          </div>
        </div>

        {/* Weekly schedule */}
        <div>
          <label className="text-sm font-semibold text-gray-700 mb-3 block">Horario semanal</label>
          <div className="space-y-2">
            {schedule.map((day, idx) => (
              <div key={idx} className="flex items-center gap-3 p-3 border border-gray-200 rounded-xl">
                <Switch
                  checked={day.isAvailable}
                  onCheckedChange={v => updateDay(idx, "isAvailable", v)}
                />
                <span className="w-24 text-sm font-medium text-gray-700">{DAY_NAMES[day.dayOfWeek]}</span>
                {day.isAvailable ? (
                  <div className="flex items-center gap-2 flex-1">
                    <input
                      type="time"
                      value={day.startTime}
                      onChange={e => updateDay(idx, "startTime", e.target.value)}
                      className="border border-gray-200 rounded-lg px-2 py-1.5 text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
                    />
                    <span className="text-gray-400 text-sm">—</span>
                    <input
                      type="time"
                      value={day.endTime}
                      onChange={e => updateDay(idx, "endTime", e.target.value)}
                      className="border border-gray-200 rounded-lg px-2 py-1.5 text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
                    />
                  </div>
                ) : (
                  <span className="text-sm text-gray-400 flex-1">No disponible</span>
                )}
              </div>
            ))}
          </div>
        </div>

        <Button onClick={save} disabled={saving} className="bg-indigo-600 hover:bg-indigo-700 gap-2">
          {saving ? <><Loader2 className="w-4 h-4 animate-spin" />Guardando...</> : <><Save className="w-4 h-4" />Guardar Disponibilidad</>}
        </Button>
      </CardContent>
    </Card>
  )
}

// ─── Voicemail Templates ──────────────────────────────────────────────────────
type VmTemplate = { id: string; name: string; text: string; audioUrl?: string }

function VoicemailTemplatesPanel() {
  const { toast } = useToast()
  const [templates, setTemplates] = useState<VmTemplate[]>([])
  const [loading, setLoading] = useState(true)
  const [form, setForm] = useState<Partial<VmTemplate> | null>(null)
  const [saving, setSaving] = useState(false)
  const [uploadingAudio, setUploadingAudio] = useState(false)
  const [recording, setRecording] = useState(false)
  const [recordSecs, setRecordSecs] = useState(0)
  const mediaRecorderRef = useRef<MediaRecorder | null>(null)
  const recordChunksRef = useRef<Blob[]>([])

  useEffect(() => {
    fetch("/api/settings/voicemail-templates")
      .then(r => r.json())
      .then(data => { if (Array.isArray(data)) setTemplates(data) })
      .finally(() => setLoading(false))
  }, [])

  useEffect(() => {
    if (!recording) return
    const t = setInterval(() => setRecordSecs(s => s + 1), 1000)
    return () => clearInterval(t)
  }, [recording])

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const mr = new MediaRecorder(stream)
      recordChunksRef.current = []
      mr.ondataavailable = e => { if (e.data.size > 0) recordChunksRef.current.push(e.data) }
      mr.onstop = async () => {
        stream.getTracks().forEach(t => t.stop())
        const blob = new Blob(recordChunksRef.current, { type: "audio/webm" })
        await uploadAudioFile(new File([blob], "voicemail.webm", { type: "audio/webm" }))
      }
      mr.start()
      mediaRecorderRef.current = mr
      setRecording(true)
      setRecordSecs(0)
    } catch {
      toast({ title: "No se pudo acceder al micrófono", variant: "destructive" })
    }
  }

  const stopRecording = () => {
    mediaRecorderRef.current?.stop()
    mediaRecorderRef.current = null
    setRecording(false)
  }

  const uploadAudioFile = async (file: File) => {
    setUploadingAudio(true)
    try {
      const fd = new FormData()
      fd.append("file", file)
      const res = await fetch("/api/upload", { method: "POST", body: fd })
      const data = await res.json()
      if (data.url) setForm(prev => prev ? { ...prev, audioUrl: data.url } : prev)
      else toast({ title: "Error al subir el audio", variant: "destructive" })
    } catch {
      toast({ title: "Error al subir el audio", variant: "destructive" })
    } finally { setUploadingAudio(false) }
  }

  const saveTemplate = async () => {
    if (!form?.name?.trim() || !form?.text?.trim()) return
    setSaving(true)
    try {
      const res = await fetch("/api/settings/voicemail-templates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      })
      const saved = await res.json()
      setTemplates(prev => {
        const idx = prev.findIndex(t => t.id === saved.id)
        if (idx >= 0) { const next = [...prev]; next[idx] = saved; return next }
        return [...prev, saved]
      })
      setForm(null)
      toast({ title: "Mensaje guardado" })
    } catch {
      toast({ title: "Error al guardar", variant: "destructive" })
    } finally { setSaving(false) }
  }

  const deleteTemplate = async (id: string) => {
    if (!confirm("¿Eliminar este mensaje?")) return
    await fetch(`/api/settings/voicemail-templates?id=${id}`, { method: "DELETE" })
    setTemplates(prev => prev.filter(t => t.id !== id))
    toast({ title: "Mensaje eliminado" })
  }

  return (
    <Card className="border-0 shadow-sm">
      <CardHeader>
        <CardTitle className="text-base flex items-center gap-2">
          <Voicemail className="w-4 h-4 text-indigo-600" />
          Voicemail Messages
        </CardTitle>
        <p className="text-sm text-gray-500 mt-1">
          Pre-record messages to drop into voicemails during the power dialer — one click and you move on to the next lead.
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        {loading && (
          <div className="flex items-center gap-2 text-sm text-gray-400">
            <Loader2 className="w-4 h-4 animate-spin" /> Loading messages…
          </div>
        )}

        {/* Saved templates */}
        {!loading && templates.length > 0 && (
          <div className="space-y-3">
            {templates.map(t => (
              <div key={t.id} className="border border-gray-200 rounded-xl p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex-1 min-w-0">
                    <p className="font-semibold text-gray-900 text-sm">{t.name}</p>
                    <p className="text-xs text-gray-500 mt-1 line-clamp-2">{t.text}</p>
                    {t.audioUrl && (
                      <audio src={t.audioUrl} controls className="mt-2 w-full h-9" />
                    )}
                    {!t.audioUrl && (
                      <p className="text-xs text-amber-600 mt-1.5 flex items-center gap-1">
                        <Voicemail className="w-3 h-3" /> No audio recorded — text only (Sofia reads via TTS)
                      </p>
                    )}
                  </div>
                  <div className="flex gap-1 flex-shrink-0">
                    <button
                      onClick={() => setForm({ id: t.id, name: t.name, text: t.text, audioUrl: t.audioUrl })}
                      className="p-1.5 text-gray-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition-colors"
                      title="Edit"
                    >
                      <Edit className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => deleteTemplate(t.id)}
                      className="p-1.5 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors"
                      title="Delete"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {!loading && templates.length === 0 && !form && (
          <div className="text-center py-8 border-2 border-dashed border-gray-200 rounded-xl">
            <Voicemail className="w-8 h-8 text-gray-300 mx-auto mb-2" />
            <p className="text-sm text-gray-500 font-medium">No voicemail messages yet</p>
            <p className="text-xs text-gray-400 mt-1">Add a message below to get started</p>
          </div>
        )}

        {/* Add / Edit form */}
        {form ? (
          <div className="border border-indigo-200 rounded-xl p-5 bg-indigo-50 space-y-4">
            <p className="text-sm font-semibold text-indigo-800">{form.id ? "Edit message" : "New message"}</p>

            <div>
              <Label className="text-xs font-semibold text-gray-700 mb-1 block">Message name</Label>
              <Input
                placeholder="e.g. Standard Colombia voicemail"
                value={form.name || ""}
                onChange={e => setForm(p => p ? { ...p, name: e.target.value } : p)}
                className="bg-white"
              />
            </div>

            <div>
              <Label className="text-xs font-semibold text-gray-700 mb-1 block">Script / text</Label>
              <Textarea
                placeholder="Write the message here — Sofia reads this via text-to-speech if no audio is recorded."
                value={form.text || ""}
                onChange={e => setForm(p => p ? { ...p, text: e.target.value } : p)}
                rows={3}
                className="bg-white resize-none"
              />
            </div>

            <div>
              <Label className="text-xs font-semibold text-gray-700 mb-2 block">Audio recording</Label>
              {form.audioUrl ? (
                <div className="flex items-center gap-3">
                  <audio src={form.audioUrl} controls className="flex-1 h-9" />
                  <button
                    onClick={() => setForm(p => p ? { ...p, audioUrl: undefined } : p)}
                    className="p-1.5 text-red-400 hover:text-red-600 rounded-lg hover:bg-red-50 transition-colors"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ) : uploadingAudio ? (
                <div className="flex items-center gap-2 px-4 py-3 rounded-lg border border-gray-200 bg-white text-sm text-gray-500">
                  <Loader2 className="w-4 h-4 animate-spin text-indigo-600" /> Uploading audio…
                </div>
              ) : recording ? (
                <div className="flex items-center justify-between px-4 py-3 rounded-lg border border-red-300 bg-red-50">
                  <div className="flex items-center gap-3 text-sm text-red-700 font-semibold">
                    <div className="w-2.5 h-2.5 bg-red-500 rounded-full animate-pulse" />
                    Recording… {Math.floor(recordSecs / 60)}:{String(recordSecs % 60).padStart(2, "0")}
                  </div>
                  <Button onClick={stopRecording} size="sm" variant="destructive" className="gap-1.5">
                    <X className="w-3.5 h-3.5" /> Stop
                  </Button>
                </div>
              ) : (
                <div className="flex gap-3">
                  <button
                    onClick={startRecording}
                    className="flex-1 flex items-center justify-center gap-2 px-4 py-3 rounded-lg border-2 border-red-300 bg-white hover:bg-red-50 text-sm text-red-700 font-semibold transition-colors"
                  >
                    <div className="w-2.5 h-2.5 bg-red-500 rounded-full" />
                    Record now
                  </button>
                  <label className="flex-1 flex items-center justify-center gap-2 px-4 py-3 rounded-lg border-2 border-dashed border-gray-300 bg-white hover:border-indigo-400 hover:text-indigo-600 text-sm text-gray-500 cursor-pointer transition-colors">
                    <Upload className="w-4 h-4" /> Upload file
                    <input
                      type="file"
                      accept="audio/*"
                      className="hidden"
                      onChange={e => { if (e.target.files?.[0]) uploadAudioFile(e.target.files[0]) }}
                    />
                  </label>
                </div>
              )}
              <p className="text-xs text-gray-400 mt-2">Accepts .mp3, .wav, .m4a — or record directly from your microphone above.</p>
            </div>

            <div className="flex gap-3">
              <Button
                onClick={saveTemplate}
                disabled={saving || !form.name?.trim() || !form.text?.trim()}
                className="flex-1 bg-indigo-600 hover:bg-indigo-700 text-white gap-2"
              >
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                Save message
              </Button>
              <Button variant="outline" onClick={() => setForm(null)}>Cancel</Button>
            </div>
          </div>
        ) : (
          <button
            onClick={() => setForm({ name: "", text: "" })}
            className="w-full flex items-center justify-center gap-2 py-3 rounded-xl border-2 border-dashed border-gray-300 text-sm text-gray-500 hover:border-indigo-400 hover:text-indigo-700 transition-colors"
          >
            <Plus className="w-4 h-4" /> Add voicemail message
          </button>
        )}
      </CardContent>
    </Card>
  )
}

// ─── Brochures & Documents ───────────────────────────────────────────────────
type Brochure = { id: string; name: string; url: string; description?: string }

function BrochuresPanel() {
  const { toast } = useToast()
  const [brochures, setBrochures] = useState<Brochure[]>([])
  const [loading, setLoading] = useState(true)
  const [form, setForm] = useState<Partial<Brochure> | null>(null)
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)

  useEffect(() => {
    fetch("/api/settings/brochures")
      .then(r => r.json())
      .then(data => { if (Array.isArray(data)) setBrochures(data) })
      .finally(() => setLoading(false))
  }, [])

  const saveBrochure = async () => {
    if (!form?.name?.trim() || !form?.url?.trim()) return
    setSaving(true)
    try {
      const res = await fetch("/api/settings/brochures", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      })
      const saved = await res.json()
      setBrochures(prev => {
        const idx = prev.findIndex(b => b.id === saved.id)
        if (idx >= 0) { const next = [...prev]; next[idx] = saved; return next }
        return [...prev, saved]
      })
      setForm(null)
      toast({ title: "Documento guardado" })
    } catch {
      toast({ title: "Error al guardar", variant: "destructive" })
    } finally { setSaving(false) }
  }

  const deleteBrochure = async (id: string) => {
    if (!confirm("¿Eliminar este documento?")) return
    await fetch(`/api/settings/brochures?id=${id}`, { method: "DELETE" })
    setBrochures(prev => prev.filter(b => b.id !== id))
    toast({ title: "Documento eliminado" })
  }

  const uploadFile = async (file: File) => {
    setUploading(true)
    try {
      const fd = new FormData()
      fd.append("file", file)
      const res = await fetch("/api/upload", { method: "POST", body: fd })
      const data = await res.json()
      if (data.url) setForm(prev => prev ? { ...prev, url: data.url } : prev)
      else toast({ title: "Error al subir el archivo", variant: "destructive" })
    } catch {
      toast({ title: "Error al subir el archivo", variant: "destructive" })
    } finally { setUploading(false) }
  }

  return (
    <Card className="border-0 shadow-sm">
      <CardHeader>
        <CardTitle className="text-base flex items-center gap-2">
          <FileText className="w-4 h-4 text-blue-600" />
          Brochures &amp; Documents
        </CardTitle>
        <p className="text-sm text-gray-500 mt-1">
          Upload PDFs and documents that Sofia can email to leads during AI calls when they ask for information.
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        {loading && (
          <div className="flex items-center gap-2 text-sm text-gray-400">
            <Loader2 className="w-4 h-4 animate-spin" /> Loading…
          </div>
        )}

        {!loading && brochures.length > 0 && (
          <div className="space-y-3">
            {brochures.map(b => (
              <div key={b.id} className="border border-gray-200 rounded-xl p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex-1 min-w-0">
                    <p className="font-semibold text-gray-900 text-sm">{b.name}</p>
                    {b.description && <p className="text-xs text-gray-500 mt-0.5">{b.description}</p>}
                    <a
                      href={b.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs text-blue-600 hover:underline mt-1.5 flex items-center gap-1"
                    >
                      <ExternalLink className="w-3 h-3" /> Ver documento
                    </a>
                  </div>
                  <div className="flex gap-1 flex-shrink-0">
                    <button
                      onClick={() => setForm({ id: b.id, name: b.name, url: b.url, description: b.description })}
                      className="p-1.5 text-gray-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                      title="Edit"
                    >
                      <Edit className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => deleteBrochure(b.id)}
                      className="p-1.5 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors"
                      title="Delete"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {!loading && brochures.length === 0 && !form && (
          <div className="text-center py-8 border-2 border-dashed border-gray-200 rounded-xl">
            <FileText className="w-8 h-8 text-gray-300 mx-auto mb-2" />
            <p className="text-sm text-gray-500 font-medium">No documents yet</p>
            <p className="text-xs text-gray-400 mt-1">Add PDFs or links that Sofia can send to leads during calls</p>
          </div>
        )}

        {form ? (
          <div className="border border-blue-200 rounded-xl p-5 bg-blue-50 space-y-4">
            <p className="text-sm font-semibold text-blue-800">{form.id ? "Edit document" : "Add document"}</p>

            <div>
              <Label className="text-xs font-semibold text-gray-700 mb-1 block">Document name *</Label>
              <Input
                placeholder='e.g. "Inversión Miami 2025" or "Pre-construction Brochure"'
                value={form.name || ""}
                onChange={e => setForm(p => p ? { ...p, name: e.target.value } : p)}
                className="bg-white"
              />
              <p className="text-xs text-gray-400 mt-1">Sofia uses this name to identify the document ("envíame el brochure de pre-construcción")</p>
            </div>

            <div>
              <Label className="text-xs font-semibold text-gray-700 mb-1 block">Description (optional)</Label>
              <Input
                placeholder="Brief description shown in the email to the lead"
                value={form.description || ""}
                onChange={e => setForm(p => p ? { ...p, description: e.target.value } : p)}
                className="bg-white"
              />
            </div>

            <div>
              <Label className="text-xs font-semibold text-gray-700 mb-2 block">File or URL *</Label>
              {form.url ? (
                <div className="flex items-center gap-2 p-3 bg-white border border-gray-200 rounded-lg">
                  <FileText className="w-4 h-4 text-blue-500 flex-shrink-0" />
                  <a href={form.url} target="_blank" rel="noopener noreferrer" className="text-xs text-blue-600 hover:underline flex-1 truncate">
                    {form.url}
                  </a>
                  <button onClick={() => setForm(p => p ? { ...p, url: "" } : p)} className="p-1 text-gray-400 hover:text-red-500 rounded">
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : uploading ? (
                <div className="flex items-center gap-2 px-4 py-3 rounded-lg border border-gray-200 bg-white text-sm text-gray-500">
                  <Loader2 className="w-4 h-4 animate-spin text-blue-600" /> Uploading…
                </div>
              ) : (
                <div className="space-y-2">
                  <Input
                    placeholder="Paste any public PDF or document URL…"
                    value={form.url || ""}
                    onChange={e => setForm(p => p ? { ...p, url: e.target.value } : p)}
                    className="bg-white"
                  />
                  <div className="flex items-center gap-2">
                    <div className="flex-1 h-px bg-gray-200" />
                    <span className="text-xs text-gray-400">or</span>
                    <div className="flex-1 h-px bg-gray-200" />
                  </div>
                  <label className="flex items-center justify-center gap-2 px-4 py-3 rounded-lg border-2 border-dashed border-gray-300 bg-white hover:border-blue-400 hover:text-blue-600 text-sm text-gray-500 cursor-pointer transition-colors">
                    <Upload className="w-4 h-4" /> Upload PDF
                    <input
                      type="file"
                      accept=".pdf,application/pdf"
                      className="hidden"
                      onChange={e => { if (e.target.files?.[0]) uploadFile(e.target.files[0]) }}
                    />
                  </label>
                  <p className="text-xs text-gray-400">PDF files up to 10 MB</p>
                </div>
              )}
            </div>

            <div className="flex gap-3">
              <Button
                onClick={saveBrochure}
                disabled={saving || !form.name?.trim() || !form.url?.trim()}
                className="flex-1 bg-blue-600 hover:bg-blue-700 text-white gap-2"
              >
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                Save document
              </Button>
              <Button variant="outline" onClick={() => setForm(null)}>Cancel</Button>
            </div>
          </div>
        ) : (
          <button
            onClick={() => setForm({ name: "", url: "", description: "" })}
            className="w-full flex items-center justify-center gap-2 py-3 rounded-xl border-2 border-dashed border-gray-300 text-sm text-gray-500 hover:border-blue-400 hover:text-blue-700 transition-colors"
          >
            <Plus className="w-4 h-4" /> Add document
          </button>
        )}
      </CardContent>
    </Card>
  )
}

// ─── WhatsApp Test Card ───────────────────────────────────────────────────────
function WhatsAppTestCard() {
  const { toast } = useToast()
  const [phone, setPhone] = useState("")
  const [firstName, setFirstName] = useState("")
  const [tag, setTag] = useState("inversionista")
  const [loading, setLoading] = useState(false)
  const [result, setResult] = useState<{ success?: boolean; method?: string; note?: string; error?: string } | null>(null)

  const INVESTOR_TAGS = [
    { value: "inversionista", label: "inversionista" },
    { value: "inversionista bogota", label: "inversionista bogota" },
    { value: "inversionista_airbnb", label: "inversionista_airbnb" },
    { value: "Investor_colombia", label: "Investor_colombia" },
    { value: "regular", label: "Regular lead (non-investor)" },
  ]

  async function handleSend() {
    if (!phone) return
    setLoading(true)
    setResult(null)
    try {
      const res = await fetch("/api/test/whatsapp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone, firstName, tag }),
      })
      const data = await res.json()
      setResult(data)
      if (data.success) {
        toast({ title: "WhatsApp sent!", description: `Delivered to ${phone} via ${data.method}` })
      } else {
        toast({ title: "Failed to send", description: data.error, variant: "destructive" })
      }
    } catch {
      toast({ title: "Error", description: "Network error", variant: "destructive" })
    } finally {
      setLoading(false)
    }
  }

  return (
    <Card className="border-0 shadow-sm border-l-4 border-l-green-500">
      <CardHeader className="pb-3">
        <CardTitle className="text-base flex items-center gap-2">
          <FlaskConical className="w-4 h-4 text-green-600" />
          Test WhatsApp Outreach
        </CardTitle>
        <p className="text-xs text-gray-500">Send a test message exactly as a new investor lead would receive it</p>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label className="text-xs text-gray-600 mb-1 block">Phone number</Label>
            <Input
              placeholder="+1 786 290 5831"
              value={phone}
              onChange={e => setPhone(e.target.value)}
              className="text-sm"
            />
          </div>
          <div>
            <Label className="text-xs text-gray-600 mb-1 block">First name (for template)</Label>
            <Input
              placeholder="Catherine"
              value={firstName}
              onChange={e => setFirstName(e.target.value)}
              className="text-sm"
            />
          </div>
        </div>
        <div>
          <Label className="text-xs text-gray-600 mb-1 block">Simulate lead tag</Label>
          <select
            value={tag}
            onChange={e => setTag(e.target.value)}
            className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm bg-white"
          >
            {INVESTOR_TAGS.map(t => (
              <option key={t.value} value={t.value}>{t.value === "regular" ? "Regular lead (non-investor → SMS)" : t.label}</option>
            ))}
          </select>
        </div>
        <Button onClick={handleSend} disabled={loading || !phone} className="bg-green-600 hover:bg-green-700 text-white w-full">
          {loading ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Send className="w-4 h-4 mr-2" />}
          Send Test WhatsApp
        </Button>
        {result && (
          <div className={`rounded-lg p-3 text-xs ${result.success ? "bg-green-50 text-green-800 border border-green-200" : "bg-red-50 text-red-800 border border-red-200"}`}>
            {result.success ? (
              <>
                <p className="font-semibold mb-1">✅ Sent successfully</p>
                <p><span className="font-medium">Method:</span> {result.method}</p>
                {result.note && <p className="mt-1 text-green-700">{result.note}</p>}
              </>
            ) : (
              <>
                <p className="font-semibold mb-1">❌ Failed</p>
                <p>{result.error}</p>
              </>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  )
}

// ─── Main component ───────────────────────────────────────────────────────────
export default function SettingsClient({ user, tags: initialTags, pipelines: initialPipelines, websiteConfig: initialWebsiteConfig }: SettingsClientProps) {
  const { toast } = useToast()

  // Tags
  const [tags, setTags] = useState(initialTags)
  const [newTagName, setNewTagName] = useState("")
  const [newTagColor, setNewTagColor] = useState("#3B82F6")

  // Automated-SMS kill switch + monthly budget cap (cost control)
  const [smsPaused, setSmsPaused] = useState(false)
  const [smsPauseLoading, setSmsPauseLoading] = useState(true)
  const [smsCap, setSmsCap] = useState<number>(100)
  const [smsCapInput, setSmsCapInput] = useState<string>("100")
  const [smsSpent, setSmsSpent] = useState<number>(0)
  const [smsSent, setSmsSent] = useState<number>(0)
  const [smsCapReached, setSmsCapReached] = useState(false)
  // Clean bounced/failed emails
  const [cleaningEmails, setCleaningEmails] = useState(false)
  const [cleanResult, setCleanResult] = useState<string | null>(null)
  const cleanBouncedEmails = async () => {
    setCleaningEmails(true)
    setCleanResult(null)
    try {
      const res = await fetch("/api/admin/backfill-failed-emails?apply=1")
      const d = await res.json()
      if (!res.ok) throw new Error(d.error || "Error")
      const n = d.contactsFlaggedDoNotEmail ?? 0
      setCleanResult(`✓ ${n} contacto${n === 1 ? "" : "s"} con correo rebotado marcado${n === 1 ? "" : "s"} — no se les enviará más email.`)
      toast({ title: "Correos rebotados limpiados", description: `${n} contactos marcados como no-email.` })
    } catch (e: any) {
      setCleanResult("No se pudo completar. Intenta de nuevo.")
      toast({ title: "Error limpiando correos", description: e.message, variant: "destructive" })
    } finally {
      setCleaningEmails(false)
    }
  }
  useEffect(() => {
    fetch("/api/settings/sms-pause")
      .then(r => r.json())
      .then(d => {
        setSmsPaused(!!d.paused)
        if (typeof d.monthlyCap === "number") { setSmsCap(d.monthlyCap); setSmsCapInput(String(d.monthlyCap)) }
        if (typeof d.spentThisMonth === "number") setSmsSpent(d.spentThisMonth)
        if (typeof d.sentThisMonth === "number") setSmsSent(d.sentThisMonth)
        setSmsCapReached(!!d.capReached)
      })
      .catch(() => {})
      .finally(() => setSmsPauseLoading(false))
  }, [])
  const toggleSmsPause = async (next: boolean) => {
    setSmsPaused(next)
    try {
      const res = await fetch("/api/settings/sms-pause", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ paused: next }),
      })
      if (!res.ok) throw new Error()
      toast({ title: next ? "⏸️ Textos automáticos PAUSADOS" : "▶️ Textos automáticos reactivados" })
    } catch {
      setSmsPaused(!next)
      toast({ title: "No se pudo cambiar — intenta de nuevo", variant: "destructive" })
    }
  }
  const saveSmsCap = async () => {
    const cap = Math.max(0, Number(smsCapInput) || 0)
    setSmsCap(cap)
    try {
      const res = await fetch("/api/settings/sms-pause", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ monthlyCap: cap }),
      })
      if (!res.ok) throw new Error()
      toast({ title: cap > 0 ? `💰 Tope mensual guardado: $${cap}` : "Tope mensual desactivado" })
    } catch {
      toast({ title: "No se pudo guardar el tope — intenta de nuevo", variant: "destructive" })
    }
  }

  // Pipelines
  const [pipelines, setPipelines] = useState(initialPipelines)
  const [editingStage, setEditingStage] = useState<string | null>(null)
  const [editStageName, setEditStageName] = useState("")
  const [editStageColor, setEditStageColor] = useState("")
  const [newStageName, setNewStageName] = useState<Record<string, string>>({})
  const [newStageColor, setNewStageColor] = useState<Record<string, string>>({})
  const [addingTo, setAddingTo] = useState<string | null>(null)
  const [newPipelineName, setNewPipelineName] = useState("")
  const [addingPipeline, setAddingPipeline] = useState(false)

  // Integrations
  const [activeIntegration, setActiveIntegration] = useState<typeof INTEGRATIONS[0] | null>(null)
  const [connectedIntegrations, setConnectedIntegrations] = useState<Set<string>>(new Set())

  useEffect(() => {
    fetch("/api/settings/integrations")
      .then(r => r.json())
      .then(data => {
        if (data && typeof data === "object") {
          setConnectedIntegrations(new Set(Object.keys(data)))
        }
      })
      .catch(() => {})
  }, [])

  // IDX
  const [idxConfig, setIdxConfig] = useState({
    provider: "miami_mls", serverUrl: "", username: "", password: "",
    loginUrl: "https://rets.miami-mls.com/rets/login", mlsId: "",
    autoImport: false, autoAssignSearch: true,
  })
  const [idxSaving, setIdxSaving] = useState(false)
  const [idxConnected, setIdxConnected] = useState(false)
  const [idxTesting, setIdxTesting] = useState(false)
  const [idxSyncing, setIdxSyncing] = useState(false)
  const [idxSyncResult, setIdxSyncResult] = useState<{ created: number; updated: number; errors: number } | null>(null)
  const [idxPropertyCount, setIdxPropertyCount] = useState<number | null>(null)

  // Load IDX config + property count on mount
  useState(() => {
    fetch("/api/settings/idx").then(r => r.json()).then(d => {
      if (d) setIdxConfig(prev => ({ ...prev, ...d }))
    }).catch(() => {})
    fetch("/api/mls/sync").then(r => r.json()).then(d => {
      if (d.activeListings !== undefined) setIdxPropertyCount(d.activeListings)
    }).catch(() => {})
  })

  // Website config
  const [websiteForm, setWebsiteForm] = useState<Record<string, any>>(initialWebsiteConfig || {})
  const [websiteSaving, setWebsiteSaving] = useState(false)

  const saveWebsite = async () => {
    setWebsiteSaving(true)
    try {
      const res = await fetch("/api/settings/website", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(websiteForm),
      })
      if (!res.ok) throw new Error("Failed")
      toast({ title: "Website settings saved" })
    } catch {
      toast({ title: "Error saving website settings", variant: "destructive" })
    } finally {
      setWebsiteSaving(false)
    }
  }

  const { register, handleSubmit, formState: { isSubmitting } } = useForm({
    resolver: zodResolver(profileSchema),
    defaultValues: {
      name: user?.name || "", email: user?.email || "", phone: user?.phone || "",
      title: user?.title || "", bio: user?.bio || "", timezone: user?.timezone || "America/New_York",
    },
  })

  // ── Profile photo ─────────────────────────────────────────────────────────────
  const [photoUrl, setPhotoUrl] = useState<string>((user as any)?.avatar || "")
  const [photoUploading, setPhotoUploading] = useState(false)
  const [photoError, setPhotoError] = useState("")
  const photoInputRef = useRef<HTMLInputElement>(null)

  async function handlePhotoFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    setPhotoError("")
    setPhotoUploading(true)
    try {
      const fd = new FormData()
      fd.append("file", file)
      const res = await fetch("/api/settings/website/upload", { method: "POST", body: fd })
      const data = await res.json()
      if (data.url) {
        setPhotoUrl(data.url)
        await fetch("/api/users/me", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ avatar: data.url }),
        })
        toast({ title: "Photo updated" })
      } else {
        setPhotoError(data.error ?? "Upload failed")
      }
    } catch (err: any) {
      setPhotoError(err?.message ?? "Upload failed")
    } finally {
      setPhotoUploading(false)
      if (photoInputRef.current) photoInputRef.current.value = ""
    }
  }

  // ── Profile ──────────────────────────────────────────────────────────────────
  const saveProfile = async (data: any) => {
    try {
      await fetch("/api/users/me", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      })
      toast({ title: "Profile updated" })
    } catch {
      toast({ title: "Error saving profile", variant: "destructive" })
    }
  }

  // ── Tags ─────────────────────────────────────────────────────────────────────
  const addTag = async () => {
    if (!newTagName.trim()) return
    try {
      const res = await fetch("/api/tags", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: newTagName.trim(), color: newTagColor }),
      })
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        toast({ title: err.error || "Error creating tag", variant: "destructive" })
        return
      }
      const tag = await res.json()
      setTags(t => [...t, tag])
      setNewTagName("")
      toast({ title: `Tag "${tag.name}" created` })
    } catch {
      toast({ title: "Error creating tag", variant: "destructive" })
    }
  }

  const deleteTag = async (id: string) => {
    try {
      await fetch(`/api/tags/${id}`, { method: "DELETE" })
      setTags(t => t.filter(tag => tag.id !== id))
      toast({ title: "Tag deleted" })
    } catch {
      toast({ title: "Error deleting tag", variant: "destructive" })
    }
  }

  // ── Pipeline stages ───────────────────────────────────────────────────────────
  const addStage = async (pipelineId: string) => {
    const name = newStageName[pipelineId]?.trim()
    const color = newStageColor[pipelineId] || "#3B82F6"
    if (!name) return
    try {
      const res = await fetch("/api/pipeline/stages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pipelineId, name, color }),
      })
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        toast({ title: err.error || "Error adding stage", variant: "destructive" })
        return
      }
      const stage = await res.json()
      setPipelines(ps => ps.map(p => p.id === pipelineId ? { ...p, stages: [...p.stages, stage] } : p))
      setNewStageName(s => ({ ...s, [pipelineId]: "" }))
      setAddingTo(null)
      toast({ title: `Stage "${stage.name}" added` })
    } catch {
      toast({ title: "Error adding stage", variant: "destructive" })
    }
  }

  const saveStage = async (stageId: string, pipelineId: string) => {
    try {
      const res = await fetch(`/api/pipeline/stages/${stageId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: editStageName, color: editStageColor }),
      })
      const updated = await res.json()
      setPipelines(ps => ps.map(p => p.id === pipelineId
        ? { ...p, stages: p.stages.map((s: any) => s.id === stageId ? updated : s) }
        : p))
      setEditingStage(null)
      toast({ title: "Stage updated" })
    } catch {
      toast({ title: "Error updating stage", variant: "destructive" })
    }
  }

  // Move a stage up/down and persist the new order for the whole pipeline
  const moveStage = async (pipelineId: string, stageId: string, dir: -1 | 1) => {
    const p = pipelines.find(x => x.id === pipelineId)
    if (!p) return
    const idx = p.stages.findIndex((s: any) => s.id === stageId)
    const j = idx + dir
    if (idx < 0 || j < 0 || j >= p.stages.length) return
    const next = [...p.stages]
    ;[next[idx], next[j]] = [next[j], next[idx]]
    setPipelines(ps => ps.map(x => x.id === pipelineId ? { ...x, stages: next } : x))
    try {
      const res = await fetch("/api/pipeline/stages", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pipelineId, stageIds: next.map((s: any) => s.id) }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error)
    } catch (e: any) {
      toast({ title: e.message || "Error reordering stages", variant: "destructive" })
    }
  }

  const deleteStage = async (stageId: string, pipelineId: string) => {
    if (!confirm("Delete this stage? Leads in this stage will be unassigned.")) return
    try {
      await fetch(`/api/pipeline/stages/${stageId}`, { method: "DELETE" })
      setPipelines(ps => ps.map(p => p.id === pipelineId
        ? { ...p, stages: p.stages.filter((s: any) => s.id !== stageId) }
        : p))
      toast({ title: "Stage deleted" })
    } catch {
      toast({ title: "Error deleting stage", variant: "destructive" })
    }
  }

  const createPipeline = async () => {
    const name = newPipelineName.trim()
    if (!name) return
    try {
      const res = await fetch("/api/pipeline", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      })
      if (!res.ok) {
        toast({ title: "Error creating pipeline", variant: "destructive" })
        return
      }
      const pipeline = await res.json()
      setPipelines(ps => [...ps, pipeline])
      setNewPipelineName("")
      setAddingPipeline(false)
      toast({ title: `Pipeline "${pipeline.name}" created` })
    } catch {
      toast({ title: "Error creating pipeline", variant: "destructive" })
    }
  }

  // ── IDX ───────────────────────────────────────────────────────────────────────
  const saveIdx = async () => {
    setIdxSaving(true)
    try {
      await fetch("/api/settings/idx", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(idxConfig),
      })
      toast({ title: "IDX settings saved" })
    } catch {
      toast({ title: "Error saving IDX settings", variant: "destructive" })
    } finally {
      setIdxSaving(false)
    }
  }

  const testIdxConnection = async () => {
    setIdxTesting(true)
    setIdxConnected(false)
    try {
      const res = await fetch("/api/mls/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(idxConfig),
      })
      const data = await res.json()
      if (data.success) {
        setIdxConnected(true)
        toast({ title: "✅ Conexión exitosa", description: data.message })
      } else {
        toast({ title: "❌ " + data.message, variant: "destructive" })
      }
    } catch {
      toast({ title: "Error de conexión", variant: "destructive" })
    } finally {
      setIdxTesting(false)
    }
  }

  const syncMLSNow = async () => {
    setIdxSyncing(true)
    setIdxSyncResult(null)
    try {
      const res = await fetch("/api/mls/sync", {
        method: "POST",
        headers: { "x-sync-secret": "lofty-mls-sync-2026" },
      })
      const data = await res.json()
      if (data.error) throw new Error(data.error)
      setIdxSyncResult(data)
      setIdxPropertyCount((data.created || 0) + (data.updated || 0))
      toast({
        title: `✅ Sincronización completada`,
        description: `${data.created} nuevas · ${data.updated} actualizadas`,
      })
    } catch (e: any) {
      toast({ title: "Error al sincronizar: " + (e.message || "Unknown"), variant: "destructive" })
    } finally {
      setIdxSyncing(false)
    }
  }

  return (
    <div className="p-6 max-w-4xl animate-fade-in">
      {activeIntegration && (
        <IntegrationModal
          integration={activeIntegration}
          onClose={() => {
            setActiveIntegration(null)
            setConnectedIntegrations(s => { const n = new Set(s); n.add(activeIntegration.id); return n })
          }}
        />
      )}

      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900">Configuración</h1>
        <p className="text-gray-500 text-sm mt-0.5">Manage your account and CRM preferences</p>
      </div>

      <Tabs defaultValue="profile" orientation="vertical" className="flex gap-6">
        <div className="w-48 flex-shrink-0">
          <TabsList className="flex flex-col h-auto bg-transparent p-0 space-y-1">
            {[
              { value: "profile", label: "Profile", icon: User },
              { value: "notifications", label: "Notifications", icon: Bell },
              { value: "availability", label: "Availability", icon: Clock },
              { value: "tags", label: "Tags", icon: Tag },
              { value: "pipeline", label: "Pipeline", icon: GitBranch },
              { value: "idx", label: "IDX / MLS", icon: Database },
              { value: "integrations", label: "Integrations", icon: Globe },
              { value: "website", label: "Website", icon: Globe },
              { value: "dialer", label: "Dialer", icon: Phone },
              { value: "security", label: "Security", icon: Shield },
            ].map(({ value, label, icon: Icon }) => (
              <TabsTrigger key={value} value={value}
                className="w-full justify-start gap-2 px-3 py-2 text-sm data-[state=active]:bg-lofty-50 data-[state=active]:text-lofty-700 rounded-lg">
                <Icon className="w-4 h-4" />{label}
              </TabsTrigger>
            ))}
          </TabsList>
        </div>

        <div className="flex-1 min-w-0">

          {/* Profile */}
          <TabsContent value="profile">
            <Card className="border-0 shadow-sm">
              <CardHeader><CardTitle className="text-base">Profile Information</CardTitle></CardHeader>
              <CardContent>
                <div className="flex items-center gap-4 mb-6">
                  <Avatar className="w-16 h-16">
                    {photoUrl && <AvatarImage src={photoUrl} alt={user?.name || ""} />}
                    <AvatarFallback className="bg-lofty-100 text-lofty-700 text-xl font-bold">
                      {getInitials(user?.name || "U")}
                    </AvatarFallback>
                  </Avatar>
                  <div>
                    <input
                      ref={photoInputRef}
                      type="file"
                      accept="image/*"
                      onChange={handlePhotoFile}
                      className="hidden"
                      disabled={photoUploading}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={photoUploading}
                      onClick={() => photoInputRef.current?.click()}
                    >
                      {photoUploading
                        ? <><Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />Uploading...</>
                        : <><Upload className="w-3.5 h-3.5 mr-1.5" />Change Photo</>}
                    </Button>
                    {photoError && <p className="text-xs text-red-500 mt-1">{photoError}</p>}
                  </div>
                </div>
                <form onSubmit={handleSubmit(saveProfile)} className="space-y-4">
                  <div className="grid grid-cols-2 gap-4">
                    <div><Label>Full Name</Label><Input {...register("name")} className="mt-1" /></div>
                    <div><Label>Email</Label><Input {...register("email")} type="email" className="mt-1" /></div>
                    <div><Label>Phone</Label><Input {...register("phone")} className="mt-1" /></div>
                    <div><Label>Title</Label><Input {...register("title")} className="mt-1" placeholder="Real Estate Agent" /></div>
                  </div>
                  <div><Label>Bio</Label><Textarea {...register("bio")} className="mt-1" rows={3} /></div>
                  <div><Label>Timezone</Label><Input {...register("timezone")} className="mt-1" placeholder="America/New_York" /></div>
                  <Button type="submit" disabled={isSubmitting} className="bg-lofty-600 hover:bg-lofty-700">
                    {isSubmitting ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" />Saving...</> : <><Save className="w-4 h-4 mr-2" />Save Changes</>}
                  </Button>
                </form>
              </CardContent>
            </Card>
          </TabsContent>

          {/* Notifications */}
          <TabsContent value="notifications">
            {/* Budget kill switch — pause all of Sofía's automated texting */}
            <Card className={cn("border-0 shadow-sm mb-4 border-l-4", smsPaused ? "border-l-red-500 bg-red-50" : "border-l-emerald-500")}>
              <CardContent className="p-5 flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-bold text-gray-900 flex items-center gap-2">
                    {smsPaused ? "⏸️ Textos automáticos PAUSADOS" : "📱 Textos automáticos activos"}
                  </p>
                  <p className="text-xs text-gray-500 mt-1 max-w-xl">
                    Pausa <strong>todos los textos automáticos de Sofía</strong> (bienvenidas, seguimientos, drips, alertas y textos por cambio de etapa) para controlar el gasto.
                    Tus <strong>textos manuales</strong> y las respuestas a mensajes entrantes NO se ven afectados. Actívalo de nuevo cuando quieras.
                  </p>
                  {smsPaused && <p className="text-xs text-red-600 font-semibold mt-1.5">⚠️ Sofía no está enviando textos automáticos ahora mismo.</p>}
                </div>
                <div className="flex-shrink-0">
                  {smsPauseLoading
                    ? <Loader2 className="w-5 h-5 animate-spin text-gray-300" />
                    : <Switch checked={smsPaused} onCheckedChange={toggleSmsPause} />}
                </div>
              </CardContent>
              {/* Hard monthly budget cap — auto-pauses automated texts when the
                  month's estimated spend hits the tope. Self-resets each month. */}
              <CardContent className="px-5 pb-5 pt-0 border-t border-gray-100">
                <div className="pt-4">
                  <p className="text-sm font-bold text-gray-900 flex items-center gap-2">💰 Tope de gasto mensual en textos</p>
                  <p className="text-xs text-gray-500 mt-1 max-w-xl">
                    Cuando el gasto estimado del mes llega a este tope, Sofía <strong>deja de enviar textos automáticos</strong> por sí sola hasta el mes siguiente. Pon <strong>0</strong> para no tener tope.
                  </p>
                  <div className="flex items-center gap-2 mt-3">
                    <span className="text-gray-500 text-sm">$</span>
                    <input
                      type="number" min={0} step={10}
                      value={smsCapInput}
                      onChange={e => setSmsCapInput(e.target.value)}
                      className="w-28 border rounded-md px-3 py-1.5 text-sm"
                    />
                    <span className="text-gray-500 text-sm">/ mes</span>
                    <Button size="sm" variant="outline" onClick={saveSmsCap} disabled={Number(smsCapInput) === smsCap}>Guardar tope</Button>
                  </div>
                  <p className="text-xs mt-2.5">
                    <span className={cn("font-semibold", smsCapReached ? "text-red-600" : "text-gray-600")}>
                      Este mes: ~${smsSpent.toFixed(2)} estimado · {smsSent.toLocaleString()} textos enviados
                    </span>
                    {smsCap > 0 && <span className="text-gray-400"> · tope ${smsCap}</span>}
                  </p>
                  {smsCapReached && <p className="text-xs text-red-600 font-semibold mt-1">⚠️ Tope alcanzado — los textos automáticos están en pausa hasta el próximo mes.</p>}
                </div>
              </CardContent>

              {/* Clean bounced/failed emails out of the system */}
              <CardContent className="px-5 pb-5 pt-0 border-t border-gray-100">
                <div className="pt-4">
                  <p className="text-sm font-bold text-gray-900 flex items-center gap-2">📪 Limpiar correos rebotados</p>
                  <p className="text-xs text-gray-500 mt-1 max-w-xl">
                    Marca <strong>no enviar email</strong> a todos los contactos cuyo correo <strong>rebotó o falló de forma permanente</strong> (dirección inválida o inexistente). Dejan de recibir emails; les puedes llamar o textear. Las fallas temporales (límites, tiempos de espera) no se tocan.
                  </p>
                  <div className="flex items-center gap-3 mt-3">
                    <Button size="sm" variant="outline" onClick={cleanBouncedEmails} disabled={cleaningEmails}>
                      {cleaningEmails ? <><Loader2 className="w-4 h-4 animate-spin mr-1.5" /> Limpiando…</> : "Limpiar correos rebotados"}
                    </Button>
                    {cleanResult && <span className="text-xs text-emerald-600 font-semibold">{cleanResult}</span>}
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card className="border-0 shadow-sm">
              <CardHeader><CardTitle className="text-base">Notification Preferences</CardTitle></CardHeader>
              <CardContent className="space-y-4">
                {[
                  { label: "New lead notifications", desc: "Get notified when a new lead is created" },
                  { label: "Task reminders", desc: "Receive reminders for upcoming tasks" },
                  { label: "Appointment alerts", desc: "Alerts before scheduled appointments" },
                  { label: "Pipeline updates", desc: "Notifications when leads move through pipeline" },
                  { label: "Email replies", desc: "When contacts reply to your emails" },
                  { label: "Smart plan updates", desc: "Status updates on automated plans" },
                ].map(item => (
                  <div key={item.label} className="flex items-center justify-between py-2">
                    <div>
                      <p className="text-sm font-medium text-gray-900">{item.label}</p>
                      <p className="text-xs text-gray-500">{item.desc}</p>
                    </div>
                    <Switch defaultChecked />
                  </div>
                ))}
              </CardContent>
            </Card>
          </TabsContent>

          {/* Tags */}
          <TabsContent value="tags">
            <Card className="border-0 shadow-sm">
              <CardHeader><CardTitle className="text-base">Contact Tags</CardTitle></CardHeader>
              <CardContent>
                <div className="flex gap-2 mb-4">
                  <Input placeholder="New tag name..." value={newTagName}
                    onChange={e => setNewTagName(e.target.value)}
                    onKeyDown={e => e.key === "Enter" && addTag()}
                    className="flex-1" />
                  <input type="color" value={newTagColor}
                    onChange={e => setNewTagColor(e.target.value)}
                    className="w-10 h-10 rounded border cursor-pointer" />
                  <Button onClick={addTag} size="sm" className="bg-lofty-600 hover:bg-lofty-700">
                    <Plus className="w-4 h-4 mr-1" />Add
                  </Button>
                </div>
                <div className="flex flex-wrap gap-2">
                  {tags.map(tag => (
                    <div key={tag.id}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm font-medium group"
                      style={{ backgroundColor: tag.color + "20", color: tag.color }}>
                      {tag.name}
                      <button onClick={() => deleteTag(tag.id)}
                        className="w-4 h-4 rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity hover:bg-black/10">
                        <X className="w-2.5 h-2.5" />
                      </button>
                    </div>
                  ))}
                  {tags.length === 0 && <p className="text-sm text-gray-400">No tags yet. Create one above.</p>}
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          {/* Pipeline */}
          <TabsContent value="pipeline">
            <div className="space-y-4">
              {pipelines.length === 0 && (
                <p className="text-sm text-gray-400 text-center py-6">No pipelines yet. Create one below.</p>
              )}
              {pipelines.map(pipeline => (
                <Card key={pipeline.id} className="border-0 shadow-sm">
                  <CardHeader className="pb-3">
                    <div className="flex items-center justify-between">
                      <CardTitle className="text-base">{pipeline.name}</CardTitle>
                      {pipeline.isDefault && <Badge variant="outline" className="text-xs">Default</Badge>}
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-2">
                    {pipeline.stages.map((stage: any) => (
                      <div key={stage.id} className="flex items-center gap-3 p-2.5 bg-gray-50 rounded-lg group">
                        {editingStage === stage.id ? (
                          <>
                            <input type="color" value={editStageColor}
                              onChange={e => setEditStageColor(e.target.value)}
                              className="w-7 h-7 rounded border cursor-pointer flex-shrink-0" />
                            <Input value={editStageName} onChange={e => setEditStageName(e.target.value)}
                              className="flex-1 h-8 text-sm" autoFocus
                              onKeyDown={e => e.key === "Enter" && saveStage(stage.id, pipeline.id)} />
                            <Button size="sm" onClick={() => saveStage(stage.id, pipeline.id)}
                              className="h-7 px-2 bg-lofty-600 hover:bg-lofty-700">
                              <Check className="w-3.5 h-3.5" />
                            </Button>
                            <Button size="sm" variant="ghost" onClick={() => setEditingStage(null)}
                              className="h-7 px-2">
                              <X className="w-3.5 h-3.5" />
                            </Button>
                          </>
                        ) : (
                          <>
                            <div className="w-3 h-3 rounded-full flex-shrink-0" style={{ backgroundColor: stage.color }} />
                            <span className="text-sm flex-1">{stage.name}</span>
                            {/* Always visible (hover-only buttons are unusable on phones) */}
                            <div className="flex gap-1">
                              {(() => {
                                const i = pipeline.stages.findIndex((s: any) => s.id === stage.id)
                                return (
                                  <>
                                    <Button variant="ghost" size="icon" className="w-7 h-7" disabled={i === 0}
                                      title="Move up"
                                      onClick={() => moveStage(pipeline.id, stage.id, -1)}>
                                      <ChevronUp className="w-4 h-4 text-gray-500" />
                                    </Button>
                                    <Button variant="ghost" size="icon" className="w-7 h-7" disabled={i === pipeline.stages.length - 1}
                                      title="Move down"
                                      onClick={() => moveStage(pipeline.id, stage.id, 1)}>
                                      <ChevronDown className="w-4 h-4 text-gray-500" />
                                    </Button>
                                  </>
                                )
                              })()}
                              <Button variant="ghost" size="icon" className="w-7 h-7"
                                onClick={() => { setEditingStage(stage.id); setEditStageName(stage.name); setEditStageColor(stage.color) }}>
                                <Edit className="w-3.5 h-3.5 text-gray-500" />
                              </Button>
                              <Button variant="ghost" size="icon" className="w-7 h-7"
                                onClick={() => deleteStage(stage.id, pipeline.id)}>
                                <Trash2 className="w-3.5 h-3.5 text-red-400" />
                              </Button>
                            </div>
                          </>
                        )}
                      </div>
                    ))}

                    {/* Add stage */}
                    {addingTo === pipeline.id ? (
                      <div className="flex items-center gap-2 p-2 border border-dashed border-lofty-300 rounded-lg bg-lofty-50">
                        <input type="color"
                          value={newStageColor[pipeline.id] || "#3B82F6"}
                          onChange={e => setNewStageColor(s => ({ ...s, [pipeline.id]: e.target.value }))}
                          className="w-7 h-7 rounded border cursor-pointer flex-shrink-0" />
                        <Input
                          placeholder="Stage name..."
                          value={newStageName[pipeline.id] || ""}
                          onChange={e => setNewStageName(s => ({ ...s, [pipeline.id]: e.target.value }))}
                          className="flex-1 h-8 text-sm"
                          autoFocus
                          onKeyDown={e => { if (e.key === "Enter") addStage(pipeline.id); if (e.key === "Escape") setAddingTo(null) }}
                        />
                        <Button size="sm" onClick={() => addStage(pipeline.id)}
                          className="h-7 px-2 bg-lofty-600 hover:bg-lofty-700">
                          <Check className="w-3.5 h-3.5" />
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => setAddingTo(null)} className="h-7 px-2">
                          <X className="w-3.5 h-3.5" />
                        </Button>
                      </div>
                    ) : (
                      <button onClick={() => setAddingTo(pipeline.id)}
                        className="w-full flex items-center gap-2 p-2 text-sm text-lofty-600 hover:bg-lofty-50 rounded-lg transition-colors border border-dashed border-gray-200 hover:border-lofty-300">
                        <Plus className="w-4 h-4" /> Add Stage
                      </button>
                    )}
                  </CardContent>
                </Card>
              ))}

              {/* Create new pipeline */}
              {addingPipeline ? (
                <div className="flex items-center gap-2 p-3 border border-dashed border-lofty-300 rounded-xl bg-lofty-50">
                  <Input
                    placeholder="Pipeline name (e.g. Rental Leads)..."
                    value={newPipelineName}
                    onChange={e => setNewPipelineName(e.target.value)}
                    className="flex-1"
                    autoFocus
                    onKeyDown={e => { if (e.key === "Enter") createPipeline(); if (e.key === "Escape") setAddingPipeline(false) }}
                  />
                  <Button size="sm" onClick={createPipeline} className="bg-lofty-600 hover:bg-lofty-700 gap-1">
                    <Check className="w-3.5 h-3.5" /> Create
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setAddingPipeline(false)}>
                    <X className="w-3.5 h-3.5" />
                  </Button>
                </div>
              ) : (
                <Button variant="outline" onClick={() => setAddingPipeline(true)}
                  className="w-full border-dashed gap-2 text-lofty-600 border-lofty-300 hover:bg-lofty-50">
                  <Plus className="w-4 h-4" /> New Pipeline
                </Button>
              )}
            </div>
          </TabsContent>

          {/* IDX / MLS */}
          <TabsContent value="idx">
            <Card className="border-0 shadow-sm">
              <CardHeader>
                <div className="flex items-center justify-between">
                  <CardTitle className="text-base">IDX / MLS Integration</CardTitle>
                  {idxConnected && (
                    <div className="flex items-center gap-1.5 text-green-600 text-sm font-medium">
                      <CheckCircle className="w-4 h-4" /> Saved
                    </div>
                  )}
                </div>
              </CardHeader>
              <CardContent className="space-y-5">
                {/* Bridge API connected status */}
                <div className="bg-green-50 border border-green-200 rounded-xl p-4 flex items-start gap-3">
                  <div className="w-8 h-8 bg-green-600 rounded-lg flex items-center justify-center flex-shrink-0">
                    <CheckCircle className="w-4 h-4 text-white" />
                  </div>
                  <div>
                    <p className="font-semibold text-green-900 text-sm">Bridge Interactive API — Conectado</p>
                    <p className="text-xs text-green-700 mt-0.5">Miami MLS via Bridge Interactive RESO Web API. Credenciales configuradas en Railway.</p>
                    <p className="text-xs text-green-600 mt-1 font-medium">9 ciudades: Miami · Miami Beach · Doral · Kendall · Coral Gables · Aventura · Sunny Isles · Hialeah · Homestead</p>
                  </div>
                </div>

                <Separator />

                <div className="space-y-3">
                  <p className="text-sm font-medium text-gray-700">Automation</p>
                  {[
                    { key: "autoAssignSearch", label: "Auto-assign search profile on import", desc: "Infer buyer/seller criteria from imported lead data" },
                    { key: "autoImport", label: "Auto-import new IDX leads", desc: "Automatically create contacts from IDX lead captures" },
                  ].map(item => (
                    <div key={item.key} className="flex items-center justify-between">
                      <div>
                        <p className="text-sm text-gray-700">{item.label}</p>
                        <p className="text-xs text-gray-400">{item.desc}</p>
                      </div>
                      <Switch checked={(idxConfig as any)[item.key]}
                        onCheckedChange={v => setIdxConfig(c => ({ ...c, [item.key]: v }))} />
                    </div>
                  ))}
                </div>

                {/* Connection status */}
                {idxConnected && (
                  <div className="flex items-center gap-2 p-3 bg-green-50 border border-green-200 rounded-xl">
                    <div className="w-2 h-2 bg-green-500 rounded-full animate-pulse" />
                    <p className="text-sm font-medium text-green-700">Conectado al MLS correctamente</p>
                  </div>
                )}

                {/* Property count */}
                {idxPropertyCount !== null && (
                  <div className="p-3 bg-blue-50 border border-blue-100 rounded-xl text-sm text-blue-800">
                    <span className="font-bold">{idxPropertyCount.toLocaleString()}</span> propiedades activas en tu base de datos
                  </div>
                )}

                {/* Sync result */}
                {idxSyncResult && (
                  <div className="p-4 bg-green-50 border border-green-200 rounded-xl space-y-1">
                    <p className="text-sm font-semibold text-green-800">✅ Última sincronización:</p>
                    <p className="text-sm text-green-700">{idxSyncResult.created} propiedades nuevas importadas</p>
                    <p className="text-sm text-green-700">{idxSyncResult.updated} propiedades actualizadas</p>
                    {idxSyncResult.errors > 0 && (
                      <p className="text-xs text-orange-600">{idxSyncResult.errors} errores menores (filas omitidas)</p>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap gap-2">
                  <Button onClick={syncMLSNow} disabled={idxSyncing}
                    className="bg-lofty-600 hover:bg-lofty-700 gap-2">
                    {idxSyncing
                      ? <><Loader2 className="w-4 h-4 animate-spin" />Sincronizando propiedades...</>
                      : <><Database className="w-4 h-4" />Sincronizar Propiedades Ahora</>}
                  </Button>
                </div>

                <div className="p-3 bg-gray-50 rounded-xl border border-gray-100">
                  <p className="text-xs font-medium text-gray-600 mb-1">¿Cómo funciona?</p>
                  <ol className="text-xs text-gray-500 space-y-1 list-decimal list-inside">
                    <li>Haz clic en <strong>Sincronizar</strong> para importar listings activos del Miami MLS</li>
                    <li>Se sincronizan hasta 50 propiedades por ciudad en 9 ciudades de Miami</li>
                    <li>Las propiedades aparecen en la sección <strong>Properties</strong> del CRM</li>
                    <li>Los listings vencidos (+24h sin actualizar) se marcan como inactivos automáticamente</li>
                  </ol>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          {/* Integrations */}
          <TabsContent value="integrations">
            <div className="space-y-4">
            <MuseConnectCard />
            <WhatsAppTestCard />
            <Card className="border-0 shadow-sm">
              <CardHeader><CardTitle className="text-base">Integrations</CardTitle></CardHeader>
              <CardContent className="space-y-3">
                {INTEGRATIONS.map(integration => {
                  const Icon = integration.icon
                  const isConnected = connectedIntegrations.has(integration.id)
                  return (
                    <div key={integration.id}
                      className="flex items-center justify-between p-3.5 border border-gray-200 rounded-xl hover:bg-gray-50 transition-colors">
                      <div className="flex items-center gap-3">
                        <div className={cn("w-9 h-9 rounded-xl flex items-center justify-center", integration.color)}>
                          <Icon className="w-4 h-4 text-white" />
                        </div>
                        <div>
                          <p className="font-medium text-gray-900 text-sm">{integration.name}</p>
                          <p className="text-xs text-gray-500">{integration.desc}</p>
                        </div>
                      </div>
                      <Button
                        size="sm"
                        variant={isConnected ? "outline" : "default"}
                        onClick={() => !isConnected && setActiveIntegration(integration)}
                        className={cn(
                          isConnected ? "text-green-700 border-green-300 bg-green-50" : "bg-lofty-600 hover:bg-lofty-700"
                        )}>
                        {isConnected ? <><CheckCircle className="w-3.5 h-3.5 mr-1.5" />Connected</> : "Connect"}
                      </Button>
                    </div>
                  )
                })}
                <div className="flex items-center justify-between p-3.5 border border-gray-200 rounded-xl">
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-xl bg-lofty-600 flex items-center justify-center">
                      <Database className="w-4 h-4 text-white" />
                    </div>
                    <div>
                      <p className="font-medium text-gray-900 text-sm">IDX / MLS</p>
                      <p className="text-xs text-gray-500">Miami MLS property data</p>
                    </div>
                  </div>
                  <Button size="sm" variant="outline"
                    onClick={() => document.querySelector<HTMLButtonElement>('[data-state][value="idx"]')?.click()}
                    className="text-lofty-600 border-lofty-300">
                    Configure →
                  </Button>
                </div>
              </CardContent>
            </Card>
            </div>
          </TabsContent>

          {/* Availability */}
          <TabsContent value="availability">
            <AvailabilitySettings />
          </TabsContent>

          {/* Website */}
          <TabsContent value="website">
            <Card className="border-0 shadow-sm">
              <CardHeader><CardTitle className="text-base">Website Settings</CardTitle></CardHeader>
              <CardContent className="space-y-4">
                <div>
                  <Label>Agent Photo URL</Label>
                  <Input
                    placeholder="https://example.com/catherine-photo.jpg"
                    value={websiteForm.agentPhotoUrl || ""}
                    onChange={e => setWebsiteForm(prev => ({ ...prev, agentPhotoUrl: e.target.value }))}
                    className="mt-1"
                  />
                  <p className="text-xs text-gray-500 mt-1">Photo shown on the public website</p>
                </div>
                <Button onClick={saveWebsite} disabled={websiteSaving} className="bg-lofty-600 hover:bg-lofty-700">
                  {websiteSaving ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" />Saving...</> : <><Save className="w-4 h-4 mr-2" />Save Website Settings</>}
                </Button>
              </CardContent>
            </Card>
          </TabsContent>

          {/* Dialer */}
          <TabsContent value="dialer">
            <div className="space-y-6">
              <VoicemailTemplatesPanel />
              <BrochuresPanel />
            </div>
          </TabsContent>

          {/* Security */}
          <TabsContent value="security">
            <Card className="border-0 shadow-sm">
              <CardHeader><CardTitle className="text-base">Security</CardTitle></CardHeader>
              <CardContent className="space-y-4">
                <div><Label>Current Password</Label><Input type="password" className="mt-1" /></div>
                <div><Label>New Password</Label><Input type="password" className="mt-1" /></div>
                <div><Label>Confirm New Password</Label><Input type="password" className="mt-1" /></div>
                <Button className="bg-lofty-600 hover:bg-lofty-700">
                  <Save className="w-4 h-4 mr-2" />Update Password
                </Button>
              </CardContent>
            </Card>
          </TabsContent>

        </div>
      </Tabs>
    </div>
  )
}
