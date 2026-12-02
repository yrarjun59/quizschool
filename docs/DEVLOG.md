# QuizSchool — Development Log

A running, append-only log of what each batch changed and why. Newest
first. The full per-batch detail lives in `agent-ctx/`; the behaviour
contract lives in `docs/HANDOVER-PROMPT.md`.

---

## 2026-12-02 — One post-event action: finish rounds → review & release → end event

**Ask.** Remove the redundant finalize step and stop the public display from
prematurely saying the event is over before the host publishes the results.

**Change.** A `finished` event can now be released directly; `finalize` stays
accepted for older events but is no longer a host step. The Launch tab and
Game Console point the host to **Review & release results**, and the Results
tab enables **Release results** as soon as the rounds finish. Between finish
and release, the public display and participant desks show a **results
pending** board ("rounds complete — the host is checking the scores") instead
of a thank-you screen or a dead results link. The archived thank-you board
only shows **View results** when a released snapshot exists. **End event**
still unlocks only after the release.

**Verified.** `tsc` and lint clean; 44 engine/unit tests pass. Browser checks
on a finished event: Launch tab shows **Review & release results**, Results
tab has **Release results** enabled and **End event** disabled; public
display and public results show the pending message. A finished event was
released through `releaseResults` and then restored, proving the direct
transition. Participant desks were checked with temporary school sessions:
the finished event shows the rounds-complete card, and an archived released
event shows final standings with no Join/Lobby link. `play.quiz`,
`192.168.1.86:3000`, and the nip.io fallback all return 200.

---

## Batch 18 — quizschooldocs: the interactive developer intelligence & architecture walkthrough (2026-11-28)

The Batch 17 dev guide was rejected as "another conventional docs site."
Replaced by **quizschooldocs** (`download/quizschooldocs.html`, 176 KB,
single file, vanilla JS) built against a 10-section brief: a **cinematic
14-shot documentary** over the real architecture map (44 nodes/44 edges,
camera pans+zooms, labelled data packets riding actual edges, full playback
control), a **branching execution explorer** (33 flows, gold branch-point
cards with switchable arms, payload inspectors, code-chips deep-linking
into Source mode), the **architecture explorer** (hover-highlight, click
panels, layer filters, drag/zoom, full API reference + 28-model browser),
a **source map** with 10 verified excerpts, a **failure catalog** (43
domain codes + 8 ops failures), a persisted **6-stage onboarding path**,
and a **coverage audit** with honest status badges, a dependency audit,
copyable regeneration commands and the design brief itself. Global search
across everything; hash-routed deep links; integrity badge everywhere
(illustrative motion, never presented as runtime traces; no secrets).

Verified end-to-end in the browser (all seven modes, branch switching,
search navigation, mobile 390px, zero console errors). Served at
`/demo/quizschooldocs.html`; the old guide stays as a superseded file.
Editable source: `tmp-scripts/qd-parts/` (p1..p6 → cat → deploy). See
`agent-ctx/18-batch-18-final.md`.

---

## Batch 17 — the real-footage demo video, the interactive dev guide, four golden-path bug fixes (2026-11-28)

The demo link now shows the REAL product: a 7 min 18 s walkthrough recorded
from the running build as one true event (`DEMO-LIVE-1`) — 15 Playwright
segments with an injected cursor and lower-third captions, stitched to
H.264. The previous three-pane simulation is preserved at `/demo/classic`
(source intact). A 155 KB single-file **interactive developer guide** (55
action → behind-the-scenes explorations, 28 models, 49 routes, 4 state
machines) lives in `download/` and is served next to the video.

Recording the video end-to-end flushed out four genuine gaps, all fixed:

- **Setup tab showed only 3 of the 4 required approvals** —
  `schoolsRegistered` had no switch, so no event could be started through
  the UI alone. Fourth row added with a live registered/total chip and the
  audited force-accept confirm (`NOT_ALL_REGISTERED`).
- **The platform owner was locked out of staff-created events** —
  `requireRole` read memberships only. A provisioning-capable platform
  OWNER now implicitly satisfies wanted-lists containing "OWNER"
  (participant roles are never impersonated).
- **The Reveal button was unreachable** — it lived inside the verdict bar,
  which hides exactly when the turn is CLOSED. A gold "Reveal the answer"
  block now renders in the steering area, in BOTH the mid-round and
  rounds-complete branches (the last question of the last round closes and
  completes together).
- **`/results` crashed on first paint for staff** — the header read
  `comp.lifecycle` before the first snapshot landed. Optional-chained with
  a graceful degrade.

