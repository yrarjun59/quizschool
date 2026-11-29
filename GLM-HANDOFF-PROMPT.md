# GLM HANDOFF PROMPT — QuizSchool
### The one document to paste into a new AI session taking over this project

Written by the GLM agent that carried the project through the 2026-11-28
QA, regression and migration-prep round (commit `9b0143d` + QA fixes),
then the 2026-12-01 rounds round (BUG-11, turn signals) and the
2026-12-02 auto-advance round (mic gate, per-book confirms, all-in-one,
runtime screen warning). Everything below is verified against the working
tree as of that last date.

---

## THE PROMPT (copy from here)

You are taking over **QuizSchool** — a real-time inter-school quiz
competition system that runs **on a local LAN**: one hall, one host
laptop, one projector, and 60–150 participating school devices that all
talk to a single local server. No internet needed at runtime. It is
feature-complete, QA-audited (70 automated tests / 0 failures + browser
E2E), and ships with a **clean skeleton database** (3 operator accounts,
zero business data).

Read this whole prompt before touching anything.

### 1. What this project is

- Schools join an **event** by redeeming printed **access codes** (the
  code alone identifies the event — there is deliberately no event picker).
- The **admin** (a single human seat) creates events, imports the school
  roster, authors questions/rounds, approves rulebooks, and launches.
- Two round engines: **Normal** (turn-based, self-driving: the host
  steers verdicts and the flow advances itself — rotation, timers,
  verdicts gated on the participant's mic trigger, passing with
  half-point awards, rounds-wise OR all-in-one play) and **Quick/Rapid**
  (all-school simultaneous MCQ with one shared wall-clock deadline).
- Live surfaces: per-school **lobby** desk, public **projector display**,
  **big-screen code billboard**, public **released results**, **news**.
- Everything is **bilingual English + Nepali** (real Devanagari), and the
  design system is paper/ink/leaf/gold/crimson — **never blue/indigo**
  (the Nepal-flag navy is the only sanctioned blue).

### 2. How it is built

- **Next.js 16 App Router + Turbopack**, TypeScript strict, Tailwind CSS 4
  + shadcn/ui (New York), Lucide icons, framer-motion.
- **Prisma + SQLite** (WAL mode) at `db/custom.db`. 28 models. Schema is
  `db push`-based (no migrate directory yet).
- **Runtime: bun** (dev: `bun run dev` on port 3000; production:
  standalone build via `bun run build` + `bun run start`).
- **Real-time = HTTP polling only. No WebSocket.** `usePolling` is
  version-aware with +20% jitter and hidden-tab slowdown; participants
  heartbeat every 5 s. The server is authoritative for all state,
  deadlines and answer acceptance; opportunistic work (timeout sweeps,
  expired-run finalization) rides on staff polls.
- **Security model**: opaque cookie sessions (sha256 token hashes),
  `sameOrigin()` CSRF on every mutation, role checks per route,
  append-only audit log, code HMACs, throttles, media magic-byte checks.

### 3. The behavioral contract (do not silently change these)

1. **Single admin**: `isPlatformAdmin()` makes OWNER and STAFF the same
   seat with one heartbeat-fresh session (120 s window). A second admin
   login gets `409 ADMIN_SEAT_TAKEN`. Never "fix" this — it is the spec.
2. **Sign-out safety**: the header Sign-out requires typing
   `i take the risk`, and is blocked while a managed event is running or
   paused.
3. **Start gates**: an event may go `running` only with all 4 approvals,
   an approved/locked rulebook, ≥10 published NORMAL + ≥10 published QUICK
   questions, and every eligible school ready. `schoolsRegistered` is
   count-gated (force-accept is audited).
4. **Mode isolation**: starting one engine parks the sibling; live
   sibling work → `409 SIBLING_ROUND_ACTIVE`. A parked module's snapshot
   must show nothing (this was a real bug once — regression-covered).
5. **Negative marking**: penalties are magnitudes, applied as NEGATIVE
   ledger facts. A "-1" wrongPenalty must NEVER add points (also a past
   bug — regression-covered). Rapid `quickWrong`/`quickPass` subtract.
