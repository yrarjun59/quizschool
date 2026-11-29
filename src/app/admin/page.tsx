"use client"

import { Suspense, useCallback, useEffect, useState } from "react"
import { useSearchParams } from "next/navigation"
import { AppHeader, AppFooter, Brand, LanguageToggle, ConnectionPill } from "@/components/shell"
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog"
import { StateLoading, StateError } from "@/components/states"
import { apiGet, ApiCallError } from "@/lib/client/api"
import { useLang, useMe, usePolling } from "@/lib/client/hooks"
import { useRoleRedirect } from "@/lib/client/use-role-redirect"
import { StatsDashboard } from "@/components/stats-dashboard"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Skeleton } from "@/components/ui/skeleton"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { toast } from "@/hooks/use-toast"
import {
  ScrollText, HeartPulse, Search, ChevronLeft, ChevronRight, RefreshCcw,
  CheckCircle2, XCircle, AlertTriangle, Cpu, Database, MonitorSmartphone,
  Timer, ShieldAlert, Activity, BarChart3, LayoutDashboard, Menu,
  PenLine, Save, Loader2, Users, Plus, KeyRound, Trash2, Copy,
} from "lucide-react"

// -----------------------------------------------------------------------
// Admin workspace: sidebar sections — Overview | Health | Audit | Stats | Content.
// Owner/Host only; read-only for health/audit/stats. The sidebar collapses
// to a top tab row on phones.
// -----------------------------------------------------------------------

interface AuditRow {
  id: string
  competitionId: string | null
  actorUserId: string | null
  actorName: string | null
  actorUsername: string | null
  action: string
  entity: string | null
  detail: Record<string, unknown>
  ok: boolean
  createdAt: string
}

interface AuditPage {
  rows: AuditRow[]
  total: number
  page: number
  pageSize: number
  pageCount: number
  actions: { action: string; count: number }[]
  actors: { actorUserId: string; username: string | null; count: number }[]
}

interface HealthState {
  status: "ok" | "degraded" | "down"
  observedAt: string
  uptimeSeconds: number
  process: { rssMb: number; heapUsedMb: number; heapTotalMb: number; externalMb: number; nodeVersion: string }
  system: { totalMemMb: number; freeMemMb: number; loadAvg1: number; loadAvg5: number; loadAvg15: number; platform: string }
  db: { ok: boolean; latencyMs: number | null; auditEntries: number; competitions: number; schools: number; questions: number }
  devices: { total: number; active: number; recentHeartbeat5m: number }
  errors: { last24h: number; last1h: number; ratePerHourLast24h: number }
  warnings: string[]
}

/** Bilingual public site copy — mirrors the GET/PUT /api/site payload. */
interface SiteBilingual {
  en: string
  ne: string
}

interface SiteContentValue {
  heroTitle: SiteBilingual
  heroSub: SiteBilingual
  welcomeMessage: SiteBilingual
  adLine: SiteBilingual
  adEnabled: boolean
  /** advertiser logo (single string, NOT bilingual) — shown beside the
   *  advertisement line on the welcome + event-ended screens */
  adLogoUrl: string
  podiumCount: number
  /** thank-you copy on the ending screens + under the winners podium */
  thankYouLine: SiteBilingual
  /** header brand logo ("" = built-in NepalGlobeLogo) */
  headerLogoUrl: string
  /** footer credit logo ("" = built-in Barna book mark) */
  footerLogoUrl: string
  footerLine: SiteBilingual
  joinLine: SiteBilingual
}

/** the single-string logo fields — plain strings, edited through dedicated
 *  inputs, never through the per-language field list */
type SiteLogoField = "adLogoUrl" | "headerLogoUrl" | "footerLogoUrl"

type SiteTextField = keyof Omit<SiteContentValue, "adEnabled" | "podiumCount" | SiteLogoField>

const SITE_TEXT_FIELDS: { key: SiteTextField; en: string; ne: string; long?: boolean }[] = [
  { key: "heroTitle", en: "Hero title (the ONE landing line)", ne: "शीर्षक (ल्यान्डिङको एउटै लाइन)" },
  { key: "heroSub", en: "Hero subtitle (small line under the landing hero)", ne: "उपशीर्षक (ल्यान्डिङ हिरो मुनिको सानो पङ्क्ति)", long: true },
  { key: "welcomeMessage", en: "Welcome message (projector welcome screen, before start)", ne: "स्वागत सन्देश (प्रोजेक्टर स्वागत स्क्रिन, सुरु हुनु अघि)", long: true },
  { key: "adLine", en: "Advertisement line (landing strip + welcome + ending screens, with the advertiser logo)", ne: "विज्ञापन पङ्क्ति (ल्यान्डिङ पट्टी + स्वागत + समाप्ति स्क्रिन, विज्ञापक लोगोसँगै)" },
  { key: "thankYouLine", en: "Thank-you message (ending screen + under the winners podium)", ne: "धन्यवाद सन्देश (समाप्ति स्क्रिन + विजेता पोडियममुनि)", long: true },
  { key: "joinLine", en: "Join prompt (landing CTA)", ne: "सामेल हुने सन्देश (CTA)" },
  { key: "footerLine", en: "Footer line", ne: "फुटर पङ्क्ति" },
]

/** The editable logo URLs (single strings, not bilingual). */
const SITE_LOGO_FIELDS: { key: SiteLogoField; en: string; ne: string; hint: string; hintNe: string }[] = [
  {
    key: "headerLogoUrl",
    en: "Header logo URL", ne: "हेडर लोगो URL",
    hint: "Replaces the built-in globe mark in headers (landing, login, app).",
    hintNe: "हेडरहरूमा बनिएको ग्लोब चिन्हको सट्टा।",
  },
  {
    key: "footerLogoUrl",
    en: "Footer logo URL", ne: "फुटर लोगो URL",
    hint: "Replaces the built-in Barna book mark in footers.",
    hintNe: "फुटरहरूमा बनिएको बर्ना चिन्हको सट्टा।",
  },
  {
    key: "adLogoUrl",
    en: "Advertiser logo URL", ne: "विज्ञापक लोगो URL",
    hint: "Shown beside the advertisement line on the welcome + ending screens.",
    hintNe: "स्वागत + समाप्ति स्क्रिनमा विज्ञापन पङ्क्तिसँगै देखिन्छ।",
  },
]

type Section = "overview" | "health" | "audit" | "stats" | "content" | "hosts"

function fmtUptime(sec: number): string {
  const d = Math.floor(sec / 86400)
  const h = Math.floor((sec % 86400) / 3600)
  const m = Math.floor((sec % 3600) / 60)
  if (d > 0) return `${d}d ${h}h ${m}m`
  if (h > 0) return `${h}h ${m}m`
  return `${m}m ${sec % 60}s`
}

export default function AdminPage() {
  // useSearchParams() requires a Suspense boundary during static prerender
  return (
    <Suspense fallback={<StateLoading />}>
      <AdminWorkspace />
    </Suspense>
  )
}

const SECTION_IDS: Section[] = ["overview", "health", "audit", "stats", "content", "hosts"]

