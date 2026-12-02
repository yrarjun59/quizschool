"use client"

import { useCallback, useEffect, useState } from "react"
import { apiGet, apiPost, ApiCallError } from "@/lib/client/api"
import { useLang, usePolling } from "@/lib/client/hooks"
import { t } from "@/lib/i18n"
import { Button } from "@/components/ui/button"
import { toast } from "@/hooks/use-toast"
import { StateError, StateLoading } from "@/components/states"
import {
  RotateCcw, Zap, Play, Square, Ban, Check, Search, BookOpenCheck, Clock3,
  ListOrdered, Coins, MinusCircle,
} from "lucide-react"

interface QuickHostState {
  role: string
  state: string // pending | active | finished | aborted
  durationSec: number
  questionCount: number
  deadline: string | null
  startedAt: string | null
  serverNow: string
  cutoffPolicy: { mode?: string; graceMs?: number; labelled?: boolean }
  totals: { active: number; finished: number; schools: number; avgProgress: number }
  schools: {
    schoolId: string; code: string; name: string; state: string
    progress: number; total: number; done: boolean; online: boolean
  }[]
}

interface RulesetState {
  status: string
  values: Record<string, unknown>
  effective: Record<string, unknown>
  missingFields: string[]
}

/** Staff-view row from GET /api/competitions/{id}/results — only the fields
 *  the saved-totals scoreboard needs (full row also carries normal/
 *  combined/rank; the quick module is the relevant one here). */
interface ResultsRow {
  schoolId: string
  code: string
  name: string
  quick: number
}

interface StaffResults {
  access: string // "staff" carries the live rows; anything else withholds them
  rows?: ResultsRow[]
}

