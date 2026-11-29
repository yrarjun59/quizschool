# 09 — Security & Privacy Audit

> **REMEDIATION STATUS (R0–R2, 2026-11-29):** F-01, F-02, F-03, F-06, F-09
> and the three carried-over P0s (secret fallback → fail-closed;
> ignoreBuildErrors → removed; migrations → baseline created + proven) are
> **REPAIRED** — before/after evidence in `R1_INTEGRITY_REMEDIATION.md` and
> `R2_SECURITY_HARDENING.md`. The findings below are preserved as the audit
> record.

Every finding carries file:line evidence. Severity: P0 blocks an official
event / breaks integrity; P1 needed for a trusted local release; P2 hardening.

## Previous-migration findings re-verified in THIS export

| Prev finding (SDisk Phase A/B) | Status here | Evidence |
|---|---|---|
| P0-1 fixed dev-secret fallback for codes | **STILL PRESENT** | `access-codes.ts:20-23` → `"quizschool-dev-secret-change-me"` when neither env set. Impact: anyone with source access can forge/redeem codes offline; on a LAN event the codes are public anyway, so practical impact is code-integrity not secrecy — but it also keys code HMACs across all events |
| P0-2 `typescript.ignoreBuildErrors: true` | **STILL PRESENT** | `next.config.ts` — type errors ship silently (dev tsc clean today, but the guard is off) |
| P0-3 no migration history | **STILL PRESENT** | `prisma/` = schema.prisma only; db push only; rollback story = backups |
| P1 sameOrigin permissiveness | **STILL PRESENT** (documented trade-off) | `auth.ts:70-126`: missing Sec-Fetch-Site + missing Origin → allowed (curl by design); x-forwarded-host candidate accepted; `isSecureRequest` trusts x-forwarded-proto unconditionally (`auth.ts:128-132`) |
| P1 quick-submit read-before-transaction | **STRUCTURALLY PRESENT, DB-CONSTRAINED** | `quick-engine.ts:414-491`: assignment/index + idempotency read pre-transaction; in-process mutex serializes; **`@@unique([runId,schoolId,questionId])` + `@@unique([runId,requestId])` make double-count impossible** — worst case is an unmapped P2002 → HTTP 500 on a concurrent same-question double-submit (G-12) |
| SSE/Socket.IO prototype | absent (polling-only lineage) | no socket imports anywhere |
| lint failures | resolved in this lineage | `bun run lint` exit 0 |

## New findings (this audit)

**F-01 (P0, competition integrity) — key-correction ledger leaks into Normal
totals.** `computeResults` sums ScoreFact with `kind: { not:
"correction_reversal" }` (`results.ts:66`) — which INCLUDES
`correction_replacement` rows written by `correctQuestionKey`
(`results.ts:379-387`). A Quick key correction therefore inflates Normal
totals by the correction delta while Quick totals are ALSO recomputed from
the corrected key → combined score double-counts the correction. This is the
exact bug class the SDisk lineage found and fixed ("Quick correction ledger
entries leaking into Normal totals"). Empirical repro prepared (seat-blocked,
see EXECUTION_LOG). Remediation direction (not applied): filter both
correction kinds out of the Normal ledger sum, or score corrections through
one source of truth.

**F-02 (P1, access control) — revoked/replaced devices can keep playing.**
`quick.submit` requires only SCHOOL membership (`quick/route.ts:102-105`);
no DeviceLease/registry check on submit, snapshot or select paths.
`redeemCode` and `endCompetition` revoke leases/registries but never the
dev-* user's **AuthSession** (12 h). A replaced or host-revoked browser can
continue reading and ANSWERING until cookie expiry. SRS FR-002/FR-004
require lease validation on every command. `setReady`/`heartbeat` ARE
lease-bound (`competition.ts:505-513`) — the gap is specific to the engines.

**F-03 (P1, scoring edge) — zero-award pass scores full base.**
`recordVerdict`: `const points = attempt.pointsDelta || basePoints(...)`
(`normal-engine.ts:779`) — `0` is falsy, so a correct verdict on a pass
attempt whose award floored to 0 (e.g. `normalCorrect: 1`, fixed_half, or
deep progressive chains) awards FULL base points. Unit tests cover the pure
`passAwardFor`, not this inline fallback (the test header concedes inline
logic is integration-covered; no integration test exercises a zero award).

