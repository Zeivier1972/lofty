import type { Metadata } from "next"

const PAGE_URL = "https://www.catherinegomezrealtor.com/terms"
const TITLE = "Terms of Service | Catherine Gomez Realtor"
const DESCRIPTION =
  "Terms of Service for catherinegomezrealtor.com, Catherine Gomez Realtor's real estate website, AI assistant Sofía, webinars and social media publishing in Miami and South Florida."
const IMAGE = "https://images.unsplash.com/photo-1545324418-cc1a3fa10c00?auto=format&fit=crop&w=1200&q=80"

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  keywords: ["Catherine Gomez Realtor terms of service", "real estate website terms", "Miami realtor", "términos de servicio"],
  alternates: { canonical: PAGE_URL },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: PAGE_URL,
    type: "website",
    siteName: "Catherine Gomez Realtor",
    locale: "en_US",
    images: [{ url: IMAGE, width: 1200, height: 630, alt: "Miami skyline — Catherine Gomez Realtor" }],
  },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION, images: [IMAGE] },
}

const FAQ = [
  {
    q: "Is the information on this website real estate, legal or financial advice?",
    a: "No. Listings, market figures, payment and investment estimates are for general information and are estimates only. Confirm details with a licensed professional before making a decision.",
  },
  {
    q: "Does Sofía, the AI assistant, replace Catherine?",
    a: "No. Sofía answers general questions automatically and can be wrong. You can ask to speak with Catherine at any time.",
  },
  {
    q: "How does Catherine Gomez Realtor use TikTok, Instagram and Facebook?",
    a: "Catherine's own CRM publishes her real estate content to her own social media accounts, which she has authorized. It does not post to anyone else's account.",
  },
  {
    q: "How do I stop receiving messages?",
    a: "Reply STOP to any text or WhatsApp message, use the unsubscribe link in any email, or write to info@catherineGomezrealtor.com.",
  },
]

const jsonLd = [
  {
    "@context": "https://schema.org",
    "@type": "WebPage",
    name: TITLE,
    url: PAGE_URL,
    description: DESCRIPTION,
    inLanguage: "en",
    publisher: { "@type": "RealEstateAgent", name: "Catherine Gomez Realtor", url: "https://www.catherinegomezrealtor.com", areaServed: "South Florida" },
  },
  {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: FAQ.map(f => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
  },
]

export default function TermsPage() {
  return (
    <main className="max-w-3xl mx-auto px-6 py-16">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <h1 className="text-3xl font-bold mb-6">Terms of Service</h1>
      <p className="text-sm text-gray-500 mb-8">Last updated: December 2026</p>

      <section className="space-y-6 text-gray-700 leading-relaxed">
        <div>
          <h2 className="text-xl font-semibold mb-2">1. About these terms</h2>
          <p>
            These terms apply to catherinegomezrealtor.com and the services Catherine Gomez Realtor offers through it:
            property search, guides, webinars, the AI assistant Sofía, and messages by email, text, WhatsApp and social
            media. By using the website or these services you agree to these terms. If you do not agree, please do not
            use them.
          </p>
        </div>

        <div>
          <h2 className="text-xl font-semibold mb-2">2. Information only — not professional advice</h2>
          <p>
            Listings, prices, market data, payment calculations, rental and investment figures are provided for general
            information. Numbers labeled as estimates are estimates, and listing data can change or contain errors.
            Nothing on this website is legal, tax, lending or financial advice. Verify important details with the
            appropriate licensed professional before you buy, sell, rent or invest.
          </p>
        </div>

        <div>
          <h2 className="text-xl font-semibold mb-2">3. Sofía, our AI assistant</h2>
          <p>
            Sofía is an automated assistant. She answers general questions and can make mistakes. Her replies do not
            create an agency relationship or a contract. You can ask to speak with Catherine at any time and a person
            will take over.
          </p>
        </div>

        <div>
          <h2 className="text-xl font-semibold mb-2">4. Webinars and recordings</h2>
          <p>
            Some webinars are pre-recorded presentations shown at a scheduled time, with live chat. Registration
            details you provide are used as described in our{" "}
            <a href="/privacy" className="text-blue-600 underline">Privacy Policy</a>.
          </p>
        </div>

        <div>
          <h2 className="text-xl font-semibold mb-2">5. Messages and consent</h2>
          <p>
            We contact you by text, WhatsApp, phone or AI-assisted calls only with your consent. Reply STOP to any text
            or WhatsApp message, or use the unsubscribe link in any email, to stop. Message and data rates may apply.
          </p>
        </div>

        <div>
          <h2 className="text-xl font-semibold mb-2">6. Social media publishing</h2>
          <p>
            Catherine Gomez Realtor uses its own customer relationship management (CRM) software to publish its real
            estate content to its own Facebook, Instagram, TikTok, LinkedIn and YouTube accounts, after the account
            owner authorizes the connection. The software posts only to accounts that Catherine Gomez Realtor owns and
            has authorized, follows each platform&apos;s terms, and the connection can be removed at any time from the
            CRM or from the platform&apos;s settings.
          </p>
        </div>

        <div>
          <h2 className="text-xl font-semibold mb-2">7. Fair housing</h2>
          <p>
            Catherine Gomez Realtor follows the federal Fair Housing Act and Florida fair housing laws and does not
            discriminate on the basis of race, color, religion, sex, disability, familial status, national origin or
            any other protected class.
          </p>
        </div>

        <div>
          <h2 className="text-xl font-semibold mb-2">8. Acceptable use</h2>
          <p>
            Do not misuse the website: no scraping of listings, automated sign-ups, false information, or attempts to
            interfere with the service or other users.
          </p>
        </div>

        <div>
          <h2 className="text-xl font-semibold mb-2">9. Content and trademarks</h2>
          <p>
            Text, guides, videos and images on this website belong to Catherine Gomez Realtor or are used with
            permission. Listing information is provided by third parties and remains theirs.
          </p>
        </div>

        <div>
          <h2 className="text-xl font-semibold mb-2">10. Limitation of liability</h2>
          <p>
            The website and services are provided &quot;as is&quot;. To the extent the law allows, Catherine Gomez Realtor
            is not liable for losses arising from reliance on information on the website, from third-party websites
            or listing data, or from interruptions of the service.
          </p>
        </div>

        <div>
          <h2 className="text-xl font-semibold mb-2">11. Changes and governing law</h2>
          <p>
            We may update these terms; the date above shows the latest version. These terms are governed by the laws
            of the State of Florida.
          </p>
        </div>

        <div>
          <h2 className="text-xl font-semibold mb-2">12. Frequently asked questions</h2>
          <div className="space-y-4">
            {FAQ.map(f => (
              <div key={f.q}>
                <h3 className="font-semibold">{f.q}</h3>
                <p>{f.a}</p>
              </div>
            ))}
          </div>
        </div>

        <div>
          <h2 className="text-xl font-semibold mb-2">13. Contact</h2>
          <p className="font-medium">
            Catherine Gomez Realtor<br />
            Email: <a href="mailto:info@catherineGomezrealtor.com" className="text-blue-600 underline">info@catherineGomezrealtor.com</a><br />
            Miami, Florida
          </p>
        </div>
      </section>
    </main>
  )
}
