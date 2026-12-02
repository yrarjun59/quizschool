"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { apiGet, apiPost, ApiCallError } from "@/lib/client/api"
import { useLang, usePolling } from "@/lib/client/hooks"
import { t } from "@/lib/i18n"
import { assignSchoolBadges } from "@/lib/school-code"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { ScrollArea } from "@/components/ui/scroll-area"
import { toast } from "@/hooks/use-toast"
import { StateEmpty, StateError, StateLoading } from "@/components/states"
import {
  Check, X, Clock, Ban, Forward, Eye, Play, Users, Trophy, Mic,
  Pause, RotateCcw, ImageIcon, CheckCircle2, XCircle, ArrowRightCircle,
  AlarmClock, Infinity as InfinityIcon, ListOrdered, Plus, Zap, HandHelping,
} from "lucide-react"

interface NormalState {
  moduleId: string
  moduleState: string
  turn: null | {
    id: string; state: string; turnIndex: number; roundId: string | null
    ownerSchoolId: string | null; activeSchoolId: string | null; questionId: string | null
    tileNumber: number | null; passOrdinal: number; answerDeadline: string | null
    selectionDeadline: string | null
    pausedAt: string | null; pausedRemainingMs: number | null; mediaReady: boolean
    answerTriggeredAt: string | null
    helpRequest: null | { requestedAt: string; schoolId: string; schoolName: string }
    attempts: { ordinal: number; schoolId: string; outcome: string; pointsDelta: number; secondsGiven: number; judgeRecommendation: string | null }[]
  }
  questionPublic: null | {
    prompt: string; promptNp: string | null; format: string; points: number
    category: string | null; media: { url: string; kind: string; caption: string | null }[]
  }
  questionPrivate: null | { answer: string; answerNp: string | null; explanation: string | null; alternatives: string[] }
  round: null | { id: string; title: string; titleNp: string | null; type: string }
  // ROUND FLOW (Batch 15→16): the round-by-round progression — each round has
  // its own question list, target count and short description; a started
  // round must finish before another may start; when every round is
  // complete the flow hands over to the next quiz section (Rapid)
  rounds: {
    id: string; title: string; titleNp: string | null; desc: string | null
    ord: number; enabled: boolean
    assigned: number; asked: number; target: number; complete: boolean
  }[]
  currentRoundId: string | null
  currentRoundIndex: number
  totalRounds: number
  roundsComplete: boolean
  // 2026-12-02: play mode + bank arithmetic (all-in-one drives off these)
  playMode: "rounds" | "allinone"
  bankRemaining: number
  bankPublished: number
  usedQuestionIds: string[]
  askedCount: number
  questionLimit: number | null
  nextSchoolId: string | null
  scoreboard: { schoolId: string; code: string; name: string; total: number }[]
  serverNow: string
  viewer: { canControl: boolean; isJudge: boolean; isStaffView: boolean }
  rulesStatus: { status: string }
}

interface AuthoringMini {
  rounds: { id: string; moduleId: string; title: string; titleNp?: string | null; type: string; enabled: boolean }[]
  questions: {
    id: string; moduleId: string; roundId: string | null; status: string
    prompt: string; promptNp: string | null; format: string; points: number
    answer: string | null; answerNp: string | null; explanation: string | null
    meta: Record<string, unknown>
  }[]
}

/** Server-deadline countdown: displays remaining from serverNow, ticked
 * locally by monotonic elapsed time (no per-second server calls). */
function useDeadline(deadlineIso: string | null, serverNowIso: string | null) {
  const [remaining, setRemaining] = useState<number | null>(null)
  useEffect(() => {
    if (!deadlineIso || !serverNowIso) return
    const deadline = new Date(deadlineIso).getTime()
    const base = new Date(serverNowIso).getTime()
    const started = Date.now()
    const tick = () => {
      const elapsed = Date.now() - started
      setRemaining(Math.max(0, (deadline - base - elapsed) / 1000))
    }
    const first = setTimeout(tick, 0)
    const id = setInterval(tick, 250)
    return () => { clearTimeout(first); clearInterval(id) }
  }, [deadlineIso, serverNowIso])
  return remaining
}