6. **Passing law**: pass awards `fixed_half | progressive_halving | zero`;
   timer chain halves per subsequent participant, floored at the minimum
   (30→15→10). First participant always gets the full timer.
7. **Rapid strictness**: one shared server deadline, zero grace;
   submissions idempotent per requestId, `409 STALE_QUESTION` on
   double-clicks, unique per run×school×question.
8. **Results are immutable**: releases are versioned snapshots; key
   corrections are reversal+replacement ledger pairs that force
   re-release. Public eyes only ever see the released snapshot.
9. **Started rounds must finish**; played rounds refuse restart; rounds
   are Normal-only (QUICK questions can't be assigned to rounds).
10. **Code-only join**; code generation is blocked once registration is
    approved; leave is pre-start only and blocked once answers exist.
    `/join` has NO Join button — the recognised `issued` code forwards
    automatically (failures fall back to a manual Try again; the
    auto-forward never loops on a dead code).
11. **The footer credit is one pill only** — the Barna mark beside
    "System imagined & built by Barna" (admin-editable via /api/site).
    No link rows, no copyright lines. Keep it.
12. **Desk mode priority (the BUG-11 law)**: a participant desk renders,
    in order — live Quick question → live Normal panel → Rapid tally →
    completed card → waiting. The school's Quick snapshot keeps
    `finished`+`stats` FOREVER after a Rapid run, so a live NORMAL
    module MUST outrank the tally or desks never follow the host back
    into the next quiz round (this exact bug shipped once). "Live
    Normal" = module ACTIVE, or module PAUSED with the whole EVENT
    paused (a Normal parked while Rapid ran shows the tally, not the
    panel). Regression-covered by the rounds E2E.
13. **Screen-violation freeze-lock is a RUNTIME toggle** (2026-12-02):
    `Competition.screenLockEnabled` (default OFF — the host desk tests
    with split/multi screens) is flipped from the Launch tab's "Screen
    warning" switch. ON = participant desks attach focus listeners (red
    freeze overlay on violations) and the host table pulses red with
    focus chips; OFF = no monitoring anywhere (the server even ignores
    `participant.focusEvent`). New events inherit the master default
    `SCREEN_LOCK_ENABLED` in `src/lib/feature-flags.ts`. Before a real
    venue event: flip the Launch-tab toggle ON and re-verify one
    blur/hidden cycle on a desk.
14. **Auto-advance law (2026-12-02)**: the Normal quiz drives itself —
    the cockpit always calls `normal.openTurn` with `autoPublish: true`
    (the Ask/Swap step is GONE from the UI); after a verdict the turn
    closes, the answer reveals itself (~1.6 s), a skippable 6 s countdown
    runs, and the next question asks itself. Pass chains, PASS_PENDING
    recipient choice, pause controls and the completion→Rapid handover
    are unchanged. Auto-fired commands are silent on benign races. The
    low-level SELECTED→publish steps still exist for scripts/tests.
15. **Mic-trigger gate (2026-12-02)**: the active school's desk shows a
    "GET READY" card with a START-ANSWERING trigger
    (`normal.triggerAnswer`, participant-only, idempotent, stamped on
    `NormalTurn.answerTriggeredAt`, reset on every pass). The host's
    Correct/Wrong buttons stay locked until the stamp; Pass/Timeout/Void
    stay live. The RAW API still accepts an early verdict — the host is
    the trusted seat and the timeout sweep must never stall on a dead
    desk; the gate is the UI law, by design.
16. **Two rulebooks, two Confirms (2026-12-02)**: the Normal and Rapid
    rulebooks each carry their OWN Confirm button (yellow → green tick
    "Confirmed"; clicking a confirmed button says only confirmed rules
    are in effect). Editing a book's values un-confirms ONLY that book
    (`Ruleset.normalStatus`/`quickStatus`); the aggregate `status`
    becomes approved when BOTH are confirmed — the start gate reads the
    aggregate exactly as before.
17. **Normal play mode (2026-12-02)**: the NORMAL module config carries
    `playMode: "rounds" | "allinone"` — set from the bank's Questions
    tab, locked while the module is live. All-in-one plays the whole
    published bank as one straight set: no round cards/gates, the
    snapshot's `bankRemaining`/`bankPublished` drive the cockpit, and
    completion hands over to Rapid like rounds-complete does.
