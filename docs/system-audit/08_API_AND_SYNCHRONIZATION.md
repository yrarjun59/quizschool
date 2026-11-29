# 08 — API Inventory & Synchronization Audit

## 1. Route inventory + auth matrix (verified by read; ✓ = present)

| Route (method) | sameOrigin | Session | Role gate | Notes |
|---|---|---|---|---|
| POST /api/auth/login | ✓ | — | OWNER/STAFF only + seat lock | throttle 5/5min; via-token path |
| POST /api/auth/logout | ✓ | ✓ | sign-out lock while running | typed-phrase is UI; server enforces EVENT_RUNNING |
| GET /api/auth/door | — | optional | public | boolean hostActive/me, no-store |
| GET/POST /api/competitions | ✓(POST) | ✓ | admin list-all / member scope | create = admin; auto code + 7 rounds |
| GET/PATCH/DELETE /api/competitions/[id] | ✓(mut) | ✓ | member; public view anon | public view strips leases/roles |
| …/[id]/launch GET/POST | ✓ | ✓ | HOST/OWNER | 13 ops; receipts; mode isolation inline |
| …/[id]/normal GET/POST | ✓(POST) | GET public ✓ | host cmds / school select+trigger / judge recommend | receipts; version bump even on replay (F-11) |
| …/[id]/quick GET/POST | ✓(POST) | GET public ✓ | host cmds; **school submit = membership only** | **no lease check (F-02)** |
| …/[id]/commands POST | ✓ | ✓ | per-command (setApprovals OWNER-only) | setReady lease-bound; focusEvent lease+toggle gated |
| …/[id]/schools GET/POST/PATCH/DELETE | ✓ | ✓ | HOST/OWNER | import ≤200; no manual add (MANUAL_ADD_DISABLED) |
| …/[id]/codes GET/POST | ✓ | ✓ | HOST/OWNER (+PRESENTER read) | generate/issue/extend; sheet shows codePlain |
| …/[id]/devices GET/POST | ✓ | ✓ | staff/host | rename/approve/revoke/extend |
| …/[id]/authoring GET/POST | ✓ | ✓ | HOST/OWNER (judge read bank) | **zero audit calls (F-05b)** |
| …/[id]/ruleset GET/POST | ✓ | ✓ | staff write / owner approve+confirmBook | applyPack/writeValues/transition/confirmBook |
| …/[id]/pack GET/POST | ✓ | ✓ | HOST/OWNER | confidential export; preview/commit |
| …/[id]/results GET/POST | ✓(POST) | GET public via ?public=1 | staff full; POST HOST/OWNER | csv staff-only |
| …/[id]/media GET/POST | ✓(POST) | ✓ | staff upload; **member read (any role)** | future-question media reachable by id (F-12) |
| …/[id]/news CRUD, …/stats | ✓ | ✓ | staff / member-scoped | |
| POST /api/join | ✓ | — | public (throttle 10/min ip+code4) | leave flow; atomic claim |
| GET /api/join (+?code=) | — | — | public | **preview unthrottled** (F-13) |
| GET /api/media/[id] | — | ✓ | member of owning event | Range 206; nosniff; private cache |
| GET/PUT /api/site | ✓(PUT) | ✓ | admin | bilingual validation |
| GET/POST/PATCH/DELETE /api/users | ✓ | ✓ | admin | password reset + loginToken rotate |
| GET /api/admin/health, /api/admin/audit | ✓ | ✓ | admin | |
| GET /api/public/results | — | — | public released only | |
| GET /api (stub) | — | — | — | hello-world vestige (G-13) |
| GET …/[id]/questions (legacy) | — | ✓ | inline staff check ✓ | superseded by authoring; kept |

Unauthenticated-exposed data: public event snapshot (lifecycle, school
codes/names/readiness), public normal/quick aggregate snapshots, released
results, site content, joinable-events list, code PREVIEW (school name +
status per guessed code). All deliberate projector/landing requirements;
none leak answers/keys.

## 2. Synchronization behaviour (measured from code)

- Client cadence: cockpits/desks/projector 1 s; workspace/launch 2 s;
  devices 2.5 s; codes 5 s; heartbeat 5 s; hidden tab → 8 s idle; ±20 %
  jitter; 401 → 30 s backoff (`poll-rhythm.ts`, 6 unit tests).
- Per focused desk: snapshot(1.5 s) + normal(1 s) + quick(1 s) + heartbeat
  (5 s) ≈ **2.87 req/s**, each authenticated → **2.87 AuthSession UPDATEs/s
  per desk** (F-07). At 100 desks ≈ 287 small writes/s against a
  single-writer SQLite with busy_timeout 15 s — queueing latency is the
  first thing the local load campaign must measure (see 11).
- Snapshots carry `serverNow`; clients offset-correct and render locally.
- Revision handling: `Competition.version` bumps on every mutation **and on
  every replayed command** (normal route bumps unconditionally post-receipt)
  — harmless but inflates conflicts (F-11).
- No conditional GETs (ETag/If-None-Match) — every poll returns a full
  snapshot (O(schools) JSON ≈ 30–60 KB at 100 schools; CAPACITY math holds
  for wired LAN).

## 3. Command envelope contract

All mutations: `{ requestId, expectedRevision?, payload:{command|op,…} }`
→ `{ ok, requestId, replayed?, newVersion?, data }` or
`{ error: { code, message } }`. Receipts keyed (competitionId, requestId)
+ payload-hash conflict 409 REQUEST_ID_REUSE. Engines throw DomainError
(code, message, status) mapped by routes; unknown errors → generic 500
(no stack leakage; console.error only).
