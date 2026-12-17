"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import {
  PhoneCall,
  Building2, LayoutDashboard, Users, GitBranch, Home,
  CheckSquare, Calendar, FileText,
  Zap, Settings, ChevronLeft, ChevronRight, BarChart3,
  MessageSquare, Bot, Phone, Share2, Key, Globe,
  BellRing, UserCheck, Send, Inbox, ClipboardList, Plug, X, Landmark,
  Wand2, Sparkles, ChevronDown, Mail, TrendingUp, Megaphone, Handshake, Activity, Video, Fingerprint, Tv, Target,
} from "lucide-react"
import { cn } from "@/lib/utils"
import { useState } from "react"

interface NavItem {
  href: string
  icon: React.ElementType
  label: string
  external?: boolean
}

interface NavGroup {
  label: string
  icon: React.ElementType
  items: NavItem[]
}

// Items that always show at the top (no group) — what a realtor uses every day
const topItems: NavItem[] = [
  { href: "/hoy", icon: Phone, label: "Hoy" },
  { href: "/inbox", icon: Inbox, label: "Mensajes" },
]

// Grouped by job, so each thing has one obvious home. Every route still
// exists; this only changes the menu.
const navGroups: NavGroup[] = [
  {
    label: "Contactos",
    icon: Users,
    items: [
      { href: "/contacts", icon: Users, label: "Contactos" },
      { href: "/tasks", icon: CheckSquare, label: "Tareas" },
      { href: "/calendar", icon: Calendar, label: "Calendario" },
      { href: "/dialer", icon: Phone, label: "Marcador" },
    ],
  },
  {
    label: "Negocios",
    icon: Building2,
    items: [
      { href: "/pipeline", icon: GitBranch, label: "Pipeline" },
      { href: "/transactions", icon: FileText, label: "Transacciones" },
      { href: "/metas", icon: Target, label: "Metas" },
      { href: "/properties", icon: Home, label: "Propiedades" },
      { href: "/cma", icon: ClipboardList, label: "CMA" },
      { href: "/open-house", icon: Key, label: "Open House" },
    ],
  },
  {
    label: "Inversionistas",
    icon: TrendingUp,
    items: [
      { href: "/pre-construction", icon: Building2, label: "Preconstrucción" },
      { href: "/investment-advisor", icon: TrendingUp, label: "Asesor de inversión" },
      { href: "/oferta-semanal", icon: TrendingUp, label: "Oferta de inversión semanal" },
    ],
  },
  {
    label: "Seguimiento automático",
    icon: Zap,
    items: [
      { href: "/smart-plans", icon: Zap, label: "Smart Plans" },
      { href: "/campaigns", icon: Send, label: "Campañas de email" },
      { href: "/messages", icon: MessageSquare, label: "Plantillas y SMS masivos" },
      { href: "/property-alerts", icon: BellRing, label: "Alertas de propiedades" },
      { href: "/webinars", icon: Video, label: "Webinars" },
    ],
  },
  {
    label: "Redes y contenido",
    icon: Share2,
    items: [
      { href: "/social", icon: Share2, label: "Redes sociales" },
      { href: "/content-studio", icon: Wand2, label: "Content Studio" },
      { href: "/mi-marca", icon: Fingerprint, label: "Mi Marca" },
    ],
  },
  {
    label: "Anuncios",
    icon: Megaphone,
    items: [
      { href: "/anuncios", icon: Target, label: "Facebook e Instagram Ads" },
      { href: "/ad-studio", icon: Sparkles, label: "Variaciones de anuncios" },
      { href: "/vibe", icon: Tv, label: "Vibe (TV)" },
    ],
  },
  {
    label: "Sofía (IA)",
    icon: Bot,
    items: [
      { href: "/ai-agent", icon: Bot, label: "Sofía y Aria (IA)" },
      { href: "/sofia-zoom", icon: Video, label: "Sofía en Zoom" },
      { href: "/homeowner-agent", icon: UserCheck, label: "Agente de propietarios" },
    ],
  },
  {
    label: "Socios",
    icon: Handshake,
    items: [
      { href: "/partners", icon: Landmark, label: "Loan officers" },
      { href: "/referrals", icon: Handshake, label: "Referidos" },
    ],
  },
  {
    label: "Reportes",
    icon: BarChart3,
    items: [
      { href: "/dashboard", icon: LayoutDashboard, label: "Gráficas" },
      { href: "/reports", icon: BarChart3, label: "Reportes" },
      { href: "/reports/llamadas", icon: PhoneCall, label: "Reporte de llamadas" },
      { href: "/attribution", icon: TrendingUp, label: "Resultados por campaña" },
    ],
  },
  {
    label: "Sitio web",
    icon: Globe,
    items: [
      { href: "/website-builder", icon: Globe, label: "Editor del sitio web" },
      { href: "/site", icon: Home, label: "Mi sitio web", external: true },
      { href: "/portal", icon: Globe, label: "Portal de clientes", external: true },
    ],
  },
  {
    label: "Configuración",
    icon: Settings,
    items: [
      { href: "/settings", icon: Settings, label: "Configuración" },
      { href: "/integrations", icon: Plug, label: "Integraciones" },
      { href: "/health", icon: Activity, label: "Estado del sistema" },
    ],
  },
]

