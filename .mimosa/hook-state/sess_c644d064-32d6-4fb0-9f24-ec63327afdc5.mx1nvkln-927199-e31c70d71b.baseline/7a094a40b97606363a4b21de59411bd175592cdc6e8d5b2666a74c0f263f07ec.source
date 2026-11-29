"use client"

import { useCallback, useState } from "react"
import { apiGet, apiPost, ApiCallError } from "@/lib/client/api"
import { useLang, usePolling } from "@/lib/client/hooks"
import { t } from "@/lib/i18n"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { toast } from "@/hooks/use-toast"
import { StateDisabled } from "@/components/states"
import { Save, ShieldCheck, Timer, ArrowDownNarrowWide, Coins, Zap, CheckCircle2 } from "lucide-react"

interface RulesetState {
  id: string
  status: string
  // 2026-12-02: per-book confirm states (each rulebook has its OWN button)
  normalStatus: string
  quickStatus: string
  values: Record<string, unknown>
  effective: Record<string, unknown>
  sourceNotes: string[]
  approvedAt: string | null
  missingFields: string[]
  missingNormal?: string[]
  missingQuick?: string[]
}

// -----------------------------------------------------------------------
// The Rules tab (Batch 16): TWO standalone rulebooks side by side —
// the Normal quiz's six settings and the Rapid quiz's OWN four settings.
// Nothing is shared between them: different games, different rules. Both
// feed the same approval gate (admin approves) and both engines read
// exactly these values — perfect rules ↔ system sync.
//
// UX 2026-11-29 (user request): the rule-pack presets and the separate
// Validate/Lock steps were removed — the tab is a simple two-button flow.
// "Draft" saves the values; "Confirm" approves the rulebook from a popup
// that lists every value in detail first.
//
// UX 2026-12-02 (user request): each rulebook carries its OWN Confirm
// button — one for the Normal rules, one for the Rapid rules. The button
// is YELLOW while the book is a draft and turns GREEN (tick + "Confirmed")
// once confirmed; clicking a confirmed button says only confirmed rules
// are in effect. Editing values returns that book to draft.
// -----------------------------------------------------------------------

const NUM_FIELDS: { key: string; label: string; labelNp: string; suffix?: string; hint?: string; hintNp?: string; min?: number; step?: number }[] = [
  {
    key: "directSeconds",
    label: "Question timer (first participant gets FULL)",
    labelNp: "प्रश्न टाइमर (पहिलो सहभागीले पूरै पाउँछ)",
    suffix: "s",
    hint: "1st participant: full · 2nd: half · 3rd+: further halved, never below the minimum",
  },
  {
    key: "minimumTimerSeconds",
    label: "Minimum timer",
    labelNp: "न्यूनतम टाइमर",
    suffix: "s",
    hint: "No participant ever receives less than this",
  },
  {
    key: "passSeconds",
    label: "Time reduction between participants",
    labelNp: "सहभागीबीच समय घटाइ",
    suffix: "s",
    hint: "Reference step — the engine halves the previous participant's time each step",
  },
  {
    key: "normalCorrect",
    label: "Correct answer points",
    labelNp: "सही उत्तरका अङ्क",
    hint: "Every question scores this — points live here, never on questions",
  },
  {
    key: "incorrectPenalty",
    label: "Incorrect answer penalty",
    labelNp: "गलत उत्तरको जरिवाना",
    hint: "Points SUBTRACTED on a wrong answer — enter how many (0 = none)",
    hintNp: "गलत उत्तरमा काटिने अंक — कति भन्नुहोस् (० = कुनै होइन)",
    min: 0,
    step: 1,
  },
]

const PASS_SCORING = [
  { value: "fixed_half", label: "Pass scores half", labelNp: "पास = आधा अङ्क" },
  { value: "progressive_halving", label: "Pass halves per step", labelNp: "पास = हरेक चरणमा आधा" },
  { value: "zero", label: "Pass scores nothing", labelNp: "पास = शून्य" },
]

