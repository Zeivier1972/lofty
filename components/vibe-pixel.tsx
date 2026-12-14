"use client"

import { useEffect } from "react"
import { usePathname } from "next/navigation"

/**
 * Vibe (streaming TV ads) pixel — account pixel id is public, like the Meta one.
 *
 * Only the public website is tracked: CRM screens (rendered inside the
 * dashboard shell, marked data-crm-shell) never load it, so internal pages
 * and contact URLs are not reported to an ad platform. Next.js navigates
 * client-side, so page_view is sent on every route change, not just on load.
 */
const VIBE_PIXEL_ID = "RkHsUR"

declare global {
  interface Window { vbpx?: ((...args: unknown[]) => void) & { queue?: unknown[]; process?: unknown; b?: number } }
}

function ensureLoaded() {
  if (typeof window === "undefined" || window.vbpx) return
  // Vibe's snippet, unrolled: queue calls until https://s.vibe.co/vbpx.js loads.
  const s: any = function (...args: unknown[]) { s.process ? s.process.apply(s, args) : s.queue.push(args) }
  s.queue = []; s.b = Date.now()
  window.vbpx = s
  const t = document.createElement("script")
  t.async = true
  t.src = "https://s.vibe.co/vbpx.js"
  const first = document.getElementsByTagName("script")[0]
  if (first?.parentNode) first.parentNode.insertBefore(t, first)
  else document.head.appendChild(t)
  s("init", VIBE_PIXEL_ID)
}

const onCrmScreen = () => typeof document !== "undefined" && !!document.querySelector("[data-crm-shell]")

/** Send a Vibe event ("lead", …) from a public page. No-op inside the CRM. */
export function trackVibe(event: string) {
  try {
    if (onCrmScreen()) return
    ensureLoaded()
    window.vbpx?.("event", event)
  } catch { /* never break a form over analytics */ }
}

// One page_view per page: effects can run twice for the same path (React
// strict mode, re-mounts), which would double-count visits.
let lastPageView = ""

export default function VibePixel() {
  const pathname = usePathname()
  useEffect(() => {
    if (!pathname || pathname === lastPageView) return
    lastPageView = pathname
    trackVibe("page_view")
  }, [pathname])
  return null
}
