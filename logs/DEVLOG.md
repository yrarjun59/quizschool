# QuizSchool — Development Log

All batches, newest first. Each entry lists what changed, where, and how it
was verified. Full verification evidence lives in `docs/TEST_REPORT.md` and
the batch notes below.

---

## Batch 15 — The round-based Normal Quiz, restored rules, stamp footer, front-facing logo
**Date:** 28 Nov 2026 · **Version:** v0.15.0 · **Scope:** the operator's
round logic implemented exactly as specified (NOT categories), rules kept
and clarified, footer/logo polish, plus two engine bugs found and fixed.

### What this batch corrects
Batch 14 had renamed the operator's rounds to "question sets" and treated
them as mere grouped pools — the wrong concept. This batch restores the
ROUND-BASED system: **7 default rounds, each with its own question list and
its own number of questions, played round by round — a round finishes
before the next one starts — with live round adding and a clean handoff to
the Rapid section when every round is complete.** The rules were never
removed: the Normal rulebook stays in the Launch tab, and the Rapid rulebook
remains its own self-contained thing.

### Changes by area

**1. Round-based question management (the core)**
- `src/lib/server/normal-engine.ts` — new `roundFlow()`: every round with
  its `asked/target/assigned/complete` view; the CURRENT round (the host's
  explicit pointer while runnable, else the first incomplete round —
  auto-advance); `roundsComplete` when none remain. `openTurn` without an
  explicit round now draws from the CURRENT round and throws
  `ROUNDS_COMPLETE` when all are done. `nextRound()` (new command
  `normal.nextRound`) advances the pointer — the host can announce or skip
  ahead; rounds before the pointer render as done and never come back.
  A round with no list of its own falls back to the SHARED POOL
  (unassigned questions), so a fresh event still runs.
- `prisma` unchanged — per-round play counts live in
  `RoundConfig.config.questionCount`, the pointer in `ModuleRun.config.currentRoundId`.
- Snapshot gains `rounds[]`, `currentRoundId`, `currentRoundIndex`,
  `totalRounds`, `roundsComplete` (all viewers).
- `src/components/normal-cockpit.tsx` — the old "Set:" scope picker and
  the module question-limit input are GONE. New round progress header:
  "Round 2 / 7 · 4/10 questions" + a segment strip (done = leaf, current =
  gold, future = sand) + "Add round" (live) + "Next round" (announce/skip).
  The "Proceed to Rapid Quiz" handoff now appears ONLY when all rounds are
  complete (never before, never mid-rounds), with an "Add another round"
  alternative.
- `src/components/authoring-ui.tsx` — Round Builder rows gained a
  "questions to play" input per round (empty = every listed question).
  Host page Bank panel sub-switch renamed back to **Rounds**.
- `src/app/lobby/page.tsx` — participants see "Round 2 / 7 · 4/10
  questions" above every Normal screen.
- Checklist texts (`src/lib/server/competition.ts`) speak rounds again.

**2. Rules — kept, clarified, Rapid stays self-contained**
- The Normal rulebook (6 fields + pass scoring + time-distribution
  preview) lives in the Launch tab's Rulebook card; its pointer text now
  reads "Question Bank → Rounds".
- The Rapid rulebook remains exactly FOUR settings (total timer, total
  questions, points correct, penalty incorrect) inside the Rapid tab —
  the Launch card says so explicitly, so the two rulebooks never blur.
- **Bug fix (real)**: `readRuleset` used the RAW values once a ruleset was
  approved — advanced fields (pass triggers, host-choice order, max
  passes, timer start) became `undefined` and the engine silently
  degraded (no passing on wrong answers at all). Effective values now
  always merge decided fields over the standard policy.

**3. Rapid Quiz fixes**
- `src/components/quick-cockpit.tsx` — "Restart round" now re-prepares
  with ALL four rulebook values (it used to drop correct/wrong points).

**4. Footer — transparent stamp**
- `src/components/shell.tsx` + `.qs-stamp` (globals.css) — the footer mark
  is now a rotated ink STAMP: double border (outer 1.5px + inner 1px),
  transparent background (the Barna logo shows through untouched),
  uppercase letter-spaced message with ink-bleed text.

