"use client"

import { useCallback, useState } from "react"
import Image from "next/image"
import { Brand } from "@/components/shell"
import { apiGet, ApiCallError } from "@/lib/client/api"
import { useLang, useMe, usePolling } from "@/lib/client/hooks"
import { Button } from "@/components/ui/button"
import { motion, AnimatePresence } from "framer-motion"
import { Maximize, Minimize, CheckCircle2, Ticket, Loader2, LogIn } from "lucide-react"

// ---------------------------------------------------------------- types

interface JoinEvent { id: string; code: string; name: string; nameNp: string | null }

interface CodeRow {
  id: string
  code: string
  status: "issued" | "redeemed" | "revoked" | "expired" | string
  schoolCode: string | null
  schoolName: string | null
  redeemedAt: string | null
  expiresAt: string | null
  createdAt: string
}

interface CodesSheet {
  codes: CodeRow[]
  totals: { total: number; redeemed: number; available: number }
}

interface CompSnapshot {
  competition: { id: string; code: string; name: string; nameNp: string | null; lifecycle: string }
}

/** Nine accessible-on-dark accent colors — each code gets ONE stable color
 *  derived from the code itself, so cards never shift color when another
 *  code is redeemed and the grid reflows. */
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

/** Stable color pick — hash the CODE text so the same code always wears
 *  the same accent regardless of its position in the grid. */
function colorForCode(code: string) {
  let h = 0
  for (let i = 0; i < code.length; i++) h = (h * 31 + code.charCodeAt(i)) >>> 0
  return CODE_COLORS[h % CODE_COLORS.length]
}

// ---------------------------------------------------------------- page

/**
 * /access-codes — the billboard for the host-generated access codes.
 * Needs a host/owner/presenter session on this machine for the code sheet;
 * everything else is read-only. REDEEMED CODES DISAPPEAR from the grid the
 * moment they are used — the next available code takes their place — and
 * once every code is redeemed the board confirms all schools are in and
 * the Quiz phase is ready.
 */
