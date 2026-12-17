"use client"

import { useState, useEffect } from "react"
import {
  Facebook, Instagram, Linkedin, Youtube,
  Sparkles, Send, Clock, CheckCircle2, XCircle,
  Plus, Settings, Eye, Heart, MessageCircle, Share2,
  BarChart3, Pencil, Trash2, Calendar, Globe,
  TrendingUp, FileText, DollarSign, Home, Users,
  RefreshCw, ExternalLink, AlertCircle,
  KeyRound,
} from "lucide-react"
import { cn } from "@/lib/utils"
import HelpPanel from "@/components/help-panel"
import PilotVideo from "./pilot-video"
import TikTokPublishDialog from "./tiktok-publish-dialog"
import InstagramBotClient from "../instagram-bot/instagram-bot-client"
import FacebookBotClient from "../facebook-bot/facebook-bot-client"
import CommentsTab from "./comments-tab"

interface SocialAccount {
  id: string
  platform: string
  accountName: string | null
  isConnected: boolean
  pageId: string | null
  updatedAt?: string
}

interface SocialPost {
  id: string
  platform: string
  content: string
  mediaUrl: string | null
  postType: string
  status: string
  scheduledAt: string | null
  publishedAt: string | null
  reach: number | null
  likes: number | null
  comments: number | null
  shares: number | null
  aiGenerated: boolean
  createdAt: string
  updatedAt?: string
  externalId: string | null
  errorMessage: string | null
  account: { accountName: string | null } | null
}

type PlatformStat = { platform: string; posts: number; reach: number; engagement: number }

interface Props {
  accounts: SocialAccount[]
  posts: SocialPost[]
  /** Totals over ALL published posts (the posts list is only the latest 30). */
  stats?: PlatformStat[]
}

const PLATFORMS = [
  { id: "FACEBOOK", label: "Facebook", color: "#1877F2", bg: "bg-blue-600", icon: Facebook, connectUrl: "https://developers.facebook.com/apps" },
  { id: "INSTAGRAM", label: "Instagram", color: "#E1306C", bg: "bg-gradient-to-br from-purple-500 via-pink-500 to-orange-400", icon: Instagram, connectUrl: "https://developers.facebook.com/apps" },
  { id: "TIKTOK", label: "TikTok", color: "#000000", bg: "bg-black", icon: () => <span className="text-xs font-black">TT</span>, connectUrl: "https://developers.tiktok.com" },
  { id: "LINKEDIN", label: "LinkedIn", color: "#0A66C2", bg: "bg-blue-700", icon: Linkedin, connectUrl: "https://developer.linkedin.com" },
  { id: "GOOGLE_BUSINESS", label: "Google Business", color: "#4285F4", bg: "bg-blue-500", icon: Globe, connectUrl: "/api/social/google-business-auth" },
  { id: "YOUTUBE", label: "YouTube", color: "#FF0000", bg: "bg-red-600", icon: Youtube, connectUrl: "https://console.developers.google.com" },
]

const CONTENT_TYPES = [
  { id: "property_showcase", label: "Property Showcase", icon: Home, color: "text-lofty-600" },
  { id: "market_update", label: "Market Update", icon: TrendingUp, color: "text-green-600" },
  { id: "buyer_tips", label: "Buyer Tips", icon: Users, color: "text-blue-600" },
  { id: "seller_tips", label: "Seller Tips", icon: DollarSign, color: "text-amber-600" },
  { id: "neighborhood_spotlight", label: "Neighborhood Spotlight", icon: Globe, color: "text-purple-600" },
  { id: "investment_tip", label: "Investment Tips", icon: BarChart3, color: "text-emerald-600" },
  { id: "success_story", label: "Success Story", icon: CheckCircle2, color: "text-pink-600" },
  { id: "market_stats", label: "Market Stats", icon: FileText, color: "text-orange-600" },
]

const POST_TYPE_LABELS: Record<string, string> = {
  POST: "Post", STORY: "Story", REEL: "Reel/Short", AD: "Ad"
}

