"use client"

import { useCallback } from "react"
import { apiGet } from "@/lib/client/api"
import { useLang, usePolling } from "@/lib/client/hooks"
import { Badge } from "@/components/ui/badge"
import { StateLoading, StateError } from "@/components/states"
import {
  BarChart3, Target, Zap, TrendingDown, Clock, Activity,
} from "lucide-react"

// -----------------------------------------------------------------------
// Stats dashboard (Session 2): participant statistics derived from the
// score-fact ledger. Staff see every school; school devices see their
// own row (scoped server-side).
// -----------------------------------------------------------------------

interface SchoolStat {
  schoolId: string
  code: string
  name: string
  attempts: number
  correct: number
  incorrect: number
  passed: number
  timeouts: number
  accuracyPct: number | null
  avgAnswerSeconds: number | null
  quickAnswers: number
  quickCorrect: number
  quickAccuracyPct: number | null
  total: number
  awards: number
  penalties: number
}

interface StatsState {
  generatedAt: string
  totals: {
    schools: number
    questionsAsked: number
    questionsCorrect: number
    quickQuestions: number
    quickCorrect: number
    avgAccuracyPct: number | null
  }
  schools: SchoolStat[]
  hardestQuestions: { questionId: string; prompt: string; category: string | null; attempts: number; correctRatePct: number }[]
  activityByHour: { hour: string; events: number }[]
}