export default function AccessCodesPage() {
  const { lang } = useLang()
  const me = useMe()
  const [fullscreen, setFullscreen] = useState(false)
  const [authBlocked, setAuthBlocked] = useState(false)

  // deep link: /access-codes?event=<id>
  const [linkedEventId] = useState<string | null>(() => {
    if (typeof window === "undefined") return null
    return new URL(window.location.href).searchParams.get("event")
  })
  const [eventId, setEventId] = useState<string | null>(linkedEventId)

  // public joinable list (no session) — newest event with codes
  const joinPoll = usePolling(
    useCallback(() => apiGet<{ events: JoinEvent[] }>("/api/join"), []),
    { intervalMs: 15000, paused: !!linkedEventId }
  )
  // newest joinable event (derived during render; the microtask schedules
  // the state update without a synchronous effect setState)
  const newestJoin = joinPoll.data?.events[0] ?? null
  if (!eventId && newestJoin) {
    queueMicrotask(() => setEventId(newestJoin.id))
  }
  const joinEvent = joinPoll.data?.events.find((e) => e.id === eventId) ?? null

  // event identity (public snapshot works without a session)
  const snapPoll = usePolling(
    useCallback(
      () => (eventId ? apiGet<CompSnapshot>(`/api/competitions/${eventId}`) : Promise.resolve(null)),
      [eventId]
    ),
    { intervalMs: 15000, paused: !eventId }
  )

  // the code sheet — host/owner/presenter auth; 401/403 → friendly screen
  const codesPoll = usePolling(
    useCallback(() => {
      if (!eventId) return Promise.resolve(null)
      return apiGet<CodesSheet>(`/api/competitions/${eventId}/codes`).catch((e) => {
        if (e instanceof ApiCallError && (e.status === 401 || e.status === 403)) {
          setAuthBlocked(true)
        }
        throw e
      })
    }, [eventId]),
    { intervalMs: 2000, paused: !eventId || authBlocked }
  )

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

  // ---- guards ----
  if (me === "loading") {
    return <AccessCodesShell lang={lang} fullscreen={fullscreen} onFullscreen={toggleFullscreen}><DarkLoading lang={lang} /></AccessCodesShell>
  }
  if (!me || authBlocked) {
    return (
      <AccessCodesShell lang={lang} fullscreen={fullscreen} onFullscreen={toggleFullscreen}>
        <div className="flex flex-1 flex-col items-center justify-center gap-4 px-4 text-center">
          <Ticket className="text-gold/80" size={56} aria-hidden />
          <h2 className="font-editorial max-w-3xl text-3xl font-semibold leading-snug lg:text-4xl">
            {lang === "ne"
              ? "सञ्चालकले पहिले कोड उत्पादन गर्नुपर्छ — यो स्क्रिनले कोड बनिसकेपछि मात्र देखाउँछ।"
              : "The host must generate codes first — this screen shows the event's access codes once the host has created them."}
          </h2>
          <p className="max-w-xl text-sm leading-6 text-ivory/60">
            {lang === "ne"
              ? "(यो यन्त्रमा सञ्चालक / मालिक / प्रस्तोताका रूपमा साइन इन गर्नुहोस्।)"
              : "(Sign in as host/owner/presenter on this machine.)"}
          </p>
          <a
            href="/"
            className="mt-2 inline-flex items-center gap-2 rounded-full border border-gold/40 bg-gold/10 px-5 py-2.5 text-sm font-bold text-gold qs-transition hover:bg-gold/20"
          >
            <LogIn size={15} aria-hidden />
            {lang === "ne" ? "साइन इन पृष्ठमा जानुहोस्" : "Go to the sign-in page"}
          </a>
        </div>
      </AccessCodesShell>
    )
  }
  if (!eventId) {
    const waiting = joinPoll.data === null
    return (
      <AccessCodesShell lang={lang} fullscreen={fullscreen} onFullscreen={toggleFullscreen}>
        {waiting ? (
          <DarkLoading lang={lang} />
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center gap-4 px-4 text-center">
            <Ticket className="text-gold/80" size={56} aria-hidden />
            <h2 className="font-editorial max-w-3xl text-3xl font-semibold leading-snug lg:text-4xl">
              {lang === "ne" ? "खुला कार्यक्रम छैन" : "No open event"}
            </h2>
            <p className="max-w-xl text-sm leading-6 text-ivory/60">
              {lang === "ne"
                ? "सञ्चालकले पहिले कार्यक्रम सिर्जना गरी खोल्नुपर्छ।"
                : "The host must create and open one first."}
            </p>
          </div>
        )}
      </AccessCodesShell>
    )
  }

  const sheet = codesPoll.data
  const compCode = snapPoll.data?.competition.code ?? joinEvent?.code ?? ""
  const compName = (lang === "ne"
    ? (snapPoll.data?.competition.nameNp ?? joinEvent?.nameNp)
    : null) ?? snapPoll.data?.competition.name ?? joinEvent?.name ?? ""

  return (
    <AccessCodesShell
      lang={lang}
      fullscreen={fullscreen}
      onFullscreen={toggleFullscreen}
      header={
        <div className="text-center">
          <h1 className="font-editorial text-4xl font-semibold tracking-tight lg:text-5xl">
            {lang === "ne" ? "पहुँच कोडहरू" : "ACCESS CODES"}
          </h1>
          <p className="mt-2 text-sm font-bold uppercase tracking-[0.22em] text-gold qs-wrap-anywhere">
            {compCode ? `${compCode} · ` : ""}{compName}
          </p>
          {sheet && (
            <p className="qs-clock mt-3 text-lg font-bold text-ivory">
              <span className="text-leaf">{sheet.totals.available}</span>
              <span className="ml-1 text-xs font-semibold uppercase tracking-wide text-ivory/60">
                {lang === "ne" ? "उपलब्ध" : "Available"}
              </span>
              <span className="mx-2 text-ivory/30">·</span>
              <span className="text-gold">{sheet.totals.redeemed}</span>
              <span className="ml-1 text-xs font-semibold uppercase tracking-wide text-ivory/60">
                {lang === "ne" ? "प्रयोग भयो" : "Redeemed"}
              </span>
              <span className="mx-2 text-ivory/30">·</span>
              <span className="text-ivory">{sheet.totals.total}</span>
              <span className="ml-1 text-xs font-semibold uppercase tracking-wide text-ivory/60">
                {lang === "ne" ? "जम्मा" : "Total"}
              </span>
            </p>
          )}
        </div>
      }
    >
      {!sheet ? (
        <DarkLoading lang={lang} />
      ) : sheet.codes.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-4 px-4 text-center">
          <Ticket className="text-gold/80" size={64} aria-hidden />
          <h2 className="font-editorial text-3xl font-semibold lg:text-4xl">
            {lang === "ne" ? "अझ कुनै पहुँच कोड छैन" : "No access codes yet"}
          </h2>
          <p className="max-w-xl text-sm leading-6 text-ivory/60">
            {lang === "ne"
              ? "सञ्चालकले Launch ट्याबबाट विद्यालय सूची आयात गरी कोड उत्पादन गर्छन् — यहाँ तुरुन्तै देखिन्छन्।"
              : "The host imports the school roster and generates codes in the Launch tab — they appear here instantly."}
          </p>
        </div>
      ) : sheet.totals.available === 0 && sheet.totals.redeemed > 0 ? (
        /* every code redeemed — the join phase is complete */
        <div className="flex flex-1 flex-col items-center justify-center gap-5 px-4 text-center">
          <motion.div
            initial={{ scale: 0.7, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ type: "spring", stiffness: 200, damping: 16 }}
            className="flex h-24 w-24 items-center justify-center rounded-full bg-leaf/20"
          >
            <CheckCircle2 className="text-leaf" size={56} aria-hidden />
          </motion.div>
          <h2 className="font-editorial max-w-4xl text-3xl font-semibold leading-snug text-ivory lg:text-5xl">
            {lang === "ne"
              ? "सबै विद्यालय सफलतापूर्वक सामेल भइसकेका छन्।"
              : "All schools have now joined successfully."}
          </h2>
          <p className="max-w-2xl text-base font-semibold text-gold lg:text-lg">
            {lang === "ne"
              ? "हामी क्विज चरणमा जान तयार छौं।"
              : "We are ready to move on to the Quiz phase."}
          </p>
          <p className="qs-clock text-sm text-ivory/60">
            {sheet.totals.redeemed} {lang === "ne" ? "विद्यालय जोडिए" : "schools joined"}
          </p>
        </div>
      ) : (
        /* only AVAILABLE codes: each redeemed code vanishes and the rest
            reflow to take its place (AnimatePresence handles the exit) */
        <ul className="mt-8 flex w-full flex-wrap items-stretch justify-center gap-3">
          <AnimatePresence initial={false}>
            {sheet.codes
              .filter((c) => c.status === "issued")
              .map((c) => (
                <CodeCard key={c.id} row={c} color={colorForCode(c.code)} lang={lang} />
              ))}
          </AnimatePresence>
        </ul>
      )}
    </AccessCodesShell>
  )
}

