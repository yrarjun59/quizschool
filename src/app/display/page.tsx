"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import Image from "next/image"
import { Brand } from "@/components/shell"
import { apiGet } from "@/lib/client/api"
import { useLang, usePolling } from "@/lib/client/hooks"
import { pickBilingual, useSiteContent, type SiteContentPublic } from "@/lib/client/site"
import { assignSchoolBadges } from "@/lib/school-code"
import type { CompetitionDetail } from "@/lib/types"
import { Button } from "@/components/ui/button"
import { playResultBurst, useSoundReady } from "@/lib/client/sound-cues"
import {
  Maximize, Minimize, Trophy, Hourglass, MonitorPlay, Volume2, Pause, Zap,
  FileText, Image as ImageIcon, Headphones, Clapperboard, Layers,
  GraduationCap, CheckCircle2, Loader2, School, Crown, Ticket, HeartHandshake, VolumeX,
} from "lucide-react"

interface CompSnapshot {
  runId: string
  revision: number
  serverNow: string
  public?: boolean
  competition: CompetitionDetail
  viewer: { roles: string[]; isStaffView: boolean }
}

/** Public code sheet from GET /api/competitions/[id]/codes?public=1 —
 *  issued SCHOOL codes only (code + school name) + count totals. */
interface PublicCodesSheet {
  codes: { id: string; code: string; schoolName: string | null }[]
  totals: { total: number; redeemed: number; available: number }
}

/**
 * Audience public display — separate fullscreen 16:9 projector surface.
 * Works WITHOUT a login: the event resolves from ?event=, else the newest
 * joinable event, else the newest released event. Shows welcome board,
 * current question, timer, active school, aggregate progress; NEVER mirrors
 * host private answers or notes.
 */
export default function PublicDisplay() {
  const { lang } = useLang()
  const [fullscreen, setFullscreen] = useState(false)
  const [soundEnabled, setSoundEnabled] = useState(true)
  const soundReady = useSoundReady()
  // the admin-editable welcome / thank-you / advertisement copy + logos —
  // polled so projector edits appear live
  const site = useSiteContent()

  // projector links may pin a specific event: /display?event=<code or id>
  const [linkedEventId] = useState<string | null>(() => {
    if (typeof window === "undefined") return null
    return new URL(window.location.href).searchParams.get("event")
  })
  const [eventId, setEventId] = useState<string | null>(linkedEventId)

  // public event lists (no session needed) — 15s cadence
  const joinPoll = usePolling(
    useCallback(() => apiGet<{ events: { id: string }[] }>("/api/join"), []),
    { intervalMs: 15000 }
  )
  const releasedPoll = usePolling(
    useCallback(() => apiGet<{ events: { id: string }[] }>("/api/public/results"), []),
    { intervalMs: 15000 }
  )

  // resolve: ?event= → newest joinable → newest released.
  // Derived during render; the microtask schedules the state update without
  // a synchronous effect setState (setEventId only fires while unset).
  const resolvedEventId = linkedEventId
    ?? joinPoll.data?.events[0]?.id
    ?? releasedPoll.data?.events[0]?.id
    ?? null
  if (!eventId && resolvedEventId) {
    queueMicrotask(() => setEventId(resolvedEventId))
  }

  // snapshot works unauthenticated (public view) — 1s for live play
  const snapPoll = usePolling(
    useCallback(
      () => (eventId ? apiGet<CompSnapshot>(`/api/competitions/${eventId}`) : Promise.resolve(null)),
      [eventId]
    ),
    { intervalMs: 1000, paused: !eventId }
  )

  const snap = snapPoll.data
  const comp = snap?.competition
  // pre-start (draft/prepared/lobby) is when the billboard shows access codes
  const preStart = !!comp && ["draft", "prepared", "lobby"].includes(comp.lifecycle)
  const codesPoll = usePolling(
    useCallback(
      () => (eventId
        ? apiGet<PublicCodesSheet>(`/api/competitions/${eventId}/codes?public=1`).catch(() => null)
        : Promise.resolve(null)),
      [eventId]
    ),
    { intervalMs: 2000, paused: !eventId || !preStart }
  )
  // pre-start sub-phase: welcome (ads) → codes (join) → ready (all in).
  // Derived from the public code totals: issued codes on the board = the
  // join phase; all redeemed = ready; no codes at all = plain welcome.
  let preBoard: "welcome" | "codes" | "ready" = "welcome"
  if (preStart) {
    const t = codesPoll.data?.totals
    if (t && (t.available > 0 || t.redeemed > 0)) {
      preBoard = t.available > 0 ? "codes" : "ready"
    }
  }

  async function toggleFullscreen() {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen()
        setFullscreen(true)
      } else {
        await document.exitFullscreen()
        setFullscreen(false)
      }
    } catch {
      /* projector machines may block fullscreen; ignore */
    }
  }

  return (
    <div className="flex min-h-screen flex-col bg-ink text-ivory">
      {/* slim dark header — public, only the fullscreen toggle is clickable */}
      <header className="sticky top-0 z-20 border-b border-ivory/10 bg-ink/90 backdrop-blur-sm">
        <div className="mx-auto flex h-auto min-h-[60px] w-full max-w-[1600px] flex-wrap items-center gap-3 px-4 py-2 sm:flex-nowrap sm:gap-4 sm:px-6 sm:py-0">
          <Brand light />
          <span className="hidden rounded-full border border-ivory/20 bg-ivory/10 px-3 py-1 text-xs font-bold uppercase tracking-wide text-ivory/80 sm:inline">
            {lang === "ne" ? "सार्वजनिक प्रदर्शन" : "Public display"}
          </span>
          <nav className="ml-auto flex items-center gap-2">
            <Button variant="outline" size="sm" className="rounded-[10px] border-ivory/25 bg-transparent text-ivory hover:bg-ivory/10" onClick={() => setSoundEnabled(!soundEnabled)} aria-label={soundEnabled ? "Mute celebration sounds" : "Enable celebration sounds"} title={soundEnabled ? "Mute celebration sounds" : "Enable celebration sounds"}>
              {soundEnabled ? <Volume2 size={17} aria-hidden /> : <VolumeX size={17} aria-hidden />}
            </Button>
            <Button
              variant="outline" size="sm"
              className="rounded-[10px] border-ivory/25 bg-transparent text-ivory hover:bg-ivory/10"
              onClick={toggleFullscreen}
              aria-label="Toggle fullscreen"
            >
              {fullscreen ? <Minimize aria-hidden /> : <Maximize aria-hidden />}
            </Button>
          </nav>
        </div>
      </header>

      <main className={`relative mx-auto flex w-full max-w-[1600px] flex-1 flex-col px-4 sm:px-6 ${comp?.lifecycle === "released" ? "py-5" : "py-6 sm:py-8"}`}>
        {!eventId || !snap || !comp ? (
          <DarkLoading lang={lang} />
        ) : (
          <>
            {/* event title band + elapsed timer — compacts for the released
                celebration so the full podium fits smaller projectors */}
            <div className={`relative border-b border-ivory/15 text-center ${comp.lifecycle === "released" ? "pb-3" : "pb-6"}`}>
              <p className="text-sm font-bold uppercase tracking-[0.25em] text-gold">{comp.code}</p>
          <h1 className={`font-editorial mt-2 font-semibold leading-tight qs-wrap-anywhere ${
                comp.lifecycle === "released" ? "text-2xl lg:text-3xl" : "mt-3 text-3xl sm:text-4xl lg:text-6xl"
              }`}>
                {lang === "ne" && comp.nameNp ? comp.nameNp : comp.name}
              </h1>
              <ElapsedTimer
                startedAt={comp.startedAt}
                finishedAt={comp.finishedAt}
                serverNow={snap.serverNow}
                lang={lang}
              />
            </div>

            {/* START COUNTDOWN: the moment the host starts the event, a big
                5-4-3-2-1 runs on the projector, then the quiz status takes
                over — the display stays synced with the host's actions */}
            <StartCountdown
              lifecycle={comp.lifecycle}
              startedAt={comp.startedAt}
              serverNow={snap.serverNow}
              lang={lang}
            />

            {/* floating schools: names drift in the air around the stage
                edges — never over the center advertisement. During the
                RELEASED celebration the pills fold away (the podium carries
                the school identities) and only the counter chip remains. */}
            <FloatingSchools comp={comp} lang={lang} released={comp.lifecycle === "released" || (preStart && preBoard === "ready")} />

            {/* center stage — full width, the school names float AROUND it.
                Audience flow: welcome/ads → access codes (join) → ready →
                live quiz → results pending → released standings → archived
                thank-you. */}
            <div className={`relative flex flex-1 flex-col ${comp.lifecycle === "released" ? "mt-4" : "mt-6"}`}>
              {preStart && preBoard === "codes" ? (
                <CodesBoard codes={codesPoll.data?.codes ?? []} totals={codesPoll.data!.totals} lang={lang} />
              ) : preStart && preBoard === "ready" ? (
                <ReadyBoard comp={comp} lang={lang} />
              ) : comp.lifecycle === "running" || comp.lifecycle === "paused" ? (
                <LiveBoard comp={comp} lang={lang} paused={comp.lifecycle === "paused"} />
              ) : comp.lifecycle === "released" ? (
                <ReleasedBoard comp={comp} lang={lang} site={site} soundEnabled={soundEnabled && soundReady} />
              ) : comp.lifecycle === "finished" || comp.lifecycle === "finalized" ? (
                /* 2026-12-02: the rounds are over, but the results are not
                    public yet. This board keeps the room informed while the
                    host reviews and releases the standings — no premature
                    "thank you" and no dead "View results" link. */
                <ResultsPendingBoard lang={lang} site={site} />
              ) : comp.lifecycle === "archived" ? (
                <ThankYouBoard comp={comp} lang={lang} site={site} />
              ) : preStart ? (
                <WelcomeBoard comp={comp} lang={lang} site={site} />
              ) : (
                <IntermissionBoard comp={comp} lang={lang} />
              )}
            </div>
          </>
        )}
      </main>

      {/* modern slim footer (dark variant): glass pill on a gold hairline.
          The credit line AND the credit logo are admin-editable (site
          content); the built-in values are the fallback. */}
      <footer className="mt-auto w-full" role="contentinfo">
        <div
          aria-hidden
          className="h-px w-full"
          style={{ background: "linear-gradient(90deg, transparent, rgba(244,181,68,0.6), transparent)" }}
        />
        <div className="mx-auto flex w-full max-w-[1600px] items-center justify-center px-4 py-2">
          <p className="flex items-center gap-2.5 rounded-full border border-gold/40 bg-gold/10 px-4 py-1 backdrop-blur-sm">
            {site?.footerLogoUrl?.trim() ? (
              // admin-configured URL only ever points at in-app media or an
              // explicit https source (validateLogoUrl on the write path)
              <img
                src={site.footerLogoUrl.trim()}
                alt="Footer mark"
                width={28}
                height={15}
                className="h-auto shrink-0 max-w-[120px] rounded-[3px] object-contain"
              />
            ) : (
              <img
                src="/brand/barna-book.png"
                alt="Barna mark"
                width={28}
                height={13}
                className="h-auto shrink-0 rounded-[3px] object-contain"
              />
            )}
            <span className="text-center text-[10.5px] font-bold tracking-[0.05em] text-ivory/85">
              {site ? pickBilingual(site.footerLine, lang) || "System imagined & built by Barna" : "System imagined & built by Barna"}
            </span>
          </p>
        </div>
      </footer>
    </div>
  )
}

