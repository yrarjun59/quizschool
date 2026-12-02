# QuizSchool — Database & Data Flow

This document explains how data moves through QuizSchool during a live event:
the database model, the synchronisation mechanism, the engines, and what
happens when connections drop. Written for the operator/developer taking over
the system. Last updated: 2026 refactor.

## 1. System shape

```
                       ┌────────────────────────────────────────────┐
                       │  Next.js app (port 3000, one machine)      │
                       │                                            │
  Host laptop ────────▶│  /host        cockpit, launch, bank        │
  (owner / host1)      │  /owner       event + account CRUD         │
                       │  /admin       health, audit, stats         │
  School laptops ─────▶│  /join  /lobby   answer desks (60+)        │
  (one per school)     │                                            │
  Projector ──────────▶│  /display     public stage (no login)      │
  (big screen)         │  /access-codes  code sheet (no login page) │
                       │  /results?public=1  released standings     │
                       └────────────────────────────────────────────┘
                          │  SQLite (db/custom.db, Prisma)
                          └─ file on the same machine
```

Everything runs on ONE machine. All screens are browsers on the local
network pointing at the same origin. There is no external service, no
websocket — see §3.

## 2. Database model (what matters)

Full schema: `prisma/schema.prisma` (28 tables). The core ones:

| Table | Purpose | Key fields |
|---|---|---|
| `User` | Operator accounts (owner/host/presenter) + synthetic `dev-*` event users created per device on join | `platformRole`, `active` |
| `AuthSession` | Cookie sessions (sha256 token hash, 12h TTL) | |
| `Competition` | One quiz event | `code` (NEP-2026-B), `lifecycle`, `version` (optimistic lock), `approvals` JSON, `startedAt`/`finishedAt` (elapsed timer anchors) |
| `School` | Created AUTOMATICALLY when an access code is redeemed (S-001, S-002 …) | `code`, `name`, `eligible` |
| `SchoolLobbyState` | Ready flag + last-seen presence per school | `ready`, `readyAt`, `lastSeenAt` |
| `DeviceLease` | One ACTIVE desk per school, bound to the browser session token | `sessionTokenHash` |
| `DeviceRegistry` | Device metadata, approval, focus telemetry | `approval`, `focusLostCount` |
| `AccessCode` | Single-use join codes. HMAC for lookup + `codePlain` for the projector sheet | `status` issued→redeemed |
| `ModuleRun` | The two modules per event: NORMAL + QUICK | `state` pending/active/paused/finished, `config` JSON (`questionLimit`) |
| `Question` | The bank. `type` NORMAL (private answer) or QUICK (options + key) | `format` text/image/audio/video/mixed, `status` draft/published/retired, `roundId` |
| `RoundConfig` | Module-wise rounds (text round, image round, audio, mixed …) | `type`, `enabled`, `ord` |
| `NormalTurn` | ONE row per question asked. Stores `questionId` — **this is the asked-question tracker: a question already on a turn is never picked again** | `state` machine, `ownerSchoolId`, `activeSchoolId`, `passOrdinal`, deadlines |
| `NormalAttempt` | One row per school that tried the question (direct = ordinal 0, passes = 1..n) | `outcome`, `pointsDelta` (the reduced pass award) |
| `ScoreFact` | Append-only scoring ledger. NEVER updated — corrections append reversal facts | `kind` award/penalty/… |
| `QuickRun` | One rapid-fire run: locked question set + per-school permutations | `questionSet` JSON, `deadline` |
| `QuickAssignment` | Per-school shuffled order of the SAME questions | `permutation` JSON, `currentIndex` |
| `QuickResponse` | One answer/pass per school per question, idempotent by requestId | `optionId` (letter), `onTime` |
| `ResultRelease` | Immutable released standings snapshot | `revision`, `snapshot` JSON |
| `AuditLog` / `CommandReceipt` | Every command audited; duplicates by requestId return the original result (idempotency) | |

## 3. Synchronisation — how screens stay in sync

**Pure HTTP polling.** No websockets, no SSE. The clients poll JSON
endpoints; the server is the single source of truth.

| Surface | Endpoint | Interval |
|---|---|---|
| Host dashboard | `/api/competitions/[id]` | 2 s |
| Launch center | `/api/competitions/[id]/launch` | 2 s |
| Cockpits (normal/quick) | `/api/competitions/[id]/normal` `/quick` | 1 s |
| Participant lobby | snapshot 1.5 s + `/normal` `/quick` 1 s + heartbeat 5 s | |
| Public display | `/normal` `/quick` 1 s | |
| Access-code screen | `/codes` 2 s | |

- `usePolling` (src/lib/client/hooks.tsx) slows to 8 s when a tab is hidden
  and adds ±20 % jitter so 60 devices do not sync their bursts.
