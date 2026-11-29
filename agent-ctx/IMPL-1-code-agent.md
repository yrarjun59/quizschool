# IMPL-1 — Question Bank restructure into three inner tabs (Questions / Rounds / Packs)

Agent: code agent (implementation only, no dev-server/port/package/prisma changes)
File touched: `src/components/authoring-ui.tsx` (ONLY this file) — Next.js 16 App Router, TS strict, Tailwind 4, shadcn/ui New York, Lucide.

## What changed (line refs are post-edit)

1. **Imports** (L13–17, L26): added `Tabs, TabsContent, TabsList, TabsTrigger` from `@/components/ui/tabs`;
   `DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger`
   from `@/components/ui/dropdown-menu`; `FolderInput, Flame` from lucide-react. No new packages.
2. **`type BankTab = "questions" | "rounds" | "packs"`** (L70) + **`bankTab` state** (L84–85). Controlled shadcn
   Tabs, value state only, never in the URL. Module state (`NORMAL | QUICK`) stays global and is shared across tabs.
3. **New `moveQTo(q, roundId)`** (L173–182): per-row menu handler — same `assignQuestionRound` op as `dropInto`
   (which is kept byte-for-byte at L157–171). Busy key `move-${q.id}`.
4. **renderRow** (L184–293): added a per-row **"Move" / "सार्नुहोस्"** button (FolderInput icon + label, L237–273)
   shown only for draggable (NORMAL) rows. It opens a DropdownMenu listing every round (ord + title, current one
   disabled + check icon) and "Question pool" / "प्रश्न पुल" — selecting calls `moveQTo` → `assignQuestionRound`.
   Also added missing aria-labels to the icon-only edit (L232) and delete (L277) buttons.
5. **New `renderRoundCard(r)`** (L422–510): one management card per round for the Rounds tab — ord Badge
   (`qs-clock`), title, ROUND_TYPES label, question count (`r.questionCount`) + target (`config.questionCount`
   "plays N / plays all"), "Enabled" switch, move up/down, duplicate, delete with `window.confirm`, "Play"
   number input and description input (both uncontrolled, commit onBlur via `updateRound` patches) — all reusing
   the existing ops/handlers (`moveRound`, `bankCall`).
6. **Return JSX restructure** (L525–761):
   - Header keeps the "Question bank" h3; right side is now the `TabsList` (Questions/प्रश्नहरू, Rounds/राउन्डहरू,
     Packs/प्याकहरू), styled `rounded-[12px] bg-muted-sand` like every other TabsList in the app (L533–544).
   - **Questions tab** (L547–709): keeps the segmented NORMAL|QUICK control, "New question" button, hint copy,
     filter bar + "Publish all", and the unchanged bookshelf (round stacks with drag-drop + pool) / Rapid flat list.
     DnD behavior untouched (dragQid/dragOver, draggable rows with grip, stack + pool drop targets, dropInto).
   - **Rounds tab** (L711–754): NORMAL only — intro line + "New round" button (opens the shared dialog) + "No
     rounds yet" empty state + `rounds.map(renderRoundCard)`. When module is QUICK it shows the friendly empty
     state: "Rapid Fire has no rounds — it plays one straight timed question set. Manage its questions in the
     Questions tab." (bilingual) with a button that jumps to the Questions tab (L737–753).
   - **Packs tab** (L757–760): renders `<QuestionPacks />` as its own card below the bank card (same visual as
     before). QuestionEditor dialog and the new-round dialog are unchanged siblings outside the Tabs.
7. **QuestionPacks copy** (L1166–1168): "use 'Publish all' above" → "use 'Publish all' in the Questions tab"
   (and Nepali equivalent) since Publish all now lives in the Questions tab.

## Ops — all preserved (grep-verified line numbers)

| op | call sites |
|---|---|
| `assignQuestionRound` | dropInto L168 + NEW moveQTo L179 |
| `setQuestionStatus` | L143 (eye toggle, Questions tab) |
| `publishAllQuestions` | L153 (Publish all, Questions tab) |
| `deleteQuestion` | L280 (row trash, Questions tab) |
| `updateRound` | stacks L356/370/375 + round cards L452/491/504 |
| `duplicateRound` | stack L381 + round card L459 |
| `deleteRound` | stack L388 + round card L466 |
| `reorderRounds` | L419 (moveRound, used by stacks + cards) |
| `createRound` | L519 (shared new-round dialog) |
| `createQuestion` / `updateQuestion` | QuestionEditor L906/L910 (untouched) |
| pack `preview` / `commit` | QuestionPacks L1190/L1208 (untouched) |

Polling (`usePolling` GET `/api/competitions/{id}/authoring`), `bankCall` busy/toast wrapper, media upload and
pack export fetch are all unchanged. QuestionEditor dialog preserved exactly.

## Verification

- `bunx eslint src/components/authoring-ui.tsx` → exit 0, zero findings.
- `bunx tsc --noEmit` → no errors in authoring-ui.tsx. (Pre-existing errors exist elsewhere, e.g.
  `src/app/host/page.tsx:372` passes a `lang` prop QuestionBank never accepted — that predates this task; the
  component signature was not changed, and I was scoped to authoring-ui.tsx only.)
- Dev server: `GET /host` 200, compiled clean (check dev.log).

## Notes for the next agent

- Module (`NORMAL|QUICK`) is component-global on purpose: the Questions tab owns the segmented control, the
  Rounds tab reads it to decide between management view and the Rapid Fire empty state.
- The "New round" button now lives in the Rounds tab (and in both "No rounds yet" empty states); the shared
  dialog is unchanged. All its openers are gated to NORMAL, so `createRound` always targets the normal module.
- Stack management controls were intentionally KEPT in the Questions tab bookshelf as well (task said keep
  existing behavior; Rounds tab adds a dedicated management surface reusing the same ops). If product later
  wants them stripped from stacks, that is a small follow-up.
