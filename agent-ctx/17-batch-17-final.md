# Task 17 — Batch 17 final: the real-footage demo video, the interactive developer guide, and four bugs the recording flushed out

The user's ask: (1) verify all phases from the compressed plan are truly
done, (2) replace the previous /demo simulation with a **full demo video of
the actually-running product** (keep the old source), (3) build an
**interactive developer guide** covering everything behind the scenes, (4)
both files under `download/`, the demo viewable on the same /demo link,
(5) usual logs/docs/handover.

## Phase check (the "did you do all phases" verification)

Batch 16's record (`16-batch-16-final.md`) already documents Q1–Q8 + host
resilence as delivered with a 43/43 API regression pass and a browser
walkthrough. This batch re-verified: lint clean, every page 200, door
endpoint sane. **Recording the video as one continuous real event then
flushed out four genuine gaps** (below) — the strongest end-to-end check
the project has had, because the video literally cannot be recorded if the
pure-UI path is broken.

## The four bugs found & fixed (all in the golden path!)

1. **The 4th approval switch never existed in the UI** — the start gate
   requires all four approvals (`normalEngine, quickEngine, rules,
   schoolsRegistered`) but the Setup tab rendered only three switches, so
   NO event could ever be started through the UI alone (the verify script
   had always used the API with `force:true`).
   `src/app/host/page.tsx` SetupPanel: fourth row "Schools registered"
   with a live `registered/total` chip (from the launch GET's
   `registration` payload, which was already served and documented as
   "drives the schools-registered approval toggle" — only the UI was
   missing). Switching it on with schools unregistered offers the audited
   force-accept (`NOT_ALL_REGISTERED` → confirm → `force:true`), matching
   the server contract. `src/lib/types.ts` approvals type extended.
2. **The platform owner was locked out of staff-created events** —
   `requireRole` read only MEMBERSHIPS, so `owner` had no roles on
   DEMO-LIVE-1 (created by host1) and every subroute (ruleset GET,
   setApprovals, launch ops…) 403'd, making the designed owner-governance
   flow (Q8 approval, the Setup switches) impossible for events the owner
   didn't create. `src/lib/server/competition.ts` requireRole: a
   provisioning-capable platform OWNER now implicitly satisfies any
   wanted-list that includes "OWNER" (participant roles SCHOOL/JUDGE are
   never impersonated; per-event OWNER memberships remain for co-owners).
3. **The Reveal button was unreachable** — it sat inside the verdict bar,
   but the bar's render condition is `!noOpenTurn` and
   `noOpenTurn = turn.state === "CLOSED" || …` — i.e. the bar (and its
   Reveal button) vanish exactly when revealing becomes possible. After
   any verdict the host could never reveal through the UI.
   `src/components/normal-cockpit.tsx`: a gold "Reveal the answer" block
   now renders in the steering area, ABOVE the roundsComplete ternary so
   it appears in BOTH branches (the last question of the last round closes
   and completes together — the branch-switch is what hid it mid-recording
   in the first attempt). The dead in-bar button was removed with a note.
4. **/results crashed on first paint for staff** — the header rendered
   `<SignOutButton eventRunning={…comp.lifecycle} />` before the first
   snapshot landed (`comp` undefined) → TypeError → no `<main>` at all.
   This would hit the host's own "Results" header button every time.
   Optional-chained with a graceful unlocked-while-loading degrade.

## The demo video (real footage, 7 min 18 s)

`download/quizschool-demo-walkthrough.mp4` (1280×720 H.264 faststart,
7.0 MB, silent) + served at `/demo/quizschool-demo-walkthrough.mp4`.