// ---------------------------------------------------------------- shell (dark projector chrome)

function AccessCodesShell({
  lang, fullscreen, onFullscreen, header, children,
}: {
  lang: "en" | "ne"
  fullscreen: boolean
  onFullscreen: () => void
  header?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <div className="flex min-h-screen flex-col bg-ink text-ivory">
      <header className="sticky top-0 z-20 border-b border-ivory/10 bg-ink/90 backdrop-blur-sm">
        <div className="mx-auto flex h-[60px] w-full max-w-[1800px] items-center gap-4 px-6">
          <Brand light />
          <span className="hidden rounded-full border border-ivory/20 bg-ivory/10 px-3 py-1 text-xs font-bold uppercase tracking-wide text-ivory/80 sm:inline">
            {lang === "ne" ? "कोड प्रोजेक्टर" : "Codes projector"}
          </span>
          <nav className="ml-auto flex items-center gap-2">
            <Button
              variant="outline" size="sm"
              className="rounded-[10px] border-ivory/25 bg-transparent text-ivory hover:bg-ivory/10"
              onClick={onFullscreen}
              aria-label="Toggle fullscreen"
            >
              {fullscreen ? <Minimize aria-hidden /> : <Maximize aria-hidden />}
            </Button>
          </nav>
        </div>
      </header>

      <main className="qs-scroll mx-auto flex w-full max-w-[1800px] flex-1 flex-col overflow-y-auto px-6 py-8">
        {header}
        {children}
        <p className="mt-10 text-center text-sm text-ivory/50">
          {lang === "ne"
            ? "सहभागीहरू: आफ्नो ल्यापटपमा /join खोल्नुहोस् र आफ्नो विद्यालयको कोड मात्र राख्नुहोस् — नाम कोडैबाट चिनिन्छ।"
            : "Participants: open /join on your laptop and enter ONLY your school's code — the school is recognised from it."}
        </p>
      </main>

      {/* modern slim footer (dark variant): glass pill on a gold hairline */}
      <footer className="mt-auto w-full" role="contentinfo">
        <div
          aria-hidden
          className="h-px w-full"
          style={{ background: "linear-gradient(90deg, transparent, rgba(244,181,68,0.6), transparent)" }}
        />
        <div className="mx-auto flex w-full max-w-[1800px] items-center justify-center px-4 py-2">
          <p className="flex items-center gap-2.5 rounded-full border border-gold/40 bg-gold/10 px-4 py-1 backdrop-blur-sm">
            <Image
              src="/brand/barna-book.png"
              alt="Barna mark"
              width={28}
              height={13}
              className="shrink-0 rounded-[3px] object-contain"
              unoptimized
            />
            <span className="text-center text-[10.5px] font-bold tracking-[0.05em] text-ivory/85">
              System imagined & built by Barna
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
      <p className="text-sm">{lang === "ne" ? "कोडहरू लोड हुँदै …" : "Loading codes …"}</p>
    </div>
  )
}

