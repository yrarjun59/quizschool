"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { apiGet, apiPost, ApiCallError } from "@/lib/client/api"
import { useLang, usePolling } from "@/lib/client/hooks"
import { t } from "@/lib/i18n"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"
import { Switch } from "@/components/ui/switch"
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog"
import { toast } from "@/hooks/use-toast"
import {
  DoorOpen, DoorClosed, Rocket, Pause, RotateCcw, Square,
  QrCode, Copy, Check, Activity, Users, Wifi, WifiOff, MonitorPlay, Loader2,
  KeyRound, ExternalLink, CircleAlert, ListChecks, Upload, Building2, Info,
  ChevronLeft, ChevronRight, TriangleAlert, CheckCircle2, Archive, Trophy,
} from "lucide-react"

// ---------------------------------------------------------------- types

export interface LaunchChecklistItem {
  key: string // schools | normalBank | quickBank | rounds | rules | approvals | codes
  ok: boolean
  count?: string
  detail: string
  hint: string
}

export interface LaunchState {
  competition: {
    id: string; code: string; name: string; mode: string; lifecycle: string; version: number
    startedAt: string | null; finishedAt: string | null
  }
  health: {
    serviceUp: boolean; observedAt: string; dbQueryOk: boolean; transport: string
    schoolsTotal: number; connected: number; ready: number; acknowledged: number
  }
  checklist: {
    items: LaunchChecklistItem[]
    hardGatesPassed: boolean
    readiness: { total: number; ready: number; allReady: boolean }
    minQuestions: { normal: number; quick: number }
  }
  schools: {
    id: string; code: string; name: string; eligible: boolean
    ready: boolean; online: boolean; ackedRevision: number; ackCurrent: boolean
    registered: boolean
    focusLostCount: number; focusLastType: string | null; focusRecent: boolean
  }[]
  modules: {
    normal: { id: string; state: string; order: number } | null
    quick: { id: string; state: string; order: number } | null
  }
  ruleset: { status: string }
  // 2026-12-02: the screen-warning freeze-lock — a RUNTIME toggle
  screenLock: boolean
  recentAudit: { action: string; ok: boolean; createdAt: string; detail: string }[]
  joiningUrl: string
}

// ---------------------------------------------------------------- elapsed chip

/** Offset-corrected event clock: anchors on startedAt/serverNow from the
 * launch snapshot, ticks locally every second, freezes at finishedAt. */
