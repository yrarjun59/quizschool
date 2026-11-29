# QuizSchool — Bug Registry (QA 2026-11-28)

Defect classes per protocol §20. "Fixed" entries name the commit that
carries the repair; every fix was re-verified (test suite re-run green /
browser re-check).

## Fixed this round

### BUG-01 (P2, data hygiene) — Orphaned dev-* accounts after event delete
- **Repro**: admin creates event → schools redeem codes → admin deletes the event → `dev-school-*` User rows and their AuthSessions survive forever (5 orphans found in the live DB during this QA).
- **Root cause**: the DELETE handler cascaded `Competition` (removing Memberships) but synthetic participant Users are parent-side rows — nothing removed them.
- **Impact**: unbounded account/session accumulation; stale (harmless but valid) sessions.
- **Fix**: collect the event's `isRehearsal` users before the cascade, delete them after (sessions/leases cascade; audit actor is SetNull so the trail survives). Commit `8614e04`. Regression check `l3` added to `tests/integration/full-flow.test.ts` (asserts zero orphan accounts after delete). Pre-existing orphans purged.

### BUG-02 (P1, functional) — Create-event navigates to `?event=undefined`
- **Repro**: /events → New event → fill name → Create. Event IS created, but the client navigates to `/events?event=undefined` → "Event not found" error screen. Zero console errors (silent).
- **Root cause**: `CreateEventDialog.submit()` read `r.code`, but `apiPost` returns the full `{ok, data}` envelope — the code lives at `r.data.code`.
- **Fix**: unwrap `r?.data?.code` (with graceful fallback to list polling). Commit `9b0143d`. Browser-verified: create → navigates to `/events?event=QA-BR-VERIFY`, workspace opens with correct heading/tabs.

### BUG-03 (P2, UX) — /news on empty DB shows an error state
- **Repro**: fresh install (no events) → /news → "Something went wrong / No events found." instead of a friendly empty state.
- **Root cause**: the event-resolution effect treated "no joinable events" as `err`.
- **Fix**: separate `noEvents` state → friendly bilingual "No events yet" empty state; errors reserved for network failures. Commit `9b0143d`. Browser-verified.

### BUG-04 (P3, UX) — /results?public=1&event=<unknown> spins on Loading forever
- **Root cause**: the released-results poll throws on 404; `usePolling` kept `data` null and the render only had a loading branch.
- **Fix**: surface `resultsPoll.error` → clear "Event not found — the link may be wrong or expired." + home link. Commit `9b0143d`. Browser-verified.

### BUG-05 (P3, UX) — Staff /results with zero events spins on Loading forever
- **Root cause**: auto-select needs `competitions[0]`; with an empty list `eventId` stays null and the loading branch is unconditional.
- **Fix**: `noEventsAtAll` branch → friendly "No events yet" + "Go to Events" button. Commit `9b0143d`. (Code-verified; staff-with-zero-events needs a login the browser pass had already spent — covered by the same render path as BUG-04.)

### BUG-06 (P3, copy) — "Build by Barna" grammar + duplicated footerLine default
- **Repro**: navbar brand tagline, /display + /access-codes credit lines, demo panes, and the in-code `DEFAULT_SITE_CONTENT.footerLine` all said "Build by Barna" / "System Imagined and Build by Barna"; the Nepali footer default was English.
- **Fix**: "Built by Barna" / "System imagined & built by Barna" + proper Nepali default everywhere (shell.tsx, site-content.ts, page.tsx, display, access-codes, demo panes). Commits `f4a0cd1`, `9b0143d`.

### BUG-07 (P3, visual) — Footer "landing-page" restyle
- The previous footer (dark charcoal band, Platform/Host link columns, 2×2 feature-chip stamps) was replaced with a spacious minimal band per user request: paper background, brand + tagline left, single quiet inline link row right, hairline rule, credit line; mobile safe-area padding; `unobtrusive` variant kept for live-quiz pages. VLM-reviewed (desktop clean; mobile clean). Commit `f4a0cd1`.

### BUG-08 (P3, resource/robustness) — Stale signed-out tabs poll forever at full cadence
- **Repro**: sign in → open `/events` → sign out in another tab (or let the session die) → the stale tab keeps `GET /api/competitions` returning 401 every ~6 s indefinitely (observed live in dev.log after the final QA commit: an unbroken 401 stream).
- **Root cause**: `usePolling` scheduled its next tick with the same active/idle interval regardless of error type — a 401 (session gone) was retried as aggressively as a live-competition poll.
- **Impact**: pointless load per stale tab (≈10 req/min each); on the target LAN with many devices this compounds. No data risk (all 401s correctly rejected server-side).
- **Fix**: cadence decision extracted to `src/lib/client/poll-rhythm.ts` (pure, unit-testable); a 401 now backs off to 30 s (+jitter); non-401 errors (network blips, 409) keep the normal rhythm; any later success restores it automatically. Regression: `tests/unit/poll-rhythm.test.ts` (u1–u6).
- **Verified**: unit 9/9; full suite 70/70 (integration 117/117 intact); browser-measured 401 retries 34.4 s apart on signed-out `/events`, and 6.1–7.0 s cadence resumed immediately after sign-in without a reload; zero console/page errors.