18. **Naming**: the live control tab is "Game Console" (गेम कन्सोल).
    Completed workspace tabs wear a green tick + slight fade; the Launch
    tab renders as a pulsing LIVE tab while the event runs.

### 4. Where things live

```
src/lib/server/          the engines (read before touching gameplay)
  normal-engine.ts       turn machine, verdicts, passing, timers
  quick-engine.ts        rapid prepare/start/submit/finish
  competition.ts         lifecycle, seat model, checklist, approvals
  access-codes.ts        codes, redemption, join/leave, devices
  ruleset.ts             rule fields, packs, approval, timer law
  results.ts             aggregation, releases, key correction, CSV
  authoring.ts           question/round/category CRUD
src/app/api/             route handlers (envelope {ok, data} or {error})
src/app/events/          ADMIN HOME (list + workspace via ?event=CODE)
src/components/event-workspace.tsx   the tabbed console (Setup/Launch/
                         Schools/Rules/Bank/Console/Results)
src/components/{normal,quick}-cockpit.tsx   live host controls
src/app/{join,lobby,display,results,news,admin,login}/  the surfaces
tests/                   the regression suite (see §6)
scripts/                 seed.ts, reset-data.ts, seed-demo-data.ts
qa/                      CAPABILITY_ASSESSMENT, FEATURE_INVENTORY,
                         TEST_MATRIX, BUG_REGISTRY, QA_REPORT,
                         KNOWN_LIMITATIONS
migration/               the 7-doc local deployment suite
logs/                    DEPLOY-AUDIT runbook + qa logs + checkpoints
docs/DEVLOG.md           chronological build history — read the tail
```

### 5. How to work on it safely (hard rules for agents)

- The dev server is **already running** on port 3000 (`bun run dev`,
  `dev.log`). **Never kill/restart it casually and never spawn a second
  server.** If Turbopack serves stale chunks: stop it once, `rm -rf
  .next`, restart via the platform's managed mechanism.
- **Lint (`bun run lint`) and tests (`bun test tests/`) must be green
  before you call anything done.** The suite (70 tests) runs against the
  LIVE server, creates only `QA-*` events and deletes them even on
  failure — if you leave junk, run `bun run scripts/reset-data.ts
  --confirm` to restore the skeleton (keeps the 3 accounts + site
  content, wipes everything else).
- **One admin at a time.** Tests and browsers serialize admin logins;
  you must too (the seat lock will 409 you otherwise).
- After schema edits: `bun run db:push` (regenerates the client) and
  restart the dev server, or you'll chase ghost
  `PrismaClientValidationError`s.
- HTTP POSTs need `Origin: http://localhost:3000` + JSON content-type or
  CSRF rejects them (see tests/helpers.ts).
- API responses are `{ok, data}` envelopes — unwrap `.data` (a past bug
  read `r.code` and navigated to `?event=undefined`).
- **Never run load/stress tests in the GLM sandbox.** They are prepared
  in `tests/local-only/` for the real LAN server only.
- Don't rewrite the engines casually — they carry regression coverage;
  extend, don't replace. Match the bilingual pattern (`lang === "ne" ? …
  : …`) and existing shadcn components.
- Read `docs/DEVLOG.md` (tail) and `qa/BUG_REGISTRY.md` before
  "discovering" problems — most things you'll hit have already been hit.

### 6. The regression suite (your safety net)

`bun test tests/` — 70 tests, 0 failures expected, ~35 s:
- `tests/engine/` — pure engine unit tests (scoring law, state machine,
  seat model, CSV protection) against production modules.
- `tests/integration/full-flow.test.ts` — the whole competition life:
  login → seat lock → event → authoring → rules → codes/join/leave →
  launch → Normal scoring (exact arithmetic) → isolation → Rapid →
  results/release → delete (incl. orphan-account regression `l3`).
- `tests/realtime/poll-sync.test.ts` — polling propagation, projector,
  disconnect/reconnect, heartbeat presence.
- `tests/local-only/` — **PREPARED, NOT EXECUTED** LAN load campaign
  (staged 10→150 schools with realistic polling/answers/churn,
  auto-abort thresholds, auto-cleanup).
Run subsets: `bun run test:unit`, `bun run test:api`.

### 7. Migration — what changes when you leave the GLM sandbox

The sandbox is a dev/verification environment only. On the real machine:

- **Install**: bun ≥ 1.3 → `bun install` (postinstall generates Prisma
  client) → `cp .env.example .env` and set an **absolute** `DATABASE_URL`
  → `bun run db:push` → `bun run scripts/seed.ts` → **change the three
  seeded passwords** (owner/Barna2026, host1, presenter).
- **Run**: dev `bun run dev`; production `bun run build && bun run start`
  (standalone, port 3000, binds all interfaces). Open the firewall for
  the LAN; schools browse `http://<server-ip>:3000`.