function DarkLoading({ lang }: { lang: "en" | "ne" }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 text-ivory/70" role="status">
      <Loader2 className="animate-spin" size={28} aria-hidden />
      <p className="text-sm">{lang === "ne" ? "कार्यक्रम खोज्दै …" : "Looking for the event …"}</p>
    </div>
  )
}

/** Elapsed timer: +HH:MM:SS counting up from startedAt (capped at
 *  finishedAt), clock-skew corrected by serverNow. Hidden before start. */
function ElapsedTimer({
  startedAt, finishedAt, serverNow, lang,
}: {
  startedAt: string | null
  finishedAt: string | null
  serverNow: string
  lang: "en" | "ne"
}) {
  const [elapsedMs, setElapsedMs] = useState<number | null>(null)
  useEffect(() => {
    if (!startedAt) return
    const start = new Date(startedAt).getTime()
    const end = finishedAt ? new Date(finishedAt).getTime() : null
    const skew = Date.now() - new Date(serverNow).getTime()
    const tick = () => {
      const now = Date.now() - skew
      setElapsedMs(Math.max(0, (end ? Math.min(now, end) : now) - start))
    }
    const first = setTimeout(tick, 0)
    const id = setInterval(tick, 1000)
    return () => { clearTimeout(first); clearInterval(id) }
  }, [startedAt, finishedAt, serverNow])

  if (!startedAt || elapsedMs === null) return null
  const h = Math.floor(elapsedMs / 3_600_000)
  const m = Math.floor((elapsedMs % 3_600_000) / 60_000)
  const s = Math.floor((elapsedMs % 60_000) / 1000)
  const live = !finishedAt
  return (
    <div
      className="absolute right-0 top-0 flex flex-col items-end"
      role="timer"
      aria-label={lang === "ne" ? "बितेको समय" : "elapsed time"}
    >
      <span className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.2em] text-gold">
        {live && (
          <span className="relative flex h-2 w-2" aria-hidden>
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-gold opacity-70" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-gold" />
          </span>
        )}
        {live ? (lang === "ne" ? "प्रत्यक्ष" : "Live") : (lang === "ne" ? "समाप्त" : "Finished")}
      </span>
      <span className="qs-clock mt-0.5 text-2xl font-bold tabular-nums text-ivory lg:text-3xl">
        {`+${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`}
      </span>
    </div>
  )
}

/* ---------------------------------------------------------------- welcome (before start) */

/**
 * WelcomeBoard — the pre-start welcome screen. The welcome copy and the
 * announcement/advertisement strip (logo + message) are admin-editable
 * through the site content (Admin → Site content) and update live.
 */
function WelcomeBoard({ comp, lang, site }: { comp: CompetitionDetail; lang: "en" | "ne"; site: SiteContentPublic | null }) {
  const readyCount = comp.schools.filter((s) => s.ready).length
  const welcomeLine = site
    ? pickBilingual(site.welcomeMessage, lang)
    : (lang === "ne" ? "स्वागत छ — कार्यक्रम चाँडै सुरु हुन्छ।" : "Welcome — the event starts soon.")
  return (
    <section className="flex flex-1 flex-col items-center justify-center">
      {/* center stage: hero art (image / advertisement / informational text) */}
      <Image
        src="/brand/welcome-hero.png"
        alt={lang === "ne"
          ? "हिमाली बिहान — उज्यालो प्रश्न-चिन्ह बत्तीसहित QuizSchool स्वागत कला"
          : "Himalayan dawn with a glowing question-mark lantern — QuizSchool welcome art"}
        width={1344}
        height={768}
        priority
        unoptimized
        className="max-h-[46vh] w-auto max-w-full rounded-[20px] border-2 border-gold/40 object-contain"
      />

      <h2 className="font-editorial mt-6 max-w-4xl text-center text-4xl font-semibold leading-tight qs-wrap-anywhere lg:text-5xl">
        {lang === "ne" && comp.nameNp ? comp.nameNp : comp.name}
      </h2>
      <p className="mt-3 text-lg font-semibold text-gold lg:text-xl">
        {welcomeLine}
      </p>
      <p className="qs-clock mt-4 text-sm text-ivory/60">
        {readyCount} / {comp.schools.length}{" "}
        <span className="text-xs font-semibold uppercase tracking-wide">
          {lang === "ne" ? "विद्यालय तयार" : "schools ready"}
        </span>
      </p>
      {/* the welcome advertisement: sponsor logo + message (same strip the
          ending screens use — nothing renders while disabled or empty) */}
      <AdStrip lang={lang} site={site} />
    </section>
  )
}

/* ---------------------------------------------------------------- access codes (join phase) */

/** Nine accessible-on-dark accent colors — stable per code (hashed from the
 *  code text), same kit as the /access-codes billboard, so cards never
 *  shift color as the grid reflows when codes are redeemed. */
const CODE_COLORS = [
  { main: "#7db99a", soft: "rgba(125, 185, 154, 0.14)" }, // leaf
  { main: "#e3a44b", soft: "rgba(227, 164, 75, 0.14)" }, // amber
  { main: "#d9827c", soft: "rgba(217, 130, 124, 0.14)" }, // terracotta
  { main: "#a8b98c", soft: "rgba(168, 185, 140, 0.14)" }, // sage
  { main: "#e8dfc8", soft: "rgba(232, 223, 200, 0.13)" }, // cream
  { main: "#cf9ba4", soft: "rgba(207, 155, 164, 0.14)" }, // dusty rose
  { main: "#8fb8c9", soft: "rgba(143, 184, 201, 0.14)" }, // steel teal
  { main: "#c9a86a", soft: "rgba(201, 168, 106, 0.14)" }, // honey
  { main: "#b7a3d4", soft: "rgba(183, 163, 212, 0.13)" }, // soft violet
]

