// Runs idempotent ALTER TABLE statements using the Prisma client (not CLI).
// Avoids the wasm engine issue where prisma db push can't resolve DATABASE_URL.
const { PrismaClient } = require("@prisma/client")

const STMTS = [
  // Social → Comentarios: every IG / FB / YouTube comment and Sofía's answer
  `CREATE TABLE IF NOT EXISTS "SocialComment" (
    "id" TEXT NOT NULL,
    "platform" TEXT NOT NULL,
    "commentId" TEXT NOT NULL,
    "authorId" TEXT,
    "authorName" TEXT,
    "text" TEXT NOT NULL,
    "postId" TEXT,
    "postTitle" TEXT,
    "link" TEXT,
    "replyText" TEXT,
    "dmText" TEXT,
    "dmSent" BOOLEAN NOT NULL DEFAULT false,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SocialComment_pkey" PRIMARY KEY ("id")
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "SocialComment_commentId_key" ON "SocialComment"("commentId")`,
  `CREATE INDEX IF NOT EXISTS "SocialComment_createdAt_idx" ON "SocialComment"("createdAt")`,
  `CREATE INDEX IF NOT EXISTS "SocialComment_platform_createdAt_idx" ON "SocialComment"("platform", "createdAt")`,
  // Automatic webinar room (recorded presentation + chat)
  `ALTER TABLE "Webinar" ADD COLUMN IF NOT EXISTS "autoVideoUrl" TEXT`,
  `ALTER TABLE "Webinar" ADD COLUMN IF NOT EXISTS "ctaAtMins" INTEGER`,
  `ALTER TABLE "Webinar" ADD COLUMN IF NOT EXISTS "liveQaUrl" TEXT`,
  `CREATE TABLE IF NOT EXISTS "WebinarChat" (
    "id" TEXT NOT NULL,
    "webinarId" TEXT NOT NULL,
    "registrationId" TEXT,
    "author" TEXT NOT NULL,
    "name" TEXT,
    "text" TEXT NOT NULL,
    "needsCatherine" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "WebinarChat_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "WebinarChat_webinarId_fkey" FOREIGN KEY ("webinarId") REFERENCES "Webinar"("id") ON DELETE CASCADE ON UPDATE CASCADE
  )`,
  `CREATE INDEX IF NOT EXISTS "WebinarChat_webinarId_createdAt_idx" ON "WebinarChat"("webinarId", "createdAt")`,
  `CREATE INDEX IF NOT EXISTS "WebinarChat_registrationId_idx" ON "WebinarChat"("registrationId")`,
  // Copiloto de cierre (live call coaching in the dialer)
  `CREATE TABLE IF NOT EXISTS "CopilotSession" (
    "id" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "callSid" TEXT,
    "transcriptionSid" TEXT,
    "contactId" TEXT,
    "dialerCallId" TEXT,
    "userId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "error" TEXT,
    "summary" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CopilotSession_pkey" PRIMARY KEY ("id")
  )`,
  `CREATE INDEX IF NOT EXISTS "CopilotSession_callSid_idx" ON "CopilotSession"("callSid")`,
  `CREATE TABLE IF NOT EXISTS "CopilotLine" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "who" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CopilotLine_pkey" PRIMARY KEY ("id")
  )`,
  `CREATE INDEX IF NOT EXISTS "CopilotLine_sessionId_idx" ON "CopilotLine"("sessionId")`,
  `CREATE TABLE IF NOT EXISTS "CopilotCard" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "data" TEXT NOT NULL,
    "liked" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CopilotCard_pkey" PRIMARY KEY ("id")
  )`,
  `CREATE INDEX IF NOT EXISTS "CopilotCard_sessionId_idx" ON "CopilotCard"("sessionId")`,
  `CREATE INDEX IF NOT EXISTS "CopilotCard_liked_idx" ON "CopilotCard"("liked")`,
  // Instagram DMs in the unified inbox (Mensajes)
  `CREATE TABLE IF NOT EXISTS "InstagramMessage" (
    "id"        TEXT NOT NULL,
    "igsid"     TEXT NOT NULL,
    "body"      TEXT NOT NULL,
    "direction" TEXT NOT NULL DEFAULT 'INBOUND',
    "status"    TEXT NOT NULL DEFAULT 'SENT',
    "messageId" TEXT,
    "contactId" TEXT,
    "userId"    TEXT,
    "isRead"    BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "InstagramMessage_pkey" PRIMARY KEY ("id")
  )`,
  `CREATE INDEX IF NOT EXISTS "InstagramMessage_igsid_idx" ON "InstagramMessage"("igsid")`,
  `CREATE INDEX IF NOT EXISTS "InstagramMessage_contactId_idx" ON "InstagramMessage"("contactId")`,
  // Per-deal commission % (null = default setting)
  `ALTER TABLE "PipelineLead" ADD COLUMN IF NOT EXISTS "commissionPct" DOUBLE PRECISION`,
  `CREATE TABLE IF NOT EXISTS "SocialAutoPilotConfig" (
    "id"        TEXT NOT NULL,
    "isEnabled" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SocialAutoPilotConfig_pkey" PRIMARY KEY ("id")
  )`,
  // configurable bot buttons
  `ALTER TABLE "FacebookBotConfig" ADD COLUMN IF NOT EXISTS "greetingButtons" TEXT NOT NULL DEFAULT 'Sí, me interesa,Quiero más info'`,
  `ALTER TABLE "FacebookBotConfig" ADD COLUMN IF NOT EXISTS "intentButtonA" TEXT NOT NULL DEFAULT 'Comprar para vivir'`,
  `ALTER TABLE "FacebookBotConfig" ADD COLUMN IF NOT EXISTS "intentButtonB" TEXT NOT NULL DEFAULT 'Invertir / Airbnb'`,
  `ALTER TABLE "FacebookBotConfig" ADD COLUMN IF NOT EXISTS "intentButtonC" TEXT NOT NULL DEFAULT 'Solo explorando'`,
  `ALTER TABLE "InstagramBotConfig" ADD COLUMN IF NOT EXISTS "greetingButtons" TEXT NOT NULL DEFAULT 'Sí, me interesa,Quiero más info'`,
  `ALTER TABLE "InstagramBotConfig" ADD COLUMN IF NOT EXISTS "intentButtonA" TEXT NOT NULL DEFAULT 'Comprar para vivir'`,
  `ALTER TABLE "InstagramBotConfig" ADD COLUMN IF NOT EXISTS "intentButtonB" TEXT NOT NULL DEFAULT 'Invertir / Airbnb'`,
  `ALTER TABLE "InstagramBotConfig" ADD COLUMN IF NOT EXISTS "intentButtonC" TEXT NOT NULL DEFAULT 'Solo explorando'`,
  // multi-keyword campaigns
  `ALTER TABLE "FacebookBotCampaign" ADD COLUMN IF NOT EXISTS "keywords" TEXT NOT NULL DEFAULT ''`,
  `ALTER TABLE "InstagramBotCampaign" ADD COLUMN IF NOT EXISTS "keywords" TEXT NOT NULL DEFAULT ''`,
  // parallel dialer
  `ALTER TABLE "DialerSession" ADD COLUMN IF NOT EXISTS "activeCallSid" TEXT`,
  `ALTER TABLE "DialerSession" ADD COLUMN IF NOT EXISTS "agentIdentity" TEXT`,
  // YouTube OAuth refresh token
  `ALTER TABLE "SocialAccount" ADD COLUMN IF NOT EXISTS "refreshToken" TEXT`,
  // WhatsApp link, office address, website URL on website config
  `ALTER TABLE "WebsiteConfig" ADD COLUMN IF NOT EXISTS "whatsapp" TEXT`,
  `ALTER TABLE "WebsiteConfig" ADD COLUMN IF NOT EXISTS "agentAddress" TEXT`,
  `ALTER TABLE "WebsiteConfig" ADD COLUMN IF NOT EXISTS "agentWebsite" TEXT`,
  `ALTER TABLE "SocialPost" ADD COLUMN IF NOT EXISTS "errorMessage" TEXT`,
  // buyer match preference fields (migration 20260618000000)
  `ALTER TABLE "Contact" ADD COLUMN IF NOT EXISTS "buyerBathroomsMin" DOUBLE PRECISION`,
  `ALTER TABLE "Contact" ADD COLUMN IF NOT EXISTS "buyerMustHaves" TEXT`,
  `ALTER TABLE "Contact" ADD COLUMN IF NOT EXISTS "buyerTimelineMonths" INTEGER`,
  `ALTER TABLE "Contact" ADD COLUMN IF NOT EXISTS "buyerPurpose" TEXT`,
  `ALTER TABLE "Contact" ADD COLUMN IF NOT EXISTS "matchPrefsCompletedAt" TIMESTAMP(3)`,
  // buyer preferred interior levels / stories (1 = one story, 2 = two story, 3 = 3+)
  `ALTER TABLE "Contact" ADD COLUMN IF NOT EXISTS "buyerStories" INTEGER`,
  // Integration health monitor — tracks each service's up/down state + alert times
  `CREATE TABLE IF NOT EXISTS "IntegrationHealth" (
    "id"                  TEXT NOT NULL,
    "name"                TEXT NOT NULL,
    "ok"                  BOOLEAN NOT NULL DEFAULT true,
    "detail"              TEXT,
    "lastCheckedAt"       TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastOkAt"            TIMESTAMP(3),
    "lastDownAt"          TIMESTAMP(3),
    "lastAlertedAt"       TIMESTAMP(3),
    "consecutiveFailures" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "IntegrationHealth_pkey" PRIMARY KEY ("id")
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "IntegrationHealth_name_key" ON "IntegrationHealth"("name")`,
  // Manually-entered marketing spend per source/campaign — powers cost-per-lead + ROI
  `CREATE TABLE IF NOT EXISTS "MarketingSpend" (
    "id"        TEXT NOT NULL,
    "label"     TEXT NOT NULL,
    "display"   TEXT,
    "amount"    DOUBLE PRECISION NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "MarketingSpend_pkey" PRIMARY KEY ("id")
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "MarketingSpend_label_key" ON "MarketingSpend"("label")`,
  // dashboard hot-leads "remove from list" (dismiss) marker
  `ALTER TABLE "Contact" ADD COLUMN IF NOT EXISTS "hotLeadDismissedAt" TIMESTAMP(3)`,
  // property alert dedup table (migration 20260618010000)
  `CREATE TABLE IF NOT EXISTS "PropertyAlertSent" (
    "id" TEXT NOT NULL,
    "contactId" TEXT NOT NULL,
    "propertyId" TEXT NOT NULL,
    "sentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PropertyAlertSent_pkey" PRIMARY KEY ("id")
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "PropertyAlertSent_contactId_propertyId_key" ON "PropertyAlertSent"("contactId", "propertyId")`,
  // lead magnet guide system
  `CREATE TABLE IF NOT EXISTS "LeadMagnet" (
    "id"           TEXT NOT NULL,
    "keyword"      TEXT NOT NULL,
    "title"        TEXT NOT NULL,
    "description"  TEXT NOT NULL,
    "content"      TEXT NOT NULL,
    "scriptSource" TEXT,
    "pdfUrl"       TEXT,
    "guideUrl"     TEXT,
    "createdAt"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "LeadMagnet_pkey" PRIMARY KEY ("id")
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "LeadMagnet_keyword_key" ON "LeadMagnet"("keyword")`,
  `CREATE TABLE IF NOT EXISTS "LeadMagnetDelivery" (
    "id"          TEXT NOT NULL,
    "keyword"     TEXT NOT NULL,
    "channel"     TEXT NOT NULL,
    "deliveredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "contactId"   TEXT,
    CONSTRAINT "LeadMagnetDelivery_pkey" PRIMARY KEY ("id")
  )`,
  `ALTER TABLE "Contact" ADD COLUMN IF NOT EXISTS "instagramIgsid" TEXT`,
  `ALTER TABLE "Contact" ADD COLUMN IF NOT EXISTS "sofiaPausedAt" TIMESTAMP(3)`,
  `ALTER TABLE "SocialAutoPilotConfig" ADD COLUMN IF NOT EXISTS "videoEnabled" BOOLEAN NOT NULL DEFAULT TRUE`,
  // Saved IDX searches (new-listing alerts)
  `CREATE TABLE IF NOT EXISTS "SavedSearch" (
    "id"              TEXT NOT NULL,
    "contactId"       TEXT NOT NULL,
    "label"           TEXT NOT NULL,
    "city"            TEXT,
    "zip"             TEXT,
    "minPrice"        DOUBLE PRECISION,
    "maxPrice"        DOUBLE PRECISION,
    "minBeds"         INTEGER,
    "minBaths"        DOUBLE PRECISION,
    "propertySubType" TEXT,
    "isActive"        BOOLEAN NOT NULL DEFAULT true,
    "lastNotifiedAt"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt"       TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SavedSearch_pkey" PRIMARY KEY ("id")
  )`,
  `CREATE INDEX IF NOT EXISTS "SavedSearch_contactId_idx" ON "SavedSearch"("contactId")`,
  // Realtor referral partners
  `CREATE TABLE IF NOT EXISTS "ReferralPartner" (
    "id"        TEXT NOT NULL,
    "name"      TEXT NOT NULL,
    "email"     TEXT,
    "phone"     TEXT,
    "brokerage" TEXT,
    "feePct"    DOUBLE PRECISION,
    "isActive"  BOOLEAN NOT NULL DEFAULT true,
    "notes"     TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ReferralPartner_pkey" PRIMARY KEY ("id")
  )`,
  `CREATE TABLE IF NOT EXISTS "LeadReferral" (
    "id"        TEXT NOT NULL,
    "contactId" TEXT NOT NULL,
    "partnerId" TEXT NOT NULL,
    "status"    TEXT NOT NULL DEFAULT 'SENT',
    "notes"     TEXT,
    "sentAt"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "LeadReferral_pkey" PRIMARY KEY ("id")
  )`,
  `CREATE INDEX IF NOT EXISTS "LeadReferral_contactId_idx" ON "LeadReferral"("contactId")`,
  `CREATE INDEX IF NOT EXISTS "LeadReferral_partnerId_idx" ON "LeadReferral"("partnerId")`,
  // Partner portal access + activity trail
  `ALTER TABLE "ReferralPartner" ADD COLUMN IF NOT EXISTS "token" TEXT`,
  `ALTER TABLE "ReferralPartner" ADD COLUMN IF NOT EXISTS "lastLoginAt" TIMESTAMP(3)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "ReferralPartner_token_key" ON "ReferralPartner"("token")`,
  `CREATE TABLE IF NOT EXISTS "ReferralUpdate" (
    "id"         TEXT NOT NULL,
    "referralId" TEXT NOT NULL,
    "author"     TEXT NOT NULL DEFAULT 'PARTNER',
    "kind"       TEXT NOT NULL DEFAULT 'NOTE',
    "body"       TEXT NOT NULL,
    "createdAt"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ReferralUpdate_pkey" PRIMARY KEY ("id")
  )`,
  `CREATE INDEX IF NOT EXISTS "ReferralUpdate_referralId_idx" ON "ReferralUpdate"("referralId")`,
  // Inbox read tracking — existing messages start as read (clean slate), new ones unread
  `ALTER TABLE "SMSMessage" ADD COLUMN IF NOT EXISTS "isRead" BOOLEAN NOT NULL DEFAULT true`,
  `ALTER TABLE "SMSMessage" ALTER COLUMN "isRead" SET DEFAULT false`,
  `ALTER TABLE "WhatsAppMessage" ADD COLUMN IF NOT EXISTS "isRead" BOOLEAN NOT NULL DEFAULT true`,
  `ALTER TABLE "WhatsAppMessage" ALTER COLUMN "isRead" SET DEFAULT false`,
  `ALTER TABLE "FacebookMessage" ADD COLUMN IF NOT EXISTS "isRead" BOOLEAN NOT NULL DEFAULT true`,
  `ALTER TABLE "FacebookMessage" ALTER COLUMN "isRead" SET DEFAULT false`,
  // PipelineStage.rotPercent lives only in the retro-edited init migration —
  // make sure DBs created before it have the column (stage create/read safety)
  `ALTER TABLE "PipelineStage" ADD COLUMN IF NOT EXISTS "rotPercent" DOUBLE PRECISION`,
  // Twilio message SID — lets delivery receipts update the message status
  `ALTER TABLE "SMSMessage" ADD COLUMN IF NOT EXISTS "sid" TEXT`,

  // ── Webinars ──────────────────────────────────────────────────────────────
  // A weekly webinar cannot live in lib/events.ts: that file is a hardcoded
  // array of two September events in Colombia, so adding one needs a deploy.
  // These two tables are the same idea in the database.
  `CREATE TABLE IF NOT EXISTS "Webinar" (
    "id"             TEXT NOT NULL,
    "slug"           TEXT NOT NULL,
    "series"         TEXT,
    "title"          TEXT NOT NULL,
    "description"    TEXT NOT NULL,
    "projectSlug"    TEXT,
    "startsAt"       TIMESTAMP(3) NOT NULL,
    "durationMins"   INTEGER NOT NULL DEFAULT 60,
    "timezone"       TEXT NOT NULL DEFAULT 'America/New_York',
    "language"       TEXT NOT NULL DEFAULT 'es',
    "status"         TEXT NOT NULL DEFAULT 'SCHEDULED',
    "zoomMeetingId"  TEXT,
    "zoomJoinUrl"    TEXT,
    "zoomStartUrl"   TEXT,
    "replayUrl"      TEXT,
    "replayPostedAt" TIMESTAMP(3),
    "coverImageUrl"  TEXT,
    "createdAt"      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt"      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Webinar_pkey" PRIMARY KEY ("id")
  )`,
  `ALTER TABLE "Webinar" ADD COLUMN IF NOT EXISTS "invitedAt" TIMESTAMP(3)`,
  `ALTER TABLE "Webinar" ADD COLUMN IF NOT EXISTS "invitedCount" INTEGER NOT NULL DEFAULT 0`,
  `ALTER TABLE "Webinar" ADD COLUMN IF NOT EXISTS "invitedTags" TEXT NOT NULL DEFAULT '[]'`,
  `ALTER TABLE "Webinar" ADD COLUMN IF NOT EXISTS "repeatWeekly" BOOLEAN NOT NULL DEFAULT false`,
  `ALTER TABLE "Webinar" ADD COLUMN IF NOT EXISTS "autoInviteTags" TEXT NOT NULL DEFAULT '[]'`,
  // Re-queue the first automatic Reel (Nov 3), which Instagram was still
  // processing when the publisher gave up; the hourly check now waits for it.
  `UPDATE "SocialPost" SET "status" = 'CAPTIONS_PENDING', "errorMessage" = NULL WHERE "id" = 'cmw18f1xu000s512ftwpj1hbn' AND "status" = 'FAILED'`,
  `CREATE TABLE IF NOT EXISTS "GeneratedMedia" (
    "id"        TEXT NOT NULL,
    "mimeType"  TEXT NOT NULL,
    "data"      BYTEA NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "GeneratedMedia_pkey" PRIMARY KEY ("id")
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "Webinar_slug_key" ON "Webinar"("slug")`,
  `CREATE INDEX IF NOT EXISTS "Webinar_startsAt_idx" ON "Webinar"("startsAt")`,
  `CREATE INDEX IF NOT EXISTS "Webinar_series_idx" ON "Webinar"("series")`,

  `CREATE TABLE IF NOT EXISTS "WebinarRegistration" (
    "id"               TEXT NOT NULL,
    "webinarId"        TEXT NOT NULL,
    "contactId"        TEXT,
    "email"            TEXT NOT NULL,
    "firstName"        TEXT,
    "lastName"         TEXT,
    "phone"            TEXT,
    "source"           TEXT,
    "zoomRegistrantId" TEXT,
    "attended"         BOOLEAN NOT NULL DEFAULT false,
    "firstJoinedAt"    TIMESTAMP(3),
    "lastLeftAt"       TIMESTAMP(3),
    "secondsAttended"  INTEGER NOT NULL DEFAULT 0,
    "watchedPct"       INTEGER NOT NULL DEFAULT 0,
    "lastStage"        TEXT,
    "replaySentAt"     TIMESTAMP(3),
    "createdAt"        TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt"        TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "WebinarRegistration_pkey" PRIMARY KEY ("id")
  )`,
  // One row per person per webinar: the registration endpoint upserts on this,
  // so someone signing up twice updates their details instead of being counted
  // twice and reminded twice.
  `CREATE UNIQUE INDEX IF NOT EXISTS "WebinarRegistration_webinarId_email_key" ON "WebinarRegistration"("webinarId", "email")`,
  `CREATE INDEX IF NOT EXISTS "WebinarRegistration_webinarId_attended_idx" ON "WebinarRegistration"("webinarId", "attended")`,
  `CREATE INDEX IF NOT EXISTS "WebinarRegistration_contactId_idx" ON "WebinarRegistration"("contactId")`,
  `ALTER TABLE "WebinarRegistration" ADD COLUMN IF NOT EXISTS "roomSeenAt" TIMESTAMP(3)`,
  // Cascade on the webinar so deleting a cancelled session takes its signups
  // with it; the contact link is left alone (SET NULL) because a registration
  // is still a real event even if the contact row is later merged away.
  `ALTER TABLE "WebinarRegistration" DROP CONSTRAINT IF EXISTS "WebinarRegistration_webinarId_fkey"`,
  `ALTER TABLE "WebinarRegistration" ADD CONSTRAINT "WebinarRegistration_webinarId_fkey"
     FOREIGN KEY ("webinarId") REFERENCES "Webinar"("id") ON DELETE CASCADE ON UPDATE CASCADE`,
  `ALTER TABLE "WebinarRegistration" DROP CONSTRAINT IF EXISTS "WebinarRegistration_contactId_fkey"`,
  `ALTER TABLE "WebinarRegistration" ADD CONSTRAINT "WebinarRegistration_contactId_fkey"
     FOREIGN KEY ("contactId") REFERENCES "Contact"("id") ON DELETE SET NULL ON UPDATE CASCADE`,

  // On-demand replay watching. Separate from the live attendance columns above
  // on purpose — see the note on the model. Added as nullable/defaulted ALTERs
  // so the deploy does not need a table rewrite.
  `ALTER TABLE "WebinarRegistration" ADD COLUMN IF NOT EXISTS "watchToken" TEXT`,
  `ALTER TABLE "WebinarRegistration" ADD COLUMN IF NOT EXISTS "replaySeconds" INTEGER NOT NULL DEFAULT 0`,
  `ALTER TABLE "WebinarRegistration" ADD COLUMN IF NOT EXISTS "replayPct" INTEGER NOT NULL DEFAULT 0`,
  `ALTER TABLE "WebinarRegistration" ADD COLUMN IF NOT EXISTS "replayFirstAt" TIMESTAMP(3)`,

  // Personalized video page per lead (/v/[token]).
  `CREATE TABLE IF NOT EXISTS "PersonalVideo" (
    "id"            TEXT NOT NULL,
    "token"         TEXT NOT NULL,
    "contactId"     TEXT NOT NULL,
    "projectHref"   TEXT,
    "firstName"     TEXT NOT NULL,
    "script"        TEXT NOT NULL,
    "heygenVideoId" TEXT,
    "status"        TEXT NOT NULL DEFAULT 'PENDING',
    "videoUrl"      TEXT,
    "error"         TEXT,
    "sentAt"        TIMESTAMP(3),
    "views"         INTEGER NOT NULL DEFAULT 0,
    "firstViewedAt" TIMESTAMP(3),
    "lastViewedAt"  TIMESTAMP(3),
    "maxPct"        INTEGER NOT NULL DEFAULT 0,
    "createdBy"     TEXT,
    "createdAt"     TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt"     TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PersonalVideo_pkey" PRIMARY KEY ("id")
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "PersonalVideo_token_key" ON "PersonalVideo"("token")`,
  `CREATE INDEX IF NOT EXISTS "PersonalVideo_status_idx" ON "PersonalVideo"("status")`,
  `CREATE INDEX IF NOT EXISTS "PersonalVideo_contactId_idx" ON "PersonalVideo"("contactId")`,
  `ALTER TABLE "PersonalVideo" DROP CONSTRAINT IF EXISTS "PersonalVideo_contactId_fkey"`,
  `ALTER TABLE "PersonalVideo" ADD CONSTRAINT "PersonalVideo_contactId_fkey"
     FOREIGN KEY ("contactId") REFERENCES "Contact"("id") ON DELETE CASCADE ON UPDATE CASCADE`,
  `ALTER TABLE "WebinarRegistration" ADD COLUMN IF NOT EXISTS "replayLastAt" TIMESTAMP(3)`,
  `ALTER TABLE "WebinarRegistration" ADD COLUMN IF NOT EXISTS "replayEngagedAt" TIMESTAMP(3)`,
  // Nulls are fine under a unique index, so existing rows are filled afterwards
  // in Node (backfillWatchTokens) rather than with gen_random_uuid() here —
  // that keeps the migration off any assumption about the server's version or
  // installed extensions, and matches how partner tokens are already backfilled.
  `CREATE UNIQUE INDEX IF NOT EXISTS "WebinarRegistration_watchToken_key" ON "WebinarRegistration"("watchToken")`,
  // Price-drop alerts (saved searches of type PRICE_DROP + last-seen prices)
  `ALTER TABLE "SavedSearch" ADD COLUMN IF NOT EXISTS "alertType" TEXT NOT NULL DEFAULT 'NEW'`,
  `CREATE TABLE IF NOT EXISTS "ListingPriceSnapshot" (
    "listingKey" TEXT NOT NULL,
    "price"      DOUBLE PRECISION NOT NULL,
    "updatedAt"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ListingPriceSnapshot_pkey" PRIMARY KEY ("listingKey")
  )`,
  // Investor deal of the week (one stored pick per week)
  `CREATE TABLE IF NOT EXISTS "InvestorDeal" (
    "weekKey"   TEXT NOT NULL,
    "data"      TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "InvestorDeal_pkey" PRIMARY KEY ("weekKey")
  )`,
  // Catherine approves each week before it is sent
  `ALTER TABLE "InvestorDeal" ADD COLUMN IF NOT EXISTS "status" TEXT NOT NULL DEFAULT 'PENDING'`,
  `ALTER TABLE "InvestorDeal" ADD COLUMN IF NOT EXISTS "note" TEXT`,
  `ALTER TABLE "InvestorDeal" ADD COLUMN IF NOT EXISTS "approvedAt" TIMESTAMP(3)`,
  `ALTER TABLE "InvestorDeal" ADD COLUMN IF NOT EXISTS "sentAt" TIMESTAMP(3)`,
]

