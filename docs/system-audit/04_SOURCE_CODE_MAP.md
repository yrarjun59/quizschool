# 04 — Source Code Map (application-owned tree)

All paths relative to the codebase root. LOC measured 2026-11-29.

```
prisma/schema.prisma            707   29 models (docs say 28 — drift), datasource sqlite, db push
src/lib/db.ts                    46   PrismaClient singleton + runtime URL shim + WAL pragmas
src/lib/auth-crypto.ts           42   scrypt hash/verify, session token, sha256
src/lib/types.ts                138   shared role/lifecycle/command DTOs
src/lib/feature-flags.ts         16   SCREEN_LOCK_ENABLED=false (default for NEW events)
src/lib/i18n.ts                 143   bilingual UI dictionary (en/ne)
src/lib/utils.ts                  6   cn()
src/lib/client/api.ts            80   apiGet/apiPost (envelope {requestId,expectedRevision,payload}), errMessage
src/lib/client/hooks.tsx        182   LanguageProvider (useSyncExternalStore), usePolling (jitter/idle/401), useHeartbeat 5s, useMe
src/lib/client/poll-rhythm.ts    43   pure cadence rules (unit-tested): hidden→idle, 401→30s backoff
src/lib/client/use-role-redirect.ts 25

src/lib/server/                 (domain layer — framework-independent)
  normal-engine.ts            1,341   TURN machine, round flow (rounds/allinone), openTurn(+autoPublish),
                                      publish, timers (pause/resume/reset/adjust), verdicts, pass chains,
                                      mic gate, sweepTimeouts, normalSnapshot (role-filtered)
  access-codes.ts               848   normalize/hmac codes, generate/generateSchoolCodes/importSchools,
                                      preview, redeemCode (atomic claim, lease+registry+event user),
                                      rename/approve/revoke/extend, focus telemetry
  competition.ts                678   resolveCompetition (id|code), single-admin seat, requireRole (+admin
                                      implicit HOST/OWNER), setupChecklist, assertStartGates, LIFECYCLE map,
                                      cmdSetReady/Heartbeat/SetLifecycle/SetApprovals/ModuleReorder
  authoring.ts                  616   rounds/questions/categories CRUD, publish-all, assign round, deletes
                                      (guards), media delete — NOTE: no audit calls (F-05)
  quick-engine.ts               569   prepare (rulebook-driven), startRun (tx: permutations), schoolSnapshot
                                      (current question only), submitResponse (mutex + tx), hostSnapshot,
                                      finish/abort/restart
  results.ts                    472   computeResults (ledger + quick recompute + category matrix), release,
                                      releasedResults, correctQuestionKey (reversal+replacement), csvEscape,
                                      resultsCsv — NOTE: replacement entries leak into normal totals (F-01)
  question-pack.ts              439   export (confidential), previewImport (normalized-text dedupe), commitImport
  ruleset.ts                    382   RuleValues, RULE_FIELD_KEYS(10), STANDARD_POLICY, readRuleset(effective
                                      merge), writeValues (per-book un-confirm), confirmBook, passAwardFor,
                                      attemptSecondsFor
  audit-admin.ts                306   audit browsing + health snapshot
  auth.ts                       231   getSession (writes lastSeen!), cookies, sameOrigin, throttle, audit()
  stats.ts                      219   per-school accuracy/hardest/activity
  media.ts                      211   magic-byte sniffing, 100MB cap, safe storage keys, Range reads
  news.ts                       188   event-scoped announcements CRUD + public list
  rule-packs.ts                 163   2 presets (standard-normal, quickfire), applyPack
  site-content.ts               134   bilingual landing copy (SiteSetting overrides)
  receipts.ts                    78   withReceipt (revision check, payload-hash replay) — store-after-exec
  event-users.ts                 75   dev-* identities + memberships + sessions

src/app/api/  (28 route files, 3,931 LOC — see 08 for the auth matrix)
  auth/{login,logout,door}            seat lock, typed sign-out lock (EVENT_RUNNING), public door state
  competitions/route.ts               list/create (auto short code, 7 default rounds)
  competitions/[id]/route.ts          role-filtered snapshot (public view unauthenticated)
  .../launch/route.ts          613    checklist GET + 13 lifecycle ops POST (receipts, mode isolation)
  .../normal|quick/routes.ts          engine snapshots + 18/6 commands (receipts)
  .../{schools,codes,devices,authoring,ruleset,pack,results,media,news,stats,commands}
  join/route.ts                       public redeem/leave/preview (throttled)
  site, users, admin/{health,audit}, media/[id], public/results, api stub

src/app pages: / (landing), /login, /events (workspace host), /admin, /join,
  /lobby (desk, 1,277 LOC), /display (projector, 1,001), /access-codes,
  /results, /news, /design (static preview), /demo (+/demo/classic)

src/components: event-workspace (1,127), launch-center (1,115),
  authoring-ui (1,593), normal-cockpit (1,229), quick-cockpit (363),
  rules-editor (640), results-panel (294), news-manager (262),
  stats-dashboard (241), device-pulse, venue-setup (320 — DEAD, unimported),
  shell/states, nepal-globe-logo/flag/map-brain, curious-brain-hero,
  demo/*, ui/* (48 shadcn primitives)

tests/  (2,165 LOC)
  engine/engine-scoring.test.ts  285  28 pure unit tests (passAwardFor, timers, gates, CSV…)
  unit/poll-rhythm.test.ts       123   6 cadence tests
  integration/full-flow.test.ts  939  ~20 API lifecycle tests (seat lock → delete, incl. BUG-09 g8a-d, l3 orphans)
  realtime/poll-sync.test.ts     356   8 propagation/presence tests
  helpers.ts                     231  cookie jars, Origin header, pollUntil, QA- cleanup
  e2e/README.md                        agent-browser E2E notes (no runnable browser suite in-tree)
  fixtures/question-pack.fixture.json
  MISSING: tests/local-only/ (lan-load.mjs + drills README) — was never exported

scripts/  seed.ts (3 operator accounts; re-run RESETS passwords), reset-data.ts
  (--confirm), seed-demo-data.ts, rehearsal-credentials.json
db/custom.db   skeleton + 1 leftover draft event NEWTEST-1 (19 questions),
  1,122 audit rows, 53 stale sessions, 0 codes/responses/leases/media/releases
docs/, qa/, migration/, agent-ctx/  — all read; see EXECUTION_LOG reference table
```

Entry points: `package.json` scripts (`dev`, `build`, `start`, `test`,
`test:unit`, `test:api`, `db:push/generate/migrate/reset`, `lint`).
