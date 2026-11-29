# IMPL-4 — Join page (code-only redemption) + Lobby (leave event, engine gating)

Files touched (only these two, as scoped):
- `src/app/join/page.tsx`
- `src/app/lobby/page.tsx`

## A) src/app/join/page.tsx — event picker removed, code-only join

Backend consumed (already implemented, not re-done): POST /api/join resolves the event from `{ code }`
alone; GET /api/join?code=... preview returns `preview.eventCode/eventName`.

Changes:
1. Removed the event-selection `<select>` block (old lines 146-163), the `JoinEvent` interface,
   `events`/`eventId` state, and the plain `GET /api/join` events-list fetch effect (old lines
   72-80) — it became unused. Removed the `StateLoading` import (form no longer waits on the list).
2. Preview effect now fetches `GET /api/join?code=...` with NO `&event=` param; deps reduced to
   `[code]`. Debounce (400ms), sequence guard, and `< 4` chars reset behaviour kept.
3. Join POST body is now exactly `{ code: code.trim().toUpperCase() }` — no competitionId/eventId.
4. Submit button: `disabled={busy || !code}` — the `(events.length > 1 && !eventId)` requirement is
   gone; `required` + input length/format validation unchanged.
5. Preview identity card now shows the resolved event with a bilingual labelled badge
   ("Event" / "कार्यक्रम") beside the school identity: leaf-tinted pill + `EVENTCODE · EventName`
   (uses `preview.eventCode` / `preview.eventName`).
6. Kept: `/join?code=` prefill, ApiCallError/throttle message display, success receipt card +
   900ms redirect to `/lobby?event=<competition.code>` (response still carries `competition.code`).

## B) src/app/lobby/page.tsx

### B1) Leave event control (new `LeaveEventControl` component, lines ~793-855)
- Low-emphasis ghost Button, crimson tones (`text-destructive hover:bg-destructive/10`), `LogOut`
  lucide icon (DoorExit does not exist in the installed lucide-react; verified), label
  "Leave event" / "कार्यक्रम छोड्नुहोस्"; shows a Loader2 spinner while the request is in flight.
- Placement: bottom of the main column, after the engine-mode panels (lines ~430-435), inside the
  SCHOOL-role-gated fragment. Rendered only when `comp.lifecycle` is draft/prepared/lobby.
- Click opens shadcn AlertDialog: title "Leave this event?" / "यो कार्यक्रम छोड्ने?", body
  "Your school slot and access code are released. You can re-join with a new code while the lobby
  is open." / ne translation, destructive confirm "Yes, leave" / "हो, छोड्नुहोस्", cancel
  "Cancel" / "रद्द गर्नुहोस्".
- On confirm: `POST /api/join { op: "leave", competitionId: eventId }` (the resolved internal id
  state, same variable every other poll uses). Success → `window.location.href = "/"` hard nav
  (cookie cleared server-side). Error → inline `role="alert"` message with the server message
  (ApiCallError.message, e.g. INVALID_STATE / FORBIDDEN_ROLE / UNAUTHENTICATED).

### B2) Engine mode gating — FINDINGS
BEFORE: the desk's render chain was
`quickPoll.question ? QuickFireScreen : quickPoll.stats ? tally : quickPoll.finished ? awaiting
: (lifecycle running|paused ? LiveNormalScreens(enginePoll.data) : waiting-lobby)`.
I.e. while the event ran, ANY gap in the school's Rapid question stream (run not yet started /
between questions) fell through to `LiveNormalScreens`, which rendered the /normal snapshot
regardless of which module was actually ACTIVE — `LiveNormalScreens` only checked the normal
engine's own `moduleState` (active/paused → play UI). So a stale normal turn/question (or the
misleading "Normal Quiz is running — waiting for your turn" card) could show while Rapid was the
live module. It did NOT gate on `competition.modules` at all (that field was never read).

AFTER (minimal fix):
- Computed `normalLive` / `quickLive` from the snapshot's `comp.modules`
  (`ModuleView.state`: pending/active/paused/finished) — lines ~207-216. Missing module info falls
  back to the legacy permissive behaviour (defensive for module-less data).
- Normal play panel (`LiveNormalScreens`) now renders ONLY when the NORMAL module is
  active/paused (lines ~338-359). Otherwise, while the event runs, a neutral `WaitingCard`
  "Waiting for the next round" / "अर्को राउन्डको प्रतीक्षामा" shows instead of stale Normal content.
- Rapid play panel (`QuickFireScreen`) additionally gated on the QUICK module being active/paused
  (line ~308) so a question belonging to a finished/pending run is never rendered. Paused is
  included (deliberate, reported deviation from "active" only): a paused round freezes on screen
  instead of yanking the in-flight question — matches how Normal treats paused.
- Quick tally / awaiting-results cards left untouched (data-driven post-round states).
- Heartbeat, readiness, focus telemetry, freeze-lock: untouched.

## Verification
- `bunx eslint src/app/join/page.tsx src/app/lobby/page.tsx` → exit 0, no findings.
- `bunx tsc --noEmit` → no errors in either edited file (remaining errors are pre-existing in
  unrelated files: host page, news lib, normal-engine, examples/, scripts/).
- dev server: GET /join 200, GET /lobby 200, clean compile in dev.log.
