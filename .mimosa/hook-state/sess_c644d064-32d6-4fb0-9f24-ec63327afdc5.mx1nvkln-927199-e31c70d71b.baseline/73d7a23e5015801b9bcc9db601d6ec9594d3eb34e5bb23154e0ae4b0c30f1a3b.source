"use client"

import { useEffect, useState } from "react"
import { AppFooter, LanguageToggle } from "@/components/shell"
import { NepalGlobeLogo } from "@/components/nepal-globe-logo"
import { CuriousBrainHero } from "@/components/curious-brain-hero"
import { useLang } from "@/lib/client/hooks"
import { KeyRound, ArrowRight, GraduationCap, LogIn } from "lucide-react"

interface Bilingual {
  en: string
  ne: string
}

interface SiteContent {
  heroTitle: Bilingual
  joinLine: Bilingual
}

// /api/auth/door — who is at the door? `hostActive` = a management session
// (owner/staff) is live somewhere on the LAN; `me` = the CALLER's own role
// when they carry a session. Drives the conditional CTAs (Batch 16):
//   - signed-in admin → "Enter" (straight to their console), no join CTA
//   - host session live + anonymous visitor → the admin sign-in pointer
//     HIDES (a host is already at the console; a second admin still
//     reaches /login by typing the URL directly)
interface DoorState {
  hostActive: boolean
  me: { platformRole: string } | null
}

// Hard fallback, identical to the defaults in src/lib/server/site-content.ts —
// shown while /api/site loads and whenever it cannot be reached.
const DEFAULT_CONTENT: SiteContent = {
  heroTitle: {
    en: "One hall. Every school. A single control centre.",
    ne: "एउटै हल। हरेक विद्यालय। एकै कन्ट्रोल सेन्टर।",
  },
  joinLine: {
    en: "Participating school? Join with your event access code",
    ne: "सहभागी विद्यालय? पहुँच कोडले सामेल हुनुहोस्",
  },
}

