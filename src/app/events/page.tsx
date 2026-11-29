"use client"

import { Suspense, useCallback, useEffect, useMemo, useState } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { AppHeader, AppFooter, Brand, ConnectionPill, LanguageToggle, SignOutButton } from "@/components/shell"
import { StateEmpty, StateLoading } from "@/components/states"
import { EventWorkspace } from "@/components/event-workspace"
import { apiGet, apiPost, ApiCallError } from "@/lib/client/api"
import { useLang, useMe, usePolling } from "@/lib/client/hooks"
import { t } from "@/lib/i18n"
import type { CompetitionSummary } from "@/lib/types"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog"
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { toast } from "@/hooks/use-toast"
import {
  Plus, Pencil, Trash2, PlayCircle, Rocket, DoorOpen, Radio, CheckCircle2, Archive,
  MapPinned, GraduationCap, LogIn, ArrowRight, MonitorPlay,
  PenLine, Users, HeartPulse, ScrollText, BarChart3,
} from "lucide-react"

const LS_EVENT_KEY = "qs.host.event"

/** Friendly status groups: the 11 internal lifecycles collapse into five
 *  speakable stages so the events page answers "what state is this in?". */
type Stage = "setup" | "lobby" | "live" | "done" | "archived"

const STAGE_OF: Record<string, Stage> = {
  draft: "setup", prepared: "setup",
  lobby: "lobby",
  running: "live", paused: "live", recovery: "live",
  finished: "done", finalized: "done", released: "done",
  archived: "archived", aborted: "archived",
}

const STAGE_META: Record<Stage, { label: string; labelNp: string; chip: string; icon: React.ReactNode }> = {
  setup: {
    label: "Setup", labelNp: "तयारी",
    chip: "border-gold/40 bg-gold/10 text-[#8a6a1f]",
    icon: <Rocket size={12} aria-hidden />,
  },
  lobby: {
    label: "Lobby", labelNp: "लबी",
    chip: "border-leaf/30 bg-soft-green/60 text-leaf",
    icon: <DoorOpen size={12} aria-hidden />,
  },
  live: {
    label: "Live", labelNp: "चालु",
    chip: "border-crimson/40 bg-crimson/10 text-crimson",
    icon: <Radio size={12} aria-hidden />,
  },
  done: {
    label: "Finished", labelNp: "समाप्त",
    chip: "border-leaf/40 bg-soft-green text-leaf",
    icon: <CheckCircle2 size={12} aria-hidden />,
  },
  archived: {
    label: "Archived", labelNp: "संग्रहित",
    chip: "border-border bg-muted-sand text-secondary-slate",
    icon: <Archive size={12} aria-hidden />,
  },
}

function EventsConsole() {
  const { lang } = useLang()
  const me = useMe()
  const router = useRouter()
  const search = useSearchParams()
  const eventParam = search.get("event")

  const compsPoll = usePolling(
    useCallback(() => apiGet<{ competitions: CompetitionSummary[] }>("/api/competitions"), []),
    { intervalMs: 6000 }
  )

  // ---- role gate: this is the admin's home -------------------------------
  useEffect(() => {
    if (!me || me === "loading") return
    if (me.platformRole === "SCHOOL") router.replace("/lobby")
    else if (me.platformRole === "PRESENTER") router.replace("/display")
  }, [me, router])

  if (me === "loading") return <StateLoading />

  if (!me) {
    return <SignedOutScreen lang={lang} />
  }
  // 2026-12-02 two-type model: this is the shared console of the admin AND
  // the platform hosts — hosts run events here without the admin-only row
  if (me.platformRole !== "OWNER" && me.platformRole !== "STAFF" && me.platformRole !== "HOST") {
    // non-admins are redirected above; brief guard while that lands
    return <StateLoading />
  }

  // ---- workspace mode ----------------------------------------------------
  if (eventParam) {
    return <EventWorkspace eventParam={eventParam} />
  }

  return (
    <EventsList
      lang={lang}
      username={me.username}
      platformRole={me.platformRole}
      connected={compsPoll.connected}
      competitions={compsPoll.data?.competitions ?? null}
      error={compsPoll.error}
      onRefresh={() => compsPoll.refresh()}
    />
  )
}

