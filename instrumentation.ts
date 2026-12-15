export async function register() {
  // Only run in Node.js runtime (not Edge), and only in production/server
  if (process.env.NEXT_RUNTIME !== "nodejs") return

  const { schedule } = await import("node-cron")

  const secret = process.env.CRON_SECRET || ""
  const base = process.env.NEXT_PUBLIC_APP_URL || "https://lofty-production.up.railway.app"
  const headers: Record<string, string> = secret ? { Authorization: `Bearer ${secret}` } : {}

  // 9am ET = 13:00 UTC (EDT) — morning post
  schedule("0 13 * * *", () => {
    console.log("[cron] social autopilot — morning")
    fetch(`${base}/api/cron/social-autopilot?slot=morning`, { headers })
      .catch(e => console.error("[cron] morning error:", e))
  })

  // 6pm ET = 22:00 UTC (EDT) — evening post + HeyGen video on Tue/Fri
  schedule("0 22 * * *", () => {
    console.log("[cron] social autopilot — evening")
    fetch(`${base}/api/cron/social-autopilot?slot=evening`, { headers })
      .catch(e => console.error("[cron] evening error:", e))
  })

  // Monday 9:30am ET: the week's viral video idea + script, emailed to Catherine
  schedule("30 13 * * 1", () => {
    fetch(`${base}/api/cron/weekly-video-idea`, { headers }).catch(e => console.error("[cron] weekly-video-idea error:", e))
  })

  // Every 15 min: fire scheduled VAPI calls (Sofia outbound calls to leads)
  schedule("*/15 * * * *", () => {
    fetch(`${base}/api/cron/calls`, { headers }).catch(e => console.error("[cron] calls error:", e))
  })

  // Every 20 min: integration health check — alerts (SMS + email) only when a
  // service breaks or recovers (no report spam). Catches outages fast.
  schedule("*/20 * * * *", () => {
    fetch(`${base}/api/cron/system-check?report=0`, { headers })
      .catch(e => console.error("[cron] health-check error:", e))
  })

  // Daily 8am ET (12:00 UTC): full system status report email.
  schedule("0 12 * * *", () => {
    fetch(`${base}/api/cron/system-check?report=1`, { headers })
      .catch(e => console.error("[cron] daily report error:", e))
  })

  // Daily 9am Colombia (14:00 UTC): date-anchored event countdown reminders
  // (7 / 3 / 1 / 0 days before each event).
  schedule("0 14 * * *", () => {
    fetch(`${base}/api/cron/event-reminders`, { headers })
      .catch(e => console.error("[cron] event-reminders error:", e))
  })

  // Webinar sequence every 15 min: creates the Zoom meeting 3 days out, sends
  // the 1-day / 1-hour / live reminders and the post-session follow-up.
  // Listed in railway.toml too, but those [[crons]] entries never run — this
  // job had zero calls in production before it was added here.
  schedule("2,17,32,47 * * * *", () => {
    fetch(`${base}/api/cron/webinar-reminders`, { headers })
      .catch(e => console.error("[cron] webinar-reminders error:", e))
  })

  // Sofía's lead-attention jobs. Both were only listed in railway.toml, whose
  // [[crons]] entries never run — neither had a single request in production.
  //
  // 14:00 UTC (~9-10 AM ET): Warm → Hot pacing. Expires stale call tasks,
  // releases the next batch of queued Warm enrollments only while Catherine's
  // open call queue is under the cap, and builds her daily call-list task.
  schedule("0 14 * * *", () => {
    fetch(`${base}/api/cron/warm-plan-release`, { headers })
      .catch(e => console.error("[cron] warm-plan-release error:", e))
  })

  // 11:37 UTC (~7:30am ET): Sofía's morning briefing email for Catherine —
  // today's appointments, buy-now leads to call, replies, new leads.
  // Contract deadlines (escrow, inspection, financing, closing): text + email
  // Catherine about anything due within 2 days. 7:13 am Miami in winter.
  schedule("13 12 * * *", () => {
    fetch(`${base}/api/cron/transaction-deadlines`, { headers })
      .catch(e => console.error("[cron] transaction-deadlines error:", e))
  })

  schedule("37 11 * * *", () => {
    fetch(`${base}/api/cron/sofia-briefing`, { headers })
      .catch(e => console.error("[cron] sofia-briefing error:", e))
  })

  // 00:07 UTC (7:07pm EST / 8:07pm EDT — still the same ET day): the day's
  // call summary email for Catherine — who answered, who's interested, who to
  // call tomorrow. Skips days with no calls and no new leads.
  schedule("7 0 * * *", () => {
    fetch(`${base}/api/cron/call-summary`, { headers })
      .catch(e => console.error("[cron] call-summary error:", e))
  })

  // 15:23 UTC (10:23am EST / 11:23am EDT): renters → buyers. Rental leads get
  // a personal "with your rent you could own" comparison (email; SMS only with
  // consent), then one reminder 30 days later. Max 15 a day.
  schedule("23 15 * * *", () => {
    fetch(`${base}/api/cron/rent-to-buy`, { headers })
      .catch(e => console.error("[cron] rent-to-buy error:", e))
  })

  // 14:41 UTC (9:41am EST / 10:41am EDT): price-drop alerts — leads whose
  // saved home dropped in price, and /bajas-de-precio subscribers.
  schedule("41 14 * * *", () => {
    fetch(`${base}/api/cron/price-drops`, { headers })
      .catch(e => console.error("[cron] price-drops error:", e))
  })

  // Mondays 14:13 UTC (9:13am EST / 10:13am EDT): investor deal of the week —
  // picks this week's homes and emails Catherine a preview to approve.
  // Subscribers get it only after she approves it in the CRM (/oferta-semanal).
  schedule("13 14 * * 1", () => {
    fetch(`${base}/api/cron/investor-deal`, { headers })
      .catch(e => console.error("[cron] investor-deal error:", e))
  })
  // Shortly after each start: build this week's picks if none exist yet (and
  // preview them to Catherine); a no-op once they exist. Never emails subscribers.
  setTimeout(() => {
    fetch(`${base}/api/cron/investor-deal?build=1`, { headers })
      .catch(e => console.error("[cron] investor-deal build error:", e))
  }, 3 * 60 * 1000)

  // Daily 11:17 UTC: renew the Instagram token (60-day tokens expire silently;
  // ours did on Dec 8 2026 and DMs stopped). Also once shortly after each start.
  schedule("17 11 * * *", () => {
    fetch(`${base}/api/cron/instagram-token`, { headers })
      .catch(e => console.error("[cron] instagram-token error:", e))
  })
  setTimeout(() => {
    fetch(`${base}/api/cron/instagram-token`, { headers })
      .catch(e => console.error("[cron] instagram-token error:", e))
  }, 5 * 60 * 1000)

  // Daily 10:23 UTC: renew the TikTok token (access tokens last 24h). Also
  // once shortly after each start.
  schedule("23 10 * * *", () => {
    fetch(`${base}/api/cron/tiktok-token`, { headers })
      .catch(e => console.error("[cron] tiktok-token error:", e))
  })
  setTimeout(() => {
    fetch(`${base}/api/cron/tiktok-token`, { headers })
      .catch(e => console.error("[cron] tiktok-token error:", e))
  }, 6 * 60 * 1000)

  // Every 5 min: publish posts scheduled by hand in Redes sociales.
  schedule("*/5 * * * *", () => {
    fetch(`${base}/api/cron/social-scheduled`, { headers })
      .catch(e => console.error("[cron] social-scheduled error:", e))
  })

  // Every 30 min: Sofía answers new comments on the YouTube channel (YouTube
  // has no comment webhook, so it is polled).
  schedule("11,41 * * * *", () => {
    fetch(`${base}/api/cron/youtube-comments`, { headers })
      .catch(e => console.error("[cron] youtube-comments error:", e))
  })

  // Every 5 min: personalized lead videos — finished HeyGen renders are
  // stored on Cloudinary and sent to the lead.
  schedule("*/5 * * * *", () => {
    fetch(`${base}/api/cron/personal-videos`, { headers })
      .catch(e => console.error("[cron] personal-videos error:", e))
  })

  // Every 15 min: appointment reminders (24 h and 1 h before).
  schedule("4,19,34,49 * * * *", () => {
    fetch(`${base}/api/cron/appointment-reminders`, { headers })
      .catch(e => console.error("[cron] appointment-reminders error:", e))
  })

  // 16:00 UTC (~noon ET): the buy-now playbook — buy-now leads (lib/buyer-intent)
  // get a call task for Catherine, a call invite from Sofía and the Hot stage.
  schedule("0 16 * * *", () => {
    fetch(`${base}/api/cron/hot-buyer-followup`, { headers })
      .catch(e => console.error("[cron] hot-buyer-followup error:", e))
  })

  // Property-alert emails, also railway.toml-only until now.
  // Hourly (:05): Sofía emails buyers new MLS matches for their search —
  // bounded by EMAIL_DAILY_LIMIT, with a 60-day per-listing dedup.
  schedule("5 * * * *", () => {
    fetch(`${base}/api/cron/match-alerts`, { headers })
      .catch(e => console.error("[cron] match-alerts error:", e))
  })

  // Daily 12:47 UTC (~8:47 AM ET): one email per active saved search with
  // new listings that match it.
  schedule("47 12 * * *", () => {
    fetch(`${base}/api/cron/saved-search-alerts`, { headers })
      .catch(e => console.error("[cron] saved-search-alerts error:", e))
  })

  // Every hour: fire smart plans, SOI check, score decay, HeyGen video check
  schedule("0 * * * *", () => {
    Promise.allSettled([
      fetch(`${base}/api/cron/smart-plans`, { headers }),
      fetch(`${base}/api/cron/score-decay`, { headers }),
      fetch(`${base}/api/cron/soi-check`, { headers }),
      fetch(`${base}/api/cron/social-autopilot?slot=check`, { headers }),
    ])
  })

  // Daily MLS/IDX sync at 3 AM ET (07:00 UTC) — only activates when Bridge API token is configured
  if (process.env.BRIDGE_SERVER_TOKEN) {
    const mlsSecret = process.env.MLS_SYNC_SECRET || ""
    schedule("0 7 * * *", () => {
      console.log("[cron] MLS sync — daily listings update")
      fetch(`${base}/api/mls/sync`, {
        method: "POST",
        headers: mlsSecret ? { "x-sync-secret": mlsSecret } : {},
      }).then(r => r.json()).then(d => {
        console.log(`[cron] MLS sync done — ${d.created ?? 0} new, ${d.updated ?? 0} updated, ${d.errors ?? 0} errors`)
      }).catch(e => console.error("[cron] MLS sync error:", e))
    })
    console.log("[cron] MLS daily sync scheduled for 3am ET (BRIDGE_SERVER_TOKEN is set)")
  }

  console.log("[cron] scheduled: social autopilot 9am+6pm ET, calls every 15min, smart-plans+heygen hourly")
}
