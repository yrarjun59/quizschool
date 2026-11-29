"use client"

// ============================================================================
// PUBLIC pane — a miniature of the real /display projector surface.
// Dark ink surfaces, gold accents, qs-clock numerals, font-editorial
// headlines. Renders purely from (sceneId, progress) — deterministic.
// ============================================================================

import { GraduationCap, CheckCircle2, Hourglass, Zap, Trophy, Pause, Rocket, Volume2 } from "lucide-react"
import { cn } from "@/lib/utils"
import { Bar, Confetti, Medal, Ring, Stat } from "./bits"
import {
  EVENT,
  FINAL_STANDINGS,
  Q_GORGE,
  Q_RARA,
  RF_DEVGHAT,
  RF_FLOWER,
  RF_ZONES,
  SCHOOLS,
  SCORE_AFTER_Q1,
  fmtClock,
  seg,
  steps,
  type DemoQuestion,
  type PaneProps,
} from "./data"

const LIVE_SCENES = new Set([
  "q1-live", "q1-correct", "q2-wrong", "q2-pass", "q2-timeout", "q2-reveal",
  "rapid-start", "rapid-q1", "rapid-q2", "rapid-q3",
])
const DONE_SCENES = new Set(["finish", "results", "endcard"])

const ZERO_SCORES: Record<string, number> = Object.fromEntries(SCHOOLS.map((s) => [s.code, 0]))

