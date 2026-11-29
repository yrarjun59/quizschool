# 01 — Complete System Guide (how QuizSchool actually works)

Evidence basis: full read of `src/lib/server/*` (17 modules), all 28 API route
handlers, `prisma/schema.prisma` (29 models), client primitives, key pages.
Line references are to this export (GLM lineage, Batch 18).

## 1. One-paragraph picture

QuizSchool is a **single-process Next.js 16 application** (App Router, React 19,
"use client" pages) that talks to **one SQLite file via Prisma 6**. Every
screen — host console, 60–150 school desks, two projector pages — is a browser
tab polling small JSON snapshots over plain HTTP (no WebSocket, no SSE). The
server is the only authority: deadlines, verdicts, timers, scoring and
lifecycle all live in SQLite; clients only render. Two independent engines
(`normal-engine.ts`, `quick-engine.ts`) write immutable facts
(`NormalAttempt`, `QuickResponse`, append-only `ScoreFact`); a separate
results service aggregates finalized facts into versioned, immutable
releases.

## 2. What happens behind each major user action

### Staff login (`POST /api/auth/login`)
1. `sameOrigin()` CSRF gate: Sec-Fetch-Site header first (`same-origin/
   same-site/none` pass, `cross-site` reject); without that header, a missing
   Origin is **allowed** (curl/scripts) and a present Origin is compared
   against Host / x-forwarded-host / PUBLIC_ORIGIN candidates
   (`src/lib/server/auth.ts:70-126`).
2. Login throttle: in-memory map keyed `ip|username`, 5 failures / 5 min.
3. Credential check: `scrypt` verify (salt$hash, timingSafeEqual). Generic
   `BAD_CREDENTIALS` — no username enumeration.
4. Role gate: only OWNER/STAFF may password-login (SCHOOL/JUDGE/dev-* users
   are refused — they join by access code).
5. **Single-admin seat**: `adminSeatTaken()` counts AuthSessions whose user is
   a live admin and whose `lastSeenAt` is heartbeat-fresh (120 s). Taken →
   `409 ADMIN_SEAT_TAKEN`.
6. Opaque 32-byte token; only its sha256 is stored (`AuthSession.tokenHash`);
   HttpOnly SameSite=Lax cookie, `Secure` when x-forwarded-proto/protocol is
   https. Sliding 12 h TTL capped at grant+12 h.
7. Every subsequent authenticated request: `getSession()` looks up the token
   hash, then **UPDATEs lastSeenAt + expiresAt** (auth.ts:25-28). This is one
   DB write per authenticated request (see 11_PERFORMANCE: ~2.9/s per desk).

### School join (`POST /api/join`)
1. Throttle 10/min per `ip + code-prefix` (join route:23-42).
2. The code alone resolves the event (`findEventByCode` — HMAC lookup over
   draft→paused lifecycles; BUG-09 fix).
3. `redeemCode` (access-codes.ts:524-747):
   normalize → validate format → lifecycle gate → **HMAC lookup, status
   `issued` only** (generic 401, no enumeration) → bound codes map onto the
   imported School row; pool codes create a `Walk-in School XXXX` row →
   **atomic single-use claim**: conditional `updateMany(status:"issued" →
   "redeemed")`, loser gets 401 → prior lease + registry rows revoked →
   `dev-*` event user + membership created (no second auth framework) →
   session token issued → `DeviceLease` bound to **this browser session's
   token hash** → `DeviceRegistry` row (approval `waiting`, masked code,
   IP hint, 120 min access window).
4. Host approval of devices is a registry toggle; the flow works without it
   (`requiresApproval: true` is informational — lobby entry is immediate).

### Launch sequence (`POST /api/competitions/[id]/launch`)
`prepareEvent` (banks ≥10+10 published, rulebook approved, 4 approvals) →
`openLobby` → schools `participant.setReady` (lease-bound) →
`startCompetition` runs `assertStartGates` (approvals incl. count-gated
schoolsRegistered with audited force; rulebook approved/locked; checklist;
**every eligible school ready**) → event `running`. `startRound {moduleType}`
parks the sibling module first (live sibling work → `409 SIBLING_ROUND_ACTIVE`;
sticky-finished siblings auto-parked) and activates the chosen module — for
QUICK it also prepares a run from the rulebook (validated before activation).

### Normal quiz turn (auto-advance law)
`normal.openTurn` (cockpit always sends `autoPublish: true`):
1. Refuses if a turn is open; picks the NEXT school in eligible-code rotation
   (or explicit owner); draws a RANDOM published question not present on any
   `NormalTurn` (`questionId` is the asked-tracker — no repeats), scoped to
   the current round (pool fallback) unless playMode is `allinone`.
2. Creates `NormalTurn` state `SELECTED`, then `publishTurn` in the same
   command: ordinal-0 `NormalAttempt` (full timer per
   `attemptSecondsFor`), turn → `ANSWERING` with a server wall-clock
   `answerDeadline`, `answerTriggeredAt` reset (mic gate armed).
