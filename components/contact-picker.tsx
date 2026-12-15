"use client"

import { useEffect, useRef, useState } from "react"

// Type-ahead search over contacts (name, phone, email). Calls onPick with the
// chosen contact and clears itself.
export default function ContactPicker({ onPick }: { onPick: (c: { id: string; firstName: string; lastName: string }) => void }) {
  const [q, setQ] = useState("")
  const [results, setResults] = useState<any[]>([])
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => {
    if (timer.current) clearTimeout(timer.current)
    if (q.trim().length < 2) { setResults([]); return }
    timer.current = setTimeout(async () => {
      const res = await fetch(`/api/contacts?search=${encodeURIComponent(q)}&pageSize=8`).catch(() => null)
      const data = res?.ok ? await res.json() : { contacts: [] }
      setResults(data.contacts || [])
    }, 300)
  }, [q])
  return (
    <div className="relative">
      <input
        value={q}
        onChange={e => setQ(e.target.value)}
        placeholder="Buscar cliente por nombre, teléfono o email"
        aria-label="Buscar cliente"
        className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300"
      />
      {results.length > 0 && (
        <ul className="absolute z-10 mt-1 w-full bg-white border border-gray-200 rounded-xl shadow-lg max-h-60 overflow-auto">
          {results.map(c => (
            <li key={c.id}>
              <button type="button" onClick={() => { onPick(c); setQ(""); setResults([]) }} className="w-full text-left px-3 py-2 text-sm hover:bg-blue-50">
                {c.firstName} {c.lastName} <span className="text-gray-400">{c.phone || c.email || ""}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