// ─── Email templates ─────────────────────────────────────────────────────────

const emailPorQueFlорida = `<div style="max-width:600px;margin:0 auto;font-family:Arial,sans-serif;background:#fff;">
<div style="background:linear-gradient(135deg,#1E3A5F 0%,#2D5A8E 100%);padding:36px 30px;text-align:center;">
  <h1 style="color:#D4AF37;margin:0;font-size:26px;font-weight:700;letter-spacing:-0.5px;">Catherine Gomez Realtor</h1>
  <p style="color:#fff;margin:6px 0 0;font-size:13px;opacity:0.85;">Miami &bull; Orlando &bull; Florida</p>
</div>
<img src="https://images.unsplash.com/photo-1533106497176-45ae19e68ba2?w=600&q=80" style="width:100%;height:220px;object-fit:cover;display:block;" alt="Miami Skyline"/>
<div style="padding:36px 30px;">
  <h2 style="color:#1E3A5F;font-size:20px;margin:0 0 14px;">¡Hola {first_name}! 👋</h2>
  <p style="color:#555;line-height:1.7;margin:0 0 18px;">Te preguntarás: <strong>¿Por qué tantos colombianos están comprando en Florida?</strong></p>
  <div style="background:#FEF3C7;border-left:4px solid #F59E0B;padding:14px 18px;margin:18px 0;border-radius:4px;">
    <p style="margin:0 0 8px;color:#92400E;font-weight:700;">¿Te identificas con alguno de estos?</p>
    <ul style="margin:0;color:#78350F;padding-left:18px;line-height:2;font-size:14px;">
      <li>Tu dinero pierde valor con la inflación y devaluación del peso</li>
      <li>Buscas una inversión segura fuera de Colombia</li>
      <li>Quieres generar ingresos pasivos en dólares</li>
      <li>No sabes si puedes comprar en USA sin ser ciudadano</li>
    </ul>
  </div>
  <p style="color:#555;line-height:1.7;margin:18px 0 14px;"><strong>Florida es la respuesta. Aquí te cuento por qué:</strong></p>
  <div style="background:#EFF6FF;padding:14px;border-radius:8px;border:1px solid #BFDBFE;margin-bottom:10px;">
    <p style="margin:0 0 4px;font-weight:700;color:#1E3A5F;">🏠 Propiedad + ingreso en USD</p>
    <p style="margin:0;color:#555;font-size:13px;line-height:1.6;">Miami ha valorizado un 60%+ en los últimos 5 años. Tu dinero trabaja para ti.</p>
  </div>
  <div style="background:#F0FFF4;padding:14px;border-radius:8px;border:1px solid #A7F3D0;margin-bottom:10px;">
    <p style="margin:0 0 4px;font-weight:700;color:#065F46;">🛡️ Protege tus ahorros del peso</p>
    <p style="margin:0;color:#555;font-size:13px;line-height:1.6;">Una propiedad en dólares es el mejor escudo contra la devaluación. Tu patrimonio en la moneda más fuerte del mundo.</p>
  </div>
  <div style="background:#FFF7F0;padding:14px;border-radius:8px;border:1px solid #FED7AA;margin-bottom:10px;">
    <p style="margin:0 0 4px;font-weight:700;color:#9A3412;">✈️ Sin green card, sin complicaciones</p>
    <p style="margin:0;color:#555;font-size:13px;line-height:1.6;">Solo necesitas tu pasaporte colombiano. Colombianos compran en Florida todos los días. Yo te guío paso a paso.</p>
  </div>
  <div style="text-align:center;margin:30px 0;">
    <a href="{calendly_url}" style="background:linear-gradient(135deg,#1E3A5F,#2D5A8E);color:#D4AF37;padding:15px 34px;border-radius:50px;text-decoration:none;font-weight:700;font-size:15px;display:inline-block;">📅 Agenda tu consulta gratuita</a>
    <p style="color:#888;font-size:11px;margin:10px 0 0;">Sin costo &bull; Sin compromiso &bull; En español</p>
  </div>
</div>
<div style="background:#1E3A5F;padding:22px 30px;text-align:center;">
  <p style="color:#D4AF37;margin:0 0 6px;font-weight:700;font-size:15px;">Catherine Gomez, Realtor</p>
  <p style="color:#fff;margin:0;font-size:12px;opacity:0.85;">📞 305.283.0872 &bull; 🌐 catherinegomezrealtor.com</p>
</div>
</div>`

const emailAirbnbOrlando = `<div style="max-width:600px;margin:0 auto;font-family:Arial,sans-serif;background:#fff;">
<div style="background:linear-gradient(135deg,#1E3A5F 0%,#2D5A8E 100%);padding:36px 30px;text-align:center;">
  <h1 style="color:#D4AF37;margin:0;font-size:26px;font-weight:700;">Catherine Gomez Realtor</h1>
  <p style="color:#fff;margin:6px 0 0;font-size:13px;opacity:0.85;">Miami &bull; Orlando &bull; Florida</p>
</div>
<img src="https://images.unsplash.com/photo-1574267432553-4b4628081c31?w=600&q=80" style="width:100%;height:220px;object-fit:cover;display:block;" alt="Orlando Florida"/>
<div style="padding:36px 30px;">
  <h2 style="color:#1E3A5F;font-size:20px;margin:0 0 14px;">{first_name}, ¿cuánto genera un Airbnb en Orlando? 🏡</h2>
  <p style="color:#555;line-height:1.7;margin:0 0 18px;">Orlando es el destino turístico #1 de USA con <strong>75 millones de visitantes al año</strong>. Eso se traduce en demanda constante — e ingresos para ti en dólares.</p>
  <div style="background:#F8FAFC;border-radius:10px;overflow:hidden;margin:20px 0;">
    <div style="background:#1E3A5F;padding:11px 18px;">
      <p style="color:#D4AF37;margin:0;font-weight:700;font-size:13px;">📊 INGRESOS ESTIMADOS AIRBNB — ORLANDO</p>
    </div>
    <table style="width:100%;border-collapse:collapse;font-size:13px;">
      <tr style="background:#EFF6FF;">
        <td style="padding:12px 18px;color:#555;border-bottom:1px solid #E2E8F0;">Casa 3 habitaciones (cerca Disney)</td>
        <td style="padding:12px 18px;color:#1E3A5F;font-weight:700;text-align:right;border-bottom:1px solid #E2E8F0;">$2,500 – $4,000/mes</td>
      </tr>
      <tr>
        <td style="padding:12px 18px;color:#555;border-bottom:1px solid #E2E8F0;">Condo 2 habitaciones (zona turística)</td>
        <td style="padding:12px 18px;color:#1E3A5F;font-weight:700;text-align:right;border-bottom:1px solid #E2E8F0;">$1,500 – $2,500/mes</td>
      </tr>
      <tr style="background:#EFF6FF;">
        <td style="padding:12px 18px;color:#555;">Villa con piscina (zona premium)</td>
        <td style="padding:12px 18px;color:#1E3A5F;font-weight:700;text-align:right;">$4,000 – $7,000/mes</td>
      </tr>
    </table>
  </div>
  <p style="color:#555;line-height:1.7;margin:0 0 18px;">Y lo mejor: <strong>puedes manejarlo todo desde Colombia</strong>. Contratas una empresa local de administración y cobras en dólares sin mover un dedo.</p>
  <div style="margin:18px 0;">
    <p style="margin:0 0 10px;color:#555;font-size:13px;line-height:1.7;">🎢 <strong>75M+ turistas/año</strong> — demanda garantizada gracias a Disney, Universal y SeaWorld</p>
    <p style="margin:0 0 10px;color:#555;font-size:13px;line-height:1.7;">📈 <strong>Valorización constante</strong> — Orlando creció 45%+ en valor de propiedades en los últimos 4 años</p>
    <p style="margin:0;color:#555;font-size:13px;line-height:1.7;">🌍 <strong>Gestión remota</strong> — empresas locales manejan todo, tú recibes el dinero</p>
  </div>
  <div style="text-align:center;margin:30px 0;">
    <a href="{calendly_url}" style="background:linear-gradient(135deg,#1E3A5F,#2D5A8E);color:#D4AF37;padding:15px 34px;border-radius:50px;text-decoration:none;font-weight:700;font-size:15px;display:inline-block;">🎯 Ver propiedades en Orlando</a>
    <p style="color:#888;font-size:11px;margin:10px 0 0;">Llamada de 15 min &bull; Sin costo &bull; En español</p>
  </div>
</div>
<div style="background:#1E3A5F;padding:22px 30px;text-align:center;">
  <p style="color:#D4AF37;margin:0 0 6px;font-weight:700;font-size:15px;">Catherine Gomez, Realtor</p>
  <p style="color:#fff;margin:0;font-size:12px;opacity:0.85;">📞 305.283.0872 &bull; 🌐 catherinegomezrealtor.com</p>
</div>
</div>`

const emailPasoAPaso = `<div style="max-width:600px;margin:0 auto;font-family:Arial,sans-serif;background:#fff;">
<div style="background:linear-gradient(135deg,#1E3A5F 0%,#2D5A8E 100%);padding:36px 30px;text-align:center;">
  <h1 style="color:#D4AF37;margin:0;font-size:26px;font-weight:700;">Catherine Gomez Realtor</h1>
  <p style="color:#fff;margin:6px 0 0;font-size:13px;opacity:0.85;">Miami &bull; Orlando &bull; Florida</p>
</div>
<img src="https://images.unsplash.com/photo-1560518883-ce09059eeffa?w=600&q=80" style="width:100%;height:200px;object-fit:cover;display:block;" alt="Keys to your new home"/>
<div style="padding:36px 30px;">
  <h2 style="color:#1E3A5F;font-size:20px;margin:0 0 6px;">Guía completa: cómo un colombiano compra en USA 🏡</h2>
  <p style="color:#777;font-size:13px;margin:0 0 22px;">Es más simple de lo que imaginas, {first_name}.</p>
  <div style="counter-reset:step;">
    <div style="display:flex;gap:14px;margin-bottom:16px;align-items:flex-start;">
      <div style="min-width:32px;height:32px;background:#1E3A5F;color:#D4AF37;border-radius:50%;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:14px;flex-shrink:0;">1</div>
      <div>
        <p style="margin:0 0 4px;font-weight:700;color:#1E3A5F;font-size:14px;">Consulta inicial gratuita con Catherine</p>
        <p style="margin:0;color:#666;font-size:13px;line-height:1.6;">Definimos tu presupuesto, zona (Miami u Orlando) y tipo de inversión. Todo en español, sin costo.</p>
      </div>
    </div>
    <div style="display:flex;gap:14px;margin-bottom:16px;align-items:flex-start;">
      <div style="min-width:32px;height:32px;background:#1E3A5F;color:#D4AF37;border-radius:50%;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:14px;flex-shrink:0;">2</div>
      <div>
        <p style="margin:0 0 4px;font-weight:700;color:#1E3A5F;font-size:14px;">Pre-aprobación hipotecaria (si aplica)</p>
        <p style="margin:0;color:#666;font-size:13px;line-height:1.6;">Colombianos SÍ pueden obtener hipoteca en USA con pasaporte y extractos bancarios. Te conecto con prestamistas de confianza que hablan español.</p>
      </div>
    </div>
    <div style="display:flex;gap:14px;margin-bottom:16px;align-items:flex-start;">
      <div style="min-width:32px;height:32px;background:#1E3A5F;color:#D4AF37;border-radius:50%;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:14px;flex-shrink:0;">3</div>
      <div>
        <p style="margin:0 0 4px;font-weight:700;color:#1E3A5F;font-size:14px;">Selección y oferta de la propiedad</p>
        <p style="margin:0;color:#666;font-size:13px;line-height:1.6;">Te presento opciones que van con tu meta. Puedes verlas en video tour desde Colombia. Hacemos la oferta juntos.</p>
      </div>
    </div>
    <div style="display:flex;gap:14px;margin-bottom:16px;align-items:flex-start;">
      <div style="min-width:32px;height:32px;background:#1E3A5F;color:#D4AF37;border-radius:50%;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:14px;flex-shrink:0;">4</div>
      <div>
        <p style="margin:0 0 4px;font-weight:700;color:#1E3A5F;font-size:14px;">Inspección y cierre</p>
        <p style="margin:0;color:#666;font-size:13px;line-height:1.6;">Inspeccionamos la propiedad. El cierre puede hacerse firmando documentos online o con poder notarial desde Colombia.</p>
      </div>
    </div>
    <div style="display:flex;gap:14px;align-items:flex-start;">
      <div style="min-width:32px;height:32px;background:#D4AF37;color:#1E3A5F;border-radius:50%;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:14px;flex-shrink:0;">✓</div>
      <div>
        <p style="margin:0 0 4px;font-weight:700;color:#D4AF37;font-size:14px;">¡Eres propietario en USA! 🎉</p>
        <p style="margin:0;color:#666;font-size:13px;line-height:1.6;">En promedio el proceso toma 45-60 días. Puedes empezar a generar ingresos inmediatamente.</p>
      </div>
    </div>
  </div>
  <div style="background:#F0FFF4;border:1px solid #A7F3D0;border-radius:8px;padding:16px;margin:22px 0;">
    <p style="margin:0 0 8px;font-weight:700;color:#065F46;font-size:13px;">📄 Documentos que necesitas (desde Colombia)</p>
    <p style="margin:0;color:#555;font-size:13px;line-height:1.9;">✅ Pasaporte colombiano vigente &nbsp; ✅ Extractos bancarios (últimos 6 meses)<br>✅ Declaración de renta &nbsp; ✅ Carta laboral o prueba de ingresos</p>
  </div>
  <div style="text-align:center;margin:28px 0;">
    <a href="{calendly_url}" style="background:linear-gradient(135deg,#1E3A5F,#2D5A8E);color:#D4AF37;padding:15px 34px;border-radius:50px;text-decoration:none;font-weight:700;font-size:15px;display:inline-block;">🚀 Empecemos juntos — Es gratis</a>
    <p style="color:#888;font-size:11px;margin:10px 0 0;">catherinegomezrealtor.com &bull; 305.283.0872</p>
  </div>
</div>
<div style="background:#1E3A5F;padding:22px 30px;text-align:center;">
  <p style="color:#D4AF37;margin:0 0 6px;font-weight:700;font-size:15px;">Catherine Gomez, Realtor</p>
  <p style="color:#fff;margin:0;font-size:12px;opacity:0.85;">📞 305.283.0872 &bull; 🌐 catherinegomezrealtor.com</p>
</div>
</div>`

const emailConsultaGratuita = `<div style="max-width:600px;margin:0 auto;font-family:Arial,sans-serif;background:#fff;">
<div style="background:linear-gradient(135deg,#1E3A5F 0%,#2D5A8E 100%);padding:36px 30px;text-align:center;">
  <h1 style="color:#D4AF37;margin:0;font-size:26px;font-weight:700;">Catherine Gomez Realtor</h1>
  <p style="color:#fff;margin:6px 0 0;font-size:13px;opacity:0.85;">Miami &bull; Orlando &bull; Florida</p>
</div>
<div style="background:#D4AF37;padding:14px 30px;text-align:center;">
  <p style="margin:0;color:#1E3A5F;font-weight:700;font-size:14px;">🎁 OFERTA EXCLUSIVA PARA INVERSIONISTAS COLOMBIANOS</p>
</div>
<img src="https://images.unsplash.com/photo-1486406146926-c627a92ad1ab?w=600&q=80" style="width:100%;height:200px;object-fit:cover;display:block;" alt="Miami Investment"/>
<div style="padding:36px 30px;">
  <h2 style="color:#1E3A5F;font-size:20px;margin:0 0 10px;">{first_name}, tu consulta gratuita con Catherine te espera 🏆</h2>
  <p style="color:#555;line-height:1.7;margin:0 0 22px;">Hemos compartido mucha información contigo estas semanas. Ahora llega el momento de convertir ese conocimiento en acción real.</p>
  <div style="background:#1E3A5F;border-radius:10px;padding:20px 22px;margin:20px 0;">
    <p style="color:#D4AF37;font-weight:700;margin:0 0 12px;font-size:14px;">En tu consulta de 30 min vas a:</p>
    <p style="color:#fff;font-size:13px;line-height:2;margin:0;">✅ Definir tu presupuesto real en dólares<br>✅ Elegir entre Miami u Orlando según tus metas<br>✅ Conocer propiedades disponibles HOY<br>✅ Entender el proceso de compra paso a paso<br>✅ Resolver TODAS tus dudas sobre comprar desde Colombia</p>
  </div>
  <div style="background:#FFFBEB;border:1px solid #FDE68A;border-radius:8px;padding:14px 18px;margin:20px 0;">
    <p style="margin:0;color:#92400E;font-size:13px;line-height:1.7;"><strong>⚠️ El mercado de Florida sigue subiendo.</strong> Las propiedades que hoy cuestan $250,000 pueden valer $300,000 en 18 meses. Cada mes que esperas es dinero que dejas sobre la mesa.</p>
  </div>
  <div style="text-align:center;margin:30px 0;">
    <a href="{calendly_url}" style="background:#D4AF37;color:#1E3A5F;padding:18px 40px;border-radius:50px;text-decoration:none;font-weight:700;font-size:16px;display:inline-block;letter-spacing:0.3px;">📅 AGENDA TU CONSULTA GRATUITA</a>
    <p style="color:#888;font-size:11px;margin:10px 0 0;">30 minutos &bull; En español &bull; Sin compromiso</p>
    <p style="color:#555;font-size:13px;margin:14px 0 0;">O llámame directamente: <strong style="color:#1E3A5F;">305.283.0872</strong></p>
  </div>
  <p style="color:#888;font-size:12px;text-align:center;line-height:1.6;">Catherine Gomez Realtor &bull; <a href="https://catherinegomezrealtor.com" style="color:#1E3A5F;">catherinegomezrealtor.com</a></p>
</div>
<div style="background:#1E3A5F;padding:22px 30px;text-align:center;">
  <p style="color:#D4AF37;margin:0 0 6px;font-weight:700;font-size:15px;">Catherine Gomez, Realtor</p>
  <p style="color:#fff;margin:0;font-size:12px;opacity:0.85;">📞 305.283.0872 &bull; 🌐 catherinegomezrealtor.com</p>
</div>
</div>`