export default function SocialClient({ accounts: initialAccounts, posts: initialPosts, stats = [] }: Props) {
  const [accounts, setAccounts] = useState<SocialAccount[]>(initialAccounts)
  const [posts, setPosts] = useState<SocialPost[]>(initialPosts)
  // TikTok posts are published from their own screen (TikTok's Direct Post rules).
  const [tiktokPost, setTiktokPost] = useState<SocialPost | null>(null)
  const [activeTab, setActiveTab] = useState<"composer" | "calendar" | "analytics" | "accounts" | "blog" | "comments" | "keywords">("composer")
  const [botPlatform, setBotPlatform] = useState<"instagram" | "facebook">("instagram")
  const [autoPilotEnabled, setAutoPilotEnabled] = useState(false)
  const [videoEnabled, setVideoEnabled] = useState(true)
  const [autoPilotLoading, setAutoPilotLoading] = useState(false)
  const [runningNow, setRunningNow] = useState(false)
  const [runResult, setRunResult] = useState<{ ok: boolean; posted: number; failed: number; blogPublished?: boolean; error?: string } | null>(null)

  // Load auto-pilot state on mount
  useEffect(() => {
    fetch("/api/social/autopilot-config")
      .then(r => r.json())
      .then(d => {
        setAutoPilotEnabled(d.isEnabled ?? false)
        setVideoEnabled(d.videoEnabled !== false)
      })
      .catch(() => {})
  }, [])

  // Composer state
  const [selectedPlatforms, setSelectedPlatforms] = useState<string[]>(["FACEBOOK"])
  const [postContent, setPostContent] = useState("")
  const [postType, setPostType] = useState("POST")
  const [mediaUrl, setMediaUrl] = useState("")
  const [uploadingMedia, setUploadingMedia] = useState(false)
  const [uploadError, setUploadError] = useState<string | null>(null)
  const uploadMedia = async (f: File) => {
    setUploadingMedia(true); setUploadError(null)
    try {
      const fd = new FormData(); fd.append("file", f)
      const res = await fetch("/api/social/upload-media", { method: "POST", body: fd })
      const d = await res.json().catch(() => ({}))
      if (!res.ok || !d.url) setUploadError(d.error || "No se pudo subir")
      else setMediaUrl(d.url)
    } catch {
      setUploadError("No se pudo subir")
    } finally { setUploadingMedia(false) }
  }
  const [scheduledAt, setScheduledAt] = useState("")
  const [generating, setGenerating] = useState(false)
  const [posting, setPosting] = useState(false)
  const [postNotice, setPostNotice] = useState<{ ok: boolean; text: string } | null>(null)

  // AI generator state
  const [showAIPanel, setShowAIPanel] = useState(false)
  const [aiContentType, setAiContentType] = useState("market_update")
  const [aiDetails, setAiDetails] = useState("")
  const [aiPlatform, setAiPlatform] = useState("FACEBOOK")
  const [generatedContent, setGeneratedContent] = useState("")

  // Blog share state
  const [blogPosts, setBlogPosts] = useState<any[]>([])
  const [blogLoading, setBlogLoading] = useState(false)
  const [sharingBlogId, setSharingBlogId] = useState<string | null>(null)
  const [shareResults, setShareResults] = useState<Record<string, "ok" | "error">>({})

  const loadBlogPosts = async () => {
    setBlogLoading(true)
    try {
      const res = await fetch("/api/blog?limit=20")
      const data = await res.json()
      setBlogPosts(data.posts ?? data ?? [])
    } catch { /* ignore */ } finally {
      setBlogLoading(false)
    }
  }

  const shareBlog = async (blogId: string) => {
    setSharingBlogId(blogId)
    try {
      const res = await fetch("/api/social/share-blog", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ blogId }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      setShareResults(r => ({ ...r, [blogId]: "ok" }))
    } catch {
      setShareResults(r => ({ ...r, [blogId]: "error" }))
    } finally {
      setSharingBlogId(null)
    }
  }

  // Account connect state
  const [connectingPlatform, setConnectingPlatform] = useState<string | null>(null)
  const [connectForm, setConnectForm] = useState({ accountName: "", accessToken: "", pageId: "" })
  const [youtubeBanner, setYoutubeBanner] = useState<{ type: "success" | "error"; msg: string } | null>(null)

  // Read OAuth result from URL params on mount
  useEffect(() => {
    if (typeof window === "undefined") return
    const params = new URLSearchParams(window.location.search)
    const tab = params.get("tab")
    const connected = params.get("youtube_connected")
    const err = params.get("youtube_error")
    const fbConnected = params.get("fb_connected")
    const igConnected = params.get("ig_connected")
    const fbError = params.get("fb_error")
    const gConnected = params.get("google_connected")
    const gError = params.get("google_error")
    if (gConnected === "1" || gError) {
      setActiveTab("accounts")
      setYoutubeBanner(gConnected === "1"
        ? { type: "success", msg: `Google Business conectado.${params.get("google_note") ? " " + params.get("google_note") : ""}` }
        : { type: "error", msg: `Google Business no se conectó: ${gError}` })
      window.history.replaceState({}, "", window.location.pathname)
      return
    }

    if (connected === "1") {
      setActiveTab("accounts")
      setYoutubeBanner({ type: "success", msg: "YouTube connected successfully! Videos will now be uploaded automatically." })
      window.history.replaceState({}, "", window.location.pathname)
    } else if (err) {
      setActiveTab("accounts")
      const messages: Record<string, string> = {
        no_refresh_token: "Google didn't return a refresh token. Please revoke app access in your Google account and try again.",
        not_configured: "YOUTUBE_CLIENT_ID or YOUTUBE_CLIENT_SECRET is not set in Railway environment variables.",
        server_error: "A server error occurred during YouTube authorization.",
        cancelled: "YouTube authorization was cancelled.",
      }
      setYoutubeBanner({ type: "error", msg: messages[err] ?? `Authorization failed: ${err}` })
      window.history.replaceState({}, "", window.location.pathname)
    } else if (fbConnected) {
      setActiveTab("accounts")
      const msg = igConnected
        ? "✅ Facebook + Instagram connected! Posts will publish automatically."
        : "✅ Facebook connected! (No Instagram Business Account found on this page.)"
      setYoutubeBanner({ type: "success", msg })
      window.history.replaceState({}, "", window.location.pathname)
      window.location.reload()
    } else if (fbError) {
      setActiveTab("accounts")
      const messages: Record<string, string> = {
        not_configured: "FACEBOOK_APP_ID or FACEBOOK_APP_SECRET is not set in Railway environment variables.",
        no_pages_found: "No Facebook Pages found. Make sure you manage at least one Facebook Page.",
        cancelled: "Facebook authorization was cancelled.",
      }
      setYoutubeBanner({ type: "error", msg: messages[fbError] ?? `Facebook error: ${fbError}` })
      window.history.replaceState({}, "", window.location.pathname)
    } else if (params.get("tt_connected")) {
      setActiveTab("accounts")
      setYoutubeBanner({ type: "success", msg: "✅ TikTok connected! Videos will be posted automatically on Tue/Fri." })
      window.history.replaceState({}, "", window.location.pathname)
      window.location.reload()
    } else if (params.get("tt_error")) {
      setActiveTab("accounts")
      const ttErr = params.get("tt_error") ?? ""
      const messages: Record<string, string> = {
        not_configured: "TIKTOK_CLIENT_KEY or TIKTOK_CLIENT_SECRET is not set in Railway.",
        cancelled: "TikTok authorization was cancelled.",
      }
      setYoutubeBanner({ type: "error", msg: messages[ttErr] ?? `TikTok error: ${ttErr}` })
      window.history.replaceState({}, "", window.location.pathname)
    } else if (tab === "accounts") {
      setActiveTab("accounts")
    } else if (tab === "comments") {
      setActiveTab("comments")
    } else if (tab === "keywords") {
      setActiveTab("keywords")
      if (params.get("bot") === "facebook") setBotPlatform("facebook")
    }
  }, [])

  const connectedPlatforms = new Set(accounts.filter(a => a.isConnected).map(a => a.platform))

  async function generateContent() {
    setGenerating(true)
    try {
      const res = await fetch("/api/social/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ platform: aiPlatform, contentType: aiContentType, details: aiDetails }),
      })
      const data = await res.json()
      setGeneratedContent(data.content)
    } finally {
      setGenerating(false)
    }
  }

  function useGeneratedContent() {
    setPostContent(generatedContent)
    setSelectedPlatforms([aiPlatform])
    setShowAIPanel(false)
    setGeneratedContent("")
  }

  async function submitPost(publish = false) {
    if (!postContent.trim()) return
    setPosting(true)
    setPostNotice(null)
    // datetime-local is the browser's local (Miami) time → send an exact ISO time
    const scheduleIso = scheduledAt ? new Date(scheduledAt).toISOString() : undefined
    if (scheduleIso && new Date(scheduleIso).getTime() < Date.now() - 60000) {
      setPostNotice({ ok: false, text: "Esa hora ya pasó — elige una hora en el futuro." })
      setPosting(false)
      return
    }
    const problems: string[] = []
    let done = 0
    try {
      for (const platform of selectedPlatforms) {
        const account = accounts.find(a => a.platform === platform && a.isConnected)
        // Google Business without its own connection is fed by Zapier from the
        // Facebook post (needs a photo); nothing to save for it here.
        if (platform === "GOOGLE_BUSINESS" && !account) {
          if (publish && !mediaUrl) problems.push("Google Business: necesita una foto (Zapier copia el post de Facebook con foto)")
          continue
        }
        const res = await fetch("/api/social/posts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            platform,
            content: postContent,
            mediaUrl: mediaUrl || undefined,
            postType,
            scheduledAt: publish ? scheduleIso : undefined,
            accountId: account?.id,
            aiGenerated: false,
          }),
        })
        let post = await res.json()
        if (!res.ok || !post?.id) { problems.push(`${platform}: ${post?.error || "no se pudo guardar"}`); continue }

        // Scheduled → saved; the scheduler publishes it at that time.
        // Publish now → publish and report what the platform said.
        if (publish && !scheduleIso) {
          const pr = await fetch("/api/social/publish", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ postId: post.id }),
          })
          const out = await pr.json().catch(() => null)
          if (out?.id) post = out
          if (out?.status === "TIKTOK_REVIEW") setTiktokPost(out)
          if (!out?.id || out.status === "FAILED") problems.push(`${platform}: ${out?.errorMessage || out?.error || "no se pudo publicar"}`)
          else done++
        } else done++
        setPosts(prev => [post, ...prev])
      }
      if (problems.length) setPostNotice({ ok: false, text: problems.join(" · ") })
      else if (done) {
        setPostNotice({
          ok: true,
          text: !publish ? "Guardado como borrador."
            : scheduleIso ? `Programado para ${new Date(scheduleIso).toLocaleString("es-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}. Se publica solo a esa hora.`
            : "¡Publicado!",
        })
        setPostContent("")
        setMediaUrl("")
        setScheduledAt("")
      }
    } finally {
      setPosting(false)
    }
  }

  async function connectAccount(platform: string) {
    const res = await fetch("/api/social/accounts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ platform, ...connectForm }),
    })
    const account = await res.json()
    setAccounts(prev => {
      const filtered = prev.filter(a => a.platform !== platform)
      return [...filtered, account]
    })
    setConnectingPlatform(null)
    setConnectForm({ accountName: "", accessToken: "", pageId: "" })
  }

  async function disconnectAccount(platform: string) {
    await fetch("/api/social/accounts", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ platform }),
    })
    setAccounts(prev => prev.map(a => a.platform === platform ? { ...a, isConnected: false } : a))
  }

  async function publishPost(postId: string) {
    const res = await fetch("/api/social/publish", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ postId }),
    })
    const updated = await res.json().catch(() => null)
    if (updated?.id) setPosts(prev => prev.map(p => p.id === postId ? updated : p))
    else setPostNotice({ ok: false, text: updated?.error || "No se pudo publicar" })
  }

  const statusConfig: Record<string, { color: string; icon: React.ReactNode; label: string }> = {
    DRAFT: { color: "bg-gray-100 text-gray-600", icon: <Pencil className="w-3 h-3" />, label: "Draft" },
    SCHEDULED: { color: "bg-blue-100 text-blue-700", icon: <Clock className="w-3 h-3" />, label: "Scheduled" },
    PUBLISHED: { color: "bg-green-100 text-green-700", icon: <CheckCircle2 className="w-3 h-3" />, label: "Published" },
    FAILED: { color: "bg-red-100 text-red-700", icon: <XCircle className="w-3 h-3" />, label: "Failed" },
    PUBLISHING: { color: "bg-amber-100 text-amber-700", icon: <Clock className="w-3 h-3" />, label: "Publishing…" },
    IG_PROCESSING: { color: "bg-amber-100 text-amber-700", icon: <Clock className="w-3 h-3" />, label: "Instagram processing" },
    TIKTOK_REVIEW: { color: "bg-amber-100 text-amber-700", icon: <Clock className="w-3 h-3" />, label: "Lista — revísala y publícala" },
  }

  const publishedPosts = posts.filter(p => p.status === "PUBLISHED")
  const totalReach = publishedPosts.reduce((a, p) => a + (p.reach || 0), 0)
  const totalLikes = publishedPosts.reduce((a, p) => a + (p.likes || 0), 0)
  const totalEngagement = publishedPosts.reduce((a, p) => a + (p.likes || 0) + (p.comments || 0) + (p.shares || 0), 0)

  return (
    <div className="flex flex-col h-full bg-gray-50">
      {tiktokPost && (
        <TikTokPublishDialog
          post={tiktokPost}
          onClose={() => setTiktokPost(null)}
          onDone={updated => setPosts(prev => prev.map(p => p.id === updated.id ? updated : p))}
        />
      )}
      {/* Header */}
      <div className="bg-white border-b px-6 py-4">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Redes sociales</h1>
            <p className="text-sm text-gray-500 mt-0.5">AI-powered content for Facebook, Instagram, TikTok &amp; more</p>
          </div>
          <div className="flex items-center gap-3">
            <HelpPanel section="social" />
            {/* Connected account pills */}
            {PLATFORMS.filter(p => connectedPlatforms.has(p.id)).map(p => (
              <div key={p.id} className="flex items-center gap-1.5 px-2.5 py-1 bg-green-50 border border-green-200 rounded-full text-xs font-medium text-green-700">
                <CheckCircle2 className="w-3 h-3" />
                {p.label}
              </div>
            ))}
          </div>
        </div>

        {/* Tabs */}
        <div className="flex gap-1 mt-4 overflow-x-auto">
          {[
            { id: "composer", label: "Crear publicación", icon: Pencil },
            { id: "blog", label: "Compartir blog", icon: FileText },
            { id: "calendar", label: "Programadas", icon: Calendar },
            { id: "comments", label: "Comentarios", icon: MessageCircle },
            { id: "keywords", label: "Palabras clave", icon: KeyRound },
            { id: "analytics", label: "Estadísticas", icon: BarChart3 },
            { id: "accounts", label: "Cuentas", icon: Settings },
          ].map(tab => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as typeof activeTab)}
              className={cn(
                "flex shrink-0 items-center gap-1.5 whitespace-nowrap px-4 py-2 rounded-lg text-sm font-medium transition-colors",
                activeTab === tab.id ? "bg-lofty-600 text-white" : "text-gray-600 hover:bg-gray-100"
              )}
            >
              <tab.icon className="w-4 h-4" />
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 overflow-auto p-6">
        {/* ── COMPOSER ── */}
        {activeTab === "composer" && (
          <div className="max-w-4xl mx-auto space-y-6">
            {/* AI Generator Panel */}
            <div className="bg-gradient-to-r from-lofty-600 to-lofty-800 rounded-2xl p-5 text-white">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-5 h-5" />
                  <h2 className="font-semibold text-lg">AI Content Generator</h2>
                </div>
                <button
                  onClick={() => setShowAIPanel(!showAIPanel)}
                  className="px-3 py-1.5 bg-white/20 hover:bg-white/30 rounded-lg text-sm font-medium"
                >
                  {showAIPanel ? "Close" : "Generate Content"}
                </button>
              </div>
              {!showAIPanel && (
                <p className="text-lofty-200 text-sm">
                  Let AI write platform-optimized posts: property showcases, market updates, buyer/seller tips, neighborhood spotlights, and more.
                </p>
              )}
              {showAIPanel && (
                <div className="space-y-4">
                  {/* Platform selector */}
                  <div>
                    <label className="text-xs font-semibold text-lofty-200 mb-2 block">Platform</label>
                    <div className="flex flex-wrap gap-2">
                      {PLATFORMS.slice(0, 5).map(p => (
                        <button
                          key={p.id}
                          onClick={() => setAiPlatform(p.id)}
                          className={cn(
                            "px-3 py-1.5 rounded-lg text-sm font-medium transition-colors",
                            aiPlatform === p.id ? "bg-white text-lofty-700" : "bg-white/20 hover:bg-white/30 text-white"
                          )}
                        >
                          {p.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Content type */}
                  <div>
                    <label className="text-xs font-semibold text-lofty-200 mb-2 block">Content Type</label>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {CONTENT_TYPES.map(ct => (
                        <button
                          key={ct.id}
                          onClick={() => setAiContentType(ct.id)}
                          className={cn(
                            "flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm text-left transition-colors",
                            aiContentType === ct.id ? "bg-white text-lofty-700 font-semibold" : "bg-white/15 hover:bg-white/25 text-white"
                          )}
                        >
                          <ct.icon className="w-3.5 h-3.5 flex-shrink-0" />
                          <span className="text-xs">{ct.label}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Details */}
                  <div>
                    <label className="text-xs font-semibold text-lofty-200 mb-1 block">Details (optional)</label>
                    <input
                      type="text"
                      value={aiDetails}
                      onChange={e => setAiDetails(e.target.value)}
                      placeholder="e.g. 3bd/2ba home just listed in Miami at $450K, pool, modern kitchen..."
                      className="w-full bg-white/20 border border-white/30 rounded-lg px-3 py-2 text-sm text-white placeholder-lofty-300 focus:outline-none focus:border-white"
                    />
                  </div>

                  {/* Generated output */}
                  {generatedContent && (
                    <div className="bg-white/10 rounded-xl p-4">
                      <p className="text-sm text-white whitespace-pre-wrap">{generatedContent}</p>
                      <div className="flex gap-2 mt-3">
                        <button
                          onClick={useGeneratedContent}
                          className="flex items-center gap-1.5 px-4 py-2 bg-white text-lofty-700 rounded-lg text-sm font-semibold hover:bg-lofty-50"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" /> Use This Content
                        </button>
                        <button
                          onClick={generateContent}
                          className="flex items-center gap-1.5 px-3 py-2 bg-white/20 hover:bg-white/30 rounded-lg text-sm text-white"
                        >
                          <RefreshCw className="w-3.5 h-3.5" /> Regenerate
                        </button>
                      </div>
                    </div>
                  )}

                  <button
                    onClick={generateContent}
                    disabled={generating}
                    className="flex items-center gap-2 px-5 py-2.5 bg-white text-lofty-700 rounded-xl font-semibold hover:bg-lofty-50 disabled:opacity-60"
                  >
                    <Sparkles className="w-4 h-4" />
                    {generating ? "Generating..." : "Generate with AI"}
                  </button>
                </div>
              )}
            </div>

            {/* Post Composer */}
            <div className="bg-white rounded-2xl border shadow-sm p-6">
              <h2 className="font-semibold text-gray-900 mb-4">Create Post</h2>

              {/* Platform selector */}
              <div className="mb-4">
                <label className="text-xs font-semibold text-gray-600 mb-2 block">Post to</label>
                <div className="flex flex-wrap gap-2">
                  {PLATFORMS.map(p => {
                    const isSelected = selectedPlatforms.includes(p.id)
                    const isConnected = connectedPlatforms.has(p.id)
                    // Google Business has no direct connection: Zapier copies
                    // Facebook photo posts to it. Picking it also picks Facebook.
                    const viaFacebook = p.id === "GOOGLE_BUSINESS" && !isConnected
                    return (
                      <button
                        key={p.id}
                        onClick={() => setSelectedPlatforms(prev =>
                          prev.includes(p.id) ? prev.filter(x => x !== p.id)
                            : viaFacebook && !prev.includes("FACEBOOK") ? [...prev, p.id, "FACEBOOK"]
                            : [...prev, p.id]
                        )}
                        className={cn(
                          "flex items-center gap-1.5 px-3 py-2 rounded-xl border-2 text-sm font-medium transition-all",
                          isSelected ? "border-lofty-500 bg-lofty-50 text-lofty-700" : "border-gray-200 text-gray-600 hover:border-gray-300"
                        )}
                      >
                        <div className={cn("w-5 h-5 rounded flex items-center justify-center text-white flex-shrink-0", p.bg)}>
                          <p.icon className="w-3 h-3" />
                        </div>
                        {p.label}
                        {viaFacebook ? <span className="text-xs text-green-600 ml-1">(vía Facebook + foto)</span>
                          : !isConnected && <span className="text-xs text-orange-500 ml-1">(not connected)</span>}
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Content */}
              <div className="mb-4">
                <label className="text-xs font-semibold text-gray-600 mb-1 block">Content</label>
                <textarea
                  value={postContent}
                  onChange={e => setPostContent(e.target.value)}
                  placeholder="What's on your mind? Share a market update, new listing, or real estate tip..."
                  rows={6}
                  className="w-full border rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-lofty-500 resize-none"
                />
                <div className="flex justify-between mt-1">
                  <span className="text-xs text-gray-400">{postContent.length} characters</span>
                  {postContent.length > 280 && (
                    <span className="text-xs text-amber-600">Long for Twitter/X — ideal for Facebook/LinkedIn</span>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4 mb-4">
                {/* Media URL */}
                <div>
                  <label className="text-xs font-semibold text-gray-600 mb-1 block">Media URL (image/video)</label>
                  <div className="flex gap-2">
                    <input
                      type="url"
                      value={mediaUrl}
                      onChange={e => setMediaUrl(e.target.value)}
                      placeholder="https://..."
                      className="min-w-0 flex-1 border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-lofty-500"
                    />
                    <label className={cn(
                      "flex-shrink-0 cursor-pointer rounded-lg border border-lofty-500 px-3 py-2 text-xs font-semibold text-lofty-700 hover:bg-lofty-50",
                      uploadingMedia && "pointer-events-none opacity-50"
                    )}>
                      {uploadingMedia ? "Subiendo…" : "📎 Subir foto/video"}
                      <input
                        type="file"
                        accept="image/*,video/*"
                        className="hidden"
                        disabled={uploadingMedia}
                        onChange={e => { const f = e.target.files?.[0]; if (f) uploadMedia(f); e.target.value = "" }}
                      />
                    </label>
                  </div>
                  {uploadError && <p className="mt-1 text-xs text-red-600">{uploadError}</p>}
                  {mediaUrl && !postContent && !mediaUrl.includes("/video/upload/") && !/\.(mp4|mov|webm|m4v)(\?|$)/i.test(mediaUrl) && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={mediaUrl} alt="Imagen del post" className="mt-2 h-20 rounded-lg object-cover" />
                  )}
                </div>
                {/* Post type */}
                <div>
                  <label className="text-xs font-semibold text-gray-600 mb-1 block">Post Type</label>
                  <select
                    value={postType}
                    onChange={e => setPostType(e.target.value)}
                    className="w-full border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-lofty-500"
                  >
                    {Object.entries(POST_TYPE_LABELS).map(([v, l]) => (
                      <option key={v} value={v}>{l}</option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Schedule */}
              <div className="mb-5">
                <label className="text-xs font-semibold text-gray-600 mb-1 block">Schedule (leave blank to post now) — Miami time</label>
                <input
                  type="datetime-local"
                  value={scheduledAt}
                  onChange={e => setScheduledAt(e.target.value)}
                  className="border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-lofty-500"
                />
              </div>

              {postNotice && (
                <div className={cn("mb-4 rounded-lg px-3 py-2 text-sm", postNotice.ok ? "bg-green-50 text-green-700" : "bg-red-50 text-red-700")}>
                  {postNotice.ok ? "✅ " : "⚠️ "}{postNotice.text}
                </div>
              )}

              {/* Preview */}
              {postContent && (
                <div className="mb-5 p-4 bg-gray-50 rounded-xl border-l-4 border-lofty-400">
                  <div className="text-xs font-semibold text-gray-500 mb-2">Preview</div>
                  <p className="text-sm text-gray-800 whitespace-pre-wrap">{postContent}</p>
                  {mediaUrl && (/\.(mp4|mov|webm|m4v)(\?|$)/i.test(mediaUrl) || mediaUrl.includes("/video/upload/") ? (
                    <video src={mediaUrl} controls className="mt-2 max-h-64 rounded-lg" />
                  ) : (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={mediaUrl} alt="Imagen del post" className="mt-2 max-h-64 rounded-lg object-contain" />
                  ))}
                </div>
              )}

              <div className="flex gap-3">
                <button
                  onClick={() => submitPost(false)}
                  disabled={!postContent.trim() || posting}
                  className="flex items-center gap-2 px-5 py-2.5 border-2 border-lofty-500 text-lofty-700 rounded-xl font-semibold hover:bg-lofty-50 disabled:opacity-40"
                >
                  <FileText className="w-4 h-4" /> Save as Draft
                </button>
                <button
                  onClick={() => submitPost(true)}
                  disabled={!postContent.trim() || posting || selectedPlatforms.every(p => !connectedPlatforms.has(p))}
                  className="flex items-center gap-2 px-6 py-2.5 bg-lofty-600 text-white rounded-xl font-semibold hover:bg-lofty-700 disabled:opacity-40"
                >
                  <Send className="w-4 h-4" />
                  {scheduledAt ? "Schedule Post" : "Publish Now"}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ── SCHEDULED/RECENT POSTS ── */}
        {activeTab === "calendar" && (
          <div className="max-w-4xl mx-auto space-y-4">
            {/* Auto-Pilot toggle */}
            <div className={`flex items-center justify-between gap-3 px-4 py-3 rounded-xl border ${autoPilotEnabled ? "bg-green-50 border-green-200" : "bg-gray-50 border-gray-200"}`}>
              <div className="flex items-center gap-3">
                <span className="text-lg">{autoPilotEnabled ? "🤖" : "⏸️"}</span>
                <div>
                  <p className={`text-sm font-semibold ${autoPilotEnabled ? "text-green-800" : "text-gray-700"}`}>
                    Auto-Pilot {autoPilotEnabled ? "Activo" : "Pausado"}
                  </p>
                  <p className={`text-xs ${autoPilotEnabled ? "text-green-700" : "text-gray-500"}`}>
                    {autoPilotEnabled
                      ? "2 publicaciones diarias a las 9am y 6pm ET — IA genera contenido en español automáticamente"
                      : connectedPlatforms.size === 0
                        ? "Conecta una cuenta en la pestaña Accounts para poder activarlo"
                        : "Actívalo para publicar 2 veces al día automáticamente"}
                  </p>
                </div>
              </div>
              <button
                disabled={autoPilotLoading || connectedPlatforms.size === 0}
                onClick={async () => {
                  setAutoPilotLoading(true)
                  try {
                    const res = await fetch("/api/social/autopilot-config", {
                      method: "PATCH",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ isEnabled: !autoPilotEnabled }),
                    })
                    const d = await res.json()
                    setAutoPilotEnabled(d.isEnabled)
                  } finally {
                    setAutoPilotLoading(false)
                  }
                }}
                className={`relative inline-flex h-6 w-11 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 focus:outline-none disabled:opacity-40 disabled:cursor-not-allowed ${autoPilotEnabled ? "bg-green-500" : "bg-gray-300"}`}
              >
                <span className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition duration-200 ${autoPilotEnabled ? "translate-x-5" : "translate-x-0"}`} />
              </button>
            </div>

            {/* Video posting toggle (Tue/Fri) */}
            <div className={`flex items-center justify-between gap-3 px-4 py-3 rounded-xl border ${videoEnabled ? "bg-blue-50 border-blue-200" : "bg-gray-50 border-gray-200"}`}>
              <div className="flex items-center gap-3">
                <span className="text-lg">{videoEnabled ? "🎬" : "📝"}</span>
                <div>
                  <p className={`text-sm font-semibold ${videoEnabled ? "text-blue-800" : "text-gray-700"}`}>
                    Videos automáticos (Mar y Vie) — {videoEnabled ? "Activado" : "Desactivado"}
                  </p>
                  <p className={`text-xs ${videoEnabled ? "text-blue-700" : "text-gray-500"}`}>
                    {videoEnabled
                      ? "Martes y viernes 6 PM: video corto con voz profesional, renders reales de tus proyectos e imágenes de Miami (sin avatar IA)"
                      : "Solo se publicarán imágenes y texto — sin video esos días"}
                  </p>
                </div>
              </div>
              <button
                disabled={autoPilotLoading}
                onClick={async () => {
                  setAutoPilotLoading(true)
                  try {
                    const res = await fetch("/api/social/autopilot-config", {
                      method: "PATCH",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ videoEnabled: !videoEnabled }),
                    })
                    const d = await res.json()
                    setVideoEnabled(d.videoEnabled !== false)
                  } finally {
                    setAutoPilotLoading(false)
                  }
                }}
                className={`relative inline-flex h-6 w-11 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 focus:outline-none disabled:opacity-40 ${videoEnabled ? "bg-blue-500" : "bg-gray-300"}`}
              >
                <span className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition duration-200 ${videoEnabled ? "translate-x-5" : "translate-x-0"}`} />
              </button>
            </div>

            <VideoSample />

            {/* Manual Run Now */}
            <div className="flex items-center gap-3">
              {(["morning", "evening"] as const).map(slot => (
                <button
                  key={slot}
                  disabled={runningNow}
                  onClick={async () => {
                    setRunningNow(true)
                    setRunResult(null)
                    try {
                      const res = await fetch(`/api/cron/social-autopilot?slot=${slot}`)
                      const data = await res.json()
                      setRunResult({
                        ok: data.ok,
                        posted: data.autopilot?.posted ?? 0,
                        failed: data.autopilot?.failed ?? 0,
                        blogPublished: data.autopilot?.blogPublished,
                        error: data.error,
                      })
                      // Refresh page to show new posts
                      setTimeout(() => window.location.reload(), 2000)
                    } catch (e: any) {
                      setRunResult({ ok: false, posted: 0, failed: 0, error: e.message })
                    } finally {
                      setRunningNow(false)
                    }
                  }}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-lofty-200 text-lofty-700 hover:bg-lofty-50 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                >
                  {runningNow
                    ? <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    : <RefreshCw className="w-3.5 h-3.5" />}
                  Run {slot} now
                </button>
              ))}
              <span className="text-xs text-gray-400">Runs the full research + post cycle immediately</span>
            </div>

            {/* Run result banner */}
            {runResult && (
              <div className={`flex items-start gap-2 px-4 py-3 rounded-xl text-sm ${runResult.ok ? "bg-green-50 border border-green-200 text-green-800" : "bg-red-50 border border-red-200 text-red-800"}`}>
                {runResult.ok
                  ? <CheckCircle2 className="w-4 h-4 mt-0.5 flex-shrink-0" />
                  : <XCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />}
                <div>
                  {runResult.ok
                    ? <>
                        <span className="font-semibold">Done! </span>
                        {runResult.blogPublished && <span>📝 Blog post published. </span>}
                        <span>{runResult.posted} post{runResult.posted !== 1 ? "s" : ""} published</span>
                        {runResult.failed > 0 && <span>, {runResult.failed} failed — check error messages below</span>}
                        <span className="text-green-600 text-xs"> (refreshing...)</span>
                      </>
                    : <><span className="font-semibold">Error: </span>{runResult.error ?? "Unknown error"}</>}
                </div>
              </div>
            )}

            <div className="flex items-center justify-between mb-2">
              <h2 className="text-lg font-semibold text-gray-900">All Posts ({posts.length})</h2>
            </div>
            {posts.length === 0 ? (
              <div className="bg-white rounded-xl border p-12 text-center">
                <Calendar className="w-12 h-12 text-gray-300 mx-auto mb-3" />
                <p className="text-gray-500">No posts yet. Create your first post in the Composer.</p>
              </div>
            ) : (
              posts.map(post => {
                const platform = PLATFORMS.find(p => p.id === post.platform)
                const sc = statusConfig[post.status] || statusConfig.DRAFT
                return (
                  <div key={post.id} className="bg-white rounded-xl border p-4 flex gap-4">
                    <div className={cn("w-10 h-10 rounded-xl flex items-center justify-center text-white flex-shrink-0", platform?.bg || "bg-gray-400")}>
                      {platform && <platform.icon className="w-5 h-5" />}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1">
                        <span className="text-sm font-semibold text-gray-900">{platform?.label}</span>
                        <span className={cn("flex items-center gap-1 text-xs px-2 py-0.5 rounded-full font-medium", sc.color)}>
                          {sc.icon} {sc.label}
                        </span>
                        {post.aiGenerated && (
                          <span className="flex items-center gap-1 text-xs text-purple-600 bg-purple-50 px-2 py-0.5 rounded-full">
                            <Sparkles className="w-3 h-3" /> AI
                          </span>
                        )}
                        <span className="text-xs text-gray-400 ml-auto">
                          {post.scheduledAt
                            ? `Scheduled: ${new Date(post.scheduledAt).toLocaleDateString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}`
                            : post.publishedAt
                            ? `Published: ${new Date(post.publishedAt).toLocaleDateString()}`
                            : new Date(post.createdAt).toLocaleDateString()}
                        </span>
                      </div>
                      <p className="text-sm text-gray-700 line-clamp-2">{post.content}</p>
                      {post.status === "PUBLISHED" && (
                        <div className="flex items-center gap-4 mt-2 text-xs text-gray-500">
                          {post.reach != null && <span className="flex items-center gap-1"><Eye className="w-3 h-3" /> {post.reach.toLocaleString()}</span>}
                          {post.likes != null && <span className="flex items-center gap-1"><Heart className="w-3 h-3" /> {post.likes.toLocaleString()}</span>}
                          {post.comments != null && <span className="flex items-center gap-1"><MessageCircle className="w-3 h-3" /> {post.comments.toLocaleString()}</span>}
                          {post.shares != null && <span className="flex items-center gap-1"><Share2 className="w-3 h-3" /> {post.shares.toLocaleString()}</span>}
                          {post.externalId && (post.externalId.startsWith("http")) && (
                            <a href={post.externalId} target="_blank" rel="noopener noreferrer"
                              className="flex items-center gap-1 text-lofty-600 hover:underline ml-auto">
                              <ExternalLink className="w-3 h-3" /> Ver en {platform?.label}
                            </a>
                          )}
                        </div>
                      )}
                      {post.status === "FAILED" && post.errorMessage && (
                        <p className="mt-1.5 text-xs text-red-500 bg-red-50 rounded-lg px-2 py-1">
                          ⚠ {post.errorMessage}
                        </p>
                      )}
                    </div>
                    {post.platform === "TIKTOK" && ["DRAFT", "FAILED", "TIKTOK_REVIEW", "SCHEDULED"].includes(post.status) && (
                      <button
                        onClick={() => setTiktokPost(post)}
                        className="flex-shrink-0 flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-white bg-black hover:bg-gray-800"
                      >
                        <Send className="w-3 h-3" /> Publicar en TikTok
                      </button>
                    )}
                    {post.platform !== "TIKTOK" && (post.status === "DRAFT" || post.status === "FAILED") && (
                      <button
                        onClick={() => publishPost(post.id)}
                        className={cn(
                          "flex-shrink-0 flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-white",
                          post.status === "FAILED"
                            ? "bg-red-500 hover:bg-red-600"
                            : "bg-lofty-600 hover:bg-lofty-700"
                        )}
                      >
                        {post.status === "FAILED"
                          ? <><RefreshCw className="w-3 h-3" /> Retry</>
                          : <><Send className="w-3 h-3" /> Publish</>
                        }
                      </button>
                    )}
                  </div>
                )
              })
            )}
          </div>
        )}

        {/* ── ANALYTICS ── */}
        {activeTab === "analytics" && (
          <div className="max-w-4xl mx-auto">
            <div className="grid grid-cols-3 gap-4 mb-6">
              {[
                { label: "Total Posts Published", value: stats.length ? stats.reduce((a, x) => a + x.posts, 0) : publishedPosts.length, icon: CheckCircle2, color: "text-green-600" },
                { label: "Total Reach", value: (stats.length ? stats.reduce((a, x) => a + x.reach, 0) : totalReach).toLocaleString(), icon: Eye, color: "text-blue-600" },
                { label: "Total Engagement", value: (stats.length ? stats.reduce((a, x) => a + x.engagement, 0) : totalEngagement).toLocaleString(), icon: TrendingUp, color: "text-lofty-600" },
              ].map(({ label, value, icon: Icon, color }) => (
                <div key={label} className="bg-white rounded-xl border p-5">
                  <div className={cn("w-10 h-10 rounded-lg bg-gray-50 flex items-center justify-center mb-3", color)}>
                    <Icon className="w-5 h-5" />
                  </div>
                  <div className="text-2xl font-bold text-gray-900">{value}</div>
                  <div className="text-sm text-gray-500">{label}</div>
                </div>
              ))}
            </div>

            {/* Per-platform breakdown */}
            <div className="bg-white rounded-xl border p-5">
              <h3 className="font-semibold text-gray-900 mb-4">Platform Breakdown</h3>
              <div className="space-y-3">
                {PLATFORMS.map(p => {
                  const st = stats.find(x => x.platform === p.id)
                  const platformPosts = publishedPosts.filter(post => post.platform === p.id)
                  const postCount = st ? st.posts : platformPosts.length
                  if (postCount === 0) return null
                  const reach = st ? st.reach : platformPosts.reduce((a, post) => a + (post.reach || 0), 0)
                  const engagement = st ? st.engagement : platformPosts.reduce((a, post) => a + (post.likes || 0) + (post.comments || 0) + (post.shares || 0), 0)
                  return (
                    <div key={p.id} className="flex items-center gap-4 p-3 rounded-lg hover:bg-gray-50">
                      <div className={cn("w-8 h-8 rounded-lg flex items-center justify-center text-white flex-shrink-0", p.bg)}>
                        <p.icon className="w-4 h-4" />
                      </div>
                      <div className="flex-1">
                        <div className="flex items-center justify-between text-sm">
                          <span className="font-medium text-gray-900">{p.label}</span>
                          <span className="text-gray-500">{postCount} posts</span>
                        </div>
                        <div className="flex gap-4 mt-1 text-xs text-gray-500">
                          <span>{reach.toLocaleString()} reach</span>
                          <span>{engagement.toLocaleString()} engagements</span>
                          {reach > 0 && <span>{((engagement / reach) * 100).toFixed(1)}% engagement rate</span>}
                        </div>
                      </div>
                    </div>
                  )
                })}
                {publishedPosts.length === 0 && (
                  <p className="text-sm text-gray-500 text-center py-8">No published posts yet. Start creating content to see analytics.</p>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ── ACCOUNTS ── */}
        {activeTab === "accounts" && (
          <div className="max-w-3xl mx-auto space-y-4">
            {youtubeBanner && (
              <div className={cn(
                "flex items-start gap-3 rounded-xl p-4 text-sm border",
                youtubeBanner.type === "success"
                  ? "bg-green-50 border-green-200 text-green-800"
                  : "bg-red-50 border-red-200 text-red-800"
              )}>
                {youtubeBanner.type === "success"
                  ? <CheckCircle2 className="w-4 h-4 flex-shrink-0 mt-0.5" />
                  : <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />}
                <span>{youtubeBanner.msg}</span>
                <button onClick={() => setYoutubeBanner(null)} className="ml-auto text-xs underline">Dismiss</button>
              </div>
            )}

            <PilotVideo />

            {/* Test tools (Sofía YouTube preview, test video, HeyGen probe) live in
                ./youtube-comment-test.tsx, hidden at Catherine's request; re-add
                <YouTubeCommentTest /> here to bring them back. */}

            {/* Token error warnings — only when the LATEST post for that platform failed with an auth error */}
            {accounts.filter(a => a.isConnected).map(a => {
              const platformPosts = posts.filter(p => p.platform === a.platform)
              if (platformPosts.length === 0) return null
              const latest = platformPosts[0] // posts are ordered newest-first
              const isAuthError = latest.status === "FAILED" && !!latest.errorMessage && (
                latest.errorMessage.toLowerCase().includes("token") ||
                latest.errorMessage.toLowerCase().includes("oauth") ||
                latest.errorMessage.toLowerCase().includes("permission") ||
                latest.errorMessage.toLowerCase().includes("expired")
              )
              if (!isAuthError) return null
              // Reconnected (or token renewed) after that failure: the old error no longer applies.
              const failedAt = Date.parse(latest.updatedAt || latest.createdAt)
              if (a.updatedAt && Date.parse(a.updatedAt) > failedAt) return null
              return (
                <div key={a.platform} className="flex items-start gap-3 bg-red-50 border border-red-200 rounded-xl px-4 py-3 text-sm text-red-800">
                  <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
                  <div>
                    <span className="font-semibold">{a.platform} needs to be reconnected.</span>
                    <span className="ml-1">Error: {latest.errorMessage}</span>
                    <p className="text-xs mt-0.5 text-red-600">Disconnect and reconnect below to get a fresh token with all required permissions.</p>
                  </div>
                </div>
              )
            })}

            <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-sm text-amber-700">
              <strong>Setup required:</strong> Connect your social accounts using their API credentials. Each platform requires an access token from their developer portal.
            </div>

            {PLATFORMS.map(platform => {
              const account = accounts.find(a => a.platform === platform.id)
              const isConnected = account?.isConnected
              const isConnecting = connectingPlatform === platform.id
              // Google Business posts through Zapier (RSS feed → Create Post),
              // because Google declined the Business Profile API request.
              const viaZapier = platform.id === "GOOGLE_BUSINESS"

              return (
                <div key={platform.id} className="bg-white rounded-xl border p-5">
                  <div className="flex items-center gap-4">
                    <div className={cn("w-12 h-12 rounded-xl flex items-center justify-center text-white flex-shrink-0", platform.bg)}>
                      <platform.icon className="w-6 h-6" />
                    </div>
                    <div className="flex-1">
                      <div className="flex items-center gap-2">
                        <h3 className="font-semibold text-gray-900">{platform.label}</h3>
                        {isConnected ? (
                          <span className="flex items-center gap-1 text-xs text-green-600 bg-green-50 px-2 py-0.5 rounded-full">
                            <CheckCircle2 className="w-3 h-3" /> Connected as {account.accountName}
                          </span>
                        ) : viaZapier ? (
                          <span className="flex items-center gap-1 text-xs text-green-600 bg-green-50 px-2 py-0.5 rounded-full">
                            <CheckCircle2 className="w-3 h-3" /> Conectado vía Zapier
                          </span>
                        ) : (
                          <span className="text-xs text-gray-400">Not connected</span>
                        )}
                      </div>
                      <div className="flex items-center gap-2 mt-0.5">
                        {viaZapier ? (
                          <span className="text-xs text-gray-500">
                            Publica automáticamente con Zapier: cada post diario con foto de Facebook se copia al perfil de Google (sin hashtags ni teléfono, con botón “Más información”). Se administra en Zapier → Zap “RSS by Zapier to Google Business Profile post”.
                          </span>
                        ) : (
                          <span className="text-xs text-gray-500">Posts: {posts.filter(p => p.platform === platform.id).length}</span>
                        )}
                      </div>
                    </div>
                    {viaZapier && !isConnected ? (
                    <div className="flex items-center gap-2">
                      <a
                        href="https://zapier.com/app/zaps"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center gap-1 px-3 py-1.5 border rounded-lg text-xs font-medium text-gray-700 hover:bg-gray-50"
                      >
                        <ExternalLink className="w-3 h-3" /> Abrir Zapier
                      </a>
                    </div>
                    ) : (
                    <div className="flex items-center gap-2">
                      <a
                        href={platform.connectUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center gap-1 text-xs text-gray-500 hover:text-lofty-700"
                      >
                        <ExternalLink className="w-3 h-3" /> Dev Portal
                      </a>
                      {isConnected ? (
                        <button
                          onClick={() => disconnectAccount(platform.id)}
                          className="px-3 py-1.5 border border-red-200 text-red-600 rounded-lg text-xs font-medium hover:bg-red-50"
                        >
                          Disconnect
                        </button>
                      ) : (
                        <button
                          onClick={() => setConnectingPlatform(isConnecting ? null : platform.id)}
                          className="px-3 py-1.5 bg-lofty-600 text-white rounded-lg text-xs font-medium hover:bg-lofty-700"
                        >
                          {isConnecting ? "Cancel" : "Connect"}
                        </button>
                      )}
                    </div>
                    )}
                  </div>

                  {isConnecting && platform.id !== "YOUTUBE" && platform.id !== "FACEBOOK" && platform.id !== "INSTAGRAM" && platform.id !== "TIKTOK" && (
                    <div className="mt-4 pt-4 border-t space-y-3">
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="text-xs font-semibold text-gray-600 mb-1 block">Account Name</label>
                          <input
                            type="text"
                            value={connectForm.accountName}
                            onChange={e => setConnectForm(f => ({ ...f, accountName: e.target.value }))}
                            placeholder="My Business Page"
                            className="w-full border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-lofty-500"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="text-xs font-semibold text-gray-600 mb-1 block">Access Token</label>
                        <input
                          type="password"
                          value={connectForm.accessToken}
                          onChange={e => setConnectForm(f => ({ ...f, accessToken: e.target.value }))}
                          placeholder="Paste your access token..."
                          className="w-full border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-lofty-500 font-mono"
                        />
                      </div>
                      <button
                        onClick={() => connectAccount(platform.id)}
                        disabled={!connectForm.accountName || !connectForm.accessToken}
                        className="px-5 py-2 bg-lofty-600 text-white rounded-lg text-sm font-medium hover:bg-lofty-700 disabled:opacity-40"
                      >
                        Save & Connect
                      </button>
                    </div>
                  )}

                  {/* Facebook & Instagram use Meta OAuth — single button, no manual form */}
                  {isConnecting && (platform.id === "FACEBOOK" || platform.id === "INSTAGRAM") && (
                    <div className="mt-4 pt-4 border-t">
                      <div className="bg-blue-50 border border-blue-100 rounded-xl p-4 mb-4">
                        <p className="text-sm font-semibold text-blue-800 mb-1">
                          {platform.id === "INSTAGRAM" ? "Instagram connects through Facebook" : "Facebook requires Meta OAuth"}
                        </p>
                        <p className="text-xs text-blue-700 leading-relaxed">
                          {platform.id === "INSTAGRAM"
                            ? "Click below and log in to Facebook. The system will automatically detect the Instagram Business Account linked to your Facebook Page and connect both at once."
                            : "Click below to log in with Facebook. The system will request permission to manage your Page posts and auto-detect any linked Instagram Business Account."}
                        </p>
                        <ul className="mt-2 text-xs text-blue-700 list-disc list-inside space-y-0.5">
                          <li>Permissions: <code>pages_manage_posts</code>, <code>pages_read_engagement</code></li>
                          {platform.id === "INSTAGRAM" && <li>Instagram permissions: <code>instagram_basic</code>, <code>instagram_content_publish</code></li>}
                          <li>Page token does not expire — no need to reconnect</li>
                          <li>Make sure <strong>FACEBOOK_APP_ID</strong> and <strong>FACEBOOK_APP_SECRET</strong> are set in Railway</li>
                        </ul>
                      </div>
                      <a
                        href="/api/social/facebook-auth"
                        className="flex items-center justify-center gap-2 w-full px-5 py-3 bg-[#1877F2] text-white rounded-xl text-sm font-semibold hover:bg-blue-700"
                      >
                        <Facebook className="w-4 h-4" />
                        {platform.id === "INSTAGRAM" ? "Connect via Facebook" : "Authorize with Facebook"}
                      </a>
                    </div>
                  )}

                  {/* YouTube uses OAuth — show expanded info panel instead of manual form */}
                  {isConnecting && platform.id === "YOUTUBE" && (
                    <div className="mt-4 pt-4 border-t">
                      <div className="bg-red-50 border border-red-100 rounded-xl p-4 mb-4">
                        <p className="text-sm font-semibold text-red-700 mb-1">YouTube requires Google OAuth2</p>
                        <p className="text-xs text-red-600 leading-relaxed">
                          Clicking below will redirect you to Google&apos;s consent screen. Grant access to upload videos on your behalf. Make sure <strong>YOUTUBE_CLIENT_ID</strong> and <strong>YOUTUBE_CLIENT_SECRET</strong> are set in Railway env vars.
                        </p>
                        <ul className="mt-2 text-xs text-red-600 list-disc list-inside space-y-0.5">
                          <li>Permissions requested: <code>youtube.upload</code>, <code>youtube.readonly</code> and <code>youtube.force-ssl</code> (so Sofía can answer comments)</li>
                          <li>Videos will be published as public YouTube Shorts</li>
                          <li>Titles, descriptions &amp; tags are AI-generated in Spanish, SEO-optimized</li>
                        </ul>
                      </div>
                      <a
                        href="/api/social/youtube-auth"
                        className="flex items-center justify-center gap-2 w-full px-5 py-3 bg-red-600 text-white rounded-xl text-sm font-semibold hover:bg-red-700"
                      >
                        <Youtube className="w-4 h-4" />
                        Authorize with Google
                      </a>
                    </div>
                  )}

                  {/* TikTok uses OAuth — dedicated connect button */}
                  {isConnecting && platform.id === "TIKTOK" && (
                    <div className="mt-4 pt-4 border-t">
                      <div className="bg-gray-50 border border-gray-200 rounded-xl p-4 mb-4">
                        <p className="text-sm font-semibold text-gray-800 mb-1">Conectar tu cuenta de TikTok</p>
                        <p className="text-xs text-gray-600 leading-relaxed">
                          Al hacer clic, TikTok te pide iniciar sesión y autorizar a este CRM. Después vuelves aquí con la cuenta conectada.
                        </p>
                        <ul className="mt-2 text-xs text-gray-600 list-disc list-inside space-y-0.5">
                          <li>Permisos: <code>user.info.basic</code> (nombre y foto de la cuenta) y <code>video.publish</code> (publicar en tu perfil)</li>
                          <li>Nada se publica solo: cada publicación se revisa y se envía desde la pantalla &quot;Publicar en TikTok&quot;, donde eliges quién puede verla</li>
                          <li>Puedes desconectar la cuenta en cualquier momento</li>
                        </ul>
                      </div>
                      <a
                        href="/api/social/tiktok-auth"
                        className="flex items-center justify-center gap-2 w-full px-5 py-3 bg-black text-white rounded-xl text-sm font-semibold hover:bg-gray-900"
                      >
                        <span className="font-black text-sm">TT</span>
                        Authorize with TikTok
                      </a>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}

        {/* ── Blog Share Tab ─────────────────────────────────────────────── */}
        {activeTab === "comments" && <CommentsTab />}

        {activeTab === "keywords" && (
          <div className="space-y-4">
            <div className="flex gap-2">
              {(["instagram", "facebook"] as const).map(p => (
                <button
                  key={p}
                  onClick={() => setBotPlatform(p)}
                  className={cn(
                    "px-3 py-1.5 rounded-lg text-sm font-medium border",
                    botPlatform === p ? "bg-lofty-600 text-white border-lofty-600" : "bg-white text-gray-600 border-gray-200 hover:bg-gray-50"
                  )}
                >
                  {p === "instagram" ? "Instagram" : "Facebook"}
                </button>
              ))}
            </div>
            {botPlatform === "instagram" ? <InstagramBotClient embedded /> : <FacebookBotClient embedded />}
          </div>
        )}

        {activeTab === "blog" && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-semibold text-gray-800">Share Blog Posts to Social</h2>
                <p className="text-xs text-gray-500 mt-0.5">Publishes to all connected Facebook & Instagram accounts + posts an engagement comment automatically.</p>
              </div>
              <button
                onClick={loadBlogPosts}
                disabled={blogLoading}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-gray-100 hover:bg-gray-200 rounded-lg text-sm font-medium text-gray-700 transition-colors">
                <RefreshCw className={cn("w-3.5 h-3.5", blogLoading && "animate-spin")} />
                {blogPosts.length === 0 ? "Load Posts" : "Refresh"}
              </button>
            </div>

            {blogPosts.length === 0 && !blogLoading && (
              <div className="text-center py-12 text-gray-400 text-sm">
                Click "Load Posts" to see your published blog posts.
              </div>
            )}

            {blogLoading && (
              <div className="text-center py-12 text-gray-400 text-sm">Loading blog posts…</div>
            )}

            <div className="space-y-3">
              {blogPosts.map((post: any) => (
                <div key={post.id} className="bg-white border border-gray-200 rounded-2xl p-4 flex gap-4 items-start">
                  {post.coverImage && (
                    <img src={post.coverImage} alt={post.title} className="w-16 h-16 rounded-xl object-cover flex-shrink-0" />
                  )}
                  {!post.coverImage && (
                    <div className="w-16 h-16 rounded-xl bg-gray-100 flex items-center justify-center flex-shrink-0">
                      <FileText className="w-6 h-6 text-gray-300" />
                    </div>
                  )}
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold text-gray-800 leading-snug line-clamp-2">{post.title}</p>
                    <p className="text-xs text-gray-400 mt-1 line-clamp-2">{post.excerpt}</p>
                    <p className="text-xs text-gray-300 mt-1">
                      {new Date(post.createdAt).toLocaleDateString("es-MX", { day: "numeric", month: "short", year: "numeric" })}
                    </p>
                  </div>
                  <div className="flex-shrink-0 flex flex-col gap-2">
                    {shareResults[post.id] === "ok" ? (
                      <div className="flex items-center gap-1.5 text-xs text-green-700 font-semibold px-3 py-2">
                        <CheckCircle2 className="w-4 h-4" /> Compartido
                      </div>
                    ) : shareResults[post.id] === "error" ? (
                      <div className="flex items-center gap-1.5 text-xs text-red-600 font-semibold px-3 py-2">
                        <XCircle className="w-4 h-4" /> Error
                      </div>
                    ) : (
                      <button
                        onClick={() => shareBlog(post.id)}
                        disabled={sharingBlogId === post.id}
                        className="flex items-center gap-1.5 px-3 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold transition-colors disabled:opacity-50">
                        {sharingBlogId === post.id
                          ? <><RefreshCw className="w-3.5 h-3.5 animate-spin" /> Compartiendo…</>
                          : <><Share2 className="w-3.5 h-3.5" /> Compartir</>}
                      </button>
                    )}
                    <a
                      href={`/site/blog/${post.slug}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-1 px-3 py-1.5 border border-gray-200 rounded-xl text-xs text-gray-500 hover:bg-gray-50 transition-colors">
                      <ExternalLink className="w-3 h-3" /> Ver post
                    </a>
                  </div>
                </div>
              ))}
            </div>

            <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 text-xs text-blue-700">
              <strong>Auto-comment activado:</strong> Cada vez que compartes, el sistema publica automáticamente un comentario de engagement (pregunta al audience) para mejorar el alcance orgánico en Facebook e Instagram.
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

/** Render one faceless video without publishing it, to approve the style. */
function VideoSample() {
  const [sample, setSample] = useState<any>(null)
  const [missing, setMissing] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  const load = () =>
    fetch("/api/social/video-sample").then(r => r.json()).then(d => {
      setSample(d.sample)
      setMissing(d.config?.missing || [])
      return d.sample
    }).catch(() => null)

  useEffect(() => { load() }, [])
  // Poll while rendering (Creatomate takes 1–3 minutes).
  useEffect(() => {
    if (!sample || sample.status === "succeeded" || sample.status === "failed") return
    const t = setTimeout(load, 8000)
    return () => clearTimeout(t)
  }, [sample])

  const generate = async () => {
    setBusy(true); setErr(null)
    try {
      const res = await fetch("/api/social/video-sample", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" })
      const d = await res.json()
      if (!res.ok) setErr(d.error || "No se pudo generar")
      else setSample(d.sample)
    } finally { setBusy(false) }
  }

  const rendering = sample && sample.status !== "succeeded" && sample.status !== "failed"
  return (
    <div className="rounded-xl border border-gray-200 bg-white px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-sm font-semibold text-gray-800">🎞️ Video de muestra</p>
          <p className="text-xs text-gray-500">Genera un video sin publicarlo para ver el estilo antes de activar martes y viernes.</p>
        </div>
        <button onClick={generate} disabled={busy || rendering || missing.length > 0}
          className="rounded-lg bg-gray-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-gray-800 disabled:opacity-50">
          {busy ? "Escribiendo guion y voz…" : rendering ? "Renderizando…" : "Generar video de muestra"}
        </button>
      </div>
      {missing.length > 0 && <p className="mt-2 text-xs text-amber-700">Falta configurar en Railway: {missing.join(", ")}</p>}
      <MusicLibrary />
      {err && <p className="mt-2 text-xs text-red-600">{err}</p>}
      {sample && (
        <div className="mt-3 space-y-2 text-xs text-gray-700">
          <p><strong>Título:</strong> {sample.title}</p>
          <p><strong>Gancho:</strong> {sample.hook}</p>
          {sample.provider && <p><strong>Voz:</strong> {sample.provider === "elevenlabs:karly" ? "Karly (ElevenLabs, colombiana)" : sample.provider === "openai" ? "Voz profesional en español (OpenAI)" : "Voz estándar de ElevenLabs"}</p>}
          <details><summary className="cursor-pointer font-semibold">Guion de la voz</summary><p className="mt-1 whitespace-pre-wrap">{sample.voice}</p></details>
          {rendering && <p className="text-blue-700">Renderizando el video (1–3 minutos)…</p>}
          {sample.status === "failed" && <p className="text-red-600">El render falló: {sample.error || "sin detalle"}</p>}
          {sample.status === "succeeded" && sample.url && (
            <div className="flex flex-wrap items-start gap-3">
              <video src={sample.url} controls playsInline className="h-80 rounded-lg bg-black" />
              <a href={sample.url} target="_blank" rel="noopener noreferrer" className="font-semibold text-indigo-600 hover:text-indigo-800">Abrir / descargar el video →</a>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

/** Background music for the automatic videos (tracks Catherine has rights to). */
function MusicLibrary() {
  const [tracks, setTracks] = useState<{ id: string; name: string }[]>([])
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => { fetch("/api/social/video-music").then(r => r.json()).then(d => setTracks(d.tracks || [])).catch(() => {}) }, [])

  const upload = async (f: File) => {
    setBusy(true); setErr(null)
    try {
      const fd = new FormData(); fd.append("file", f)
      const res = await fetch("/api/social/video-music", { method: "POST", body: fd })
      const d = await res.json()
      if (!res.ok) setErr(d.error || "No se pudo subir"); else setTracks(d.tracks || [])
    } finally { setBusy(false) }
  }
  const remove = async (id: string) => {
    const res = await fetch(`/api/social/video-music?id=${id}`, { method: "DELETE" })
    const d = await res.json(); setTracks(d.tracks || [])
  }

  return (
    <div className="mt-3 rounded-lg border border-gray-100 bg-gray-50 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-semibold text-gray-700">🎵 Música de fondo ({tracks.length}) — cada video usa una al azar, más baja cuando habla la voz</p>
        <label className="cursor-pointer rounded-lg border border-gray-300 bg-white px-2.5 py-1 text-xs font-semibold text-gray-700 hover:bg-gray-100">
          {busy ? "Subiendo…" : "+ Subir canción (MP3)"}
          <input type="file" accept="audio/*" className="hidden" disabled={busy}
            onChange={e => { const f = e.target.files?.[0]; if (f) upload(f); e.target.value = "" }} />
        </label>
      </div>
      {err && <p className="mt-1 text-xs text-red-600">{err}</p>}
      {tracks.length === 0 && (
        <p className="mt-1 text-xs text-gray-500">Sin música todavía. Usa canciones libres para uso comercial: YouTube Audio Library, Pixabay Music o la biblioteca comercial de CapCut. No uses canciones de radio: Facebook/Instagram silencian el video.</p>
      )}
      <div className="mt-2 flex flex-wrap gap-1.5">
        {tracks.map(t => (
          <span key={t.id} className="flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-xs text-gray-700 ring-1 ring-gray-200">
            {t.name}
            <button onClick={() => remove(t.id)} className="text-gray-400 hover:text-red-600">✕</button>
          </span>
        ))}
      </div>
    </div>
  )
}