function AdminWorkspace() {
  const { lang } = useLang()
  const me = useMe()
  // deep-link support: /admin?section=content (the events dashboard's
  // admin-features bar links straight into each section)
  const sectionQuery = useSearchParams()
  const [section, setSection] = useState<Section>(() => {
    const s = sectionQuery.get("section")
    return (SECTION_IDS as string[]).includes(s ?? "") ? (s as Section) : "overview"
  })
  const [sidebarOpen, setSidebarOpen] = useState(false)

  // -------- shared health polling (drives overview + health sections)
  const healthPoll = usePolling(
    useCallback(() => apiGet<HealthState>("/api/admin/health"), []),
    { intervalMs: 10000 }
  )
  const health = healthPoll.data

  // -------- event selection (stats is event-scoped)
  const [events, setEvents] = useState<{ id: string; code: string; name: string }[]>([])
  const [eventId, setEventId] = useState("")
  useEffect(() => {
    apiGet<{ competitions: { id: string; code: string; name: string }[] }>("/api/competitions")
      .then((r) => {
        setEvents(r.competitions ?? [])
        if (r.competitions?.length) setEventId((cur) => cur || r.competitions[0].id)
      })
      .catch(() => setEvents([]))
  }, [])

  // -------- site content editor state (public landing copy via /api/site)
  const [site, setSite] = useState<SiteContentValue | null>(null)
  const [siteDraft, setSiteDraft] = useState<SiteContentValue | null>(null)
  const [siteErr, setSiteErr] = useState<string | null>(null)
  const [siteBusy, setSiteBusy] = useState(false)
  const [siteForbidden, setSiteForbidden] = useState(false)

  const loadSite = useCallback(() => {
    apiGet<{ content: SiteContentValue }>("/api/site")
      .then((r) => { setSite(r.content); setSiteDraft(r.content); setSiteErr(null) })
      .catch((e) => setSiteErr(e instanceof ApiCallError ? e.message : "Failed to load site content"))
  }, [])

  useEffect(() => { loadSite() }, [loadSite])

  // -------- audit browsing state
  const [search, setSearch] = useState("")
  const [action, setAction] = useState("")
  const [okFilter, setOkFilter] = useState("")
  const [page, setPage] = useState(1)
  const [detail, setDetail] = useState<AuditRow | null>(null)
  const [audit, setAudit] = useState<AuditPage | null>(null)
  const [auditErr, setAuditErr] = useState<string | null>(null)

  const queryStr = new URLSearchParams({
    ...(search ? { search } : {}),
    ...(action ? { action } : {}),
    ...(okFilter ? { ok: okFilter } : {}),
    page: String(page),
    pageSize: "25",
  }).toString()

  const loadAudit = useCallback(() => {
    apiGet<AuditPage>(`/api/admin/audit?${queryStr}`)
      .then((r) => { setAudit(r); setAuditErr(null) })
      .catch((e) => setAuditErr(e instanceof ApiCallError ? e.message : "Failed to load audit log"))
  }, [queryStr])

  useEffect(() => {
    if (section === "audit" || section === "overview") loadAudit()
  }, [loadAudit, section])

  const { loading } = useRoleRedirect({
    me,
    redirectTo: () => {
      if (!me) return "/"
      if (me !== "loading" && me.platformRole === "SCHOOL") return "/lobby"
      // 2026-12-02 two-type model: /admin is the ADMIN workspace — platform
      // hosts run events on /events and hold none of these admin features
      if (me !== "loading" && me.platformRole === "HOST") return "/events"
      return null
    },
  })

  if (loading || me === "loading" || !me) return <StateLoading />

  // the admin seat only — platform hosts were redirected above
  const isAdmin = me.platformRole === "OWNER" || me.platformRole === "STAFF"
  if (!isAdmin) {
    return (
      <div className="flex min-h-screen flex-col bg-paper">
        <AppHeader connected><Brand /><nav className="ml-auto"><LanguageToggle /></nav></AppHeader>
        <main className="flex flex-1 items-center justify-center px-4">
          <StateError message={lang === "ne" ? "प्रशासक मात्र पहुँच गर्न सक्छन्।" : "Admin access only."} />
        </main>
        <AppFooter />
      </div>
    )
  }

  // -------- site content editor helpers (GET /api/site is public so the
  // form always loads; saving requires the admin — a 403 flips siteForbidden)
  const siteLocked = siteForbidden
  const siteDirty = !!site && !!siteDraft && (
    siteDraft.adEnabled !== site.adEnabled ||
    siteDraft.podiumCount !== site.podiumCount ||
    SITE_LOGO_FIELDS.some((f) => siteDraft[f.key] !== site[f.key]) ||
    SITE_TEXT_FIELDS.some((f) => siteDraft[f.key].en !== site[f.key].en || siteDraft[f.key].ne !== site[f.key].ne)
  )

  const setSiteText = (key: SiteTextField, l: "en" | "ne", v: string) => {
    setSiteDraft((cur) => {
      if (!cur) return cur
      const next: SiteContentValue = { ...cur }
      next[key] = l === "en" ? { en: v, ne: cur[key].ne } : { en: cur[key].en, ne: v }
      return next
    })
  }

  const saveSite = async () => {
    if (!site || !siteDraft || siteBusy) return
    const patch: Record<string, unknown> = {}
    for (const f of SITE_TEXT_FIELDS) {
      if (siteDraft[f.key].en !== site[f.key].en || siteDraft[f.key].ne !== site[f.key].ne) {
        patch[f.key] = { en: siteDraft[f.key].en.trim(), ne: siteDraft[f.key].ne.trim() }
      }
    }
    if (siteDraft.adEnabled !== site.adEnabled) patch.adEnabled = siteDraft.adEnabled
    if (siteDraft.podiumCount !== site.podiumCount) patch.podiumCount = siteDraft.podiumCount
    for (const f of SITE_LOGO_FIELDS) {
      if (siteDraft[f.key] !== site[f.key]) patch[f.key] = siteDraft[f.key].trim()
    }
    if (Object.keys(patch).length === 0) return
    setSiteBusy(true)
    try {
      const res = await fetch("/api/site", {
        method: "PUT",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(patch),
      })
      const j = (await res.json().catch(() => null)) as
        | { ok?: boolean; content?: SiteContentValue; error?: { code: string; message: string } }
        | null
      if (!res.ok || !j?.content) {
        if (res.status === 401 || res.status === 403) setSiteForbidden(true)
        throw new Error(j?.error?.message ?? (lang === "ne" ? "अद्यावधिक गर्न सकिएन।" : "Could not save the changes."))
      }
      setSite(j.content)
      setSiteDraft(j.content)
      toast({ description: lang === "ne" ? "सार्वजनिक पेज अद्यावधिक भयो" : "Public page updated" })
    } catch (e) {
      toast({
        variant: "destructive",
        description: e instanceof Error ? e.message : (lang === "ne" ? "अनजान त्रुटि भयो।" : "Unexpected error."),
      })
    } finally {
      setSiteBusy(false)
    }
  }

  const nav: { id: Section; label: string; labelNe: string; hint?: string; hintNe?: string; icon: React.ReactNode }[] = [
    { id: "overview", label: "Overview", labelNe: "समीक्षा", icon: <LayoutDashboard size={15} aria-hidden /> },
    { id: "health", label: "Server health", labelNe: "सर्भर स्वास्थ्य", icon: <HeartPulse size={15} aria-hidden /> },
    { id: "audit", label: "Audit log", labelNe: "लेखा अभिलेख", icon: <ScrollText size={15} aria-hidden /> },
    { id: "stats", label: "Statistics", labelNe: "तथ्याङ्क", icon: <BarChart3 size={15} aria-hidden /> },
    {
      id: "content", label: "Site content", labelNe: "साइट सामग्री",
      hint: "Ads, welcome, thank-you, footer, logos.", hintNe: "विज्ञापन, स्वागत, धन्यवाद, फुटर, लोगो।",
      icon: <PenLine size={15} aria-hidden />,
    },
    {
      id: "hosts", label: "Hosts & accounts", labelNe: "होस्ट र खाताहरू",
      hint: "Create host accounts.", hintNe: "होस्ट खाता सिर्जना।",
      icon: <Users size={15} aria-hidden />,
    },
  ]

  const statusColor = health?.status === "ok"
    ? "border-leaf/40 bg-soft-green text-leaf"
    : health?.status === "degraded"
      ? "border-gold/50 bg-gold/10 text-[#8a6a1f]"
      : "border-destructive/40 bg-destructive/10 text-destructive"

  const SidebarNav = (
    <nav className="space-y-1" aria-label={lang === "ne" ? "प्रशासक खण्डहरू" : "Admin sections"}>
      {nav.map((n) => (
        <button
          key={n.id}
          type="button"
          onClick={() => { setSection(n.id); setSidebarOpen(false) }}
          aria-current={section === n.id ? "page" : undefined}
          className={`flex w-full items-center gap-2.5 rounded-[10px] px-3 py-2.5 text-left text-sm font-semibold qs-transition ${
            section === n.id
              ? "bg-soft-green text-leaf"
              : "text-secondary-slate hover:bg-ivory hover:text-ink"
          }`}
        >
          {n.icon}
          <span className="min-w-0 flex-1">
            <span className="block truncate">{lang === "ne" ? n.labelNe : n.label}</span>
            {(n.hint || n.hintNe) && (
              <span className="mt-0.5 block truncate text-[10px] font-medium leading-tight opacity-75">
                {lang === "ne" ? n.hintNe : n.hint}
              </span>
            )}
          </span>
        </button>
      ))}
      <div className="mt-4 rounded-[12px] border border-border bg-ivory p-3">
        <Label htmlFor="a-event" className="text-[10px] uppercase tracking-wide text-secondary-slate">
          {lang === "ne" ? "कार्यक्रम" : "Event"}
        </Label>
        <select
          id="a-event"
          value={eventId}
          onChange={(e) => setEventId(e.target.value)}
          className="mt-1.5 h-8 w-full rounded-[8px] border border-input bg-card px-2 text-xs"
        >
          {events.length === 0 && <option value="">—</option>}
          {events.map((e) => (
            <option key={e.id} value={e.id}>{e.code} · {e.name.slice(0, 24)}</option>
          ))}
        </select>
        {eventId && (
          <a
            href="/events"
            className="mt-2 block text-[11px] font-semibold text-leaf underline-offset-2 hover:underline"
          >
            {lang === "ne" ? "कार्यक्रमहरू" : "Events"} →
          </a>
        )}
      </div>
    </nav>
  )

  return (
    <div className="flex min-h-screen flex-col bg-paper">
      <AppHeader connected={healthPoll.connected}>
        <Brand />
        <div className="ml-auto flex items-center gap-3">
          <ConnectionPill connected={healthPoll.connected} />
          <LanguageToggle />
        </div>
      </AppHeader>

      {/* mobile section switcher */}
      <div className="border-b border-border bg-ivory lg:hidden">
        <button
          type="button"
          onClick={() => setSidebarOpen(!sidebarOpen)}
          className="flex w-full items-center gap-2 px-4 py-2.5 text-sm font-semibold text-ink"
          aria-expanded={sidebarOpen}
        >
          <Menu size={16} aria-hidden />
          {lang === "ne" ? nav.find((n) => n.id === section)?.labelNe : nav.find((n) => n.id === section)?.label}
        </button>
        {sidebarOpen && <div className="px-4 pb-3">{SidebarNav}</div>}
      </div>

      <div className="mx-auto flex w-full max-w-[1280px] flex-1 gap-6 px-4 py-6 sm:px-6">
        {/* sidebar (desktop) */}
        <aside className="hidden w-56 shrink-0 lg:block" aria-label="Sidebar">
          {SidebarNav}
        </aside>

        {/* main column */}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-leaf">
                {lang === "ne" ? "प्रशासक कार्यक्षेत्र" : "Admin workspace"}
              </p>
              <h1 className="font-editorial mt-1 text-3xl font-semibold text-ink">
                {lang === "ne" ? nav.find((n) => n.id === section)?.labelNe : nav.find((n) => n.id === section)?.label}
              </h1>
            </div>
            <Button
              variant="outline" className="rounded-[10px]"
              onClick={() => {
                healthPoll.refresh()
                if (section === "audit" || section === "overview") loadAudit()
                if (section === "content" && !siteDirty) loadSite()
              }}
            >
              <RefreshCcw aria-hidden /> {lang === "ne" ? "ताजा" : "Refresh"}
            </Button>
          </div>

          {/* ================= OVERVIEW ================= */}
          {section === "overview" && (
            <div className="mt-6 space-y-5">
              {/* quick health strip */}
              <div className={`rounded-[16px] border p-4 ${statusColor}`}>
                <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
                  <span className="flex items-center gap-2 text-lg font-bold capitalize">
                    {health?.status === "ok" ? <CheckCircle2 size={20} aria-hidden /> : <AlertTriangle size={20} aria-hidden />}
                    {health?.status ?? "…"}
                  </span>
                  <span className="flex items-center gap-1.5 text-xs font-semibold opacity-80">
                    <Timer size={12} aria-hidden /> {health ? fmtUptime(health.uptimeSeconds) : "—"}
                  </span>
                  <span className="flex items-center gap-1.5 text-xs font-semibold opacity-80">
                    <Cpu size={12} aria-hidden /> {health?.process.rssMb ?? "—"} MB RSS
                  </span>
                  <span className="flex items-center gap-1.5 text-xs font-semibold opacity-80">
                    <Database size={12} aria-hidden /> {health?.db.latencyMs ?? "—"} ms
                  </span>
                  <span className="flex items-center gap-1.5 text-xs font-semibold opacity-80">
                    <MonitorSmartphone size={12} aria-hidden /> {health?.devices.recentHeartbeat5m ?? 0}/{health?.devices.total ?? 0}
                  </span>
                  <span className="flex items-center gap-1.5 text-xs font-semibold opacity-80">
                    <ShieldAlert size={12} aria-hidden /> {health?.errors.last1h ?? 0} {lang === "ne" ? "त्रुटि/घण्टा" : "errors/1h"}
                  </span>
                </div>
                {health && health.warnings.length > 0 && (
                  <ul className="mt-2 space-y-1 border-t border-current/20 pt-2 text-xs font-semibold">
                    {health.warnings.map((w) => <li key={w}>⚠ {w}</li>)}
                  </ul>
                )}
              </div>

              {/* latest audit events */}
              <div className="overflow-x-auto rounded-[16px] border border-border bg-card">
                <div className="flex items-center justify-between px-4 py-3">
                  <p className="flex items-center gap-2 text-sm font-bold text-ink">
                    <ScrollText size={15} className="text-leaf" aria-hidden />
                    {lang === "ne" ? "ताजा घटनाहरू" : "Latest events"}
                  </p>
                  <button
                    type="button"
                    onClick={() => setSection("audit")}
                    className="text-xs font-semibold text-leaf underline-offset-2 hover:underline"
                  >
                    {lang === "ne" ? "सबै हेर्नुहोस्" : "View all"} →
                  </button>
                </div>
                <table className="w-full text-sm">
                  <tbody>
                    {(audit?.rows ?? []).slice(0, 8).map((r) => (
                      <tr
                        key={r.id}
                        className="cursor-pointer border-t border-border/60 hover:bg-ivory"
                        onClick={() => setDetail(r)}
                      >
                        <td className="py-2 pl-4 pr-3 font-mono text-xs text-secondary-slate whitespace-nowrap">
                          {new Date(r.createdAt).toLocaleTimeString()}
                        </td>
                        <td className="py-2.5 pr-3 font-mono text-xs">{r.action}</td>
                        <td className="py-2.5 pr-3 text-xs text-secondary-slate">{r.actorUsername ?? "—"}</td>
                        <td className="py-2.5 pr-4">
                          {r.ok
                            ? <CheckCircle2 size={14} className="text-leaf" aria-label="ok" />
                            : <XCircle size={14} className="text-destructive" aria-label="failed" />}
                        </td>
                      </tr>
                    ))}
                    {(audit?.rows ?? []).length === 0 && (
                      <tr><td className="py-5 pl-4 text-sm text-secondary-slate">{lang === "ne" ? "कुनै घटना छैन।" : "No events."}</td></tr>
                    )}
                  </tbody>
                </table>
              </div>

              {/* shortcuts */}
              <div className="grid gap-3 sm:grid-cols-3">
                {[
                  { id: "audit" as Section, icon: <ScrollText size={16} aria-hidden />, t: lang === "ne" ? "लेखा अभिलेख हेर्नुहोस्" : "Browse the audit log", h: lang === "ne" ? "हरेक कमाण्डको रसिद।" : "A receipt for every command." },
                  { id: "stats" as Section, icon: <BarChart3 size={16} aria-hidden />, t: lang === "ne" ? "तथ्याङ्क हेर्नुहोस्" : "View statistics", h: lang === "ne" ? "टिम शुद्धता र गाह्रा प्रश्न।" : "Team accuracy and hard questions." },
                  { id: "health" as Section, icon: <HeartPulse size={16} aria-hidden />, t: lang === "ne" ? "सर्भर निगरानी" : "Server monitoring", h: lang === "ne" ? "मेमोरी, डाटाबेस, यन्त्र।" : "Memory, database, devices." },
                  { id: "content" as Section, icon: <PenLine size={16} aria-hidden />, t: lang === "ne" ? "साइट सामग्री" : "Edit site content", h: lang === "ne" ? "सार्वजनिक पेजका सामग्री।" : "Public page copy — hero, welcome, join." },
                ].map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setSection(c.id)}
                    className="rounded-[16px] border border-border bg-card p-4 text-left qs-transition hover:border-leaf/40 hover:bg-soft-green/30"
                  >
                    <span className="text-leaf">{c.icon}</span>
                    <p className="mt-2 text-sm font-bold text-ink">{c.t}</p>
                    <p className="mt-1 text-xs text-secondary-slate">{c.h}</p>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* ================= HEALTH ================= */}
          {section === "health" && (
            !health ? (
              <div className="mt-6"><StateLoading /></div>
            ) : (
              <div className="mt-6 space-y-3">
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <div className={`rounded-[16px] border p-4 ${statusColor}`}>
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold uppercase tracking-wide">{lang === "ne" ? "समग्र अवस्था" : "Overall"}</span>
                      {health.status === "ok" ? <CheckCircle2 size={18} aria-hidden /> : <AlertTriangle size={18} aria-hidden />}
                    </div>
                    <p className="mt-2 text-2xl font-bold capitalize">{health.status}</p>
                    <p className="mt-1 flex items-center gap-1 text-[11px] opacity-80">
                      <Timer size={11} aria-hidden /> {fmtUptime(health.uptimeSeconds)}
                    </p>
                  </div>
                  <div className="rounded-[16px] border border-border bg-card p-4">
                    <div className="flex items-center justify-between text-secondary-slate">
                      <span className="text-[11px] font-bold uppercase tracking-wide">{lang === "ne" ? "मेमोरी" : "Memory"}</span>
                      <Cpu size={16} aria-hidden />
                    </div>
                    <p className="mt-2 text-2xl font-bold text-ink">
                      {health.process.rssMb}<span className="text-sm font-normal text-secondary-slate"> / {health.system.totalMemMb} MB</span>
                    </p>
                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-muted-sand">
                      <div
                        className={`h-full rounded-full ${health.process.rssMb / health.system.totalMemMb > 0.75 ? "bg-destructive" : "bg-leaf"}`}
                        style={{ width: `${Math.min(100, (health.process.rssMb / health.system.totalMemMb) * 100)}%` }}
                      />
                    </div>
                    <p className="mt-1.5 text-[11px] text-secondary-slate">
                      heap {health.process.heapUsedMb}/{health.process.heapTotalMb} MB · free {health.system.freeMemMb} MB
                    </p>
                  </div>
                  <div className="rounded-[16px] border border-border bg-card p-4">
                    <div className="flex items-center justify-between text-secondary-slate">
                      <span className="text-[11px] font-bold uppercase tracking-wide">{lang === "ne" ? "डाटाबेस" : "Database"}</span>
                      <Database size={16} aria-hidden />
                    </div>
                    <p className="mt-2 text-2xl font-bold text-ink">
                      {health.db.latencyMs !== null ? `${health.db.latencyMs}` : "—"}<span className="text-sm font-normal text-secondary-slate"> ms</span>
                    </p>
                    <p className="mt-1.5 text-[11px] text-secondary-slate">
                      {health.db.competitions} {lang === "ne" ? "कार्यक्रम" : "events"} · {health.db.schools} {lang === "ne" ? "विद्यालय" : "schools"} · {health.db.questions} {lang === "ne" ? "प्रश्न" : "questions"}
                    </p>
                  </div>
                  <div className="rounded-[16px] border border-border bg-card p-4">
                    <div className="flex items-center justify-between text-secondary-slate">
                      <span className="text-[11px] font-bold uppercase tracking-wide">{lang === "ne" ? "यन्त्र / त्रुटि" : "Devices / errors"}</span>
                      <MonitorSmartphone size={16} aria-hidden />
                    </div>
                    <p className="mt-2 text-2xl font-bold text-ink">
                      {health.devices.recentHeartbeat5m}<span className="text-sm font-normal text-secondary-slate"> / {health.devices.total} {lang === "ne" ? "अनलाइन" : "online"}</span>
                    </p>
                    <p className="mt-1.5 flex items-center gap-1 text-[11px] text-secondary-slate">
                      <ShieldAlert size={11} aria-hidden />
                      {health.errors.last1h} {lang === "ne" ? "त्रुटि (१ घण्टा)" : "errors (1h)"} · {health.errors.last24h} (24h)
                    </p>
                  </div>
                </div>

                <div className="grid gap-3 lg:grid-cols-3">
                  <div className="rounded-[16px] border border-border bg-card p-4 lg:col-span-2">
                    <p className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wide text-secondary-slate">
                      <Activity size={13} aria-hidden /> {lang === "ne" ? "प्रणाली लोड" : "System load"}
                    </p>
                    <div className="mt-3 grid grid-cols-3 gap-3 text-center">
                      {[
                        { label: "1 min", value: health.system.loadAvg1 },
                        { label: "5 min", value: health.system.loadAvg5 },
                        { label: "15 min", value: health.system.loadAvg15 },
                      ].map((l) => (
                        <div key={l.label} className="rounded-[10px] bg-ivory px-2 py-2.5">
                          <p className="font-editorial text-xl font-bold text-ink">{l.value}</p>
                          <p className="text-[10px] uppercase tracking-wide text-secondary-slate">{l.label}</p>
                        </div>
                      ))}
                    </div>
                    <p className="mt-2 text-[11px] text-secondary-slate">{health.system.platform} · {health.process.nodeVersion}</p>
                  </div>
                  <div className={`rounded-[16px] border p-4 ${health.warnings.length ? "border-gold/50 bg-gold/10" : "border-border bg-card"}`}>
                    <p className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wide text-secondary-slate">
                      <AlertTriangle size={13} aria-hidden /> {lang === "ne" ? "चेतावनी" : "Warnings"}
                    </p>
                    {health.warnings.length === 0 ? (
                      <p className="mt-3 text-sm font-semibold text-leaf">
                        {lang === "ne" ? "कुनै चेतावनी छैन — सबै ठीक छ।" : "No warnings — all clear."}
                      </p>
                    ) : (
                      <ul className="mt-3 space-y-1.5">
                        {health.warnings.map((w) => (
                          <li key={w} className="text-xs font-semibold leading-5 text-[#8a6a1f]">{w}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              </div>
            )
          )}

          {/* ================= AUDIT ================= */}
          {section === "audit" && (
            <div className="mt-6">
              <div className="grid gap-3 rounded-[16px] border border-border bg-card p-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="space-y-1.5">
                  <Label htmlFor="a-search">{lang === "ne" ? "खोज" : "Search"}</Label>
                  <div className="relative">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-secondary-slate/60" size={14} aria-hidden />
                    <Input
                      id="a-search"
                      value={search}
                      onChange={(e) => { setSearch(e.target.value); setPage(1) }}
                      onKeyDown={(e) => { if (e.key === "Enter") { setPage(1); loadAudit() } }}
                      placeholder={lang === "ne" ? "कार्य, वस्तु, विवरण …" : "action, entity, detail …"}
                      className="h-9 rounded-[10px] bg-ivory pl-8 text-sm"
                    />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="a-action">{lang === "ne" ? "कार्य" : "Action"}</Label>
                  <select
                    id="a-action"
                    value={action}
                    onChange={(e) => { setAction(e.target.value); setPage(1) }}
                    className="h-9 w-full rounded-[10px] border border-input bg-ivory px-2 text-sm"
                  >
                    <option value="">{lang === "ne" ? "सबै कार्य" : "All actions"}</option>
                    {(audit?.actions ?? []).map((a) => (
                      <option key={a.action} value={a.action}>{a.action} ({a.count})</option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="a-ok">{lang === "ne" ? "नतिजा" : "Outcome"}</Label>
                  <select
                    id="a-ok"
                    value={okFilter}
                    onChange={(e) => { setOkFilter(e.target.value); setPage(1) }}
                    className="h-9 w-full rounded-[10px] border border-input bg-ivory px-2 text-sm"
                  >
                    <option value="">{lang === "ne" ? "सबै" : "All"}</option>
                    <option value="true">{lang === "ne" ? "सफल" : "Success only"}</option>
                    <option value="false">{lang === "ne" ? "असफल" : "Failures only"}</option>
                  </select>
                </div>
                <div className="flex items-end">
                  <Button
                    variant="outline" className="h-9 w-full rounded-[10px]"
                    onClick={() => { setPage(1); loadAudit(); toast({ description: lang === "ne" ? "ताजा गरियो" : "Refreshed" }) }}
                  >
                    <RefreshCcw size={13} aria-hidden /> {lang === "ne" ? "फिल्टर लागू" : "Apply filters"}
                  </Button>
                </div>
              </div>

              {auditErr ? (
                <div className="mt-3"><StateError message={auditErr} retry={loadAudit} /></div>
              ) : !audit ? (
                <div className="mt-3"><StateLoading /></div>
              ) : audit.rows.length === 0 ? (
                <p className="mt-4 rounded-[14px] border border-dashed border-border bg-card px-4 py-8 text-center text-sm text-secondary-slate">
                  {lang === "ne" ? "यो फिल्टरमा कुनै अभिलेख छैन।" : "No entries match these filters."}
                </p>
              ) : (
                <div className="mt-3 overflow-x-auto rounded-[16px] border border-border bg-card">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-secondary-slate">
                        <th className="py-2.5 pl-4 pr-3 font-semibold">{lang === "ne" ? "समय" : "Time"}</th>
                        <th className="py-2.5 pr-3 font-semibold">{lang === "ne" ? "कार्य" : "Action"}</th>
                        <th className="py-2.5 pr-3 font-semibold">{lang === "ne" ? "अभिनेता" : "Actor"}</th>
                        <th className="py-2.5 pr-3 font-semibold">{lang === "ne" ? "वस्तु" : "Entity"}</th>
                        <th className="py-2.5 pr-4 font-semibold">{lang === "ne" ? "नतिजा" : "Result"}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {audit.rows.map((r) => (
                        <tr
                          key={r.id}
                          className="cursor-pointer border-b border-border/60 transition-colors hover:bg-ivory"
                          onClick={() => setDetail(r)}
                        >
                          <td className="py-2.5 pl-4 pr-3 whitespace-nowrap font-mono text-xs text-secondary-slate">
                            {new Date(r.createdAt).toLocaleString()}
                          </td>
                          <td className="py-2.5 pr-3 font-mono text-xs">{r.action}</td>
                          <td className="py-2.5 pr-3 text-xs">{r.actorUsername ?? (r.actorUserId ? r.actorUserId.slice(0, 8) + "…" : "—")}</td>
                          <td className="py-2.5 pr-3 font-mono text-xs text-secondary-slate">{r.entity ?? "—"}</td>
                          <td className="py-2.5 pr-4">
                            {r.ok
                              ? <CheckCircle2 size={15} className="text-leaf" aria-label="ok" />
                              : <XCircle size={15} className="text-destructive" aria-label="failed" />}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {audit && audit.pageCount > 1 && (
                <div className="mt-3 flex items-center justify-between">
                  <p className="text-xs text-secondary-slate">
                    {lang === "ne" ? "पृष्ठ" : "Page"} {audit.page} / {audit.pageCount} · {audit.total.toLocaleString()} {lang === "ne" ? "अभिलेख" : "entries"}
                  </p>
                  <div className="flex gap-2">
                    <Button variant="outline" size="sm" className="h-8 rounded-[10px]" disabled={page <= 1} onClick={() => setPage(page - 1)}>
                      <ChevronLeft size={14} aria-hidden /> {lang === "ne" ? "अघिल्लो" : "Prev"}
                    </Button>
                    <Button variant="outline" size="sm" className="h-8 rounded-[10px]" disabled={page >= audit.pageCount} onClick={() => setPage(page + 1)}>
                      {lang === "ne" ? "अर्को" : "Next"} <ChevronRight size={14} aria-hidden />
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ================= STATS ================= */}
          {section === "stats" && (
            <div className="mt-6">
              {eventId ? (
                <StatsDashboard competitionId={eventId} />
              ) : (
                <p className="rounded-[14px] border border-dashed border-border bg-card px-4 py-8 text-center text-sm text-secondary-slate">
                  {lang === "ne" ? "पहिले माथि कार्यक्रम छान्नुहोस्।" : "Select an event first."}
                </p>
              )}
            </div>
          )}

          {/* ================= CONTENT ================= */}
          {section === "content" && (
            <div className="mt-6 space-y-4">
              {siteErr ? (
                <StateError message={siteErr} retry={loadSite} />
              ) : !site || !siteDraft ? (
                <div className="space-y-4" role="status" aria-label={lang === "ne" ? "सामग्री लोड हुँदै" : "Loading content"}>
                  <Skeleton className="h-36 w-full rounded-[16px] bg-muted-sand" />
                  <Skeleton className="h-10 w-full rounded-[12px] bg-muted-sand" />
                  <Skeleton className="h-24 w-full rounded-[12px] bg-muted-sand" />
                  <Skeleton className="h-24 w-2/3 rounded-[12px] bg-muted-sand" />
                </div>
              ) : (
                <>
                  {siteLocked && (
                    <div className="flex items-start gap-2 rounded-[12px] border border-gold/50 bg-gold/10 p-3 text-xs font-semibold leading-5 text-[#8a6a1f]">
                      <ShieldAlert size={14} className="mt-0.5 shrink-0" aria-hidden />
                      <span>{lang === "ne" ? "सार्वजनिक पेज सम्पादन गर्न एडमिन मात्र — होस्ट खाताले पाउँदैन।" : "Only the admin can edit the public page — host accounts cannot."}</span>
                    </div>
                  )}

                  {/* live preview of the landing hero in the current admin language */}
                  <div className="rounded-[16px] border border-leaf/30 bg-soft-green/40 p-5">
                    <p className="text-[11px] font-bold uppercase tracking-wide text-secondary-slate">
                      {lang === "ne" ? "पूर्वावलोकन — सार्वजनिक पृष्ठ" : "Preview — public page"}
                    </p>
                    {siteDraft.adEnabled && siteDraft.adLine[lang].trim() !== "" && (
                      <p className="mt-2 truncate rounded-full border border-leaf/30 bg-card px-3 py-1 text-xs font-semibold text-leaf">
                        {siteDraft.adLine[lang]}
                      </p>
                    )}
                    <h3 className="font-editorial mt-3 text-2xl font-semibold leading-snug text-ink">
                      {siteDraft.heroTitle[lang] || "—"}
                    </h3>
                    <p className="mt-2 max-w-2xl text-sm leading-6 text-secondary-slate">
                      {siteDraft.heroSub[lang] || "—"}
                    </p>
                    <p className="mt-3 text-sm font-semibold text-leaf">
                      {siteDraft.joinLine[lang] || "—"}
                    </p>
                    {/* the ending screens' thank-you beat */}
                    <p className="mt-3 flex items-center gap-1.5 text-xs font-semibold text-[#8a6a1f]">
                      {siteDraft.thankYouLine[lang] || "—"}
                    </p>
                  </div>

                  {/* bilingual editor */}
                  <div className="rounded-[16px] border border-border bg-card p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-bold text-ink">
                        {lang === "ne" ? "द्विभाषी सामग्री" : "Bilingual copy"}
                      </p>
                      <p className="text-[11px] text-secondary-slate">
                        {lang === "ne" ? "प्रत्येक भाषामा अधिकतम ३०० अक्षर।" : "Up to 300 characters per language."}
                      </p>
                    </div>

                    <div className="mt-4 space-y-4">
                      {SITE_TEXT_FIELDS.map((f) => (
                        <div key={f.key}>
                          <p className="text-[11px] font-bold uppercase tracking-wide text-secondary-slate">
                            {lang === "ne" ? f.ne : f.en}
                          </p>
                          <div className="mt-1.5 grid gap-3 sm:grid-cols-2">
                            <div className="space-y-1.5">
                              <Label htmlFor={`sc-${f.key}-en`} className="text-xs">
                                {f.en} (English)
                              </Label>
                              {f.long ? (
                                <Textarea
                                  id={`sc-${f.key}-en`}
                                  rows={3}
                                  maxLength={300}
                                  disabled={siteLocked}
                                  value={siteDraft[f.key].en}
                                  onChange={(e) => setSiteText(f.key, "en", e.target.value)}
                                  className="min-h-[72px] rounded-[10px] bg-ivory text-sm"
                                />
                              ) : (
                                <Input
                                  id={`sc-${f.key}-en`}
                                  maxLength={300}
                                  disabled={siteLocked}
                                  value={siteDraft[f.key].en}
                                  onChange={(e) => setSiteText(f.key, "en", e.target.value)}
                                  className="h-9 rounded-[10px] bg-ivory text-sm"
                                />
                              )}
                            </div>
                            <div className="space-y-1.5">
                              <Label htmlFor={`sc-${f.key}-ne`} className="font-np text-xs">
                                {f.ne} (नेपाली)
                              </Label>
                              {f.long ? (
                                <Textarea
                                  id={`sc-${f.key}-ne`}
                                  rows={3}
                                  maxLength={300}
                                  disabled={siteLocked}
                                  value={siteDraft[f.key].ne}
                                  onChange={(e) => setSiteText(f.key, "ne", e.target.value)}
                                  className="font-np min-h-[72px] rounded-[10px] bg-ivory text-sm"
                                />
                              ) : (
                                <Input
                                  id={`sc-${f.key}-ne`}
                                  maxLength={300}
                                  disabled={siteLocked}
                                  value={siteDraft[f.key].ne}
                                  onChange={(e) => setSiteText(f.key, "ne", e.target.value)}
                                  className="font-np h-9 rounded-[10px] bg-ivory text-sm"
                                />
                              )}
                            </div>
                          </div>
                        </div>
                      ))}

                      {/* announcement strip toggle */}
                      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-border bg-ivory p-3">
                        <div className="min-w-0">
                          <Label htmlFor="sc-ad" className="text-sm">
                            {lang === "ne" ? "घोषणा पट्टी देखाउनुहोस्" : "Show the announcement strip"}
                          </Label>
                          <p className="mt-0.5 text-[11px] text-secondary-slate">
                            {siteDraft.adEnabled
                              ? (lang === "ne" ? "अहिले ल्यान्डिङ पेजमा देखिन्छ।" : "Currently visible on the landing page.")
                              : (lang === "ne" ? "अहिले ल्यान्डिङ पेजबाट लुकेको छ।" : "Currently hidden from the landing page.")}
                          </p>
                        </div>
                        <div className="flex items-center gap-2.5">
                          <span
                            className={`rounded-full border px-2.5 py-1 text-[11px] font-bold ${
                              siteDraft.adEnabled
                                ? "border-leaf/40 bg-soft-green text-leaf"
                                : "border-border bg-muted-sand text-secondary-slate"
                            }`}
                          >
                            {siteDraft.adEnabled ? (lang === "ne" ? "सक्रिय" : "On") : (lang === "ne" ? "निष्क्रिय" : "Off")}
                          </span>
                          <Switch
                            id="sc-ad"
                            checked={siteDraft.adEnabled}
                            onCheckedChange={(v) => setSiteDraft({ ...siteDraft, adEnabled: v })}
                            disabled={siteLocked}
                          />
                        </div>

                      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-border bg-ivory p-3">
                        <div>
                          <Label htmlFor="sc-podium-count" className="text-sm">
                            {lang === "ne" ? "विजेता पोडियममा कति विद्यालय?" : "Schools featured on the winners podium"}
                          </Label>
                          <p className="mt-0.5 text-[11px] text-secondary-slate">
                            {lang === "ne" ? "पूर्ण नतिजा सूची पोडियमपछि देखिन्छ। १ देखि १० सम्म।" : "The full results list follows the podium. Choose 1 to 10."}
                          </p>
                        </div>
                        <Input
                          id="sc-podium-count"
                          type="number"
                          min={1}
                          max={10}
                          step={1}
                          className="h-9 w-24 rounded-[10px] bg-card text-sm"
                          value={siteDraft.podiumCount}
                          disabled={siteLocked}
                          onChange={(e) => setSiteDraft({ ...siteDraft, podiumCount: Math.max(1, Math.min(10, Number(e.target.value) || 1)) })}
                        />
                      </div>

                        {/* the editable logo URLs (single strings): header
                            brand, footer credit, advertiser */}
                        {SITE_LOGO_FIELDS.map((f) => (
                          <div key={f.key}>
                            <Label htmlFor={`sc-${f.key}`} className="text-xs">
                              {lang === "ne" ? f.ne : f.en}
                            </Label>
                            <Input
                              id={`sc-${f.key}`}
                              maxLength={500}
                              disabled={siteLocked}
                              placeholder="/api/media/… or https://…"
                              value={siteDraft[f.key]}
                              onChange={(e) => setSiteDraft({ ...siteDraft, [f.key]: e.target.value })}
                              className="h-9 rounded-[10px] bg-ivory text-sm"
                            />
                            <p className="mt-0.5 text-[11px] text-secondary-slate">
                              {lang === "ne" ? f.hintNe : f.hint}{" "}
                              {lang === "ne"
                                ? "एप-भित्रको मिडिया पथ (/api/media/…) वा पूर्ण https लिङ्क; खाली राख्दा बनिएको चिन्ह देखिन्छ।"
                                : "An in-app media path (/api/media/…) or a full https link; leave empty for the built-in mark."}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="mt-4 flex flex-wrap items-center justify-end gap-2 border-t border-border/60 pt-3">
                      <Button
                        variant="outline" className="rounded-[10px]"
                        disabled={!siteDirty || siteBusy || siteLocked}
                        onClick={() => setSiteDraft(site)}
                      >
                        {lang === "ne" ? "रिसेट" : "Reset"}
                      </Button>
                      <Button className="rounded-[10px]" disabled={!siteDirty || siteBusy || siteLocked} onClick={saveSite}>
                        {siteBusy
                          ? <Loader2 size={14} className="animate-spin" aria-hidden />
                          : <Save size={14} aria-hidden />}
                        {siteBusy
                          ? (lang === "ne" ? "सुरक्षित गर्दै…" : "Saving…")
                          : (lang === "ne" ? "परिवर्तनहरू सुरक्षित गर्नुहोस्" : "Save changes")}
                      </Button>
                    </div>
                  </div>
                </>
              )}
            </div>
          )}

          {/* ================= HOSTS ================= */}
          {section === "hosts" && <HostsSection lang={lang} />}
        </div>
      </div>

      {/* detail drawer */}
      {detail && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40 p-0 sm:items-center sm:p-6"
          role="dialog"
          aria-modal="true"
          onClick={() => setDetail(null)}
        >
          <div
            className="max-h-[80vh] w-full max-w-lg overflow-y-auto rounded-t-[18px] border border-border bg-card p-5 sm:rounded-[18px]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="font-mono text-xs text-secondary-slate">{new Date(detail.createdAt).toLocaleString()}</p>
                <h3 className="font-editorial mt-1 text-lg font-bold text-ink">{detail.action}</h3>
              </div>
              <Button variant="outline" size="sm" className="h-8 rounded-[10px]" onClick={() => setDetail(null)}>
                {lang === "ne" ? "बन्द" : "Close"}
              </Button>
            </div>
            <dl className="mt-4 space-y-2 text-sm">
              <div className="flex justify-between gap-3 border-b border-border/60 pb-2">
                <dt className="text-secondary-slate">{lang === "ne" ? "अभिनेता" : "Actor"}</dt>
                <dd className="font-semibold text-ink">{detail.actorUsername ?? detail.actorUserId ?? "—"}</dd>
              </div>
              <div className="flex justify-between gap-3 border-b border-border/60 pb-2">
                <dt className="text-secondary-slate">{lang === "ne" ? "वस्तु" : "Entity"}</dt>
                <dd className="font-mono text-xs">{detail.entity ?? "—"}</dd>
              </div>
              <div className="flex justify-between gap-3 border-b border-border/60 pb-2">
                <dt className="text-secondary-slate">{lang === "ne" ? "नतिजा" : "Outcome"}</dt>
                <dd className={detail.ok ? "font-semibold text-leaf" : "font-semibold text-destructive"}>
                  {detail.ok ? (lang === "ne" ? "सफल" : "success") : (lang === "ne" ? "असफल" : "failed")}
                </dd>
              </div>
              <div className="flex justify-between gap-3 border-b border-border/60 pb-2">
                <dt className="text-secondary-slate">{lang === "ne" ? "कार्यक्रम" : "Event"}</dt>
                <dd className="font-mono text-xs">{detail.competitionId ?? "—"}</dd>
              </div>
            </dl>
            <div className="mt-3">
              <p className="text-[11px] font-bold uppercase tracking-wide text-secondary-slate">
                {lang === "ne" ? "विवरण (JSON)" : "Detail (JSON)"}
              </p>
              <pre className="mt-2 overflow-x-auto rounded-[10px] bg-ivory p-3 font-mono text-xs leading-5 text-ink">
{JSON.stringify(detail.detail, null, 2)}
              </pre>
            </div>
          </div>
        </div>
      )}

      <AppFooter />
    </div>
  )
}

// ================================================================ hosts & accounts

/**
 * HostsSection (2026-12-02 two-type model) — the ADMIN's account panel:
 * "admin can create hosts — that's it". Lists every account, creates HOST
 * accounts (plus presenter/school device accounts), resets passwords,
 * rotates direct-login links, deactivates and deletes. Delegated hosts
 * never see this section (the /admin gate redirects them to /events).
 */
interface UserRow {
  id: string
  username: string
  displayName: string
  platformRole: string
  isRehearsal: boolean
  active: boolean
  note: string | null
  createdAt: string
  loginToken: string | null
}

const ROLE_CHIP: Record<string, { label: string; cls: string }> = {
  OWNER: { label: "Admin (owner)", cls: "border-crimson/40 bg-crimson/10 text-crimson" },
  STAFF: { label: "Admin", cls: "border-crimson/30 bg-crimson/5 text-crimson/80" },
  HOST: { label: "Host", cls: "border-leaf/40 bg-soft-green text-leaf" },
  PRESENTER: { label: "Presenter", cls: "border-gold/40 bg-gold/10 text-[#8a6a1f]" },
  SCHOOL: { label: "School device", cls: "border-border bg-muted-sand text-secondary-slate" },
}

function HostsSection({ lang }: { lang: "en" | "ne" }) {
  const [users, setUsers] = useState<UserRow[] | null>(null)
  const [loadErr, setLoadErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  // create form
  const [newName, setNewName] = useState("")
  const [newUsername, setNewUsername] = useState("")
  const [newPassword, setNewPassword] = useState("")
  const [newRole, setNewRole] = useState<"HOST" | "PRESENTER" | "SCHOOL" | "STAFF">("HOST")

  // one-time secret (password / login link) shown after an action
  const [secret, setSecret] = useState<{ title: string; value: string } | null>(null)
  // reset-password dialog target
  const [resetTarget, setResetTarget] = useState<UserRow | null>(null)
  const [resetPassword, setResetPassword] = useState("")
  // delete confirm target
  const [deleteTarget, setDeleteTarget] = useState<UserRow | null>(null)

  const loadUsers = useCallback(() => {
    apiGet<{ users: UserRow[] }>("/api/users")
      .then((r) => { setUsers(r.users ?? []); setLoadErr(null) })
      .catch((e) => setLoadErr(e instanceof ApiCallError ? e.message : "Failed to load accounts"))
  }, [])

  useEffect(() => { loadUsers() }, [loadUsers])

  const call2 = async (method: string, body: unknown) => {
    setBusy(true)
    try {
      const res = await fetch("/api/users", {
        method,
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      })
      return { status: res.status, json: await res.json().catch(() => null) }
    } finally {
      setBusy(false)
    }
  }

  const createHost = async () => {
    const r = await call2("POST", {
      username: newUsername.trim(),
      displayName: newName.trim(),
      password: newPassword.trim() || undefined,
      platformRole: newRole,
    })
    if (r.status === 200 && r.json?.data?.username) {
      setSecret({
        title: lang === "ne"
          ? `${r.json.data.username} को लागि पासवर्ड सिर्जना भयो — अहिले नै सुरक्षित गर्नुहोस्`
          : `Password created for ${r.json.data.username} — copy it now, shown only once`,
        value: r.json.data.password,
      })
      setNewName(""); setNewUsername(""); setNewPassword("")
      loadUsers()
      toast({ description: lang === "ne" ? "खाता सिर्जना भयो" : "Account created" })
    } else {
      toast({ variant: "destructive", description: r.json?.error?.message ?? "Could not create the account." })
    }
  }

  const patchUser = async (body: Record<string, unknown>, okMsg: string) => {
    const r = await call2("PATCH", body)
    const loginToken: string | undefined = r.json?.data?.loginToken
    if (r.status === 200) {
      if (loginToken) {
        setSecret({
          title: lang === "ne"
            ? "नयाँ साइन-इन लिङ्क — पुरानो लिङ्क अब काम गर्दैन"
            : "New sign-in link — the old link stopped working",
          value: `/login?via=${loginToken}`,
        })
      }
      loadUsers()
      toast({ description: okMsg })
    } else {
      toast({ variant: "destructive", description: r.json?.error?.message ?? "The change failed." })
    }
    return r.status === 200
  }

  const deleteUser = async (u: UserRow) => {
    const r = await call2("DELETE", { userId: u.id })
    if (r.status === 200) {
      loadUsers()
      toast({ description: lang === "ne" ? "खाता मेटियो" : "Account deleted" })
    } else {
      toast({ variant: "destructive", description: r.json?.error?.message ?? "Could not delete the account." })
    }
    setDeleteTarget(null)
  }

  const origin = typeof window !== "undefined" ? window.location.origin : ""

  return (
    <div className="mt-6 space-y-4">
      {/* create form — HOST is the default account type */}
      <div className="rounded-[16px] border border-leaf/30 bg-soft-green/40 p-4">
        <p className="text-sm font-bold text-ink">
          {lang === "ne" ? "नयाँ खाता सिर्जना गर्नुहोस्" : "Create a new account"}
        </p>
        <p className="mt-0.5 text-[11px] text-secondary-slate">
          {lang === "ne"
            ? "होस्ट खाताले कार्यक्रमहरू चलाउँछ — तर विज्ञापन/स्वागत/धन्यवाद स्क्रिन, ब्रान्डिङ, स्वास्थ्य/लेखा र खाता व्यवस्थापन एडमिनको मात्र सुविधा हो।"
            : "A host account runs events — but the ad/welcome/thank-you screens, branding, health/audit and account management stay admin-only."}
        </p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div className="space-y-1.5">
            <Label htmlFor="h-name" className="text-xs">{lang === "ne" ? "प्रदर्शन नाम" : "Display name"}</Label>
            <Input id="h-name" value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Quiz Host 2" className="h-9 rounded-[10px] bg-ivory text-sm" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="h-user" className="text-xs">{lang === "ne" ? "लगइन नाम" : "Username"}</Label>
            <Input id="h-user" value={newUsername} onChange={(e) => setNewUsername(e.target.value)} placeholder="host2" className="h-9 rounded-[10px] bg-ivory text-sm" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="h-pass" className="text-xs">{lang === "ne" ? "पासवर्ड (खाली = स्वतः)" : "Password (empty = auto)"}</Label>
            <Input id="h-pass" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder="••••••••" className="h-9 rounded-[10px] bg-ivory text-sm" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="h-role" className="text-xs">{lang === "ne" ? "खाता प्रकार" : "Account type"}</Label>
            <select
              id="h-role"
              value={newRole}
              onChange={(e) => setNewRole(e.target.value as typeof newRole)}
              className="h-9 w-full rounded-[10px] border border-input bg-ivory px-2 text-sm"
            >
              <option value="HOST">Host</option>
              <option value="PRESENTER">Presenter</option>
              <option value="SCHOOL">School device</option>
              <option value="STAFF">Admin (staff)</option>
            </select>
          </div>
          <div className="flex items-end">
            <Button className="w-full rounded-[10px]" disabled={busy || newName.trim().length < 3 || newUsername.trim().length < 3} onClick={createHost}>
              <Plus size={14} aria-hidden /> {lang === "ne" ? "सिर्जना" : "Create"}
            </Button>
          </div>
        </div>
      </div>

      {/* one-time secret (password / login link) */}
      {secret && (
        <div className="flex flex-wrap items-center gap-3 rounded-[14px] border border-gold/50 bg-gold/10 p-3">
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold leading-5 text-[#8a6a1f]">{secret.title}</p>
            <p className="mt-1 break-all font-mono text-sm font-bold text-ink">{secret.value}</p>
          </div>
          <Button
            variant="outline" size="sm" className="rounded-[10px]"
            onClick={() => { void navigator.clipboard?.writeText(secret.value); toast({ description: lang === "ne" ? "कपी भयो" : "Copied" }) }}
          >
            <Copy size={13} aria-hidden /> {lang === "ne" ? "कपी" : "Copy"}
          </Button>
          <Button variant="ghost" size="sm" className="rounded-[10px]" onClick={() => setSecret(null)}>
            {lang === "ne" ? "लुकाउनुहोस्" : "Hide"}
          </Button>
        </div>
      )}

      {/* the account list */}
      {loadErr ? (
        <StateError message={loadErr} retry={loadUsers} />
      ) : !users ? (
        <StateLoading />
      ) : (
        <div className="overflow-x-auto rounded-[16px] border border-border bg-card">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-secondary-slate">
                <th className="py-2.5 pl-4 pr-3 font-semibold">{lang === "ne" ? "खाता" : "Account"}</th>
                <th className="py-2.5 pr-3 font-semibold">{lang === "ne" ? "प्रकार" : "Type"}</th>
                <th className="py-2.5 pr-3 font-semibold">{lang === "ne" ? "अवस्था" : "Status"}</th>
                <th className="py-2.5 pr-3 font-semibold">{lang === "ne" ? "सिर्जना" : "Created"}</th>
                <th className="py-2.5 pr-4 text-right font-semibold">{lang === "ne" ? "कार्यहरू" : "Actions"}</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => {
                const chip = ROLE_CHIP[u.platformRole] ?? { label: u.platformRole, cls: "border-border bg-muted-sand text-secondary-slate" }
                return (
                  <tr key={u.id} className="border-b border-border/60 last:border-0">
                    <td className="py-2.5 pl-4 pr-3">
                      <p className="font-semibold text-ink">{u.displayName}</p>
                      <p className="font-mono text-[11px] text-secondary-slate">{u.username}</p>
                    </td>
                    <td className="py-2.5 pr-3">
                      <span className={`inline-block rounded-full border px-2 py-0.5 text-[10px] font-bold ${chip.cls}`}>{chip.label}</span>
                    </td>
                    <td className="py-2.5 pr-3">
                      {u.active
                        ? <span className="inline-flex items-center gap-1 text-xs font-semibold text-leaf"><CheckCircle2 size={13} aria-hidden /> {lang === "ne" ? "सक्रिय" : "Active"}</span>
                        : <span className="inline-flex items-center gap-1 text-xs font-semibold text-destructive"><XCircle size={13} aria-hidden /> {lang === "ne" ? "बन्द" : "Disabled"}</span>}
                    </td>
                    <td className="py-2.5 pr-3 text-xs text-secondary-slate">{new Date(u.createdAt).toLocaleDateString()}</td>
                    <td className="py-2.5 pr-4">
                      <div className="flex flex-wrap justify-end gap-1.5">
                        <Button
                          variant="outline" size="sm" className="h-7 rounded-[8px] text-[11px]"
                          disabled={busy}
                          title={lang === "ne" ? "पासवर्ड रिसेट" : "Reset password"}
                          onClick={() => { setResetTarget(u); setResetPassword("") }}
                        >
                          <KeyRound size={12} aria-hidden />
                        </Button>
                        <Button
                          variant="outline" size="sm" className="h-7 rounded-[8px] text-[11px]"
                          disabled={busy}
                          title={lang === "ne" ? "साइन-इन लिङ्क बनाउनुहोस्" : "Issue a sign-in link"}
                          onClick={() => void patchUser({ userId: u.id, rotateLoginToken: true }, lang === "ne" ? "लिङ्क बन्यो" : "Link issued")}
                        >
                          <Copy size={12} aria-hidden />
                        </Button>
                        <Button
                          variant="outline" size="sm" className="h-7 rounded-[8px] text-[11px]"
                          disabled={busy}
                          onClick={() => void patchUser({ userId: u.id, active: !u.active }, u.active ? (lang === "ne" ? "खाता बन्द गरियो" : "Account disabled") : (lang === "ne" ? "खाता खुल्यो" : "Account enabled"))}
                        >
                          {u.active ? (lang === "ne" ? "बन्द" : "Disable") : (lang === "ne" ? "खोल्नुहोस्" : "Enable")}
                        </Button>
                        <Button
                          variant="outline" size="sm" className="h-7 rounded-[8px] text-[11px] text-destructive"
                          disabled={busy}
                          onClick={() => setDeleteTarget(u)}
                        >
                          <Trash2 size={12} aria-hidden />
                        </Button>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* reset-password dialog */}
      <Dialog open={!!resetTarget} onOpenChange={(o) => { if (!o) setResetTarget(null) }}>
        <DialogContent className="rounded-[18px] sm:max-w-[420px]">
          <DialogHeader>
            <DialogTitle className="font-editorial">
              {lang === "ne" ? `${resetTarget?.displayName ?? ""} को पासवर्ड रिसेट` : `Reset the password for ${resetTarget?.displayName ?? ""}`}
            </DialogTitle>
            <DialogDescription>
              {lang === "ne" ? "कम्तीमा ८ अक्षरको नयाँ पासवर्ड लेख्नुहोस्。" : "Enter a new password (at least 8 characters)."}
            </DialogDescription>
          </DialogHeader>
          <Input
            value={resetPassword}
            onChange={(e) => setResetPassword(e.target.value)}
            placeholder="••••••••"
            className="rounded-[10px] bg-ivory"
          />
          <DialogFooter>
            <Button variant="outline" className="rounded-[10px]" onClick={() => setResetTarget(null)}>
              {lang === "ne" ? "रद्द" : "Cancel"}
            </Button>
            <Button
              className="rounded-[10px]"
              disabled={busy || resetPassword.length < 8}
              onClick={async () => {
                if (await patchUser({ userId: resetTarget!.id, password: resetPassword }, lang === "ne" ? "पासवर्ड बदलियो" : "Password changed")) {
                  setResetTarget(null)
                }
              }}
            >
              {lang === "ne" ? "रिसेट" : "Reset"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* delete confirm dialog */}
      <Dialog open={!!deleteTarget} onOpenChange={(o) => { if (!o) setDeleteTarget(null) }}>
        <DialogContent className="rounded-[18px] sm:max-w-[440px]">
          <DialogHeader>
            <DialogTitle className="font-editorial">
              {lang === "ne" ? `${deleteTarget?.displayName ?? ""} मेट्ने हो?` : `Delete ${deleteTarget?.displayName ?? ""}?`}
            </DialogTitle>
            <DialogDescription>
              {lang === "ne"
                ? "खाता र यसका सत्रहरू मेटिन्छन्; अडिट अभिलेख रहन्छ। चालु कार्यक्रम चलाइरहेको खाता मेट्न मिल्दैन।"
                : "The account and its sessions are removed; the audit trail survives. Accounts still running live events cannot be deleted."}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" className="rounded-[10px]" onClick={() => setDeleteTarget(null)}>
              {lang === "ne" ? "रद्द" : "Cancel"}
            </Button>
            <Button variant="destructive" className="rounded-[10px]" disabled={busy} onClick={() => deleteTarget && void deleteUser(deleteTarget)}>
              <Trash2 size={14} aria-hidden /> {lang === "ne" ? "मेट्नुहोस्" : "Delete"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <p className="text-[11px] text-secondary-slate">
        {lang === "ne"
          ? "साइन-इन लिङ्क शैली: /login?via=… — LAN मा पासवर्ड नटाइकै प्रवेशका लागि।"
          : "Sign-in links look like /login?via=… — LAN entry without typing a password."}
      </p>
    </div>
  )
}
