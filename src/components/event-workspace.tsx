"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { AppHeader, AppFooter, Brand, ConnectionPill, LanguageToggle, SignOutButton } from "@/components/shell"
import { StateError, StateLoading } from "@/components/states"
import { LaunchCenter, ElapsedChip, type LaunchChecklistItem } from "@/components/launch-center"
import { QuestionBank } from "@/components/authoring-ui"
import { RulesEditor, QuickRulesEditor } from "@/components/rules-editor"
import { NormalCockpit } from "@/components/normal-cockpit"
import { QuickCockpit } from "@/components/quick-cockpit"
import { ResultsPanel } from "@/components/results-panel"
import { assignSchoolBadges } from "@/lib/school-code"
import { apiGet, apiPost, ApiCallError } from "@/lib/client/api"
import { useLang, usePolling } from "@/lib/client/hooks"
import { t } from "@/lib/i18n"
import type { CompetitionDetail, CompetitionSummary } from "@/lib/types"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"
import { Switch } from "@/components/ui/switch"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog"
import { ScrollArea } from "@/components/ui/scroll-area"
import { toast } from "@/hooks/use-toast"
import {
  CheckCircle2, CircleAlert, Building2, ListChecks, ClipboardList,
  RefreshCcw, MonitorPlay, Trophy, Timer, Rocket, Zap, Pencil, Trash2,
  HeartPulse, ScrollText, ArrowLeft, Sparkles, Gamepad2, Radio,
} from "lucide-react"

interface CompSnapshot {
  runId: string
  revision: number
  serverNow: string
  competition: CompetitionDetail
  viewer: { userId: string; username: string; isOwner: boolean; roles: string[]; isStaffView: boolean; canControl: boolean }
}

const LS_EVENT_KEY = "qs.host.event"
const LS_TAB_KEY = "qs.host.tab"

/**
 * EventWorkspace — the single-event control room, mounted by /events?event=CODE.
 * Everything is server-backed: reopening the page restores the exact state
 * (timers, turns, scores live in the DB). One admin seat, one event at a time.
 */