// ─── First-Time Buyers smart plan seed ───────────────────────────────────────

async function seedFirstTimeBuyersPlan(db) {
  const exists = await db.smartPlan.findFirst({
    where: { name: "Compradores de Primera Vez — Guía Educativa" },
  })
  if (exists) {
    console.log("[db-migrate] First-Time Buyers plan already exists, skipping")
    return
  }

  await db.smartPlan.create({
    data: {
      name: "Compradores de Primera Vez — Guía Educativa",
      description: "Plan educativo de 30 días en español para compradores de primera vez. Guía paso a paso: crédito, pago inicial, pre-aprobación, búsqueda y cierre.",
      trigger: "NEW_LEAD",
      isActive: true,
      steps: {
        create: [
          {
            order: 0,
            type: "EMAIL",
            delay: 0,
            subject: "¡Bienvenido(a) a tu viaje hacia tu primera casa!",
            content: `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;background:#fff;">
<div style="background:linear-gradient(135deg,#4F46E5 0%,#7C3AED 100%);padding:36px 30px;text-align:center;">
  <h1 style="color:#fff;margin:0;font-size:24px;font-weight:700;">Catherine Gomez Realtor</h1>
  <p style="color:rgba(255,255,255,0.85);margin:6px 0 0;font-size:13px;">Tu asesora de bienes raíces en Miami</p>
</div>
<img src="https://images.unsplash.com/photo-1560518883-ce09059eeffa?w=600&q=80" style="width:100%;height:200px;object-fit:cover;display:block;" alt="New Home"/>
<div style="padding:36px 30px;">
  <h2 style="color:#4F46E5;font-size:20px;margin:0 0 14px;">¡Hola {first_name}! 🏠</h2>
  <p style="color:#555;line-height:1.7;margin:0 0 14px;">¡Felicidades por dar el primer paso hacia tu hogar propio! Vamos a guiarte paso a paso en este emocionante proceso.</p>
  <div style="background:#EEF2FF;border-radius:8px;padding:18px;margin:18px 0;">
    <p style="margin:0 0 10px;font-weight:700;color:#4F46E5;">¿Qué aprenderás en las próximas semanas?</p>
    <p style="margin:0;color:#555;font-size:13px;line-height:2;">✅ Cómo mejorar tu crédito<br>✅ El proceso de pre-aprobación<br>✅ Cómo ahorrar para el pago inicial<br>✅ Qué buscar en una propiedad<br>✅ El proceso de cierre</p>
  </div>
  <div style="text-align:center;margin:28px 0;">
    <a href="{calendly_url}" style="background:#4F46E5;color:#fff;padding:14px 32px;border-radius:50px;text-decoration:none;font-weight:700;font-size:15px;display:inline-block;">📅 Agenda tu consulta gratuita</a>
    <p style="color:#888;font-size:11px;margin:8px 0 0;">Sin costo · Sin compromiso · En español</p>
  </div>
</div>
<div style="background:#4F46E5;padding:20px 30px;text-align:center;">
  <p style="color:#fff;margin:0 0 4px;font-weight:700;">Catherine Gomez, Realtor</p>
  <p style="color:rgba(255,255,255,0.8);margin:0;font-size:12px;">📞 {agent_phone} · catherinegomezrealtor.com</p>
</div>
</div>`,
          },
          {
            order: 1,
            type: "SMS",
            delay: 2,
            content: "Hola {first_name}! Soy Sofía, asistente de Catherine Gomez Realtor 🏠 ¿Sabías que puedes calificar para hasta $15,000 en asistencia para comprador de primera vez? Catherine te explica todo: {calendly_url}",
          },
          {
            order: 2,
            type: "EMAIL",
            delay: 5,
            subject: "Paso 1: Conoce tu puntaje de crédito 💳",
            content: `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;background:#fff;">
<div style="background:linear-gradient(135deg,#4F46E5 0%,#7C3AED 100%);padding:36px 30px;text-align:center;">
  <h1 style="color:#fff;margin:0;font-size:24px;">Catherine Gomez Realtor</h1>
</div>
<div style="padding:36px 30px;">
  <h2 style="color:#4F46E5;font-size:20px;margin:0 0 14px;">Tu Crédito es tu Poder 💳</h2>
  <p style="color:#555;line-height:1.7;margin:0 0 14px;">Hola {first_name}, el primer paso para comprar una casa es conocer tu puntaje de crédito.</p>
  <div style="background:#F8FAFC;border-radius:8px;padding:18px;margin:18px 0;border:1px solid #E2E8F0;">
    <p style="margin:0 0 8px;font-weight:700;color:#1E3A5F;">¿Qué necesitas saber?</p>
    <p style="margin:0;color:#555;font-size:13px;line-height:2;">📊 Puntaje de 620+ → préstamos convencionales<br>📊 Puntaje de 580+ → préstamos FHA (ideal para primera vez)<br>💡 Ve tu crédito gratis en AnnualCreditReport.com</p>
  </div>
  <p style="color:#555;line-height:1.7;">¿Tienes preguntas sobre tu crédito? Catherine puede conectarte con prestamistas de confianza que hablan español.</p>
  <div style="text-align:center;margin:24px 0;">
    <a href="{calendly_url}" style="background:#4F46E5;color:#fff;padding:14px 32px;border-radius:50px;text-decoration:none;font-weight:700;display:inline-block;">Hablar con Catherine →</a>
  </div>
</div>
<div style="background:#4F46E5;padding:20px 30px;text-align:center;">
  <p style="color:#fff;margin:0 0 4px;font-weight:700;">Catherine Gomez, Realtor</p>
  <p style="color:rgba(255,255,255,0.8);margin:0;font-size:12px;">📞 {agent_phone} · catherinegomezrealtor.com</p>
</div>
</div>`,
          },
          {
            order: 3,
            type: "EMAIL",
            delay: 10,
            subject: "Paso 2: ¿Cuánto necesitas para el pago inicial? 💰",
            content: `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;background:#fff;">
<div style="background:linear-gradient(135deg,#4F46E5 0%,#7C3AED 100%);padding:36px 30px;text-align:center;">
  <h1 style="color:#fff;margin:0;font-size:24px;">Catherine Gomez Realtor</h1>
</div>
<div style="padding:36px 30px;">
  <h2 style="color:#4F46E5;font-size:20px;margin:0 0 14px;">El Pago Inicial — Más Fácil de lo que Crees 💰</h2>
  <p style="color:#555;line-height:1.7;margin:0 0 14px;">Hola {first_name}, uno de los mitos más comunes es que necesitas el 20% de pago inicial. ¡Hay opciones mucho más accesibles!</p>
  <div style="background:#F0FFF4;border:1px solid #A7F3D0;border-radius:8px;padding:18px;margin:18px 0;">
    <p style="margin:0;color:#555;font-size:13px;line-height:2;">🏦 <strong>FHA:</strong> Solo 3.5% de pago inicial<br>🏦 <strong>Convencional:</strong> Desde 3% para primera vez<br>🏦 <strong>VA:</strong> 0% si eres veterano o militar<br>🎁 <strong>Asistencia:</strong> Hasta $25,000 en algunos programas</p>
  </div>
  <p style="color:#555;line-height:1.7;">Catherine trabaja con prestamistas especializados en compradores de primera vez.</p>
  <div style="text-align:center;margin:24px 0;">
    <a href="{calendly_url}" style="background:#4F46E5;color:#fff;padding:14px 32px;border-radius:50px;text-decoration:none;font-weight:700;display:inline-block;">📅 Agenda tu consulta gratuita</a>
  </div>
</div>
<div style="background:#4F46E5;padding:20px 30px;text-align:center;">
  <p style="color:#fff;margin:0 0 4px;font-weight:700;">Catherine Gomez, Realtor</p>
  <p style="color:rgba(255,255,255,0.8);margin:0;font-size:12px;">📞 {agent_phone} · catherinegomezrealtor.com</p>
</div>
</div>`,
          },
          {
            order: 4,
            type: "SMS",
            delay: 14,
            content: "Hola {first_name}! Ya tienes pre-aprobación? 🔑 Es el paso más importante. Catherine puede conectarte con prestamistas de confianza hoy — llámala: {agent_phone} o agenda: {calendly_url}",
          },
          {
            order: 5,
            type: "EMAIL",
            delay: 18,
            subject: "Paso 3: Pre-aprobación — Tu llave maestra 🔑",
            content: `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;background:#fff;">
<div style="background:linear-gradient(135deg,#4F46E5 0%,#7C3AED 100%);padding:36px 30px;text-align:center;">
  <h1 style="color:#fff;margin:0;font-size:24px;">Catherine Gomez Realtor</h1>
</div>
<div style="padding:36px 30px;">
  <h2 style="color:#4F46E5;font-size:20px;margin:0 0 14px;">La Pre-aprobación te da Poder de Negociación 🔑</h2>
  <p style="color:#555;line-height:1.7;margin:0 0 14px;">Hola {first_name}, tener una carta de pre-aprobación es como tener una llave maestra — los vendedores te toman más en serio y puedes negociar mejor.</p>
  <div style="background:#F8FAFC;border-radius:8px;padding:18px;margin:18px 0;border:1px solid #E2E8F0;">
    <p style="margin:0 0 8px;font-weight:700;color:#1E3A5F;">Documentos típicamente necesarios:</p>
    <p style="margin:0;color:#555;font-size:13px;line-height:2;">📄 Últimas 2 declaraciones de impuestos<br>📄 Últimos 2 meses de estados de cuenta<br>📄 Comprobantes de ingreso (últimas 2 quincenas)<br>📄 Identificación oficial</p>
  </div>
  <div style="text-align:center;margin:24px 0;">
    <a href="{calendly_url}" style="background:#4F46E5;color:#fff;padding:14px 32px;border-radius:50px;text-decoration:none;font-weight:700;display:inline-block;">🚀 Agenda tu cita hoy — Es gratis</a>
  </div>
</div>
<div style="background:#4F46E5;padding:20px 30px;text-align:center;">
  <p style="color:#fff;margin:0 0 4px;font-weight:700;">Catherine Gomez, Realtor</p>
  <p style="color:rgba(255,255,255,0.8);margin:0;font-size:12px;">📞 {agent_phone} · catherinegomezrealtor.com</p>
</div>
</div>`,
          },
          {
            order: 6,
            type: "TASK",
            delay: 21,
            taskType: "CALL",
            taskTitle: "Llamar a {first_name} — Revisión de Pre-calificación",
            content: "Verificar si el cliente ha revisado su crédito y tiene preguntas sobre el pago inicial. Ofrecer conectar con prestamistas de confianza.",
          },
          {
            order: 7,
            type: "EMAIL",
            delay: 25,
            subject: "Paso 4: Encontrando tu hogar ideal en Miami 🏡",
            content: `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;background:#fff;">
<div style="background:linear-gradient(135deg,#4F46E5 0%,#7C3AED 100%);padding:36px 30px;text-align:center;">
  <h1 style="color:#fff;margin:0;font-size:24px;">Catherine Gomez Realtor</h1>
</div>
<img src="https://images.unsplash.com/photo-1533106497176-45ae19e68ba2?w=600&q=80" style="width:100%;height:200px;object-fit:cover;display:block;" alt="Miami"/>
<div style="padding:36px 30px;">
  <h2 style="color:#4F46E5;font-size:20px;margin:0 0 14px;">¿Qué buscar en tu primera casa? 🏡</h2>
  <p style="color:#555;line-height:1.7;margin:0 0 14px;">Hola {first_name}, ahora viene la parte emocionante — ¡buscar tu hogar! Aquí lo que Catherine recomienda considerar:</p>
  <div style="background:#F8FAFC;border-radius:8px;padding:18px;margin:18px 0;border:1px solid #E2E8F0;">
    <p style="margin:0;color:#555;font-size:13px;line-height:2.2;">📍 <strong>Ubicación:</strong> Escuelas, transporte, seguridad<br>🏠 <strong>Estado:</strong> ¿Qué tan nuevo es el techo y los sistemas?<br>💹 <strong>Valor de reventa:</strong> ¿El vecindario está en crecimiento?<br>📐 <strong>Espacio:</strong> ¿Tiene cuartos suficientes para tu familia?</p>
  </div>
  <div style="text-align:center;margin:24px 0;">
    <a href="{calendly_url}" style="background:#4F46E5;color:#fff;padding:14px 32px;border-radius:50px;text-decoration:none;font-weight:700;display:inline-block;">🔍 Iniciar búsqueda con Catherine</a>
  </div>
</div>
<div style="background:#4F46E5;padding:20px 30px;text-align:center;">
  <p style="color:#fff;margin:0 0 4px;font-weight:700;">Catherine Gomez, Realtor</p>
  <p style="color:rgba(255,255,255,0.8);margin:0;font-size:12px;">📞 {agent_phone} · catherinegomezrealtor.com</p>
</div>
</div>`,
          },
          {
            order: 8,
            type: "SMS",
            delay: 28,
            content: "Hola {first_name}! ¿Listo para ver propiedades? 🏠 Catherine tiene acceso a listings exclusivos en Miami que no están en Zillow. Agenda aquí: {calendly_url} · {agent_phone}",
          },
          {
            order: 9,
            type: "EMAIL",
            delay: 30,
            subject: "¡El paso final — hacer una oferta! 🎉",
            content: `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;background:#fff;">
<div style="background:linear-gradient(135deg,#4F46E5 0%,#7C3AED 100%);padding:36px 30px;text-align:center;">
  <h1 style="color:#fff;margin:0;font-size:24px;">Catherine Gomez Realtor</h1>
</div>
<div style="padding:36px 30px;">
  <h2 style="color:#4F46E5;font-size:20px;margin:0 0 14px;">¡El Paso Final — Hacer una Oferta! 🎉</h2>
  <p style="color:#555;line-height:1.7;margin:0 0 14px;">Hola {first_name}, cuando encuentres la propiedad perfecta, Catherine te guiará para hacer una oferta competitiva.</p>
  <div style="background:#F8FAFC;border-radius:8px;padding:18px;margin:18px 0;border:1px solid #E2E8F0;">
    <p style="margin:0;color:#555;font-size:13px;line-height:2.2;">✍️ <strong>La oferta:</strong> Catherine negocia en tu nombre<br>🔍 <strong>Inspección:</strong> Un inspector revisa la propiedad<br>🏦 <strong>Tasación:</strong> El banco confirma el valor<br>📝 <strong>Cierre:</strong> ¡Firmas y recibes las llaves!</p>
  </div>
  <p style="color:#555;line-height:1.7;">Los costos de cierre típicamente son del 2-5% del precio. Catherine te explicará cada detalle.</p>
  <div style="text-align:center;margin:28px 0;">
    <a href="{calendly_url}" style="background:#4F46E5;color:#fff;padding:15px 36px;border-radius:50px;text-decoration:none;font-weight:700;font-size:15px;display:inline-block;">📅 Agenda tu cita con Catherine — Es gratis</a>
  </div>
</div>
<div style="background:#4F46E5;padding:20px 30px;text-align:center;">
  <p style="color:#fff;margin:0 0 4px;font-weight:700;">Catherine Gomez, Realtor</p>
  <p style="color:rgba(255,255,255,0.8);margin:0;font-size:12px;">📞 {agent_phone} · catherinegomezrealtor.com</p>
</div>
</div>`,
          },
        ],
      },
    },
  })
  console.log("[db-migrate] First-Time Buyers smart plan created (10 steps, 30 days)")
}

// ─── Colombia investor smart plan seed ───────────────────────────────────────

async function seedColombiaPlan(db) {
  // Upsert the primary UTM campaign tag (matches Facebook tracking parameter utm_campaign)
  const tag = await db.tag.upsert({
    where: { name: "Inversionista Bogota" },
    update: {},
    create: { name: "Inversionista Bogota", color: "#10B981" },
  })
  // Keep legacy tag for backwards compatibility
  await db.tag.upsert({
    where: { name: "Investor_colombia" },
    update: {},
    create: { name: "Investor_colombia", color: "#10B981" },
  })

  const exists = await db.smartPlan.findFirst({
    where: { name: "Invierte en Florida desde Colombia" },
  })
  if (exists) {
    // Update trigger to use the UTM-based tag if it's still pointing to the old tag or MANUAL
    const expectedTrigger = `CONTACT_TAGGED:${tag.id}`
    if (exists.trigger === "MANUAL" || !exists.trigger.includes(tag.id)) {
      await db.smartPlan.update({
        where: { id: exists.id },
        data: { trigger: expectedTrigger },
      })
      console.log("[db-migrate] Colombia plan trigger updated to Inversionista Bogota tag")
    }
    return
  }

  await db.smartPlan.create({
    data: {
      name: "Invierte en Florida desde Colombia",
      description: "Secuencia educativa en español para inversionistas colombianos — WhatsApp prioritario + Emails con diseño (28 días, 11 pasos)",
      trigger: `CONTACT_TAGGED:${tag.id}`,
      isActive: true,
      steps: {
        create: [
          {
            order: 0,
            type: "WHATSAPP",
            delay: 0,
            content: "¡Hola {first_name}! 🌴 Soy Catherine Gomez, Realtor en Miami, FL.\n\nVi tu interés en invertir en Florida — ¡estás tomando una decisión inteligente! Esta semana te voy a compartir información clave que muchos colombianos no conocen. 🏠💰",
          },
          {
            order: 1,
            type: "EMAIL",
            delay: 1,
            subject: "{first_name}, ¿por qué los colombianos más inteligentes invierten en Florida? 🌴",
            content: emailPorQueFlорida,
          },
          {
            order: 2,
            type: "WHATSAPP",
            delay: 2,
            content: "💸 {first_name}, el peso colombiano ha perdido más del 40% de su valor frente al dólar en los últimos años.\n\nUna propiedad en Florida = tus ahorros protegidos en USD, ganando valor cada año. 📈\n\ncatherinegomezrealtor.com",
          },
          {
            order: 3,
            type: "WHATSAPP",
            delay: 2,
            content: "🌴 Miami: más de 100,000 colombianos ya viven, trabajan e invierten aquí.\n\nCiudad segura, bilingüe y con el mercado inmobiliario más fuerte de USA. Compra, alquila y gana en dólares.\n\n¿Te cuento más? 305.283.0872",
          },
          {
            order: 4,
            type: "EMAIL",
            delay: 2,
            subject: "💰 {first_name}: ¿cuánto genera un Airbnb en Orlando?",
            content: emailAirbnbOrlando,
          },
          {
            order: 5,
            type: "WHATSAPP",
            delay: 2,
            content: "🤔 \"Pero yo no soy ciudadano americano...\"\n\n✅ No se necesita green card\n✅ Solo tu pasaporte colombiano\n✅ Puedes obtener hipoteca en USA\n\nColombianos compran en Florida todos los días. Yo te guío paso a paso. 👇\n\n{calendly_url}",
          },
          {
            order: 6,
            type: "WHATSAPP",
            delay: 2,
            content: "💰 Florida NO tiene impuesto estatal sobre la renta.\n\nMás rentabilidad para tu inversión vs. Nueva York, California u otros estados. 🌟\n\nPropiedades desde $180K en Orlando. catherinegomezrealtor.com",
          },
          {
            order: 7,
            type: "EMAIL",
            delay: 3,
            subject: "🏡 {first_name}: guía completa para comprar en USA desde Colombia",
            content: emailPasoAPaso,
          },
          {
            order: 8,
            type: "WHATSAPP",
            delay: 3,
            content: "🏙️ ¿Miami o Orlando?\n\nMiami → Valorización alta, lujo, Brickell, vida cosmopolita\nOrlando → Airbnb rentable, $2,500-$4,000/mes, turismo todo el año\n\nLas dos son ganadoras. ¿Cuál va con tus metas?\n\n{calendly_url}",
          },
          {
            order: 9,
            type: "EMAIL",
            delay: 4,
            subject: "🎁 {first_name}, tu consulta gratuita con Catherine te espera",
            content: emailConsultaGratuita,
          },
          {
            order: 10,
            type: "WHATSAPP",
            delay: 6,
            content: "⏰ {first_name}, este es mi último mensaje.\n\nEl mercado de Florida sigue subiendo y las mejores propiedades se van rápido. Una llamada de 15 min puede cambiar tu futuro financiero.\n\n¿La hacemos?\n\n{calendly_url}\n📞 305.283.0872",
          },
        ],
      },
    },
  })
  console.log("[db-migrate] Colombia investor smart plan created (11 steps, 28 days)")
}

