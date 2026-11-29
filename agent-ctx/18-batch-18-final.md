# Task 18 — Batch 18: quizschooldocs — the interactive developer intelligence & system architecture walkthrough

The user rejected the Batch 17 dev guide ("not happy with that dev guide")
and supplied a demanding 10-section brief: a cinematic, programmable system
walkthrough; a behind-the-scenes execution explorer with branching; complete
architecture coverage with honest status labels; six complementary modes;
integrity labelling (never present simulation as runtime truth);
maintainability (regeneration); premium visual quality on the app's own
identity; and a final coverage audit. Deliverable name: **quizschooldocs**,
in `download/`.

## What was built

`download/quizschooldocs.html` (176 KB, single self-contained file, vanilla
JS, zero dependencies, works offline via file://) — also served at
`/demo/quizschooldocs.html` and linked from the /demo page (the old
`quizschool-dev-guide.html` stays on disk as a superseded companion).

### The seven modes (tabs, hash-routed `#/mode[/item]`)

1. **Cinematic** — a 14-shot documentary over a 1760×1080 architecture map
   (44 nodes, 44 curved edges, all drawn from the real code). Camera
   translate+scale transitions per shot, animated data packets riding the
   real edges (multi-hop chains, looping with labels), synchronized
   captions + fact lists, play/pause, 0.5–2× speed, prev/next, restart,
   per-shot scrubber chips, overall progress bar, deep links
   (`#/cinematic/9`). rAF runs ONLY while playing; pauses on hidden tab;
   `prefers-reduced-motion` starts paused.
2. **Architecture** — the same map, free-explored: hover lights a node's
   edges and neighbours, click opens the side panel (role, layer, calls
   out / receives from), layer filters dim classes, drag-pan + wheel/button
   zoom + fit. Below the map: the full API reference (47 rows, text +
   method filters) and the 28-model data browser (searchable).
3. **Execution** — the centerpiece: 33 flows across 7 categories. Each
   renders as a lane-labelled sequence of step cards (actor badges USR/CLI/
   API/ENG/DB/EFF, kind labels, DB-write chips, expandable payload
   inspectors with highlighted JSON, code-chips linking into Source mode).
   **Branch points** render as gold dashed cards with switchable arms
   (10 flows branch: sign-in outcomes, EVENT_RUNNING, checklist gates,
   approvals force-accept, Q5 round locks, verdict→pass-chain outcomes,
   rapid submit replay/late, rulebook gates). Play / Step / Reveal all /
   Reset controls; auto-reveals the first three steps.
4. **Source** — the repo map (6 dirs, 49 file entries with roles and
   subsystem tags) + **10 real excerpts** read this session (envelope,
   polling loop, heartbeat, requireRole B17 bypass, rotation, closeTurn,
   quick submit, atomic start, force-accept, reveal block), each with a
   "why it matters". Code-chips from Execution deep-link here with flash.
5. **Failure** — 43 domain error codes (HTTP status, thrown-by, trigger,
   what the user sees, recovery) inferred into Auth/Engine/Launch/Ops
   filters + text search, plus 8 system-level ops failures (stale .next,
   stale Prisma client, zombie servers/tabs, preview caching, WAL, the
   no-load-test rule).
6. **Onboarding** — 6 stages, 24 tasks with cross-mode links; progress
   persisted in localStorage (`qsdocs-ob`).
7. **Coverage** — the honesty section: 20-row subsystem audit with status
   badges (verified / partial / absent-by-design / configured-unused /
   vestigial / unverified), 6 explicitly-missing items, the dependency
   audit (what is actually used vs installed-unused — next-auth, zustand,
   react-query, zod, dnd-kit, next-intl, sharp… all honestly labelled),
   5 copyable regeneration commands, staleness signals, the searchable
   24-term glossary, and the condensed 10-section design brief.

Global search (`/` hotkey) indexes actions, shots, routes, models, errors,
glossary, code and files — grouped dropdown, deep-links into any mode.

### Integrity (brief §7)

Top-bar badge on every screen: "static analysis · illustrative motion ·
2026-11-28". Cinematic captions and the stage badge state the packets are
illustrative visualizations of statically-derived paths, not live traces.
No credentials, tokens or secrets anywhere (the login payload uses
`********`; the guide points at docs/HANDOVER-PROMPT.md for credentials).

## Engineering notes

- Built as 6 part files (`tmp-scripts/qd-parts/p1..p6`) concatenated —
  every script block syntax-checked (`new Function`) before deploy.
- Bugs caught and fixed during bring-up: (1) `ptsFor` needed multi-hop
  path support (shot packets ride surface→hooks→edge chains); (2) the
  call site still passed two args after the signature change; (3) BUILDERS
  hoisting order; (4) code-chips needed a delegated click handler to carry
  their file key into Source mode; (5) the browser served a stale cached
  copy during testing (cache-bust with ?v=).
- Data statuses distinguish verified-in-code vs derived vs illustrative;
  the coverage audit names what was NOT verified (throttle constants,
  media limits, pack edge cases…).

## Verification

- All 5 script blocks: syntax OK; structure checks pass.
- agent-browser end-to-end: cinematic (packets animate, camera moves,
  deep-linked shot 9, playing state), architecture (node click → panel,
  layer filter dims 10, 47 API rows, 28 model rows), execution (34 flows,
  7 cats, branch arm switching, payload inspector content, reveal-all),
  source (6 dirs / 49 files / 10 snippets, code-chip deep-link flashes the
  right snippet), failure (43+8, filter → 16 engine entries, ROUND_ACTIVE
  expands), onboarding (checkbox → localStorage `{"s0t0":true}`, bar
  1/24), coverage (20/11/24/5 rows, glossary filter), search ("pass
  chain" → execution flow; "EVENT_RUNNING" → failure entry auto-opened).
- 390×844: no horizontal overflow. VLM review: 7/6/8 — the "cropped" map
  notes are the intentional camera-crop of a large pannable stage.
- `bun run lint` clean; /demo links updated and 200.

## State left for the user

- The old `quizschool-dev-guide.html` remains in `download/` and
  `public/demo/` (superseded; README says so).
- `/demo` now links "Developer guide (quizschooldocs)" in both the action
  row and the companion card.
- To regenerate after code changes: the Coverage tab's regen commands;
  the part files in `tmp-scripts/qd-parts/` are the editable source
  (`cat p1…p6 > download/quizschooldocs.html`, then copy to public/demo/).