export function EventWorkspace({ eventParam }: { eventParam: string }) {
  const { lang } = useLang()
  const router = useRouter()

  const compsPoll = usePolling(
    useCallback(() => apiGet<{ competitions: CompetitionSummary[] }>("/api/competitions"), []),
    { intervalMs: 6000 }
  )

  // 2026-12-02: a light launch poll — the tab bar's completion ticks (Setup
  // complete, Rules/Bank/Schools gates) read the same checklist the Setup
  // panel uses, without re-rendering the whole workspace on every beat
  const launchPoll = usePolling(
    useCallback(() => apiGet<{
      checklist: {
        items: { key: string; ok: boolean }[]
        hardGatesPassed: boolean
      }
    }>(`/api/competitions/${eventParam}/launch`), [eventParam]),
    { intervalMs: 8000 }
  )
  const checklistItems = launchPoll.data?.checklist.items ?? []
  const gateOk = (key: string) => checklistItems.find((i) => i.key === key)?.ok ?? false
  const setupComplete = launchPoll.data?.checklist.hardGatesPassed ?? false

  // host-resume: the last opened event and tab persist locally, so a
  // closed/crashed browser tab reopens STRAIGHT into the same console state.
  const restoredRef = useRef(false)
  const [restoredEvent, setRestoredEvent] = useState(false)
  const [tab, setTab] = useState<string>("setup")

  const snapPoll = usePolling(
    useCallback(() => apiGet<CompSnapshot>(`/api/competitions/${eventParam}`), [eventParam]),
    { intervalMs: 2000 }
  )

  // This poll must be declared before the loading/error returns below so the
  // workspace keeps the same hook order while its competition snapshot loads.
  const quickRunPoll = usePolling(
    useCallback(
      () => apiGet<{ state: string }>(`/api/competitions/${eventParam}/quick`),
      [eventParam]
    ),
    { intervalMs: 3000, paused: !snapPoll.data?.competition?.id }
  )
  const quickRunState = quickRunPoll.data?.state ?? null

  const [cmdBusy, setCmdBusy] = useState<string | null>(null)
  const [healthOpen, setHealthOpen] = useState(false)
  const [editSchool, setEditSchool] = useState<{ id: string; code: string; name: string; nameNp: string; location: string } | null>(null)
  const [editErr, setEditErr] = useState<string | null>(null)

  const snap = snapPoll.data
  const comp = snap?.competition

  // persist selection + tab for the next visit (events page shows "continue")
  useEffect(() => {
    if (comp?.code) window.localStorage.setItem(LS_EVENT_KEY, comp.code)
  }, [comp?.code])
  useEffect(() => {
    window.localStorage.setItem(LS_TAB_KEY, tab)
  }, [tab])
  useEffect(() => {
    if (restoredRef.current || !snap) return
    restoredRef.current = true
    const savedTab = window.localStorage.getItem(LS_TAB_KEY)
    if (savedTab && savedTab !== "setup" && savedTab !== "console") {
      setTab(savedTab)
      setRestoredEvent(true)
    }
  }, [snap])

  const sendCommand = useCallback(
    async (payload: Record<string, unknown>, key: string, expectedRevision?: number) => {
      if (!comp) return false
      setCmdBusy(key)
      try {
        await apiPost<{ newVersion?: number }>(`/api/competitions/${comp.id}/commands`, payload, { expectedRevision })
        snapPoll.refresh()
        return true
      } catch (e) {
        toast({
          variant: "destructive",
          description: e instanceof ApiCallError ? e.message : t(lang, "error"),
        })
        snapPoll.refresh()
        return false
      } finally {
        setCmdBusy(null)
      }
    },
    [comp, lang, snapPoll]
  )

  if (!snap) {
    return (
      <Shell connected={snapPoll.connected} me={{ username: "" }} eventRunning={false}>
        {snapPoll.error ? <StateError message={snapPoll.error} retry={snapPoll.refresh} /> : <StateLoading />}
      </Shell>
    )
  }
  if (!comp) {
    return (
      <Shell connected={snapPoll.connected} me={{ username: "" }} eventRunning={false}>
        <StateError message={t(lang, "error")} retry={snapPoll.refresh} />
      </Shell>
    )
  }
  if (!snap.viewer.isStaffView) {
    return (
      <Shell connected={snapPoll.connected} me={{ username: snap.viewer.username }} eventRunning={false}>
        <StateError message={t(lang, "permission")} />
      </Shell>
    )
  }

  const compD: CompetitionDetail = comp
  const lifecycle = compD.lifecycle
  const eventStarted = ["running", "paused", "finished", "finalized", "released"].includes(lifecycle)

  // ---- MODE ISOLATION: exactly one quiz style is in play at a time. ------
  // The Console tab renders ONLY the active module's cockpit; when neither
  // module is active it renders the round chooser. A legacy both-active
  // snapshot falls back to the module with the higher revision.
  const modules = compD.modules
  const activeModules = modules.filter((m) => m.state === "active")
  const activeModule =
    activeModules.length > 1
      ? activeModules.reduce((a, b) => ((b.revision ?? 0) > (a.revision ?? 0) ? b : a))
      : (activeModules[0] ?? null)

  // BUG-15: the mode bar must not claim "In play" when the Rapid run is
  // merely ARMED (module active, run still pending). This read-only poll
  // (the quick GET never spawns runs) tells armed from live apart.
  async function startRound(moduleType: "NORMAL" | "QUICK") {
    try {
      await apiPost(`/api/competitions/${compD.id}/launch`, { op: "startRound", moduleType })
      snapPoll.refresh()
      toast({
        description:
          moduleType === "QUICK"
            ? lang === "ne" ? "र्‍यापिड राउन्ड तयार — गेम कन्सोलमा सुरु गर्नुहोस्।" : "Rapid round armed — start it in the Game Console."
            : lang === "ne" ? "सामान्य राउन्ड सुरु भयो।" : "Normal round started.",
      })
    } catch (e) {
      toast({ variant: "destructive", description: e instanceof ApiCallError ? e.message : t(lang, "error") })
      snapPoll.refresh()
    }
  }

  return (
    <Shell
      connected={snapPoll.connected}
      me={{ username: snap.viewer.username }}
      eventRunning={
        // Q7 lock-in: the console keeps the event alive — sign-out is
        // disabled while the SELECTED event runs OR ANY listed event is
        // running/paused (matches the server-side logout lock)
        ["running", "paused"].includes(lifecycle) ||
        (compsPoll.data?.competitions.some((c) => ["running", "paused"].includes(c.lifecycle)) ?? false)
      }
    >
      {/* event header — identity, elapsed clock, quick links. Lifecycle
          transitions live ONLY in the Launch tab (single control point). */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          {/* Back to events — always one hop from the event header */}
          <button
            type="button"
            onClick={() => router.push("/events")}
            className="mb-1.5 inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-secondary-slate hover:text-ink qs-transition"
          >
            <ArrowLeft size={13} aria-hidden /> {lang === "ne" ? "कार्यक्रमहरूमा फर्कने" : "Back to events"}
          </button>
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-leaf">
            {t(lang, (snap.viewer.roles[0] as never) ?? "HOST")} · {compD.code}
          </p>
          <h1 className="font-editorial mt-1 text-3xl font-semibold text-ink qs-wrap-anywhere">
            {lang === "ne" && compD.nameNp ? compD.nameNp : compD.name}
          </h1>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-secondary-slate">
            <span className="font-semibold uppercase tracking-wide">{lifecycle}</span>
            <span aria-hidden>·</span>
            <span className="qs-clock">v{snap.revision}</span>
            <span aria-hidden>·</span>
            <span className="qs-clock">{new Date(snap.serverNow).toLocaleTimeString()}</span>
            <ElapsedChip
              startedAt={compD.startedAt}
              finishedAt={compD.finishedAt}
              serverNow={snap.serverNow}
              lang={lang}
            />
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline" className="rounded-[10px]"
            onClick={() => window.open(`/display?event=${compD.code}`, "_blank", "noopener")}
          >
            <MonitorPlay aria-hidden /> {t(lang, "publicDisplay")}
          </Button>
          {eventStarted && (
            <Button
              variant="outline" className="rounded-[10px]"
              onClick={() => window.open(`/results?event=${compD.code}`, "_blank", "noopener")}
            >
              <Trophy aria-hidden /> {lang === "ne" ? "नतिजा" : "Results"}
            </Button>
          )}
          {/* Health & status — service, connectivity and audit at a glance */}
          <Button
            variant="outline" className="rounded-[10px]"
            onClick={() => setHealthOpen(true)}
          >
            <HeartPulse aria-hidden /> {lang === "ne" ? "स्वास्थ्य" : "Health & status"}
          </Button>
        </div>
      </div>

      {/* session-restored notice: the console resumed where it left off */}
      {restoredEvent && (
        <div className="mt-3 flex items-center gap-2 rounded-[12px] border border-leaf/30 bg-soft-green/50 px-4 py-2 text-xs font-semibold text-leaf">
          <Sparkles size={13} aria-hidden />
          {lang === "ne"
            ? "सत्र पुनर्स्थापित — सञ्चालक कन्सोल त्यहीँ फर्कियो जहाँ छोडिएको थियो (घडी र स्कोर सर्भरमा सुरक्षित छन्)।"
            : "Session restored — the console reopened where it left off (timers and scores live on the server)."}
        </div>
      )}

      <Tabs value={tab} onValueChange={setTab} className="mt-6">
        <TabsList className="grid h-auto w-full grid-cols-2 gap-1 rounded-[12px] bg-muted-sand p-1 sm:flex sm:w-full sm:flex-wrap sm:gap-1.5 sm:p-1.5 [&>button]:justify-center [&>button]:px-2 [&>button]:text-[11px] sm:[&>button]:flex-none sm:[&>button]:px-3.5 sm:[&>button]:text-xs lg:[&>button]:text-sm">
          {/* 2026-12-02 tab signals: completed tabs carry a green tick and a
              slight fade; the Launch tab flips into a LIVE pill (pulse) once
              the event is running; the Game Console pulses while a round plays. */}
          <TabsTrigger
            value="setup"
            className={`rounded-[10px] ${setupComplete ? "opacity-60 data-[state=active]:opacity-100" : ""}`}
          >
            <ListChecks aria-hidden /> {lang === "ne" ? "तयारी" : "Setup"}
            {setupComplete && <CheckCircle2 size={12} className="text-leaf" aria-label="complete" />}
          </TabsTrigger>
          {["running", "paused"].includes(lifecycle) ? (
            <TabsTrigger value="launch" className="rounded-[10px]">
              <span className="relative flex h-2 w-2" aria-hidden>
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-leaf opacity-60" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-leaf" />
              </span>
              <Radio aria-hidden />
              {lang === "ne" ? "लाइभ" : "Live"}
            </TabsTrigger>
          ) : (
            <TabsTrigger
              value="launch"
              className={`rounded-[10px] ${["finished", "finalized", "released"].includes(lifecycle) ? "opacity-60 data-[state=active]:opacity-100" : ""}`}
            >
              {["finished", "finalized", "released"].includes(lifecycle)
                ? <CheckCircle2 size={14} className="text-leaf" aria-hidden />
                : <Rocket aria-hidden />}
              {lang === "ne" ? "लन्च" : "Launch"}
            </TabsTrigger>
          )}
          <TabsTrigger
            value="schools"
            className={`rounded-[10px] ${gateOk("schools") ? "opacity-60 data-[state=active]:opacity-100" : ""}`}
          >
            <Building2 aria-hidden /> {t(lang, "schools")}
            {gateOk("schools") && <CheckCircle2 size={12} className="text-leaf" aria-label="complete" />}
          </TabsTrigger>
          <TabsTrigger
            value="rules"
            className={`rounded-[10px] ${gateOk("rules") ? "opacity-60 data-[state=active]:opacity-100" : ""}`}
          >
            <ScrollText aria-hidden /> {lang === "ne" ? "नियमावली" : "Rules"}
            {gateOk("rules") && <CheckCircle2 size={12} className="text-leaf" aria-label="complete" />}
          </TabsTrigger>
          <TabsTrigger
            value="bank"
            className={`rounded-[10px] ${gateOk("normalBank") && gateOk("quickBank") ? "opacity-60 data-[state=active]:opacity-100" : ""}`}
          >
            <ClipboardList aria-hidden /> {t(lang, "questionBank")}
            {gateOk("normalBank") && gateOk("quickBank") && <CheckCircle2 size={12} className="text-leaf" aria-label="complete" />}
          </TabsTrigger>
          {/* Game Console = THE live control surface (renamed 2026-12-02).
              Exactly one quiz style at a time: the active module's cockpit,
              or the chooser when the event runs but no round is in play. */}
          {eventStarted && (
            <TabsTrigger value="console" className="rounded-[10px]">
              <Gamepad2 aria-hidden /> {lang === "ne" ? "गेम कन्सोल" : "Game Console"}
              {activeModule && (
                <span className="relative flex h-2 w-2" aria-label="round in play">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-leaf opacity-60" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-leaf" />
                </span>
              )}
            </TabsTrigger>
          )}
          {eventStarted && (
            <TabsTrigger
              value="results"
              className={`rounded-[10px] ${lifecycle === "released" ? "opacity-60 data-[state=active]:opacity-100" : ""}`}
            >
              <Trophy aria-hidden /> {lang === "ne" ? "नतिजा" : "Results"}
              {lifecycle === "released" && <CheckCircle2 size={12} className="text-leaf" aria-label="complete" />}
            </TabsTrigger>
          )}
        </TabsList>

        {/* -------- Setup: prepare-event checklist -------- */}
        <TabsContent value="setup" className="mt-4">
          <SetupPanel
            competitionId={compD.id}
            lifecycle={lifecycle}
            approvals={compD.approvals}
            canConfirm={snap.viewer.isOwner || snap.viewer.canControl}
            revision={snap.revision}
            busy={cmdBusy !== null}
            lang={lang}
            onCommand={sendCommand}
            onRefresh={() => snapPoll.refresh()}
          />
        </TabsContent>

        {/* -------- Launch Center (single control point) -------- */}
        <TabsContent value="launch" className="mt-4">
          <LaunchCenter competitionId={compD.id} onOpenResults={() => setTab("results")} />
        </TabsContent>

        {/* -------- schools / roster -------- */}
        <TabsContent value="schools" className="mt-4">
          <Roster
            comp={compD}
            lang={lang}
            busy={cmdBusy}
            onEligible={(schoolId, eligible) =>
              apiPatchSchool(compD.id, schoolId, eligible).then(() => snapPoll.refresh())
            }
            onRefresh={() => snapPoll.refresh()}
            onEditSchool={(sc) => { setEditSchool({ id: sc.id, code: sc.code, name: sc.name, nameNp: sc.nameNp ?? "", location: sc.location ?? "" }); setEditErr(null) }}
            onDeleteSchool={(schoolId) => {
              if (window.confirm(lang === "ne" ? "यो विद्यालय हटाउने? यो कार्यक्रम सुरु हुनु अघि मात्र सम्भव छ।" : "Remove this school? Only possible before the event starts.")) {
                fetch(`/api/competitions/${compD.id}/schools`, {
                  method: "DELETE",
                  credentials: "same-origin",
                  headers: { "content-type": "application/json" },
                  body: JSON.stringify({ schoolId }),
                })
                  .then((r) => r.json())
                  .then((j) => {
                    if (j.ok) { toast({ description: lang === "ne" ? "विद्यालय हटाइयो" : "School removed" }); snapPoll.refresh() }
                    else toast({ variant: "destructive", description: j?.error?.message ?? t(lang, "error") })
                  })
                  .catch(() => toast({ variant: "destructive", description: t(lang, "error") }))
              }
            }}
          />
        </TabsContent>

        {/* -------- Rules: BOTH rulebooks, front and center -------- */}
        <TabsContent value="rules" className="mt-4">
          <div className="grid gap-4 xl:grid-cols-2">
            <RulesEditor competitionId={compD.id} />
            <QuickRulesEditor competitionId={compD.id} />
          </div>
        </TabsContent>

        {/* -------- question bank: Questions | Rounds | Packs -------- */}
        <TabsContent value="bank" className="mt-4">
          <QuestionBank
            competitionId={compD.id}
            normalModuleId={compD.modules.find((m) => m.type === "NORMAL")?.id ?? ""}
            quickModuleId={compD.modules.find((m) => m.type === "QUICK")?.id ?? ""}
          />
        </TabsContent>

        {/* -------- Console: exactly ONE live round style at a time -------- */}
        {eventStarted && (
          <TabsContent value="console" className="mt-4">
            {lifecycle === "finished" ? (
              <div className="rounded-[18px] border border-gold/40 bg-gold/10 px-6 py-8 text-center">
                <Trophy size={28} className="mx-auto text-[#9b741d]" aria-hidden />
                <h3 className="font-editorial mt-3 text-xl font-semibold text-ink">{lang === "ne" ? "राउन्ड सम्पन्न" : "Rounds complete"}</h3>
                <p className="mx-auto mt-2 max-w-lg text-sm text-secondary-slate">
                  {lang === "ne" ? "नतिजा तयार छ। Results ट्याबमा जाँचेर सहभागी र सार्वजनिक स्क्रिनमा प्रकाशित गर्नुहोस्।" : "Results are ready. Review them in the Results tab, then release them to participant and public screens."}
                </p>
                <Button className="mt-4 rounded-[10px]" onClick={() => setTab("results")}>
                  {lang === "ne" ? "नतिजा जाँचेर प्रकाशित गर्नुहोस्" : "Review & release results"}
                </Button>
              </div>
            ) : lifecycle === "finalized" || lifecycle === "released" ? (
              <div className="rounded-[18px] border border-leaf/30 bg-soft-green/50 px-6 py-8 text-center">
                <Trophy size={28} className="mx-auto text-leaf" aria-hidden />
                <h3 className="font-editorial mt-3 text-xl font-semibold text-ink">{lifecycle === "released" ? (lang === "ne" ? "नतिजा प्रकाशित भयो" : "Results are released") : (lang === "ne" ? "नतिजा तयार छ" : "Results are ready")}</h3>
                <p className="mx-auto mt-2 max-w-lg text-sm text-secondary-slate">
                  {lifecycle === "released" ? (lang === "ne" ? "सहभागीहरूले आफ्नो स्थान र सार्वजनिक स्क्रिनले पूर्ण नतिजा देख्न सक्छन्।" : "Participants can see their rank, and the public display can show the full standings.") : (lang === "ne" ? "सहभागी र सार्वजनिक स्क्रिनमा देखाउन Results ट्याबमा नतिजा प्रकाशित गर्नुहोस्।" : "Release results in the Results tab to show rankings on participant and public screens.")}
                </p>
                <Button variant="outline" className="mt-4 rounded-[10px]" onClick={() => setTab("results")}>
                  {lifecycle === "released" ? (lang === "ne" ? "नतिजा हेर्नुहोस्" : "View results") : (lang === "ne" ? "नतिजा जाँचेर प्रकाशित गर्नुहोस्" : "Review & release results")}
                </Button>
              </div>
            ) : (
            <>
            {/* mode bar: what is in play + the deliberate switch action */}
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-border bg-card px-4 py-3 qs-card-shadow">
              <div className="flex items-center gap-2.5 text-sm">
                {activeModule?.type === "QUICK" ? (
                  <><Zap size={16} className={quickRunState === "active" ? "text-crimson" : "text-[#b98a2f]"} aria-hidden />
                    <span className="font-bold text-ink">
                      {quickRunState === "active"
                        ? (lang === "ne" ? "चालु: र्‍यापिड फायर" : "In play: Rapid Fire")
                        : (lang === "ne" ? "र्‍यापिड फायर तयार — तल Start थिच्नुहोस्" : "Rapid Fire armed — press Start below")}
                    </span></>
                ) : activeModule?.type === "NORMAL" ? (
                  <><Timer size={16} className="text-leaf" aria-hidden />
                    <span className="font-bold text-ink">{lang === "ne" ? "चालु: सामान्य राउन्ड" : "In play: Normal round"}</span></>
                ) : (
                  <><Gamepad2 size={16} className="text-secondary-slate" aria-hidden />
                    <span className="font-bold text-ink">{lang === "ne" ? "कुनै राउन्ड चालु छैन" : "No round in play"}</span></>
                )}
              </div>
              {lifecycle === "running" && (
                <Button
                  variant="ghost" size="sm" className="rounded-[10px] text-secondary-slate"
                  disabled={cmdBusy !== null}
                  onClick={() => startRound(activeModule?.type === "QUICK" ? "NORMAL" : "QUICK")}
                  title={
                    lang === "ne"
                      ? "अर्को शैली सुरु गर्न अघिल्लो राउन्डको प्रश्न पहिले टुङ्गाउनुपर्छ।"
                      : "The current round's open question must be closed first — the server enforces this."
                  }
                >
                  {activeModule?.type === "QUICK"
                    ? (lang === "ne" ? "सामान्य राउन्ड सुरु गर्ने" : "Start Normal round")
                    : activeModule?.type === "NORMAL"
                      ? (lang === "ne" ? "र्‍यापिड सुरु गर्ने" : "Switch to Rapid")
                      : (lang === "ne" ? "राउन्ड छान्नुहोस्" : "Choose a round")}
                </Button>
              )}
            </div>

            {activeModule?.type === "QUICK" ? (
              <QuickCockpit competitionId={compD.id} />
            ) : activeModule?.type === "NORMAL" ? (
              <NormalCockpit competitionId={compD.id} schools={compD.schools} />
            ) : (
              <ConsoleChooser lang={lang} onStart={startRound} lifecycle={lifecycle} />
            )}
            </>
            )}
          </TabsContent>
        )}

        {/* -------- results (only after the event has run) -------- */}
        {eventStarted && (
          <TabsContent value="results" className="mt-4">
            <ResultsPanel competitionId={compD.id} lifecycle={lifecycle} />
          </TabsContent>
        )}
      </Tabs>

      {/* health & status dialog */}
      <HealthStatusDialog
        open={healthOpen}
        onOpenChange={setHealthOpen}
        competitionId={compD.id}
        lang={lang}
      />

      {/* school edit dialog */}
      <Dialog open={!!editSchool} onOpenChange={(v) => !v && setEditSchool(null)}>
        <DialogContent className="rounded-[18px] sm:max-w-[420px]">
          <DialogHeader>
            <DialogTitle className="font-editorial">{lang === "ne" ? "विद्यालय सम्पादन" : "Edit school"}</DialogTitle>
            <DialogDescription>
              {lang === "ne"
                ? "कोड यन्त्र जडान हुनु अघि मात्र परिवर्तन गर्न सकिन्छ।"
                : "Codes can only change before devices join."}
            </DialogDescription>
          </DialogHeader>
          {editSchool && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="se-code">{t(lang, "schoolCode")}</Label>
                  <Input
                    id="se-code" value={editSchool.code}
                    onChange={(e) => setEditSchool({ ...editSchool, code: e.target.value.toUpperCase() })}
                    className="font-mono rounded-[10px]"
                    maxLength={12}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="se-loc">{t(lang, "location")}</Label>
                  <Input
                    id="se-loc" value={editSchool.location}
                    onChange={(e) => setEditSchool({ ...editSchool, location: e.target.value })}
                    className="rounded-[10px]"
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="se-name">{t(lang, "schoolName")}</Label>
                <Input
                  id="se-name" value={editSchool.name}
                  onChange={(e) => setEditSchool({ ...editSchool, name: e.target.value })}
                  className="rounded-[10px]"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="se-np">{lang === "ne" ? "नाम (नेपाली) — वैकल्पिक" : "Name (Nepali) — optional"}</Label>
                <Input
                  id="se-np" value={editSchool.nameNp}
                  onChange={(e) => setEditSchool({ ...editSchool, nameNp: e.target.value })}
                  className="font-np rounded-[10px]"
                />
              </div>
              {editErr && <p className="text-sm text-destructive">{editErr}</p>}
              <div className="flex justify-end gap-2">
                <Button variant="outline" className="rounded-[10px]" onClick={() => setEditSchool(null)}>
                  {lang === "ne" ? "रद्द" : "Cancel"}
                </Button>
                <Button
                  className="rounded-[10px]"
                  onClick={async () => {
                    if (!editSchool) return
                    try {
                      const r = await fetch(`/api/competitions/${compD.id}/schools`, {
                        method: "PUT",
                        credentials: "same-origin",
                        headers: { "content-type": "application/json" },
                        body: JSON.stringify({
                          schoolId: editSchool.id,
                          code: editSchool.code,
                          name: editSchool.name,
                          nameNp: editSchool.nameNp || undefined,
                          location: editSchool.location || undefined,
                        }),
                      }).then((r2) => r2.json())
                      if (r.ok) {
                        setEditSchool(null)
                        toast({ description: t(lang, "saved") })
                        snapPoll.refresh()
                      } else {
                        setEditErr(r?.error?.message ?? t(lang, "error"))
                      }
                    } catch {
                      setEditErr(t(lang, "error"))
                    }
                  }}
                >
                  {t(lang, "saved") === "Saved" ? "Save" : "सुरक्षित गर्नुहोस्"}
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </Shell>
  )
}

// ---------------------------------------------------------------- console chooser

/** Shown in the Console tab when the event runs but no round is in play:
 *  the host deliberately picks WHICH quiz style this round runs. Starting
 *  one style parks the other (mode isolation is enforced server-side). */
function ConsoleChooser({
  lang, onStart, lifecycle,
}: {
  lang: "en" | "ne"
  onStart: (moduleType: "NORMAL" | "QUICK") => void
  lifecycle: string
}) {
  const [busy, setBusy] = useState<"NORMAL" | "QUICK" | null>(null)
  if (lifecycle !== "running") {
    return (
      <div className="rounded-[18px] border border-dashed border-border bg-ivory px-6 py-10 text-center">
        <Gamepad2 size={26} className="mx-auto text-secondary-slate" aria-hidden />
        <p className="mt-3 text-sm font-semibold text-ink">
          {lang === "ne" ? "कार्यक्रम चालु भएपछि राउन्ड छान्न सकिन्छ।" : "Rounds can be chosen once the event is running."}
        </p>
        <p className="mt-1 text-xs text-secondary-slate">
          {lang === "ne" ? "Launch ट्याबमा सुरु गर्नुहोस्।" : "Start it from the Launch tab."}
        </p>
      </div>
    )
  }
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <button
        type="button"
        disabled={busy !== null}
        onClick={() => { setBusy("NORMAL"); onStart("NORMAL") }}
        className="group rounded-[18px] border border-border bg-card p-6 text-left qs-card-shadow qs-transition hover:border-leaf/50 hover:bg-soft-green/30 disabled:opacity-60"
      >
        <span className="flex h-11 w-11 items-center justify-center rounded-full border border-leaf/40 bg-soft-green/60 text-leaf">
          <Timer size={20} aria-hidden />
        </span>
        <h3 className="font-editorial mt-3 text-lg font-semibold text-ink">
          {lang === "ne" ? "सामान्य क्विज" : "Normal Quiz"}
        </h3>
        <p className="mt-1.5 text-sm leading-6 text-secondary-slate">
          {lang === "ne"
            ? "राउन्ड-आधारित: विद्यालयहरूको पालो, टाइमर, उत्तर प्रकटीकरण — कन्सोलमा राउन्डका प्रश्न संख्या देखिन्छ।"
            : "Round-based: school turns, timers, answer reveals — asked/total counts shown at the top of the console."}
        </p>
        <span className="mt-3 inline-block text-xs font-bold uppercase tracking-wide text-leaf group-hover:underline">
          {busy === "NORMAL" ? (lang === "ne" ? "सुरु हुँदै…" : "Starting…") : (lang === "ne" ? "यो राउन्ड सुरु गर्ने →" : "Start this round →")}
        </span>
      </button>
      <button
        type="button"
        disabled={busy !== null}
        onClick={() => { setBusy("QUICK"); onStart("QUICK") }}
        className="group rounded-[18px] border border-border bg-card p-6 text-left qs-card-shadow qs-transition hover:border-crimson/50 hover:bg-crimson/5 disabled:opacity-60"
      >
        <span className="flex h-11 w-11 items-center justify-center rounded-full border border-crimson/40 bg-crimson/10 text-crimson">
          <Zap size={20} aria-hidden />
        </span>
        <h3 className="font-editorial mt-3 text-lg font-semibold text-ink">
          {lang === "ne" ? "र्‍यापिड फायर" : "Rapid Fire"}
        </h3>
        <p className="mt-1.5 text-sm leading-6 text-secondary-slate">
          {lang === "ne"
            ? "सबै विद्यालय एकैपटकि: साझा घडी, प्रति-विद्यालय प्रश्न क्रम। सकिएपछि नतिजा स्वतः कुलमा जोडिन्छ।"
            : "Everyone at once: shared clock, per-school question order. Totals are saved automatically when it ends."}
        </p>
        <span className="mt-3 inline-block text-xs font-bold uppercase tracking-wide text-crimson group-hover:underline">
          {busy === "QUICK" ? (lang === "ne" ? "तयार हुँदै…" : "Arming…") : (lang === "ne" ? "यो राउन्ड सुरु गर्ने →" : "Start this round →")}
        </span>
      </button>
    </div>
  )
}

// ---------------------------------------------------------------- setup panel

function SetupPanel({
  competitionId, lifecycle, approvals, canConfirm, revision, busy, lang, onCommand, onRefresh,
}: {
  competitionId: string
  lifecycle: string
  approvals: { normalEngine?: boolean; quickEngine?: boolean; rules?: boolean; schoolsRegistered?: boolean }
  // host OR admin — the server's setApprovals gate already accepts both
  // (2026-12-02); the switches were admin-only visuals before BUG-13
  canConfirm: boolean
  revision: number
  busy: boolean
  lang: "en" | "ne"
  onCommand: (payload: Record<string, unknown>, key: string, expectedRevision?: number) => Promise<boolean>
  onRefresh: () => void
}) {
  const [prepBusy, setPrepBusy] = useState(false)

  const launchPoll = usePolling(
    useCallback(
      () => apiGet<{
        checklist: {
          items: LaunchChecklistItem[]
          hardGatesPassed: boolean
          readiness: { total: number; ready: number; allReady: boolean }
          minQuestions: { normal: number; quick: number }
        }
        registration: { total: number; registered: number; allRegistered: boolean }
        schools: { id: string; code: string; name: string; eligible: boolean; ready: boolean }[]
      }>(`/api/competitions/${competitionId}/launch`),
      [competitionId]
    ),
    { intervalMs: 2000 }
  )
  const checklist = launchPoll.data?.checklist
  const notReady = (launchPoll.data?.schools ?? []).filter((s) => s.eligible && !s.ready)

  async function lifecycleOp(opName: "prepareEvent" | "openLobby") {
    setPrepBusy(true)
    try {
      await apiPost(`/api/competitions/${competitionId}/launch`, { op: opName })
      toast({ description: opName === "prepareEvent"
        ? (lang === "ne" ? "कार्यक्रम तयार भयो — अब लबी खोल्न सकिन्छ।" : "Event prepared — the lobby can open now.")
        : (lang === "ne" ? "लबी खुल्यो — विद्यालयहरू सामेल हुन सक्छन्।" : "Lobby open — schools can join.") })
      launchPoll.refresh()
      onRefresh()
    } catch (e) {
      toast({ variant: "destructive", description: e instanceof ApiCallError ? e.message : t(lang, "error") })
      launchPoll.refresh()
    } finally {
      setPrepBusy(false)
    }
  }

  function setApproval(key: "normalEngine" | "quickEngine" | "rules" | "schoolsRegistered", value: boolean) {
    const reg = launchPoll.data?.registration
    if (key === "schoolsRegistered" && value && reg && reg.total > 0 && !reg.allRegistered) {
      const absent = reg.total - reg.registered
      const go = window.confirm(
        lang === "ne"
          ? `${absent} विद्यालयले अझै कोड चलाएका छैनन्। "सबै अपेक्षित विद्यालय उपस्थित छन्" भनी दर्ता बन्द गर्ने? (यो कार्य अडिटमा राखिन्छ।)`
          : `${absent} school${absent === 1 ? "" : "s"} still haven't redeemed a code. Force-close registration as "all expected schools are in"? (This is recorded in the audit log.)`
      )
      if (!go) return
      void onCommand(
        { command: "competition.setApprovals", approvals: { schoolsRegistered: true }, force: true },
        `appr-${key}`,
        revision
      ).then(() => launchPoll.refresh())
      return
    }
    void onCommand(
      { command: "competition.setApprovals", approvals: { [key]: value } },
      `appr-${key}`,
      revision
    ).then(() => launchPoll.refresh())
  }

  const approvalRows: { key: "normalEngine" | "quickEngine" | "rules" | "schoolsRegistered"; label: string; labelNe: string; on: boolean; count?: string }[] = [
    { key: "normalEngine", label: "Normal engine", labelNe: "सामान्य इन्जिन", on: approvals.normalEngine === true },
    { key: "quickEngine", label: "Rapid engine", labelNe: "छिटो इन्जिन", on: approvals.quickEngine === true },
    { key: "rules", label: "Rulebook", labelNe: "नियमावली", on: approvals.rules === true },
    {
      key: "schoolsRegistered",
      label: "Schools registered",
      labelNe: "विद्यालय दर्ता",
      on: approvals.schoolsRegistered === true,
      count: launchPoll.data?.registration
        ? `${launchPoll.data.registration.registered}/${launchPoll.data.registration.total}`
        : undefined,
    },
  ]

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {/* checklist card */}
      <div className="rounded-[18px] border border-border bg-card p-5 qs-card-shadow">
        <h3 className="flex items-center gap-2 text-sm font-bold text-ink">
          <ListChecks size={15} className="text-leaf" aria-hidden />
          {lang === "ne" ? "कार्यक्रम तयारी सूची" : "Prepare event checklist"}
        </h3>
        <p className="mt-1 text-[11px] leading-4 text-secondary-slate">
          {lang === "ne"
            ? "कोडबाट विद्यालय सामेल हुन्छन्; बैंक, नियम र स्वीकृति पूरा भएमात्र लन्च खुल्छ।"
            : "Schools join through access codes; the launch unlocks only when banks, rules and approvals pass."}
        </p>

        <ul className="mt-4 space-y-3">
          {(checklist?.items ?? []).map((item) => (
            <li key={item.key} className="flex items-start gap-2.5">
              {item.ok
                ? <CheckCircle2 size={17} className="mt-0.5 shrink-0 text-leaf" aria-hidden />
                : <CircleAlert size={17} className="mt-0.5 shrink-0 text-[#b98a2f]" aria-hidden />}
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`text-sm ${item.ok ? "font-semibold text-ink" : "font-semibold text-secondary-slate"}`}>
                    {item.detail}
                  </span>
                  {item.count && (
                    <span className="qs-clock rounded-full border border-border bg-ivory px-2 py-0.5 text-[11px] font-bold text-ink">
                      {item.count}
                    </span>
                  )}
                </div>
                {!item.ok && item.hint && (
                  <p className="mt-0.5 text-[11px] leading-4 text-secondary-slate">{item.hint}</p>
                )}
              </div>
            </li>
          ))}
          {!checklist && (
            <li className="py-6 text-center text-xs text-secondary-slate">{t(lang, "loading")}</li>
          )}
        </ul>

        {checklist && (
          <div className={`mt-4 rounded-[12px] border px-3.5 py-2.5 text-xs ${
            checklist.readiness.allReady
              ? "border-leaf/30 bg-soft-green/60 text-leaf"
              : "border-gold/50 bg-gold/10 text-[#8a6a1f]"
          }`}>
            <p className="font-bold">
              {lang === "ne" ? "तयार विद्यालय:" : "Schools ready:"}
              <span className="qs-clock ml-1.5 text-sm">
                {checklist.readiness.ready} / {checklist.readiness.total}
              </span>
            </p>
            {notReady.length > 0 && (
              <p className="mt-0.5 font-normal">
                {lang === "ne" ? "तयार नभएका:" : "Not ready:"} {notReady.map((s) => s.code).join(" · ")}
                {/* BUG-12 companion: auto-ready on join makes this rarer —
                    explain what "ready" means so the host is never confused */}
                {lang === "ne"
                  ? " (कोड सफल भएर जोडिएका डेस्क आफैँ तयार भएका हुन्छन् — लबीमा 'तयार छैनौं' थिचे मात्र झर्छ।)"
                  : " (desks that joined with a valid code are ready automatically — a desk only drops out by pressing Not ready in its lobby.)"}
              </p>
            )}
          </div>
        )}

        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-border pt-4">
          {lifecycle === "draft" && (
            <>
              <Button
                className="rounded-[10px]"
                disabled={prepBusy || !checklist?.hardGatesPassed}
                title={!checklist?.hardGatesPassed
                  ? (lang === "ne"
                      ? "हरेक इन्जिन-स्वीकृति र तयारी वस्तु पूरा हुँदा मात्र खुल्छ।"
                      : "Unlocks only when every engine-approval checklist item is complete.")
                  : undefined}
                onClick={() => lifecycleOp("prepareEvent")}
              >
                <ListChecks aria-hidden /> {t(lang, "prepare")}
              </Button>
              <p className="text-[11px] text-secondary-slate">
                {checklist?.hardGatesPassed
                  ? (lang === "ne" ? "सूची पूरा — तयारी गर्न सकिन्छ।" : "Checklist complete — ready to prepare.")
                  : (lang === "ne"
                      ? "बैंक + नियम + स्वीकृति गेट पूरा भएपछि मात्र तयारी हुन्छ — माथिको सूची हेर्नुहोस्।"
                      : "Every checklist item must be complete before Prepare unlocks — see the list above.")}
              </p>
            </>
          )}
          {lifecycle === "prepared" && (
            <Button className="rounded-[10px]" disabled={prepBusy} onClick={() => lifecycleOp("openLobby")}>
              {lang === "ne" ? "लबी खोल्नुहोस्" : "Open lobby"}
            </Button>
          )}
          {["lobby", "running", "paused"].includes(lifecycle) && (
            <p className="text-[11px] text-secondary-slate">
              {lang === "ne"
                ? "आगामी चरणहरू Launch ट्याबबाट — एउटै नियन्त्रण बिन्दु।"
                : "Further steps live in the Launch tab — the single control point."}
            </p>
          )}
          {["finished", "finalized", "released", "aborted", "archived"].includes(lifecycle) && (
            <p className="text-[11px] text-secondary-slate">
              {lang === "ne" ? "कार्यक्रम समाप्त भइसकेको छ।" : "This event has already run."}
            </p>
          )}
        </div>
      </div>

      {/* engine approvals card — single-admin switches */}
      <div className="rounded-[18px] border border-border bg-card p-5 qs-card-shadow">
        <h3 className="flex items-center gap-2 text-sm font-bold text-ink">
          {lang === "ne" ? "इन्जिन स्वीकृति (होस्ट/एडमिन)" : "Engine approvals (host / admin)"}
        </h3>
        <p className="mt-1 text-[11px] leading-4 text-secondary-slate">
          {lang === "ne"
            ? "आधिकारिक सुरुता दुवै इन्जिन र नियमावली स्वीकृत हुनुपर्छ — होस्ट वा एडमिनले पुष्टि गर्न सक्छ।"
            : "Official start needs both engines and the rulebook approved — the host or admin confirms each switch."}
        </p>
        <div className="mt-4 space-y-2.5">
          {approvalRows.map((row) => (
            <label
              key={row.key}
              className={`flex items-center justify-between gap-3 rounded-[12px] border px-3.5 py-3 ${
                row.on ? "border-leaf/30 bg-soft-green/50" : "border-border bg-ivory"
              }`}
            >
              <span className="flex items-center gap-2 text-sm font-semibold text-ink">
                {row.on
                  ? <CheckCircle2 size={15} className="text-leaf" aria-hidden />
                  : <CircleAlert size={15} className="text-[#b98a2f]" aria-hidden />}
                {lang === "ne" ? row.labelNe : row.label}
                {row.count && (
                  <span className="qs-clock rounded-full border border-border bg-ivory px-2 py-0.5 text-[11px] font-bold text-ink">
                    {row.count}
                  </span>
                )}
              </span>
              {canConfirm ? (
                <Switch
                  checked={row.on}
                  disabled={busy}
                  onCheckedChange={(v) => setApproval(row.key, v)}
                  aria-label={lang === "ne" ? row.labelNe : row.label}
                />
              ) : (
                <Badge
                  variant="outline"
                  className={`rounded-full ${
                    row.on ? "border-leaf/30 bg-soft-green text-leaf" : "border-gold/40 bg-gold/10 text-[#8a6a1f]"
                  }`}
                >
                  {row.on ? (lang === "ne" ? "स्वीकृत" : "granted") : (lang === "ne" ? "बाँकी" : "pending")}
                </Badge>
              )}
            </label>
          ))}
        </div>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------- shell

function Shell({ children, connected, me, eventRunning = false }: {
  children: React.ReactNode
  connected: boolean
  me: { username: string }
  /** the event lock-in: sign-out is disabled while the event runs (Q7) */
  eventRunning?: boolean
}) {
  return (
    <div className="flex min-h-screen flex-col bg-paper">
      <AppHeader connected={connected}>
        <Brand />
        {me.username ? <span className="hidden text-xs font-semibold text-secondary-slate sm:inline">{me.username}</span> : null}
        <nav className="ml-auto flex items-center gap-3">
          <ConnectionPill connected={connected} />
          <LanguageToggle />
          <SignOutButton eventRunning={eventRunning} />
        </nav>
      </AppHeader>
      <main className="mx-auto w-full max-w-[1280px] flex-1 px-4 py-8 sm:px-6">{children}</main>
      <AppFooter />
    </div>
  )
}

// ---------------------------------------------------------------- roster

async function apiPatchSchool(competitionId: string, schoolId: string, eligible: boolean) {
  await fetch(`/api/competitions/${competitionId}/schools`, {
    method: "PATCH",
    credentials: "same-origin",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ schoolId, eligible }),
  })
}

