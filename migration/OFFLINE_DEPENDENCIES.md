# QuizSchool — Offline / Air-Gap Dependency Report

Answers the QA protocol Phase K question: *can this application run with no
internet access at all?* **Yes — at runtime it needs nothing beyond the LAN.**
Below is what was verified, the exact commands so you can re-verify, the one
place internet IS required (dependency install), the air-gapped install
procedure, and the local offline verification procedure you must run on your
own machine (per the protocol: a working GLM preview proves nothing).

## 1. Verification results (performed in the sandbox, re-runnable)

Run from the repository root. All commands are read-only.

### 1.1 Remote fonts — CLEAN

Fonts are self-hosted as plain TTF files in `public/fonts/` and wired with
local `@font-face` rules in `src/app/globals.css`:

```bash
ls public/fonts/
# Fraunces.ttf  Manrope.ttf  NotoSansDevanagari.ttf

grep -n "font-face\|/fonts/" src/app/globals.css
# 17: @font-face { … src: url("/fonts/Manrope.ttf") format("truetype"); }
# 23: @font-face { … src: url("/fonts/NotoSansDevanagari.ttf") … }
# 29: @font-face { … src: url("/fonts/Fraunces.ttf") … }

# No Google Fonts / font CDN anywhere:
grep -rin "fonts\.google\|gstatic\|googleapis" src/ public/
# (no output — clean)
```

(The Devanagari font covers the Nepali/English bilingual site content.)

### 1.2 External images, CDNs, third-party scripts — CLEAN

```bash
# CDN / package-registry script tags:
grep -rin "cdnjs\|jsdelivr\|unpkg\|esm\.sh" src/ public/
# (no output — clean)

# <script> tags in the root layout (would be where third-party JS loads):
grep -n "<script" src/app/layout.tsx
# (no output — clean; Next.js injects only its own framework bundles)
```

### 1.3 Hardcoded external URLs in app code — CLEAN

```bash
# Every http(s) URL in src/, then eyeball the hits:
grep -rn "https\?://" src/ | grep -v "localhost\|127\.0\.0\.1"
# Result: ONE line — a source comment inside src/lib/server/auth.ts that
# explains port normalization for proxies. Zero runtime fetches.
```

### 1.4 Cloud auth / hosted real-time / external APIs / cloud DB / analytics — CLEAN

- Auth is local: username + scrypt password hashes in SQLite
  (`scripts/seed.ts`, `src/lib/server/auth.ts`); next-auth is a dependency
  name only — sessions are the app's own `authSession` table.
- Real-time is **HTTP polling** against the same origin — no WebSocket
  service, no Pusher/Ably/Firebase, nothing hosted.
- Database is SQLite in `db/custom.db` — no DB server, no cloud DB.
- `z-ai-web-dev-sdk` is present in `package.json` (it is part of the
  sandbox scaffold) but is **not imported anywhere in `src/`**:

```bash
grep -rn "z-ai-web-dev-sdk" src/
# (no output — clean)
```

- No analytics beacons: the URL/script greps above cover the injection
  points, and the only URL in `src/` is a comment (§1.3).

### 1.5 Platform-specific proxies — NOT PRESENT

The app never inspects sandbox gateway headers. The only proxy-aware code is
the optional `PUBLIC_ORIGIN` env var for CSRF same-origin checks when YOU
put a reverse proxy in front (`.env.example`, `MIGRATION_GUIDE.md` §3). On a
plain LAN with no proxy, leave it unset.

**Summary:** static assets local, fonts local, auth local, DB local,
real-time local. The app makes zero outbound network calls at runtime.

## 2. When internet IS required

