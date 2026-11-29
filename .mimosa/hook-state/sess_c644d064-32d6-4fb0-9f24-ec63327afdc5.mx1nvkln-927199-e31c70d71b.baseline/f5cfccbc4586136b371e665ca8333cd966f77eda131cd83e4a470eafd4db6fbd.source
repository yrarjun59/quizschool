"use client"

import { useCallback, useEffect, useState } from "react"
import { AppHeader, AppFooter, Brand, ConsoleLink, LanguageToggle } from "@/components/shell"
import { StateLoading, StateEmpty, StateError } from "@/components/states"
import { useLang } from "@/lib/client/hooks"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { Megaphone, Search, Pin, X } from "lucide-react"

// -----------------------------------------------------------------------
// Public news page (Session 2): published announcements for the event,
// browsable by category and free-text search. No sign-in required — the
// same page is readable on school devices and the venue projector.
// -----------------------------------------------------------------------

interface NewsItem {
  id: string
  competitionId: string
  category: string
  title: string
  body: string
  status: string
  pinned: boolean
  publishedAt: string
  editedAt: string | null
}

interface NewsResponse {
  items: NewsItem[]
  categories: string[]
  competition: { id: string; code: string; name: string } | null
}

const CATEGORY_LABELS: Record<string, { en: string; ne: string }> = {
  general: { en: "General", ne: "सामान्य" },
  schedule: { en: "Schedule", ne: "तालिका" },
  results: { en: "Results", ne: "नतिजा" },
  urgent: { en: "Urgent", ne: "अत्यावश्यक" },
}

