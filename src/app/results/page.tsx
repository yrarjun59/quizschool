"use client"

import { Suspense, useCallback, useState } from "react"
import { useSearchParams } from "next/navigation"
import { AppHeader, AppFooter, Brand, ConsoleLink, ConnectionPill, LanguageToggle, SignOutButton } from "@/components/shell"
import { StateDisabled, StateError, StateLoading } from "@/components/states"
import { apiGet } from "@/lib/client/api"
import { useLang, useMe, usePolling } from "@/lib/client/hooks"
import { useRoleRedirect } from "@/lib/client/use-role-redirect"
import { t } from "@/lib/i18n"
import type { CompetitionDetail, CompetitionSummary } from "@/lib/types"
import { Button } from "@/components/ui/button"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Printer, Download, Trophy, Medal, Award, History, ExternalLink } from "lucide-react"

interface ReleasedSnapshot {
  revision: number
  releasedAt: string
  releasedBy: string
  note: string | null
  rows: { schoolId: string; code: string; name: string; normal: number; quick: number; combined: number; rank: number | null }[]
  matrix: unknown
}

interface CompSnapshot {
  runId: string
  revision: number
  serverNow: string
  competition: CompetitionDetail
  viewer: { roles: string[]; isStaffView: boolean }
}

export default function ResultsPage() {
  // useSearchParams() requires a Suspense boundary during static prerender;
  // reading the params this way keeps SSR and CSR trees identical (no
  // hydration mismatch on /results?public=1&event=… — QA 2025-11-28).
  return (
    <Suspense fallback={<StateLoading />}>
      <ResultsInner />
    </Suspense>
  )
}

