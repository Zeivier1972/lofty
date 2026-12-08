export const dynamic = "force-dynamic"

import { NextResponse } from "next/server"
import { TOOLS, verifyConnectorToken } from "@/lib/muse-connector"

// MCP server (streamable HTTP, stateless JSON responses) for the Muse custom
// connector. Auth: Authorization: Bearer <key created in Settings → Integrations>.

const PROTOCOL_VERSIONS = ["2025-06-18", "2025-03-26", "2024-11-05"]

const ok = (id: unknown, result: unknown) => ({ jsonrpc: "2.0", id, result })
const fail = (id: unknown, code: number, message: string) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } })

async function handle(msg: any, ctx: { userId: string | null }) {
  const { id, method, params } = msg || {}
  // Notifications (no id) get no response.
  if (id === undefined || id === null) return null
  switch (method) {
    case "initialize": {
      const asked = params?.protocolVersion
      return ok(id, {
        protocolVersion: PROTOCOL_VERSIONS.includes(asked) ? asked : PROTOCOL_VERSIONS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: "catherine-gomez-crm", version: "1.0.0" },
        instructions:
          "CRM de Catherine Gomez (bienes raíces, Miami). Usa 'hoy' para saber a quién contactar, 'buscar_contacto' antes de " +
          "'resumen_contacto', 'agregar_nota' o 'crear_tarea' si el nombre no es único. Cuando alguien pregunte por una " +
          "publicación (por ejemplo en Marketplace) y comparta su teléfono o correo, guárdalo con 'crear_lead'. Para escribir un post de renta usa 'rentas_disponibles' y solo datos reales; " +
          "termina el post con el enlace que devuelve. Para resultados de llamadas usa 'reporte_llamadas'. Responde en español. " +
          "Este conector no puede enviar mensajes, llamar ni borrar nada.",
      })
    }
    case "ping":
      return ok(id, {})
    case "tools/list":
      return ok(id, { tools: TOOLS.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })) })
    case "tools/call": {
      const tool = TOOLS.find(t => t.name === params?.name)
      if (!tool) return fail(id, -32602, `Unknown tool: ${params?.name}`)
      try {
        const data = await tool.run(params?.arguments || {}, ctx)
        const isError = !!(data && typeof data === "object" && "error" in (data as any))
        return ok(id, { content: [{ type: "text", text: JSON.stringify(data) }], isError })
      } catch (e: any) {
        console.error(`[mcp] ${tool.name} failed:`, e?.message)
        return ok(id, { content: [{ type: "text", text: "Error interno al consultar el CRM" }], isError: true })
      }
    }
    default:
      return fail(id, -32601, `Method not found: ${method}`)
  }
}

export async function POST(req: Request) {
  const ctx = await verifyConnectorToken(req.headers.get("authorization"))
  if (!ctx) {
    return NextResponse.json(fail(null, -32001, "Unauthorized"), {
      status: 401, headers: { "WWW-Authenticate": 'Bearer realm="crm"' },
    })
  }
  let body: any
  try { body = await req.json() } catch { return NextResponse.json(fail(null, -32700, "Parse error"), { status: 400 }) }

  if (Array.isArray(body)) {
    const out = (await Promise.all(body.map(m => handle(m, ctx)))).filter(Boolean)
    return out.length ? NextResponse.json(out) : new Response(null, { status: 202 })
  }
  const res = await handle(body, ctx)
  return res ? NextResponse.json(res) : new Response(null, { status: 202 })
}

// No server-initiated stream; stateless server.
export async function GET() {
  return new Response("Method Not Allowed", { status: 405, headers: { Allow: "POST" } })
}

export async function DELETE() {
  return new Response(null, { status: 405, headers: { Allow: "POST" } })
}
