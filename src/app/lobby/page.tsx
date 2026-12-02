"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { AppHeader, AppFooter, Brand, ConnectionPill, LanguageToggle } from "@/components/shell"
import { StateError, StateLoading } from "@/components/states"
import { apiGet, apiPost, ApiCallError, newRequestId } from "@/lib/client/api"
import { useHeartbeat, useLang, useMe, usePolling } from "@/lib/client/hooks"
import { useRoleRedirect } from "@/lib/client/use-role-redirect"
import { t } from "@/lib/i18n"
import { assignSchoolBadges } from "@/lib/school-code"
import type { CompetitionDetail, CompetitionSummary } from "@/lib/types"
import { Button } from "@/components/ui/button"
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import { motion } from "framer-motion"
import { RankMedal } from "@/components/rank-medal"
import { playTick, useSoundReady } from "@/lib/client/sound-cues"
import {
  CheckCircle2, Hourglass, MonitorUp, Volume2, HandMetal, Megaphone, Eye,
  XCircle, HelpCircle, SkipForward, TimerOff, Trophy, TriangleAlert, ShieldAlert,
  LogOut, Loader2, Mic, HeartHandshake, HandHelping, Crown, VolumeX,
} from "lucide-react"

interface StatsPayload {
  totals: Record<string, unknown>
  schools: {
    schoolId: string
    code: string
    name: string
    attempts: number
    correct: number
    incorrect: number
    passed: number
    timeouts: number
    total: number
    accuracyPct: number | null
  }[]
}

interface CompSnapshot {
  runId: string
  revision: number
  serverNow: string
  competition: CompetitionDetail
  viewer: { userId: string; username: string; isOwner: boolean; roles: string[]; isStaffView: boolean; canControl: boolean }
}