export function QuickCockpit({ competitionId }: { competitionId: string }) {
  const { lang } = useLang()
  const [busy, setBusy] = useState<string | null>(null)
  const [search, setSearch] = useState("")

  const poll = usePolling(
    useCallback(() => apiGet<QuickHostState>(`/api/competitions/${competitionId}/quick`), [competitionId]),
    { intervalMs: 1000 }
  )
  // the rulebook (Rules tab) — read-only here; the four settings are edited
  // in the Rules tab and the engine prepares every run from exactly them
  const rulesPoll = usePolling(
    useCallback(() => apiGet<RulesetState>(`/api/competitions/${competitionId}/ruleset`), [competitionId]),
    { intervalMs: 8000 }
  )
  const d = poll.data
  const rules = rulesPoll.data

  // saved Rapid totals for the finished-run scoreboard: the staff results
  // endpoint recomputes them from committed responses. Fetched on mount and
  // again whenever the run state settles (pending → active → finished) so
  // the panel always shows the latest saved numbers.
  const [quickTotals, setQuickTotals] = useState<ResultsRow[] | null>(null)
  const runState = d?.state ?? null
  useEffect(() => {
    let cancelled = false
    apiGet<StaffResults>(`/api/competitions/${competitionId}/results`)
      .then((r) => {
        if (cancelled || r.access !== "staff" || !Array.isArray(r.rows)) return
        setQuickTotals(r.rows)
      })
      .catch(() => {/* the scoreboard is a bonus — stay silent on failure */})
    return () => { cancelled = true }
  }, [competitionId, runState])

  async function send(key: string, command: string, extra?: Record<string, unknown>) {
    setBusy(key)
    try {
      await apiPost(`/api/competitions/${competitionId}/quick`, { command, ...extra })
      poll.refresh()
      return true
    } catch (e) {
      toast({ variant: "destructive", description: e instanceof ApiCallError ? e.message : t(lang, "error") })
      return false
    } finally {
      setBusy(null)
    }
  }

  // after Rapid finishes, the host is offered the next section: Normal Quiz
  async function startNormalQuiz() {
    setBusy("startNormal")
    try {
      await apiPost(`/api/competitions/${competitionId}/launch`, { op: "startRound", moduleType: "NORMAL" })
      toast({
        description: lang === "ne"
          ? "सामान्य क्विज सुरु भयो — Cockpit ट्याब खोल्नुहोस्।"
          : "Normal Quiz started — open the Cockpit tab.",
      })
    } catch (e) {
      toast({ variant: "destructive", description: e instanceof ApiCallError ? e.message : t(lang, "error") })
    } finally {
      setBusy(null)
    }
  }

  if (!d) {
    return poll.error
      ? <StateError message={poll.error} retry={poll.refresh} />
      : <StateLoading />
  }

  const remaining = d.deadline
    ? Math.max(0, (new Date(d.deadline).getTime() - new Date(d.serverNow).getTime()) / 1000)
    : null

  // a pending run is PREPARED only when it actually holds a question set
  const prepared = d.state === "pending" && d.questionCount > 0

  const filtered = d.schools.filter(
    (s) => !search || s.code.toLowerCase().includes(search.toLowerCase()) || s.name.toLowerCase().includes(search.toLowerCase())
  )

  const ruleSummary: { icon: typeof Clock3; label: string; value: string }[] = [
    {
      icon: Clock3,
      label: lang === "ne" ? "कुल समय" : "Total time",
      value: rules
        ? `${rules.effective.quickTotalSec ?? d.durationSec ?? 120}s`
        : `${d.durationSec || "—"}s`,
    },
    {
      icon: ListOrdered,
      label: lang === "ne" ? "प्रश्न संख्या" : "Questions",
      value: rules
        ? String(rules.effective.quickQuestions ?? d.questionCount ?? 20)
        : String(d.questionCount || "—"),
    },
    {
      icon: Coins,
      label: lang === "ne" ? "सही अङ्क" : "Correct points",
      value: rules ? String(rules.effective.quickCorrect ?? 10) : "—",
    },
    {
      icon: MinusCircle,
      label: lang === "ne" ? "गलत जरिवाना" : "Wrong penalty",
      value: rules ? String(rules.effective.quickWrong ?? 0) : "—",
    },
  ]

  return (
    <div className="space-y-4">
      {/* header + timer */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[18px] border border-border bg-card p-5 qs-card-shadow">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-2 rounded-full bg-leaf px-4 py-1.5 text-sm font-bold text-ivory">
            <Zap size={14} aria-hidden /> {t(lang, "quickModule")}
          </span>
          <span className="text-xs font-semibold uppercase tracking-wide text-secondary-slate">{d.state}</span>
          {d.totals.schools > 0 && (
            <span className="text-xs text-secondary-slate">
              {lang === "ne" ? "औसत प्रगति" : "avg progress"} {d.totals.avgProgress}%
            </span>
          )}
        </div>
        <div className={`qs-clock rounded-[14px] border px-5 py-1.5 text-4xl font-bold tabular-nums ${
          remaining !== null && remaining <= 10 ? "border-destructive/40 bg-destructive/10 text-destructive" : "border-leaf/30 bg-soft-green text-leaf"
        }`} role="timer">
          {remaining !== null
            ? `${Math.floor(remaining / 60)}:${String(Math.floor(remaining % 60)).padStart(2, "0")}`
            : "—:—"}
        </div>
      </div>

      {/* totals */}
      <div className="grid gap-3 sm:grid-cols-3">
        {[
          { label: lang === "ne" ? "सक्रिय" : "Active", value: d.totals.active },
          { label: lang === "ne" ? "सम्पन्न" : "Finished", value: d.totals.finished },
          { label: lang === "ne" ? "विद्यालय" : "Schools", value: d.totals.schools },
        ].map((x) => (
          <div key={x.label} className="rounded-[14px] border border-border bg-ivory px-4 py-3">
            <p className="text-[11px] font-bold uppercase tracking-wide text-secondary-slate">{x.label}</p>
            <p className="qs-clock mt-1 text-2xl font-bold text-ink">{x.value}</p>
          </div>
        ))}
      </div>

      {/* controls */}
      <div className="rounded-[18px] border border-border bg-card p-5 qs-card-shadow">
        {d.state === "pending" ? (
          <>
            <h3 className="text-sm font-bold text-ink">{lang === "ne" ? "र्‍यापिड क्विज नियमावली (Rules ट्याबबाट)" : "Rapid Quiz rulebook (from the Rules tab)"}</h3>
            <p className="mt-1 text-[11px] leading-4 text-secondary-slate">
              {lang === "ne"
                ? "उद्देश्य: कुल समयभित्र जति सक्यौ प्रश्न जवाफ दिने। एउटै कुल टाइमर — प्रति-प्रश्न छुट्टै समय छैन। मानहरू Rules ट्याबमा बदलिन्छन्।"
                : "Objective: answer as many questions as possible within the total time. ONE shared total timer — no per-question timer. Values are edited in the Rules tab."}
            </p>
            {/* the four settings, read-only — the engine runs on exactly these */}
            <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
              {ruleSummary.map((x) => (
                <div key={x.label} className="rounded-[12px] border border-gold/40 bg-gold/10 px-3 py-2.5">
                  <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide text-[#8a6a1f]">
                    <x.icon size={11} aria-hidden /> {x.label}
                  </p>
                  <p className="qs-clock mt-0.5 text-xl font-bold text-ink">{x.value}</p>
                </div>
              ))}
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button variant="outline" className="rounded-[10px]" disabled={busy !== null || prepared}
                title={prepared ? (lang === "ne" ? "पहिले नै तयार छ।" : "Already prepared.") : undefined}
                onClick={() => send("prep", "quick.prepare")}>
                <Check aria-hidden /> {prepared
                  ? (lang === "ne" ? "तयार छ ✓" : "Prepared ✓")
                  : (lang === "ne" ? "तयारी गर्नुहोस्" : "Prepare")}
              </Button>
              <Button className="rounded-[10px] bg-leaf hover:bg-leaf/90" disabled={busy !== null || !prepared}
                title={!prepared
                  ? (lang === "ne"
                      ? "पहिले Prepare थिच्नुहोस् — नियमावलीका मान र प्रश्न-सेट बाँधिन्छ।"
                      : "Press Prepare first — it locks the rulebook values and the question set.")
                  : undefined}
                onClick={() => send("start", "quick.start")}>
                <Play aria-hidden /> {lang === "ne" ? "सुरु गर्नुहोस् (सबैलाई एकैसाथ)" : "Start (all schools simultaneously)"}
              </Button>
            </div>
            <p className="mt-2 text-[11px] leading-4 text-secondary-slate">
              {lang === "ne"
                ? "सुरुमा प्रत्येक विद्यालयले आफ्नै फेरबदल गरिएको क्रम पाउँछ; उत्तर कुञ्जी कहिल्यै पठाइँदैन।"
                : "At start each school gets its own shuffled order; the answer key is never sent to devices."}
            </p>
          </>
        ) : d.state === "active" ? (
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" className="rounded-[10px]" disabled={busy !== null}
              onClick={() => send("finish", "quick.finish")}>
              <Square aria-hidden /> {lang === "ne" ? "समय पुर्‍याएर समाप्त" : "Finish (close at time)"}
            </Button>
            <Button
              variant="outline" className="rounded-[10px] border-gold/50 text-[#8a6a1f] hover:bg-gold/10" disabled={busy !== null}
              onClick={async () => {
                // restart = abort active run, then re-prepare from the SAME
                // rulebook values (Rules tab) so the host can start fresh
                await send("restart", "quick.restart")
                await send("prep3", "quick.prepare")
              }}
            >
              <RotateCcw aria-hidden /> {lang === "ne" ? "फेरि सुरु" : "Restart round"}
            </Button>
            <Button variant="outline" className="rounded-[10px] border-destructive/40 text-destructive hover:bg-destructive/10" disabled={busy !== null}
              onClick={() => send("abort", "quick.abort")}>
              <Ban aria-hidden /> {lang === "ne" ? "रद्द" : "Abort"}
            </Button>
          </div>
        ) : (
          <div>
            {/* Rapid totals (saved) — the finished run's scoreboard straight
                from the results endpoint; negatives in crimson */}
            {quickTotals !== null && quickTotals.length > 0 && (
              <div className="mb-3 rounded-[12px] border border-border bg-ivory px-4 py-3">
                <p className="text-[11px] font-bold uppercase tracking-wide text-secondary-slate">
                  {lang === "ne" ? "र्‍यापिड कुल (बचत भएको)" : "Rapid totals (saved)"}
                </p>
                <ol className="qs-scroll mt-2 max-h-64 space-y-1 overflow-y-auto pr-1 text-xs">
                  {[...quickTotals].sort((a, b) => b.quick - a.quick).map((row, i) => (
                    <li
                      key={row.schoolId}
                      className="flex items-center gap-3 rounded-[8px] bg-muted-sand/50 px-2.5 py-1.5"
                    >
                      <span className="qs-clock w-5 shrink-0 text-right font-bold text-secondary-slate">
                        {i + 1}
                      </span>
                      <span className="min-w-0 flex-1 truncate text-secondary-slate">{row.name}</span>
                      <span
                        className={`qs-clock shrink-0 font-bold ${row.quick < 0 ? "text-destructive" : "text-ink"}`}
                      >
                        {row.quick}
                      </span>
                    </li>
                  ))}
                </ol>
              </div>
            )}
            <div className="flex flex-wrap items-center gap-3">
              <p className="text-sm font-semibold text-ink">
                {d.state === "finished"
                  ? (lang === "ne" ? "र्‍यापिड क्विज सम्पन्न।" : "Rapid Quiz finished.")
                  : (lang === "ne" ? "राउन्ड रद्द गरियो।" : "Round aborted.")}
              </p>
              <Button variant="outline" className="rounded-[10px]" disabled={busy !== null}
                onClick={() => send("prep2", "quick.prepare")}>
                <Play aria-hidden /> {lang === "ne" ? "नयाँ रन तयारी" : "Prepare new run"}
              </Button>
            </div>
            {d.state === "finished" && (
              <div className="mt-3 rounded-[12px] border border-leaf/30 bg-soft-green/50 px-4 py-3">
                <p className="text-sm font-bold text-ink">
                  {lang === "ne" ? "अर्को खण्ड: सामान्य क्विज" : "Next section: Normal Quiz"}
                </p>
                <p className="mt-0.5 text-xs leading-5 text-secondary-slate">
                  {lang === "ne"
                    ? "सबै तयार भएपछि सामान्य क्विज सुरु गर्नुहोस् — सहभागीहरूलाई सूचना देखिन्छ।"
                    : "Start the Normal Quiz once everyone is ready — participants get the notification."}
                </p>
                <Button className="mt-2 rounded-[10px] bg-leaf hover:bg-leaf/90" disabled={busy !== null}
                  onClick={startNormalQuiz}>
                  <BookOpenCheck aria-hidden /> {lang === "ne" ? "सामान्य क्विज सुरु गर्नुहोस्" : "Start Normal Quiz"}
                </Button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* per-school status (searchable, aggregate only — no answers) */}
      {d.schools.length > 0 && (
        <div className="rounded-[18px] border border-border bg-card p-5 qs-card-shadow">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-ink">{lang === "ne" ? "विद्यालय अवस्था" : "School status"}</h3>
            <div className="relative">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 text-secondary-slate/60" size={13} aria-hidden />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={lang === "ne" ? "खोज्नुहोस् …" : "Search …"}
                className="h-8 w-48 rounded-[10px] border border-input bg-ivory pl-8 text-xs"
                aria-label={lang === "ne" ? "विद्यालय खोज्नुहोस्" : "Search schools"}
              />
            </div>
          </div>
          <ul className="mt-3 max-h-72 space-y-1.5 overflow-y-auto qs-scroll">
            {filtered.map((s) => (
              <li key={s.schoolId} className="flex items-center gap-3 rounded-[10px] border border-border bg-ivory px-3 py-2 text-xs">
                <span
                  className={`h-2 w-2 shrink-0 rounded-full ${s.online ? "bg-leaf" : "bg-secondary-slate/40"}`}
                  title={s.online ? (lang === "ne" ? "अनलाइन" : "online") : (lang === "ne" ? "अफलाइन" : "offline")}
                  aria-label={s.online ? "online" : "offline"}
                />
                <span className="w-20 shrink-0 font-mono">{s.code}</span>
                <span className="min-w-0 flex-1 truncate text-secondary-slate">{s.name}</span>
                <span className="qs-clock shrink-0 font-bold text-ink">
                  {s.progress}/{s.total}
                </span>
                <span className="w-16 shrink-0 text-right font-semibold text-secondary-slate">
                  {s.state === "finished" ? (lang === "ne" ? "सम्पन्न" : "done") : s.done ? (lang === "ne" ? "समय सकियो" : "time up") : s.state}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
