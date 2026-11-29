"use client"

// ============================================================================
// PARTICIPANT pane — Gyanodaya's desk, a miniature of the real /join → /lobby
// participant surface. Warm paper background, leaf/gold/terracotta chips,
// card shadows. Renders purely from (sceneId, progress).
// ============================================================================

import {
  CheckCircle2, XCircle, Hourglass, Megaphone, School, KeyRound, ArrowRight,
  MonitorUp, Volume2, Zap, Trophy, SkipForward, HandMetal, TimerOff, HelpCircle,
} from "lucide-react"
import { cn } from "@/lib/utils"
import { Bar } from "./bits"
import {
  EVENT,
  MY_SCHOOL,
  MY_TALLY,
  Q_GORGE,
  Q_RARA,
  RF_DEVGHAT,
  RF_FLOWER,
  RF_ZONES,
  SCHOOLS,
  fmtClock,
  steps,
  type DemoQuestion,
  type PaneProps,
} from "./data"

export function ParticipantPane({ sceneId, p, lang }: PaneProps) {
  const np = (en: string, ne: string) => (lang === "ne" ? ne : en)
  return (
    <div className="relative flex h-full flex-col bg-paper text-ink">
      {/* desk identity */}
      <div className="shrink-0 border-b border-ink/10 bg-card px-4 pb-2.5 pt-3 text-center">
        <p className="text-[9px] font-bold uppercase tracking-[0.18em] text-leaf">{EVENT.code}</p>
        <h3 className="font-editorial qs-wrap-anywhere mt-0.5 truncate text-[14px] font-semibold leading-tight text-ink lg:text-[15px]">
          {lang === "ne" ? EVENT.nameNp : EVENT.name}
        </h3>
        <div className="mt-1 inline-flex items-center gap-1.5 rounded-full border border-leaf/25 bg-soft-green px-2.5 py-0.5">
          <CheckCircle2 size={10} className="text-leaf" aria-hidden />
          <span className="text-[10px] font-bold text-leaf">
            {lang === "ne" ? MY_SCHOOL.nameNp : MY_SCHOOL.name}
          </span>
        </div>
      </div>

      {/* scene body — remounts per scene for the fade+rise transition */}
      <div key={sceneId} className="qs-demo-scene-in relative flex min-h-0 flex-1 flex-col overflow-hidden px-3.5 py-3">
        {sceneId === "launch" && <div className="qs-demo-launch-flash pointer-events-none absolute inset-0" aria-hidden />}
        <ParticipantBody sceneId={sceneId} p={p} lang={lang} np={np} />
      </div>
    </div>
  )
}

type NP = (en: string, ne: string) => string

/* ------------------------------------------------------------------ dispatcher */

function ParticipantBody({ sceneId, p, lang, np }: { sceneId: string; p: number; lang: "en" | "ne"; np: NP }) {
  switch (sceneId) {
    case "welcome":
      return <JoinBody p={p} lang={lang} np={np} />
    case "codes":
      return <LobbyWaitBody p={p} lang={lang} np={np} />
    case "ready":
      return <ReadyBody p={p} np={np} />
    case "launch":
      return <EventLiveBody np={np} />
    case "q1-live":
      return <MyTurnBody q={Q_GORGE} secs={Math.ceil(30 * (1 - p))} passOrdinal={0} lang={lang} np={np} />
    case "q1-correct":
      return <ReceiptBody np={np} />
    case "q2-wrong":
      return <OtherTurnBody q={Q_RARA} secs={Math.ceil(22 * (1 - p))} active={SCHOOLS[1]} passOrdinal={0} lang={lang} np={np} />
    case "q2-pass":
      return <OtherTurnBody q={Q_RARA} secs={Math.ceil(14 * (1 - p))} active={SCHOOLS[2]} passOrdinal={1} lang={lang} np={np} />
    case "q2-timeout":
      return <WaitingBody
        icon={<Hourglass className="text-secondary-slate/60" size={26} aria-hidden />}
        title={np("This question is closed", "यो प्रश्न समाप्त भयो")}
        note={np("No correct answer — waiting for the host.", "सही उत्तर आएन — सञ्चालकको प्रतीक्षा।")}
      />
    case "q2-reveal":
      return <WaitingBody
        icon={<Megaphone className="text-[#8a6a1f]" size={26} aria-hidden />}
        title={np("Answer revealed — watch the host presentation", "उत्तर प्रकाशित — सञ्चालकको प्रस्तुति हेर्नुहोस्")}
        note={np("The answer is on the public display.", "उत्तर सार्वजनिक स्क्रिनमा छ।")}
      />
    case "rapid-start":
      return <RapidIntroBody p={p} np={np} />
    case "rapid-q1":
      return <RapidDeskBody q={RF_ZONES} qIndex={1} p={p} action="confirm" lang={lang} np={np} />
    case "rapid-q2":
      return <RapidDeskBody q={RF_FLOWER} qIndex={2} p={p} action="pass" lang={lang} np={np} />
    case "rapid-q3":
      return <RapidDeskBody q={RF_DEVGHAT} qIndex={3} p={p} action="confirm" lang={lang} np={np} />
    case "finish":
      return <TallyBody np={np} />
    case "results":
      return <ChampionsBody np={np} />
    case "endcard":
      return <EndCardBody np={np} />
    default:
      return null
  }
}

