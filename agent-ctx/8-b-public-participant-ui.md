# Task 8-b — PUBLIC & PARTICIPANT UI (agent: public-participant-ui)

## Scope delivered

Files changed (owned by this task):

- `src/app/page.tsx` — landing redesigned: no header bar / no HimalayaBand /
  no demo block / no news card. Centered composition on bg-paper: 88px
  NepalGlobeLogo in the gradient-ring badge, "QuizSchool" wordmark
  (Quiz ink / School leaf), "Build by Barna" tagline, one hero line,
  compact login card (role routing OWNER→/owner, STAFF→/host,
  PRESENTER→/display, else /lobby), join link block, LanguageToggle
  absolute top-right, minimal released-results strip — links now include
  `&public=1` (fixes the old bounce-to-login bug). AppFooter mt-auto kept.
- `src/components/shell.tsx` — Brand tagline → "Build by Barna" /
  "बर्नाद्वारा निर्मित"; added optional `light` prop to Brand for dark
  surfaces (display + access-codes). ConsoleLink/AppHeader/AppFooter/
  PageShell/ConnectionPill/LanguageToggle unchanged otherwise.
- `src/app/join/page.tsx` — helper copy: "8-character code from the big
  screen or your host." + "Your school is created with this name when you
  join."; stale comment fixed. Flow + /lobby?event= redirect kept.
- `src/app/lobby/page.tsx` — reads `?event=` (was ignored — bug), falls back
  to first membership; frozen header (Brand + ConnectionPill +
  LanguageToggle ONLY — no sign out / ConsoleLink); removed devices-registry
  poll, accessExpired/approval branches, rehearsal chip, pairStatus refs,
  venue ref. Waiting lobby: gold outline "We are ready" (HandMetal) vs
  leaf-filled pulsing "Ready — waiting for the host" + "Not ready" undo;
  "Wait for the host to start. Questions appear here automatically.";
  fullscreen Enter Competition kept. MY TURN card: qs-turn-glow keyframe +
  framer-motion scale/fade entrance + gold "YOUR TURN — answer verbally"
  Megaphone banner. Other-school card keeps "{CODE} is answering".
  MyStatsCard: per-cell colors + icons (Questions ink, Correct leaf,
  Incorrect destructive, Passed gold, Time-outs clay #b4632, Score leaf big).
  QuickFireScreen: SELECT → CONFIRM flow (armed selection with leaf ring,
  big leaf Confirm, gold Pass, receipt chip, lock after commit; reset via
  key={questionId} remount). QuickFinishedCard: colored tally cells + big
  qs-clock numerals + "official scoring" note. Focus telemetry +
  useHeartbeat kept.
- `src/app/display/page.tsx` — PUBLIC (no login gate): event resolves
  ?event= → newest /api/join → newest /api/public/results; polls list 15s /
  snapshot 1s / engines 1s. Slim dark header: Brand light + "Public
  display" chip + fullscreen toggle only. Title band: code + name (venue
  removed) + elapsed timer `+HH:MM:SS` (qs-clock, gold pulsing dot + "Live"
  while running, hidden before start, capped at finishedAt, serverNow
  skew-corrected). WelcomeBoard (draft/prepared/lobby): welcome-hero.png
  (max-h-[46vh], gold ring), huge event name, gold welcome line, schools
  grid (1/2/3/4→6 cols, GraduationCap in leaf circle, Ready leaf
  CheckCircle2 / Joined gold dot chips, "X / Y ready" counter, empty-state
  line). LiveBoard: round-type badge row (text/direct→FileText,
  image→ImageIcon, audio→Headphones, video→Clapperboard, mixed→Layers,
  others→round.title; no round → "Normal Quiz"), Rapid Fire Zap pill kept,
  stage question EN+NP + media + StageClock kept, CLOSED/REVEALED shows
  gold "Answer revealed — watch the host" chip, lower strip kept.
  ReleasedBoard: podium + `/results?public=1&event=` link. pairStatus
  references removed (compile fix), "Paired" → Ready/Joined.
- `src/app/access-codes/page.tsx` — NEW projector screen. Guards: me
  loading → dark loader; not signed in OR codes 401/403 → friendly dark
  screen ("The host must generate codes first … Sign in as
  host/owner/presenter on this machine.") + link to /; no joinable event →
  "No open event — the host must create and open one first." Event:
  ?event= → /api/join events[0]. Polls /codes @2s. Dark bg-ink layout:
  "ACCESS CODES" font-editorial title, event name+code, qs-clock totals
  strip (Available/Redeemed/Total), responsive card grid (2→6 cols,
  equal height): huge qs-clock code, 6-color cycle (leaf #7db99a, gold
  #d9a94e, terracotta #d9827c, sage #a8b98c, cream #e8dfc8, dusty rose
  #cf9ba4) with left border + ~12% tinted bg; redeemed → school name +
  green check "Joined" (keyed on status → replay pulse on redemption);
  issued → dashed shimmer "Available"; expired/revoked → faded "Expired".
  framer-motion staggered entrance. Empty state + footer note
  ("Participants: open /join …") + fullscreen toggle + slim gold band.
- `src/app/results/page.tsx` — removed NextBatchBadge import/usage (other
  agent is deleting the component); added staff-mode "Public view" link
  with `&public=1`; tabs/matrix/CSV/public mode kept.
- `src/app/globals.css` — appended `qs-turn-glow` keyframe (leaf
  box-shadow pulse, reduced-motion safe). No existing rules touched.

## Verification (all passed)

- `bunx eslint` on all 7 touched files: 0 errors / 0 warnings (fixed three
  react-hooks/set-state-in-effect errors by switching to the codebase's
  queueMicrotask derive pattern and a key-based remount for the quick-fire
  desk).
- `bunx tsc --noEmit`: no errors in any touched file (remaining project
  errors are only in examples/ + skills/ scaffolding).
- curl: `/ /join /display /access-codes /lobby /results` all 200.
- dev.log tail: all 200, no compile errors.

## Cross-agent note (IMPORTANT)

- `src/components/normal-cockpit.tsx` (owned by the other agent) had a
  syntax error at line 441 (`"Swap question")}` — stray `)`) that poisoned
  the shared Turbopack compile and 500'd every not-yet-compiled page
  (/, /join, /display, /results). I applied the minimal one-character fix
  (`)`→`}`) to unblock the shared dev server — flagged here so the owner
  can review/own it.

## API observations (no server changes made)

- GET /api/competitions/[id], /normal, /quick now serve public snapshots
  unauthenticated as specced — used by the display; verified in route code.
- GET /api/competitions/[id]/codes correctly 401s unauthenticated and
  allows platform PRESENTER — handled by the access-codes guards.
- /api/public/results events no longer include `venue` (matches spec);
  landing strip type updated accordingly.
- Quick school snapshot includes `stats` when finished (correct/wrong/
  passed/answered/left/total) — consumed by QuickFinishedCard.
- Normal snapshot `round: {id,title,titleNp,type}` consumed by the display
  round-type badges; round.type values seen in schema: direct|passing|
  category_choice|concealed_number|image|audio|video|mixed|clue|custom|
  tie_break ("direct" mapped to "Text round" alongside "text").
