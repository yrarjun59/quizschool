"use client"

import { useCallback, useState } from "react"
import { apiGet, apiPost, ApiCallError } from "@/lib/client/api"
import { useLang, usePolling } from "@/lib/client/hooks"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"
import { toast } from "@/hooks/use-toast"
import { StateLoading } from "@/components/states"
import { Megaphone, Pin, PinOff, Pencil, Trash2, Plus, RefreshCcw } from "lucide-react"

// -----------------------------------------------------------------------
// News manager (Session 2): host/owner CRUD over event announcements.
// Shown inside the admin workspace; the public /news page renders the
// published result. Drafts are visible only here (?all=1 staff view).
// -----------------------------------------------------------------------

interface NewsItem {
  id: string
  category: string
  title: string
  body: string
  status: string
  pinned: boolean
  publishedAt: string
  editedAt: string | null
}

const CATEGORY_OPTIONS = ["general", "schedule", "results", "urgent"]

export function NewsManager({ competitionId }: { competitionId: string }) {
  const { lang } = useLang()
  const [busy, setBusy] = useState<string | null>(null)
  const [editing, setEditing] = useState<NewsItem | null>(null)
  const [creating, setCreating] = useState(false)
  const [categoryFilter, setCategoryFilter] = useState("")

  // form state (shared by create + edit)
  const [title, setTitle] = useState("")
  const [body, setBody] = useState("")
  const [category, setCategory] = useState("general")
  const [pinned, setPinned] = useState(false)
  const [publishNow, setPublishNow] = useState(true)

  const qs = new URLSearchParams({ all: "1", ...(categoryFilter ? { category: categoryFilter } : {}) })
  const poll = usePolling(
    useCallback(
      () => apiGet<{ items: NewsItem[]; categories: string[] }>(`/api/competitions/${competitionId}/news?${qs.toString()}`),
      [competitionId, categoryFilter]
    ),
    { intervalMs: 10000 }
  )
  const data = poll.data

  function startCreate() {
    setEditing(null)
    setCreating(true)
    setTitle(""); setBody(""); setCategory("general"); setPinned(false); setPublishNow(true)
  }

  function startEdit(n: NewsItem) {
    setCreating(false)
    setEditing(n)
    setTitle(n.title); setBody(n.body); setCategory(n.category); setPinned(n.pinned)
    setPublishNow(n.status === "published")
  }

  async function call(key: string, payload: Record<string, unknown>) {
    setBusy(key)
    try {
      await apiPost(`/api/competitions/${competitionId}/news`, payload)
      poll.refresh()
      toast({ description: lang === "ne" ? "सफल" : "Saved" })
      return true
    } catch (e) {
      toast({
        variant: "destructive",
        description: e instanceof ApiCallError ? e.message : lang === "ne" ? "असफल" : "Failed",
      })
      return false
    } finally {
      setBusy(null)
    }
  }

  async function save() {
    const payload = editing
      ? { op: "update", newsId: editing.id, title, body, category, pinned, status: publishNow ? "published" : "draft" }
      : { op: "create", title, body, category, pinned, status: publishNow ? "published" : "draft" }
    const ok = await call("save", payload)
    if (ok) { setCreating(false); setEditing(null) }
  }

  const form = (
    <div className="rounded-[16px] border border-leaf/30 bg-soft-green/30 p-4">
      <p className="text-sm font-bold text-ink">
        {editing
          ? (lang === "ne" ? "समाचार सम्पादन" : "Edit announcement")
          : (lang === "ne" ? "नयाँ समाचार" : "New announcement")}
      </p>
      <div className="mt-3 space-y-3">
        <div className="space-y-1.5">
          <Label htmlFor="n-title">{lang === "ne" ? "शीर्षक" : "Title"}</Label>
          <Input
            id="n-title" value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="h-9 rounded-[10px] bg-card text-sm"
            maxLength={140}
            placeholder={lang === "ne" ? "जस्तै: बिदा सूचना" : "e.g. Lunch break schedule"}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="n-body">{lang === "ne" ? "विवरण" : "Body"}</Label>
          <textarea
            id="n-body" rows={4} value={body}
            onChange={(e) => setBody(e.target.value)}
            className="w-full rounded-[10px] border border-input bg-card px-3 py-2 text-sm"
            maxLength={4000}
          />
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="space-y-1.5">
            <Label htmlFor="n-cat">{lang === "ne" ? "वर्ग" : "Category"}</Label>
            <select
              id="n-cat" value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="h-9 w-full rounded-[10px] border border-input bg-card px-2 text-sm"
            >
              {CATEGORY_OPTIONS.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <label className="flex items-end gap-2 pb-2 text-sm font-medium text-ink">
            <input type="checkbox" checked={pinned} onChange={(e) => setPinned(e.target.checked)} className="size-4 accent-[#32734A]" />
            {lang === "ne" ? "माथि टाँस्ने" : "Pin to top"}
          </label>
          <label className="flex items-end gap-2 pb-2 text-sm font-medium text-ink">
            <input type="checkbox" checked={publishNow} onChange={(e) => setPublishNow(e.target.checked)} className="size-4 accent-[#32734A]" />
            {publishNow
              ? (lang === "ne" ? "प्रकाशित" : "Published")
              : (lang === "ne" ? "ड्राफ्ट" : "Draft")}
          </label>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button className="h-9 rounded-[10px]" disabled={busy !== null || !title.trim() || !body.trim()} onClick={save}>
            {editing ? (lang === "ne" ? "अद्यावधिक" : "Update") : (lang === "ne" ? "प्रकाशित गर्नुहोस्" : "Publish")}
          </Button>
          <Button variant="outline" className="h-9 rounded-[10px]" disabled={busy !== null} onClick={() => { setCreating(false); setEditing(null) }}>
            {lang === "ne" ? "रद्द" : "Cancel"}
          </Button>
        </div>
      </div>
    </div>
  )

  return (
    <div className="space-y-4">
      {/* toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Button className="h-9 rounded-[10px]" onClick={startCreate}>
            <Plus size={14} aria-hidden /> {lang === "ne" ? "नयाँ समाचार" : "New announcement"}
          </Button>
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="h-9 rounded-[10px] border border-input bg-card px-2 text-sm"
            aria-label={lang === "ne" ? "वर्ग फिल्टर" : "Filter by category"}
          >
            <option value="">{lang === "ne" ? "सबै वर्ग" : "All categories"}</option>
            {(data?.categories ?? []).map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>
        <div className="flex items-center gap-2">
          <a
            href={`/news?event=${competitionId}`}
            target="_blank"
            rel="noreferrer"
            className="text-xs font-semibold text-leaf underline-offset-2 hover:underline"
          >
            {lang === "ne" ? "सार्वजनिक पृष्ठ हेर्नुहोस्" : "View public page"} ↗
          </a>
          <Button variant="outline" size="sm" className="h-8 rounded-[10px]" onClick={() => poll.refresh()}>
            <RefreshCcw size={13} aria-hidden />
          </Button>
        </div>
      </div>

      {(creating || editing) && form}

      {/* list */}
      {!data ? (
        <StateLoading />
      ) : data.items.length === 0 ? (
        <p className="rounded-[14px] border border-dashed border-border bg-card px-4 py-8 text-center text-sm text-secondary-slate">
          {lang === "ne" ? "अझ कुनै समाचार छैन।" : "No announcements yet."}
        </p>
      ) : (
        <ul className="space-y-3">
          {data.items.map((n) => (
            <li key={n.id} className="rounded-[16px] border border-border bg-card p-4">
              <div className="flex flex-wrap items-center gap-2">
                <Badge
                  variant="outline"
                  className={`rounded-full ${
                    n.category === "urgent"
                      ? "border-destructive/40 bg-destructive/10 text-destructive"
                      : "border-leaf/30 bg-soft-green text-leaf"
                  }`}
                >
                  {n.category}
                </Badge>
                {n.pinned && (
                  <Badge variant="outline" className="rounded-full border-gold/50 bg-gold/10 text-[#8a6a1f]">
                    <Pin size={10} className="mr-1" aria-hidden /> {lang === "ne" ? "टाँसिएको" : "pinned"}
                  </Badge>
                )}
                {n.status === "draft" && (
                  <Badge variant="outline" className="rounded-full border-border bg-ivory text-secondary-slate">
                    {lang === "ne" ? "ड्राफ्ट" : "draft"}
                  </Badge>
                )}
                <span className="ml-auto text-[11px] text-secondary-slate">
                  {new Date(n.publishedAt).toLocaleString()}
                </span>
              </div>
              <h3 className="font-editorial mt-2 font-semibold text-ink qs-wrap-anywhere">{n.title}</h3>
              <p className="mt-1 line-clamp-2 whitespace-pre-wrap text-xs leading-5 text-secondary-slate qs-wrap-anywhere">
                {n.body}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button size="sm" variant="outline" className="h-8 rounded-[10px]" disabled={busy !== null} onClick={() => startEdit(n)}>
                  <Pencil size={12} aria-hidden /> {lang === "ne" ? "सम्पादन" : "Edit"}
                </Button>
                <Button
                  size="sm" variant="outline" className="h-8 rounded-[10px]"
                  disabled={busy !== null}
                  onClick={() => call(`pin-${n.id}`, { op: "update", newsId: n.id, pinned: !n.pinned })}
                >
                  {n.pinned ? <PinOff size={12} aria-hidden /> : <Pin size={12} aria-hidden />}
                  {n.pinned ? (lang === "ne" ? "झिक्ने" : "Unpin") : (lang === "ne" ? "टाँस्ने" : "Pin")}
                </Button>
                <Button
                  size="sm" variant="outline" className="h-8 rounded-[10px] border-destructive/40 text-destructive hover:bg-destructive/10"
                  disabled={busy !== null}
                  onClick={() => {
                    if (window.confirm(lang === "ne" ? "यो समाचार मेट्ने?" : "Delete this announcement?")) {
                      void call(`del-${n.id}`, { op: "delete", newsId: n.id })
                    }
                  }}
                >
                  <Trash2 size={12} aria-hidden /> {lang === "ne" ? "मेट्नुहोस्" : "Delete"}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
