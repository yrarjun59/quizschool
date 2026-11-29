# QuizSchool — Backup & Restore Guide

QuizSchool's entire state is three things: one SQLite file, one media
folder, and your `.env`. This document tells you what to copy, how to copy
it safely (including while the server runs), how to restore, how to verify,
how to schedule it, and what durability you actually get.

## 1. What to back up

| Item | Location | Notes |
|---|---|---|
| **Database** | `db/custom.db` (+ `db/custom.db-wal`, `db/custom.db-shm` while the server runs) | ALL business data: accounts, events, schools, questions, scores, audit log. WAL sidecars exist whenever the DB was opened (they hold committed-but-not-yet-checkpointed transactions) |
| **Media** | `storage/media/` (i.e. `MEDIA_STORAGE_DIR`, default `./storage/media`) | Uploaded question media, one subfolder per competition: `storage/media/<competitionId>/`. Not inside the DB |
| **Config** | `.env` | One file: DB path + optional `MEDIA_STORAGE_DIR` / `PUBLIC_ORIGIN`. Git-ignored, so a repo backup does NOT include it |
| **The repo itself** | everything except `node_modules/`, `.next/`, logs | Source code + docs + tests. If you use git, a push to an external remote IS this backup |

A backup of `db/custom.db` alone is *not* complete if events use media —
media files are referenced from the DB but stored on disk.

## 2. Backup procedures

### 2.1 Cold backup (server STOPPED) — simplest, 100 % consistent

```bash
# Ctrl-C the server first, then from the repository root:
mkdir -p backups
STAMP=$(date +%Y%m%d-%H%M%S)
cp db/custom.db     "backups/quizschool-${STAMP}.db"
cp db/custom.db-wal "backups/quizschool-${STAMP}.db-wal"     2>/dev/null || true
cp db/custom.db-shm "backups/quizschool-${STAMP}.db-shm"     2>/dev/null || true
tar -czf "backups/media-${STAMP}.tar.gz" storage/media 2>/dev/null || true
cp .env "backups/env-${STAMP}"
```

Copying all three files while stopped captures everything (WAL replays on
next open). Restart the server afterwards.

### 2.2 Hot backup (server RUNNING) — use SQLite's own copy, not `cp`

**Never plain-`cp` a live `custom.db`** — a file copy racing a write can
yield a torn snapshot. Use SQLite's backup mechanism instead. Bun ships no
`sqlite3` CLI, so use bun's built-in SQLite (verified working on bun 1.3.14):

```bash
mkdir -p backups && STAMP=$(date +%Y%m%d-%H%M%S)

bun -e 'import {Database} from "bun:sqlite"; const db = new Database("db/custom.db"); db.exec("VACUUM INTO \"backups/quizschool-'"$STAMP"'.db\""); db.close(); console.log("hot backup ok")'
```

(Keep the `bun -e` argument on ONE line — it is a single-quoted JS string; the
line above is the validated form. The `mkdir -p backups` must come first:
`VACUUM INTO` fails with `SQLITE_CANTOPEN` if the target directory does not
exist.)

- `VACUUM INTO` produces a fully-consistent, checkpointed, compact copy of
  the database including WAL contents — safe while the server is serving.
- (If your machine happens to have a `sqlite3` CLI, the equivalent is
  `sqlite3 db/custom.db ".backup 'backups/quizschool-<STAMP>.db'"` — but
  don't install anything just for this; the `bun -e` one-liner is the
  documented path.)
- On Node.js 24: `node:sqlite` exists, but note its `exec()` has quirks with
  `VACUUM INTO` in some builds — prefer the bun command; the project
  standardizes on bun anyway.

Media and `.env` can be copied live at any time (they are only appended to
at authoring time, not during play):

```bash
tar -czf "backups/media-${STAMP}.tar.gz" storage/media
cp .env "backups/env-${STAMP}"
```

### 2.3 What NOT to do

- Don't copy only `custom.db` while the server runs and discard `-wal` — you
  silently lose recent commits.
- Don't back up over a network filesystem while the server writes to the
  original (single-writer rule).
- Don't rely on the `-wal`/`-shm` files being present in a *stopped* backup —
  if the server shut down cleanly they may already be checkpointed away;
  copy whatever exists (the `|| true` above handles it).

## 3. Restore procedure

