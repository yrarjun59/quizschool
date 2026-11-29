# QuizSchool — Test Matrix (QA 2026-11-28)

Statuses per protocol §21: PASSED / FAILED / BLOCKED / NOT TESTED /
NOT APPLICABLE / PREPARED — NOT EXECUTED (PNE) / DEFERRED TO LOCAL (DTL).
Environment for all executed rows: GLM Web sandbox, dev server :3000,
bun 1.3.14, agent-browser Chromium 158. Re-run command: `bun test tests/`.

## Engine unit tests — `tests/engine/engine-scoring.test.ts` (bun test)

| ID | Scenario | Expected | Status | Regression automation |
|---|---|---|---|---|
| ENG-01 | passAwardFor: direct attempt full base + full timer | floor semantics | PASSED | automated |
| ENG-02 | passAwardFor: fixed_half = floor(base/2) | 10→5 | PASSED | automated |
| ENG-03 | passAwardFor: progressive_halving floor(base/2^n) | 10→5→2 | PASSED | automated |
| ENG-04 | passAwardFor: zero model scores nothing | 0 | PASSED | automated |
| ENG-05 | pass award never negative | floored at 0 | PASSED | automated |
| ENG-06 | pass seconds chain 30→15→10 | halving law | PASSED | automated |
| ENG-07 | attemptSecondsFor: first participant full timer (≥ min) | 30 | PASSED | automated |
| ENG-08 | attemptSecondsFor halving floored at minimum | 30→15→10 | PASSED | automated |
| ENG-09 | 5s/3s chain collapses to 3s | min respected | PASSED | automated |
| ENG-10 | minimum never below 3s | clamp | PASSED | automated |
| ENG-11 | undecided rules → 30s/5s defaults | fallback | PASSED | automated |
| ENG-12 | RULE_FIELD_KEYS = exactly the 10 gate fields | inventory | PASSED | automated |
| ENG-13 | QUICK_RULE_KEYS = 4 rapid fields | inventory | PASSED | automated |
| ENG-14 | STANDARD_POLICY penalties default 0 | never negative awards | PASSED | automated |
| ENG-15 | lifecycle happy path draft→…→archived walkable | state machine | PASSED | automated |
| ENG-16 | skipping states refused | draft ↛ running | PASSED | automated |
| ENG-17 | terminal states terminal | archived/aborted | PASSED | automated |
| ENG-18 | unknown lifecycle never transitions | safe default | PASSED | automated |
| ENG-19 | isPlatformAdmin: OWNER needs canProvision; STAFF always | seat model | PASSED | automated |
| ENG-20 | participants/anonymous never platform admin | RBAC | PASSED | automated |
| ENG-21 | DomainError carries code + HTTP status | error contract | PASSED | automated |
| ENG-22 | TURN_STATES declared in order, unique | state values | PASSED | automated |
| ENG-23 | defaultQuickConfig: 20q/120s/10-0, no shuffle | defaults | PASSED | automated |
| ENG-24 | csvEscape neutralizes formula prefixes | `=`,`+`,`-`,`@` | PASSED | automated |
| ENG-25 | csvEscape doubles embedded quotes | escaping | PASSED | automated |
| ENG-26 | resultsCsv: BOM + CRLF + rank table | export layout | PASSED | automated |
| ENG-27 | resultsCsv: per-category matrix sections | export layout | PASSED | automated |

## Client unit tests — `tests/unit/poll-rhythm.test.ts` (bun test, pure)

Added with BUG-08 (stale signed-out tabs polling forever). Pure scheduler
tests — no DOM, no React, no server.

| ID | Scenario | Expected | Status | Regression automation |
|---|---|---|---|---|
| UNIT-u1 | healthy visible tab → active interval + ≤20% jitter | [2000, 2400] ms | PASSED | automated |
| UNIT-u2 | healthy hidden tab → idle interval | [8000, 9600] ms | PASSED | automated |
| UNIT-u3 | HTTP 401 → ~30 s backoff even at 1 s play cadence | [30000, 36000] ms | PASSED | automated |
| UNIT-u4 | HTTP 401 while hidden → backoff dominates idle interval | [30000, 36000] ms | PASSED | automated |
| UNIT-u5 | non-401 errors (network 0 / 409 / 403 / plain Error) keep normal rhythm | no false backoff | PASSED | automated |
| UNIT-u6 | isAuthLost classifies exactly 401 ApiCallError | true only for 401 | PASSED | automated |

Browser evidence (agent-browser, dev :3000): signed-out `/events` 401
retries measured **34.4 s apart** (was ~6 s); after sign-in the same poller
resumed at **6.1–7.0 s** cadence without a reload.

