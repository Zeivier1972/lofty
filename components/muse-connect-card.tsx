"use client"

import { useEffect, useState } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { useToast } from "@/components/ui/use-toast"

// Settings → Integrations: connect Meta's Muse app to the CRM (custom connector).
export default function MuseConnectCard() {
  const { toast } = useToast()
  const [info, setInfo] = useState<{ connected: boolean; createdAt: string | null } | null>(null)
  const [token, setToken] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const url = typeof window !== "undefined" ? `${window.location.origin}/api/mcp` : "/api/mcp"

  useEffect(() => {
    fetch("/api/muse/token").then(r => r.json()).then(setInfo).catch(() => setInfo({ connected: false, createdAt: null }))
  }, [])

  const create = async () => {
    if (info?.connected && !confirm("Esto crea una clave nueva y la anterior deja de funcionar en Muse. ¿Continuar?")) return
    setBusy(true)
    try {
      const r = await fetch("/api/muse/token", { method: "POST" })
      const d = await r.json()
      if (!r.ok || !d.token) throw new Error()
      setToken(d.token)
      setInfo({ connected: true, createdAt: new Date().toISOString() })
    } catch { toast({ title: "No se pudo crear la clave", variant: "destructive" }) } finally { setBusy(false) }
  }

  const revoke = async () => {
    if (!confirm("Muse dejará de tener acceso al CRM. ¿Desconectar?")) return
    setBusy(true)
    await fetch("/api/muse/token", { method: "DELETE" }).catch(() => {})
    setToken(null)
    setInfo({ connected: false, createdAt: null })
    setBusy(false)
    toast({ title: "Muse desconectado" })
  }

  const copy = (text: string, what: string) => {
    navigator.clipboard?.writeText(text).then(() => toast({ title: `${what} copiado` })).catch(() => {})
  }

  return (
    <Card className="border-0 shadow-sm">
      <CardHeader><CardTitle className="text-base">Conectar Muse (Meta)</CardTitle></CardHeader>
      <CardContent className="space-y-3 text-sm text-gray-700">
        <p>
          Pregúntale a Muse por tu CRM: <em>“¿a quién llamo hoy?”, “¿qué me escribió Ana?”, “anota que Juan quiere 2 cuartos”,
          “recuérdame llamar a Pedro el viernes”, “guarda a esta persona de Marketplace como lead”, “busca rentas en Homestead y escríbeme un post”</em>. Muse puede leer (incluidas las rentas del MLS), agregar notas o tareas y crear leads; <strong>no puede enviar mensajes,
          llamar ni borrar nada</strong>.
        </p>

        <div className="rounded-xl border border-gray-200 p-3 space-y-1">
          <p className="text-xs font-semibold text-gray-500 uppercase">Dirección del servidor (MCP)</p>
          <div className="flex items-center gap-2">
            <code className="text-xs bg-gray-100 px-2 py-1 rounded break-all flex-1">{url}</code>
            <Button size="sm" variant="outline" onClick={() => copy(url, "Dirección")}>Copiar</Button>
          </div>
        </div>

        {token ? (
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 space-y-2">
            <p className="text-xs font-semibold text-amber-800">Tu clave — cópiala ahora, no se vuelve a mostrar</p>
            <div className="flex items-center gap-2">
              <code className="text-xs bg-white px-2 py-1 rounded break-all flex-1">{token}</code>
              <Button size="sm" onClick={() => copy(token, "Clave")}>Copiar</Button>
            </div>
            <p className="text-xs text-amber-800">No la compartas ni la pegues en un chat. En Muse ponla solo donde pide la clave o “bearer token”.</p>
          </div>
        ) : (
          <p className="text-xs text-gray-500">
            {info?.connected
              ? `Conectado — clave creada el ${new Date(info.createdAt!).toLocaleDateString("es")}.`
              : "Todavía no conectado."}
          </p>
        )}

        <ol className="list-decimal pl-5 space-y-1 text-xs text-gray-600">
          <li>Toca <strong>{info?.connected ? "Crear clave nueva" : "Crear clave"}</strong> y copia la clave.</li>
          <li>En la app de Muse: <strong>Configuración → Conectores → Agregar conector personalizado</strong> (o dile a Muse “agrega un conector MCP”).</li>
          <li>Tipo: servidor MCP por HTTP. Pega la dirección de arriba. Autenticación: <strong>Bearer token</strong> → pega la clave.</li>
          <li>Prueba: “¿A quién tengo que llamar hoy en mi CRM?”</li>
        </ol>

        <div className="flex gap-2">
          <Button size="sm" onClick={create} disabled={busy} className="bg-lofty-600 hover:bg-lofty-700 text-white">
            {info?.connected ? "Crear clave nueva" : "Crear clave"}
          </Button>
          {info?.connected && (
            <Button size="sm" variant="outline" onClick={revoke} disabled={busy} className="text-red-600 border-red-200 hover:bg-red-50">
              Desconectar
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  )
}
