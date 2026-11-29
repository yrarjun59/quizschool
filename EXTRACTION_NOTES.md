# QuizSchool Codebase Extraction Notes

Date: 2026-11-29
Archive: `quizschoolcodezweb.tar` (221 MB, left untouched in this folder)
Staging dir: `extract-tmp/` (now holds only `.mimosa/` security-hook session state — not archive content)

## What this code is

**QuizSchool** — a feature-complete, QA-audited real-time inter-school quiz
competition system that runs entirely on a **local LAN** (one host laptop +
projector + 60–150 school devices, no internet needed).

- **Stack**: Next.js 16 App Router + TypeScript strict, Tailwind CSS 4 +
  shadcn/ui (New York), framer-motion, **Prisma + SQLite** (WAL) at `db/custom.db`
  (28 models), runtime **bun**, standalone production build.
- **Realtime**: HTTP polling only (version-aware `usePolling` with jitter,
  5 s heartbeats) — deliberately **no WebSocket**; the server is authoritative
  for all state, deadlines and answer acceptance.
- **Security**: opaque cookie sessions (sha256 token hashes), `sameOrigin()`
  CSRF on every mutation, per-route role checks, append-only audit log,
  access-code HMACs, throttles, media magic-byte checks.
- **Domain**: schools redeem printed **access codes** to join an event; admin
  authors questions/rounds and launches; two round engines — **Normal**
  (turn-based, self-advancing, mic-gated verdicts) and **Quick/Rapid**
  (all-school simultaneous MCQ with a shared wall-clock deadline); live
  surfaces for lobby, projector, code billboard, results and news; fully
  bilingual English + Nepali (Devanagari); paper/ink/leaf/gold/crimson design
  system (never blue/indigo).
- Status per `GLM-HANDOFF-PROMPT.md`: feature-complete, 70 automated tests /
  browser E2E, clean skeleton DB (3 operator accounts, zero business data).

## source/ — the useful project (13 MB, 232 files)

| Item | What it is |
|---|---|
| `src/` | Application code: `app/` routes + API handlers, `components/` (incl. 48 shadcn ui parts, cockpits, venue setup, rules editor), `lib/` (server logic, db, auth-crypto, i18n, types, feature flags), `hooks/` |
| `prisma/` | Database schema |
| `db/custom.db` | SQLite database — clean skeleton state |
| `public/` | Brand assets, fonts (Fraunces, Manrope, NotoSansDevanagari), demo video + docs served by the app |
| `scripts/` | Seed / reset / demo-data scripts (`rehearsal-credentials.json` is local QA only) |
| `tests/` | Regression suite — 70 automated tests (engine, integration, realtime) |
| `docs/` | HANDOFF, OPERATOR_GUIDE, LOCAL_MIGRATION, QUESTION_PACK_FORMAT, DATA_FLOW, CAPACITY, REFACTOR_API_SPEC, TEST_REPORT, handbook |
| `migration/` | Local migration guides, backup/restore, post-migration test plans |
| `qa/` | QA report, bug registry, capability assessment, feature inventory, known limitations, test matrix |
| `agent-ctx/` | Per-batch implementation context documents |
| `logs/` | `DEVLOG.md` + `DEPLOY-AUDIT.md` (dev/deploy history) |
| `.zscripts/` | `build.sh`, `dev.sh`, `start.sh`, DB/runtime/mini-service build scripts (needed to run) |
| root configs | `package.json`, `bun.lock`, `next.config.ts`, `tsconfig.json`, `tailwind.config.ts`, `postcss.config.mjs`, `eslint.config.mjs`, `components.json`, `Caddyfile`, `.gitignore` |
| `GLM-HANDOFF-PROMPT.md` | Master handoff document — read this first when resuming work |

Note: `db/custom.db-shm` and `db/custom.db-wal` are **not** in source/ — the
project's own `.gitignore` declares them machine-local junk (they are in nuseful/).

## nuseful/ — not useful (220 MB, 2,866 files) — kept intact, nothing deleted

| Item | Why it is here |
|---|---|
| `.git/` | 140 MB git internals/history. Kept whole in case history matters; delete freely if not |
| `tmp-scripts/` | 184 one-off agent debug/repro scripts, db dumps, PNG screenshots (65 MB) — AI session leftovers |
| `tool-results/` | 61 tool-output dumps — the repo itself once committed "drop tool-results artifacts, ignore the folder" |
| `download/` | Byte-identical duplicates (md5-verified) of `public/demo/` deliverables |
| `upload/` | Chat paste images + a second copy of `glm-scaffold.tar.gz` (already at workspace root) |
| `examples/` | Scaffold websocket demo code — the project deliberately uses HTTP polling only |
| `mini-services/` | Empty scaffold dir (only `.gitkeep`) |
| `checkpoint-20261128-1527-src.tar.gz` | Redundant mid-Nov src snapshot |
| `custom.db-shm`, `custom.db-wal` | SQLite WAL sidecars, gitignored as machine-local |

## Method

- Files were **moved, never modified** — contents are byte-identical to the archive.
- The tar itself is untouched; extract-tmp kept only because the Mimosa security
  hook wrote its session state there.
- Exact move log: `sort_extract.py` (the script that performed the sort).
