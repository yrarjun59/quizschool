# Task IMPL-3 — Single-admin model wiring: feature footer + /events redirects + admin sign-in copy

Scope: exactly four files, no deps, no prisma, no tests touched.
`src/components/shell.tsx`, `src/app/page.tsx`, `src/app/login/page.tsx`,
`src/app/admin/page.tsx`. Ran `bunx eslint` on the four files: clean (exit 0).
`tsc --noEmit`: no errors in the four files (pre-existing errors elsewhere
untouched). Dev server compiles /, /login, /admin with 200 and the new footer
is visible in SSR HTML.

## Context decisions

- Single-admin model: OWNER and STAFF are the same "admin"; the admin's home
  is the NEW /events page (built by another agent — only linked here).
- `NepalGlobeLogo` props checked: `{ size?: number; className?: string }`.
- Design tokens confirmed in globals.css: `--color-gold: #f4b544` so
  `text-gold` / `via-gold/60` utilities are valid. No blue/indigo used —
  footer is charcoal `#1c1917` + stone + gold + the leaf/gold brand ring.
- The task brief's Nepali chip label "र्ापिड राउन्ड" contained a malformed
  Devanagari cluster (र् + ा); rendered as the valid "रापिड राउन्ड".
- ADMIN_SEAT_TAKEN (409) is returned by /api/auth/login POST (single-seat
  admin lock, ADMIN_SEAT_FRESH_MS = 120s). `errMessage()` already surfaces
  `e.message` for unmapped codes, so the server text reaches the form; the
  login page now additionally detects the code and renders it prominently
  (bold + helper line).

## A) src/components/shell.tsx

- Removed the now-unused `import Image from "next/image"` (only the old
  stamp footer used it). Added `Zap, Trophy, Languages` to the lucide import.
- ConsoleLink (lines ~108-145): docstring updated to the single-admin model;
  new logic keeps the existing loading/null hide, then hides anyone whose
  platformRole is not OWNER/STAFF, and renders a single link
  `href="/events"` labelled `कार्यक्रमहरू / Events` (same pill styling).
- AppFooter (lines ~163-316) fully replaced — the old Barna-book stamp is
  gone. New structure:
  - `useFooterLine()` hook + `FOOTER_LINE_FALLBACK` ("System imagined &
    built by Barna" / "बर्नाद्वारा कल्पना र निर्माण"): fetches GET /api/site
    once on mount, uses `content.footerLine[lang]`.
  - `<footer class="mt-auto w-full bg-[#1c1917] text-stone-200">` — the
    mt-auto keeps the sticky-footer behaviour inside PageShell's
    `min-h-screen flex flex-col` wrapper (PageShell itself unchanged).
  - Gold hairline `h-px bg-gradient-to-r from-transparent via-gold/60 to-transparent`.
  - NOT unobtrusive: `max-w-[1280px] px-4 sm:px-6 py-8` +
    `grid grid-cols-2 md:grid-cols-4 gap-8`:
    - col 1 brand (col-span-2 on mobile): NepalGlobeLogo size 34 in the
      ivory/gradient ring + "Quiz"(stone-200)+"School"(gold) wordmark +
      bilingual tagline + footerLine credit.
    - col 2 "Platform/प्लेटफर्म": /join, /results, /news, /display.
    - col 3 "Host/होस्ट": /events, /admin, /login.
    - col 4 "Features/विशेषताहरू": 2x2 chips (Zap rapid-fire, Trophy live
      scoreboard, Languages EN·नेपाली, Wifi LAN polling),
      `rounded-full border-stone-700 bg-stone-800/60 px-3 py-1.5 text-xs`.
    - links: `block py-1 text-sm text-stone-300 qs-transition hover:text-gold`.
    - bottom bar: `border-t border-stone-800 mt-6 pt-4` flex-col→sm:flex-row,
      "© {year} QuizSchool" + footerLine credit.
  - unobtrusive: ONLY one centered line `py-3 text-[11px]` —
    "© {year} QuizSchool · {credit}" (no grid, no chips, no brand block).
  - Link columns are `<nav aria-label>`; footer keeps role="contentinfo".

## B) src/app/page.tsx (landing)

- enterTarget (lines 77-86): OWNER **or** STAFF → "/events" (was /owner,
  /host); PRESENTER → /display and signed-in others → /lobby unchanged.
- Continue-card label (145-151): OWNER/STAFF branch now reads
  "कार्यक्रमहरूमा जानुहोस्" / "Go to events" (the old owner-panel /
  host-dashboard labels would have contradicted the new destination).
- Small sign-in link (176-186): label "एडमिन साइन इन" / "Admin sign in";
  hiding logic (`!door?.me && !door?.hostActive`) untouched. Comments
  updated staff→admin.

## C) src/app/login/page.tsx

- routeByRole (30-36): OWNER || STAFF → router.replace("/events");
  PRESENTER → /display; else /lobby.
- Copy: heading "एडमिन साइन इन" / "Admin sign in" + new description line
  ("For the system admin and the presenter — schools join with their access
  code." / Nepali). Components renamed StaffLoginPage/StaffLoginInner →
  AdminLoginPage/AdminLoginInner; header comment updated.
- ?via= / ?u=&p= auto-login logic EXACTLY as before (same dep array
  `[search]`, same URL cleaning, same attempt flow) — only the catch blocks
  gained `setSeatTaken(e2 instanceof ApiCallError && e2.code ===
  "ADMIN_SEAT_TAKEN")`, and submit() resets it up front.
- Error area (192-208): the server message always renders (generic
  e.message path); when seatTaken it renders bold plus a bilingual helper
  line about the single admin seat. Alert keeps role="alert".
- Import: added `ApiCallError` to the api import.

## D) src/app/admin/page.tsx

- Overview shortcuts: the /demo card ("Watch the system demo") REMOVED and
  `MonitorPlay` dropped from the lucide import (it was only used there).
  The 4 section shortcut buttons remain.
- Sidebar event box link (306-313): was
  `/host?event={code}` "Open host dashboard" → now plain `href="/events"`
  labelled "कार्यक्रमहरू" / "Events" →. (No ?event param — the /events
  contract belongs to its own builder.)
- Nothing else changed in the file.

## Verification

- `bunx eslint src/components/shell.tsx src/app/page.tsx src/app/login/page.tsx
  src/app/admin/page.tsx` → exit 0, no output.
- `bunx tsc --noEmit` → zero errors in the four files (pre-existing errors
  in unrelated files: examples/, scripts/, skills/, host/page.tsx lang prop,
  news.ts newsItem prisma model, normal-engine.ts).
- curl / /login /admin → 200; SSR HTML contains bg-[#1c1917] footer, the
  feature chips, footer link set (/events,/join,/results,/news,/display,
  /admin,/login), "Admin sign in" on landing + login.