function colorForCode(code: string) {
  let h = 0
  for (let i = 0; i < code.length; i++) h = (h * 31 + code.charCodeAt(i)) >>> 0
  return CODE_COLORS[h % CODE_COLORS.length]!
}

/**
 * CodesBoard — the join phase on the projector: issued access codes so the
 * room can read and copy them onto /join. A redeemed code vanishes from the
 * grid; once every code is redeemed the phase hands over to ReadyBoard.
 * Driven by the public codes read (?public=1) — the projector needs no
 * sign-in, and the endpoint serves codes only while the event is pre-start.
 */
function CodesBoard({
  codes, totals, lang,
}: {
  codes: { id: string; code: string; schoolName: string | null }[]
  totals: { total: number; redeemed: number; available: number }
  lang: "en" | "ne"
}) {
  return (
    <section className="flex flex-1 flex-col items-center justify-center">
      <h2 className="font-editorial text-center text-4xl font-semibold tracking-tight qs-wrap-anywhere lg:text-5xl">
        {lang === "ne" ? "पहुँच कोडहरू" : "Access codes"}
      </h2>
      <p className="qs-clock mt-2 text-lg font-bold text-ivory">
        <span className="text-leaf">{totals.available}</span>
        <span className="ml-1 text-xs font-semibold uppercase tracking-wide text-ivory/60">
          {lang === "ne" ? "उपलब्ध" : "available"}
        </span>
        <span className="mx-2 text-ivory/30">·</span>
        <span className="text-gold">{totals.redeemed}</span>
        <span className="ml-1 text-xs font-semibold uppercase tracking-wide text-ivory/60">
          {lang === "ne" ? "प्रयोग भयो" : "redeemed"}
        </span>
        <span className="mx-2 text-ivory/30">·</span>
        <span className="text-ivory">{totals.total}</span>
        <span className="ml-1 text-xs font-semibold uppercase tracking-wide text-ivory/60">
          {lang === "ne" ? "जम्मा" : "total"}
        </span>
      </p>

      <ul className="mt-6 flex w-full flex-wrap items-stretch justify-center gap-3">
        {codes.map((c) => {
          const color = colorForCode(c.code)
          return (
            <li
              key={c.id}
              className="qs-display-rise relative flex w-[240px] min-h-[140px] flex-col items-center justify-center gap-1 rounded-[16px] border border-ivory/10 px-3 py-4 text-center"
              style={{
                background: `linear-gradient(160deg, ${color.soft}, rgba(255,252,244,0.04) 65%), rgba(10,20,28,0.35)`,
                boxShadow: `inset 3px 0 0 0 ${color.main}, 0 1px 2px rgba(0,0,0,0.25)`,
              }}
            >
              <p
                className="qs-clock text-[1.7rem] font-bold tracking-[0.16em] sm:text-[2rem]"
                style={{ color: color.main, textShadow: `0 0 18px ${color.soft}` }}
              >
                {c.code}
              </p>
              {c.schoolName ? (
                <p className="font-editorial qs-wrap-anywhere w-full text-[15px] font-semibold leading-tight text-ivory sm:text-base" title={c.schoolName}>
                  {c.schoolName}
                </p>
              ) : (
                <p className="mt-0.5 text-[11px] font-semibold uppercase tracking-wide text-ivory/50">
                  {lang === "ne" ? "आफ्नो विद्यालयको कोड" : "your school's code"}
                </p>
              )}
              <span
                className="mt-1.5 inline-flex animate-pulse items-center gap-1.5 rounded-full px-3 py-0.5 text-[10px] font-bold uppercase tracking-wide"
                style={{ color: color.main, background: color.soft, border: `1px dashed ${color.main}55` }}
              >
                {lang === "ne" ? "उपलब्ध" : "Available"}
              </span>
            </li>
          )
        })}
      </ul>

      <p className="mt-6 text-center text-sm text-ivory/50">
        {lang === "ne"
          ? "सहभागीहरू: आफ्नो ल्यापटपमा /join खोल्नुहोस् र आफ्नो विद्यालयको कोड मात्र राख्नुहोस्।"
          : "Participants: open /join on your laptop and enter ONLY your school's code."}
      </p>
    </section>
  )
}

/* ---------------------------------------------------------------- ready (all codes redeemed) */

/**
 * ReadyBoard — the pre-event state after the join phase: every code is
 * redeemed, the room is complete, the quiz starts on the host's word.
 */
