# QuizSchool Refactor — API & UI Specification (2026 refactor)

This document is the single source of truth for the frontend refactor. The
backend described here is ALREADY IMPLEMENTED and verified with curl. Do not
change API shapes without updating this spec.

## Context

QuizSchool runs an inter-school quiz competition for 60+ participants and one
host on a LOCAL network. Stack: Next.js 16 App Router, polling-only sync
(no websockets), SQLite via Prisma, shadcn/ui, bilingual EN/NE.

Operator accounts (seeded): `owner` / `Barna2026` (OWNER), `host1` / `host123`
(STAFF), `presenter` / `present123` (PRESENTER).

## Core workflow (the golden path)

1. Owner/host logs in (username+password) → host dashboard.
2. CREATE EVENT (code + name + optional Nepali name; NO venue field anymore).
3. SETUP TAB (first tab): prepare checklist with checkmark items:
   - Schools joined via access codes (count)
   - Normal Quiz bank ≥ 10 published (progress "x / 10")
   - Rapid Fire bank ≥ 10 published (progress "x / 10")
   - Rounds configured (recommended, not blocking)
   - Rulebook approved (Rules tab)
   - Engine approvals (owner toggles Normal engine / Rapid engine / Rulebook)
4. LAUNCH TAB: generate access codes (count input, default 60). Codes appear
   on the /access-codes projector screen. Schools join at /join with a code +
   their school name — the SCHOOL IS CREATED AUTOMATICALLY (S-001, S-002 …).
   There is NO pairing step anymore (code redemption IS the join).
5. Schools click "We are ready" in their lobby (ready flag, different styling
   for ready vs not-ready).
6. LAUNCH: the Launch button is enabled only when the whole checklist passes
   AND every eligible school is ready. On click → dialog asks WHICH ROUND:
   "Normal Quiz" or "Rapid Fire" → POST startRound with moduleType.
7. Elapsed timer (HH:MM:SS counting up from startedAt) shows on host header
   and public display until the event finishes.
8. NORMAL QUIZ (host steers, one command per action):
   - "Next question" → server auto-picks the NEXT SCHOOL in rotation and a
     RANDOM UNUSED question (never repeats; asked ids tracked on turns).
   - "Ask" (publish) → question shown everywhere, 60s timer starts.
   - Verdicts: Correct (turn closes; next turn auto-targets next school) /
     Wrong or Pass → host picks the recipient school (half points, 30s) /
     Timeout → AUTO-PASSES to next school in rotation.
   - If nobody answers correctly: host can Reveal the answer.
   - Pause / resume timer available.
   - Question limit: host can set max questions (module config).
9. RAPID FIRE: same questions for all schools, each school gets its own
   shuffled order. Participant selects an option then CONFIRMS (or PASSes) —
   no going back. After time end each participant sees their own tally:
   correct / wrong / passed / left.
10. Results: host releases → public results page. Host can reveal answers.

## Removed features (do NOT reference)

- Venue field (schema column dropped) — no venue anywhere.
- Manual school registration (schools come ONLY from access codes).
- Pairing (PairRequest, pairing.approve/deny, participant.claimPair) — GONE.
- News & announcements (whole feature: API, pages, manager) — GONE.
- /design demo page, "demo exploration" links, NextBatchBadge, "planned for
  next batch" texts, rehearsal/demo badges and demo policies — GONE. All real.
- REHEARSAL mode: every event is real (mode OFFICIAL in API but do not show
  mode badges in the UI).

## API reference (changed / new parts only)

### Event snapshot — GET /api/competitions/[id]
- Works UNAUTHENTICATED now (public display): returns `public: true` and a
  read-only snapshot (schools without lease details, no viewer roles).
- `competition.startedAt`, `competition.finishedAt` (ISO or null) added for
  the elapsed timer. `venue` is GONE.
- SchoolView: `pairStatus` REMOVED; has `ready`, `readyAt`, `online`, `eligible`.

### Events — POST /api/competitions {code, name, nameNp?}
- PATCH /api/competitions {id, name?, nameNp?} — rename (not while running).
- DELETE /api/competitions {id} — owner only, draft/prepared/aborted only.

### Users (owner CRUD) — /api/users
- GET list (owner), POST create {username, displayName, password?, platformRole}
- PATCH {userId, displayName?, platformRole?, active?, password?} — deactivating
  revokes sessions. DELETE {userId} — blocked while the user runs live events.
- The old synthetic batch generation is REMOVED.

### Launch Center — GET /api/competitions/[id]/launch
Response now includes:
```jsonc
{
  "competition": { ..., "startedAt": "...", "finishedAt": "..." },
  "health": { serviceUp, connected, ready, acknowledged, schoolsTotal, ... },
  "checklist": {
    "items": [
      { "key": "schools|normalBank|quickBank|rounds|rules|approvals|codes",
        "ok": true, "count": "3 / 10", "detail": "...", "hint": "..." }
    ],
    "hardGatesPassed": true,
    "readiness": { "total": 5, "ready": 5, "allReady": true },
    "minQuestions": { "normal": 10, "quick": 10 }
  },
  "schools": [ { id, code, name, eligible, ready, online, ackedRevision, ackCurrent } ],
  "modules": { "normal": {...}, "quick": {...} },
  "ruleset": { "status": "draft|validated|approved|locked" },
  "recentAudit": [...]
}
```
NOTE: schools[].pairStatus REMOVED.

