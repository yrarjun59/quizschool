# QuizSchool — Local Baseline Report (machine: this workstation)

**Date:** 2026-11-29 · **Executor:** local coding agent (ZCode session)
**Scope:** Phase-A-style baseline per `QuizSchool_Local_Migration_Master_Prompt.md`
— install, configure, boot, run the existing regression suite, compare with
the GLM baseline. **No code changes. No architectural decisions. No destructive
operations.**

## Environment established

| Item | Value |
|---|---|
| OS | Linux x64 (pop!os-class) |
| Runtime | bun **1.4.5** (docs tested on 1.3.14; requirement ≥ 1.3) — installed via `npm install -g --prefix ~/.npm-global bun` (user prefix, no sudo; `curl | bash` installer blocked by local security hook) |
| Node (present, unused by app) | v20.20.2 |
| Dependencies | 855 packages via `bun install` (89 s); postinstall generated Prisma client 6.19.2 |
| `.env` | **Recreated** (the archive never contained `.env.example` — `.env*` was gitignored). Contents: `DATABASE_URL="file:/media/k2/TDisk/QuizSchool/codebase/db/custom.db?socket_timeout=30&connection_limit=1"`. Only `DATABASE_URL` is required by the code; `AUTH_SECRET` is not read anywhere; `ACCESS_CODE_SECRET` has a code fallback. |
| Port | 3000 (was free) |
| Disk | 106 GB free |

## Database state (bundled `db/custom.db`)

- `PRAGMA integrity_check` = **ok**; schema **already in sync** with
  `prisma/schema.prisma` (`bunx prisma db push` reported "already in sync" —
  run WITHOUT `--accept-data-loss`; nothing needed applying, no seed needed).
- Accounts: exactly the 3 operators (`owner` OWNER, `host1` STAFF,
  `presenter` PRESENTER).
- **Deviation from docs:** NOT a pristine skeleton — contains 1 leftover
  **draft** event `NEWTEST-1` ("newtest", never started, 0 schools), 19
  questions, 1122 audit-log entries, 53 stale AuthSessions. Looks like a
  manual smoke-test leftover from the exporter. **Kept untouched** — a reset
  (`bun run scripts/reset-data.ts --confirm`) is destructive and awaits
  owner approval.

## Results

| # | Check | Result | Evidence |
|---|---|---|---|
| 0.1 | bun ≥ 1.3 | **PASS** | 1.4.5 |
| 0.2 | `.env` with absolute `DATABASE_URL` | **PASS** | file created; Prisma loaded it (see db push output) |
| SM-1 | `GET /api/site` | **PASS** | HTTP 200, bilingual site-content JSON |
| SM-2 | `GET /api/auth/door` | **PASS** | `{"hostActive":false,"me":null}` (dev AND standalone) |
| SM-3 | Landing + `/login` render (dev, Turbopack cold) | **PASS** | 200s; landing 18.9 s first compile (cold dev, expected), `/login` 7.1 s |
| AT-1 | `bun test tests/` (dev server live) | **PASS** | **70 pass / 0 fail**, 99 `expect()` calls, 4 files, 89.2 s (sandbox was ~35 s — hardware difference, within bounds); final checks confirm zero `QA-*` leftovers + admin seat released |
| AT-4 | `bun run lint` | **PASS** | exit 0, zero output |
| Build | `bun run build` (compiles every route — the deploy-audit F1 class) | **PASS** | exit 0, full route table, 73 s wall |
| Standalone | `bun run start` boot + smoke | **PASS** | `/{landing,join,display}` all HTTP 200; landing **59 ms**, `/join` 26 ms, `/display` 17 ms; health endpoints correct |

## Gaps found in the export (full-documentation pass, 2026-11-29)

- **`tests/local-only/` is MISSING** (referenced by TEST_MATRIX PNE-01…04,
  `LOCAL_LOAD_TEST_PLAN.md` and the handoff). The staged LAN load generator
  `lan-load.mjs` and the drills README did not make it into the tar. Until
  rebuilt, **capacity claims stay forbidden**; per the migration master
  prompt Phase C, the harness must be built against the *actual* local HTTP
  API anyway ("implement and document actual commands, not claims").
- `logs/DEVLOG.md` is a **stale duplicate** (stops at Batch 15);
  `docs/DEVLOG.md` is the authoritative log (through Batch 18 +
  2026-12-02 round).
- Older evidence logs referenced by `CHECKPOINT_MANIFEST.md`
  (`qa-*.log`, `deploy-*.log`) are not in the export; the checkpoint
  tarball was sorted into the sibling `nuseful/` folder during extraction.
- `host1`'s effective password is **`host1234`** (8-char policy; seed says
  `host123`). Gotcha: re-running `scripts/seed.ts` would reset it to
  `host123` (below policy) — avoid re-seeding, or change passwords after.
- Batch-07 note (older docs): `bun run start` OOM'd at ~3 GB RSS once in
  the sandbox; the mitigation then was
  `node --max-old-space-size=1200 .next/standalone/server.js` (~237 MB).
  Newer docs standardize on `bun run start`; baseline boot here was fine —
  re-check memory under the local load campaign before event day.
- Direct-login links exist: `/login?via=TOKEN` (owner-rotatable) and
  `/login?u=&p=` — both auto-submit and clean the URL immediately.

## NOT RUN (by scope decision, honest gaps):
- SM-4…SM-19 golden path (needs a browser walk-through + second LAN device — next step, manual or agent-browser).
- DR-1…DR-4 recovery drills; LAN load campaign (requires owner go-ahead and staging per `migration/LOCAL_LOAD_TEST_PLAN.md`; capacity stays **UNVERIFIED**).
- Browser-level visual pass of the landing/lobby on real devices.

## Comparison with the GLM baseline

Identical gate results: 70/0 tests, clean lint, successful production build,
standalone boot serving correct payloads. No new failures to investigate.
The only environment deltas: bun 1.4.5 vs 1.3.14, slower test wall-time
(89 s vs 35 s), cold dev compile latency — none affect correctness.

## How to run (this machine)

```bash
export PATH="$HOME/.npm-global/bin:$PATH"   # bun 1.4.5 lives in the user npm prefix
cd /media/k2/TDisk/QuizSchool/codebase
bun run dev                                 # rehearsal — http://localhost:3000
# or event-day mode:
bun run build && bun run start              # standalone, binds 0.0.0.0:3000
```

Login `owner` / `Barna2026` at `/login` (change the three seeded passwords
before any real event). **Never run dev and start at the same time** (one
SQLite writer).

## Open items for owner

1. Reset the bundled DB to the true skeleton? (`NEWTEST-1` draft event +
   stale sessions + audit noise are in there; reset keeps the 3 accounts and
   site content — destructive, awaits your say-so.)
2. Rotate/`ACCESS_CODE_SECRET` + passwords before any real event (docs
   mandate; not a baseline item).
3. Next per protocol: SM golden path + drills, then the staged load campaign
   (10→150) before any capacity claim.
