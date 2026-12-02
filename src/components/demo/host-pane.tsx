"use client"

// ============================================================================
// HOST pane — a miniature of the real host console: Launch Center checklist,
// Normal Quiz cockpit with the verdict bar, Rapid Fire monitor and the
// results release. Cards on paper, checklist rows, leaf/gold/crimson buttons.
// Renders purely from (sceneId, progress).
// ============================================================================

import {
  Activity, CheckCircle2, XCircle, Rocket, Users, KeyRound, Eye, Zap, FileText,
  Forward, AlarmClock, ArrowRightCircle, Ban, Trophy, Square, Archive, ListChecks,
  Wifi, Clock, Play,
} from "lucide-react"
import { cn } from "@/lib/utils"
import { Bar } from "./bits"
import {
  EVENT,
  FINAL_STANDINGS,
  MY_SCHOOL,
  Q_GORGE,
  Q_RARA,
  SCHOOLS,
  SCORE_AFTER_Q1,
  seg,
  steps,
  type DemoQuestion,
  type PaneProps,
} from "./data"

const TABS = [
  { id: "launch", label: { en: "Launch", ne: "सुरु" } },
  { id: "cockpit", label: { en: "Cockpit", ne: "ककपिट" } },
  { id: "rapid", label: { en: "Rapid Fire", ne: "छिटो प्रश्न" } },
  { id: "results", label: { en: "Results", ne: "नतिजा" } },
] as const

type TabId = (typeof TABS)[number]["id"]

function tabFor(sceneId: string): TabId {
  if (["welcome", "codes", "ready", "launch"].includes(sceneId)) return "launch"
  if (sceneId.startsWith("q1") || sceneId.startsWith("q2")) return "cockpit"
  if (sceneId.startsWith("rapid")) return "rapid"
  return "results"
}

export function HostPane({ sceneId, p, lang }: PaneProps) {
  const np = (en: string, ne: string) => (lang === "ne" ? ne : en)
  const activeTab = tabFor(sceneId)
  return (
    <div className="relative flex h-full flex-col bg-paper text-ink">
      {/* console header + tab strip */}
      <div className="shrink-0 border-b border-ink/10 bg-card px-3 pb-0 pt-2.5">
        <div className="flex items-center gap-2">
          <span className="flex h-6 w-6 items-center justify-center rounded-[7px] bg-ink">
            <Rocket size={12} className="text-gold" aria-hidden />
          </span>
          <div className="min-w-0">
            <p className="truncate text-[11px] font-bold leading-tight text-ink">
              {np("Host console", "सञ्चालक कन्सोल")}
            </p>
            <p className="text-[8.5px] font-semibold uppercase tracking-wide text-secondary-slate">
              {EVENT.code} · {np("owner · host", "मालिक · सञ्चालक")}
            </p>
          </div>
        </div>
        <nav className="mt-2 flex gap-1" aria-label={np("console tabs", "कन्सोल ट्याब")}>
          {TABS.map((t) => (
            <span
              key={t.id}
              className={cn(
                "rounded-t-[8px] border border-b-0 px-2 py-1 text-[9.5px] font-bold",
                t.id === activeTab
                  ? "border-ink/15 bg-ink text-ivory"
                  : "border-transparent bg-muted-sand/60 text-secondary-slate"
              )}
              aria-current={t.id === activeTab ? "page" : undefined}
            >
              {lang === "ne" ? t.label.ne : t.label.en}
            </span>
          ))}
        </nav>
      </div>

      {/* scene body — remounts per scene for the fade+rise transition */}
      <div key={sceneId} className="qs-demo-scene-in relative flex min-h-0 flex-1 flex-col overflow-hidden bg-soft-green/40 p-3">
        {sceneId === "launch" && <div className="qs-demo-launch-flash pointer-events-none absolute inset-0" aria-hidden />}
        <HostBody sceneId={sceneId} p={p} lang={lang} np={np} />
      </div>
    </div>
  )
}

type NP = (en: string, ne: string) => string

/* ------------------------------------------------------------------ dispatcher */