export default function ParticipantLobby() {
  const { lang } = useLang()
  const me = useMe()
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  // freeze-lock: violations while the event runs (left the screen,
  // minimized, exited fullscreen). The overlay shows when the desk returns.
  const [violation, setViolation] = useState<{ count: number; kind: string } | null>(null)
  const violationCountRef = useRef(0)
  const [soundEnabled, setSoundEnabled] = useState(true)
  const soundReady = useSoundReady()
  const lastTickRef = useRef("")

  // deep link: /lobby?event=<code or id> selects the competition (join redirects here with the code)
  const [linkedEventId] = useState<string | null>(() => {
    if (typeof window === "undefined") return null
    return new URL(window.location.href).searchParams.get("event")
  })
  const [eventId, setEventId] = useState<string | null>(linkedEventId)

  // list events this school account belongs to
  const compsPoll = usePolling(
    useCallback(() => apiGet<{ competitions: CompetitionSummary[] }>("/api/competitions"), []),
    { intervalMs: 10000 }
  )

  // pick the linked event (?event=<code or id>) when it is in this account's
  // list, else the assigned one; a stale/wrong link falls back gracefully.
  // The linked CODE is always swapped for the INTERNAL id so every poll
  // addresses the canonical route. (derived during render; the microtask
  // avoids a synchronous effect setState)
  if (compsPoll.data) {
    const linked = linkedEventId
      ? compsPoll.data.competitions.find(
          (c) => c.id === linkedEventId || c.code === linkedEventId.toUpperCase()
        ) ?? null
      : null
    const linkedKnown = !linkedEventId || !!linked
    const mine = linked ?? compsPoll.data.competitions[0] ?? null
    if ((!eventId || !linkedKnown || eventId !== mine?.id) && mine) {
      queueMicrotask(() => setEventId(mine.id))
    }
  }

  const snapPoll = usePolling(
    useCallback(
      () => (eventId ? apiGet<CompSnapshot>(`/api/competitions/${eventId}`) : Promise.resolve(null)),
      [eventId]
    ),
    { intervalMs: 1500, paused: !eventId }
  )

  // access-code redemption IS the join — the school role from the snapshot
  // decides whether the live engines are polled for this desk.
  const mySchool = snapPoll.data?.competition.schools.find((s) => s.id === snapPoll.data?.competition.mySchoolId)
  const isSchool = snapPoll.data?.viewer.roles.includes("SCHOOL") ?? false

  // presence heartbeat; carries acked revision (device session)
  useHeartbeat(isSchool && eventId ? `/api/competitions/${eventId}/commands` : null, {
    intervalMs: 5000,
    revision: snapPoll.data?.revision ?? 0,
  })

  // live Normal engine snapshot (1s during play)
  const enginePoll = usePolling(
    useCallback(
      () => (eventId && isSchool ? apiGet<NormalState>(`/api/competitions/${eventId}/normal`) : Promise.resolve(null)),
      [eventId, isSchool]
    ),
    { intervalMs: 1000, paused: !eventId || !isSchool }
  )

  // live Quick snapshot (school view: current question only, never the set)
  const quickPoll = usePolling(
    useCallback(
      () => (eventId && isSchool ? apiGet<QuickState>(`/api/competitions/${eventId}/quick`) : Promise.resolve(null)),
      [eventId, isSchool]
    ),
    { intervalMs: 1000, paused: !eventId || !isSchool }
  )

  // 2026-12-02 END OF EVENT: once the event has finished, the desk follows
  // the results — the released standings (ranked, with the animated rank
  // medals) appear here when the host releases them, and a thank-you card
  // covers the window before the release. Participants read ONLY the
  // released snapshot (access:"public" branch of the results endpoint).
  const eventEnded = !!snapPoll.data?.competition &&
    ["finished", "finalized", "released", "archived"].includes(snapPoll.data.competition.lifecycle)
  const soundDeadline = quickPoll.data?.state === "active"
    ? quickPoll.data.deadline
    : enginePoll.data?.turn?.answerDeadline ?? null
  const soundServerNow = quickPoll.data?.state === "active"
    ? quickPoll.data.serverNow
    : enginePoll.data?.serverNow ?? null
  useEffect(() => {
    if (!soundEnabled || !soundReady || !soundDeadline || !soundServerNow || eventEnded) return
    const remainingAtStart = new Date(soundDeadline).getTime() - new Date(soundServerNow).getTime()
    const started = Date.now()
    const tick = () => {
      if (document.hidden) return
      const seconds = Math.ceil((remainingAtStart - (Date.now() - started)) / 1000)
      if (seconds < 1 || seconds > 10) return
      const key = `${soundDeadline}:${seconds}`
      if (lastTickRef.current === key) return
      lastTickRef.current = key
      playTick()
    }
    const timer = setInterval(tick, 200)
    return () => clearInterval(timer)
  }, [soundEnabled, soundReady, soundDeadline, soundServerNow, eventEnded])
  const finalPoll = usePolling(
    useCallback(
      () =>
        eventId && eventEnded && isSchool
          ? apiGet<FinalResultsPayload>(`/api/competitions/${eventId}/results`).catch(() => null)
          : Promise.resolve(null),
      [eventId, eventEnded, isSchool]
    ),
    { intervalMs: 1500, paused: !eventId || !eventEnded || !isSchool }
  )

  // focus telemetry (best-effort, debounced): visibility + fullscreen + blur.
  // While the event RUNS, a violation also arms the red freeze-lock overlay
  // on this desk and is signalled to the host (the host's Launch table
  // pulses red for the school — the code + school name identify the desk).
  //
  // 2026-12-02: the lock is now a RUNTIME toggle on the host's Launch tab
  // (competition.screenLockEnabled, OFF by default — the host desk tests
  // with split/multi screens). With the toggle down NO listeners attach —
  // no overlay, no telemetry, no host red pulses.
  const screenLockOn = snapPoll.data?.competition.screenLockEnabled ?? false
  useEffect(() => {
    if (!screenLockOn || !isSchool || !eventId) return
    let last = ""
    let timer: ReturnType<typeof setTimeout> | null = null
    const running = () => ["running", "paused"].includes(snapPoll.data?.competition.lifecycle ?? "")
    const send = (type: string) => {
      if (type === last) return
      last = type
      if (timer) clearTimeout(timer)
      timer = setTimeout(() => {
        fetch(`/api/competitions/${eventId}/commands`, {
          method: "POST",
          credentials: "same-origin",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            requestId: newRequestId(),
            payload: { command: "participant.focusEvent", focusType: type },
          }),
        }).catch(() => {})
      }, 800) // debounce
    }
    const armViolation = (kind: string) => {
      if (!running()) return // freeze applies only during the live event
      violationCountRef.current += 1
      setViolation({ count: violationCountRef.current, kind })
    }
    const onVis = () => {
      send(document.hidden ? "hidden" : "visible")
      if (document.hidden) armViolation("hidden")
    }
    const onFs = () => {
      send(document.fullscreenElement ? "fullscreen_returned" : "fullscreen_exited")
      if (!document.fullscreenElement) armViolation("fullscreen_exited")
    }
    const onBlur = () => {
      send("focus_lost")
      armViolation("focus_lost")
    }
    const onFocus = () => send("focus_returned")
    document.addEventListener("visibilitychange", onVis)
    document.addEventListener("fullscreenchange", onFs)
    window.addEventListener("blur", onBlur)
    window.addEventListener("focus", onFocus)
    return () => {
      document.removeEventListener("visibilitychange", onVis)
      document.removeEventListener("fullscreenchange", onFs)
      window.removeEventListener("blur", onBlur)
      window.removeEventListener("focus", onFocus)
      if (timer) clearTimeout(timer)
    }
  }, [isSchool, eventId, screenLockOn, snapPoll.data?.competition.lifecycle])

  async function setReady(ready: boolean) {
    if (!eventId) return
    setBusy(true)
    try {
      await apiPost(`/api/competitions/${eventId}/commands`, { command: "participant.setReady", ready })
      setActionError(null)
      snapPoll.refresh()
    } catch (e) {
      if (e instanceof ApiCallError && e.code === "NO_LEASE") {
        setActionError(t(lang, "leaseReplaced"))
      } else {
        setActionError(e instanceof ApiCallError ? e.message : t(lang, "error"))
      }
    } finally { setBusy(false) }
  }

  const { loading } = useRoleRedirect({
    me,
    redirectTo: () => (!me ? "/" : null),
  })
  if (loading || me === "loading" || !me) return <StateLoading />

  const snap = snapPoll.data
  const comp = snap?.competition

  // ENGINE MODE GATING: which module is live right now. The snapshot's
  // modules carry pending/active/paused/finished — the desk renders the
  // live mode's panel only, never a stale snapshot of the other mode
  // (the inactive mode's endpoint omits the live question/turn anyway).
  // "paused" keeps its panel on screen (a paused round freezes, it does
  // not vanish); missing module info falls back to the legacy behaviour.
  const normalModule = comp?.modules.find((m) => m.type === "NORMAL")
  const quickModule = comp?.modules.find((m) => m.type === "QUICK")
  // BUG-11 (2026-12-01): the school's Quick snapshot keeps `finished`+`stats`
  // FOREVER after a Rapid run, so the old render chain let the stale tally
  // card outrank the Normal screens — when the host started the NEXT Normal
  // round the desk never followed. `normalShowing` is now the strict "the
  // host is driving Normal right now" signal: module ACTIVE, or module
  // PAUSED because the WHOLE EVENT is suspended (a Normal parked while
  // Rapid ran must NOT resurrect the panel — the Rapid tally keeps the desk
  // until the host actually starts the next section).
  const normalShowing =
    !normalModule ||
    normalModule.state === "active" ||
    (normalModule.state === "paused" && comp?.lifecycle === "paused")
  const quickLive = !quickModule || quickModule.state === "active" || quickModule.state === "paused"

  return (
    <div className="flex min-h-screen flex-col bg-paper">
      {/* frozen participant screen: brand + connection + language only —
          no sign out, no console link; the desk cannot navigate away */}
      <AppHeader connected={snapPoll.connected}>
        <Brand />
        <nav className="ml-auto flex items-center gap-3">
          <ConnectionPill connected={snapPoll.connected} />
          <Button variant="ghost" size="sm" onClick={() => setSoundEnabled(!soundEnabled)} aria-label={soundEnabled ? "Mute timer sounds" : "Enable timer sounds"} title={soundEnabled ? "Mute timer sounds" : "Enable timer sounds"}>
            {soundEnabled ? <Volume2 size={17} aria-hidden /> : <VolumeX size={17} aria-hidden />}
          </Button>
          <LanguageToggle />
        </nav>
      </AppHeader>

      {/* FREEZE-LOCK VIOLATION OVERLAY: leaving/minimizing the quiz screen
          during the live event arms a full-screen red warning. It stays until
          the desk acknowledges it; every occurrence is counted and signalled
          to the host (red pulse on the school's row + violation chip). */}
      {violation && (
        <div
          className="qs-freeze-alert fixed inset-0 z-[999] flex flex-col items-center justify-center gap-5 bg-paper/97 px-6 text-center"
          role="alertdialog"
          aria-modal="true"
          aria-label={lang === "ne" ? "स्क्रिन फ्रिज उल्लङ्घन" : "Screen freeze violation"}
        >
          <div className="qs-freeze-shake flex h-24 w-24 items-center justify-center rounded-full bg-destructive/15">
            <ShieldAlert className="text-destructive" size={54} aria-hidden />
          </div>
          <h2 className="font-editorial max-w-2xl text-3xl font-bold leading-tight text-destructive lg:text-4xl">
            {lang === "ne"
              ? "क्विज स्क्रिन छोड्नुभयो!"
              : "You left the quiz screen!"}
          </h2>
          <p className="max-w-xl text-base font-semibold leading-7 text-ink">
            {lang === "ne"
              ? "प्रतियोगिता चलिरहेको बेला स्क्रिन मिनिमाइज गर्न, ट्याब स्विच गर्न वा अर्को एप खोल्न हुँदैन।"
              : "During the live competition the screen must stay here — no minimizing, tab switching, or other apps."}
          </p>
          <p className="flex items-center gap-2 rounded-full border border-destructive/40 bg-destructive/10 px-4 py-1.5 text-sm font-bold text-destructive">
            <TriangleAlert size={15} aria-hidden />
            {lang === "ne"
              ? `उल्लङ्घन #${violation.count} — सञ्चालकले देखेका छन्`
              : `Violation #${violation.count} — the host has been notified`}
          </p>
          <div className="mt-2 flex flex-col items-center gap-3">
            <Button
              className="h-12 rounded-[10px] bg-destructive px-8 text-base font-bold text-ivory hover:bg-destructive/90"
              onClick={async () => {
                setViolation(null)
                // best effort: re-enter fullscreen so the desk locks again
                try {
                  if (!document.fullscreenElement) await document.documentElement.requestFullscreen()
                } catch { /* may need a user gesture — the click IS one */ }
              }}
            >
              {lang === "ne" ? "फर्केर क्विज जारी राख्नुहोस्" : "Return to the quiz"}
            </Button>
            <p className="max-w-md text-xs leading-5 text-secondary-slate">
              {lang === "ne"
                ? "फर्केपछि स्क्रिन फेरि फुलस्क्रिनमा लक हुन्छ।"
                : "Returning re-locks the screen into fullscreen."}
            </p>
          </div>
        </div>
      )}

      <main className="mx-auto flex w-full max-w-[900px] flex-1 flex-col px-4 py-8 sm:px-6">
        {!eventId || !snap || !comp ? (
          <StateLoading />
        ) : !snap.viewer.roles.includes("SCHOOL") ? (
          <StateError message={t(lang, "permission")} />
        ) : (
          <>
            {/* event identity */}
            <div className="text-center">
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-leaf">{comp.code}</p>
              <h1 className="font-editorial mt-2 text-3xl font-semibold leading-tight text-ink qs-wrap-anywhere sm:text-4xl">
                {lang === "ne" && comp.nameNp ? comp.nameNp : comp.name}
              </h1>
              <div className="mt-3 inline-flex items-center gap-2 rounded-full border border-leaf/25 bg-soft-green px-4 py-1.5">
                <CheckCircle2 size={15} className="text-leaf" aria-hidden />
                <span className="text-sm font-bold text-leaf qs-wrap-anywhere">
                  {mySchool ? (lang === "ne" && mySchool.nameNp ? mySchool.nameNp : mySchool.name) : ""}
                </span>
              </div>
            </div>

            {/* DESK MODE PRIORITY (BUG-11 fix 2026-12-01 + end-of-event
                2026-12-02): a FINISHED event takes over the desk first — the
                released standings (ranked, animated medals) once the host
                releases them, otherwise a rounds-complete/results-pending
                card. The stale Rapid tally / pre-start lobby must never
                resurface here. Then the live chain: Quick question > live
                Normal > Rapid tally > completed > waiting. Keyed by
                questionId: each new question REMOUNTS the desk so the
                armed selection resets. */}
            {eventEnded ? (
              finalPoll.data?.released?.rows?.length ? (
                <div className="mx-auto mt-8 w-full max-w-[680px] flex-1">
                  <FinalStandingsCard
                    lang={lang}
                    released={finalPoll.data.released}
                    mySchoolId={comp.mySchoolId}
                  />
                </div>
              ) : (
                <div className="mx-auto mt-8 w-full max-w-[680px] flex-1">
                  <EventEndedCard lang={lang} lifecycle={comp.lifecycle} />
                </div>
              )
            ) : quickLive && quickPoll.data?.question && !quickPoll.data.finished ? (
              <div className="mx-auto mt-8 w-full max-w-[760px] flex-1">
                <QuickFireScreen
                  key={quickPoll.data.question.questionId}
                  eventId={eventId}
                  lang={lang}
                  q={quickPoll.data}
                />
              </div>
            ) : (comp.lifecycle === "running" || comp.lifecycle === "paused") && normalShowing ? (
              /* -------- LIVE Normal screens — the host is driving the Normal
                  module right now (or the whole event is suspended mid-Normal,
                  which freezes this panel in place instead of vanishing it) */
              <div className="mx-auto mt-8 w-full max-w-[680px] flex-1">
                <LiveNormalScreens
                  eventId={eventId}
                  lang={lang}
                  engine={enginePoll.data}
                  mySchoolId={comp.mySchoolId}
                  schools={comp.schools}
                />
              </div>
            ) : quickPoll.data?.stats ? (
              /* -------- Rapid Fire finished: own tally — holds the desk
                  until the host starts the next section -------- */
              <div className="mx-auto mt-8 w-full max-w-[680px] flex-1">
                <QuickFinishedCard lang={lang} stats={quickPoll.data.stats} />
              </div>
            ) : quickPoll.data?.finished ? (
              <div className="mx-auto mt-8 w-full max-w-[680px] flex-1">
                <div className="rounded-[18px] border border-leaf/30 bg-card p-8 text-center qs-card-shadow">
                  <CheckCircle2 className="mx-auto text-leaf" size={34} aria-hidden />
                  <h2 className="font-editorial mt-3 text-2xl font-semibold text-ink">
                    {lang === "ne" ? "सम्पन्न — परिणामको प्रतीक्षा" : "Completed — awaiting results"}
                  </h2>
                  <p className="mt-2 text-sm text-secondary-slate">
                    {lang === "ne"
                      ? "छिटो प्रश्न सम्पन्न भयो। सञ्चालकले परिणाम प्रकाशित गर्छन्।"
                      : "The Quick Fire round is over. The host will release results."}
                  </p>
                </div>
              </div>
            ) : comp.lifecycle === "running" || comp.lifecycle === "paused" ? (
              /* -------- event is live, but no module is driving this desk
                  yet (e.g. between sections) — neutral waiting card -------- */
              <div className="mx-auto mt-8 w-full max-w-[680px] flex-1">
                <WaitingCard
                  lang={lang}
                  title={lang === "ne" ? "अर्को राउन्डको प्रतीक्षामा" : "Waiting for the next round"}
                  note={lang === "ne"
                    ? "सञ्चालकले अर्को खण्ड सुरु गरेपछि यहाँ आफैँ देखिन्छ।"
                    : "The next section appears here automatically once the host starts it."}
                />
              </div>
            ) : (
              /* -------- waiting lobby -------- */
              <div className="mx-auto mt-8 w-full max-w-[680px] flex-1">
                <div className="rounded-[18px] border border-border bg-card p-8 qs-card-shadow">
                  <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-soft-green">
                    <CheckCircle2 size={30} className="text-leaf" aria-hidden />
                  </div>
                  <h2 className="font-editorial mt-4 text-center text-2xl font-semibold text-ink">
                    {mySchool ? (lang === "ne" && mySchool.nameNp ? mySchool.nameNp : mySchool.name) : ""}
                  </h2>
                  <p className="mt-2 text-center text-sm leading-6 text-secondary-slate">
                    {lang === "ne"
                      ? "सञ्चालकले सुरु गर्ने प्रतीक्षामा रहनुहोस् — प्रश्न यहाँ आफैँ देखिन्छन्।"
                      : "Wait for the host to start. Questions appear here automatically."}
                  </p>

                  <div className="mt-6 flex flex-col items-center gap-3">
                    <Button
                      onClick={() => {
                        const el = document.documentElement
                        if (el.requestFullscreen) el.requestFullscreen().catch(() => {})
                        else if ("webkitRequestFullscreen" in el) (el as unknown as { webkitRequestFullscreen: () => void }).webkitRequestFullscreen()
                      }}
                      className="h-12 w-full rounded-[10px] text-[15px] font-semibold"
                      variant="outline"
                    >
                      <MonitorUp aria-hidden /> {lang === "ne" ? "पूर्ण स्क्रिनमा प्रवेश गर्नुहोस्" : "Enter Competition (fullscreen)"}
                    </Button>
                    <p className="text-center text-[11px] leading-4 text-secondary-slate">
                      {lang === "ne"
                        ? "पूर्ण स्क्रिन वैकल्पिक छ — सुरु भएपछि आफैँ सक्रिय हुन्छ; फर्कन मिल्छ, टाइमर प्रभावित हुँदैन।"
                        : "Fullscreen is optional — the competition activates on its own when the host starts; you can return, timers are unaffected."}
                    </p>

                    {/* readiness: two clearly distinct states */}
                    {mySchool?.ready ? (
                      <div className="flex w-full flex-col items-center gap-2">
                        <div className="flex w-full items-center justify-center gap-2 rounded-[12px] border border-leaf/40 bg-leaf px-4 py-3 text-sm font-bold text-ivory">
                          <span className="relative flex h-2.5 w-2.5" aria-hidden>
                            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-ivory opacity-60" />
                            <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-ivory" />
                          </span>
                          {lang === "ne" ? "तयार — सञ्चालकको प्रतीक्षामा" : "Ready — waiting for the host"}
                        </div>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setReady(false)}
                          className="text-xs font-semibold text-secondary-slate underline underline-offset-2 qs-transition hover:text-ink disabled:opacity-50"
                        >
                          {lang === "ne" ? "अझ तयार छैनौं" : "Not ready"}
                        </button>
                      </div>
                    ) : isSchool && ["lobby", "prepared"].includes(comp.lifecycle) ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setReady(true)}
                        className="flex h-12 w-full items-center justify-center gap-2 rounded-[10px] border-2 border-gold/60 bg-gold/10 px-4 text-[15px] font-bold text-[#8a6a1f] qs-transition hover:bg-gold/20 disabled:opacity-50"
                      >
                        <HandMetal size={18} aria-hidden />
                        {busy ? t(lang, "loading") : (lang === "ne" ? "हामी तयार छौं" : "We are ready")}
                      </button>
                    ) : null}
                  </div>
                  {actionError && <p className="mt-3 text-center text-sm font-semibold text-destructive" role="alert">{actionError}</p>}
                </div>
              </div>
            )}

            {/* leave event — pre-start only (draft/prepared/lobby): the
                school slot and access code are released and the session
                cookie is cleared server-side, so the desk goes home */}
            {["draft", "prepared", "lobby"].includes(comp.lifecycle) && (
              <LeaveEventControl eventId={eventId} lang={lang} />
            )}
          </>
        )}
      </main>

      {/* Once the event is over the desk shows its final standings, not a
          join/lobby entry point — suppress the footer navigation there. */}
      <AppFooter unobtrusive={eventEnded || snapPoll.data?.competition.lifecycle === "running"} />
    </div>
  )
}