export function NormalCockpit({ competitionId, schools }: {
  competitionId: string
  schools: { id: string; code: string; name: string; nameNp?: string | null; eligible: boolean }[]
}) {
  const { lang } = useLang()
  const [busy, setBusy] = useState<string | null>(null)
  // live round adder: creating a round while the quiz runs never touches
  // the active turn — it is pure configuration for later rounds
  const [addRoundOpen, setAddRoundOpen] = useState(false)
  const [newRoundTitle, setNewRoundTitle] = useState("")

  // 2026-12-02 AUTO-ADVANCE: the host only steers. After a verdict the
  // answer reveals itself, then the next question asks itself to the next
  // school after a short, skippable beat — no Ask/Swap step anywhere.
  const autoFiredRef = useRef<string | null>(null)
  const [autoCountdown, setAutoCountdown] = useState<number | null>(null)
  const [autoHeld, setAutoHeld] = useState(false)

  // rounds + bank questions for the round picker and the live preview
  const authoringPoll = usePolling(
    useCallback(() => apiGet<AuthoringMini>(`/api/competitions/${competitionId}/authoring`), [competitionId]),
    { intervalMs: 6000 }
  )

  const poll = usePolling(
    useCallback(() => apiGet<NormalState>(`/api/competitions/${competitionId}/normal`), [competitionId]),
    { intervalMs: 1000 } // active 1s during live play
  )
  const d = poll.data
  const remaining = useDeadline(d?.turn?.answerDeadline ?? null, d?.serverNow ?? null)

  const send = useCallback(
    async (key: string, body: Record<string, unknown>): Promise<string | null> => {
      setBusy(key)
      try {
        const r = await apiPost<{ data: Record<string, unknown> }>(
          `/api/competitions/${competitionId}/normal`,
          { ...body } // apiPost adds the envelope requestId
        )
        void r
        poll.refresh()
        return null
      } catch (e) {
        toast({ variant: "destructive", description: e instanceof ApiCallError ? e.message : t(lang, "error") })
        poll.refresh()
        return e instanceof ApiCallError ? e.code : "ERROR"
      } finally { setBusy(null) }
    },
    [competitionId, lang, poll]
  )

  // stable handle for the auto-advance effect (send's identity churns with
  // the poll object — the timer must never reset because of a re-render).
  // Auto-fired commands stay SILENT: a benign race (two consoles, a state
  // that moved on) must never toast an error at the host.
  const silentNormalCommand = useCallback(
    async (body: Record<string, unknown>) => {
      try {
        await apiPost(`/api/competitions/${competitionId}/normal`, body)
        poll.refresh()
      } catch { /* auto-advance races are benign */ }
    },
    [competitionId, poll]
  )
  const silentRef = useRef(silentNormalCommand)
  silentRef.current = silentNormalCommand

  // ---- 2026-12-02 AUTO-ADVANCE (the host only steers) ----------------
  // 1) verdict recorded (turn CLOSED) → the answer reveals itself;
  // 2) answer on screen (REVEALED) → a short skippable beat, then the next
  //    question asks itself to the next school (openTurn autoPublish).
  // Pass chains never reach here (the turn stays ANSWERING); PASS_PENDING
  // (host steering) and held countdowns are left alone.
  const autoTurnId = d?.turn?.id ?? null
  const autoTurnState = d?.turn?.state ?? null
  const canControlAuto = d?.viewer.canControl ?? false
  const autoFlowDone = (d?.roundsComplete ?? false) || (d?.playMode === "allinone" && (d?.bankRemaining ?? 1) === 0)
  useEffect(() => {
    if (!canControlAuto || !autoTurnId) { setAutoCountdown(null); return }
    const key = `${autoTurnId}:${autoTurnState}`
    if (autoTurnState === "CLOSED") {
      // reveal the recorded verdict automatically after a short beat
      setAutoCountdown(null)
      if (autoFiredRef.current === key) return
      autoFiredRef.current = key
      const t = setTimeout(() => {
        void silentRef.current({ command: "normal.reveal" })
      }, 1600)
      return () => clearTimeout(t)
    }
    if (autoTurnState === "REVEALED" && !autoFlowDone) {
      if (autoHeld || autoFiredRef.current === key) { setAutoCountdown(null); return }
      let n = 6
      setAutoCountdown(n)
      const iv = setInterval(() => {
        n -= 1
        setAutoCountdown(Math.max(0, n))
        if (n <= 0) {
          clearInterval(iv)
          autoFiredRef.current = key
          setAutoCountdown(null)
          void silentRef.current({ command: "normal.openTurn", autoPublish: true })
        }
      }, 1000)
      return () => clearInterval(iv)
    }
    setAutoCountdown(null)
  }, [autoTurnId, autoTurnState, canControlAuto, autoFlowDone, autoHeld])

  // add a round LIVE (works while the quiz runs — configuration only)
  async function addRoundLive() {
    const title = newRoundTitle.trim()
    if (title.length < 2 || !authoringPoll.data) return
    setBusy("addRound")
    try {
      const normalModId = authoringPoll.data.rounds[0]?.moduleId
        ?? ""
      await apiPost(`/api/competitions/${competitionId}/authoring`, {
        op: "createRound",
        moduleId: normalModId,
        round: { title, type: "direct", enabled: true },
      })
      toast({
        description: lang === "ne"
          ? `"${title}" थपियो — अघिल्ला राउन्ड सकिएपछि आफैँ खुल्छ।`
          : `"${title}" added — it joins the flow once the earlier rounds complete.`,
      })
      setNewRoundTitle("")
      setAddRoundOpen(false)
      authoringPoll.refresh()
    } catch (e) {
      toast({ variant: "destructive", description: e instanceof ApiCallError ? e.message : t(lang, "error") })
    } finally { setBusy(null) }
  }

  // Batch 16 (Q5): START A ROUND — any unfinished enabled round may be
  // picked from its card while no round is in play; once started, that
  // round must finish (the engine enforces ROUND_ACTIVE). This replaces
  // the old blind "Next round" skip button.
  async function startRoundNow(roundId: string, title: string) {
    setBusy(`round-${roundId}`)
    try {
      await apiPost(`/api/competitions/${competitionId}/normal`, {
        command: "normal.startRound",
        roundId,
      })
      toast({
        description: lang === "ne"
          ? `अब "${title}" सुरु भयो — पहिलो प्रश्न आफैँ सोधिन्छ।`
          : `"${title}" starts now — the first question asks itself.`,
      })
      // 2026-12-02 auto-advance: the first question of the round asks
      // itself immediately — the host steers, never presses Ask.
      try {
        await apiPost(`/api/competitions/${competitionId}/normal`, {
          command: "normal.openTurn",
          autoPublish: true,
        })
      } catch { /* the open errors loudly below if the bank is empty */ }
      poll.refresh()
    } catch (e) {
      toast({ variant: "destructive", description: e instanceof ApiCallError ? e.message : t(lang, "error") })
      poll.refresh()
    } finally { setBusy(null) }
  }

  // all rounds complete → offer the next quiz section (Rapid) — host-controlled
  async function startRapidAfterRounds() {
    setBusy("startRapid")
    try {
      await apiPost(`/api/competitions/${competitionId}/launch`, { op: "startRound", moduleType: "QUICK" })
      toast({
        description: lang === "ne"
          ? "र्‍यापिड क्विज तयार — Rapid Fire ट्याबमा गई सेटअप र Start थिच्नुहोस्।"
          : "Rapid Quiz prepared — open the Rapid Fire tab, configure and press Start.",
      })
    } catch (e) {
      toast({ variant: "destructive", description: e instanceof ApiCallError ? e.message : t(lang, "error") })
    } finally { setBusy(null) }
  }

  // mnemonic badges (GYAN/EVER) — the demo's scoreboard identity, derived
  // from names; roster codes stay the system identity underneath. Keep this
  // hook above the loading return so the hook order is stable.
  const badges = useMemo(() => assignSchoolBadges(schools), [schools])

  if (!d) {
    return poll.error
      ? <StateError message={poll.error} retry={poll.refresh} />
      : <StateLoading />
  }

  const turn = d.turn
  const schoolById = (id: string | null) => schools.find((s) => s.id === id)
  const activeSchool = schoolById(turn?.activeSchoolId ?? null)
  const ownerSchool = schoolById(turn?.ownerSchoolId ?? null)
  const nextSchool = schoolById(d.nextSchoolId)
  const canControl = d.viewer.canControl
  const badgeOf = (id: string | null | undefined) => {
    const s = schoolById(id ?? null)
    return (id && badges.get(id)) || s?.code || "?"
  }

  // module not started
  if (d.moduleState !== "active" && d.moduleState !== "paused") {
    return (
      <div className="rounded-[18px] border border-dashed border-border bg-ivory p-8 text-center">
        <Play className="mx-auto text-secondary-slate/50" size={40} aria-hidden />
        <h3 className="font-editorial mt-3 text-xl font-semibold text-ink">
          {lang === "ne" ? "सामान्य क्विज अझ सुरु भएको छैन" : "Normal Quiz is not running yet"}
        </h3>
        <p className="mt-2 text-sm text-secondary-slate">
          {lang === "ne"
            ? "कार्यक्रम चलिरहेको छ — Launch ट्याबमा गई 'सामान्य क्विज' छान्नुहोस्।"
            : "The event is live. Choose Normal Quiz in the Launch tab to start this round."}
        </p>
      </div>
    )
  }

  const usedIds = new Set(d.usedQuestionIds)
  const noOpenTurn = !turn || turn.state === "CLOSED" || turn.state === "REVEALED"
  const limitReached = d.questionLimit !== null && d.askedCount >= d.questionLimit
  // 2026-12-02: the flow is DONE when all rounds finished (rounds mode) or
  // the whole bank has been asked (all-in-one) — hands over to the Rapid section
  const flowDone = d.roundsComplete || (d.playMode === "allinone" && d.bankRemaining === 0)
  // the active school has taken the mic — the host's verdicts unlock only now
  const micTaken = !!turn?.answerTriggeredAt
  const currentRoundView = d.rounds.find((r) => r.id === d.currentRoundId) ?? null
  const pickedQuestion = turn?.questionId
    ? (authoringPoll.data?.questions.find((q) => q.id === turn.questionId) ?? null)
    : null
  // the private panel works even before publish (SELECTED) via the bank copy
  const priv = d.questionPrivate ?? (pickedQuestion
    ? {
        answer: pickedQuestion.answer ?? "—",
        answerNp: pickedQuestion.answerNp,
        explanation: pickedQuestion.explanation,
        alternatives: (pickedQuestion.meta?.alternatives as string[] | undefined) ?? [],
      }
    : null)

  return (
    <div className="space-y-4">
      {/* inline glow animation for the active school row */}
      <style>{`
        .qs-active-glow { animation: qs-cockpit-glow 2.2s ease-in-out infinite; }
        @keyframes qs-cockpit-glow {
          0%, 100% { box-shadow: 0 0 0 0 rgba(62,125,90,0.30); }
          50% { box-shadow: 0 0 0 6px rgba(62,125,90,0.10); }
        }
      `}</style>

      {/* ---------------- round summary bar ----------------
          The at-a-glance strip above the control bar: the round in play,
          its asked/target, and the event-wide asked total. ALL-IN-ONE mode
          (2026-12-02) shows the bank stats instead of a round label. */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl border border-border bg-muted-sand/60 px-4 py-2.5">
        {d.playMode === "allinone" ? (
          <>
            <span className="flex items-center gap-1.5 text-sm font-bold text-ink">
              <InfinityIcon size={15} className="text-leaf" aria-hidden />
              {lang === "ne" ? "सबै-एक-साथ (All-in-one)" : "All-in-one"}
            </span>
            <span className="qs-clock text-sm font-semibold text-secondary-slate">
              {lang === "ne"
                ? `${d.bankRemaining} प्रश्न बाँकी / ${d.bankPublished}`
                : `${d.bankRemaining} of ${d.bankPublished} questions remaining`}
            </span>
          </>
        ) : (
          <>
            <span className="text-sm font-bold text-ink">
              {currentRoundView
                ? (lang === "ne" ? `राउन्ड ${d.currentRoundIndex}` : `Round ${d.currentRoundIndex}`)
                : (lang === "ne" ? "राउन्ड —" : "Round —")}
            </span>
            {currentRoundView && (
              <span className="qs-clock text-sm font-semibold text-secondary-slate">
                {lang === "ne"
                  ? `यस राउन्डमा ${currentRoundView.asked}/${currentRoundView.target} सोधिएको`
                  : `${currentRoundView.asked}/${currentRoundView.target} asked this round`}
              </span>
            )}
          </>
        )}
        <span className="qs-clock text-sm font-semibold text-secondary-slate">
          {lang === "ne" ? `कुल ${d.askedCount} सोधिएको` : `${d.askedCount} asked in total`}
        </span>
      </div>

      {/* ---------------- top control bar ---------------- */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[16px] border border-border bg-card px-4 py-3 qs-card-shadow">
        <div className="flex min-w-0 flex-wrap items-center gap-3">
          <Badge variant="outline" className="rounded-full border-gold/40 bg-gold/10 text-[#8a6a1f]">
            {lang === "ne" ? "पालो" : "Turn"} {turn?.turnIndex ?? 0}
            {turn && turn.passOrdinal > 0 ? ` · ${lang === "ne" ? "पास" : "pass"} #${turn.passOrdinal}` : ""}
          </Badge>
          <span className="text-[11px] font-bold uppercase tracking-wide text-secondary-slate">{turn?.state ?? "—"}</span>

          {/* ROUND FLOW progress: the quiz plays round by round — a round
              finishes before the next one starts. Each round carries its own
              question target; more rounds can be added live. ALL-IN-ONE mode
              swaps this strip for the bank stat in the summary bar above. */}
          {d.playMode === "rounds" && (
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-leaf/40 bg-soft-green px-3 py-1 text-[11px] font-bold text-leaf">
              <ListOrdered size={12} aria-hidden />
              {d.roundsComplete
                ? (lang === "ne" ? "सबै राउन्ड सम्पन्न" : "All rounds complete")
                : `${lang === "ne" ? "राउन्ड" : "Round"} ${d.currentRoundIndex} / ${d.totalRounds}`}
            </span>
            {!d.roundsComplete && currentRoundView && (
              <span className="qs-clock text-[11px] font-bold text-ink">
                {currentRoundView.asked}/{currentRoundView.target}{" "}
                {lang === "ne" ? "प्रश्न — यो राउन्डमा" : "questions — this round"}
              </span>
            )}
            {/* round segments: done = leaf, current = gold, future = sand —
                the at-a-glance strip; each segment shows its asked/target
                beneath it, and the ROUND CARDS below carry the per-round
                controls (Batch 16) */}
            <span className="flex items-end gap-1.5">
              {d.rounds.filter((r) => r.enabled).map((r) => (
                <span
                  key={r.id}
                  title={`${r.title} — ${r.asked}/${r.target}`}
                  className="flex flex-col items-center gap-1"
                >
                  <span
                    className={`h-1.5 rounded-full qs-transition-all ${
                      r.id === d.currentRoundId
                        ? "w-6 bg-gold"
                        : r.complete
                          ? "w-3 bg-leaf"
                          : "w-3 bg-muted-sand border border-border"
                    }`}
                  />
                  <span className="qs-clock text-[10px] leading-none text-secondary-slate">
                    {r.asked}/{r.target}
                  </span>
                </span>
              ))}
            </span>
            {/* add a round LIVE — configuration only, never interrupts the
                active turn or the running communication flow */}
            {canControl && (
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => setAddRoundOpen(!addRoundOpen)}
                className="inline-flex items-center gap-1 rounded-full border border-leaf/40 bg-soft-green px-2.5 py-1 text-[11px] font-bold text-leaf qs-transition hover:bg-leaf hover:text-ivory"
                aria-expanded={addRoundOpen}
              >
                <Plus size={11} aria-hidden /> {lang === "ne" ? "राउन्ड थप्ने" : "Add round"}
              </button>
            )}

            {/* live add-round inline form */}
            {addRoundOpen && canControl && (
              <div className="flex w-full flex-wrap items-center gap-2 rounded-[12px] border border-leaf/30 bg-soft-green/40 px-3 py-2">
                <Input
                  value={newRoundTitle}
                  onChange={(e) => setNewRoundTitle(e.target.value)}
                  placeholder={lang === "ne" ? "नयाँ राउन्डको नाम (जस्तै: Round 8)" : "New round name (e.g. Round 8)"}
                  className="h-8 min-w-40 flex-1 rounded-[10px] bg-ivory text-xs"
                  aria-label={lang === "ne" ? "नयाँ राउन्डको नाम" : "New round name"}
                />
                <Button
                  size="sm" className="h-8 rounded-[10px]"
                  disabled={busy !== null || newRoundTitle.trim().length < 2}
                  onClick={addRoundLive}
                >
                  <Plus size={12} aria-hidden /> {busy === "addRound" ? (lang === "ne" ? "थपिँदै …" : "Adding …") : (lang === "ne" ? "थप्ने" : "Add")}
                </Button>
                <p className="w-full text-[10px] leading-4 text-secondary-slate">
                  {lang === "ne"
                    ? "क्विज चलिरहँदा पनि थप्न सकिन्छ — चालु प्रश्न वा टाइमरमा असर गर्दैन; अघिल्ला राउन्ड सकिएपछि खुल्छ।"
                    : "Can be added while the quiz runs — the current question and timer are never interrupted; it opens once the earlier rounds complete."}
                </p>
              </div>
            )}
          </div>
          )}

          <span className="qs-clock text-xs font-bold text-ink">
            {lang === "ne" ? "कुल प्रश्न" : "Questions"} {d.askedCount}
          </span>
        </div>

        <div className={`qs-clock flex items-baseline rounded-[12px] border px-4 py-1.5 text-3xl font-bold ${
          remaining !== null && remaining <= 10
            ? "border-destructive/40 bg-destructive/10 text-destructive"
            : "border-leaf/30 bg-soft-green text-leaf"
        }`}>
          {remaining !== null
            ? `${Math.floor(remaining / 60)}:${String(Math.floor(remaining % 60)).padStart(2, "0")}`
            : "—:—"}
        </div>
      </div>

      {/* ---------------- ROUND CARDS (Batch 16, Q5) ----------------
          Every round on its own card: number, title, the short description
          from the Question Bank bookshelf, and its state — complete, in
          play, ready to start, or LOCKED while another round is in play.
          Any ready round may be started ("start now"); a started round
          must finish first (the engine enforces it; the cards reflect it).
          ALL-IN-ONE mode (2026-12-02) has no rounds — no cards at all. */}
      {d.playMode === "rounds" && !d.roundsComplete && d.rounds.length > 0 && (
        <section
          aria-label={lang === "ne" ? "राउन्ड कार्डहरू" : "Round cards"}
          className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3"
        >
          {d.rounds.map((r) => {
            const inPlay = r.id === d.currentRoundId
            // a sibling round is locked while another round is in play
            const locked = !inPlay && !!d.currentRoundId
            const ready = !inPlay && !locked && r.enabled && !r.complete
            const stateChip = !r.enabled
              ? { cls: "border-border bg-muted-sand text-secondary-slate", label: lang === "ne" ? "निष्क्रिय" : "off" }
              : r.complete
                ? { cls: "border-leaf/30 bg-soft-green text-leaf", label: lang === "ne" ? "सम्पन्न" : "complete" }
                : inPlay
                  ? { cls: "border-gold/50 bg-gold/10 text-[#8a6a1f]", label: lang === "ne" ? "चालु" : "in play" }
                  : locked
                    ? { cls: "border-border bg-muted-sand text-secondary-slate", label: lang === "ne" ? "बन्द" : "locked" }
                    : { cls: "border-leaf/40 bg-soft-green/60 text-leaf", label: lang === "ne" ? "तयार" : "ready" }
            return (
              <div
                key={r.id}
                className={`rounded-[14px] border p-3.5 qs-transition ${
                  inPlay
                    ? "border-gold/60 bg-gold/10 ring-1 ring-gold/40"
                    : locked
                      ? "border-border bg-muted-sand/60 opacity-70"
                      : r.complete
                        ? "border-leaf/30 bg-soft-green/30"
                        : "border-border bg-card hover:border-leaf/50"
                }`}
              >
                <div className="flex items-start gap-3">
                  <span className={`qs-clock mt-0.5 text-xl font-bold ${
                    r.complete ? "text-leaf" : inPlay ? "text-[#8a6a1f]" : "text-ink"
                  }`}>
                    {r.ord}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-1.5">
                      <span className="truncate text-[13px] font-bold text-ink">
                        {lang === "ne" && r.titleNp ? r.titleNp : r.title}
                      </span>
                      <span className={`inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide ${stateChip.cls}`}>
                        {r.complete && <CheckCircle2 size={9} aria-hidden />}
                        {inPlay && <span className="relative flex h-1.5 w-1.5" aria-hidden>
                          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#8a6a1f] opacity-60" />
                          <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-[#8a6a1f]" />
                        </span>}
                        {stateChip.label}
                      </span>
                    </p>
                    {r.desc && (
                      <p className="mt-0.5 truncate text-[11px] text-secondary-slate qs-wrap-anywhere">{r.desc}</p>
                    )}
                    <p className="qs-clock mt-1 text-[10px] font-bold text-secondary-slate">
                      {r.asked}/{r.target} {lang === "ne" ? "प्रश्न" : "questions"}
                      {r.assigned === 0 && r.enabled && !r.complete ? ` · ${lang === "ne" ? "पूलबाट" : "from pool"}` : ""}
                    </p>
                  </div>
                </div>
                {/* start control: only on a READY round, only for the host */}
                {ready && canControl && (
                  <Button
                    size="sm"
                    className="mt-2.5 w-full rounded-[10px]"
                    disabled={busy !== null}
                    onClick={() => startRoundNow(r.id, lang === "ne" && r.titleNp ? r.titleNp : r.title)}
                  >
                    <Play size={12} aria-hidden />
                    {busy === `round-${r.id}`
                      ? (lang === "ne" ? "सुरु हुँदै …" : "Starting …")
                      : (lang === "ne" ? "यही राउन्ड अहिले सुरु" : "Start this round now")}
                  </Button>
                )}
                {ready && !canControl && (
                  <p className="mt-2 text-center text-[10px] font-semibold text-secondary-slate">
                    {lang === "ne" ? "सञ्चालकले सुरु गर्ने" : "waiting for the host"}
                  </p>
                )}
              </div>
            )
          })}
        </section>
      )}

      <div className="grid gap-4 lg:grid-cols-[250px_1fr_300px]">
        {/* LEFT: schools + scoreboard */}
        <aside className="space-y-3">
          <div className="rounded-[14px] border border-border bg-ivory p-3">
            <p className="text-[11px] font-bold uppercase tracking-wide text-secondary-slate">
              {lang === "ne" ? "विद्यालय / पालो" : "Schools / turn"}
            </p>
            <ul className="mt-2 space-y-1.5">
              {schools.map((s) => {
                const isActive = s.id === turn?.activeSchoolId
                const isOwner = s.id === turn?.ownerSchoolId
                const attempted = turn?.attempts.some((a) => a.schoolId === s.id) ?? false
                return (
                  <li
                    key={s.id}
                    className={`flex items-center justify-between gap-2 rounded-[10px] border px-2.5 py-2 text-xs ${
                      isActive
                        ? "qs-active-glow border-leaf/50 bg-soft-green font-bold text-ink"
                        : isOwner
                          ? "border-transparent bg-muted-sand/60 text-ink"
                          : attempted
                            ? "border-transparent text-secondary-slate/60 line-through"
                            : "border-transparent text-secondary-slate"
                    }`}
                  >
                    <span className="truncate">{badges.get(s.id) ?? s.code}</span>
                    {isActive && (
                      turn?.answerTriggeredAt ? (
                        <Mic size={13} className="shrink-0 text-leaf" aria-label="answering" />
                      ) : (
                        <span className="relative flex h-2.5 w-2.5 shrink-0" aria-label="waiting for mic" title={lang === "ne" ? "माइक प्रतीक्षामा" : "waiting for the mic"}>
                          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-gold opacity-60" />
                          <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-gold" />
                        </span>
                      )
                    )}
                    {!isActive && isOwner && <span className="text-[10px]">{lang === "ne" ? "मालिक" : "owner"}</span>}
                    {!isActive && !isOwner && attempted && (
                      <span className="text-[10px]">{lang === "ne" ? "पास" : "passed"}</span>
                    )}
                  </li>
                )
              })}
            </ul>
          </div>

          <div className="rounded-[14px] border border-border bg-ivory p-3">
            <p className="flex items-center gap-1 text-[11px] font-bold uppercase tracking-wide text-secondary-slate">
              <Trophy size={11} aria-hidden /> {lang === "ne" ? "स्कोरबोर्ड" : "Scoreboard"}
            </p>
            <ul className="mt-2 space-y-1">
              {[...d.scoreboard].sort((a, b) => b.total - a.total).map((s) => (
                <li key={s.schoolId} className="flex items-center justify-between text-xs">
                  <span className="truncate text-secondary-slate">{badges.get(s.schoolId) ?? s.code}</span>
                  <span className={`qs-clock font-bold ${s.total < 0 ? "text-destructive" : "text-ink"}`}>{s.total}</span>
                </li>
              ))}
            </ul>
          </div>
        </aside>

        {/* CENTER: question + steering */}
        <section className="flex flex-col rounded-[14px] border border-border bg-ivory p-5">
          {/* ---- no open turn: the one big steering button ---- */}
          {noOpenTurn && (
            <div className="flex flex-1 flex-col items-center justify-center gap-4 py-8 text-center">
              {/* CLOSED but not yet revealed — the verdict was recorded: the
                  answer REVEALS ITSELF (auto-advance, 2026-12-02); the button
                  stays for an instant manual reveal. The verdict bar hides
                  once the turn closes, so this is the ONLY reachable reveal
                  control after a verdict — and it must render in BOTH the
                  rounds-complete and mid-round branches, because the LAST
                  question of the last round closes and completes together) */}
              {turn?.state === "CLOSED" && d.questionPublic && (
                <div className="w-full rounded-[12px] border border-gold/50 bg-gold/10 px-4 py-4 text-center">
                  <p className="flex items-center justify-center gap-2 text-xs font-bold text-[#8a6a1f]">
                    <span className="relative flex h-2 w-2" aria-hidden>
                      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#8a6a1f] opacity-60" />
                      <span className="relative inline-flex h-2 w-2 rounded-full bg-[#8a6a1f]" />
                    </span>
                    {lang === "ne"
                      ? "निर्णय भयो — उत्तर आफैँ प्रकाशन हुँदैछ …"
                      : "The verdict is in — the answer is revealing itself …"}
                  </p>
                  {canControl ? (
                    <Button
                      variant="outline"
                      className="mt-2 rounded-[12px] px-5 py-3 text-sm font-bold"
                      disabled={busy !== null}
                      onClick={() => send("reveal", { command: "normal.reveal" })}
                    >
                      <Eye aria-hidden /> {lang === "ne" ? "अहिले नै प्रकाशन गर्ने" : "Reveal now"}
                    </Button>
                  ) : (
                    <p className="mt-1 text-xs text-secondary-slate">
                      {lang === "ne" ? "सञ्चालकले उत्तर प्रकाशन गर्ने प्रतीक्षामा।" : "Waiting for the host to reveal."}
                    </p>
                  )}
                </div>
              )}
              {flowDone ? (
                /* FLOW DONE → the next quiz section (Rapid), host-
                   controlled: start once everyone is ready. Participants see
                   the "Normal Quiz has finished" notification on their desks. */
                <>
                  <ListOrdered className="text-leaf" size={34} aria-hidden />
                  <h3 className="font-editorial text-xl font-semibold text-ink">
                    {d.playMode === "allinone"
                      ? (lang === "ne" ? "पूरा बैंक सोधियो — सामान्य क्विज सकियो" : "The whole bank has been asked — the Normal Quiz has finished")
                      : (lang === "ne" ? "सबै राउन्ड सम्पन्न — सामान्य क्विज सकियो" : "All rounds complete — the Normal Quiz has finished")}
                  </h3>
                  <p className="max-w-md text-sm leading-6 text-secondary-slate">
                    {lang === "ne"
                      ? `${d.askedCount} प्रश्न सोधियो। सहभागीहरूको स्क्रिनमा "अर्को खण्ड तयार छ" भन्ने सूचना देखिन्छ।`
                      : `${d.askedCount} questions asked. Participants see the "next section is ready" notification on their screens.`}
                  </p>
                  {canControl && (
                    <div className="w-full max-w-md rounded-[14px] border border-gold/40 bg-gold/10 px-4 py-4 text-left">
                      <p className="flex items-center gap-1.5 text-sm font-bold text-[#8a6a1f]">
                        <Zap size={15} aria-hidden />
                        {lang === "ne" ? "अर्को खण्ड (वैकल्पिक): र्‍यापिड क्विज" : "Next module (optional): Rapid Fire"}
                      </p>
                      <p className="mt-1 text-xs leading-5 text-secondary-slate">
                        {lang === "ne"
                          ? "र्‍यापिड क्विज छुट्टै खण्ड हो, राउन्ड होइन — चाहनुहुन्छ भने मात्र सुरु गर्नुहोस्। यसको आफ्नै नियमावली छ (कुल समय, कुल प्रश्न, अङ्क, जरिवाना)। नगर्ने हो भने यहीँबाट इभेन्ट टुङ्ग्याउन सकिन्छ।"
                          : "Rapid Fire is a separate module, not a round — start it only if you want it. It carries its own rulebook (total timer, total questions, points, penalty). Skip it and end the event from here if you're done."}
                      </p>
                      <div className="mt-3 flex flex-wrap gap-2">
                        <Button
                          className="rounded-[10px] bg-gold text-ink hover:bg-gold/90"
                          disabled={busy !== null}
                          onClick={startRapidAfterRounds}
                        >
                          <Zap size={14} aria-hidden />
                          {busy === "startRapid"
                            ? (lang === "ne" ? "तयारी हुँदै …" : "Preparing …")
                            : (lang === "ne" ? "र्‍यापिड क्विजमा जाने" : "Proceed to Rapid Quiz")}
                        </Button>
                        {d.playMode === "rounds" && (
                          <Button
                            variant="outline" size="sm"
                            className="rounded-[10px]"
                            disabled={busy !== null}
                            onClick={() => setAddRoundOpen(true)}
                          >
                            <Plus size={13} aria-hidden /> {lang === "ne" ? "अझ एउटा राउन्ड थप्ने" : "Add another round"}
                          </Button>
                        )}
                      </div>
                    </div>
                  )}
                </>
              ) : limitReached ? (
                <>
                  <ListOrdered className="text-[#8a6a1f]" size={34} aria-hidden />
                  <h3 className="font-editorial text-xl font-semibold text-ink">
                    {lang === "ne" ? "प्रश्न सीमा पुग्यो" : "Question limit reached"}
                  </h3>
                  <p className="max-w-md text-sm text-secondary-slate">
                    {lang === "ne"
                      ? `${d.askedCount} प्रश्न सोधिइसक्यो (सीमा ${d.questionLimit})। सीमा बढाउनुहोस् वा राउन्ड समाप्त गर्नुहोस्।`
                      : `${d.askedCount} questions asked (limit ${d.questionLimit}). Raise the limit or finish the round.`}
                  </p>
                  {canControl && (
                    <div className="flex flex-wrap justify-center gap-2">
                      <Button
                        className="rounded-[10px]"
                        disabled={busy !== null}
                        onClick={() => send("limitup", {
                          command: "normal.setQuestionLimit",
                          questionLimit: (d.questionLimit ?? 0) + 10,
                        })}
                      >
                        {lang === "ne" ? "सीमा +१० बढाउने" : "Raise limit +10"}
                      </Button>
                      <Button
                        variant="outline" className="rounded-[10px]"
                        disabled={busy !== null}
                        onClick={() => send("limitoff", { command: "normal.setQuestionLimit", questionLimit: null })}
                      >
                        <InfinityIcon aria-hidden /> {lang === "ne" ? "सीमा हटाउने" : "Remove limit"}
                      </Button>
                    </div>
                  )}
                </>
              ) : (
                <>
                  {turn?.state === "REVEALED" && d.questionPublic && (
                    <div className="w-full rounded-[12px] border border-leaf/30 bg-soft-green/40 p-4">
                      <p className="text-[10px] font-bold uppercase tracking-wide text-leaf">
                        {lang === "ne" ? "खोलिएको उत्तर" : "Revealed answer"}
                      </p>
                      <p className="mt-1 text-base font-bold text-ink">{priv?.answer ?? "—"}</p>
                    </div>
                  )}
                  {/* 2026-12-02 auto-advance: the next question asks itself
                      after a short beat — skippable (Ask now) and holdable */}
                  {turn?.state === "REVEALED" && canControl && (
                    <div className="w-full max-w-md rounded-[12px] border border-leaf/40 bg-card px-4 py-3">
                      <p className="flex flex-wrap items-center justify-center gap-2 text-sm font-bold text-ink">
                        <Forward size={14} className="text-leaf" aria-hidden />
                        {autoCountdown !== null
                          ? (lang === "ne"
                            ? `अर्को प्रश्न ${autoCountdown}s मा — ${badgeOf(nextSchool?.id)}`
                            : `Next question in ${autoCountdown}s — ${badgeOf(nextSchool?.id)}`)
                          : (lang === "ne"
                            ? `अर्को प्रश्न: ${badgeOf(nextSchool?.id)}`
                            : `Next question: ${badgeOf(nextSchool?.id)}`)}
                      </p>
                      <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
                        <Button
                          size="sm"
                          className="rounded-[10px] bg-leaf hover:bg-leaf/90"
                          disabled={busy !== null}
                          onClick={() => send("open", { command: "normal.openTurn", autoPublish: true })}
                        >
                          <Forward size={13} aria-hidden /> {lang === "ne" ? "अहिले नै सोध्ने" : "Ask now"}
                        </Button>
                        {autoCountdown !== null && (
                          <Button
                            size="sm" variant="outline"
                            className="rounded-[10px]"
                            onClick={() => setAutoHeld(true)}
                          >
                            {lang === "ne" ? "रोक्नुहोस्" : "Hold"}
                          </Button>
                        )}
                        {autoHeld && (
                          <Button
                            size="sm" variant="ghost"
                            className="rounded-[10px] text-secondary-slate"
                            onClick={() => setAutoHeld(false)}
                          >
                            {lang === "ne" ? "आफैँ जारी राख्ने" : "Resume auto"}
                          </Button>
                        )}
                      </div>
                    </div>
                  )}
                  {canControl && (d.currentRoundId || d.playMode === "allinone") ? (
                    <Button
                      className="rounded-[14px] bg-leaf px-8 py-6 text-lg font-bold hover:bg-leaf/90"
                      disabled={busy !== null || !nextSchool}
                      onClick={() => send("open", { command: "normal.openTurn", autoPublish: true })}
                    >
                      <Forward aria-hidden />
                      {lang === "ne" ? "अर्को प्रश्न →" : "Next question →"}{" "}
                      {nextSchool ? (lang === "ne" && nextSchool.nameNp ? nextSchool.nameNp : nextSchool.name) : "—"}
                    </Button>
                  ) : canControl && d.playMode === "rounds" ? (
                    /* Batch 16: no round in play yet — steer the host to the
                       round cards instead of a dead button */
                    <div className="rounded-[14px] border border-gold/40 bg-gold/10 px-5 py-4 text-left">
                      <p className="text-sm font-bold text-[#8a6a1f]">
                        {lang === "ne" ? "कुन राउन्ड सुरु गर्ने? माथिका कार्डबाट छान्नुहोस्।" : "Which round opens first? Pick one on the cards above."}
                      </p>
                      <p className="mt-1 text-xs leading-5 text-secondary-slate">
                        {lang === "ne"
                          ? "जुनसुकै तयार राउन्डबाट सुरु गर्न सकिन्छ; सुरु भएको राउन्ड पूरा गरिन्छ।"
                          : "Any ready round may start first; a started round must then be played out."}
                      </p>
                    </div>
                  ) : (
                    <p className="text-sm font-semibold text-secondary-slate">
                      {lang === "ne" ? "सञ्चालक राउन्ड छान्ने प्रतीक्षामा।" : "Waiting for the host to start a round."}
                    </p>
                  )}
                  {d.currentRoundId && (
                    <p className="max-w-sm text-xs leading-5 text-secondary-slate">
                      {lang === "ne"
                        ? `राउन्ड ${d.currentRoundIndex}/${d.totalRounds} कै प्रश्न आउँछ — सर्भर पालो घुमाउँछ र नसोधिएको प्रश्न छान्छ, दोहोरिँदैन। राउन्ड सकिएपछि कार्डबाट अर्को सुरु गर्नुहोस्।`
                        : `Questions come from Round ${d.currentRoundIndex}/${d.totalRounds} — the server auto-rotates the turn and picks a random unused question. When it finishes, start the next round from the cards.`}
                    </p>
                  )}
                </>
              )}
            </div>
          )}

          {/* ---- SELECTED / TURN_PREP: transient hand-off (2026-12-02) ----
              The Ask/Swap step is GONE: openTurn now publishes in the same
              stroke, so a turn parked in SELECTED only appears when the
              auto-publish failed (rare) — a single fallback button covers it. */}
          {!noOpenTurn && turn && ["SELECTED", "TURN_PREP"].includes(turn.state) && (
            <div className="flex flex-1 flex-col items-center justify-center text-center">
              <p className="text-[11px] font-bold uppercase tracking-wide text-secondary-slate">
                {lang === "ne" ? "यो पालोको विद्यालय" : "Turn belongs to"} · {badgeOf(ownerSchool?.id)} {ownerSchool ? `— ${lang === "ne" && ownerSchool.nameNp ? ownerSchool.nameNp : ownerSchool.name}` : ""}
              </p>
              {turn.questionId ? (
                <>
                  <div className="mt-3 flex flex-wrap items-center justify-center gap-2 text-[11px] font-semibold">
                    <Badge variant="outline" className="rounded-full border-leaf/30 bg-soft-green text-leaf">{pickedQuestion?.format ?? d.questionPublic?.format ?? "—"}</Badge>
                    <Badge variant="outline" className="rounded-full bg-muted-sand">{pickedQuestion?.points ?? d.questionPublic?.points ?? "—"} pts</Badge>
                    {d.round && <Badge variant="outline" className="rounded-full border-gold/40 bg-gold/10 text-[#8a6a1f]">{d.round.title}</Badge>}
                  </div>
                  <p className="mt-3 max-w-2xl text-lg font-semibold leading-relaxed text-ink qs-wrap-anywhere">
                    {pickedQuestion?.prompt || d.questionPublic?.prompt ||
                      (pickedQuestion && pickedQuestion.format !== "text" ? `(${pickedQuestion.format} — media question)` : "—")}
                  </p>
                  {pickedQuestion?.promptNp && (
                    <p className="font-np mt-2 text-base text-secondary-slate qs-wrap-anywhere">{pickedQuestion.promptNp}</p>
                  )}
                </>
              ) : (
                <p className="mt-3 text-sm font-semibold text-secondary-slate">
                  {lang === "ne" ? "प्रश्न तोकिएको छैन।" : "No question assigned."}
                </p>
              )}

              {canControl && (
                <div className="mt-5">
                  {/* fallback only — the normal flow asks automatically */}
                  <Button
                    variant="outline"
                    className="rounded-[12px] px-6 py-4 text-base font-bold"
                    disabled={busy !== null || !turn.questionId}
                    onClick={() => send("publish", { command: "normal.publish" })}
                  >
                    <Eye aria-hidden /> {lang === "ne" ? "अहिले नै सोध्ने" : "Ask it now"}
                  </Button>
                  <p className="mt-2 max-w-sm text-[11px] leading-4 text-secondary-slate">
                    {lang === "ne"
                      ? "प्रश्न आफैँ प्रकाशित हुँदैछ — यो बटन पूर्व-रूपान्तरणका लागि मात्र।"
                      : "The question publishes automatically — this button is only a fallback."}
                  </p>
                </div>
              )}
            </div>
          )}

          {/* ---- SELECTION_OPEN: participant picks a tile/category ---- */}
          {turn?.state === "SELECTION_OPEN" && (
            <div className="flex flex-1 flex-col items-center justify-center text-center">
              <Users className="text-leaf/60" size={36} aria-hidden />
              <p className="mt-3 max-w-md text-sm font-semibold text-ink">
                {badgeOf(activeSchool?.id)} {lang === "ne" ? "प्रश्न छान्दै …" : "is selecting a question …"}
              </p>
              <p className="mt-1 text-xs text-secondary-slate">
                {lang === "ne" ? "सहभागी स्क्रिनमा टायल/विषय छनोट देखिन्छ।" : "The participant screen shows tile/category selection."}
              </p>
            </div>
          )}

          {/* ---- PUBLISHED / ANSWERING / ADJUDICATION: the live question ---- */}
          {turn && ["PUBLISHED", "ANSWERING", "ADJUDICATION", "PASS_PENDING", "CLOSED", "REVEALED"].includes(turn.state) && d.questionPublic && (
            <div className="flex flex-1 flex-col items-center justify-center text-center">
              <p className="text-[11px] font-bold uppercase tracking-wide text-secondary-slate">
                {badgeOf(ownerSchool?.id)}
                {turn.passOrdinal > 0 ? ` · ${lang === "ne" ? "पास" : "pass"} #${turn.passOrdinal} → ${badgeOf(activeSchool?.id)}` : ""}
              </p>
              <p className="max-w-2xl text-lg font-semibold leading-relaxed text-ink qs-wrap-anywhere sm:text-xl">
                {d.questionPublic.prompt || `(${d.questionPublic.format} ${lang === "ne" ? "मिडिया प्रश्न" : "media question"})`}
              </p>
              {d.questionPublic.promptNp && (
                <p className="font-np mt-3 max-w-xl text-base text-secondary-slate qs-wrap-anywhere">{d.questionPublic.promptNp}</p>
              )}
              {d.questionPublic.media.length > 0 && (
                <div className="mt-4 flex w-full flex-wrap items-center justify-center gap-3">
                  {d.questionPublic.media.map((m, i) => (
                    <div key={i} className="flex max-w-sm flex-col items-center gap-1.5">
                      {m.kind === "image" && (
                        <img src={m.url} alt={m.caption ?? ""} className="max-h-36 rounded-[10px] border border-border object-contain" />
                      )}
                      {m.kind === "audio" && (
                        <audio controls preload="metadata" src={m.url} className="w-64" />
                      )}
                      {m.kind === "video" && (
                        <video controls preload="metadata" src={m.url} className="max-h-36 rounded-[10px] border border-border" />
                      )}
                      {m.caption && <span className="text-[11px] text-secondary-slate">{m.caption}</span>}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
          {turn && ["PUBLISHED", "ANSWERING", "ADJUDICATION", "PASS_PENDING"].includes(turn.state) && !d.questionPublic && (
            <StateEmpty label={lang === "ne" ? "प्रश्न प्रकाशित भएको छैन" : "No question published"} />
          )}

          {/* publish controls */}
          {canControl && turn && turn.state === "PUBLISHED" && (
            <div className="mx-auto mt-4 flex flex-wrap items-center justify-center gap-2">
              {d.questionPublic?.media?.length ? (
                <Button
                  variant={turn.mediaReady ? "outline" : "default"}
                  className="rounded-[10px]"
                  disabled={busy !== null}
                  onClick={() => send("media", { command: "normal.markMediaReady", mediaReady: !turn.mediaReady })}
                  aria-pressed={turn.mediaReady}
                >
                  <ImageIcon aria-hidden />
                  {turn.mediaReady
                    ? (lang === "ne" ? "मिडिया देखाइएको छ ✓" : "Media shown ✓")
                    : (lang === "ne" ? "मिडिया देखाइएको छैन" : "Mark media shown")}
                </Button>
              ) : null}
              <Button className="rounded-[10px]" disabled={busy !== null} onClick={() => send("timer", { command: "normal.startTimer" })}>
                <Clock aria-hidden /> {lang === "ne" ? "टाइमर सुरु" : "Start timer"}
              </Button>
            </div>
          )}

          {/* answering: timer controls */}
          {canControl && turn && turn.state === "ANSWERING" && (
            <>
            {turn.helpRequest && (
              <div role="status" className="mx-auto mt-4 flex max-w-xl items-center justify-center gap-2 rounded-[12px] border border-gold/50 bg-gold/10 px-4 py-3 text-center text-sm font-bold text-[#8a6a1f]">
                <HandHelping size={17} aria-hidden />
                {lang === "ne"
                  ? `${turn.helpRequest.schoolName} ले सहयोग माग्नुभएको छ — समय रोकिएको छ।`
                  : `${turn.helpRequest.schoolName} asked for help. Their timer is paused.`}
              </div>
            )}
            <div className="mx-auto mt-3 flex flex-wrap items-center justify-center gap-2">
              {turn.pausedAt ? (
                <Button
                  variant="default" className="rounded-[10px] bg-leaf hover:bg-leaf/90"
                  disabled={busy !== null}
                  onClick={() => send("resume", { command: "normal.resumeTimer" })}
                >
                  <Play aria-hidden /> {turn.helpRequest
                    ? (lang === "ne" ? "सहयोगपछि जारी राख्नुहोस्" : "Resume after helping")
                    : (lang === "ne" ? "टाइमर जारी" : "Resume timer")}
                </Button>
              ) : (
                <Button
                  variant="outline" className="rounded-[10px]"
                  disabled={busy !== null}
                  onClick={() => send("pause", { command: "normal.pauseTimer" })}
                >
                  <Pause aria-hidden /> {lang === "ne" ? "टाइमर रोक्नुहोस्" : "Pause timer"}
                </Button>
              )}
              <Button
                variant="outline" className="rounded-[10px]"
                disabled={busy !== null}
                onClick={() => send("reset", { command: "normal.resetTimer" })}
              >
                <RotateCcw aria-hidden /> {lang === "ne" ? "रिसेट" : "Reset"}
              </Button>
              {turn.pausedAt && (
                <Badge variant="outline" className="rounded-full border-gold/50 bg-gold/10 text-[#8a6a1f]">
                  {lang === "ne" ? "रोकिएको — बाँकी" : "Paused —"} {Math.ceil((turn.pausedRemainingMs ?? 0) / 1000)}s
                </Badge>
              )}
              <Button
                variant="outline" className="rounded-[10px] border-gold/50 text-[#8a6a1f] hover:bg-gold/10"
                disabled={busy !== null}
                onClick={() => send("endans", { command: "normal.endPassingAndReveal" })}
              >
                <Eye aria-hidden /> {lang === "ne" ? "पास टड्काएर उत्तर देखाउने" : "End passing & reveal"}
              </Button>
            </div>
            </>
          )}

          {/* PASS_PENDING: who receives the pass */}
          {canControl && turn && turn.state === "PASS_PENDING" && (
            <div className="mx-auto mt-4 w-full max-w-lg rounded-[14px] border border-gold/50 bg-gold/10 p-4">
              <p className="flex items-center gap-2 text-sm font-bold text-[#8a6a1f]">
                <Forward size={15} aria-hidden />
                {lang === "ne" ? "पास कसलाई जान्छ?" : "Who gets the pass?"}
              </p>
              <p className="mt-1 text-[11px] text-[#8a6a1f]/80">
                {lang === "ne" ? "अधा-अङ्कमा यो प्रश्न यी टिमले प्रयास गरिसके।" : "These teams already attempted this question (half points)."}
              </p>
              <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
                {schools.filter((sc) => sc.eligible).map((sc) => {
                  const attempted = turn.attempts.some((a) => a.schoolId === sc.id)
                  if (attempted) {
                    return (
                      <span
                        key={sc.id}
                        className="inline-flex items-center justify-center gap-1 rounded-[10px] border border-border bg-card/60 px-2.5 py-2 text-xs text-secondary-slate/50 line-through"
                        aria-disabled="true"
                      >
                        {sc.code} · {lang === "ne" ? "सकियो" : "done"}
                      </span>
                    )
                  }
                  return (
                    <Button
                      key={sc.id}
                      size="sm" variant="outline"
                      className="h-9 rounded-[10px] border-leaf/40 bg-card font-semibold"
                      disabled={busy !== null}
                      onClick={() => send(`pass-${sc.id}`, { command: "normal.choosePassRecipient", schoolId: sc.id })}
                    >
                      {sc.code} · {sc.name}
                    </Button>
                  )
                })}
              </div>
              <Button
                size="sm" variant="outline"
                className="mt-3 w-full rounded-[10px] border-gold/50 bg-gold/10 text-[#8a6a1f] hover:bg-gold/20"
                disabled={busy !== null}
                onClick={() => send("endpass", { command: "normal.endPassingAndReveal" })}
              >
                <Eye aria-hidden /> {lang === "ne" ? "पास टड्काएर उत्तर देखाउने" : "End passing & reveal"}
              </Button>
            </div>
          )}

          {/* judge recommendation strip */}
          {turn?.attempts.at(-1)?.judgeRecommendation && (
            <p className="mt-3 rounded-[10px] border border-border bg-soft-green/40 px-3 py-1.5 text-xs font-semibold text-leaf">
              {lang === "ne" ? "निर्णायक सिफारिस:" : "Judge recommends:"} {turn.attempts.at(-1)!.judgeRecommendation}
            </p>
          )}
        </section>

        {/* RIGHT: private answer + attempts */}
        <aside className="flex flex-col rounded-[14px] border border-leaf/30 bg-ivory p-4">
          <p className="text-[11px] font-bold uppercase tracking-wide text-leaf">
            {lang === "ne" ? "निजी अपेक्षित उत्तर (सञ्चालक मात्र)" : "Private expected answer (host only)"}
          </p>
          {priv ? (
            <>
              <div className="mt-2 rounded-[10px] bg-soft-green/60 p-3">
                <p className="text-sm font-bold text-ink">{priv.answer}</p>
                {priv.answerNp && <p className="font-np text-sm text-secondary-slate">{priv.answerNp}</p>}
              </div>
              {priv.alternatives.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {priv.alternatives.map((v) => (
                    <span key={v} className="rounded-full border border-border bg-card px-2 py-0.5 text-[11px]">{v}</span>
                  ))}
                </div>
              )}
              {priv.explanation && (
                <p className="mt-2 text-[11px] leading-4 text-secondary-slate">{priv.explanation}</p>
              )}
            </>
          ) : (
            <p className="mt-2 text-xs text-secondary-slate">—</p>
          )}

          {/* attempt history on this turn */}
          {turn && turn.attempts.length > 0 && (
            <div className="mt-3 border-t border-border pt-3">
              <p className="text-[11px] font-bold uppercase tracking-wide text-secondary-slate">
                {lang === "ne" ? "प्रयासहरू" : "Attempts"}
              </p>
              <ul className="mt-1.5 space-y-1 text-[11px]">
                {turn.attempts.map((a) => (
                  <li key={a.ordinal} className="flex items-center justify-between">
                    <span className="text-secondary-slate">
                      {a.ordinal === 0 ? (lang === "ne" ? "सिधा" : "direct") : `${lang === "ne" ? "पास" : "pass"} #${a.ordinal}`}
                      {" · "}{schools.find((s) => s.id === a.schoolId)?.code}
                    </span>
                    <span className={a.pointsDelta < 0 ? "font-bold text-destructive" : a.pointsDelta > 0 ? "font-bold text-leaf" : "text-secondary-slate"}>
                      {a.outcome}{a.pointsDelta !== 0 ? ` (${a.pointsDelta > 0 ? "+" : ""}${a.pointsDelta})` : ""}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </aside>
      </div>

      {/* ---------------- verdict bar: the host's single-command steering ---------------- */}
      {canControl && turn && !noOpenTurn && (
        <div className="flex flex-col items-center gap-2">
          {/* 2026-12-02 verdict gate: the host can NEVER judge an answer
              before the active school has taken the mic on their desk — the
              buttons unlock the moment the participant's trigger lands. */}
          {!micTaken && (
            <p className="flex items-center gap-2 rounded-full border border-gold/40 bg-gold/10 px-4 py-1.5 text-xs font-bold text-[#8a6a1f]">
              <Mic size={13} aria-hidden />
              {lang === "ne"
                ? `${badgeOf(activeSchool?.id)} ले माइक लिन नदिएसम्म निर्णय बन्द — प्रतीक्षा गर्नुहोस्।`
                : `${badgeOf(activeSchool?.id)} hasn't taken the mic yet — verdicts unlock once they start answering.`}
            </p>
          )}
          <div
            className={`flex flex-wrap items-center justify-center gap-2.5 rounded-[16px] border border-border bg-card px-4 py-3.5 qs-card-shadow qs-transition ${
              micTaken ? "" : "opacity-55"
            }`}
          >
            <Button
              className="rounded-[12px] bg-leaf px-6 py-4 text-base font-bold hover:bg-leaf/90"
              disabled={busy !== null || !micTaken}
              onClick={() => send("correct", { command: "normal.verdict", verdict: "correct" })}
            >
              <CheckCircle2 aria-hidden /> {lang === "ne" ? "सही" : "Correct"}
            </Button>
            <Button
              variant="outline"
              className="rounded-[12px] border-destructive/50 px-6 py-4 text-base font-bold text-destructive hover:bg-destructive/10"
              disabled={busy !== null || !micTaken}
              onClick={() => send("incorrect", { command: "normal.verdict", verdict: "incorrect" })}
            >
              <XCircle aria-hidden /> {lang === "ne" ? "गलत" : "Wrong"}
            </Button>
            <Button
              variant="outline"
              className="rounded-[12px] border-gold/60 bg-gold/10 px-6 py-4 text-base font-bold text-[#8a6a1f] hover:bg-gold/20"
              disabled={busy !== null}
              onClick={() => send("pass", { command: "normal.verdict", verdict: "pass" })}
            >
              <ArrowRightCircle aria-hidden /> {lang === "ne" ? "पास" : "Pass"}
            </Button>
            <Button
              variant="outline"
              className="rounded-[12px] px-6 py-4 text-base font-bold"
              disabled={busy !== null}
              onClick={() => send("timeout", { command: "normal.verdict", verdict: "timeout" })}
            >
              <AlarmClock aria-hidden /> {lang === "ne" ? "समय सकियो" : "Timeout"}
            </Button>
            <Button
              variant="ghost" size="sm" className="rounded-[10px] text-xs text-secondary-slate"
              disabled={busy !== null}
              onClick={() => send("void", { command: "normal.verdict", verdict: "void", voidReason: "host void" })}
            >
              <Ban aria-hidden /> Void
            </Button>
            {/* NOTE: the Reveal control lives in the steering area above — the
                verdict bar is hidden entirely while the turn is CLOSED
                (noOpenTurn), so a Reveal button here could never appear. */}
          </div>
        </div>
      )}

      {/* judge-only recommendation controls */}
      {!canControl && d.viewer.isJudge && turn && !noOpenTurn && (
        <div className="flex flex-wrap items-center justify-center gap-2 rounded-[16px] border border-border bg-card px-4 py-3">
          <p className="text-[11px] text-secondary-slate">
            {lang === "ne" ? "निर्णायकले सिफारिस मात्र गर्छ; प्रवाह नियन्त्रण छैन।" : "The judge recommends only; no flow controls."}
          </p>
          <Button
            variant="outline" className="rounded-[10px]" disabled={busy !== null}
            onClick={() => send("rec", { command: "normal.verdict", verdict: "pass", judgeRecommendation: "match" })}
          >
            <Check aria-hidden /> {lang === "ne" ? "सिफारिस: उत्तर मिल्यो" : "Recommend: answer matches"}
          </Button>
          <Button
            variant="outline" className="rounded-[10px]" disabled={busy !== null}
            onClick={() => send("rec2", { command: "normal.verdict", verdict: "pass", judgeRecommendation: "no match" })}
          >
            <X aria-hidden /> {lang === "ne" ? "सिफारिस: मिलेन" : "Recommend: no match"}
          </Button>
        </div>
      )}

      {/* audit drawer */}
      <details className="rounded-[12px] border border-border bg-ivory px-4 py-2.5 text-xs">
        <summary className="cursor-pointer font-semibold text-secondary-slate">
          {lang === "ne" ? "पालो अडिट दराज" : "Turn audit drawer"}
        </summary>
        <ScrollArea className="mt-2 max-h-32">
          <ul className="space-y-1 text-secondary-slate">
            {turn?.attempts.map((a) => (
              <li key={a.ordinal}>
                #{a.ordinal} {schools.find((s) => s.id === a.schoolId)?.code}: {a.outcome}
                {a.secondsGiven ? ` (${a.secondsGiven}s)` : ""}
              </li>
            ))}
          </ul>
        </ScrollArea>
      </details>
    </div>
  )
}
