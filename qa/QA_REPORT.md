# QuizSchool — QA Report (GLM Web rounds, 2026-11-28 / 2026-11-29 / 2026-11-30 / 2026-12-01 / 2026-12-02)

Executed under `upload/QUIZSCHOOL — CONTROLLED QA, REGRESSION TESTING AND
LOCAL MIGRATION PROTOCOL.md` in six controlled batches with a checkpoint
commit after each verified batch, a 2026-11-29 user-reported defect
round (manual browser pass + fixes + regressions), a 2026-11-30 UX
polish round (join auto-forward, projector celebration, status signals,
Barna-only footer — section D) and a 2026-12-01 rounds function round
(BUG-11 desk round-transition fix, screen-lock flag off, turn signals —
section E) and a 2026-12-02 auto-advance round (self-driving quiz flow,
mic-trigger verdict gate, per-book rulebook confirms, all-in-one play
mode, runtime screen-warning toggle, bank views + on-screen preview, tab
signals, Game Console naming — section F).

## A. Functional readiness — **VERIFIED within the safely tested environment**

The implemented competition features work end-to-end at the scale this
environment can safely host (≤ 5 simulated participants, single browser):

- **Auth & admin**: single-admin seat, 409 seat lock both directions,
  typed sign-out, login redirect `/events`, door state.
- **Event management**: create (post-fix navigation verified in-browser),
  rename, delete with full cleanup (events, media, rehearsal accounts —
  regression `l3`).
- **Registration**: roster import, bound + pool codes, code-only event
  resolution (no event picker), duplicate redemption 401, leave flow,
  registration count-gate + audited force-accept.
- **Authoring**: questions/rounds/categories CRUD, publish-all, drag-
  equivalent round assignment, delete-returns-to-pool.
- **Rulebooks**: 10 gate fields, negative penalty values accepted,
  approval transitions.
- **Normal engine**: rotation, publish/deadline, verdicts with exact
  score arithmetic (correct +10, wrong −2, timeout −1 auto-pass, pass
  recipient half-award +5), reveal, round asked/target tracking.
- **Mode isolation**: 409 SIBLING_ROUND_ACTIVE both directions; sibling
  snapshots blank while the other module is live.
- **Rapid engine**: rulebook-driven prepare, per-school shuffles, shared
  deadline, correct +10 / wrong −1 (magnitude-clamped), duplicate 409
  STALE_QUESTION, post-deadline 409, opportunistic finalize.
- **Results**: ledger-exact computation incl. negatives and tie ranks,
  finalize → release (rev 1), public released view, protected CSV.
- **Realtime (polling)**: question/score propagation ≤ 2 poll cycles,
  projector view, disconnect/reconnect without loss, heartbeat presence.
- **UI/UX**: 10 pages desktop + 3 mobile, zero page errors, zero console
  errors, sticky-footer geometry correct, no horizontal overflow.

**Counts**: 70 automated tests / 0 failures (170 named check assertions;
integration alone 121/121 — the gate is zero failures) + 16 browser E2E
scenarios + the 2026-11-29 manual venue rehearsal (create → roster → codes →
billboard → draft join → rules Draft/Confirm → prepare → lobby → ready →
start → live propagation → end → delete), all browser-verified with zero
console/page errors. Logs: `logs/qa-batch2-3-engine-integration.log`,
screenshots `tmp-scripts/qa-e2e-*.png`.

## B. Migration readiness — **READY (with mandatory first steps)**

- Source: git `9b0143d` + QA fixes, lint clean, build runbook proven
  (`logs/DEPLOY-AUDIT.md`). **Transfer the working tree, not a bare
  clone** — untracked test/e2e/fixtures files exist (see
  `migration/CHECKPOINT_MANIFEST.md`).
- Offline capability verified: fonts self-hosted, zero external URLs,
  no SDK usage in app code (re-runnable greps in
  `migration/OFFLINE_DEPENDENCIES.md`).
- Complete local documentation suite written and command-validated:
  MIGRATION_GUIDE, LOCAL_SETUP (fresh-skeleton flow incl.
  `scripts/reset-data.ts`), OFFLINE_DEPENDENCIES, POST_MIGRATION_TEST_PLAN,
  LOCAL_LOAD_TEST_PLAN, BACKUP_RESTORE_GUIDE (live-tested `bun:sqlite`
  `VACUUM INTO` hot backup), CHECKPOINT_MANIFEST.
- Portable regression suite ships in `tests/` — re-run
  `bun test tests/` on the target machine as the post-migration gate
  (now 70 tests incl. `tests/unit/`).
- DB ships **clean** (3 operator accounts, zero business data — the
  "skeleton" install). Data-bearing transfer path also documented.