function ReadyBoard({ comp, lang }: { comp: CompetitionDetail; lang: "en" | "ne" }) {
  const readyCount = comp.schools.filter((s) => s.ready).length
  const readySchools = comp.schools.filter((s) => s.ready)
  return (
    <section className="flex flex-1 flex-col items-center justify-center text-center">
      <div className="flex h-24 w-24 items-center justify-center rounded-full bg-leaf/20">
        <CheckCircle2 className="text-leaf" size={56} aria-hidden />
      </div>
      <h2 className="font-editorial mt-6 max-w-4xl text-3xl font-semibold leading-snug text-ivory lg:text-5xl">
        {lang === "ne" ? "सबै विद्यालय सफलतापूर्वक सामेल भइसकेका छन्।" : "All schools have now joined successfully."}
      </h2>
      <p className="mt-4 max-w-2xl text-base font-semibold text-gold lg:text-lg">
        {lang === "ne" ? "हामी क्विज चरणमा जान तयार छौं।" : "We are ready to move on to the Quiz phase."}
      </p>
      <p className="qs-clock mt-4 text-sm text-ivory/60">
        {comp.schools.length} {lang === "ne" ? "विद्यालय जोडिए" : "schools joined"} · {readyCount}{" "}
        {lang === "ne" ? "तयार" : "ready"}
      </p>
      <ul aria-label={lang === "ne" ? "तयार विद्यालयहरू" : "Ready schools"} className="mt-5 grid w-full max-w-3xl grid-cols-1 gap-2 sm:grid-cols-2">
        {readySchools.map((school) => (
          <li key={school.id} className="flex items-center gap-2 rounded-[12px] border border-leaf/30 bg-leaf/10 px-4 py-2 text-left text-sm font-semibold text-ivory">
            <CheckCircle2 size={16} className="shrink-0 text-leaf" aria-hidden />
            <span className="truncate">{school.name}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}

/* ------------------------------------------------------- start countdown */

/** Fires ONCE per lobby→running transition: a big 5-4-3-2-1 projector
 *  countdown, then the quiz status boards take over below. */
function StartCountdown({ lifecycle, startedAt, serverNow, lang }: {
  lifecycle: string
  startedAt: string | null
  serverNow: string
  lang: "en" | "ne"
}) {
  // remaining seconds of the 5-second countdown after the start instant;
  // the interval callback is the ONLY place state changes (no sync setState
  // inside the effect body — the first tick is scheduled like the rest)
  const [remaining, setRemaining] = useState<number | null>(null)
  useEffect(() => {
    if (lifecycle !== "running" || !startedAt) {
      return
    }
    const skew = Date.now() - new Date(serverNow).getTime()
    const start = new Date(startedAt).getTime()
    const WINDOW = 5
    const tick = () => {
      const elapsed = (Date.now() - skew - start) / 1000
      if (elapsed >= 0 && elapsed < WINDOW) setRemaining(Math.ceil(WINDOW - elapsed))
      else setRemaining(null)
    }
    const first = setTimeout(tick, 0)
    const id = setInterval(tick, 250)
    return () => { clearTimeout(first); clearInterval(id) }
  }, [lifecycle, startedAt, serverNow])

  if (remaining === null) return null
  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-ink/95" role="timer">
      <p className="text-sm font-bold uppercase tracking-[0.3em] text-gold">
        {lang === "ne" ? "कार्यक्रम सुरु हुँदै" : "The event is starting"}
      </p>
      <p key={remaining} className="qs-clock qs-countdown-pop mt-4 text-[34vh] font-bold leading-none text-ivory">
        {remaining}
      </p>
    </div>
  )
}

/* ------------------------------------------------------- floating schools */

/**
 * FloatingSchools (Batch 14): joined school names float like in the air
 * around the stage edges — a decorative, pointer-transparent overlay.
 * Deterministic seeded layout keeps every pill inside the left/right
 * edge bands (never over the central image / advertisement), each pill
 * drifts on its own slow loop, and new schools rise in with the shared
 * rise animation. UX 2026-11-30: every pill now carries the school icon
 * before the name, and the status dot is a full three-state signal —
 *   • READY (desk confirmed)      → steady leaf-green dot with glow
 *   • JOINED, not yet confirmed   → pulsing gold dot
 *   • OFFLINE (heartbeat lost)    → dim ivory dot, pill dims
 * A tiny legend under the counter chip explains the dots to the room.
 */
function FloatingSchools({ comp, lang, released = false }: { comp: CompetitionDetail; lang: "en" | "ne"; released?: boolean }) {
  const MAX = 14
  const schools = comp.schools.slice(0, MAX)
  const overflow = comp.schools.length - schools.length
  // deterministic per-index geometry: side bands only, vertical spread + jitter
  const rnd = (seed: number) => {
    const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453
    return x - Math.floor(x)
  }
  const geo = schools.map((_, i) => {
    const side = i % 2 === 0 ? "left" : "right"
    const slot = Math.floor(i / 2)
    const slots = Math.max(1, Math.ceil(schools.length / 2))
    // start below the counter chip and stop above the footer
    const yBase = 14 + (slot / slots) * 68
    const y = yBase + (rnd(i + 1) - 0.5) * 7
    const edge = 1.2 + rnd(i + 7) * 2.6 // rem from the viewport edge
    return { side, y, edge }
  })

  if (comp.schools.length === 0) return null

  // released celebration: only the joined-count chip stays — the podium
  // carries every school identity, pills would duplicate and clutter
  if (released) {
    return (
      <div className="pointer-events-none absolute inset-0 hidden md:block" aria-hidden="true">
        <div className="absolute left-4 top-1 flex items-center gap-1.5 rounded-full border border-ivory/15 bg-ink/50 px-3 py-1 backdrop-blur-sm">
          <GraduationCap size={12} className="text-gold/80" aria-hidden />
          <span className="text-[10px] font-bold uppercase tracking-wide text-ivory/70">
            {lang === "ne" ? "सामेल विद्यालय" : "Schools joined"}
          </span>
          <span className="qs-clock text-[11px] font-bold text-ivory">{comp.schools.length}</span>
        </div>
      </div>
    )
  }

  return (
    <div className="pointer-events-none absolute inset-0 hidden md:block" aria-hidden="true">
      {/* tiny counter chip + status legend — top-left corner of the stage */}
      <div className="absolute left-4 top-1 flex flex-col gap-1.5">
        <div className="flex items-center gap-1.5 rounded-full border border-ivory/15 bg-ink/50 px-3 py-1 backdrop-blur-sm">
          <GraduationCap size={12} className="text-gold/80" aria-hidden />
          <span className="text-[10px] font-bold uppercase tracking-wide text-ivory/70">
            {lang === "ne" ? "सामेल विद्यालय" : "Schools joined"}
          </span>
          <span className="qs-clock text-[11px] font-bold text-ivory">{comp.schools.length}</span>
        </div>
        {/* three-state legend — quiet, one line, self-explanatory */}
        <div className="flex items-center gap-2.5 rounded-full border border-ivory/10 bg-ink/40 px-3 py-1 backdrop-blur-sm">
          <span className="flex items-center gap-1 text-[9px] font-bold uppercase tracking-wide text-ivory/55">
            <span className="h-1.5 w-1.5 rounded-full bg-leaf" style={{ boxShadow: "0 0 5px rgba(50,115,74,0.9)" }} aria-hidden />
            {lang === "ne" ? "तयार" : "Ready"}
          </span>
          <span className="flex items-center gap-1 text-[9px] font-bold uppercase tracking-wide text-ivory/55">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-gold" aria-hidden />
            {lang === "ne" ? "कन्फर्म हुँदै" : "Confirming"}
          </span>
          <span className="flex items-center gap-1 text-[9px] font-bold uppercase tracking-wide text-ivory/55">
            <span className="h-1.5 w-1.5 rounded-full bg-ivory/30" aria-hidden />
            {lang === "ne" ? "अफलाइन" : "Offline"}
          </span>
        </div>
      </div>

      {schools.map((s, i) => {
        const g = geo[i]
        const offline = !s.online
        const style: React.CSSProperties = {
          top: `${g.y}%`,
          ["--drift" as string]: `${5.4 + (i % 4) * 0.9}s`,
          ["--ddelay" as string]: `${(i % 5) * 0.35}s`,
        }
        const pos = g.side === "left" ? { left: `${g.edge}rem` } : { right: `${g.edge}rem` }
        return (
          <div
            key={s.id}
            className={`qs-display-rise qs-float-air absolute flex max-w-[220px] items-center gap-2 rounded-full border px-3 py-1.5 backdrop-blur-sm qs-transition ${
              offline
                ? "border-ivory/10 bg-ink/40 opacity-55"
                : "border-ivory/20 bg-ink/55"
            }`}
            style={{ ...style, ...pos }}
          >
            {/* three-state status dot — steady green / pulsing gold / dim */}
            {s.ready ? (
              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-leaf" style={{ boxShadow: "0 0 6px rgba(50,115,74,0.9)" }} />
            ) : offline ? (
              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-ivory/30" />
            ) : (
              <span className="h-1.5 w-1.5 shrink-0 animate-pulse rounded-full bg-gold" style={{ boxShadow: "0 0 6px rgba(244,181,68,0.9)" }} />
            )}
            {/* school icon — every named school wears the graduation cap */}
            <School
              size={12}
              className={`shrink-0 ${offline ? "text-ivory/35" : "text-gold/85"}`}
              aria-hidden
            />
            <span className="qs-wrap-anywhere truncate text-[12px] font-semibold leading-none text-ivory/90">
              {lang === "ne" && s.nameNp ? s.nameNp : s.name}
            </span>
          </div>
        )
      })}
      {overflow > 0 && (
        <div
          className="absolute bottom-[4%] right-[1.4rem] rounded-full border border-dashed border-ivory/25 bg-ink/45 px-3 py-1.5 text-[11px] font-bold text-ivory/70 backdrop-blur-sm"
        >
          +{overflow} {lang === "ne" ? "अझै" : "more"}
        </div>
      )}
    </div>
  )
}

/* ---------------------------------------------------------------- live (Normal engine stage) */

interface NormalStageState {
  moduleState: string
  turn: null | {
    state: string; turnIndex: number; activeSchoolId: string | null
    tileNumber: number | null; passOrdinal: number; answerDeadline: string | null
    answerTriggeredAt?: string | null
  }
  questionPublic: null | {
    prompt: string; promptNp: string | null; format: string; points: number
    category: string | null; media: { url: string; kind: string; caption: string | null }[]
    key: string
  }
  revealedAnswer: null | { answer: string; answerNp: string | null; explanation: string | null }
  round: null | { id: string; title: string; titleNp: string | null; type: string }
  scoreboard: { schoolId: string; code: string; total: number }[]
  serverNow: string
}

const ROUND_TYPES: Record<string, { label: string; labelNp: string; icon: typeof FileText }> = {
  text: { label: "Text", labelNp: "पाठ प्रश्न", icon: FileText },
  direct: { label: "Text", labelNp: "पाठ प्रश्न", icon: FileText },
  image: { label: "Image", labelNp: "तस्बिर प्रश्न", icon: ImageIcon },
  audio: { label: "Audio", labelNp: "अडियो प्रश्न", icon: Headphones },
  video: { label: "Video", labelNp: "भिडियो प्रश्न", icon: Clapperboard },
  mixed: { label: "Mixed", labelNp: "मिश्रित प्रश्न", icon: Layers },
}

function LiveBoard({ comp, lang, paused }: { comp: CompetitionDetail; lang: "en" | "ne"; paused: boolean }) {
  // 1s poll for live stage state (public view — no private answers)
  const poll = usePolling(
    useCallback(() => apiGet<NormalStageState>(`/api/competitions/${comp.id}/normal`), [comp.id]),
    { intervalMs: 1000 }
  )
  // Quick aggregate (public): which module is live decides the stage shown
  const quickPoll = usePolling(
    useCallback(
      () => apiGet<QuickPublicState>(`/api/competitions/${comp.id}/quick`).catch(() => null),
      [comp.id]
    ),
    { intervalMs: 1000 }
  )
  // mnemonic badges (GYAN/EVER/ANNA) — derived from names, fallback roster
  // code. Keep this hook above the early return so the hook order is stable.
  const badges = useMemo(() => assignSchoolBadges(comp.schools), [comp.schools])

  if (quickPoll.data?.state === "active") {
    return <QuickBoard comp={comp} lang={lang} d={quickPoll.data} />
  }
  const d = poll.data
  const turn = d?.turn ?? null
  const q = d?.questionPublic ?? null
  const activeCode = comp.schools.find((s) => s.id === turn?.activeSchoolId)
  const round = d?.round ?? null
  const revealedOrClosed = !!q && !!turn && ["CLOSED", "REVEALED"].includes(turn.state)
  // demo-faithful reveal (2026-12-01): the answer itself publishes to the
  // big screen in gold the moment the turn is REVEALED (server-gated)
  const revealedAnswer = d?.revealedAnswer ?? null
  const badgeFor = (id: string | null | undefined) => (id ? badges.get(id) ?? null : null)

  return (
    <section className="mt-8 flex flex-1 flex-col">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          {/* round type badge row */}
          {round ? (
            <>
              <span className="inline-flex items-center gap-2 rounded-full border border-gold/40 bg-gold/10 px-4 py-1.5 text-sm font-bold text-gold">
                {lang === "ne" && round.titleNp ? round.titleNp : round.title}
              </span>
              {ROUND_TYPES[round.type] ? (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-ivory/25 bg-ivory/10 px-3 py-1.5 text-xs font-bold uppercase tracking-wide text-ivory/85">
                  {(() => {
                    const R = ROUND_TYPES[round.type]
                    return (
                      <>
                        <R.icon size={13} aria-hidden />
                        {lang === "ne" ? R.labelNp : R.label}
                      </>
                    )
                  })()}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-ivory/25 bg-ivory/10 px-3 py-1.5 text-xs font-bold uppercase tracking-wide text-ivory/85">
                  {round.title}
                </span>
              )}
            </>
          ) : (
            <span className={`inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-sm font-bold ${paused ? "bg-gold text-ink" : "bg-leaf text-ivory"}`}>
              <span className={`inline-block h-2.5 w-2.5 rounded-full ${paused ? "bg-ink" : "animate-pulse bg-ivory"}`} aria-hidden />
              {paused
                ? (lang === "ne" ? "विश्राम" : "Intermission")
                : lang === "ne" ? "सामान्य क्विज" : "Normal Quiz"}
            </span>
          )}
          {turn && !round && (
            <span className="text-xs font-semibold text-ivory/60">
              {` · ${lang === "ne" ? "पालो" : "Turn"} ${turn.turnIndex}`}
            </span>
          )}
          {q?.category && (
            <span className="rounded-full border border-gold/40 bg-gold/10 px-3 py-1 text-xs font-bold text-gold">{q.category}</span>
          )}
          {turn && turn.passOrdinal > 0 && (
            <span className="rounded-full border border-gold/40 bg-gold/10 px-3 py-1 text-xs font-bold text-gold">
              {lang === "ne" ? `पास #${turn.passOrdinal}` : `Pass #${turn.passOrdinal}`}
            </span>
          )}
        </div>
        {/* authoritative countdown from the server deadline */}
        <StageClock deadline={turn?.answerDeadline ?? null} serverNow={d?.serverNow ?? null} />
      </div>

      {/* center stage — large readable question.
          Keyed by turn+question so a new turn remounts the frame and
          plays one gentle 250ms cross-fade/rise instead of an abrupt
          blink. Compositor-only (opacity/transform); the global
          prefers-reduced-motion rule collapses it to an instant swap. */}
      <div
        key={`${turn?.turnIndex ?? "-"}-${turn?.tileNumber ?? "-"}-${q?.key ?? "-"}`}
        className="qs-stage-frame mt-6 flex flex-1 flex-col items-center justify-center rounded-[24px] border border-ivory/15 bg-ivory/5 px-8 py-14 text-center"
      >
        {q ? (
          <>
            <h2 className="font-editorial max-w-4xl text-3xl font-semibold leading-snug qs-wrap-anywhere lg:text-5xl">
              {q.prompt || `(${q.format} ${lang === "ne" ? "मिडिया प्रश्न" : "media question"})`}
            </h2>
            {q.promptNp && (
              <p className="font-np mt-5 max-w-3xl text-xl text-ivory/70 qs-wrap-anywhere lg:text-2xl">{q.promptNp}</p>
            )}
            {q.media.length > 0 && (
              <div className="mt-8 flex flex-wrap items-center justify-center gap-6">
                {q.media.map((m, i) => (
                  <div key={i} className="flex max-w-2xl flex-col items-center gap-2">
                    {m.kind === "image" && (
                      <img src={m.url} alt={m.caption ?? ""} className="max-h-[38vh] rounded-[14px] border border-ivory/20 object-contain" />
                    )}
                    {m.kind === "audio" && (
                      <audio controls preload="metadata" src={m.url} className="w-96" />
                    )}
                    {m.kind === "video" && (
                      <video controls preload="metadata" src={m.url} className="max-h-[42vh] rounded-[14px] border border-ivory/20" />
                    )}
                    {m.caption && <span className="text-xs text-ivory/50">{m.caption}</span>}
                  </div>
                ))}
              </div>
            )}
            {/* revealed state: the hall reads the answer from the big screen —
                gold answer + optional explanation (demo scene 10). Older
                snapshots without a revealed answer keep the pointer card. */}
            {revealedOrClosed && revealedAnswer && (
              <div className="mt-8 flex max-w-4xl flex-col items-center gap-3">
                <span className="inline-flex items-center gap-2 rounded-full border border-gold/50 bg-gold/15 px-5 py-1.5 text-[11px] font-bold uppercase tracking-[0.2em] text-gold">
                  <Trophy size={13} aria-hidden />
                  {lang === "ne" ? "उत्तर प्रकाशित" : "Answer revealed"}
                </span>
                <p className="font-editorial text-4xl font-bold leading-tight text-gold qs-wrap-anywhere lg:text-5xl">
                  {revealedAnswer.answer}
                </p>
                {revealedAnswer.answerNp && (
                  <p className="font-np text-2xl font-semibold text-gold/85 qs-wrap-anywhere">{revealedAnswer.answerNp}</p>
                )}
                {revealedAnswer.explanation && (
                  <p className="mt-1 max-w-3xl text-base leading-relaxed text-ivory/70 qs-wrap-anywhere">
                    {revealedAnswer.explanation}
                  </p>
                )}
              </div>
            )}
            {revealedOrClosed && !revealedAnswer && (
              <span className="mt-7 inline-flex items-center gap-2 rounded-full border border-gold/50 bg-gold/15 px-5 py-2 text-sm font-bold text-gold">
                <Trophy size={15} aria-hidden />
                {lang === "ne" ? "उत्तर प्रकाशित — सञ्चालकलाई हेर्नुहोस्" : "Answer revealed — watch the host"}
              </span>
            )}
          </>
        ) : turn?.state === "SELECTION_OPEN" ? (
          <>
            <Hourglass className="text-gold/80" size={56} aria-hidden />
            <h2 className="font-editorial mt-6 max-w-3xl text-3xl font-semibold leading-snug qs-wrap-anywhere lg:text-4xl">
              {badgeFor(turn?.activeSchoolId) ?? activeCode?.code} {lang === "ne" ? "प्रश्न छान्दै …" : "is choosing a question …"}
            </h2>
          </>
        ) : (
          <>
            <MonitorPlay className="text-gold/80" size={56} aria-hidden />
            <h2 className="font-editorial mt-6 max-w-3xl text-3xl font-semibold leading-snug qs-wrap-anywhere lg:text-4xl">
              {lang === "ne" ? "अर्को पालोको प्रतीक्षामा" : "Waiting for the next turn"}
            </h2>
          </>
        )}
        <p className="mt-6 flex items-center gap-2 text-sm text-ivory/50">
          <Volume2 size={15} aria-hidden />
          {lang === "ne"
            ? "उत्तर प्रकाशन सबै पास सकिएपछि मात्र — सञ्चालकको निजी टिपोट कहिल्यै यहाँ देखिँदैन।"
            : "Answer reveal only after all passes end — host private notes never appear here."}
        </p>
      </div>

      {/* lower strip: active school + points + compact scoreboard */}
      <div className="mt-6 grid gap-3 sm:grid-cols-3">
        <div className="qs-active-card rounded-[14px] border border-gold/40 bg-gold/10 px-4 py-3">
          {/* 2026-12-02: the strip follows the active school's mic state */}
          <p className="text-[11px] font-bold uppercase tracking-wide text-gold">
            {turn?.answerTriggeredAt
              ? (lang === "ne" ? "अहिले उत्तर दिँदै" : "Now answering")
              : (lang === "ne" ? "तयारीमा — माइक प्रतीक्षा" : "Getting ready — waiting for the mic")}
          </p>
          <p className="mt-1 flex items-center gap-2 text-lg font-bold qs-wrap-anywhere">
            <School size={16} className="shrink-0 text-gold" aria-hidden />
            {activeCode ? (lang === "ne" && activeCode.nameNp ? activeCode.nameNp : activeCode.name) : "—"}
          </p>
        </div>
        <div className="rounded-[14px] border border-ivory/15 bg-ivory/5 px-4 py-3">
          <p className="text-[11px] font-bold uppercase tracking-wide text-ivory/60">{lang === "ne" ? "अङ्क" : "Points"}</p>
          <p className="qs-clock mt-1 text-lg font-bold">{q?.points ?? "—"}</p>
        </div>
        <div className="rounded-[14px] border border-ivory/15 bg-ivory/5 px-4 py-3">
          <p className="text-[11px] font-bold uppercase tracking-wide text-ivory/60">{lang === "ne" ? "स्कोरबोर्ड" : "Scoreboard"}</p>
          <ul className="qs-clock mt-1 flex flex-wrap gap-x-3 text-xs">
            {[...(d?.scoreboard ?? [])].sort((a, b) => b.total - a.total).map((s) => (
              <li key={s.schoolId}>
                {badgeFor(s.schoolId) ?? s.code} <strong>{s.total}</strong>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  )
}

/** Projector countdown: large tabular numerals driven by the server deadline. */
function StageClock({ deadline, serverNow }: { deadline: string | null; serverNow: string | null }) {
  const [remaining, setRemaining] = useState<number | null>(null)
  useEffect(() => {
    if (!deadline || !serverNow) return
    const end = new Date(deadline).getTime()
    const base = new Date(serverNow).getTime()
    const started = Date.now()
    const tick = () => setRemaining(Math.max(0, (end - base - (Date.now() - started)) / 1000))
    const first = setTimeout(tick, 0)
    const id = setInterval(tick, 250)
    return () => { clearTimeout(first); clearInterval(id) }
  }, [deadline, serverNow])
  return (
    <div
      className={`qs-clock rounded-[14px] border px-6 py-2 text-4xl font-bold tabular-nums lg:text-5xl ${
        remaining !== null && remaining <= 10
          ? "border-destructive/50 bg-destructive/15 text-[#ff9d97]"
          : "border-ivory/20 bg-ivory/5"
      }`}
      role="timer"
    >
      {remaining !== null
        ? `${Math.floor(remaining / 60)}:${String(Math.floor(remaining % 60)).padStart(2, "0")}`
        : "—:—"}
    </div>
  )
}

/* ---------------------------------------------------------------- released */

/**
 * Celebration confetti (UX 2026-11-30): deterministic brand-palette pieces
 * raining over the whole projector while the final standings are up.
 * Pointer-transparent, aria-hidden, compositor-only; the global
 * prefers-reduced-motion rule freezes it to a still frame for sensitive
 * audiences. Seeded like FloatingSchools so every reload of the same
 * standings wears the same rain.
 */
function CelebrationConfetti({ count = 96 }: { count?: number }) {
  const rnd = (seed: number) => {
    const x = Math.sin(seed * 92.73 + 41.31) * 2719.23
    return x - Math.floor(x)
  }
  const COLORS = ["#f4b544", "#7db99a", "#e8dfc8", "#d9827c", "#8fb8c9", "#c9a86a"]
  const pieces = Array.from({ length: count }, (_, i) => ({
    left: rnd(i + 1) * 100,
    dur: 4.5 + rnd(i + 11) * 4.5,
    delay: rnd(i + 23) * 6.5,
    drift: (rnd(i + 37) - 0.5) * 26,
    spin: 360 + Math.floor(rnd(i + 53) * 720),
    color: COLORS[Math.floor(rnd(i + 71) * COLORS.length)] ?? "#f4b544",
    w: 7 + Math.floor(rnd(i + 83) * 7),
    h: 10 + Math.floor(rnd(i + 97) * 9),
    round: rnd(i + 101) > 0.72,
  }))
  return (
    <div aria-hidden className="pointer-events-none fixed inset-x-0 bottom-0 top-[60px] z-10 overflow-hidden">
      {pieces.map((p, i) => (
        <span
          key={i}
          className="qs-confetti-piece"
          style={{
            left: `${p.left}%`,
            width: p.w,
            height: p.round ? p.w : p.h,
            borderRadius: p.round ? "50%" : "2px",
            background: p.color,
            opacity: 0.85,
            ["--drift-x" as string]: `${p.drift}vw`,
            ["--spin" as string]: `${p.spin}deg`,
            ["--fall-dur" as string]: `${p.dur}s`,
            ["--fall-delay" as string]: `${p.delay}s`,
          }}
        />
      ))}
    </div>
  )
}

/** Rank accent kit — each podium rank wears its own metal, carried by the
 *  medal disc, the row tint AND the score color, so gold / silver / bronze /
 *  green read apart even across a hall at projector distance. Rank 4 joins
 *  the podium (2026-12-02, user request: ranks 1–4 each get a distinct
 *  special treatment). */
const RANK_KIT: Record<number, {
  medalBg: string; medalText: string; halo: string
  rowBg: string; rowBorder: string; scoreText: string
}> = {
  1: {
    medalBg: "bg-gold", medalText: "text-ink", halo: "rgba(244,181,68,0.32)",
    rowBg: "linear-gradient(120deg, rgba(244,181,68,0.26), rgba(244,181,68,0.09))",
    rowBorder: "rgba(244,181,68,0.60)", scoreText: "text-gold",
  },
  2: {
    medalBg: "bg-[#c8ccd4]", medalText: "text-ink", halo: "rgba(200,204,212,0.20)",
    rowBg: "linear-gradient(120deg, rgba(200,204,212,0.26), rgba(200,204,212,0.07))",
    rowBorder: "rgba(200,204,212,0.48)", scoreText: "text-[#dfe3ea]",
  },
  3: {
    medalBg: "bg-[#cd9a6a]", medalText: "text-ink", halo: "rgba(205,154,106,0.20)",
    rowBg: "linear-gradient(120deg, rgba(205,154,106,0.28), rgba(205,154,106,0.08))",
    rowBorder: "rgba(205,154,106,0.50)", scoreText: "text-[#eccfa8]",
  },
  4: {
    medalBg: "bg-[#7db99a]", medalText: "text-ink", halo: "rgba(125,185,154,0.22)",
    rowBg: "linear-gradient(120deg, rgba(125,185,154,0.26), rgba(125,185,154,0.07))",
    rowBorder: "rgba(125,185,154,0.46)", scoreText: "text-[#b6d9c5]",
  },
}

function ReleasedBoard({ comp, lang, site, soundEnabled }: { comp: CompetitionDetail; lang: "en" | "ne"; site: SiteContentPublic | null; soundEnabled: boolean }) {
  // released standings only — never more than the host released. READ THE
  // PUBLIC SNAPSHOT (?public=1): the projector is anonymous — the session-
  // required staff branch of the results endpoint answered 401 here, so the
  // winners podium NEVER loaded (BUG found 2026-12-02 end-of-flow audit).
  const poll = usePolling(
    useCallback(
      () => apiGet<{
        access?: string
        revision?: number
        releasedAt?: string | null
        rows?: { schoolId: string; code: string; name: string; combined: number; rank: number | null }[]
        released?: null | {
          revision: number; releasedAt: string; note: string | null
          rows: { schoolId: string; code: string; name: string; combined: number; rank: number | null }[]
        }
      }>(`/api/competitions/${comp.id}/results?public=1`).catch(() => null),
      [comp.id]
    ),
    { intervalMs: 1500 }
  )
  // advertiser block (logo + message) — the ceremony's sponsor beat comes
  // in through the shared site-content poll (prop `site`)
  const d = poll.data
  const released = d?.released ?? null
  const rows = released?.rows ?? d?.rows ?? []
  const hasRows = rows.length > 0
  const playedRevision = useRef<number | null>(null)
  useEffect(() => {
    if (!soundEnabled || !hasRows || !released || playedRevision.current === released.revision) return
    playedRevision.current = released.revision
    playResultBurst()
  }, [soundEnabled, hasRows, released])
  const podiumCount = Math.max(1, Math.min(10, Math.floor(site?.podiumCount ?? 4)))
  const podiumRows = rows.slice(0, podiumCount)
  const fullListDelay = `${0.3 + podiumRows.length * 0.35 + 0.35}s`
  // mnemonic badges (demo scene 16: the podium carries GYAN-style chips)
  const badges = useMemo(() => assignSchoolBadges(comp.schools), [comp.schools])

  return (
    <section className="relative mt-3 flex flex-1 flex-col items-center">
      {/* the celebration: confetti rains over the whole projector while
          standings exist (reduced-motion audiences see a calm board) */}
      {hasRows && <CelebrationConfetti />}

      {/* hero — the cup floats in a breathing gold halo */}
      <div className="qs-champion-glow qs-trophy-float flex h-16 w-16 items-center justify-center rounded-full border border-gold/50 bg-gold/15 lg:h-[4.5rem] lg:w-[4.5rem]">
        <Trophy className="text-gold" size={38} aria-hidden />
      </div>
      <h2 className="font-editorial qs-podium-rise mt-2 text-center text-3xl font-semibold lg:text-4xl">
        {lang === "ne" ? "विजेता घोषणा" : "Winners announced"}
      </h2>

      {rows.length === 0 ? (
        <p className="mt-6 text-lg text-ivory/60">
          {lang === "ne" ? "सञ्चालकले परिणाम प्रकाशित गरेपछि देखिन्छ।" : "Standings appear once the host releases results."}
        </p>
      ) : (
        <>
          {/* the podium — top 4 in their own metals (gold / silver / bronze /
              green) carried by BOTH the medal disc and the row tint, so the
              ranks read apart across the room. The champion rises last,
              wears the crown and a light shimmer sweep. Release metadata
              lives on the results sheet — the projector keeps the ceremony
              clean. */}
          <ol className="mt-3 w-full max-w-4xl space-y-2 lg:mt-4">
            {podiumRows.map((r, i) => {
              const rankNo = r.rank ?? i + 1
              const kit = RANK_KIT[rankNo] ?? RANK_KIT[3]!
              const champion = rankNo === 1
              return (
                <li
                  key={r.schoolId}
                  className={`qs-podium-rise relative flex items-center gap-4 overflow-hidden rounded-[18px] border px-5 lg:px-7 ${
                    champion ? "py-3.5 lg:py-4" : "py-3"
                  }`}
                  style={{
                    ["--rise-delay" as string]: `${0.15 + i * 0.35}s`,
                    background: kit.rowBg,
                    borderColor: kit.rowBorder,
                    boxShadow: champion ? `0 0 36px ${kit.halo}` : "none",
                  }}
                >
                  {champion && <span className="qs-shimmer-bar" aria-hidden />}
                  {/* rank medal — the rank's own metal */}
                  <span
                    className={`qs-clock relative z-10 flex shrink-0 items-center justify-center rounded-full font-bold ${
                      champion ? "h-12 w-12 text-2xl lg:h-14 lg:w-14 lg:text-3xl" : "h-11 w-11 text-2xl"
                    } ${kit.medalBg} ${kit.medalText}`}
                  >
                    {rankNo}
                  </span>
                  {/* the school — crown for the champion, school icon, name */}
                  <span className="relative z-10 flex min-w-0 flex-1 items-center gap-3">
                    {champion && <Crown className="hidden shrink-0 text-gold sm:block" size={28} aria-hidden />}
                    <School
                      className={`shrink-0 ${champion ? "text-gold" : "text-gold/70"}`}
                      size={champion ? 24 : 21}
                      aria-hidden
                    />
                    <span
                      className={`qs-wrap-anywhere truncate font-semibold ${
                        champion ? "font-editorial text-2xl lg:text-3xl" : "text-xl lg:text-2xl"
                      }`}
                    >
                      {r.name}
                    </span>
                    {badges.get(r.schoolId) && (
                      <span className="qs-clock hidden shrink-0 rounded-full border border-ivory/25 bg-ivory/10 px-2.5 py-0.5 text-[11px] font-bold tracking-widest text-ivory/80 sm:inline">
                        {badges.get(r.schoolId)}
                      </span>
                    )}
                  </span>
                  <span
                    className={`qs-clock relative z-10 shrink-0 font-bold ${
                      champion ? "text-4xl lg:text-5xl" : "text-2xl lg:text-3xl"
                    } ${kit.scoreText}`}
                  >
                    {r.combined}
                  </span>
                </li>
              )
            })}
          </ol>

          {/* the full table follows the staged podium reveal */}
          {rows.length > 0 && (
            <div
              className="qs-podium-rise mt-2.5 w-full max-w-3xl rounded-[16px] border border-ivory/10 bg-ivory/5 px-5 py-1.5"
              style={{ ["--rise-delay" as string]: fullListDelay }}
            >
              {rows.map((r) => (
                <div key={r.schoolId} className="flex items-center gap-3 border-b border-ivory/10 py-1 last:border-0">
                  <span className="qs-clock flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-ivory/10 text-xs font-bold text-ivory/80">
                    {r.rank}
                  </span>
                  <School size={14} className="shrink-0 text-gold/75" aria-hidden />
                  <span className="qs-wrap-anywhere min-w-0 flex-1 truncate text-sm font-semibold text-ivory/85">{r.name}</span>
                  <span className="qs-clock shrink-0 text-sm font-bold text-ivory/85">{r.combined}</span>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      <a
        href={`/results?public=1&event=${comp.code}`}
        className="qs-podium-rise mt-3 inline-flex items-center gap-2 rounded-full border border-gold/40 bg-gold/10 px-5 py-1.5 text-sm font-bold text-gold qs-transition hover:bg-gold/20"
        style={{ ["--rise-delay" as string]: "1.5s" }}
      >
        <Trophy size={14} aria-hidden />
        {lang === "ne" ? "पूरा नतिजा हेर्नुहोस्" : "View full results"}
      </a>
      {/* the closing beat of the ceremony — a quiet thank-you under the podium */}
      {hasRows && (
        <p className="qs-podium-rise mt-3 flex items-center gap-2 text-sm font-semibold text-ivory/70" style={{ ["--rise-delay" as string]: "1.55s" }}>
          <HeartHandshake size={15} className="text-gold/80" aria-hidden />
          {site ? pickBilingual(site.thankYouLine, lang) : (lang === "ne" ? "सहभागिताका लागि धन्यवाद — फेरि भेटौंला।" : "Thank you for joining — see you at the next event.")}
        </p>
      )}
      {/* the advertiser beat: sponsor logo + message under the ceremony */}
      <div className="qs-podium-rise" style={{ ["--rise-delay" as string]: "1.6s" }}>
        <AdStrip lang={lang} site={site} />
      </div>
      {rows.length > 0 && rows[0]!.rank === rows[1]?.rank && (
        <p className="qs-podium-rise mt-3 text-sm font-bold text-gold" style={{ ["--rise-delay" as string]: "1.6s" }}>
          {lang === "ne" ? "बराबर अङ्क — साझा विजेता" : "Tied scores — shared winners"}
        </p>
      )}
    </section>
  )
}

/* ---------------------------------------------------------------- intermission / other states */

function IntermissionBoard({ comp, lang }: { comp: CompetitionDetail; lang: "en" | "ne" }) {
  const labels: Record<string, string> = {
    draft: lang === "ne" ? "कार्यक्रम तयारी क्रममा" : "Event in preparation",
    finished: lang === "ne" ? "कार्यक्रम समाप्त" : "Event finished",
    finalized: lang === "ne" ? "नतिजा अन्तिम रूप दिइँदै" : "Results being finalized",
    archived: lang === "ne" ? "संग्रहित कार्यक्रम" : "Archived event",
    aborted: lang === "ne" ? "कार्यक्रम रद्द" : "Event aborted",
    recovery: lang === "ne" ? "पुनःस्थापना क्रममा" : "Recovering",
  }
  return (
    <section className="mt-10 flex flex-1 flex-col items-center justify-center text-center">
      <Pause className="text-ivory/50" size={56} aria-hidden />
      <h2 className="font-editorial mt-5 text-3xl font-semibold lg:text-4xl">
        {labels[comp.lifecycle] ?? comp.lifecycle}
      </h2>
      <p className="mt-3 text-lg text-ivory/60">
        {lang === "ne" ? "केही समय पछि फेरि हेर्नुहोस्।" : "Check back shortly."}
      </p>
    </section>
  )
}

/* ---------------------------------------------------------------- thank you (the ending) */

/**
 * AdStrip — the advertiser logo + message (2026-12-02): rendered on the
 * welcome screen and the event-ended screens (thank-you board and the
 * winners ceremony) when the admin has enabled the announcement line.
 * Nothing renders while disabled or empty — the screens never show a
 * dead placeholder.
 */
function AdStrip({ lang, site }: { lang: "en" | "ne"; site: SiteContentPublic | null }) {
  if (!site?.adEnabled) return null
  const line = pickBilingual(site.adLine, lang)
  const logo = (site.adLogoUrl ?? "").trim()
  if (!line && !logo) return null
  return (
    <div className="mt-5 flex flex-col items-center gap-1.5 rounded-[16px] border border-ivory/15 bg-ivory/5 px-6 py-3">
      <p className="text-[9px] font-bold uppercase tracking-[0.28em] text-ivory/40">
        {lang === "ne" ? "विज्ञापन" : "Advertisement"}
      </p>
      <div className="flex flex-wrap items-center justify-center gap-3">
        {logo && (
          // admin-configured URL: only ever an in-app media path or an
          // explicit https source (validateAdLogoUrl guards the write path)
          <img src={logo} alt="" className="h-10 w-auto max-w-[180px] object-contain" />
        )}
        {line && <p className="max-w-xl text-sm font-semibold leading-6 text-gold/85 qs-wrap-anywhere">{line}</p>}
      </div>
    </div>
  )
}

/**
 * ResultsPendingBoard — the bridge between "Finish rounds" and the host
 * releasing the standings. The event is not over for the audience until
 * the results are public, so this board says the scores are being checked
 * and never shows a dead "View results" link.
 */
function ResultsPendingBoard({ lang, site }: { lang: "en" | "ne"; site: SiteContentPublic | null }) {
  return (
    <section className="flex flex-1 flex-col items-center justify-center text-center">
      <div className="qs-champion-glow flex h-20 w-20 items-center justify-center rounded-full border border-gold/50 bg-gold/15">
        <Hourglass className="text-gold" size={42} aria-hidden />
      </div>
      <p className="mt-6 text-xs font-bold uppercase tracking-[0.28em] text-gold/80">
        {lang === "ne" ? "राउन्ड सम्पन्न" : "Rounds complete"}
      </p>
      <h2 className="font-editorial mt-3 max-w-4xl text-4xl font-semibold leading-tight qs-wrap-anywhere lg:text-6xl">
        {lang === "ne" ? "नतिजा जाँचिँदै छ" : "Results are being checked"}
      </h2>
      <p className="mt-4 max-w-2xl text-lg font-semibold text-ivory/70">
        {lang === "ne"
          ? "सञ्चालकले अन्तिम अङ्क जाँच गर्दैछन्। नतिजा प्रकाशित हुनासाथ यही स्क्रिनमा देखिनेछ।"
          : "The host is checking the final scores. The standings will appear here as soon as they are released."}
      </p>
      <div className="mt-6 inline-flex items-center gap-2 rounded-full border border-gold/30 bg-gold/10 px-5 py-2 text-sm font-bold text-gold/85">
        <Loader2 size={15} className="animate-spin" aria-hidden />
        {lang === "ne" ? "कृपया पर्खनुहोस् …" : "Please wait …"}
      </div>
      <AdStrip lang={lang} site={site} />
    </section>
  )
}

/**
 * ThankYouBoard — the final screen of the archived event. "This event has
 * ended", congratulations to the top rankers, a warm thank-you to the
 * participants, and the advertiser block (logo + message). Standings stay
 * reachable one click away only when a released snapshot exists.
 */
function ThankYouBoard({ comp, lang, site }: { comp: CompetitionDetail; lang: "en" | "ne"; site: SiteContentPublic | null }) {
  // released standings for the winner congratulations (public snapshot)
  const resPoll = usePolling(
    useCallback(
      () =>
        apiGet<{
          released?: null | {
            rows: { schoolId: string; name: string; rank: number | null }[]
          }
        }>(`/api/competitions/${comp.id}/results?public=1`).catch(() => null),
      [comp.id]
    ),
    { intervalMs: 8000 }
  )
  // thank-you copy + the ending advertisement (logo + message) come from
  // the admin-editable site content
  const thankYouLine = site
    ? pickBilingual(site.thankYouLine, lang)
    : (lang === "ne" ? "कार्यक्रम सम्पन्न भयो — सहभागिताका लागि धन्यवाद।" : "This event has ended — thank you for being part of it.")
  const podiumCount = Math.max(1, Math.min(10, Math.floor(site?.podiumCount ?? 4)))
  const top = (resPoll.data?.released?.rows ?? []).slice(0, podiumCount)
  return (
    <section className="flex flex-1 flex-col items-center justify-center text-center">
      <div className="qs-champion-glow flex h-20 w-20 items-center justify-center rounded-full border border-gold/50 bg-gold/15">
        <HeartHandshake className="text-gold" size={44} aria-hidden />
      </div>
      <h2 className="font-editorial mt-6 max-w-4xl text-4xl font-semibold leading-tight qs-wrap-anywhere lg:text-6xl">
        {lang === "ne" ? "धन्यवाद!" : "Thank you!"}
      </h2>
      <p className="mt-4 max-w-2xl text-xl font-semibold text-gold lg:text-2xl">
        {thankYouLine}
      </p>
      {/* the winners beat: congratulations to the top rankers, by name */}
      {top.length > 0 && (
        <p className="mt-4 flex max-w-3xl flex-wrap items-center justify-center gap-2 text-lg font-semibold text-ivory/90">
          <Crown size={18} className="text-gold" aria-hidden />
          {lang === "ne"
            ? `बधाई हार — ${top.map((r) => r.name).join(", ")}`
            : `Congratulations to our top rankers — ${top.map((r) => r.name).join(", ")}`}
        </p>
      )}
      {resPoll.data?.released && (
        <a
          href={`/results?public=1&event=${comp.code}`}
          className="mt-6 inline-flex items-center gap-2 rounded-full border border-gold/40 bg-gold/10 px-5 py-2 text-sm font-bold text-gold qs-transition hover:bg-gold/20"
        >
          <Trophy size={14} aria-hidden />
          {lang === "ne" ? "नतिजा हेर्नुहोस्" : "View results"}
        </a>
      )}
      {/* the advertiser beat: the ENDING advertisement (sponsor logo + message) */}
      <AdStrip lang={lang} site={site} />
    </section>
  )
}


// ================================================================ Quick Fire public stage

interface QuickPublicState {
  role: string
  state: string // pending | active | finished | aborted
  durationSec: number
  questionCount: number
  deadline: string | null
  startedAt: string | null
  serverNow: string
  totals: { active: number; finished: number; schools: number; avgProgress: number }
  schools: { schoolId: string; code: string; name: string; state: string; progress: number; total: number; done: boolean }[]
}

function QuickBoard({ comp, lang, d }: { comp: CompetitionDetail; lang: "en" | "ne"; d: QuickPublicState }) {
  void comp // comp kept for API symmetry; the aggregate needs no extra fields
  const timeUp = d.deadline && new Date(d.deadline).getTime() < Date.now()
  return (
    <section className="mt-8 flex flex-1 flex-col items-center justify-center text-center">
      <span className="inline-flex items-center gap-2 rounded-full bg-leaf px-5 py-2 text-sm font-bold text-ivory">
        <Zap size={16} aria-hidden /> {lang === "ne" ? "छिटो प्रश्न चरण" : "RAPID FIRE ROUND"}
      </span>

      {/* large shared countdown */}
      <div className="mt-8">
        <StageClock deadline={d.deadline} serverNow={d.serverNow} />
      </div>

      {timeUp ? (
        <h2 className="font-editorial mt-8 text-3xl font-semibold lg:text-4xl">
          {lang === "ne" ? "समय समाप्त — परिणाम सञ्चालकको प्रकाशनको प्रतीक्षामा" : "Time over — results awaiting host release"}
        </h2>
      ) : (
        <>
          {/* aggregate progress only — no questions, no live points */}
          <div className="mt-10 grid w-full max-w-3xl gap-4 sm:grid-cols-3">
            <div className="rounded-[16px] border border-ivory/15 bg-ivory/5 px-6 py-5">
              <p className="text-[11px] font-bold uppercase tracking-wide text-gold">{lang === "ne" ? "सम्पन्न" : "Finished"}</p>
              <p className="qs-clock mt-1 text-5xl font-bold">{d.totals.finished}</p>
            </div>
            <div className="rounded-[16px] border border-ivory/15 bg-ivory/5 px-6 py-5">
              <p className="text-[11px] font-bold uppercase tracking-wide text-ivory/60">{lang === "ne" ? "जारी" : "Active"}</p>
              <p className="qs-clock mt-1 text-5xl font-bold">{d.totals.active}</p>
            </div>
            <div className="rounded-[16px] border border-gold/30 bg-gold/10 px-6 py-5">
              <p className="text-[11px] font-bold uppercase tracking-wide text-gold">{lang === "ne" ? "साझा प्रगति" : "Progress"}</p>
              <p className="qs-clock mt-1 text-5xl font-bold">{d.totals.avgProgress}%</p>
            </div>
          </div>
          <div className="mt-6 h-2.5 w-full max-w-3xl overflow-hidden rounded-full bg-ivory/10">
            <div className="h-full rounded-full bg-gold" style={{ width: `${d.totals.avgProgress}%` }} />
          </div>
          <p className="mt-5 text-sm text-ivory/50">
            {lang === "ne"
              ? "हरेक विद्यालय आफ्नै क्रममा उत्तर दिँदै — प्रश्न वा अङ्क यहाँ देखाइँदैन।"
              : "Each school answers in its own order — no questions or live points shown here."}
          </p>
        </>
      )}
    </section>
  )
}