## Integration full-flow — `tests/integration/full-flow.test.ts` (HTTP vs live server)

2026-11-29 round: `f1` updated for the seeded standard policy; `g8a–g8d`
added as the BUG-09 regression (draft-lifecycle code redemption).

| ID | Scenario | Status |
|---|---|---|
| INT-a | admin login wrong password 401 / correct 200 / cookie set / role OWNER | PASSED |
| INT-b | seat lock: 2nd admin login 409 ADMIN_SEAT_TAKEN; after logout 2nd works; seat handed back | PASSED |
| INT-c | event create → listed draft; fetch; rename; rename-while-running guard | PASSED |
| INT-d | roster import (3 schools); school edit; eligible toggle | PASSED |
| INT-e | categories; 12 pool + 2 category NORMAL + 12 QUICK questions; revision bump; delete; publish-all 14+12; round CRUD + drag-equivalent assignment + delete-returns-to-pool | PASSED |
| INT-f | rulebook: fresh ruleset SEEDED with the standard policy (0 missing — 2026-11-29 change); writeValues (negative penalties) → approve | PASSED |
| INT-g | codes: pool + bound generated at draft; **BUG-09 regression: valid code redeems at DRAFT lifecycle (g8b), single-use 401 (g8c), early joiner can leave (g8d)**; force approvals; prepare; lobby; walk-in code-only join; duplicate 401; leave; S-001..003 bound joins code-only; duplicate bound 401 | PASSED |
| INT-h | ready 3/3; schoolsRegistered re-grant WITHOUT force (full roster); start → running; NORMAL module active; rounds carry asked/target | PASSED |
| INT-t1..t4 | Normal turn 1: open (rotation S-001), publish (deadline), verdict incorrect → **S-001 = −2** (magnitude, not +2) | PASSED |
| INT-t5.. | turn 2 correct → **+10**; scoreboard propagates | PASSED |
| INT-t6.. | turn 3 host-pass → PASS_PENDING → recipient correct earns half award **+5** | PASSED |
| INT-t7.. | turn 4 timeout sweep → timeoutPenalty **−1** + AUTO-PASS to next school; recipient correct at reduced award **+5 → 15** | PASSED |
| INT-iso | starting Rapid while Normal question open → **409 SIBLING_ROUND_ACTIVE** | PASSED |
| INT-i | Rapid starts once Normal parked; normalSnapshot shows NOTHING while Rapid live (and vice versa) | PASSED |
| INT-j | rapid submits: correct **+10**, wrong **−1** (magnitude of −1); duplicate → 409 STALE_QUESTION; after-deadline → 409; staff read finalizes expired run | PASSED |
| INT-k | endCompetition → finished; computed results match exact ledger math (incl. negatives + ties); finalize → release (rev 1); public endpoint shows released rows; CSV 200 | PASSED |
| INT-l | DELETE event 200; gone from list; **zero orphaned dev-* accounts** (l3 regression) | PASSED |
| INT-teardown | afterAll: event deleted even on failure; admin seat released (logout) | PASSED |

## Realtime poll-sync — `tests/realtime/poll-sync.test.ts`

| ID | Scenario | Status |
|---|---|---|
| RT-s1..s10 | login, event, roster, codes, banks 12+12, rules, force approvals | PASSED |
| RT-s11..s18 | prepare → lobby → code-only joins → ready → running → NORMAL active → round pointer → turn open (rotation) | PASSED |
| RT-p2 | active question reaches the participant poll within ≤ 2 poll cycles | PASSED |
| RT-p4 | projector (plain fetch, no session) reflects question + scores | PASSED |
| RT-p7 | scoreboard propagates to participants after a verdict (≤ 2 cycles) | PASSED |
| RT-p9 | participant disconnect (2 skipped polls) → reconnect sees current state without loss; rotation continues | PASSED |
| RT-p15 | participant heartbeats surface as live connections on the host health poll | PASSED |
| RT-x | end competition → finished; delete event; seat released | PASSED |

## Browser E2E — agent QA-E2E (single Chromium, sequential)