// -----------------------------------------------------------------------
// Public landing: the identity mark + the curious-brain animation + ONE
// hero line + ONE compact participant CTA. Sized so the WHOLE page fits
// a laptop viewport without scrolling — mark, animation and CTA are all
// deliberately smaller and centered.
// -----------------------------------------------------------------------
export default function LandingPage() {
  const { lang } = useLang()
  const [content, setContent] = useState<SiteContent>(DEFAULT_CONTENT)
  const [door, setDoor] = useState<DoorState | null>(null)

  useEffect(() => {
    let alive = true
    fetch("/api/site")
      .then((r) => r.json())
      .then((d: { content?: Partial<SiteContent> }) => {
        if (alive && d?.content) setContent({ ...DEFAULT_CONTENT, ...d.content })
      })
      .catch(() => {})
    fetch("/api/auth/door", { cache: "no-store" })
      .then((r) => r.json())
      .then((d: DoorState) => {
        if (alive) setDoor(d)
      })
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [])

  const pick = (b: Bilingual) => (lang === "ne" && b.ne ? b.ne : b.en)

  // signed-in visitor → route them straight into their own console.
  // IMPL-3 (single-admin model): OWNER and STAFF are the same "admin" —
  // both continue to /events, the admin's home.
  const enterTarget = door?.me?.platformRole === "OWNER" || door?.me?.platformRole === "STAFF"
    ? "/events"
    : door?.me?.platformRole === "PRESENTER"
      ? "/display"
      : door?.me
        ? "/lobby"
        : null
  // the admin sign-in pointer hides while a host session is live (Q1)
  const showStaffSignIn = !door?.me && !door?.hostActive

  return (
    <div className="relative flex min-h-screen flex-col bg-paper">
      {/* discreet language toggle, top-right — no header chrome */}
      <div className="absolute right-3 top-3 z-10 sm:right-5 sm:top-4">
        <LanguageToggle />
      </div>

      <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col items-center justify-center px-4 pb-6 pt-6 sm:px-6">
        {/* brand mark — the whole identity lives inside this one badge:
            rolling globe, bigger Nepal map, neural brain + question-mark
            neurons (same travelling light on both sides), flag fluttering
            on top of the globe (nothing outside). Kept small so the whole
            page fits a laptop viewport without scrolling. */}
        <div
          className="qs-brand-mark inline-flex items-center justify-center rounded-full p-[3px]"
          style={{ background: "linear-gradient(135deg, rgba(200,16,46,0.5), rgba(196,150,58,0.7), rgba(62,125,90,0.5))" }}
        >
          <span className="rounded-full bg-ivory p-[3px]">
            <NepalGlobeLogo size={68} />
          </span>
        </div>
        <h1 className="font-editorial mt-2 text-[1.65rem] font-semibold tracking-tight text-ink">
          Quiz<span className="text-leaf">School</span>
        </h1>
        <p className="mt-0.5 text-[9px] font-bold uppercase tracking-[0.26em] text-secondary-slate">
          {lang === "ne" ? "बर्नाद्वारा निर्मित" : "Built by Barna"}
        </p>

        {/* the centerpiece: a curious mind where questions become worlds */}
        <div className="mt-1 flex w-full justify-center">
          <CuriousBrainHero lang={lang} />
        </div>

        {/* site-content hero — ONE short line */}
        <h2 className="font-editorial mt-1.5 max-w-xl text-balance text-center text-lg font-semibold leading-snug tracking-tight text-ink sm:text-xl">
          {pick(content.heroTitle)}
        </h2>

        {/* primary CTA — depends on who is at the door:
            a signed-in user gets "Enter" (their own console); an anonymous
            visitor sees the participant access-code entry; a signed-in
            ADMIN never needs the join CTA */}
        {enterTarget ? (
          <a
            href={enterTarget}
            className="qs-transition group mt-4 flex w-full max-w-sm items-center gap-3 rounded-[14px] border border-leaf/40 bg-soft-green px-4 py-2.5 hover:bg-leaf hover:text-ivory"
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-leaf/15 text-leaf group-hover:bg-ivory/20 group-hover:text-ivory">
              <LogIn size={15} aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-1 text-[9px] font-bold uppercase tracking-[0.14em] text-leaf group-hover:text-ivory/90">
                <GraduationCap size={10} aria-hidden />
                {lang === "ne" ? "फेरि प्रवेश" : "Continue"}
              </span>
              <span className="mt-px block text-[12.5px] font-bold leading-snug text-ink group-hover:text-ivory">
                {door?.me?.platformRole === "OWNER" || door?.me?.platformRole === "STAFF"
                  ? (lang === "ne" ? "कार्यक्रमहरूमा जानुहोस्" : "Go to events")
                  : door?.me?.platformRole === "PRESENTER"
                    ? (lang === "ne" ? "प्रस्तुति स्क्रिनमा जानुहोस्" : "Go to the display screen")
                    : (lang === "ne" ? "लबीमा फर्कनुहोस्" : "Back to the lobby")}
              </span>
            </span>
            <ArrowRight className="shrink-0 text-leaf group-hover:text-ivory" size={15} aria-hidden />
          </a>
        ) : (
          <a
            href="/join"
            className="qs-transition group mt-4 flex w-full max-w-sm items-center gap-3 rounded-[14px] border border-leaf/40 bg-soft-green px-4 py-2.5 hover:bg-leaf hover:text-ivory"
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-leaf/15 text-leaf group-hover:bg-ivory/20 group-hover:text-ivory">
              <KeyRound size={15} aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-1 text-[9px] font-bold uppercase tracking-[0.14em] text-leaf group-hover:text-ivory/90">
                <GraduationCap size={10} aria-hidden />
                {lang === "ne" ? "सहभागी प्रवेश" : "Participant entry"}
              </span>
              <span className="mt-px block text-[12.5px] font-bold leading-snug text-ink group-hover:text-ivory">
                {pick(content.joinLine)}
              </span>
            </span>
            <ArrowRight className="shrink-0 text-leaf group-hover:text-ivory" size={15} aria-hidden />
          </a>
        )}

        {/* the only pointer to the admin sign-in page — hidden while a host
            session is live anywhere (a second admin can still reach /login
            by typing the URL directly) */}
        {showStaffSignIn && (
          <a
            href="/login"
            className="qs-transition mt-3.5 inline-flex items-center gap-1.5 text-[11px] font-semibold text-secondary-slate hover:text-ink"
          >
            {lang === "ne" ? "एडमिन साइन इन" : "Admin sign in"}
          </a>
        )}
      </main>

      <AppFooter />
    </div>
  )
}
