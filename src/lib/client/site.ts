"use client"

// ---------------------------------------------------------------------------
// site.ts — shared client access to the admin-editable site content
// (public GET /api/site). One fallback shape, one fetcher, one polling hook
// so every surface (landing, login, displays, headers, footers) renders the
// SAME copy and the SAME logos — and admin edits appear live without a
// reload on the long-running projector screens.
// ---------------------------------------------------------------------------

import { useEffect, useState } from "react"
import { apiGet } from "@/lib/client/api"

export interface SiteBilingual {
  en: string
  ne: string
}

/** Mirrors src/lib/server/site-content.ts SiteContent (client-safe shape). */
export interface SiteContentPublic {
  heroTitle: SiteBilingual
  heroSub: SiteBilingual
  welcomeMessage: SiteBilingual
  adLine: SiteBilingual
  adEnabled: boolean
  adLogoUrl: string
  podiumCount: number
  thankYouLine: SiteBilingual
  headerLogoUrl: string
  footerLogoUrl: string
  footerLine: SiteBilingual
  joinLine: SiteBilingual
}

/** Hard fallback — keep identical to DEFAULT_SITE_CONTENT on the server;
 *  shown while /api/site loads and whenever it cannot be reached. */
export const SITE_CONTENT_FALLBACK: SiteContentPublic = {
  heroTitle: {
    en: "One hall. Every school. A single control centre.",
    ne: "एउटै हल। हरेक विद्यालय। एकै कन्ट्रोल सेन्टर।",
  },
  heroSub: {
    en: "QuizSchool runs the whole inter-school quiz — registration, access codes, live rounds, scores and public displays — from one local server on your network.",
    ne: "QuizSchool ले सम्पूर्ण अन्तर-विद्यालय क्विज — रेजिस्ट्रेसन, पहुँच कोड, प्रत्यक्ष राउन्ड, स्कोर र सार्वजनिक डिस्प्ले — तपाईंको नेटवर्कको एउटै स्थानीय सर्भरबाट चलाउँछ।",
  },
  welcomeMessage: {
    en: "Welcome, curious minds. Tonight, questions become constellations.",
    ne: "स्वागत छ, जिज्ञासु मनहरू। आज, प्रश्नहरू नक्षत्र बन्नेछन्।",
  },
  adLine: {
    en: "Inter-School Quiz Championship — organised on the QuizSchool platform",
    ne: "अन्तर-विद्यालय क्विज च्याम्पियनसिप — QuizSchool प्लेटफर्ममा आयोजित",
  },
  adEnabled: true,
  adLogoUrl: "",
  podiumCount: 4,
  thankYouLine: {
    en: "This event has ended — thank you for being part of it.",
    ne: "कार्यक्रम सम्पन्न भयो — सहभागिताका लागि धन्यवाद।",
  },
  headerLogoUrl: "",
  footerLogoUrl: "",
  footerLine: {
    en: "System imagined & built by Barna",
    ne: "बर्नाद्वारा कल्पना र निर्माण",
  },
  joinLine: {
    en: "Participating school? Join with your event access code",
    ne: "सहभागी विद्यालय? पहुँच कोडले सामेल हुनुहोस्",
  },
}

let inflight: Promise<SiteContentPublic> | null = null

/** One-shot read of the editable site content (dedupes concurrent calls;
 *  falls back to the built-in copy when /api/site cannot be reached). */
export function fetchSiteContent(): Promise<SiteContentPublic> {
  inflight ??= apiGet<{ content: Partial<SiteContentPublic> | null }>("/api/site")
    .then((d) => ({ ...SITE_CONTENT_FALLBACK, ...(d?.content ?? {}) }))
    .catch(() => SITE_CONTENT_FALLBACK)
    .finally(() => { inflight = null })
  return inflight
}

/** Poll the editable site content — long-running projector surfaces pick up
 *  admin edits live (12s cadence, same rhythm as the old useSiteAd). */
export function useSiteContent(intervalMs = 12000): SiteContentPublic | null {
  const [content, setContent] = useState<SiteContentPublic | null>(null)
  useEffect(() => {
    let alive = true
    let timer: ReturnType<typeof setTimeout> | null = null
    const tick = () => {
      fetchSiteContent()
        .then((c) => {
          if (!alive) return
          setContent(c)
          timer = setTimeout(tick, intervalMs)
        })
        .catch(() => { /* fetchSiteContent never rejects; keep the loop */ })
    }
    tick()
    return () => {
      alive = false
      if (timer) clearTimeout(timer)
    }
  }, [intervalMs])
  return content
}

/** Pick the current language out of a bilingual value. */
export function pickBilingual(b: SiteBilingual | undefined, lang: "en" | "ne"): string {
  if (!b) return ""
  return (lang === "ne" && b.ne.trim() ? b.ne : b.en).trim()
}
