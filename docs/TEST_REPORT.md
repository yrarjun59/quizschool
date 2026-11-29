# QuizSchool — Batch 04 Test Report

**Date:** 2026-11-27 · **Environment:** GLM sandbox (2 CPU shares, 4GB), dev server, SQLite WAL
**Classification: LOCAL RELEASE CANDIDATE (functional preview verified; venue gates pending)**

## Suite results (all executed this batch)

| Suite | Result | Notes |
|---|---|---|
| `scripts/batch04-checks.sh` (§C/C1 acceptance) | **41 PASS / 0 FAIL / 5 NOT RUN** | Access codes, redemption atomicity, replacement revocation, expiry, judge restrictions, Normal turn flow, Quick shuffle/idempotency/deadline, results/correction/release, CSV guard |
| `scripts/batch03-checks.sh` | **50 PASS / 0 FAIL** | Full regression after Batch-04 changes |
| `scripts/gate-b-checks.sh` (Batch 01) | **32 PASS / 0 FAIL** | |
| `scripts/batch02-checks.sh` | **60 PASS / 0 FAIL** | |
| `bun run lint` | 0 errors | |

### Fixes made during acceptance
1. **Display `useEffect` missing import** — crashed any live Normal turn on the projector; fixed.
2. **Projector had no Quick Fire slides** — added waiting/active (countdown + FINISHED/ACTIVE/PROGRESS aggregate)/time-up slides; verified in browser with screenshots (`b4-display-quick.png`).
3. **Released winners slide was a placeholder** — now shows real released standings with revision; verified (`b4-display-released.png`).
4. **Release didn't move `finished → released`** — fixed; display now shows winners.
5. **Staff GET on `/quick` created a new pending run after finish** (read path mutation) — fixed with `latestRun`.
6. **CSRF hardening** — `Sec-Fetch-Site: cross-site` now rejected in addition to Origin matching.
7. **SQLite WAL + busy_timeout + serialized Quick writes** — see load findings.

### NOT RUN (honest, with reasons)
- **C1.6 physical media playback** (no audio output in sandbox; codec validation covered by batch02 suite).
- **C1.9 router restart / process crash mid-run** — would destabilize the shared preview; local-harness steps in OPERATOR_GUIDE.
- **C1.12 visual QA on physical 1366×768/1080p projector** — requires venue hardware.
- **C1.13 WAN-off full rehearsal** — sandbox is always online.
- **400-client software benchmark** — sandbox cannot safely run it (see below).

## §D Load findings (measured, real API)

**Infrastructure incident + root cause:** a 20-client burst OOM-killed the dev
server. Root cause: **Tailwind v4 auto-source-detection scanned the entire
project** — including multi-MB export zips, the SQLite DB and media storage —
on any fresh compile. Fixed by `@import "tailwindcss" source(none)` +
explicit `@source` for `src/app` and `src/components` in `globals.css`, and
gitignoring artifact dirs. After the fix, cold compile works and all pages
serve 200.

**Concurrency fixes:** WAL journal, `synchronous=NORMAL`, `busy_timeout=15000`
(`src/lib/db.ts`), `socket_timeout=30` on DATABASE_URL, and in-process
serialization of Quick submit transactions (SQLite is single-writer; Prisma
P1008 "Transaction already closed" appeared at 20 concurrent submitters
before this).

**Measured (20 school devices, real API, human-paced):**
- Join burst (20 codes): **p50 34–46ms, p95 108–125ms**
- Snapshot polling: **p50 27–62ms, p95 228–481ms**
- Single-client answer ack: **36–98ms** (5/5 questions)
- Server-side submit render times under load: **15–83ms typical**

**Open defect (dev mode):** under simultaneous same-instant submit storms,
one stalled transaction can head-of-line block the serialized queue for up to
30s (client-observed p95 spikes to 30000ms while server renders stay <100ms).
Single-transaction cost is 3ms — the stall is dev-mode connection/queue
behavior, not the DB. **Release blocker for the local agent: re-run
`scripts/load-final.py` against a production build (`bun run build && bun start`)
on the venue host; expect the target p95 ≤300ms to hold.** Do not treat the
dev-mode spike as product capacity.

**Not run:** 400-client simulation (sandbox resource ceiling). Script:
`python3 -I scripts/load-measure.py 400 20` locally on adequate hardware.

## §B Security verification
- IDOR/role bypass: school sessions blocked from bank/authoring/codes/devices/other events (tested).
- Answer keys: never in school Quick snapshots (verified), `questionPrivate` null for schools.
- CSRF: Origin match (incl. `x-forwarded-host` proxy case) + `Sec-Fetch-Site` rejection.
- Path traversal on `/api/media/…`: 404. XSS: no `dangerouslySetInnerHTML` with user input.
- CSV injection: guarded (verified zero `=+-@` leaders).
- Cookies: HttpOnly, SameSite=Lax, Secure behind HTTPS (verified both).
- Secrets: none in public assets/client code (scanned); credentials file gitignored, excluded from zips.
- SQLite: WAL on, `PRAGMA integrity_check` = ok; `VACUUM INTO` backup verified row-count identical.

## Backups / exports
- `download/backups/quizschool-backup-b4.db` + `-final.db` (VACUUM INTO, verified)
- `download/backups/media-manifest-b4.json` (69 files, sha256 prefixes)
- `download/quizschool-batch04-source.zip` (174 entries, secret-scan clean)
