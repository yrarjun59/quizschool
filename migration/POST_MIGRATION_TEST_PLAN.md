# QuizSchool — Post-Migration Test Plan

Execute this **on the migration target machine, in order**, after completing
`MIGRATION_GUIDE.md` steps 1–8. It gates the migration: do not run a real
event, and do not schedule the load campaign, until every item here is PASS.

Conventions: run the checks from the repository root. `SM-xx` = smoke steps
(manual), `AT` = automated suite, `DR-xx` = manual drills. Record actual
pass/fail per item — the table under **Sign-off** (end of this document) is
your sign-off sheet.

**Test data rule:** prefix every event you create with `MIG-` (the automated
suite uses `QA-*`; keep the namespaces apart). Delete every `MIG-` event at
the end (SM-19) or run `bun run scripts/reset-data.ts --confirm` to return to
the fresh skeleton.

## 0. Pre-flight

| # | Check | Pass criteria |
|---|---|---|
| 0.1 | `bun --version` | ≥ 1.3 |
| 0.2 | `.env` exists and `DATABASE_URL` points to an **absolute** path on THIS machine | `cat .env` shows `file:/…` |
| 0.3 | Server NOT yet running | `curl -m 2 http://localhost:3000/api/site` fails |

## SM — Golden-path smoke checklist (one full event, end to end)

Start the server in **production standalone mode** for maximum realism
(dev mode is acceptable for a first pass, but at least the final run should
be standalone):

```bash
bun run build      # exit 0 required, no type/lint errors
bun run start      # serves http://<LAN-IP>:3000, tees to server.log
```

Do the participant-side steps (SM-8, SM-13, SM-17) from a **second device**
on the LAN (phone/laptop), not just another tab on the server.

| # | Step | Pass criteria |
|---|---|---|
| SM-1 | `curl -s http://localhost:3000/api/site` | HTTP 200, JSON with site content (hero text) |
| SM-2 | `curl -s http://localhost:3000/api/auth/door` | HTTP 200, JSON `{"hostActive":false,…}` |
| SM-3 | Browse `http://<LAN-IP>:3000` | Landing renders; fonts correct (Manrope/Fraunces headings, Devanagari for Nepali text); no console errors |
| SM-4 | Log in at `/login`: `owner` / `Barna2026` | Redirect to `/events`; empty-state list (or your transferred events, Path B) |
| SM-5 | Create event `MIG-SMOKE-1` with a name | Event appears in `/events`, workspace opens |
| SM-6 | Import ≥ 3 schools (e.g. via roster import in the workspace) | Schools listed; none pending |
| SM-7 | Generate school join codes | Codes sheet renders; each school gets a bound code |
| SM-8 | **Second device:** open `http://<LAN-IP>:3000/join`, enter a code | School joins; lobby state appears for that school; the code can't be reused by another device (one school per code) |
| SM-9 | Author **12 Normal questions + 12 Rapid questions** (typed or via question-pack import — format: `docs/QUESTION_PACK_FORMAT.md`; imported packs land as **drafts** that you then publish) | Counts show 12/12; publish/draft states as expected |
| SM-10 | Edit the ruleset (timers, points, penalty) and approve it | Ruleset reaches `approved` state |
| SM-11 | Force the launch approvals (engine approvals, rules, schools-registered) via the launch checklist | All approval gates green |
| SM-12 | Prepare event → open lobby | Lobby visible on participant devices (`/lobby`); readiness toggles reach the host view |
| SM-13 | **Second device:** mark the school ready, watch the lobby | Ready state propagates to the host console within a poll cycle (~1–2 s) |
| SM-14 | Start the competition; play **1 Normal turn**: one school answers correctly, one wrongly | Turn advances; scores +points / −penalty as configured; projector `/display` follows the turn |
| SM-15 | Park/finish the Normal phase → start the **Rapid round** | Countdown runs (server-authoritative); participants see questions on schedule; answers accepted once per question (a duplicate submit is rejected, not double-counted) |
| SM-16 | Finish the Rapid round; open results | Standings computed; per-category breakdown present |
| SM-17 | **Release** the results; open `http://<LAN-IP>:3000/results?public=1&event=<event-code-or-id>` on a **third device/browser** | Released standings visible publicly; release is an immutable versioned snapshot (re-releasing creates a new revision, not a mutation) |
| SM-18 | Sign-out attempt as `owner` | Requires typing `i take the risk` (deliberate friction); note: blocked while a managed event is running/paused — finish or abort first |
| SM-19 | Delete event `MIG-SMOKE-1` | Event gone from `/events`; its media folder `storage/media/<eventId>/` no longer referenced |

