# QuizSchool — Checkpoint Manifest

The verified state of the project at the time this migration suite
(`migration/*.md`) was written. Use it to know exactly what you are
receiving, and as the template for future checkpoints.

## 1. Source control state

| Item | Value |
|---|---|
| Git HEAD | **`9b0143d`** (`9b0143d1c1b75446c80ed69bf0ac8709e3b70a1b`) |
| HEAD commit | `qa(e2e): fix P1 create-event ?event=undefined nav, P2 news empty-DB error state, P3 results loading loops + 'Built by Barna' grammar` — 2026-11-28 16:28:15 +0000 |
| Working tree | **Contains uncommitted changes beyond HEAD** (verified via `git status --porcelain`): `package.json` (the `test` / `test:unit` / `test:api` scripts were added after the last commit), the SQLite files, small edits under `src/components/demo/` + `src/app/{page,display,access-codes}/`, and untracked `tests/e2e/README.md` + `tests/fixtures/question-pack.fixture.json`. **A tarball of the working tree — not a git clone of HEAD — is the faithful transfer artifact.** |
| Migrations dir | None — schema managed via `prisma db push` (adopting `prisma migrate` is optional; procedure in `MIGRATION_GUIDE.md` §6) |
| `.env` | Not in git (by design). `.env.example` is the template |

## 2. Test & quality status (verified at checkpoint time)

| Check | Result |
|---|---|
| `bun test tests/` (against running server, :3000) | **64 pass / 0 fail**, 3 files, ~33 s on the sandbox. Covers engine unit + API integration full-flow + polling sync, all self-cleaning `QA-*` events. Suite check tally: **156 checks** (bun's own `expect()` counter prints 99 for the same run — it does not count every internal assertion helper; the gate is zero failures) |
| `bun run lint` | Clean — exit 0, zero errors |
| Production build | Exit 0; standalone server boots and serves `/`, `/login`, `/events`, `/api/site` (evidence: `logs/deploy-build-refactor.log`, `logs/deploy-standalone-refactor.log`) |
| Load/capacity tests | **PREPARED — NOT EXECUTED** in the sandbox (`tests/local-only/lan-load.mjs`). Participant capacity is **UNVERIFIED until the local campaign passes** — see `LOCAL_LOAD_TEST_PLAN.md` |
| Browser E2E | Executed in-sandbox via agent-browser (public pages, mobile, admin golden path); notes in `tests/e2e/README.md` |

## 3. Database state (sandbox `db/custom.db` at checkpoint time)

Verified by direct SQL count:

- **3 operator accounts** (owner/OWNER, host1/STAFF, presenter/PRESENTER — seeded by `scripts/seed.ts`)
- **Zero business data**: 0 competitions, 0 schools, 0 questions, 0 media assets — QA events self-cleaned
- **Append-only audit log holds 499 entries** and 26 auth sessions linger from QA runs — both are wiped by `bun run scripts/reset-data.ts --confirm`, which returns the DB to the true pristine skeleton (accounts + site content only)
- Known cosmetic leftover on disk: `storage/media/cmwz4u0fn0006rg7ratstct8z/` contains one 75-byte PNG from an earlier QA event whose DB rows are already gone — harmless, delete freely
- Pragmas applied at runtime by `src/lib/db.ts`: `journal_mode=WAL`, `synchronous=NORMAL`, `foreign_keys=ON`, `busy_timeout=15000`

## 4. Evidence inventory — `logs/`

| File | Size | Contents |
|---|---|---|
| `DEPLOY-AUDIT.md` | 5.8 KB | Public-deploy failure audit: root causes F1–F4 (missing export, `.env` absolute path, missing postinstall, WAL sidecars in git), fixes, verification, deploy runbook + single-admin refactor addendum |
| `DEVLOG.md` | 21 KB | Full development log (batches, decisions, feature list) |
| `checkpoint-20261128-1527-src.tar.gz` | 695 KB | **Checkpoint tarball** — source snapshot per the convention in §5 |
| `deploy-build-refactor.log` | 2.1 KB | Production build after the refactor — exit 0 |
| `deploy-standalone-refactor.log` | 132 B | Standalone server boot (Ready in 74 ms) + smoke requests |
| `qa-batch2-3-engine-integration.log` | 23 KB | Engine + integration suite run — 64 pass / 0 fail |
| `qa-integration-first-run.log` | 28 KB | First API integration QA run (early batches) |
| `qa-integration-second-run.log` | 19 KB | Re-run after fixes |

## 5. Checkpoint tarball convention

Snapshots are named `logs/checkpoint-<YYYYMMDD>-<HHMM>-src.tar.gz` and are
taken at meaningful milestones (before/after risky batches, at handover
points). To create one:

```bash
STAMP=$(date +%Y%m%d-%H%M)
tar --exclude='node_modules' --exclude='.next' \
    --exclude='db/custom.db*' --exclude='storage' \
    --exclude='dev.log' --exclude='server.log' \
    -czf "logs/checkpoint-${STAMP}-src.tar.gz" \
    -C .. my-project
```

(DB and media are deliberately excluded from `-src` tarballs — they are
backed up per `BACKUP_RESTORE_GUIDE.md`.)

## 6. Durability statement (read this twice)

**Git commits and checkpoint tarballs live INSIDE the sandbox.** The git
repository, `logs/`, and every `checkpoint-*.tar.gz` are files in the
sandbox workspace. If the workspace goes away, they go with it. A working
preview proves nothing about durability.

- **Durable backup requires downloading the workspace** (source tarball per
  `MIGRATION_GUIDE.md` §2, plus `db/custom.db` + `storage/media/` if data
  must survive) to hardware you control.
- **The migration itself IS the durable-backup event.** Completing
  `MIGRATION_GUIDE.md` + `POST_MIGRATION_TEST_PLAN.md` on your machine, then
  taking the first backup (`BACKUP_RESTORE_GUIDE.md` §6 cadence), converts
  the sandbox-only state into an independently-owned, independently-restorable
  deployment. From that point on, the sandbox is disposable.

## 7. Pointers for whoever picks this up

- Event-day run book: `docs/OPERATOR_GUIDE.md`
- Question pack import format (schema v1): `docs/QUESTION_PACK_FORMAT.md`
- Architecture/data flow: `docs/DATA_FLOW.md`, capacity background: `docs/CAPACITY.md`
- Development history: `logs/DEVLOG.md`
- Operational gotchas worth restating: single-admin seat (120 s heartbeat,
  409 `ADMIN_SEAT_TAKEN`); sign-out types `i take the risk` and is blocked
  while a managed event runs; `accessExpiresAt` is informational — extend/revoke
  are the enforcement paths; question packs import as drafts; SQLite is
  single-writer with quick submits serialized in-process.
