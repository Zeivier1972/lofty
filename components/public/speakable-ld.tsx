/**
 * "Speakable" structured data: tells Google Assistant (and other voice answer engines)
 * which parts of a page are good to read aloud — the page title and the FAQ answers.
 *
 * Every public landing page renders its FAQ as <details><summary>question</summary>answer</details>,
 * so the selectors below point at those without extra classes. Add it next to the page's
 * other JSON-LD: <SpeakableLd url={PAGE_URL} name="…" />
 * https://developers.google.com/search/docs/appearance/structured-data/speakable
 */
export const SPEAKABLE_SELECTORS = ["h1", "details > summary", "details > :not(summary)"]

export default function SpeakableLd({ url, name, lang = "es" }: { url: string; name?: string; lang?: string }) {
  const data = {
    "@context": "https://schema.org",
    "@type": "WebPage",
    url,
    ...(name ? { name } : {}),
    inLanguage: lang,
    speakable: { "@type": "SpeakableSpecification", cssSelector: SPEAKABLE_SELECTORS },
  }
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data) }} />
}