| ID | Scenario | Status | Evidence |
|---|---|---|---|
| E2E-01 | `/` desktop renders, 0 errors | PASSED | qa-e2e-landing-desktop.png |
| E2E-02 | `/join` desktop, footer gap 0 px | PASSED | qa-e2e-join-desktop.png |
| E2E-03 | `/results` anonymous redirect + public-mode not-found state (post-fix) | PASSED | qa-e2e-results-desktop.png |
| E2E-04 | `/news` empty-DB friendly state (post-fix) | PASSED | qa-e2e-news-desktop.png |
| E2E-05 | `/display` waiting state, 0 errors | PASSED | qa-e2e-display-desktop.png |
| E2E-06 | `/login` desktop + form | PASSED | qa-e2e-login-desktop.png |
| E2E-07 | `/design` long page, footer pushed (no overlap) | PASSED | qa-e2e-design-desktop.png |
| E2E-08..10 | `/`, `/join`, `/login` mobile 390×844: no horizontal overflow, ≥44 px targets, footer stacks | PASSED | qa-e2e-*-mobile*.png |
| E2E-11 | admin login → /events; empty state + demo button top-left | PASSED | qa-e2e-events-empty.png |
| E2E-12 | create event → workspace opens (post BUG-02 fix) | PASSED (after fix) | browser-verified 2026-11-28 |
| E2E-13 | workspace tabs (Setup/Launch/Schools/Rules/Bank) render, 0 console errors | PASSED | qa-e2e-workspace*.png |
| E2E-14 | delete event with confirmation | PASSED | (list All (0)) |
| E2E-15 | typed sign-out "i take the risk" → `/`, session revoked | PASSED | DB verified |
| E2E-16 | sticky footer short page (gap 0) + long page (no overlap) | PASSED | geometry-measured |

## Static analysis

| ID | Check | Status |
|---|---|---|
| STA-01 | `bun run lint` (eslint 9 + next config) | PASSED — 0 problems |
| STA-02 | production build (earlier round, re-runnable) | PASSED — logs/DEPLOY-AUDIT.md runbook |
| STA-03 | hardcoded secrets scan | PASSED — credentials only in seed (documented) |
| STA-04 | external URL scan (offline readiness) | PASSED — self-hosted fonts, no CDN |

## Prepared — NOT EXECUTED (local environment only)

| ID | Item | Location |
|---|---|---|
| PNE-01 | staged LAN load campaign 10→150 schools | tests/local-only/lan-load.mjs |
| PNE-02 | server-restart mid-load recovery drill | tests/local-only/README.md |
| PNE-03 | DB backup/restore + WAL recovery drills | tests/local-only/README.md, migration/BACKUP_RESTORE_GUIDE.md |
| PNE-04 | access-point interruption drill | migration/LOCAL_LOAD_TEST_PLAN.md |
| PNE-05 | true offline (no-internet) golden path | migration/OFFLINE_DEPENDENCIES.md |
| PNE-06 | projector hardware readability | deferred to venue |
| PNE-07 | media upload/Range + question-pack import live runs | spot-verified only this round — add before first real event |
| PNE-08 | 100+ participant capacity claim | FORBIDDEN until PNE-01 passes at that stage |

## Not tested (out of scope this round)

- News CRUD via UI, accounts management UI, stats tab UI, audit browsing UI (API-layer coverage exists; UI spot-checks deferred)
- `/demo` video playback on venue hardware

## 2026-12-02 auto-advance round — additions (all PASSED)

| ID | Item | How |
|---|---|---|
| AA-01 | per-book rulebook confirms (normal/quick independent; aggregate approved only when both; one edit un-confirms only that book) | tq-drive phase a (API assertions) + browser Rules tab (green "Confirmed" buttons + click message) |
| AA-02 | screen-warning runtime toggle (launch op `setScreenLock`, snapshot flag, OFF default) | tq-drive phase a + browser toggle ON/OFF |
| AA-03 | Normal play-mode switch (rounds ↔ all-in-one; locked while module live) | tq-drive phase a + disabled buttons observed live |
| AA-04 | `openTurn autoPublish` lands in ANSWERING with the mic gate closed | tq-drive s1 |
| AA-05 | mic trigger: participant-only (host 403), idempotent stamp, gate resets per pass | tq-drive s2/s3 |
| AA-06 | verdict → CLOSED → reveal state chain | tq-drive s3 |
| AA-07 | browser desk GET-READY card → Start answering → animated answering state | agent-browser live round |
| AA-08 | host console: Correct/Wrong locked with the mic chip; unlock after trigger | agent-browser live round |
| AA-09 | AUTO-ADVANCE: closed turn auto-reveals, countdown arms, next question asks itself (zero host clicks; asked 2/12 → 3/12) | agent-browser live round |
| AA-10 | all-in-one live: openTurn with no rounds → ANSWERING → verdict → reveal → next turn; completion arithmetic (bankRemaining) | tmp-scripts/aio-full.mts |
| AA-11 | bank All-questions view: flat list + round/pool badges + dimmer drafts + on-screen preview dialog; Round-wise bookshelf intact | agent-browser |
| AA-12 | workspace tab signals: Setup/Schools/Rules/Bank ticks + fade, LIVE tab, Game Console pulse + rename | agent-browser |
