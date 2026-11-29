# 11 — Performance & Scalability Assessment

Status: **no load evidence exists in this lineage.** Everything below is
code-level analysis + the previous migration's measurements (different tree,
lower weight — indicative only). Per the brief: no fabricated numbers; the
capacity claim stays UNVERIFIED until the local campaign runs.

## 1. Request math at 100 desks (from code, CAPACITY.md model re-checked)

| Poll | Interval | Rate/desk |
|---|---|---|
| competition snapshot | 1.5 s | 0.67 |
| normal engine | 1 s | 1.0 |
| quick engine | 1 s | 1.0 |
| heartbeat POST | 5 s | 0.2 |
| **total** | | **≈ 2.9 req/s** |

All authenticated ⇒ **each request also writes AuthSession** (F-07). At 100
desks ≈ 290 req/s ≈ 290 tiny UPDATEs/s + gameplay writes on a single SQLite
writer. Reads run under WAL (readers don't block the writer), but the
session UPDATEs themselves ARE writes — they queue behind each other and
behind verdict/submit transactions (busy_timeout 15 s masks contention up to
the point latency bleeds). **This is the first thing the load campaign must
measure**; if it hurts, the fix is small (throttle lastSeen updates to ≥5 s
per session, or move presence to the existing heartbeat path only).

Also O(schools) per snapshot: normalSnapshot loads ALL ScoreFacts +
all schools each call (fine at 100 schools × few hundred facts; the
documented memoization lever exists if ever needed).

## 2. Write-burst behaviour (Rapid submit storm)

In-process mutex (`qsQuickSubmitChain`) serializes submit transactions:
~2–5 ms each ⇒ a 100-school simultaneous answer burst drains in ~0.2–0.5 s.
Deadline checked at ingress (receipt time preserved) — queued submits keep
their onTime status. This matches SRS FR-014 and is the design's strongest
part. Dev-mode caveat (TEST_REPORT §D): dev-mode connection queueing showed
30 s head-of-line spikes under same-instant storms — re-verify against the
production build only; do not treat dev spikes as capacity.

## 3. Previous migration's measurements (SDisk tree — REFERENCE ONLY)

Their SSE-opt-in build at 100 devices: answer-ack p95 375–978 ms, SSE
propagation p95 683–963 ms (FAILED their 300/500 ms targets); polling-burst
p95 264–454 ms (passed). Their conclusion: polling ≤ ~454 ms p95, SSE worse.
Different tree, but the only empirical data point in the project's history
— it supports keeping polling (ADR-03) and predicts this stack can plausibly
meet propagation ≤500 ms on wired LAN while answer-ack ≤300 ms is at risk
and must be measured here, on the production build, with independent
session-cookie clients.

## 4. Provisional acceptance targets (owner's, from the brief)

- Answer ack p95 ≤ 300 ms — **unknown**; previous data suggests borderline
- State propagation p95 ≤ 500 ms — plausible (polling burst 264–454 ms there)
- Countdown skew p95 ≤ 250 ms — display-side; needs browser sampling
- Recovery p95 ≤ 3 s — polling resync design supports it; unmeasured
- Zero lost/duplicate answers — guaranteed by idempotency + DB uniques at
  the logic level; verified only for ≤5-client scale
- 120-minute continuous operation — never tested anywhere (soak missing)

## 5. Required test plan (blocked only on owner go + seat window)

The staged campaign must be **rebuilt** (original `tests/local-only/` never
exported — G-10) against the ACTUAL HTTP API: independent cookie jars per
simulated school, real polling cadence/jitter, staged 2→10→25→50→100(→150)
with 10 % churn/reconnects, production build on the target host, host+projector
open concurrently, JSON summaries per stage (join/poll/submit p50/p95/p99),
server health + memory + WAL watch, abort thresholds (error >5 %, submit
p99 >5 s), integrity oracles (score recomputation, duplicate-accept scan),
then a 120-minute soak at the claimed stage. Physical Wi-Fi capacity is a
separate venue-phase question (Phase D of the master prompt) — simulation
cannot certify radios.

## 6. Resource profile (static)

RAM: one Next process ~150–300 MB RSS (+ Prisma); disk: repo + node_modules
~700 MB + DB (MB-scale); CPU: two cores comfortably serve the read load;
event-day mode = standalone build (dev mode is not the benchmark — F-class
deploy audit). Older Batch-07 note: one ~3 GB OOM under `bun run start` in
the sandbox; mitigation on record (`node --max-old-space-size=1200`).
Watch memory during the soak.