export function RulesEditor({ competitionId }: { competitionId: string }) {
  const { lang } = useLang()
  const [busy, setBusy] = useState(false)
  const [draft, setDraft] = useState<Record<string, unknown> | null>(null)
  // the confirm dialog (the ONLY dialog — Draft saves instantly)
  const [confirmOpen, setConfirmOpen] = useState(false)

  const poll = usePolling(
    useCallback(() => apiGet<RulesetState>(`/api/competitions/${competitionId}/ruleset`), [competitionId]),
    { intervalMs: 8000 }
  )
  const data = poll.data
  const values = draft ?? data?.values ?? {}

  function setVal(key: string, v: unknown) {
    setDraft({ ...values, [key]: v })
  }

  /** Draft — set and save the rules (instant; values stay editable). */
  async function save() {
    if (!draft) return
    setBusy(true)
    try {
      await apiPost(`/api/competitions/${competitionId}/ruleset`, { op: "writeValues", patch: draft })
      setDraft(null)
      poll.refresh()
      toast({ description: lang === "ne"
        ? "ड्राफ्ट सुरक्षित भयो — तयार भएपछि पुष्टि गर्नुहोस्।"
        : "Draft saved — confirm when you're ready." })
    } catch (e) {
      toast({ variant: "destructive", description: e instanceof ApiCallError ? e.message : t(lang, "error") })
    } finally { setBusy(false) }
  }

  /** Confirm — approve THIS rulebook (the Normal quiz's six rules). */
  async function confirmRules() {
    setBusy(true)
    try {
      await apiPost(`/api/competitions/${competitionId}/ruleset`, { op: "confirmBook", book: "normal" })
      setConfirmOpen(false)
      poll.refresh()
      toast({ description: lang === "ne" ? "सामान्य क्विजको नियमावली पुष्टि भयो।" : "Normal quiz rulebook confirmed." })
    } catch (e) {
      toast({ variant: "destructive", description: e instanceof ApiCallError ? e.message : t(lang, "error") })
    } finally { setBusy(false) }
  }

  if (!data) return <div className="py-8 text-center text-sm text-secondary-slate">{t(lang, "loading")}</div>

  const isPending = (k: string) => values[k] === undefined || values[k] === null
  // 2026-12-02: this book's own confirm state — drives the button's color
  const normalConfirmed = data.normalStatus === "confirmed" || data.status === "locked"
  const normalMissing = data.missingNormal ?? []

  // time-distribution preview from the current draft
  const direct = Number(values.directSeconds ?? data.effective.directSeconds ?? 30)
  const minimum = Number(values.minimumTimerSeconds ?? data.effective.minimumTimerSeconds ?? 10)
  const chain: number[] = []
  let s = direct
  for (let i = 0; i < 4; i++) {
    chain.push(Math.max(minimum, s))
    s = Math.floor(s / 2)
  }

  return (
    <div className="space-y-4">
      {/* the simple rulebook */}
      <div className="rounded-[18px] border border-border bg-card p-5 qs-card-shadow">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="flex items-center gap-2 text-sm font-bold text-ink">
              <Timer size={15} className="text-leaf" aria-hidden />
              {lang === "ne" ? "नियमावली (सरल)" : "Rulebook (simple)"}
            </h3>
            <Badge variant="outline" className={`rounded-full ${
              data.status === "approved" || data.status === "locked"
                ? "border-leaf/30 bg-soft-green text-leaf"
                : "border-gold/40 bg-gold/10 text-[#8a6a1f]"
            }`}>
              {data.status}
            </Badge>
            {data.missingFields.length > 0 && (
              <span className="text-[11px] font-semibold text-[#8a6a1f]">
                {data.missingFields.length} {lang === "ne" ? "मान निर्णय बाँकी" : "values pending"}
              </span>
            )}
          </div>
          {/* actions live up top — Draft + this book's OWN Confirm */}
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button size="sm" className="rounded-[10px]" disabled={busy || !draft || normalConfirmed} onClick={save}>
              <Save aria-hidden /> {lang === "ne" ? "ड्राफ्ट" : "Draft"}
            </Button>
            {normalConfirmed ? (
              /* GREEN tick + "Confirmed" — clicking says the confirmed rules are in effect */
              <Button
                size="sm"
                className="rounded-[10px] border border-leaf/50 bg-soft-green text-leaf hover:bg-soft-green"
                onClick={() => toast({
                  description: lang === "ne"
                    ? "यो नियमावली पुष्टि भइसकेको छ — पुष्टि भएका नियमहरू मात्र लागू हुन्छन्।"
                    : "This rulebook is confirmed — only the confirmed rules are in effect.",
                })}
              >
                <CheckCircle2 aria-hidden /> {lang === "ne" ? "पुष्टि भयो" : "Confirmed"}
              </Button>
            ) : (
              /* YELLOW Confirm — opens the detail popup before approving */
              <Button
                size="sm"
                className="rounded-[10px] border border-gold/40 bg-gold/15 text-[#8a6a1f] hover:bg-gold/25"
                disabled={busy || normalMissing.length > 0}
                onClick={() => setConfirmOpen(true)}
              >
                <ShieldCheck aria-hidden /> {lang === "ne" ? "पुष्टि" : "Confirm"}
              </Button>
            )}
            {draft && (
              <Button size="sm" variant="ghost" className="rounded-[10px]" onClick={() => setDraft(null)}>
                {lang === "ne" ? "रद्द" : "Discard"}
              </Button>
            )}
          </div>
        </div>

        {/* missing fields list */}
        {data.missingFields.length > 0 && (
          <div className="mt-3 rounded-[10px] border border-dashed border-gold/60 bg-gold/5 px-3 py-2 text-[11px] leading-5 text-[#8a6a1f]">
            <strong>{lang === "ne" ? "सुरु गेट:" : "Start gate:"}</strong>{" "}
            {data.missingFields.map((f) => (
              <span key={f} className="mr-1 rounded-full border border-gold/40 bg-gold/10 px-1.5 py-0.5 font-mono">{f}</span>
            ))}
          </div>
        )}

        {/* time-distribution preview: the core rule at a glance */}
        <div className="mt-4 rounded-[12px] border border-leaf/30 bg-soft-green/40 px-4 py-3">
          <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-leaf">
            <ArrowDownNarrowWide size={12} aria-hidden />
            {lang === "ne" ? "समय वितरण" : "Time distribution"}
          </p>
          <p className="qs-clock mt-1.5 text-sm font-bold text-ink">
            {chain.map((v, i) => (
              <span key={i}>
                {lang === "ne" ? `${i + 1}ौं: ${v}s` : `${i + 1}${["st", "nd", "rd", "th"][i]}: ${v}s`}
                {i < chain.length - 1 && <span className="mx-1.5 text-secondary-slate">→</span>}
              </span>
            ))}
            <span className="ml-2 text-[11px] font-semibold text-secondary-slate">
              {lang === "ne" ? "(न्यूनतममा काटिन्छ)" : "(floored at the minimum)"}
            </span>
          </p>
        </div>

        <div className="mt-5 grid gap-x-6 gap-y-4 lg:grid-cols-2">
          {NUM_FIELDS.map((f) => (
            <div key={f.key} className="space-y-1.5">
              <Label htmlFor={`r-${f.key}`} className="text-xs">
                {lang === "ne" ? f.labelNp : f.label} {isPending(f.key) && <StateDisabled label={t(lang, "notDecided")} />}
              </Label>
              <Input
                id={`r-${f.key}`}
                type="number"
                min={f.min}
                step={f.step}
                value={values[f.key] === undefined || values[f.key] === null ? "" : String(values[f.key])}
                placeholder="—"
                onChange={(e) => setVal(f.key, e.target.value === "" ? null : Number(e.target.value))}
                className="h-9 rounded-[10px] bg-ivory"
              />
              {f.hint && (
                <p className="text-[10px] leading-4 text-secondary-slate">
                  {lang === "ne" && f.hintNp ? f.hintNp : f.hint}
                </p>
              )}
            </div>
          ))}

          {/* pass scoring */}
          <div className="space-y-1.5">
            <Label className="text-xs">
              {lang === "ne" ? "पास स्कोरिङ" : "Pass scoring"} {isPending("passAwardModel") && <StateDisabled label={t(lang, "notDecided")} />}
            </Label>
            <div className="flex flex-wrap gap-1.5">
              {PASS_SCORING.map((o) => (
                <button
                  key={o.value}
                  type="button"
                  onClick={() => setVal("passAwardModel", o.value)}
                  className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold qs-transition ${
                    values.passAwardModel === o.value
                      ? "border-leaf bg-leaf text-ivory"
                      : "border-border bg-ivory text-secondary-slate hover:bg-soft-green"
                  }`}
                >
                  {lang === "ne" ? o.labelNp : o.label}
                </button>
              ))}
            </div>
          </div>

          {/* round configuration pointer */}
          <div className="rounded-[10px] border border-border bg-ivory px-3 py-2.5">
            <p className="flex items-center gap-1.5 text-xs font-bold text-ink">
              <Coins size={13} className="text-leaf" aria-hidden />
              {lang === "ne" ? "राउन्ड कन्फिगरेसन" : "Round configuration"}
            </p>
            <p className="mt-1 text-[10px] leading-4 text-secondary-slate">
              {lang === "ne"
                ? "राउन्डहरू (Round 1–7) Question Bank को पुस्तक-आलमारीमा कन्फिगर हुन्छन् — प्रश्न तानेर राउन्ड-स्ट्याकमा राख्नुहोस्; हरेकको आफ्नै सूची र विवरण।"
                : "Rounds (Round 1–7) are configured in the Question Bank bookshelf — drag questions onto a round stack; each round keeps its own list and description."}
            </p>
          </div>
        </div>

        <p className="mt-4 text-[11px] text-secondary-slate">
          {lang === "ne"
            ? "ड्राफ्टले मान बचत गर्छ; पुष्टि (एड्मिनमात्र) ले निर्णय पक्का गर्छ — कार्यक्रम सुरु गेटले स्वीकृत नियमावली माग्छ। पुष्टिपछि सम्पादन गरे पुनः ड्राफ्टमा फर्किन्छ।"
            : "Draft saves the values; Confirm (admin-only) locks in the decisions — the event's start gate requires a confirmed rulebook. Editing after Confirm returns it to draft."}
        </p>

        {/* the confirmation popup — asks with DETAILS before approving
            (2026-12-02: this dialog confirms the NORMAL rulebook only —
            the Rapid rulebook has its own dialog on its own card) */}
        <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>
                {lang === "ne" ? "सामान्य क्विजको नियमावली पुष्टि गर्ने?" : "Confirm the Normal quiz rulebook?"}
              </AlertDialogTitle>
              <AlertDialogDescription asChild>
                <div>
                  <p>
                    {lang === "ne"
                      ? "सामान्य क्विजका यी निर्णयहरू पक्का हुन्छन्। पुष्टिपछि सम्पादन गरे नियमावली फेरि ड्राफ्टमा फर्किन्छ।"
                      : "These Normal-quiz decisions become final. Editing afterwards returns this rulebook to draft — it must be confirmed again before starting."}
                  </p>
                  {/* every value, in detail — exactly what will be confirmed */}
                  <div className="mt-3 space-y-3">
                    <div>
                      <p className="text-[11px] font-bold uppercase tracking-wide text-ink">
                        {lang === "ne" ? "सामान्य क्विज" : "Normal quiz"}
                      </p>
                      <ul className="mt-1 space-y-1">
                        {NUM_FIELDS.map((f) => (
                          <li key={f.key} className="flex items-baseline justify-between gap-3 text-xs">
                            <span className="text-secondary-slate">{lang === "ne" ? f.labelNp : f.label}</span>
                            <span className="qs-clock font-bold text-ink">
                              {values[f.key] === undefined || values[f.key] === null
                                ? "—"
                                : `${values[f.key]}${f.suffix ?? ""}`}
                            </span>
                          </li>
                        ))}
                        <li className="flex items-baseline justify-between gap-3 text-xs">
                          <span className="text-secondary-slate">{lang === "ne" ? "पास स्कोरिङ" : "Pass scoring"}</span>
                          <span className="font-bold text-ink">
                            {PASS_SCORING.find((o) => o.value === values.passAwardModel)
                              ? (lang === "ne" ? PASS_SCORING.find((o) => o.value === values.passAwardModel)!.labelNp : PASS_SCORING.find((o) => o.value === values.passAwardModel)!.label)
                              : "—"}
                          </span>
                        </li>
                      </ul>
                    </div>
                  </div>
                </div>
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>{lang === "ne" ? "अझ होइन" : "Not yet"}</AlertDialogCancel>
              <AlertDialogAction
                className="border border-gold/40 bg-gold/15 text-[#8a6a1f] hover:bg-gold/25"
                disabled={busy}
                onClick={confirmRules}
              >
                {lang === "ne" ? "हो, पुष्टि गर्नुहोस्" : "Yes, confirm"}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>

      {/* source notes — retained EXACTLY (provenance) */}
      <details className="rounded-[18px] border border-border bg-card p-5 qs-card-shadow">
        <summary className="cursor-pointer text-sm font-bold text-ink">
          {lang === "ne" ? "टिमका मूल टिपोट (अपरिवर्तित)" : "Team source notes (retained exactly)"}
        </summary>
        <ul className="mt-3 space-y-2">
          {data.sourceNotes.map((n, i) => (
            <li key={i} className="rounded-[10px] border border-leaf/20 bg-ivory px-3 py-2 font-mono text-xs text-ink">
              “{n}”
            </li>
          ))}
        </ul>
      </details>
    </div>
  )
}

// ================================================================ Rapid rulebook

/** The Rapid Quiz's OWN rulebook — exactly four settings, nothing copied
 *  from the Normal quiz: the shared TOTAL timer, the number of questions,
 *  points for correct answers, penalty for incorrect answers. One clock,
 *  no per-question timer, no void score. The engine prepares every run
 *  from exactly these values. */
const QUICK_FIELDS: { key: string; label: string; labelNp: string; suffix?: string; hint?: string; hintNp?: string; min?: number; step?: number }[] = [
  {
    key: "quickTotalSec",
    label: "Total time",
    labelNp: "कुल समय",
    suffix: "s",
    hint: "ONE shared clock for the whole run — there is no per-question timer",
  },
  {
    key: "quickQuestions",
    label: "Number of questions",
    labelNp: "प्रश्न संख्या",
    hint: "Each school gets its own shuffled order of this many questions",
  },
  {
    key: "quickCorrect",
    label: "Correct answer points",
    labelNp: "सही उत्तरका अङ्क",
    hint: "Awarded per correct answer",
  },
  {
    key: "quickWrong",
    label: "Incorrect answer penalty",
    labelNp: "गलत उत्तरको जरिवाना",
    hint: "Points SUBTRACTED on a wrong answer — enter how many (0 = none)",
    hintNp: "गलत उत्तरमा काटिने अंक — कति भन्नुहोस् (० = कुनै होइन)",
    min: 0,
    step: 1,
  },
]

export function QuickRulesEditor({ competitionId }: { competitionId: string }) {
  const { lang } = useLang()
  const [busy, setBusy] = useState(false)
  const [draft, setDraft] = useState<Record<string, unknown> | null>(null)
  // 2026-12-02: the Rapid book's OWN confirm dialog
  const [confirmOpen, setConfirmOpen] = useState(false)

  const poll = usePolling(
    useCallback(() => apiGet<RulesetState>(`/api/competitions/${competitionId}/ruleset`), [competitionId]),
    { intervalMs: 8000 }
  )
  const data = poll.data
  const values = draft ?? data?.values ?? {}
  const effective = data?.effective ?? {}

  function setVal(key: string, v: unknown) {
    setDraft({ ...values, [key]: v })
  }

  async function save() {
    if (!draft) return
    setBusy(true)
    try {
      // the same writeValues op — the four quick* keys are rulebook fields
      await apiPost(`/api/competitions/${competitionId}/ruleset`, { op: "writeValues", patch: draft })
      setDraft(null)
      poll.refresh()
      toast({ description: lang === "ne" ? "ड्राफ्ट सुरक्षित भयो।" : "Draft saved." })
    } catch (e) {
      toast({ variant: "destructive", description: e instanceof ApiCallError ? e.message : t(lang, "error") })
    } finally { setBusy(false) }
  }

  /** Confirm — approve THIS rulebook (the Rapid quiz's four rules). */
  async function confirmRules() {
    setBusy(true)
    try {
      await apiPost(`/api/competitions/${competitionId}/ruleset`, { op: "confirmBook", book: "quick" })
      setConfirmOpen(false)
      poll.refresh()
      toast({ description: lang === "ne" ? "र्‍यापिड क्विजको नियमावली पुष्टि भयो।" : "Rapid quiz rulebook confirmed." })
    } catch (e) {
      toast({ variant: "destructive", description: e instanceof ApiCallError ? e.message : t(lang, "error") })
    } finally { setBusy(false) }
  }

  if (!data) return null

  const isPending = (k: string) => values[k] === undefined || values[k] === null
  const quickMissing = data.missingFields.filter((f) => QUICK_FIELDS.some((x) => x.key === f))
  // 2026-12-02: this book's own confirm state
  const quickConfirmed = data.quickStatus === "confirmed" || data.status === "locked"
  const quickMissingOwn = data.missingQuick ?? quickMissing

  return (
    <div className="rounded-[18px] border border-gold/40 bg-card p-5 qs-card-shadow">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="flex items-center gap-2 text-sm font-bold text-ink">
            <Zap size={15} className="text-[#8a6a1f]" aria-hidden />
            {lang === "ne" ? "र्‍यापिड क्विज नियमावली" : "Rapid Quiz rulebook"}
          </h3>
          <Badge variant="outline" className={`rounded-full ${
            data.status === "approved" || data.status === "locked"
              ? "border-leaf/30 bg-soft-green text-leaf"
              : "border-gold/40 bg-gold/10 text-[#8a6a1f]"
          }`}>
            {data.status}
          </Badge>
        </div>
        {/* actions live up top — Draft + this book's OWN Confirm */}
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button size="sm" className="rounded-[10px]" disabled={busy || !draft || quickConfirmed} onClick={save}>
            <Save aria-hidden /> {lang === "ne" ? "ड्राफ्ट" : "Draft"}
          </Button>
          {quickConfirmed ? (
            /* GREEN tick + "Confirmed" — clicking says the confirmed rules are in effect */
            <Button
              size="sm"
              className="rounded-[10px] border border-leaf/50 bg-soft-green text-leaf hover:bg-soft-green"
              onClick={() => toast({
                description: lang === "ne"
                  ? "यो नियमावली पुष्टि भइसकेको छ — पुष्टि भएका नियमहरू मात्र लागू हुन्छन्।"
                  : "This rulebook is confirmed — only the confirmed rules are in effect.",
              })}
            >
              <CheckCircle2 aria-hidden /> {lang === "ne" ? "पुष्टि भयो" : "Confirmed"}
            </Button>
          ) : (
            /* YELLOW Confirm — opens this book's detail popup */
            <Button
              size="sm"
              className="rounded-[10px] border border-gold/40 bg-gold/15 text-[#8a6a1f] hover:bg-gold/25"
              disabled={busy || quickMissingOwn.length > 0}
              onClick={() => setConfirmOpen(true)}
            >
              <ShieldCheck aria-hidden /> {lang === "ne" ? "पुष्टि" : "Confirm"}
            </Button>
          )}
          {draft && (
            <Button size="sm" variant="ghost" className="rounded-[10px]" onClick={() => setDraft(null)}>
              {lang === "ne" ? "रद्द" : "Discard"}
            </Button>
          )}
        </div>
      </div>
      <p className="mt-1 text-[11px] leading-4 text-secondary-slate">
        {lang === "ne"
          ? "आफैँ खडा नियमावली — सामान्य क्विजबाट केही प्रतिलिपि छैन। एउटै कुल टाइमर, प्रति-प्रश्न समय छैन, पासले शून्य दिन्छ।"
          : "Its own standalone rulebook — nothing copied from the Normal quiz. One shared total timer, no per-question timer, a pass scores nothing."}
      </p>

      {quickMissing.length > 0 && (
        <div className="mt-3 rounded-[10px] border border-dashed border-gold/60 bg-gold/5 px-3 py-2 text-[11px] leading-5 text-[#8a6a1f]">
          <strong>{lang === "ne" ? "सुरु गेट:" : "Start gate:"}</strong>{" "}
          {quickMissing.map((f) => (
            <span key={f} className="mr-1 rounded-full border border-gold/40 bg-gold/10 px-1.5 py-0.5 font-mono">{f}</span>
          ))}
        </div>
      )}

      <div className="mt-4 grid gap-x-6 gap-y-4 lg:grid-cols-2">
        {QUICK_FIELDS.map((f) => (
          <div key={f.key} className="space-y-1.5">
            <Label htmlFor={`qr-${f.key}`} className="text-xs">
              {lang === "ne" ? f.labelNp : f.label} {isPending(f.key) && <StateDisabled label={t(lang, "notDecided")} />}
            </Label>
            <Input
              id={`qr-${f.key}`}
              type="number"
              min={f.min}
              step={f.step}
              value={values[f.key] === undefined || values[f.key] === null ? "" : String(values[f.key])}
              placeholder={String(effective[f.key] ?? "—")}
              onChange={(e) => setVal(f.key, e.target.value === "" ? null : Number(e.target.value))}
              className="h-9 rounded-[10px] bg-ivory"
            />
            {f.hint && (
              <p className="text-[10px] leading-4 text-secondary-slate">
                {lang === "ne" && f.hintNp ? f.hintNp : f.hint}
              </p>
            )}
          </div>
        ))}
      </div>

      <p className="mt-4 text-[10px] leading-4 text-secondary-slate">
        {lang === "ne"
          ? "ड्राफ्टले मान बचत गर्छ; पुष्टिले र्‍यापिड क्विजका निर्णयहरू पक्का गर्छ — सम्पादन गरे फेरि ड्राफ्टमा फर्किन्छ।"
          : "Draft saves the values; Confirm freezes the Rapid quiz's decisions — editing afterwards returns this rulebook to draft."}
      </p>

      {/* 2026-12-02: the Rapid book's own confirmation popup — details first */}
      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {lang === "ne" ? "र्‍यापिड क्विजको नियमावली पुष्टि गर्ने?" : "Confirm the Rapid quiz rulebook?"}
            </AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div>
                <p>
                  {lang === "ne"
                    ? "र्‍यापिड क्विजका यी निर्णयहरू पक्का हुन्छन्। पुष्टिपछि सम्पादन गरे नियमावली फेरि ड्राफ्टमा फर्किन्छ।"
                    : "These Rapid-quiz decisions become final. Editing afterwards returns this rulebook to draft — it must be confirmed again."}
                </p>
                <div className="mt-3">
                  <p className="text-[11px] font-bold uppercase tracking-wide text-ink">
                    {lang === "ne" ? "र्‍यापिड क्विज" : "Rapid quiz"}
                  </p>
                  <ul className="mt-1 space-y-1">
                    {QUICK_FIELDS.map((f) => (
                      <li key={f.key} className="flex items-baseline justify-between gap-3 text-xs">
                        <span className="text-secondary-slate">{lang === "ne" ? f.labelNp : f.label}</span>
                        <span className="qs-clock font-bold text-ink">
                          {values[f.key] === undefined || values[f.key] === null
                            ? "—"
                            : `${values[f.key]}${f.suffix ?? ""}`}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{lang === "ne" ? "अझ होइन" : "Not yet"}</AlertDialogCancel>
            <AlertDialogAction
              className="border border-gold/40 bg-gold/15 text-[#8a6a1f] hover:bg-gold/25"
              disabled={busy}
              onClick={confirmRules}
            >
              {lang === "ne" ? "हो, पुष्टि गर्नुहोस्" : "Yes, confirm"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