interface SidebarProps {
  mobileOpen?: boolean
  onMobileClose?: () => void
}

export default function Sidebar({ mobileOpen = false, onMobileClose }: SidebarProps) {
  const pathname = usePathname()
  const [collapsed, setCollapsed] = useState(false)

  // Determine which group should be open by default based on current path
  const activeGroup = navGroups.find(g => g.items.some(i => !i.external && (pathname === i.href || pathname.startsWith(i.href))))
  const [openGroups, setOpenGroups] = useState<string[]>(activeGroup ? [activeGroup.label] : ["Contactos"])

  const toggleGroup = (label: string) => {
    setOpenGroups(prev =>
      prev.includes(label) ? prev.filter(l => l !== label) : [...prev, label]
    )
  }

  const isItemActive = (item: NavItem) =>
    !item.external && (pathname === item.href || (item.href !== "/dashboard" && pathname.startsWith(item.href)))

  return (
    <aside
      className={cn(
        "flex flex-col bg-lofty-950 text-white transition-all duration-300 flex-shrink-0",
        "fixed inset-y-0 left-0 z-50 w-64",
        mobileOpen ? "translate-x-0" : "-translate-x-full",
        "md:relative md:translate-x-0 md:z-auto",
        collapsed ? "md:w-16" : "md:w-60"
      )}
    >
      {/* Logo row */}
      <div className={cn(
        "flex items-center h-16 px-4 border-b border-lofty-800 flex-shrink-0",
        collapsed ? "md:justify-center" : "gap-3"
      )}>
        <div className="w-8 h-8 bg-lofty-500 rounded-lg flex items-center justify-center flex-shrink-0">
          <Building2 className="w-5 h-5 text-white" />
        </div>
        <span className="font-bold text-lg md:hidden">Casai</span>
        {!collapsed && <span className="font-bold text-lg hidden md:block">Casai</span>}
        <button onClick={onMobileClose} className="ml-auto p-1.5 hover:bg-lofty-800 rounded-lg md:hidden" aria-label="Close menu">
          <X className="w-4 h-4 text-lofty-300" />
        </button>
      </div>

      {/* Nav */}
      <nav className="flex-1 py-3 overflow-y-auto">
        <ul className="space-y-0.5 px-2">
          {/* Top-level items (Dashboard) */}
          {topItems.map(item => {
            const isActive = isItemActive(item)
            return (
              <li key={item.href}>
                <Link href={item.href} onClick={onMobileClose}
                  className={cn(
                    "flex items-center gap-3 px-3 py-2.5 rounded-lg transition-all duration-150",
                    isActive ? "bg-lofty-600 text-white" : "text-lofty-300 hover:bg-lofty-800 hover:text-white",
                    collapsed && "md:justify-center md:px-2"
                  )}
                  title={collapsed ? item.label : undefined}>
                  <item.icon className="w-5 h-5 flex-shrink-0" />
                  <span className={cn("text-sm font-medium", collapsed && "md:hidden")}>{item.label}</span>
                </Link>
              </li>
            )
          })}

          {/* Grouped items */}
          {navGroups.map(group => {
            const isOpen = openGroups.includes(group.label)
            const hasActive = group.items.some(isItemActive)

            if (collapsed) {
              // Collapsed: show only icons, no groups
              return group.items.map(item => {
                const isActive = isItemActive(item)
                return (
                  <li key={item.href}>
                    <Link href={item.href} target={item.external ? "_blank" : undefined}
                      rel={item.external ? "noopener noreferrer" : undefined}
                      onClick={onMobileClose}
                      className={cn(
                        "flex items-center justify-center px-2 py-2.5 rounded-lg transition-all",
                        isActive ? "bg-lofty-600 text-white" : "text-lofty-300 hover:bg-lofty-800 hover:text-white"
                      )}
                      title={item.label}>
                      <item.icon className="w-5 h-5" />
                    </Link>
                  </li>
                )
              })
            }

            return (
              <li key={group.label}>
                {/* Group header button */}
                <button onClick={() => toggleGroup(group.label)}
                  className={cn(
                    "w-full flex items-center gap-3 px-3 py-2.5 rounded-lg transition-all duration-150 mt-1",
                    hasActive ? "text-white" : "text-lofty-400 hover:text-white hover:bg-lofty-800"
                  )}>
                  <group.icon className="w-5 h-5 flex-shrink-0" />
                  <span className="text-xs font-bold uppercase tracking-wider flex-1 text-left">{group.label}</span>
                  <ChevronDown className={cn("w-3.5 h-3.5 transition-transform flex-shrink-0", isOpen && "rotate-180")} />
                </button>

                {/* Group items */}
                {isOpen && (
                  <ul className="ml-3 pl-3 border-l border-lofty-800 space-y-0.5 mb-1">
                    {group.items.map(item => {
                      const isActive = isItemActive(item)
                      return (
                        <li key={item.href}>
                          <Link href={item.href}
                            target={item.external ? "_blank" : undefined}
                            rel={item.external ? "noopener noreferrer" : undefined}
                            onClick={onMobileClose}
                            className={cn(
                              "flex items-center gap-2.5 px-3 py-2 rounded-lg transition-all duration-150 text-sm",
                              isActive ? "bg-lofty-600 text-white font-medium" : "text-lofty-300 hover:bg-lofty-800 hover:text-white"
                            )}>
                            <item.icon className="w-4 h-4 flex-shrink-0" />
                            <span>{item.label}</span>
                            {item.external && <Globe className="w-3 h-3 ml-auto opacity-50" />}
                          </Link>
                        </li>
                      )
                    })}
                  </ul>
                )}
              </li>
            )
          })}
        </ul>
      </nav>

      {/* Desktop collapse toggle */}
      <button onClick={() => setCollapsed(!collapsed)}
        className="absolute -right-3 top-20 w-6 h-6 bg-lofty-700 border border-lofty-600 rounded-full hidden md:flex items-center justify-center hover:bg-lofty-600 transition-colors z-10">
        {collapsed ? <ChevronRight className="w-3 h-3 text-white" /> : <ChevronLeft className="w-3 h-3 text-white" />}
      </button>

      {!collapsed && (
        <div className="p-4 border-t border-lofty-800 hidden md:block">
          <div className="text-xs text-lofty-400">v1.0.0</div>
        </div>
      )}
    </aside>
  )
}