**F-04 (P1, data history) — deleting a used Quick question erases answers.**
`deleteQuestion` runs `db.quickResponse.deleteMany({ where: { questionId } })`
(`authoring.ts:534`). The only guard is an unfinished **Normal** turn — a
finished Rapid run's responses are silently destroyed, breaking the
append-only results premise (FR-019/FR-020).

**F-05 (P1, auditability) — authoring is unaudited; used keys silently
editable.** `authoring/route.ts` performs 16 ops with **zero** audit calls
(`logAuthoring` exists, never called). `updateQuestion` can change
`correctIndex` of a question that already has QuickResponses — recomputing
results with the new key and **no reversal/replacement ledger entries**, no
reason, no audit — bypassing the entire audited-correction design (FR-020).

**F-06 (P2, idempotency robustness) — receipts store-after-exec and are not
actor-scoped.** `withReceipt` executes then inserts the receipt
(`receipts.ts:55-66`): a crash between exec and insert loses the receipt
(retry double-applies where the operation isn't naturally idempotent); two
concurrent identical requests both exec (second receipt insert fails
P2002 → 500). Lookup key is (competitionId, requestId) — another actor
replaying a known requestId with an identical payload hash receives the
stored result JSON. Practical risk low (uuid requestIds, hash must match);
SRS specified unique(actorId, requestId).

**F-07 (P2, capacity) — per-request session writes.** `getSession` UPDATEs
`AuthSession.lastSeenAt/expiresAt` on every authenticated request
(`auth.ts:25-28`) ⇒ ~2.9 writes/s per focused desk; ~290 writes/s at 100
desks contend with gameplay writes on SQLite's single writer. May be fine
(WAL, tiny rows) — **must be measured** by the load campaign before any
capacity claim.

**F-08 (P2) — CSRF/proxy permissiveness** (see table above): absent-Origin
POSTs allowed (operational choice, documented in-code); x-forwarded-proto
trusted unconditionally for the Secure cookie flag. LAN-only exposure;
document; harden behind any proxy.

**F-09 (P2, race) — walk-in school created before the atomic code claim**
(`access-codes.ts:576-605` precedes the claim at 608): two concurrent
redemptions of one pool code can create an orphan eligible School row that
then blocks the every-eligible-ready launch gate until manually removed.

**F-10 (P2) — revision inflation**: normal route bumps `Competition.version`
even for replayed commands (`normal/route.ts:180,196,282`) — accelerates
REVISION_CONFLICT staleness for other consoles.

**F-11 (P2) — receipt replay not actor-scoped** — folded into F-06.

**F-12 (P2, info exposure)** — any event member (school role included) can
GET any media asset of their event by id, including not-yet-asked question
media (`media/[id]/route.ts` comment admits it). Mitigation: 24-hex random
ids, no listing endpoint. Accept, or scope to asked-questions only.

**F-13 (P3)** — `GET /api/join?code=` preview is unthrottled (throttle only
on POST): unlimited code probing that reveals school-name + status per
valid guess. Codes are displayed publicly by design (billboard), so this
matches the threat model, but a rate limit would cost nothing.

**F-14 (P3)** — `rehearsal-credentials.json` ships seed passwords in the
repo; seed.ts re-run would reset host1 to `host123` (below the 8-char
policy the live DB enforces — Batch 16 re-hashed it to `host1234`).

## Verified-good (evidence-backed)

Atomic single-use code claim (conditional updateMany, count check);
quick-response double-count prevented by DB uniques; answer-key privacy
(questionPrivate staff-only; school Quick snapshot = current question only;
pack export host-only; public projector views redacted — SDisk-era matrix
re-verified by reading every snapshot builder); CSV formula-injection guard
(+ unit tests); magic-byte media validation, path-traversal-proof storage
keys, Range serving; login/join throttles with generic errors; seat lock +
typed sign-out + EVENT_RUNNING logout lock; audit logging on auth/launch/
engines/results/site/users (the authoring gap excepted); no external
network calls; no secrets in client bundles (grep).

## Privacy

No student PII: participants are school-named dev-* users; IP stored as
`lastIp` hint in DeviceRegistry (host-visible; never on projector);
user-agent truncated; masked code refs; audit detail JSON is code-masked.
Retention: manual (event delete cascades; audit persists). Acceptable for
the venue context; document at organizer sign-off.
