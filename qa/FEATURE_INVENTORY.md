# QuizSchool — Feature Inventory

Compiled 2026-11-28 by read-only agent QA-INV against the working tree
(commit `9b0143d` + QA fixes). Source of truth: `prisma/schema.prisma`,
`src/lib/server/*.ts`, `src/app/**`.

## 1. Pages & routes

| Route | File | Purpose | Role required |
|---|---|---|---|
| `/` | `src/app/page.tsx` | Public landing: brand, hero (from `/api/site`), join CTA; `/api/auth/door` drives conditional CTAs | Public |
| `/login` | `src/app/login/page.tsx` | Admin + presenter sign-in; `?via=TOKEN` direct links; legacy `?u=&p=` auto-submit. Routes: OWNER/STAFF→`/events`, PRESENTER→`/display`, else→`/lobby` | Public |
| `/events` | `src/app/events/page.tsx` | **Admin home.** Event list (5 stage groups), create/rename/delete, demo button top-left; `?event=CODE` mounts `EventWorkspace` (Setup · Launch · Schools · Rules · Bank · Console · Results tabs) | Admin |
| `/host`, `/owner` | retired | Permanent redirects to `/events` (preserve `?event=`) | — |
| `/admin` | `src/app/admin/page.tsx` | Overview · Health · Audit · Stats · Content (site-content editor, account links) | Admin |
| `/join` | `src/app/join/page.tsx` | Access-code redemption with live code preview; `?code=` prefill | Public |
| `/lobby` | `src/app/lobby/page.tsx` | School desk: readiness, heartbeat, focus-lock overlay, live Normal question + Rapid MCQ play, leave flow | SCHOOL session |
| `/display` | `src/app/display/page.tsx` | Public projector (16:9 fullscreen): welcome board, question, timer, active school, Rapid aggregate, released-results fallback | Public |
| `/access-codes` | `src/app/access-codes/page.tsx` | Big-screen code billboard (color-coded, live redemption status) | Host/Owner/Presenter (API-gated) |
| `/results` | `src/app/results/page.tsx` | Staff operational results (CSV/print) + released public results via `?public=1&event=CODE` | Public (released) / staff |
| `/news` | `src/app/news/page.tsx` | Public announcements, category filter + search | Public |
| `/design` | `src/app/design/page.tsx` | Static design-system preview (sample data) | Public |
| `/demo` (+`/demo/classic`) | demo pages | Video walkthrough + client-side simulation | Public |

## 2. API endpoints (summary)

- **Auth**: `POST/GET /api/auth/login` (seat lock 409 ADMIN_SEAT_TAKEN), `POST /api/auth/logout` (409 EVENT_RUNNING while live), `GET /api/auth/door`
- **Admin**: `GET /api/admin/audit`, `GET /api/admin/health`
- **Competitions**: `GET/POST /api/competitions`, `PATCH` (rename), `DELETE` (admin, non-live; removes media folder + rehearsal accounts), `GET /api/competitions/[id]` (role-filtered snapshot; anonymous → projector view)
- **Per-event** (`/api/competitions/[id]/…`): `launch` (prepare/openLobby/closeLobby/start/suspend/recover/end/finalize/abort/archive…), `normal` (17 commands: openTurn…verdict…reveal, timers, passing), `quick` (prepare/start/finish/abort/restart + school `quick.submit`), `commands` (setReady, heartbeat+ack, focusEvent, setLifecycle, setApprovals, module.reorder), `codes` (generate/extend), `devices` (rename/approve/revoke), `schools` (importSchools, generateSchoolCodes, eligible, edit, delete), `authoring` (16 ops: round/question/category CRUD, assignQuestionRound, publishAll…), `ruleset` (writeValues/applyPack/transition), `pack` (export confidential / preview / commit), `results` (staff / `?csv=1` / released / `release` / `correctKey`), `stats`, `media` (upload/list), `news` (CRUD)
- **Other**: `POST/GET /api/join` (redeem/leave/preview; throttled), `GET/PUT /api/site`, `GET /api/public/results`, `GET/POST/PATCH/DELETE /api/users` (admin), `GET /api/media/[id]` (scoped, Range support), `GET /api` (vestigial stub — see gaps)

## 3. Database models (28)

