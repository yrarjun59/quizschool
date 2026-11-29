"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import Image from "next/image"
import { LanguageProvider, useLang } from "@/lib/client/hooks"
import { t } from "@/lib/i18n"
import { fetchSiteContent } from "@/lib/client/site"
import { NepalGlobeLogo } from "@/components/nepal-globe-logo"
import { apiGet, apiPost, ApiCallError } from "@/lib/client/api"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog"
import { toast } from "@/hooks/use-toast"
import {
  LayoutDashboard, Wifi, WifiOff, LogOut, TriangleAlert,
} from "lucide-react"

// ---------------------------------------------------------------- brand

/**
 * QuizSchool brand: the animated NepalGlobeLogo mark in the navbar only —
 * front-facing revolving Earth, Nepal map + fluttering flag, neural brain
 * and question-mark neurons sharing one travelling light — with the
 * editorial wordmark. Batch 15: smaller (32px) so the header stays slim.
 * 2026-12-02: the mark is admin-replaceable — a headerLogoUrl in the site
 * content swaps the built-in NepalGlobeLogo for the uploaded brand logo.
 */
export function Brand({ compact = false, size = 32, light = false }: { compact?: boolean; size?: number; light?: boolean }) {
  const { lang } = useLang()
  const [headerLogo, setHeaderLogo] = useState("")
  useEffect(() => {
    let alive = true
    fetchSiteContent().then((c) => { if (alive) setHeaderLogo(c.headerLogoUrl.trim()) })
    return () => { alive = false }
  }, [])
  return (
    <a
      href="/"
      aria-label={lang === "ne" ? "QuizSchool गृहपृष्ठ" : "QuizSchool home"}
      className="group inline-flex select-none items-center gap-2.5"
    >
      <span className="qs-brand-mark relative inline-flex items-center justify-center rounded-full p-[3px]"
        style={{ background: "linear-gradient(135deg, rgba(200,16,46,0.55), rgba(196,150,58,0.75), rgba(62,125,90,0.55))" }}
      >
        <span className="rounded-full bg-ivory p-[2px]">
          {headerLogo ? (
            // admin-configured URL only ever points at in-app media or an
            // explicit https source (validateLogoUrl on the write path)
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={headerLogo}
              alt=""
              width={size}
              height={size}
              className="rounded-full object-contain"
            />
          ) : (
            <NepalGlobeLogo size={size} />
          )}
        </span>
      </span>
      {!compact && (
        <span className="flex flex-col leading-none">
          <span className={`font-editorial text-[1.3rem] font-semibold tracking-tight ${light ? "text-ivory" : "text-ink"}`}>
            Quiz<span className="text-leaf">School</span>
          </span>
          <span className={`mt-0.5 text-[9px] font-bold uppercase tracking-[0.22em] ${light ? "text-ivory/60" : "text-secondary-slate"}`}>
            {lang === "ne" ? "बर्नाद्वारा निर्मित" : "Built by Barna"}
          </span>
        </span>
      )}
    </a>
  )
}

// ---------------------------------------------------------------- connection pill