function HostBody({ sceneId, p, lang, np }: { sceneId: string; p: number; lang: "en" | "ne"; np: NP }) {
  switch (sceneId) {
    case "welcome":
      return <ChecklistBody p={p} np={np} />
    case "codes":
      return <CodesBody p={p} np={np} />
    case "ready":
      return <ReadyTableBody p={p} np={np} />
    case "launch":
      return <LaunchBody p={p} np={np} />
    case "q1-live":
      return <CockpitBody q={Q_GORGE} turnLabel={np("Turn 1 · GYAN", "पालो १ · GYAN")} p={p} pressed={null} np={np} />
    case "q1-correct":
      return <CockpitBody q={Q_GORGE} turnLabel={np("Turn 1 · GYAN", "पालो १ · GYAN")} p={p} pressed="correct" np={np} showScores />
    case "q2-wrong":
      return <CockpitBody q={Q_RARA} turnLabel={np("Turn 2 · EVER", "पालो २ · EVER")} p={p} pressed="wrong" np={np} showScores passPending />
    case "q2-pass":
      return <CockpitBody q={Q_RARA} turnLabel={np("Turn 2 · ANNA · Pass #1", "पालो २ · ANNA · पास #१")} p={p} pressed={null} np={np} showScores />
    case "q2-timeout":
      return <TimeoutBody p={p} np={np} />
    case "q2-reveal":
      return <RevealBody p={p} np={np} />
    case "rapid-start":
      return <RapidStartBody p={p} np={np} />
    case "rapid-q1":
      return <RapidProgressBody answered={3} note={np("each school answers in its own order", "हरेक विद्यालय आफ्नै क्रममा उत्तर दिन्छ")} np={np} />
    case "rapid-q2":
      return <RapidProgressBody answered={5} note={np("time still on the clock", "समय बाँकी नै छ")} np={np} />
    case "rapid-q3":
      return <RapidProgressBody answered={6} note={np("GYAN has finished its set", "GYAN ले आफ्नो सेट सक्यो")} highlightGyan done={6} np={np} />
    case "finish":
      return <FinishBody p={p} np={np} />
    case "results":
      return <ResultsBody p={p} lang={lang} np={np} />
    case "endcard":
      return <EndCardBody np={np} />
    default:
      return null
  }
}

/* ------------------------------------------------------------------ shared bits */

function Card({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("rounded-[14px] border border-border bg-card p-3 qs-card-shadow", className)}>{children}</div>
  )
}

/** The host verdict bar — mirrors the real cockpit's single-command steering. */
function VerdictBar({ pressed, dimmed }: { pressed?: "correct" | "wrong" | null; dimmed?: boolean }) {
  const btn = "flex h-9 flex-1 items-center justify-center gap-1 rounded-[10px] border text-[11px] font-bold"
  return (
    <div className={cn("flex flex-wrap items-center gap-1.5", dimmed && "opacity-45")}>
      <span className={cn(btn, pressed === "correct" ? "qs-demo-press bg-leaf text-ivory" : "bg-leaf text-ivory")}>
        <CheckCircle2 size={13} aria-hidden /> सही
      </span>
      <span
        className={cn(
          btn,
          "border-destructive/50 text-destructive",
          pressed === "wrong" && "qs-demo-press bg-destructive text-ivory"
        )}
      >
        <XCircle size={13} aria-hidden /> गलत
      </span>
      <span className={cn(btn, "border-gold/60 bg-gold/10 text-[#8a6a1f]")}>
        <ArrowRightCircle size={13} aria-hidden /> पास
      </span>
      <span className={cn(btn, "border-input bg-ivory text-secondary-slate")}>
        <AlarmClock size={13} aria-hidden /> समय
      </span>
      <span className={cn(btn, "w-9 flex-none border-input bg-ivory text-secondary-slate")} aria-label="void">
        <Ban size={13} aria-hidden />
      </span>
    </div>
  )
}

/* ------------------------------------------------------------------ scene 1: checklist */