Deliverables: `download/quizschool-demo-walkthrough.mp4`,
`download/quizschool-dev-guide.html` (+ served under `/demo/`), the
chaptered player at `/demo`, seed + recorder scripts in `tmp-scripts/`.
State: DEMO-LIVE-1 finished and kept; all sessions revoked (clean landing);
BATCH15-ROUN-5 still running deliberately. See
`agent-ctx/17-batch-17-final.md`.

---

## Batch 16 — rulebooks front-and-center, bookshelf, round cards, host lifecycle & recovery (2026-11-28)

**User decisions implemented (Q1–Q8 + host resilience):**

- **Rules tab**: both rulebooks (Normal 6 fields + Rapid 4 fields) live in
  their own front-and-center tab, prepared before the event starts. The
  Rapid rulebook is its OWN approval gate (Q8) — all four quick fields must
  be decided before the ruleset can be approved. Removed the rulebook card
  from the Launch sidebar and the module-status card under the QR.
- **Question Bank bookshelf**: rounds exist only on the Normal tab as
  accordion stacks — drag questions between stacks and the pool (HTML5
  DnD), per-round play-count + description + enable, eye-icon
  publish/unpublish per question, Publish-all per module tab (Q6). No
  points field anywhere near questions — points live in the Rules tab only
  (engine: `basePoints` = rulebook `normalCorrect`).
- **Round cards in the Cockpit (Q5)**: any READY round may be started
  ("Start this round now"); a started round must finish (ROUND_ACTIVE);
  played rounds never return (ROUND_COMPLETE); siblings lock while a round
  is in play; NO auto-advance — when a round completes the host explicitly
  starts the next one. Removed the obsolete blind "Next round" skip button
  and the "rounds before the pointer render done" marking (unplayed rounds
  stay ready however far the host jumps around).
- **Event lifecycle (Q3/Q4)**: "Back to events" on the event header; the
  Finish flow is a real dialog (consequences + live elapsed) that flips
  into the RUNTIME SUMMARY (duration, schools, normal/rapid breakdown)
  after the event ends — `endCompetition` returns the summary payload.
- **Auth & the door (Q1/Q2/Q7)**: public `GET /api/auth/door`
  (`hostActive` + `me`) drives the landing CTAs (signed-in → "Continue" to
  their console, no join CTA; host session live → "Staff sign-in" hidden).
  Direct-login links: `/login?via=TOKEN` (owner-rotatable per-user secret)
  and `/login?u=&p=` — both auto-sign-in and clean the URL immediately.
  Owner panel edit-dialog gains the Sign-in links section (copyable
  via-link, rotate, credentials link + plaintext after a password reset).
  Sign-out everywhere uses the shared `SignOutButton`: typed phrase
  **"i take the risk"**, disabled while any managed event runs, and the
  server refuses with EVENT_RUNNING regardless.
- **Host resilience**: last event + tab persist locally; reopening the host
  URL restores the exact console state — all timers/turns/scores are
  server-side, participants and the public display are unaffected.
- **Territory screen**: unauthenticated visitors on `/host` get the
  friendly "This is crew territory" card (participant entry / staff
  sign-in / public page links), self-probing the door endpoint for true
  connectivity and showing a live-host badge.

**Fixes along the way**: deleted the leftover `/api/debug-db` diagnostic
route; fixed 5 compile errors left from the prior session
(TerritoryScreen/LogOut/Layers/RoundBuilder undefined, dead BankPanel);
quick-engine's hardcoded `online:true` replaced with real DeviceLease
presence; Prisma client regenerated after `loginToken` 500s; stale test
sessions (57) revoked so the landing starts clean; `batch15-verify.mts`
updated to the Batch 16 contract — **43/43 PASS**; full browser walkthrough
(landing both door states, both link styles, owner accounts, host tabs,
rules, bookshelf, finish→summary, sign-out gating, round cards, sticky
footer, mobile, zero console errors).

**Credentials note**: `host1` is now `host1234` (seeded `host123` was 7
chars, below the policy minimum). Owner remains `owner`/`Barna2026`.

**State left for the user**: `BATCH15-ROUN-5` deliberately left RUNNING to
explore the live console (finish it via Launch → Finish to unlock owner
sign-out); ROUN-4 finished through the real UI as the summary demo.

---

## Batch 15 — round-based Normal Quiz, Rapid 4-settings rulebook (prior)

7 default rounds per event, per-round question lists + play counts,
round-by-round sequencing, pool fallback, all-rounds-complete → Rapid
handoff, time-distribution law (full → half → floor), ruleset
effective-merge fix. See `agent-ctx/12-batch-12-final.md` and
`docs/HANDOVER-PROMPT.md` v0.15.0 for the earlier contract.

---

## Batch 12–14 (earlier)