**5. Logo — front facing, symmetric animation, smaller**
- `src/components/nepal-globe-logo.tsx` — the globe tilt is removed (the
  badge looks straight at the viewer) and the brain (left) now runs the
  SAME travelling-light animation as the question mark (right): one
  rhythm, identical rendering, both sides.
- Landing mark 86 → 68 px; header Brand 40 → 32 px; the hero animation
  maxes at 360 px — the whole landing still fits an 800 px viewport with
  zero scrolling (browser-verified).

**6. Unchanged on purpose (per the operator)**
- The Health & status button STAYS (owner confirmed it is wanted); demo /
  display / results open in their own tabs; Rapid + Results tabs stay
  gated; the device registry stays retired.

### Verification (all functional, single session — NO load testing)
- API harness `tmp-scripts/batch15-verify.mts`: **37/37 PASS** — 7 default
  rounds, per-round count persisted, full launch (prepare → lobby → 3
  code-only joins → ready → approvals → start), turn 1 draws from Round 1,
  publish auto-starts the timer, incorrect → PASS_PENDING (host steers, no
  random), pass recipient gets HALF the time (15s after 30s) and half the
  points (5 after 10), R1 2/2 → complete with auto-advance to Round 2,
  nextRound skip (R2 renders done, asked 0), R3 draws from the shared pool,
  timeout auto-advances, all rounds complete → `ROUNDS_COMPLETE` on
  openTurn → "Proceed to Rapid Quiz" handoff works.
- Browser (agent-browser + vision review): landing (stamp footer reads as
  a rotated seal, small balanced logo, no scroll at 800 px), host page
  (tabs Setup/Launch/Schools/Bank/Cockpit/Rapid/Results — no Rules/Rounds
  tabs; Health & status dialog opens with Service/Database/Connected/Ready/
  Recent actions), Cockpit (round progress + conditional handoff card),
  Question Bank → Rounds (per-round play counts, R1 = 2), display page
  clean. `agent-browser errors` → none.
- `bun run lint` → 0 errors · `bunx tsc --noEmit` → clean for `src/**`.
- Ops note: the dev server's Turbopack cache served a stale CSS chunk
  until `.next` was cleared — if styles ever look old, `rm -rf .next` and
  restart.

### Capacity note (standing constraint)
The 100-user capability question is answered by **code-level analysis
only** (`docs/CAPACITY.md`). No load test was executed in this batch —
deliberate, per the operator's instruction (zombie-process risk on the
shared sandbox; a cloud flood would measure the internet link, not the
venue LAN).

---

## Batch 14 — Host-page tabs, Health & status, device registry retired, demo in new tab
**Date:** 28 Nov 2026 · **Version:** v0.14.0 · **Scope:** the host-page lean
pass (commit ac2a950 — this entry records it retroactively; its rounds
renaming was corrected in Batch 15).

- Host page: the standalone **Rules and Rounds tabs were removed** — the
  rulebook folded into the Launch tab (collapsible Rulebook card), the
  round builder into Question Bank (sub-switch). **Rapid and Results tabs
  gated** (Rapid once the module joins the flow; Results after the event
  has run). **Health & status** button + dialog added to the header
  (service / database / connected / ready / recent actions — polls only
  while open). Demo, display and results open in **new tabs**.
- **Device registry retired** (panel + DevicePulse) — the school-status
  table already covers presence/ready/ack.
- Billboard: generating school codes opens the billboard in a new tab;
  projector link became a full-width card.
- Landing/join/display polish, footer v1 (glass pill — restyled as a stamp
  in Batch 15).
- **Mistake corrected by Batch 15**: this batch renamed the operator's
  rounds to "question sets" and recast them as mere grouped pools — the
  wrong concept. Batch 15 restored the round-based system.

---

## Batch 13 — School-bound codes, freeze-lock, simplified rulebooks, public display v2
**Date:** 28 Nov 2026 · **Version:** v0.13.0 · **Scope:** the missed school-roster
flow + the operator's full simplification pass.

