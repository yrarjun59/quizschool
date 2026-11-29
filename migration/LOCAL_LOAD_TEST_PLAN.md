# QuizSchool — Local Load Test Plan (LAN capacity campaign)

**Status: PREPARED — NOT EXECUTED in the GLM sandbox** (its 2 vCPU / 4 GB
container cannot safely host participant load, per the QA protocol §18
Phase L). Execute this plan on the **migration target hardware**, on your
LAN, after `POST_MIGRATION_TEST_PLAN.md` has fully passed.

**The rule this plan enforces:** *never claim the system supports 100+
participants until these tests have actually been executed successfully on
the target environment.* Until the campaign passes a stage, participant
capacity is **UNVERIFIED** — say so if anyone asks.

## 1. The tool: `tests/local-only/lan-load.mjs`

A dependency-free (node:`fetch` only) staged load generator that speaks the
app's real protocol — protocol-level HTTP clients, **not** 100 browser
instances, exactly as the protocol requires. What one run does:

1. Signs in as an admin and creates an isolated `QA-LOAD-*` event
   (auto-deleted in `finally`, even on failure).
2. Imports N schools, generates bound join codes, publishes a Rapid bank,
   writes + approves a ruleset, forces launch approvals.
3. **Join storm:** all N schools redeem their codes concurrently.
4. **Play phase:** every school polls the Rapid snapshot every ~1–1.4 s
   (like the real lobby), submits one answer per question with human-ish
   jitter; a configurable fraction (default 10 %) disconnects/reconnects
   mid-run (reconnection storm + churn).
5. Finishes the run, verifies score consistency, prints a JSON summary,
   deletes the event.

Defaults: 10 Rapid questions, 60 s round, 10 % churn. Abort thresholds
built in: error rate > 5 % or submit p99 > 5 s aborts the play phase and
still cleans up.

## 2. Campaign — staged increases, one at a time

Run on a **workstation that can reach the LAN server** (or on the server
itself — but a second machine is more realistic; the traffic then crosses
the same Wi-Fi/switch the participants will):

```bash
# server running in PRODUCTION mode on the LAN machine:
#   bun run build && bun run start

BASE=http://192.168.1.20:3000          # your server's LAN IP
PW='<the owner password>'              # admin account (default seed: owner/Barna2026 — use the real one)

bun tests/local-only/lan-load.mjs --base $BASE --schools 10   --admin owner --password "$PW"
# ...watch server health (§4), let it clean up, THEN:
bun tests/local-only/lan-load.mjs --base $BASE --schools 25   --admin owner --password "$PW"
bun tests/local-only/lan-load.mjs --base $BASE --schools 50   --admin owner --password "$PW"
bun tests/local-only/lan-load.mjs --base $BASE --schools 100  --admin owner --password "$PW"
bun tests/local-only/lan-load.mjs --base $BASE --schools 125  --admin owner --password "$PW"
bun tests/local-only/lan-load.mjs --base $BASE --schools 150  --admin owner --password "$PW"
```

Useful flags (defaults in parentheses): `--event QA-LOAD-1` (auto-timestamped),
`--rapidQuestions 10`, `--rapidSeconds 60`, `--churn 0.1`,
`--abortErrorRate 0.05`, `--abortP99 5000`. `--schools` is capped at 200.

**Between stages:** confirm the previous event was deleted (`/events`
shows no `QA-LOAD-*` leftovers), confirm server health returned to baseline,
wait ~1 min for connections/memory to settle. One stage at a time — never
launch the next while the previous is running.

Also per protocol §18: run at least one stage **with the host console and
projector open alongside the load** (open `/host` and `/display` on the
server/second screen during the 50-school stage, say) — one host and
projector must coexist with participant load.

## 3. Metrics to record per stage

The script prints, on completion:

```
===== LAN LOAD SUMMARY =====
{ "totalRequests": …, "errorRate": …,
  "join_p50_ms": …, "join_p95_ms": …, "join_p99_ms": …,
  "poll_p50_ms": …, "poll_p95_ms": …, "poll_p99_ms": …,
  "submit_p50_ms": …, "submit_p95_ms": …, "submit_p99_ms": …,
  "schools": …, "scoredSchools": …, "finishStatus": … }
```