// ---------------------------------------------------------------- admin features bar

/**
 * AdminFeaturesBar (2026-12-02 two-type model): the ADMIN-ONLY feature row
 * sitting at the top of the events dashboard. Hosts (platform HOST
 * accounts) run events and never see this row — site content/branding,
 * host account management, health/audit/stats are the admin's extra
 * features, exactly one click away from the events list.
 */
const ADMIN_FEATURES: { href: string; icon: React.ReactNode; label: string; labelNe: string; hint: string; hintNe: string }[] = [
  {
    href: "/admin?section=content", icon: <PenLine size={14} aria-hidden />,
    label: "Site content & branding", labelNe: "साइट सामग्री र ब्रान्डिङ",
    hint: "Ads, welcome, thank-you, footer, logos", hintNe: "विज्ञापन, स्वागत, धन्यवाद, फुटर, लोगो",
  },
  {
    href: "/admin?section=hosts", icon: <Users size={14} aria-hidden />,
    label: "Hosts", labelNe: "होस्टहरू",
    hint: "Create host accounts", hintNe: "होस्ट खाता सिर्जना",
  },
  {
    href: "/admin?section=health", icon: <HeartPulse size={14} aria-hidden />,
    label: "Server health", labelNe: "सर्भर स्वास्थ्य",
    hint: "Memory, database, devices", hintNe: "मेमोरी, डाटाबेस, यन्त्र",
  },
  {
    href: "/admin?section=audit", icon: <ScrollText size={14} aria-hidden />,
    label: "Audit log", labelNe: "लेखा अभिलेख",
    hint: "A receipt for every command", hintNe: "हरेक कमाण्डको रसिद",
  },
  {
    href: "/admin?section=stats", icon: <BarChart3 size={14} aria-hidden />,
    label: "Statistics", labelNe: "तथ्याङ्क",
    hint: "Accuracy and hard questions", hintNe: "शुद्धता र गाह्रा प्रश्न",
  },
]

function AdminFeaturesBar({ lang }: { lang: "en" | "ne" }) {
  return (
    <section
      aria-label={lang === "ne" ? "एडमिन सुविधाहरू" : "Admin features"}
      className="mt-5 rounded-[16px] border border-gold/30 bg-gold/[0.06] p-3"
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="mr-1 rounded-full border border-gold/40 bg-gold/10 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.16em] text-[#8a6a1f]">
          {lang === "ne" ? "एडमिन सुविधा" : "Admin features"}
        </span>
        {ADMIN_FEATURES.map((f) => (
          <a
            key={f.href}
            href={f.href}
            title={lang === "ne" ? f.hintNe : f.hint}
            className="inline-flex items-center gap-1.5 rounded-[10px] border border-border bg-ivory px-3 py-1.5 text-xs font-bold text-ink qs-transition hover:border-leaf/40 hover:bg-soft-green hover:text-leaf"
          >
            <span className="text-leaf">{f.icon}</span>
            {lang === "ne" ? f.labelNe : f.label}
          </a>
        ))}
      </div>
    </section>
  )
}

// ---------------------------------------------------------------- list screen