## C. Operational readiness — **UNVERIFIED (by protocol, until local execution)**

No test on real LAN infrastructure, venue Wi-Fi, projector hardware or
true offline conditions has occurred. The prepared local-only campaign
(load stages 10→150, restart/recovery/WAL/AP-interruption drills, offline
golden path) must pass before the system is called production-ready.
**Never claim 100+ participant support until
`tests/local-only/lan-load.mjs` passes at that stage.**

## Defects

- **Fixed 2026-11-29 round: 2** (BUG-09 valid codes rejected at draft P2 —
  user-reported; BUG-10 delete-race 500s P3 — found in the manual pass) plus
  the requested Rules-tab simplification (rule packs removed; Draft/Confirm
  two-button flow with a detail popup; standard policy seeded as the draft).
- **Fixed 2026-11-28 round: 8** (BUG-01 orphaned accounts P2; BUG-02 create-nav
  P1; BUG-03 news empty-DB P2; BUG-04/05 results loading loops P3;
  BUG-06 grammar P3; BUG-07 footer restyle P3; BUG-08 stale-tab 401 poll
  spam P3 — found during post-final monitoring) — details + evidence in
  `BUG_REGISTRY.md`; every fix re-verified.
- **Open: 5 low/pending** (display waiting state by design, button
  placement nit, disabled-button contrast, structural-gap backlog,
  seed-password note) — none block migration.
- Earlier-round fixes remain regression-covered (negative marking,
  mode isolation, hydration).

## Environment limitations encountered

- Sub-agent context limits forced one QA batch (API suite) to be
  completed by the main agent after a timeout — all artifacts were
  preserved and the suite finished green.
- One transient overlap between the API suite re-run and the browser E2E
  agent produced a stray admin session (seat lock behaved correctly
  throughout); the stray session was revoked and the DB reset to clean.

## D. UX polish round (2026-11-30) — VERIFIED in-browser

Client-side only (no engine/API changes; regression suite unaffected).

- **/join auto-forward**: Join button removed; the resolved code
  (status `issued`) forwards automatically after a ~900 ms preview
  beat. Dead codes get a "no longer active" notice; failed redemption
  shows a manual Try again (auto-forward never loops). Verified
  end-to-end in the browser: typed the last issued code → school
  identity block → auto-joined → `/lobby?event=…`.
- **Public display status signals**: school icon before every name
  (floating pills, Now-answering card with gold pulse, released
  podium); three-state dots — steady green (ready) / pulsing gold
  (confirming) / dimmed (offline) — plus a legend chip. Verified live:
  1 gold-pulsing real desk vs 7 dimmed script desks.
- **Final-results celebration**: confetti rain (96 deterministic
  pieces, reduced-motion safe), floating trophy with breathing halo,
  staggered gold/silver/bronze podium (medal disc + row tint + score
  color), champion crown + shimmer + glow, compact ranks-4+ list,
  ceremony-clean (release metadata off the projector). Fits a 900 px
  viewport exactly. VLM design review: 6/10 → 8.5/10 ("Ship it")
  across two fix iterations.
- **Footer (user request)**: Barna mark + "System imagined & built by
  Barna" only — no links/brand/copyright; admin-editable credit kept;
  verified desktop + 390 px mobile, sticky-bottom intact.
- Evidence: `tmp-scripts/uxrel-*.png` (9 screenshots), driver script
  `tmp-scripts/uxrel-drive.mts` (phases a/b/c, self-cleaning). DB
  returned to skeleton after the round.

## E. Rounds function round (2026-12-01) — VERIFIED in-browser

User-reported: after the Rapid round finished, starting the next quiz
round behaved normally on the host screen but participant desks showed
no update. Fixed and verified end-to-end.

- **BUG-11 (P1) — desks stuck on the Rapid tally**: root cause found in
  the desk render chain — `schoolSnapshot` keeps `finished`+`stats`
  FOREVER after a Rapid run, and the old chain checked
  `quickPoll.data?.stats` BEFORE the Normal screens, so the stale tally
  outranked everything. Fix: strict `normalShowing` signal (module
  ACTIVE, or module PAUSED with the whole event suspended) now sits
  between the live-Quick-question branch and the tally branch. New
  priority: Quick question → live Normal → Rapid tally → completed →
  waiting. Verified live: desk played Rapid → tally card → host started
  the next Normal round → desk followed within one poll beat and
  rendered the new question (screenshot `rnd-5-bug11-normal-back.png`).
  With the old code this exact sequence left the desk frozen forever.