// ─── Booking URL seed ─────────────────────────────────────────────────────────

async function seedBookingUrl(db) {
  // Clear the self-referencing URL that caused an infinite redirect loop
  const config = await db.aIConfig.findFirst()
  if (config && config.calendlyUrl && config.calendlyUrl.includes("/book")) {
    await db.aIConfig.update({
      where: { id: config.id },
      data: { calendlyUrl: null },
    })
    console.log("[db-migrate] Cleared bad self-referencing calendlyUrl")
  }
}

// ─── AIConfig fix: remove stale "Alex" prompt ────────────────────────────────

async function seedAIConfig(db) {
  const config = await db.aIConfig.findFirst()
  if (!config) return

  const needsFix = (config.systemPrompt && config.systemPrompt.includes("Alex")) ||
                   !config.agentName || config.agentName === "Alex"

  if (needsFix) {
    await db.aIConfig.update({
      where: { id: config.id },
      data: {
        systemPrompt: null,
        agentName: config.agentName === "Alex" || !config.agentName ? "Sofia" : config.agentName,
        realtorName: !config.realtorName || config.realtorName === "Alex" ? "Catherine" : config.realtorName,
      },
    })
    console.log("[db-migrate] AIConfig prompt fixed (removed Alex reference)")
  }
}

// ─── Re-ignite Drip: South Florida Pre-Construction (unresponsive local leads) ─

const BOOK_URL = "https://lofty-production.up.railway.app/book"
const AGENT_PHONE = "305-283-0872"
const AGENT_NAME = "Catherine Gomez"

const emailReIgniteDay3 = `<div style="max-width:600px;margin:0 auto;font-family:Arial,sans-serif;background:#fff;">
<div style="background:linear-gradient(135deg,#0F2744 0%,#1a3a5c 100%);padding:36px 30px;text-align:center;">
  <p style="color:#C9A84C;font-size:13px;font-weight:700;letter-spacing:2px;margin:0 0 8px;">ALERTA DE MERCADO — SUR DE FLORIDA</p>
  <h1 style="color:#fff;font-size:26px;font-weight:800;margin:0;line-height:1.3;">Los precios de casas en Miami<br>acaban de romper otro récord.</h1>
</div>
<div style="padding:32px 30px;">
  <p style="color:#333;line-height:1.8;font-size:15px;">Hola {first_name},</p>
  <p style="color:#333;line-height:1.8;font-size:15px;">Sé que la vida se pone ocupada. Pero quería compartir algo que afecta directamente tu bolsillo.</p>
  <div style="background:#FFF8E7;border-left:4px solid #C9A84C;padding:16px 20px;margin:20px 0;border-radius:0 8px 8px 0;">
    <p style="color:#0F2744;font-weight:700;margin:0 0 8px;font-size:16px;">📈 Lo que pasó en el Sur de Florida en 2026:</p>
    <p style="color:#555;margin:0;line-height:1.8;">• Precio mediano subió <strong>11% año tras año</strong><br>
    • Alquileres en Miami-Dade subieron <strong>8%</strong> desde enero<br>
    • Inventario de preconstrucción bajó <strong>34%</strong> vs. el año pasado<br>
    • Incentivos de constructores disponibles — pero desapareciendo silenciosamente</p>
  </div>
  <p style="color:#333;line-height:1.8;font-size:15px;">¿La casa en la que pensabas hace 3 meses? Hoy cuesta más. Y en 3 meses costará aún más.</p>
  <p style="color:#333;line-height:1.8;font-size:15px;">La preconstrucción sigue siendo la <strong>mejor protección contra el aumento de precios</strong> en el Sur de Florida — aseguras el precio de hoy y pagas mientras el edificio se construye.</p>
  <div style="text-align:center;margin:28px 0;">
    <a href="${BOOK_URL}" style="background:#C9A84C;color:#fff;padding:15px 36px;border-radius:50px;text-decoration:none;font-weight:700;font-size:15px;display:inline-block;">📅 Hablemos — Llamada gratis de 15 min</a>
  </div>
  <p style="color:#555;line-height:1.8;font-size:14px;">Sin presión, sin compromiso. Solo una conversación sobre lo que hay disponible en tu presupuesto ahora.</p>
</div>
<div style="background:#0F2744;padding:20px 30px;text-align:center;">
  <p style="color:#fff;margin:0 0 4px;font-weight:700;">${AGENT_NAME}, Realtor</p>
  <p style="color:rgba(255,255,255,0.7);margin:0;font-size:12px;">📞 ${AGENT_PHONE} · catherinegomezrealtor.com</p>
</div>
</div>`

const emailReIgniteDay10 = `<div style="max-width:600px;margin:0 auto;font-family:Arial,sans-serif;background:#fff;">
<div style="background:linear-gradient(135deg,#0F2744 0%,#1a3a5c 100%);padding:36px 30px;text-align:center;">
  <p style="color:#C9A84C;font-size:13px;font-weight:700;letter-spacing:2px;margin:0 0 8px;">PRECONSTRUCCIÓN VS. REVENTA</p>
  <h1 style="color:#fff;font-size:26px;font-weight:800;margin:0;line-height:1.3;">Qué compras con $500K en<br>el Sur de Florida ahora mismo</h1>
</div>
<div style="padding:32px 30px;">
  <p style="color:#333;line-height:1.8;font-size:15px;">Hola {first_name},</p>
  <p style="color:#333;line-height:1.8;font-size:15px;">Déjame mostrarte algo de lo que nadie habla cuando dicen "compra reventa."</p>
  <div style="display:grid;gap:16px;margin:24px 0;">
    <div style="background:#FFF8E7;border-radius:12px;padding:20px;">
      <p style="color:#C9A84C;font-weight:800;font-size:14px;margin:0 0 12px;text-transform:uppercase;">🏚️ $500K Reventa en el Sur de Florida</p>
      <p style="color:#555;margin:0;line-height:2;">• Construida en 1998 — sistemas envejecidos<br>• HOA: $800–$1,200/mes<br>• Sorpresas de inspección garantizadas<br>• Sin garantía del constructor<br>• Compitiendo con 12 otras ofertas<br>• Lo que ves es lo que obtienes</p>
    </div>
    <div style="background:#E8F5E9;border-radius:12px;padding:20px;">
      <p style="color:#2E7D32;font-weight:800;font-size:14px;margin:0 0 12px;text-transform:uppercase;">✅ $500K Preconstrucción en el Sur de Florida</p>
      <p style="color:#555;margin:0;line-height:2;">• Completamente nueva — garantía del constructor 10 años<br>• Acabados modernos, tecnología smart home<br>• Asegura precios de 2026, cierra en 2027-28<br>• Incentivos: costos de cierre cubiertos, mejoras gratis<br>• Sin guerras de ofertas — tú eliges tu unidad<br>• Apreciación incorporada antes de que cierres</p>
    </div>
  </div>
  <p style="color:#333;line-height:1.8;font-size:15px;">La matemática es simple. La ventana no estará abierta para siempre.</p>
  <div style="text-align:center;margin:28px 0;">
    <a href="${BOOK_URL}" style="background:#C9A84C;color:#fff;padding:15px 36px;border-radius:50px;text-decoration:none;font-weight:700;font-size:15px;display:inline-block;">Ver unidades de preconstrucción disponibles →</a>
  </div>
</div>
<div style="background:#0F2744;padding:20px 30px;text-align:center;">
  <p style="color:#fff;margin:0 0 4px;font-weight:700;">${AGENT_NAME}, Realtor</p>
  <p style="color:rgba(255,255,255,0.7);margin:0;font-size:12px;">📞 ${AGENT_PHONE} · catherinegomezrealtor.com</p>
</div>
</div>`

const emailReIgniteDay20 = `<div style="max-width:600px;margin:0 auto;font-family:Arial,sans-serif;background:#fff;">
<div style="background:linear-gradient(135deg,#0F2744 0%,#1a3a5c 100%);padding:36px 30px;text-align:center;">
  <p style="color:#C9A84C;font-size:13px;font-weight:700;letter-spacing:2px;margin:0 0 8px;">REPORTE DE MERCADO — SUR DE FLORIDA</p>
  <h1 style="color:#fff;font-size:26px;font-weight:800;margin:0;line-height:1.3;">Tu panorama mensual:<br>lo que realmente está pasando</h1>
</div>
<div style="padding:32px 30px;">
  <p style="color:#333;line-height:1.8;font-size:15px;">Hola {first_name},</p>
  <p style="color:#333;line-height:1.8;font-size:15px;">Aquí tu actualización del mercado del Sur de Florida — directo al grano, sin adornos.</p>
  <div style="background:#F8FAFC;border-radius:12px;padding:24px;margin:20px 0;">
    <p style="color:#0F2744;font-weight:800;font-size:16px;margin:0 0 16px;">📊 En Números — Q2 2026</p>
    <div style="display:grid;gap:12px;">
      <div style="display:flex;justify-content:space-between;padding:10px 0;border-bottom:1px solid #E2E8F0;">
        <span style="color:#555;">Precio mediano de venta (Miami-Dade)</span><span style="color:#0F2744;font-weight:700;">$645,000</span>
      </div>
      <div style="display:flex;justify-content:space-between;padding:10px 0;border-bottom:1px solid #E2E8F0;">
        <span style="color:#555;">Días en mercado (reventa)</span><span style="color:#0F2744;font-weight:700;">28 días</span>
      </div>
      <div style="display:flex;justify-content:space-between;padding:10px 0;border-bottom:1px solid #E2E8F0;">
        <span style="color:#555;">Unidades de preconstrucción disponibles</span><span style="color:#C9A84C;font-weight:700;">↓ 34% vs. año pasado</span>
      </div>
      <div style="display:flex;justify-content:space-between;padding:10px 0;">
        <span style="color:#555;">Aumento promedio de alquiler (Miami)</span><span style="color:#E53E3E;font-weight:700;">+8.2% anual</span>
      </div>
    </div>
  </div>
  <p style="color:#333;line-height:1.8;font-size:15px;"><strong>Conclusión:</strong> Los inquilinos pagan más. Los compradores de reventa compiten por menos casas. Los compradores de preconstrucción que se movieron temprano ven crecer su plusvalía antes de cerrar.</p>
  <p style="color:#333;line-height:1.8;font-size:15px;">¿De qué lado de esa ecuación quieres estar?</p>
  <div style="text-align:center;margin:28px 0;">
    <a href="${BOOK_URL}" style="background:#C9A84C;color:#fff;padding:15px 36px;border-radius:50px;text-decoration:none;font-weight:700;font-size:15px;display:inline-block;">📅 Obtén mi análisis de mercado gratis</a>
  </div>
</div>
<div style="background:#0F2744;padding:20px 30px;text-align:center;">
  <p style="color:#fff;margin:0 0 4px;font-weight:700;">${AGENT_NAME}, Realtor</p>
  <p style="color:rgba(255,255,255,0.7);margin:0;font-size:12px;">📞 ${AGENT_PHONE} · catherinegomezrealtor.com</p>
</div>
</div>`

const emailReIgniteDay42 = `<div style="max-width:600px;margin:0 auto;font-family:Arial,sans-serif;background:#fff;">
<div style="background:linear-gradient(135deg,#0F2744 0%,#1a3a5c 100%);padding:36px 30px;text-align:center;">
  <p style="color:#C9A84C;font-size:13px;font-weight:700;letter-spacing:2px;margin:0 0 8px;">UNA HISTORIA QUE VALE LA PENA LEER</p>
  <h1 style="color:#fff;font-size:26px;font-weight:800;margin:0;line-height:1.3;">"Esperé 6 meses.<br>Me costó $60,000."</h1>
</div>
<div style="padding:32px 30px;">
  <p style="color:#333;line-height:1.8;font-size:15px;">Hola {first_name},</p>
  <p style="color:#333;line-height:1.8;font-size:15px;">Quiero contarte la historia de una pareja con la que trabajé en Doral. Estaban listos para comprar preconstrucción a principios de 2025. Pensaron: <em>"Esperemos unos meses, a ver qué pasa con las tasas."</em></p>
  <p style="color:#333;line-height:1.8;font-size:15px;">Seis meses después regresaron. ¿La unidad que querían? <strong>Vendida.</strong> ¿La siguiente unidad disponible en el mismo edificio? <strong>$60,000 más cara.</strong></p>
  <div style="background:#FEF2F2;border-left:4px solid #E53E3E;padding:16px 20px;margin:20px 0;border-radius:0 8px 8px 0;">
    <p style="color:#C53030;font-weight:700;margin:0 0 8px;">Lo que les costó esperar:</p>
    <p style="color:#555;margin:0;line-height:1.8;">• $60,000 más por una unidad comparable<br>
    • 6 meses más de alquiler pagado ($12,000+)<br>
    • El piso y la vista que querían — desaparecidos<br>
    • Costo total de esperar: <strong>$72,000+</strong></p>
  </div>
  <p style="color:#333;line-height:1.8;font-size:15px;">Al final compraron — y aman su casa. Pero desearían haber actuado cuando estaban listos.</p>
  <p style="color:#333;line-height:1.8;font-size:15px;">No te cuento esto para presionarte. Te lo cuento porque lo he visto pasar demasiadas veces y genuinamente no quiero que te pase a ti.</p>
  <div style="text-align:center;margin:28px 0;">
    <a href="${BOOK_URL}" style="background:#C9A84C;color:#fff;padding:15px 36px;border-radius:50px;text-decoration:none;font-weight:700;font-size:15px;display:inline-block;">Hablemos antes de que sea tarde →</a>
  </div>
</div>
<div style="background:#0F2744;padding:20px 30px;text-align:center;">
  <p style="color:#fff;margin:0 0 4px;font-weight:700;">${AGENT_NAME}, Realtor</p>
  <p style="color:rgba(255,255,255,0.7);margin:0;font-size:12px;">📞 ${AGENT_PHONE} · catherinegomezrealtor.com</p>
</div>
</div>`

const emailReIgniteDay60 = `<div style="max-width:600px;margin:0 auto;font-family:Arial,sans-serif;background:#fff;">
<div style="background:linear-gradient(135deg,#0F2744 0%,#1a3a5c 100%);padding:36px 30px;text-align:center;">
  <p style="color:#C9A84C;font-size:13px;font-weight:700;letter-spacing:2px;margin:0 0 8px;">ACTUALIZACIÓN MITAD DE AÑO — SUR DE FLORIDA</p>
  <h1 style="color:#fff;font-size:26px;font-weight:800;margin:0;line-height:1.3;">5 proyectos de preconstrucción<br>que se venden rápido en 2026</h1>
</div>
<div style="padding:32px 30px;">
  <p style="color:#333;line-height:1.8;font-size:15px;">Hola {first_name},</p>
  <p style="color:#333;line-height:1.8;font-size:15px;">Aquí las mejores oportunidades de preconstrucción en el Sur de Florida ahora mismo — antes de que todo esté reservado:</p>
  <div style="background:#F8FAFC;border-radius:12px;padding:20px;margin:20px 0;">
    <p style="color:#0F2744;font-weight:700;margin:0 0 12px;">🔥 Mercados de preconstrucción calientes en 2026:</p>
    <p style="color:#555;line-height:2;margin:0;">
      🏙️ <strong>Brickell</strong> — Condos de lujo, amigables para alquiler, depósito del 10%<br>
      🌴 <strong>Doral</strong> — Mejor valor para familias, escuelas A, apreciación rápida<br>
      🌊 <strong>Pompano Beach</strong> — Frente al mar a precios que Brickell no puede igualar<br>
      🏡 <strong>Miramar / Pembroke Pines</strong> — Unifamiliar, sin restricciones de HOA<br>
      ✈️ <strong>Hialeah Gardens</strong> — El mercado de crecimiento más rápido, menor precio de entrada
    </p>
  </div>
  <p style="color:#333;line-height:1.8;font-size:15px;">Cada uno tiene unidades disponibles <strong>ahora mismo</strong> — pero el inventario se mueve. Los incentivos del constructor (costos de cierre pagados, mejoras gratis) todavía disponibles pero no por mucho tiempo.</p>
  <p style="color:#333;line-height:1.8;font-size:15px;">Dime cuál área te interesa más y te mando las unidades exactas, planos y precios — sin obligación.</p>
  <div style="text-align:center;margin:28px 0;">
    <a href="${BOOK_URL}" style="background:#C9A84C;color:#fff;padding:15px 36px;border-radius:50px;text-decoration:none;font-weight:700;font-size:15px;display:inline-block;">📍 Muéstrame qué hay disponible</a>
  </div>
</div>
<div style="background:#0F2744;padding:20px 30px;text-align:center;">
  <p style="color:#fff;margin:0 0 4px;font-weight:700;">${AGENT_NAME}, Realtor</p>
  <p style="color:rgba(255,255,255,0.7);margin:0;font-size:12px;">📞 ${AGENT_PHONE} · catherinegomezrealtor.com</p>
</div>
</div>`

const emailReIgniteDay80 = `<div style="max-width:600px;margin:0 auto;font-family:Arial,sans-serif;background:#fff;">
<div style="background:linear-gradient(135deg,#0F2744 0%,#1a3a5c 100%);padding:36px 30px;text-align:center;">
  <p style="color:#C9A84C;font-size:13px;font-weight:700;letter-spacing:2px;margin:0 0 8px;">OFERTA GRATUITA — SIN COMPROMISO</p>
  <h1 style="color:#fff;font-size:26px;font-weight:800;margin:0;line-height:1.3;">Conoce exactamente cuál es<br>tu poder de compra hoy.</h1>
</div>
<div style="padding:32px 30px;">
  <p style="color:#333;line-height:1.8;font-size:15px;">Hola {first_name},</p>
  <p style="color:#333;line-height:1.8;font-size:15px;">Quiero ofrecerte algo completamente gratis, sin ningún compromiso:</p>
  <div style="background:#E8F5E9;border-radius:12px;padding:24px;margin:20px 0;text-align:center;">
    <p style="color:#2E7D32;font-weight:800;font-size:18px;margin:0 0 8px;">🎁 Análisis de Mercado Personalizado Gratis</p>
    <p style="color:#555;margin:0;line-height:1.8;">Te mostraré exactamente:<br>
    • Qué puedes pagar en preconstrucción hoy<br>
    • Qué proyectos del Sur de Florida encajan con tu presupuesto<br>
    • Cómo se ve tu plusvalía proyectada al cierre<br>
    • Para qué incentivos del constructor calificas ahora mismo</p>
  </div>
  <p style="color:#333;line-height:1.8;font-size:15px;">Sin presión. Sin compromiso. Solo números reales para que puedas tomar una decisión real.</p>
  <p style="color:#333;line-height:1.8;font-size:15px;">Toma 15 minutos. Puede ahorrarte años de espera.</p>
  <div style="text-align:center;margin:28px 0;">
    <a href="${BOOK_URL}" style="background:#C9A84C;color:#fff;padding:15px 36px;border-radius:50px;text-decoration:none;font-weight:700;font-size:15px;display:inline-block;">📅 Reclamar mi análisis gratis</a>
  </div>
</div>
<div style="background:#0F2744;padding:20px 30px;text-align:center;">
  <p style="color:#fff;margin:0 0 4px;font-weight:700;">${AGENT_NAME}, Realtor</p>
  <p style="color:rgba(255,255,255,0.7);margin:0;font-size:12px;">📞 ${AGENT_PHONE} · catherinegomezrealtor.com</p>
</div>
</div>`