function ChecklistBody({ p, np }: { p: number; np: NP }) {
  const items = [
    { label: np("Question banks", "प्रश्न बैंक"), detail: "24 + 10", at: 0.18 },
    { label: np("Rulebook approved", "नियमावली स्वीकृत"), detail: "v3", at: 0.38 },
    { label: np("Engine approvals", "इन्जिन स्वीकृति"), detail: "normal + rapid", at: 0.58 },
    { label: np("Access codes issued", "पहुँच कोड जारी"), detail: "8", at: 0.78 },
  ]
  const connected = steps(p, SCHOOLS.length)
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2.5">
      <div className="grid shrink-0 grid-cols-4 gap-1.5">
        {[
          { icon: Activity, label: np("Service", "सेवा"), value: "UP" },
          { icon: Wifi, label: np("Conn.", "जडान"), value: `${connected}/8` },
          { icon: Users, label: np("Ready", "तयार"), value: "0/8" },
          { icon: KeyRound, label: np("Ack", "पुष्टि"), value: `${connected}/8` },
        ].map((h) => (
          <div key={h.label} className="rounded-[10px] border border-border bg-card px-2 py-1.5 qs-card-shadow">
            <p className="flex items-center gap-1 text-[8px] font-bold uppercase tracking-wide text-secondary-slate">
              <h.icon size={9} aria-hidden /> {h.label}
            </p>
            <p className="qs-clock mt-0.5 text-sm font-bold text-leaf">{h.value}</p>
          </div>
        ))}
      </div>

      <Card className="flex min-h-0 flex-1 flex-col">
        <p className="flex items-center gap-1.5 text-[11px] font-bold text-ink">
          <ListChecks size={13} className="text-leaf" aria-hidden />
          {np("Launch checklist", "सुरु सूची")}
        </p>
        <ul className="mt-2 flex-1 space-y-1.5">
          {items.map((it) => {
            const done = p > it.at
            return (
              <li
                key={it.label}
                className={cn(
                  "flex items-center gap-2 rounded-[10px] border px-2.5 py-1.5",
                  done ? "border-leaf/40 bg-soft-green/60" : "border-border bg-ivory"
                )}
              >
                {done ? (
                  <CheckCircle2 size={14} className="shrink-0 text-leaf" aria-hidden />
                ) : (
                  <Clock size={14} className="shrink-0 animate-pulse text-gold" aria-hidden />
                )}
                <span className="min-w-0 flex-1 truncate text-[11.5px] font-semibold text-ink">{it.label}</span>
                <span className="qs-clock shrink-0 text-[9.5px] font-bold text-secondary-slate">{it.detail}</span>
                {done && <span className="shrink-0 text-[9px] font-bold text-leaf">✓</span>}
              </li>
            )
          })}
        </ul>
        <button
          type="button"
          className="mt-2.5 flex h-10 w-full items-center justify-center gap-1.5 rounded-[10px] bg-leaf/40 text-[12px] font-bold text-ivory"
        >
          <Rocket size={13} aria-hidden />
          {np("Launch event", "कार्यक्रम सुरु")}
        </button>
        <p className="mt-1 text-center text-[8.5px] text-secondary-slate">
          {np("Unlocks when the checklist passes and all schools are ready.", "सूची पूरा भएर सबै तयार भएपछि मात्र खुल्छ।")}
        </p>
      </Card>
    </div>
  )
}

/* ------------------------------------------------------------------ scene 2: codes */

function CodesBody({ p, np }: { p: number; np: NP }) {
  const redeemed = steps(p, SCHOOLS.length)
  const audit = Math.min(3, Math.floor(p * 4))
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2.5">
      <Card className="shrink-0">
        <div className="flex items-center justify-between">
          <p className="flex items-center gap-1.5 text-[11px] font-bold text-ink">
            <KeyRound size={13} className="text-leaf" aria-hidden />
            {np("Access codes", "पहुँच कोड")}
          </p>
          <p className="qs-clock text-[11px] font-bold text-secondary-slate">
            <span className="text-leaf">{redeemed}</span>/8 {np("redeemed", "बुझाइयो")}
          </p>
        </div>
        <ul className="mt-2 grid grid-cols-2 gap-1">
          {SCHOOLS.map((s, i) => {
            const done = i < redeemed
            return (
              <li
                key={s.code}
                className={cn(
                  "flex items-center justify-between gap-1 rounded-[8px] border px-1.5 py-1",
                  done ? "border-leaf/40 bg-soft-green/60" : "border-border bg-ivory"
                )}
              >
                <span className="qs-clock text-[9.5px] font-bold tracking-[0.08em] text-ink">{s.accessCode}</span>
                <span className={cn("text-[8px] font-bold", done ? "text-leaf" : "text-secondary-slate/70")}>
                  {done ? `${s.code} ✓` : np("issued", "जारी")}
                </span>
              </li>
            )
          })}
        </ul>
      </Card>

      <Card className="flex min-h-0 flex-1 flex-col">
        <p className="text-[11px] font-bold text-ink">{np("Recent activity", "हालको गतिविधि")}</p>
        <ul className="mt-1.5 flex-1 space-y-1">
          {[
            { code: MY_SCHOOL.code, at: 0.2 },
            { code: SCHOOLS[1].code, at: 0.5 },
            { code: SCHOOLS[2].code, at: 0.8 },
          ].map((a, i) => {
            const shown = audit > i
            return (
              <li
                key={a.code}
                className={cn(
                  "flex items-center gap-1.5 text-[10.5px]",
                  shown ? "opacity-100" : "opacity-25"
                )}
              >
                <CheckCircle2 size={11} className={cn(shown ? "text-leaf" : "text-secondary-slate/40")} aria-hidden />
                <span className="qs-clock font-bold text-ink">{a.code}</span>
                <span className="truncate text-secondary-slate">
                  {np("redeemed its access code", "ले आफ्नो पहुँच कोड बुझायो")}
                </span>
              </li>
            )
          })}
        </ul>
        <p className="text-[8.5px] leading-3.5 text-secondary-slate">
          {np("Codes are single-use; the host can revoke or replace a device.", "कोड एक-पटक प्रयोग हुन्छ; सञ्चालकले डिभाइस फेर्न सक्छ।")}
        </p>
      </Card>
    </div>
  )
}

