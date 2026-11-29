# QuizSchool — Local Setup & Daily Runbook

Everything an operator needs on their own machine: install from scratch,
run day-to-day, update, and reset between competitions. For the one-time move
out of the GLM sandbox see `MIGRATION_GUIDE.md`; this document assumes you
are already on your own hardware (or are starting fresh from the repo).

## 1. Prerequisites

| Requirement | Details |
|---|---|
| Runtime | **bun ≥ 1.3** (developed/tested on 1.3.14). Node.js 24 can run the server, but every command in the docs uses bun. Install: `curl -fsSL https://bun.sh/install | bash` |
| OS | Any OS bun supports: Linux x64/ARM, macOS (Intel/Apple Silicon), Windows (native or WSL2 — WSL2 recommended for path/networking sanity) |
| Disk | ~1 GB: repo + `node_modules` (~700 MB with Prisma + sharp native packages) + SQLite DB (starts at ~0.5 MB, grows with events/media) |
| RAM | 4 GB minimum for dev + authoring. For participant capacity, RAM is a load-test question — see `LOCAL_LOAD_TEST_PLAN.md` |
| Network | Internet **once** for `bun install` (or use the air-gapped procedure in `OFFLINE_DEPENDENCIES.md` §3). Zero internet at runtime |
| Extras | A browser; `curl` for the health checks. No sqlite3 CLI required (bun's built-in SQLite is used for maintenance) |

## 2. Fresh-install skeleton flow (empty platform)

From a clean checkout/extract of the repo:

```bash
cd <PROJECT>

# 1. Dependencies (postinstall runs `prisma generate` automatically)
bun install

# 2. Environment — then edit .env to set the ABSOLUTE db path on this machine
cp .env.example .env
#   e.g. DATABASE_URL=file:/home/YOU/quizschool/db/custom.db?socket_timeout=30

# 3. Create all tables in a brand-new SQLite file
bun run db:push

# 4. Create the three operator accounts
bun run scripts/seed.ts

# 5. Boot and verify
bun run dev
#   in another terminal / a browser:
curl -s http://localhost:3000/api/site        # JSON site content
curl -s http://localhost:3000/api/auth/door   # {"hostActive":false,...}
```

The result is a **fresh skeleton**: site content at defaults, zero events,
zero schools, zero questions — only the operator accounts exist. Everything
else is created in the app by the operator.

## 3. First login + password hygiene

1. Browse to `http://localhost:3000` → **Staff sign-in** → `/login`.
2. Log in as `owner` / `Barna2026`.
3. **Change the three seeded passwords before the first real event**
   (`owner`, `host1`, `presenter`) via the admin workspace's account
   management. The seed values are public in the repo — treat them as
   bootstrap-only.
4. Note the seat rules you will live with:
   - **Single-admin seat:** one OWNER/STAFF session may be active at a time
     (heartbeat-fresh = seen within the last 120 s). A second login gets
     `409 ADMIN_SEAT_TAKEN`. A closed admin tab frees the seat ~2 min later.
   - **Sign-out is deliberate:** you must type `i take the risk`, and sign-out
     is **blocked while a managed event is running or paused** — finish or
     abort the event first.
   - The PRESENTER account is not an admin seat; it drives public displays.

## 4. Daily runbook

### Start (choose ONE mode — never both at once)

```bash
# Rehearsal / authoring / debugging (Turbopack, hot reload, verbose):
bun run dev          # http://localhost:3000, logs tee'd to ./dev.log

# Event day (fast, no compile latency):
bun run build        # once, after code/config changes
bun run start        # http://<LAN-IP>:3000, logs tee'd to ./server.log
```

### While running

- Health checks (no auth needed):
  - `curl -s http://localhost:3000/api/site` — DB + site content reachable
  - `curl -s http://localhost:3000/api/auth/door` — app up, seat state
- Health check (admin): sign in, then `GET /api/admin/health` — live
  process/DB/device/error-rate snapshot; the same numbers drive the health
  indicators in the admin workspace.
- LAN participants: confirm `http://<LAN-IP>:3000` renders on a participant
  device before handing out codes (full checklist: `MIGRATION_GUIDE.md` §3
  Step 8).

### Stop

- `Ctrl-C` the terminal running `dev`/`start`. That is the entire shutdown
  procedure — state is in SQLite, not memory, so a stop/restart mid-event is
  recoverable (clients re-poll and resume; verified by the restart drill in
  `tests/local-only/README.md`).
- Where the logs live: **`dev.log`** and **`server.log`** in the repo root
  (created by the npm scripts' `tee`). They append across runs — rotate or
  delete them between events if they grow. Prisma query logging is OFF by
  design so credentials/event data stay out of these files (`src/lib/db.ts`).

## 5. Updating the app

```bash
cd <PROJECT>
git pull                      # or re-extract the new source over the folder
bun install                   # picks up dependency changes, regenerates Prisma client
bun run db:push               # applies any schema changes to the existing DB
bun run build                 # rebuild the standalone output
# restart the server if it was running
bun test tests/               # against a RUNNING server on :3000 (see §7)
```

`db:push` is additive-friendly: adding tables/columns keeps existing data.
It is destructive only if the schema removes/renames things — Prisma prints
exactly what it will do; read it before accepting (`--accept-data-loss` is in
the script because of the sandbox's frequent rehearsal resets, not because
routine updates lose data).

## 6. Resetting between competitions

### Option A — data reset (keeps accounts + site content) — the normal path

```bash
bun run scripts/reset-data.ts --confirm
```

What it does (in FK-safe order): deletes **all** competitions/events,
schools, memberships, rounds, questions, categories, rulesets, scores,
turns, quick runs, accesses, device registries/leases, audit logs, news and
**every auth session** (everyone including the admin is signed out). What it
keeps: the three operator accounts (plus any other real accounts you made)
and the admin-edited site content (SiteSetting). Rehearsal/synthetic
`dev-*` school users are removed too.

This is your "fresh skeleton" tool after an event: run it, sign back in,
create the next event. It is also what the sandbox used between QA batches —
same code, same guarantees.

### Option B — total wipe (nuclear)

Deletes literally everything including accounts and site content:

```bash
# server STOPPED first
rm db/custom.db db/custom.db-wal db/custom.db-shm
bun run db:push
bun run scripts/seed.ts
```

Use only when you want zero trace of the previous deployment (e.g. handing
the machine to a different organizer). Everything important should already
be in a backup (see `BACKUP_RESTORE_GUIDE.md`).

## 7. Running the test suite locally

The automated suite is part of daily hygiene after updates:

```bash
# Terminal 1 — server must be RUNNING on :3000 (dev or standalone)
bun run dev        # or: bun run build && bun run start

# Terminal 2
bun test tests/    # expect: 70 pass / 0 fail across 4 files (~30–60 s)
```

The suite covers engine unit tests + API integration full-flows + polling
sync. It creates its own `QA-*` prefixed events and cleans up after itself —
it never touches your real events, but it does share the database, so don't
run it mid-competition.

Finer-grained commands (same requirement — server on :3000):

```bash
bun run test:unit   # engine + unit only
bun run test:api    # integration + realtime only
bun run lint        # eslint, zero warnings expected
```

## 8. Where things live (map)

| Path | Contents |
|---|---|
| `db/custom.db` (+`-wal`, `-shm`) | The entire business database (SQLite, WAL mode; pragmas set at runtime by `src/lib/db.ts`) |
| `storage/media/<competitionId>/` | Uploaded question media, per event |
| `dev.log` / `server.log` | Tee'd server output (repo root) |
| `.env` | Your machine's config (git-ignored) |
| `logs/` | QA/deploy evidence archives + checkpoint tarballs (see `CHECKPOINT_MANIFEST.md`) |
| `docs/` | `OPERATOR_GUIDE.md` (event-day run book), `QUESTION_PACK_FORMAT.md` (import schema v1), `DEVLOG.md`, `CAPACITY.md`, … |
| `tests/local-only/` | LAN load test + recovery drills — **local hardware only** |