const DRIP_STEPS_ES = [
  // DÍA 1 — SMS — El alquiler subió
  {
    order: 0, type: "SMS", delay: 0,
    content: "Hola {first_name} — Catherine Gomez aquí 🌴 Pregunta rápida: ¿tu renta subió otra vez este año? La mayoría de los inquilinos del Sur de Florida pagan 8–12% más que el año pasado. He ayudado a compradores locales a asegurar precios de preconstrucción antes de que suban más. ¿Quieres que te muestre qué hay disponible en tu presupuesto? Solo responde SÍ y te envío los detalles.",
  },
  // DÍA 3 — EMAIL — Récord de precios
  {
    order: 1, type: "EMAIL", delay: 3,
    subject: "{first_name}, los precios de casas en Miami acaban de romper otro récord — esto es lo que significa para ti",
    content: emailReIgniteDay3,
  },
  // DÍA 7 — WHATSAPP — El precio subió
  {
    order: 2, type: "WHATSAPP", delay: 7,
    content: "Hola {first_name} 👋 Te habla Catherine. Solo para avisarte — el precio de la unidad de preconstrucción que te comenté ha subido desde la última vez. Esto pasa cada trimestre a medida que avanza la obra. La buena noticia: todavía hay unidades al precio actual. ¿Quieres que te mande la lista actualizada? Responde SÍ y te la envío hoy. 🏠",
  },
  // DÍA 10 — EMAIL — Preconstrucción vs. reventa
  {
    order: 3, type: "EMAIL", delay: 10,
    subject: "Preconstrucción vs. reventa: qué compras con $500K en el Sur de Florida ahora mismo",
    content: emailReIgniteDay10,
  },
  // DÍA 14 — SMS — Alerta de incentivo
  {
    order: 4, type: "SMS", delay: 14,
    content: "🚨 Alerta de constructor, {first_name}: Varios proyectos de preconstrucción en el Sur de Florida siguen cubriendo los costos de cierre (hasta $15K) — pero por tiempo limitado. Una vez que se vendan las unidades, los incentivos desaparecen. Responde INFO y te mando la lista completa. — Catherine ${AGENT_PHONE}",
  },
  // DÍA 20 — EMAIL — Reporte mensual
  {
    order: 5, type: "EMAIL", delay: 20,
    subject: "Tu reporte del mercado del Sur de Florida — Q2 2026",
    content: emailReIgniteDay20,
  },
  // DÍA 25 — WHATSAPP — 5 proyectos
  {
    order: 6, type: "WHATSAPP", delay: 25,
    content: "¡Buenos días {first_name}! ☀️ Te habla Catherine. Los 5 proyectos de preconstrucción con mejor valor en el Sur de Florida ahora mismo:\n\n🏙️ Brickell — lujo, amigable para alquiler\n🌴 Doral — lo mejor para familias\n🌊 Pompano Beach — frente al mar a buen precio\n🏡 Miramar — unifamiliar, sin restricciones\n✈️ Hialeah Gardens — la apreciación más rápida\n\nTodos tienen unidades disponibles. ¿Cuál área encaja mejor con tu vida? Responde con el nombre y te mando planos + precios hoy.",
  },
  // DÍA 30 — EMAIL — Tasas y preconstrucción
  {
    order: 7, type: "EMAIL", delay: 30,
    subject: "Tasas, poder de compra y por qué la preconstrucción lo cambia todo",
    content: `<div style="max-width:600px;margin:0 auto;font-family:Arial,sans-serif;background:#fff;"><div style="background:linear-gradient(135deg,#0F2744 0%,#1a3a5c 100%);padding:36px 30px;text-align:center;"><p style="color:#C9A84C;font-size:13px;font-weight:700;letter-spacing:2px;margin:0 0 8px;">TASAS E INVERSIÓN — 2026</p><h1 style="color:#fff;font-size:26px;font-weight:800;margin:0;line-height:1.3;">Por qué los compradores de<br>preconstrucción no se estresan por las tasas</h1></div><div style="padding:32px 30px;"><p style="color:#333;line-height:1.8;font-size:15px;">Hola {first_name},</p><p style="color:#333;line-height:1.8;font-size:15px;">Todos están mirando las tasas hipotecarias. Pero lo que la mayoría no sabe: <strong>los compradores de preconstrucción no aseguran su tasa hoy.</strong></p><div style="background:#FFF8E7;border-left:4px solid #C9A84C;padding:16px 20px;margin:20px 0;border-radius:0 8px 8px 0;"><p style="color:#0F2744;font-weight:700;margin:0 0 8px;">Cómo la preconstrucción te protege de las tasas:</p><p style="color:#555;margin:0;line-height:1.8;">✅ Pagas el 10% de depósito hoy — eso es todo<br>✅ La construcción toma 18–36 meses<br>✅ Obtienes tu hipoteca al cierre — no ahora<br>✅ Si las tasas bajan, te beneficias<br>✅ Si los precios suben, tu plusvalía ya creció<br>✅ El constructor puede ofrecer reducción de tasas al cierre</p></div><p style="color:#333;line-height:1.8;font-size:15px;">Estás comprando tiempo — y bienes raíces del Sur de Florida — a los precios de hoy.</p><div style="text-align:center;margin:28px 0;"><a href="${BOOK_URL}" style="background:#C9A84C;color:#fff;padding:15px 36px;border-radius:50px;text-decoration:none;font-weight:700;font-size:15px;display:inline-block;">Calculemos tus números →</a></div></div><div style="background:#0F2744;padding:20px 30px;text-align:center;"><p style="color:#fff;margin:0 0 4px;font-weight:700;">${AGENT_NAME}, Realtor</p><p style="color:rgba(255,255,255,0.7);margin:0;font-size:12px;">📞 ${AGENT_PHONE} · catherinegomezrealtor.com</p></div></div>`,
  },
  // DÍA 35 — SMS — Pregunta sencilla
  {
    order: 8, type: "SMS", delay: 35,
    content: "Hola {first_name}, Catherine aquí 👋 ¿Todavía sueñas con tener tu propiedad en el Sur de Florida? Sin presión — solo responde SÍ y te mando algo que en verdad vas a querer ver. Son 2 segundos. ${AGENT_PHONE}",
  },
  // DÍA 42 — EMAIL — La historia del que esperó
  {
    order: 9, type: "EMAIL", delay: 42,
    subject: "\"Esperé 6 meses. Me costó $60,000.\" — Una historia real.",
    content: emailReIgniteDay42,
  },
  // DÍA 50 — WHATSAPP — "Encontré algo para ti"
  {
    order: 10, type: "WHATSAPP", delay: 50,
    content: "Hola {first_name} 👋 Catherine aquí. Estuve revisando nuevos listados esta mañana y encontré algo que de inmediato me hizo pensar en ti — una unidad de preconstrucción en el Sur de Florida que cumple muchos criterios a un precio que todavía tiene sentido.\n\n¿Quieres que te mande los detalles? Solo responde SÍ y te envío todo — plano, precio, ROI proyectado. Sin compromiso. 🏠",
  },
  // DÍA 60 — EMAIL — 5 proyectos de mitad de año
  {
    order: 11, type: "EMAIL", delay: 60,
    subject: "5 proyectos de preconstrucción que se venden rápido en el Sur de Florida — actualización mediados de 2026",
    content: emailReIgniteDay60,
  },
  // DÍA 70 — SMS — ¿Todavía piensas en comprar?
  {
    order: 12, type: "SMS", delay: 70,
    content: "Hola {first_name} — Catherine Gomez 🌴 ¿Todavía piensas en comprar en el Sur de Florida? El mercado no ha bajado. Pero puedo ayudarte a encontrar un punto de entrada que funcione con tu situación actual. Sin mínimos, sin presión. Solo responde y hablamos. ${AGENT_PHONE}",
  },
  // DÍA 80 — EMAIL — Análisis gratuito
  {
    order: 13, type: "EMAIL", delay: 80,
    subject: "Gratis: te muestro exactamente lo que puedes pagar en preconstrucción hoy",
    content: emailReIgniteDay80,
  },
  // DÍA 90 — WHATSAPP — Despedida cordial
  {
    order: 14, type: "WHATSAPP", delay: 90,
    content: "Hola {first_name}, Catherine aquí — último mensaje, te lo prometo. 🙏\n\nHe compartido mucho contigo estos meses porque de verdad creo que la preconstrucción en el Sur de Florida es una de las mejores decisiones que puedes tomar ahora mismo.\n\nSi ahora no es el momento — totalmente válido. La vida pasa.\n\nPero si algo cambia — las tasas, tu situación, tu ánimo — aquí estaré. Mi número está guardado: ${AGENT_PHONE}.\n\nTe deseo lo mejor. Y cuando estés listo, yo también lo estaré. 🌴🏠",
  },
]

async function seedReIgniteDrip(db) {
  const exists = await db.smartPlan.findFirst({
    where: { name: "Re-Ignite: South Florida Pre-Construction (Unresponsive)" },
  })

  if (exists) {
    // Update trigger to PIPELINE_STAGE and recreate steps in Spanish
    const needsUpdate = exists.trigger !== "PIPELINE_STAGE:Drip Campaign"
    if (!needsUpdate) {
      console.log("[db-migrate] Re-Ignite drip already up to date — skip")
      return
    }
    await db.smartPlanStep.deleteMany({ where: { planId: exists.id } })
    await db.smartPlan.update({
      where: { id: exists.id },
      data: {
        trigger: "PIPELINE_STAGE:Drip Campaign",
        description: "Secuencia de 90 días en español para compradores locales del Sur de Florida que no respondieron después de 4+ intentos. Mezcla de SMS, WhatsApp y email. Si responden → pipeline Warm + notificación a Catherine.",
        steps: { create: DRIP_STEPS_ES },
      },
    })
    console.log("[db-migrate] Re-Ignite drip updated: trigger=PIPELINE_STAGE:Drip Campaign + contenido en español")
    return
  }

  await db.smartPlan.create({
    data: {
      name: "Re-Ignite: South Florida Pre-Construction (Unresponsive)",
      description: "Secuencia de 90 días en español para compradores locales del Sur de Florida que no respondieron después de 4+ intentos. Mezcla de SMS, WhatsApp y email. Si responden → pipeline Warm + notificación a Catherine.",
      trigger: "PIPELINE_STAGE:Drip Campaign",
      isActive: true,
      steps: { create: DRIP_STEPS_ES },
    },
  })
  console.log("[db-migrate] Re-Ignite drip seeded (15 pasos, 90 días, español)")
}

// ─── Dedup PipelineLeads — keep only the most recently updated per contact ────

async function dedupPipelineLeads(db) {
  // Find contacts with more than one PipelineLead record
  const groups = await db.$queryRaw`
    SELECT "contactId", COUNT(*) as cnt
    FROM "PipelineLead"
    GROUP BY "contactId"
    HAVING COUNT(*) > 1
  `
  if (!groups.length) {
    console.log("[db-migrate] No duplicate PipelineLeads found")
    return
  }

  let removed = 0
  for (const { contactId } of groups) {
    // Get all records for this contact ordered by most recent first
    const records = await db.pipelineLead.findMany({
      where: { contactId },
      orderBy: { updatedAt: "desc" },
    })
    // Keep the first (most recent), delete the rest
    const toDelete = records.slice(1).map(r => r.id)
    await db.pipelineLead.deleteMany({ where: { id: { in: toDelete } } })
    removed += toDelete.length
  }
  console.log(`[db-migrate] Removed ${removed} duplicate PipelineLead record(s)`)
}

// ─── Seed keywords for One Twenty Brickell campaign ──────────────────────────

async function seedBrickellKeywords(db) {
  const campaign = await db.facebookBotCampaign.findFirst({
    where: { keyword: "BRICKELL" },
  })
  if (!campaign) return
  const current = new Set(
    (campaign.keywords || campaign.keyword)
      .split(",")
      .map(k => k.trim().toUpperCase())
      .filter(Boolean)
  )
  const toAdd = ["BRICKELL", "FAMILIA", "DOLARES"]
  let changed = false
  for (const kw of toAdd) {
    if (!current.has(kw)) { current.add(kw); changed = true }
  }
  if (!changed) {
    console.log("[db-migrate] BRICKELL campaign keywords already up to date")
    return
  }
  await db.facebookBotCampaign.update({
    where: { id: campaign.id },
    data: { keywords: Array.from(current).join(",") },
  })
  console.log("[db-migrate] BRICKELL campaign keywords updated:", Array.from(current).join(", "))
}



// ─── Backfill portal tokens for referral partners ────────────────────────────

async function backfillPartnerTokens(db) {
  const crypto = require("crypto")
  const partners = await db.referralPartner.findMany({ where: { token: null }, select: { id: true } })
  for (const p of partners) {
    await db.referralPartner.update({
      where: { id: p.id },
      data: { token: crypto.randomBytes(24).toString("hex") },
    })
  }
  if (partners.length) console.log(`[db-migrate] backfilled ${partners.length} partner tokens`)
}

// Every signup that predates the replay-tracking columns gets its link token,
// so the next "aquí está la grabación" mail can attribute the watch instead of
// sending them off as anonymous traffic.
async function backfillWatchTokens(db) {
  const crypto = require("crypto")
  const regs = await db.webinarRegistration.findMany({ where: { watchToken: null }, select: { id: true } })
  for (const r of regs) {
    await db.webinarRegistration.update({
      where: { id: r.id },
      data: { watchToken: crypto.randomBytes(16).toString("hex") },
    })
  }
  if (regs.length) console.log(`[db-migrate] backfilled ${regs.length} webinar watch tokens`)
}

// ─── Warm → Hot smart plan ────────────────────────────────────────────────────
// Auto-enrolls when a lead moves to the Warm stage (they replied/engaged).
// Goal: convert engagement into a phone call / appointment (Hot). Design:
//  - Automation starts on day 1 as the SAFETY NET — day 0 belongs to Catherine
//    (handleLeadEngaged already creates her urgent call task).
//  - MLS matches keep flowing via Sofia's hourly alerts; this plan uses
//    pre-construction EXCLUSIVITY (details only by phone — commission-safe)
//    plus financing help and social proof as the reasons to get on a call.
//  - Any new reply from the lead auto-pauses the plan (live conversation wins).

async function seedWarmToHotPlan(db) {
  const exists = await db.smartPlan.findFirst({
    where: { name: "Warm → Hot: Camino a la Llamada" },
  })
  if (exists) {
    console.log("[db-migrate] Warm → Hot plan already exists, skipping")
    return
  }

  const emailShell = (title, inner) => `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;background:#fff;">
<div style="background:linear-gradient(135deg,#1E3A5F 0%,#2D5A8E 100%);padding:32px 30px;text-align:center;">
  <h1 style="color:#D4AF37;margin:0;font-size:24px;font-weight:700;">Catherine Gomez Realtor</h1>
  <p style="color:#fff;margin:6px 0 0;font-size:13px;opacity:0.85;">Miami &bull; Homestead &bull; South Florida</p>
</div>
<div style="padding:34px 30px;">
  <h2 style="color:#1E3A5F;font-size:20px;margin:0 0 14px;">${title}</h2>
  ${inner}
</div>
<div style="background:#1E3A5F;padding:20px 30px;text-align:center;">
  <p style="color:#D4AF37;margin:0 0 4px;font-weight:700;">Catherine Gomez, Realtor</p>
  <p style="color:#fff;margin:0;font-size:12px;opacity:0.85;">📞 {agent_phone} &bull; catherinegomezrealtor.com</p>
</div>
</div>`

  const cta = (label) => `<div style="text-align:center;margin:26px 0;">
    <a href="{calendly_url}" style="background:linear-gradient(135deg,#1E3A5F,#2D5A8E);color:#D4AF37;padding:14px 32px;border-radius:50px;text-decoration:none;font-weight:700;font-size:15px;display:inline-block;">${label}</a>
    <p style="color:#888;font-size:11px;margin:8px 0 0;">15 minutos &bull; Sin compromiso &bull; En español</p>
  </div>`

  await db.smartPlan.create({
    data: {
      name: "Warm → Hot: Camino a la Llamada",
      description: "Para leads Warm (respondieron un mensaje) que aún no agendan: 14 días de toques diseñados para convertir la respuesta en una llamada/cita con Catherine. Se pausa solo si el lead vuelve a responder.",
      trigger: "PIPELINE_STAGE:Warm",
      isActive: true,
      steps: {
        create: [
          {
            order: 0,
            type: "SMS",
            delay: 1,  // day 1
            content: "Hola {first_name}! Soy Sofía 😊 Catherine apartó 2 espacios para hablar contigo 15 minutitos sobre lo que buscas. {time_options} También puedes elegir otra hora aquí: {calendly_url}",
          },
          {
            order: 1,
            type: "TASK",
            delay: 1,  // day 2
            taskType: "CALL",
            taskTitle: "☎️ Llamar a {first_name} — Warm sin cita (día 2)",
            content: "Este lead respondió pero aún no agenda. Revisa la última conversación y llámalo personalmente. Ángulo sugerido: pregunta abierta sobre qué busca + ofrece pre-aprobación gratis con lender en español.",
          },
          {
            order: 2,
            type: "EMAIL",
            delay: 1,  // day 3
            subject: "{first_name}, 15 minutos que te pueden ahorrar meses 🏠",
            content: emailShell(
              "3 cosas que resolvemos en una llamada de 15 minutos",
              `<p style="color:#555;line-height:1.7;margin:0 0 14px;">Hola {first_name}, soy Catherine. Vi que estás explorando opciones — excelente. Una llamada corta nos ahorra semanas de mensajes:</p>
              <div style="background:#F8FAFC;border-radius:8px;padding:16px;margin:16px 0;border:1px solid #E2E8F0;">
                <p style="margin:0;color:#555;font-size:14px;line-height:2.1;">1️⃣ <strong>Tu número real:</strong> cuánto te alcanza HOY (con pre-aprobación gratis, en español)<br>2️⃣ <strong>Tu zona ideal:</strong> dónde rinde más tu presupuesto — Miami, Homestead o alrededores<br>3️⃣ <strong>Tu plan:</strong> los pasos exactos y cuánto tiempo toma</p>
              </div>
              <p style="color:#555;line-height:1.7;margin:0 0 6px;">Sin presión y sin compromiso — sales de la llamada con un plan claro, decidas lo que decidas.</p>
              ${cta("📅 Elegir mi horario de 15 min")}`
            ),
          },
          {
            order: 3,
            type: "SMS",
            delay: 2,  // day 5
            content: "{first_name}, dato importante 💡 La pre-aprobación es GRATIS, no te compromete a nada, y te dice exactamente cuánto te presta el banco. Catherine te conecta con un lender en español en 1 día. ¿Te lo coordino? Responde SÍ o llámanos: {agent_phone}",
          },
          {
            order: 4,
            type: "EMAIL",
            delay: 2,  // day 7
            subject: "🏗️ Proyectos nuevos con precio de lanzamiento — detalles solo por teléfono",
            content: emailShell(
              "Lo que no puedo poner por escrito 🤫",
              `<p style="color:#555;line-height:1.7;margin:0 0 14px;">Hola {first_name}, además de las propiedades que Sofía te envía, tengo acceso a <strong>proyectos de pre-construcción</strong> en el área de Miami y Homestead con:</p>
              <div style="background:#FEF3C7;border-left:4px solid #F59E0B;padding:14px 18px;margin:16px 0;border-radius:4px;">
                <p style="margin:0;color:#78350F;font-size:14px;line-height:2;">✅ Precios de lanzamiento (suben con cada fase)<br>✅ Planes de pago durante la construcción<br>✅ Entrega 2026–2027 — ideal para vivir o invertir</p>
              </div>
              <p style="color:#555;line-height:1.7;margin:0 0 6px;">Los desarrolladores no me dejan publicar nombres ni precios por escrito — pero <strong>en una llamada te cuento todo</strong>: cuáles son, dónde están y los números reales.</p>
              ${cta("🏗️ Quiero los detalles — agendar llamada")}`
            ),
          },
          {
            order: 5,
            type: "TASK",
            delay: 2,  // day 9
            taskType: "CALL",
            taskTitle: "☎️ Llamar a {first_name} — Warm sin cita (día 9, segundo intento)",
            content: "Segundo intento personal. Ángulo sugerido: menciona los proyectos de pre-construcción con precio de lanzamiento (el email del día 7) — pregúntale si lo vio y ofrécele los detalles por teléfono.",
          },
          {
            order: 6,
            type: "SMS",
            delay: 1,  // day 10
            content: "Hola {first_name}! Catherine está armando las visitas del fin de semana 🏠🔑 ¿Te aparto un espacio el sábado o el domingo para ver opciones en tu zona? Responde SÁBADO o DOMINGO y quedas dentro. — Sofía",
          },
          {
            order: 7,
            type: "EMAIL",
            delay: 2,  // day 12
            subject: "De \"solo estoy mirando\" a las llaves en la mano 🔑",
            content: emailShell(
              "La familia que casi no llama",
              `<p style="color:#555;line-height:1.7;margin:0 0 14px;">{first_name}, te cuento una historia real. Una familia me escribió igual que tú — "solo estamos mirando". Casi no agendan la llamada.</p>
              <p style="color:#555;line-height:1.7;margin:0 0 14px;">En esa llamada descubrimos que calificaban para <strong>asistencia de pago inicial</strong> que no sabían que existía. Tres meses después recibieron las llaves de su casa en Homestead — pagando de hipoteca casi lo mismo que pagaban de renta.</p>
              <div style="background:#F0FFF4;border:1px solid #A7F3D0;border-radius:8px;padding:14px 18px;margin:16px 0;">
                <p style="margin:0;color:#065F46;font-size:14px;line-height:1.8;"><strong>La diferencia no fue el dinero.</strong> Fue una llamada de 15 minutos donde vieron sus opciones reales con alguien que habla su idioma.</p>
              </div>
              ${cta("🔑 Quiero ver mis opciones reales")}`
            ),
          },
          {
            order: 8,
            type: "SMS",
            delay: 2,  // day 14
            content: "{first_name}, no quiero llenarte de mensajes 🙏 Dime tú: ¿sigues buscando casa y quieres que Catherine te llame, o prefieres que pausemos por ahora? Un \"LLÁMAME\" o un \"PAUSA\" me basta. — Sofía 😊",
          },
        ],
      },
    },
  })
  console.log("[db-migrate] Warm → Hot smart plan created (9 steps, 14 days)")
}

// ─── Force US smart plans to text (SMS) instead of WhatsApp ──────────────────
// WhatsApp is not used by leads in the USA, so those steps would only ever fall
// back to SMS anyway. Convert every WHATSAPP step to SMS EXCEPT the Colombia
// plan ("Invierte en Florida desde Colombia"), whose leads are in Colombia and
// do use WhatsApp. Idempotent + self-healing: runs after all seeders, so even a
// fresh re-seed ends up correct.
async function convertWhatsAppStepsToSMS(db) {
  const changed = await db.$executeRawUnsafe(`
    UPDATE "SmartPlanStep"
    SET "type" = 'SMS'
    WHERE "type" = 'WHATSAPP'
      AND "planId" NOT IN (
        SELECT "id" FROM "SmartPlan" WHERE "name" IN ('Invierte en Florida desde Colombia', '${PARKSIDE_PLAN}')
      )
  `)
  if (changed) console.log(`[db-migrate] Converted ${changed} WhatsApp step(s) to SMS (kept Colombia plan on WhatsApp)`)
  else console.log("[db-migrate] No WhatsApp steps to convert (US plans already on SMS)")
}

