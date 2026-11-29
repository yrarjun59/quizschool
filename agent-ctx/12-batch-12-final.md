# Task 12 — Batch 12 final: public landing, URL login, short codes, demo, docs

Coordinator-run batch (plus Tasks 1-5 delegated to subagents; Tasks 1 and 5
timed out near completion and were verified + surgically finished by the
coordinator).

## Delivered

### 1. Public landing transformation (Task 1 + coordinator polish)
- `src/app/page.tsx` rewritten: NO login form. Nepal flag (constitutional
  double-pennant, waving) top-center, identity badge, "Build by Barna",
  CuriousBrainHero centerpiece, editable hero copy from `/api/site`
  (heroTitle/heroSub/welcomeMessage/adLine+adEnabled/joinLine/footerLine with
  hardcoded fallbacks), join CTA, "watch the demo" link, released-results
  strip (links use `ev.code`), NepalMapBrain band, discreet "Staff sign-in"
  link, AppFooter (mt-auto).
- `src/app/login/page.tsx` NEW: URL-protected staff sign-in (exact login
  logic moved from the old landing; role routing OWNER→/owner,
  STAFF→/host, PRESENTER→/display, SCHOOL→/lobby).
- `src/components/nepal-flag.tsx` NEW: SVG double-pennant, moon + 12-ray
  sun, `qs-flag-wave` keyframe, reduced-motion static.
- `src/components/curious-brain-hero.tsx` NEW: child side-profile silhouette
  + ONE-canvas 24 s phase loop (questions → neurons → globe w/ Nepal pin →
  galaxy → rest), bilingual cross-fading captions, reduced-motion static
  composite. Iterated with a vision model until clean: question spawns moved
  off the cheek, lash/brow/hair strokes removed (read as artifacts), stage
  wash strengthened, `text-balance` on the hero title.
- `src/components/nepal-map-brain.tsx` NEW: Nepal silhouette + neural pulses
  + "Proudly built for Nepal" caption.
- `src/components/nepal-globe-logo.tsx`: whole badge now clips to one clean
  disc (the square-canvas spill read as a gray box behind the ring).
- `src/lib/i18n.ts`: dead demoExplore/demoNote keys deleted (grep-verified).
- `src/app/globals.css`: one marked Batch-12 keyframe block appended.

### 2. Short event codes everywhere (Task 2)
- `POST /api/competitions`: blank code → auto-generate `SLUG-N` (slug from
  name, clamp 12, uniqueness loop, ≤16 chars, EVENT fallback).
- All `?event=` links now carry the code: owner Open + create redirect,
  host quick links, display results link, results public-view link, join
  redirect, lobby matches `?event=` against id OR code.
- Sweep: `rg 'event=\$\{[^}]*\.id\}'` → zero.

### 3. Admin enhancements (Task 3)
- Site content section (bilingual editor + live preview + Save/Reset +
  role gating, PUT /api/site diff-patch).
- "Watch the system demo" + "Edit site content" overview shortcuts.
- Admin host link uses the short code.

### 4. Demo simulator (Task 4)
- `/demo` + `src/components/demo/*`: 17-scene / 119 s scripted story across
  three panes (public display, participant desk, host cockpit), ONE rAF
  clock, pause/restart/0.5×/1×/2×/scrubber, bilingual captions,
  reduced-motion step mode, ZERO network calls (grep-verified).

### 5. Capacity assessment (coordinator)
- `docs/CAPACITY.md`: analytical 100-user assessment (request math, WAL
  analysis, bandwidth, verdict YES with 3 conditions). NO load test was
  executed — deliberate, per the user's instruction (zombie-process risk on
  the shared deployment; a cloud flood would measure the internet, not the
  venue LAN the system targets).

### 6. Docs
- `docs/HANDOFF.md`: Batch-12 sections (workflow, verification evidence,
  bug list, file map, docs map + CAPACITY.md).
- `docs/OPERATOR_GUIDE.md`: /login run book, landing copy section,
  auto-codes, roster import flow, schoolsRegistered gate, abort freeze,
  demo & promotion section.
- `docs/handbook.html`: false "standalone HTML download" claims replaced
  with the real controls; joinLine/adEnabled documented; auto-code in the
  12-step quick start.

## Verification (coordinator-run)
- API lifecycle harness `tmp-scripts/lifecycle-test.ts`: 22/22 PASS
  (auto-code TIMER-VERIFY-2, NOT_ALL_REGISTERED at 0/1, toggle passes at
  1/1, launch, abort → finishedAt + 4.2 s elapsed, codes expired).
- Browser (agent-browser): landing renders (a11y tree + vision-model
  review), /login → owner → /owner, UI event create with blank code →
  `/host?event=UI-VERIFICAT-1`, aborted event timer frozen at +00:00:04
  (re-checked after 6 s), /display?event=CODE shows FINISHED +00:00:04,
  /demo autoplays + controls, admin Site-content round-trip (edit → save →
  landing reflects → restored).
- `bun run lint` → 0 errors; `bunx tsc --noEmit` → clean for src/**
  (fixed pre-existing site-content.ts cast); all routes 200.