### The audit finding that drove this batch
The **backend** for school-bound access codes existed since Batch 09
(`importSchools`, `generateSchoolCodes`, bound redemption) — but **no UI ever
exposed it**. The Launch tab only offered generic count-based codes, and
`/join` still *required* typing a school name. This batch closes that gap and
makes the roster flow the primary path.

### Changes by area

**1. School-bound access codes (the missed requirement)**
- `src/components/launch-center.tsx` — `AccessCodesPanel` replaced by
  `SchoolRosterPanel`: paste or upload the school list (.txt/.csv) →
  `op=importSchools`; "Generate one code per school" → `op=generateSchoolCodes`;
  Available / Redeemed / Named-schools totals; billboard link; collapsible
  walk-in codes section (generic pool, auto-named) for late teams.
- `src/app/join/page.tsx` — **the school-name field is GONE.** Participants
  type ONLY the 8-char code; the school is captured from the code. Success
  screen shows the school captured from the redemption.
- `src/app/api/join/route.ts` — `schoolName` optional.
- `src/lib/server/access-codes.ts` — unbound codes redeemed without a name
  auto-identify as `Walk-in School XXXX`.
- `src/app/access-codes/page.tsx` — **billboard v2**: redeemed codes
  DISAPPEAR from the grid the moment they are used (AnimatePresence exit +
  reflow); only AVAILABLE codes render; when every code is redeemed the
  board shows "All schools have now joined successfully. We are ready to
  move on to the Quiz phase."; footer instructs code-only entry.

**2. Logo redesign (`src/components/nepal-globe-logo.tsx`)**
- The globe is the ONLY rolling element (low-center).
- The Nepal flag flutters in a STATIC position ON TOP of the globe, INSIDE
  the disc: proper constitutional double-pennant (two stacked right-pointing
  triangles, navy border pass + crimson fill pass, crescent moon + rayed
  sun), skewed around the hoist for the flutter. No flag outside the logo
  (the standalone `<NepalFlag>` was removed from the landing).
- A BIGGER Nepal map silhouette (traced from the real border: NW chop,
  western bulge, Terai jogs, Sikkim notch) spans the frame as a static
  upper layer, crimson→gold with a navy border.
- On top of the map: the neural brain (left) with pulsing neurons, and a
  LARGE question mark traced by glowing neurons (right) with dark contrast
  halos and a travelling light walking the shape.
- Quiet dark backdrop replaces the old Himalaya ridges (they read as noise).

**3. Landing cleanup (`src/app/page.tsx`, `curious-brain-hero.tsx`)**
- Hero is ONE short line (site-content `heroTitle`); the long sub-paragraph,
  demo link, announcement strip, released-results strip and NepalMapBrain
  band are removed. Demo link moved to the **host dashboard** header.
- The cross-fading caption lines under the curious-brain animation are
  removed (the animation itself keeps its full 24 s loop).
- Join CTA is a card with suited icons (KeyRound, GraduationCap, ArrowRight)
  + "Code only — your school is recognised from it" note.
- Staff sign-in link carries a MonitorPlay icon.

**4. Freeze-lock (fun feature, best-effort telemetry)**
- `src/app/lobby/page.tsx` — while the event RUNS, leaving/minimizing the
  screen (visibility hidden, window blur, fullscreen exit) arms a
  full-screen RED violation overlay (`qs-freeze-alert` pulsing frame +
  shake): "You left the quiz screen!", violation counter, "the host has
  been notified", and a Return button that re-locks fullscreen. Violations
  are counted per desk and reported through the existing
  `participant.focusEvent` telemetry.
- `src/app/api/competitions/[id]/launch/route.ts` — school status now
  carries `focusLostCount`, `focusLastType`, `focusRecent` (violation in the
  last 3 minutes).
- Host signals: red pulsing rows (`qs-violation-row`) + a red
  "Focus violations: S-001 · …" chip above the school table
  (`src/components/launch-center.tsx`). The school code + name identify the
  desk because the code is bound to the school.

**5. Quiz start gating + confirmation + faded style choice**
- Prepare Event button is DISABLED (with an inline explanation listing the
  failed items) while the engine-approval checklist is incomplete — both
  in the Setup tab and the Launch tab.
