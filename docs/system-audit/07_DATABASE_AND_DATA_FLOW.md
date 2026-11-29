# 07 — Database & Data-Flow Audit

## 1. Schema dictionary (29 models — the docs say 28; drift noted)

| Model | Purpose | Key constraints / notes |
|---|---|---|
| User | operator + `dev-*` event identities | username unique; scrypt hash; canProvision; isRehearsal; loginToken unique |
| AuthSession | cookie sessions | tokenHash unique; revokedAt; sliding 12 h; **written on every authed request** |
| Competition | event | code unique; lifecycle 11 states; version (optimistic lock); approvals JSON (4); screenLockEnabled |
| Membership | event-scoped role | unique(userId, competitionId, role) |
| School | entrant (import or walk-in) | unique(competitionId, code); eligible; registeredAt |
| SchoolLobbyState | ready + presence | schoolId unique |
| DeviceLease | one ACTIVE desk per slot | sessionTokenHash binding; revoked on replace/end |
| DeviceRegistry | device metadata + focus telemetry | unique(competitionId, role, schoolId) |
| AccessCode | single-use codes | **HMAC lookup + codePlain** (billboard design); unique(competitionId, codeHmac); atomic claim via conditional update |
| ModuleRun | NORMAL/QUICK containers | unique(competitionId, type); config JSON (questionLimit, currentRoundId, playMode) |
| Question | bank | type NORMAL/QUICK; private answer/correctIndex; options JSON; roundId; revision counter; status draft/published/retired |
| Category / RoundConfig / RoundCategory | authoring structure | logicalIds stable for packs; 11 round types stored (type-specific engine logic absent) |
| NormalTurn | one row per asked question | state machine field; asked-question tracker; answerDeadline; pause fields; answerTriggeredAt (mic gate) |
| NormalAttempt | per-school try (ordinal 0=direct) | **unique(turnId, ordinal)**; outcome; signed pointsDelta; judgeRecommendation |
| ScoreFact | append-only ledger | kind award/penalty/pass_transfer/correction_*; **reversal/replacement semantics leak — F-01** |
| QuickRun / QuickAssignment / QuickResponse | Rapid engine | unique(runId, schoolId); **unique(runId, schoolId, questionId) + unique(runId, requestId)** — double-count impossible at DB level |
| ResultRelease | immutable snapshots | unique(competitionId, revision) |
| CommandReceipt | idempotency | unique(competitionId, requestId); payloadHash — **not actor-scoped** (F-06) |
| DeviceAck | acked revisions | unique(competitionId, schoolId) |
| AuditLog | append-only trail | competitionId SetNull; used by auth/launch/engines/**not authoring** (F-05b) |
| NewsItem / SiteSetting / MediaAsset / QuestionMedia | content + media | media keys server-random, sha256 stored |

Indexes are reasonable for the read patterns (competitionId-first). No
foreign-key violations found on the skeleton DB (`PRAGMA integrity_check` ok).

## 2. Transaction boundaries (as coded)

| Operation | Transactional? |
|---|---|
| quick.start (run + all permutations) | YES — one `db.$transaction` |
| quick.submit (response + index advance) | YES — per submit, serialized by in-process mutex (30 s tx timeout) |
| access-code claim | single conditional UPDATE (atomic) — **but walk-in school creation happens BEFORE the claim** (orphan-school race, F-09) |
| correctQuestionKey ledger pairs + question update | YES |
| launch lifecycle ops | sequences of updates, NOT wrapped — e.g. endCompetition updates event, modules, runs, codes, registries, leases in 5 statements (a mid-sequence crash leaves partial state; low risk, self-healing via re-run) |
| receipts | created AFTER exec (F-06) |

SQLite settings (runtime, `src/lib/db.ts`): journal_mode=WAL,
synchronous=NORMAL, foreign_keys=ON, busy_timeout=15000; URL carries
`socket_timeout=30&connection_limit=1` in our `.env`. Quick writes serialize
in-process — correct design for SQLite's single writer.

## 3. Bundled database state (read-only inspection; nothing modified)

- integrity ok; **3 operator accounts only** for real users.
- Leftover: 1 draft Competition `NEWTEST-1` ("newtest", never started),
  its 19 questions, 1,122 AuditLog rows, 53 stale AuthSessions, 1 SiteSetting.
- **Zero** access codes, responses, turns, attempts, leases, media, releases
  ⇒ effectively a skeleton with one harmless draft event + log noise.
- Hash check: no plaintext credentials (all `salt$hash` scrypt or `!code-`
  unusable markers).
- Reset path (owner-approved only): `bun run scripts/reset-data.ts --confirm`
  keeps accounts + site content.

## 4. Data retention / hygiene

- Event DELETE cascades event-scoped rows + media folder + rehearsal
  dev-* accounts (regression l3); audit log survives (SetNull actor).
- `accessExpiresAt` informational (enforcement = revoke/extend) — documented.
- Session rows accumulate until expiry (53 stale present) — no cleanup job;
  harmless but noise for the seat-lock query.
- WAL sidecars machine-local (gitignored; correctly absent from the export).