/* ------------------------------------------------------------------ shared card */

function DeskCard({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("flex min-h-0 flex-1 flex-col rounded-[16px] border border-border bg-card p-4 qs-card-shadow", className)}>
      {children}
    </div>
  )
}

function WaitingBody({ icon, title, note }: { icon: React.ReactNode; title: string; note: string }) {
  return (
    <DeskCard className="items-center justify-center text-center">
      {icon}
      <h4 className="font-editorial qs-wrap-anywhere mt-2.5 text-[15px] font-semibold text-ink">{title}</h4>
      <p className="mt-1.5 text-[11px] leading-4 text-secondary-slate">{note}</p>
    </DeskCard>
  )
}

/* ------------------------------------------------------------------ scene 1: join */

function JoinBody({ p, lang, np }: { p: number; lang: "en" | "ne"; np: NP }) {
  const typed = Math.min(MY_SCHOOL.accessCode.length, Math.max(0, Math.floor((p - 0.06) / 0.062)))
  const nameTyped = p > 0.58
  const joined = p > 0.85

  if (joined) {
    return (
      <DeskCard className="items-center justify-center text-center">
        <span className="flex h-12 w-12 items-center justify-center rounded-full bg-soft-green">
          <School className="text-leaf" size={22} aria-hidden />
        </span>
        <h4 className="font-editorial mt-3 text-base font-semibold text-ink">
          {np("Joined as Gyanodaya", "ज्ञानोदयका रूपमा सामेल")}
        </h4>
        <p className="mt-1.5 text-[11px] text-secondary-slate">
          {np("Waiting for the host — entering the lobby …", "सञ्चालकको प्रतीक्षा — लबीमा जाँदै …")}
        </p>
        <span className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-muted-sand px-3 py-1 text-[10px] font-bold text-secondary-slate">
          <KeyRound size={11} aria-hidden />
          <span className="qs-clock tracking-[0.18em]">{MY_SCHOOL.accessCode}</span>
        </span>
      </DeskCard>
    )
  }

  return (
    <DeskCard>
      <h4 className="text-center font-editorial text-base font-semibold text-ink">
        {np("Join the event", "कार्यक्रममा सामेल हुनुहोस्")}
      </h4>
      <p className="mt-1 text-center text-[10px] text-secondary-slate">
        {np("Enter the access code from the big screen.", "ठूलो स्क्रिनको पहुँच कोड राख्नुहोस्।")}
      </p>

      <div className="mt-3 space-y-2">
        <div>
          <p className="text-[9px] font-bold uppercase tracking-wide text-secondary-slate">
            {np("Event access code", "पहुँच कोड")}
          </p>
          <div className="mt-1 flex h-11 items-center justify-center rounded-[10px] border border-input bg-ivory px-3">
            <span className="qs-clock text-lg font-bold tracking-[0.28em] text-ink">
              {MY_SCHOOL.accessCode.slice(0, typed)}
              {typed < MY_SCHOOL.accessCode.length && (
                <span className="qs-demo-caret ml-0.5 inline-block h-[1.15em] w-[2px] translate-y-[3px] bg-ink" aria-hidden />
              )}
            </span>
          </div>
        </div>
        <div>
          <p className="text-[9px] font-bold uppercase tracking-wide text-secondary-slate">
            {np("School name", "विद्यालयको नाम")}
          </p>
          <div className="mt-1 flex h-10 items-center rounded-[10px] border border-input bg-ivory px-3 text-[12px] text-ink">
            {nameTyped ? (lang === "ne" ? MY_SCHOOL.nameNp : MY_SCHOOL.name) : ""}
          </div>
        </div>
        <button
          type="button"
          className={cn(
            "flex h-10 w-full items-center justify-center gap-1.5 rounded-[10px] text-[13px] font-bold text-ivory",
            nameTyped ? "bg-leaf" : "bg-leaf/40"
          )}
        >
          <ArrowRight size={14} aria-hidden />
          {np("Join", "सामेल")}
        </button>
        <p className="text-center text-[9px] leading-3.5 text-secondary-slate">
          {np("Codes are single-use — one desk per school.", "कोड एक-पटक मात्र — एक विद्यालय एक डेस्क।")}
        </p>
      </div>
    </DeskCard>
  )
}