### BUG-09 (P2, functional/UX) — Valid codes rejected while the event is still a draft
- **Repro (user-reported, 2026-11-29)**: host creates the event → imports the school roster → generates codes (the billboard auto-opens) → participant enters a VALID code on /join → "That code isn't recognised — double-check the code on the billboard." No console errors; the school preview never appears either.
- **Root cause**: `findEventByCode` and `redeemCode` only accepted lifecycles `prepared/lobby/running/paused` — but the host's natural journey (roster → codes → billboard) happens at **draft**, so valid codes resolved to nothing and fell through to the generic NOT_FOUND.
- **Impact**: participants could not join at the exact moment the venue flow encourages joining; the error blamed the code instead of the state.
- **Fix**: codes resolve and redeem from `draft` onward (finished/archived still refuse). The lobby already renders a waiting state for draft members and the leave flow already supported them; the prepare/start gates are untouched. Join-page errors are now bilingual and code-specific. Regression: `g8a–g8d` in `tests/integration/full-flow.test.ts`. Browser-verified end-to-end (school preview → join → waiting lobby → host sees the desk Online → lobby open → ready → start).
- **Companion UX change (user request, same round)**: the Rules tab was simplified — the "Rule packs (presets)" card and the separate Validate/Lock buttons were removed; the tab now has a two-button flow (Draft = instant save, Confirm = approval via a popup that lists every rule value in detail). New events seed the STANDARD_POLICY as the visible draft (engine behavior unchanged — `effective` already merged it). Test `f1` updated accordingly.

### BUG-10 (P3, robustness) — Raw 500s when an event is deleted mid-poll
- **Repro (found in the 2026-11-29 manual pass)**: workspace tab polls `/launch` + `/normal` while the admin deletes the event from elsewhere → the request resolves the competition, the delete cascade lands mid-request → `setupChecklist` throws an unhandled `DomainError NOT_FOUND` (launch GET) and `getOrCreateRuleset` hits Prisma `P2003` FK violation (normal GET) → both surface as raw 500s.
- **Impact**: log noise + a stale tab gets an internal-error response instead of a clean 404; could mask real faults.
- **Fix**: `getOrCreateRuleset` maps P2003 → `DomainError NOT_FOUND`; the launch and normal GET routes map `DomainError` → its proper status. Verified with a dedicated race repro (28 concurrent responses across the delete window: all 200/404, zero 500s — `tmp-scripts/bug10-repro.mts`).

## Found by earlier rounds (carried, already fixed — regression-covered)

- **Negative-marking inversions** (2025-11-28 refactor): Normal penalties stored as positive awards; Rapid quickWrong/quickPass added instead of subtracted. Fixed with negative ledger facts + magnitude clamps; now asserted exactly by tests `t4` (−2), `j-rapid wrong` (−1), engine unit tests.
- **Mode-isolation leak** (2025-11-28): previous round's question surfaced while the sibling module was active. Fixed via module parking + snapshot gating; regression `i. isolation` + `SIBLING_ROUND_ACTIVE` both directions.
- **Hydration mismatch** on `/results?public=1` (window.location in useState initializer) — fixed with useSearchParams + Suspense (earlier round).

## Open (not fixed — documented decisions)

| ID | Sev | Item | Disposition |
|---|---|---|---|
| OPEN-01 | P3 | `/display` with no events waits on "Looking for the event …" forever | By design for a projector that auto-attaches; acceptable (documented) |
| OPEN-02 | P3 | "New event" button sits top-right of the heading row (Demo is top-left) | Cosmetic placement nit; left as-is |
| OPEN-03 | P3 | Disabled Join/Sign-in buttons and some helper text have low contrast (VLM observation) | shadcn default disabled styling; flagged for the design pass |
| OPEN-04 | P4 | Structural gaps list (selection-mode unreachable, dead code) | See `FEATURE_INVENTORY.md` §17 — no SRS requirement violated |
| OPEN-05 | P4 | `seed.ts` host1 password mismatch note (host123 vs re-hashed host1234) | Operator should reset passwords after fresh seed anyway; documented in LOCAL_SETUP |
| OPEN-06 | P4 | The mic-trigger gate is UI-law only: the raw `/normal` API still accepts a verdict before the desk's trigger | Deliberate — the host is the single trusted seat, and the timeout sweep must never stall on a dead desk; the product requirement (verdict buttons appear only after the mic) is fully enforced in every surface. Documented in the handoff contract item 15 (2026-12-02) |