Public landing transformation, URL login, short event codes, demo
simulator, school roster pipeline (bound access codes), freeze-lock,
billboard, health & status, batches 13/14 test events. See `agent-ctx/`.

## 2025-11-28 — Public deployment failure: audit + quick fixes
- Symptom: `bun run build` exited 1 → no standalone artifact → public deploy failed.
- Root cause (fatal): `src/app/design/page.tsx` imported `NextBatchBadge`, an export removed from `@/components/states.tsx`. Dev (lazy compile) never visited /design so it hid; production build compiles all routes and aborted.
- Fix 1: restored `NextBatchBadge` pill in `states.tsx` (design-system style, 4 call sites unchanged).
- Fix 2: `.env` portability — added runtime shim in `src/lib/db.ts` resolving relative `file:` DATABASE_URL against project cwd; added `.env.example` (absolute-path convention for Prisma CLI).
- Fix 3: added `postinstall: prisma generate` (fresh-machine deploys crashed without it).
- Fix 4: `.gitignore` now excludes SQLite WAL sidecars (`db/custom.db-shm`, `-wal`).
- Verified: build exit 0; standalone server booted (85 ms) and served `/`, `/api/site`, `/login` with real DB data; lint clean; dev server back on :3000.
- Evidence logs (kept separate): logs/deploy-build-attempt-01..03.log, logs/deploy-standalone-verify.log, logs/deploy-lint.log; full write-up in logs/DEPLOY-AUDIT.md.

## 2025-11-28 (later) — Single-admin refactor, round-mode isolation, /events, QA + deploy re-verification

**Model change — one admin.** OWNER and STAFF are now the SAME admin seat (`isPlatformAdmin()` in
`src/lib/server/competition.ts`): admins see and control every event, approve rulebooks, manage
accounts and site content. Single-seat lock: while one admin session is heartbeat-fresh
(lastSeen < 120 s), any other admin login is refused with 409 ADMIN_SEAT_TAKEN (both password and
via-link paths); the seat frees itself ~2 min after the holder's tab stops polling. `/api/auth/door`
(hostActive) now uses the same freshness window. Login redirects: OWNER/STAFF → /events,
PRESENTER → /display, SCHOOL → /lobby.