/* ------------------------------------------------------------------ scene 2: lobby wait */

function LobbyWaitBody({ p, lang, np }: { p: number; lang: "en" | "ne"; np: NP }) {
  const others = steps(p, 4)
  return (
    <DeskCard>
      <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-soft-green">
        <MonitorUp className="text-leaf" size={22} aria-hidden />
      </span>
      <h4 className="font-editorial mt-2.5 text-center text-base font-semibold text-ink">
        {lang === "ne" ? MY_SCHOOL.nameNp : MY_SCHOOL.name}
      </h4>
      <p className="mt-1.5 text-center text-[11px] leading-4 text-secondary-slate">
        {np("Wait for the host to start — questions appear here automatically.", "सञ्चालकले सुरु गर्ने प्रतीक्षामा रहनुहोस् — प्रश्न यहाँ आफैँ देखिन्छन्।")}
      </p>
      <div className="mt-3 rounded-[10px] border border-border bg-ivory px-3 py-2">
        <p className="text-[9px] font-bold uppercase tracking-wide text-secondary-slate">
          {np("Joining the lobby", "लबीमा आउँदै")}
        </p>
        <ul className="mt-1 space-y-1">
          {SCHOOLS.slice(0, 4).map((s, i) => (
            <li key={s.code} className={cn("flex items-center gap-1.5 text-[11px]", i < others ? "opacity-100" : "opacity-30")}>
              <CheckCircle2 size={11} className="shrink-0 text-leaf" aria-hidden />
              <span className="truncate font-semibold text-ink">{lang === "ne" ? s.nameNp : s.name}</span>
              <span className="qs-clock ml-auto shrink-0 text-[9px] font-bold text-secondary-slate">{s.code}</span>
            </li>
          ))}
        </ul>
      </div>
    </DeskCard>
  )
}

/* ------------------------------------------------------------------ scene 3: ready */

function ReadyBody({ p, np }: { p: number; np: NP }) {
  const pressed = p > 0.45
  return (
    <DeskCard className="items-center justify-center text-center">
      {pressed ? (
        <>
          <div className="qs-demo-pop flex w-full items-center justify-center gap-2 rounded-[12px] border border-leaf/40 bg-leaf px-4 py-3 text-[13px] font-bold text-ivory">
            <span className="relative flex h-2.5 w-2.5" aria-hidden>
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-ivory opacity-60" />
              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-ivory" />
            </span>
            {np("Ready — waiting for the host", "तयार — सञ्चालकको प्रतीक्षामा")}
          </div>
          <p className="mt-3 text-[11px] text-secondary-slate">
            {np("8 of 8 schools are ready.", "८ मध्ये ८ विद्यालय तयार छन्।")}
          </p>
        </>
      ) : (
        <>
          <p className="text-[11px] leading-4 text-secondary-slate">
            {np("Tell the host you are set:", "सञ्चालकलाई तयार भएको जानकारी दिनुहोस्:")}
          </p>
          <button
            type="button"
            className={cn(
              "qs-demo-press mt-3 flex h-12 w-full items-center justify-center gap-2 rounded-[10px] border-2 px-4 text-[14px] font-bold",
              "border-gold/60 bg-gold/10 text-[#8a6a1f] animate-pulse"
            )}
          >
            <HandMetal size={16} aria-hidden />
            {np("We are ready", "हामी तयार छौं")}
          </button>
          <p className="mt-2.5 text-[9px] text-secondary-slate">
            {np("You can switch to not-ready until the host launches.", "सञ्चालकले सुरु नगरेसम्म 'तयार छैनौं' फर्कन मिल्छ।")}
          </p>
        </>
      )}
    </DeskCard>
  )
}

