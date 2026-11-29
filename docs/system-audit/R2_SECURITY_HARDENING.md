# R2 — Security & Database Hardening Report

**Scope:** reconcile previous-migration (SDisk) findings against this
lineage; resolve the owner's R2 list. **Git checkpoint:** post-R2 commit
(seen at the end of this file). **Verification:** tsc clean, lint clean,
production build exit 0 **with typecheck now enforced**, 80-test suite
80/0 on the isolated hardened standalone; backup/restore + migration
baseline proven on the synthetic DB.

## 1. Fixed dev-secret fallback (fail closed) — prev P0-1

- **Before:** `access-codes.ts` fell back to `"quizschool-dev-secret-change-me"`.
- **Change:** `codeSecret()` throws unless `ACCESS_CODE_SECRET` or
  `AUTH_SECRET` is provisioned — any code mint/redeem/preview request fails
  closed. Checked at call time so builds never trip on it.
- **Provisioning on this machine:** random 32-byte secrets generated and
  written to the machine-local `.env` (values never echoed into logs).
- **Migration safety:** the bundled DB contains **zero access codes**
  (verified in the audit), so re-keying HMACs has no data impact.
- **`.env.example` recreated** with placeholder names only (no usable
  credentials) — closes the "template missing from export" gap.

## 2. Exported default credentials

- **Change:** `scripts/seed.ts` accepts
  `QUIZSCHOOL_SEED_OWNER_PASSWORD` / `_HOST_` / `_PRESENTER_` env overrides;
  without them it seeds the documented bootstrap values **with a loud
  warning** to change passwords before any real event. (Bootstrap literals
  remain because every operator doc references them for first login; the
  env path is the secure route for fresh deployments.)
- **Stale sessions:** participant (`dev-*`) sessions are now revoked at
  device replacement and event end (R1 F-02); the seat-lock query only ever
  considered the 120 s heartbeat-fresh window, so stale rows cannot hold the
  seat. The bundled DB's 53 stale sessions remain (no reset without owner
  approval) — they are inert.

## 3. TypeScript build-validation bypass — prev P0-2

- **Change:** `typescript.ignoreBuildErrors` removed from `next.config.ts`;
  the production build now **typechecks**. To make that pass:
  `tsconfig.json` gained `"types": ["bun-types"]` (resolves `bun:test` in
  tests) and `examples/` (scaffold WebSocket demos importing uninstalled
  packages) is excluded — the same disposition as the previous migration.
- **Evidence:** `bunx tsc --noEmit` → **0 errors**; `bun run build` → exit 0
  with typechecking enabled.

## 4. Versioned Prisma migrations — prev P0-3

- **Change:** baseline created from the schema:
  `prisma/migrations/0_init/migration.sql` (600-line canonical SQL) +
  `migration_lock.toml`. The existing DBs keep working with `db push`;
  the baseline is marked applied per database when the operator adopts it.
- **Proven on the synthetic DB only (bundled DB untouched, per directive):**
  `prisma migrate resolve --applied 0_init` → *"Migration 0_init marked as
  applied"*; `prisma migrate status` → *"Database schema is up to date!"*.
  Note: run it with the app server STOPPED (SQLite lock).
- **Operator step for the bundled DB (documented, not executed — destructive-
  adjacent and owner-gated):** stop server → `bunx prisma migrate resolve
  --applied 0_init` → restart. From then on schema changes go through
  `prisma migrate dev`, never mixed with `db push`.

## 5. Unsafe database maintenance commands

- **Change:** `db:push` no longer carries `--accept-data-loss` (additive
  pushes behave identically; destructive ones now REFUSE and print exactly
  what they would drop instead of silently applying); `db:reset`
  (`prisma migrate reset`) removed entirely.
- **Docs:** operator guides that mention the old flag need the one-line
  update at next doc pass (noted in REMAINING_GAPS).

## 6. CSRF & untrusted proxy headers — prev P1

- **Change (`src/lib/server/auth.ts`):**
  - A mutation with neither `Sec-Fetch-Site` nor an `Origin` header is now
    **rejected** (403 BAD_ORIGIN). Operational scripts must send `Origin`,
    as the regression suite and every documented curl example already do.
  - `x-forwarded-host` is honored **only when `TRUST_PROXY=1`**; on a direct
    LAN the request's own `Host` is authoritative.
  - `x-forwarded-proto` (Secure-cookie decision) likewise only under
    `TRUST_PROXY=1`.
- **Verified:** the full 80-test suite passes (its helper always sends
  `Origin: <BASE>`); browser flows send Fetch Metadata and are unaffected.

## 7. Backup & restore verification (synthetic DB; no bundled-DB writes)

| Step | Result |
|---|---|
| Hot backup (`bun:sqlite` `VACUUM INTO`) while DB in use | ok, self-contained file |
| Backup integrity + counts | `integrity_check: ok`, users = 3 |
| Restore to a fresh file + boot-level check | users = 3, `_prisma_migrations` = 1, `integrity ok` |

Runbook references: `migration/BACKUP_RESTORE_GUIDE.md` (cold 3-file copy,
hot VACUUM INTO, nightly cron, RPO/RTO). No restore against the bundled DB
was performed.

## 8. Session expiration & revocation enforcement