// ---------------------------------------------------------------- code card

function CodeCard({ row, color, lang }: { row: CodeRow; color: { main: string; soft: string }; lang: "en" | "ne" }) {
  // only available codes reach this card — redeemed cards are REMOVED from
  // the grid (AnimatePresence animates the disappearance + reflow). The
  // card wears the code's OWN stable accent: code numerals, edge and halo
  // all in that accent; the school name sits in editorial type beneath.
  return (
    <motion.li
      key={`${row.id}-${row.status}`}
      layout
      initial={{ opacity: 0, y: 14, scale: 0.94 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, scale: 0.85, transition: { duration: 0.3 } }}
      transition={{ duration: 0.35, ease: "easeOut" }}
      className="qs-code-card relative flex w-[240px] min-h-[150px] flex-col items-center justify-center gap-1 rounded-[16px] border border-ivory/10 px-3 py-4 text-center"
      style={{
        background: `linear-gradient(160deg, ${color.soft}, rgba(255,252,244,0.04) 65%), rgba(10,20,28,0.35)`,
        boxShadow: `inset 3px 0 0 0 ${color.main}, 0 1px 2px rgba(0,0,0,0.25)`,
      }}
    >
      {/* the code — the card's headline, in the accent color */}
      <p
        className="qs-clock text-[1.7rem] font-bold tracking-[0.16em] sm:text-[2rem]"
        style={{ color: color.main, textShadow: `0 0 18px ${color.soft}` }}
      >
        {row.code}
      </p>
      {row.schoolName ? (
        /* the school name — bigger than before, editorial, clearly the
           second identity line (never as large as the code) */
        <p
          className="font-editorial qs-wrap-anywhere w-full text-[15px] font-semibold leading-tight text-ivory sm:text-base"
          title={row.schoolName}
        >
          {row.schoolName}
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
    </motion.li>
  )
}
