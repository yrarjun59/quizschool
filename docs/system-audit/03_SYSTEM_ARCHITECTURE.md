# 03 — System Architecture (reconstructed from code, not theory)

## 1. System context

```mermaid
flowchart LR
  subgraph Venue LAN (no internet)
    H[Host/owner browser<br/>/events workspace] -->|poll 2s + commands| S
    D1[D1..Dn school desks<br/>/join /lobby] -->|poll 1-1.5s, heartbeat 5s| S
    PJ[Projector /display<br/>unauthenticated] -->|poll 1s| S
    BB[Code billboard /access-codes] -->|poll 2s| S
    S[Next.js 16 server :3000<br/>standalone or dev]
    S --> DB[(SQLite WAL<br/>db/custom.db)]
    S --> M[(storage/media/<eventId>/<br/>private, magic-byte checked)]
  end
```

One machine, one process, one DB file. Screens differ only by role-filtered
snapshots: unauthenticated callers get presenter-safe public views on
`/normal`, `/quick` and `/api/competitions/[id]`.

## 2. Application architecture

```mermaid
flowchart TD
  subgraph Pages (client components)
    P1[landing / login / join / lobby]
    P2[events workspace: Setup Launch Schools Rules Bank Console Results]
    P3[display / access-codes / results / news / admin]
  end
  subgraph API route handlers (28 files)
    R1[auth: login logout door]
    R2[competitions CRUD + per-event: launch normal quick commands<br/>schools codes devices authoring ruleset pack results media news stats]
    R3[join / site / users / admin.health / admin.audit / media :id / public.results]
  end
  subgraph Domain (framework-independent, src/lib/server)
    D1[competition.ts: seat model, lifecycle, checklist, commands]
    D2[normal-engine.ts: turn machine, verdicts, pass chains, timers]
    D3[quick-engine.ts: permutations, deadline, submit mutex]
    D4[ruleset.ts + rule-packs.ts: gate fields, STANDARD_POLICY, scoring law]
    D5[access-codes.ts + event-users.ts: codes, leases, registry]
    D6[results.ts: ledger aggregation, releases, corrections, CSV]
    D7[authoring.ts + question-pack.ts + media.ts + news.ts + site-content.ts + stats.ts + audit-admin.ts]
    D8[auth.ts + receipts.ts + db.ts]
  end
  P1 & P2 & P3 --> R1 & R2 & R3
  R2 --> D1 & D2 & D3 & D4 & D5 & D6 & D7
  R1 & R3 --> D8
  D1 & D2 & D3 & D4 & D5 & D6 & D7 --> DB[(Prisma -> SQLite)]
```

## 3. State-management architecture

- **Server-authoritative state**: every gameplay fact is a DB row
  (`NormalTurn`, `NormalAttempt`, `QuickRun`, `QuickAssignment`,
  `QuickResponse`, `ScoreFact`). Clients hold no gameplay state; a refresh
  or reconnect resyncs from the snapshot.
- **Optimistic concurrency**: `Competition.version` (and module `revision`)
  increments on mutation; commands carry `expectedRevision` → 409.
- **Idempotency**: every mutating POST carries `requestId`; receipts in
  `CommandReceipt` (payload-hash guarded) replay the original result.
- **Timers**: `answerDeadline` / Quick `deadline` are wall-clock stamps; the
  timeout sweep runs opportunistically inside staff snapshot polls
  (`sweepTimeouts`, module-active only; paused timers frozen via
  `pausedRemainingMs`).

## 4. Communication & synchronization

| Surface | Endpoint(s) | Cadence |
|---|---|---|
| Host workspace | `/api/competitions/[id]` + `/launch` | 2 s |
| Cockpits | `/normal`, `/quick` | 1 s |
| Participant desk | snapshot 1.5 s + `/normal` 1 s + `/quick` 1 s + heartbeat POST 5 s | |
| Projector | `/normal`, `/quick` (public views) | 1 s |
| Codes billboard | `/codes` | 2 s |
| Device registry | `/devices` | 2.5 s |

All same-origin. Jitter ±20 %, hidden-tab idle 8 s, 401 backoff 30 s. No
WebSocket/SSE exists in this lineage (the previous migration's SSE prototype
lives only in the SDisk tree).

## 5. Deployment & backup architecture

- dev: `bun run dev` (Turbopack, :3000, tees dev.log) — rehearsal.
- event: `bun run build` → standalone output (`.next/standalone` + copied
  static/public) → `bun run start` (binds all interfaces, :3000,
  tees server.log).
- Backups: cold 3-file copy (db + `-wal` + `-shm`) with server stopped, or
  hot `VACUUM INTO` via `bun:sqlite`; media folder + `.env` alongside.
- No Docker, no reverse proxy required (Caddyfile is sandbox residue);
  `PUBLIC_ORIGIN` only behind a TLS proxy.

## 6. Coupling assessment

Modular monolith **confirmed**: engines import only `db` + ruleset; pages
never touch engines directly. The two pragmatic couplings: (a) launch route
embeds module-parking logic inline, (b) `Competition.version` is both the
optimistic-lock token and the public "revision" clients ack — conflating
event-shape changes with gameplay revisions (harmless but noisy).
Nothing found that would block a future Express/SSE adapter, but nothing
measured demands one either (ADR-03).
