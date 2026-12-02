"use client"

import { useCallback, useState } from "react"
import { apiGet, apiPost, ApiCallError } from "@/lib/client/api"
import { useLang, usePolling } from "@/lib/client/hooks"
import { t } from "@/lib/i18n"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"
import { toast } from "@/hooks/use-toast"
import { StateLoading, StatePending } from "@/components/states"
import { RankMedal } from "@/components/rank-medal"
import { Trophy, Download, Send, Wrench, RefreshCcw, Archive } from "lucide-react"

interface ResultsState {
  access: "staff"
  revision: number
  releasedAt: string | null
  status: string
  rows: {
    schoolId: string; code: string; name: string
    normal: number; quick: number; combined: number; rank: number | null
  }[]
  matrix: null | {
    categories: string[]
    bySchool: Record<string, { category: string; attempts: number; correct: number; points: number }[]>
  }
  ruleVersionNote: string
  correctionNotes: string[]
}

export function ResultsPanel({ competitionId, lifecycle }: { competitionId: string; lifecycle: string }) {
  const { lang } = useLang()
  const [busy, setBusy] = useState<string | null>(null)
  const [note, setNote] = useState("")
  // correction form
  const [qId, setQId] = useState("")
  const [newIdx, setNewIdx] = useState(0)
  const [reason, setReason] = useState("")
  const [questions, setQuestions] = useState<{ id: string; prompt: string; correctIndex: number | null; options: string[] | null }[]>([])

  const poll = usePolling(
    useCallback(() => apiGet<ResultsState>(`/api/competitions/${competitionId}/results`), [competitionId]),
    { intervalMs: 5000 }
  )
  const d = poll.data

  // load quick questions for the correction picker when opened
  async function loadQuestions() {
    try {
      const r = await apiGet<{ questions: { id: string; prompt: string; correctIndex: number | null; options: string | null }[] }>(
        `/api/competitions/${competitionId}/authoring`
      )
      setQuestions(
        r.questions
          .filter((q) => q.options)
          .map((q) => ({ id: q.id, prompt: q.prompt, correctIndex: q.correctIndex, options: q.options ? JSON.parse(q.options) : null }))
      )
    } catch { /* staff-only; ignore */ }
  }

  async function op(key: string, body: Record<string, unknown>) {
    setBusy(key)
    try {
      await apiPost(`/api/competitions/${competitionId}/results`, body)
      poll.refresh()
      toast({ description: t(lang, "saved") })
      return true
    } catch (e) {
      toast({ variant: "destructive", description: e instanceof ApiCallError ? e.message : t(lang, "error") })
      return false
    } finally { setBusy(null) }
  }

  // 2026-12-02: the final host action. It stays locked until the released
  // snapshot exists — closing an event must never hide unpublished results.
  async function endEvent() {
    setBusy("end")
    try {
      await apiPost(`/api/competitions/${competitionId}/launch`, { op: "archive" })
      poll.refresh()
      toast({
        description: lifecycle === "aborted"
          ? (lang === "ne" ? "कार्यक्रम संग्रहित भयो।" : "Event archived.")
          : (lang === "ne"
            ? "कार्यक्रम समाप्त भयो — नतिजा सार्वजनिक रहनेछ।"
            : "Event ended — the released results stay public."),
      })
      return true
    } catch (e) {
      toast({ variant: "destructive", description: e instanceof ApiCallError ? e.message : t(lang, "error") })
      return false
    } finally { setBusy(null) }
  }

  if (!d) return <StateLoading />

  return (
    <div className="space-y-4">
      {/* release header */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[18px] border border-border bg-card p-5 qs-card-shadow">
        <div>
          <h3 className="flex items-center gap-2 text-sm font-bold text-ink">
            <Trophy size={15} className="text-leaf" aria-hidden /> {lang === "ne" ? "नतिजा व्यवस्थापन" : "Results management"}
          </h3>
          <p className="mt-1 text-xs text-secondary-slate">{d.ruleVersionNote}</p>
          {d.releasedAt && (
            <p className="mt-1 text-[11px] text-secondary-slate">
              {lang === "ne" ? "प्रकाशित" : "Released"}: {new Date(d.releasedAt).toLocaleString()} · rev {d.revision}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline" className={`rounded-full ${
            d.status === "released" ? "border-leaf/30 bg-soft-green text-leaf" : "border-gold/40 bg-gold/10 text-[#8a6a1f]"
          }`}>
            {d.status === "released" ? (lang === "ne" ? "प्रकाशित" : "released") : lang === "ne" ? "रोकिएको" : "withheld"}
          </Badge>
          <Button size="sm" className="rounded-[10px]" disabled={busy !== null || !["finished", "finalized", "released"].includes(lifecycle)}
            onClick={() => op("release", { op: "release", note: note || undefined })}>
            <Send aria-hidden /> {d.releasedAt
              ? (lang === "ne" ? "नयाँ संस्करण प्रकाशित गर्नुहोस्" : "Release new revision")
              : (lang === "ne" ? "नतिजा प्रकाशित गर्नुहोस्" : "Release results")}
          </Button>
          {["finished", "finalized"].includes(lifecycle) && (
            <span className="text-xs text-secondary-slate">
              {lang === "ne" ? "माथिको नतिजा जाँच गरेर प्रकाशित गर्नुहोस्।" : "Review the standings above, then release when ready."}
            </span>
          )}
          <Button size="sm" variant="outline" className="rounded-[10px]" asChild>
            <a href={`/api/competitions/${competitionId}/results?csv=1`}>
              <Download aria-hidden /> CSV
            </a>
          </Button>
          <Button size="sm" variant="outline" className="rounded-[10px]" asChild>
            <a href={`/results?event=${competitionId}`} target="_blank" rel="noreferrer">
              {lang === "ne" ? "सार्वजनिक दृश्य" : "Public view"}
            </a>
          </Button>
        </div>
      </div>

      <div className="rounded-[18px] border border-border bg-card p-5 qs-card-shadow">
        <Label htmlFor="rel-note" className="text-xs">{lang === "ne" ? "प्रकाशन टिपोट (वैकल्पिक)" : "Release note (optional)"}</Label>
        <div className="mt-1.5 flex gap-2">
          <Input id="rel-note" value={note} onChange={(e) => setNote(e.target.value)} className="h-9 rounded-[10px] bg-ivory" />
          <Button size="sm" variant="outline" className="rounded-[10px]" onClick={() => poll.refresh()}>
            <RefreshCcw size={13} aria-hidden />
          </Button>
        </div>
      </div>

      {/* standings */}
      <div className="rounded-[18px] border border-border bg-card p-5 qs-card-shadow">
        <h3 className="text-sm font-bold text-ink">{lang === "ne" ? "कच्चा तालिका" : "Standings (raw sum)"}</h3>
        {d.rows.length === 0 ? (
          <p className="mt-2 text-xs text-secondary-slate">{lang === "ne" ? "अझ कुनै अङ्क छैन।" : "No scores yet."}</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-secondary-slate">
                  <th className="py-2 pr-3 font-semibold">#</th>
                  <th className="py-2 pr-3 font-semibold">{t(lang, "schoolCode")}</th>
                  <th className="py-2 pr-3 font-semibold">{lang === "ne" ? "विद्यालय" : "School"}</th>
                  <th className="py-2 pr-3 text-right font-semibold">{t(lang, "normalModule")}</th>
                  <th className="py-2 pr-3 text-right font-semibold">{t(lang, "quickModule")}</th>
                  <th className="py-2 text-right font-semibold">{lang === "ne" ? "जम्मा" : "Combined"}</th>
                </tr>
              </thead>
              <tbody>
                {d.rows.map((r) => (
                  <tr key={r.schoolId} className="border-b border-border/60">
                    <td className="py-2 pr-3">
                      {/* 2026-12-02: the shared animated rank medal — gold
                          trophy (1st), silver (2nd), bronze (3rd), green
                          award (4th), plain number beyond; ties share a rank. */}
                      <RankMedal rank={r.rank} size="sm" />
                    </td>
                    <td className="py-2 pr-3 font-mono text-xs">{r.code}</td>
                    <td className="py-2 pr-3 qs-wrap-anywhere">{r.name}</td>
                    <td className="py-2 pr-3 text-right">{r.normal}</td>
                    <td className="py-2 pr-3 text-right">{r.quick}</td>
                    <td className={`py-2 text-right font-bold ${r.combined < 0 ? "text-destructive" : "text-ink"}`}>{r.combined}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-2 text-[11px] text-secondary-slate">
          {lang === "ne" ? "बराबर अङ्कमा साझा दर्जा; आगमन क्रम प्रयोग हुँदैन।" : "Tied scores share a rank; arrival order is never used."}
        </p>
      </div>

      {/* P3: per-category debrief matrix (read-only, from audited facts) */}
      {d.matrix && d.matrix.categories.length > 0 && (
        <div className="rounded-[18px] border border-border bg-card p-5 qs-card-shadow">
          <h3 className="text-sm font-bold text-ink">{lang === "ne" ? "विषयगत विश्लेषण" : "Per-category breakdown"}</h3>
          <p className="mt-1 text-xs text-secondary-slate">
            {lang === "ne"
              ? "प्रत्येक विषयमा ठीक/प्रयास र अङ्क — प्रतिस्पर्धा सकिएपछिको समीक्षाका लागि।"
              : "Correct/attempts and points per category — for the post-event debrief."}
          </p>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-secondary-slate">
                  <th className="py-2 pr-3 font-semibold">{t(lang, "schoolCode")}</th>
                  {d.matrix.categories.map((c) => (
                    <th key={c} className="py-2 px-2 text-center font-semibold qs-wrap-anywhere">{c}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {d.rows.map((r) => (
                  <tr key={r.schoolId} className="border-b border-border/60">
                    <td className="py-2 pr-3 font-mono text-xs">{r.code}</td>
                    {(d.matrix!.bySchool[r.schoolId] ?? []).map((cell, i) => (
                      <td key={i} className="py-2 px-2 text-center">
                        <span className={`qs-clock text-xs font-bold ${cell.correct === 0 && cell.attempts > 0 ? "text-destructive" : "text-ink"}`}>
                          {cell.correct}/{cell.attempts}
                        </span>
                        <span className="ml-1 text-[10px] text-secondary-slate">({cell.points})</span>
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-[11px] text-secondary-slate">
            {lang === "ne"
              ? "सामान्य क्विज: निर्णय अनुसार; छिटो प्रश्न: सर्भर कुञ्जी अनुसार। यो तालिकाले खेललाई असर गर्दैन।"
              : "Normal: by verdict; Quick: by server key. This table never affects play."}
          </p>
        </div>
      )}

      {/* wrong-key correction */}
      <div className="rounded-[18px] border border-border bg-card p-5 qs-card-shadow">
        <h3 className="flex items-center gap-2 text-sm font-bold text-ink">
          <Wrench size={15} className="text-leaf" aria-hidden /> {lang === "ne" ? "गलत उत्तर कुञ्जी सच्याउने" : "Wrong-key correction"}
        </h3>
        <p className="mt-1 text-xs leading-5 text-secondary-slate">
          {lang === "ne"
            ? "प्रभावित सबै विद्यालयको पुनर्मूल्याङ्कन हुन्छ; रिभर्सल + रिप्लेसमेन्ट लेजर प्रविष्टि, अडिट सहित। प्रकाशित भइसकेमा फेरि प्रकाशन आवश्यक।"
            : "Rescores all affected schools with reversal + replacement ledger entries and audit. If already released, re-release is required."}
        </p>
        <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_100px_1fr_auto]">
          <div className="space-y-1.5">
            <Label className="text-xs">{lang === "ne" ? "प्रश्न" : "Question"}</Label>
            <select
              value={qId}
              onFocus={loadQuestions}
              onChange={(e) => setQId(e.target.value)}
              className="h-9 w-full rounded-[10px] border border-input bg-ivory px-2 text-sm"
            >
              <option value="">{lang === "ne" ? "छान्नुहोस् …" : "Select …"}</option>
              {questions.map((q) => (
                <option key={q.id} value={q.id}>{(q.prompt || "(media)").slice(0, 60)}</option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">{lang === "ne" ? "नयाँ कुञ्जी" : "New key"}</Label>
            <select
              value={newIdx}
              onChange={(e) => setNewIdx(Number(e.target.value))}
              className="h-9 w-full rounded-[10px] border border-input bg-ivory px-2 text-sm"
            >
              {(questions.find((q) => q.id === qId)?.options ?? []).map((o, i) => (
                <option key={i} value={i}>{String.fromCharCode(65 + i)}</option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">{lang === "ne" ? "कारण (आवश्यक)" : "Reason (required)"}</Label>
            <Input value={reason} onChange={(e) => setReason(e.target.value)} className="h-9 rounded-[10px] bg-ivory" />
          </div>
          <div className="flex items-end">
            <Button size="sm" className="rounded-[10px]" disabled={busy !== null || !qId || !reason.trim()}
              onClick={() => op("correct", { op: "correctKey", questionId: qId, newCorrectIndex: newIdx, reason })}>
              {lang === "ne" ? "सच्याउनुहोस्" : "Correct"}
            </Button>
          </div>
        </div>
        {d.correctionNotes.length > 0 && (
          <ul className="mt-3 space-y-1 text-[11px] text-secondary-slate">
            {d.correctionNotes.map((c, i) => <li key={i}>• {c}</li>)}
          </ul>
        )}
      </div>

      {/* 2026-12-02: End event — the last step, deliberately below the
          results controls. It stays disabled until this event has a
          released snapshot, so archiving can never bury the standings. */}
      <div className={`rounded-[18px] border p-5 qs-card-shadow ${
        lifecycle === "released"
          ? "border-leaf/40 bg-soft-green/40"
          : "border-border bg-card"
      }`}>
        <h3 className="flex items-center gap-2 text-sm font-bold text-ink">
          <Archive size={15} className="text-secondary-slate" aria-hidden />
          {lang === "ne" ? "कार्यक्रम समाप्त गर्ने" : "End the event"}
        </h3>
        <p className="mt-1 max-w-2xl text-xs leading-5 text-secondary-slate">
          {lifecycle === "released"
            ? (lang === "ne"
              ? "नतिजा सार्वजनिक भइसके। कार्यक्रम समाप्त गर्दा प्रकाशित नतिजा नै सार्वजनिक रहन्छ — स्कोरबोर्ड बन्द गरेर कार्यक्रम संग्रहित हुन्छ।"
              : "Results are public. Ending the event keeps the released standings available while closing the scoreboard and archiving the event.")
            : lifecycle === "aborted"
              ? (lang === "ne"
                ? "यो कार्यक्रम रद्द भएको हो — प्रकाशित गर्न नतिजा छैन। संग्रह गरेर हटाउनुहोस्।"
                : "This event was aborted — there are no results to release. Archive it to file it away.")
              : lifecycle === "archived"
                ? (lang === "ne"
                  ? "कार्यक्रम संग्रहित भइसकेको छ; प्रकाशित नतिजा पढ्न योग्य रहन्छ।"
                  : "This event is archived. Its released results remain readable.")
                : lifecycle === "finalized"
                  ? (lang === "ne"
                    ? "पहिले माथिबाट नतिजा प्रकाशित गर्नुहोस् — त्यसपछि मात्र कार्यक्रम समाप्त गर्न सकिन्छ।"
                    : "Release the results first — End event unlocks only after the public snapshot exists.")
                  : lifecycle === "finished"
                    ? (lang === "ne"
                      ? "माथिको नतिजा जाँचेर प्रकाशित गर्नुहोस् — त्यसपछि मात्र कार्यक्रम समाप्त गर्न सकिन्छ।"
                      : "Review the standings above and release them — End event unlocks after that release.")
                    : (lang === "ne"
                      ? "कार्यक्रम समाप्त गर्न अघि राउन्ड बन्द गरेर नतिजा प्रकाशित गर्नुहोस्।"
                      : "Finish the rounds, review the results and release them before the event can be ended.")}
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {lifecycle !== "archived" && (
            <Button
              size="sm"
              className="rounded-[10px]"
              disabled={busy !== null || !["released", "aborted"].includes(lifecycle)}
              onClick={() => void endEvent()}
            >
              <Archive size={14} aria-hidden />
              {busy === "end"
                ? "…"
                : lifecycle === "aborted"
                  ? (lang === "ne" ? "संग्रह गर्ने" : "Archive event")
                  : (lang === "ne" ? "कार्यक्रम समाप्त गर्ने" : "End event")}
            </Button>
          )}
          {["finished", "finalized"].includes(lifecycle) && (
            <span className="text-[11px] font-semibold text-[#8a6a1f]">
              {lang === "ne" ? "नतिजा अझ प्रकाशित भएको छैन।" : "Results are still withheld."}
            </span>
          )}
        </div>
      </div>
    </div>
  )
}