3. The active school's desk shows GET-READY; `normal.triggerAnswer`
   (participant-only, idempotent) stamps `answerTriggeredAt`. The host UI
   locks Correct/Wrong until the stamp (the RAW API still accepts early
   verdicts — documented OPEN-06, "UI law").
4. `normal.verdict`:
   - `correct` → award = `attempt.pointsDelta || basePoints(rulebook)` →
     ScoreFact `award` → turn CLOSED → cockpit auto-reveals (1.6 s) →
     skippable 6 s countdown → next `openTurn` fires itself.
   - `pass`/`incorrect`/`timeout` per `passTriggers` → penalty stored as a
     NEGATIVE ledger fact (magnitude-clamped) → `advancePass`:
     timeout forceAuto (rotation), others honor `passEligibleOrder`
     (`host_choice` → PASS_PENDING grid); pass attempt ordinal N gets
     `passAwardFor` points (fixed_half/progressive_halving/zero) and the
     halved timer chain, mic gate re-armed. `maxPasses` exceeded → CLOSED.
   - `void` → attempt voided, turn CLOSED with reason.
5. Timeout sweep: staff polls call `sweepTimeouts` — expired ANSWERING turns
   are closed as timeout + auto-pass. **If no staff browser is polling, the
   sweep does not run** (by design; a dead host console freezes the game
   visibly until re-login — state is safe, nothing is lost).
6. Round completion (asked ≥ target or scope empty) + explicit
   `normal.nextRound`/round cards govern flow; all rounds complete (or bank
   exhausted in all-in-one) → "Proceed to Rapid Quiz" handoff.

### Rapid Fire run
`quick.prepare` (config from the 4-field Rapid rulebook, bank validation,
config written BACK into the ruleset draft so book and run never drift) →
`quick.start`: in ONE transaction the run goes active with a shared
wall-clock deadline and every authorized school gets a persisted Fisher–Yates
permutation (crypto `randomInt`; distinctness best-effort, 40 attempts).
Desk sees ONLY its current question + options (stable letter ids from stored
order). `quick.submit {questionId, optionId|null, requestId}`:
run active → deadline checked at **ingress** → requestId idempotency
(`@@unique([runId, requestId])`) → assignment current-question check
(`409 STALE_QUESTION` on stale/double-click) → option validated → in-process
mutex (`qsQuickSubmitChain`) serializes the transaction that inserts
`QuickResponse` and advances `currentIndex` (30 s tx timeout). Second
concurrent submit of the same question is blocked by
`@@unique([runId, schoolId, questionId])` (fails as an unmapped P2002 →
HTTP 500 — counted once, but surfaced as a 500; see 14_GAP G-12). Reads
opportunistically finish expired runs (staff polls) and schools see their own
tally (counts only — never the key).

### Results
`computeResults` (results.ts:60-252): Normal totals = sum of ScoreFact
( **excluding** `correction_reversal`, including `correction_replacement` );
Quick totals = committed `QuickResponse` rows scored against the CURRENT
stored keys (quickCorrect/−quickWrong/−quickPass magnitudes; undecided
scoring → labelled 0); combined = raw sum; shared ranks for ties (code order
only for stable display). Release = deliberate host action creating an
immutable `ResultRelease` revision snapshot. `correctKey` appends
reversal+replacement ledger pairs, bumps question revision, and requires
explicit re-release. **Audit finding F-01: the replacement entries leak into
Normal totals (double-count) — see 14_GAP.**

### Sync model
`usePolling` (client) → GET role-filtered snapshot every 1–2 s (+0–20 %
jitter, hidden tabs 8 s, 401 → 30 s backoff — unit-tested in poll-rhythm).
Every snapshot carries `serverNow`; clients compute offset and render
countdowns locally, but all enforcement is server-side. Heartbeats every 5 s
carry `ackedRevision` for the Launch Center's ack view. Every mutation is a
POST with `requestId` (receipt dedup) and, where relevant, `expectedRevision`
(409 REVISION_CONFLICT).

## 3. Boundary observations

- The **domain layer is genuinely framework-independent** (engines are plain
  async functions over Prisma); route handlers are thin adapters. This is the
  property the previous migration relied on and it holds here.
- Poorly separated spots: `launch/route.ts` embeds the mode-isolation and
  QUICK auto-prepare logic inline (not in a domain module); the results
  route embeds CSV assembly; `admin/audit`+`stats` are read-only helpers in
  `audit-admin.ts`/`stats.ts`.
- `examples/` (websocket scaffold), `venue-setup.tsx`, `issueCode()`,
  `accessValid()/eventAccessEnd()`, `GET /api` stub, `SELECTION_OPEN`
  participant-selection path — all present but **unreachable/dead**
  (FEATURE_INVENTORY §17 confirmed by this read).