- Start competition now opens a **confirmation dialog** first; after the
  host confirms, the quiz-style chooser opens with BOTH options active.
  Before confirmation the Normal/Rapid options render faded (grayscale +
  40 % opacity) and are not selectable.
- Public display plays a big 5-4-3-2-1 countdown the moment the event
  starts, then hands over to the quiz status boards.

**6. Rapid Quiz simplification**
- Rulebook is exactly FOUR settings (`src/components/quick-cockpit.tsx`):
  total timer, total questions, points for correct, penalty for incorrect.
  One shared total timer; no per-question timer; no void score.
- `src/lib/server/quick-engine.ts` — `QuickConfig` gains
  `correctPoints`/`wrongPoints`; prepare validates them, persists them into
  the ruleset draft (quickCorrect/quickWrong/quickGraceMs) and snapshots
  them into the run's `ruleVersion`. The official start gate now checks
  only engine + rulebook approval.
- Participant desk (`src/app/lobby/page.tsx` QuickFireScreen): select an
  option → **NEXT (green, unlocks only after a selection)** or **PASS
  (yellow)**. No confirm step, no pass history, no tick-questions. The
  header shows "Questions left: N" as the quiz status.
- After the Rapid run finishes, the cockpit offers **"Start Normal Quiz"**
  (the host retains control of each section).

**7. Normal Quiz rules + time distribution**
- `src/lib/server/ruleset.ts` — `attemptSecondsFor(rules, ordinal)`: the
  FIRST participant of a turn gets the FULL timer; each subsequent
  participant gets HALF the previous one's time, floored at the configured
  minimum (30 → 15 → 10 → min). The same chain applies on pass/timeout —
  the turn simply moves on. `passAwardFor` now uses it.
- `RULE_FIELD_KEYS` shrunk to the SIMPLE rulebook: question timer
  (`directSeconds`), minimum timer, time reduction (`passSeconds`),
  correct points (`normalCorrect`), incorrect penalty, pass scoring
  (`passAwardModel`). Advanced fields stay in the data model with defaults
  but are no longer gated or edited.
- `src/lib/server/normal-engine.ts` — direct attempts use
  `attemptSecondsFor(…, 0)`; `basePoints` falls back to the rulebook's
  `normalCorrect`; NO random participant selection anywhere (host_choice is
  the policy; timeouts auto-advance in rotation).
- `src/components/rules-editor.tsx` — rewritten as the SIMPLE rulebook with
  a live time-distribution preview (1st: 30s → 2nd: 15s → 3rd: 10s → min),
  pass-scoring chips, a round-configuration pointer, packs and the verbatim
  source notes (collapsed).

**8. Round-based question management**
- New events are created with **7 default rounds** (Round 1–7, direct type)
  — `src/app/api/competitions/route.ts`.
- `createRound` is allowed **while the module runs** (a new round is pure
  configuration; it never touches the active turn/timer) —
  `src/lib/server/authoring.ts`.
- The Normal cockpit has an inline **"Add round"** form (works live) and a
  "When all rounds are complete → Proceed to Rapid Quiz" handoff panel.
- Participants see "The Normal Quiz has finished — the next section (Rapid
  Quiz) is ready" when the module finishes.

**9. Cockpit gating + personalized student scores**
- The Cockpit tab exists on the host dashboard ONLY after the event has
  started (running/paused/finished/…) — not everywhere, never during prep.
- The participant lobby shows the school's OWN stats only — the mini
  scoreboard with other schools' scores was REMOVED.

**10. School status table**
- Exactly five columns: School Code · School Name · Presence · Ready · Ack.
- Colored chip indicators (green Ready/online, sand Pending/offline, gold
  ack-lag), **pagination at 10 schools per page**, and red focus-violation
  signals (see §4).

**11. Public display v2 (`src/app/display/page.tsx`)**
- Three-section layout: LEFT rail (joined schools, rise-in animation, green
  indicators) · CENTER (welcome art / live question / quiz status) · RIGHT
  rail (the other half of the roster).
- Big 5-second start countdown; elapsed/live chip; everything synced by the
  1 s poll. The host header button opens the display in a NEW TAB.

