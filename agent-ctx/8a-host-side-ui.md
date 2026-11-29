# Task 8-a — HOST-SIDE UI refactor (QuizSchool)

Agent: host-side UI agent
Date: 2026 refactor, task 8-a
Scope: `src/app/host/page.tsx`, `src/app/owner/page.tsx`, `src/app/admin/page.tsx`,
`src/components/{launch-center,normal-cockpit,quick-cockpit,authoring-ui,rules-editor,states}.tsx`,
`src/lib/i18n.ts` (dead-key removal only). Deleted `src/components/venue-setup.tsx` and `src/app/design/`.
Did NOT touch: `src/app/page.tsx`, lobby/display/join/results, shell.tsx, lib/server/**, app/api/**.

## What changed

### src/app/host/page.tsx (full restructure)
- Tab order now: Setup (default, ListChecks) → Launch (Rocket) → Schools (Building2) → Rules (Scale)
  → Question bank (ClipboardList) → Rounds (Layers) → Cockpit (Timer) → Rapid Fire (Zap) → Results (Trophy).
  Venue tab + venue-setup import removed.
- Header: all lifecycle transition buttons REMOVED (they live only in the Launch Center now). Keeps role
  label, event code, event name (Nepali preferred), lifecycle + revision + server time, new ElapsedChip
  (`+HH:MM:SS`, qs-clock, pulsing dot while running, frozen after finishedAt), quick links to
  /display?event= and /results?event=. Venue display, Rehearsal badge, OFFICIAL gating notice removed.
- Setup tab: new `SetupPanel` — polls GET /launch @2000ms, renders `checklist.items` (CheckCircle2 /
  gold CircleAlert, detail, qs-clock count badge, hint when not ok), readiness strip ("Schools ready:
  X / Y" + not-ready school codes), "Engine approvals (owner)" card (three Switches posting
  `competition.setApprovals` via /commands when viewer.isOwner; read-only chips otherwise), and the
  draft-lifecycle Prepare event / Open lobby buttons (launch ops; server CHECKLIST_INCOMPLETE message
  is toasted as-is).
- Schools tab: Roster rewritten — no Add-school dialog (MANUAL_ADD_DISABLED era), no pairing UI at all.
  Columns: Code, Name (+nameNp), Ready chip, Online dot, Eligible Switch (PATCH /schools), Edit dialog
  (PUT /schools) + Delete with confirm (DELETE /schools).
- Guards kept: SCHOOL → /lobby redirect, no-event empty state, staff-view gate, snapshot error states.

### src/components/launch-center.tsx (rewrite)
- Exports `ElapsedChip` (offset-corrected event clock) and `LaunchChecklistItem` type (used by host page).
- Polls GET /launch @2000ms. Health strip (Service / Connected / Ready / Acknowledged) kept.
- Host actions card is the single lifecycle control point:
  draft → Prepare event; prepared → Open lobby; lobby → Close lobby + big Launch event button
  (DISABLED unless `checklist.hardGatesPassed && checklist.readiness.allReady`; failing checklist items
  and not-ready school codes rendered inline in gold); running → Pause/Resume/Finish (confirm, codes
  expire) + module state pills + "Choose the round to start" when neither module is active;
  finished → Finalize; finalized/released/aborted → Archive. ElapsedChip in the card header.
- Round-choice Dialog: "Which round starts first?" with Normal Quiz (BookOpenCheck) / Rapid Fire (Zap)
  option cards → POST op `startRound` {moduleType} + toast "Normal Quiz started — open the Cockpit tab" /
  "Rapid Fire prepared — open the Rapid Fire tab and press Start". Auto-opens once when lifecycle
  becomes running with no active module, or directly on Launch success. "Decide later" closes it.
- Access codes card: count input (default 60, 1–200, presets 30/60/100), Generate (POST /codes
  {op:"generate",count}) → "N codes generated", totals row (Available/Redeemed/Total from polling
  GET /codes @5000ms), "Open the access-codes screen" → /access-codes?event=… (target _blank),
  single-use note, "Extend device access +30 min" (op extend).
- Device registry kept (rename/approve/revoke only, /devices @2500ms). Per-school table kept without
  the Pair column. Rules & modules card without " (demo)" suffix. Audit feed kept.
- Removed: missingOfficialGates notice, NextBatchBadge, "Engines land in the next batch", startNormal
  (superseded by startRound), issueAll/issue code paths.

### src/components/normal-cockpit.tsx (steering rework)
- Gate message when module inactive: "The event is live. Choose Normal Quiz in the Launch tab …".
- Demo-policy banner removed (rulesStatus.isDemoPolicy / rulesDemo no longer referenced).
- Top bar: round select ("Whole bank (no round)" + enabled rounds with type label), question-limit
  control (Input + Set → `normal.setQuestionLimit`, ∞ icon when null), progress
  "Question {askedCount}[/limit]", big countdown kept.
- No open turn: ONE big green "Next question → {school of nextSchoolId}" button posting `normal.openTurn`
  with NO ownerSchoolId (auto-rotation + random unused pick). Limit-reached state (client-side detected
  or via QUESTION_LIMIT_REACHED code) with Raise +10 / Remove limit buttons. NO_QUESTIONS toasts the
  server message.
- SELECTED/TURN_PREP: question preview from the bank (prompt/format/points via authoring poll @6000ms),
  owner school, big gold "Ask question" (normal.publish), "Swap question" custom dropdown listing
  published questions with already-asked ones faded (opacity-50 + "asked" chip, uses usedQuestionIds).
- ANSWERING: countdown + Pause/Resume/Reset + mark-media + End passing & reveal kept.
- Verdict bar (full width): Correct (leaf CheckCircle2) / Wrong (destructive XCircle) / Pass (gold
  ArrowRightCircle) / Timeout (outline AlarmClock) + small Void + Reveal when CLOSED.
- PASS_PENDING: "Who gets the pass?" grid — attempted schools shown struck-through/faded, eligible
  others as buttons → `normal.choosePassRecipient`; End passing & reveal kept.
- Private answer panel works pre-publish too (falls back to the bank copy of the picked question);
  attempts list, judge recommendation strip, judge-only recommend buttons, audit drawer kept.
- Left column: active school row highlighted with inline `qs-active-glow` keyframe pulse; scoreboard
  sorted desc, negatives red. DevicePulse usage REMOVED entirely (decoupled from device-pulse.tsx).

### src/components/quick-cockpit.tsx (light)
- "Strict cutoff (rehearsal)" badge removed. Finished state adds the privacy note
  ("Each participant sees their own correct/wrong tally … full scoring appears in Results").
  Restart/abort/pending kept; DevicePulse kept (maps `online`, no pairStatus).

### src/components/authoring-ui.tsx
- EXPORT BUG FIX: QuestionPacks export is now fetch → blob → a[download="quizschool-pack.json"];
  non-OK responses parse the JSON error and toast `code — message` (the old <a download> hid 401/403).
- Module pills restyled as segmented tabs "Normal Quiz questions" / "Rapid Fire questions" with a
  one-line helper (Normal = private answer + verbal; Rapid = options + key).
- RoundBuilder "Gamble preset"/"Digital buzzer" StateDisabled chips removed; note text updated.
- QuestionPacks NextBatchBadge "CSV bulk authoring" removed. Pagination/filters/category chips kept;
  question cards get hover:border-leaf/40.

### src/app/owner/page.tsx (real CRUD)
- Test-accounts tab (GeneratePanel) and "Health & audit … next batch" dashed box REMOVED.
- Rehearsal/Official filter pills and mode badges removed (all events real).
- Events tab: cards (code, name, schools/ready, lifecycle badge) with Open (→ /host?event=), Rename
  dialog (name/nameNp → PATCH /api/competitions), Delete (confirm; only draft/prepared/aborted shown;
  DELETE /api/competitions). New event dialog: code + name + नापाली name, NO venue; POST then
  router.push(/host?event=id).
- Accounts tab: provisioning dialog kept; table now has Active/Disabled status chip (replaces
  Rehearsal/Real column) and per-row Edit (displayName/role/active/password reset → PATCH /api/users),
  Disable/Enable toggle (PATCH active), Delete (confirm → DELETE /api/users, server errors like
  USER_HAS_EVENTS toasted). Owner rows are protected (disabled actions + title hint).

### src/app/admin/page.tsx
- NewsManager usage/section and News nav entry removed (the import had already been dropped by another
  agent, leaving dangling `Megaphone`/`Badge`/`NewsManager` usages — now fully removed).
  Overview shortcut "Publish an announcement" replaced by "Browse the audit log".
  Overview / Health / Audit / Stats unchanged otherwise.

### src/components/rules-editor.tsx
- Rehearsal DEMO policy banner removed (isDemoPolicy dropped from the local interface). Added subtle
  info line when status === draft: "While undecided the engine runs the standard policy (60s direct,
  30s pass, fixed-half, max 2 passes)." No REHEARSAL_DEMO_POLICY reference existed to rename (the GET
  route already returns STANDARD_POLICY under ?meta=1; the editor never consumed that key).

### src/components/states.tsx
- NextBatchBadge component deleted.

### src/lib/i18n.ts
- Removed (grep-verified dead): rehearsalBanner, nextBatch, pairWithCode, pairCode, pair, approvedPairing,
  pairDenied (both dictionaries). KEPT demoExplore/demoNote because src/app/page.tsx (landing agent's
  file) still calls t(lang, "demoExplore"/"demoNote") at lines ~221–224 — removing them now would break
  that page's compile. The landing agent should drop that demo-exploration block, then these two keys
  can be deleted (marked with NOTE comments in the file).

### Deleted
- src/components/venue-setup.tsx
- src/app/design/ (whole folder)

## Verification
- `bunx eslint src/app/host src/app/owner src/app/admin src/components/{launch-center,normal-cockpit,
  quick-cockpit,authoring-ui,rules-editor,states}.tsx src/lib/i18n.ts` → 0 errors, 0 warnings.
- `bunx tsc --noEmit` → no errors in src/ (only pre-existing errors in examples/ and skills/ folders).
- curl: /host 200, /owner 200, /admin 200; dev.log shows clean compiles for all three routes.

## Notes for other agents
- `/access-codes` route does NOT exist yet — the Launch tab links to `/access-codes?event={id}`
  (target _blank) per the spec; whoever owns display pages should provide it.
- Landing page (src/app/page.tsx) still contains the demo-exploration block linking to the now-deleted
  /design — must be removed by its owner, after which the two demo* i18n keys can go.
- The old launch op `startNormal` still exists server-side (aliased to startRound NORMAL) but no UI
  sends it anymore.
- Launch GET now includes `checklist` and per-school rows WITHOUT pairStatus — UI types updated to match.