Copy that JSON verbatim into a results log (one file per stage, e.g.
`logs/load-2026-XX-XX-50schools.json` on the server, or your own notes).
Record alongside it: date/time, server hardware, wired vs Wi-Fi, stage size,
and the §4 observations.

Additionally, from the server side (see `tests/local-only/README.md`):
count **duplicate-answer rejections** in `server.log` for the run window —
the API correctly rejects duplicate submissions with 409; those 409s are
*good* (idempotency working), but a duplicate being **accepted** (scored
twice) is an integrity failure that fails the stage.

## 4. Server-side observation (while a stage runs)

Every ~30 s during each stage, from an admin session on the server machine:

- **`GET /api/admin/health`** — the app's own process/DB/device/error-rate
  snapshot (this is the built-in health endpoint; polling it from a signed-in
  admin browser or curl with the session cookie is fine).
- **Memory / CPU** of the server process:
  - Linux/macOS: `top -pid <pid>` or `htop`; find the pid with
    `pgrep -f 'standalone/server.js'`
  - Watch for: memory climbing monotonically across the stage (leak
    suspicion), CPU pinned at 100 % while latencies rise (saturation).
- **Disk:** WAL file (`db/custom.db-wal`) should stay modest; if it grows
  unboundedly during a run, note it.

## 5. Stop conditions

Abort the campaign (Ctrl-C the script is safe — it cleans up in `finally`;
also stop the current stage if) any of:

- The script's own auto-abort fires (error rate > 5 % or submit p99 > 5 s).
- `/api/admin/health` degrades or errors.
- Available memory on the server drops below ~500 MB.
- Latencies double from the previous stage at the same concurrency.
- Any participant-integrity anomaly: a school missing from score rows, a
  duplicate-accepted answer, inconsistent final scores.

A stopped stage is a **finding**, not a failure of the plan: record the
numbers, the stage size becomes your measured ceiling (minus margin).

## 6. Acceptance criteria — "supports N participants"

A stage size N may be claimed only when ALL of:

1. **Join success 100 %** — `schools` in the summary equals N (every code
   redemption succeeded).
2. **Zero duplicate-accepted answers** — 409 rejections are fine; no answer
   counted twice (verify score rows + server log).
3. **Score consistency** — every connected school has a score row
   (`scoredSchools` ≈ N; churners reconnect and still score).
4. **Submit p99 < 1 s** on your LAN hardware.
5. **Clean delete** — the `QA-LOAD-*` event deletes without error and leaves
   no orphans.
6. Server health stayed within bounds (§5) throughout, and memory returns to
   baseline after the stage (no leak).

Claim conservatively: if 150 passed but 125 was the last stage where all six
criteria held with margin, claim 125 (or 100 with a safety margin for
event-day variance: real humans poll unevenly, open extra tabs, and their
devices are slower than the load machine).

## 7. Reliability drills around the campaign

Run these once, at a mid-tier stage (e.g. 25 or 50 schools), from
`tests/local-only/README.md`:

1. **Server restart mid-load** — start a stage, `Ctrl-C` the *server*
   mid-run, restart it (`bun run start`), watch a participant client
   recover its state (authoritative state lives in SQLite, not memory).
   Pass: clients recover, no lost accepted answers, the run can finish.
2. **DB restore** — stop the server; copy the db trio; restore to a second
   machine (or a scratch directory with a scratch `.env`); boot
   `bun .next/standalone/server.js` against it. Pass: same events visible.
   Full procedure: `BACKUP_RESTORE_GUIDE.md`.
3. **Router / access-point interruption** (manual, protocol §18) — during a
   stage, physically toggle the Wi-Fi AP (or unplug the participant-side
   switch port). Observe a real browser client's **ConnectionPill**: goes
   offline → auto-recovers when the AP returns → re-syncs to current state
   (question, timer, already-submitted answer preserved). Pass: recovery
   requires no manual refresh, or at most one; no score corruption.
4. **Extended session / leak check** — let one stage's server run idle for
   ~30 min after completion; memory should be flat or down from peak. For a
   true extended-competition soak, re-run the 60 s stage with
   `--rapidSeconds 600` once at your claimed capacity.

## 8. Reporting

When done, write `logs/LOAD_TEST_REPORT-<date>.md` on the server (or your
records): per stage — the JSON summary, health observations, pass/fail
against §6, and the final claimed capacity with the margin you applied.
Update any operator documentation that mentions capacity, and never let a
future claim drift above what was measured.