/* ------------------------------------------------------------------ scene 3: ready table */

function ReadyTableBody({ p, np }: { p: number; np: NP }) {
  const ready = steps(p, SCHOOLS.length)
  const all = ready >= SCHOOLS.length
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2.5">
      <Card className="flex min-h-0 flex-1 flex-col">
        <p className="flex items-center justify-between text-[11px] font-bold text-ink">
          <span className="flex items-center gap-1.5">
            <Users size={13} className="text-leaf" aria-hidden />
            {np("School status", "विद्यालय अवस्था")}
          </span>
          <span className="qs-clock text-secondary-slate">{ready}/8</span>
        </p>
        <ul className="qs-scroll mt-2 flex-1 space-y-1 overflow-y-auto pr-0.5">
          {SCHOOLS.map((s, i) => {
            const isReady = i < ready
            return (
              <li
                key={s.code}
                className={cn(
                  "flex items-center gap-2 rounded-[8px] border px-2 py-1",
                  isReady ? "border-leaf/30 bg-soft-green/50" : "border-border bg-ivory"
                )}
              >
                <span className="qs-clock w-9 shrink-0 text-[9.5px] font-bold text-ink">{s.code}</span>
                <span className="min-w-0 flex-1 truncate text-[10px] text-secondary-slate">{s.name}</span>
                <span className="flex h-2 w-2 shrink-0" aria-hidden>
                  <span className="h-2 w-2 rounded-full bg-leaf" />
                </span>
                {isReady ? (
                  <span className="shrink-0 text-[9px] font-bold text-leaf">✓ {np("ready", "तयार")}</span>
                ) : (
                  <span className="shrink-0 text-[9px] font-semibold text-secondary-slate/60">{np("waiting", "प्रतीक्षा")}</span>
                )}
              </li>
            )
          })}
        </ul>
      </Card>
      <Card className="shrink-0">
        <button
          type="button"
          className={cn(
            "flex h-10 w-full items-center justify-center gap-1.5 rounded-[10px] text-[12px] font-bold",
            all ? "bg-leaf text-ivory" : "bg-leaf/40 text-ivory"
          )}
        >
          <Rocket size={13} aria-hidden />
          {np("Launch event", "कार्यक्रम सुरु")}
        </button>
        <p className="mt-1 text-center text-[8.5px] text-secondary-slate">
          {all
            ? np("All 8 schools ready — the gate is open.", "सबै ८ विद्यालय तयार — गेट खुला छ।")
            : np("Waiting for the remaining schools …", "बाँकी विद्यालयको प्रतीक्षा …")}
        </p>
      </Card>
    </div>
  )
}

/* ------------------------------------------------------------------ scene 4: launch + round choice */