export function ConnectionPill({ connected }: { connected: boolean }) {
  const { lang } = useLang()
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold qs-transition ${
        connected
          ? "border-leaf/30 bg-soft-green text-leaf"
          : "border-destructive/30 bg-destructive/10 text-destructive"
      }`}
      role="status"
    >
      {connected ? <Wifi aria-hidden /> : <WifiOff aria-hidden />}
      {connected ? t(lang, "online") : t(lang, "offline")}
    </span>
  )
}

// ---------------------------------------------------------------- language toggle

export function LanguageToggle({ compact = false }: { compact?: boolean }) {
  const { lang, setLang } = useLang()
  return (
    <div
      role="group"
      aria-label="Language / भाषा"
      className="inline-flex overflow-hidden rounded-[10px] border border-border bg-ivory text-sm font-semibold"
    >
      <button
        type="button"
        aria-pressed={lang === "en"}
        onClick={() => setLang("en")}
        className={`px-3 py-1.5 qs-transition ${lang === "en" ? "bg-leaf text-ivory" : "text-secondary-slate hover:bg-soft-green"}`}
      >
        EN
      </button>
      <button
        type="button"
        aria-pressed={lang === "ne"}
        onClick={() => setLang("ne")}
        className={`px-3 py-1.5 font-np qs-transition ${lang === "ne" ? "bg-leaf text-ivory" : "text-secondary-slate hover:bg-soft-green"}`}
      >
        नेपाली
      </button>
      {!compact && <span className="sr-only">{lang === "en" ? "Switch to Nepali" : "English मा जानुहोस्"}</span>}
    </div>
  )
}

// ---------------------------------------------------------------- header (65px reference)

/**
 * ConsoleLink (Batch 08): persistent role-aware shortcut so the admin is
 * never trapped on device/display/results views once an event is running —
 * renders on every AppHeader page, hidden for school/judge/public.
 * IMPL-3 (single-admin model): OWNER and STAFF are the same "admin" and
 * both land on /events, the admin's home.
 */
type MeRow = { id: string; platformRole: string }

/** Minimal me fetch (kept local so shell stays dependency-light). */
function useMeSafe() {
  const [me, setMe] = useState<MeRow | null | "loading">("loading")
  useEffect(() => {
    let alive = true
    apiGet<{ user: MeRow | null }>("/api/auth/login")
      .then((d) => { if (alive) setMe(d.user ?? null) })
      .catch(() => { if (alive) setMe(null) })
    return () => { alive = false }
  }, [])
  return me
}

export function ConsoleLink() {
  const { lang } = useLang()
  const me = useMeSafe()
  if (me === "loading" || !me) return null
  // IMPL-3: OWNER and STAFF are the same "admin" → /events; 2026-12-02:
  // platform HOST accounts are event runners → /events too. Everyone else
  // (school / judge / presenter / public) gets no console shortcut.
  if (me.platformRole !== "OWNER" && me.platformRole !== "STAFF" && me.platformRole !== "HOST") return null
  return (
    <a
      href="/events"
      className="qs-console-link flex items-center gap-1.5 rounded-full border border-leaf/40 bg-soft-green px-3 py-1.5 text-xs font-bold text-leaf qs-transition hover:bg-leaf hover:text-ivory"
    >
      <LayoutDashboard size={12} aria-hidden /> {lang === "ne" ? "कार्यक्रमहरू" : "Events"}
    </a>
  )
}

export function AppHeader({
  children,
  connected = true,
}: {
  children?: React.ReactNode
  connected?: boolean
}) {
  return (
    <header className="sticky top-0 z-20 border-b border-leaf/20 bg-ivory/95 shadow-[0_5px_18px_rgba(20,36,51,0.05)] backdrop-blur-sm">
      <div aria-hidden className="h-[3px] bg-[linear-gradient(90deg,#c8102e_0%,#f4b544_48%,#32734a_100%)]" />
      <div className="mx-auto flex h-auto min-h-[62px] w-full max-w-[1280px] flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2 sm:flex-nowrap sm:gap-4 sm:px-6 sm:py-0 [&>nav]:max-w-full [&>nav]:min-w-0 [&>nav]:flex-wrap [&>nav]:justify-end">
        {children}
      </div>
    </header>
  )
}

// ---------------------------------------------------------------- footer

/** Hard fallback while /api/site loads or cannot be reached. */
const FOOTER_LINE_FALLBACK = {
  en: "System imagined & built by Barna",
  ne: "बर्नाद्वारा कल्पना र निर्माण",
}

/** The admin-editable footer credit — fetched once per mount. */
/** Footer chrome from the editable site content: the credit line AND the
 *  credit logo ("" keeps the built-in Barna book mark). */
function useFooterChrome() {
  const [chrome, setChrome] = useState<{ line: { en: string; ne: string } | null; logoUrl: string }>({
    line: null,
    logoUrl: "",
  })
  useEffect(() => {
    let alive = true
    fetchSiteContent().then((c) => {
      if (alive) setChrome({ line: c.footerLine ?? null, logoUrl: c.footerLogoUrl.trim() })
    })
    return () => { alive = false }
  }, [])
  return chrome
}

/**
 * Shared brand footer: repeats the header's tricolor seam and globe mark,
 * adds a small set of useful routes, and keeps the Barna credit editable.
 * The compact live-quiz version preserves the same visual system while
 * removing navigation to keep the participant screen short.
 */
export function AppFooter({ unobtrusive = false }: { unobtrusive?: boolean }) {
  const { lang } = useLang()
  const { line: footerLine, logoUrl: footerLogo } = useFooterChrome()
  const credit = (lang === "ne" ? footerLine?.ne : footerLine?.en)
    || (lang === "ne" ? FOOTER_LINE_FALLBACK.ne : FOOTER_LINE_FALLBACK.en)

  return (
    <footer className="mt-auto w-full bg-ink pb-[env(safe-area-inset-bottom)] text-ivory" role="contentinfo">
      <div aria-hidden className="h-[3px] bg-[linear-gradient(90deg,#c8102e_0%,#f4b544_48%,#32734a_100%)]" />
      <div className={`mx-auto grid w-full max-w-[1280px] grid-cols-1 items-center gap-3 px-4 sm:flex sm:flex-wrap sm:justify-between sm:gap-x-6 sm:gap-y-3 sm:px-6 ${unobtrusive ? "py-2" : "py-4"}`}>
        <div className="flex min-w-0 items-center gap-3">
          <Brand compact size={unobtrusive ? 23 : 28} light />
          <span aria-hidden className="h-7 w-px bg-ivory/15" />
          <span className="min-w-0">
            <span className={`block font-bold leading-tight ${unobtrusive ? "text-[11px]" : "text-xs"}`}>
              {lang === "ne" ? "क्विजस्कुल" : "QuizSchool"}
            </span>
            <span className="block text-[10px] leading-tight text-ivory/55">
              {lang === "ne" ? "हरेक विद्यालयको साझा मञ्च" : "One stage for every school"}
            </span>
          </span>
        </div>
        {!unobtrusive && (
          <nav aria-label={lang === "ne" ? "फुटर नेभिगेसन" : "Footer navigation"} className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-semibold text-ivory/70 sm:text-[11px]">
            <a className="qs-transition hover:text-gold focus-visible:text-gold" href="/">{lang === "ne" ? "गृहपृष्ठ" : "Home"}</a>
            <a className="qs-transition hover:text-gold focus-visible:text-gold" href="/join">{lang === "ne" ? "सामेल हुनुहोस्" : "Join"}</a>
            <a className="qs-transition hover:text-gold focus-visible:text-gold" href="/demo/classic">{lang === "ne" ? "डेमो" : "Demo"}</a>
          </nav>
        )}
        <p className="flex min-w-0 items-center gap-2 border-t border-ivory/10 pt-2 text-[10.5px] font-semibold leading-5 text-ivory/60 sm:border-t-0 sm:pt-0">
          {footerLogo ? (
            // admin-configured URL only ever points at in-app media or an
            // explicit https source (validateLogoUrl on the write path)
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={footerLogo}
              alt="Footer mark"
              width={26}
              height={14}
              className="shrink-0 max-w-[96px] rounded-[3px] object-contain"
            />
          ) : (
            <Image
              src="/brand/barna-book.png"
              alt="Barna mark"
              width={24}
              height={12}
              className="shrink-0 rounded-[3px] object-contain"
              unoptimized
            />
          )}
          <span>{credit}</span>
        </p>
      </div>
    </footer>
  )
}

// ---------------------------------------------------------------- page shell

export function PageShell({
  children,
  watermark = false,
  connected = true,
  hideFooter = false,
}: {
  children: React.ReactNode
  watermark?: boolean
  connected?: boolean
  hideFooter?: boolean
}) {
  // LanguageProvider now lives in the root layout; pages consume useLang() directly.
  return (
    <div className={`flex min-h-screen flex-col bg-paper ${watermark ? "qs-watermark" : ""}`}>
      {children}
      {!hideFooter && <AppFooter />}
    </div>
  )
}

// ---------------------------------------------------------------- sign out

/**
 * SignOutButton (Batch 16): the shared header sign-out with a typed
 * confirmation — "i take the risk" — plus the event lock-in. While an event
 * the user manages is running or paused, the button is disabled outright
 * ("after event start host/admin can't sign out"): the console keeps the
 * event alive. On a successful sign-out every action the user took stays in
 * the append-only audit trail — nothing is lost.
 */
const SIGN_OUT_PHRASE = "i take the risk"

export function SignOutButton({ eventRunning = false }: { eventRunning?: boolean }) {
  const { lang } = useLang()
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [phrase, setPhrase] = useState("")
  const [busy, setBusy] = useState(false)
  const [blocked, setBlocked] = useState<string | null>(null)

  const confirmed = phrase.trim().toLowerCase() === SIGN_OUT_PHRASE

  async function signOut() {
    setBusy(true)
    try {
      await apiPost("/api/auth/logout", { command: "auth.logout" })
      router.replace("/")
    } catch (e) {
      // server-side lock (EVENT_RUNNING) or network issue — surface it
      const msg = e instanceof ApiCallError ? e.message : (lang === "ne" ? "केही गडबड भयो।" : "Something went wrong.")
      setBlocked(msg)
      setOpen(false)
      toast({ variant: "destructive", description: msg })
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <Button
        variant="outline" size="sm" className="rounded-[10px]"
        disabled={eventRunning}
        title={eventRunning
          ? (lang === "ne"
              ? "कार्यक्रम चलिरहँदा साइन-आउट बन्द छ — पहिले कार्यक्रम समाप्त गर्नुहोस्।"
              : "Sign-out is locked while an event is running — finish the event first.")
          : (lang === "ne" ? "साइन-आउट (पुष्टि आवश्यक)" : "Sign out (confirmation required)")}
        onClick={() => { setPhrase(""); setBlocked(null); setOpen(true) }}
      >
        <LogOut aria-hidden /> {t(lang, "logout")}
        {eventRunning && <TriangleAlert size={12} className="ml-1 text-[#8a6a1f]" aria-hidden />}
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="rounded-[18px] sm:max-w-[440px]">
          <DialogHeader>
            <DialogTitle className="font-editorial">
              {lang === "ne" ? "के तपाईं साँच्चै साइन-आउट गर्न चाहनुहुन्छ?" : "Do you really want to sign out?"}
            </DialogTitle>
            <DialogDescription>
              {lang === "ne"
                ? "जारी राख्न तल ठीक यही लेख्नुहोस्: i take the risk"
                : "Type exactly this to continue: i take the risk"}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Input
              value={phrase}
              onChange={(e) => setPhrase(e.target.value)}
              placeholder="i take the risk"
              className="rounded-[10px] bg-ivory"
              aria-label="Type the confirmation phrase"
              onKeyDown={(e) => { if (e.key === "Enter" && confirmed && !busy) void signOut() }}
            />
            <p className="text-[11px] leading-4 text-secondary-slate">
              {lang === "ne"
                ? "साइन-आउटपछि पनि तपाईंले गरेका हरेक कार्य अडिट-त्रुटिहीन रूपमा सुरक्षित रहन्छन् — केही गुम्दैन।"
                : "Even after signing out, every action you took stays saved in the audit trail — nothing is lost."}
            </p>
          </div>
          <DialogFooter className="flex-wrap gap-2">
            <Button variant="outline" className="rounded-[10px]" onClick={() => setOpen(false)}>
              {lang === "ne" ? "रद्द" : "Cancel"}
            </Button>
            <Button
              variant="destructive" className="rounded-[10px]"
              disabled={!confirmed || busy}
              onClick={() => void signOut()}
            >
              <LogOut aria-hidden /> {busy ? "…" : (lang === "ne" ? "साइन-आउट गर्नुहोस्" : "Sign out")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {blocked && (
        <p className="sr-only" role="alert">{blocked}</p>
      )}
    </>
  )
}