```bash
# 0. STOP the server (Ctrl-C). Restores never happen live.

# 1. Move the current (bad/current) files aside — don't delete yet
mkdir -p db/_quarantine
mv db/custom.db db/custom.db-wal db/custom.db-shm db/_quarantine/ 2>/dev/null || true

# 2. Put the backup in place.
#    - From a COLD backup (three files): copy all three back into db/
cp backups/quizschool-<STAMP>.db db/custom.db
cp backups/quizschool-<STAMP>.db-wal db/custom.db-wal  2>/dev/null || true
cp backups/quizschool-<STAMP>.db-shm db/custom.db-shm  2>/dev/null || true
#    - From a HOT backup (single consistent file): copy just the .db.
#      No -wal/-shm needed — VACUUM INTO output is self-contained.

# 3. Restore media + config if they were part of the incident
tar -xzf backups/media-<STAMP>.tar.gz          # restores storage/media/...
cp backups/env-<STAMP> .env                    # only if .env was lost

# 4. Start the server and verify (§4)
bun run start
```

If you are restoring to a **different machine**: also do
`MIGRATION_GUIDE.md` steps 1–2 (bun + `bun install`), make sure `.env`'s
`DATABASE_URL` matches the new absolute path, and use
`bun .next/standalone/server.js` (build first if `.next` didn't transfer).

## 4. Verifying a backup (do this for every backup you intend to trust)

Quick integrity check without booting the app:

```bash
bun -e 'import {Database} from "bun:sqlite"; const db = new Database("backups/quizschool-<STAMP>.db", { readonly: true }); console.log("users:", db.query("SELECT count(*) c FROM User").get().c, "| competitions:", db.query("SELECT count(*) c FROM Competition").get().c); db.close()'
```

(Expect `users: 3` on a fresh skeleton: owner, host1, presenter.)

Full verification — boot against the restored file:

```bash
bun run start         # or dev
curl -s http://localhost:3000/api/site | head -c 200    # JSON = DB readable
# sign in as owner → /events lists the expected events
# open one event's results/schools and spot-check against your notes
```

The drill version of this (restore to a second machine) is DR-2 in
`POST_MIGRATION_TEST_PLAN.md` — practice it once before you need it.

## 5. Scheduled backups (example)

Cron on the server (Linux/macOS), nightly at 02:30 with 14-day retention:

```cron
30 2 * * * cd /home/YOU/quizschool && mkdir -p backups && STAMP=$(date +\%Y\%m\%d-\%H\%M\%S) && bun -e 'import {Database} from "bun:sqlite"; const db = new Database("db/custom.db"); db.exec("VACUUM INTO \"backups/quizschool-'$STAMP'.db\""); db.close()' && tar -czf "backups/media-$STAMP.tar.gz" storage/media && find backups -name 'quizschool-*.db' -mtime +14 -delete && find backups -name 'media-*.tar.gz' -mtime +14 -delete
```

Test the cron line by running its command body manually first. Windows: use
Task Scheduler with the same commands in a `.cmd` wrapper. Off-machine
copies: at least once per event day, `scp`/robocopy the latest
`backups/quizschool-*.db` + media tarball to another device — a backup on
the same disk as the DB survives a bad `UPDATE`, not a dead disk.

## 6. RPO / RTO expectations

- **Durability configured:** SQLite WAL + `synchronous=NORMAL` (set at
  runtime by `src/lib/db.ts`). Committed transactions survive application
  crash and OS crash. On **power loss**, the last sub-second of commits may
  be lost (NORMAL does not fsync every commit).
- **RPO (how much you can lose):** effectively zero for anything older than
  the final moments before an abrupt power cut; up to ~1 s of writes at the
  very end. For quiz events this is the right trade (it keeps submit
  latency low) — an answer acknowledged to a school is durable, but treat a
  power-cut instant as "replay the last question if anything looks off".
- **RTO (how fast you're back):** under 2 minutes by runbook — restore the
  file (§3), `bun run start` (~1 s boot), verify (§4). The DR-1 restart
  drill measures the no-restore variant: seconds.
- **Recommended cadence:** hot backup right **after each event ends**
  (post-event backup), after any ruleset/question authoring session, plus
  the nightly cron. The audit log is append-only and result releases are
  immutable versioned snapshots — your backups preserve that history
  exactly as it was.
