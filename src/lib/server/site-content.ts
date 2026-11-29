import "server-only"
import { db } from "@/lib/db"
import { DomainError } from "@/lib/server/competition"
import { audit } from "@/lib/server/auth"

// -----------------------------------------------------------------------
// Site content (Batch 09): admin-editable copy for the public landing page
// and shared chrome. Stored in SiteSetting as JSON values so each key can
// carry bilingual copy {en, ne}. Defaults ship in code; DB rows override.
// -----------------------------------------------------------------------

export type Bilingual = { en: string; ne: string }

export interface SiteContent {
  heroTitle: Bilingual
  heroSub: Bilingual
  /** welcome copy on the projector welcome screen (pre-start) */
  welcomeMessage: Bilingual
  /** advertisement / announcement line — landing strip, projector welcome
   *  screen and the event-ended screens (thank-you / winners ceremony) */
  adLine: Bilingual
  adEnabled: boolean
  /** advertiser LOGO shown beside adLine on the event-ended screens
   *  (public display thank-you / winners ceremony). A path ("/api/media/…")
   *  or an absolute https URL; "" = no logo. (2026-12-02 ended-screen work) */
  adLogoUrl: string
  /** Number of top-ranked schools featured in the projector ceremony. */
  podiumCount: number
  /** thank-you copy on the ending screens (thank-you board + the quiet
   *  line under the winners podium) */
  thankYouLine: Bilingual
  /** header brand logo; "" = the built-in NepalGlobeLogo mark */
  headerLogoUrl: string
  /** footer credit logo; "" = the built-in Barna book mark */
  footerLogoUrl: string
  footerLine: Bilingual
  /** join CTA copy on the landing page */
  joinLine: Bilingual
}

export const DEFAULT_SITE_CONTENT: SiteContent = {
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

const KEY_MAP: Record<keyof SiteContent, string> = {
  heroTitle: "hero.title",
  heroSub: "hero.sub",
  welcomeMessage: "welcome.message",
  adLine: "ad.line",
  adEnabled: "ad.enabled",
  adLogoUrl: "ad.logo",
  podiumCount: "results.podiumCount",
  thankYouLine: "thanks.line",
  headerLogoUrl: "header.logo",
  footerLogoUrl: "footer.logo",
  footerLine: "footer.line",
  joinLine: "join.line",
}

/** Public read: defaults overlaid with DB overrides. No auth needed. */
export async function readSiteContent(): Promise<SiteContent> {
  const rows = await db.siteSetting.findMany()
  const byKey = new Map(rows.map((r) => [r.key, r.value]))
  const out: Record<string, unknown> = { ...DEFAULT_SITE_CONTENT }
  for (const [field, key] of Object.entries(KEY_MAP)) {
    const raw = byKey.get(key)
    if (raw == null) continue
    try {
      out[field] = JSON.parse(raw)
    } catch {
      // ignore malformed rows — defaults win
    }
  }
  return out as unknown as SiteContent
}

const BILINGUAL_KEYS = new Set([
  "heroTitle",
  "heroSub",
  "welcomeMessage",
  "adLine",
  "thankYouLine",
  "footerLine",
  "joinLine",
])

function validateBilingual(v: unknown, field: string): Bilingual {
  if (typeof v !== "object" || v === null) throw new DomainError("VALIDATION", `${field} must be {en, ne}.`, 400)
  const o = v as Record<string, unknown>
  const en = String(o.en ?? "").trim()
  const ne = String(o.ne ?? "").trim()
  if (en.length < 2 && ne.length < 2) {
    throw new DomainError("VALIDATION", `${field}: provide at least the English or Nepali copy.`, 400)
  }
  if (en.length > 300 || ne.length > 300) {
    throw new DomainError("VALIDATION", `${field}: keep each language under 300 characters.`, 400)
  }
  return { en, ne }
}

/** Logo URL validation (advertiser, header brand, footer credit). "" clears
 *  the logo; otherwise the value must be a LOCAL path ("/api/media/…" or any
 *  app-relative path) or an absolute http(s) URL, kept under 500 chars.
 *  Pure — exported for the unit suite. */
export function validateLogoUrl(value: unknown, field = "logo"): string {
  const v = typeof value === "string" ? value.trim() : ""
  if (v === "") return ""
  if (v.length > 500) {
    throw new DomainError("VALIDATION", `${field}: keep the URL under 500 characters.`, 400)
  }
  if (!v.startsWith("/") && !/^https?:\/\//i.test(v)) {
    throw new DomainError(
      "VALIDATION",
      `${field} must be an app-relative path (starting with /) or an http(s) URL.`,
      400
    )
  }
  return v
}

/** Back-compat alias — the advertiser logo validator (ended screens). */
export const validateAdLogoUrl = (value: unknown): string => validateLogoUrl(value, "adLogoUrl")

/** Every editable logo field shares the same URL rules. */
const LOGO_KEYS = new Set(["adLogoUrl", "headerLogoUrl", "footerLogoUrl"])

/** Owner/host write: upsert each provided field, audit the change. */
export async function writeSiteContent(
  actorUserId: string,
  patch: Partial<Record<keyof SiteContent, unknown>>
): Promise<SiteContent> {
  for (const [field, value] of Object.entries(patch)) {
    if (value === undefined) continue
    const key = KEY_MAP[field as keyof SiteContent]
    if (!key) throw new DomainError("VALIDATION", `Unknown content field: ${field}`, 400)
    let encoded: string
    if (BILINGUAL_KEYS.has(field)) {
      encoded = JSON.stringify(validateBilingual(value, field))
    } else if (field === "adEnabled") {
      encoded = JSON.stringify(value === true)
    } else if (field === "podiumCount") {
      const count = Number(value)
      if (!Number.isInteger(count) || count < 1 || count > 10) {
        throw new DomainError("VALIDATION", "podiumCount must be an integer from 1 to 10.", 400)
      }
      encoded = JSON.stringify(count)
    } else if (LOGO_KEYS.has(field)) {
      encoded = JSON.stringify(validateLogoUrl(value, field))
    } else {
      throw new DomainError("VALIDATION", `Unknown content field: ${field}`, 400)
    }
    await db.siteSetting.upsert({
      where: { key },
      create: { key, value: encoded, updatedBy: actorUserId },
      update: { value: encoded, updatedBy: actorUserId },
    })
  }
  await audit({
    actorUserId,
    action: "site.content.update",
    entity: "SiteSetting:*",
    detail: { fields: Object.keys(patch) },
  })
  return readSiteContent()
}