| Phase | Internet? | Notes |
|---|---|---|
| `bun install` | **YES — once** | Fetches ~90 npm packages + native binaries (Prisma engines, sharp, Tailwind oxide). Also builds the dependency cache |
| `bun run dev` | No | Turbopack compiles locally |
| `bun run build` | No | Produces `.next/standalone` locally |
| `bun run start` (standalone) | No | Serves over your LAN |
| Running the app / an event | No | See §1 |
| `bun test tests/` | No | Talks to `http://localhost:3000` only |
| `bunx prisma …` | No | CLI is local (first `bunx` may check the registry if the package isn't already installed — it is, via `prisma` in dependencies) |

## 3. Air-gapped install (no internet on the target machine)

Pick one:

### Option A — carry `node_modules` (simplest, verified layout)

`node_modules` is machine-portable across the same OS+arch (Linux x64 →
Linux x64, etc.). The Prisma client and query engine binaries live inside
it, so nothing regenerates on the target:

```bash
# On any internet machine with the SAME OS/arch as the target:
cd <PROJECT> && bun install

# Transfer the whole project folder INCLUDING node_modules to the target
# (tar preserves symlinks bun uses):
tar -czf quizschool-full.tar.gz <PROJECT>
# … copy via USB …
tar -xzf quizschool-full.tar.gz
# On the target: skip `bun install`, go straight to .env + db:push + seed
```

If OS/arch differs (e.g. installed on macOS, target is Linux), don't do
this — use Option B.

### Option B — bun's offline cache (`bun pm`)

Bun's global cache (`~/.bun/install/cache`) contains every package it ever
fetched. Warm it on an internet machine, carry it over, and install offline:

```bash
# Internet machine (same platform as target):
cd <PROJECT> && bun install                      # warms the cache
tar -czf bun-cache.tar.gz -C ~ .bun/install/cache

# Air-gapped target:
tar -xzf bun-cache.tar.gz -C ~                   # restore ~/.bun/install/cache
cd <PROJECT>
bun install --offline                            # resolves entirely from cache
```

### Option C — `bun pm pack` (per-package tarballs)

For a strictly controlled transfer you can pack the dependency graph with
`bun pm pack` and unpack into `node_modules`, but for this project Option A
or B is less error-prone (the graph includes native platform packages like
`@tailwindcss/oxide-linux-x64-gnu` and Prisma engines — they must match the
target platform).

**After any offline install, verify the Prisma client exists:**

```bash
ls node_modules/.prisma/client/   # schema.prisma, index.js, libquery_engine-*.so
# If missing: bun run db:generate   (local operation, no internet)
```

## 4. Build tools need no internet either

- **Dev (Turbopack):** compiles on demand from local sources — offline-fine.
- **Production build:** `next build` + the copy steps in the npm script run
  entirely locally.
- Fonts embedded at build via `public/fonts/` — no font CDN fetch step.

## 5. Clock dependency (timers)

- All competition timing is **server-authoritative**: turn clocks, Rapid
  deadlines and freeze-locks are computed on the server from its own clock;
  clients render countdowns from server-provided values and re-sync on every
  poll.
- Therefore the LAN needs **no NTP/internet time source** for the quiz to be
  correct.
- What clock drift *does* affect: **co-located display devices** whose own
  clocks skew will still be corrected by polling, but a drifted SERVER clock
  changes wall-clock timestamps (audit log, results). If you care about
  timestamp accuracy, set the server's clock manually before the event; if
  the machine has internet at setup time, syncing once via NTP is a
  nice-to-have, never a requirement.

## 6. Offline verification procedure (run this locally, per protocol Phase K)

The protocol explicitly says: *do not assume a working GLM preview proves
offline capability* — so execute this on the target machine:

1. **Set up** the machine following `MIGRATION_GUIDE.md` (with internet, or
   the air-gapped install from §3).
2. **Sever the internet completely:** unplug the WAN cable / disable the
   uplink on the switch / turn Wi-Fi off on the server AFTER joining any
   needed hotspot. The LAN (server ↔ devices) must stay up; only the path to
   the internet must be gone.
3. **Confirm it's really gone:** on the server,
   `curl -m 5 https://bun.sh` must fail with a timeout/DNS error.
4. **Run the golden path** (full checklist: `POST_MIGRATION_TEST_PLAN.md`):
   start the server (`bun run start`), landing page renders, log in, create
   an event, import schools, generate codes, join from a second device via
   code, author questions, approve rules, force approvals, prepare → lobby →
   start, play a Normal turn, park → Rapid round, finish, results, release,
   open the public results URL on a third device.
5. **Watch for offline failures:** open the browser devtools Network tab on
   one participant device and confirm every request goes to
   `http://<LAN-IP>:3000` and none hang on external hosts (there should be
   zero external requests — §1 proved it statically, this proves it
   behaviorally).
6. **Pass criteria:** every step completes; fonts render (headings in
   Manrope/Fraunces, Nepali text in Noto Sans Devanagari — a blocked font
   would fall back to system fonts, so eyeball the landing page against a
   screenshot from the sandbox); no console errors about failed fetches.
7. Record the result (date, machine, pass/fail) in your own run log — this
   is the evidence the protocol requires before trusting offline operation.

## 7. Known non-dependencies (things people worry about that are NOT used)

- `next-auth` — in `package.json`, unused by app code (local session auth).
- `z-ai-web-dev-sdk` — sandbox scaffold leftover, unused in `src/`.
- Any form of CDN, analytics, telemetry, crash reporting, cloud storage,
  hosted font service, WebSocket/SSE service, mailer, or payment provider:
  none. The grep commands in §1 are the proof and the re-verification tool.
