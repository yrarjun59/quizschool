# 12 — UI/UX & Product Audit (code-level + prior browser evidence)

Browser re-inspection on this machine is queued (single-admin seat held by
the owner's live session at audit time); this document combines the full
component read with the GLM browser-round evidence (qa/QA_REPORT §A/D/E/F,
TEST_MATRIX E2E rows) and flags what must be re-checked locally.

## 1. Surfaces and their state coverage

| Surface | States implemented (verified in component code) |
|---|---|
| Landing `/` | door-driven CTAs (signed-in "Continue", staff sign-in hidden while host live), bilingual hero from /api/site, join CTA, released-results strip, Barna footer pill |
| `/join` | debounced preview while typing, AUTO-FORWARD on recognised issued code (900 ms beat), dead-code notice, Try-again on race (never loops) |
| `/lobby` desk | BUG-11 priority chain (live Quick question → live Normal panel → Rapid tally → completed → waiting); GET-READY mic card → gold answering eruption; spectator style for others; red breathing final-10s clock; freeze overlay only when event screenLock is ON; own-stats card only |
| `/events` workspace | Setup checklist with inline blockers; 4 approval switches (incl. schoolsRegistered + audited force confirm); Launch tab (roster, codes, QR, screen-warning runtime toggle, finish dialog → runtime summary); Schools (5 columns, chips, 10/page); Rules (two rulebooks, yellow→green per-book Confirms); Bank (rounds bookshelf + all-questions view + on-screen preview); Game Console (pulsing tab; Normal round cards / all-in-one header; mic-gated verdict buttons; PASS_PENDING recipient grid); Results (release, correctKey, CSV) |
| `/display` | welcome board → live stage (round badge, elapsed timer, question, now-answering gold pulse, 3-state status dots + legend) → CLOSED/REVEALED chip → released celebration (confetti/trophy/podium, reduced-motion safe) |
| `/access-codes` | dark billboard, available codes only, redeemed vanish, all-redeemed message |
| `/results?public=1` | released snapshot only; loading/not-found/empty states fixed (BUG-03/04/05) |
| `/news`, `/admin`, `/demo` (+classic) | announcements, health/audit/stats/site-content, self-contained promo sim |

## 2. Product/usability assessment

- **Single-host operation is genuinely achievable**: one console drives
  everything; auto-advance removed the Ask step; pass chains and timeout
  sweeps keep the game moving without admin help. The seat lock is the
  enforcement of that model.
- Friction points found (operational, not redesign items):
  1. **Host browser must stay open** — timeout sweeps ride on staff polls;
     a closed console freezes an expired question visibly (recoverable by
     re-login). Must be in the operator checklist.
  2. **Absent schools** block start until marked not-eligible (by design,
     needs a checklist hint).
  3. **No judge surface** — if the organizer ever wants the judge role,
     that's a build decision (17_OPEN).
  4. Projector "reveal" shows a chip, not the answer text — the host reads
     the answer aloud. Confirm this is the intended ceremony (17_OPEN).
  5. `/display` with zero events waits forever ("Looking for the event…")
     — intentional auto-attach, documented (OPEN-01).
- Bilingual EN/NE present throughout via inline ternaries (consistent, not
  centralized — known debt); formal Nepali linguistic review still pending.
- Design system held: paper/ink/leaf/gold/crimson tokens, no blue/indigo,
  Barna footer pill (admin-editable), self-hosted fonts incl. Devanagari.

## 3. Accessibility & responsiveness

- Mobile 390 px + desktop passes recorded in GLM E2E (no horizontal
  overflow, ≥44 px targets, sticky footer geometry); reduced-motion
  keyframes (`qs-urgent-pulse`, `qs-watch-pulse`, confetti off).
- Keyboard/focus and contrast: shadcn defaults; disabled-state contrast
  flagged OPEN-03 (cosmetic). WCAG 2.2 AA formal audit: NOT RUN.

## 4. To re-verify locally (browser pass queued)

Landing + login + a full synthetic golden path at 1366×768 and 1920×1080,
projector legibility on the actual HDMI screen, font rendering offline,
freeze-lock ON blur cycle — per POST_MIGRATION_TEST_PLAN SM steps.