// ─── Import Catherine's transactions from the old CRM (one-time, idempotent) ──
// Source: CSV export from the old Lofty CRM (19 deals). Each row is matched to a
// contact by lead email when one exists, and assigned to Catherine. Idempotent:
// a "[oldCRM:<id>]" marker is stored in notes and re-runs skip anything already
// imported. Commission ($) = GCI from the old CRM; commissionPercent = rate.
const OLD_CRM_TRANSACTIONS = [
  { oldId: "1500657", title: "24646 SW 118 Place Corsica", type: "LEASE", status: "CLOSED", address: "24646 SW 118 Place", city: "", state: "FL", zip: "", salePrice: 2600, pct: 50, commission: 1300, closeDate: "2025-03-04", email: "jmira012@outlook.com", note: "Renter: Jilliam Valdes Miranda" },
  { oldId: "1501261", title: "Park Side", type: "BUYER", status: "UNDER_CONTRACT", address: "24646 SW 118 Place #407-408", city: "Miami", state: "FL", zip: "33129", salePrice: 1032000, pct: 7, commission: 72240, email: "icastro143@gmail.com", note: "Buyer: Ivan Castro | Expected close 2027-05-12" },
  { oldId: "1501266", title: "474 NE 13 Street, Florida City, FL", type: "BUYER", status: "CLOSED", address: "474 NE 13 Street", city: "Florida City", state: "FL", zip: "", salePrice: 401000, pct: 3, commission: 12030, closeDate: "2025-03-04", email: "corchito12@hotmail.com", note: "Buyer: Jose, Daniel, Gabriela Chavez" },
  { oldId: "1501269", title: "26143 SW 138th Ct, Homestead, FL 33032", type: "LEASE", status: "CLOSED", address: "26143 SW 138th Ct", city: "Homestead", state: "FL", zip: "33032-6754", salePrice: 2600, pct: 50, commission: 1300, closeDate: "2025-01-01", email: "jdchavez71@hotmail.com", note: "Renter: Jose Donaldo Chavez Barahona" },
  { oldId: "1505891", title: "CB-0012C Costa Blanca", type: "BUYER", status: "CLOSED", address: "397 NW 10th Ct", city: "Florida City", state: "FL", zip: "33034", salePrice: 301985, listPrice: 301985, pct: null, commission: 3000, closeDate: "2025-09-13", email: "yanurk24@gmail.com", note: "Buyer: Yanurka Romero | New construction, flat $3,000 commission — VERIFY price (old CRM had a typo: 301.98)" },
  { oldId: "1507035", title: "CPS - BLK 10 LOT 8 Century", type: "BUYER", status: "CLOSED", address: "8475 SW 94th St #213E", city: "Miami", state: "FL", zip: "33156", salePrice: 304990, listPrice: 304990, pct: 3, commission: 9149, closeDate: "2025-03-13", email: "mroaleman@gmail.com", note: "Buyer: Mario Aleman" },
  { oldId: "1510078", title: "164 NE 13th Terrace, Homestead, FL 33033", type: "BUYER", status: "CLOSED", address: "164 NE 13th Terrace", city: "Homestead", state: "FL", zip: "33033", salePrice: 475000, pct: 3, commission: 14250, closeDate: "2025-03-26", email: "leonardo0963@hotmail.com", note: "Buyer: Leonardo Gonzalez Vargas" },
  { oldId: "1521066", title: "14 SW 15th Ave, Homestead, FL 33030", type: "BUYER", status: "CANCELLED", address: "14 SW 15th Ave", city: "Homestead", state: "FL", zip: "33030", salePrice: 315000, listPrice: 315000, pct: 2.5, commission: 7875, contractDate: "2025-03-13", mls: "A11724413", email: "esmeraldavina40@gmail.com", note: "Buyer: Esmeralda Vina (cancelled)" },
  { oldId: "1524041", title: "23202 SW 119 Ave, Homestead, FL 33032", type: "LEASE", status: "CLOSED", address: "23202 SW 119 Ave", city: "Homestead", state: "FL", zip: "33032", salePrice: 4100, pct: 50, commission: 2050, closeDate: "2025-03-30", email: "cdrodriguez67@yahoo.com", note: "Renter: Carmen Rodriguez" },
  { oldId: "1567062", title: "11343 SW 239th St, Homestead, FL 33032 (Listing)", type: "SELLER", status: "CLOSED", address: "11343 SW 239th St", city: "Homestead", state: "FL", zip: "33032", salePrice: 3100, pct: 0, commission: 0, closeDate: "2025-07-25", email: "jnrolorenzo2727@gmail.com", note: "Seller: Juan Y Vanessa" },
  { oldId: "1567063", title: "21026 SW 125th Pl, Miami, FL 33177", type: "BUYER", status: "CLOSED", address: "21026 SW 125th Pl", city: "Miami", state: "FL", zip: "33177-5762", salePrice: 457000, listPrice: 407500, pct: 1.956, commission: 8937, closeDate: "2025-07-01", mls: "A11183666", email: "diazheviayailenis@gmail.com", note: "Buyer: Yailenis Y" },
  { oldId: "1597409", title: "11343 SW 239th St, Homestead, FL 33032 (Lease)", type: "LEASE", status: "CLOSED", address: "11343 SW 239th St", city: "Homestead", state: "FL", zip: "33032", salePrice: 3000, pct: 50, commission: 1500, closeDate: "2025-09-13", email: "galoremc1@gmail.com", note: "Renter: Carolina Ricci" },
  { oldId: "1597489", title: "GZ Unit 907-B", type: "BUYER", status: "UNDER_CONTRACT", address: "GZ Unit 907-B", city: "", state: "FL", zip: "", salePrice: 382875, pct: 7, commission: 26801.25, email: "", note: "Buyer: Gabriel Ricardo Camacho | Preconstruction, expected close 2028-01-10" },
  { oldId: "1769601", title: "2452 SW 99th Way #2452, Miramar, FL 33025", type: "BUYER", status: "CLOSED", address: "2452 SW 99th Way #2452", city: "Miramar", state: "FL", zip: "33025", salePrice: 348000, pct: 2, commission: 6960, closeDate: "2026-05-29", email: "laro262@gmail.com", note: "Buyer: Lady Romero" },
  { oldId: "1770803", title: "12303 NW 10 Lane, Miami, FL 33182", type: "BUYER", status: "PENDING", address: "12303 NW 10 Lane", city: "Miami", state: "FL", zip: "33182", salePrice: 395990, pct: 3, commission: 11879.7, email: "atrioleidy@yahoo.com", note: "Buyer: Leidy Atrio" },
  { oldId: "1770805", title: "24895 SW 113th Pl, Homestead, FL 33032", type: "LEASE", status: "ACTIVE_LISTING", address: "24895 SW 113th Pl", city: "Homestead", state: "FL", zip: "33032", salePrice: 3000, pct: 50, commission: 1500, email: "tonitofamilia@yahoo.com", note: "Renter: Maria Fernandez" },
  { oldId: "1770807", title: "Nickelodeon Unit 406, Orlando, FL", type: "BUYER", status: "PENDING", address: "Nickelodeon Unit 406", city: "Orlando", state: "FL", zip: "", salePrice: 433300, pct: 6, commission: 25998, email: "diana8camacho@gmail.com", note: "Buyer: Diana Camacho | Preconstruction" },
  { oldId: "1770835", title: "10282 NW 9th St Cir #206, Miami, FL 33172", type: "SELLER", status: "ACTIVE_LISTING", address: "10282 NW 9th St Cir #206", city: "Miami", state: "FL", zip: "33172", salePrice: 3000, pct: 50, commission: 1500, email: "ude70@yahoo.es", note: "Seller/listing: Eduardo Curbelo (lease listing)" },
  { oldId: "1771848", title: "1418 NE 4 Avenue, Florida City, FL 33034", type: "BUYER", status: "PENDING", address: "1418 NE 4 Avenue", city: "Florida City", state: "FL", zip: "33034", salePrice: 359462, pct: 4, commission: 14378.48, email: "delgado4604@gmail.com", note: "Buyer: Daniel Delgado | Expected close 2026-06-30" },
]

async function importOldCrmTransactions(db) {
  const owner =
    (await db.user.findFirst({ where: { email: "info@catherinegomezrealtor.com" } })) ||
    (await db.user.findFirst())
  if (!owner) {
    console.warn("[db-migrate] No user found — skipping transaction import")
    return
  }

  let created = 0
  for (const t of OLD_CRM_TRANSACTIONS) {
    const marker = `[oldCRM:${t.oldId}]`
    const existing = await db.transaction.findFirst({ where: { notes: { contains: marker } } })
    if (existing) continue

    let contactId = null
    if (t.email) {
      const c = await db.contact.findFirst({ where: { email: { equals: t.email, mode: "insensitive" } }, select: { id: true } })
      contactId = c?.id || null
    }

    await db.transaction.create({
      data: {
        title: t.title,
        address: t.address || "",
        city: t.city || "",
        state: t.state || "FL",
        zip: t.zip || "",
        type: t.type,
        status: t.status,
        salePrice: t.salePrice ?? null,
        listPrice: t.listPrice ?? null,
        commission: t.commission ?? null,
        commissionPercent: t.pct ?? null,
        closeDate: t.closeDate ? new Date(t.closeDate) : null,
        contractDate: t.contractDate ? new Date(t.contractDate) : null,
        mlsNumber: t.mls || null,
        notes: `${t.note} ${marker}`.trim(),
        contactId,
        agentId: owner.id,
      },
    })
    created++
  }
  if (created) console.log(`[db-migrate] Imported ${created} transaction(s) from the old CRM`)
  else console.log("[db-migrate] Old-CRM transactions already imported — skip")
}

// ─── One-time: move a batch of imported leads into the "Team assigned" stage ──
// Catherine imported ~127 leads (assigned to Bryan) but forgot to place them in
// the "Team assigned" pipeline stage. Match them by the original Lofty lead id
// stored on each contact (customFields.loftyId) and move their PipelineLead to
// the existing "Team assigned" stage. Guarded by a Setting marker so it runs
// ONCE — a later deploy must not drag leads back if she moves them afterward.
const TEAM_ASSIGNED_LOFTY_IDS = ["1138691404405785","1138691405348696","1138691416929045","1138691417311101","1138691419895110","1138691441773092","1138691453141273","1138691467016869","1138691596524888","1138691644678833","1138691701005030","1138691739254138","1138691752736334","1138691778014622","1138691818344988","1138691901770240","1138691917986290","1138692023433185","1138692025599754","1138692174625635","1138692187198582","1138692237385028","1138692261496764","1138692268383250","1138692317278396","1138692352892537","1138692359333524","1138692365249358","1138692365468310","1138692432125069","1138692443627772","1138692443778583","1138692491896376","1138692496089063","1138692521802062","1138692523562745","1138692524589060","1138692539413957","1138692540644034","1138692553670315","1139013489196009","1139035378295844","1139052092400236","1139059867029459","1139173635646589","1139282731490292","1139289140373533","1139584921472535","1140149846991384","1143531510468575","1143577196583139","1143577381816726","1144649562736542","1144665948308350","1145105536520762","1145115217534112","1145126331649019","1145133473713887","1145134494671474","1145175504023038","1145178363599151","1145187466065122","1145187980271138","1145225295644890","1145226652894983","1145233670656558","1145260415963812","1145284420201899","1145285977686681","1145286415302368","1145287177885547","1145289356948103","1145291717647920","1145306536202670","1145306554310013","1145307160280014","1145307908861976","1145315879418974","1145316664794578","1145317737357253","1145337280092513","1145828754002336","1146960080012997","1146962962059820","1146976648733225","1146984728618168","1147015914382965","1147020169897275","1147037131872387","1147037571397544","1147042386297602","1147051002644800","1147052602588904","1147102345416245","1147103093181650","1147121966551859","1147124275196216","1147191167233781","1147194327563853","1147818606489204","1147818772948256","1147825144870735","1147842142843143","1147842158348339","1147842221325758","1147849424038014","1147849735404304","1147853327503644","1147870196896809","1147890136642023","1147915326849549","1147937888739558","1147939987312248","1147940540117077","1147943084263265","1147945340083153","1147946950202007","1147950943762387","1147952573624872","1147953104371182","1148009164008284","1148010764105566","1148010949627308","1148011050405323","1148034472368038","1148038013812013","1148049602157149"]

async function backfillTeamAssignedStage(db) {
  const MARKER = "team_assigned_backfill_v1"
  const done = await db.setting.findUnique({ where: { key: MARKER } }).catch(() => null)
  if (done) { console.log("[db-migrate] Team-assigned backfill already done — skip"); return }

  // Find the existing "Team assigned" stage (case-insensitive).
  let stage =
    (await db.pipelineStage.findFirst({ where: { name: { equals: "Team assigned", mode: "insensitive" } } })) ||
    (await db.pipelineStage.findFirst({ where: { name: { contains: "team assigned", mode: "insensitive" } } }))
  if (!stage) {
    // Fallback: create it in the default pipeline so the move still succeeds.
    const pipeline = await db.pipeline.findFirst({ where: { isDefault: true }, include: { stages: true } })
    if (!pipeline) { console.warn("[db-migrate] No default pipeline — skip team-assigned backfill"); return }
    const order = pipeline.stages.reduce((m, s) => Math.max(m, s.order), 0) + 1
    stage = await db.pipelineStage.create({ data: { pipelineId: pipeline.id, name: "Team assigned", color: "#c9a84c", order } })
    console.log("[db-migrate] Created 'Team assigned' stage (none existed)")
  }

  let moved = 0, created = 0, notFound = 0
  for (const loftyId of TEAM_ASSIGNED_LOFTY_IDS) {
    const contact =
      (await db.contact.findFirst({ where: { customFields: { contains: `"loftyId":"${loftyId}"` } }, select: { id: true } })) ||
      (await db.contact.findFirst({ where: { customFields: { contains: loftyId } }, select: { id: true } }))
    if (!contact) { notFound++; continue }
    const lead = await db.pipelineLead.findFirst({ where: { contactId: contact.id }, orderBy: { updatedAt: "desc" } })
    if (!lead) {
      await db.pipelineLead.create({ data: { contactId: contact.id, stageId: stage.id } }).catch(() => {})
      created++
    } else if (lead.stageId !== stage.id) {
      await db.pipelineLead.update({ where: { id: lead.id }, data: { stageId: stage.id } }).catch(() => {})
      moved++
    }
  }
  const summary = `moved=${moved},placed=${created},notFound=${notFound},of=${TEAM_ASSIGNED_LOFTY_IDS.length}`
  await db.setting.upsert({ where: { key: MARKER }, create: { key: MARKER, value: summary }, update: { value: summary } })
  console.log(`[db-migrate] Team-assigned backfill → ${summary}`)
}

// ─── Warm → Hot delays: absolute days → gaps ───────────────────────────────
// The cron schedules each step `delay` days after the PREVIOUS one, but the
// Warm → Hot plan was seeded with absolute days (1, 2, 3, 5 … 14), which
// stretched its "14 days" to ~49. Rewrite them as gaps once.

async function fixWarmToHotDelays(db) {
  const MARKER = "migration_warm_hot_relative_delays"
  if (await db.setting.findUnique({ where: { key: MARKER } })) return
  const plan = await db.smartPlan.findFirst({ where: { name: "Warm → Hot: Camino a la Llamada" } })
  if (plan) {
    const steps = await db.smartPlanStep.findMany({ where: { planId: plan.id }, orderBy: { order: "asc" } })
    const absolute = steps.length > 2 && steps.every((s, i) => i === 0 || s.delay > steps[i - 1].delay)
    if (absolute) {
      for (let i = steps.length - 1; i > 0; i--) {
        await db.smartPlanStep.update({ where: { id: steps[i].id }, data: { delay: steps[i].delay - steps[i - 1].delay } })
      }
      console.log("[db-migrate] Warm → Hot delays rewritten as gaps")
    }
  }
  await db.setting.create({ data: { key: MARKER, value: new Date().toISOString() } })
}

// ─── Warm → Hot first text offers two real times ───────────────────────────
// {time_options} becomes "¿mañana a las 11 (responde 1) o el martes a las 3
// (responde 2)?" from Catherine's open slots, and a 1/2 reply books the call.
// Only rewrites the step if it still has the seeded wording.

async function warmToHotTimeOptions(db) {
  const OLD = "Hola {first_name}! Soy Sofía 😊 Catherine apartó 2 espacios esta semana para hablar contigo 15 minutitos sobre lo que buscas. ¿Te viene mejor hoy en la tarde o mañana? También puedes elegir tu hora aquí: {calendly_url}"
  const NEW = "Hola {first_name}! Soy Sofía 😊 Catherine apartó 2 espacios para hablar contigo 15 minutitos sobre lo que buscas. {time_options} También puedes elegir otra hora aquí: {calendly_url}"
  const r = await db.smartPlanStep.updateMany({ where: { content: OLD }, data: { content: NEW } })
  if (r.count) console.log(`[db-migrate] Warm → Hot first text now offers two times (${r.count})`)
}

// ─── First-time buyer enrollments stuck with no nextStepAt ─────────────────
// Ingest enrolled leads without nextStepAt, so the cron never ran them. Start
// only the recent ones (last 14 days); older leads stay as they are rather
// than all receiving step 1 at once.

async function startStuckEnrollments(db) {
  const MARKER = "migration_start_stuck_enrollments"
  if (await db.setting.findUnique({ where: { key: MARKER } })) return
  const r = await db.smartPlanEnrollment.updateMany({
    where: { status: "ACTIVE", nextStepAt: null, currentStep: 0, enrolledAt: { gte: new Date(Date.now() - 14 * 86400000) } },
    data: { nextStepAt: new Date() },
  })
  await db.setting.create({ data: { key: MARKER, value: `started=${r.count}` } })
  console.log(`[db-migrate] started ${r.count} stuck enrollments`)
}

// ─── Archive bot leads from the valuation form ──────────────────────────────
// Spam bots filled /valuacion with random strings, and each became a "quiere
// vender" contact with a HIGH notification. Archive them (not delete) and
// mark their notifications read. Same test as lib/spam-guard looksRandom.

function looksRandom(s) {
  for (const w of String(s || "").trim().split(/\s+/)) {
    if (w.length < 10 || !/^[A-Za-z]+$/.test(w)) continue
    let flips = 0
    for (let i = 1; i < w.length; i++) {
      if ((w[i - 1] === w[i - 1].toUpperCase()) !== (w[i] === w[i].toUpperCase())) flips++
    }
    const vowels = (w.match(/[aeiouAEIOU]/g) || []).length / w.length
    if (flips >= 4 || (w.length >= 14 && vowels < 0.2)) return true
  }
  return false
}

async function archiveValuationSpam(db) {
  const MARKER = "migration_archive_valuation_spam"
  if (await db.setting.findUnique({ where: { key: MARKER } })) return
  const rows = await db.contact.findMany({
    where: { source: "SELLER_VALUATION", isArchived: false },
    select: { id: true, firstName: true, lastName: true, sellerAddress: true },
  })
  const spam = rows.filter(c => looksRandom(c.firstName) || looksRandom(c.lastName) || looksRandom(c.sellerAddress))
  const ids = spam.map(c => c.id)
  if (ids.length) {
    await db.contact.updateMany({ where: { id: { in: ids } }, data: { isArchived: true } })
    await db.aINotification.updateMany({ where: { contactId: { in: ids } }, data: { isRead: true } })
  }
  await db.setting.create({ data: { key: MARKER, value: `archived=${ids.length} of ${rows.length}` } })
  console.log(`[db-migrate] archived ${ids.length} bot valuation leads (of ${rows.length})`)
}

// ─── Domus Brickell Center smart plan (Colombian investors) ──────────────────
// Trigger: the tag "Domus" — set it as the Facebook lead form's hidden
// tag / utm_campaign (exact spelling) and the /domus page form applies it too.
// Built for the Colombian investor: trust first (escrow, the 15-day right to
// cancel, buying without travelling, the Colombian side: Banco de la
// República and DIAN), then Domus's real numbers, then a call with Catherine.
// Texts offer two real times ({time_options}); a reply or a booking pauses
// the plan (handleLeadEngaged / handleAppointmentBooked).