`User, AuthSession, Competition, NewsItem, Membership, School, SchoolLobbyState, DeviceLease, ModuleRun, Question, AuditLog, Ruleset, Category, MediaAsset, QuestionMedia, RoundConfig, RoundCategory, NormalTurn, NormalAttempt, ScoreFact, CommandReceipt, DeviceAck, AccessCode, DeviceRegistry, QuickRun, QuickAssignment, QuickResponse, ResultRelease, SiteSetting` — purposes and relations documented in `prisma/schema.prisma` comments (QA-INV full table retained in git history of this audit).

## 4. Roles & auth

- Platform roles `OWNER|STAFF|SCHOOL|PRESENTER`; event roles `HOST|JUDGE|SCHOOL|PRESENTER|OWNER` on Membership
- **Single-admin seat**: `isPlatformAdmin()` = STAFF or (OWNER && canProvision) — one admin controls every event
- Opaque cookie sessions (sha256 tokenHash, 12 h sliding); **seat lock**: one heartbeat-fresh admin session (< 120 s), second login → 409
- Device leases (one ACTIVE per school slot, session-bound), device registry (waiting/approved/revoked, focus telemetry), throttles (login 5/5 min, join 10/min), `sameOrigin()` CSRF, direct-login links (`loginToken`), `dev-*` synthetic accounts for code redemption (password login rejected)

## 5. Competition lifecycle

`draft → prepared → lobby → running ⇄ paused/recovery → finished → finalized → released → archived`, `aborted` from most states. Start gates: 4 approvals, ruleset approved|locked, ≥ 10 published NORMAL + ≥ 10 published QUICK questions, all eligible schools ready. Events page groups the 11 states into 5 UI stages.

## 6. Normal round engine (`src/lib/server/normal-engine.ts`)

Turn machine `TURN_PREP → SELECTION_OPEN → SELECTED → PUBLISHED → ANSWERING → ADJUDICATION → PASS_PENDING → CLOSED → REVEALED` (one open turn per module). Round-scoped question draw (round → category → pool fallback), no auto-advance between rounds (`normal.nextRound`), timers (publish/after_media/host_manual; pause/resume/reset/adjust), verdicts `correct/incorrect/timeout/pass/void` — penalties stored as **negative ledger facts** (magnitude-clamped), passing with `fixed_half | progressive_halving | zero` awards + halving seconds chain (30→15→10), timeout sweep rides on staff polls (module-active only).

## 7. Quick (Rapid) engine (`src/lib/server/quick-engine.ts`)

Rulebook-driven prepare (clamped config, bank validation, immutable questionSet + ruleVersion snapshot), per-school Fisher–Yates permutations, one shared wall-clock deadline (strict cutoff), idempotent submits (requestId + unique run×school×question + `STALE_QUESTION` guard), serialized in-process writes, host aggregate view (no keys), restart/abort, scoring at results time (`quickCorrect`/−`quickWrong`/−`quickPass`, magnitudes clamped).

## 8. Round-mode isolation

`launch.startRound` parks the sibling module first: live sibling work → 409 `SIBLING_ROUND_ACTIVE`; finished sticky siblings auto-parked. `normalSnapshot` only surfaces an open turn while NORMAL is engaged; revealed-question fallback only while NORMAL is ACTIVE. One Console tab renders only the active module's cockpit.

## 9. Rules & rulebooks

10 simple gate fields (6 Normal: directSeconds, minimumTimerSeconds, passSeconds, normalCorrect, incorrectPenalty, passAwardModel; 4 Rapid: quickTotalSec, quickQuestions, quickCorrect, quickWrong) + advanced fields with `STANDARD_POLICY` defaults. Confirm (approve) is admin-only, requires all 10 decided. 2026-11-29 UX change: the rule-pack presets card and Validate/Lock buttons were removed from the UI (API ops retained); the tab is now a two-button Draft/Confirm flow, and new events seed the STANDARD_POLICY as the visible draft. Time law: first participant full timer, then halving floored at minimum. Codes redeem from DRAFT lifecycle onward (2026-11-29 BUG-09 fix); finished/archived events refuse.

## 10. Question bank & packs