- Timers are **server-authoritative**: every snapshot carries `serverNow`;
  clients compute the offset and tick locally between polls. A participant
  cannot gain time by tampering with their clock — the deadline is enforced
  on the server at submit.
- Normal-quiz timeouts are swept opportunistically by host/staff polls
  (`sweepTimeouts`), so a lapsed question closes within ~1 s of the host
  screen refreshing — no background scheduler needed.
- Every mutation is a POST with a `requestId` (idempotency receipt) and, for
  shared state, an `expectedRevision` (optimistic lock → 409
  REVISION_CONFLICT, the UI toasts "refresh and retry").

**Why polling is fine here:** one machine, local network, ~65 clients at
1–2 s intervals ≈ 60–100 lightweight JSON requests/second — trivial for
Next.js + SQLite reads. Simplicity beats websockets for a single-day event.

## 4. The event lifecycle

```
draft ──prepareEvent──▶ prepared ──openLobby──▶ lobby ──startCompetition──▶ running
                                                                   │            │
                                                        suspend ◀──┘            │
                                                        recover                  │
                                                            endCompetition ────▼
                                                        finished ──release──────────────▶ released ──▶ archived
                                                            └──finalize (legacy)──▶ finalized ──release──▶ released
```

`finalize` remains accepted for older events, but it is no longer a required
host step. A finished event can be released directly.

Gates (all server-enforced, `assertStartGates`):
1. `prepareEvent` — question banks ≥ minimum (10 published each), rulebook
   approved, engine approvals granted.
2. `startCompetition` — everything above, at least one school, and EVERY
   eligible school ready. Errors are user-readable (`CHECKLIST_INCOMPLETE`,
   `NOT_ALL_READY`, …) and the Launch tab shows exactly which item blocks.
3. `startRound {moduleType}` — the round choice (Normal Quiz / Rapid Fire).
   For QUICK it auto-prepares a run (question count capped to the bank).
4. `endCompetition` — sets `finishedAt` (elapsed timer freezes), expires all
   unused codes, revokes device registries and leases.

## 4b. The ENDING screens (finish → release → thank-you)

What every surface shows once the host clicks **Finish rounds** (2026-12-02):

| Surface | Rounds finished / finalized (results pending) | Released | Archived |
|---|---|---|---|
| Participant desk (`/lobby`) | **Rounds-complete card** ("The host is checking the final scores — standings appear once released") | **Final standings** — released rows, ranks 1–4 in their own animated medals (gold trophy / silver / bronze / green award), others plain; own row highlighted + "Your school finished #N" | standings stay |
| Public display (`/display`) | **ResultsPendingBoard** — "Results are being checked", no dead results link, **advertiser block** (logo + line) | **ReleasedBoard** — podium (top 4, per-rank metals + confetti), closing thank-you, advertiser block | ThankYouBoard |
| Public results (`/results?public=1`) | "Results are being checked" message | same — ranks 1–4 animated medals | same |

- The release action is available immediately on a finished event. The
  `finalized` state is legacy-only; it is still accepted if an older event
  is already in it.
- Archived events with a released snapshot keep the standings link;
  archived events without one (aborted) do not render a dead link.

- The advertiser block reads the admin-editable **site content**
  (`GET /api/site`): `adLine` (bilingual) + `adLogoUrl` (path or https URL,
  validated by `validateAdLogoUrl`; edited in Admin → Site content).
  Disabled/empty → nothing renders.
- `ReleasedBoard` reads the **public** snapshot (`/results?public=1`) — the
  projector is anonymous; the session-required staff branch answered 401
  there before (fixed 2026-12-02).

## 5. Normal Quiz data flow (host steers, one command per action)

```
Host: "Next question"            normal.openTurn (no owner)
  └─ server: next school in rotation + RANDOM unused question  ──▶ SELECTED
Host: "Ask question"             normal.publish
  └─ server: attempt(0, owner), 60 s deadline                  ──▶ ANSWERING
                                  (all screens show the question + clock)
Participant answers VERBALLY (no typing) — host holds the verdict:
Host: Correct ─────────────────▶ award full points, close turn ──▶ CLOSED
Host: Wrong / Pass ────────────▶ PASS_PENDING (host picks recipient)
Host: Timeout (auto by server) ─▶ auto-pass to next school in rotation
Pass recipient attempt ────────▶ half points, 30 s (ruleset)
Nobody correct? Host: Reveal ──▶ REVEALED (answer shown publicly)
```

- Random selection: `pickRandomQuestion` — candidates = published questions
  in the chosen round (or whole bank), minus every `questionId` already on a
  `NormalTurn`. Repeats impossible while `questionRepeatAllowed` is false.
- The host cockpit fades already-asked questions in the "Swap question"
  picker (`usedQuestionIds` in the snapshot).
- Question limit: `ModuleRun.config.questionLimit` — the cockpit shows
  "Question 7 / 20" and blocks `openTurn` at the limit.
