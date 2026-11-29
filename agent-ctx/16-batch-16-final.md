# Task 16 — Batch 16 final: rulebooks front-and-center, bookshelf, round cards, host lifecycle & recovery

Split across two AI sessions (the previous session built the bulk — engines,
rules tab, bookshelf, shell sign-out, door API, login-token backend; this
session completed the Phase-4 frontend leftovers, fixed the leftover
compile errors, closed the Q5 round-card gap, ran the full evaluation and
wrote the docs).

The user answered 8 clarifying questions (Q1–Q8) and added one feature
request (host resilience). Everything below implements those decisions.

## The Q1–Q8 decisions (behaviour contract)

- **Q1 — active-host session registry**: `GET /api/auth/door` (public,
  no-store) reports `hostActive` (any live OWNER/STAFF session) + `me` (the
  caller's own role). While a host session is live the public landing HIDES
  the "Staff sign-in" link; a second staff member still reaches `/login` by
  typing the URL. `/host` for an unauthenticated visitor shows the friendly
  TerritoryScreen (never a bare error), which self-probes the door endpoint
  for connectivity (the auth-gated competitions poll would always read
  "offline") and shows "A host session is live" while one is.
- **Q2 — direct-login links**: `/login?via=TOKEN` (per-user secret, owner
  rotates it) and the legacy-style `/login?u=NAME&p=PASSWORD` both
  auto-submit on load, route by role, and CLEAN THE URL immediately
  (`window.history.replaceState`) — even on failure the secret never stays
  in the address bar. The login page shows a "Signing you in with the
  link…" state. Backend: `User.loginToken` (SHA-unique), `POST /api/auth/
  login {via}`; PATCH `/api/users {rotateLoginToken}` issues a new token
  (old link dies). Owner panel → edit-account dialog has a **Sign-in links**
  section: copyable via-link + rotate button, and after a password reset a
  copyable credentials link + the plaintext `user / password` (shown once).
- **Q3 — back to events**: the event header carries "Back to events"
  (clears the localStorage event pin, pushes `/host`).
- **Q4 — finish summary**: `endCompetition` returns
  `summary {runtimeMs, normalQuestions, rapidQuestions, schools}`. The
  Finish button (running + paused) opens a real dialog (no more
  `window.confirm`): consequences + live elapsed chip → after confirming,
  the SAME dialog flips into the runtime summary (duration, schools,
  normal/rapid breakdown) with a "View results" link.
- **Q5 — round semantics (the operator's own concept)**: rounds need NOT
  play strictly in order — any READY round may be started; a STARTED round
  must be finished (`ROUND_ACTIVE` guards `normal.startRound`/`nextRound`);
  a played round never returns (`ROUND_COMPLETE`); other rounds LOCK while
  one is in play; NO auto-advance (when a round completes the pointer
  clears and the host explicitly starts the next round from the cards).
  Unplayed rounds are NEVER closed by jumping past them (this session
  removed the old "rounds before the pointer render done" marking — it
  contradicted "any unfinished round may be picked").
- **Q6 — publish-all per module tab**: each Question Bank tab (Normal /
  Rapid) has its own "Publish all"; per-question eye icon toggles
  published/draft instantly.
- **Q7 — sign-out safety**: typed confirmation phrase **"i take the
  risk"**; while ANY event the user manages is running/paused the button is
  disabled outright AND the server refuses (`EVENT_RUNNING` 409). Host
  dashboard locks on "selected event OR any listed event running"; owner
  panel locks on any running event (owner manages all); results page locks
  on its event. All three use the shared `SignOutButton` (this session
  replaced the last two plain logout buttons that bypassed it).
- **Q8 — Rapid rulebook approval**: the ruleset's required-fields gate now
  includes the four quick fields (`quickTotalSec, quickQuestions,
  quickCorrect, quickWrong`) — BOTH rulebooks must be decided before the
  ruleset can be approved/locked. The Rules tab shows both side by side.
- **Host resilience**: the last opened event + tab persist in localStorage
  (`qs.host.event` / `qs.host.tab`); reopening the host URL restores the
  exact console view (one-time "Session restored" notice). All engine state
  (turns, timers, scores, rounds) is server-side; participants and public
  pages are unaffected by a host-tab crash.

## Delivered (files)

### Previous session (already committed at handover time)
- `src/app/host/page.tsx` — tabs Setup · Launch · Schools · **Rules** ·
  Question bank · Cockpit · Rapid · Results (Cockpit gated on eventStarted,
  Rapid on quick-module relevance); Back-to-events link; session-restore;
  TerritoryScreen call-site.
- `src/components/rules-editor.tsx` — `RulesEditor` (6 normal fields) +
  `QuickRulesEditor` (4 quick fields, own start-gate copy) side by side in
  the Rules tab.
- `src/components/authoring-ui.tsx` — the BOOKSHEF: rounds as stacks on the
  NORMAL tab only (accordion — one open shrinks the others), HTML5
  drag-and-drop between stacks + pool, per-round play-count / description /
  enable / reorder / duplicate / delete, eye-icon publish toggle,
  publish-all per module tab, NO points field (points live in the Rules
  tab). Rapid tab is a plain list with the same publish controls.
- `src/components/quick-cockpit.tsx` — preparation summary read-only; start
  gated on a prepared run; the 4-settings form moved OUT to the Rules tab.
- `src/lib/server/normal-engine.ts` — rules-only scoring
  (`basePoints` = rulebook `normalCorrect`), Batch-16 round pointer
  semantics (`normal.startRound`).
- `src/lib/server/quick-engine.ts` — REAL presence via DeviceLease
  (replaces the hardcoded `online:true`).
- `src/lib/server/ruleset.ts` — quick fields in `RULE_FIELD_KEYS` (Q8).
- `src/app/api/auth/door|login|logout/route.ts` — door endpoint, via-token
  login, server-side EVENT_RUNNING logout lock.
- `src/app/api/users/route.ts` — loginToken select + rotateLoginToken.
- `src/components/shell.tsx` — `SignOutButton` (phrase + lock + toast on
  server refusal).
- `prisma/schema.prisma` — `User.loginToken`.

### This session (completions + fixes)
- **Deleted `src/app/api/debug-db/route.ts`** (leftover diagnostic route).
- `src/components/launch-center.tsx` — removed RulesCard + the module-status
  card from the Launch sidebar (rules live in the Rules tab; module pills
  in Host actions carry the signal); replaced both `window.confirm` finish
  flows with the finish dialog + runtime-summary flip (Q4);
  `formatDuration` helper.
- `src/app/login/page.tsx` — direct-login links (`?via=` and `?u=&p=`):
  auto-submit once, URL cleaned immediately, role routing, link-busy state;
  Suspense wrapper for useSearchParams.
- `src/app/page.tsx` — landing CTAs driven by `/api/auth/door`: signed-in
  user → role-specific "Continue →" card (owner/host/presenter/lobby), no
  join CTA; anonymous + hostActive → staff sign-in hidden (Q1).
- `src/app/owner/page.tsx` — Sign-in links section in the edit-account
  dialog (via-link + rotate + credentials link after password reset,
  `loginToken` in UsersResponse); plain logout replaced by the shared
  `SignOutButton` (locked while any event runs).
- `src/app/results/page.tsx` — plain logout replaced by `SignOutButton`
  (locked while its event runs).
- `src/app/host/page.tsx` — fixed the leftover compile errors: defined
  `TerritoryScreen` (door-probe connectivity + hostActive badge + friendly
  copy), deleted the dead `BankPanel` (referenced a non-existent
  RoundBuilder), replaced the plain header logout with `SignOutButton`,
  `eventRunning` now covers "any listed event running" (matches the server
  lock).
- `src/lib/server/normal-engine.ts` — `desc` added to the serialized round
  views (drives the cards); REMOVED the before-pointer complete-marking
  (Q5: unplayed rounds stay ready); comment updated to the no-auto-advance
  contract.
- `src/components/normal-cockpit.tsx` — **ROUND CARDS** (the Q5 UI the
  previous session never built): one card per round — number, title, the
  bookshelf description, asked/target, "from pool" note, and the state chip
  (complete / in play (pulsing gold) / locked (while a sibling is in play)
  / ready / off); "Start this round now" on ready rounds (host only);
  removed the obsolete blind "Next round" skip button; the big steering
  button now only appears while a round is in play — otherwise a gold
  prompt steers the host to the cards; spectator copy updated.
- `tmp-scripts/batch15-verify.mts` — updated to the Batch 16 contract
  (quick rulebook values required; explicit `normal.startRound` after
  module activation; out-of-order start checks; ROUND_ACTIVE sibling lock;
  ROUND_COMPLETE restart refusal; no-auto-advance pointer checks) —
  **43/43 PASS**.

## Verification (this session)

- `bun run lint` — clean (fixed 5 errors: TerritoryScreen, LogOut, Layers,
  RoundBuilder undefined; unused directive).
- Full-lifecycle API drive on a fresh event (created, pack-imported,
  schools+codes, ruleset write→validated→approved, force approvals,
  prepare→lobby→join by code→ready→heartbeat→start→normal round→openTurn→
  publish→correct verdict→score 10 from the rulebook→endCompetition with
  summary) — then the event deleted from the DB.
- `bun tmp-scripts/batch15-verify.mts` — **43 passed, 0 failed** (after the
  engine marking fix + script contract update).
- Browser (agent-browser) walkthrough: landing CTAs in both door states;
  `?u=&p=` and `?via=` auto-login + clean URL; owner accounts tab
  (sign-in links, rotate, credentials link after reset); host tabs; Rules
  tab (both rulebooks); bookshelf (stacks, accordion, eye, publish-all,
  pool); Launch sidebar cleanup; finish dialog → runtime summary (on
  BATCH15-ROUN-4); sign-out phrase gating + disabled-while-running;
  TerritoryScreen (Online pill + host-active badge); round cards + "Start
  this round now" (on BATCH15-ROUN-5, card flips to IN PLAY, steering
  button appears); sticky footer at 390×844 and 1280×800; no horizontal
  overflow; zero page errors; zero console errors; dev.log clean.
- Prisma client regenerated (`bun run db:push`) after discovering the
  running server had a stale client for `loginToken` (symptom: /api/users
  500 PrismaClientValidationError; fixed by regenerating + restarting the
  dev server).

## Deliberate state left for the user

- `host1` password is now **`host1234`** (the seeded `host123` is 7 chars,
  below the 8-char policy; it was reset during link testing). Owner stays
  `owner` / `Barna2026`.
- `BATCH15-ROUN-4` was finished through the real UI (runtime-summary
  demo). **`BATCH15-ROUN-5` is left RUNNING on purpose** so the live
  cockpit/round cards can be explored; finish it via Launch → Finish to
  unlock owner sign-out (Q7 lock).
- All 57 stale test sessions were revoked — the landing page starts clean
  (`hostActive:false`, "Staff sign-in" visible).
- `EVAL-16-1` and the verify-run events (ROUN-7…11) were deleted; the
  original 9 events remain.
- Empty debug tmp-scripts (crop*, peek*, …) removed; the real verify
  scripts kept and `batch15-verify.mts` updated to the Batch 16 contract.
