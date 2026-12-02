# 05 — Workflows & State Machines

## 1. Event lifecycle (server-enforced, `competition.ts` LIFECYCLE)

```
draft ──prepare──▶ prepared ──openLobby──▶ lobby ──startCompetition──▶ running
  │                   │  ▲ closeLobby         │                            │
  └──▶ aborted        └──┼────────────────────┘                     suspend ▼ ▲ recover
                         │                                    paused ⇄ running
                         │         endCompetition / abort (from running|paused|recovery)
                         ▼                                              ▼
                      finished ──release──────────────────────▶ released ──▶ archived
                          └──finalize (legacy)──▶ finalized ──release──▶ released
                                                        (abort reachable from most states)
```
Terminal: `archived`, `aborted`. Skipping is refused (`canTransition`).
`finalize` remains accepted for older events, but a finished event can be
released directly — the host's post-event flow is finish → review/release →
end event.
Start gate (`assertStartGates`): 4 approvals (normalEngine, quickEngine,
rules, schoolsRegistered — count-gated + audited force) + rulebook
approved/locked + checklist hard gates (≥10 published NORMAL, ≥10 published
QUICK, ≥1 school) + **every eligible school ready**.
`endCompetition`/`abort`: finishedAt stamped (elapsed clock freezes), unused
codes expired, registries + leases revoked, active Quick runs finished/
aborted. `release` bumps the immutable `ResultRelease` revision.

## 2. Normal turn machine (`normal-engine.ts allowed()`)

```
TURN_PREP → SELECTION_OPEN → SELECTED → PUBLISHED → ANSWERING → ADJUDICATION
   ↘ (auto: SELECTED)          ↘            ↘            ↘ PASS_PENDING ↗
CLOSED → REVEALED (terminal)
```
- `openTurn` creates SELECTED directly (participant-selection SELECTION_OPEN
  is unreachable dead code — FEATURE_INVENTORY §17.1, confirmed: no UI path
  and openTurn never opens it).
- 2026-12-02 auto-advance: cockpit sends `autoPublish:true` so SELECTED is
  transient; verdict → reveal (1.6 s) → 6 s countdown → next openTurn.
- PASS_PENDING exists only under `host_choice` pass order (STANDARD_POLICY
  default) or when no auto candidate remains; timeout auto-passes in
  rotation; `maxPasses` (default 2) exhausts → CLOSED.
- Mic gate: `answerTriggeredAt` stamped by the active school
  (`normal.triggerAnswer`), reset on every pass. UI-law only (API accepts
  early verdicts — BUG_REGISTRY OPEN-06).
- Timer pause: `pausedRemainingMs`/`pausedAt` freeze the clock; sweep skips
  paused turns; resume re-arms from the frozen remainder.

## 3. Quick run state machine

```
pending (created by launch startRound or quick.prepare) → active (quick.start,
  tx: deadline + all per-school Fisher–Yates assignments) → finished
  (deadline reached — finalized on staff read; quick.finish; endCompetition) 
  or aborted (quick.abort / restart). Restart ⇒ NEW run row (history kept).
```
Per school: assignment `currentIndex` advances only on a committed,
deadline-valid, current-question submit; `currentIndex ≥ len` → finished.

## 4. Workflow traces (action → implementation)

| Actor action | Path (abridged) | Notes |
|---|---|---|
| Create event | /events dialog → POST /api/competitions → auto short code + 7 default rounds | rename/delete guards lifecycle |
| Import roster + codes | Launch tab → schools route `importSchools` → codes `generateSchoolCodes` (bound, 24 h TTL) | blocked after schoolsRegistered |
| School joins | /join auto-forward (preview resolves at ≥4 chars; forwards at recognised 8-char issued code) → POST /api/join → cookie + lease | BUG-09: works from draft |
| Approve rules | Rules tab → writeValues (per-book un-confirm) → confirmBook ×2 → aggregate `approved` | owner-only confirm |
| Start + play Normal | startCompetition → startRound NORMAL → openTurn(autoPublish) → mic gate → verdict → auto-advance | round cards govern rounds |
| Play Rapid | startRound QUICK (auto-prepare) → quick.start (permutations) → submit → finish | strict cutoff, no grace |
| Release results | Finish rounds → Results tab → POST results {op:release} → immutable revision → /results?public=1 | direct from `finished`; re-release = new revision |
| Key correction | Results tab → correctKey → reversal+replacement ledger + question revision → explicit re-release | F-01 leak affects Normal totals |
| Device replacement | redeem a fresh bound code → old lease+registry revoked → new session | old AuthSession stays valid (F-02) |
| Sign out | typed "i take the risk", server refuses EVENT_RUNNING while managing a live event | seat frees ~2 min after last poll |

## 5. Missing transitions / dead ends found

1. **Judge console**: judge role exists (scoped recommendation only) but
   there is no judge page; a judge logs in → no surface (SRS FR-002 optional
   judge is effectively latent). Recommendations can only be entered from…
   nowhere in the UI (cockpit strip renders only if a judge session views
   the host page — it cannot, seat lock is admin-only so a judge CAN view
   /events?event= read-only). Practically: judges are unused by design.
2. **Presenter**: `presenter` password login routes to /display; billboard
   requires staff/presenter — fine.
3. **Participant selection mode**: SELECTION_OPEN unreachable (no
   category/tile selection despite schema + engine plumbing).
4. **Recovery lifecycle**: `recovery` state is reachable (running→recovery)
   but nothing in the UI sets or observes it — dormant.
5. **endCompetition does not revoke device AuthSessions** — desks keep
   valid cookies (12 h) post-event (F-02 family; see 09).
6. **Round delete while a played round holds closed turns** — allowed only
   when no OPEN turn exists; closed history keeps `roundId` nulled
   (`deleteRound` reassigns) — results matrix unaffected (category-based).