Question CRUD + revision bump, retire, delete (blocked while in unfinished turn), publish toggle with validation, `publishAllQuestions`, `assignQuestionRound` (drag + dropdown), rounds CRUD/duplicate/reorder (7 defaults per event, per-round questionCount target), bilingual categories, ordered media attachments. Pack format v1 (`docs/QUESTION_PACK_FORMAT.md`): confidential export, two-phase import (preview classification → commit as drafts).

## 11. Access codes & join

8-char unambiguous alphabet, HMAC-stored + plain copy for billboard, bound (per imported school) + pool codes, generation blocked after `schoolsRegistered` approval (`REGISTRATION_CLOSED`), code-only event resolution (no event picker), atomic single-use redemption, walk-in school creation, leave flow (pre-start only, blocked once answers exist), preview (`previewCode`), registry ops (rename/approve/revoke/extend).

## 12. Results & releases

Ledger-summed Normal totals + latest finished Rapid run scored against stored key; shared ranks for ties; per-school×category matrix; versioned immutable releases (revision bumps); public sees released snapshot only; `correctQuestionKey` rescoring via reversal+replacement ledger pairs; CSV with formula-injection protection (BOM + CRLF).

## 13–16. News / site content / media / i18n / audit / admin / realtime model

- **News**: event-scoped, categories, draft/published, pinned, search. **Site content**: 6 admin-editable bilingual keys (hero, welcome, ad, footer, join).
- **Media**: 100 MB cap, magic-byte sniffing, SVG/HTML/executable rejection, random storage keys under `storage/media/<compId>/`, member-scoped serving with Range support.
- **i18n**: EN + Nepali (Devanagari), hydration-safe language provider, bilingual data fields throughout.
- **Audit**: append-only, code-masked, browseable with filters/facets. **Health**: process/system/db/devices/error-rates → ok/degraded/down. **Accounts**: admin CRUD + login-token rotation + live-event guards. **Stats**: per-school accuracy, hardest questions, activity-by-hour.
- **Real-time**: HTTP polling only; version-aware `usePolling` with +20 % jitter and hidden-tab slowdown; heartbeat 5 s with acked revisions; freshness windows: device 15 s, admin seat 120 s.

## 17. Implementation status

**Implemented and verified (this QA round)**: single-admin seat + lock, event CRUD + delete-with-cleanup, roster + codes + code-only join + duplicate rejection + leave, authoring (questions/rounds/categories/assignment/publish-all), rulebook write/approve, launch pipeline (prepare→lobby→start), Normal scoring incl. negative-marking magnitudes + half-point passes + timeout auto-pass, mode isolation guard both directions, Rapid prepare/start/submit (dup + deadline rejection), results exact math + release + public view, event delete, poll synchronization (participant/projector), reconnect recovery, heartbeat presence.

**Implemented, spot-verified only**: media upload/Range serving (no fixture exercised this round), question-pack import/commit (format documented; no live import in this round's tests), key correction (`correctKey`), news CRUD, accounts management, stats, audit browsing UI, display auto-attach fallbacks, demo pages.

**Structural gaps (documented, not defects for the current SRS)**:
1. Participant question-selection states (`SELECTION_OPEN`, `participantSelect`, selectionMode/turnOrder/selectionTimeout rules) are stored/plumbed but unreachable — `openTurn` always creates `SELECTED` directly.
2. `src/components/venue-setup.tsx` is dead code (never imported).
3. `issueCode()` exported but unused; `CODE_TTL_MINUTES` default never applies (live paths use 24 h).
4. `GET /api` hello-world stub.
5. Quick `shuffleOptions` hardcoded false; `QuickAssignment.optionOrders` read but never written.
6. Legacy `GET /api/competitions/[id]/questions` superseded by `/authoring`.
7. `Ruleset` status `validated` vestigial (writeValues always resets to draft).
8. `rulesDemo` always false; REHEARSAL mode retired (forced OFFICIAL).
9. `quickGraceMs` persisted but cutoff always strict; `quickPass` applies at scoring only.
10. `accessValid()`/`eventAccessEnd()` never called — expiry informational (extend/revoke enforce).
11. 11 round types stored; no type-specific engine logic beyond question format.
12. Schema-documented gamble config, `Question.ruleOverrides`, assignment state `disconnected` — unimplemented.
13. `seed.ts` says host1 password `host123`; the live DB was re-hashed to `host1234` in an earlier hardening pass (seed not updated).

No `TODO`/`FIXME` markers exist in `src/`.