- Scoring: `ScoreFact` ledger rows only — results read the ledger, never
  mutable aggregates.

## 6. Rapid Fire data flow

```
Host: launch chooses Rapid Fire      startRound QUICK → module active + run prepared
Host: Start                          quick.start
  └─ server: per-school Fisher-Yates permutation of the SAME question set
Participant: select option → Confirm (or Pass)     quick.submit
  └─ server: strict deadline check, idempotent by requestId, currentIndex++
Next question arrives on the next 1 s poll — NO going back.
Time end (deadline)                  run finished on read
  └─ participant sees own tally: correct / wrong / passed / left (no answer key)
Host: release results → standings combine normal ledger + quick recompute
```

## 7. Access codes & joining (schools are NEVER manually registered)

1. Host generates N codes (Launch tab → `POST /codes {op:"generate", count}`).
   Each code: 8 chars, stored as HMAC (lookup) + `codePlain` (projector sheet).
2. The `/access-codes` screen (staff/presenter session on the projector
   machine) shows every code in big colored type; when a code is redeemed the
   school's name appears on its card.
3. A participant opens `/join`, enters the code + their school name.
   Redemption is atomic (single-use): the SCHOOL record is created here
   (S-001, S-002 …), an event-scoped user + session + device lease bound to
   that browser. There is no separate pairing step — the code IS the pairing.
4. Replacement device: codes are single-use, so give the school a fresh code
   (it creates a new S-00x slot) and the host deletes/renames the stale slot
   in the Schools tab before launch.

## 8. Connection loss & recovery (the critical options)

| Failure | What happens | Recovery |
|---|---|---|
| Participant's Wi-Fi drops | Their poll stops; the server keeps state. Timers keep running server-side (they were never client-side). | On reconnect the next poll resyncs the current question/deadline. Nothing to redo — answers are verbal (normal) or one-shot (quick). |
| Participant closes the tab | Same as above; presence dot goes grey after 15 s (`ONLINE_WINDOW_MS`), focus telemetry records it. | Reopen `/lobby?event=…` in the SAME browser — the session cookie re-authenticates the desk. |
| Participant's browser loses its cookie (cleared data, different machine) | The lease no longer matches. `participant.setReady` returns `NO_LEASE`. | Host issues a fresh code; the school rejoins (new slot). Host merges/deletes slots in the Schools tab. |
| Host's browser dies mid-event | Nothing is lost — every command was already committed server-side with a receipt. | Reopen `/host?event=…` and log in again; the cockpit rehydrates from the snapshot. |
| Server machine restarts (power cut) | SQLite is durable on disk; WAL mode. In-flight HTTP requests fail, in-memory throttles reset. Paused timers stay frozen; running deadlines are absolute wall-clock and simply continue. | Restart the app (`bun run dev`), everyone's next poll reconnects. If it happened DURING a quick submit, the idempotency receipt means the participant's retry cannot double-count. |
| Rapid Fire deadline passes exactly while submitting | Server checks the deadline at submit time (`DEADLINE_PASSED` 409). The strict cutoff is labelled in the cockpit. | The question stays unanswered for that school and counts as "left". |
| Two hosts click commands simultaneously | Optimistic revision checks + idempotency receipts — second writer gets 409 REVISION_CONFLICT and the UI re-syncs. | Single-host design; contention is safe but noisy. |
| School marked not-eligible | Excluded from rotation, pass chains and quick runs immediately. | Toggle back in the Schools tab. |

## 9. Capacity notes (60+ participants, one host)

- SQLite single-writer: quick submissions are serialised in-process
  (`qsQuickSubmitChain`) and use a 30 s socket timeout — a burst of 60
  one-shot answers queues briefly and drains in well under a second.
- Poll load ≈ 60–100 req/s of tiny JSON reads (see §3).
- The projector screens (`/display`, `/access-codes`) can run unauthenticated
  — no session churn on the big machines.

## 10. Where to look in the code

| Concern | File |
|---|---|
| Lifecycle + launch gates + checklist | `src/lib/server/competition.ts`, `src/app/api/competitions/[id]/launch/route.ts` |
| Normal engine (turns, passes, limits) | `src/lib/server/normal-engine.ts` |
| Rapid Fire engine | `src/lib/server/quick-engine.ts` |
| Access codes + device leases | `src/lib/server/access-codes.ts` |
| Rules + standard policy | `src/lib/server/ruleset.ts`, `rule-packs.ts` |
| Question bank CRUD + pack import/export | `src/lib/server/authoring.ts`, `question-pack.ts` |
| Results + releases | `src/lib/server/results.ts` |
| Client polling primitives | `src/lib/client/hooks.tsx` |
| API shapes for the UI | `docs/REFACTOR_API_SPEC.md` |
