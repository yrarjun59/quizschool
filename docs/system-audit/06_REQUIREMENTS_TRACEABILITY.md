# 06 — Requirements Traceability (SRS FR-001…021, NFR-01…10)

Sources: `01_QuizSchool_SRS.md` + `03_Decision_Register.md` (42 decisions) in
`/media/k2/SDisk/B&B/QuizSchool/QuizSchool_Development_Package [OG]/` — the
only requirements baseline in existence (the TDisk workspace never contained
them; this audit recovered them from the previous workspace, read-only).
SRS precedence rule: approved latest instructions > register > recommendations.
The 2026-12-02 GLM contract items (auto-advance, mic gate, per-book confirms,
all-in-one, runtime screen toggle) are treated as later approved requirements
and supersede SRS wording where they conflict.

Status legend: IV = implemented & verified (tests/browser evidence in this
export), IU = implemented but untested here, PI = partial, MOCK = simulated,
MISS = missing, NA = not applicable, **F-x** = related gap in 14_GAP.

| Req | Expected (abridged) | Implementation evidence | Status | Gaps/notes |
|---|---|---|---|---|
| FR-001 | Owner provisions accounts, audit, branding; no public default password | users route (admin gate), audit-admin, site-content, seed has documented default creds | PI | seed creds public in repo — change before events (OPEN-05); owner implicit HOST (Batch 17, intended) |
| FR-002 | Host controls session; judge scoped; one primary controller; school scoped | single-admin seat (409), requireRole, judge recommendation-only path | PI | judge has NO console surface (05 §5.1); **device revocation doesn't stop answering (F-02)** |
| FR-003 | Strong auth, throttle, CSRF, HttpOnly cookies | scrypt, throttle 5/5min, sameOrigin gate, HttpOnly Lax | IU | permissive sameOrigin fallback (F-08); LAN-HTTP limits documented |
| FR-004 | Lease unique per school; replacement revokes; every command validates lease | DeviceLease session-bound; setReady lease-checked | PI | **engine submits do NOT validate lease (F-02)**; expiry informational (known) |
| FR-005 | Event CRUD, roster bulk import, rehearsal/official separation | competitions CRUD, importSchools (≤200, dedupe) | IU | `mode` column OFFICIAL-only (rehearsal mode retired); roster codes bound |
| FR-006 | Bilingual bank, private answers/keys, options stable, media scoped, pack import/export | authoring.ts, question-pack.ts, media.ts, QUESTION_PACK_FORMAT | IV | deleteQuestion erases QuickResponses (F-04); updateQuestion can silently change a used key (F-05a); no audit trail (F-05b) |
| FR-007 | Rules editor draft→validated→approved→locked, unresolved values explicit | ruleset.ts: 10 gate fields, per-book confirms, verbatim source notes, STANDARD_POLICY visible draft | IV | `validated` vestigial; advanced fields not gated (defaults win) |
| FR-008 | Lifecycle with validated transitions, immutable finalized scores, releases deliberate | LIFECYCLE map, ResultRelease revisions, ledger | IV | recovery state dormant |
| FR-009 | Lobby readiness, host-only start, all-clients transition, reconnect resync | commands + launch ops + snapshots; BUG-11 desk law | IV | absent-school handling = mark ineligible (manual, documented) |
| FR-010 | Normal turn machine, concealed selection, verdicts, reveal after passing, no partial credit | normal-engine.ts full machine | PI | selection mode unreachable; **reveal shows chip only — answer text never rendered publicly** (SRS wanted public reveal; product decision per UX rounds); zero-award pass fallback (F-03) |
| FR-011 | Pass eligibility/order/max/timer/score per approved rules; ledger only | advancePass, passAwardFor, ScoreFact | IV | magnitude clamp + halving chain unit-tested; F-03 edge |
| FR-012 | Pause/resume with exact remainder; corrections as reversal pairs | pauseTimer/resumeTimer/resetTimer; correctQuestionKey | IV | F-01 leak; Normal-verdict correction is manual/ledger only |
| FR-013 | Rapid: same set, per-school persisted shuffle, strict single-question desk, early finish waits, deadline lock | quick-engine.ts startRun/schoolSnapshot | IV | shuffleOptions dead (documented); P2002→500 cosmetic (G-12) |
| FR-014 | Answer transaction: receipt time at ingress, atomic progression, idempotent, stale rejected | submitResponse (ingress `now`, mutex tx, unique constraints) | IV | receipts not actor-scoped + store-after-exec (F-06); same-school duplicate → 500 (G-12) |
| FR-015 | Server time authority, no per-second DB writes, sweeps | serverNow everywhere; deadline on submit; sweep on staff polls | IV | **AuthSession UPDATE per authenticated request** ≈ per-poll write (F-07) — the "no per-second DB writes" intent is violated at 100+ desks; measure |
| FR-016 | Fixed grace typed-configurable, unresolved blocks official start | quickGraceMs stored but ALWAYS 0 (strict), not among 4 gate fields | PI | grace effectively removed by decision (docs: strict cutoff labelled) — organizer should confirm |
| FR-017 | Transport with rooms/acks/snapshots (SSE/WS optional) | version-aware polling + ackedRevision + receipts | IV | polling chosen (owner-approved in prev migration); SSE measured FAIL there (ADR-03) |
| FR-018 | Failure workflows: disconnect, outage, crash restore, health endpoint | presence 15 s, restart-safe SQLite, /api/admin/health | IU | drills exist in docs; tests/local-only missing (G-10) |
| FR-019 | Deterministic integer scoring, ledger, ties shared, releases versioned | results.ts | PI | F-01 leak breaks "no duplicate counting" on corrections; negative totals OK |
| FR-020 | Correction with reason, rescore affected, preserve original, republish explicit | correctQuestionKey + audit | PI | F-01/F-05a undermine it (silent key edit bypasses reversal) |
| FR-021 | CSV w/ injection guard, print view, analytics | csvEscape/resultsCsv (BOM+CRLF), /stats, audit browse | IV | |
| NFR-01/02 | 100-device target; p95 ack ≤300 ms, propagation ≤500 ms | ANALYTICAL only (CAPACITY.md); zero load evidence in this lineage | MISS (evidence) | G-09/G-10: capacity UNVERIFIED; tests/local-only absent |
| NFR-06 | 1366×768 + 1080p, EN/NE, reduced motion | browser-verified in GLM rounds; Devanagari font bundled | IU | venue projector NOT RUN |
| NFR-07 | Offline L profile | grep-clean (no CDN/fonts/SDK); fonts local | IU | offline golden-path test must run on target (docs PNE-05) |
| NFR-08 | Secure by design | see 09 | PI | F-01..F-08 |
| NFR-09 | Reproducible build, migrations, env template | build proven; **no migrations dir**; `.env.example` missing from export | PI | G-03/G-13 |
| NFR-10 | Observability, ≥60 min soak | /api/admin/health exists; no soak ever run | MISS (evidence) | G-09 |