function ResultsInner() {
  const { lang } = useLang()
  const me = useMe()
  const searchParams = useSearchParams()

  // Session 3: /results?event=<code or id>&public=1 — the landing page links
  // released results for anonymous audiences (parents, press, schools).
  const publicEventId = searchParams.get("public") === "1" ? searchParams.get("event") : null
  const publicMode = !!publicEventId

  const [eventId, setEventId] = useState<string | null>(publicEventId)

  const compsPoll = usePolling(
    useCallback(() => apiGet<{ competitions: CompetitionSummary[] }>("/api/competitions"), []),
    { intervalMs: 8000, paused: publicMode }
  )
  const snapPoll = usePolling(
    useCallback(
      () => (eventId ? apiGet<CompSnapshot>(`/api/competitions/${eventId}`) : Promise.resolve(null)),
      [eventId]
    ),
    { intervalMs: 5000, paused: !eventId || publicMode }
  )
  // released results (public view) or staff results
  const resultsPoll = usePolling(
    useCallback(
      () =>
        eventId
          ? apiGet<ResultsPayload>(
              publicMode ? `/api/competitions/${eventId}/results?public=1` : `/api/competitions/${eventId}/results`
            )
          : Promise.resolve(null),
      [eventId, publicMode]
    ),
    { intervalMs: 5000, paused: !eventId }
  )
  const [autoSelected, setAutoSelected] = useState(publicMode)
  if (!autoSelected && !eventId && compsPoll.data?.competitions[0]) {
    setEventId(compsPoll.data.competitions[0].id)
    setAutoSelected(true)
  }
  // P3 fix (QA 2026-11-28): staff results with ZERO events used to poll
  // forever behind StateLoading — surface a friendly empty state instead.
  const noEventsAtAll =
    !publicMode && !eventId && !!compsPoll.data && compsPoll.data.competitions.length === 0

  const { loading: meLoading } = useRoleRedirect({
    me,
    redirectTo: () => (publicMode || me ? null : "/"),
  })
  if (!publicMode && (meLoading || me === "loading" || !me)) return <StateLoading />

  const snap = snapPoll.data
  const comp = snap?.competition

  /** CSV export of the (currently empty) standings skeleton. */
  function exportCsv() {
    if (!comp) return
    const rows = [
      ["rank", "school_code", "school_name", "module", "points"],
      ...comp.schools.map((s) => ["", s.code, s.name, "all", ""]),
    ]
    const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n")
    const blob = new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" })
    const a = document.createElement("a")
    a.href = URL.createObjectURL(blob)
    a.download = `quizschool-${comp.code}-results.csv`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  // ---- public released-results view (Session 3) ----
  if (publicMode) {
    const rel = (resultsPoll.data as { released?: ReleasedSnapshot | null } | null)?.released ?? null
    return (
      <div className="flex min-h-screen flex-col bg-paper">
        <AppHeader connected={resultsPoll.connected}>
          <Brand />
          <nav className="ml-auto flex items-center gap-3">
            <LanguageToggle />
          </nav>
        </AppHeader>
        <main className="mx-auto w-full max-w-[720px] flex-1 px-4 py-10 sm:px-6">
          <p className="text-center text-xs font-bold uppercase tracking-[0.18em] text-leaf">
            {lang === "ne" ? "प्रकाशित नतिजा" : "Released results"}
          </p>
          <h1 className="font-editorial mt-2 text-center text-3xl font-semibold text-ink">
            {lang === "ne" ? "अन्तिम तालिका" : "Final standings"}
          </h1>
          {/* P3 fix (QA 2026-11-28): an unknown/expired event code used to
              spin on Loading forever — the 404 now surfaces clearly. */}
          {!resultsPoll.data && resultsPoll.error ? (
            <div className="mt-8">
              <StateError
                message={lang === "ne"
                  ? "कार्यक्रम भेटिएन — लिङ्क पुरानो वा गलत हुन सक्छ।"
                  : "Event not found — the link may be wrong or expired."}
              />
              <p className="mt-3 text-center">
                <a href="/" className="text-sm font-semibold text-leaf underline-offset-4 hover:underline">
                  {lang === "ne" ? "गृहपृष्ठ फर्कनुहोस्" : "Back to the home page"}
                </a>
              </p>
            </div>
          ) : !resultsPoll.data ? (
            <div className="mt-8"><StateLoading /></div>
          ) : !rel ? (
            <div className="mt-8">
              <StateDisabled
                label={lang === "ne" ? "नतिजा अझ प्रकाशित भएको छैन।" : "Results have not been released yet."}
              />
            </div>
          ) : (
            <>
              <p className="mt-2 text-center text-xs text-secondary-slate">
                {new Date(rel.releasedAt).toLocaleString()} · rev {rel.revision} ·{" "}
                {lang === "ne" ? "जारी गर्ने" : "released by"} {rel.releasedBy}
              </p>
              <ol className="mt-8 space-y-3">
                {rel.rows.map((row, i) => (
                  <li
                    key={row.schoolId}
                    className={`flex items-center gap-4 rounded-[16px] border p-4 ${
                      row.rank === 1
                        ? "border-gold/50 bg-gold/10"
                        : "border-border bg-card"
                    }`}
                  >
                    <span className="qs-clock flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-ivory text-lg font-bold text-ink">
                      {row.rank ?? i + 1}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-base font-bold text-ink">{row.name}</span>
                      <span className="font-mono text-xs text-secondary-slate">{row.code}</span>
                    </span>
                    <span className="qs-clock text-2xl font-bold text-leaf">{row.combined}</span>
                  </li>
                ))}
              </ol>
              {rel.note && (
                <p className="mt-4 rounded-[12px] border border-border bg-ivory p-3 text-xs text-secondary-slate">
                  {rel.note}
                </p>
              )}
            </>
          )}
        </main>
        <AppFooter />
      </div>
    )
  }

  return (
    <div className="flex min-h-screen flex-col bg-paper">
      <AppHeader connected={snapPoll.connected}>
        <Brand />
        <nav className="ml-auto flex items-center gap-3">
          <ConsoleLink />
          <ConnectionPill connected={snapPoll.connected} />
          <LanguageToggle />
          {/* shared sign-out with the typed confirmation (Q7); locked while
              this event runs — the console keeps the event alive.
              comp is undefined until the first snapshot lands (first paint),
              so the lock must degrade gracefully to unlocked-while-loading. */}
          <SignOutButton eventRunning={["running", "paused"].includes(comp?.lifecycle ?? "")} />
        </nav>
      </AppHeader>

      <main className="mx-auto w-full max-w-[1280px] flex-1 px-4 py-8 sm:px-6">
        {noEventsAtAll ? (
          // P3 fix: friendly empty state instead of an endless spinner
          <div className="mx-auto max-w-md pt-10 text-center">
            <p className="font-editorial text-2xl font-semibold text-ink">
              {lang === "ne" ? "अझ कुनै कार्यक्रम छैन" : "No events yet"}
            </p>
            <p className="mt-2 text-sm leading-6 text-secondary-slate">
              {lang === "ne"
                ? "कार्यक्रम सिर्जना भई खेल सकिएपछि नतिजा यहाँ देखिन्छ।"
                : "Results appear here once an event has been created and played."}
            </p>
            <a
              href="/events"
              className="mt-5 inline-flex h-10 items-center gap-2 rounded-[10px] bg-leaf px-4 text-sm font-bold text-ivory qs-transition hover:opacity-90"
            >
              {lang === "ne" ? "कार्यक्रमहरूमा जानुहोस्" : "Go to Events"}
            </a>
          </div>
        ) : !eventId || !snap || !comp ? (
          <StateLoading />
        ) : !snap.viewer.isStaffView && !snap.viewer.roles.includes("PRESENTER") ? (
          <StateError message={t(lang, "permission")} />
        ) : (
          <>
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.18em] text-leaf">{comp.code}</p>
                <h1 className="font-editorial mt-1 text-3xl font-semibold text-ink qs-wrap-anywhere">
                  {lang === "ne" && comp.nameNp ? comp.nameNp : comp.name} — {lang === "ne" ? "नतिजा" : "Results"}
                </h1>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" className="rounded-[10px]" onClick={exportCsv}>
                  <Download aria-hidden /> CSV
                </Button>
                <Button variant="outline" className="rounded-[10px]" onClick={() => window.print()}>
                  <Printer aria-hidden /> {lang === "ne" ? "प्रिन्ट" : "Print"}
                </Button>
                {/* link to the anonymous public view — MUST carry &public=1 so
                    visitors are not bounced to the login */}
                <a
                  href={`/results?event=${snap.competition.code}&public=1`}
                  className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-leaf/40 bg-soft-green px-3 text-sm font-bold text-leaf qs-transition hover:bg-leaf hover:text-ivory"
                >
                  <ExternalLink size={14} aria-hidden />
                  {lang === "ne" ? "सार्वजनिक दृश्य" : "Public view"}
                </a>
              </div>
            </div>

            <Tabs defaultValue="combined" className="mt-6">
              <TabsList className="rounded-[12px] bg-muted-sand">
                <TabsTrigger value="combined" className="rounded-[10px]">{lang === "ne" ? "संयुक्त" : "Combined"}</TabsTrigger>
                <TabsTrigger value="normal" className="rounded-[10px]">{t(lang, "normalModule")}</TabsTrigger>
                <TabsTrigger value="quick" className="rounded-[10px]">{t(lang, "quickModule")}</TabsTrigger>
              </TabsList>

              {(["combined", "normal", "quick"] as const).map((tab) => (
                <TabsContent key={tab} value={tab} className="mt-4">
                  <div className="rounded-[18px] border border-border bg-card p-5 qs-card-shadow">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <h3 className="flex items-center gap-2 text-sm font-bold text-ink">
                        <Trophy size={16} className="text-gold" aria-hidden />
                        {tab === "combined"
                          ? (lang === "ne" ? "संयुक्त क्रम" : "Combined standings")
                          : tab === "normal"
                            ? (lang === "ne" ? "सामान्य क्विज क्रम" : "Normal Quiz standings")
                            : (lang === "ne" ? "छिटो प्रश्न क्रम" : "Quick Fire standings")}
                      </h3>
                      {/* release state */}
                      <span className={`rounded-full px-3 py-1 text-xs font-bold ${
                        comp.lifecycle === "released"
                          ? "bg-soft-green text-leaf"
                          : "bg-muted-sand text-secondary-slate"
                      }`}>
                        {comp.lifecycle === "released"
                          ? (lang === "ne" ? "सार्वजनिक गरियो" : "Released")
                          : (lang === "ne" ? "सार्वजनिक नगरिएको" : "Unreleased")}
                      </span>
                    </div>

                    {(() => {
                      const rp = resultsPoll.data
                      const isStaff = rp?.access === "staff"
                      const released = isStaff ? (rp && rp.releasedAt ? rp : null) : rp?.released
                      const rows = released?.rows ?? []
                      const matrix = released?.matrix ?? null
                      return (
                        <>
                          <p className="mt-3 text-[11px] leading-4 text-secondary-slate">
                            {isStaff
                              ? (lang === "ne" ? "सञ्चालक दृश्य — पूर्ण सञ्चालन अङ्क।" : "Staff view — full operational scores.")
                              : released
                                ? `${lang === "ne" ? "प्रकाशित संस्करण" : "Released revision"} ${released.revision} · ${released.releasedAt ? new Date(released.releasedAt).toLocaleString() : ""}`
                                : (lang === "ne" ? "नतिजा अझ प्रकाशित भएको छैन।" : "Results have not been released yet.")}
                          </p>
                          {rows.length === 0 ? (
                            <div className="mt-4 rounded-[12px] border border-dashed border-border bg-ivory px-4 py-6 text-center text-xs text-secondary-slate">
                              {isStaff
                                ? (lang === "ne" ? "अङ्क अझ छैन — राउन्ड सम्पन्न गर्नुहोस्।" : "No scores yet — finish a round.")
                                : (lang === "ne" ? "सञ्चालकले प्रकाशन गरेपछि यहाँ देखिन्छ।" : "They appear here once the host releases them.")}
                            </div>
                          ) : (
                            <div className="mt-4 overflow-x-auto">
                              <table className="w-full text-sm">
                                <thead>
                                  <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-secondary-slate">
                                    <th className="py-2 pr-2 font-semibold">#</th>
                                    <th className="py-2 pr-2 font-semibold">{t(lang, "schoolCode")}</th>
                                    <th className="py-2 pr-2 font-semibold">{t(lang, "schoolName")}</th>
                                    {isStaff && <th className="py-2 pr-2 text-right font-semibold">{t(lang, "normalModule")}</th>}
                                    {isStaff && <th className="py-2 pr-2 text-right font-semibold">{t(lang, "quickModule")}</th>}
                                    <th className="py-2 text-right font-semibold">{lang === "ne" ? "जम्मा" : "Total"}</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {rows.map((r) => (
                                    <tr key={r.schoolId} className="border-b border-border/60">
                                      <td className="py-2.5 pr-2">
                                        {r.rank === 1 ? (
                                          <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-gold text-ink" title="1st — gold">
                                            <Trophy size={14} aria-label="1st place" />
                                          </span>
                                        ) : r.rank === 2 ? (
                                          <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-[#c8ccd4] text-ink" title="2nd — silver">
                                            <Medal size={14} aria-label="2nd place" />
                                          </span>
                                        ) : r.rank === 3 ? (
                                          <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-[#cd9a6a] text-ink" title="3rd — bronze">
                                            <Medal size={14} aria-label="3rd place" />
                                          </span>
                                        ) : r.rank === 4 ? (
                                          <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-soft-green text-leaf" title="4th">
                                            <Award size={14} aria-label="4th place" />
                                          </span>
                                        ) : (
                                          <span className="qs-clock inline-flex h-7 w-7 items-center justify-center rounded-full bg-muted-sand text-xs font-bold text-secondary-slate">{r.rank ?? "—"}</span>
                                        )}
                                      </td>
                                      <td className="py-2.5 pr-2 font-mono text-xs">{r.code}</td>
                                      <td className="py-2.5 pr-2 qs-wrap-anywhere">{r.name}</td>
                                      {isStaff && <td className="py-2.5 pr-2 text-right">{r.normal}</td>}
                                      {isStaff && <td className="py-2.5 pr-2 text-right">{r.quick}</td>}
                                      <td className={`py-2.5 text-right font-bold ${r.combined < 0 ? "text-destructive" : "text-ink"}`}>{r.combined}</td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          )}
                          {isStaff && rp?.correctionNotes?.length ? (
                            <ul className="mt-3 space-y-1 text-[11px] text-secondary-slate">
                              {rp.correctionNotes.map((c, i) => <li key={i}>• {c}</li>)}
                            </ul>
                          ) : null}
                          {/* P3: per-category debrief matrix (released data,
                              read-only; empty until the host releases) */}
                          {matrix && matrix.categories.length > 0 && rows.length > 0 && (
                            <div className="mt-4 rounded-[14px] border border-border bg-ivory p-4">
                              <p className="text-xs font-bold text-ink">
                                {lang === "ne" ? "विषयगत विश्लेषण (ठीक/प्रयास)" : "Per-category breakdown (correct/attempts)"}
                              </p>
                              <div className="mt-2 overflow-x-auto">
                                <table className="w-full text-sm">
                                  <thead>
                                    <tr className="border-b border-border text-left text-[10px] uppercase tracking-wide text-secondary-slate">
                                      <th className="py-1.5 pr-2 font-semibold">{t(lang, "schoolCode")}</th>
                                      {matrix.categories.map((c) => (
                                        <th key={c} className="py-1.5 px-2 text-center font-semibold qs-wrap-anywhere">{c}</th>
                                      ))}
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {rows.map((r) => (
                                      <tr key={r.schoolId} className="border-b border-border/60">
                                        <td className="py-1.5 pr-2 font-mono text-xs">{r.code}</td>
                                        {(matrix.bySchool[r.schoolId] ?? []).map((cell, i) => (
                                          <td key={i} className="qs-clock py-1.5 px-2 text-center text-xs font-semibold">
                                            {cell.correct}/{cell.attempts}
                                          </td>
                                        ))}
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            </div>
                          )}
                        </>
                      )
                    })()}
                  </div>
                </TabsContent>
              ))}
            </Tabs>

            {/* correction history placeholder */}
            <section className="mt-6 rounded-[18px] border border-border bg-card p-5 qs-card-shadow">
              <h3 className="flex items-center gap-2 text-sm font-bold text-ink">
                <History size={16} className="text-secondary-slate" aria-hidden />
                {lang === "ne" ? "सच्याइ इतिहास" : "Correction history"}
              </h3>
              <p className="mt-2 text-xs leading-5 text-secondary-slate">
                {lang === "ne"
                  ? "हरेक स्कोर सच्याइ अडिट-सहित यहाँ सूचीकृत हुनेछ।"
                  : "Every score correction will be listed here with its audit trail."}
              </p>
            </section>
          </>
        )}
      </main>

      <AppFooter />
    </div>
  )
}


interface ResultsPayload {
  access: "staff" | "public"
  revision?: number
  releasedAt?: string | null
  status?: string
  rows?: { schoolId: string; code: string; name: string; normal: number; quick: number; combined: number; rank: number | null }[]
  matrix?: CategoryMatrixPayload | null
  ruleVersionNote?: string
  correctionNotes?: string[]
  released?: {
    revision: number
    releasedAt: string
    releasedBy: string
    note: string | null
    rows: { schoolId: string; code: string; name: string; normal: number; quick: number; combined: number; rank: number | null }[]
    matrix?: CategoryMatrixPayload | null
  } | null
}

interface CategoryMatrixPayload {
  categories: string[]
  bySchool: Record<string, { category: string; attempts: number; correct: number; points: number }[]>
}