async function seedDomusPlan(db) {
  const NAME = "Domus Brickell Center — Inversionistas Colombia"
  const tag = await db.tag.upsert({ where: { name: "Domus" }, update: {}, create: { name: "Domus", color: "#A9844C" } })
  if (await db.smartPlan.findFirst({ where: { name: NAME } })) return

  const PAGE = "https://www.catherinegomezrealtor.com/domus"
  const shell = (title, inner) => `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;background:#fff;">
<div style="background:#17191C;padding:30px;text-align:center;">
  <p style="color:#E2CB9C;margin:0;font-size:26px;letter-spacing:4px;font-weight:300;">domus</p>
  <p style="color:#fff;margin:4px 0 0;font-size:11px;letter-spacing:5px;opacity:.75;">BRICKELL CENTER</p>
</div>
<div style="padding:32px 30px;color:#374151;font-size:15px;line-height:1.6;">
  <h2 style="color:#17191C;font-size:21px;margin:0 0 16px;font-weight:600;">${title}</h2>
  ${inner}
</div>
<div style="background:#17191C;padding:20px 30px;text-align:center;">
  <p style="color:#E2CB9C;margin:0 0 4px;font-weight:700;">Catherine Gomez, Realtor</p>
  <p style="color:#fff;margin:0;font-size:12px;opacity:.85;">📞 {agent_phone} &bull; WhatsApp &bull; catherinegomezrealtor.com</p>
  <p style="color:#9CA3AF;margin:10px 0 0;font-size:10px;">Información del desarrollador; precios y disponibilidad sujetos a cambio. No constituye asesoría legal ni tributaria.</p>
</div>
</div>`
  const cta = (label) => `<div style="text-align:center;margin:26px 0;">
    <a href="{calendly_url}" style="background:#A9844C;color:#fff;padding:14px 30px;border-radius:4px;text-decoration:none;font-weight:700;font-size:15px;display:inline-block;">${label}</a>
    <p style="color:#888;font-size:11px;margin:8px 0 0;">20 minutos &bull; Por teléfono, WhatsApp o Zoom &bull; En español</p>
  </div>`
  const li = (items) => `<ul style="padding-left:18px;margin:0 0 16px;">${items.map(i => `<li style="margin:0 0 8px;">${i}</li>`).join("")}</ul>`

  await db.smartPlan.create({
    data: {
      name: NAME,
      description: "Para leads de Domus (tag \"Domus\", formulario de Facebook y página /domus). 30 días que construyen confianza y llevan a una llamada con Catherine: el proyecto, por qué Brickell, cómo comprar desde Colombia sin viajar, cómo se protege el dinero, los números reales y dos horarios para agendar. Se pausa si responde o si agenda.",
      trigger: `CONTACT_TAGGED:${tag.id}`,
      isActive: true,
      steps: {
        create: [
          {
            order: 0, type: "EMAIL", delay: 0,
            subject: "{first_name}, aquí está la información de Domus Brickell Center",
            content: shell("Gracias por su interés en Domus, {first_name}", `
  <p>Soy Catherine Gomez, Realtor en Miami. Acompaño a inversionistas colombianos a comprar en Florida de principio a fin, en español y a distancia. Esta es la información que pidió:</p>
  ${li([
    "<strong>Domus Brickell Center</strong>: torre de 35 pisos con 579 FLATS que se entregan <strong>terminados y amueblados</strong>, en el corazón de Brickell.",
    "Estudios desde <strong>$532,900</strong> · 1 habitación desde <strong>$754,900</strong> · 2 habitaciones desde <strong>$919,900</strong> USD.",
    "Plan de depósitos: <strong>10% al contrato</strong>, 10% al inicio de obra, tres pagos de 5% en los seis meses siguientes y 65% al cierre.",
    "Servicio tipo hotel: recepción y valet 24/7, limpieza de hotelería y app Domus con portal de alquiler para propietarios.",
  ])}
  <p>En la página tiene las 50 unidades disponibles con su precio, fotos y el plan de depósitos:</p>
  <p style="text-align:center;margin:20px 0;"><a href="${PAGE}" style="color:#A9844C;font-weight:700;">Ver Domus Brickell Center →</a></p>
  <p>Mi recomendación: antes de enamorarse de una unidad, hablemos 20 minutos de su objetivo (renta, vivienda o proteger ahorros en dólares) y de su presupuesto. Así le muestro solo lo que tiene sentido para usted.</p>
  ${cta("Agendar mi llamada con Catherine")}`),
          },
          {
            order: 1, type: "SMS", delay: 1,
            content: "Hola {first_name}, soy Catherine Gomez, Realtor en Miami. Le envie por correo la info de Domus Brickell. Para orientarle mejor: busca renta, vivienda o proteger ahorros en dolares? Respondame aqui con una palabra.",
          },
          {
            order: 2, type: "EMAIL", delay: 2,
            subject: "Por qué tantos colombianos están comprando en Brickell",
            content: shell("Brickell: donde su dinero queda en dólares", `
  <p>{first_name}, cuando un colombiano me pregunta por qué Miami, casi siempre la conversación empieza por lo mismo: <strong>proteger el patrimonio en una moneda fuerte</strong>. Una propiedad en Florida es un activo en dólares, a su nombre, en un mercado con reglas claras.</p>
  <p><strong>¿Por qué Brickell?</strong> Es el distrito financiero de Miami: bancos, oficinas, restaurantes y vida todo el año. Domus está a 2 minutos del Metrorail y del Metromover, a 5 de Mary Brickell Village y a 18 del aeropuerto de Miami, con vuelos directos a las principales ciudades de Colombia.</p>
  <p><strong>¿Qué tiene de diferente Domus?</strong> Está pensado como un hotel: usted compra un FLAT amueblado, y el edificio tiene recepción, limpieza de hotelería y una app con portal de alquiler para propietarios. Según el desarrollador, la plataforma conecta con más de 100 sitios de reservas y con alianzas de Hyatt y Marriott.</p>
  <p style="font-size:13px;color:#6B7280;">Le hablo con números reales: no le voy a prometer rentabilidades. Las reglas de alquiler, costos y cuotas se revisan con la documentación del desarrollador, y eso hacemos juntos en la llamada.</p>
  ${cta("Quiero revisar mi caso con Catherine")}`),
          },
          {
            order: 3, type: "TASK", delay: 1, taskType: "CALL",
            taskTitle: "Domus: llamar o enviar nota de voz por WhatsApp a {first_name}",
            content: "Lead de Domus, primera semana. Presentarse en persona (una nota de voz de 30 segundos funciona muy bien con colombianos), preguntar objetivo y presupuesto, y ofrecer la llamada.",
          },
          {
            order: 4, type: "SMS", delay: 2,
            content: "{first_name}, Catherine aparto tiempo esta semana para hablar de Domus con usted 20 minutos, sin compromiso. {time_options} Tambien puede elegir otra hora: {calendly_url}",
          },
          {
            order: 5, type: "EMAIL", delay: 2,
            subject: "{first_name}, cómo se compra en Miami desde Colombia (sin viajar)",
            content: shell("Comprar desde Colombia, paso a paso", `
  <p>Esta es la pregunta que más me hacen, así que se la dejo por escrito:</p>
  <ol style="padding-left:18px;margin:0 0 16px;">
    <li style="margin:0 0 10px;"><strong>Elegimos la unidad</strong> con la lista de disponibilidad del día y su objetivo.</li>
    <li style="margin:0 0 10px;"><strong>Firma electrónica del contrato</strong>, a su nombre o de una sociedad (LLC). No necesita visa ni residencia.</li>
    <li style="margin:0 0 10px;"><strong>15 días para arrepentirse</strong>: la ley de condominios de Florida le da derecho a cancelar dentro de los 15 días siguientes a firmar y recibir los documentos del condominio.</li>
    <li style="margin:0 0 10px;"><strong>Depósitos por transferencia internacional</strong> a la cuenta de depósito en garantía (escrow) que indica el contrato; la ley de Florida regula cómo se manejan.</li>
    <li style="margin:0 0 10px;"><strong>Del lado colombiano</strong>: la inversión en el exterior se registra ante el Banco de la República y el inmueble se declara ante la DIAN. Su contador en Colombia le ayuda; yo le doy todos los documentos.</li>
    <li style="margin:0 0 10px;"><strong>Al cierre</strong> paga el saldo de contado o con un préstamo para extranjeros, y firma también a distancia.</li>
  </ol>
  <p>Yo coordino cada paso con el desarrollador, el abogado y el banco, y le explico todo en español.</p>
  ${cta("Agendar una llamada para mi caso")}`),
          },
          {
            order: 6, type: "SMS", delay: 3,
            content: "{first_name}, una pregunta que me hacen mucho: como se si es seguro? En Florida tiene 15 dias para cancelar tras firmar, y los depositos van a escrow segun la ley. Se lo explico en una llamada cuando quiera: {calendly_url}",
          },
          {
            order: 7, type: "EMAIL", delay: 3,
            subject: "Los números de Domus: cuánto necesita y cuándo",
            content: shell("Cuánto capital necesita, etapa por etapa", `
  <p>{first_name}, en preconstrucción no paga todo de una vez. Ejemplo con un estudio de <strong>$532,900</strong>:</p>
  <table style="width:100%;border-collapse:collapse;font-size:14px;margin:0 0 16px;">
    <tr><td style="padding:8px 0;border-bottom:1px solid #eee;">10% al firmar</td><td style="padding:8px 0;border-bottom:1px solid #eee;text-align:right;">$53,290</td></tr>
    <tr><td style="padding:8px 0;border-bottom:1px solid #eee;">10% al inicio de obra</td><td style="padding:8px 0;border-bottom:1px solid #eee;text-align:right;">$53,290</td></tr>
    <tr><td style="padding:8px 0;border-bottom:1px solid #eee;">5% + 5% + 5% (meses 2, 4 y 6 de obra)</td><td style="padding:8px 0;border-bottom:1px solid #eee;text-align:right;">$79,935</td></tr>
    <tr><td style="padding:8px 0;font-weight:700;">Total antes del cierre (35%)</td><td style="padding:8px 0;text-align:right;font-weight:700;">$186,515</td></tr>
  </table>
  <p>El 65% restante se paga al cierre, de contado o con un <strong>préstamo para extranjeros</strong> (suelen pedir entre 30% y 40% de inicial, sin historial de crédito en EE. UU.).</p>
  <p>Además del precio hay que considerar gastos de cierre, cuotas del condominio e impuestos. En la llamada le armo el cálculo completo para la unidad que le interese, con la documentación vigente.</p>
  <p style="text-align:center;margin:20px 0;"><a href="${PAGE}#depositos" style="color:#A9844C;font-weight:700;">Probar la calculadora con otra unidad →</a></p>
  ${cta("Quiero mi cálculo personalizado")}`),
          },
          {
            order: 8, type: "SMS", delay: 4,
            content: "Hola {first_name}, las unidades de Domus se mueven y la lista cambia cada semana. Si quiere que le aparte tiempo para revisar las disponibles hoy: {time_options} O elija otra hora: {calendly_url}",
          },
          {
            order: 9, type: "TASK", delay: 1, taskType: "CALL",
            taskTitle: "Domus: segunda llamada a {first_name}",
            content: "Casi tres semanas en el plan de Domus sin agendar. Llamar o escribir por WhatsApp con 2-3 unidades concretas de la lista según su presupuesto.",
          },
          {
            order: 10, type: "EMAIL", delay: 4,
            subject: "{first_name}, las 5 preguntas que todo inversionista colombiano debería hacer",
            content: shell("Antes de invertir, pregunte esto", `
  <p>Sea Domus o cualquier otro proyecto, estas son las preguntas que yo haría en su lugar:</p>
  ${li([
    "<strong>¿Quién desarrolla y qué ha entregado?</strong> Domus: North Development (Oak Capital y Edifica, con más de 60 proyectos entregados), arquitectura de Studio Mc+G y ventas de Cervera.",
    "<strong>¿Cómo se protegen mis depósitos?</strong> Escrow y los 15 días de cancelación que da la ley de Florida.",
    "<strong>¿Qué reglas de alquiler tiene el edificio?</strong> Se revisan en los documentos del condominio antes de comprometerse.",
    "<strong>¿Cuánto cuesta mantenerlo?</strong> Cuotas, seguro e impuestos, además del precio.",
    "<strong>¿Cómo saco el dinero de Colombia y cómo lo declaro?</strong> Registro ante el Banco de la República y declaración ante la DIAN.",
  ])}
  <p>Mi trabajo es que usted tenga esas respuestas por escrito antes de decidir. Si quiere, las repasamos juntos con la unidad que le guste.</p>
  ${cta("Agendar mi llamada de 20 minutos")}`),
          },
          {
            order: 11, type: "SMS", delay: 7,
            content: "{first_name}, no quiero llenarle el telefono. Sigue interesado en Domus o prefiere que le escriba mas adelante? Responda SI o MAS ADELANTE. Gracias! Catherine",
          },
        ],
      },
    },
  })
  console.log("[db-migrate] Domus smart plan created (tag Domus, 12 steps, 30 days)")
}

// ─── Parkside smart plan (tag "Parkside") ───────────────────────────────────
// Leads from /parkside/colombia, the Parkside forms and the Parkside
// click-to-WhatsApp ad. 21 days, 7 touches, low pressure: the ask is always a
// 15-minute conversation, never a "presentación". Replying or booking pauses
// it (lib/lead-flow). Text steps are WHATSAPP: inside an open WhatsApp
// session they go by WhatsApp, otherwise as SMS (excluded from
// convertWhatsAppStepsToSMS). Figures are the developer's (list of
// 2026-10-27) and lib/project-knowledge.ts — change both together.

const PARKSIDE_PLAN = "Parkside Residences — Inversionistas Colombia"

async function seedParksidePlan(db) {
  const tag = await db.tag.upsert({ where: { name: "Parkside" }, update: {}, create: { name: "Parkside", color: "#2E4236" } })
  if (await db.smartPlan.findFirst({ where: { name: PARKSIDE_PLAN } })) return

  const PAGE = "https://www.catherinegomezrealtor.com/parkside/colombia"
  const BOOK = `${PAGE}/agendar?n={first_name}`
  const GUIDE = "https://www.catherinegomezrealtor.com/guias/guia-comprador-colombiano-miami.pdf"
  const shell = (title, inner) => `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;background:#fff;">
<div style="background:#1E2B23;padding:28px;text-align:center;">
  <p style="color:#D9C7A0;margin:0;font-size:24px;letter-spacing:3px;font-family:Georgia,serif;">Parkside Residences</p>
  <p style="color:#fff;margin:4px 0 0;font-size:11px;letter-spacing:5px;opacity:.75;">AT BRICKELL</p>
</div>
<div style="padding:32px 30px;color:#374151;font-size:15px;line-height:1.6;">
  <h2 style="color:#1E2B23;font-size:21px;margin:0 0 16px;font-weight:600;">${title}</h2>
  ${inner}
</div>
<div style="background:#1E2B23;padding:20px 30px;text-align:center;">
  <p style="color:#D9C7A0;margin:0 0 4px;font-weight:700;">Catherine Gomez, Realtor</p>
  <p style="color:#fff;margin:0;font-size:12px;opacity:.85;">📞 {agent_phone} &bull; WhatsApp &bull; Licencia FL #3320405</p>
  <p style="color:#9CA3AF;margin:10px 0 0;font-size:10px;">Información del desarrollador (lista del 27 de octubre de 2026); precios y disponibilidad sujetos a cambio. No constituye asesoría legal, tributaria ni financiera. No se garantizan ingresos ni aprobación de crédito.</p>
</div>
</div>`
  const cta = (label) => `<div style="text-align:center;margin:26px 0;">
    <a href="${BOOK}" style="background:#2E4236;color:#fff;padding:14px 30px;border-radius:4px;text-decoration:none;font-weight:700;font-size:15px;display:inline-block;">${label}</a>
    <p style="color:#888;font-size:11px;margin:8px 0 0;">15 minutos &bull; Zoom o teléfono &bull; En español &bull; Sin compromiso</p>
  </div>`
  const li = (items) => `<ul style="padding-left:18px;margin:0 0 16px;">${items.map(i => `<li style="margin:0 0 8px;">${i}</li>`).join("")}</ul>`

  await db.smartPlan.create({
    data: {
      name: PARKSIDE_PLAN,
      description: "Para leads de Parkside (tag \"Parkside\": página /parkside/colombia, formularios y anuncio de WhatsApp). 21 días, 7 mensajes, tono de confianza: cómo comprar desde Colombia, números reales y preguntas frecuentes, siempre invitando a una conversación de 15 minutos (no una venta). Se pausa si responde o si agenda.",
      trigger: `CONTACT_TAGGED:${tag.id}`,
      isActive: true,
      steps: {
        create: [
          {
            order: 0, type: "EMAIL", delay: 0,
            subject: "{first_name}, gracias por tu interés en Parkside Residences",
            content: shell("Hola {first_name}, gracias por escribirnos", `
  <p>Soy Catherine Gomez, Realtor en Miami. Acompaño a familias colombianas a invertir en Florida de principio a fin, en español y a distancia. Te dejo lo esencial de Parkside:</p>
  ${li([
    "<strong>Edificio boutique de 8 pisos</strong> con 187 residencias <strong>amuebladas</strong>, frente a Simpson Park en Brickell.",
    "<strong>Precios desde:</strong> estudios $490,000 · 1 habitación $582,750 · 2 habitaciones $1,160,250.",
    "<strong>Depósitos:</strong> 20% al firmar ($98,000 en un estudio), 10% en enero de 2027, 10% en abril de 2027 y 60% al cierre. Entrega estimada: primer trimestre de 2028.",
    "<strong>Alquiler:</strong> programa de administración con Wello (reservas, limpieza, mantenimiento y reportes).",
  ])}
  <p>Cada persona está en un punto distinto: algunos apenas exploran, otros tienen dudas sobre el proceso o las visas, y otros quieren saber qué pueden comprar con su presupuesto. Me encantaría conocerte y entender dónde estás tú — sin compromiso.</p>
  ${cta("Agendar 15 minutos conmigo")}
  <p style="font-size:13px;color:#6B7280;">¿Aún no armaste tu plan? En 60 segundos lo tienes aquí: <a href="${PAGE}" style="color:#2E4236;">${PAGE.replace("https://", "")}</a></p>`),
          },
          {
            order: 1, type: "WHATSAPP", delay: 1,
            content: "Hola {first_name}, soy Catherine, de Parkside Brickell. En que punto estas: explorando, con dudas o pensando en comprar? Respondeme con una palabra.",
          },
          {
            order: 2, type: "EMAIL", delay: 2,
            subject: "Cómo se compra en Miami desde Colombia (sin viajar)",
            content: shell("Comprar desde Colombia es más sencillo de lo que parece", `
  <p>{first_name}, estas son las dudas que más me preguntan, con respuestas claras:</p>
  ${li([
    "<strong>¿Necesito visa?</strong> No. Para comprar en EE. UU. no se necesita visa ni residencia. Todo se firma de forma electrónica y se paga a distancia.",
    "<strong>¿Puedo financiar?</strong> Sí. Bancos de EE. UU. financian a inversionistas extranjeros; normalmente el comprador aporta cerca del 50%. En Parkside, los depósitos antes de la entrega ya suman el 40%. Las condiciones dependen del banco y de tu perfil.",
    "<strong>¿Mi dinero está protegido?</strong> Los depósitos de hasta el 10% van a una cuenta de garantía (escrow) por ley de Florida (Estatuto 718.202), no al bolsillo de nadie.",
    "<strong>¿Quién me acompaña?</strong> Yo, de principio a fin: contrato, depósitos, financiamiento, cierre y alquiler. Mi licencia de Florida es la #3320405 (verificable en myfloridalicense.com).",
  ])}
  <p>Si quieres, lo hablamos con calma y resuelvo tus dudas puntuales. Puedes invitar a tu pareja o a tu contador.</p>
  ${cta("Hablemos 15 minutos")}`),
          },
          {
            order: 3, type: "EMAIL", delay: 3,
            subject: "{first_name}, los números reales de un estudio en Parkside",
            content: shell("Los números, sin letra pequeña", `
  <p>{first_name}, prefiero que tomes decisiones con números claros. Ejemplo con un <strong>estudio de $490,000</strong> (cifras aproximadas):</p>
  ${li([
    "<strong>Depósitos antes de la entrega:</strong> $98,000 al firmar, $49,000 en enero de 2027 y $49,000 en abril de 2027.",
    "<strong>Al cierre (2028):</strong> el 60% restante, $294,000, con tus fondos o con financiamiento bancario.",
    "<strong>Gastos de cierre:</strong> cerca del 4.5% (≈ $22,000).",
    "<strong>Cuota de mantenimiento (HOA):</strong> $1.70 por pie² al mes (≈ $780 en un estudio de 460 pies²). Incluye agua, internet, cable, seguro del edificio y valet parking.",
    "<strong>Impuesto predial:</strong> cerca del 1.7% del valor al año (≈ $8,300).",
  ])}
  <p><strong>¿Y el alquiler?</strong> Parkside está en construcción, así que no hay historial propio y no te voy a prometer ingresos. Como referencia de mercado, según PriceLabs, en Brickell (estudios y 1 habitación, nov 2025 – oct 2026) la ocupación promedio de alquiler a corto plazo fue del 63.3% con una tarifa promedio de $229.57 por noche.</p>
  <p>En la conversación revisamos juntos los dos escenarios —alquiler por temporadas y alquiler a largo plazo— con tu presupuesto.</p>
  ${cta("Revisar mis números contigo")}`),
          },
          {
            order: 4, type: "WHATSAPP", delay: 3,
            content: "{first_name}, te quedo alguna duda del proceso o las visas? Lo hablamos en 15 min, sin compromiso: https://www.catherinegomezrealtor.com/parkside/colombia/agendar",
          },
          {
            order: 5, type: "EMAIL", delay: 5,
            subject: "Preguntas de compradores colombianos: DIAN, LLC y envío de dólares",
            content: shell("Lo que preguntan los compradores colombianos", `
  <p>{first_name}, estas preguntas salen en casi todas mis conversaciones con familias colombianas:</p>
  ${li([
    "<strong>¿Debo reportar la compra ante la DIAN?</strong> Los activos en el exterior se declaran en Colombia. Tu contador te indica cómo y cuándo; con gusto hablo con él o ella.",
    "<strong>¿Compro a mi nombre o con una LLC?</strong> Ambas opciones son comunes. Depende de tus planes (alquiler, herencia, impuestos); lo define tu contador o un abogado, y yo te conecto con profesionales que trabajan con colombianos.",
    "<strong>¿Cómo envío los dólares?</strong> Por transferencia internacional desde tu cuenta a la cuenta de garantía (escrow), con el origen de los fondos documentado.",
    "<strong>¿Puedo alquilar el apartamento?</strong> Sí, a través del programa de administración del edificio con Wello o a largo plazo. Las condiciones se confirman con el desarrollador.",
  ])}
  <p>Preparé una guía gratuita con todo el proceso paso a paso: <a href="${GUIDE}" style="color:#2E4236;font-weight:700;">Descargar la guía del comprador colombiano (PDF)</a>.</p>
  ${cta("Agendar 15 minutos")}`),
          },
          {
            order: 6, type: "EMAIL", delay: 7,
            subject: "{first_name}, aquí sigo cuando lo necesites",
            content: shell("Sin prisa, {first_name}", `
  <p>No quiero llenarte el correo. Invertir en otro país es una decisión grande y cada familia tiene su tiempo.</p>
  <p>Si en algún momento quieres resolver dudas, entender qué puedes comprar con tu presupuesto o simplemente conocer cómo funciona el proceso, aquí estoy. Una conversación de 15 minutos, en español y sin compromiso.</p>
  ${cta("Hablemos cuando quieras")}
  <p>También puedes responder este correo o escribirme por WhatsApp al {agent_phone}.</p>
  <p>Un abrazo,<br/>Catherine</p>`),
          },
        ],
      },
    },
  })
  console.log("[db-migrate] Parkside smart plan created (tag Parkside, 7 steps, 21 days)")
}