function EventsList({
  lang, username, platformRole, connected, competitions, error, onRefresh,
}: {
  lang: "en" | "ne"
  username: string
  platformRole: string
  connected: boolean
  competitions: CompetitionSummary[] | null
  error: string | null
  onRefresh: () => void
}) {
  const router = useRouter()
  const [filter, setFilter] = useState<Stage | "all">("all")
  const [createOpen, setCreateOpen] = useState(false)
  const [renameTarget, setRenameTarget] = useState<CompetitionSummary | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<CompetitionSummary | null>(null)

  const storedCode = typeof window !== "undefined" ? window.localStorage.getItem(LS_EVENT_KEY) : null
  const storedEvent = competitions?.find((c) => c.code === storedCode) ?? null
  const liveStored = storedEvent && ["running", "paused"].includes(storedEvent.lifecycle) ? storedEvent : null

  const filtered = useMemo(
    () => (competitions ?? []).filter((c) => filter === "all" || STAGE_OF[c.lifecycle] === filter),
    [competitions, filter]
  )
  const counts = useMemo(() => {
    const m = new Map<Stage, number>()
    for (const c of competitions ?? []) {
      const s = STAGE_OF[c.lifecycle] ?? "setup"
      m.set(s, (m.get(s) ?? 0) + 1)
    }
    return m
  }, [competitions])

  return (
    <div className="flex min-h-screen flex-col bg-paper">
      <AppHeader connected={connected}>
        <Brand />
        <span className="hidden text-xs font-semibold text-secondary-slate sm:inline">{username}</span>
        <nav className="ml-auto flex items-center gap-3">
          <ConnectionPill connected={connected} />
          <LanguageToggle />
          <SignOutButton eventRunning={false} />
        </nav>
      </AppHeader>

      <main className="mx-auto w-full max-w-[1280px] flex-1 px-4 py-8 sm:px-6">
        {/* page heading */}
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-leaf">
              {lang === "ne" ? "एडमिन कन्सोल" : "Admin console"}
            </p>
            <h1 className="font-editorial mt-1 text-3xl font-semibold text-ink">
              {lang === "ne" ? "कार्यक्रमहरू" : "Events"}
            </h1>
            <p className="mt-1 text-xs text-secondary-slate">
              {lang === "ne"
                ? "कार्यक्रम सिर्जना गर्नुहोस्, खोल्नुहोस्, व्यवस्थापन गर्नुहोस् — एउटै ठाउँबाट।"
                : "Create, open and manage your events — all from one place."}
            </p>
          </div>
          <Button className="rounded-[10px]" onClick={() => setCreateOpen(true)}>
            <Plus aria-hidden /> {lang === "ne" ? "नयाँ कार्यक्रम" : "New event"}
          </Button>
        </div>

        {/* admin-only feature row: site content/branding, hosts, health,
            audit, stats — hosts never see this (two-type model) */}
        {(platformRole === "OWNER" || platformRole === "STAFF") && <AdminFeaturesBar lang={lang} />}

        {/* live-event resume banner */}
        {liveStored && (
          <button
            type="button"
            onClick={() => router.push(`/events?event=${liveStored.code}`)}
            className="mt-4 flex w-full items-center justify-between gap-3 rounded-[14px] border border-crimson/40 bg-crimson/10 px-4 py-3 text-left qs-transition hover:bg-crimson/15"
          >
            <span className="flex items-center gap-2.5 text-sm font-semibold text-crimson">
              <Radio size={15} className="animate-pulse" aria-hidden />
              {lang === "ne"
                ? `"${liveStored.name}" अझै चालु छ — सञ्चालक कन्सोलमा फर्कनुहोस्।`
                : `"${liveStored.name}" is still live — return to the console.`}
            </span>
            <ArrowRight size={16} className="shrink-0 text-crimson" aria-hidden />
          </button>
        )}

        {/* toolbar: demo button (left, above the event container) + stage legend */}
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
          <Button
            variant="ghost" size="sm"
            className="rounded-[10px] text-secondary-slate hover:text-ink"
            onClick={() => window.open("/demo", "_blank", "noopener")}
            title={lang === "ne" ? "पूरा प्रणाली कसरी चल्छ — डेमो हेर्नुहोस्" : "See the whole system in motion"}
          >
            <PlayCircle aria-hidden /> {lang === "ne" ? "डेमो" : "Demo"}
          </Button>
          <p className="text-[11px] text-secondary-slate">
            {lang === "ne"
              ? "चरणहरू: तयारी → लबी → चालु → समाप्त → संग्रहित"
              : "Stages: Setup → Lobby → Live → Finished → Archived"}
          </p>
        </div>

        {/* stage filter chips */}
        <div className="mt-3 flex flex-wrap gap-2">
          {(["all", "setup", "lobby", "live", "done", "archived"] as const).map((s) => {
            const on = filter === s
            const count = s === "all" ? (competitions?.length ?? 0) : (counts.get(s) ?? 0)
            return (
              <button
                key={s}
                type="button"
                onClick={() => setFilter(s)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold qs-transition ${
                  on ? "border-ink bg-ink text-paper" : "border-border bg-ivory text-secondary-slate hover:text-ink"
                }`}
              >
                {s === "all"
                  ? (lang === "ne" ? `सबै (${count})` : `All (${count})`)
                  : <>{lang === "ne" ? STAGE_META[s].labelNp : STAGE_META[s].label} ({count})</>}
              </button>
            )
          })}
        </div>

        {/* events grid */}
        <div className="mt-4">
          {error ? (
            <p className="rounded-[14px] border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
              {error}{" "}
              <button type="button" className="underline" onClick={onRefresh}>
                {lang === "ne" ? "फेरि प्रयास" : "Retry"}
              </button>
            </p>
          ) : !competitions ? (
            <StateLoading />
          ) : filtered.length === 0 ? (
            <StateEmpty
              label={lang === "ne" ? "कुनै कार्यक्रम छैन" : "No events yet"}
              hint={
                filter === "all"
                  ? lang === "ne"
                    ? "पहिलो कार्यक्रम सिर्जना गर्नुहोस् — राउन्ड, प्रश्न र नियम त्यसै भित्र बस्छन्।"
                    : "Create your first event — rounds, questions and rules live inside it."
                  : lang === "ne" ? "यो चरणमा कुनै कार्यक्रम छैन।" : "No events in this stage."
              }
            />
          ) : (
            <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {filtered.map((c) => {
                const stage = STAGE_OF[c.lifecycle] ?? "setup"
                const meta = STAGE_META[stage]
                const deletable = !["running", "paused"].includes(c.lifecycle)
                return (
                  <li
                    key={c.id}
                    className="flex flex-col rounded-[18px] border border-border bg-card p-5 qs-card-shadow"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-bold ${meta.chip}`}>
                        {meta.icon} {lang === "ne" ? meta.labelNp : meta.label}
                      </span>
                      <span className="qs-clock font-mono text-[11px] font-bold text-secondary-slate">{c.code}</span>
                    </div>
                    <h3 className="font-editorial mt-2.5 text-lg font-semibold leading-snug text-ink qs-wrap-anywhere">
                      {lang === "ne" && c.nameNp ? c.nameNp : c.name}
                    </h3>
                    <p className="mt-1 text-xs text-secondary-slate">
                      {c.schoolCount} {lang === "ne" ? "विद्यालय" : "schools"} · {c.readyCount} {lang === "ne" ? "तयार" : "ready"}
                      {c.startedAt ? ` · ${new Date(c.startedAt).toLocaleDateString()}` : ""}
                    </p>
                    <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-border pt-3">
                      <Button size="sm" className="rounded-[10px]" onClick={() => router.push(`/events?event=${c.code}`)}>
                        {lang === "ne" ? "खोल्नुहोस्" : "Open"}
                      </Button>
                      <Button
                        size="sm" variant="outline" className="rounded-[10px] px-2"
                        aria-label={lang === "ne" ? "पुनः नामकरण" : "Rename"}
                        onClick={() => setRenameTarget(c)}
                      >
                        <Pencil size={14} aria-hidden />
                      </Button>
                      <Button
                        size="sm" variant="outline"
                        className="rounded-[10px] border-destructive/40 px-2 text-destructive hover:bg-destructive/10"
                        aria-label={lang === "ne" ? "मेट्ने" : "Delete"}
                        disabled={!deletable}
                        title={deletable
                          ? (lang === "ne" ? "स्थायी रूपमा मेट्ने — सबै डाटा जान्छ।" : "Permanently delete — all event data goes with it.")
                          : (lang === "ne" ? "चालु कार्यक्रम मेट्न सकिँदैन — पहिले रोक्नुहोस्।" : "A live event cannot be deleted — abort it first.")}
                        onClick={() => setDeleteTarget(c)}
                      >
                        <Trash2 size={14} aria-hidden />
                      </Button>
                      <span className="ml-auto" />
                      <Button
                        size="sm" variant="ghost" className="rounded-[10px] px-2 text-secondary-slate"
                        aria-label={lang === "ne" ? "सार्वजनिक पर्दा" : "Public display"}
                        onClick={() => window.open(`/display?event=${c.code}`, "_blank", "noopener")}
                      >
                        <MonitorPlay size={14} aria-hidden />
                      </Button>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      </main>

      <AppFooter />

      {/* create dialog */}
      <CreateEventDialog lang={lang} open={createOpen} onOpenChange={setCreateOpen} />

      {/* rename dialog */}
      <RenameEventDialog lang={lang} target={renameTarget} onDone={() => { setRenameTarget(null); onRefresh() }} />

      {/* delete dialog */}
      <DeleteEventDialog lang={lang} target={deleteTarget} onDone={() => { setDeleteTarget(null); onRefresh() }} />
    </div>
  )
}

// ---------------------------------------------------------------- dialogs

function CreateEventDialog({ lang, open, onOpenChange }: { lang: "en" | "ne"; open: boolean; onOpenChange: (v: boolean) => void }) {
  const router = useRouter()
  const [code, setCode] = useState("")
  const [name, setName] = useState("")
  const [nameNp, setNameNp] = useState("")
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  useEffect(() => {
    if (open) { setCode(""); setName(""); setNameNp(""); setErr(null) }
  }, [open])

  async function submit() {
    if (name.trim().length < 3) {
      setErr(lang === "ne" ? "नाम कम्तीमा ३ अक्षरको हुनुपर्छ।" : "Name must be at least 3 characters.")
      return
    }
    setBusy(true)
    try {
      // QA 2026-11-28 P1 fix: apiPost returns the FULL {ok, data} envelope —
      // reading r.code navigated to /events?event=undefined.
      const r = await apiPost<{ ok: boolean; data: { id: string; code: string } }>("/api/competitions", {
        code: code.trim() || undefined,
        name: name.trim(),
        nameNp: nameNp.trim() || undefined,
      })
      const createdCode = r?.data?.code
      toast({ description: lang === "ne" ? "कार्यक्रम सिर्जना भयो।" : "Event created." })
      onOpenChange(false)
      if (createdCode) {
        router.push(`/events?event=${createdCode}`)
      }
      // no code in the envelope (unexpected) — the list's own polling will
      // surface the new event within seconds
    } catch (e) {
      setErr(e instanceof ApiCallError ? e.message : t(lang, "error"))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="rounded-[18px] sm:max-w-[440px]">
        <DialogHeader>
          <DialogTitle className="font-editorial">{lang === "ne" ? "नयाँ कार्यक्रम" : "New event"}</DialogTitle>
          <DialogDescription>
            {lang === "ne"
              ? "७ राउन्डको सामान्य क्विज + र्‍यापिड फायर सँगै सिर्जना हुन्छ।"
              : "Comes with 7 normal-quiz rounds and a Rapid Fire module."}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="ne-name">{lang === "ne" ? "नाम" : "Name"}</Label>
            <Input id="ne-name" value={name} onChange={(e) => setName(e.target.value)} className="rounded-[10px]" placeholder="Inter-School Quiz 2026" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ne-np">{lang === "ne" ? "नाम (नेपाली) — वैकल्पिक" : "Name (Nepali) — optional"}</Label>
            <Input id="ne-np" value={nameNp} onChange={(e) => setNameNp(e.target.value)} className="font-np rounded-[10px]" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ne-code">
              {lang === "ne" ? "कोड — वैकल्पिक" : "Code — optional"}
            </Label>
            <Input
              id="ne-code" value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              className="font-mono rounded-[10px]" maxLength={16}
              placeholder={lang === "ne" ? "खाली छोड्दा आफैँ बन्छ" : "auto-generated when blank"}
            />
            <p className="text-[11px] text-secondary-slate">
              {lang === "ne" ? "A-Z, 0-9, ड्यास — जस्तै NEP-2026-A" : "A-Z, 0-9, dashes — e.g. NEP-2026-A"}
            </p>
          </div>
          {err && <p className="text-sm text-destructive">{err}</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" className="rounded-[10px]" onClick={() => onOpenChange(false)}>
            {lang === "ne" ? "रद्द" : "Cancel"}
          </Button>
          <Button className="rounded-[10px]" disabled={busy} onClick={submit}>
            {busy ? (lang === "ne" ? "सिर्जना हुँदै…" : "Creating…") : (lang === "ne" ? "सिर्जना गर्ने" : "Create")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function RenameEventDialog({ lang, target, onDone }: { lang: "en" | "ne"; target: CompetitionSummary | null; onDone: () => void }) {
  const [name, setName] = useState("")
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  useEffect(() => {
    if (target) { setName(target.name); setErr(null) }
  }, [target])

  async function submit() {
    if (!target) return
    if (name.trim().length < 3) {
      setErr(lang === "ne" ? "नाम कम्तीमा ३ अक्षरको हुनुपर्छ।" : "Name must be at least 3 characters.")
      return
    }
    setBusy(true)
    try {
      await fetch("/api/competitions", {
        method: "PATCH",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id: target.id, name: name.trim() }),
      }).then((r) => r.json())
      toast({ description: t(lang, "saved") })
      onDone()
    } catch {
      setErr(t(lang, "error"))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={!!target} onOpenChange={(v) => !v && onDone()}>
      <DialogContent className="rounded-[18px] sm:max-w-[400px]">
        <DialogHeader>
          <DialogTitle className="font-editorial">{lang === "ne" ? "कार्यक्रम पुनः नामकरण" : "Rename event"}</DialogTitle>
          <DialogDescription>{target?.code}</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="rn-name">{lang === "ne" ? "नाम" : "Name"}</Label>
            <Input id="rn-name" value={name} onChange={(e) => setName(e.target.value)} className="rounded-[10px]" />
          </div>
          {err && <p className="text-sm text-destructive">{err}</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" className="rounded-[10px]" onClick={onDone}>
            {lang === "ne" ? "रद्द" : "Cancel"}
          </Button>
          <Button className="rounded-[10px]" disabled={busy} onClick={submit}>
            {lang === "ne" ? "सुरक्षित गर्ने" : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function DeleteEventDialog({ lang, target, onDone }: { lang: "en" | "ne"; target: CompetitionSummary | null; onDone: () => void }) {
  const [busy, setBusy] = useState(false)

  async function confirmDelete() {
    if (!target) return
    setBusy(true)
    try {
      await fetch("/api/competitions", {
        method: "DELETE",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id: target.id }),
      }).then((r) => r.json()).then((j) => {
        if (j.ok) {
          toast({ description: lang === "ne" ? "कार्यक्रम मेटियो।" : "Event deleted." })
          onDone()
        } else {
          toast({ variant: "destructive", description: j?.error?.message ?? t(lang, "error") })
          onDone()
        }
      })
    } catch {
      toast({ variant: "destructive", description: t(lang, "error") })
      onDone()
    } finally {
      setBusy(false)
    }
  }

  return (
    <AlertDialog open={!!target} onOpenChange={(v) => !v && onDone()}>
      <AlertDialogContent className="rounded-[18px]">
        <AlertDialogHeader>
          <AlertDialogTitle className="font-editorial">
            {lang === "ne" ? "यो कार्यक्रम मेट्ने?" : "Delete this event?"}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {lang === "ne"
              ? `"${target?.name ?? ""}" र यसका सबै राउन्ड, प्रश्न, विद्यालय र नतिजा स्थायी रूपमा मेटिन्छन्। यो फिर्ता गर्न सकिँदैन।`
              : `"${target?.name ?? ""}" and all of its rounds, questions, schools and results are permanently deleted. This cannot be undone.`}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel className="rounded-[10px]">{lang === "ne" ? "रद्द" : "Cancel"}</AlertDialogCancel>
          <AlertDialogAction
            className="rounded-[10px] bg-destructive text-white hover:bg-destructive/90"
            disabled={busy}
            onClick={(e) => { e.preventDefault(); void confirmDelete() }}
          >
            {busy ? (lang === "ne" ? "मेटिँदै…" : "Deleting…") : (lang === "ne" ? "हो, मेट्ने" : "Yes, delete")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

// ---------------------------------------------------------------- signed-out screen

/** An unauthenticated visitor landed on /events: the friendly crew-area card. */
function SignedOutScreen({ lang }: { lang: "en" | "ne" }) {
  const [doorOk, setDoorOk] = useState(true)
  useEffect(() => {
    let alive = true
    const probe = () =>
      fetch("/api/auth/door", { cache: "no-store" })
        .then((r) => r.json())
        .then(() => { if (alive) setDoorOk(true) })
        .catch(() => { if (alive) setDoorOk(false) })
    probe()
    const id = setInterval(probe, 10_000)
    return () => { alive = false; clearInterval(id) }
  }, [])
  return (
    <div className="flex min-h-screen flex-col bg-paper">
      <AppHeader connected={doorOk}>
        <Brand />
        <span className="ml-auto" />
        <ConnectionPill connected={doorOk} />
      </AppHeader>
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center px-4 py-12 text-center">
        <span className="flex h-14 w-14 items-center justify-center rounded-full border border-gold/40 bg-gold/10 text-[#8a6a1f]">
          <MapPinned size={24} aria-hidden />
        </span>
        <h1 className="font-editorial mt-4 text-xl font-semibold tracking-tight text-ink">
          {lang === "ne" ? "यो एडमिन क्षेत्र हो" : "This is admin territory"}
        </h1>
        <p className="mt-2 text-sm leading-6 text-secondary-slate">
          {lang === "ne"
            ? "कार्यक्रमहरू एडमिनले चलाउँछन्। सहभागीहरू पहुँच कोडले /join बाट सामेल हुनुहोस्।"
            : "Events are run by the admin. Participants join with their access code at /join."}
        </p>
        <div className="mt-6 flex flex-col items-center gap-3">
          <Button asChild className="rounded-[10px]">
            <a href="/login">
              <LogIn aria-hidden /> {lang === "ne" ? "एडमिन साइन इन" : "Admin sign in"}
            </a>
          </Button>
          <Button asChild variant="outline" className="rounded-[10px]">
            <a href="/join">
              <GraduationCap aria-hidden /> {lang === "ne" ? "सहभागी प्रवेश" : "Participant entry"}
            </a>
          </Button>
          <a href="/" className="qs-transition text-[11px] font-semibold text-secondary-slate hover:text-ink">
            {lang === "ne" ? "← सार्वजनिक पृष्ठ" : "← Public page"}
          </a>
        </div>
      </main>
      <AppFooter />
    </div>
  )
}

// useSearchParams() requires a Suspense boundary during static prerender.
export default function EventsPage() {
  return (
    <Suspense fallback={<StateLoading />}>
      <EventsConsole />
    </Suspense>
  )
}
