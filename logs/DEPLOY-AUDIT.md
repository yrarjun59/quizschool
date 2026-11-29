# Deployment Audit — Public Deploy Failure

- Date: 2025-11-28
- Trigger: user reported that deploying the app publicly failed
- Method: reproduced the failure locally by running the exact deploy pipeline
  (`bun run build` → standalone output → `bun .next/standalone/server.js`),
  captured every attempt to its own log file in `logs/`.

## Log files in this folder (kept separate, as requested)

| File | Contents |
|---|---|
| `deploy-build-attempt-01.log` | First repro of the failure (exit 1) — the raw evidence |
| `deploy-build-attempt-02.log` | Build after fix 1 (exit 0) |
| `deploy-build-attempt-03-FINAL.log` | Final clean build (exit 0) |
| `deploy-standalone-verify.log` | Production server boot + real traffic verification |
| `deploy-lint.log` | ESLint after fixes (exit 0) |

## Root cause of the failure (fatal)

**F1 — Missing export `NextBatchBadge`** (`exit code 1`)
- `src/app/design/page.tsx:5` imported `NextBatchBadge` from `@/components/states`,
  but that export had been removed from `states.tsx` in an earlier batch.
- Why dev worked but deploy failed: `next dev` (Turbopack) compiles pages lazily —
  the `/design` showcase page was never visited, so nothing surfaced. `next build`
  compiles **every** route, so the stale import aborted the whole build, and the
  `build` script's standalone copy steps never ran → no deployable artifact.
- Fix (quick, no logic changes): restored a `NextBatchBadge` pill component in
  `src/components/states.tsx` matching the design system (used 4× on `/design`).

## Additional landmines found during the audit (would break the NEXT deploy)

**F2 — `.env` is git-ignored AND contains an absolute sandbox path**
- `.env` had `DATABASE_URL=file:/home/z/my-project/db/custom.db`.
- Deploying from git to any other machine = no `.env` at all → Prisma crash
  (`Environment variable not found: DATABASE_URL`), or a path that doesn't exist.
- Fixes:
  - Added `.env.example` documenting the correct absolute-path convention.
  - Added a runtime shim in `src/lib/db.ts`: relative `file:` URLs are resolved
    against the project working directory, so the same `.env` works in dev,
    standalone production, and on any deploy machine.

**F3 — No `postinstall` Prisma generation**
- On a fresh deploy machine, `bun install` without `prisma generate` fails the
  build or crashes at runtime (`PrismaClient did not initialize yet`).
- Fix: added `"postinstall": "prisma generate"` to `package.json`.

**F4 — SQLite WAL sidecar files tracked in git**
- `db/custom.db-shm` / `-wal` are machine-local; committing them causes lock
  corruption conflicts between machines.
- Fix: added both to `.gitignore`.

## Verification (all passing)

1. `bun run build` → exit 0 (`deploy-build-attempt-03-FINAL.log`)
2. Standalone production server booted in 85 ms on a test port and served:
   - `GET /` → 200
   - `GET /api/site` → 200 with real DB content (hero text)
   - `GET /login` → 200
3. `bun run lint` → exit 0
4. Dev server restarted on port 3000 → `GET /` and `GET /api/site` → 200

## Runbook — deploying publicly (follow in order)

```bash
# 1. on the deploy machine, after cloning/uploading the project
cp .env.example .env
#    then edit .env: set the ABSOLUTE path of db/custom.db on that machine
bun install                    # postinstall runs prisma generate automatically
bun run db:push                # create schema (fresh machine) — or copy db/custom.db
bun run build                  # exit 0 required
NODE_ENV=production bun .next/standalone/server.js   # serves on PORT (default 3000)
```

- Put a reverse proxy (nginx/Caddy) in front for TLS + the public domain.
- SQLite: keep ONE writer machine; do not share `db/custom.db` over NFS.
- Data lives entirely in `db/custom.db` (+ its `-wal` sidecar while running) —
  back up that file; media uploads live in `storage/media/`.

---

# Addendum — 2025-11-28 (later): single-admin refactor + public-deploy re-verification

Scope: full product refactor (see docs/DEVLOG.md for the feature list) followed by a
complete deploy-path re-verification.

## Evidence logs (this round)
- `logs/deploy-build-refactor.log` — production build after the refactor (exit 0)
- `logs/deploy-standalone-refactor.log` — standalone server boot (Ready in 74 ms) + smoke test

## Verification results
1. `bun run lint` — exit 0.
2. `bunx tsc --noEmit` — zero errors in all app code (`src/**`); remaining diagnostics are
   confined to `examples/`, `skills/`, `tmp-scripts/` (non-deployed tooling).
3. `bun run build` — exit 0 (all routes compiled; `/events` + workspace included).
4. Standalone production server (`node .next/standalone/server.js`): `/`, `/login`, `/join`,
   `/events`, `/events?event=…`, `/news`, `/demo` all 200; `/api/site` served DB content.
5. QA: 54/54 automated end-to-end checks passed (auth seat lock, event CRUD, code-only join,
   rules approval, full Normal + Rapid play, negative marking, mode isolation, results release,
   cleanup) plus a browser pass over every public page (screenshots in `tmp-scripts/qa3-*.png`).

## Schema change shipped in this round
- Restored the missing `NewsItem` model (event-scoped announcements) and pushed it to the
  database — the news feature had been silently broken (model dropped from the schema while
  `src/lib/server/news.ts` still referenced it). Additive change only; no data touched.

## Deploy runbook (unchanged)
Follow the runbook at the top of this file. The same env/prisma/media rules apply:
`cp .env.example .env` (absolute DB path) → `bun install` (postinstall runs prisma generate) →
`bun run db:push` on a fresh machine → `bun run build` → run the standalone server behind a
TLS-terminating proxy. SQLite: one writer machine; back up `db/custom.db` + WAL sidecars.