function Roster({
  comp, lang, busy, onEligible, onRefresh, onEditSchool, onDeleteSchool,
}: {
  comp: CompetitionDetail
  lang: "en" | "ne"
  busy: string | null
  onEligible: (schoolId: string, eligible: boolean) => void
  onRefresh: () => void
  onEditSchool: (school: CompetitionDetail["schools"][number]) => void
  onDeleteSchool: (schoolId: string) => void
}) {
  // mnemonic badges next to the roster code (demo-faithful identity)
  const schoolBadges = useMemo(() => assignSchoolBadges(comp.schools), [comp.schools])
  return (
    <div className="rounded-[18px] border border-border bg-card p-5 qs-card-shadow">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-sm font-bold text-ink">
          {t(lang, "schools")} — {comp.schools.length}
          <span className="ml-2 font-normal text-xs text-secondary-slate">
            {lang === "ne" ? "कोड जोडानबाट स्वतः दर्ता" : "joined automatically via access codes"}
          </span>
        </h3>
        <Button variant="outline" size="sm" className="rounded-[10px]" onClick={onRefresh}>
          <RefreshCcw aria-hidden /> {lang === "ne" ? "ताजा" : "Refresh"}
        </Button>
      </div>

      {comp.schools.length === 0 ? (
        <p className="mt-4 rounded-[12px] border border-dashed border-border bg-ivory px-4 py-6 text-center text-xs leading-5 text-secondary-slate">
          {lang === "ne"
            ? "अझ कुनै विद्यालय सामेल भएको छैन — Launch ट्याबमा पहुँच कोड बनाएर /join पठाउनुहोस्।"
            : "No schools yet — generate access codes in the Launch tab and send them to /join."}
        </p>
      ) : (
        <ScrollArea className="mt-4 max-h-[520px] qs-scroll">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-secondary-slate">
                <th className="py-2 pr-2 font-semibold">{t(lang, "schoolCode")}</th>
                <th className="py-2 pr-2 font-semibold">{t(lang, "schoolName")}</th>
                <th className="py-2 pr-2 font-semibold">{t(lang, "ready")}</th>
                <th className="py-2 pr-2 font-semibold">{lang === "ne" ? "उपस्थिति" : "Online"}</th>
                <th className="py-2 pr-2 font-semibold">{t(lang, "eligible")}</th>
                <th className="py-2 font-semibold">{lang === "ne" ? "कार्य" : "Actions"}</th>
              </tr>
            </thead>
            <tbody>
              {comp.schools.map((s) => (
                <tr key={s.id} className="border-b border-border/60 align-middle">
                  <td className="py-2.5 pr-2 font-mono text-xs">
                    {schoolBadges.get(s.id) ?? s.code}
                    <span className="block text-[10px] text-secondary-slate/60">{s.code}</span>
                  </td>
                  <td className="py-2.5 pr-2">
                    <span className="qs-wrap-anywhere">{lang === "ne" && s.nameNp ? s.nameNp : s.name}</span>
                    {lang !== "ne" && s.nameNp && (
                      <span className="font-np block text-[11px] text-secondary-slate">{s.nameNp}</span>
                    )}
                  </td>
                  <td className="py-2.5 pr-2">
                    {s.ready ? (
                      <span className="inline-flex items-center gap-1 rounded-full border border-leaf/30 bg-soft-green px-2 py-0.5 text-[11px] font-bold text-leaf">
                        <CheckCircle2 size={12} aria-hidden /> {t(lang, "ready")}
                      </span>
                    ) : (
                      <span className="inline-flex items-center rounded-full border border-border bg-muted-sand px-2 py-0.5 text-[11px] font-semibold text-secondary-slate">
                        {lang === "ne" ? "तयार छैन" : "Not ready"}
                      </span>
                    )}
                  </td>
                  <td className="py-2.5 pr-2">
                    <span className={`inline-flex items-center gap-1.5 text-xs font-semibold ${s.online ? "text-leaf" : "text-secondary-slate/70"}`}>
                      <span className={`inline-block h-2 w-2 rounded-full ${s.online ? "bg-leaf" : "bg-secondary-slate/40"}`} aria-hidden />
                      {s.online ? t(lang, "online") : t(lang, "offline")}
                    </span>
                  </td>
                  <td className="py-2.5 pr-2">
                    <Switch checked={s.eligible} onCheckedChange={(v) => onEligible(s.id, v)} aria-label={`${t(lang, "eligible")} ${s.code}`} />
                  </td>
                  <td className="py-2.5">
                    <div className="flex gap-1.5">
                      <Button
                        size="sm" variant="outline" className="h-8 rounded-[10px] px-2"
                        onClick={() => onEditSchool(s)}
                        aria-label={lang === "ne" ? "विद्यालय सम्पादन" : "Edit school"}
                      >
                        <Pencil size={14} aria-hidden />
                      </Button>
                      <Button
                        size="sm" variant="outline" className="h-8 rounded-[10px] border-destructive/40 px-2 text-destructive hover:bg-destructive/10"
                        onClick={() => onDeleteSchool(s.id)}
                        aria-label={lang === "ne" ? "विद्यालय मेट्ने" : "Delete school"}
                      >
                        <Trash2 size={14} aria-hidden />
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollArea>
      )}
    </div>
  )
}

// ---------------------------------------------------------------- health dialog

interface LaunchHealth {
  competition: { id: string; code: string; lifecycle: string }
  health: {
    serviceUp: boolean; observedAt: string; dbQueryOk: boolean; transport: string
    schoolsTotal: number; connected: number; ready: number; acknowledged: number
  }
  recentAudit: { action: string; ok: boolean; createdAt: string; detail: string }[]
}

/** Health & status — the glanceable system panel the header button opens. */
function HealthStatusDialog({
  open, onOpenChange, competitionId, lang,
}: {
  open: boolean
  onOpenChange: (v: boolean) => void
  competitionId: string
  lang: "en" | "ne"
}) {
  const poll = usePolling(
    useCallback(
      () => (open ? apiGet<LaunchHealth>(`/api/competitions/${competitionId}/launch`) : Promise.resolve(null)),
      [open, competitionId]
    ),
    { intervalMs: 2500, paused: !open }
  )
  const h = poll.data?.health

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="rounded-[18px] sm:max-w-[560px]">
        <DialogHeader>
          <DialogTitle className="font-editorial">
            {lang === "ne" ? "स्वास्थ्य र अवस्था" : "Health & status"}
          </DialogTitle>
          <DialogDescription>
            {lang === "ne"
              ? "सेवा, डेटाबेस, जडान र हालका क्रियाहरू एकै ठाउँमा।"
              : "Service, database, connections and the latest actions in one place."}
          </DialogDescription>
        </DialogHeader>
        {!h ? (
          <p className="py-6 text-center text-xs text-secondary-slate">{t(lang, "loading")}</p>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {[
                { label: lang === "ne" ? "सेवा" : "Service", value: h.serviceUp ? "UP" : "DOWN", ok: h.serviceUp },
                { label: lang === "ne" ? "डेटाबेस" : "Database", value: h.dbQueryOk ? "OK" : "FAIL", ok: h.dbQueryOk },
                {
                  label: lang === "ne" ? "जडान" : "Connected",
                  value: `${h.connected}/${h.schoolsTotal}`,
                  ok: h.connected > 0,
                },
                {
                  label: lang === "ne" ? "तयार" : "Ready",
                  value: `${h.ready}/${h.schoolsTotal}`,
                  ok: h.ready > 0,
                },
              ].map((x) => (
                <div key={x.label} className="rounded-[12px] border border-border bg-ivory px-3 py-2.5 text-center">
                  <p className="text-[10px] font-bold uppercase tracking-wide text-secondary-slate">{x.label}</p>
                  <p className={`qs-clock mt-0.5 text-lg font-bold ${x.ok ? "text-leaf" : "text-destructive"}`}>
                    {x.value}
                  </p>
                </div>
              ))}
            </div>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wide text-secondary-slate">
                {lang === "ne" ? "हालका क्रियाहरू" : "Recent actions"}
              </p>
              <ul className="qs-scroll mt-1.5 max-h-40 space-y-1 overflow-y-auto text-[11px] text-secondary-slate">
                {(poll.data?.recentAudit ?? []).map((a, i) => (
                  <li key={i} className="flex items-center justify-between gap-2">
                    <span className={a.ok ? "" : "text-destructive"}>{a.action}</span>
                    <span className="qs-clock font-mono text-[10px] opacity-70">
                      {new Date(a.createdAt).toLocaleTimeString()}
                    </span>
                  </li>
                ))}
                {(poll.data?.recentAudit ?? []).length === 0 && (
                  <li className="py-2 text-center">{lang === "ne" ? "अझ कुनै क्रिया छैन।" : "No actions yet."}</li>
                )}
              </ul>
            </div>
            <p className="text-[10px] text-secondary-slate">
              {lang === "ne" ? "अवलोकन:" : "Observed:"}{" "}
              <span className="qs-clock">{h.observedAt ? new Date(h.observedAt).toLocaleTimeString() : "—"}</span>
            </p>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