- **Approach decision (the brainstorm the user asked for)**: AI video
  generation cannot capture a real UI — synthetic footage would
  misrepresent the product. Chosen instead: **Playwright screen capture of
  the live build** — authentic, reproducible, real data. The fixed
  limitation (Playwright's bundled ffmpeg-1011 lacks libvpx-vp9) was
  bridged by symlinking the system ffmpeg into
  `~/.cache/ms-playwright/ffmpeg-1013/ffmpeg-linux`.
- **Recorder**: `tmp-scripts/record-demo.ts` — 15 segments, each its own
  browser context (one webm per segment; ffmpeg concat → mp4). Injected
  via `addInitScript`: a smooth fake cursor (mousemove-following ring +
  click pulse), lower-third caption bar (`window.__cap`), and a
  "QuizSchool · DEMO-LIVE-1" badge. Host/participant sessions carried
  between segments via `storageState`. Off-camera API shaping (two school
  joins + setReady, rapid submits) uses the commands envelope
  `{requestId, payload:{command,…}}`.
- **Seed**: `tmp-scripts/seed-demo-event.mts` — idempotent DEMO-LIVE-1
  (wipe + recreate via the real APIs as host1): 2 enabled rounds (2+2
  assigned questions), 10+10 published banks (the checklist minimums!),
  3 schools with bound codes, rulebook values written but left
  UNAPPROVED so the owner approval happens on camera.
- **Story** (chapters on /demo): public page → staff sign-in → console
  tour (checklist · roster · both rulebooks) → owner seals the rulebooks
  + flips the four approvals (incl. the force-accept dialog) → prepare →
  open lobby → big screen → a school joins by code (fill board preview,
  desk, ready) → start (confirm + style chooser) → round cards (Q5) →
  ask/publish → the desk mid-question → correct → reveal → wrong → pass
  chain (half time, half points) → round 2 → all-rounds-complete →
  proceed to Rapid → rapid on the desk (options, Next, Pass) → host
  closes the set → Results tab → Release results → public released
  standings → Finish → runtime summary → sign-out phrase → outro.
- **/demo rebuilt**: chaptered video player (15 seek chips, current-chapter
  highlight via timeupdate), download link, links to the developer guide
  and the classic simulation. The old three-pane simulation is preserved
  verbatim at `/demo/classic` (source kept, page renamed
  ClassicDemoPage). Poster frame from the cockpit segment.

## The interactive developer guide

`download/quizschool-dev-guide.html` (155 KB, single self-contained file,
works offline via file://; also served at
`/demo/quizschool-dev-guide.html`). Built by a dedicated subagent from the
actual sources: system overview + polling architecture, **the action →
behind-the-scenes explorer (55 actions with exact fetches, server steps,
DB writes, cross-screen effects, error codes)**, all 28 models, 49 API
routes, 4 interactive state machines, auth/session deep-dive, engines,
host resilience, ops runbook. Verified headless (zero console errors,
explorer/filter/expand all work, no overflow at 1280/390px).

## Verification (this batch)

- `bun run lint` clean; all 9 user-facing routes 200.
- Full recording run end-to-end on a freshly seeded event (the strongest
  E2E check: every gate, dialog, poll-driven state flip and safety rail
  exercised through the real UI).
- Post-fix probes: staff `/results` renders with **0 page errors**;
  owner can approve + flip switches on a host-created event; the CLOSED
  reveal block appears in both steering branches.
- agent-browser: /demo video element plays (readyState 4, time advances),
  chapter seek jumps correctly, guide explorer + filter work, classic sim
  renders its panes, zero page errors anywhere.
- VLM frame QA on the stitched video: all sampled frames render with
  readable captions and visible cursor.
- dev.log clean through the recording (no 5xx).

## Known notes / candidate next steps

- `/results?public=1` logs a benign hydration warning (a
  `toLocaleString()` SSR/CSR mismatch once data lands; React recovers).
- `/host` has no event LIST picker — the console auto-selects the newest
  event + localStorage pin; "Back to events" therefore re-selects the
  newest. Fine for one-event-per-day operation; a picker is the natural
  next UX batch.
- `tmp-scripts/demo-segs/` keeps the raw segments + concat list; re-record
  with `bun tmp-scripts/seed-demo-event.mts && bun tmp-scripts/record-demo.ts`
  then the ffmpeg concat in `tmp-scripts/encode.log`'s command line.

## State left for the user

- `DEMO-LIVE-1` is FINISHED (the recorded event) and kept for exploration;
  its released results remain public at
  `/results?event=DEMO-LIVE-1&public=1`.
- All sessions revoked at handover → the landing starts clean
  (`hostActive:false`). Sign in again with host1/`host1234` or
  owner/`Barna2026`.
- `BATCH15-ROUN-5` is still RUNNING deliberately (unchanged from Batch 16).
- Credentials unchanged. The zombie host tab polling a deleted event (seen
  at batch start) died with the session revoke — refresh + re-login if a
  stale console tab is open anywhere.