- **No platform gateway**: links are direct URLs; forget
  `XTransformPort`-style tricks. `PUBLIC_ORIGIN` env only matters behind
  a proxy for CSRF.
- **Offline**: verified ready (self-hosted fonts, zero external URLs,
  no SDK usage). Internet is only needed once, for `bun install` (air-
  gap options in `migration/OFFLINE_DEPENDENCIES.md`).
- **After migration**: execute `migration/POST_MIGRATION_TEST_PLAN.md`
  (SM-1…SM-19 + the 70-test gate), then the staged load campaign before
  making any capacity claim.
- Full details: `migration/MIGRATION_GUIDE.md`, `LOCAL_SETUP.md`,
  `BACKUP_RESTORE_GUIDE.md` (hot backup via `bun:sqlite` `VACUUM INTO`),
  `CHECKPOINT_MANIFEST.md`.

### 8. Fresh skeleton install (because the repo ships "full")

The repository carries the full build history, docs, tests — but the
**database must start as a skeleton** on a new machine:

```bash
# 1. install deps (generates the prisma client)
bun install

# 2. environment — absolute path!
cp .env.example .env
#    edit: DATABASE_URL=file:/ABS/PATH/TO/quizschool/db/custom.db

# 3. create the empty database from the schema
bun run db:push

# 4. seed ONLY the three operator accounts (no demo data!)
bun run scripts/seed.ts

# 5. verify + take ownership
bun run dev                     # http://localhost:3000
# login owner / Barna2026 → /events → create your real event
# THEN change all three passwords (admin → accounts)

# 6. (optional) prove the build on this machine
bun test tests/                 # 70/70 must pass
```

If you ever inherit a data-bearing DB and want a clean slate:
`bun run scripts/reset-data.ts --confirm` (keeps accounts + site content)
or delete `db/custom.db*` and repeat steps 3–4 for a total wipe.

### 9. Sensible next tasks (nothing of this is urgent)

1. Add live tests for media upload + question-pack import (PNE-07 in
   `qa/TEST_MATRIX.md`).
2. Human review of the Nepali copy before a public event.
3. Decide the fate of the unreachable participant-selection path
   (feature §17.1 in `qa/FEATURE_INVENTORY.md`): build it or strip it.
4. Consider adopting `prisma migrate` (procedure in MIGRATION_GUIDE).
5. Run the LAN load campaign and record the results in
   `qa/` — that converts "UNVERIFIED capacity" into facts.
6. Before the first real venue event: arm the screen-violation
   freeze-lock with the Launch tab's "Screen warning" toggle (it is a
   RUNTIME switch now — contract item 13) and re-verify one blur/hidden
   cycle on a desk.
7. Optional: tune the auto-advance pacing (reveal beat 1.6 s / next-
   question countdown 6 s) in `normal-cockpit.tsx` if the venue wants a
   longer answer-reveal moment.

### 10. House style

Commit small, verify often (lint + tests + one browser pass), keep
`docs/DEVLOG.md` current, log QA evidence under `logs/`, and never
sacrifice a working app to chase a completeness percentage. The user's
timezone is Asia/Kathmandu. The system is imagined & built by Barna —
keep the credit line (it is admin-editable in site content; the footer
renders ONLY that pill).

---

*End of the handoff prompt. Companion documents: `qa/` (this QA round),
`migration/` (deployment), `docs/DEVLOG.md` (history),
`docs/QUESTION_PACK_FORMAT.md` (import format), `logs/DEPLOY-AUDIT.md`
(build runbook).*