function LaunchBody({ p, np }: { p: number; np: NP }) {
  const pressed = p > 0.3
  const dialogOpen = p > 0.5
  const picked = p > 0.72
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2.5">
      <Card className="shrink-0">
        <p className="text-[11px] font-bold text-ink">{np("Host actions", "सञ्चालक कार्य")}</p>
        <p className="mt-0.5 text-[9px] text-secondary-slate">
          {np("The single control point for the whole event.", "पूरै कार्यक्रमको एउटै नियन्त्रण बिन्दु।")}
        </p>
        <button
          type="button"
          className={cn(
            "mt-2 flex h-10 w-full items-center justify-center gap-1.5 rounded-[10px] text-[13px] font-bold",
            pressed ? "qs-demo-press bg-leaf/60 text-ivory" : "bg-leaf text-ivory"
          )}
        >
          <Rocket size={14} aria-hidden />
          {pressed ? np("Launching …", "सुरु हुँदै …") : np("Launch event", "कार्यक्रम सुरु")}
        </button>
      </Card>

      {dialogOpen && (
        <Card className="qs-demo-pop flex min-h-0 flex-1 flex-col">
          <p className="text-[11px] font-bold text-ink">{np("Choose the round to start", "सुरु गर्ने राउन्ड छान्नुहोस्")}</p>
          <div className="mt-2 flex-1 space-y-1.5">
            {[
              {
                icon: FileText,
                title: np("Normal Quiz", "सामान्य क्विज"),
                note: np("turn-based · verbal answers · host verdicts", "पालो-आधारित · आवाजमा उत्तर · सञ्चालकको निर्णय"),
                picked,
              },
              {
                icon: Zap,
                title: np("Rapid Fire", "छिटो प्रश्न"),
                note: np("timed set · every school at once", "समयबद्ध सेट · सबै विद्यालय एकसाथ"),
                picked: false,
              },
            ].map((o) => (
              <div
                key={o.title}
                className={cn(
                  "flex items-center gap-2 rounded-[10px] border-2 px-2.5 py-2",
                  o.picked ? "border-leaf bg-soft-green ring-2 ring-leaf/30" : "border-border bg-ivory"
                )}
              >
                <o.icon size={15} className={cn("shrink-0", o.picked ? "text-leaf" : "text-secondary-slate")} aria-hidden />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[11.5px] font-bold text-ink">{o.title}</p>
                  <p className="truncate text-[9px] text-secondary-slate">{o.note}</p>
                </div>
                {o.picked && <CheckCircle2 size={14} className="shrink-0 text-leaf" aria-hidden />}
              </div>
            ))}
          </div>
          {picked && (
            <p className="qs-demo-pop mt-2 rounded-[8px] border border-leaf/40 bg-soft-green px-2 py-1.5 text-center text-[10px] font-bold text-leaf">
              {np("Normal Quiz started — the Cockpit is live.", "सामान्य क्विज सुरु भयो — ककपिट प्रत्यक्ष छ।")}
            </p>
          )}
        </Card>
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ cockpit (Q1 + Q2) */

function CockpitBody({
  q, turnLabel, p, pressed, np, showScores, passPending,
}: {
  q: DemoQuestion
  turnLabel: string
  p: number
  pressed: "correct" | "wrong" | null
  np: NP
  showScores?: boolean
  passPending?: boolean
}) {
  const showPassCard = passPending && p > 0.45
  const annaHighlighted = passPending && p > 0.62
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2.5">
      <Card className="flex min-h-0 flex-1 flex-col">
        <div className="flex items-center justify-between gap-2">
          <p className="qs-clock text-[10px] font-bold uppercase tracking-wide text-secondary-slate">{turnLabel}</p>
          <span className="rounded-full bg-muted-sand px-2 py-0.5 text-[9px] font-bold text-secondary-slate">
            {q.category} · {q.points} {np("pts", "अङ्क")}
          </span>
        </div>
        <div className="flex flex-1 flex-col justify-center py-1.5 text-center">
          <p className="qs-wrap-anywhere mx-auto max-w-[280px] text-[13.5px] font-semibold leading-snug text-ink">{q.prompt}</p>
          <p className="font-np qs-wrap-anywhere mx-auto mt-1 max-w-[260px] text-[11.5px] text-secondary-slate">{q.promptNp}</p>
          <p className="mx-auto mt-2.5 inline-flex items-center gap-1.5 rounded-[10px] border border-dashed border-gold/60 bg-gold/10 px-2.5 py-1 text-[10.5px] font-bold text-[#8a6a1f]">
            <Eye size={12} aria-hidden />
            {np("Answer", "उत्तर")}: {q.answer} · {q.answerNp}
          </p>
        </div>
        <VerdictBar pressed={pressed} dimmed={pressed === "correct"} />
      </Card>

      {showPassCard && (
        <Card className="qs-demo-pop shrink-0 border-gold/50 bg-gold/10">
          <p className="flex items-center gap-1.5 text-[11px] font-bold text-[#8a6a1f]">
            <Forward size={13} aria-hidden />
            {np("Who gets the pass?", "पास कसलाई जान्छ?")}
          </p>
          <div className="mt-1.5 flex flex-wrap gap-1">
            {SCHOOLS.map((s) => {
              const attempted = s.code === "EVER"
              const highlight = annaHighlighted && s.code === "ANNA"
              return (
                <span
                  key={s.code}
                  className={cn(
                    "qs-clock rounded-[8px] border px-1.5 py-1 text-[9.5px] font-bold",
                    attempted
                      ? "border-border bg-muted-sand text-secondary-slate/50 line-through"
                      : highlight
                        ? "border-leaf bg-leaf text-ivory"
                        : "border-border bg-ivory text-ink"
                  )}
                >
                  {s.code}
                </span>
              )
            })}
          </div>
          {annaHighlighted && (
            <p className="mt-1.5 text-[9.5px] font-bold text-[#8a6a1f]">
              {np("Pass routed to ANNA at half points.", "अर्ध-अङ्कमा ANNA लाई पास।")}
            </p>
          )}
        </Card>
      )}

      {pressed === "correct" && showScores && (
        <Card className="qs-demo-pop shrink-0">
          <div className="flex items-center gap-2 rounded-[10px] border border-leaf/40 bg-soft-green px-2.5 py-1.5">
            <CheckCircle2 size={14} className="shrink-0 text-leaf" aria-hidden />
            <span className="text-[10.5px] font-bold text-leaf">
              {np("Correct — +10 to GYAN", "सही — GYAN लाई +१०")}
            </span>
          </div>
          <ul className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5">
            {SCHOOLS.map((s) => (
              <li
                key={s.code}
                className={cn(
                  "qs-clock text-[9.5px]",
                  (SCORE_AFTER_Q1[s.code] ?? 0) > 0 ? "font-bold text-leaf" : "text-secondary-slate"
                )}
              >
                {s.code} <strong>{SCORE_AFTER_Q1[s.code] ?? 0}</strong>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ timeout → reveal button */

function TimeoutBody({ p, np }: { p: number; np: NP }) {
  const closed = p > 0.45
  const revealReady = p > 0.6
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2.5">
      <Card className="flex min-h-0 flex-1 flex-col">
        <div className="flex items-center justify-between gap-2">
          <p className="qs-clock text-[10px] font-bold uppercase tracking-wide text-secondary-slate">
            {np("Turn 2 · ANNA · Pass #1", "पालो २ · ANNA · पास #१")}
          </p>
          <span className="rounded-full border border-[#d9827c]/50 bg-[#d9827c]/10 px-2 py-0.5 text-[9px] font-bold text-[#b4632a]">
            {np("Timeout — auto-pass", "समय सकियो — स्वतः पास")}
          </span>
        </div>
        <div className="flex flex-1 flex-col items-center justify-center text-center">
          <AlarmClock className="text-[#b4632a]" size={26} aria-hidden />
          <p className="mt-2 text-[12px] font-semibold text-ink">
            {closed
              ? np("No correct answer — the question is closed.", "सही उत्तर आएन — प्रश्न बन्द भयो।")
              : np("The clock ran out on Annapurna …", "अन्नपूर्णको घडी सकियो …")}
          </p>
        </div>
        {revealReady && (
          <button
            type="button"
            className="qs-demo-pop flex h-10 w-full animate-pulse items-center justify-center gap-1.5 rounded-[10px] border-2 border-gold/70 bg-gold/10 text-[12px] font-bold text-[#8a6a1f]"
          >
            <Eye size={14} aria-hidden />
            {np("Reveal answer", "उत्तर प्रकाशन")}
          </button>
        )}
      </Card>
    </div>
  )
}

/* ------------------------------------------------------------------ reveal */

function RevealBody({ p, np }: { p: number; np: NP }) {
  const revealed = p > 0.3
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2.5">
      <Card className="flex min-h-0 flex-1 flex-col">
        <p className="qs-clock text-[10px] font-bold uppercase tracking-wide text-secondary-slate">
          {np("Turn 2 · closed", "पालो २ · बन्द")}
        </p>
        <div className="flex flex-1 flex-col items-center justify-center text-center">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-gold/50 bg-gold/15 px-3 py-1 text-[10.5px] font-bold text-[#8a6a1f]">
            <Eye size={12} aria-hidden />
            {np("Answer revealed", "उत्तर प्रकाशित")}
          </span>
          <p className="mt-2.5 text-lg font-bold text-ink">
            {Q_RARA.answer} <span className="font-np text-sm text-secondary-slate">· {Q_RARA.answerNp}</span>
          </p>
          <p className="mt-1 max-w-[260px] text-[10px] leading-4 text-secondary-slate">{Q_RARA.explanation}</p>
        </div>
      </Card>
      {revealed && (
        <Card className="qs-demo-pop shrink-0">
          <p className="rounded-[10px] border border-leaf/40 bg-soft-green px-2.5 py-1.5 text-center text-[10.5px] font-bold text-leaf">
            {np("The public display is showing the answer.", "सार्वजनिक स्क्रिनमा उत्तर देखाइँदै छ।")}
          </p>
        </Card>
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ rapid fire monitor */

function RapidStartBody({ p, np }: { p: number; np: NP }) {
  const started = p > 0.45
  const answered = Math.min(2, Math.floor(seg(p, 0.5, 1) * 2.5))
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2.5">
      <Card className="shrink-0">
        <div className="flex items-center justify-between gap-2">
          <p className="flex items-center gap-1.5 text-[11px] font-bold text-ink">
            <Zap size={13} className="text-leaf" aria-hidden />
            {np("Rapid Fire", "छिटो प्रश्न")}
          </p>
          <span className="qs-clock text-[9.5px] font-bold text-secondary-slate">
            120s · 10 {np("questions", "प्रश्न")}
          </span>
        </div>
        <button
          type="button"
          className={cn(
            "mt-2 flex h-10 w-full items-center justify-center gap-1.5 rounded-[10px] text-[12px] font-bold",
            started ? "qs-demo-press bg-leaf/60 text-ivory" : "bg-leaf text-ivory"
          )}
        >
          <Play size={13} aria-hidden />
          {started ? np("Running …", "चलिरहेको छ …") : np("Start Rapid Fire", "छिटो प्रश्न सुरु")}
        </button>
      </Card>
      <Card className="flex min-h-0 flex-1 flex-col">
        <p className="text-[11px] font-bold text-ink">{np("Live answered count", "प्रत्यक्ष उत्तर गणना")}</p>
        <p className="qs-clock mt-1 text-3xl font-bold text-leaf">
          {answered}<span className="text-base text-secondary-slate">/8</span>
        </p>
        <Bar value={answered / 8} height={8} className="mt-2 bg-muted-sand" barClassName="bg-leaf" />
        <p className="mt-2 text-[9px] leading-3.5 text-secondary-slate">
          {np("Answers arrive in each school's own shuffled order.", "उत्तरहरू हरेक विद्यालयको आफ्नै मिसाइएको क्रममा आउँछन्।")}
        </p>
      </Card>
    </div>
  )
}

function RapidProgressBody({
  answered, note, highlightGyan, done, np,
}: {
  answered: number
  note: string
  highlightGyan?: boolean
  done?: number
  np: NP
}) {
  const progress = [
    { code: "GYAN", done: highlightGyan ? 10 : answered >= 6 ? 8 : 6 },
    { code: "EVER", done: 9 },
    { code: "ANNA", done: 7 },
    { code: "LUMB", done: 5 },
  ]
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2.5">
      <Card className="shrink-0">
        <p className="text-[11px] font-bold text-ink">{np("Rapid Fire monitor", "छिटो प्रश्न मनिटर")}</p>
        <p className="qs-clock mt-1 text-3xl font-bold text-leaf">
          {answered}<span className="text-base text-secondary-slate">/8 {np("answered", "उत्तर दिए")}</span>
        </p>
        <Bar value={answered / 8} height={8} className="mt-2 bg-muted-sand" barClassName="bg-leaf" />
        <p className="mt-1.5 text-[9.5px] font-semibold text-secondary-slate">{note}</p>
      </Card>
      <Card className="flex min-h-0 flex-1 flex-col">
        <p className="text-[10px] font-bold uppercase tracking-wide text-secondary-slate">
          {np("Per-school progress", "प्रति-विद्यालय प्रगति")}
        </p>
        <ul className="mt-1.5 flex-1 space-y-1.5">
          {progress.map((s) => (
            <li key={s.code} className="flex items-center gap-2">
              <span className="qs-clock w-9 shrink-0 text-[9.5px] font-bold text-ink">{s.code}</span>
              <Bar value={s.done / 10} height={6} className="flex-1 bg-muted-sand" barClassName={s.code === "GYAN" ? "bg-gold" : "bg-leaf"} />
              <span className="qs-clock w-8 shrink-0 text-right text-[9px] font-bold text-secondary-slate">{s.done}/10</span>
              {highlightGyan && s.code === "GYAN" && (
                <span className="shrink-0 rounded-full bg-leaf px-1.5 py-0.5 text-[7.5px] font-bold text-ivory">
                  {np("done", "सकियो")}
                </span>
              )}
            </li>
          ))}
        </ul>
        <p className="text-[8.5px] text-secondary-slate">
          +4 {np("more schools — scroll in the real console", "अरू विद्यालय — वास्तविक कन्सोलमा स्क्रोल हुन्छ")}
          {typeof done === "number" ? ` · ${done}/8 ${np("answered", "उत्तर")}` : ""}
        </p>
      </Card>
    </div>
  )
}

/* ------------------------------------------------------------------ finish */

function FinishBody({ p, np }: { p: number; np: NP }) {
  const ended = p > 0.35
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2.5">
      <Card className="flex min-h-0 flex-1 flex-col">
        <p className="text-[11px] font-bold text-ink">{np("Host actions", "सञ्चालक कार्य")}</p>
        <button
          type="button"
          className={cn(
            "mt-2 flex h-10 w-full items-center justify-center gap-1.5 rounded-[10px] border-2 text-[12px] font-bold",
            ended ? "qs-demo-press border-destructive/50 bg-destructive/10 text-destructive" : "border-destructive/50 text-destructive"
          )}
        >
          <Square size={13} aria-hidden />
          {ended ? np("Rounds finished", "राउन्ड सम्पन्न") : np("Finish rounds", "राउन्ड समाप्त गर्नुहोस्")}
        </button>
        {ended && (
          <button
            type="button"
            className="qs-demo-pop mt-2 flex h-10 w-full items-center justify-center gap-1.5 rounded-[10px] bg-leaf text-[12px] font-bold text-ivory"
          >
            <Trophy size={13} aria-hidden />
            {np("Review & release results", "नतिजा जाँचेर प्रकाशित गर्नुहोस्")}
          </button>
        )}
        <ul className="qs-demo-pop mt-3 space-y-1">
          {[
            np("Normal Quiz — 2 questions asked", "सामान्य क्विज — २ प्रश्न सोधिए"),
            np("Rapid Fire — 10 questions · 8 schools", "छिटो प्रश्न — १० प्रश्न · ८ विद्यालय"),
            np("Access codes — 8/8 redeemed", "पहुँच कोड — ८/८ बुझाइयो"),
          ].map((row) => (
            <li key={row} className="flex items-center gap-1.5 text-[10px] text-secondary-slate">
              <CheckCircle2 size={10} className="shrink-0 text-leaf" aria-hidden />
              {row}
            </li>
          ))}
        </ul>
      </Card>
    </div>
  )
}

/* ------------------------------------------------------------------ results release */

function ResultsBody({ p, lang, np }: { p: number; lang: "en" | "ne"; np: NP }) {
  const released = p > 0.35
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2.5">
      <Card className="flex min-h-0 flex-1 flex-col">
        {!released ? (
          <>
            <p className="flex items-center gap-1.5 text-[11px] font-bold text-ink">
              <Trophy size={13} className="text-gold" aria-hidden />
              {np("Results are ready", "नतिजा तयार छ")}
            </p>
            <p className="mt-1 text-[9.5px] text-secondary-slate">
              {np("Releasing publishes the standings to every screen.", "प्रकाशन गर्दा सबै स्क्रिनमा तालिका देखिन्छ।")}
            </p>
            <button
              type="button"
              className="mt-auto flex h-11 w-full items-center justify-center gap-1.5 rounded-[10px] bg-gold text-[13px] font-bold text-ink"
            >
              <Eye size={14} aria-hidden />
              {np("Reveal results", "नतिजा प्रकाशन")}
            </button>
          </>
        ) : (
          <>
            <div className="qs-demo-pop flex items-center gap-2 rounded-[10px] border border-leaf/40 bg-soft-green px-2.5 py-2">
              <CheckCircle2 size={15} className="shrink-0 text-leaf" aria-hidden />
              <span className="text-[11px] font-bold text-leaf">
                {np("Results released to the public display", "नतिजा सार्वजनिक स्क्रिनमा प्रकाशित")}
              </span>
            </div>
            <ul className="mt-2.5 flex-1 space-y-1">
              {FINAL_STANDINGS.slice(0, 4).map((s, i) => (
                <li
                  key={s.code}
                  className={cn(
                    "flex items-center gap-2 rounded-[8px] px-2 py-1.5",
                    i === 0 && "bg-gold/15"
                  )}
                >
                  <span className="qs-clock flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-ink"
                    style={{ background: i === 0 ? "#f4b544" : i === 1 ? "#e8dfc8" : i === 2 ? "#d9827c" : "#efe9db" }}
                  >
                    {i + 1}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-[11px] font-semibold text-ink">
                    {lang === "ne" ? s.code : s.name}
                  </span>
                  <span className="qs-clock shrink-0 text-sm font-bold text-ink">{s.total}</span>
                </li>
              ))}
            </ul>
            <p className="text-[8.5px] text-secondary-slate">
              4 {np("more schools on the full results sheet", "अरू विद्यालय पूरा नतिजा पृष्ठमा")}
            </p>
            <button
              type="button"
              className="mt-2 flex h-9 w-full items-center justify-center gap-1.5 rounded-[10px] border border-input bg-ivory text-[11px] font-bold text-secondary-slate"
            >
              <Archive size={12} aria-hidden />
              {np("Archive event", "कार्यक्रम संग्रह")}
            </button>
          </>
        )}
      </Card>
    </div>
  )
}

/* ------------------------------------------------------------------ end card */

function EndCardBody({ np }: { np: NP }) {
  return (
    <Card className="flex min-h-0 flex-1 flex-col items-center justify-center text-center">
      <p className="text-[9px] font-bold uppercase tracking-[0.3em] text-[#8a6a1f]">
        {np("Built by Barna", "बार्नाको निर्माण")}
      </p>
      <h4 className="qs-demo-shimmer-text font-editorial mt-1 text-2xl font-semibold">QuizSchool</h4>
      <p className="mt-1.5 text-[11px] font-semibold text-secondary-slate">
        {np("The whole event ran from one control centre.", "पूरै कार्यक्रम एउटै नियन्त्रण केन्द्रबाट चल्यो।")}
      </p>
      <p className="mt-2 text-[9px] text-secondary-slate/70">
        {np("Restarting the demo …", "डेमो फेरि सुरु हुँदै …")}
      </p>
    </Card>
  )
}