## Decision register (D01–D42) conformance highlights

Implemented as selected: D01–D10 Normal (with D03 selection custom **not
implemented** — random draw instead, O01 still open), D11–D20 Rapid
(persisted per-school shuffle, no back, pass permanent, feedback at release,
early finish waits), D23 no time-decay, D24 negative totals, D25 combined
raw sum, D26 ties shared (host tie-break **not implemented** — ties simply
share rank; O09 open), D27 host release, D28 corrections, D29 judge-only
second admin (latent), D30–D33 recovery basics, D34 strict cutoff (grace
dropped — O10 needs organizer confirmation), D35 key correction, D37
bilingual, D39 code-only join (replaced manual pairing — approved later),
D40 projector aggregate-only, D41 CSV/print, D42 site-content branding.
O01–O16 open items: see 17_OPEN_DECISIONS.

## Coverage metrics (methodology)

- Implementation coverage: of the 21 FRs, 12 fully implemented, 8 partial,
  1 missing-evidence-only (NFR targets) ⇒ ~74 % implemented (partial counts
  0.5). Excludes NFRs.
- Verified-functional coverage: behaviours verified by the 70-test suite +
  GLM browser rounds ≈ the integration/realtime surface only; corrections
  interplay, device revocation, capacity, offline, venue = unverified ⇒
  **verified ≈ 45–50 % of implemented behaviour** (honest lower bound;
  the suite's own header concedes inline engine logic is covered only
  end-to-end, and two of those paths are exactly where F-01/F-03 sit).
  No single completion percentage is claimed.
