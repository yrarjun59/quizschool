"use client"

import { useCallback, useRef, useState } from "react"
import { apiGet, apiPost, ApiCallError } from "@/lib/client/api"
import { useLang, usePolling } from "@/lib/client/hooks"
import { t } from "@/lib/i18n"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"
import { Switch } from "@/components/ui/switch"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel,
  DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog"
import { toast } from "@/hooks/use-toast"
import { StateEmpty, StateLoading } from "@/components/states"
import {
  Plus, Copy, ArrowUp, ArrowDown, FileQuestion, Upload, Save, Trash2, Pencil,
  Layers, Package, Download, FileJson, CheckCircle2, AlertTriangle, XCircle,
  Eye, EyeOff, GripVertical, Inbox, FolderInput, Flame,
  List, MonitorPlay, Infinity as InfinityIcon,
} from "lucide-react"

// ---------------------------------------------------------------- types

interface AuthoringState {
  categories: { id: string; logicalId: string; name: string; nameNp: string | null }[]
  rounds: {
    id: string; moduleId: string; logicalId: string; title: string; titleNp: string | null
    type: string; ord: number; enabled: boolean; selectionMode: string; turnOrder: string
    config: Record<string, unknown>; categoryIds: string[]; questionCount: number
  }[]
  questions: {
    id: string; logicalId: string | null; moduleId: string; roundId: string | null
    type: string; format: string; status: string; revision: number; order: number
    prompt: string; promptNp: string | null; answer: string; answerNp: string | null
    points: number; categoryId: string | null; categoryName: string | null
    explanation: string
    options: string[] | null
    correctIndex: number | null
    meta: Record<string, unknown>
    media: { mediaId: string; url: string; kind: string; mime: string; caption: string | null; ord: number }[]
  }[]
  media: { id: string; kind: string; mimeType: string; sizeBytes: number; originalName: string | null; createdAt: string; url: string }[]
}

const ROUND_TYPES = [
  { value: "direct", label: "General knowledge (direct)" },
  { value: "passing", label: "Passing" },
  { value: "category_choice", label: "Category choice" },
  { value: "concealed_number", label: "Concealed number choice" },
  { value: "image", label: "Image recognition" },
  { value: "audio", label: "Audio recognition" },
  { value: "video", label: "Video recognition" },
  { value: "mixed", label: "Mixed media" },
  { value: "clue", label: "Clue / Who Am I" },
  { value: "custom", label: "Custom" },
  { value: "tie_break", label: "Tie-break" },
]

const FORMATS = ["text", "image", "audio", "video", "mixed"]

type QuestionRow = AuthoringState["questions"][number]
type RoundRow = AuthoringState["rounds"][number]
type BankTab = "questions" | "rounds" | "packs"
// 2026-12-02: the Questions tab's VIEW — a flat list of every question
// (with its round badges) or the classic round-by-round bookshelf
type BankView = "all" | "roundwise"
// the Normal quiz's PLAY MODE: rounds-wise or the whole bank in one set
type PlayMode = "rounds" | "allinone"

// ================================================================ Question Bank
// Batch 16 → three inner tabs. "Questions" on NORMAL has two views: the
// flat All-questions list, or the roundwise TWO-PANE — every round and
// the pool stay visible in a rail on the left (each one a drop target),
// the picked stack's questions show on the right, or use the per-row
// "Move" menu; Rapid is a plain list. "Rounds" manages Normal-module
// rounds only (Rapid Fire has none). "Packs" imports/exports. Points
// live in the Rules tab, never on questions.

