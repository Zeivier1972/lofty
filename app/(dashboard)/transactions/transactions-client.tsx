"use client"

import { useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  FileText, Plus, Building, Calendar, DollarSign, TrendingUp, Home, X, Loader2,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent } from "@/components/ui/card"
import { Progress } from "@/components/ui/progress"
import { cn, formatCurrency, formatDate, getStatusColor } from "@/lib/utils"
import HelpPanel from "@/components/help-panel"
import ContactPicker from "@/components/contact-picker"

interface TransactionsClientProps {
  transactions: any[]
  stats: any[]
}

const TYPE_COLORS: Record<string, string> = {
  BUYER: "bg-blue-100 text-blue-700",
  SELLER: "bg-green-100 text-green-700",
  DUAL: "bg-purple-100 text-purple-700",
  LEASE: "bg-yellow-100 text-yellow-700",
  REFERRAL: "bg-orange-100 text-orange-700",
}

function getMilestoneProgress(milestones: any[]): number {
  if (!milestones.length) return 0
  const completed = milestones.filter((m) => m.status === "COMPLETED").length
  return Math.round((completed / milestones.length) * 100)
}

const TX_TYPES = ["BUYER", "SELLER", "DUAL", "LEASE", "REFERRAL"]

export default function TransactionsClient({ transactions, stats }: TransactionsClientProps) {
  const router = useRouter()
  const [activeTab, setActiveTab] = useState<string>("ALL")
  const [year, setYear] = useState<string>("ALL")
  const [showNew, setShowNew] = useState(false)
  const [saving, setSaving] = useState(false)
  const [txList, setTxList] = useState(transactions)
  const [form, setForm] = useState({
    title: "", address: "", city: "", state: "FL", zip: "", type: "BUYER", status: "UNDER_CONTRACT",
    listPrice: "", salePrice: "", commissionPercent: "", closeDate: "", contractDate: "", earnestMoneyDueDate: "",
  })
  const [client, setClient] = useState<{ id: string; firstName: string; lastName: string } | null>(null)

  // Live GCI preview so Catherine sees her commission as she types.
  const gciPreview = (() => {
    const sale = parseFloat(form.salePrice)
    const pct = parseFloat(form.commissionPercent)
    if (!isNaN(sale) && !isNaN(pct)) return Math.round(sale * (pct / 100) * 100) / 100
    return null
  })()

  function setField(key: string, val: string) { setForm(f => ({ ...f, [key]: val })) }

  async function createTransaction() {
    if (!form.title.trim() || !form.address.trim() || !form.city.trim() || !form.zip.trim()) return
    setSaving(true)
    try {
      const res = await fetch("/api/transactions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          listPrice: form.listPrice || undefined,
          salePrice: form.salePrice || undefined,
          commissionPercent: form.commissionPercent || undefined,
          closeDate: form.closeDate || undefined,
          contractDate: form.contractDate || undefined,
          earnestMoneyDueDate: form.earnestMoneyDueDate || undefined,
          contactId: client?.id,
        }),
      })
      const data = await res.json()
      if (data.transaction) {
        router.push(`/transactions/${data.transaction.id}`)
      }
    } finally {
      setSaving(false)
    }
  }

  // A deal's "year" = the year it closed; fall back to when it was created for
  // deals that haven't closed yet (active/pending). Earnings are counted by
  // close date, so "earned in 2026" = commission on deals that closed in 2026.
  const effectiveYear = (t: any): number | null => {
    const d = t.closeDate || t.createdAt
    return d ? new Date(d).getFullYear() : null
  }

  const availableYears = Array.from(
    new Set(txList.map(effectiveYear).filter((y): y is number => y != null))
  ).sort((a, b) => b - a)

  // Filter by the selected year first — every stat and the list below reflect it.
  const yearFiltered = year === "ALL" ? txList : txList.filter((t) => String(effectiveYear(t)) === year)

  const totalVolume = yearFiltered.reduce((sum, t) => sum + (t.salePrice || 0), 0)
  const totalCommission = yearFiltered.reduce((sum, t) => sum + (t.commission || 0), 0)
  const closedCommission = yearFiltered
    .filter((t) => t.status === "CLOSED")
    .reduce((sum, t) => sum + (t.commission || 0), 0)
  const activeCount = yearFiltered.filter(
    (t) => t.status === "ACTIVE_LISTING" || t.status === "UNDER_CONTRACT"
  ).length

  const yearLabel = year === "ALL" ? "(todas)" : year
  const filtered = activeTab === "ALL" ? yearFiltered : yearFiltered.filter((t) => t.status === activeTab)

  const tabs = [
    { key: "ALL", label: "All" },
    { key: "ACTIVE_LISTING", label: "Active" },
    { key: "UNDER_CONTRACT", label: "Under Contract" },
    { key: "CLOSED", label: "Closed" },
    { key: "CANCELLED", label: "Cancelled" },
  ]

  return (
    <div className="p-6 space-y-5 animate-fade-in">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Transacciones</h1>
          <p className="text-gray-500 text-sm mt-0.5">{txList.length} total transactions</p>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={year}
            onChange={(e) => setYear(e.target.value)}
            className="border border-gray-200 rounded-xl px-3 py-1.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-300"
            aria-label="Filtrar por año"
          >
            <option value="ALL">Todos los años</option>
            {availableYears.map((y) => (
              <option key={y} value={String(y)}>{y}</option>
            ))}
          </select>
          <HelpPanel section="transactions" />
          <Button size="sm" onClick={() => setShowNew(true)} className="bg-lofty-600 hover:bg-lofty-700 gap-2">
            <Plus className="w-4 h-4" /> New Transaction
          </Button>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: `Transacciones activas ${yearLabel}`, value: activeCount, icon: Home, color: "text-blue-600 bg-blue-50" },
          { label: `Volumen ${yearLabel}`, value: formatCurrency(totalVolume), icon: TrendingUp, color: "text-purple-600 bg-purple-50" },
          { label: `Comisión total ${yearLabel}`, value: formatCurrency(totalCommission), icon: DollarSign, color: "text-green-600 bg-green-50" },
          { label: `Ganado ${yearLabel} (cerradas)`, value: formatCurrency(closedCommission), icon: DollarSign, color: "text-emerald-600 bg-emerald-50" },
        ].map((stat) => (
          <Card key={stat.label} className="border-0 shadow-sm">
            <CardContent className="p-4 flex items-center gap-3">
              <div className={cn("w-10 h-10 rounded-xl flex items-center justify-center", stat.color.split(" ")[1])}>
                <stat.icon className={cn("w-5 h-5", stat.color.split(" ")[0])} />
              </div>
              <div>
                <p className="text-xl font-bold text-gray-900">{stat.value}</p>
                <p className="text-xs text-gray-500">{stat.label}</p>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Tabs */}
      <div className="flex gap-1 border-b border-gray-200 pb-0">
        {tabs.map((tab) => (
          <button
            key={tab.key}
            onClick={() => setActiveTab(tab.key)}
            className={cn(
              "px-4 py-2 text-sm font-medium border-b-2 transition-colors",
              activeTab === tab.key
                ? "border-lofty-600 text-lofty-600"
                : "border-transparent text-gray-500 hover:text-gray-700"
            )}
          >
            {tab.label}
            <span className="ml-1.5 text-xs text-gray-400">
              ({tab.key === "ALL" ? yearFiltered.length : yearFiltered.filter((t) => t.status === tab.key).length})
            </span>
          </button>
        ))}
      </div>

      {/* Transaction list */}
      <div className="space-y-3">
        {filtered.map((tx) => {
          const progress = getMilestoneProgress(tx.milestones)
          return (
            <Link key={tx.id} href={`/transactions/${tx.id}`}>
              <Card className="border-0 shadow-sm hover:shadow-md transition-shadow cursor-pointer">
                <CardContent className="p-5">
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="font-semibold text-gray-900">{tx.title}</h3>
                        <Badge className={cn("text-xs", TYPE_COLORS[tx.type])}>{tx.type}</Badge>
                        <Badge className={cn("text-xs", getStatusColor(tx.status))}>
                          {tx.status.replace(/_/g, " ")}
                        </Badge>
                      </div>

                      <p className="text-sm text-gray-500 mt-1 flex items-center gap-1">
                        <Building className="w-3.5 h-3.5" />
                        {tx.address}, {tx.city}, {tx.state} {tx.zip}
                      </p>

                      {tx.contact && (
                        <p className="text-sm text-lofty-600 mt-0.5">
                          {tx.contact.firstName} {tx.contact.lastName}
                        </p>
                      )}

                      {/* Milestones progress */}
                      {tx.milestones.length > 0 && (
                        <div className="mt-3">
                          <div className="flex items-center justify-between text-xs text-gray-400 mb-1">
                            <span>Progress</span>
                            <span>{tx.milestones.filter((m: any) => m.status === "COMPLETED").length}/{tx.milestones.length} milestones</span>
                          </div>
                          <Progress value={progress} className="h-1.5" />
                        </div>
                      )}
                    </div>

                    <div className="text-right flex-shrink-0">
                      <p className="text-lg font-bold text-gray-900">
                        {formatCurrency(tx.salePrice || tx.listPrice)}
                      </p>
                      {tx.commission && (
                        <p className="text-sm text-green-600 font-medium">
                          {formatCurrency(tx.commission)} commission
                        </p>
                      )}
                      {tx.closeDate && (
                        <p className="text-xs text-gray-400 mt-1 flex items-center gap-1 justify-end">
                          <Calendar className="w-3 h-3" />
                          Close {formatDate(tx.closeDate)}
                        </p>
                      )}
                      <p className="text-xs text-gray-300 mt-1">{tx._count.documents} docs</p>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </Link>
          )
        })}

        {filtered.length === 0 && (
          <div className="bg-white rounded-xl border border-gray-200 py-16 text-center shadow-sm">
            <FileText className="w-12 h-12 text-gray-300 mx-auto mb-3" />
            <p className="text-gray-500 font-medium">No transactions found</p>
            <Button onClick={() => setShowNew(true)} className="mt-4 bg-lofty-600 hover:bg-lofty-700">
              <Plus className="w-4 h-4 mr-2" /> New Transaction
            </Button>
          </div>
        )}
      </div>

      {/* New Transaction Modal */}
      {showNew && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between p-5 border-b border-gray-100">
              <h2 className="font-semibold text-gray-900">Nueva Transacción</h2>
              <button onClick={() => setShowNew(false)} className="text-gray-400 hover:text-gray-600">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-3">
              <div>
                <label className="text-xs text-gray-500 mb-1 block">Título *</label>
                <input value={form.title} onChange={e => setField("title", e.target.value)} placeholder="ej: 1234 SW 5th St - Compra" className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300" />
              </div>
              <div>
                <label className="text-xs text-gray-500 mb-1 block">Cliente</label>
                {client ? (
                  <div className="flex items-center justify-between border border-blue-200 bg-blue-50 rounded-xl px-3 py-2 text-sm">
                    <span>{client.firstName} {client.lastName}</span>
                    <button type="button" onClick={() => setClient(null)} className="text-gray-400 hover:text-gray-600" aria-label="Quitar cliente"><X className="w-4 h-4" /></button>
                  </div>
                ) : (
                  <ContactPicker onPick={setClient} />
                )}
                <p className="text-[11px] text-gray-400 mt-1">Vincula el cliente para que cuente en tus reportes y reciba el seguimiento post-cierre.</p>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-xs text-gray-500 mb-1 block">Tipo</label>
                  <select value={form.type} onChange={e => { const t = e.target.value; setForm(f => ({ ...f, type: t, status: t === "SELLER" ? "ACTIVE_LISTING" : f.status === "ACTIVE_LISTING" ? "UNDER_CONTRACT" : f.status })) }} className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300">
                    {TX_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
                  </select>
                </div>
                <div>
                  <label className="text-xs text-gray-500 mb-1 block">Estado</label>
                  <select value={form.status} onChange={e => setField("status", e.target.value)} className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300">
                    <option value="ACTIVE_LISTING">Active</option>
                    <option value="UNDER_CONTRACT">Under Contract</option>
                    <option value="PENDING">Pending</option>
                    <option value="CLOSED">Closed</option>
                    <option value="CANCELLED">Cancelled</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="text-xs text-gray-500 mb-1 block">Dirección *</label>
                <input value={form.address} onChange={e => setField("address", e.target.value)} placeholder="1234 SW 5th St" className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300" />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div className="col-span-1">
                  <label className="text-xs text-gray-500 mb-1 block">Ciudad *</label>
                  <input value={form.city} onChange={e => setField("city", e.target.value)} placeholder="Miami" className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300" />
                </div>
                <div>
                  <label className="text-xs text-gray-500 mb-1 block">Estado</label>
                  <input value={form.state} onChange={e => setField("state", e.target.value)} placeholder="FL" className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300" />
                </div>
                <div>
                  <label className="text-xs text-gray-500 mb-1 block">ZIP *</label>
                  <input value={form.zip} onChange={e => setField("zip", e.target.value)} placeholder="33101" className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-xs text-gray-500 mb-1 block">Precio lista</label>
                  <input type="number" value={form.listPrice} onChange={e => setField("listPrice", e.target.value)} placeholder="350000" className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300" />
                </div>
                <div>
                  <label className="text-xs text-gray-500 mb-1 block">Precio de venta / renta</label>
                  <input type="number" value={form.salePrice} onChange={e => setField("salePrice", e.target.value)} placeholder="348000" className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-xs text-gray-500 mb-1 block">Comisión %</label>
                  <input type="number" step="0.01" value={form.commissionPercent} onChange={e => setField("commissionPercent", e.target.value)} placeholder="3" className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300" />
                </div>
                <div>
                  <label className="text-xs text-gray-500 mb-1 block">Fecha cierre</label>
                  <input type="date" value={form.closeDate} onChange={e => setField("closeDate", e.target.value)} className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-xs text-gray-500 mb-1 block">Fecha efectiva del contrato</label>
                  <input type="date" value={form.contractDate} onChange={e => setField("contractDate", e.target.value)} className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300" />
                </div>
                <div>
                  <label className="text-xs text-gray-500 mb-1 block">Escrow vence</label>
                  <input type="date" value={form.earnestMoneyDueDate} onChange={e => setField("earnestMoneyDueDate", e.target.value)} className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300" />
                </div>
              </div>
              {form.status !== "ACTIVE_LISTING" && form.status !== "CLOSED" && form.status !== "CANCELLED" && (
                <p className="text-[11px] text-gray-500 bg-rose-50 border border-rose-100 rounded-xl px-3 py-2">
                  Al crearla se agregan las fechas estándar del contrato de Florida (escrow, inspección, financiamiento, cierre) y recibirás un aviso 2 días antes de cada una.
                </p>
              )}
              {gciPreview != null && (
                <div className="bg-green-50 border border-green-100 rounded-xl px-3 py-2 text-sm text-green-700 font-medium">
                  Comisión estimada (GCI): {formatCurrency(gciPreview)}
                </div>
              )}
            </div>
            <div className="px-5 pb-5 flex gap-2 justify-end">
              <Button variant="ghost" onClick={() => setShowNew(false)}>Cancelar</Button>
              <Button onClick={createTransaction} disabled={saving || !form.title.trim() || !form.address.trim() || !form.city.trim() || !form.zip.trim()} className="bg-lofty-600 hover:bg-lofty-700">
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : "Crear Transacción"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
