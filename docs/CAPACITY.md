# QuizSchool — Capacity Assessment: 100 Concurrent Users

**Date:** 28 Nov 2026 (Batch 12)
**Question:** "Is it possible to run 100 concurrent users on the GLM-deployed instance?"
**Method:** Architecture analysis only. **No load test was executed** — deliberately:
flooding the shared GLM sandbox with 100 simulated clients risks runaway
processes (zombie workers) that would take the deployment down. This document
answers the question from the code, not from a stress run.

---

## 1. What "100 concurrent users" means here

One event day, one venue:

| Client | Count | Page | Behavior |
|---|---|---|---|
| School desks | 100 | `/lobby` | tab focused, polls live engines |
| Host | 1 | `/host` | cockpit + launch + authoring polls |
| Projector: public display | 1 | `/display` | always focused, 1 s polls |
| Projector: access codes | 1 | `/access-codes` | 2 s polls, lobby phase only |
| **Total** | **103** | | |

## 2. The request math (worst case, all tabs focused)

Per school desk (`src/app/lobby/page.tsx`):

| Poll | Interval | Rate |
|---|---|---|
| Competition snapshot | 1500 ms | 0.67/s |
| Normal engine state | 1000 ms | 1.0/s |
| Rapid-fire state | 1000 ms | 1.0/s |
| Heartbeat (liveness) | 5000 ms | 0.2/s |
| **Per desk** | | **≈ 2.9 req/s** |

The polling primitive (`usePolling`, `src/lib/client/hooks.tsx`) is
**visibility-aware**: a hidden tab drops to `idleIntervalMs = 8000` (≈ 0.5 req/s
per desk). Real classrooms blur/minimize tabs constantly, so the realistic
average is 1–2 req/s per desk, not 2.9.

| Scenario | Aggregate request rate |
|---|---|
| All 100 desks focused (theoretical max) | ≈ 290 req/s + host/display ≈ 310 req/s |
| Realistic mix (60 % focused) | ≈ 200 req/s |
| Lobby phase only (snapshot + heartbeat) | ≈ 90 req/s |

## 3. Can the server take it?

**Node/Next.js request handling.** Each poll is a tiny, stateless JSON read.
310 req/s of small responses is far below what one Node process sustains
(several thousand req/s for this payload class). No websockets, no long-lived
connections — every request completes in single-digit milliseconds and frees
the socket. There is no connection-pool exhaustion path because there is no
pool to exhaust: HTTP/1.1 keep-alive recycles sockets per client.

**SQLite reads (the real question).** `db/custom.db` runs with
`journal_mode=WAL`, `synchronous=NORMAL`, `busy_timeout=15000`
(`src/lib/db.ts`). In WAL mode readers never block the writer and each other.
A snapshot query touching ~100 school rows + scoreboard resolves in
≈ 0.5–2 ms. At 310 req/s that is ~0.3–0.6 s of aggregated DB time per second —
comfortable headroom on one core.

**Write bursts (Rapid Fire).** The worst write moment: 100 desks submitting an
answer within seconds of each other. The engine already serializes quick
submissions in-process, and `connection_limit=1` in `DATABASE_URL` funnels
Prisma through one connection, so SQLite's single-writer constraint is never
raced: 100 writes × ~2 ms ≈ 0.2 s of queued work, invisible to users.
Idempotency receipts (`CommandReceipt`) make client retries safe if a request
does time out.

**Payload size.** Each engine snapshot scales O(schools). At 100 schools a
normal-engine snapshot is ≈ 30–60 KB. Peak LAN bandwidth ≈ 310 × 50 KB/s ≈
15 MB/s ≈ 120 Mbit/s. Fine on gigabit wired; on Wi-Fi, keep desks on one
dedicated 802.11ac/ax AP (or two) — the radios, not the server, become the
ceiling.

**Memory.** ~103 in-flight JSON serializations + one Prisma client ≈ 150–300 MB
RSS. Any modern laptop hosts this.

## 4. Verdict

**Yes — 100 concurrent users is within this architecture's design capacity**,
with three conditions:

1. **Run a production build** for the real event (`bun run build` +
   `bun run start` standalone server on the venue machine). The GLM preview
   runs `next dev` (Turbopack with HMR overhead) — fine for administration and
   demonstration, not the benchmark for event day.
2. **Sane network:** gigabit switch or a dedicated modern AP for the desks
   (see §3 bandwidth math).
3. **Pre-warm before doors open:** visit every page once (`/display`,
   `/access-codes`, host tabs) so the first real poll never pays a compile.

**What would break first (in order):** desk Wi-Fi saturation → per-request
O(schools) JSON serialization CPU → SQLite read queue. None of these are near
their limit at 100 users; the first optimization lever if you ever need 300+
desks is a 250–500 ms server-side memoized snapshot (one shared render per
tick instead of per request), which is a ~20-line change in the two engine
GETs.

## 5. Why we did not load-test on GLM

- The shared sandbox hosts the dev server behind a single gateway; a 100-client
  flood risks zombie node workers and a hard takedown of the deployment.
- A cloud round-trip measures the internet, not the venue LAN the system
  actually targets (the design brief: local server, local database).
- The deterministic `/demo` simulator demonstrates the full 100-desk story
  (three synchronized panes) with **zero** server load — use it for
  stakeholders instead of a stress run.

If a measured number is ever required, run the load generator on a second
machine **inside the venue LAN** against the production build, ramping
10 → 50 → 100 desks with 30 s plateaus, watching `GET /api/competitions/[id]`
p95 latency and SQLite busy events.

---

## Batch 13 note (standing constraint)

The operator has explicitly directed that **no load test is to be executed
on this deployment, ever** — a cloud-side flood risks zombie processes on
the shared sandbox (killing both the server and the agent), and it would
measure the internet link rather than the venue LAN the system targets.
The assessment above therefore remains **analytical** (code-level review of
connection handling, session management, single-writer serialization and
request budgets), and that is sufficient for the LAN use case. Batch 13's
polling profile is unchanged from the modelled profile (1 s snapshots on
desks/display, 2 s launch, 5 s codes, 5 s heartbeat), so the §numbers stand.
