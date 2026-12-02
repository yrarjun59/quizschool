# QuizSchool — Project Handoff

**Date:** 28 Nov 2026 (Batch 15, v0.15.0)
**Status:** Feature-complete, browser-verified end-to-end, production-ready for a single-venue event on a local network.
**Purpose of this document:** everything the next engineer/operator needs to own, extend or debug this system. Written to follow standard handoff practice: context first, then how to run, then architecture, then evidence, then debt.
**Batch 15 digest:** the Normal Quiz became truly ROUND-BASED (the operator's own concept — not categories/sets): 7 default rounds, each with its own question list and per-round “questions to play” count, played strictly round by round (a round finishes before the next starts), live round adding, a host “Next round” announce/skip control, a shared-pool fallback for unconfigured rounds, and the “Proceed to Rapid Quiz” handoff shown ONLY when all rounds complete (`ROUNDS_COMPLETE` otherwise). Rules stayed and were clarified (Normal rulebook in the Launch tab; Rapid rulebook stays its own 4-setting thing). Engine bug fixed: approved rulesets used to lose the advanced defaults (pass triggers, host-choice, max passes) — effective values now always merge over the standard policy. Rapid restart keeps all 4 rulebook values. Footer is a transparent rotated ink stamp; logo is front-facing with the same travelling-light animation on both sides and smaller everywhere (landing fits 800 px with no scroll). Health & status button KEPT (owner-confirmed). Verified 37/37 by `tmp-scripts/batch15-verify.mts` + browser review. Full change list + evidence: `logs/DEVLOG.md`.
**Batch 13/14 digest:** school-bound access codes are the primary join flow (roster import → one code per school → /join is code-ONLY); billboard hides redeemed codes; freeze-lock violation overlay + host red signals; start gating (disabled Prepare, confirm dialog, faded style chooser, 5 s public countdown); Rapid rulebook = 4 settings with NEXT/PASS desks; Normal rulebook = 6 fields with the full/half/minimum time-distribution law; Cockpit tab only after start; participants see own stats only; school table paginates 10/page with colored chips; public display is a 3-section layout; question import previews with normalized-text duplicate detection; landing/logo redesigned; device registry retired (school status covers it). Full change list + evidence: `logs/DEVLOG.md`.

---

## 1. What this system is

QuizSchool runs an **inter-school quiz competition for 60+ participants and
one host** on a **local network**: one server machine, school laptops as
answer desks, a projector for the public stage, one big screen for access
codes.

Two quiz modules, chosen at launch:

- **Normal Quiz (round-based)** — host-steered verbal quiz with 7 default
  rounds (more can be added LIVE). Questions never repeat. The FIRST
  participant of a turn gets the FULL timer; each subsequent participant
  gets HALF the previous one's time, floored at the configured minimum
  (30 → 15 → 10 → min) — the same chain on pass/timeout, auto-advancing.
  Nobody is picked at random: participants speak up, the host picks;
  timeouts auto-pass in rotation; nobody-correct ends with a host reveal.
- **Rapid Quiz** — one shared TOTAL timer; answer as many multiple-choice
  questions as you can. Exactly four rulebook settings (total timer, total
  questions, correct points, wrong penalty). Each school sees its own
  shuffle; the desk has three actions: select an option, NEXT (green,
  unlocks after selection), PASS (yellow). No confirm step, no pass
  history. After the run each school sees its own tally and the host is
  offered the Normal Quiz handoff (and vice versa).

Bilingual EN/NE throughout. One-time **bound access codes** are the way
schools join: the host imports the school roster and generates one code
per school — the participant types ONLY the code and the school identity
is captured from it. Walk-in (generic) codes remain for late teams.

## 2. How to run it

```bash
bun install
bun run db:push        # create/sync SQLite schema (db/custom.db)
bun run scripts/seed.ts  # owner (Barna2026) + host1 + presenter accounts
bun run dev            # dev server on :3000 (never `bun run build` in this sandbox)
```

Login `owner` / `Barna2026` → create an event → follow the Setup checklist.
Full run book: `docs/OPERATOR_GUIDE.md`.

Day-to-day commands: `bun run lint`, `bun run db:push`, `bun run db:generate`.

## 3. Architecture (one screen)

```
Browsers (host / 60+ school laptops / 2 projector screens)
   │  HTTP polling only — 1–2 s JSON snapshots, no websockets
   ▼
Next.js 16 App Router (Turbopack, port 3000)
   ├── "use client" pages + shadcn/ui (Tailwind 4)
   ├── /api/** route handlers — server-authoritative engines
   │     idempotency receipts · optimistic revision locks · CSRF same-origin
   ▼
Prisma 6 → SQLite (WAL) — single file db/custom.db
```

**Load shape:** ~65 clients ≈ 60–100 tiny reads/s + rare writes. Quick-fire
submit bursts are serialised in-process for SQLite's single writer.

## 4. The event workflow (as built)

```
login at /login (URL-protected; the public landing has NO form)
  → create event (code blank = auto, e.g. BARNACUP-1 — every URL uses
     the SHORT code, never the internal id)
  → Setup checklist: banks ≥10+10 published · rounds (optional) · rules
    approved (apply standard pack → owner approves) · engine approvals
  → import school roster (txt/csv names) → generate one bound code/school
  → openLobby → schools redeem bound codes at /join (S-001… roster slots)
  → schools click "We are ready" → schoolsRegistered approval passes
    its Registered/Total gate → Launch → round choice (Normal | Rapid)
  → elapsed timer +HH:MM:SS on host & display, frozen at Finish/Abort
  → Finish rounds → Review & release results → End event (archive)
```

Removed in this refactor (do not look for them): venue field, manual school
registration, the pairing/PairRequest flow, news & announcements, the
/design demo page, all "next batch"/rehearsal/demo labelling, synthetic
batch account generation, the login form on the public landing. Events are
real records; a sensible **STANDARD_POLICY** applies while rules are
undecided.

## 5. Documentation map

| Doc | Contents |
|---|---|
| `docs/DATA_FLOW.md` | Database model, sync mechanism, engine data flows, **connection-loss matrix**, capacity notes, code map |
| `docs/CAPACITY.md` | **100-concurrent-user analytical assessment** (request math, SQLite/WAL analysis, verdict + conditions — no load test run, by design) |
| `docs/OPERATOR_GUIDE.md` | Event-day run book: setup → codes → launch → both modules → results → troubleshooting |
| `docs/REFACTOR_API_SPEC.md` | Every API shape the UI relies on (kept in sync with the backend) |
| `docs/QUESTION_PACK_FORMAT.md` | Question pack JSON v1 (import/export) |
| `docs/handbook.html` | Interactive HTML manual (open in any browser) |
| `docs/HANDOFF.md` | This document |
| `agent-ctx/*.md` | Work records from the refactor tasks |

## 6. Key engineering decisions (and why)

1. **Polling, not websockets** — one machine, LAN, small payloads; simpler
   failure story (server restart just works). Timeouts/deadlines are
   server-authoritative wall-clock; clients only render.
2. **Idempotency + optimistic concurrency everywhere** — every mutation
   carries a `requestId` (receipt dedup) and shared-state commands carry
   `expectedRevision` (409 on conflict). A host's browser crash never
   double-fires a verdict.
3. **Asked-question tracking = `NormalTurn.questionId`** — randomness is a
   filter over "not on any turn"; no separate array to keep in sync.
4. **Pass behaviour split by trigger** — timeouts auto-advance the rotation
   (no host click), host passes/wrongs wait for an explicit recipient choice
   (host steers). Implemented as `advancePass(forceAuto)` in the engine.
5. **Codes stored HMAC + `codePlain`** — lookup is HMAC (no enumeration),
   while the readable copy powers the projector sheet; acceptable for a
   LAN event where the codes are shown publicly anyway.
6. **Schools only exist via code redemption** — the schools POST endpoint
   returns `MANUAL_ADD_DISABLED`; join flow creates the school row. No
   manual registration drift.
7. **Public display is unauthenticated** — `/display`, `/access-codes` and
   released `/results?public=1` work without login (projector machines);
   engine snapshots return presenter-safe views when unauthenticated.
8. **Scoring is an append-only ledger** (`ScoreFact`) — releases snapshot it;
   corrections append reversals; results are recomputed, never mutated.

## 7. Verification evidence (this refactor)

### Batch 15 (round-based Normal Quiz, rules fix, stamp footer, logo)

- **API harness `tmp-scripts/batch15-verify.mts` (37 assertions, all PASS)**:
  owner login → event created (**7 default rounds**) → per-round play count
  persisted (`RoundConfig.config.questionCount`) → 10+10 published banks →
  rules written + approved → roster + bound codes → approvals → prepare →
  lobby → **3 code-only joins** → ready → start → `startRound NORMAL` →
  flow snapshot (current round 1/7, R1 target 2) → turn 1 **draws from
  Round 1** → publish **auto-starts the timer** → incorrect →
  **PASS_PENDING (host steers, no random)** → pass recipient gets **HALF
  the time (15 s after 30 s)** and **half the points (5 after 10)** → R1
  2/2 complete → **auto-advance to Round 2** → `normal.nextRound` skip →
  R3 (R2 renders done, asked 0) → **pool fallback draw** → timeout
  auto-advances → all rounds complete → `openTurn` → **`ROUNDS_COMPLETE`**
  → **"Proceed to Rapid Quiz" handoff** works.
- **Browser (agent-browser + vision review)**: landing (transparent
  rotated stamp footer, small balanced front-facing logo, **no scroll at
  800 px**); host page (Setup/Launch/Schools/Question Bank/Cockpit/Rapid/
  Results — **no Rules/Rounds tabs**; **Health & status dialog opens**:
  Service/Database/Connected/Ready/Recent actions); Cockpit (round
  progress + conditional handoff card); Question Bank → Rounds (per-round
  play counts); display page clean; zero console/page errors.
- **Engine regression fixed + covered**: approved rulesets now keep the
  advanced defaults (pass triggers, host-choice order, max passes) — the
  harness exercises the full pass chain on an approved 6-field ruleset.

### Batch 12 (landing, login, short codes, demo, abort timer)

- **API-driven lifecycle (22 assertions, all PASS)**: owner login → event
  created with **blank code → auto-code `TIMER-VERIFY-2`** → 10+10 published
  questions → standard rules applied+approved → roster imported → bound
  school codes → 3 engine approvals → **`NOT_ALL_REGISTERED` rejection
  observed at 0/1** → openLobby → school redeemed bound code →
  schoolsRegistered toggle passed at 1/1 → ready → startCompetition →
  running with `startedAt` → **abort → `finishedAt` set, 4.2 s elapsed
  captured** → unused codes expired.
- **Browser (agent-browser)**: public landing (no login form, Nepal flag,
  curious-brain hero cycling its 4 phases, Nepal map band, ad strip, join
  CTA, demo link, discreet staff sign-in) — vision-model reviewed and
  iterated until clean; `/login` → owner login → `/owner`; event created
  via UI with blank code → redirected to `/host?event=UI-VERIFICAT-1`
  (**short code in the URL**); aborted event host page shows `+00:00:04`
  elapsed, **re-checked after 6 s — frozen, not counting**;
  `/display?event=TIMER-VERIFY-2` shows `FINISHED +00:00:04`; `/demo`
  autoplays scene 1→7+ with pause/restart/0.5×/1×/2×/scrubber exercised;
  admin **Site content** editor round-trip (edit hero title → save →
  landing shows the new title → restored).

### Earlier batches (engines, codes, screens)

- **Backend**: full lifecycle exercised via curl — event create → codes →
  join → ready → gates (each rejection code observed: APPROVALS_MISSING,
  RULES_NOT_APPROVED, CHECKLIST_INCOMPLETE, NOT_ALL_READY) → launch →
  round choice → normal steering (open/publish/verdict/pass-recipient/
  correct at half points) → rapid fire (prepare/start/submit/finish +
  per-school stats) → release.
- **Browser (agent-browser, real Chromium)**: landing (centered logo,
  "Build by Barna"), owner login, event creation dialog, setup checklist
  rendering, approvals switches, rules apply+approve, codes generation,
  `/access-codes` projector screen, school join via UI, ready states,
  public display **without login** (welcome board → live stage with round
  badge, elapsed timer, question, scoreboard), round-choice dialog, cockpit
  steering (next question auto-rotation, ask, wrong → recipient grid,
  timeout auto-pass chain observed twice, correct at 5 = half of 10),
  participant lobby (frozen header, "S-00x is answering", stats card),
  rapid fire select→confirm→pass→next-question, finished tally card,
  results release → public standings page. Mobile 390 px and sticky-footer
  checks passed. Export uses fetch+blob with error toasts.
- **Static**: `tsc --noEmit` clean for `src/**`; `bun run lint` clean.

## 8. Bugs fixed during this refactor

- **Aborted event kept counting** — `abort` now stamps `finishedAt`
  immediately (the launch route comments why), and every elapsed-timer
  client (host chip, display band) freezes at `finishedAt`; verified live:
  frozen at `+00:00:04` on both surfaces.
- **Long opaque ids in URLs** — every `?event=` link now carries the short
  event code (`BARNACUP-1`); the API `resolveKey` accepts code or id, and
  the lobby matches `?event=` against both. New events auto-generate
  `NAME-SLUG-N` when the code field is left blank.
- **Identity logo artifact** — the canvas drew Himalaya ridges + brain to
  the square canvas edge, reading as a gray box behind the ring; the badge
  now clips to one clean disc.
- Question bank **export** was an `<a download>` that silently swallowed
  401/403 JSON errors → now fetch + blob + toasts.
- **Pass award never applied** — pass attempts fell back to FULL base points
  on a correct verdict; now the reduced award is written on the attempt
  (verified: correct on pass #1 scored 5 of 10).
- **Stats quick-correct comparison** compared an option letter against
  option TEXT → now compares against the key letter.
- **Landing released-results links** missed `&public=1` (anonymous visitors
  bounced to login).
- **Lobby ignored `?event=`**; devices poll 403'd for school sessions (dead
  branches removed).
- **startRound QUICK half-activation** — module went active even when the
  auto-prepare failed; validation now precedes activation, and empty
  pending runs (created opportunistically by snapshots) are replaced.
- Authoring `createQuestion` now derives `type` from the module when absent.

## 9. Known limitations / accepted debt

1. **Device replacement creates a new school slot** — codes are single-use
   and slot-bound at redemption; a school that changes browsers mid-event
   joins as a new S-00x and the host merges/cleans up manually. A
   "re-issue for school" op is a natural next feature.
2. **Two lifecycle control paths remain server-side** (`competition.
   setLifecycle` command + launch ops) — the UI only uses the Launch
   Center, but the command still exists (same gates enforced).
3. **Rapid Fire per-school correct/wrong is host-invisible by design** —
   the host aggregate shows progress only; full scoring appears at release.
   If the host wants live accuracy, surface it from `QuickResponse` (data
   is already there).
4. `Competition.mode` column still exists (`REHEARSAL|OFFICIAL`) — always
   OFFICIAL now; the UI hides it. A future migration can drop it.
5. Judge role is wired but the current UI flow does not use judges
   (recommendation strip remains in the cockpit when a judge logs in).
6. Nepali copy is inline `lang === "ne"` ternaries throughout (consistent,
   but not centralised in the i18n dictionary).
7. `examples/` and `skills/` folders are reference material and do not
   type-check with the app's tsconfig — excluded from builds, safe to
   delete.

## 10. Suggested next steps (priority order)

1. **Re-issue code for an existing school slot** (device replacement UX).
2. **Rapid Fire live accuracy** for the host (data already in QuickResponse).
3. Drop `Competition.mode` + legacy `PairStatus` type from `src/lib/types.ts`
   after confirming no consumer remains.
4. Question pack **CSV authoring** (JSON pack exists; CSV is the ask).
5. Consider a `normal.undoLastVerdict` command (host mis-taps) — the
   ledger design supports a clean reversal.
6. Pre-event **dress-rehearsal mode**: a second sandbox database for a
   dry run without touching the real event.

## 11. Environment & ops facts

- Sandbox: dev server managed (`bun run dev`, port 3000, logs → `dev.log`).
  Do **not** run `bun run build` in this environment.
- Database: `db/custom.db` (SQLite + WAL). Backup = copy the file (plus
  `-wal`/`-shm`) while the server is stopped.
- Secrets: `.env` (`AUTH_SECRET`, `ACCESS_CODE_SECRET`) — rotate for a
  real deployment; codes are HMAC'd with `ACCESS_CODE_SECRET`.
- Media uploads live in `storage/media/`, served only through the scoped
  `/api/media/[id]` route (Range support, magic-byte sniffing, 100 MB cap).
- Caddy gateway fronts port 3000; any extra mini-service must use
  `?XTransformPort=` (none are needed by this app).

## 12. File map (top level)

```
prisma/schema.prisma        28-table model (see DATA_FLOW.md §2)
src/app/page.tsx            public landing: NO login form — logo badge
                           (globe+flag+map+brain), curious-brain hero, ONE
                           hero line, iconed join CTA, staff sign-in link
src/app/login/page.tsx      URL-protected staff sign-in (the only form)
src/app/demo/page.tsx       self-contained 3-pane promo simulator (zero APIs)
src/app/{host,owner,admin}/ staff consoles (admin edits site content too)
src/app/{join,lobby}/       participant flow
src/app/{display,access-codes,results}/  public screens
src/app/api/**              route handlers (engines, commands, codes…)
src/lib/server/**           domain logic (engines, rules, codes, results…)
src/lib/client/**           usePolling/useMe/apiPost primitives
src/components/**           shells, cockpits, authoring UI, Nepal visuals,
                           demo simulator parts, shadcn/ui set
scripts/seed.ts             operator accounts
tmp-scripts/                verification harnesses (safe to delete)
docs/**                     this documentation set
```

— End of handoff. Built for quiz competitions among 60+ participants and one
host, locally networked. System imagined and built by Barna.

---

## 13. Batch 13 change record (v0.13.0)

Full evidence: `logs/DEVLOG.md` (Batch 13 section) · handover prompt:
`docs/HANDOVER-PROMPT.md`.

### Behaviour contract established in Batch 13
- **Join flow**: roster import (Launch tab, paste/.txt/.csv) → one bound
  code per school → `/join` takes the code ONLY; school identity captured
  from the code. Walk-in codes auto-name "Walk-in School XXXX".
- **Billboard**: redeemed codes vanish; only available codes render; the
  all-redeemed state announces quiz-phase readiness.
- **Freeze-lock**: red participant overlay + host red signals
  (`focusLostCount`/`focusRecent` from DeviceRegistry telemetry).
- **Start sequence**: Prepare disabled while the checklist fails → confirm
  dialog → faded-then-active quiz-style chooser → 5 s public countdown.
- **Rapid rulebook**: 4 settings; NEXT/PASS desks; pending-question status;
  section handoffs in both directions.
- **Normal rulebook**: 6 fields + the time-distribution law
  (`attemptSecondsFor`: full → halving chain → minimum); no random selection.
- **Rounds**: 7 defaults; live adding (config-only, no interruption);
  Rapid handoff; participant section-finished notice.
- **Cockpit gating**: tab exists only after start; desks show own stats.
- **School status**: 5 columns, colored chips, 10/page pagination.
- **Public display**: 3-section layout (rails | stage | rails), countdown,
  live status; opens in a new tab from the host header.
- **Question import**: preview + normalized-text duplicates (vs bank and
  within the file) + Confirm/Cancel Import.
- **Landing/logo**: flag-inside-globe badge, bigger Nepal map, brain +
  question-mark neurons, one-line hero, iconed CTA; demo link on /host.

### Batch 13 bug fixes
- `GET /api/competitions/[id]` used the raw `?event=` param (event CODE)
  for membership checks instead of the resolved internal id → school
  sessions linked by code got `FORBIDDEN_NOT_MEMBER` (lobby hung). Fixed.
- The lobby kept polling with the linked CODE; now normalizes to the
  internal id from the competitions list.
- Join API no longer requires `schoolName` (was blocking code-only joins).

### Files touched in Batch 13 (map)
```
src/app/page.tsx                  landing: one-line hero, iconed CTA, cleanup
src/app/join/page.tsx             code-only join (school name field removed)
src/app/lobby/page.tsx            freeze-lock overlay, NEXT/PASS rapid desk,
                                  section notices, own-stats only, code→id fix
src/app/host/page.tsx             demo link, prepare gating, cockpit gating,
                                  public display in new tab
src/app/display/page.tsx          3-section layout + start countdown + rails
src/app/access-codes/page.tsx     billboard v2 (redeemed disappear)
src/components/nepal-globe-logo.tsx  full redesign (flag-in-globe, map, "?")
src/components/curious-brain-hero.tsx  captions removed
src/components/launch-center.tsx  roster panel, pagination, violations,
                                  confirm dialog, faded style chooser
src/components/quick-cockpit.tsx  4-setting rulebook + Normal handoff
src/components/normal-cockpit.tsx live add-round + Rapid handoff
src/components/rules-editor.tsx   simple 6-field rulebook + distribution
src/components/authoring-ui.tsx   import preview wording + dup reasons
src/app/api/competitions/route.ts       7 default rounds on create
src/app/api/competitions/[id]/route.ts  raw-param → resolved-id fix
src/app/api/competitions/[id]/launch/route.ts  focus fields on schools
src/app/api/competitions/[id]/quick/route.ts   points passthrough
src/app/api/join/route.ts         schoolName optional
src/lib/server/access-codes.ts    walk-in auto-naming
src/lib/server/ruleset.ts         attemptSecondsFor + simple RULE_FIELD_KEYS
src/lib/server/rule-packs.ts      pack defaults updated
src/lib/server/normal-engine.ts   time distribution + normalCorrect base
src/lib/server/quick-engine.ts    4-setting config + gate simplification
src/lib/server/authoring.ts       createRound allowed live
src/lib/server/question-pack.ts   normalizePromptText + dup detection
src/app/globals.css               freeze/alert/display/countdown animations
logs/DEVLOG.md                    full development log (all batches)
docs/HANDOVER-PROMPT.md           copy-paste handover prompt (NEW)
docs/{HANDOFF,OPERATOR_GUIDE}.md, docs/handbook.html  Batch 13 refresh
tmp-scripts/batch13-verify.mts    16-check verification harness
tmp-scripts/batch13-dup-test.mts  3-check duplicate harness
```
