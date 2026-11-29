# Remaining Gaps (after R0–R2)

Everything below is **documented, not built** — deferred to R3+ per the
owner's authorization ("do not introduce major new functionality during the
current remediation phase"). Items the owner marked as established
requirements are tagged **[REQ]**.

## R3 — functionality gaps (owner-established requirements)

| ID | Gap | Where it would live | Notes |
|---|---|---|---|
| RG-1 [REQ] | **Concealed question selection** for applicable Normal rounds (category/tile board) | normal-engine SELECTION_OPEN path already exists; needs cockpit UI + desk board + `selectionTimeoutSeconds` behavior | dead code today; `openTurn` always skips to SELECTED. Also retire-or-build decision for the dead plumbing once built |
| RG-2 [REQ] | **Projector displays actual answer content on authorized reveal** | `normalSnapshot.questionPublic` gains `revealedAnswer` ONLY when turn is REVEALED; `/display` renders it | currently chip-only ("watch the host"). Privacy law unchanged: never before reveal |
| RG-3 [REQ] | **Tie-break support** (rules pending organizer) | new host-controlled tie-break mini-flow + ledger kinds | ties currently share rank |
| RG-4 | Judge surface (optional role) — only if the organizer ever wants it | cockpit judge strip exists; needs a judge login path (judges join by code) or a scoped console | currently latent |

## R3 — evidence gaps (unchanged from the audit, still gating)

| ID | Gap | Tooling status |
|---|---|---|
| RG-5 | **Load campaign 10→150 + 120-min soak** — capacity remains UNVERIFIED | `tests/local-only/` still missing → harness must be rebuilt against the actual API (R0 script + integrity suite give the building blocks: envelopes, cookie jars, oracles) |
| RG-6 | **Performance investigation follow-ups** | session-write throttle proposal (R2 §10) awaits approval + before/after measurement inside the campaign |
| RG-7 | Recovery drills DR-1..DR-4 + offline golden path (WAN-off) on this machine | documented in migration/POST_MIGRATION_TEST_PLAN; not yet executed here |
| RG-8 | Venue Phase D: physical AP/Wi-Fi rehearsal, projector HDMI/audio, freeze-lock armed blur-cycle | requires venue hardware |

## Hygiene / smaller items

| ID | Item | Notes |
|---|---|---|
| RG-9 | Bundled DB cleanup (NEWTEST-1 draft + 53 stale sessions + audit noise) | awaits explicit owner approval; `reset-data.ts --confirm` keeps accounts + site content |
| RG-10 | Operator docs referencing `--accept-data-loss` (LOCAL_SETUP §5/6, MIGRATION_GUIDE §4) | one-line updates after the R2 script change |
| RG-11 | Operator guide: mid-event device replacement has NO working API path (generateSchoolCodes refuses while running / after registration closes) — either add a host "re-issue for slot" op or rewrite the guide row; walked-in slots remain the workaround | discovered in R0 |
| RG-12 | Unused dependencies (~16 pkgs) + dead code (venue-setup, issueCode, SELECTION_OPEN — partially resolves when RG-1 lands, GET /api stub, `Question.points` display-vs-rulebook mismatch) | trim after a rebuild+test cycle; owner decision on dead code |
| RG-13 | `Question.points` is displayed in snapshots but scoring uses only the rulebook `normalCorrect` | either surface the rulebook points or hide the field to avoid operator confusion |
| RG-14 | Nepali copy needs a human linguistic review before a public event | unchanged |
| RG-15 | `GET /api/join?code=` preview unthrottled | cheap hardening candidate |
| RG-16 | Media route serves any event member any asset by id (incl. future-question media; ids unguessable) | accepted-risk or scope-to-asked later |
| RG-17 | Operator password rotation reminder: bundled DB still carries bootstrap passwords until the owner changes them in-app (seed env-overrides now exist for fresh installs) | LOCAL_SETUP §3 |

## Explicitly out of scope (owner directive)

- No synchronization migration (polling retained; SSE only as a measured
  fallback — see ADR-03 + R2 §10 historical benchmarks).
- No Docker, no AI model installation, no speculative architecture changes.
- No capacity claims: 100-device support remains UNVERIFIED until RG-5
  passes on the target hardware.