// ─── Turn off the AI-avatar videos (once) ───────────────────────────────────
// Catherine asked to stop the HeyGen avatar videos on Tue/Fri. Flip the
// existing switch (Social → "Videos automáticos") off once; she can turn it
// back on there, and this will not override her.

// Catherine picked her HeyGen look "yellow dress professional in office" for
// the social/YouTube videos. Stored by name; lib/social-autopilot resolves it
// to the HeyGen id on first use. Only set when there is no choice yet.
async function seedSocialVideoAvatar(db) {
  const KEY = "social_video_avatar"
  if (await db.setting.findUnique({ where: { key: KEY } })) return
  await db.setting.create({ data: { key: KEY, value: JSON.stringify({ name: "yellow dress professional in office" }) } })
  console.log("[db-migrate] social video avatar set: yellow dress professional in office")
}

async function disableAvatarVideosOnce(db) {
  const MARKER = "migration_disable_avatar_videos"
  if (await db.setting.findUnique({ where: { key: MARKER } })) return
  const r = await db.$executeRawUnsafe(`UPDATE "SocialAutoPilotConfig" SET "videoEnabled" = false`)
  await db.setting.create({ data: { key: MARKER, value: `updated=${r}` } })
  console.log(`[db-migrate] avatar videos turned off (${r} config row(s))`)
}

// ─── Main ─────────────────────────────────────────────────────────────────────


// ─── Webinar follow-up plans ─────────────────────────────────────────────────
//
// Enrolled by the webinar-reminders cron right after the post-webinar email,
// split by what the person did. Short, personal, one ask per message; any SMS
// reply pauses the plan and hands the lead to Sofía/Catherine (twilio/sms →
// lead-flow), so the sequence only keeps going for people who stay silent.
// `delay` is days since the PREVIOUS step.

const WEBINAR_ATTENDED_PLAN = "Webinar — Asistió · Llamada"
const WEBINAR_NOSHOW_PLAN = "Webinar — No asistió · Reactivar"

function webinarShell(inner) {
  return `<div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:0 auto;color:#1f2937;font-size:15px;line-height:1.65;">
${inner}
<p style="margin-top:26px;">Catherine Gomez<br/><span style="color:#6b7280;font-size:13px;">Realtor en Miami &bull; {agent_phone} &bull; WhatsApp</span></p>
</div>`
}
const webinarBtn = (label, href = "{calendly_url}") =>
  `<p style="margin:24px 0;"><a href="${href}" style="background:#0369a1;color:#ffffff;padding:13px 28px;border-radius:50px;text-decoration:none;font-weight:bold;display:inline-block;">${label} →</a></p>`

async function seedWebinarPlans(db) {
  if (!(await db.smartPlan.findFirst({ where: { name: WEBINAR_ATTENDED_PLAN } }))) {
    await db.smartPlan.create({
      data: {
        name: WEBINAR_ATTENDED_PLAN,
        description: "Para quien ASISTIÓ al webinar (se inscribe solo, después del correo de seguimiento). Meta: una llamada de 20 minutos. Llamada de Catherine en las primeras 24 h, una pregunta de calificación por SMS, horarios reales para agendar, respuestas a las dudas más comunes, invitación al próximo webinar y un cierre. ~19 días. Se pausa si responde o agenda.",
        trigger: "MANUAL",
        isActive: true,
        steps: {
          create: [
            {
              order: 0, type: "TASK", delay: 0, taskType: "CALL",
              taskTitle: "📞 Llamar a {first_name} — asistió al webinar (lead caliente)",
              content: "Asistió al webinar. Llamar en las primeras 24 horas: es cuando más responde. Preguntar: ¿qué le llamó la atención?, ¿compra en los próximos 6 meses?, ¿presupuesto y forma de pago (contado / financiado)?. Meta: agendar la cita de 20 minutos.",
            },
            {
              order: 1, type: "SMS", delay: 1,
              content: "Hola {first_name}, soy Catherine. Gracias por quedarte en el webinar! Una pregunta rapida para no mandarte cosas que no te sirven: estas pensando comprar en los proximos 6 meses o todavia estas explorando?",
            },
            {
              order: 2, type: "EMAIL", delay: 2,
              subject: "{first_name}, las 3 preguntas que más me hicieron en el webinar",
              content: webinarShell(`<p>Hola {first_name},</p>
<p>Después de cada webinar me llegan casi las mismas preguntas. Te dejo las tres más comunes con la respuesta corta:</p>
<p><strong>1. ¿Puedo comprar si no vivo en Estados Unidos?</strong><br/>Sí. No necesitas residencia ni visa para comprar. Lo que cambia es cómo se financia y qué documentos se piden.</p>
<p><strong>2. ¿Cuánto necesito para empezar?</strong><br/>Depende del proyecto y de si compras de contado o con préstamo. En preconstrucción se paga por etapas, y para extranjeros los préstamos suelen pedir una inicial más alta. Lo vemos con números reales para tu caso.</p>
<p><strong>3. ¿Quién se encarga del alquiler si no estoy aquí?</strong><br/>Hay administradoras que se ocupan de todo: inquilinos, mantenimiento y reportes. Te explico cómo funciona y cuánto cuesta.</p>
<p>Cada caso es distinto, por eso prefiero verlo contigo. Son 20 minutos, en español, sin compromiso:</p>
${webinarBtn("Agendar 20 minutos")}
<p style="color:#6b7280;font-size:13px;">O respóndeme este correo con tu pregunta y te contesto yo.</p>`),
            },
            {
              order: 3, type: "SMS", delay: 2,
              content: "{first_name}, para ver tu caso con numeros reales (20 min, sin compromiso). {time_options}",
            },
            {
              order: 4, type: "EMAIL", delay: 3,
              subject: "Los 3 errores que más le cuestan a quien compra en Miami desde afuera",
              content: webinarShell(`<p>Hola {first_name},</p>
<p>Llevo años acompañando a compradores que viven fuera de Estados Unidos, y los errores que más dinero cuestan casi siempre son los mismos:</p>
<p><strong>1. Elegir el apartamento antes que el plan.</strong> Primero se define presupuesto, forma de pago y objetivo (alquilar, vivir, revender). Después se elige la unidad.</p>
<p><strong>2. No contar los gastos de cada mes.</strong> Cuota de mantenimiento, seguro, impuestos y administración cambian mucho el rendimiento real.</p>
<p><strong>3. Firmar sin entender el contrato de preconstrucción.</strong> Plazos, depósitos y qué pasa si la obra se retrasa: todo eso se revisa antes, no después.</p>
<p>Si quieres, revisamos juntos cómo evitar los tres en tu caso:</p>
${webinarBtn("Revisar mi caso con Catherine")}`),
            },
            {
              order: 5, type: "SMS", delay: 4,
              content: "{first_name}, vamos a repetir el webinar en vivo con preguntas al final. Si te quedo alguna duda, traela y la vemos ahi: {next_webinar_url}",
            },
            {
              order: 6, type: "EMAIL", delay: 4,
              subject: "¿Lo dejo aquí, {first_name}?",
              content: webinarShell(`<p>Hola {first_name},</p>
<p>No quiero llenarte el correo, así que te pregunto directo. Respóndeme con una sola palabra:</p>
<p><strong>"Ahora"</strong>: quieres avanzar y lo vemos esta semana.<br/>
<strong>"Más adelante"</strong>: te escribo en unos meses con lo nuevo.<br/>
<strong>"No"</strong>: no te escribo más, sin problema.</p>
<p>Cualquiera de las tres me ayuda.</p>`),
            },
            {
              order: 7, type: "TASK", delay: 3, taskType: "CALL",
              taskTitle: "📞 Último intento: llamar a {first_name} (asistió al webinar, no ha respondido)",
              content: "Asistió al webinar y no ha respondido a los mensajes. Último intento de llamada; si no contesta, dejar mensaje de voz corto e invitar al próximo webinar.",
            },
          ],
        },
      },
    })
    console.log(`[db-migrate] Created "${WEBINAR_ATTENDED_PLAN}"`)
  }

  if (!(await db.smartPlan.findFirst({ where: { name: WEBINAR_NOSHOW_PLAN } }))) {
    await db.smartPlan.create({
      data: {
        name: WEBINAR_NOSHOW_PLAN,
        description: "Para quien se inscribió al webinar pero NO entró (se inscribe solo, después del correo con la grabación). Meta: que vuelva al próximo webinar en vivo o que agende 20 minutos. Pregunta abierta por SMS (por qué no pudo), resumen de lo importante, invitación al próximo webinar, una llamada, horarios reales y un cierre. ~16 días. Se pausa si responde o agenda; si asiste a otro webinar pasa al plan de asistentes.",
        trigger: "MANUAL",
        isActive: true,
        steps: {
          create: [
            {
              order: 0, type: "SMS", delay: 1,
              content: "Hola {first_name}, soy Catherine. Te extranamos en el webinar. Se te complico el horario o te surgio algo? Dime y te aviso del proximo en un horario que te funcione.",
            },
            {
              order: 1, type: "EMAIL", delay: 1,
              subject: "{first_name}, lo más importante del webinar en 2 minutos",
              content: webinarShell(`<p>Hola {first_name},</p>
<p>Sé que no pudiste entrar, así que te resumo lo que más le sirvió a la gente:</p>
<ul style="padding-left:18px;">
<li style="margin-bottom:8px;">Se puede comprar en Miami <strong>sin vivir en Estados Unidos</strong>, y todo el proceso se puede hacer a distancia.</li>
<li style="margin-bottom:8px;">En preconstrucción <strong>se paga por etapas</strong>, no todo de una vez.</li>
<li style="margin-bottom:8px;">Lo que define una buena compra es el plan: <strong>presupuesto, forma de pago y objetivo</strong>, antes de elegir el apartamento.</li>
</ul>
<p>Lo mejor es verlo en vivo y hacer tus preguntas al final. Te dejo el enlace del próximo:</p>
${webinarBtn("Reservar mi lugar en el próximo webinar", "{next_webinar_url}")}
<p style="color:#6b7280;font-size:13px;">¿Prefieres ir directo a tu caso? <a href="{calendly_url}" style="color:#0369a1;">Agenda 20 minutos conmigo</a>.</p>`),
            },
            {
              order: 2, type: "SMS", delay: 2,
              content: "{first_name}, ya esta abierto el proximo webinar en vivo. Te guardo el lugar? Te registras en 30 segundos: {next_webinar_url}",
            },
            {
              order: 3, type: "TASK", delay: 1, taskType: "CALL",
              taskTitle: "📞 Llamar a {first_name} — se inscribió al webinar pero no entró",
              content: "Se inscribió al webinar y no entró. Llamada corta: ¿sigue interesado?, ¿qué busca?, ¿cuándo piensa comprar? Invitar al próximo webinar o agendar 20 minutos.",
            },
            {
              order: 4, type: "SMS", delay: 3,
              content: "{first_name}, si prefieres no esperar al proximo webinar, lo vemos tu y yo en 20 min. {time_options}",
            },
            {
              order: 5, type: "EMAIL", delay: 4,
              subject: "Última invitación, {first_name}",
              content: webinarShell(`<p>Hola {first_name},</p>
<p>Te inscribiste al webinar porque algo te interesó de comprar en Miami. No quiero insistir de más, así que esta es la última invitación:</p>
${webinarBtn("Entrar al próximo webinar en vivo", "{next_webinar_url}")}
<p>Y si ya no es el momento, respóndeme <strong>"más adelante"</strong> y te escribo en unos meses. Así no te lleno el correo.</p>`),
            },
          ],
        },
      },
    })
    console.log(`[db-migrate] Created "${WEBINAR_NOSHOW_PLAN}"`)
  }
}


// One-time: people who registered for a PAST webinar, never came in, and are in
// no plan right now go into the no-show plan (the plans didn't exist when their
// webinar ended). Attendees and anyone already in a plan are left alone, so no
// one gets two sequences at once. Starts are staggered so the first texts
// don't all go out in the same minute.
async function backfillWebinarNoShowsOnce(db) {
  const MARKER = "migration_webinar_noshow_backfill"
  if (await db.setting.findUnique({ where: { key: MARKER } })) return
  const plan = await db.smartPlan.findFirst({ where: { name: WEBINAR_NOSHOW_PLAN, isActive: true }, select: { id: true } })
  if (!plan) return // plans not seeded yet; try again on the next deploy

  const now = new Date()
  const regs = await db.webinarRegistration.findMany({
    where: { contactId: { not: null }, webinar: { startsAt: { lt: new Date(now.getTime() - 24 * 3600000) }, status: { not: "CANCELLED" } } },
    select: { contactId: true, attended: true, webinar: { select: { startsAt: true } } },
  })
  // Per person: did they EVER attend? Do they have a webinar still to come?
  const byContact = new Map()
  for (const r of regs) {
    const c = byContact.get(r.contactId) || { attended: false }
    if (r.attended) c.attended = true
    byContact.set(r.contactId, c)
  }
  const upcoming = new Set((await db.webinarRegistration.findMany({
    where: { contactId: { not: null }, webinar: { startsAt: { gte: now }, status: { not: "CANCELLED" } } },
    select: { contactId: true },
  })).map(r => r.contactId))

  let enrolled = 0, skippedAttended = 0, skippedInPlan = 0, skippedOther = 0
  for (const [contactId, info] of byContact) {
    if (info.attended) { skippedAttended++; continue }
    if (upcoming.has(contactId)) { skippedOther++; continue }
    const contact = await db.contact.findUnique({ where: { id: contactId }, select: { isArchived: true, doNotText: true, doNotEmail: true } })
    if (!contact || contact.isArchived || (contact.doNotText && contact.doNotEmail)) { skippedOther++; continue }
    const active = await db.smartPlanEnrollment.findFirst({ where: { contactId, status: { in: ["ACTIVE", "PAUSED"] } }, select: { id: true } })
    if (active) { skippedInPlan++; continue }
    await db.smartPlanEnrollment.create({
      data: { contactId, planId: plan.id, status: "ACTIVE", currentStep: 0, nextStepAt: new Date(now.getTime() + (30 + enrolled * 3) * 60000) },
    })
    enrolled++
  }
  const summary = `enrolled=${enrolled} attended=${skippedAttended} inPlan=${skippedInPlan} other=${skippedOther}`
  await db.setting.create({ data: { key: MARKER, value: summary } })
  console.log(`[db-migrate] webinar no-show backfill: ${summary}`)
}

// Read-only: how reachable are the Parkside leads by phone? Prints counts and
// masked examples (last 4 digits only) to the deploy log. Changes nothing.
async function reportParksidePhones(db) {
  const CO_MOBILE = /^3(0[0-5]|1\d|2[0-4]|33|5[0-3])\d{7}$/
  const e164 = raw => {
    const r = (raw || "").trim()
    if (!r) return ""
    if (r.startsWith("+")) return "+" + r.slice(1).replace(/\D/g, "")
    const d = r.replace(/\D/g, "")
    if (!d) return ""
    if (d.length === 10) return "+1" + d
    if (d.length === 11 && d.startsWith("1")) return "+" + d
    return "+" + d
  }
  const mask = p => (p.length > 4 ? "…" + p.slice(-4) : "…")
  const contacts = await db.contact.findMany({
    where: { isArchived: false, tags: { some: { tag: { name: { equals: "Parkside", mode: "insensitive" } } } } },
    select: { id: true, phone: true, doNotText: true, createdAt: true },
  })
  const ids = contacts.map(c => c.id)
  const [sms, wa] = await Promise.all([
    db.sMSMessage.findMany({ where: { contactId: { in: ids } }, select: { contactId: true, direction: true, status: true } }),
    db.whatsAppMessage.findMany({ where: { contactId: { in: ids } }, select: { contactId: true, direction: true, status: true } }).catch(() => []),
  ])
  const c = { total: contacts.length, noPhone: 0, co57: 0, us1: 0, coSavedAsUs: 0, other: 0, tooShort: 0, doNotText: 0,
    smsSent: 0, smsDelivered: 0, smsFailed: 0, replied: 0, waOut: 0, neverTexted: 0 }
  const suspects = []
  const failedEx = []
  const countries = {}
  for (const k of contacts) {
    const p = e164(k.phone)
    const mine = sms.filter(m => m.contactId === k.id)
    const out = mine.filter(m => m.direction === "OUTBOUND")
    if (k.doNotText) c.doNotText++
    if (out.length) c.smsSent++; else if (p) c.neverTexted++
    if (out.some(m => m.status === "DELIVERED")) c.smsDelivered++
    const failed = out.some(m => ["FAILED", "UNDELIVERED"].includes(String(m.status).toUpperCase()))
    if (failed && !out.some(m => m.status === "DELIVERED")) { c.smsFailed++; if (failedEx.length < 10) failedEx.push(mask(p)) }
    if (mine.some(m => m.direction === "INBOUND") || wa.some(m => m.contactId === k.id && m.direction === "INBOUND")) c.replied++
    if (wa.some(m => m.contactId === k.id && m.direction === "OUTBOUND")) c.waOut++
    if (!p) { c.noPhone++; continue }
    const digits = p.slice(1)
    if (digits.length < 10) { c.tooShort++; continue }
    if (p.startsWith("+57")) c.co57++
    else if (p.startsWith("+1") && p.length === 12) {
      if (CO_MOBILE.test(p.slice(2))) { c.coSavedAsUs++; if (suspects.length < 15) suspects.push(mask(p) + (k.doNotText ? " (SMS off)" : "")) }
      else c.us1++
    } else { c.other++; const cc = p.slice(0, 3); countries[cc] = (countries[cc] || 0) + 1 }
  }
  console.log(`[db-migrate] parkside phones: ${JSON.stringify(c)}`)
  console.log(`[db-migrate] parkside phones other prefixes: ${JSON.stringify(countries)}`)
  if (suspects.length) console.log(`[db-migrate] parkside phones Colombian saved as US (sample): ${suspects.join(", ")}`)
  if (failedEx.length) console.log(`[db-migrate] parkside phones SMS failed, never delivered (sample): ${failedEx.join(", ")}`)
}

async function main() {
  const db = new PrismaClient()
  for (const sql of STMTS) {
    await db.$executeRawUnsafe(sql).catch(e => console.warn("[db-migrate] skip:", e.message))
  }
  await seedAIConfig(db).catch(e => console.warn("[db-migrate] AIConfig fix skip:", e.message))
  await seedFirstTimeBuyersPlan(db).catch(e => console.warn("[db-migrate] First-time buyers plan skip:", e.message))
  await seedColombiaPlan(db).catch(e => console.warn("[db-migrate] Colombia plan skip:", e.message))
  await seedBookingUrl(db).catch(e => console.warn("[db-migrate] booking url skip:", e.message))
  await seedReIgniteDrip(db).catch(e => console.warn("[db-migrate] Re-Ignite drip skip:", e.message))
  await seedWarmToHotPlan(db).catch(e => console.warn("[db-migrate] Warm→Hot plan skip:", e.message))
  await fixWarmToHotDelays(db).catch(e => console.warn("[db-migrate] Warm→Hot delays skip:", e.message))
  await warmToHotTimeOptions(db).catch(e => console.warn("[db-migrate] Warm→Hot time options skip:", e.message))
  await archiveValuationSpam(db).catch(e => console.warn("[db-migrate] valuation spam skip:", e.message))
  await startStuckEnrollments(db).catch(e => console.warn("[db-migrate] stuck enrollments skip:", e.message))
  await seedDomusPlan(db).catch(e => console.warn("[db-migrate] Domus plan skip:", e.message))
  await seedParksidePlan(db).catch(e => console.warn("[db-migrate] Parkside plan skip:", e.message))
  await seedWebinarPlans(db).catch(e => console.warn("[db-migrate] Webinar plans skip:", e.message))
  await backfillWebinarNoShowsOnce(db).catch(e => console.warn("[db-migrate] webinar no-show backfill skip:", e.message))
  await disableAvatarVideosOnce(db).catch(e => console.warn("[db-migrate] avatar videos skip:", e.message))
  await seedSocialVideoAvatar(db).catch(e => console.warn("[db-migrate] social video avatar skip:", e.message))
  await dedupPipelineLeads(db).catch(e => console.warn("[db-migrate] dedup pipeline leads skip:", e.message))
  await seedBrickellKeywords(db).catch(e => console.warn("[db-migrate] Brickell keywords skip:", e.message))
  await backfillPartnerTokens(db).catch(e => console.warn("[db-migrate] partner tokens skip:", e.message))
  await backfillWatchTokens(db).catch(e => console.warn("[db-migrate] watch tokens skip:", e.message))
  await convertWhatsAppStepsToSMS(db).catch(e => console.warn("[db-migrate] WhatsApp→SMS convert skip:", e.message))
  await importOldCrmTransactions(db).catch(e => console.warn("[db-migrate] transaction import skip:", e.message))
  await backfillTeamAssignedStage(db).catch(e => console.warn("[db-migrate] team-assigned backfill skip:", e.message))
  await reportParksidePhones(db).catch(e => console.warn("[db-migrate] parkside phones report skip:", e.message))
  await db.$disconnect()
  console.log("[db-migrate] done")
  process.exit(0)
}

main().catch(e => { console.error("[db-migrate] fatal:", e); process.exit(1) })