R1 F-02 delivered the enforcement (replacement revocation, end-of-event
revocation, lease/expiry checks on every participant path — see
R1_INTEGRITY_REMEDIATION §F-02). `getSession` continues to enforce cookie
expiry + `revokedAt` + user-active on every request.

## 9. Reconciliation table — SDisk fixes vs this tree

| SDisk fix | Disposition here |
|---|---|
| Fail-closed code secret | **Re-implemented (lazy throw)** + secrets provisioned in `.env` |
| `ignoreBuildErrors` removal | **Re-implemented** + tsconfig types fix |
| Versioned migrations + resolve | **Baseline created**; resolve proven on synthetic; bundled-DB step documented for owner |
| sameOrigin hardening + TRUST_PROXY | **Re-implemented** (rejected-header semantics + proxy gate) |
| Atomic/idempotent Quick submit | Already safe here via DB uniques; P2002 mapping added (R1) |
| Session revocation on replacement/end | **Re-implemented** (R1 F-02) |
| `db:push` removed from scripts / `db:verify` added | Adapted: `db:push` kept (additive, no data-loss flag), `db:reset` removed; a formal `db:verify` script is a REMAINING_GAP (verification commands documented instead) |
| SSE prototype | NOT ported — polling retained per ADR-03 |

## 10. Performance investigation (owner-directed; no transport change)

**The ~2.9 writes/s per polling desk — actual code paths, per focused desk:**

| Write | Trigger | Rate/desk |
|---|---|---|
| `AuthSession` UPDATE (lastSeenAt + sliding expiresAt) — `auth.ts:25-28` via `getSession` | EVERY authenticated request: snapshot GET (0.67/s) + `/normal` GET (1/s) + `/quick` GET (1/s) | ≈ 2.67/s |
| `DeviceLease.updateMany` + `SchoolLobbyState.updateMany` (heartbeat, `competition.ts` cmdHeartbeat) + `DeviceAck` upsert | heartbeat POST | 0.2/s × 2–3 |
| `competition.version` bumps / engine writes | rare (commands only) | ≈ 0 |

≈ **2.9–3.3 small writes/s per focused desk** → ~300 writes/s at 100 desks,
contending with gameplay writes on SQLite's single writer (WAL lets reads
proceed; the WRITES queue). At 100 desks this is the most plausible ceiling
before Wi-Fi.

**Proposed separation (no security weakening; NOT implemented — needs owner
approval + measurement):**
1. **Throttle the session touch:** `getSession` writes only when
   `lastSeenAt` is older than ~60 s (`updateMany where lastSeenAt < now-60s`
   conditioned update). The admin-seat window is 120 s, so freshness
   semantics are preserved with ≥2× margin; writes drop from ~2.7/s to
   ≤0.017/s per desk.
2. **Keep presence on the heartbeat path only** (already separate tables) —
   presence stays 5 s-fresh; authorization keeps reading the session row.
3. **Sliding expiry:** extend `expiresAt` in the same throttled write
   (still capped at grant + 12 h).
4. Optionally move `lastIp`/UA stamping out of the request path entirely.

**Historical polling-vs-SSE benchmark evidence (previous migration, SDisk
tree — hardware: Intel i5-7200U 2C/4T, 11 GiB RAM; workload: 2-question
Quick events, independent cookie sessions, 10 ms think time, 1 s poll
interval; single bursts, seeds documented per run; source:
SDisk `.quizschool-phaseb-build-daea5e9/docs/PERFORMANCE_REPORT.md`):**

| Transport | Devices | First-answer ack p95 | Subsequent p95 | Poll burst p95 | Verdict vs targets (300/500 ms) |
|---|---:|---:|---:|---:|---|
| HTTP polling (native Bun standalone) | 10 | 131.8 ms | 116.8 ms | 49.2 ms | pass |
| HTTP polling | 25 | 183.6 ms | 190.3 ms | 119.7 ms | pass |
| HTTP polling | 50 | 461.5 ms | 379.7 ms | 247.3 ms | ack fails |
| HTTP polling | 100 | 503.1 ms | 450.4 ms | 263.0 ms | ack fails, poll passes |
| SSE + HTTP prototype | 100 (reconnect) | 375 ms | 688 ms | 264 ms | ack passes barely; **SSE propagation 683 ms FAILS 500 ms** |
| SSE + HTTP | 100 (full workflow) | 978 ms | 675 ms | 454 ms | both fail |
| SSE + HTTP | 150 | 1,369 ms | 738 ms | 527 ms | all fail |

Additional constraints recorded there: those trees polled at 5 s cadence
(500 ms propagation impossible by design at that interval; THIS lineage
polls 1–1.5 s, so propagation ≤500 ms is architecturally reachable); their
host was shared/busy (45 % CPU during runs); server RSS ≈ 142–280 MB;
builds peak ~1.3 GB RSS. Conclusion unchanged: **stay on polling; SSE only
as a measured fallback**; THIS tree must run its own campaign (the numbers
above are a different codebase generation).

## 11. Working-app cutover

The orphaned pre-remediation standalone on :3000 was replaced by the
hardened build (PID recycled; logs tee to server.log). The owner's browser
session survived (sessions are DB rows; owner sessions are not revoked by
any R1/R2 change). Smoke: door 200, landing 200 in ~52 ms.