- **Screen-violation freeze-lock OFF (user request)**: new
  `src/lib/feature-flags.ts` with `SCREEN_LOCK_ENABLED = false` gates
  the entire chain — no participant listeners attach (no red overlay,
  no focus telemetry), and the host Launch table hides violation chips,
  red row pulses and focus-count badges. Verified: blur +
  visibilitychange + fullscreenchange dispatched on a live desk → no
  overlay; DB registry shows `focusLostCount: 0` for all three desks
  after a full split-screen-hosted round. Re-arm = one-line flip.
- **Turn signals (Normal quiz)**: the answering desk's own turn now has
  a shimmer-sweeping gold "YOUR TURN — answer verbally" banner with a
  ringing mic ping; the selection card (when reachable) gained an
  animated YOUR-TURN badge + green glow ring; OTHER schools' turns
  render a deliberate spectator style — sand card, slate accent edge,
  school-code avatar with a breathing ring and an eye "is answering"
  chip — the visual opposite of the gold treatment. The deadline clock
  breathes (scale pulse) in its final 10 s. Two new reduced-motion-safe
  keyframes (`qs-urgent-pulse`, `qs-watch-pulse`). VLM review of both
  states: all checklist items pass.
- **Method**: phased API driver `tmp-scripts/rnd-drive.mts` (a, s1…s7,
  cleanup — session cookies serialized between phases so single-use
  codes never re-redeem; sandbox reaps background processes, hence
  phases) + one real browser desk that joined via /join auto-forward,
  readied, spectated two turns, received its own turn via the pass
  chain (timeout → auto-pass bonus coverage), played the full Rapid
  run through the UI (4/4 answered), and followed the host back to
  Normal. Evidence: `tmp-scripts/rnd-*.png` (6 screenshots). DB
  returned to skeleton (0 competitions). lint 0 · tests 70/70 · zero
  console/page errors during the round.

## Exact next actions

1. Transfer the workspace (download) — this creates the first durable
   checkpoint.
2. On the LAN machine: follow `migration/LOCAL_SETUP.md` fresh-skeleton
   flow; change the three seeded passwords.
3. Execute `migration/POST_MIGRATION_TEST_PLAN.md` (SM-1…SM-19 + `bun
   test tests/` 70/0 gate).
4. Run the staged load campaign (`migration/LOCAL_LOAD_TEST_PLAN.md`)
   and record results; only then state supported capacity.
5. Optional pre-event hardening: add live tests for media upload and
   question-pack import (PNE-07), human-review Nepali copy.

## F. Auto-advance round (2026-12-02) — VERIFIED in-browser + API driver

**Scope (user batch):** the Normal quiz drives itself after every verdict
(host = mediator only); the Ask/Swap step removed; verdicts gated on the
participant's mic trigger; one Confirm per rulebook (yellow → green tick
"Confirmed", click says only confirmed rules apply); a rounds-wise /
all-in-one play mode for the Normal quiz; the bank's All-questions view
(fixes the pasted screenshot where the category filter showed only round
stacks), dimmer draft cards + on-screen preview; workspace tab ticks /
LIVE tab; "Console" renamed Game Console; the screen-violation freeze-lock
became a per-event runtime toggle on the Launch tab (default OFF).

**How verified:**
- API driver `tmp-scripts/tq-drive.mts`: per-book confirm independence
  (normal confirmed → aggregate draft; both → approved; one edit
  un-confirms only that book), screen-lock toggle round-trip, play-mode
  switch both ways, `openTurn autoPublish` → ANSWERING with the mic gate
  closed, host trigger rejection (403), desk trigger → stamp, verdict →
  closed → reveal.
- Browser (agent-browser, real desk + real host): join auto-forward →
  ready → tab bar (Setup complete · LIVE · ticks · Game Console pulsing) →
  live round: mic gate locked ("hasn't taken the mic yet", Correct/Wrong
  disabled) → desk GET-READY card → Start answering → animated answering
  state → a timeout sweep closed the turn and the console AUTO-ADVANCED
  with zero host clicks (asked 2/12 → 3/12, next school armed, gate
  re-locked) → Rules tab: both books green "Confirmed" + the click
  message → bank All-questions view (pool badges, dimmer drafts, on-screen
  preview dialog) + Round-wise bookshelf → Launch screen-warning toggle
  ON/OFF.
- All-in-one end-to-end on a fresh event via `tmp-scripts/aio-full.mts`:
  openTurn with NO rounds → ANSWERING (remaining 11/12) → mic flow →
  verdict → reveal → next turn → cleanup. Both test events deleted; DB
  back to skeleton.

**State:** lint 0 · regression 70/70 (integration 121/121 checks,
realtime 39/39) · zero 500s in dev.log · documented decision OPEN-06
(the mic gate is UI-law; the raw API still accepts an early verdict —
trusted host seat, sweep must never stall).
