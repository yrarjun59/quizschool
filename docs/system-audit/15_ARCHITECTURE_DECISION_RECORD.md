# 15 — Architecture Decision Record

Context: this export continues the GLM Web lineage (Batch 18). A parallel
migration effort (SDisk, Nov 27) already walked the architecture question
for an older export and the owner approved Option A there. Evidence is
re-assessed here for THIS tree.

## ADR-01 — Retain Next.js standalone (App Router + route handlers)

**Decision: retain.** Evidence: build proven here (exit 0, all routes,
standalone boots in ~1 s, landing 59 ms); 28 route handlers + domain layer
are integrated; UI is client-component React that does not depend on server
components (pages are `"use client"`); the domain layer is
framework-independent (`src/lib/server/*` imports only db + ruleset), so an
Express adapter would be mechanical — but would rebuild auth cookies, static
serving, page routing and ops for zero measured benefit. The previous
migration reached the same conclusion and the owner approved it.
`typescript.ignoreBuildErrors` should be removed as part of hardening
(F-13), which is a config change, not an architecture one.

## ADR-02 — Runtime: bun

**Decision: keep bun as the documented runtime.** `bun test` runs the whole
suite; scripts/seed/reset are bun-first; `bun:sqlite` powers the documented
hot-backup one-liner; install is one command. Node 20.20.2 exists on this
machine and the docs claim Node compatibility, but nothing here was verified
under Node — switching runtimes pre-event buys nothing. One flag: a
historical ~3 GB OOM under `bun run start` (Batch 07, sandbox) — watch RSS
during the soak; the recorded mitigation (`node --max-old-space-size=1200
.next/standalone/server.js`) remains available without any code change.

## ADR-03 — Transport: keep HTTP polling; no SSE/Socket.IO now

**Decision: retain polling.** The only latency measurements in the project's
history (SDisk tree) showed polling burst p95 264–454 ms vs their SSE
prototype 683–963 ms end-to-end at 100 devices — SSE measured WORSE and
failed their 300/500 ms gates. The workload is 60–310 small JSON reads/s
(analytically trivial for one Node process) and correctness rests on
durable receipts + snapshots, not on push. If the local campaign misses the
propagation target, SSE is the designated fallback candidate (lighter than
Socket.IO, same-origin, no new dependency) — decide then, with data. Do not
implement a transport migration during remediation of F-01..F-03.

## ADR-04 — Database: SQLite WAL via Prisma, db push → adopt versioned migrations

**Decision: keep SQLite/Prisma; adopt `prisma migrate` with a baseline.**
Single-venue, single-writer, whole-state-in-one-file is exactly the right
shape (backup = file copy; restart = re-open). WAL + busy_timeout +
serialized quick-writes are correct. The gap is process: no migration
history (F-13) — adopt the documented baseline procedure
(MIGRATION_GUIDE §6) at the next schema change, never mixing push+migrate
for the same change. PostgreSQL/Redis/microservices: no measured need; keep
out.

## ADR-05 — Docker / extra infrastructure: none

**Decision: none.** One process binds one port and reads one file; the
deployment surface (bun + repo + .env + db + storage/) is already the
minimum. Docker would add image hygiene problems (SQLite-in-container data
volume) for zero benefit on a venue laptop. The SDisk effort likewise
suspended Docker as optional and never needed it.

## ADR-06 — Single-admin seat model

**Decision: keep.** It is the product's core operating model (one human
runs the show), regression-covered, and the seat lock/typed sign-out are
consistent everywhere. If a second operator is ever needed, the judge role
already carries the scoped pattern — that's a product decision (17_OPEN),
not an architecture change.