Also verify at some point during SM-4…SM-19:

- **Single-admin seat:** in a second browser (other device), try logging in
  as `host1` while `owner` is active → expect `409 ADMIN_SEAT_TAKEN`. Wait
  >120 s (or sign out) and retry → succeeds.
- **`GET /api/admin/health`** while signed in as owner → 200 JSON with
  process/db/device/error-rate fields.

## AT — Automated regression suite (must run on the target)

The suite (`tests/` — engine unit + API integration full-flow + polling sync)
runs **against a live server on :3000** and self-cleans its `QA-*` events:

```bash
# Terminal 1 (server still running from the SM section, or start it):
bun run start          # or bun run dev

# Terminal 2:
bun test tests/
```

| # | Check | Pass criteria |
|---|---|---|
| AT-1 | `bun test tests/` | **64 pass / 0 fail** across 3 files, bounded runtime (~30–90 s depending on hardware). The suite's own check tally is 156 assertions (bun's `expect()` counter prints a lower number — it doesn't count every internal assertion helper); the gate is simply: **zero failures** |
| AT-2 | `bun run test:unit` | All pass (engine + unit) |
| AT-3 | `bun run test:api` | All pass (integration + realtime/polling) |
| AT-4 | `bun run lint` | Exit 0, zero errors |

If AT-1 fails on migrated data (Path B): the most common cause is leftover
state from the old machine (e.g. a running event, or schools whose device
leases point at dead clients). Run `bun run scripts/reset-data.ts --confirm`
(keeps accounts + site content), then re-run — if it passes on the clean
skeleton, your data is the problem, not the migration.

## DR — Manual drills (from `tests/local-only/README.md`)

These prepare you for event-day failures. Run each at least once on the
target machine before the first real event (they use a throwaway `MIG-DRILL`
event you delete afterwards):

| # | Drill | Procedure | Pass criteria |
|---|---|---|---|
| DR-1 | **Server restart mid-event** | Create `MIG-DRILL`, open lobby on a participant device, start a round, then `Ctrl-C` the server and restart it (`bun run start`) | Participant page recovers by itself (or after one refresh) — state comes back from SQLite, not memory; no scores lost; the ConnectionPill goes offline then recovers |
| DR-2 | **DB restore drill** | With the server STOPPED, copy `db/custom.db` + `-wal` + `-shm` to a safe place; delete the originals; copy them back; restart the server | App boots; `MIG-DRILL` (and its schools/scores) are intact at `/events`. Full procedure: `BACKUP_RESTORE_GUIDE.md` |
| DR-3 | **WAL recovery drill (on a COPY!)** | Stop the server; **copy** the db trio somewhere; on the copy, delete only `-wal` and `-shm`; open the copy (point a scratch `.env` at it or use the verification command in `BACKUP_RESTORE_GUIDE.md` §4) | Committed transactions survive (WAL replay on next open); never do this on your only copy |
| DR-4 | **Router/AP interruption** | During a lobby or round, switch the Wi-Fi access point off/on (or unplug the switch port for the participant device) | Participant device shows offline state, then auto-recovers and re-syncs when the network returns; answers submitted before the cut are intact |

## Sign-off

| Section | Items | Result |
|---|---|---|
| Pre-flight | 0.1–0.3 | ☐ |
| Golden path | SM-1…SM-19 + seat lock + health | ☐ |
| Automated | AT-1…AT-4 | ☐ |
| Drills | DR-1…DR-4 | ☐ |

All boxes PASS → migration accepted. Next: schedule
`LOCAL_LOAD_TEST_PLAN.md` to establish the participant capacity you are
allowed to claim (until then, capacity is **UNVERIFIED**).