export function StatsDashboard({ competitionId }: { competitionId: string }) {
  const { lang } = useLang()
  const poll = usePolling(
    useCallback(() => apiGet<StatsState>(`/api/competitions/${competitionId}/stats`), [competitionId]),
    { intervalMs: 15000 }
  )
  const d = poll.data

  if (poll.error && !d) {
    return <StateError message={poll.error} retry={poll.refresh} />
  }
  if (!d) return <StateLoading />

  const maxActivity = Math.max(1, ...d.activityByHour.map((a) => a.events))

  return (
    <div className="space-y-5">
      {/* totals cards */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-[16px] border border-border bg-card p-4">
          <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-secondary-slate">
            <BarChart3 size={13} aria-hidden /> {lang === "ne" ? "सहभागी टिम" : "Participating teams"}
          </p>
          <p className="font-editorial mt-2 text-3xl font-bold text-ink">{d.totals.schools}</p>
        </div>
        <div className="rounded-[16px] border border-border bg-card p-4">
          <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-secondary-slate">
            <Target size={13} aria-hidden /> {lang === "ne" ? "सामान्य शुद्धता" : "Normal accuracy"}
          </p>
          <p className="font-editorial mt-2 text-3xl font-bold text-ink">
            {d.totals.avgAccuracyPct !== null ? `${d.totals.avgAccuracyPct}%` : "—"}
          </p>
          <p className="mt-1 text-[11px] text-secondary-slate">
            {d.totals.questionsCorrect}/{d.totals.questionsAsked} {lang === "ne" ? "प्रश्न ठीक" : "questions correct"}
          </p>
        </div>
        <div className="rounded-[16px] border border-border bg-card p-4">
          <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-secondary-slate">
            <Zap size={13} aria-hidden /> {lang === "ne" ? "छिटो उत्तर" : "Quick answers"}
          </p>
          <p className="font-editorial mt-2 text-3xl font-bold text-ink">
            {d.totals.quickCorrect}<span className="text-sm font-normal text-secondary-slate"> / {d.totals.quickQuestions}</span>
          </p>
        </div>
        <div className="rounded-[16px] border border-border bg-card p-4">
          <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-secondary-slate">
            <Activity size={13} aria-hidden /> {lang === "ne" ? "कार्यक्रम गतिविधि" : "Event activity"}
          </p>
          <p className="font-editorial mt-2 text-3xl font-bold text-ink">
            {d.activityByHour.reduce((x, a) => x + a.events, 0).toLocaleString()}
          </p>
          <p className="mt-1 text-[11px] text-secondary-slate">{lang === "ne" ? "हालका घण्टाहरू" : "recent hours"}</p>
        </div>
      </div>

      {/* per-school table */}
      <div className="overflow-x-auto rounded-[16px] border border-border bg-card">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-secondary-slate">
              <th className="py-2.5 pl-4 pr-3 font-semibold">{lang === "ne" ? "विद्यालय" : "School"}</th>
              <th className="py-2.5 pr-3 text-right font-semibold">{lang === "ne" ? "प्रयास" : "Attempts"}</th>
              <th className="py-2.5 pr-3 text-right font-semibold">{lang === "ne" ? "शुद्धता" : "Accuracy"}</th>
              <th className="py-2.5 pr-3 text-right font-semibold">
                <span className="inline-flex items-center gap-1"><Clock size={11} aria-hidden /> {lang === "ne" ? "औसत समय" : "Avg time"}</span>
              </th>
              <th className="py-2.5 pr-3 text-right font-semibold">{lang === "ne" ? "छिटो शुद्धता" : "Quick acc."}</th>
              <th className="py-2.5 pr-4 text-right font-semibold">{lang === "ne" ? "जम्मा" : "Total"}</th>
            </tr>
          </thead>
          <tbody>
            {d.schools.map((s) => (
              <tr key={s.schoolId} className="border-b border-border/60">
                <td className="py-2.5 pl-4 pr-3">
                  <span className="font-mono text-xs text-secondary-slate">{s.code}</span>{" "}
                  <span className="qs-wrap-anywhere">{s.name}</span>
                </td>
                <td className="py-2.5 pr-3 text-right text-xs">
                  {s.attempts}
                  <span className="ml-1 text-secondary-slate">
                    ({s.correct}✓ {s.incorrect}✗ {s.passed}→ {s.timeouts}⏱)
                  </span>
                </td>
                <td className="py-2.5 pr-3 text-right">
                  {s.accuracyPct !== null ? (
                    <Badge
                      variant="outline"
                      className={`rounded-full ${
                        s.accuracyPct >= 60
                          ? "border-leaf/40 bg-soft-green text-leaf"
                          : s.accuracyPct >= 30
                            ? "border-gold/40 bg-gold/10 text-[#8a6a1f]"
                            : "border-destructive/40 bg-destructive/10 text-destructive"
                      }`}
                    >
                      {s.accuracyPct}%
                    </Badge>
                  ) : "—"}
                </td>
                <td className="py-2.5 pr-3 text-right text-xs">
                  {s.avgAnswerSeconds !== null ? `${s.avgAnswerSeconds}s` : "—"}
                </td>
                <td className="py-2.5 pr-3 text-right text-xs">
                  {s.quickAccuracyPct !== null ? `${s.quickAccuracyPct}% (${s.quickCorrect}/${s.quickAnswers})` : "—"}
                </td>
                <td className={`py-2.5 pr-4 text-right font-bold ${s.total < 0 ? "text-destructive" : "text-ink"}`}>
                  {s.total}
                </td>
              </tr>
            ))}
            {d.schools.length === 0 && (
              <tr>
                <td colSpan={6} className="py-6 text-center text-sm text-secondary-slate">
                  {lang === "ne" ? "अझ कुनै तथ्याङ्क छैन।" : "No statistics yet."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* hardest questions + activity */}
      <div className="grid gap-3 lg:grid-cols-2">
        <div className="rounded-[16px] border border-border bg-card p-4">
          <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-secondary-slate">
            <TrendingDown size={13} aria-hidden /> {lang === "ne" ? "सबैभन्दा गाह्रो प्रश्नहरू" : "Hardest questions"}
          </p>
          {d.hardestQuestions.length === 0 ? (
            <p className="mt-3 text-sm text-secondary-slate">
              {lang === "ne" ? "पर्याप्त डेटा छैन।" : "Not enough data yet."}
            </p>
          ) : (
            <ul className="mt-3 space-y-2">
              {d.hardestQuestions.slice(0, 6).map((q) => (
                <li key={q.questionId} className="flex items-center gap-3 text-xs">
                  <span
                    className={`qs-clock inline-flex h-7 w-12 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
                      q.correctRatePct <= 25
                        ? "bg-destructive/10 text-destructive"
                        : q.correctRatePct <= 50
                          ? "bg-gold/10 text-[#8a6a1f]"
                          : "bg-soft-green text-leaf"
                    }`}
                  >
                    {q.correctRatePct}%
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="qs-wrap-anywhere block truncate">{q.prompt}</span>
                    {q.category && (
                      <span className="text-[10px] uppercase tracking-wide text-secondary-slate">{q.category}</span>
                    )}
                  </span>
                  <span className="shrink-0 text-secondary-slate">{q.attempts}×</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="rounded-[16px] border border-border bg-card p-4">
          <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-secondary-slate">
            <Activity size={13} aria-hidden /> {lang === "ne" ? "घण्टा-अनुसार गतिविधि" : "Activity by hour"}
          </p>
          {d.activityByHour.length === 0 ? (
            <p className="mt-3 text-sm text-secondary-slate">
              {lang === "ne" ? "अझ कुनै गतिविधि छैन।" : "No activity yet."}
            </p>
          ) : (
            <div className="mt-3 flex h-28 items-end gap-1.5">
              {d.activityByHour.map((a) => (
                <div key={a.hour} className="group flex flex-1 flex-col items-center gap-1">
                  <div
                    className="w-full rounded-t-[4px] bg-leaf/70 transition-colors group-hover:bg-leaf"
                    style={{ height: `${Math.max(6, (a.events / maxActivity) * 100)}%` }}
                    title={`${a.hour}: ${a.events} events`}
                  />
                  <span className="text-[9px] text-secondary-slate">{a.hour.slice(11)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <p className="text-[11px] text-secondary-slate">
        {lang === "ne" ? "उत्पन्न:" : "Generated:"} {new Date(d.generatedAt).toLocaleString()}
      </p>
    </div>
  )
}