export function PublicPane({ sceneId, p, elapsed, lang }: PaneProps) {
  const np = (en: string, ne: string) => (lang === "ne" ? ne : en)
  const live = LIVE_SCENES.has(sceneId)
  const done = DONE_SCENES.has(sceneId)

  return (
    <div className="relative flex h-full flex-col bg-ink text-ivory">
      {/* event identity band */}
      <div className="relative shrink-0 border-b border-ivory/10 px-4 pb-2.5 pt-3 text-center">
        <p className="text-[10px] font-bold uppercase tracking-[0.25em] text-gold">{EVENT.code}</p>
        <h3 className="font-editorial qs-wrap-anywhere mt-0.5 truncate text-[15px] font-semibold leading-tight lg:text-base">
          {lang === "ne" ? EVENT.nameNp : EVENT.name}
        </h3>
        <span className="absolute right-3 top-3 flex items-center gap-1.5" role="timer">
          <span className={cn("h-1.5 w-1.5 rounded-full", done ? "bg-ivory/40" : live ? "animate-pulse bg-gold" : "bg-gold/70")} aria-hidden />
          <span className={cn("text-[9px] font-bold uppercase tracking-wide", done ? "text-ivory/40" : "text-gold")}>
            {done ? np("समाप्त", "Finished") : live ? np("प्रत्यक्ष", "Live") : np("प्रतीक्षा", "Standby")}
          </span>
          <span className="qs-clock text-[11px] font-bold tabular-nums text-ivory/70">
            +{fmtClock(elapsed / 1000)}
          </span>
        </span>
      </div>

      {/* scene body — remounts per scene for the fade+rise transition */}
      <div key={sceneId} className="qs-demo-scene-in relative flex min-h-0 flex-1 flex-col overflow-hidden px-4 py-3">
        {sceneId === "launch" && <div className="qs-demo-launch-flash pointer-events-none absolute inset-0" aria-hidden />}
        {sceneId === "q2-wrong" && p > 0.4 && <div className="qs-demo-flash-red pointer-events-none absolute inset-0" aria-hidden />}
        <PublicBody sceneId={sceneId} p={p} lang={lang} />
      </div>

      {/* unobtrusive gold band, mirrors the real display */}
      <div className="qs-footer-band mt-auto shrink-0 py-1 text-center text-[10px] tracking-wide">
        System imagined & built by Barna
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ dispatcher */

function PublicBody({ sceneId, p, lang }: { sceneId: string; p: number; lang: "en" | "ne" }) {
  switch (sceneId) {
    case "welcome":
      return <SchoolsBoard p={p} mode="joined" lang={lang} />
    case "ready":
      return <SchoolsBoard p={p} mode="ready" lang={lang} />
    case "codes":
      return <CodesBillboard p={p} lang={lang} />
    case "launch":
      return <LaunchBody p={p} lang={lang} />
    case "q1-live":
      return (
        <NormalStage
          q={Q_GORGE}
          active={SCHOOLS[0]}
          passOrdinal={0}
          secs={Math.ceil(30 * (1 - p))}
          totalSecs={30}
          banner={null}
          scores={ZERO_SCORES}
          lang={lang}
        />
      )
    case "q1-correct":
      return (
        <NormalStage
          q={Q_GORGE}
          active={SCHOOLS[0]}
          passOrdinal={0}
          secs={Math.ceil(8 * (1 - p))}
          totalSecs={30}
          banner={p > 0.25 ? "correct" : null}
          scores={p > 0.25 ? SCORE_AFTER_Q1 : ZERO_SCORES}
          lang={lang}
        />
      )
    case "q2-wrong":
      return (
        <NormalStage
          q={Q_RARA}
          active={SCHOOLS[1]}
          passOrdinal={0}
          secs={Math.ceil(22 * (1 - p))}
          totalSecs={22}
          banner={p > 0.4 ? "wrong" : null}
          scores={SCORE_AFTER_Q1}
          lang={lang}
        />
      )
    case "q2-pass":
      return (
        <NormalStage
          q={Q_RARA}
          active={SCHOOLS[2]}
          passOrdinal={1}
          secs={Math.ceil(14 * (1 - p))}
          totalSecs={14}
          banner={null}
          scores={SCORE_AFTER_Q1}
          lang={lang}
        />
      )
    case "q2-timeout":
      return (
        <NormalStage
          q={Q_RARA}
          active={SCHOOLS[2]}
          passOrdinal={1}
          secs={Math.ceil(5 * (1 - p))}
          totalSecs={5}
          banner={p > 0.5 ? "timeout" : null}
          scores={SCORE_AFTER_Q1}
          lang={lang}
        />
      )
    case "q2-reveal":
      return (
        <NormalStage
          q={Q_RARA}
          active={SCHOOLS[2]}
          passOrdinal={1}
          secs={0}
          totalSecs={5}
          banner="reveal"
          scores={SCORE_AFTER_Q1}
          lang={lang}
        />
      )
    case "rapid-start":
      return <RapidStage q={null} secs={120 - p * 10} pct={0.06} finished={1} lang={lang} />
    case "rapid-q1":
      return <RapidStage q={RF_ZONES} qIndex={1} secs={104 - p * 8} pct={0.28} finished={2} lang={lang} />
    case "rapid-q2":
      return <RapidStage q={RF_FLOWER} qIndex={2} secs={88 - p * 8} pct={0.48} finished={4} lang={lang} />
    case "rapid-q3":
      return <RapidStage q={RF_DEVGHAT} qIndex={3} secs={72 - p * 8} pct={0.68} finished={6} lang={lang} />
    case "finish":
      return <FinishBody lang={lang} />
    case "results":
      return <PodiumBody p={p} lang={lang} />
    case "endcard":
      return <EndCardBody lang={lang} />
    default:
      return null
  }
}

/* ------------------------------------------------------------------ welcome / ready board */

function SchoolsBoard({ p, mode, lang }: { p: number; mode: "joined" | "ready"; lang: "en" | "ne" }) {
  const np = (en: string, ne: string) => (lang === "ne" ? ne : en)
  const count = steps(p, SCHOOLS.length)
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-1 flex-col items-center justify-center text-center">
        {mode === "joined" ? (
          <>
            <Hourglass className="text-gold/80" size={22} aria-hidden />
            <p className="mt-2 text-sm font-semibold text-gold">
              {np("Welcome — the event starts soon.", "स्वागत छ — कार्यक्रम चाँडै सुरु हुन्छ।")}
            </p>
            <p className="mt-1 text-[10px] text-ivory/45">
              {np("Schools appear here as they join.", "विद्यालयहरू सामेल हुँदै गर्दा यहाँ देखिन्छन्।")}
            </p>
          </>
        ) : (
          <>
            <Rocket className="text-gold/80" size={22} aria-hidden />
            <p className="mt-2 text-sm font-semibold text-gold">
              {np("All schools are getting ready …", "सबै विद्यालय तयार हुँदैछन् …")}
            </p>
          </>
        )}
      </div>
      <div className="shrink-0">
        <div className="flex items-baseline justify-between">
          <h4 className="text-[10px] font-bold uppercase tracking-wide text-gold">
            {np("Schools", "विद्यालयहरू")}
          </h4>
          <p className="qs-clock text-sm font-bold">
            {count} <span className="text-ivory/50">/ {SCHOOLS.length}</span>{" "}
            <span className="text-[9px] font-semibold uppercase tracking-wide text-ivory/50">
              {mode === "ready" ? np("ready", "तयार") : np("joined", "सामेल")}
            </span>
          </p>
        </div>
        <ul className="mt-2 grid grid-cols-2 gap-1.5">
          {SCHOOLS.map((s, i) => {
            const visible = i < count
            const isReady = mode === "ready" && visible
            return (
              <li
                key={s.code}
                className={cn(
                  "flex min-h-[34px] items-center gap-1.5 rounded-[10px] border px-2 py-1",
                  visible ? "border-ivory/15 bg-ivory/5" : "border-dashed border-ivory/10 opacity-30"
                )}
              >
                <GraduationCap size={13} className="shrink-0 text-leaf" aria-hidden />
                <span className="min-w-0 flex-1 truncate text-[10.5px] font-semibold">
                  {lang === "ne" ? s.nameNp : s.name}
                </span>
                {isReady ? (
                  <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-leaf px-1.5 py-0.5 text-[8.5px] font-bold text-ivory">
                    <CheckCircle2 size={9} aria-hidden />
                    {np("Ready", "तयार")}
                  </span>
                ) : (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-gold/25 px-1.5 py-0.5 text-[8.5px] font-bold text-gold">
                    <span className="h-1 w-1 rounded-full bg-gold" aria-hidden />
                    {np("Joined", "सामेल")}
                  </span>
                )}
              </li>
            )
          })}
        </ul>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ access codes billboard */

function CodesBillboard({ p, lang }: { p: number; lang: "en" | "ne" }) {
  const np = (en: string, ne: string) => (lang === "ne" ? ne : en)
  const redeemed = steps(p, SCHOOLS.length)
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="shrink-0 text-center">
        <h4 className="font-editorial text-xl font-semibold tracking-tight">
          {np("ACCESS CODES", "पहुँच कोडहरू")}
        </h4>
        <p className="qs-clock mt-1 text-xs font-bold">
          <span className="text-leaf">{redeemed}</span>
          <span className="ml-1 text-[9px] font-semibold uppercase tracking-wide text-ivory/60">{np("redeemed", "प्रयोग भयो")}</span>
          <span className="mx-2 text-ivory/30">·</span>
          <span className="text-gold">{SCHOOLS.length - redeemed}</span>
          <span className="ml-1 text-[9px] font-semibold uppercase tracking-wide text-ivory/60">{np("available", "उपलब्ध")}</span>
          <span className="mx-2 text-ivory/30">·</span>
          <span>{SCHOOLS.length}</span>
          <span className="ml-1 text-[9px] font-semibold uppercase tracking-wide text-ivory/60">{np("total", "जम्मा")}</span>
        </p>
      </div>
      <ul className="mt-3 grid shrink-0 grid-cols-4 gap-1.5">
        {SCHOOLS.map((s, i) => {
          const isRedeemed = i < redeemed
          return (
            <li
              key={s.code}
              className={cn(
                "flex min-h-[74px] flex-col items-center justify-center gap-0.5 rounded-[10px] border-l-[3px] px-1 py-1.5 text-center",
                !isRedeemed && "animate-pulse"
              )}
              style={{ borderLeftColor: s.color.main, background: s.color.soft }}
            >
              <p className="qs-clock text-[10px] font-bold tracking-[0.06em]" style={{ color: s.color.main }}>
                {s.accessCode}
              </p>
              {isRedeemed ? (
                <>
                  <p className="w-full truncate text-[8.5px] font-bold text-ivory">{s.code}</p>
                  <span className="inline-flex items-center gap-0.5 rounded-full bg-leaf px-1.5 py-0.5 text-[8px] font-bold text-ivory">
                    <CheckCircle2 size={8} aria-hidden />
                    {np("Joined", "सामेल")}
                  </span>
                </>
              ) : (
                <span className="mt-0.5 inline-flex items-center rounded-full border border-dashed border-ivory/35 px-1.5 py-0.5 text-[7.5px] font-bold uppercase tracking-wide text-ivory/70">
                  {np("Available", "उपलब्ध")}
                </span>
              )}
            </li>
          )
        })}
      </ul>
      <p className="mt-auto pt-2 text-center text-[9.5px] leading-4 text-ivory/45">
        {np(
          "Participants: open /join, enter your code and your school name.",
          "सहभागीहरू: /join खोल्नुहोस्, कोड र विद्यालयको नाम राख्नुहोस्।"
        )}
      </p>
    </div>
  )
}

/* ------------------------------------------------------------------ launch */

function LaunchBody({ p, lang }: { p: number; lang: "en" | "ne" }) {
  const np = (en: string, ne: string) => (lang === "ne" ? ne : en)
  const started = p > 0.55
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <ul className="grid shrink-0 grid-cols-4 gap-1">
        {SCHOOLS.slice(0, 8).map((s) => (
          <li
            key={s.code}
            className="flex items-center justify-center gap-1 rounded-[8px] border border-leaf/30 bg-leaf/10 px-1 py-1 text-[8.5px] font-bold text-leaf"
          >
            <CheckCircle2 size={9} aria-hidden />
            {s.code}
          </li>
        ))}
      </ul>
      <div className="flex flex-1 flex-col items-center justify-center gap-3 text-center">
        {started ? (
          <>
            <span className="qs-demo-pop inline-flex items-center gap-2 rounded-full bg-leaf px-5 py-2 text-xs font-bold text-ivory">
              <span className="relative flex h-2 w-2" aria-hidden>
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-ivory opacity-60" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-ivory" />
              </span>
              {np("Live · Normal Quiz", "प्रत्यक्ष · सामान्य क्विज")}
            </span>
            <p className="text-[11px] text-ivory/55">
              {np("Turn 1 — Gyanodaya is choosing a question …", "पालो १ — ज्ञानोदय प्रश्न छान्दै …")}
            </p>
          </>
        ) : (
          <>
            <span className="qs-demo-pulse-gold inline-flex items-center gap-2 rounded-full bg-gold px-5 py-2 text-xs font-bold text-ink">
              <Rocket size={13} aria-hidden />
              {np("The event is starting …", "कार्यक्रम सुरु हुँदै …")}
            </span>
            <p className="qs-clock text-sm font-bold text-ivory/80">
              8 <span className="text-[9px] font-semibold uppercase tracking-wide text-ivory/50">/ 8 {np("ready", "तयार")}</span>
            </p>
          </>
        )}
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ normal question stage */

function NormalStage({
  q,
  active,
  passOrdinal,
  secs,
  totalSecs,
  banner,
  scores,
  lang,
}: {
  q: DemoQuestion
  active: (typeof SCHOOLS)[number]
  passOrdinal: number
  secs: number
  totalSecs: number
  banner: null | "correct" | "wrong" | "timeout" | "reveal"
  scores: Record<string, number>
  lang: "en" | "ne"
}) {
  const np = (en: string, ne: string) => (lang === "ne" ? ne : en)
  const ranked = [...SCHOOLS].sort((a, b) => (scores[b.code] ?? 0) - (scores[a.code] ?? 0))
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* badges + countdown ring */}
      <div className="flex shrink-0 items-start justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-leaf px-2.5 py-1 text-[10px] font-bold text-ivory">
            {np("Normal Quiz", "सामान्य क्विज")}
          </span>
          <span className="rounded-full border border-gold/40 bg-gold/10 px-2.5 py-1 text-[10px] font-bold text-gold">
            {q.category}
          </span>
          {passOrdinal > 0 && (
            <span className="rounded-full border border-gold/40 bg-gold/10 px-2.5 py-1 text-[10px] font-bold text-gold">
              {np(`Pass #${passOrdinal}`, `पास #${passOrdinal}`)}
            </span>
          )}
          <span className="qs-clock text-[10px] font-bold text-ivory/55">{q.points} {np("pts", "अङ्क")}</span>
        </div>
        <Ring fraction={banner === "reveal" ? 0 : secs / totalSecs} seconds={secs} size={58} />
      </div>

      {/* center stage */}
      <div className="qs-stage-frame mt-2.5 flex min-h-0 flex-1 flex-col items-center justify-center rounded-[16px] border border-ivory/15 bg-ivory/5 px-4 py-4 text-center">
        <h4 className="font-editorial qs-wrap-anywhere text-[15px] font-semibold leading-snug sm:text-base lg:text-lg">
          {q.prompt}
        </h4>
        <p className="font-np qs-wrap-anywhere mt-1.5 text-[12px] leading-5 text-ivory/65">{q.promptNp}</p>

        {banner === "correct" && (
          <span className="qs-demo-pop mt-3 inline-flex items-center gap-1.5 rounded-full bg-leaf px-4 py-1.5 text-xs font-bold text-ivory">
            <CheckCircle2 size={13} aria-hidden />
            {np("Correct — +10 GYAN", "सही — +१० GYAN")}
          </span>
        )}
        {banner === "wrong" && (
          <span className="qs-demo-pop mt-3 inline-flex items-center rounded-full border border-[#c8102e]/60 bg-[#c8102e]/20 px-4 py-1.5 text-xs font-bold text-[#ff9d97]">
            {np("Wrong — pass pending", "गलत — पास बाँकी")}
          </span>
        )}
        {banner === "timeout" && (
          <span className="qs-demo-pop mt-3 inline-flex items-center rounded-full border border-[#d9827c]/50 bg-[#d9827c]/15 px-4 py-1.5 text-xs font-bold text-[#d9827c]">
            {np("Timeout — auto-pass", "समय सकियो — स्वतः पास")}
          </span>
        )}
        {banner === "reveal" && (
          <>
            <span className="qs-demo-pop mt-3 inline-flex items-center gap-1.5 rounded-full border border-gold/50 bg-gold/15 px-4 py-1.5 text-xs font-bold text-gold">
              <Trophy size={13} aria-hidden />
              {np("Answer revealed", "उत्तर प्रकाशित")}
            </span>
            <p className="mt-2 text-base font-bold text-gold">
              {q.answer} <span className="font-np text-sm text-gold/80">· {q.answerNp}</span>
            </p>
            <p className="mt-1 text-[10px] leading-4 text-ivory/50">{q.explanation}</p>
          </>
        )}
        {banner === null && (
          <p className="mt-2 flex items-center gap-1.5 text-[9.5px] text-ivory/40">
            <Volume2 size={11} aria-hidden />
            {np("Answer reveal only after all passes end.", "सबै पास सकिएपछि मात्र उत्तर प्रकाशित हुन्छ।")}
          </p>
        )}
      </div>

      {/* lower strip */}
      <div className="mt-2.5 grid shrink-0 grid-cols-3 gap-1.5">
        <div className="rounded-[10px] border border-gold/40 bg-gold/10 px-2 py-1.5">
          <p className="text-[8px] font-bold uppercase tracking-wide text-gold">{np("Now answering", "अहिले उत्तर दिँदै")}</p>
          <p className="mt-0.5 truncate text-[11px] font-bold">{lang === "ne" ? active.nameNp : active.name}</p>
        </div>
        <div className="rounded-[10px] border border-ivory/15 bg-ivory/5 px-2 py-1.5 text-center">
          <p className="text-[8px] font-bold uppercase tracking-wide text-ivory/55">{np("Points", "अङ्क")}</p>
          <p className="qs-clock mt-0.5 text-sm font-bold">{q.points}</p>
        </div>
        <div className="rounded-[10px] border border-ivory/15 bg-ivory/5 px-2 py-1.5">
          <p className="text-[8px] font-bold uppercase tracking-wide text-ivory/55">{np("Scoreboard", "स्कोरबोर्ड")}</p>
          <ul className="mt-0.5 flex flex-wrap gap-x-2 gap-y-0.5">
            {ranked.slice(0, 4).map((s) => (
              <li key={s.code} className={cn("qs-clock text-[9px]", (scores[s.code] ?? 0) > 0 ? "font-bold text-gold" : "text-ivory/60")}>
                {s.code} <strong>{scores[s.code] ?? 0}</strong>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ rapid fire stage */

function RapidStage({
  q,
  qIndex,
  secs,
  pct,
  finished,
  lang,
}: {
  q: DemoQuestion | null
  qIndex?: number
  secs: number
  pct: number
  finished: number
  lang: "en" | "ne"
}) {
  const np = (en: string, ne: string) => (lang === "ne" ? ne : en)
  const remainingFrac = secs / 120
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-leaf px-3 py-1 text-[10px] font-bold text-ivory">
          <Zap size={11} aria-hidden />
          {np("RAPID FIRE ROUND", "छिटो प्रश्न चरण")}
        </span>
        <span className="qs-clock text-[10px] font-bold text-ivory/60">
          {q ? np(`Question ${qIndex} / 3`, `प्रश्न ${qIndex} / ३`) : np("Get ready …", "तयार हुनुहोस् …")}
        </span>
      </div>

      {/* the shared set clock + set timer bar */}
      <div className="mt-2.5 shrink-0 text-center">
        <p
          className={cn(
            "qs-clock text-3xl font-bold tabular-nums lg:text-4xl",
            remainingFrac <= 0.2 ? "text-[#d9827c]" : "text-ivory"
          )}
          role="timer"
        >
          {fmtClock(secs)}
        </p>
        <Bar value={remainingFrac} height={7} className="mt-1.5" />
      </div>

      {/* question + options for the hall */}
      <div className="qs-stage-frame mt-2.5 flex min-h-0 flex-1 flex-col rounded-[16px] border border-ivory/15 bg-ivory/5 px-3 py-2.5">
        {q ? (
          <>
            <p className="qs-wrap-anywhere text-center text-[13px] font-semibold leading-snug">{q.prompt}</p>
            <p className="font-np qs-wrap-anywhere mt-0.5 text-center text-[11px] text-ivory/60">{q.promptNp}</p>
            <ul className="mt-auto grid grid-cols-2 gap-1.5 pt-2">
              {q.options.map((o) => (
                <li
                  key={o.id}
                  className="flex items-center gap-1.5 rounded-[10px] border border-ivory/15 bg-ivory/5 px-2 py-1.5"
                >
                  <span className="qs-clock rounded bg-ivory/10 px-1 py-0.5 text-[9px] font-bold text-gold">
                    {o.id.toUpperCase()}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-[11px] font-semibold">{o.text}</span>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center text-center">
            <Zap className="text-gold/80" size={24} aria-hidden />
            <p className="mt-2 text-[12px] font-semibold text-ivory/70">
              {np("10 questions · every school answers at its own pace", "१० प्रश्न · हरेक विद्यालय आफ्नै गतिमा")}
            </p>
          </div>
        )}
      </div>

      {/* aggregate strip */}
      <div className="mt-2.5 grid shrink-0 grid-cols-3 gap-1.5">
        <Stat label={np("Finished", "सम्पन्न")} value={finished} tone="leaf" />
        <Stat label={np("Active", "जारी")} value={SCHOOLS.length - finished} />
        <Stat label={np("Progress", "प्रगति")} value={`${Math.round(pct * 100)}%`} tone="gold" />
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ finish */

function FinishBody({ lang }: { lang: "en" | "ne" }) {
  const np = (en: string, ne: string) => (lang === "ne" ? ne : en)
  return (
    <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-2 text-center">
      <Pause className="text-ivory/50" size={26} aria-hidden />
      <h4 className="font-editorial text-lg font-semibold">
        {np("Event finished", "कार्यक्रम समाप्त")}
      </h4>
      <p className="text-[11px] text-ivory/55">
        {np("Results are being finalized …", "नतिजालाई अन्तिम रूप दिइँदै …")}
      </p>
    </div>
  )
}

/* ------------------------------------------------------------------ results podium */

function PodiumBody({ p, lang }: { p: number; lang: "en" | "ne" }) {
  const np = (en: string, ne: string) => (lang === "ne" ? ne : en)
  const columns = [
    { rank: 2, standing: FINAL_STANDINGS[1], h: 62, rise: seg(p, 0.28, 0.58) },
    { rank: 1, standing: FINAL_STANDINGS[0], h: 92, rise: seg(p, 0.08, 0.42) },
    { rank: 3, standing: FINAL_STANDINGS[2], h: 46, rise: seg(p, 0.48, 0.78) },
  ]
  return (
    <div className="relative flex min-h-0 flex-1 flex-col items-center justify-end text-center">
      {p > 0.55 && <Confetti salt={4} />}
      <Trophy className="shrink-0 text-gold" size={26} aria-hidden />
      <h4 className="font-editorial mt-1 shrink-0 text-lg font-semibold">
        {np("Winners announced", "विजेता घोषणा")}
      </h4>
      <div className="mt-3 flex w-full shrink-0 items-end justify-center gap-2.5">
        {columns.map(({ rank, standing, h, rise }) => (
          <div
            key={rank}
            className="flex w-[30%] flex-col items-center gap-1"
            style={{ opacity: rise, transform: `translateY(${(1 - rise) * 18}px)` }}
          >
            <Medal rank={rank} size={22} />
            <p className="w-full truncate text-[10.5px] font-bold">{standing.code}</p>
            <p className="qs-clock text-sm font-bold text-gold">{standing.total}</p>
            <div
              className={cn(
                "w-full rounded-t-[10px] border border-t-2",
                rank === 1 ? "border-gold/60 bg-gold/20" : rank === 2 ? "border-ivory/30 bg-ivory/10" : "border-[#d9827c]/50 bg-[#d9827c]/15"
              )}
              style={{ height: h }}
            />
          </div>
        ))}
      </div>
      <p className="mt-2.5 shrink-0 text-[9.5px] text-ivory/45">
        {np("5 more schools — full standings on the results sheet", "अरू ५ विद्यालय — पूरा तालिका नतिजा पृष्ठमा")}
      </p>
    </div>
  )
}

/* ------------------------------------------------------------------ end card */

function EndCardBody({ lang }: { lang: "en" | "ne" }) {
  const np = (en: string, ne: string) => (lang === "ne" ? ne : en)
  return (
    <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-2 text-center">
      <p className="text-[9px] font-bold uppercase tracking-[0.35em] text-gold">
        {np("Built by Barna", "बार्नाको निर्माण")}
      </p>
      <h4 className="qs-demo-shimmer-text font-editorial text-3xl font-semibold lg:text-4xl">QuizSchool</h4>
      <p className="text-[12.5px] font-semibold text-ivory/75">
        {np("One hall. Every school. One control centre.", "एउटै हल। हरेक विद्यालय। एउटै नियन्त्रण केन्द्र।")}
      </p>
      <p className="mt-1.5 text-[9.5px] text-ivory/40">
        {np("Replaying the demo …", "डेमो फेरि सुरु हुँदै …")}
      </p>
    </div>
  )
}