/* ------------------------------------------------------------------ scene 4: event live */

function EventLiveBody({ np }: { np: NP }) {
  return (
    <DeskCard className="items-center justify-center text-center">
      <span className="flex h-12 w-12 items-center justify-center rounded-full bg-soft-green">
        <Volume2 className="text-leaf" size={22} aria-hidden />
      </span>
      <h4 className="font-editorial mt-2.5 text-base font-semibold text-ink">
        {np("The event is live", "कार्यक्रम सुरु भयो")}
      </h4>
      <p className="mt-1.5 text-[11px] leading-4 text-secondary-slate">
        {np("Once the host starts the Normal Quiz, questions appear here.", "सञ्चालकले सामान्य क्विज सुरु गरेपछि यहीँ प्रश्न देखिन्छ।")}
      </p>
    </DeskCard>
  )
}

/* ------------------------------------------------------------------ my turn (Q1) */

function MyTurnBody({
  q, secs, passOrdinal, lang, np,
}: { q: DemoQuestion; secs: number; passOrdinal: number; lang: "en" | "ne"; np: NP }) {
  return (
    <DeskCard className="border-2 border-leaf">
      <div className="flex items-center justify-center gap-2 rounded-[10px] border border-gold/50 bg-gold/15 px-3 py-2" role="status">
        <Megaphone size={15} className="shrink-0 text-[#8a6a1f]" aria-hidden />
        <span className="text-center text-[11px] font-bold uppercase tracking-wide text-[#8a6a1f]">
          {np("YOUR TURN — answer verbally", "तपाईंको पालो — आवाजमा उत्तर दिनुहोस्")}
        </span>
      </div>

      <div className="mt-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <span className="rounded-full border border-leaf/30 bg-soft-green px-2 py-0.5 text-[10px] font-bold text-leaf">{q.category}</span>
          {passOrdinal > 0 && (
            <span className="rounded-full border border-gold/40 bg-gold/10 px-2 py-0.5 text-[10px] font-bold text-[#8a6a1f]">
              {np(`Pass #${passOrdinal}`, `पास #${passOrdinal}`)}
            </span>
          )}
        </div>
        <span className="text-[10px] font-semibold text-secondary-slate">{q.points} {np("pts", "अङ्क")}</span>
      </div>

      <div className="flex flex-1 flex-col justify-center text-center">
        <p className="qs-wrap-anywhere mx-auto max-w-[260px] text-[15px] font-semibold leading-relaxed text-ink">{q.prompt}</p>
        <p className="font-np qs-wrap-anywhere mx-auto mt-2 max-w-[240px] text-[12.5px] text-secondary-slate">{q.promptNp}</p>
      </div>

      <div
        className={cn(
          "qs-clock mx-auto inline-flex items-baseline rounded-[12px] border px-5 py-1.5 text-2xl font-bold tabular-nums",
          secs <= 10 ? "border-destructive/40 bg-destructive/10 text-destructive" : "border-leaf/30 bg-soft-green text-leaf"
        )}
        role="timer"
      >
        {fmtClock(secs)}
      </div>
      <p className="mt-2 text-center text-[9px] leading-3.5 text-secondary-slate">
        {np("Answers are given verbally — the host records the verdict.", "उत्तर आवाजमा दिइन्छ — सञ्चालकले निर्णय रेकर्ड गर्छन्।")}
      </p>
    </DeskCard>
  )
}

/* ------------------------------------------------------------------ receipt (Q1 correct) */