// ================================================================ live Normal screens

interface NormalState {
  moduleState: string
  turn: null | {
    id: string; state: string; turnIndex: number
    ownerSchoolId: string | null; activeSchoolId: string | null
    tileNumber: number | null; passOrdinal: number; answerDeadline: string | null
    pausedAt: string | null; pausedRemainingMs: number | null
    helpRequest: null | { requestedAt: string; schoolId?: string; schoolName?: string }
    answerTriggeredAt: string | null
    attempts: { ordinal: number; schoolId: string; outcome: string }[]
  }
  questionPublic: null | {
    prompt: string; promptNp: string | null; format: string; points: number
    category: string | null; media: { url: string; kind: string; caption: string | null }[]
  }
  // round-by-round progress (Batch 15): which round is playing and how far
  rounds?: {
    id: string; title: string; ord: number; enabled: boolean
    asked: number; target: number; complete: boolean
  }[]
  currentRoundId?: string | null
  currentRoundIndex?: number
  totalRounds?: number
  roundsComplete?: boolean
  scoreboard: { schoolId: string; code: string; total: number }[]
  serverNow: string
}

function LiveNormalScreens(props: {
  eventId: string
  lang: "en" | "ne"
  engine: NormalState | null
  mySchoolId: string | null
  schools: { id: string; code: string; name: string; nameNp?: string | null }[]
}) {
  const { eventId, lang, engine, mySchoolId, schools } = props
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  // mnemonic badge for the actively-answering school (demo-faithful desks);
  // competition-wide assignment keeps badges unique even with similar names.
  // Keep this hook above every early return so the hook order is stable.
  const schoolBadges = useMemo(() => assignSchoolBadges(schools), [schools])

  async function select(body: Record<string, unknown>) {
    setBusy(true); setErr(null)
    try {
      await apiPost(`/api/competitions/${eventId}/normal`, {
        ...body,
        command: "normal.participantSelect",
        // apiPost adds the envelope requestId
      })
    } catch (e) {
      setErr(e instanceof ApiCallError ? e.message : t(lang, "error"))
    } finally { setBusy(false) }
  }

  // 2026-12-02: take the mic — the desk's "I'm answering" trigger. The host's
  // verdict buttons unlock the moment this lands; the desk switches into the
  // animated answering state.
  async function triggerAnswer() {
    setBusy(true); setErr(null)
    try {
      await apiPost(`/api/competitions/${eventId}/normal`, {
        command: "normal.triggerAnswer",
      })
    } catch (e) {
      setErr(e instanceof ApiCallError ? e.message : t(lang, "error"))
    } finally { setBusy(false) }
  }

  async function requestHostHelp() {
    setBusy(true); setErr(null)
    try {
      await apiPost(`/api/competitions/${eventId}/normal`, { command: "normal.requestHelp" })
    } catch (e) {
      setErr(e instanceof ApiCallError ? e.message : t(lang, "error"))
    } finally { setBusy(false) }
  }

  if (!engine) {
    return <StateLoading />
  }

  // module not started yet
  if (engine.moduleState !== "active" && engine.moduleState !== "paused") {
    // Normal Quiz FINISHED → the next section (Rapid) notification
    if (engine.moduleState === "finished") {
      return (
        <div className="rounded-[18px] border border-gold/40 bg-card p-8 text-center qs-card-shadow">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-gold/15">
            <CheckCircle2 size={30} className="text-[#8a6a1f]" aria-hidden />
          </div>
          <h2 className="font-editorial mt-4 text-2xl font-semibold text-ink">
            {lang === "ne" ? "सामान्य क्विज सम्पन्न भयो" : "The Normal Quiz has finished"}
          </h2>
          <p className="mt-2 text-sm leading-6 text-secondary-slate">
            {lang === "ne"
              ? "अर्को खण्ड (र्\u200dयापिड क्विज) तयार छ — सञ्चालकले सुरु गरेपछि यहाँ आफैँ देखिन्छ।"
              : "The next section (Rapid Quiz) is ready — it appears here automatically once the host starts it."}
          </p>
        </div>
      )
    }
    return (
      <div className="rounded-[18px] border border-leaf/30 bg-card p-8 text-center qs-card-shadow">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-soft-green">
          <Volume2 size={30} className="text-leaf" aria-hidden />
        </div>
        <h2 className="font-editorial mt-4 text-2xl font-semibold text-ink">
          {lang === "ne" ? "कार्यक्रम सुरु भयो" : "The event is live"}
        </h2>
        <p className="mt-2 text-sm leading-6 text-secondary-slate">
          {lang === "ne"
            ? "सञ्चालकले सामान्य क्विज सुरु गरेपछि यही स्क्रिनमा प्रश्न देखिन्छ।"
            : "Once the host starts the Normal Quiz, questions appear here."}
        </p>
      </div>
    )
  }

  const turn = engine.turn
  const isMyTurn = turn?.activeSchoolId === mySchoolId
  const activeCode =
    (turn?.activeSchoolId ? schoolBadges.get(turn.activeSchoolId) : null) ??
    schools.find((s) => s.id === turn?.activeSchoolId)?.code
  const iAmSelecting = turn?.state === "SELECTION_OPEN" && isMyTurn
  const q = engine.questionPublic
  const answering = turn && ["ANSWERING", "ADJUDICATION", "PASS_PENDING"].includes(turn.state)
  // 2026-12-02: the active school has taken the mic on their desk — until
  // then the desk sits in a calm "get ready" state and the host can't judge
  const micTaken = !!turn?.answerTriggeredAt
  const revealed = turn?.state === "REVEALED"
  const isOwnerTurn = turn?.ownerSchoolId === mySchoolId

  return (
    <div className="space-y-4">
      {/* round-by-round progress: which round is playing and how far it is */}
      {engine.rounds && engine.rounds.length > 0 && (
        <p className="flex flex-wrap items-center justify-center gap-2 text-center text-xs font-bold text-secondary-slate">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-leaf/40 bg-soft-green px-3 py-1 text-[11px] font-bold text-leaf">
            {engine.roundsComplete
              ? (lang === "ne" ? "सबै राउन्ड सम्पन्न" : "All rounds complete")
              : `${lang === "ne" ? "राउन्ड" : "Round"} ${engine.currentRoundIndex} / ${engine.totalRounds}`}
          </span>
          {!engine.roundsComplete && engine.rounds.find((r) => r.id === engine.currentRoundId) && (
            <span className="qs-clock">
              {engine.rounds.find((r) => r.id === engine.currentRoundId)!.asked}/
              {engine.rounds.find((r) => r.id === engine.currentRoundId)!.target}
              {" "}{lang === "ne" ? "प्रश्न — यो राउन्डमा" : "questions — this round"}
            </span>
          )}
        </p>
      )}
      {/* SELECTION: only the active school may choose — animated YOUR-TURN
          badge + green glow ring, the same turn language as the answering
          screen so the desk feels one continuous "my turn" moment */}
      {iAmSelecting ? (
        <motion.div
          initial={{ opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.35, ease: "easeOut" }}
          className="qs-turn-glow rounded-[18px] border-2 border-leaf bg-card p-6 qs-card-shadow sm:p-8"
        >
          <div
            className="mx-auto flex w-fit items-center gap-2 rounded-full border border-leaf/40 bg-soft-green px-4 py-1.5"
            role="status"
          >
            <span className="relative flex h-2.5 w-2.5" aria-hidden>
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-leaf opacity-60" />
              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-leaf" />
            </span>
            <span className="text-xs font-bold uppercase tracking-wide text-leaf">
              {lang === "ne" ? "तपाईंको पालो" : "Your turn"}
            </span>
          </div>
          <h2 className="font-editorial mt-3 text-center text-2xl font-semibold text-ink">
            {lang === "ne" ? "प्रश्न छान्नुहोस्" : "Choose a question"}
          </h2>
          <p className="mt-2 text-center text-sm text-secondary-slate">
            {lang === "ne" ? "नम्बर टायल वा विषय छान्नुहोस्; सञ्चालकले प्रकाशन गर्छन्।" : "Pick a tile number or category; the host then publishes it."}
          </p>
          <div className="mx-auto mt-6 grid max-w-md grid-cols-4 gap-2.5">
            {Array.from({ length: 8 }, (_, i) => i + 1).map((n) => (
              <button
                key={n}
                disabled={busy}
                onClick={() => select({ tileNumber: n })}
                className="qs-clock qs-transition flex h-16 items-center justify-center rounded-[14px] border border-leaf/30 bg-soft-green text-2xl font-bold text-leaf hover:bg-leaf hover:text-ivory focus-visible:outline-2"
                aria-label={`${lang === "ne" ? "टायल" : "Tile"} ${n}`}
              >
                {n}
              </button>
            ))}
          </div>
          {err && <p className="mt-4 text-center text-sm font-semibold text-destructive" role="alert">{err}</p>}
        </motion.div>
      ) : turn?.state === "SELECTION_OPEN" ? (
        /* others wait during selection */
        <WaitingCard
          lang={lang}
          title={lang === "ne" ? `${activeCode} प्रश्न छान्दै …` : `${activeCode} is choosing …`}
          note={lang === "ne" ? "छनोट भएपछि प्रश्न सबैलाई देखिन्छ।" : "The question appears for everyone once selected."}
        />
      ) : q && answering && isMyTurn ? (
        /* -------- MY TURN: highlighted question screen --------
            2026-12-02 TWO distinct states: before the trigger the desk is a
            calm "get ready" card with the START-ANSWERING trigger; after the
            trigger it erupts into the full animated gold answering state. */
        <motion.div
          initial={{ opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.35, ease: "easeOut" }}
          className={`rounded-[18px] border-2 bg-card p-6 qs-card-shadow sm:p-8 ${
            micTaken ? "qs-turn-glow border-leaf" : "border-gold/60"
          }`}
        >
          {micTaken ? (
            /* gold banner — shimmer sweep + ringing mic + equalizer bars:
                the strongest "your turn is LIVE" signal on the desk */
            <div
              className="relative flex items-center justify-center gap-2 overflow-hidden rounded-[12px] border border-gold/50 bg-gold/15 px-4 py-3"
              role="status"
            >
              <span className="qs-shimmer-bar" aria-hidden />
              <span className="relative flex h-5 w-5 shrink-0 items-center justify-center" aria-hidden>
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-gold/50" />
                <Megaphone size={18} className="relative text-[#8a6a1f]" />
              </span>
              <span className="text-center text-sm font-bold uppercase tracking-wide text-[#8a6a1f]">
                {lang === "ne" ? "तपाईंको पालो — आवाजमा उत्तर दिनुहोस्" : "YOUR TURN — answer verbally"}
              </span>
            </div>
          ) : (
            /* calm "get ready" banner — gold outline, no shimmer yet */
            <div
              className="flex items-center justify-center gap-2 rounded-[12px] border border-gold/40 bg-gold/5 px-4 py-3"
              role="status"
            >
              <span className="relative flex h-2.5 w-2.5 shrink-0" aria-hidden>
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-gold opacity-60" />
                <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-gold" />
              </span>
              <span className="text-center text-sm font-bold uppercase tracking-wide text-[#8a6a1f]">
                {lang === "ne" ? "तपाईंको पालो — तयार हुनुहोस्" : "YOUR TURN — get ready"}
              </span>
            </div>
          )}

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {q.category && (
                <span className="rounded-full border border-leaf/30 bg-soft-green px-3 py-1 text-xs font-bold text-leaf">{q.category}</span>
              )}
              {turn!.passOrdinal > 0 && (
                <span className="rounded-full border border-gold/40 bg-gold/10 px-3 py-1 text-xs font-bold text-[#8a6a1f]">
                  {lang === "ne" ? `पास #${turn!.passOrdinal}` : `Pass #${turn!.passOrdinal}`}
                </span>
              )}
            </div>
            <span className="text-xs font-semibold text-secondary-slate">{q.points} pts</span>
          </div>

          <div className="mt-6 min-h-[120px] text-center">
            <p className="mx-auto max-w-2xl text-2xl font-semibold leading-relaxed text-ink qs-wrap-anywhere">
              {q.prompt || `(${q.format} ${lang === "ne" ? "मिडिया प्रश्न" : "media question"})`}
            </p>
            {q.promptNp && (
              <p className="font-np mx-auto mt-4 max-w-xl text-xl text-secondary-slate qs-wrap-anywhere">{q.promptNp}</p>
            )}
            {q.media.length > 0 && (
              <div className="mt-5 flex flex-wrap items-center justify-center gap-4">
                {q.media.map((m, i) => (
                  <div key={i} className="flex max-w-md flex-col items-center gap-1.5">
                    {m.kind === "image" && (
                      <img src={m.url} alt={m.caption ?? ""} className="max-h-52 rounded-[12px] border border-border object-contain" />
                    )}
                    {m.kind === "audio" && <audio controls preload="metadata" src={m.url} className="w-72" />}
                    {m.kind === "video" && <video controls preload="metadata" src={m.url} className="max-h-56 rounded-[12px] border border-border" />}
                    {m.caption && <span className="text-xs text-secondary-slate">{m.caption}</span>}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* 2026-12-02 the mic trigger: the participant TAKES the mic — the
              desk (and the host's verdict bar) flips into answering mode */}
          {!micTaken && (
            <div className="mt-6 flex flex-col items-center gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={triggerAnswer}
                className="group relative inline-flex h-16 min-w-[260px] items-center justify-center gap-3 overflow-hidden rounded-[16px] border-2 border-gold/70 bg-gold/15 px-8 text-lg font-bold text-[#8a6a1f] qs-transition hover:bg-gold/25 focus-visible:outline-2 disabled:opacity-60"
                aria-label={lang === "ne" ? "उत्तर दिन सुरु गर्नुहोस्" : "Start answering"}
              >
                <span className="relative flex h-7 w-7 items-center justify-center" aria-hidden>
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-gold/50 group-hover:bg-gold/70" />
                  <Mic size={20} className="relative" />
                </span>
                {lang === "ne" ? "उत्तर दिन सुरु गर्नुहोस्" : "Start answering"}
              </button>
              <p className="max-w-sm text-center text-xs leading-4 text-secondary-slate">
                {lang === "ne"
                  ? "माइक लिएपछि स्क्रिनमा उत्तर दिँदै एनिमेसन देखिन्छ र सञ्चालकले निर्णय गर्न सक्छन्।"
                  : "Take the mic — the screen switches into its answering animation and the host can then record the verdict."}
              </p>
              {err && <p className="text-sm font-semibold text-destructive" role="alert">{err}</p>}
            </div>
          )}

          {micTaken && (
            /* equalizer bars — the desk is LIVE: five dancing bars between
                the question and the clock (pure CSS, reduced-motion-safe) */
            <div className="mt-5 flex items-end justify-center gap-1.5" aria-hidden>
              {[0, 1, 2, 3, 4, 5, 6].map((i) => (
                <span
                  key={i}
                  className="w-2 rounded-full bg-gold/80"
                  style={{
                    height: `${10 + ((i * 7) % 16)}px`,
                    animation: `qs-eq 0.9s ease-in-out ${i * 0.12}s infinite alternate`,
                  }}
                />
              ))}
              <style>{`@keyframes qs-eq { from { transform: scaleY(0.5); } to { transform: scaleY(1.7); } }`}</style>
            </div>
          )}

          {/* local countdown from the server deadline */}
          <DeadlineClock deadline={turn!.answerDeadline} serverNow={engine.serverNow} pausedRemainingMs={turn!.pausedRemainingMs} lang={lang} />

          {turn!.helpRequest ? (
            <div role="status" className="mx-auto mt-4 flex max-w-lg items-center justify-center gap-2 rounded-[12px] border border-gold/50 bg-gold/10 px-4 py-3 text-center text-sm font-bold text-[#8a6a1f]">
              <HandHelping size={18} aria-hidden />
              {lang === "ne" ? "सञ्चालकलाई सहयोग अनुरोध पठाइयो — समय रोकिएको छ।" : "Help requested — your timer is paused until the host resumes it."}
            </div>
          ) : turn!.pausedAt ? (
            <p role="status" className="mt-4 text-center text-sm font-semibold text-[#8a6a1f]">
              {lang === "ne" ? "सञ्चालकले समय रोक्नुभएको छ।" : "The host paused your timer."}
            </p>
          ) : (
            <div className="mt-4 flex justify-center">
              <button
                type="button"
                disabled={busy}
                onClick={requestHostHelp}
                className="inline-flex min-h-11 items-center gap-2 rounded-[10px] border border-gold/50 bg-gold/10 px-4 py-2 text-sm font-bold text-[#8a6a1f] qs-transition hover:bg-gold/20 focus-visible:outline-2 disabled:opacity-50"
              >
                <HandHelping size={17} aria-hidden />
                {lang === "ne" ? "सञ्चालकलाई सहयोग माग्नुहोस्" : "Ask the host for help"}
              </button>
            </div>
          )}
          {err && <p className="mt-3 text-center text-sm font-semibold text-destructive" role="alert">{err}</p>}

          <p className="mt-5 text-center text-xs text-secondary-slate">
            {lang === "ne"
              ? "उत्तर आवाजमा दिइन्छ — यहाँ टाइप गर्ने ठाउँ छैन; सञ्चालकले निर्णय रेकर्ड गर्छन्।"
              : "Answers are given verbally — there is no typing field; the host records the verdict."}
          </p>
        </motion.div>
      ) : q && answering ? (
        /* -------- another school's question — SPECTATOR style: sand card,
            slate accent edge, watching badge with a breathing avatar; the
            deliberate opposite of the gold YOUR-TURN treatment so every
            desk knows at a glance whose mic is live -------- */
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, ease: "easeOut" }}
          className="rounded-[18px] border border-border border-l-4 border-l-secondary-slate/40 bg-muted-sand/30 p-6 qs-card-shadow sm:p-8"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <span
                className="qs-watch-pulse inline-flex h-9 shrink-0 items-center justify-center rounded-full border border-secondary-slate/30 bg-ivory px-2 font-mono text-[11px] font-bold text-secondary-slate"
                aria-hidden
              >
                {activeCode ?? "?"}
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-muted-sand px-4 py-1.5 text-sm font-bold text-secondary-slate">
                <Eye size={14} aria-hidden />
                {/* 2026-12-02: preparing vs answering — the badge follows the
                    active school's mic state so every desk reads the moment */}
                {turn!.answerTriggeredAt
                  ? `${activeCode} ${lang === "ne" ? "उत्तर दिँदै" : "is answering"}`
                  : `${activeCode} ${lang === "ne" ? "तयारीमा …" : "is getting ready …"}`}
              </span>
              {q.category && (
                <span className="rounded-full border border-leaf/30 bg-soft-green px-3 py-1 text-xs font-bold text-leaf">{q.category}</span>
              )}
              {turn!.passOrdinal > 0 && (
                <span className="rounded-full border border-gold/40 bg-gold/10 px-3 py-1 text-xs font-bold text-[#8a6a1f]">
                  {lang === "ne" ? `पास #${turn!.passOrdinal}` : `Pass #${turn!.passOrdinal}`}
                </span>
              )}
            </div>
            <span className="text-xs font-semibold text-secondary-slate">{q.points} pts</span>
          </div>

          <div className="mt-6 min-h-[120px] text-center">
            <p className="mx-auto max-w-2xl text-2xl font-semibold leading-relaxed text-ink qs-wrap-anywhere">
              {q.prompt || `(${q.format} ${lang === "ne" ? "मिडिया प्रश्न" : "media question"})`}
            </p>
            {q.promptNp && (
              <p className="font-np mx-auto mt-4 max-w-xl text-xl text-secondary-slate qs-wrap-anywhere">{q.promptNp}</p>
            )}
            {q.media.length > 0 && (
              <div className="mt-5 flex flex-wrap items-center justify-center gap-4">
                {q.media.map((m, i) => (
                  <div key={i} className="flex max-w-md flex-col items-center gap-1.5">
                    {m.kind === "image" && (
                      <img src={m.url} alt={m.caption ?? ""} className="max-h-52 rounded-[12px] border border-border object-contain" />
                    )}
                    {m.kind === "audio" && <audio controls preload="metadata" src={m.url} className="w-72" />}
                    {m.kind === "video" && <video controls preload="metadata" src={m.url} className="max-h-56 rounded-[12px] border border-border" />}
                    {m.caption && <span className="text-xs text-secondary-slate">{m.caption}</span>}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* local countdown from the server deadline */}
          <DeadlineClock deadline={turn!.answerDeadline} serverNow={engine.serverNow} pausedRemainingMs={turn!.pausedRemainingMs} lang={lang} />

          <p className="mt-5 text-center text-xs text-secondary-slate">
            {lang === "ne"
              ? "उत्तर आवाजमा दिइन्छ — यहाँ टाइप गर्ने ठाउँ छैन; सञ्चालकले निर्णय रेकर्ड गर्छन्।"
              : "Answers are given verbally — there is no typing field; the host records the verdict."}
          </p>
        </motion.div>
      ) : q && revealed ? (
        <WaitingCard
          lang={lang}
          title={lang === "ne" ? "उत्तर प्रकाशित भयो — सञ्चालकको प्रस्तुति हेर्नुहोस्" : "Answer revealed — watch the host presentation"}
          note={lang === "ne" ? "अर्को पालो चाँडै।" : "Next turn coming up."}
        />
      ) : q ? (
        <WaitingCard
          lang={lang}
          title={lang === "ne" ? "यो प्रश्न समाप्त भयो" : "This question is closed"}
          note={lang === "ne" ? "अर्को पालोको प्रतीक्षामा।" : "Waiting for the next turn."}
        />
      ) : (
        <WaitingCard
          lang={lang}
          title={lang === "ne" ? "सामान्य क्विज चलिरहेको छ" : "The Normal Quiz is running"}
          note={lang === "ne"
            ? isOwnerTurn ? "तपाईंको पालो चाँडै आउँछ — तयार रहनुहोस्।" : "आफ्नो पालोको प्रतीक्षामा।"
            : isOwnerTurn ? "Your turn is coming up — stay ready." : "Waiting for your turn."}
        />
      )}

      {/* participant cockpit: OWN live stats only — other schools' scores
          are never shown on participant desks (personalized cockpit) */}
      <MyStatsCard competitionId={eventId ?? ""} schoolId={mySchoolId} />
    </div>
  )
}

/** Participant dashboard: the school's own live performance — totals,
 * correct/incorrect/passed/timeouts, score — one distinct color per cell. */
function MyStatsCard({ competitionId, schoolId }: { competitionId: string; schoolId: string | null }) {
  const { lang } = useLang()
  const poll = usePolling(
    useCallback(() => apiGet<StatsPayload>(`/api/competitions/${competitionId}/stats`), [competitionId]),
    { intervalMs: 5000 }
  )
  const row = poll.data?.schools.find((s) => s.schoolId === schoolId) ?? null
  if (!row) return null

  const cells: { label: string; value: string | number; color: string; icon: typeof HelpCircle; big?: boolean }[] = [
    { label: lang === "ne" ? "प्रश्न" : "Questions", value: row.attempts, color: "text-ink", icon: HelpCircle },
    { label: lang === "ne" ? "सही" : "Correct", value: row.correct, color: "text-leaf", icon: CheckCircle2 },
    { label: lang === "ne" ? "गलत" : "Incorrect", value: row.incorrect, color: "text-destructive", icon: XCircle },
    { label: lang === "ne" ? "पास" : "Passed", value: row.passed, color: "text-[#8a6a1f]", icon: SkipForward },
    { label: lang === "ne" ? "समय सकियो" : "Time-outs", value: row.timeouts, color: "text-[#b4632a]", icon: TimerOff },
    { label: lang === "ne" ? "स्कोर" : "Score", value: row.total, color: "text-leaf", icon: Trophy, big: true },
  ]

  return (
    <div className="rounded-[14px] border border-leaf/30 bg-soft-green/40 px-4 py-3" data-testid="my-stats">
      <p className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wide text-secondary-slate">
        <span>{lang === "ne" ? "मेरो प्रदर्शन" : "My performance"}</span>
      </p>
      <ul className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-6">
        {cells.map((c) => (
          <li key={c.label} className="rounded-[10px] border border-border bg-ivory px-2 py-1.5 text-center">
            <span className={`qs-clock block font-bold leading-6 ${c.color} ${c.big ? "text-2xl" : "text-lg"}`}>
              {c.value}
            </span>
            <span className="mt-0.5 flex items-center justify-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-secondary-slate">
              <c.icon size={10} className={c.color} aria-hidden /> {c.label}
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}

function WaitingCard({ lang, title, note }: { lang: "en" | "ne"; title: string; note: string }) {
  return (
    <div className="rounded-[18px] border border-border bg-card p-8 text-center qs-card-shadow">
      <Hourglass className="mx-auto text-secondary-slate/60" size={34} aria-hidden />
      <h2 className="font-editorial mt-3 text-xl font-semibold text-ink qs-wrap-anywhere">{title}</h2>
      <p className="mt-2 text-sm text-secondary-slate">{note}</p>
    </div>
  )
}

/** Pre-start exit: the school withdraws from the event. Confirmation is
 * required — leaving releases the school slot and the access code; the
 * server clears the session cookie, so success hard-navigates home. */
function LeaveEventControl({ eventId, lang }: { eventId: string; lang: "en" | "ne" }) {
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  async function leave() {
    setBusy(true)
    setErr(null)
    try {
      await apiPost("/api/join", { op: "leave", competitionId: eventId })
      // success clears the session cookie server-side — hard nav applies it
      window.location.href = "/"
    } catch (e) {
      setErr(e instanceof ApiCallError ? e.message : t(lang, "error"))
      setBusy(false)
    }
  }

  return (
    <div className="mt-6 flex flex-col items-center gap-2">
      <AlertDialog>
        <AlertDialogTrigger asChild>
          <Button
            variant="ghost"
            disabled={busy}
            className="h-10 rounded-[10px] text-sm font-semibold text-destructive hover:bg-destructive/10 hover:text-destructive"
          >
            {busy ? <Loader2 className="animate-spin" size={15} aria-hidden /> : <LogOut size={15} aria-hidden />}
            {lang === "ne" ? "कार्यक्रम छोड्नुहोस्" : "Leave event"}
          </Button>
        </AlertDialogTrigger>
        <AlertDialogContent className="rounded-[18px] border-border bg-card sm:max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle className="font-editorial text-ink">
              {lang === "ne" ? "यो कार्यक्रम छोड्ने?" : "Leave this event?"}
            </AlertDialogTitle>
            <AlertDialogDescription className="leading-6 text-secondary-slate">
              {lang === "ne"
                ? "तपाईंको विद्यालयको स्लट र पहुँच कोड खारेज हुन्छ। लबी खुला रहेसम्म नयाँ कोडले पुनः सामेल हुन सक्नुहुन्छ।"
                : "Your school slot and access code are released. You can re-join with a new code while the lobby is open."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="rounded-[10px]">
              {lang === "ne" ? "रद्द गर्नुहोस्" : "Cancel"}
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={leave}
              className="rounded-[10px] bg-destructive font-bold text-ivory hover:bg-destructive/90"
            >
              {lang === "ne" ? "हो, छोड्नुहोस्" : "Yes, leave"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {err && (
        <p className="text-center text-sm font-semibold text-destructive" role="alert">{err}</p>
      )}
    </div>
  )
}

/** Big tabular countdown driven by the server deadline; ticks locally. */
function DeadlineClock({ deadline, serverNow, pausedRemainingMs = null, lang }: {
  deadline: string | null
  serverNow: string
  pausedRemainingMs?: number | null
  lang: "en" | "ne"
}) {
  const [remaining, setRemaining] = useState<number | null>(null)
  useEffect(() => {
    if (pausedRemainingMs !== null) {
      const initial = setTimeout(() => setRemaining(pausedRemainingMs / 1000), 0)
      return () => clearTimeout(initial)
    }
    if (!deadline) {
      const clear = setTimeout(() => setRemaining(null), 0)
      return () => clearTimeout(clear)
    }
    const end = new Date(deadline).getTime()
    const base = new Date(serverNow).getTime()
    const started = Date.now()
    const tick = () => setRemaining(Math.max(0, (end - base - (Date.now() - started)) / 1000))
    const first = setTimeout(tick, 0)
    const id = setInterval(tick, 250)
    return () => { clearTimeout(first); clearInterval(id) }
  }, [deadline, serverNow, pausedRemainingMs])
  if (remaining === null) return null
  return (
    <div className="mt-5 text-center">
      <div className={`qs-clock mx-auto inline-flex items-baseline rounded-[14px] border px-6 py-2 text-4xl font-bold ${
        remaining <= 10 ? "qs-urgent-pulse border-destructive/40 bg-destructive/10 text-destructive" : "border-leaf/30 bg-soft-green text-leaf"
      }`} role="timer" aria-label={lang === "ne" ? "बाँकी समय" : "time remaining"}>
        {Math.floor(remaining / 60)}:{String(Math.floor(remaining % 60)).padStart(2, "0")}
      </div>
    </div>
  )
}


// ================================================================ Quick Fire

interface QuickState {
  role: string
  state: string
  config: { durationSec: number; questionCount: number }
  deadline: string | null
  serverNow: string
  myIndex: number
  total: number
  question: null | {
    questionId: string
    prompt: string
    promptNp: string | null
    options: { id: string; text: string; textNp: string | null }[]
    media: { url: string; kind: string; caption: string | null }[]
  }
  finished: boolean
  answeredCount: number
  stats: null | {
    correct: number
    wrong: number
    passed: number
    answered: number
    left: number
    total: number
  }
}

/** Rapid Fire, school desk: SELECT then CONFIRM — a tap only arms the
 * choice; the big Confirm (or Pass) commits it. No going back after.
 * The parent remounts this component per questionId, so local arming
 * state resets when the next question arrives via the poll. */
function QuickFireScreen(props: { eventId: string; lang: "en" | "ne"; q: QuickState }) {
  const { eventId, lang, q } = props
  const [selected, setSelected] = useState<string | null>(null) // armed, NOT committed
  const [pending, setPending] = useState<string | null>(null) // option id or "pass" while in flight
  const [locked, setLocked] = useState<string | null>(null) // committed option id or "pass"
  const [receipt, setReceipt] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)

  async function confirm(optionId: string | null) {
    if (locked || pending || !q.question) return // one commit, no going back
    setPending(optionId ?? "pass")
    setErr(null)
    try {
      await apiPost(`/api/competitions/${eventId}/quick`, {
        command: "quick.submit",
        questionId: q.question.questionId,
        optionId,
      })
      // acceptance-only receipt (never correctness — official Quick Fire
      // reveals nothing until the host releases results)
      setLocked(optionId ?? "pass")
      setReceipt(optionId
        ? (lang === "ne" ? "अभिलिखित भयो" : "Recorded")
        : (lang === "ne" ? "पास अभिलिखित भयो" : "Pass recorded"))
    } catch (e) {
      setPending(null) // restore authoritative state; retry allowed with SAME id
      setErr(e instanceof ApiCallError ? e.message : t(lang, "error"))
    }
  }

  // countdown from the server deadline (shared), ticked locally
  const [remaining, setRemaining] = useState<number | null>(null)
  useEffect(() => {
    if (!q.deadline) return
    const end = new Date(q.deadline).getTime()
    const base = new Date(q.serverNow).getTime()
    const started = Date.now()
    const tick = () => setRemaining(Math.max(0, (end - base - (Date.now() - started)) / 1000))
    const first = setTimeout(tick, 0)
    const id = setInterval(tick, 250)
    return () => { clearTimeout(first); clearInterval(id) }
  }, [q.deadline, q.serverNow])

  const committed = locked !== null

  return (
    <div className="rounded-[18px] border border-border bg-card p-6 qs-card-shadow sm:p-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full bg-leaf px-4 py-1.5 text-sm font-bold text-ivory">
            {t(lang, "quickModule")}
          </span>
          {/* quiz status: questions still pending in THIS school's run */}
          <span className="rounded-full border border-leaf/40 bg-soft-green px-3 py-1 text-xs font-bold text-leaf">
            {lang === "ne" ? `बाँकी प्रश्न: ${q.total - q.myIndex}` : `Questions left: ${q.total - q.myIndex}`}
          </span>
          <span className="text-xs font-semibold text-secondary-slate">
            {lang === "ne" ? "प्रश्न" : "Question"} {q.myIndex + 1}/{q.total}
          </span>
        </div>
        <div className={`qs-clock rounded-[12px] border px-4 py-1.5 text-3xl font-bold tabular-nums ${
          remaining !== null && remaining <= 10 ? "border-destructive/40 bg-destructive/10 text-destructive" : "border-leaf/30 bg-soft-green text-leaf"
        }`} role="timer">
          {remaining !== null
            ? `${Math.floor(remaining / 60)}:${String(Math.floor(remaining % 60)).padStart(2, "0")}`
            : "—:—"}
        </div>
      </div>

      {/* progress */}
      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-muted-sand" role="progressbar" aria-valuenow={q.myIndex} aria-valuemax={q.total}>
        <div className="h-full rounded-full bg-leaf qs-transition-all" style={{ width: `${(q.myIndex / Math.max(1, q.total)) * 100}%` }} />
      </div>

      {q.question && (
        <>
          <div className="mt-6 min-h-[90px] text-center">
            <p className="mx-auto max-w-2xl text-2xl font-semibold leading-relaxed text-ink qs-wrap-anywhere">
              {q.question.prompt}
            </p>
            {q.question.promptNp && (
              <p className="font-np mx-auto mt-3 max-w-xl text-lg text-secondary-slate qs-wrap-anywhere">{q.question.promptNp}</p>
            )}
            {q.question.media.length > 0 && (
              <div className="mt-4 flex flex-wrap items-center justify-center gap-4">
                {q.question.media.map((m, i) => (
                  <div key={i} className="flex max-w-md flex-col items-center gap-1">
                    {m.kind === "image" && (
                      <img src={m.url} alt={m.caption ?? ""} className="max-h-44 rounded-[12px] border border-border object-contain" />
                    )}
                    {m.caption && <span className="text-[11px] text-secondary-slate">{m.caption}</span>}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* large accessible choices — tap to ARM, Confirm commits */}
          <div className="mt-6 grid gap-3 sm:grid-cols-2">
            {q.question.options.map((o) => (
              <button
                key={o.id}
                type="button"
                disabled={committed || pending !== null}
                onClick={() => setSelected(o.id)}
                aria-pressed={selected === o.id}
                className={`rounded-[14px] border-2 px-5 py-4 text-left text-lg font-semibold qs-transition ${
                  selected === o.id
                    ? "border-leaf bg-soft-green text-ink ring-2 ring-leaf/40"
                    : "border-border bg-ivory text-ink hover:border-leaf hover:bg-soft-green/60"
                } ${committed || pending !== null ? "opacity-70" : ""}`}
              >
                <span className="qs-clock mr-2 text-base text-leaf">{o.id.toUpperCase()}</span>
                {o.text || o.textNp}
              </button>
            ))}
          </div>

          {/* the ONLY three actions: select an option, NEXT (green — unlocks
              once an option is selected), PASS (yellow). No confirm step,
              no pass history, nothing else on the participant desk. */}
          {committed ? (
            <div
              className="qs-receipt mt-5 flex items-center justify-center gap-2 rounded-[12px] border border-leaf/40 bg-soft-green px-4 py-3"
              role="status"
              aria-live="polite"
            >
              <CheckCircle2 size={20} className="text-leaf" aria-hidden />
              <span className="text-sm font-bold text-leaf">{receipt}</span>
            </div>
          ) : (
            <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-[11px] leading-4 text-secondary-slate">
                {selected === null
                  ? (lang === "ne"
                      ? "पहिले एउटा विकल्प छान्नुहोस् — त्यसपछि NEXT खुल्छ।"
                      : "Select an option first — NEXT unlocks after that.")
                  : (lang === "ne"
                      ? "छनोट भयो — NEXT थिचेर अर्को प्रश्नमा जानुहोस्, वा PASS गर्नुहोस्।"
                      : "Selected — press NEXT for the next question, or PASS to skip.")}
              </p>
              <div className="flex gap-3">
                <button
                  type="button"
                  disabled={pending !== null || selected === null}
                  onClick={() => confirm(selected)}
                  className="h-14 flex-1 rounded-[12px] bg-leaf px-8 text-base font-bold uppercase tracking-wide text-ivory qs-transition hover:bg-leaf/90 disabled:cursor-not-allowed disabled:opacity-40 sm:flex-none"
                >
                  {pending && pending !== "pass"
                    ? (lang === "ne" ? "अर्को …" : "Next …")
                    : (lang === "ne" ? "अर्को ▸" : "Next ▸")}
                </button>
                <button
                  type="button"
                  disabled={pending !== null}
                  onClick={() => confirm(null)}
                  className="h-14 rounded-[12px] border-2 border-gold bg-gold/15 px-6 text-base font-bold uppercase tracking-wide text-[#8a6a1f] qs-transition hover:bg-gold/25 disabled:opacity-40"
                >
                  {pending === "pass" ? (lang === "ne" ? "पास हुँदै …" : "Passing …") : (lang === "ne" ? "पास" : "Pass")}
                </button>
              </div>
            </div>
          )}

          {err && <p className="mt-3 text-center text-sm font-semibold text-destructive" role="alert">{err}</p>}
          {pending !== null && !err && !committed && (
            <p className="mt-3 text-center text-xs text-secondary-slate">
              {lang === "ne" ? "पुष्टि हुँदै …" : "Committing …"}
            </p>
          )}
        </>
      )}
    </div>
  )
}

// ================================================================ end of event

/** Public results payload (SCHOOL role → access:"public" branch):
 *  the released snapshot only — never premature standings. */
interface FinalResultsPayload {
  access: "public"
  released: null | {
    revision: number
    releasedAt: string
    releasedBy?: string
    note?: string | null
    rows: { schoolId: string; code: string; name: string; normal?: number; quick?: number; combined: number; rank: number | null }[]
  }
}

/**
 * FinalStandingsCard — the participant desk's final results (2026-12-02):
 * the released standings with the shared animated rank medals — ranks 1–4
 * each wear their own medal (gold trophy / silver / bronze / green award),
 * everyone beyond keeps the plain numbered disc. The school's own row is
 * highlighted and its rank is called out; the winners are congratulated
 * and the desk closes with a thank-you.
 */
function FinalStandingsCard({
  lang, released, mySchoolId,
}: {
  lang: "en" | "ne"
  released: NonNullable<FinalResultsPayload["released"]>
  mySchoolId: string | null
}) {
  const mine = released.rows.find((r) => r.schoolId === mySchoolId) ?? null
  const rankClass = mine?.rank != null && mine.rank <= 4 ? `qs-personal-rank-${mine.rank}` : "qs-personal-rank-thanks"
  return (
    <div className={`rounded-[18px] border border-gold/40 bg-card p-6 qs-card-shadow sm:p-8 ${rankClass}`}>
      <div className="text-center">
        {mine?.rank != null && (
          <div className="mx-auto mb-5 flex w-fit items-center gap-3 rounded-[16px] border border-leaf/40 bg-soft-green px-5 py-3 text-left text-leaf" role="status" aria-live="polite" data-testid="my-final-rank">
            <RankMedal rank={mine.rank} size="md" />
            <span>
              <span className="block text-xs font-bold uppercase tracking-wide">
                {lang === "ne" ? "तपाईंको विद्यालयको स्थान" : "Your school’s rank"}
              </span>
              <span className="block text-xl font-extrabold">
                {lang === "ne" ? `दर्जा #${mine.rank}` : `Rank #${mine.rank}`}
              </span>
            </span>
            <span className="qs-clock ml-2 border-l border-leaf/20 pl-4 text-2xl font-bold">{mine.combined}</span>
          </div>
        )}
        <div className="qs-champion-glow mx-auto flex h-16 w-16 items-center justify-center rounded-full border border-gold/50 bg-gold/15">
          <Trophy className="text-[#8a6a1f]" size={30} aria-hidden />
        </div>
        <h2 className="font-editorial mt-4 text-2xl font-semibold text-ink">
          {lang === "ne" ? "अन्तिम नतिजा" : "Final standings"}
        </h2>
        <p className="mt-2 text-sm leading-6 text-secondary-slate">
          {lang === "ne"
            ? "विजेताहरूलाई बधाई! सहभागिताका लागी सबै विद्यालयलाई धन्यवाद।"
            : "Congratulations to the winners — and thank you to every participating school."}
        </p>
      </div>

      <p className="mt-5 flex items-center justify-center gap-2 text-center text-xs font-semibold text-secondary-slate">
        <HeartHandshake size={14} className="text-[#8a6a1f]" aria-hidden />
        {lang === "ne" ? "सहभागिताका लागि धन्यवाद — फेरि भेटौंला।" : "Thank you for joining — see you at the next event."}
      </p>
    </div>
  )
}

/**
 * EventEndedCard — the participant desk card between "Finish rounds" and
 * the released standings (2026-12-02). While the host is checking scores
 * it says the rounds are complete and results are coming; once the event
 * is archived without a release it becomes the final thank-you.
 */
function EventEndedCard({ lang, lifecycle }: { lang: "en" | "ne"; lifecycle: string }) {
  const pending = lifecycle === "finished" || lifecycle === "finalized"
  return (
    <div className="qs-thank-you-entrance rounded-[18px] border border-gold/40 bg-card p-8 text-center qs-card-shadow">
      <div className="qs-champion-glow mx-auto flex h-16 w-16 items-center justify-center rounded-full border border-gold/50 bg-gold/15">
        {pending
          ? <Hourglass size={30} className="text-[#8a6a1f]" aria-hidden />
          : <HeartHandshake size={30} className="text-[#8a6a1f]" aria-hidden />}
      </div>
      <h2 className="font-editorial mt-4 text-2xl font-semibold text-ink">
        {pending
          ? (lang === "ne" ? "राउन्ड सम्पन्न" : "Rounds complete")
          : (lang === "ne" ? "कार्यक्रम समाप्त भयो" : "The event has ended")}
      </h2>
      <p className="mt-2 text-sm leading-6 text-secondary-slate">
        {pending
          ? (lang === "ne"
            ? "सञ्चालकले अन्तिम अङ्क जाँच गर्दैछन्। तपाईंको स्थान र अन्तिम नतिजा प्रकाशित हुनासाथ यहीँ देखिन्छ।"
            : "The host is checking the final scores. Your rank and the final standings appear here as soon as they are released.")
          : (lang === "ne"
            ? "सहभागिताका लागि धन्यवाद! विजेताहरूलाई बधाई — नतिजा प्रकाशित हुनासाथ यहीँ देखिन्छ।"
            : "Thank you for participating — congratulations to the winners. Standings appear here as soon as the host releases them.")}
      </p>
    </div>
  )
}

/** Rapid Fire finished: the school's own tally — colored cells, big clock
 * numerals. Official scoring only appears when the host releases results. */
function QuickFinishedCard({ lang, stats }: { lang: "en" | "ne"; stats: NonNullable<QuickState["stats"]> }) {
  const cells: { label: string; value: number; color: string }[] = [
    { label: lang === "ne" ? "सही" : "Correct", value: stats.correct, color: "text-leaf" },
    { label: lang === "ne" ? "गलत" : "Wrong", value: stats.wrong, color: "text-destructive" },
    { label: lang === "ne" ? "पास" : "Passed", value: stats.passed, color: "text-[#8a6a1f]" },
    { label: lang === "ne" ? "छाडिएको" : "Left unanswered", value: stats.left, color: "text-secondary-slate" },
  ]
  return (
    <div className="rounded-[18px] border border-leaf/30 bg-card p-8 qs-card-shadow">
      <h2 className="font-editorial text-center text-2xl font-semibold text-ink">
        {lang === "ne" ? "तपाईंको छिटो प्रश्न राउन्ड" : "Your Rapid Fire round"}
      </h2>
      <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {cells.map((c) => (
          <div key={c.label} className="rounded-[14px] border border-border bg-ivory px-3 py-4 text-center">
            <span className={`qs-clock block text-4xl font-bold ${c.color}`}>{c.value}</span>
            <span className="mt-1 block text-[11px] font-semibold uppercase tracking-wide text-secondary-slate">{c.label}</span>
          </div>
        ))}
      </div>
      <div className="mt-3 rounded-[14px] border border-leaf/30 bg-soft-green/50 px-3 py-3 text-center">
        <span className="qs-clock text-3xl font-bold text-leaf">{stats.total}</span>
        <span className="ml-2 text-xs font-semibold uppercase tracking-wide text-secondary-slate">
          {lang === "ne" ? "कुल प्रश्न" : "Total questions"}
        </span>
      </div>
      <p className="mt-5 text-center text-xs leading-5 text-secondary-slate">
        {lang === "ne"
          ? "आधिकारिक अङ्क सञ्चालकले नतिजा प्रकाशित गरेपछि देखिन्छ।"
          : "Official scoring appears when the host releases results."}
      </p>
    </div>
  )
}