**/events is the admin home.** New `src/app/events/page.tsx`: event list with five friendly stage
groups (Setup/Lobby/Live/Finished/Archived answering "why different statuses"), stage filter chips,
create dialog, rename, delete (allowed for any event that is not running/paused; the DELETE API was
relaxed from owner-only+never-ran to admin+not-live, and now also removes the event's media folder),
demo button top-left above the grid (demo links removed from the workspace header and admin
overview), and a "still live — return to the console" banner for a stored running event. The
workspace from the old /host page moved to `src/components/event-workspace.tsx` and mounts at
`/events?event=CODE`; /host and /owner are now permanent redirects that preserve ?event=.

**Round-mode isolation (the "previous round shows" bug).** `launch.startRound` now parks the sibling
module before activating the chosen one: live in-flight work (open Normal turn, active Rapid run) →
409 SIBLING_ROUND_ACTIVE ("finish the current round first"); sticky-but-finished siblings are
auto-finished/paused. `normalSnapshot` only surfaces an open turn while the module is engaged, and
the revealed-question fallback only while NORMAL is the ACTIVE module — a module parked for Rapid
shows nothing. `sweepTimeouts` no-ops unless the module is active. The workspace has ONE Console
tab that renders only the active module's cockpit (NormalCockpit or QuickCockpit) plus a mode
chooser when nothing is in play, with a deliberate "Switch to Rapid/Normal" action. Launch-center's
redundant round-choice dialog was removed (hint card points to Console). Lobby now gates its live
engines on which module is actually active.

**Authoring tabs.** QuestionBank reorganized into Questions | Rounds | Packs: rounds CRUD lives in
its own tab; questions keep drag-to-round AND gained a per-row "Move to round" dropdown (both call
assignQuestionRound).

**Rules UX.** Save draft / Approve moved to the TOP of each rulebook card (right of the heading)
with "Are you sure?" AlertDialogs for both rulebooks; penalty inputs are min=0 with clearer hints.

**Negative marking fixed (pre-existing bugs found by QA).** Normal penalties are now stored as
NEGATIVE ledger facts (a wrong answer used to ADD the penalty to the scoreboard); Rapid
quickWrong/quickPass are subtracted as magnitudes in results and in key-correction rescoring;
magnitudes are abs-clamped everywhere so a "-1" entry can never award points. QA-verified:
incorrectPenalty 2 → school -2; quickWrong 1 → rapid total -1.

**Join + participants.** The event-selection dropdown is gone — the access code alone resolves the
event (findEventByCode searches joinable events by code HMAC; explicit event links still win).
Schools can leave an event pre-start via POST /api/join {op:"leave"} (releases their slot, code and
device identity; blocked once any answer exists).

**News fixed.** The NewsItem model had been dropped from prisma/schema.prisma while news.ts still
used it (silent runtime breakage) — model restored (cascade on event delete, SetNull author) and
pushed to the DB.

**Footer + shell.** AppFooter replaced with a modern feature footer: charcoal band, gold hairline,
brand + tagline, Platform/Host link columns, four feature chips, bottom bar with the site-content
footerLine (finally rendered). Sticky-bottom via PageShell flex + mt-auto. ConsoleLink → "Events"
→ /events. Landing: admins continue to /events; the small link now reads "Admin sign in".

**Hydration fix.** /results?public=1&event=… read window.location in a useState initializer →
reproducible hydration error; now uses useSearchParams under a Suspense boundary.

**QA (parallel).** Browser agent: all public pages pass desktop+mobile, zero console errors
(after the hydration fix); screenshots in tmp-scripts/qa3-*.png. API agent: 54/54 end-to-end
checks on a fresh event (seat lock, CRUD, code-only join, rules, approvals, full Normal+Rapid
play incl. mode-isolation guards, negative marking, results, release, delete, cleanup) —
script kept at tmp-scripts/qa2-retry.mts. Manual: seat lock blocks fresh sessions and frees
after the 120 s window; /host + /owner redirects preserve ?event=.

**Deploy re-verification.** lint 0 · tsc clean (app code) · build exit 0 · standalone server
Ready in 74 ms serving all routes + DB-backed APIs (logs/deploy-build-refactor.log,
logs/deploy-standalone-refactor.log). Runbook unchanged (logs/DEPLOY-AUDIT.md).

Note: the host1 account password is host1234 (re-hashed during earlier hardening).

## 2026-11-28 (final pass) — Data reset, footer restyle, controlled QA round, regression suite, migration + handoff docs

**Test data wiped.** `scripts/reset-data.ts` (new, reusable): deletes every business table in FK-safe order + rehearsal dev-* accounts, keeps the 3 operator accounts and SiteSetting. All 8 test events, 63 dev-school users, 219 questions, 979 audit rows gone; ran again at the end of the round so the shipped DB is a clean skeleton.

**Footer restyle (user request).** The IMPL-3 charcoal "feature footer" (link columns + 2×2 stamp chips) replaced with a spacious minimal band: paper background, brand + new tagline left, one quiet inline link row right, hairline rule, admin-editable credit line; mobile safe-area padding; `unobtrusive` live-quiz variant kept. VLM-reviewed on desktop+mobile. Grammar fixes everywhere: "Build by Barna" → "Built by Barna", footerLine default fixed incl. proper Nepali ("System imagined & built by Barna / बर्नाद्वारा कल्पना र निर्माण").

**Controlled QA round** (protocol: upload/QUIZSCHOOL — CONTROLLED QA … PROTOCOL.md; capability assessment first — 2 vCPU/4GB budget, 1 worker, 1 browser, ≤5 simulated clients; no load tests in sandbox):
- **qa/**: CAPABILITY_ASSESSMENT, FEATURE_INVENTORY (28 models, all routes/APIs, 13 documented structural gaps), TEST_MATRIX, BUG_REGISTRY, QA_REPORT, KNOWN_LIMITATIONS.
- **tests/** (permanent regression suite, `bun test tests/`, 70 tests / 0 fail, ~35 s): engine unit tests (scoring law, halving timers, lifecycle machine, seat model, CSV protection), client unit tests (poll-rhythm 401 backoff), integration full-flow (login → seat lock → event → authoring → rules → codes/join/leave → launch → Normal scoring with exact arithmetic incl. negative magnitudes → SIBLING_ROUND_ACTIVE both ways → Rapid incl. STALE_QUESTION + deadline → results/release → delete), realtime poll-sync (propagation ≤2 cycles, projector, disconnect/reconnect, heartbeat presence). QA-* events self-clean even on failure; admin seat serialized.
- **Browser E2E** (agent-browser): 10 pages desktop + 3 mobile, zero page/console errors, sticky-footer geometry, admin golden path incl. typed sign-out.
- **Defects fixed + regression-covered**: orphaned dev-* accounts on event delete (P2, check l3); create-event navigating to ?event=undefined (P1 — apiPost envelope unwrap, browser-verified); /news empty-DB error state (P2); /results public + staff loading loops (P3s). Open items documented in BUG_REGISTRY.
- **tests/local-only/lan-load.mjs**: PREPARED-NOT-EXECUTED staged LAN load campaign (10→150 schools, realistic polling/answers/churn, auto-abort, auto-cleanup) + restart/WAL/AP-interruption drills.

**Migration + handoff documentation.** migration/ suite (7 docs, command-validated incl. a live-tested `bun:sqlite` VACUUM INTO hot backup); `.env.example`; `GLM-HANDOFF-PROMPT.md` at root (the maintained handoff: project story, architecture, behavioral contract, agent safety rules, migration changes, fresh skeleton-install flow); docs/HANDOVER-PROMPT.md now redirects there. package.json gained safe test scripts (`test`, `test:unit`, `test:api`).

**State at handoff**: lint 0 · tests 70/70 · landing/browser smoke clean · DB skeleton (owner/host1/presenter only) · door hostActive:false · git checkpointed per batch (f4a0cd1 → 8614e04 → 9b0143d → this commit).

## 2026-11-30 — UX polish round: auto-forward join, projector celebration, Barna-only footer

User-reported UX round (continues the 2026-11-29 defect round; BUG-09/10 and
the Rules-tab draft/confirm simplification were already shipped there).

**/join auto-forward (user request).** The fill board no longer has a Join
button at all: while the code is typed, the read-only preview resolves the
school + event, and once the full 8-character code is recognised (status
`issued`) the desk forwards itself after a ~900 ms beat ("Recognised —
joining automatically"). Failure paths stay manual-friendly: dead codes
(redeemed/revoked/expired) get their own "no longer active" notice, a failed
redemption (rare race) surfaces a **Try again** button (auto-forward never
loops — `autoTriedRef` remembers the attempted code; retyping a different
code re-arms it), and Enter-key submit still works for keyboard users.

**Public display — school icons + status signals.** Every school name on the
projector now wears the school icon: floating pills, the live "Now answering"
card (which also gained a gold pulse ring) and the released podium/list.
Participant status became a proper three-state signal — steady leaf-green
dot (ready), pulsing gold dot (joined, not yet confirmed), dimmed ivory dot +
dimmed pill (offline / heartbeat lost) — with a tiny legend chip under the
joined counter. Verified live in-browser: 1 gold pulsing (real browser desk
heartbeating on /lobby) vs 7 dimmed (script desks, no heartbeat).

**Final-results celebration (user request).** ReleasedBoard redesigned as a
ceremony: 96-piece deterministic confetti rain (brand palette, seeded like
the floating pills, constrained below the header, frozen by the global
prefers-reduced-motion rule), floating trophy in a breathing gold halo, and
a staggered top-3 podium — gold/silver/bronze carried by medal disc AND row
tint AND score color so the ranks read across a hall; champion gets the
crown, shimmer sweep, glow and a larger score. Ranks 4+ form a compact list
with the same school icons. Release metadata moved off the projector
(ceremony) — it lives on the results sheet. The event title band and spacing
compact for `released` so the full podium fits a 900 px-tall viewport
exactly (verified: scrollHeight 900/900). VLM-reviewed twice: 6/10 →
7.5/10 → **8.5/10 "Ship it"** (confetti density, rank separation, fit and
ceremony all confirmed; screenshots `tmp-scripts/uxrel-*.png`).

**Footer — Barna only (user request).** `AppFooter` collapsed to a single
centered pill: the Barna mark beside "System imagined & built by Barna"
(admin-editable via /api/site, fallback in code). No link row, no brand
block, no copyright — matching the dark projector footers. `unobtrusive`
(live quiz) renders the same pill tighter. Verified desktop + 390 px mobile
(sticky-bottom geometry intact, 0 footer links).

**Verification.** Full API-driven walkthrough (`tmp-scripts/uxrel-drive.mts`
phases a/b/c): created event UXREL-45BWDB → 12+12 published questions →
8-school roster + bound codes → rulebook approved → approvals → prepare →
lobby → 7 desks redeemed (8th kept issued) → browser typed the 8th code and
was auto-forwarded to `/lobby?event=…` (end-to-end proof of the new flow) →
"We are ready" → start → finish → finalize → release (rev 1, all-tied;
seeded distinct scores → rev 2 gold/silver/bronze) → celebration verified
structurally (96 confetti, 3 rank kits, icons, crown, shimmer, counter-only
floating layer during released) and visually via VLM. Cleanup: event +
leftover draft deleted, DB back to skeleton (0 competitions / 3 operator
accounts). lint 0 · zero console/page errors across visited surfaces ·
dev.log clean.

**State**: lint 0 · regression suite untouched (no engine/API changes —
client-side UX only) · DB skeleton · checkpoint to follow.

---

## 2026-12-01 — Rounds function round: BUG-11 desk round-transition, screen-lock flag off, turn signals

User-reported: after the Rapid round finished, starting the next quiz
round behaved normally on the host screen but participant desks showed
no update. Plus two requests: turn the screen-violation freeze-lock off
for split-screen host testing, and give the Normal quiz clear per-turn
UI for the active desk vs the others.

**BUG-11 (P1) — desks stuck on the Rapid tally.** Root cause: the
school's Quick snapshot keeps `finished`+`stats` FOREVER after a Rapid
run (`schoolSnapshot` reports the last run's tally indefinitely), and
the desk render chain tested `quickPoll.data?.stats` BEFORE the Normal
screens — the stale tally outranked everything, so the desk never
followed the host back into a Normal round. Fix: a strict
`normalShowing` signal (module ACTIVE, or module PAUSED with the whole
EVENT suspended — a Normal parked while Rapid ran must show the tally,
not resurrect the panel) now ranks directly under the live Quick
question. Priority: Quick question → live Normal → Rapid tally →
completed → waiting. Verified live in the browser (see below); with the
old chain the exact same sequence left the desk frozen forever.

**Screen-violation freeze-lock OFF (user request).** New
`src/lib/feature-flags.ts` exports `SCREEN_LOCK_ENABLED = false`. With
the flag down the participant focus effect attaches NO listeners (no red
freeze overlay, no focus telemetry) and the host Launch table hides
violation chips, red row pulses and focus-count badges. The server
command and all UI plumbing survive — re-arming is a one-line flip
(documented in the handoff contract item 13 + next tasks). Verified:
blur/visibilitychange/fullscreenchange dispatched on a live desk → no
overlay; `focusLostCount` stayed 0 for every desk across the whole
split-screen-hosted round.

**Turn signals (Normal quiz participant desks).** Own turn: the gold
"YOUR TURN — answer verbally" banner now carries a shimmer sweep and a
ringing (ping) megaphone; the selection card (when reachable) gained an
animated YOUR-TURN badge and the green glow ring. Others' turns: a
deliberate spectator style — sand card with a slate accent edge, a
school-code avatar breathing in slate (`qs-watch-pulse`), an eye "is
answering" chip; the visual opposite of the gold treatment. The
deadline clock breathes (`qs-urgent-pulse`) through its final 10 s. Both
keyframes are reduced-motion-safe via the global rule. VLM design
review of both states: every checklist item passed.

**Verification.** Phased API driver `tmp-scripts/rnd-drive.mts` (a, s1…s7,
cleanup) — session cookies are serialized to `rnd-state.json` between
phases (the sandbox reaps background processes, so a long-running
orchestrator is impossible; single-use codes never re-redeem). One real
browser desk joined via /join auto-forward with the third school's code,
marked ready, spectated two turns (S-001/S-002), received its own turn
via the pass chain (timeout → auto-pass — bonus coverage), answered
verbally-style with the gold banner on screen, played the full Rapid run
through the UI (4/4 questions), saw the tally card, then FOLLOWED the
host back into the next Normal round within one poll beat and rendered
the live question — the BUG-11 gate, captured in
`tmp-scripts/rnd-5-bug11-normal-back.png`. 6 screenshots total
(`tmp-scripts/rnd-*.png`). Cleanup: event deleted, DB back to skeleton.
lint 0 · tests 70/70 · zero console/page errors during the round.

**State**: lint 0 · regression 70/70 · DB skeleton · contract items
12–13 added to GLM-HANDOFF-PROMPT.md · checkpoint to follow.

---

## 2026-12-02 — Auto-advance quiz flow, mic-trigger verdict gate, per-book rulebook confirms, all-in-one mode, runtime screen-warning toggle, tab signals, bank views

User batch: the Normal quiz should drive itself after every verdict (the
host only steers), the Ask/Swap step must go, verdicts may only land after
the participant takes the mic, each rulebook needs its own Confirm, the
Normal quiz needs a rounds-wise/all-in-one play mode, the bank needs an
All-questions view (the old category filter showed only round stacks —
pasted screenshot), draft questions need dimmer cards with an on-screen
preview, completed workspace tabs need ticks and the running event a LIVE
tab, the Console tab becomes "Game Console", and the screen-violation
freeze-lock becomes a runtime toggle on the Launch tab (ON triggers the
warning, OFF unsets it — the host tests with split screens).

**Auto-advance (the host only steers).** `normal.openTurn` gained
`autoPublish` — the cockpit always sends it, so the question ASKS ITSELF to
the next school in one stroke (the separate Ask/Swap step is gone; a parked
SELECTED turn now only appears if the auto-publish failed, covered by a
small "Ask it now" fallback). After a verdict the flow runs itself: turn
CLOSED → the answer REVEALS ITSELF after a 1.6 s beat → a skippable 6 s
countdown → the next question asks itself. Ask now skips the beat; Hold
parks it; Resume auto re-arms. Pass chains stay untouched (the turn never
closes), PASS_PENDING keeps the recipient grid, and completion (all rounds
or the whole bank asked) hands over to the Rapid section exactly as before.
Auto-fired commands are silent — benign races (a second console, a state
that moved on) never toast at the host.

**Mic-trigger verdict gate.** The active school's desk shows a calm
"YOUR TURN — GET READY" card with a gold START-ANSWERING trigger; clicking
it (`normal.triggerAnswer`, participant-only, idempotent) stamps
`NormalTurn.answerTriggeredAt` and erupts the desk into the full animated
answering state (shimmer banner + equalizer bars). The host's Correct/Wrong
buttons stay LOCKED (with an explanatory chip) until that stamp lands;
Pass/Timeout/Void stay live for host steering. The gate RESETS on every
pass so each new school takes the mic again. Spectator desks and the
projector strip follow the same state ("is getting ready …" vs "is
answering"). Server note: the raw API still accepts an early verdict — the
host is the single trusted seat and the timeout sweep must never stall on a
dead desk; the gate is the UI law (buttons + chip), which is the product
requirement.

**Per-book rulebook confirms.** The Rules tab now has TWO independent
Confirm buttons — one on the Normal rulebook, one on the Rapid rulebook
(each with its own detail popup listing exactly that book's values). The
button is YELLOW while the book is a draft and flips to a GREEN tick +
"Confirmed"; clicking it then says "only the confirmed rules are in
effect". Editing a Normal value un-confirms ONLY the Normal book (per-key
detection), same for Rapid; the aggregate ruleset status becomes
`approved` only when BOTH books are confirmed (the start gate unchanged;
`transition approved` still confirms both for compatibility).

**All-in-one play mode.** The NORMAL module carries a play mode in its
config: "rounds" (classic round-by-round) or "allinone" (the whole
published bank as one straight set — no round cards, no round gates, the
bank stats in the summary bar, completion when every published question
has been asked). The selector lives at the top of the bank's Questions tab
(with icons) and is LOCKED while the Normal module is live. Engine-side:
`roundFlow` short-circuits, `openTurn` skips the round gates, `nextRound`
refuses cleanly, and the snapshot exposes `playMode` + `bankRemaining`/
`bankPublished`.

**Bank views + draft treatment.** The Questions tab (Normal) now has a
view switch: "All questions" — one flat list where EVERY card carries the
round badge it lives in (or "Pool — no round") — this is the fix for the
pasted screenshot where the category filter showed only empty round
stacks; and "Round-wise" — the bookshelf close-up, unchanged. Draft
(unpublished) question cards render dimmer (dashed gold, 70 % opacity) and
every card carries a small screen icon that opens the on-screen preview —
the desk/projector mock (category chip, points, prompt, bilingual line,
media) with the private answer never shown.

**Screen warning = runtime toggle.** `Competition.screenLockEnabled`
(defaults from the master flag, currently OFF) replaces the build-time
switch as the real gate: the Launch tab toggle (ON triggers the warning /
OFF unsets it) drives the participant focus listeners, the server-side
telemetry gate (`participant.focusEvent` is ignored while OFF), the host
table's violation chips and red row pulses. The old
`SCREEN_LOCK_ENABLED` constant remains only as the default for new events.

**Tab signals + Game Console.** The workspace tab bar now reads a light
/launch poll: completed tabs (Setup when the hard gates pass, Schools,
Rules, Bank) wear a green tick and a slight fade; the Launch tab flips
into a pulsing LIVE tab while the event runs and shows a tick when
finished; Results ticks on release; the Console tab is renamed
"Game Console" (गेम कन्सोल, Gamepad2) and pulses while a round is in play.
Console copy across the launch center updated to match.

**Verification.** New phased driver `tmp-scripts/tq-drive.mts` (a, s1–s4,
rescue, cleanup): per-book confirm independence asserted over the API
(normal confirmed → aggregate still draft; both → approved; editing one
value un-confirms only that book), screen-lock toggle on/off round-trip,
play-mode switch both ways, openTurn autoPublish landing in ANSWERING with
`answerTriggeredAt` null, host-trigger rejection (403), desk trigger →
stamp, verdict → closed → reveal. Browser E2E (agent-browser, two roles —
note: a host sign-in in the SAME browser profile replaces the desk
session cookie by design; schools run their own devices): join auto-
forward → ready → workspace tab bar (Setup complete / Live / ticks /
Game Console pulsing) → live round with the mic gate (Correct/Wrong
disabled + "hasn't taken the mic yet" chip while the desk showed
GET-READY; desk clicked Start answering → animated state) → a timeout
sweep closed the turn and the console AUTO-ADVANCED with zero clicks
(2/12 → 3/12 asked, next school armed, mic gate re-locked) → Rules tab
showing both books green "Confirmed" + the click message → bank All-
questions view with pool badges, dimmer drafts and the on-screen preview
dialog → Round-wise bookshelf → Launch screen-warning toggle ON/OFF. The
all-in-one mode then played end-to-end on a fresh event (openTurn with no
rounds → ANSWERING → verdict → reveal → next turn) and both test events
were deleted — DB back to skeleton (3 accounts). lint 0 · regression
70/70 (integration 121/121 checks, realtime 39/39) · zero 500s in dev.log.

**State**: lint 0 · tests 70/70 · DB skeleton · handoff contract updated
(auto-advance, mic gate, per-book confirms, play mode, runtime screen
warning, Game Console naming) · checkpoint to follow.

---

## 2026-11-29 (late) — End-of-event flow audit + the ending screens (owner request)

**Ask.** "Inspect the game logic end to end — start → round choice → Normal →
Rapid → results → finish — verify the dataflow/state/sync, fix bugs, then
eval + PR + docs."

**Audit result (engine side VERIFIED sound).** Round chooser (ConsoleChooser
+ `launch.startRound`, mode isolation with sibling parking), Normal turn
machine (rotation → random unused question → auto-publish → mic-gated
verdicts → auto reveal → auto next turn), pass chains (half points /
halving timer, timeout auto-advance, host-steered recipients),
round-by-round flow with roundsComplete → "Proceed to Rapid Quiz", Rapid
per-school permutations with the one shared timer, results ledger (shared
ranks for ties, deliberate release, corrections) — all match the intended
game law and are covered by the suite. The BREAKS were all in the
end-of-event UX:

1. **Participant desk never saw the ending** — after Finish, `/lobby`
   resurfaced the pre-start lobby or froze on the stale Rapid tally; the
   released standings never reached participants' screens. FIXED: ended
   lifecycle (finished/finalized/released/archived) now takes over the desk
   — `EventEndedCard` (thank-you) until release, then `FinalStandingsCard`
   (ranked rows, own row highlighted + "Your school finished #N",
   congratulations + thank-you) driven by the public results payload.
2. **Ranks 2–4 were indistinct outside the staff table** — the public
   results list styled only rank 1. FIXED: shared `RankMedal` component
   (gold trophy / silver / bronze / green laurel for 1–4, plain disc beyond;
   pop-in + per-metal halo, reduced-motion-safe via the global rule) now
   used by the staff results table, the public results page, the results
   panel and the participant standings.
3. **Projector winners podium never loaded** — `ReleasedBoard` polled the
   session-required results branch anonymously → 401 → empty podium
   forever. FIXED: reads `/results?public=1` (public snapshot, like the
   ThankYouBoard) with a `.catch` guard.
4. **"Check back shortly" after Finish** — the public display showed the
   intermission board for finished/finalized events. FIXED: finished,
   finalized and archived all render `ThankYouBoard` ("This event has
   ended"), which now also congratulates the top-3 by name (from the
   released snapshot) and closes with the advertiser beat.
5. **Advertiser logo + message were stored but never rendered** — `adLine`
   sat in site content with "kept in storage" as its own label. FIXED:
   `adLogoUrl` added to `SiteContent` (validated: app-relative path or
   http(s) URL ≤ 500 chars — `validateAdLogoUrl`, unit-tested), an admin
   Site-content editor field, and an `AdStrip` on the ThankYouBoard and the
   winners ceremony (respecting `adEnabled`; disabled/empty → nothing).
6. Display podium extended to the top 4 (`RANK_KIT[4]` green metal).

**Verification.** fast signal 40/40 (unit+engine, 6 new validator tests) ·
`tsc --noEmit` clean · lint 0 · production standalone built and run on an
isolated stack (127.0.0.1:3101, fresh synthetic DB + 3 seeded accounts; the
owner's :3000 server untouched) → full suite **86 pass / 0 fail** (134
checks incl. integration 121-style + realtime 39/39) · API smoke on the
eval server: PUT /api/site logo validation (bad scheme → 400 VALIDATION,
path → 200 persisted, clear → 200), anonymous `/results?public=1` and all
four desk pages 200.

**State**: ready for review · commit follows · eval DB in /tmp/qs-eval-1202
(scratch, disposable).