function ReceiptBody({ np }: { np: NP }) {
  return (
    <DeskCard className="items-center justify-center text-center">
      <div className="qs-demo-pop flex w-full items-center justify-center gap-2 rounded-[12px] border border-leaf/40 bg-soft-green px-4 py-3">
        <CheckCircle2 size={18} className="text-leaf" aria-hidden />
        <span className="text-[13px] font-bold text-leaf">
          {np("Correct — +10 points", "सही — +१० अङ्क")}
        </span>
      </div>
      <ul className="mt-3 grid w-full grid-cols-3 gap-1.5">
        {[
          { label: np("Questions", "प्रश्न"), value: 1, icon: HelpCircle, color: "text-ink" },
          { label: np("Correct", "सही"), value: 1, icon: CheckCircle2, color: "text-leaf" },
          { label: np("Score", "स्कोर"), value: 10, icon: Trophy, color: "text-leaf" },
        ].map((c) => (
          <li key={c.label} className="rounded-[10px] border border-border bg-ivory px-2 py-1.5 text-center">
            <span className={cn("qs-clock block text-lg font-bold leading-6", c.color)}>{c.value}</span>
            <span className="mt-0.5 flex items-center justify-center gap-1 text-[8.5px] font-semibold uppercase tracking-wide text-secondary-slate">
              <c.icon size={9} className={c.color} aria-hidden /> {c.label}
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-2.5 text-[10px] text-secondary-slate">
        {np("The scoreboard on the big display updated too.", "ठूलो स्क्रिनको स्कोरबोर्ड पनि अपडेट भयो।")}
      </p>
    </DeskCard>
  )
}

/* ------------------------------------------------------------------ another school's turn (Q2) */

function OtherTurnBody({
  q, secs, active, passOrdinal, lang, np,
}: {
  q: DemoQuestion
  secs: number
  active: (typeof SCHOOLS)[number]
  passOrdinal: number
  lang: "en" | "ne"
  np: NP
}) {
  return (
    <DeskCard>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="rounded-full bg-muted-sand px-3 py-1 text-[11px] font-bold text-secondary-slate">
            {active.code} {np("is answering", "उत्तर दिँदै")}
          </span>
          {passOrdinal > 0 && (
            <span className="rounded-full border border-gold/40 bg-gold/10 px-2 py-0.5 text-[10px] font-bold text-[#8a6a1f]">
              {np(`Pass #${passOrdinal}`, `पास #${passOrdinal}`)}
            </span>
          )}
        </div>
        <span className="text-[10px] font-semibold text-secondary-slate">{q.points} {np("pts", "अङ्क")}</span>
      </div>

      <div className="flex flex-1 flex-col justify-center text-center">
        <p className="qs-wrap-anywhere mx-auto max-w-[260px] text-[15px] font-semibold leading-relaxed text-ink">{q.prompt}</p>
        <p className="font-np qs-wrap-anywhere mx-auto mt-2 max-w-[240px] text-[12.5px] text-secondary-slate">{q.promptNp}</p>
      </div>

      <div
        className={cn(
          "qs-clock mx-auto inline-flex items-baseline rounded-[12px] border px-5 py-1.5 text-2xl font-bold tabular-nums",
          secs <= 10 ? "border-destructive/40 bg-destructive/10 text-destructive" : "border-leaf/30 bg-soft-green text-leaf"
        )}
        role="timer"
      >
        {fmtClock(secs)}
      </div>
      <p className="mt-2 text-center text-[9px] leading-3.5 text-secondary-slate">
        {np("Your turn will come — stay ready.", "तपाईंको पालो आउँछ — तयार रहनुहोस्।")}
      </p>
    </DeskCard>
  )
}

/* ------------------------------------------------------------------ rapid fire intro */

function RapidIntroBody({ p, np }: { p: number; np: NP }) {
  const secs = 120 - p * 10
  return (
    <DeskCard className="items-center justify-center text-center">
      <span className="inline-flex items-center gap-1.5 rounded-full bg-leaf px-4 py-1.5 text-[12px] font-bold text-ivory">
        <Zap size={13} aria-hidden />
        {np("Rapid Fire", "छिटो प्रश्न")}
      </span>
      <p
        className={cn(
          "qs-clock mt-4 text-4xl font-bold tabular-nums",
          secs / 120 <= 0.2 ? "text-destructive" : "text-leaf"
        )}
        role="timer"
      >
        {fmtClock(secs)}
      </p>
      <Bar value={secs / 120} height={8} className="mt-3 max-w-[240px] bg-muted-sand" barClassName="bg-leaf" />
      <p className="mt-4 text-[11px] leading-4 text-secondary-slate">
        {np("10 questions · select then confirm · no going back", "१० प्रश्न · छनोट त्यसपछि पुष्टि · फर्किन मिल्दैन")}
      </p>
    </DeskCard>
  )
}

/* ------------------------------------------------------------------ rapid fire desk */

function RapidDeskBody({
  q, qIndex, p, action, lang, np,
}: {
  q: DemoQuestion
  qIndex: number
  p: number
  action: "confirm" | "pass"
  lang: "en" | "ne"
  np: NP
}) {
  const selectAt = action === "pass" ? 0.28 : 0.22
  const selected = p > selectAt ? q.options.findIndex((_, i) => i === (qIndex === 1 ? 1 : qIndex === 2 ? 0 : 2)) : -1
  const committed = p > (action === "pass" ? 0.55 : 0.5)
  const secs = qIndex === 1 ? 104 - p * 8 : qIndex === 2 ? 88 - p * 8 : 72 - p * 8
  const isPass = action === "pass"

  return (
    <DeskCard>
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <span className="rounded-full bg-leaf px-2.5 py-1 text-[10px] font-bold text-ivory">
            {np("Rapid Fire", "छिटो प्रश्न")}
          </span>
          <span className="text-[10px] font-semibold text-secondary-slate">
            {np(`Question ${qIndex}/3`, `प्रश्न ${qIndex}/३`)}
          </span>
        </div>
        <span
          className={cn(
            "qs-clock rounded-[10px] border px-2.5 py-1 text-lg font-bold tabular-nums",
            secs / 120 <= 0.2 ? "border-destructive/40 bg-destructive/10 text-destructive" : "border-leaf/30 bg-soft-green text-leaf"
          )}
          role="timer"
        >
          {fmtClock(secs)}
        </span>
      </div>

      <Bar value={(qIndex - 1) / 3} height={5} className="mt-2 bg-muted-sand" barClassName="bg-leaf" />

      <div className="flex flex-1 flex-col justify-center">
        <p className="qs-wrap-anywhere text-center text-[14px] font-semibold leading-snug text-ink">{q.prompt}</p>
        <p className="font-np qs-wrap-anywhere mt-1 text-center text-[11.5px] text-secondary-slate">{q.promptNp}</p>
      </div>

      <ul className="grid grid-cols-2 gap-1.5">
        {q.options.map((o, i) => (
          <li
            key={o.id}
            className={cn(
              "flex items-center gap-1.5 rounded-[10px] border-2 px-2.5 py-2 text-left text-[12px] font-semibold",
              i === selected
                ? "border-leaf bg-soft-green text-ink ring-2 ring-leaf/40"
                : "border-border bg-ivory text-ink"
            )}
          >
            <span className="qs-clock rounded bg-muted-sand px-1 py-0.5 text-[9px] font-bold text-leaf">
              {o.id.toUpperCase()}
            </span>
            <span className="min-w-0 flex-1 truncate">{lang === "ne" ? o.textNp : o.text}</span>
          </li>
        ))}
      </ul>

      {committed ? (
        <div
          className={cn(
            "qs-demo-pop mt-2.5 flex items-center justify-center gap-2 rounded-[10px] border px-3 py-2.5",
            isPass ? "border-gold/50 bg-gold/10" : "border-leaf/40 bg-soft-green"
          )}
          role="status"
        >
          {isPass ? (
            <SkipForward size={15} className="text-[#8a6a1f]" aria-hidden />
          ) : (
            <CheckCircle2 size={15} className="text-leaf" aria-hidden />
          )}
          <span className={cn("text-[12px] font-bold", isPass ? "text-[#8a6a1f]" : "text-leaf")}>
            {isPass ? np("Pass recorded", "पास अभिलिखित") : np("Recorded", "अभिलिखित")}
          </span>
        </div>
      ) : (
        <div className="mt-2.5 flex gap-2">
          <button
            type="button"
            className={cn(
              "h-10 flex-1 rounded-[10px] text-[12px] font-bold",
              selected >= 0 ? "bg-leaf text-ivory" : "bg-leaf/40 text-ivory"
            )}
          >
            {np("Confirm", "पुष्टि")}
          </button>
          <button
            type="button"
            className="h-10 rounded-[10px] border-2 border-gold/60 bg-gold/10 px-3 text-[12px] font-bold text-[#8a6a1f]"
          >
            {np("Pass", "पास")}
          </button>
        </div>
      )}
      <p className="mt-1.5 text-center text-[8.5px] leading-3 text-secondary-slate">
        {np("Tap an option, then Confirm — no going back.", "विकल्प छान्नुहोस्, त्यसपछि पुष्टि — फर्किन मिल्दैन।")}
      </p>
    </DeskCard>
  )
}

/* ------------------------------------------------------------------ tally (finish) */

function TallyBody({ np }: { np: NP }) {
  const cells = [
    { label: np("Correct", "सही"), value: MY_TALLY.correct, color: "text-leaf", icon: CheckCircle2 },
    { label: np("Wrong", "गलत"), value: MY_TALLY.wrong, color: "text-destructive", icon: XCircle },
    { label: np("Passed", "पास"), value: MY_TALLY.passed, color: "text-[#8a6a1f]", icon: SkipForward },
    { label: np("Left", "छाडिएको"), value: MY_TALLY.left, color: "text-secondary-slate", icon: TimerOff },
  ]
  return (
    <DeskCard>
      <h4 className="text-center font-editorial text-[15px] font-semibold text-ink">
        {np("Your Rapid Fire round", "तपाईंको छिटो प्रश्न राउन्ड")}
      </h4>
      <ul className="mt-3 grid grid-cols-4 gap-1.5">
        {cells.map((c) => (
          <li key={c.label} className="rounded-[10px] border border-border bg-ivory px-1.5 py-2.5 text-center">
            <span className={cn("qs-clock block text-xl font-bold", c.color)}>{c.value}</span>
            <span className="mt-0.5 flex items-center justify-center gap-0.5 text-[7.5px] font-semibold uppercase tracking-wide text-secondary-slate">
              <c.icon size={8} className={c.color} aria-hidden /> {c.label}
            </span>
          </li>
        ))}
      </ul>
      <div className="mt-2 rounded-[10px] border border-leaf/30 bg-soft-green/50 px-3 py-2.5 text-center">
        <span className="qs-clock text-2xl font-bold text-leaf">{MY_TALLY.eventScore}</span>
        <span className="ml-2 text-[9px] font-semibold uppercase tracking-wide text-secondary-slate">
          {np("event score", "कुल अङ्क")}
        </span>
      </div>
      <p className="mt-2.5 text-center text-[9px] leading-3.5 text-secondary-slate">
        {np("Official scoring appears when the host releases results.", "आधिकारिक अङ्क सञ्चालकले नतिजा प्रकाशित गरेपछि देखिन्छ।")}
      </p>
    </DeskCard>
  )
}

/* ------------------------------------------------------------------ champions (results) */

function ChampionsBody({ np }: { np: NP }) {
  return (
    <DeskCard className="items-center justify-center text-center">
      <Trophy className="text-gold" size={30} aria-hidden />
      <h4 className="font-editorial mt-2 text-lg font-semibold text-ink">
        {np("Champions — 1st place", "विजेता — पहिलो स्थान")}
      </h4>
      <p className="qs-clock mt-1.5 text-3xl font-bold text-leaf">{MY_TALLY.eventScore}</p>
      <p className="mt-1 text-[10px] font-semibold uppercase tracking-wide text-secondary-slate">
        {np("final points", "अन्तिम अङ्क")}
      </p>
      <p className="mt-3 text-[11px] leading-4 text-secondary-slate">
        {np("The full podium is on the public display.", "पूरा पोडियम सार्वजनिक स्क्रिनमा छ।")}
      </p>
    </DeskCard>
  )
}

/* ------------------------------------------------------------------ end card */

function EndCardBody({ np }: { np: NP }) {
  return (
    <DeskCard className="items-center justify-center bg-card text-center">
      <p className="text-[9px] font-bold uppercase tracking-[0.3em] text-[#8a6a1f]">
        {np("Built by Barna", "बार्नाको निर्माण")}
      </p>
      <h4 className="qs-demo-shimmer-text font-editorial mt-1 text-2xl font-semibold">QuizSchool</h4>
      <p className="mt-1.5 text-[11.5px] font-semibold text-secondary-slate">
        {np("One hall. Every school. One control centre.", "एउटै हल। हरेक विद्यालय। एउटै नियन्त्रण केन्द्र।")}
      </p>
      <p className="mt-2 text-[9px] text-secondary-slate/70">
        {np("The demo loops back to the welcome board.", "डेमो स्वागत बोर्डमा फर्किन्छ।")}
      </p>
    </DeskCard>
  )
}
