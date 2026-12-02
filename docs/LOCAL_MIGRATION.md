# QuizSchool — Local Migration Guide

**Current environment (GLM sandbox):** Next.js 16 App Router, TypeScript,
Tailwind CSS 4, shadcn/ui, Prisma 6 + SQLite (`db/custom.db`), same-origin
route handlers, version-aware polling. Bun is the sandbox package manager;
the local target may use npm/pnpm/bun interchangeably (lockfile: `bun.lock`).

**Final local target (owner's direction):** modular monolith — Node.js LTS +
Express + Socket.IO, SQLite in WAL mode (Prisma retained), the existing
React/TypeScript UI (Next.js UI where practical), bundled local
media/fonts/branding, one wired host + dedicated router, browser school
clients, HDMI extended-display projector. ~50 devices initially; the
400-client benchmark is separate from venue hardware.

This document records the **actual** implementation so a local agent can
migrate it. Nothing here is hypothetical.

## 1. Code map (what lives where)

| Component | Path | Notes |
|---|---|---|
| Prisma schema | `prisma/schema.prisma` | 19 models; SQLite. Push with `bun run db:push`. |
| DB client | `src/lib/db.ts` | singleton PrismaClient, no query logging |
| Shared types | `src/lib/types.ts` | role/lifecycle/command contracts shared client+server |
| Auth crypto | `src/lib/auth-crypto.ts` | scrypt hashing, opaque session tokens, pairing secrets |
| Server auth | `src/lib/server/auth.ts` | sessions, cookies, origin/CSRF, login throttle (5 fails / 5 min), audit helper |
| Competition domain | `src/lib/server/competition.ts` | lifecycle guard, pairing, leases (session-bound), ready/heartbeat |
| Ruleset domain | `src/lib/server/ruleset.ts` | verbatim team notes, pending values, approve/lock gate, demo policy, pass-award math |
| Authoring domain | `src/lib/server/authoring.ts` | rounds/questions/categories CRUD + validation |
| Media storage | `src/lib/server/media.ts` | magic-byte validation, app storage dir (`storage/media`), Range reads |
| Question packs | `src/lib/server/question-pack.ts` | canonical JSON export/preview/commit |
| Normal engine | `src/lib/server/normal-engine.ts` | turn state machine, verdicts, auto-pass, reveal gate, scoreboard |
| Receipts | `src/lib/server/receipts.ts` | requestId idempotency (store-before-ack) |
| Client api helper | `src/lib/client/api.ts` | envelope POSTs, structured errors |
| Client hooks | `src/lib/client/hooks.tsx` | language context, polling (jitter/backoff), heartbeat+ack, session |
| Shared UI | `src/components/shell.tsx`, `states.tsx` | header/footer (exact Barna copy), state components |
| Host UI | `src/app/host/page.tsx` + `src/components/{launch-center,rules-editor,authoring-ui,normal-cockpit}.tsx` | Launch/Setup/Lobby/Rules/Bank/Rounds/Cockpit tabs |
| Participant UI | `src/app/lobby/page.tsx` | pairing, ready, live selection/question screens |
| Projector UI | `src/app/display/page.tsx` | 16:9 stage: lobby/live/reveal/intermission |
| Login | `src/app/page.tsx` | role routing, EN/नेपाली, demo link |
| Owner UI | `src/app/owner/page.tsx` | events, accounts, synthetic generator |
| Quick engine | `src/lib/server/quick-engine.ts` | set lock, per-school Fisher–Yates permutations, shared deadline, strict cutoff, idempotent submits |
| Access codes | `src/lib/server/access-codes.ts` | 6-digit HMAC-stored codes, atomic single-use redemption, expiry/extension |
| Event users | `src/lib/server/event-users.ts` | code-created device identities reusing User/AuthSession/Membership |
| Results service | `src/lib/server/results.ts` | deterministic totals, shared ranks, release revisions, wrong-key rescore, CSV guard |
| Quick UI | `src/components/quick-cockpit.tsx` | host Quick cockpit (config, totals, searchable status) |
| Results UI | `src/components/results-panel.tsx` | release/correct/CSV panel |
| Codes UI | in `src/components/launch-center.tsx` | issueAll/show-once, extend, live device registry |
| Join page | `src/app/join/page.tsx` | code + school name redemption |
| Results | `src/app/results/page.tsx` | released standings + print |
| Design demo | `src/app/design/page.tsx` | watermarked static preview |

## 2. HTTP route contracts

All mutating endpoints take a JSON body `{ requestId, expectedRevision?, payload|op }`
and return `{ ok, requestId, replayed?, newVersion?, data }` or
`{ error: { code, message } }`. `requestId` is idempotent (receipt stored
before acknowledgement); `expectedRevision` (where applicable) rejects stale
commands with `REVISION_CONFLICT` (409).

| Method & path | Auth | Purpose |
|---|---|---|
| `POST /api/auth/login` | — | login (also accepts envelope `{payload:{username,password}}`) |
| `GET /api/auth/login` | session | current session info |
| `POST /api/auth/logout` | session | revoke session |
| `GET /api/competitions` | member | list (owner: all; others: memberships) |
| `POST /api/competitions` | host/owner | create event + default modules |
| `GET /api/competitions/:id` | member | role-filtered snapshot (no secrets) |
| `POST /api/competitions/:id/commands` | role-checked | pairing/ready/lifecycle/module order/heartbeat(+ackedRevision) |
| `POST/PATCH /api/competitions/:id/schools` | host/owner | register school / eligibility |
| `GET /api/competitions/:id/questions?module=` | host/judge | bank with private answers |
| `GET/POST /api/competitions/:id/authoring` | host/owner | rounds/questions/categories CRUD |
| `POST /api/competitions/:id/media` | staff | multipart upload (validated) |
| `GET /api/competitions/:id/media` | staff | list assets |
| `GET /api/media/:id` | member of owning event | scoped serve + Range (206) |
| `GET/POST /api/competitions/:id/ruleset` | staff (approve: owner) | read/edit/transition rules |
| `GET /api/competitions/:id/normal` | member | engine snapshot (private answer staff-only) |
| `POST /api/competitions/:id/normal` | host (participantSelect: school; judge recommend) | engine commands |
| `GET /api/competitions/:id/launch` | host/owner | Launch Center state (health, acks, QR URL) |
| `POST /api/competitions/:id/launch` | host/owner | openLobby/closeLobby/startCompetition/startNormal/suspend/recover/end |
| `GET /api/competitions/:id/pack` | host/owner | export canonical pack (confidential) |
| `POST /api/join` | public (throttled) | access-code redemption → event-scoped session cookie |
| `GET /api/join` | public | joinable events for the join screen |
| `GET/POST /api/competitions/:id/codes` | host/owner | issue/issueAll/extend (codes shown once) |
| `GET/POST /api/competitions/:id/devices` | staff / host | live device registry + rename/approve/revoke |
| `GET/POST /api/competitions/:id/quick` | member (school: own question; staff/presenter: aggregate) | Quick snapshot + commands (`quick.prepare/start/submit/finish/abort`) |
| `GET/POST /api/competitions/:id/results` | staff full / public released-only | results, `?csv=1`, release + wrong-key correction |
| `POST /api/competitions/:id/pack` | host/owner | preview / commit import |
| `GET/POST /api/users` | owner | list accounts / provision (batch rehearsal generator) |

### Engine commands (`/api/competitions/:id/normal`)

`normal.openTurn{ownerSchoolId,roundId}` ·
`normal.participantSelect{tileNumber|categoryId|questionId}` (school, active selector only) ·
`normal.hostAssignQuestion{questionId}` · `normal.publish` · `normal.startTimer` ·
`normal.verdict{verdict: correct|incorrect|timeout|void|pass, note?, judgeRecommendation?}` ·
`normal.choosePassRecipient{schoolId}` · `normal.reveal` · `normal.adjustTimer{deltaSeconds}` (rules-gated).

### Turn state machine

`TURN_PREP → SELECTION_OPEN → SELECTED → PUBLISHED/ANSWERING → ADJUDICATION →
(PASS_PENDING → ANSWERING…) → CLOSED → REVEALED`. Void exits with reason.
The server owns deadlines (`answerDeadline`), verdicts, pass chains, and the
append-only `ScoreFact` ledger. Rotation is preserved: passes never consume
the next regular turn.

## 3. Database

- SQLite at `DATABASE_URL` (`db/custom.db`). Schema changes are applied with
  `prisma db push` (non-destructive; no reset on launch).
- **Backup/restore:** copy `db/custom.db` after a clean shutdown, or run
  `sqlite3 db/custom.db ".backup backup.db"`. For WAL safety locally, either
  checkpoint (`PRAGMA wal_checkpoint(TRUNCATE);`) before copying or copy all
  three files (`custom.db`, `custom.db-wal`, `custom.db-shm`).
- Portable identifiers: `Category.logicalId`, `Question.logicalId`,
  `RoundConfig.logicalId`, pack `questions[].id`. Do not rely on row ids.
- Secrets excluded from exports: session tokens live only hashed in
  `AuthSession.tokenHash`; the pack export contains answers (confidential)
  but never credentials.

## 4. Media storage

- Files under `MEDIA_STORAGE_DIR` (default `<project>/storage/media/<competitionId>/`).
  **Not** `public/`, **not** the platform upload mount.
- Storage keys are server-generated `[a-f0-9]{24}.<ext>`; uploads validated by
  magic bytes (PNG/JPEG/WebP/MP3/WAV/M4A/MP4/WebM); SVG/HTML/executables rejected.
- Served only via `/api/media/:id` to event members, with Range support.
- Local migration: move `storage/` as-is; ids and sha256 make it portable.

## 5. Transport

Current: authenticated same-origin HTTP polling — active 1 s (live engine,
projector), 2 s (host dashboards), 4–15 s (lists), with jitter and idle
slowdown. Client state always recovers from server snapshots; heartbeats
carry `ackedRevision` for the Launch Center's acknowledgement view.

**Target:** add authenticated Socket.IO rooms server-side; keep HTTP commands
and snapshot recovery exactly as-is. Sockets deliver versioned notifications
(revision bumps); clients treat them as hints to re-fetch the snapshot. The
domain layer (`src/lib/server/*`) is framework-independent — route handlers
are thin adapters over `db` + domain functions, so an Express adapter calls
the same use cases.

## 6. Local launcher specification (implement locally)

One launcher (script or lightweight Windows executable) that:
1. Starts the server bound to the approved LAN interface/port (reserved host
   IP on the dedicated router).
2. Health-checks the DB and reports readiness.
3. Discovers the LAN IPv4 (exclude loopback/VPN/virtual adapters; manual
   override allowed) and constructs the joining URL.
4. Shows a locally generated QR (the `qrcode` npm package is already a
   dependency — see `LaunchCenter`'s `QrCanvas`).
5. Opens the host dashboard; provides the explicit operator gesture for
   projector fullscreen (`/display`).
6. Handles graceful shutdown with a consistent DB backup (see §3).

Router/local concerns to handle on-site: DHCP capacity for ~50 clients,
reserved host IP, private firewall rule, client isolation disabled for the
LAN, sound/projector via HDMI, WAN-off rehearsal.

## 7. Migration sequence

1. Download source + `bun.lock` (or regenerate a lockfile with your package
   manager), `prisma/`, `public/` (fonts/brand), `docs/`, `fixtures/`.
2. Preserve an untouched baseline; run it locally with pinned dependencies
   (`npm install` then `npx prisma db push`, `npm run dev`).
3. Restore `db/custom.db` + `storage/` (or re-provision accounts via the
   seed script pattern in `scripts/seed.ts`).
4. Run the behavioral contract tests: `scripts/gate-b-checks.sh` (35 checks)
   and `scripts/batch02-checks.sh` (60 checks) against the local server.
5. Move the Next.js route handlers into Express routes 1:1 (same paths,
   same envelopes); add authenticated Socket.IO per §5.
6. Retain the UI and domain layer unchanged; re-point `fetch` base URLs if
   the API is split to another origin (keep same-origin if possible).
7. Test two real devices + projector, WAN-off rehearsal, then 50 physical
   devices; run the 400-client simulation as a separate benchmark.

## 8. Environment variables

See `.env.example`. Only two exist today: `DATABASE_URL` and
`MEDIA_STORAGE_DIR` (optional). No hosted service is an undocumented
dependency; fonts, branding and the QR generator are bundled locally.


## 9. Batch 03 — hybrid access codes, Quick engine, results

### Access model (V3.2, supersedes Batch 01–02 participant/judge login)

- **Admin/owner + host**: username/password (scrypt), session revocation,
  RBAC, CSRF (origin check honors `x-forwarded-host` behind proxies),
  event scope. Rehearsal credentials: `host1/host123`, `owner/owner123`,
  `judge1/judge123` (judge password login is **disabled** — judges join by
  code; the account row is retained for history).
- **Schools + judge**: one-time 6-digit event access codes (HMAC-stored with
  the server secret, collision-checked, configurable length via
  `ACCESS_CODE_DIGITS`). Codes are issued by host (`issueAll` or per slot),
  shown **once** at issuance, never logged/exported/URL-embedded. Redemption
  (`POST /api/join`, throttled per source+code) is atomic (conditional
  single-use update), creates an event-scoped identity (`dev-*` User +
  Membership — no second auth framework), one active device lease per school
  slot bound to the **browser session token hash** (not IP), and an opaque
  HttpOnly SameSite session cookie (Secure on HTTPS). Re-issuing for a slot
  revokes the prior code; a new redemption replaces the registry row and
  lease (old session cannot act). Access expiry default 120 min
  (`EVENT_ACCESS_TTL_MINUTES`), host extension audited; ending the event
  expires codes and revokes sessions immediately (scores/answers preserved).
- **Legacy school/judge password logins**: disabled at the login route
  (`PASSWORD_LOGIN_DISABLED`), rows kept — non-destructive.
- **Projector**: host-authorized read-only session; participant/judge tokens
  cannot elevate to display control.

### Device registry (host view, 2.5 s auto-poll)

Name (editable, dedup-flagged), server-observed IP (proxy-limited in hosted
GLM — shown honestly), session id, UA, masked code ref, joining time, last
heartbeat, connection/readiness, access expiry, host approval state, focus
counters. Host actions: rename (scores preserved), approve, revoke, replace
(via new code), extend access. IPs/codes never appear on the projector.

### Focus mode (§0.3)

Optional fullscreen gesture in the lobby (user activation required);
auto-activation of the authorized school's module on host start (no
refresh/navigation); `visibilitychange`/`fullscreenchange`/blur/focus
observed with 800 ms debounce, posted best-effort
(`participant.focusEvent`), shown in the registry (count + last event).
No timer changes, no penalty policy (none approved), no OS lockdown claims.

### Quick Fire engine (`src/lib/server/quick-engine.ts`)

- **One run per event**; restart creates a new run (history preserved).
- Host prepares with question count (default 20) + duration (default 120 s);
  bank validated (≥2 options, exactly one key, enough questions).
- **Start locks the set** (immutable question ids) + rule version, and
  generates a **fresh Fisher–Yates permutation per authorized school**,
  persisted transactionally before play (`QuickAssignment.permutation`,
  unique per run+school). Collision-aware regeneration with bounded
  attempts; tiny-set limitations reported, not looped. Same N questions per
  school exactly once; full-order distinctness is best-effort (documented
  limitation when schools exceed permutations). Reconnect/device
  replacement restores the same persisted order and index.
- Shared server deadline; **strict cutoff (rehearsal, labelled)**; official
  start blocked until grace (`quickGraceMs`) and scoring
  (`quickCorrect/quickWrong/quickPass`) are organizer-approved.
- Submits: `{requestId, questionId, optionId|pass}` — school role only,
  current-question check (stale/double-click rejected), option validated,
  deadline checked, `QuickResponse` + index advance + finish state in one
  transaction; same requestId replays the original receipt. Answer key
  never sent to devices; school snapshots contain only the current
  question + options. Passed ≠ unattempted (distinct kinds).
- Host aggregate: ready/active/finished totals, avg progress, searchable
  per-school status — no answers. Projector: countdown + aggregate only.

### Results (`src/lib/server/results.ts`)

- Reads finalized run facts only (Normal ledger + finished Quick responses
  against stored keys); never transfers live engine state.
- Combined = raw sum (rehearsal config; negative totals supported); tied
  scores share ranks (arrival order never used). Quick scoring uses
  organizer-approved values; undecided → rehearsal report shows 0 with a
  labelled note (never silently in official — the start gate blocks).
- **Release** is deliberate: revision-numbered snapshot
  (`ResultRelease`), host-only; participants/public see only the latest
  released snapshot; re-release after corrections publishes a new revision.
- **Wrong-key correction**: rescores all affected schools with atomic
  reversal + replacement ledger entries, retains original + corrected key
  revisions on the question, requires a reason, audited; republication is
  explicit if already released.
- CSV export: UTF-8 BOM, CRLF, formula-injection guard (leading
  `= + - @` prefixed with `'`), event/date/revision header. Print view on
  the results page.

### Competition lifecycle (host)

`draft → prepared → lobby → running → (paused ⇄ recovery) → finished →
released → archived`, plus `aborted`. `finalized` remains a legacy state
for older events; new events release directly from `finished`. End revokes
codes + sessions; archive requires release/abort first. Official start
gates: approved rule version, locked set, valid media, eligible schools.

## 10. Batch 04 additions
- **Tailwind source-scan fix (critical for local)**: `globals.css` now uses
  `@import "tailwindcss" source(none)` + `@source "../app"; @source "../components";`
  — v4 auto-scanning the repo root OOM-killed builds (export zips/DB/media
  got scanned). Keep artifact dirs out of the app root or gitignored.
- **SQLite durability**: WAL + `synchronous=NORMAL` + `busy_timeout=15000`
  set on client init (`src/lib/db.ts`); `DATABASE_URL` gains
  `?socket_timeout=30`. Quick submits serialize in-process (single-writer).
- **Backup contract**: `VACUUM INTO` only (never copy live WAL file);
  verified count-identical restore. Media manifest with sha256 prefixes.
- **Load measurement scripts**: `scripts/load-final.py` (20-device,
  keep-alive, human-paced), `scripts/load-measure.py` (parameterized,
  `--plan-400` prints the local 400-client plan), `scripts/load-roster.sh N`
  (synthetic schools). See docs/TEST_REPORT.md §D for measured numbers and
  the dev-mode queue caveat — production-build verification is a local task.
- **Docs index**: README.md (start), docs/LOCAL_MIGRATION.md (this file —
  architecture/API/DB/auth contracts), docs/MIGRATION.md (GLM→local path),
  docs/OPERATOR_GUIDE.md (venue runbook), docs/TEST_REPORT.md (evidence).
