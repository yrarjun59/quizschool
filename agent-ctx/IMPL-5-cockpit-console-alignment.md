# IMPL-5 — Console-tab isolation cleanup (launch-center / quick-cockpit / normal-cockpit)

Task: with round-mode isolation (one active quiz style at a time) and the new
top-level Console tab owning the Normal/Rapid mode chooser, the launch
center's own round-choice flow is redundant. This task removed it and added
host-facing progress/scoreboard affordances to the two cockpits.

## Files touched (only these three, per scope)

- src/components/launch-center.tsx
- src/components/quick-cockpit.tsx
- src/components/normal-cockpit.tsx

No dev server / ports / package.json / prisma changes. No new deps. No tests.

## A) launch-center.tsx

- REMOVED the round-choice dialog ("Which quiz style starts first?", the two
  big Normal/Rapid cards) — was ~lines 657-711 pre-edit.
- REMOVED state: `roundDialogOpen`, `styleConfirmed`, `roundOfferedRef`, the
  `chooseRound()` helper (the only `startRound` op caller in this file), and
  the once-per-visit auto-open effect (pre-edit ~lines 203-215).
- REPLACED the "Choose the round to start" Button (shown when
  `noModuleActive`) with a small inline info card:
  `inline-flex … rounded-xl border border-gold/40 bg-gold/10 p-3 text-sm`,
  `Info` icon, "No round in play — open the Console tab and choose Normal or
  Rapid." / "कुनै राउन्ड चालु छैन — कन्सोल ट्याब खोल्नुहोस् र सामान्य वा
  र्‍यापिड छान्नुहोस्।" (post-edit lines 415-422).
- Start-competition confirm dialog KEPT; removed only its chaining into the
  round dialog (`setStyleConfirmed/setRoundDialogOpen` after `startCompetition`)
  and refreshed its comment.
- Updated the host-actions card blurb (no longer mentions "round choice";
  points to the Console tab) — post-edit lines 261-265.
- Import cleanup: dropped `Play`, `BookOpenCheck`, `Zap`; added `Info`.
- KEPT: module state pills, all lifecycle host-action buttons (Prepare/Open
  lobby/Start/Suspend/Finish/Finalize/Archive + close lobby/recover), school
  table + pagination, SchoolRosterPanel, joining QR panel, audit feed, finish
  dialog with runtime summary, exported `LaunchState`/`LaunchChecklistItem`
  types.

## B) quick-cockpit.tsx

- FINISHED/ABORTED panel now leads with a compact "Rapid totals (saved)" /
  "र्‍यापिड कुल (बचत भएको)" scoreboard (post-edit lines 266-292), placed above
  the existing "Prepare new run" / message row and the prominent
  "Start Normal Quiz" card (both untouched).
- Data: `GET /api/competitions/{id}/results` (staff view). Response is
  `{ access: "staff", rows: SchoolResult[], … }` — see
  `src/lib/server/results.ts` `computeResults` (lines 124-132): each row is
  `{ schoolId, code, name, normal, quick, combined, rank }`. Fields used:
  **`name`** (school name), **`quick`** (saved rapid total), plus `schoolId`
  as key. NOTE: it is `quick` / `name`, NOT `quickTotal` / `schoolName`.
- Fetch via a small `useEffect` (on mount + whenever `d.state` settles —
  pending → active → finished), guarded by `access === "staff"`, silent on
  failure. State: `quickTotals`, interfaces `ResultsRow` / `StaffResults`.
- Render: `<ol>` sorted desc by `quick`, rank number, school name, points;
  negatives styled `text-destructive` (the app's crimson #b3403a);
  `max-h-64 overflow-y-auto qs-scroll`, `text-xs`.

## C) normal-cockpit.tsx

- NEW full-width round summary bar directly ABOVE the top control bar
  (post-edit lines 257-277): `rounded-xl border border-border
  bg-muted-sand/60 px-4 py-2.5 flex flex-wrap items-center gap-x-4 gap-y-1`
  with:
  - "Round {currentRoundIndex}" bold / "राउन्ड {n}"; "Round —" / "राउन्ड —"
    when `currentRoundView` is null (engine clears the pointer when the
    started round completes, so index 0 ⇒ none).
  - "{asked}/{target} asked this round" / "यस राउन्डमा {a}/{t} सोधिएको"
    (only when a current round exists; same source as the existing chip:
    `currentRoundView`).
  - "{askedCount} asked in total" / "कुल {k} सोधिएको" (`d.askedCount`).
  When no current round the bar shows the dashed label + totals only.
- Round segment strip upgraded (post-edit lines 304-329): each enabled round
  is now a column — pill on top (same done=leaf / current=gold / future=sand
  styling and widths) with its "{asked}/{target}" rendered visibly beneath
  (`qs-clock text-[10px] leading-none text-secondary-slate`); the `title`
  tooltip is kept; `aria-hidden` dropped since the numbers are real text.
- Existing chip ("{asked}/{target} questions — this round"), round cards,
  steering, verdict bar, judge strip, audit drawer: untouched.

## Verification

- `bunx eslint src/components/launch-center.tsx src/components/quick-cockpit.tsx
  src/components/normal-cockpit.tsx` → clean (no output).
- `bunx tsc --noEmit` → zero errors in these three files (remaining project
  errors are pre-existing in unrelated files: examples/, scripts/,
  src/lib/server/news.ts, normal-engine.ts desc field, host/page.tsx lang
  prop — owned by other in-flight tasks).
- dev.log tail: clean, no compile errors.

## Notes for downstream agents

- `startRound` op is no longer called from launch-center; remaining callers:
  quick-cockpit (`startNormalQuiz`, moduleType NORMAL) and normal-cockpit
  (`startRapidAfterRounds`, moduleType QUICK). The Console tab (built by the
  host workspace) now owns the initial Normal/Rapid choice.
- Quick scoreboard consumers: results staff rows also carry `code`,
  `normal`, `combined`, `rank` if a future view needs them.