export default function NewsPage() {
  const { lang } = useLang()
  const [data, setData] = useState<NewsResponse | null>(null)
  const [err, setErr] = useState<string | null>(null)
  // "no joinable events yet" is NOT an error — friendly empty state instead
  const [noEvents, setNoEvents] = useState(false)
  const [category, setCategory] = useState<string | null>(null)
  const [search, setSearch] = useState("")
  const [activeSearch, setActiveSearch] = useState("")

  // resolve the event: ?event= param is read once during render (lazy state
  // init — no setState-in-effect); otherwise fetch the most relevant event.
  const [event, setEvent] = useState<{ id: string; name: string } | null>(() => {
    if (typeof window === "undefined") return null
    const ev = new URL(window.location.href).searchParams.get("event")
    return ev ? { id: ev, name: "" } : null
  })

  useEffect(() => {
    if (event) return
    fetch("/api/join?for=news")
      .then((r) => r.json())
      .then((d) => {
        const events = d.events ?? []
        if (events.length) setEvent({ id: events[0].id, name: events[0].name })
        else setNoEvents(true) // fresh install / no events — not an error
      })
      .catch(() => setErr(lang === "ne" ? "सर्भरसँग जडान भएन।" : "Cannot reach the server."))
  }, [event, lang])

  const load = useCallback(() => {
    if (!event) return
    const qs = new URLSearchParams()
    if (category) qs.set("category", category)
    if (activeSearch) qs.set("search", activeSearch)
    fetch(`/api/competitions/${event.id}/news?${qs.toString()}`)
      .then((r) => r.json())
      .then((d) => setData(d))
      .catch(() => setErr(lang === "ne" ? "समाचार लोड भएन।" : "Failed to load news."))
  }, [event, category, activeSearch, lang])

  useEffect(() => { load() }, [load])

  function catLabel(c: string) {
    const known = CATEGORY_LABELS[c]
    if (known) return lang === "ne" ? known.ne : known.en
    return c
  }

  return (
    <div className="flex min-h-screen flex-col bg-paper">
      <AppHeader connected={!err}>
        <Brand />
        <nav className="ml-auto flex items-center gap-3">
          <a
            href="/"
            className="text-xs font-semibold text-secondary-slate underline-offset-2 hover:text-ink hover:underline"
          >
            {lang === "ne" ? "गृहपृष्ठ" : "Home"}
          </a>
          <ConsoleLink />
            <LanguageToggle />
        </nav>
      </AppHeader>

      <main className="mx-auto w-full max-w-[860px] flex-1 px-4 py-8 sm:px-6">
        {/* heading */}
        <div className="text-center">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-leaf">
            {data?.competition?.name || event?.name || "QuizSchool"}
          </p>
          <h1 className="font-editorial mt-2 flex items-center justify-center gap-2.5 text-3xl font-semibold text-ink">
            <Megaphone className="text-leaf" size={26} aria-hidden />
            {lang === "ne" ? "समाचार र सूचना" : "News & Announcements"}
          </h1>
        </div>

        {/* filters */}
        <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-secondary-slate/60" size={14} aria-hidden />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") setActiveSearch(search.trim()) }}
              placeholder={lang === "ne" ? "समाचार खोज्नुहोस् …" : "Search news …"}
              className="h-10 rounded-[10px] bg-card pl-8 text-sm"
              aria-label={lang === "ne" ? "खोज" : "Search"}
            />
            {activeSearch && (
              <button
                type="button"
                onClick={() => { setSearch(""); setActiveSearch("") }}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-1 text-secondary-slate hover:bg-ivory"
                aria-label={lang === "ne" ? "खोज मेटाउनुहोस्" : "Clear search"}
              >
                <X size={13} aria-hidden />
              </button>
            )}
          </div>
          {search !== activeSearch && (
            <Button className="h-10 rounded-[10px]" onClick={() => setActiveSearch(search.trim())}>
              {lang === "ne" ? "खोज्नुहोस्" : "Search"}
            </Button>
          )}
        </div>

        {/* category chips */}
        {data && data.categories.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setCategory(null)}
              className={`rounded-full border px-3 py-1 text-xs font-semibold qs-transition ${
                !category
                  ? "border-leaf/50 bg-soft-green text-leaf"
                  : "border-border bg-card text-secondary-slate hover:text-ink"
              }`}
            >
              {lang === "ne" ? "सबै" : "All"}
            </button>
            {data.categories.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCategory(c === category ? null : c)}
                className={`rounded-full border px-3 py-1 text-xs font-semibold qs-transition ${
                  category === c
                    ? "border-leaf/50 bg-soft-green text-leaf"
                    : "border-border bg-card text-secondary-slate hover:text-ink"
                }`}
                aria-pressed={category === c}
              >
                {catLabel(c)}
              </button>
            ))}
          </div>
        )}

        {/* items */}
        {err ? (
          <div className="mt-6"><StateError message={err} /></div>
        ) : noEvents ? (
          <div className="mt-6">
            <StateEmpty
              label={lang === "ne" ? "अझ कुनै कार्यक्रम छैन" : "No events yet"}
              hint={lang === "ne"
                ? "कार्यक्रम सिर्जना भई सूचना प्रकाशित भएपछि यहाँ देखिनेछ।"
                : "Once an event is created and announcements are published, they will appear here."}
            />
          </div>
        ) : !data ? (
          <div className="mt-6"><StateLoading /></div>
        ) : data.items.length === 0 ? (
          <div className="mt-6">
            <StateEmpty
              label={lang === "ne" ? "अझ कुनै समाचार छैन" : "No news yet"}
              hint={lang === "ne"
                ? "सञ्चालकले सूचना प्रकाशित गरेपछि यहाँ देखिन्छ।"
                : "Announcements appear here once the host publishes them."}
            />
          </div>
        ) : (
          <ul className="mt-6 space-y-4">
            {data.items.map((n) => (
              <li
                key={n.id}
                className={`rounded-[16px] border p-5 qs-card-shadow ${
                  n.pinned ? "border-gold/50 bg-gold/5" : "border-border bg-card"
                }`}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <Badge
                    variant="outline"
                    className={`rounded-full ${
                      n.category === "urgent"
                        ? "border-destructive/40 bg-destructive/10 text-destructive"
                        : "border-leaf/30 bg-soft-green text-leaf"
                    }`}
                  >
                    {catLabel(n.category)}
                  </Badge>
                  {n.pinned && (
                    <Badge variant="outline" className="rounded-full border-gold/50 bg-gold/10 text-[#8a6a1f]">
                      <Pin size={10} className="mr-1" aria-hidden />
                      {lang === "ne" ? "टाँसिएको" : "Pinned"}
                    </Badge>
                  )}
                  <span className="ml-auto text-[11px] text-secondary-slate">
                    {new Date(n.publishedAt).toLocaleString()}
                    {n.editedAt && (lang === "ne" ? " · सम्पादित" : " · edited")}
                  </span>
                </div>
                <h2 className="font-editorial mt-2.5 text-lg font-semibold text-ink qs-wrap-anywhere">
                  {n.title}
                </h2>
                <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-secondary-slate qs-wrap-anywhere">
                  {n.body}
                </p>
              </li>
            ))}
          </ul>
        )}
      </main>

      <AppFooter />
    </div>
  )
}
