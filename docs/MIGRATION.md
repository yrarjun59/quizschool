# QuizSchool — Migration Guide (GLM → Local Offline Deployment)

**Source of truth:** this repository (committed through Batch 04). The hosted
GLM preview is an intermediate build only; this document makes local
deployment a mechanical handoff.

## Runtime matrix (verified in this repo)
- Next.js 16 (App Router, Turbopack dev / build), React 19, TypeScript
- Prisma 6.19 + SQLite (WAL), Bun 1.3 (also runs under Node LTS 20+)
- Tailwind v4 (PostCSS; **note the source-scan fix in globals.css**)
- No cloud services at runtime; all state in `db/custom.db` + `storage/`

## Quick start (local)
```bash
bun install                 # or npm ci
cp .env.example .env        # set DATABASE_URL, AUTH_SECRET, ACCESS_CODE_SECRET
bunx prisma db push         # create/verify schema
bun run scripts/seed.ts     # rehearsal data + easy rehearsal credentials
bun run dev                 # http://localhost:3000  (dev)
# production (recommended for events):
bun run build && bun start  # bind 0.0.0.0 via HOSTNAME env as needed
```
LAN: start with `HOSTNAME=0.0.0.0` (or `-H 0.0.0.0` for dev), open
`http://<host-LAN-IP>:3000` on school devices; the join page is `/join`.
Health: `GET /` (200) + `GET /api/join` lists joinable events.

## GLM-specific assumptions (all replaceable, none load-bearing)
| Assumption | Replacement |
|---|---|
| Preview behind proxy (`x-forwarded-host` origin check) | Local direct access — works unchanged; keep header handling for any reverse proxy |
| `download/` artifacts inside repo | Move venue exports OUT of the app dir (they triggered the Tailwind scan OOM; now also gitignored) |
| Dev-mode server (`next dev`) | Use `bun run build && bun start` for events (load findings show dev-mode queueing) |
| Seeded rehearsal accounts (`host1/host123` etc.) | Re-provision real passwords via owner console; rotate `AUTH_SECRET` + `ACCESS_CODE_SECRET`, invalidating rehearsal sessions/codes |

## Data portability
- Consistent backup: `sqlite3 db/custom.db "VACUUM INTO 'backup.db'"` (do NOT copy the live file; WAL). Restore = copy file back + restart.
- Logical export: schools/questions/results via `/api/competitions/:id/results?csv=1` and the pack export `/api/competitions/:id/pack`.
- Media: `storage/media/` + `download/backups/media-manifest-b4.json` (hashes).
- Never migrate mid-round; restore to a fresh instance and reconcile counts first.

## Express/Socket.IO migration path (only if measured need)
Current transport: versioned polling (1s active, snapshot + serverNow/revision).
If local load tests demand push: implement `server/` Node LTS + Express with
the same route contracts (see LOCAL_MIGRATION.md API section) + authenticated
Socket.IO rooms per event/role; keep HTTP command/snapshot endpoints for
recovery. The domain logic (`src/lib/server/*.ts`) is framework-transport
agnostic by design (pure functions over Prisma).

## Local agent handoff instruction
1. Run the Quick start above on a fresh clone; run all four suites
   (`bash scripts/gate-b-checks.sh`, `batch02`, `batch03`, `batch04`) — expect 32/60/50/41 passes.
2. Run `python3 -I scripts/load-final.py` against the **production build**;
   confirm answer-ack p95 ≤300ms at 20–50 clients (dev-mode spikes are a
   known non-issue). Then `scripts/load-measure.py 400 20` on adequate
   hardware for the 400-client software benchmark.
3. Complete the venue checklist in OPERATOR_GUIDE.md (50-device rehearsal,
   WAN-off, projector 1080p, backup/restore drill).
4. Preserve UI/logic; implement only missing LAN transport/runtime adapters
   if measurements demand them; report blockers with evidence.

## Batch 07 additions (2026-11-27)
- **Access codes are now 8-char uppercase alphanumeric** (`A-Z 0-9`, no I/O/0/1).
  Lowercase input is auto-uppercased (client + `normalizeCode()` server-side).
  Legacy 4–10 digit codes still redeem. Env: `ACCESS_CODE_LENGTH` (default 8).
- **Rule packs** (`src/lib/server/rule-packs.ts`): modular rule presets
  (`standard-normal`, `quickfire`). New formats = append one object to
  `RULE_PACKS`; apply via rules editor or
  `POST /api/competitions/:id/ruleset {op:"applyPack"}`. Selected pack stored
  in `Ruleset.packId`.
- **Admin health & audit** (`/admin`, OWNER/HOST): audit log browsing with
  filters/search/pagination (`GET /api/admin/audit`) and server health
  monitoring (`GET /api/admin/health`: process/system/db/devices/errors).
  Receipt generation unchanged.
- **Memory guidance for events:** run production with
  `node --max-old-space-size=1200 .next/standalone/server.js` (RSS ~237 MB
  steady, vs the 3 GB OOM under `bun run start`). Do NOT commit `core` dumps
  (gitignored).
- **Ranking icons:** gold trophy (1st), silver medal (2nd), bronze medal (3rd),
  award ribbon (4th), plain numbers beyond — staff and public results.
- Full session log: `docs/BATCH-07-SESSION-LOG.md`.

## Session 2 additions (2026-11-27)
- **Timer controls:** `normal.pauseTimer` / `resumeTimer` / `resetTimer` /
  `normal.markMediaReady` — frozen remaining time survives pause; the timeout sweep
  never closes a paused turn; media questions gate timer start on host confirmation.
- **News system:** `NewsItem` per event; public page `/news` (category chips + search,
  no login); host management in the admin workspace (`/api/competitions/:id/news`).
- **Full CRUD:** question retire/delete, round delete (questions → pool), category
  rename/delete, media delete, school edit/delete — all guarded against live play
  (`*_IN_USE` / `*_HAS_*` errors explain what must be detached first).
- **Statistics:** `/api/competitions/:id/stats` — per-school accuracy, average answer
  time, quick-fire accuracy, hardest questions, hourly activity; school devices see
  only their own row.
- **Admin workspace:** `/admin` restructured with a sidebar (Overview / Health /
  Audit / News / Stats) + event picker; collapses to a menu on phones.
- QA: session2 suite 48 checks + all regressions = 178/178 green. Logs:
  `docs/SESSION-2-LOG.md`, `docs/BATCH-07-SESSION-LOG.md`.