export function ElapsedChip({ startedAt, finishedAt, serverNow, lang }: {
  startedAt: string | null
  finishedAt: string | null
  serverNow: string | null
  lang: "en" | "ne"
}) {
  const [elapsedMs, setElapsedMs] = useState<number>(0)

  useEffect(() => {
    if (!startedAt) return
    const start = new Date(startedAt).getTime()
    const endMs = finishedAt ? new Date(finishedAt).getTime() : null
    // server↔local clock offset, re-anchored whenever a fresh snapshot lands
    const serverNowMs = serverNow ? new Date(serverNow).getTime() : null
    const offset = serverNowMs !== null ? Date.now() - serverNowMs : 0
    const tick = () => {
      const end = endMs !== null ? endMs : Date.now() - offset
      setElapsedMs(Math.max(0, end - start))
    }
    const first = setTimeout(tick, 0)
    const id = finishedAt ? undefined : setInterval(tick, 1000)
    return () => { clearTimeout(first); if (id) clearInterval(id) }
  }, [startedAt, finishedAt, serverNow])

  if (!startedAt) return null

  const running = !finishedAt
  const elapsed = elapsedMs
  const h = Math.floor(elapsed / 3_600_000)
  const m = Math.floor((elapsed % 3_600_000) / 60_000)
  const s = Math.floor((elapsed % 60_000) / 1000)
  const text = `+${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`

  return (
    <span
      className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-semibold ${
        running ? "border-leaf/40 bg-soft-green text-leaf" : "border-gold/40 bg-gold/10 text-[#8a6a1f]"
      }`}
      role="timer"
      aria-label={lang === "ne" ? "बितेको समय" : "Elapsed time"}
    >
      {running && <span className="relative flex h-2 w-2" aria-hidden>
        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-leaf opacity-60" />
        <span className="relative inline-flex h-2 w-2 rounded-full bg-leaf" />
      </span>}
      <span className="text-[10px] font-bold uppercase tracking-wide opacity-80">
        {lang === "ne" ? "घडी" : "Elapsed"}
      </span>
      <span className="qs-clock text-sm font-bold tracking-wider">{text}</span>
    </span>
  )
}

/** Locally generated QR — no external service. */
function QrCanvas({ text, size = 148 }: { text: string; size?: number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    let cancelled = false
    import("qrcode").then((QR) => {
      if (!cancelled && ref.current) {
        QR.toCanvas(ref.current, text, {
          width: size,
          margin: 1,
          color: { dark: "#142433", light: "#FFFCF4" },
        }).catch(() => {})
      }
    })
    return () => { cancelled = true }
  }, [text, size])
  return <canvas ref={ref} aria-label="Joining QR code" className="rounded-[10px] border border-border" />
}

// ---------------------------------------------------------------- component

export function LaunchCenter({ competitionId, onOpenResults }: { competitionId: string; onOpenResults: () => void }) {
  const { lang } = useLang()
  const [busy, setBusy] = useState<string | null>(null)
  const [joinBase, setJoinBase] = useState("")
  const [copied, setCopied] = useState(false)
  // start confirmation: the host confirms before the competition goes live
  const [startConfirmOpen, setStartConfirmOpen] = useState(false)
  // finish confirmation (Batch 16): a proper dialog replaces window.confirm;
  // after the event ends it shows the runtime summary — duration plus what
  // was played — before the host closes it
  const [finishOpen, setFinishOpen] = useState(false)
  const [finishSummary, setFinishSummary] = useState<{
    runtimeMs: number; normalQuestions: number; rapidQuestions: number; schools: number
  } | null>(null)
  // school status pagination — 10 per page
  const [schoolPage, setSchoolPage] = useState(0)
  // 2026-12-02: optimistic local echo of the screen-warning switch
  const [screenLockBusy, setScreenLockBusy] = useState(false)

  const poll = usePolling(
    useCallback(
      () => apiGet<LaunchState>(`/api/competitions/${competitionId}/launch`),
      [competitionId]
    ),
    { intervalMs: 2000 }
  )
  const data = poll.data

  useEffect(() => {
    if (!joinBase && data?.joiningUrl) setJoinBase(data.joiningUrl)
  }, [data?.joiningUrl, joinBase])

  const joinUrl = joinBase || data?.joiningUrl || ""

  async function op(name: string, opName: string, extra?: Record<string, unknown>) {
    setBusy(name)
    try {
      const r = await apiPost<{ data: Record<string, unknown> }>(
        `/api/competitions/${competitionId}/launch`,
        { op: opName, ...extra }
      )
      toast({
        description: `${name}: OK${
          r.data && typeof r.data.lifecycle === "string" ? ` → ${r.data.lifecycle}` : ""
        }`,
      })
      poll.refresh()
      return true
    } catch (e) {
      toast({
        variant: "destructive",
        description: e instanceof ApiCallError ? e.message : t(lang, "error"),
      })
      poll.refresh()
      return false
    } finally {
      setBusy(null)
    }
  }

  // 2026-12-02: the screen-warning switch — ON arms the freeze-lock, OFF
  // unsets it (no monitoring anywhere)
  async function setScreenLock(enabled: boolean) {
    setScreenLockBusy(true)
    try {
      await apiPost(`/api/competitions/${competitionId}/launch`, { op: "setScreenLock", enabled })
      toast({
        description: enabled
          ? (lang === "ne" ? "स्क्रिन चेतावनी खुल्यो — डेस्कले फोकस निगरानी गर्छन्।" : "Screen warning ON — desks now watch focus/blur.")
          : (lang === "ne" ? "स्क्रिन चेतावनी बन्द — कुनै निगरानी छैन।" : "Screen warning OFF — no monitoring anywhere."),
      })
      poll.refresh()
    } catch (e) {
      toast({ variant: "destructive", description: e instanceof ApiCallError ? e.message : t(lang, "error") })
      poll.refresh()
    } finally {
      setScreenLockBusy(false)
    }
  }

  // keep the school pagination page in range as the roster changes
  useEffect(() => {
    if (!data) return
    const pages = Math.max(1, Math.ceil(data.schools.length / 10))
    if (schoolPage > pages - 1) setSchoolPage(0)
  }, [data, schoolPage])

  if (!data) {
    return (
      <div className="flex items-center justify-center gap-2 py-10 text-secondary-slate">
        <Loader2 className="animate-spin" size={18} /> {t(lang, "loading")}
      </div>
    )
  }

  const lifecycle = data.competition.lifecycle
  const h = data.health
  const launchBlocked = !data.checklist.hardGatesPassed || !data.checklist.readiness.allReady
  const failedItems = data.checklist.items.filter((i) => !i.ok)
  const notReadyCodes = data.schools.filter((s) => s.eligible && !s.ready).map((s) => s.code)
  const noModuleActive = data.modules.normal?.state !== "active" && data.modules.quick?.state !== "active"
  // Prepare Event is DISABLED while the engine-approval checklist is
  // incomplete — the button explains what is missing instead of erroring.
  const prepareKeys = new Set(["normalBank", "quickBank", "rules", "approvals"])
  const prepareFailed = data.checklist.items.filter((i) => prepareKeys.has(i.key) && !i.ok)
  const prepareDisabled = lifecycle === "draft" && prepareFailed.length > 0
  // school status pagination slice
  const schoolPages = Math.max(1, Math.ceil(data.schools.length / 10))
  const pagedSchools = data.schools.slice(schoolPage * 10, schoolPage * 10 + 10)
  // SCREEN_WARNING (2026-12-02): the freeze-lock is a RUNTIME toggle on
  // this tab — OFF by default (the host desk tests with split screens).
  // With it down: no violation chips, no red row pulses, no focus counts,
  // and participant desks attach NO focus listeners at all.
  const screenLockOn = data.screenLock
  const violations = screenLockOn ? data.schools.filter((s) => s.focusRecent) : []

  return (
    <div className="space-y-4">
      {/* health strip */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: lang === "ne" ? "सेवा" : "Service", value: h.serviceUp ? "UP" : "DOWN", ok: h.serviceUp, icon: Activity },
          { label: lang === "ne" ? "जडान" : "Connected", value: `${h.connected}/${h.schoolsTotal}`, ok: h.connected > 0, icon: Wifi },
          { label: lang === "ne" ? "तयार" : "Ready", value: `${h.ready}/${h.schoolsTotal}`, ok: h.ready > 0, icon: Users },
          { label: lang === "ne" ? "पुष्टि" : "Acknowledged", value: `${h.acknowledged}/${h.schoolsTotal}`, ok: h.acknowledged > 0, icon: Check },
        ].map(({ label, value, ok, icon: Icon }) => (
          <div key={label} className="rounded-[14px] border border-border bg-card px-4 py-3 qs-card-shadow">
            <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-secondary-slate">
              <Icon size={12} aria-hidden /> {label}
            </p>
            <p className={`qs-clock mt-1 text-2xl font-bold ${ok ? "text-leaf" : "text-secondary-slate"}`}>{value}</p>
          </div>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
        {/* actions */}
        <div className="space-y-4">
          <div className="rounded-[18px] border border-border bg-card p-5 qs-card-shadow">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-sm font-bold text-ink">{lang === "ne" ? "सञ्चालक कार्य" : "Host actions"}</h3>
              <ElapsedChip
                startedAt={data.competition.startedAt}
                finishedAt={data.competition.finishedAt}
                serverNow={h.observedAt}
                lang={lang}
              />
            </div>
            <p className="mt-1 text-xs text-secondary-slate">
              {lang === "ne"
                ? "यही कार्डबाटै जीवनचक्र चल्छ: तयारी → लबी → सुरु → समाप्ति। राउन्ड कन्सोल ट्याबबाट सुरु हुन्छन्।"
                : "This card runs the lifecycle: prepare → lobby → launch → finish. Rounds are started from the Game Console tab."}
            </p>

            <div className="mt-4 flex flex-wrap gap-2">
              {lifecycle === "draft" && (
                <Button
                  className="rounded-[10px]"
                  disabled={busy !== null || prepareDisabled}
                  title={prepareDisabled
                    ? (lang === "ne" ? "सूची पूरा हुँदा मात्र तयारी सम्भव छ।" : "Available only when every checklist item is complete.")
                    : undefined}
                  onClick={() => op("Prepare event", "prepareEvent")}
                >
                  <ListChecks aria-hidden /> {t(lang, "prepare")}
                </Button>
              )}
              {lifecycle === "prepared" && (
                <Button className="rounded-[10px]" disabled={busy !== null} onClick={() => op("Open lobby", "openLobby")}>
                  <DoorOpen aria-hidden /> {t(lang, "openLobby")}
                </Button>
              )}
              {lifecycle === "lobby" && (
                <>
                  <Button variant="outline" className="rounded-[10px]" disabled={busy !== null} onClick={() => op("Close lobby", "closeLobby")}>
                    <DoorClosed aria-hidden /> {lang === "ne" ? "लबी बन्द" : "Close lobby"}
                  </Button>
                  <Button
                    className="rounded-[10px] bg-leaf px-6 text-base font-bold hover:bg-leaf/90"
                    disabled={busy !== null || launchBlocked}
                    title={launchBlocked ? (lang === "ne" ? "सूची पूरा हुँदा मात्र सुरु हुन्छ।" : "Unlocks when the checklist passes.") : undefined}
                    onClick={() => setStartConfirmOpen(true)}
                  >
                    <Rocket aria-hidden /> {t(lang, "startEvent")}
                  </Button>
                </>
              )}
              {lifecycle === "running" && (
                <>
                  <Button variant="outline" className="rounded-[10px]" disabled={busy !== null} onClick={() => op("Suspend", "suspend")}>
                    <Pause aria-hidden /> {t(lang, "pause")}
                  </Button>
                  <Button
                    variant="outline"
                    className="rounded-[10px] border-destructive/40 text-destructive hover:bg-destructive/10"
                    disabled={busy !== null}
                    onClick={() => setFinishOpen(true)}
                  >
                    <Square aria-hidden /> {lang === "ne" ? "राउन्ड समाप्त" : "Finish rounds"}
                  </Button>
                </>
              )}
              {lifecycle === "paused" && (
                <>
                  <Button className="rounded-[10px]" disabled={busy !== null} onClick={() => op("Recover", "recover")}>
                    <RotateCcw aria-hidden /> {t(lang, "resume")}
                  </Button>
                  <Button
                    variant="outline"
                    className="rounded-[10px] border-destructive/40 text-destructive hover:bg-destructive/10"
                    disabled={busy !== null}
                    onClick={() => setFinishOpen(true)}
                  >
                    <Square aria-hidden /> {lang === "ne" ? "राउन्ड समाप्त" : "Finish rounds"}
                  </Button>
                </>
              )}
              {lifecycle === "finished" && (
                <Button className="rounded-[10px]" onClick={onOpenResults}>
                  <Trophy aria-hidden /> {lang === "ne" ? "नतिजा जाँचेर प्रकाशित गर्नुहोस्" : "Review & release results"}
                </Button>
              )}
              {/* 2026-12-02: the event can only be closed AFTER its results
                  are public. A finalized-but-unreleased event keeps the
                  button visible but disabled, so the required steps stay
                  obvious instead of archiving the standings away. */}
              {lifecycle === "finalized" && (
                <>
                  <Button className="rounded-[10px]" onClick={onOpenResults}>
                    <Trophy aria-hidden /> {lang === "ne" ? "नतिजा जाँचेर प्रकाशित गर्नुहोस्" : "Review & release results"}
                  </Button>
                  <Button
                    variant="outline"
                    className="rounded-[10px]"
                    disabled
                    title={lang === "ne"
                      ? "पहिले Results ट्याबमा नतिजा प्रकाशित गर्नुहोस्।"
                      : "Release the results in the Results tab first."}
                  >
                    <Archive aria-hidden /> {lang === "ne" ? "कार्यक्रम समाप्त गर्ने" : "End event"}
                  </Button>
                </>
              )}
              {lifecycle === "released" && (
                <Button variant="outline" className="rounded-[10px]" disabled={busy !== null} onClick={() => op("End event", "archive")}>
                  <Archive aria-hidden /> {lang === "ne" ? "कार्यक्रम समाप्त गर्ने" : "End event"}
                </Button>
              )}
              {lifecycle === "aborted" && (
                <Button variant="outline" className="rounded-[10px]" disabled={busy !== null} onClick={() => op("Archive", "archive")}>
                  <Archive aria-hidden /> {lang === "ne" ? "संग्रह गर्ने" : "Archive"}
                </Button>
              )}
              <Button variant="outline" className="rounded-[10px]" asChild>
                <a href={`/display?event=${competitionId}`} target="_blank" rel="noreferrer">
                  <MonitorPlay aria-hidden /> {t(lang, "publicDisplay")}
                </a>
              </Button>
            </div>

            {lifecycle === "finished" && (
              <p className="mt-2 text-[11px] font-semibold text-secondary-slate">
                {lang === "ne"
                  ? "राउन्ड सकिए। Results ट्याबमा नतिजा जाँचेर प्रकाशित गर्नुहोस् — त्यसपछि मात्र कार्यक्रम समाप्त गर्न सकिन्छ।"
                  : "Rounds are complete. Review the standings in Results, then release them to the public display and participant desks."}
              </p>
            )}
            {lifecycle === "finalized" && (
              <p className="mt-2 text-[11px] font-semibold text-[#8a6a1f]">
                {lang === "ne"
                  ? "नतिजा अझ सार्वजनिक भएको छैन — Results ट्याबमा गएर प्रकाशित गर्नुहोस्; त्यसपछि मात्र कार्यक्रम समाप्त गर्न सकिन्छ।"
                  : "Results are not public yet — release them in the Results tab to unlock End event."}
              </p>
            )}

            {/* 2026-12-02: SCREEN WARNING toggle — ON arms the screen-violation
                freeze-lock (desks watch focus/blur, the host table pulses red);
                OFF unsets the whole function. OFF is the default so the host
                desk can run split / multi screens while testing. */}
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-border bg-ivory px-3.5 py-2.5">
              <div className="min-w-0">
                <p className="flex items-center gap-1.5 text-xs font-bold text-ink">
                  <TriangleAlert size={13} aria-hidden className={screenLockOn ? "text-destructive" : "text-secondary-slate"} />
                  {lang === "ne" ? "स्क्रिन चेतावनी" : "Screen warning"}
                  <Badge variant="outline" className={`rounded-full ${screenLockOn ? "border-destructive/40 bg-destructive/10 text-destructive" : "border-border bg-muted-sand text-secondary-slate"}`}>
                    {screenLockOn ? (lang === "ne" ? "खुला" : "ON") : (lang === "ne" ? "बन्द" : "OFF")}
                  </Badge>
                </p>
                <p className="mt-0.5 text-[11px] leading-4 text-secondary-slate">
                  {screenLockOn
                    ? (lang === "ne"
                      ? "सहभागीले स्क्रिन छोड्दा/मिनिमाइज गर्दा चेतावनी ट्रिगर हुन्छ।"
                      : "ON triggers the warning when a participant leaves or minimizes the quiz screen.")
                    : (lang === "ne"
                      ? "बन्द — स्क्रिन निगरानी पूर्ण रूपमा निष्क्रिय (मल्टी-स्क्रिन परीक्षणका लागि)।"
                      : "OFF — screen monitoring is fully unset (multi-screen testing stays free).")}
                </p>
              </div>
              <Switch
                checked={screenLockOn}
                disabled={screenLockBusy}
                onCheckedChange={(v) => setScreenLock(v)}
                aria-label={lang === "ne" ? "स्क्रिन चेतावनी टगल" : "Screen warning toggle"}
              />
            </div>

            {/* draft: prepare blocked explanation while the checklist is incomplete */}
            {lifecycle === "draft" && prepareDisabled && (
              <div className="mt-3 space-y-1.5 rounded-[10px] border border-gold/50 bg-gold/10 px-3 py-2.5 text-xs font-semibold text-[#8a6a1f]">
                <p className="flex items-center gap-1.5">
                  <CircleAlert size={13} aria-hidden />
                  {lang === "ne" ? "तयारी बन्द छ — पहिले यी पूरा गर्नुहोस्:" : "Prepare Event is locked — complete every checklist item first:"}
                </p>
                <ul className="list-inside list-disc space-y-0.5 font-normal">
                  {prepareFailed.map((i) => (
                    <li key={i.key}>{i.detail}</li>
                  ))}
                </ul>
              </div>
            )}

            {/* draft: what the checklist needs before Prepare passes */}
            {lifecycle === "draft" && !prepareDisabled && (
              <p className="mt-3 text-[11px] leading-4 text-secondary-slate">
                {lang === "ne"
                  ? "तयारी गर्न बैंक (१०+१० प्रकाशित), नियमावली र इन्जिन स्वीकृति पूरा हुनुपर्छ — Setup ट्याबको सूची हेर्नुहोस्।"
                  : "Prepare needs the banks (10+10 published), the rulebook and engine approvals to pass first — see the Setup tab checklist."}
              </p>
            )}

            {/* launch blockers, inline in gold */}
            {lifecycle === "lobby" && launchBlocked && (
              <div className="mt-3 space-y-1.5 rounded-[10px] border border-gold/50 bg-gold/10 px-3 py-2.5 text-xs font-semibold text-[#8a6a1f]">
                <p className="flex items-center gap-1.5">
                  <CircleAlert size={13} aria-hidden />
                  {lang === "ne" ? "सुरु रोकियो — पहिले यी मिलाउनुहोस्:" : "Launch blocked — fix these first:"}
                </p>
                <ul className="list-inside list-disc space-y-0.5 font-normal">
                  {failedItems.map((i) => (
                    <li key={i.key}>{i.detail}</li>
                  ))}
                  {notReadyCodes.length > 0 && (
                    <li>
                      {lang === "ne" ? "तयार नभएका विद्यालय:" : "Schools not ready:"} {notReadyCodes.join(" · ")}
                      {" — "}
                      {lang === "ne"
                        ? "जोडिएका डेस्क आफैँ तयार हुन्छन्; 'तयार छैनौं' थिचेका वा नआएका डेस्क मात्र यहाँ देखिन्छन्।"
                        : "joined desks are ready automatically — only desks that never joined or pressed Not ready appear here."}
                    </li>
                  )}
                </ul>
              </div>
            )}

            {/* running: module state pills + round choice */}
            {lifecycle === "running" && (
              <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
                <span className="font-semibold text-secondary-slate">{lang === "ne" ? "सक्रिय मोड्युल:" : "Active module:"}</span>
                <Badge
                  variant="outline"
                  className={`rounded-full ${
                    data.modules.normal?.state === "active"
                      ? "border-leaf/40 bg-soft-green text-leaf"
                      : "border-border bg-muted-sand text-secondary-slate"
                  }`}
                >
                  {t(lang, "normalModule")} · {data.modules.normal?.state ?? "—"}
                </Badge>
                <Badge
                  variant="outline"
                  className={`rounded-full ${
                    data.modules.quick?.state === "active"
                      ? "border-leaf/40 bg-soft-green text-leaf"
                      : "border-border bg-muted-sand text-secondary-slate"
                  }`}
                >
                  {t(lang, "quickModule")} · {data.modules.quick?.state ?? "—"}
                </Badge>
                {noModuleActive && (
                  <span className="inline-flex items-center gap-2 rounded-xl border border-gold/40 bg-gold/10 p-3 text-sm font-semibold text-[#8a6a1f]">
                    <Info size={14} className="shrink-0" aria-hidden />
                    {lang === "ne"
                      ? "कुनै राउन्ड चालु छैन — कन्सोल ट्याब खोल्नुहोस् र सामान्य वा र्‍यापिड छान्नुहोस्।"
                      : "No round in play — open the Game Console tab and choose Normal or Rapid."}
                  </span>
                )}
              </div>
            )}
          </div>

          {/* per-school status — 5 columns, 10 schools per page, colored
              indicators; red rows pulse while a freeze-lock violation is live */}
          <div className="rounded-[18px] border border-border bg-card p-5 qs-card-shadow">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-ink">
                {lang === "ne" ? "विद्यालय अवस्था" : "School status"} — {data.schools.length}
              </h3>
              {violations.length > 0 && (
                <span className="qs-violation-chip inline-flex items-center gap-1.5 rounded-full border border-destructive/50 bg-destructive/10 px-3 py-1 text-[11px] font-bold text-destructive">
                  <TriangleAlert size={12} aria-hidden />
                  {lang === "ne"
                    ? `फोकस उल्लङ्घन: ${violations.map((s) => s.code).join(" · ")}`
                    : `Focus violations: ${violations.map((s) => s.code).join(" · ")}`}
                </span>
              )}
            </div>
            <div className="mt-3">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-secondary-slate">
                    <th className="py-2 pr-2 font-semibold">{t(lang, "schoolCode")}</th>
                    <th className="py-2 pr-2 font-semibold">{t(lang, "schoolName")}</th>
                    <th className="py-2 pr-2 font-semibold">{lang === "ne" ? "उपस्थिति" : "Presence"}</th>
                    <th className="py-2 pr-2 font-semibold">{t(lang, "ready")}</th>
                    <th className="py-2 font-semibold">{lang === "ne" ? "पुष्टि" : "Ack"}</th>
                  </tr>
                </thead>
                <tbody>
                  {pagedSchools.map((s) => (
                    <tr
                      key={s.id}
                      className={`border-b border-border/60 ${screenLockOn && s.focusRecent ? "qs-violation-row" : ""}`}
                    >
                      <td className="py-2 pr-2 font-mono text-xs">{s.code}</td>
                      <td className="max-w-[220px] truncate py-2 pr-2 text-xs text-secondary-slate qs-wrap-anywhere">
                        {s.name}
                        {screenLockOn && s.focusLostCount > 0 && (
                          <span
                            className={`ml-1.5 rounded-full px-1.5 py-0.5 text-[9px] font-bold ${
                              s.focusRecent ? "bg-destructive/15 text-destructive" : "bg-gold/15 text-[#8a6a1f]"
                            }`}
                            title={lang === "ne" ? "स्क्रिन छोडेको/मिनिमाइज गरेको पटक" : "Screen left / minimized occurrences"}
                          >
                            <TriangleAlert size={9} className="mr-0.5 inline" aria-hidden />
                            {s.focusLostCount}×
                          </span>
                        )}
                      </td>
                      <td className="py-2 pr-2">
                        {s.online ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-leaf/10 px-2 py-0.5 text-[11px] font-bold text-leaf">
                            <Wifi size={11} aria-hidden /> {t(lang, "online")}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-muted-sand px-2 py-0.5 text-[11px] font-semibold text-secondary-slate">
                            <WifiOff size={11} aria-hidden /> {t(lang, "offline")}
                          </span>
                        )}
                      </td>
                      <td className="py-2 pr-2 text-xs">
                        {s.ready ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-leaf/10 px-2 py-0.5 text-[11px] font-bold text-leaf">
                            <CheckCircle2 size={11} aria-hidden /> {lang === "ne" ? "तयार" : "Ready"}
                          </span>
                        ) : (
                          <span className="inline-flex items-center rounded-full bg-muted-sand px-2 py-0.5 text-[11px] font-semibold text-secondary-slate">
                            {lang === "ne" ? "बाँकी" : "Pending"}
                          </span>
                        )}
                      </td>
                      <td className="py-2 text-xs">
                        {s.ackCurrent ? (
                          <span className="font-semibold text-leaf">r{s.ackedRevision}</span>
                        ) : (
                          <span className="text-[#8a6a1f]">r{s.ackedRevision} ↓</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {/* pagination — 10 per page */}
            {schoolPages > 1 && (
              <div className="mt-3 flex items-center justify-between gap-2">
                <Button
                  variant="outline" size="sm" className="h-8 rounded-[10px]"
                  disabled={schoolPage === 0}
                  onClick={() => setSchoolPage((p) => Math.max(0, p - 1))}
                  aria-label={lang === "ne" ? "अघिल्लो पृष्ठ" : "Previous page"}
                >
                  <ChevronLeft aria-hidden /> {lang === "ne" ? "अघि" : "Prev"}
                </Button>
                <span className="qs-clock text-xs font-bold text-secondary-slate">
                  {schoolPage + 1} / {schoolPages}
                </span>
                <Button
                  variant="outline" size="sm" className="h-8 rounded-[10px]"
                  disabled={schoolPage >= schoolPages - 1}
                  onClick={() => setSchoolPage((p) => Math.min(schoolPages - 1, p + 1))}
                  aria-label={lang === "ne" ? "पछिल्लो पृष्ठ" : "Next page"}
                >
                  {lang === "ne" ? "पछि" : "Next"} <ChevronRight aria-hidden />
                </Button>
              </div>
            )}
          </div>
        </div>

        {/* joining panel */}
        <aside className="space-y-4">
          <SchoolRosterPanel competitionId={competitionId} lifecycle={lifecycle} />
          {/* Batch 16: the rulebook NO LONGER lives in the launch sidebar —
              both rulebooks have their own front-and-center Rules tab on the
              host dashboard. Same for the module-status card: the module
              pills in the Host actions card above carry that signal now. */}
          <div className="rounded-[18px] border border-border bg-card p-5 qs-card-shadow">
            <h3 className="flex items-center gap-2 text-sm font-bold text-ink">
              <QrCode size={15} className="text-leaf" aria-hidden />
              {lang === "ne" ? "सामेल हुने URL" : "Joining URL"}
            </h3>
            <div className="mt-3 flex justify-center">
              <QrCanvas text={joinUrl} />
            </div>
            <div className="mt-3 space-y-1.5">
              <Label htmlFor="join-base" className="text-[11px]">
                {lang === "ne" ? "आधार URL (स्थानीय ल्यानका लागि मिलाउनुहोस्)" : "Base URL (adjust for your venue LAN)"}
              </Label>
              <Input
                id="join-base"
                value={joinBase}
                onChange={(e) => setJoinBase(e.target.value)}
                className="h-9 rounded-[10px] bg-ivory font-mono text-xs"
              />
            </div>
            <Button
              variant="outline" size="sm" className="mt-2 w-full rounded-[10px]"
              onClick={() => { navigator.clipboard?.writeText(joinUrl); setCopied(true); setTimeout(() => setCopied(false), 1500) }}
            >
              {copied ? <Check aria-hidden /> : <Copy aria-hidden />} {copied ? (lang === "ne" ? "प्रतिलिपि भयो" : "Copied") : lang === "ne" ? "URL प्रतिलिपि" : "Copy URL"}
            </Button>
            <p className="mt-2 text-[11px] leading-4 text-secondary-slate">
              {lang === "ne"
                ? "QR स्थानीय रूपमा बनाइन्छ; बाह्य सेवा प्रयोग हुँदैन। QR मा प्रमाण-पत्र हुँदैन — साइन इन अलग गरिन्छ।"
                : "The QR is generated locally; no external service. No credentials in the QR — sign-in stays separate."}
            </p>
          </div>

          {/* audit feed */}
          <div className="rounded-[18px] border border-border bg-card p-5 qs-card-shadow">
            <h3 className="text-sm font-bold text-ink">{lang === "ne" ? "हालको अडिट" : "Recent audit"}</h3>
            <ul className="mt-2 max-h-44 space-y-1 overflow-y-auto text-[11px] text-secondary-slate qs-scroll">
              {data.recentAudit.map((a, i) => (
                <li key={i} className="flex items-center justify-between gap-2">
                  <span className={a.ok ? "" : "text-destructive"}>{a.action}</span>
                  <span className="font-mono text-[10px] opacity-70">
                    {new Date(a.createdAt).toLocaleTimeString()}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </aside>
      </div>

      {/* start confirmation — the host confirms before the competition goes
          live; the first round is then chosen on the Game Console tab */}
      <Dialog open={startConfirmOpen} onOpenChange={setStartConfirmOpen}>
        <DialogContent className="rounded-[18px] sm:max-w-[480px]">
          <DialogHeader>
            <DialogTitle className="font-editorial">
              {lang === "ne" ? "कार्यक्रम सुरु गर्ने?" : "Confirm the event start?"}
            </DialogTitle>
            <DialogDescription>
              {lang === "ne"
                ? `सबै तयार विद्यालय: ${data.checklist.readiness.ready}/${data.checklist.readiness.total}। सुरु गरेपछि नियमावली लक हुन्छ र कोड नयाँ विद्यालयका लागि बन्द हुन्छन्।`
                : `Schools ready: ${data.checklist.readiness.ready}/${data.checklist.readiness.total}. Starting locks the rulebook and closes registration for new schools.`}
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="outline" className="rounded-[10px]" onClick={() => setStartConfirmOpen(false)}>
              {lang === "ne" ? "अझ तयार छैन" : "Not yet"}
            </Button>
            <Button
              className="rounded-[10px] bg-leaf hover:bg-leaf/90"
              disabled={busy !== null}
              onClick={async () => {
                setStartConfirmOpen(false)
                await op("Start competition", "startCompetition")
              }}
            >
              <Rocket aria-hidden /> {lang === "ne" ? "सुरु गर्नुहोस्" : "Start the event"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* finish-rounds confirmation — a proper dialog with the consequences
          spelled out; after the rounds end the same dialog flips into the
          RUNTIME SUMMARY (duration + what was played) so the host sees the
          recap before closing it (Batch 16, Q4). Finishing the rounds is not
          ending the event: the results still need review + release. */}
      <Dialog open={finishOpen} onOpenChange={(v) => { if (!v) setFinishSummary(null); setFinishOpen(v) }}>
        <DialogContent className="rounded-[18px] sm:max-w-[480px]">
          {finishSummary ? (
            <>
              <DialogHeader>
                <DialogTitle className="font-editorial">
                  {lang === "ne" ? "राउन्ड सम्पन्न — रनटाइम सारांश" : "Rounds finished — runtime summary"}
                </DialogTitle>
                <DialogDescription>
                  {lang === "ne"
                    ? "तलको विवरण Results ट्याबमा पनि सधैँ उपलब्ध छ। अब नतिजा जाँचेर प्रकाशित गर्नुहोस्।"
                    : "The details below stay available on the Results tab. Next, review and release the results."}
                </DialogDescription>
              </DialogHeader>
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-[14px] border border-leaf/30 bg-soft-green/40 px-4 py-3 text-center">
                  <p className="text-[10px] font-bold uppercase tracking-wide text-secondary-slate">
                    {lang === "ne" ? "कुल अवधि" : "Duration"}
                  </p>
                  <p className="qs-clock mt-1 text-2xl font-bold text-leaf">
                    {formatDuration(finishSummary.runtimeMs)}
                  </p>
                </div>
                <div className="rounded-[14px] border border-border bg-ivory px-4 py-3 text-center">
                  <p className="text-[10px] font-bold uppercase tracking-wide text-secondary-slate">
                    {lang === "ne" ? "विद्यालय" : "Schools"}
                  </p>
                  <p className="qs-clock mt-1 text-2xl font-bold text-ink">{finishSummary.schools}</p>
                </div>
                <div className="rounded-[14px] border border-border bg-ivory px-4 py-3 text-center">
                  <p className="text-[10px] font-bold uppercase tracking-wide text-secondary-slate">
                    {t(lang, "normalModule")}
                  </p>
                  <p className="qs-clock mt-1 text-2xl font-bold text-ink">
                    {finishSummary.normalQuestions} <span className="text-xs font-semibold">{lang === "ne" ? "प्रश्न" : "asked"}</span>
                  </p>
                </div>
                <div className="rounded-[14px] border border-gold/40 bg-gold/10 px-4 py-3 text-center">
                  <p className="text-[10px] font-bold uppercase tracking-wide text-secondary-slate">
                    {t(lang, "quickModule")}
                  </p>
                  <p className="qs-clock mt-1 text-2xl font-bold text-[#8a6a1f]">
                    {finishSummary.rapidQuestions} <span className="text-xs font-semibold">{lang === "ne" ? "प्रश्न" : "total"}</span>
                  </p>
                </div>
              </div>
              <DialogFooter className="flex-wrap gap-2">
                <Button
                  variant="outline"
                  className="rounded-[10px]"
                  onClick={() => {
                    setFinishSummary(null)
                    setFinishOpen(false)
                    onOpenResults()
                  }}
                >
                  <Trophy size={14} aria-hidden /> {lang === "ne" ? "नतिजा जाँचेर प्रकाशित गर्नुहोस्" : "Review & release results"}
                </Button>
                <Button className="rounded-[10px]" onClick={() => { setFinishSummary(null); setFinishOpen(false) }}>
                  {lang === "ne" ? "बन्द गर्ने" : "Close"}
                </Button>
              </DialogFooter>
            </>
          ) : (
            <>
              <DialogHeader>
                <DialogTitle className="font-editorial">
                  {lang === "ne" ? "राउन्डहरू समाप्त गर्ने?" : "Finish the rounds?"}
                </DialogTitle>
                <DialogDescription>
                  {lang === "ne"
                    ? "कोडहरू तुरुन्तै खारेज हुन्छन् र घडी रोकिन्छ। नतिजा अझै सार्वजनिक हुँदैन — Results ट्याबमा जाँचेर प्रकाशित गर्नुहोस्, त्यसपछि «कार्यक्रम समाप्त गर्ने» बाट बन्द गर्नुहोस्।"
                    : "Access codes expire and the clock stops. Results are not public yet — review and release them in the Results tab, then use End event to close the event."}
                </DialogDescription>
              </DialogHeader>
              <div className="rounded-[12px] border border-border bg-ivory px-4 py-3 text-xs leading-5 text-secondary-slate">
                <p className="flex items-center justify-between">
                  <span>{lang === "ne" ? "बितेको समय (अहिलेसम्म)" : "Elapsed (so far)"}</span>
                  <ElapsedChip
                    startedAt={data.competition.startedAt}
                    finishedAt={data.competition.finishedAt}
                    serverNow={data.health.observedAt}
                    lang={lang}
                  />
                </p>
                <p className="mt-1.5">
                  {lang === "ne"
                    ? "राउन्ड समाप्त भएपछि रनटाइम सारांश (अवधि + प्रश्न सङ्ख्या) देखिन्छ।"
                    : "After finishing the rounds, the runtime summary (duration + questions played) appears here."}
                </p>
              </div>
              <DialogFooter className="flex-wrap gap-2">
                <Button variant="outline" className="rounded-[10px]" onClick={() => setFinishOpen(false)}>
                  {lang === "ne" ? "अझ चलिरहोस्" : "Keep running"}
                </Button>
                <Button
                  variant="destructive" className="rounded-[10px]"
                  disabled={busy !== null}
                  onClick={async () => {
                    const r = await apiPost<{ data: { summary?: {
                      runtimeMs: number; normalQuestions: number; rapidQuestions: number; schools: number
                    } } }>(
                      `/api/competitions/${competitionId}/launch`,
                      { op: "endCompetition" }
                    )
                    if (r.data?.summary) setFinishSummary(r.data.summary)
                    else setFinishOpen(false)
                    poll.refresh()
                  }}
                >
                  <Square aria-hidden /> {busy !== null ? "…" : (lang === "ne" ? "राउन्ड समाप्त गर्नुहोस्" : "Finish rounds")}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}

// ---------------------------------------------------------------- school roster + codes

/**
 * The school-registration pipeline panel (Batch 13). The host imports the
 * school roster (paste or .txt/.csv upload), then generates ONE bound
 * access code per school. Participants type ONLY the code at /join — the
 * school identity is captured from the code, never typed. Walk-in pool
 * codes remain available as a secondary option for late additions.
 */
function SchoolRosterPanel({ competitionId, lifecycle }: { competitionId: string; lifecycle: string }) {
  const { lang } = useLang()
  const [busy, setBusy] = useState<string | null>(null)
  const [rosterText, setRosterText] = useState("")
  const [importResult, setImportResult] = useState<{ imported: number; skipped: number; total: number } | null>(null)
  const [walkInCount, setWalkInCount] = useState(10)
  const [walkInOpen, setWalkInOpen] = useState(false)
  const fileRef = useRef<HTMLInputElement | null>(null)

  const poll = usePolling(
    useCallback(
      () => apiGet<{
        totals: { total: number; redeemed: number; available: number }
        codes: { id: string; schoolName: string | null }[]
      }>(`/api/competitions/${competitionId}/codes`),
      [competitionId]
    ),
    { intervalMs: 5000 }
  )
  const totals = poll.data?.totals
  const boundSchools = new Set(
    (poll.data?.codes ?? []).filter((c) => c.schoolName).map((c) => c.schoolName)
  ).size

  // client-side preview: how many names does the pasted roster contain?
  const previewNames = rosterText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length >= 2 && !/^(no|s\.?n|sn|school\s*no)[,.;]/i.test(l))
    .map((l) => {
      const cells = l.split(/[,;\t]/).map((c) => c.trim()).filter(Boolean)
      if (cells.length >= 2 && /^\d+$/.test(cells[0])) return cells[1]
      return cells[0]
    })

  const canImport = ["draft", "prepared"].includes(lifecycle)
  const canGenerate = ["draft", "prepared", "lobby"].includes(lifecycle)

  async function importRoster() {
    setBusy("import")
    setImportResult(null)
    try {
      const r = await apiPost<{ data: { imported: number; skipped: number; total: number } }>(
        `/api/competitions/${competitionId}/schools`,
        { op: "importSchools", text: rosterText }
      )
      setImportResult(r.data)
      setRosterText("")
      toast({
        description:
          lang === "ne"
            ? `${r.data.imported} विद्यालय आयात भयो (कुल ${r.data.total})।`
            : `${r.data.imported} schools imported (total ${r.data.total}).`,
      })
      poll.refresh()
    } catch (e) {
      toast({ variant: "destructive", description: e instanceof ApiCallError ? e.message : t(lang, "error") })
    } finally { setBusy(null) }
  }

  async function generateSchoolCodes() {
    setBusy("schoolCodes")
    try {
      const r = await apiPost<{ data: { generated: number; totalUnused: number } }>(
        `/api/competitions/${competitionId}/schools`,
        { op: "generateSchoolCodes" }
      )
      toast({
        description:
          r.data.generated === 0
            ? (lang === "ne" ? "सबै विद्यालयको कोड पहिले नै बनेको छ।" : "Every school already has a live code.")
            : (lang === "ne"
                ? `${r.data.generated} विद्यालय-कोड बनाइयो — बिलबोर्ड नयाँ ट्याबमा खुल्यो।`
                : `${r.data.generated} school codes generated — the billboard opened in a new tab.`),
      })
      poll.refresh()
      // the code list belongs on the projector, not inline here: when new
      // codes were minted, open the billboard in a NEW tab so the host's
      // focus on the console stays put
      if (r.data.generated > 0 && typeof window !== "undefined") {
        window.open(`/access-codes?event=${competitionId}`, "_blank", "noopener")
      }
    } catch (e) {
      toast({ variant: "destructive", description: e instanceof ApiCallError ? e.message : t(lang, "error") })
    } finally { setBusy(null) }
  }

  async function generateWalkIn() {
    const n = Math.min(200, Math.max(1, Math.round(walkInCount) || 1))
    setBusy("walkIn")
    try {
      const r = await apiPost<{ data: { generated: number; totalUnused: number } }>(
        `/api/competitions/${competitionId}/codes`,
        { op: "generate", count: n }
      )
      toast({
        description:
          lang === "ne"
            ? `${r.data.generated} वाक-इन कोड बनाइयो।`
            : `${r.data.generated} walk-in codes generated.`,
      })
      poll.refresh()
    } catch (e) {
      toast({ variant: "destructive", description: e instanceof ApiCallError ? e.message : t(lang, "error") })
    } finally { setBusy(null) }
  }

  async function onRosterFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]
    if (!f) return
    try {
      const text = await f.text()
      setRosterText(text)
    } catch {
      toast({ variant: "destructive", description: t(lang, "error") })
    } finally {
      if (fileRef.current) fileRef.current.value = ""
    }
  }

  return (
    <div className="rounded-[18px] border border-border bg-card p-5 qs-card-shadow">
      <h3 className="flex items-center gap-2 text-sm font-bold text-ink">
        <KeyRound size={15} className="text-leaf" aria-hidden />
        {lang === "ne" ? "विद्यालय सूची र कोड" : "School roster & codes"}
      </h3>
      <p className="mt-1 text-[11px] leading-4 text-secondary-slate">
        {lang === "ne"
          ? "विद्यालयहरूको सूची आयात गर्नुहोस् — प्रत्येक विद्यालयको लागि एउटै कोड बन्छ। सहभागीले कोड मात्र टाइप गर्छन्; विद्यालयको नाम कोडैबाट चिनिन्छ।"
          : "Import the school list — one bound code is generated per school. Participants type ONLY the code; the school is recognised from it."}
      </p>

      {/* step 1: roster import */}
      <div className="mt-3 space-y-1.5">
        <Label htmlFor="roster-text" className="text-[11px]">
          {lang === "ne" ? "१. विद्यालय सूची (टाँस्नुहोस् वा फाइल अपलोड गर्नुहोस्)" : "1. School list (paste or upload a file)"}
        </Label>
        <textarea
          id="roster-text"
          value={rosterText}
          onChange={(e) => setRosterText(e.target.value)}
          disabled={!canImport || busy !== null}
          rows={4}
          placeholder={lang === "ne"
            ? "जस्तै:\nGyanodaya Secondary School\nSaraswati Vidyalaya\n1, Adarsha Niketan"
            : "e.g.\nGyanodaya Secondary School\nSaraswati Vidyalaya\n1, Adarsha Niketan"}
          className="qs-scroll w-full rounded-[10px] border border-input bg-ivory px-3 py-2 text-xs leading-5 disabled:opacity-60"
        />
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileRef}
            type="file"
            accept=".txt,.csv,text/plain,text/csv"
            onChange={onRosterFile}
            disabled={!canImport || busy !== null}
            className="hidden"
            id="roster-file"
          />
          <Button
            type="button" variant="outline" size="sm" className="rounded-[10px]"
            disabled={!canImport || busy !== null}
            onClick={() => fileRef.current?.click()}
          >
            <Upload size={13} aria-hidden /> {lang === "ne" ? "फाइल छान्नुहोस् (.txt/.csv)" : "Choose file (.txt/.csv)"}
          </Button>
          <Button
            type="button" size="sm" className="rounded-[10px]"
            disabled={!canImport || busy !== null || previewNames.length === 0}
            onClick={importRoster}
          >
            <Building2 size={13} aria-hidden />
            {busy === "import"
              ? (lang === "ne" ? "आयात हुँदै …" : "Importing …")
              : (lang === "ne" ? `सूची आयात गर्नुहोस् (${previewNames.length})` : `Import list (${previewNames.length})`)}
          </Button>
        </div>
        {!canImport && (
          <p className="text-[11px] font-semibold text-[#8a6a1f]">
            {lang === "ne"
              ? "सूची आयात कार्यक्रम खुल्नु अघि (draft/prepared) मात्र सम्भव छ।"
              : "Roster import is possible only before the event opens (draft/prepared)."}
          </p>
        )}
        {importResult && (
          <p className="rounded-[10px] border border-leaf/30 bg-soft-green/60 px-3 py-1.5 text-[11px] font-semibold text-leaf">
            {lang === "ne"
              ? `आयात: ${importResult.imported} · छोडिएको: ${importResult.skipped} · कुल विद्यालय: ${importResult.total}`
              : `Imported: ${importResult.imported} · skipped: ${importResult.skipped} · total schools: ${importResult.total}`}
          </p>
        )}
      </div>

      {/* step 2: generate school codes */}
      <div className="mt-3 space-y-1.5 border-t border-border pt-3">
        <Label className="text-[11px]">
          {lang === "ne" ? "२. विद्यालय-कोड उत्पादन" : "2. Generate school codes"}
        </Label>
        <Button
          type="button" size="sm" className="w-full rounded-[10px]"
          disabled={!canGenerate || busy !== null}
          onClick={generateSchoolCodes}
        >
          <KeyRound size={13} aria-hidden />
          {busy === "schoolCodes"
            ? (lang === "ne" ? "बनाइँदै …" : "Generating …")
            : (lang === "ne" ? "प्रत्येक विद्यालयको लागि कोड बनाउने" : "Generate one code per school")}
        </Button>
        <p className="text-[11px] leading-4 text-secondary-slate">
          {lang === "ne"
            ? "कोड बिलबोर्डमा विद्यालयको नामसँगै देखिन्छ; जोडिएपछि स्वतः हराउँछ।"
            : "Codes appear on the billboard with the school name and disappear once redeemed."}
        </p>
      </div>

      {/* totals */}
      {totals && (
        <div className="mt-3 grid grid-cols-3 gap-2 text-center">
          {[
            { label: lang === "ne" ? "उपलब्ध" : "Available", value: totals.available, cls: "text-leaf" },
            { label: lang === "ne" ? "प्रयोग भयो" : "Redeemed", value: totals.redeemed, cls: "text-[#8a6a1f]" },
            { label: lang === "ne" ? "नामाङ्कित विद्यालय" : "Named schools", value: boundSchools, cls: "text-ink" },
          ].map((x) => (
            <div key={x.label} className="rounded-[10px] border border-border bg-ivory px-2 py-2">
              <p className={`qs-clock text-lg font-bold ${x.cls}`}>{x.value}</p>
              <p className="text-[10px] font-semibold uppercase tracking-wide text-secondary-slate">{x.label}</p>
            </div>
          ))}
        </div>
      )}

      {/* billboard link — a full-width projector card, clearly separated */}
      <a
        href={`/access-codes?event=${competitionId}`}
        target="_blank"
        rel="noreferrer"
        className="qs-transition group mt-3 flex w-full items-center gap-3 rounded-[12px] border border-gold/50 bg-gold/10 px-4 py-3 hover:bg-gold/20"
      >
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-gold/25 text-[#8a6a1f]">
          <ExternalLink size={16} aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[13px] font-bold text-ink">
            {lang === "ne" ? "बिलबोर्ड खोल्नुहोस् — पहुँच-कोड स्क्रिन" : "Open the billboard — access-codes screen"}
          </span>
          <span className="block text-[10.5px] text-secondary-slate">
            {lang === "ne" ? "प्रोजेक्टरका लागि नयाँ ट्याबमा खुल्छ" : "Opens in a new tab for the projector"}
          </span>
        </span>
      </a>

      {/* walk-in codes — secondary */}
      <div className="mt-3 border-t border-border pt-3">
        <button
          type="button"
          onClick={() => setWalkInOpen(!walkInOpen)}
          className="flex w-full items-center justify-between text-[11px] font-bold uppercase tracking-wide text-secondary-slate hover:text-ink"
          aria-expanded={walkInOpen}
        >
          <span>{lang === "ne" ? "वाक-इन कोड (वैकल्पिक)" : "Walk-in codes (optional)"}</span>
          <span aria-hidden>{walkInOpen ? "−" : "+"}</span>
        </button>
        {walkInOpen && (
          <div className="mt-2 space-y-1.5">
            <p className="text-[11px] leading-4 text-secondary-slate">
              {lang === "ne"
                ? "सूचीमा नभएका ढिलो आउने टोलीका लागि सामान्य कोड — जोडिँदा आफैँ नाम राखिन्छ।"
                : "Generic codes for late teams not on the roster — auto-named on redemption."}
            </p>
            <div className="flex items-center gap-2">
              <Input
                type="number" min={1} max={200} value={walkInCount}
                onChange={(e) => setWalkInCount(Number(e.target.value) || 0)}
                className="h-8 w-20 rounded-[10px] bg-ivory qs-clock text-xs font-bold"
                aria-label={lang === "ne" ? "कोड सङ्ख्या" : "code count"}
              />
              <Button
                type="button" variant="outline" size="sm" className="rounded-[10px]"
                disabled={!canGenerate || busy !== null}
                onClick={generateWalkIn}
              >
                {busy === "walkIn" ? (lang === "ne" ? "बनाइँदै …" : "Generating …") : (lang === "ne" ? "वाक-इन कोड बनाउने" : "Generate walk-in codes")}
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------- helpers

/** mm:ss / h:mm:ss for the runtime summary. */
function formatDuration(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  return h > 0
    ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`
    : `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`
}