### Launch ops — POST /api/competitions/[id]/launch {op, requestId, ...}
- `prepareEvent` — draft → prepared (validates banks/rules/approvals, NOT schools).
- `openLobby` / `closeLobby` — as before.
- `startCompetition` — lobby → running. Full gate: approvals + rulebook
  approved + checklist (schools ≥ 1, banks, rules, approvals) + ALL eligible
  schools ready. Sets startedAt. Errors: APPROVALS_MISSING,
  RULES_NOT_APPROVED, CHECKLIST_INCOMPLETE, NOT_ALL_READY (message is
  user-readable — toast it).
- `startRound` {moduleType: "NORMAL" | "QUICK", questionCount?, durationSec?}
  — activates that module. For QUICK it auto-prepares a run (question count
  capped to bank size) so the cockpit is one click from Start.
- `suspend` / `recover` / `endCompetition` (sets finishedAt, expires codes) /
  `abort` / `archive` — as before. `finalize` remains for legacy events but
  is no longer required; results can be released directly from `finished`.

### Access codes — /api/competitions/[id]/codes
- POST {op: "generate", count: 1-200} → {generated, expiresAt, totalUnused}.
- POST {op: "extend", minutes} — extends device access windows.
- GET → the code sheet (host/owner/presenter):
```jsonc
{ "codes": [ { "id", "code": "PFADN5UH", "status": "issued|redeemed|revoked|expired",
               "schoolCode": "S-001", "schoolName": "Gyanodaya School",
               "redeemedAt", "expiresAt", "createdAt" } ],
  "totals": { "total": 60, "redeemed": 12, "available": 48 } }
```
- The old ops issue/issueAll/issueVenue are REMOVED.

### Join — POST /api/join {code, schoolName, competitionId?}
- Generic pool codes: the SCHOOL IS CREATED on redemption (S-001, S-002 …).
- GET /api/join → {events: [...]} (joinable events; also used by display).

### Normal engine — GET /api/competitions/[id]/normal
- Works UNAUTHENTICATED (public display view — no private answers).
- Snapshot additions:
```jsonc
{
  "round": { "id", "title", "titleNp", "type" } | null,  // current round for display
  "usedQuestionIds": ["..."],     // staff only — fade asked questions in pickers
  "askedCount": 3,
  "questionLimit": 20 | null,     // module config
  "nextSchoolId": "...",          // school that owns the NEXT turn (rotation)
  "rulesDemo": false              // always false now
}
```
- Commands (POST, envelope {requestId, payload:{command,...}}):
  - `normal.openTurn` {roundId?, ownerSchoolId?} — owner OPTIONAL (auto
    rotation), question AUTO-PICKED RANDOM (never repeats). Errors:
    NO_QUESTIONS (readable message), QUESTION_LIMIT_REACHED, NO_SCHOOLS.
  - `normal.publish`, `normal.startTimer`, `normal.pauseTimer`,
    `normal.resumeTimer`, `normal.resetTimer`, `normal.markMediaReady`,
    `normal.adjustTimer` {deltaSeconds}, `normal.verdict` {verdict:
    correct|incorrect|timeout|void|pass}, `normal.choosePassRecipient`
    {schoolId} (when PASS_PENDING), `normal.endPassingAndReveal`, `normal.reveal`,
  - NEW `normal.setQuestionLimit` {questionLimit: number | null}.

### Quick engine — GET /api/competitions/[id]/quick
- Works UNAUTHENTICATED (aggregate only).
- School snapshot now includes, when finished (time end or all answered):
```jsonc
"stats": { "correct": 6, "wrong": 2, "passed": 1, "answered": 9, "left": 1, "total": 10 }
```
- Commands: quick.prepare {questionCount, durationSec}, quick.start,
  quick.finish, quick.restart, quick.abort, quick.submit {questionId, optionId|null}.

### Commands — POST /api/competitions/[id]/commands
- Available: participant.setReady {ready}, participant.heartbeat
  {ackedRevision}, participant.focusEvent {focusType},
  competition.setLifecycle {to} (host; same gates as startCompetition),
  competition.setApprovals {approvals} (OWNER only),
  module.reorder {order}.
- pairing.* and participant.claimPair are REMOVED.

### Authoring — /api/competitions/[id]/authoring
- createQuestion accepts `question.moduleId` alone (type derives from module).
- Export: GET /api/competitions/[id]/pack (host/owner). The UI MUST use
  fetch + blob download + error toast (the old <a download> could not show
  the 403/401 JSON errors — that was the "export error" bug).

### Ruleset — /api/competitions/[id]/ruleset
- Ops: writeValues {values}, applyPack {packId} (pack "standard-normal" now
  covers ALL fields incl. Rapid Fire scoring), transition {to: validated|
  approved|locked} (approved/locked are OWNER-only). The GET response's
  `REHEARSAL_DEMO_POLICY` key was renamed `STANDARD_POLICY`.

## Design tokens (globals.css)
- Paper `bg-paper`, ivory `bg-ivory`, ink, leaf (green), gold, terracotta/clay,
  secondary-slate. Fonts: Manrope (UI), Fraunces (`font-editorial`),
  NotoSansDevanagari (`font-np`), clock numerals `qs-clock`.
- NO indigo/blue. Use leaf for primary actions, gold for warnings/secondary,
  terracotta for danger accents.

## Shared components available
- `src/components/shell.tsx`: Brand, ConnectionPill, LanguageToggle,
  AppHeader, AppFooter, PageShell, ConsoleLink.
- `src/components/states.tsx`: StateLoading, StateEmpty, StateError,
  StatePending, StateDisabled (NextBatchBadge is REMOVED — delete it).
- `src/lib/client/hooks.tsx`: usePolling (active/idle intervals), useMe,
  useHeartbeat, LanguageProvider/useLang.
- `src/lib/client/api.ts`: apiGet/apiPost (command envelope), errMessage.
- shadcn/ui full set in `src/components/ui`.
- framer-motion is installed (use for the turn highlight + code animations).
