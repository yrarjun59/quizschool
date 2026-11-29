# 13 — Deployment & Recovery Audit

## 1. Established deployment path (verified on this machine 2026-11-29)

| Stage | Command | Evidence |
|---|---|---|
| Install runtime | bun ≥1.3 (1.4.5 here, npm user-prefix install) | baseline |
| Dependencies | `bun install` (postinstall → `prisma generate`) | 855 pkgs, 89 s |
| Environment | `.env` with **absolute** `DATABASE_URL` (+`socket_timeout=30&connection_limit=1`) | created; Prisma loaded it |
| Schema | `bunx prisma db push` (no `--accept-data-loss` first) | "already in sync" |
| Accounts | `scripts/seed.ts` — **skip if DB has accounts (re-run resets passwords)** | DB had 3 |
| Rehearsal | `bun run dev` :3000 (tees dev.log) | SM-1/2/3 PASS |
| Event day | `bun run build && bun run start` (standalone, 0.0.0.0:3000, tees server.log) | build exit 0; boot ~1 s; landing 59 ms |
| LAN | firewall port 3000; `hostname -I`; schools browse `http://<ip>:3000` | documented (MIGRATION_GUIDE §3.8) |
| Health | `GET /api/site`, `GET /api/auth/door`, admin `GET /api/admin/health` | PASS |

**Docker: not needed.** No proxy needed on plain LAN (`PUBLIC_ORIGIN` only
behind TLS). Native standalone = the primary and sufficient path; the
Caddyfile is sandbox residue. Off-line: verified statically (no CDN/fonts/
SDK/telemetry; single inbound port); internet needed exactly once for
`bun install` (air-gap options documented in migration/OFFLINE_DEPENDENCIES
§3 — carry node_modules same-OS or bun offline cache).

## 2. Export gaps found in THIS tree (vs the docs' assumptions)

| Gap | Impact | Fix direction |
|---|---|---|
| `.env.example` missing (gitignored `.env*` never exported) | fresh installs lack the template | recreate (done for this machine — see `.env`) |
| `tests/local-only/` missing | load campaign + drills have no harness | rebuild against actual API (G-10) |
| `logs/qa-*.log`, `deploy-*.log` missing | historical evidence only | none (accept) |
| `logs/DEVLOG.md` stale (Batch 15) | history confusion | `docs/DEVLOG.md` is authoritative |

## 3. Backup & recovery (runbook, verified commands)

- **Cold** (server stopped): copy `db/custom.db` + `-wal` + `-shm` + media
  tar + `.env`. 100 % consistent.
- **Hot** (server running): `bun -e '…new Database("db/custom.db")
  .exec("VACUUM INTO \"backups/x.db\"")'` — self-contained snapshot
  (validated in the GLM era; re-verify here once).
- Restore: stop → quarantine current trio → copy back (hot backup = .db
  only) → start → verify `/api/site` + counts. Drill = DR-2.
- Nightly cron example + 14-day retention in BACKUP_RESTORE_GUIDE §5.
- RPO ≈ ≤1 s of last commits (WAL + synchronous=NORMAL trade-off — power-cut
  edge accepted); RTO < 2 min by runbook. Server restart mid-event is safe:
  state is in SQLite; clients re-poll (restart drill documented).

## 4. Launcher status

Specified (LOCAL_MIGRATION §6: LAN IP discovery, health-check, QR, host
browser open, graceful shutdown+backup) but **not implemented** — event-day
start is manual terminal commands today. Native one-click launcher remains
a roadmap item (16 §3); nothing in the codebase blocks it.

## 5. Shutdown/process hygiene on this machine (audit note)

Two orphaned server processes from earlier session work (a standalone
`next-server` holding :3000 and a leftover `bun run dev` pipeline) survived
task stops — kill by pid when convenient (`pgrep -af 'next|bun run'`).
Operational rule that prevents this class of confusion: **exactly one server
process, one mode, at a time** (never dev+start together — two SQLite
writers).