**12. Question import — preview + normalized duplicates**
- `src/lib/server/question-pack.ts` — `normalizePromptText()`: lowercase,
  NFKD, diacritics stripped, punctuation/symbols → space, whitespace
  collapsed. Duplicate detection now matches by normalized TEXT:
  vs the existing bank AND within the pack itself — "What is the capital of
  Nepal?" = "what is the capital of nepal ?" = "WHAT   IS THE CAPITAL OF
  NEPAL?".
- The preview UI (`src/components/authoring-ui.tsx`) gained an explicit
  "Import preview — review before confirming" header, an explanation of the
  duplicate rules, per-row reasons, and **Confirm Import** (green,
  duplicates skipped) / **Cancel Import** buttons.

**13. Bug fixes found during verification**
- `GET /api/competitions/[id]` used the RAW `?event=` param (the code) for
  membership checks and the public view instead of the RESOLVED internal
  id → a school linked with `?event=CODE` got `FORBIDDEN_NOT_MEMBER` and
  the lobby hung on Loading. Fixed: `const id = comp.id` after resolution.
- The lobby kept polling with the linked CODE instead of swapping to the
  internal id. Fixed: always normalize `eventId` to `mine.id`.

### Verification (all functional, single-session — NO load testing)
- API harness `tmp-scripts/batch13-verify.mts`: **16/16 PASS** — owner
  login, event create (`BATCH13-VERI-1`), **7 default rounds**, roster
  import (3 schools), school codes generated (3, all named), **join with
  code only → school captured from code** (displayName = imported name,
  `registeredAt` set), redeemed code left the billboard (available 2 /
  redeemed 1), walk-in auto-named ("Walk-in School 9DQ8"), focus violation
  signalled → host sees `{S-001, n:1, recent:true}`, launch school count 4.
- Duplicate harness `tmp-scripts/batch13-dup-test.mts`: **3/3 PASS** —
  vs-bank duplicate (case/punctuation variants), new question passes,
  within-pack duplicate (case/whitespace variants).
- Browser (agent-browser + vision review): landing (clean one-line hero,
  iconed CTA, staff sign-in icon, footer flush), logo element checks
  (globe rolls / flag on top inside disc / bigger map / brain + "?" —
  confirmed across 3 review rounds), host Launch tab (health strip, host
  actions, school table + red "Focus violations: S-001" chip, School
  roster & codes panel complete), billboard (only available codes, correct
  footer, redeemed absent), display (3-section layout, rails with green
  indicators), join (code field ONLY), lobby (school name captured, no
  name field, fullscreen + ready buttons).
- `bun run lint` → 0 errors · `bunx tsc --noEmit` → clean for `src/**`.
- All routes 200 (`/`, `/join`, `/host`, `/lobby`, `/display`,
  `/access-codes`, `/login`, `/admin`, `/owner`, `/results`, `/demo`).

### Capacity note (standing constraint)
The 100-user capability question is answered by **code-level analysis only**
(`docs/CAPACITY.md`). No load test was executed in this batch — deliberate,
per the operator's instruction (zombie-process risk on the shared sandbox;
a cloud flood would measure the internet link, not the venue LAN).

---

## Batch 12 — public landing, URL login, short codes, demo, docs
**Date:** 28 Nov 2026 · **Version:** v0.12.x

Public landing transformation (no login form, URL-protected /login,
CuriousBrainHero, editable site copy), short `SLUG-N` event codes
everywhere, admin site-content editor + shortcuts, 17-scene / 119 s
zero-network demo simulator, analytical CAPACITY.md, docs refresh.
Lifecycle harness 22/22 PASS; browser-verified; aborted-event timer freeze
re-verified. See `agent-ctx/12-batch-12-final.md` for the full record.

---

## Batches 01–11 — see `agent-ctx/` and `docs/HANDOFF.md` §history

Foundations → accounts/auth → access codes + device registry → Quick Fire
engine → question packs + media → rulesets + packs → authoring (rounds,
categories, revisions) → launch center + heartbeat/acks → school roster
import pipeline (backend) → timer controls (pause, media gate) → results
release pipeline.