export function QuestionBank({ competitionId, normalModuleId, quickModuleId }: {
  competitionId: string; normalModuleId: string; quickModuleId: string
}) {
  const { lang } = useLang()
  const [module, setModule] = useState<"NORMAL" | "QUICK">("NORMAL")
  // inner tab — Questions / Rounds / Packs (component state, never the URL)
  const [bankTab, setBankTab] = useState<BankTab>("questions")
  // 2026-12-02: the view inside the Questions tab — All questions (flat list
  // with round badges) or Round-wise (the bookshelf close-up)
  const [bankView, setBankView] = useState<BankView>("all")
  // question on-screen preview (the desk/projector mock)
  const [previewQ, setPreviewQ] = useState<QuestionRow | null>(null)
  const [editing, setEditing] = useState<QuestionRow | null>(null)
  const [creating, setCreating] = useState(false)
  // filters
  const [fCategory, setFCategory] = useState("")
  const [fFormat, setFFormat] = useState("")
  const [bankBusy, setBankBusy] = useState<string | null>(null)
  // two-pane roundwise view: which stack's questions show in the pane
  // (a round id or "pool" — defaults to the first round), the question
  // being dragged, and the rail item currently under the pointer
  const [selectedStack, setSelectedStack] = useState<string | null>(null)
  const [dragQid, setDragQid] = useState<string | null>(null)
  const [dragOver, setDragOver] = useState<string | null>(null)
  // new-round dialog
  const [roundOpen, setRoundOpen] = useState(false)
  const [rTitle, setRTitle] = useState("")
  const [rDesc, setRDesc] = useState("")
  const [rType, setRType] = useState("direct")

  const poll = usePolling(
    useCallback(() => apiGet<AuthoringState>(`/api/competitions/${competitionId}/authoring`), [competitionId]),
    { intervalMs: 6000 }
  )

  async function bankCall(key: string, payload: Record<string, unknown>, okMsg?: string) {
    setBankBusy(key)
    try {
      const r = await apiPost(`/api/competitions/${competitionId}/authoring`, payload)
      void r
      poll.refresh()
      if (okMsg) toast({ description: okMsg })
      return true
    } catch (e) {
      toast({
        variant: "destructive",
        description: e instanceof ApiCallError ? e.message : t(lang, "error"),
      })
      return false
    } finally {
      setBankBusy(null)
    }
  }
  const data = poll.data

  if (!data) return <StateLoading />
  const moduleId = module === "NORMAL" ? normalModuleId : quickModuleId
  const questions = data.questions.filter((q) => q.moduleId === moduleId)
  const rounds = (data.rounds.filter((r) => r.moduleId === moduleId) as RoundRow[])
    .slice()
    .sort((a, b) => a.ord - b.ord)
  const bankCategories = [...new Set(questions.map((q) => q.categoryName).filter((c): c is string => !!c))].sort()
  const bankFormats = [...new Set(questions.map((q) => q.format))].sort()
  const matches = (q: QuestionRow) =>
    (!fCategory || q.categoryName === fCategory) &&
    (!fFormat || q.format === fFormat)

  // ---- the eye toggle: instant publish / unpublish ----
  function togglePublish(q: QuestionRow) {
    const next = q.status === "published" ? "draft" : "published"
    void bankCall(`eye-${q.id}`, { op: "setQuestionStatus", questionId: q.id, status: next })
  }

  // ---- Publish all (this tab's module only) ----
  async function publishAll() {
    const drafts = questions.filter((q) => q.status === "draft").length
    if (drafts === 0) {
      toast({ description: lang === "ne" ? "यो ट्याबमा कुनै ड्राफ्ट छैन।" : "No drafts on this tab." })
      return
    }
    const ok = await bankCall("puball", { op: "publishAllQuestions", moduleId })
    if (ok) poll.refresh()
  }

  // ---- bookshelf drop: move the dragged question into a stack ----
  function dropInto(roundId: string | null) {
    const qid = dragQid
    setDragQid(null)
    setDragOver(null)
    if (!qid) return
    const q = questions.find((x) => x.id === qid)
    const target = roundId ?? null
    if (q && q.roundId === target) return // already there
    const into = roundId ? rounds.find((r) => r.id === roundId) : undefined
    void bankCall(
      `drop-${qid}`,
      { op: "assignQuestionRound", questionId: qid, roundId: target },
      into
        ? (lang === "ne" ? `प्रश्न «${into.title}» मा सारियो।` : `Question moved to ${into.title}.`)
        : (lang === "ne" ? "प्रश्न पूलमा फर्काइयो।" : "Question moved back to the pool.")
    )
  }

  // ---- per-row "Move to round" menu — the keyboard-friendly twin of a
  //      drop: sends the very same assignQuestionRound op as dropInto ----
  function moveQTo(q: QuestionRow, roundId: string | null) {
    if (q.roundId === roundId) return // already there
    void bankCall(
      `move-${q.id}`,
      { op: "assignQuestionRound", questionId: q.id, roundId },
      lang === "ne" ? "प्रश्न सारियो।" : "Question moved."
    )
  }

  // ---- 2026-12-02: the Normal quiz's play mode — rounds-wise or all-in-one
  const normalPlayMode: PlayMode = (data as { normalPlayMode?: PlayMode }).normalPlayMode ?? "rounds"
  const normalModuleLive = (data as { normalModuleState?: string }).normalModuleState === "active"
  // 2026-12-02: all-in-one has no rounds at all — the tab's view is locked
  // to the flat "All questions" list and the selector is hidden (below);
  // only Rounds-wise play can ever use the roundwise two-pane.
  const bankViewNow: BankView = normalPlayMode === "allinone" ? "all" : bankView
  async function setPlayMode(pm: PlayMode) {
    if (pm === normalPlayMode) return
    const ok = await bankCall(`pm-${pm}`, { op: "setNormalPlayMode", playMode: pm })
    if (ok) {
      toast({
        description: pm === "allinone"
          ? (lang === "ne"
            ? "सबै-एक-साथ मोड: पूरा प्रश्न बैंक एकै सेटमा खेलिन्छ।"
            : "All-in-one mode: the whole bank plays as one straight set.")
          : (lang === "ne"
            ? "राउन्ड-आधारित मोड: क्विज राउन्ड पछि राउन्ड खेलिन्छ।"
            : "Rounds-wise mode: the quiz plays round by round."),
      })
    }
  }

  // ---- compact question row (shared by stacks, the All list and the Rapid list) ----
  function renderRow(q: QuestionRow, opts?: { draggable?: boolean }) {
    const published = q.status === "published"
    return (
      <li
        key={q.id}
        draggable={opts?.draggable && bankBusy === null}
        onDragStart={(e) => {
          setDragQid(q.id)
          e.dataTransfer.setData("text/qsid", q.id)
          e.dataTransfer.effectAllowed = "move"
        }}
        onDragEnd={() => { setDragQid(null); setDragOver(null) }}
        className={`min-w-0 rounded-[12px] border bg-card p-3 qs-transition ${
          dragQid === q.id ? "opacity-40 border-dashed border-leaf" : "border-border hover:border-leaf/40"
        } ${published ? "" : "border-dashed border-gold/40 bg-muted-sand/20 opacity-70"}`}
      >
        <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
          {opts?.draggable && <GripVertical size={13} className="shrink-0 cursor-grab text-secondary-slate/60" aria-hidden />}
          <span className="rounded-full bg-muted-sand px-2 py-0.5">#{q.order}</span>
          <span className="rounded-full bg-soft-green px-2 py-0.5 text-leaf">{q.categoryName ?? "—"}</span>
          <span className="rounded-full bg-muted-sand px-2 py-0.5">{q.format}</span>
          <Badge variant="outline" className={`rounded-full px-2 ${
            published ? "border-leaf/30 bg-soft-green text-leaf" : "border-gold/40 bg-gold/10 text-[#8a6a1f]"
          }`}>{published ? (lang === "ne" ? "सार्वजनिक" : "public") : (lang === "ne" ? "निजी" : "draft")}</Badge>
          {/* 2026-12-02: the on-screen preview — one small desk/screen icon at
              the top of the card; clicking shows how the question looks on a
              participant desk / the projector */}
          <button
            type="button"
            onClick={() => setPreviewQ(q)}
            className="ml-auto inline-flex h-7 w-7 items-center justify-center rounded-full border border-border bg-ivory text-secondary-slate qs-transition hover:border-leaf/50 hover:text-leaf"
            aria-label={lang === "ne" ? "स्क्रिनमा कस्तो देखिन्छ हेर्ने" : "Preview on screen"}
            title={lang === "ne" ? "स्क्रिनमा कस्तो देखिन्छ" : "How it looks on screen"}
          >
            <MonitorPlay size={13} aria-hidden />
          </button>
        </div>
        <p className="mt-1.5 line-clamp-2 text-[13px] font-semibold text-ink qs-wrap-anywhere">
          {q.prompt || (q.format !== "text" ? `(${q.format} — media question)` : "(empty)")}
        </p>
        <div className="mt-2 flex items-center justify-between gap-2">
          <span className="flex min-w-0 items-center gap-1.5 text-[10px]">
            {q.answer && (
              <>
                <span className="shrink-0 rounded-[6px] border border-border bg-ivory px-1.5 py-0.5 text-[10px] font-semibold text-secondary-slate">A</span>
                <span className="truncate rounded-[6px] border border-leaf/40 bg-soft-green px-1.5 py-0.5 text-[11px] font-bold text-ink">{q.answer}</span>
              </>
            )}
            {q.media.length > 0 ? <span className="shrink-0 text-secondary-slate">· {q.media.length} media</span> : null}
          </span>
          <div className="flex shrink-0 gap-1.5">
            <Button
              size="sm" variant="outline" className="h-8 rounded-[10px] px-2"
              disabled={bankBusy !== null}
              onClick={() => togglePublish(q)}
              title={published
                ? (lang === "ne" ? "सार्वजनिक बनाइएको — थिच्दा निजी (ड्राफ्ट) हुन्छ" : "Public — click to make private (draft)")
                : (lang === "ne" ? "निजी (ड्राफ्ट) — थिच्दा सार्वजनिक हुन्छ" : "Private (draft) — click to publish")}
              aria-label={published ? "Unpublish question" : "Publish question"}
            >
              {published ? <Eye size={13} className="text-leaf" aria-hidden /> : <EyeOff size={13} className="text-[#8a6a1f]" aria-hidden />}
            </Button>
            <Button
              size="sm" variant="outline" className="h-8 rounded-[10px] px-2"
              aria-label={lang === "ne" ? "प्रश्न सम्पादन" : "Edit question"}
              onClick={() => { setCreating(false); setEditing(q) }}
            >
              <Pencil size={13} aria-hidden />
            </Button>
            {/* Move to round — the keyboard-friendly twin of the drag-drop */}
            {opts?.draggable && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    size="sm" variant="outline" className="h-8 rounded-[10px] px-2"
                    disabled={bankBusy !== null}
                    aria-label={lang === "ne" ? "प्रश्न सार्ने ठाउँ छान्नुहोस्" : "Move question to a round or the pool"}
                    title={lang === "ne" ? "राउन्ड वा पूलमा सार्नुहोस्" : "Move to a round or the pool"}
                  >
                    <FolderInput size={13} aria-hidden /> {lang === "ne" ? "सार्नुहोस्" : "Move"}
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="rounded-[12px]">
                  <DropdownMenuLabel className="text-[11px] font-bold uppercase tracking-wide text-secondary-slate">
                    {lang === "ne" ? "कुन राउन्डमा सार्ने?" : "Move to round"}
                  </DropdownMenuLabel>
                  {rounds.length === 0 && (
                    <p className="px-2 py-1.5 text-xs text-secondary-slate">
                      {lang === "ne" ? "कुनै राउन्ड छैन — 'राउन्डहरू' ट्याबमा बनाउनुहोस्।" : "No rounds yet — create one in the Rounds tab."}
                    </p>
                  )}
                  {rounds.map((r) => (
                    <DropdownMenuItem key={r.id} disabled={q.roundId === r.id} onClick={() => moveQTo(q, r.id)}>
                      <span className="qs-clock text-xs font-bold text-leaf">{r.ord}</span>
                      <span className="truncate font-semibold">{r.title}</span>
                      {q.roundId === r.id && <CheckCircle2 size={13} className="ml-auto text-leaf" aria-hidden />}
                    </DropdownMenuItem>
                  ))}
                  <DropdownMenuSeparator />
                  <DropdownMenuItem disabled={q.roundId === null} onClick={() => moveQTo(q, null)}>
                    <Inbox aria-hidden />
                    {lang === "ne" ? "प्रश्न पुल" : "Question pool"}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            )}
            <Button
              size="sm" variant="outline" className="h-8 rounded-[10px] border-destructive/40 px-2 text-destructive hover:bg-destructive/10"
              disabled={bankBusy !== null}
              aria-label={lang === "ne" ? "प्रश्न मेट्ने" : "Delete question"}
              onClick={() => {
                if (window.confirm(lang === "ne" ? "यो प्रश्न सधैंको लागि मेट्ने?" : "Permanently delete this question?")) {
                  void bankCall(`del-${q.id}`, { op: "deleteQuestion", questionId: q.id })
                }
              }}
            >
              <Trash2 size={13} aria-hidden />
            </Button>
          </div>
        </div>
      </li>
    )
  }

  // the round's short description from config ("" when unset)
  function descOf(r: RoundRow) {
    const d = (r.config as { desc?: unknown }).desc
    return typeof d === "string" ? d : ""
  }

  // ---- round controls (play target, description, enable, order/dup/del)
  //      — shown under the pane header in the roundwise two-pane ----
  function renderRoundControls(r: RoundRow) {
    const desc = descOf(r)
    const configured = Number((r.config as { questionCount?: number | null }).questionCount)
    const hasTarget = Number.isFinite(configured) && configured >= 1
    return (
      <div className="mt-2.5 flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide text-secondary-slate">
          {lang === "ne" ? "खेल्ने" : "Play"}
          <Input
            key={`${r.id}-${hasTarget ? configured : ""}`}
            type="number" min={1}
            defaultValue={hasTarget ? configured : ""}
            placeholder={`${questions.filter((x) => x.roundId === r.id && matches(x)).length || "—"}`}
            title={lang === "ne"
              ? "यो राउन्डमा कति प्रश्न सोधिन्छ (खाली = सबै)"
              : "How many questions this round plays (empty = all listed)"}
            className="h-8 w-16 rounded-[10px] bg-card text-center text-xs"
            aria-label={`${lang === "ne" ? "राउन्ड" : "Round"} ${r.title} — ${lang === "ne" ? "खेल्ने प्रश्न संख्या" : "questions to play"}`}
            onBlur={(e) => {
              const raw = e.target.value.trim()
              const n = Number(raw)
              const next = raw === "" || !Number.isFinite(n) || n < 1 ? null : Math.floor(n)
              const current = hasTarget ? Math.floor(configured) : null
              if (next === current) return
              void bankCall(`qc-${r.id}`, { op: "updateRound", roundId: r.id, patch: { config: { questionCount: next } } })
            }}
          />
        </label>
        {/* short description — shown as "Round N — desc" in the cockpit */}
        <Input
          key={`${r.id}-desc`}
          defaultValue={desc}
          placeholder={lang === "ne" ? "छोटो विवरण (जस्तै: गणित, तस्बिर …)" : "Short description (e.g. Math, Pictures …)"}
          className="h-8 min-w-44 flex-1 rounded-[10px] bg-card text-xs"
          aria-label={`${r.title} ${lang === "ne" ? "विवरण" : "description"}`}
          onBlur={(e) => {
            const next = e.target.value.trim()
            if (next === desc) return
            void bankCall(`rd-${r.id}`, { op: "updateRound", roundId: r.id, patch: { config: { desc: next } } })
          }}
        />
        <Switch
          checked={r.enabled}
          onCheckedChange={(v) => bankCall(`en-${r.id}`, { op: "updateRound", roundId: r.id, patch: { enabled: v } })}
          aria-label={`Enable ${r.title}`}
        />
        <div className="flex gap-1">
          <Button size="sm" variant="outline" className="h-8 rounded-[10px] px-2" disabled={bankBusy !== null} onClick={() => moveRound(r, -1)} aria-label="Move up"><ArrowUp size={13} aria-hidden /></Button>
          <Button size="sm" variant="outline" className="h-8 rounded-[10px] px-2" disabled={bankBusy !== null} onClick={() => moveRound(r, 1)} aria-label="Move down"><ArrowDown size={13} aria-hidden /></Button>
          <Button size="sm" variant="outline" className="h-8 rounded-[10px] px-2" disabled={bankBusy !== null} onClick={() => bankCall(`dup-${r.id}`, { op: "duplicateRound", roundId: r.id })} aria-label="Duplicate"><Copy size={13} aria-hidden /></Button>
          <Button
            size="sm" variant="outline" className="h-8 rounded-[10px] border-destructive/40 px-2 text-destructive hover:bg-destructive/10"
            disabled={bankBusy !== null}
            aria-label={lang === "ne" ? "राउन्ड मेट्ने" : "Delete round"}
            onClick={() => {
              if (window.confirm(lang === "ne" ? "यो राउन्ड मेट्ने? प्रश्नहरू पूलमा जान्छन्।" : "Delete this round? Its questions move to the pool.")) {
                void bankCall(`delr-${r.id}`, { op: "deleteRound", roundId: r.id })
              }
            }}
          ><Trash2 size={13} aria-hidden /></Button>
        </div>
      </div>
    )
  }

  function moveRound(r: RoundRow, dir: -1 | 1) {
    const i = rounds.findIndex((x) => x.id === r.id)
    const j = i + dir
    if (i < 0 || j < 0 || j >= rounds.length) return
    const ordered = [...rounds]
    const tmp = ordered[i]; ordered[i] = ordered[j]; ordered[j] = tmp
    void bankCall("reorder", { op: "reorderRounds", moduleId, orderedIds: ordered.map((x) => x.id) })
  }

  // ---- one round management card (Rounds tab) — same ops as the stacks ----
  function renderRoundCard(r: RoundRow) {
    const desc = typeof (r.config as { desc?: string | null }).desc === "string"
      ? String((r.config as { desc?: string | null }).desc) : ""
    const configured = Number((r.config as { questionCount?: number | null }).questionCount)
    const hasTarget = Number.isFinite(configured) && configured >= 1
    return (
      <div key={r.id} className="rounded-[14px] border border-border bg-ivory p-4 qs-transition">
        <div className="flex flex-wrap items-center gap-3">
          <Badge variant="outline" className="qs-clock rounded-full border-leaf/30 bg-soft-green px-2.5 text-sm font-bold text-leaf">
            {r.ord}
          </Badge>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-bold text-ink">
              {r.title}
              {desc && <span className="ml-2 font-normal text-secondary-slate">— {desc}</span>}
            </span>
            <span className="block text-[11px] text-secondary-slate">
              {ROUND_TYPES.find((x) => x.value === r.type)?.label ?? r.type}
              {" · "}{r.questionCount} {lang === "ne" ? "प्रश्न" : "questions"}
              {hasTarget
                ? ` · ${lang === "ne" ? "खेल्ने" : "plays"} ${Math.floor(configured)}`
                : ` · ${lang === "ne" ? "सबै खेलिन्छ" : "plays all"}`}
              {!r.enabled && <span className="ml-1.5 font-bold text-[#8a6a1f]">({lang === "ne" ? "निष्क्रिय" : "off"})</span>}
            </span>
          </span>
          <span className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide text-secondary-slate">
            {lang === "ne" ? "सक्रिय" : "Enabled"}
            <Switch
              checked={r.enabled}
              onCheckedChange={(v) => bankCall(`en-${r.id}`, { op: "updateRound", roundId: r.id, patch: { enabled: v } })}
              aria-label={`Enable ${r.title}`}
            />
          </span>
          <div className="flex gap-1">
            <Button size="sm" variant="outline" className="h-8 rounded-[10px] px-2" disabled={bankBusy !== null} onClick={() => moveRound(r, -1)} aria-label="Move round up"><ArrowUp size={13} aria-hidden /></Button>
            <Button size="sm" variant="outline" className="h-8 rounded-[10px] px-2" disabled={bankBusy !== null} onClick={() => moveRound(r, 1)} aria-label="Move round down"><ArrowDown size={13} aria-hidden /></Button>
            <Button size="sm" variant="outline" className="h-8 rounded-[10px] px-2" disabled={bankBusy !== null} onClick={() => bankCall(`dup-${r.id}`, { op: "duplicateRound", roundId: r.id })} aria-label="Duplicate round"><Copy size={13} aria-hidden /></Button>
            <Button
              size="sm" variant="outline" className="h-8 rounded-[10px] border-destructive/40 px-2 text-destructive hover:bg-destructive/10"
              disabled={bankBusy !== null}
              aria-label={lang === "ne" ? "राउन्ड मेट्ने" : "Delete round"}
              onClick={() => {
                if (window.confirm(lang === "ne" ? "यो राउन्ड मेट्ने? प्रश्नहरू पूलमा जान्छन्।" : "Delete this round? Its questions move to the pool.")) {
                  void bankCall(`delr-${r.id}`, { op: "deleteRound", roundId: r.id })
                }
              }}
            ><Trash2 size={13} aria-hidden /></Button>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide text-secondary-slate">
            {lang === "ne" ? "खेल्ने" : "Play"}
            <Input
              key={`rqc-${r.id}-${hasTarget ? configured : ""}`}
              type="number" min={1}
              defaultValue={hasTarget ? configured : ""}
              placeholder={`${r.questionCount || "—"}`}
              title={lang === "ne"
                ? "यो राउन्डमा कति प्रश्न सोधिन्छ (खाली = सबै)"
                : "How many questions this round plays (empty = all listed)"}
              className="h-8 w-16 rounded-[10px] bg-card text-center text-xs"
              aria-label={`${lang === "ne" ? "राउन्ड" : "Round"} ${r.title} — ${lang === "ne" ? "खेल्ने प्रश्न संख्या" : "questions to play"}`}
              onBlur={(e) => {
                const raw = e.target.value.trim()
                const n = Number(raw)
                const next = raw === "" || !Number.isFinite(n) || n < 1 ? null : Math.floor(n)
                const current = hasTarget ? Math.floor(configured) : null
                if (next === current) return
                void bankCall(`qc-${r.id}`, { op: "updateRound", roundId: r.id, patch: { config: { questionCount: next } } })
              }}
            />
          </label>
          <Input
            key={`rdesc-${r.id}`}
            defaultValue={desc}
            placeholder={lang === "ne" ? "छोटो विवरण (जस्तै: गणित, तस्बिर …)" : "Short description (e.g. Math, Pictures …)"}
            className="h-8 min-w-44 flex-1 rounded-[10px] bg-card text-xs"
            aria-label={`${r.title} ${lang === "ne" ? "विवरण" : "description"}`}
            onBlur={(e) => {
              const next = e.target.value.trim()
              if (next === desc) return
              void bankCall(`rd-${r.id}`, { op: "updateRound", roundId: r.id, patch: { config: { desc: next } } })
            }}
          />
        </div>
      </div>
    )
  }

  // ---- the pool (unassigned questions) ----
  const poolQuestions = questions.filter((q) => q.roundId === null && matches(q))
  const poolIsDrop = dragOver === "pool" && dragQid !== null
  // two-pane selection: default to the first round so rounds and questions
  // show together; a stale id (round just deleted) falls back to the pool
  const rawSel = selectedStack ?? rounds[0]?.id ?? "pool"
  const selRound = rawSel === "pool" ? undefined : rounds.find((x) => x.id === rawSel)
  const selStack = selRound ? selRound.id : "pool"
  const paneQuestions = selRound
    ? questions.filter((q) => q.roundId === selRound.id && matches(q))
    : poolQuestions

  async function createRound() {
    const ok = await bankCall("createRound", {
      op: "createRound", moduleId,
      round: { title: rTitle, type: rType, config: rDesc ? { desc: rDesc } : {} },
    })
    if (ok) { setRoundOpen(false); setRTitle(""); setRDesc(""); setRType("direct") }
  }

  return (
    <div className="min-w-0 space-y-4">
      <Tabs value={bankTab} onValueChange={(v) => setBankTab(v as BankTab)} className="min-w-0 gap-4">
        <div className="min-w-0 rounded-[18px] border border-border bg-card p-3 qs-card-shadow sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="flex items-center gap-2 text-sm font-bold text-ink">
              <FileQuestion size={15} className="text-leaf" aria-hidden /> {t(lang, "questionBank")}
            </h3>
            {/* inner tabs — Questions / Rounds / Packs (component state, never the URL) */}
            <TabsList className="rounded-[12px] bg-muted-sand">
              <TabsTrigger value="questions" className="rounded-[10px]">
                {lang === "ne" ? "प्रश्नहरू" : "Questions"}
              </TabsTrigger>
              <TabsTrigger value="rounds" className="rounded-[10px]">
                {lang === "ne" ? "राउन्डहरू" : "Rounds"}
              </TabsTrigger>
              <TabsTrigger value="packs" className="rounded-[10px]">
                {lang === "ne" ? "प्याकहरू" : "Packs"}
              </TabsTrigger>
            </TabsList>
          </div>

          {/* ================= Questions tab ================= */}
          <TabsContent value="questions" className="mt-4 min-w-0 w-full">
            <div className="flex flex-wrap items-center justify-between gap-3">
              {/* segmented module tabs — the two banks have different styles */}
              <div
                role="tablist"
                aria-label={lang === "ne" ? "प्रश्न बैंक छनोट" : "Question bank selection"}
                className="inline-flex overflow-hidden rounded-[12px] border border-border bg-ivory"
              >
                {(["NORMAL", "QUICK"] as const).map((m) => (
                  <button
                    key={m}
                    role="tab"
                    aria-selected={module === m}
                    onClick={() => { setModule(m); setSelectedStack(null) }}
                    className={`px-3.5 py-1.5 text-xs font-bold qs-transition ${
                      module === m ? "bg-leaf text-ivory" : "text-secondary-slate hover:bg-soft-green hover:text-ink"
                    }`}
                  >
                    {m === "NORMAL"
                      ? (lang === "ne" ? "सामान्य क्विज प्रश्नहरू" : "Normal Quiz questions")
                      : (lang === "ne" ? "छिटो प्रश्नहरू" : "Rapid Fire questions")}
                  </button>
                ))}
              </div>
              <Button size="sm" className="rounded-[10px]" onClick={() => { setEditing(null); setCreating(true) }}>
                <Plus aria-hidden /> {lang === "ne" ? "प्रश्न थप" : "New question"}
              </Button>
            </div>

            {/* 2026-12-02 — NORMAL QUIZ OPTIONS: the play mode (rounds-wise or
                all-in-one) + the view (All questions / Round-wise). The mode
                decides how the quiz RUNS; the view decides how this tab LISTS. */}
            {module === "NORMAL" && (
              <div className="mt-3 rounded-[14px] border border-leaf/30 bg-soft-green/25 p-3.5">
                <div className="flex flex-wrap items-start gap-4">
                  {/* play mode: rounds-wise | all-in-one */}
              <div className="min-w-0 w-full flex-1 sm:min-w-[260px]">
                    <p className="text-[10px] font-bold uppercase tracking-wide text-secondary-slate">
                      {lang === "ne" ? "सामान्य क्विज कसरी खेलिन्छ:" : "How the Normal quiz plays:"}
                    </p>
                    <div className="mt-1.5 flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={normalModuleLive || bankBusy !== null}
                        onClick={() => setPlayMode("rounds")}
                        aria-pressed={normalPlayMode === "rounds"}
                        className={`inline-flex items-center gap-2 rounded-[12px] border px-3.5 py-2 text-xs font-bold qs-transition disabled:opacity-60 ${
                          normalPlayMode === "rounds"
                            ? "border-leaf bg-leaf text-ivory"
                            : "border-border bg-ivory text-secondary-slate hover:border-leaf/50"
                        }`}
                      >
                        <Layers size={14} aria-hidden />
                        {lang === "ne" ? "राउन्ड अनुसार" : "Rounds-wise"}
                      </button>
                      <button
                        type="button"
                        disabled={normalModuleLive || bankBusy !== null}
                        onClick={() => setPlayMode("allinone")}
                        aria-pressed={normalPlayMode === "allinone"}
                        className={`inline-flex items-center gap-2 rounded-[12px] border px-3.5 py-2 text-xs font-bold qs-transition disabled:opacity-60 ${
                          normalPlayMode === "allinone"
                            ? "border-leaf bg-leaf text-ivory"
                            : "border-border bg-ivory text-secondary-slate hover:border-leaf/50"
                        }`}
                      >
                        <InfinityIcon size={14} aria-hidden />
                        {lang === "ne" ? "सबै एकै सेटमा" : "All-in-one"}
                      </button>
                      {normalModuleLive && (
                        <span className="self-center text-[10px] font-bold text-[#8a6a1f]">
                          {lang === "ne" ? "क्विज चालु छ — मोड बदल्न मिल्दैन" : "quiz is live — the mode is locked"}
                        </span>
                      )}
                    </div>
                    <p className="mt-1.5 text-[11px] leading-4 text-secondary-slate">
                      {normalPlayMode === "allinone"
                        ? (lang === "ne"
                          ? "पूरा प्रकाशित बैंक एउटै सिधा सेटमा खेलिन्छ — राउन्ड कार्ड र राउन्ड-लक्ष्य हुँदैन।"
                          : "The whole published bank plays as one straight set — no round cards, no round targets.")
                        : (lang === "ne"
                          ? "क्विज राउन्ड पछि राउन्ड खेलिन्छ — हरेक राउन्डको आफ्नै सूची र लक्ष्य।"
                          : "The quiz plays round by round — each round carries its own list and target.")}
                    </p>
                  </div>
                  {/* the view: All questions | Round-wise — only Rounds-wise
                      play has rounds to look at; in all-in-one the selector
                      is hidden and the tab just lists every question flat */}
                  {normalPlayMode === "rounds" && (
                    <div className="min-w-0 w-full flex-1 sm:min-w-[260px]">
                      <p className="text-[10px] font-bold uppercase tracking-wide text-secondary-slate">
                        {lang === "ne" ? "यो ट्याबको दृश्य:" : "This tab's view:"}
                      </p>
                      <div className="mt-1.5 flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => setBankView("all")}
                          aria-pressed={bankView === "all"}
                          className={`inline-flex items-center gap-2 rounded-[12px] border px-3.5 py-2 text-xs font-bold qs-transition ${
                            bankView === "all"
                              ? "border-leaf bg-leaf text-ivory"
                              : "border-border bg-ivory text-secondary-slate hover:border-leaf/50"
                          }`}
                        >
                          <List size={14} aria-hidden />
                          {lang === "ne" ? "सबै प्रश्न" : "All questions"}
                        </button>
                        <button
                          type="button"
                          onClick={() => setBankView("roundwise")}
                          aria-pressed={bankView === "roundwise"}
                          className={`inline-flex items-center gap-2 rounded-[12px] border px-3.5 py-2 text-xs font-bold qs-transition ${
                            bankView === "roundwise"
                              ? "border-leaf bg-leaf text-ivory"
                              : "border-border bg-ivory text-secondary-slate hover:border-leaf/50"
                          }`}
                        >
                          <Layers size={14} aria-hidden />
                          {lang === "ne" ? "राउन्ड अनुसार" : "Round-wise"}
                        </button>
                      </div>
                      <p className="mt-1.5 text-[11px] leading-4 text-secondary-slate">
                        {bankView === "all"
                          ? (lang === "ne"
                            ? "सबै प्रश्न एउटै सूचीमा — हरेक कार्डमा कुन राउन्डमा छ भन्ने ब्याज।"
                            : "Every question in one flat list — each card carries its round badge.")
                          : (lang === "ne"
                            ? "देयाँमा सबै राउन्ड र पूल, दायाँमा छानिएको राउन्डका प्रश्न — दुवै एकैपटक देखिन्छन्; तानेर सार्न सकिन्छ।"
                            : "Rounds and pool on the left, the picked round's questions on the right — both at once; drag to move.")}
                      </p>
                    </div>
                  )}
                </div>
              </div>
            )}

            <p className="mt-2 text-xs text-secondary-slate">
              {module === "NORMAL"
                ? (bankViewNow === "roundwise"
                  ? (lang === "ne"
                    ? "राउन्ड पट्टी: सबै राउन्ड र पूल देयाँ सूचीमा सधैं देखिन्छन् — एउटा छान्नुहोस्, त्यसका प्रश्न दायाँ देखिन्छन्; प्रश्न तानेर कुनै पनि राउन्डमा छोड्नुहोस्। अङ्क Rules ट्याबमा मात्र।"
                    : "Round rail: every round and the pool stay listed on the left — pick one to see its questions on the right; drag questions onto any round in the rail. Points live only in the Rules tab.")
                  : (lang === "ne"
                    ? "सबै प्रश्न एकै सूचीमा — विषय/ढाँचा फिल्टर लगाउनुहोस्; प्रत्येक कार्डमा राउन्ड ब्याज देखिन्छ। अङ्क Rules ट्याबमा मात्र।"
                    : "All questions in one list — filter by category/format; every card shows its round badge. Points live only in the Rules tab."))
                : (lang === "ne"
                  ? "र्‍यापिड क्विजमा राउन्ड हुँदैन — सामान्य सूची। विकल्प + निजी सही कुञ्जी; सहभागीले छनोट गरेर पुष्टि गर्छन्।"
                  : "No rounds in the Rapid Quiz — a plain list. Options + private correct key; participants pick and confirm.")}
            </p>

            {/* filter bar + Publish all (per tab) */}
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <select
                value={fCategory}
                onChange={(e) => setFCategory(e.target.value)}
                aria-label={lang === "ne" ? "विषय फिल्टर" : "Filter by category"}
                className="h-8 rounded-[10px] border border-input bg-ivory px-2 text-xs"
              >
                <option value="">{lang === "ne" ? "सबै विषय" : "All categories"}</option>
                {bankCategories.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
              <select
                value={fFormat}
                onChange={(e) => setFFormat(e.target.value)}
                aria-label={lang === "ne" ? "ढाँचा फिल्टर" : "Filter by format"}
                className="h-8 rounded-[10px] border border-input bg-ivory px-2 text-xs"
              >
                <option value="">{lang === "ne" ? "सबै ढाँचा" : "All formats"}</option>
                {bankFormats.map((f) => <option key={f} value={f}>{f}</option>)}
              </select>
              {/* Publish all — publishes every draft on THIS tab (skips invalid) */}
              <Button
                size="sm" variant="outline" className="h-8 rounded-[10px] border-leaf/40 text-leaf hover:bg-soft-green"
                disabled={bankBusy !== null}
                onClick={publishAll}
                title={lang === "ne"
                  ? "यो ट्याबका सबै ड्राफ्ट प्रश्न एकैसाथ प्रकाशित (अपूर्ण छोडिन्छन्)"
                  : "Publish every draft on this tab at once (invalid ones are skipped)"}
              >
                <CheckCircle2 size={13} aria-hidden /> {lang === "ne" ? "सबै प्रकाशित" : "Publish all"}
              </Button>
              <div className="flex w-full flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setFCategory("")}
                  className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold qs-transition ${fCategory === "" ? "border-leaf bg-leaf text-ivory" : "border-border bg-ivory text-secondary-slate hover:border-leaf/40"}`}
                >
                  {lang === "ne" ? "सबै" : "All"}
                </button>
                {bankCategories.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setFCategory(fCategory === c ? "" : c)}
                    className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold qs-transition ${fCategory === c ? "border-leaf bg-leaf text-ivory" : "border-border bg-ivory text-secondary-slate hover:border-leaf/40"}`}
                  >
                    {c}
                  </button>
                ))}
              </div>
              <span className="ml-auto text-[11px] text-secondary-slate">
                {questions.filter(matches).length}/{questions.length}
              </span>
            </div>

            {/* ---------- the shelves ---------- */}
            {module === "NORMAL" && bankViewNow === "all" ? (
              /* 2026-12-02: ALL QUESTIONS — one flat list, every card carries
                 its round badge (which round it lives in, or the pool). The
                 fix for "I picked All/categories but only rounds showed". */
              <div className="mt-4">
                {questions.length === 0 ? (
                  <div className="rounded-[12px] border border-dashed border-border bg-ivory px-4 py-8 text-center">
                    <p className="text-xs text-secondary-slate">
                      {lang === "ne" ? "यो बैंक खाली छ — 'नयाँ प्रश्न' थिच्नुहोस्।" : "This bank is empty — add a question with 'New question'."}
                    </p>
                  </div>
                ) : questions.filter(matches).length === 0 ? (
                  <p className="rounded-[12px] border border-dashed border-border bg-ivory px-4 py-6 text-center text-xs text-secondary-slate">
                    {lang === "ne" ? "फिल्टरसँग कुनै प्रश्न मिलेन।" : "No questions match the filters."}
                  </p>
                ) : (
                  <ScrollArea className="max-h-[560px] w-full min-w-0 overflow-x-hidden qs-scroll">
                    <ul className="w-full min-w-0 space-y-2.5 pr-3">
                      {questions.filter(matches).map((q) => (
                        <li key={q.id} className="relative">
                          {/* the round badge rides above the card — Rounds-wise
                              play only; all-in-one has no rounds, so no badge
                              there. If the title already says "Round N" it is
                              shown once, never "Round 3 · Round 3". */}
                          {normalPlayMode === "rounds" && (
                            <div className="mb-1 ml-1 flex flex-wrap items-center gap-1.5">
                              {q.roundId ? (
                                (() => {
                                  const r = rounds.find((x) => x.id === q.roundId)
                                  const title = r?.title ?? "—"
                                  const saysRound = /^(?:round|राउन्ड)\s*#?\d*$/i.test(title.trim())
                                  return (
                                    <span className="inline-flex items-center gap-1.5 rounded-full border border-leaf/40 bg-soft-green px-2.5 py-0.5 text-[10px] font-bold text-leaf">
                                      <Layers size={10} aria-hidden />
                                      {saysRound
                                        ? title
                                        : `${lang === "ne" ? "राउन्ड" : "Round"} ${r?.ord ?? "?"} · ${title}`}
                                    </span>
                                  )
                                })()
                              ) : (
                                <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-muted-sand px-2.5 py-0.5 text-[10px] font-bold text-secondary-slate">
                                  <Inbox size={10} aria-hidden />
                                  {lang === "ne" ? "पूल — राउन्ड छैन" : "Pool — no round"}
                                </span>
                              )}
                            </div>
                          )}
                          {renderRow(q)}
                        </li>
                      ))}
                    </ul>
                  </ScrollArea>
                )}
              </div>
            ) : module === "NORMAL" ? (
              /* 2026-12-02: roundwise TWO-PANE — the rail on the left keeps
                 every round and the pool visible at once (each one a drop
                 target), the pane on the right shows the picked stack's
                 questions. Replaces the accordion bookshelf where opening
                 one round shrank the others and the pool hid at the bottom. */
              <div className="mt-4">
                {rounds.length === 0 && (
                  <p className="mb-2.5 rounded-[12px] border border-dashed border-border bg-ivory px-4 py-3 text-center text-xs text-secondary-slate">
                    {lang === "ne" ? "अझ कुनै राउन्ड छैन — " : "No rounds yet — "}
                    <button type="button" className="font-bold text-leaf underline" onClick={() => setRoundOpen(true)}>
                      {lang === "ne" ? "पहिलो राउन्ड थप्नुहोस्" : "add the first round"}
                    </button>
                  </p>
                )}
                <div className="grid items-start gap-3 lg:grid-cols-[240px_minmax(0,1fr)]">
                  {/* the rail — pool first, then the rounds; every item always
                      visible and a drop target; scrolls when rounds grow */}
                  <ScrollArea className="max-h-[440px] w-full min-w-0 qs-scroll">
                    <div className="min-w-0 space-y-1.5 pr-2">
                      {/* the pool sits ABOVE all rounds — dashed border keeps
                          it visually distinct, same drop behaviour */}
                      <button
                        type="button"
                        onClick={() => setSelectedStack("pool")}
                        aria-current={selStack === "pool"}
                        onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = "move"; setDragOver("pool") }}
                        onDragLeave={() => setDragOver((v) => (v === "pool" ? null : v))}
                        onDrop={(e) => { e.preventDefault(); dropInto(null) }}
                        className={`flex w-full items-center gap-2.5 rounded-[12px] border border-dashed px-3 py-2 text-left qs-transition ${
                          poolIsDrop
                            ? "border-leaf bg-soft-green/40 ring-2 ring-leaf/30"
                            : selStack === "pool"
                              ? "border-leaf/50 bg-soft-green/30"
                              : "border-border bg-ivory hover:border-leaf/40"
                        }`}
                      >
                        <Inbox size={14} className="shrink-0 text-secondary-slate" aria-hidden />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-xs font-bold text-ink">
                            {lang === "ne" ? "पूल" : "Pool"}
                          </span>
                          <span className="block text-[10px] text-secondary-slate">
                            {poolQuestions.length} {lang === "ne" ? "प्रश्न" : "questions"}
                          </span>
                        </span>
                      </button>
                      {rounds.map((r) => {
                        const count = questions.filter((x) => x.roundId === r.id).length
                        const isDropTarget = dragOver === r.id && dragQid !== null
                        return (
                          <button
                            key={r.id}
                            type="button"
                            onClick={() => setSelectedStack(r.id)}
                            aria-current={selStack === r.id}
                            onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = "move"; setDragOver(r.id) }}
                            onDragLeave={() => setDragOver((v) => (v === r.id ? null : v))}
                            onDrop={(e) => { e.preventDefault(); dropInto(r.id) }}
                            className={`flex w-full items-center gap-2.5 rounded-[12px] border px-3 py-2 text-left qs-transition ${
                              isDropTarget
                                ? "border-leaf bg-soft-green/40 ring-2 ring-leaf/30"
                                : selStack === r.id
                                  ? "border-leaf/50 bg-soft-green/30"
                                  : "border-border bg-ivory hover:border-leaf/40"
                            }`}
                          >
                            <span className="qs-clock text-sm font-bold text-leaf">{r.ord}</span>
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-xs font-bold text-ink">{r.title}</span>
                              <span className="block text-[10px] text-secondary-slate">
                                {count} {lang === "ne" ? "प्रश्न" : "questions"}
                                {!r.enabled && <span className="ml-1 font-bold text-[#8a6a1f]">({lang === "ne" ? "निष्क्रिय" : "off"})</span>}
                              </span>
                            </span>
                          </button>
                        )
                      })}
                      <button
                        type="button"
                        onClick={() => setRoundOpen(true)}
                        className="flex w-full items-center justify-center gap-1.5 rounded-[12px] border border-border bg-card px-3 py-2 text-xs font-bold text-secondary-slate qs-transition hover:border-leaf/40 hover:text-leaf"
                      >
                        <Plus size={13} aria-hidden /> {lang === "ne" ? "राउन्ड थप" : "New round"}
                      </button>
                    </div>
                  </ScrollArea>

                  {/* the pane — the picked stack's questions */}
                  <div className="rounded-[14px] border border-border bg-card p-4">
                    {selRound ? (
                      <>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="qs-clock text-lg font-bold text-leaf">{selRound.ord}</span>
                          {/* editable title — looks like text until hovered;
                              blur or Enter saves via updateRound { title } */}
                          <Input
                            key={`${selRound.id}-title`}
                            defaultValue={selRound.title}
                            aria-label={`${lang === "ne" ? "राउन्ड" : "Round"} ${selRound.ord} ${lang === "ne" ? "शीर्षक" : "title"}`}
                            className="h-8 min-w-40 flex-1 rounded-[10px] border-transparent bg-transparent text-sm font-bold text-ink qs-transition hover:border-border"
                            onBlur={(e) => {
                              const next = e.target.value.trim()
                              if (!next || next === selRound.title) return
                              void bankCall(`rt-${selRound.id}`, { op: "updateRound", roundId: selRound.id, patch: { title: next } })
                            }}
                            onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur() }}
                          />
                        </div>
                        <p className="mt-0.5 text-[11px] text-secondary-slate">
                          {ROUND_TYPES.find((x) => x.value === selRound.type)?.label ?? selRound.type}
                          {" · "}{paneQuestions.length} {lang === "ne" ? "प्रश्न" : "questions"}
                        </p>
                        {renderRoundControls(selRound)}
                      </>
                    ) : (
                      <div className="flex items-center gap-2">
                        <Inbox size={16} className="shrink-0 text-secondary-slate" aria-hidden />
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-bold text-ink">
                            {lang === "ne" ? "पूल — कुनै राउन्डमा नपरेका" : "Pool — not in any round"}
                          </span>
                          <span className="block text-[11px] text-secondary-slate">
                            {lang === "ne" ? "प्रश्न तानेर देयाँको कुनै पनि राउन्डमा छोड्न सकिन्छ।" : "Drag questions onto any round in the rail."}
                          </span>
                        </span>
                      </div>
                    )}
                    {paneQuestions.length === 0 ? (
                      <p className="mt-3 rounded-[10px] border border-dashed border-leaf/40 bg-soft-green/20 px-3 py-4 text-center text-[11px] text-secondary-slate">
                        {selRound
                          ? (lang === "ne"
                            ? "खाली राउन्ड — देयाँको सूचीबाट पूल वा अर्को राउन्ड छान्नुहोस्, अनि प्रश्न तानेर यो राउन्डमा छोड्नुहोस्।"
                            : "Empty round — pick the pool or another round in the rail, then drag questions onto this one.")
                          : (lang === "ne" ? "पूल खाली छ।" : "The pool is empty.")}
                      </p>
                    ) : (
                  <ScrollArea className="mt-3 max-h-[560px] w-full min-w-0 overflow-x-hidden qs-scroll">
                        <ul className="w-full min-w-0 space-y-2 pr-3">
                          {paneQuestions.map((q) => renderRow(q, { draggable: true }))}
                        </ul>
                      </ScrollArea>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              /* ---------- Rapid: plain list, no rounds ---------- */
              <div className="mt-4">
                {questions.length === 0 ? (
                  <StateEmpty />
                ) : (
                  <ScrollArea className="max-h-[520px] w-full min-w-0 overflow-x-hidden qs-scroll">
                    <ul className="w-full min-w-0 space-y-2.5">
                      {questions.filter(matches).map((q) => renderRow(q))}
                    </ul>
                  </ScrollArea>
                )}
              </div>
            )}
          </TabsContent>

          {/* ================= Rounds tab ================= */}
          <TabsContent value="rounds" className="mt-4">
            {module === "NORMAL" ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="max-w-xl text-xs leading-5 text-secondary-slate">
                    {lang === "ne"
                      ? "हरेक राउन्ड प्रश्नहरूको स्ट्याक हो — कति प्रश्न खेल्ने, क्रम, विवरण र निष्क्रियता यहाँ मिलाउनुहोस्। प्रश्नहरू सार्न 'प्रश्नहरू' ट्याबमा तान्नुहोस् वा 'Move' थिच्नुहोस्।"
                      : "Every round is a stack of questions — set how many it plays, reorder, duplicate or disable here. Move questions by dragging (or 'Move') in the Questions tab."}
                  </p>
                  <Button size="sm" variant="outline" className="rounded-[10px]" onClick={() => setRoundOpen(true)}>
                    <Layers aria-hidden /> {lang === "ne" ? "राउन्ड थप" : "New round"}
                  </Button>
                </div>
                <div className="mt-3 space-y-2.5">
                  {rounds.length === 0 && (
                    <p className="rounded-[12px] border border-dashed border-border bg-ivory px-4 py-6 text-center text-xs text-secondary-slate">
                      {lang === "ne" ? "अझ कुनै राउन्ड छैन — " : "No rounds yet — "}
                      <button type="button" className="font-bold text-leaf underline" onClick={() => setRoundOpen(true)}>
                        {lang === "ne" ? "पहिलो राउन्ड थप्नुहोस्" : "add the first round"}
                      </button>
                    </p>
                  )}
                  {rounds.map(renderRoundCard)}
                </div>
              </>
            ) : (
              /* Rapid Fire plays one straight timed set — no rounds to manage */
              <div className="rounded-[14px] border border-dashed border-border bg-ivory px-6 py-10 text-center">
                <Flame size={24} className="mx-auto text-gold" aria-hidden />
                <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-secondary-slate">
                  {lang === "ne"
                    ? "र्‍यापिड फायरमा राउन्डहरू हुँदैनन् — यसले एउटै सिधा, समयबद्ध प्रश्न सेट खेलाउँछ। यसका प्रश्नहरू 'प्रश्नहरू' ट्याबमा मिलाउनुहोस्।"
                    : "Rapid Fire has no rounds — it plays one straight timed question set. Manage its questions in the Questions tab."}
                </p>
                <Button
                  size="sm" variant="outline" className="mt-3 rounded-[10px]"
                  onClick={() => setBankTab("questions")}
                >
                  {lang === "ne" ? "प्रश्नहरू ट्याब खोल्नुहोस्" : "Open the Questions tab"}
                </Button>
              </div>
            )}
          </TabsContent>
        </div>

        {/* ================= Packs tab — its own card, as before ================= */}
        <TabsContent value="packs">
          <QuestionPacks competitionId={competitionId} />
        </TabsContent>
      </Tabs>

      {(creating || editing) && (
        <QuestionEditor
          competitionId={competitionId}
          moduleId={moduleId}
          type={module}
          question={editing}
          categories={data.categories}
          media={data.media}
          rounds={data.rounds.filter((r) => r.moduleId === moduleId)}
          onClose={(saved) => { setCreating(false); setEditing(null); if (saved) poll.refresh() }}
        />
      )}

      {/* new round dialog */}
      <Dialog open={roundOpen} onOpenChange={setRoundOpen}>
        <DialogContent className="rounded-[18px] sm:max-w-[480px]">
          <DialogHeader>
            <DialogTitle className="font-editorial">{lang === "ne" ? "नयाँ राउन्ड (स्ट्याक)" : "New round (stack)"}</DialogTitle>
            <DialogDescription>
              {lang === "ne" ? "शीर्षक र छोटो विवरण दिनुहोस् — Cockpit मा 'Round N — विवरण' देखिन्छ।" : "Give a title and short description — the cockpit shows it as 'Round N — description'."}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="rd-title">{lang === "ne" ? "शीर्षक" : "Title"}</Label>
              <Input id="rd-title" value={rTitle} onChange={(e) => setRTitle(e.target.value)} className="rounded-[10px]" placeholder="e.g. Round 2" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="rd-desc">{lang === "ne" ? "छोटो विवरण" : "Short description"}</Label>
              <Input id="rd-desc" value={rDesc} onChange={(e) => setRDesc(e.target.value)} className="rounded-[10px]" placeholder={lang === "ne" ? "जस्तै: गणित / तस्बिर / अडियो" : "e.g. Math / Pictures / Audio"} />
            </div>
            <div className="space-y-1.5">
              <Label>{lang === "ne" ? "प्रकार" : "Type"}</Label>
              <div className="flex flex-wrap gap-1.5">
                {ROUND_TYPES.map((x) => (
                  <button
                    key={x.value}
                    type="button"
                    onClick={() => setRType(x.value)}
                    className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold qs-transition ${
                      rType === x.value ? "border-leaf bg-leaf text-ivory" : "border-border bg-ivory text-secondary-slate hover:bg-soft-green"
                    }`}
                  >
                    {x.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button onClick={createRound} disabled={!rTitle || rTitle.trim().length < 2 || bankBusy !== null} className="rounded-[10px]">
              {bankBusy === "createRound" ? t(lang, "loading") : (lang === "ne" ? "सिर्जना" : "Create")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 2026-12-02: the on-screen preview — how the question looks on a
          participant desk / the projector (screen icon on every card) */}
      <ScreenPreviewDialog question={previewQ} rounds={rounds} onClose={() => setPreviewQ(null)} />
    </div>
  )
}

// ---------------------------------------------------------------- screen preview

/** The desk/projector mock: the question exactly as the hall sees it —
 *  category chip, points, the big prompt, bilingual line and any media. */
function ScreenPreviewDialog({ question, rounds, onClose }: {
  question: QuestionRow | null
  rounds: RoundRow[]
  onClose: () => void
}) {
  const { lang } = useLang()
  const round = question?.roundId ? rounds.find((r) => r.id === question.roundId) : null
  return (
    <Dialog open={!!question} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="rounded-[18px] sm:max-w-[680px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 font-editorial">
            <MonitorPlay size={15} className="text-leaf" aria-hidden />
            {lang === "ne" ? "स्क्रिनमा कस्तो देखिन्छ" : "How it looks on screen"}
          </DialogTitle>
          <DialogDescription>
            {lang === "ne"
              ? "सहभागी डेस्क र प्रोजेक्टरमा प्रश्न यसै देखिन्छ (निजी उत्तर कहिल्यै देखिँदैन)।"
              : "Participant desks and the projector show exactly this (the private answer never appears)."}
          </DialogDescription>
        </DialogHeader>
        {question && (
          <div className="rounded-[14px] border border-border bg-ivory p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold">
              <div className="flex flex-wrap items-center gap-2">
                {question.categoryName && (
                  <span className="rounded-full border border-leaf/30 bg-soft-green px-3 py-1 text-xs font-bold text-leaf">{question.categoryName}</span>
                )}
                {round && (
                  <span className="rounded-full border border-gold/40 bg-gold/10 px-3 py-1 text-xs font-bold text-[#8a6a1f]">
                    {lang === "ne" ? `राउन्ड ${round.ord}` : `Round ${round.ord}`} · {round.title}
                  </span>
                )}
              </div>
              <span className="text-xs font-semibold text-secondary-slate">{question.points} pts</span>
            </div>
            <div className="mt-5 min-h-[90px] text-center">
              <p className="mx-auto max-w-xl text-xl font-semibold leading-relaxed text-ink qs-wrap-anywhere">
                {question.prompt || (question.format !== "text" ? `(${question.format} ${lang === "ne" ? "मिडिया प्रश्न" : "media question"})` : "—")}
              </p>
              {question.promptNp && (
                <p className="font-np mx-auto mt-3 max-w-lg text-lg text-secondary-slate qs-wrap-anywhere">{question.promptNp}</p>
              )}
            </div>
            {question.media.length > 0 && (
              <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
                {question.media.map((m) => (
                  <div key={m.mediaId} className="flex max-w-xs flex-col items-center gap-1">
                    {m.kind === "image" && <img src={m.url} alt={m.caption ?? ""} className="max-h-40 rounded-[10px] border border-border object-contain" />}
                    {m.kind === "audio" && <audio controls preload="metadata" src={m.url} className="w-64" />}
                    {m.kind === "video" && <video controls preload="metadata" src={m.url} className="max-h-40 rounded-[10px] border border-border" />}
                    {m.caption && <span className="text-[11px] text-secondary-slate">{m.caption}</span>}
                  </div>
                ))}
              </div>
            )}
            <p className="mt-5 text-center text-[11px] text-secondary-slate">
              {lang === "ne"
                ? "उत्तर आवाजमा दिइन्छ; सञ्चालकले निर्णय रेकर्ड गर्छन्।"
                : "Answers are given verbally; the host records the verdict."}
            </p>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}

// ---------------------------------------------------------------- Question editor

function QuestionEditor(props: {
  competitionId: string
  moduleId: string
  type: "NORMAL" | "QUICK"
  question: AuthoringState["questions"][number] | null
  categories: AuthoringState["categories"]
  media: AuthoringState["media"]
  rounds: AuthoringState["rounds"]
  onClose: (saved: boolean) => void
}) {
  const { lang } = useLang()
  const { competitionId, moduleId, type, question, categories, media, rounds, onClose } = props
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [form, setForm] = useState(() => ({
    prompt: question?.prompt ?? "",
    promptNp: question?.promptNp ?? "",
    answer: question?.answer ?? "",
    answerNp: question?.answerNp ?? "",
    explanation: question?.explanation ?? "",
    format: question?.format ?? "text",
    categoryId: question?.categoryId ?? null,
    roundId: question?.roundId ?? null,
    status: question?.status ?? ("draft" as string),
    options: question?.options ?? ["", "", "", ""],
    correctIndex: question?.correctIndex ?? 0,
    alternatives: ((question?.meta?.alternatives as string[]) ?? []).join("\n"),
    mediaIds: question?.media ?? [],
  }))
  const fileRef = useRef<HTMLInputElement>(null)
  const [uploading, setUploading] = useState(false)

  function set<K extends keyof typeof form>(k: K, v: (typeof form)[K]) {
    setForm((f) => ({ ...f, [k]: v }))
  }

  async function upload(files: FileList | null) {
    if (!files?.length) return
    setUploading(true); setErr(null)
    try {
      for (const file of Array.from(files)) {
        const fd = new FormData()
        fd.append("file", file)
        const res = await fetch(`/api/competitions/${competitionId}/media`, {
          method: "POST",
          credentials: "same-origin",
          body: fd,
        })
        const j = await res.json()
        if (!res.ok) throw new Error(j?.error?.message ?? "upload failed")
        set("mediaIds", [...form.mediaIds, { mediaId: j.data.id, url: j.data.url, kind: j.data.kind, mime: j.data.mime, caption: "", ord: form.mediaIds.length }])
      }
      toast({ description: lang === "ne" ? "मिडिया थपियो" : "Media attached" })
    } catch (e) {
      setErr(e instanceof Error ? e.message : "upload failed")
    } finally { setUploading(false); if (fileRef.current) fileRef.current.value = "" }
  }

  async function save(status?: string) {
    setBusy(true); setErr(null)
    try {
      // NOTE: no points field — points are decided in the Rules tab only
      const payload = {
        moduleId,
        type,
        format: form.format,
        prompt: form.prompt || undefined,
        promptNp: form.promptNp || undefined,
        answer: type === "NORMAL" ? form.answer : undefined,
        answerNp: type === "NORMAL" ? form.answerNp || undefined : undefined,
        explanation: form.explanation || undefined,
        categoryId: form.categoryId,
        roundId: type === "NORMAL" ? form.roundId : null,
        status: status ?? form.status,
        options: type === "QUICK" ? form.options.filter((o) => o.trim()) : undefined,
        correctIndex: type === "QUICK" ? form.correctIndex : undefined,
        meta: { alternatives: form.alternatives.split("\n").map((s) => s.trim()).filter(Boolean) },
        mediaIds: form.mediaIds.map((m, i) => ({ mediaId: m.mediaId, caption: m.caption || undefined, ord: i })),
      }
      if (question) {
        await apiPost(`/api/competitions/${competitionId}/authoring`, {
          op: "updateQuestion", questionId: question.id, patch: payload,
        })
      } else {
        await apiPost(`/api/competitions/${competitionId}/authoring`, {
          op: "createQuestion", question: payload,
        })
      }
      onClose(true)
    } catch (e) {
      setErr(e instanceof ApiCallError ? e.message : t(lang, "error"))
    } finally { setBusy(false) }
  }

  return (
    <Dialog open onOpenChange={(v) => !v && onClose(false)}>
      <DialogContent className="max-h-[90vh] overflow-y-auto rounded-[18px] sm:max-w-[640px]">
        <DialogHeader>
          <DialogTitle className="font-editorial">
            {question ? (lang === "ne" ? "प्रश्न सम्पादन" : "Edit question") : lang === "ne" ? "नयाँ प्रश्न" : "New question"}
            <span className="ml-2 font-sans text-xs font-normal text-secondary-slate">{type === "NORMAL" ? t(lang, "normalModule") : t(lang, "quickModule")}</span>
          </DialogTitle>
          <DialogDescription>
            {lang === "ne"
              ? "द्विभाषी प्रश्न, निजी उत्तर, वैकल्पिक शब्द र मिडिया। अङ्क Rules ट्याबमा मात्र निर्धारित हुन्छन्।"
              : "Bilingual prompt, private answer, accepted variants and media. Points are decided ONLY in the Rules tab."}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          {/* format */}
          <div className="space-y-1.5">
            <Label>{lang === "ne" ? "प्राथमिक ढाँचा" : "Primary format"}</Label>
            <div className="flex flex-wrap gap-1.5">
              {FORMATS.map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => set("format", f as never)}
                  className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold qs-transition ${
                    form.format === f ? "border-leaf bg-leaf text-ivory" : "border-border bg-ivory text-secondary-slate hover:bg-soft-green"
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
            {form.format !== "text" && (
              <p className="text-[11px] text-secondary-slate">
                {lang === "ne" ? "मिडिया-मात्र प्रश्नलाई तटस्थ निर्देशन दिन सकिन्छ; उत्तर कहिल्यै क्याप्सनमा हुँदैन।" : "Media-only questions may carry a neutral instruction; never the answer in a caption."}
              </p>
            )}
          </div>

          {/* bilingual prompt */}
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="q-en">Prompt (English) {form.format === "text" && <span className="text-destructive">*</span>}</Label>
              <textarea
                id="q-en" rows={3} value={form.prompt}
                onChange={(e) => set("prompt", e.target.value)}
                className="w-full rounded-[10px] border border-input bg-ivory px-3 py-2 text-sm"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="q-np">
                {lang === "ne" ? "प्रश्न (नेपाली) — वैकल्पिक" : "Prompt (Nepali) — optional"}
              </Label>
              <textarea
                id="q-np" rows={3} value={form.promptNp} onChange={(e) => set("promptNp", e.target.value)}
                className="font-np w-full rounded-[10px] border border-input bg-ivory px-3 py-2 text-sm"
              />
            </div>
          </div>

          {/* media */}
          <div className="space-y-1.5 rounded-[12px] border border-dashed border-border bg-ivory p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Label className="text-xs">{lang === "ne" ? "मिडिया (तस्बिर/अडियो/भिडियो)" : "Media (image/audio/video)"}</Label>
              <div className="flex items-center gap-2">
                <input ref={fileRef} type="file" multiple accept="image/png,image/jpeg,image/webp,audio/mpeg,audio/wav,audio/mp4,video/mp4,video/webm" className="hidden" onChange={(e) => upload(e.target.files)} />
                <Button size="sm" variant="outline" className="h-8 rounded-[10px]" disabled={uploading} onClick={() => fileRef.current?.click()}>
                  <Upload size={13} aria-hidden /> {uploading ? t(lang, "loading") : lang === "ne" ? "अपलोड" : "Upload"}
                </Button>
              </div>
            </div>
            {form.mediaIds.length === 0 ? (
              <p className="text-[11px] text-secondary-slate">
                {lang === "ne" ? "फाइल छान्दा वास्तविक ढाँचा जाँचिन्छ (PNG/JPEG/WebP, MP3/WAV/M4A, MP4/WebM)।" : "Uploads are content-validated (PNG/JPEG/WebP, MP3/WAV/M4A, MP4/WebM)."}
              </p>
            ) : (
              <ul className="space-y-1.5">
                {form.mediaIds.map((m, i) => (
                  <li key={m.mediaId} className="flex items-center gap-2 rounded-[10px] border border-border bg-card px-2.5 py-1.5">
                    <Badge variant="outline" className="rounded-full border-border text-[10px]">{m.kind}</Badge>
                    {m.kind === "image" && (
                      <img src={m.url} alt="" className="h-8 w-12 rounded object-cover" />
                    )}
                    <Input
                      value={m.caption ?? ""}
                      placeholder={lang === "ne" ? "तटस्थ क्याप्सन (वैकल्पिक)" : "Neutral caption (optional)"}
                      onChange={(e) => set("mediaIds", form.mediaIds.map((x, j) => j === i ? { ...x, caption: e.target.value } : x))}
                      className="h-7 flex-1 rounded-[8px] bg-ivory text-xs"
                    />
                    <Button size="sm" variant="ghost" className="h-7 w-7 rounded-[8px] p-0 text-destructive" onClick={() => set("mediaIds", form.mediaIds.filter((_, j) => j !== i))} aria-label="Remove">
                      <Trash2 size={13} />
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* answer / options */}
          {type === "NORMAL" ? (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="q-ans">
                    {lang === "ne" ? "निजी सही उत्तर" : "Private correct answer"} <span className="text-destructive">*</span>
                  </Label>
                  <Input id="q-ans" value={form.answer} onChange={(e) => set("answer", e.target.value)} className="rounded-[10px] bg-soft-green/40" />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="q-ans-np">
                    {lang === "ne" ? "उत्तर (नेपाली) — वैकल्पिक" : "Answer (Nepali) — optional"}
                  </Label>
                  <Input id="q-ans-np" value={form.answerNp} onChange={(e) => set("answerNp", e.target.value)} className="font-np rounded-[10px] bg-soft-green/40" />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="q-alt">{lang === "ne" ? "स्वीकार्य वैकल्पिक उत्तर (प्रति लाइन एक)" : "Accepted variants (one per line)"}</Label>
                <textarea
                  id="q-alt" rows={2} value={form.alternatives} onChange={(e) => set("alternatives", e.target.value)}
                  className="w-full rounded-[10px] border border-input bg-ivory px-3 py-2 text-xs"
                />
              </div>
            </>
          ) : (
            <div className="space-y-2">
              <Label>{lang === "ne" ? "विकल्प र निजी सही कुञ्जी" : "Options and private correct key"}</Label>
              {form.options.map((o, i) => (
                <div key={i} className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => set("correctIndex", i)}
                    className={`h-7 w-7 shrink-0 rounded-full border text-xs font-bold qs-transition ${
                      form.correctIndex === i ? "border-leaf bg-leaf text-ivory" : "border-border bg-ivory text-secondary-slate"
                    }`}
                    aria-label={`Mark option ${String.fromCharCode(65 + i)} correct`}
                  >
                    {String.fromCharCode(65 + i)}
                  </button>
                  <Input
                    value={o}
                    onChange={(e) => set("options", form.options.map((x, j) => (j === i ? e.target.value : x)))}
                    className="h-8 rounded-[10px] bg-ivory text-sm"
                    placeholder={`Option ${String.fromCharCode(65 + i)}`}
                  />
                </div>
              ))}
            </div>
          )}

          {/* category + round — rounds ONLY on the Normal quiz */}
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="q-cat">{lang === "ne" ? "विषय" : "Category"}</Label>
              <select
                id="q-cat" value={form.categoryId ?? ""}
                onChange={(e) => set("categoryId", e.target.value || null)}
                className="h-9 w-full rounded-[10px] border border-input bg-ivory px-2 text-sm"
              >
                <option value="">—</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
            {type === "NORMAL" && (
              <div className="space-y-1.5">
                <Label htmlFor="q-round">{lang === "ne" ? "राउन्ड (स्ट्याक)" : "Round (stack)"}</Label>
                <select
                  id="q-round" value={form.roundId ?? ""}
                  onChange={(e) => set("roundId", e.target.value || null)}
                  className="h-9 w-full rounded-[10px] border border-input bg-ivory px-2 text-sm"
                >
                  <option value="">{lang === "ne" ? "पूल (कुनै राउन्ड छैन)" : "Pool (no round)"}</option>
                  {rounds.map((r) => (
                    <option key={r.id} value={r.id}>{r.title}</option>
                  ))}
                </select>
                <p className="text-[10px] text-secondary-slate">
                  {lang === "ne" ? "पुस्तक-आलमारीमा तानेर पनि सार्न सकिन्छ।" : "You can also drag it in the bookshelf."}
                </p>
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="q-exp">{lang === "ne" ? "व्याख्या टिपोट" : "Explanatory notes"}</Label>
            <textarea
              id="q-exp" rows={2} value={form.explanation} onChange={(e) => set("explanation", e.target.value)}
              className="w-full rounded-[10px] border border-input bg-ivory px-3 py-2 text-xs"
            />
          </div>

          {err && <p className="text-sm font-semibold text-destructive" role="alert">{err}</p>}
        </div>

        <DialogFooter className="flex-wrap gap-2">
          <Button variant="outline" className="rounded-[10px]" disabled={busy} onClick={() => save("draft")}>
            <Save aria-hidden /> {lang === "ne" ? "ड्राफ्ट सुरक्षित" : "Save draft"}
          </Button>
          <Button className="rounded-[10px]" disabled={busy} onClick={() => save("published")}>
            <CheckCircle2 aria-hidden /> {lang === "ne" ? "प्रकाशित" : "Publish"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// ---------------------------------------------------------------- Question Packs

interface PackPreview {
  ok: boolean
  packId: string
  title: string
  counts: { new: number; duplicate: number; conflict: number; invalid: number }
  rows: { packQuestionId: string; module: string; promptEn: string; status: string; reason?: string }[]
  missingAssets: string[]
  errors: string[]
}

function QuestionPacks({ competitionId }: { competitionId: string }) {
  const { lang } = useLang()
  const [preview, setPreview] = useState<PackPreview | null>(null)
  const [pack, setPack] = useState<Record<string, unknown> | null>(null)
  const [busy, setBusy] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [fileName, setFileName] = useState("")
  const fileRef = useRef<HTMLInputElement>(null)
  const mediaFolderRef = useRef<HTMLInputElement>(null)
  const [mediaFiles, setMediaFiles] = useState<File[]>([])
  const [mediaFolderName, setMediaFolderName] = useState("")

  // Export must go through fetch + blob so HTTP error bodies (401/403 JSON)
  // surface as toasts — a bare <a download> would silently fail.
  async function exportPack() {
    setExporting(true)
    try {
      const res = await fetch(`/api/competitions/${competitionId}/pack`, { credentials: "same-origin" })
      if (!res.ok) {
        const j = (await res.json().catch(() => null)) as { error?: { code?: string; message?: string } } | null
        toast({
          variant: "destructive",
          description: j?.error
            ? `${j.error.code ?? "ERROR"} — ${j.error.message ?? (lang === "ne" ? "निर्यात असफल।" : "Export failed.")}`
            : (lang === "ne" ? "निर्यात असफल।" : "Export failed."),
        })
        return
      }
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement("a")
      a.href = url
      a.download = "quizschool-pack.json"
      document.body.appendChild(a)
      a.click()
      a.remove()
      URL.revokeObjectURL(url)
      toast({ description: lang === "ne" ? "प्याक निर्यात भयो — quizschool-pack.json" : "Pack exported — quizschool-pack.json" })
    } catch {
      toast({ variant: "destructive", description: t(lang, "error") })
    } finally {
      setExporting(false)
    }
  }

  async function pick(files: FileList | null) {
    const f = files?.[0]
    if (!f) return
    setFileName(f.name)
    try {
      const text = await f.text()
      const parsed = JSON.parse(text)
      // Packs exported from another event refer to that event's media IDs.
      // Resolve those IDs to content hashes before preview/commit so a local
      // media folder can supply the matching binaries in this event.
      if (parsed && Array.isArray(parsed.assets) && Array.isArray(parsed.questions)) {
        const hashById = new Map<string, string>(parsed.assets
          .filter((a: { mediaId?: unknown; sha256?: unknown }) => typeof a.mediaId === "string" && typeof a.sha256 === "string")
          .map((a: { mediaId: string; sha256: string }) => [a.mediaId, a.sha256]))
        for (const q of parsed.questions) {
          if (Array.isArray(q.media)) q.media = q.media.map((m: { mediaId: string }) => ({ ...m, mediaId: hashById.get(m.mediaId) ?? m.mediaId }))
        }
      }
      setPack(parsed)
      const p = await previewPack(parsed)
      setPreview(p)
    } catch (e) {
      setPreview({
        ok: false, packId: "?", title: f.name,
        counts: { new: 0, duplicate: 0, conflict: 0, invalid: 0 },
        rows: [], missingAssets: [],
        errors: [e instanceof Error ? e.message : "Invalid JSON"],
      })
    }
  }

  async function previewPack(value: unknown) {
    return apiPost<PackPreview>(`/api/competitions/${competitionId}/pack`, { op: "preview", pack: value })
  }

  async function uploadFolderMedia() {
    if (!pack || mediaFiles.length === 0) return
    setBusy(true)
    try {
      const wanted = new Set(preview?.missingAssets ?? [])
      let uploaded = 0
      for (const file of mediaFiles) {
        const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer())
        const hash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("")
        if (!wanted.has(hash)) continue
        const form = new FormData()
        form.append("file", file, file.name)
        const response = await fetch(`/api/competitions/${competitionId}/media`, { method: "POST", credentials: "same-origin", body: form })
        if (!response.ok) {
          const body = await response.json().catch(() => null)
          throw new Error(body?.error?.message ?? `Upload failed for ${file.name}`)
        }
        uploaded++
      }
      const nextPreview = await previewPack(pack)
      setPreview(nextPreview)
      toast({ description: `${uploaded} matching media file${uploaded === 1 ? "" : "s"} uploaded; preview refreshed.` })
    } catch (e) {
      toast({ variant: "destructive", description: e instanceof Error ? e.message : t(lang, "error") })
    } finally {
      setBusy(false)
    }
  }

  async function commit(mode: "skip_existing" | "new_revision") {
    if (!pack) return
    setBusy(true)
    try {
      const r = await apiPost<{ data: { created: number; skipped: number; revised: number } }>(
        `/api/competitions/${competitionId}/pack`,
        { op: "commit", pack, mode }
      )
      toast({ description: `+${r.data.created} new · ${r.data.skipped} skipped · ${r.data.revised} revised` })
      setPreview(null); setPack(null); setFileName("")
    } catch (e) {
      toast({ variant: "destructive", description: e instanceof ApiCallError ? e.message : t(lang, "error") })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="rounded-[18px] border border-border bg-card p-5 qs-card-shadow">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 text-sm font-bold text-ink">
            <Package size={15} className="text-leaf" aria-hidden /> {lang === "ne" ? "प्रश्न प्याक" : "Question Packs"}
          </h3>
          <p className="mt-1 max-w-xl text-xs leading-5 text-secondary-slate">
            {lang === "ne"
              ? "बहनसक्ने JSON ढाँचा; निर्यातमा निजी उत्तर हुन्छ — गोप्य राख्नुहोस्। आयातअघि पूर्वावलोकन अनिवार्य। आयातित प्रश्न ड्राफ्टमा आउँछन् — 'प्रश्नहरू' ट्याबको 'सबै प्रकाशित' ले एकैसाथ प्रकाशित गर्न सकिन्छ।"
              : "Portable JSON format; exports contain private answers — treat as confidential. Preview before import is mandatory. Imported questions land as drafts — use 'Publish all' in the Questions tab to publish them in one click."}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={(e) => pick(e.target.files)} />
          <input ref={mediaFolderRef} type="file" className="hidden" multiple {...({ webkitdirectory: "" } as Record<string, string>)} onChange={(e) => { const files = Array.from(e.target.files ?? []); setMediaFiles(files); setMediaFolderName(files[0]?.webkitRelativePath.split("/")[0] ?? "") }} />
          <Button size="sm" variant="outline" className="rounded-[10px]" onClick={() => fileRef.current?.click()}>
            <FileJson aria-hidden /> {lang === "ne" ? "आयात (पूर्वावलोकन)" : "Import (preview)"}
          </Button>
          <Button size="sm" variant="outline" className="rounded-[10px]" disabled={exporting} onClick={exportPack}>
            <Download aria-hidden /> {exporting ? t(lang, "loading") : (lang === "ne" ? "निर्यात" : "Export")}
          </Button>
        </div>
      </div>

      {fileName && (
        <p className="mt-2 text-[11px] font-mono text-secondary-slate">{fileName}</p>
      )}

      {pack && (
        <div className="mt-3 flex flex-wrap items-center gap-2 rounded-[12px] border border-border bg-ivory px-3 py-2">
          <Button size="sm" variant="outline" className="rounded-[10px]" onClick={() => mediaFolderRef.current?.click()}>
            <FolderInput size={14} aria-hidden /> {mediaFolderName || (lang === "ne" ? "मिडिया फोल्डर छान्नुहोस्" : "Choose media folder")}
          </Button>
          {mediaFiles.length > 0 && <Button size="sm" className="rounded-[10px]" disabled={busy} onClick={uploadFolderMedia}>{busy ? t(lang, "loading") : `Upload matching files (${mediaFiles.length})`}</Button>}
          <span className="text-[11px] text-secondary-slate">Files are matched by SHA-256; unmatched files are ignored.</span>
        </div>
      )}

      {preview && (
        <div className="mt-4 rounded-[14px] border border-border bg-ivory p-4">
          <p className="text-xs font-bold text-ink">
            {lang === "ne" ? "आयात पूर्वावलोकन — पुष्टि गर्नुअघि समीक्षा गर्नुहोस्" : "Import preview — review before confirming"}
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-3 text-xs font-bold">
            <span className="text-ink">{preview.title}</span>
            <span className="rounded-full bg-soft-green px-2 py-0.5 text-leaf">{preview.counts.new} new</span>
            <span className="rounded-full bg-muted-sand px-2 py-0.5 text-secondary-slate">{preview.counts.duplicate} duplicate</span>
            <span className="rounded-full bg-gold/20 px-2 py-0.5 text-[#8a6a1f]">{preview.counts.conflict} conflict</span>
            <span className="rounded-full bg-destructive/10 px-2 py-0.5 text-destructive">{preview.counts.invalid} invalid</span>
          </div>
          <p className="mt-1.5 text-[11px] leading-4 text-secondary-slate">
            {lang === "ne"
              ? "डुप्लिकेट पहिचान अक्षर-संवेदनशीलता, खालीठाउँ र विरामचिह्न बेवास्ता गरेर पाठको आधारमा हुन्छ — जस्तै \"What is the capital of Nepal?\" = \"what is the capital of nepal ?\"। डुप्लिकेट तिनीहरूको कारणसहित तल छुट्टिएर देखिन्छन्।"
              : "Duplicates are detected by normalized TEXT — case, spacing and punctuation differences are ignored (\"What is the capital of Nepal?\" = \"what is the capital of nepal ?\"). Each duplicate is listed below with its reason."}
          </p>
          {preview.errors.length > 0 && (
            <ul className="mt-2 space-y-1 text-xs text-destructive">
              {preview.errors.map((e, i) => <li key={i}><XCircle className="inline" size={12} aria-hidden /> {e}</li>)}
            </ul>
          )}
          {preview.missingAssets.length > 0 && (
            <p className="mt-2 rounded-[10px] border border-gold/50 bg-gold/10 px-3 py-1.5 text-[11px] text-[#8a6a1f]">
              <AlertTriangle className="inline" size={12} aria-hidden />{" "}
              {lang === "ne"
                ? `${preview.missingAssets.length} मिडिया यो कार्यक्रममा छैनन् — पहिले अपलोड गर्नुहोस् (JSON मात्र मिडिया ब्याकअप होइन)।`
                : `${preview.missingAssets.length} media not present in this event — upload them first (JSON alone is not a media backup).`}
            </p>
          )}
          <ScrollArea className="mt-3 max-h-44 qs-scroll">
            <ul className="space-y-1 text-xs">
              {preview.rows.map((r, i) => (
                <li key={i} className="flex items-center gap-2">
                  {r.status === "invalid"
                    ? <XCircle size={13} className="shrink-0 text-destructive" aria-hidden />
                    : r.status === "conflict"
                      ? <AlertTriangle size={13} className="shrink-0 text-[#8a6a1f]" aria-hidden />
                      : r.status === "duplicate"
                        ? <span className="shrink-0 text-secondary-slate">=</span>
                        : <CheckCircle2 size={13} className="shrink-0 text-leaf" aria-hidden />}
                  <span className="font-mono text-[10px] text-secondary-slate">{r.packQuestionId}</span>
                  <span className="truncate">{r.promptEn}</span>
                  {r.reason && <span className="text-destructive">— {r.reason}</span>}
                </li>
              ))}
            </ul>
          </ScrollArea>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button size="sm" className="rounded-[10px] bg-leaf hover:bg-leaf/90" disabled={busy || !preview.ok || preview.counts.new + preview.counts.conflict === 0} onClick={() => commit("skip_existing")}>
              <CheckCircle2 size={13} aria-hidden />
              {busy
                ? (lang === "ne" ? "सुरक्षित हुँदै …" : "Saving …")
                : (lang === "ne" ? "आयात पुष्टि गर्नुहोस् (डुप्लिकेट छोडिन्छ)" : "Confirm Import (duplicates skipped)")}
            </Button>
            {preview.counts.conflict > 0 && (
              <Button size="sm" variant="outline" className="rounded-[10px]" disabled={busy || !preview.ok} onClick={() => commit("new_revision")}>
                {lang === "ne" ? "द्वन्द्वलाई नयाँ संस्करण" : "Conflicts → new revision"}
              </Button>
            )}
            <Button size="sm" variant="ghost" className="rounded-[10px]" disabled={busy} onClick={() => { setPreview(null); setPack(null); setFileName("") }}>
              <XCircle size={13} aria-hidden />
              {lang === "ne" ? "आयात रद्द" : "Cancel Import"}
            </Button>
          </div>
        </div>
      )}

      <p className="mt-3 flex flex-wrap items-center gap-2 text-[11px] text-secondary-slate">
        {lang === "ne" ? "ढाँचा विवरण:" : "Format spec:"} <code className="rounded bg-muted-sand px-1">docs/QUESTION_PACK_FORMAT.md</code>
      </p>
    </div>
  )
}
