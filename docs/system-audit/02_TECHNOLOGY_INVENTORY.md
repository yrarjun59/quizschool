# 02 — Technology Inventory (actually used vs installed)

Method: `package.json` + `bun.lock` + import grep across `src/` (0-import =
installed but unused by application code). Versions from the lockfile
resolved at install time (2026-11-29 baseline).

## Core stack (all load-bearing)

| Technology | Version | Purpose | Where | Verdict |
|---|---|---|---|---|
| TypeScript | ^5 (strict) | all app code | everywhere | Keep |
| Next.js (App Router, Turbopack dev, standalone out) | 16.1.3 | pages + API route handlers + server | `src/app/**` | Keep (ADR-01) |
| React | 19.x | UI | pages/components | Keep |
| Tailwind CSS | 4.1.18 | styling; `@source` restricted to app+components (the Batch-04 OOM fix — keep artifact dirs out of scans) | `globals.css` | Keep |
| shadcn/ui (New York) on Radix | various | component library, 48 components in `src/components/ui` | everywhere | Keep |
| Prisma ORM | client 6.19.2 | DB access; `db push` schema management (no migrations dir) | `prisma/schema.prisma`, `src/lib/db.ts` | Keep (adopt `migrate` — gap G-03) |
| SQLite (WAL) | system | single-file DB, pragmas set at runtime (WAL, synchronous=NORMAL, FK on, busy_timeout 15 s) | `db/custom.db` | Keep |
| bun | 1.4.5 here (tested on 1.3.14) | runtime, package manager, **test runner** (`bun test`) | scripts | Keep (ADR-02) |
| framer-motion | 12.x | turn banner, code billboard animations | lobby/display/access-codes | Keep |
| lucide-react | 0.525 | icons | everywhere | Keep |
| zod | ^4 | present; **0 imports in src/** — validation is hand-rolled in engines | — | Candidate to remove OR adopt (see note) |
| qrcode | ^1.5 | **0 imports** — the Launch Center QR is canvas-drawn, not this lib | — | Remove candidate |

## Installed but NOT imported anywhere in `src/` (verified by grep)

`next-auth`, `z-ai-web-dev-sdk` (GLM scaffold), `next-intl`, `@mdxeditor/editor`,
`zustand`, `@tanstack/react-query`, `@tanstack/react-table`, `@dnd-kit/core`,
`@dnd-kit/sortable`, `@dnd-kit/utilities`, `date-fns`, `react-markdown`,
`react-syntax-highlighter`, `uuid` (client uses `crypto.randomUUID`), `qrcode`,
`input-otp` (only via an unused shadcn primitive), `embla-carousel-react`,
`react-day-picker`, `react-hook-form`, `cmdk`, `vaul`, `next-themes`,
`recharts` (1 import: stats-dashboard), `sonner` (toasts — used by shell),
`sharp` (framework-consumed by Next image pipeline in standalone — do not
remove while `<img>`/next-image optimization is possible).

Risk note: none of the unused packages are imported at runtime, so they add
install weight (~90 packages total) and audit noise, not attack surface.
Removal is a low-priority hygiene task requiring a lockfile refresh + rebuild
(older guidance: do not remove based on grep alone — re-run `bun run build` +
full tests after).

## Hand-rolled infrastructure (what Next/Prisma do NOT provide here)

| Mechanism | Implementation | Quality note |
|---|---|---|
| Auth sessions | opaque 32-byte tokens, sha256 stored, scrypt passwords | solid; sliding TTL capped |
| CSRF | `sameOrigin()` Fetch-Metadata-first gate | permissive fallback (F-08) |
| Idempotency | `CommandReceipt` (competitionId+requestId unique) + payload hash | store-after-exec (F-06) |
| Realtime | HTTP polling w/ jitter, hidden-tab slowdown, 401 backoff | purpose-built, unit-tested |
| Concurrency | optimistic `version` bump + `expectedRevision` 409s | revision inflation on replays (F-11) |
| Single-writer safety | in-process mutex for Quick submits; WAL + busy_timeout 15 s | sound for 1 process |
| Validation | hand-rolled DomainError guards per engine | consistent, but zod would centralize |

## Verdict on fit

The selection is **appropriate** for a lightweight offline competition
system: one process, one file, zero external services, fonts/branding
self-hosted, no CDN (grep-verified: zero external URLs in `src/`, one
comment-only hit). Next.js App Router is heavier than a plain SPA+Express
would be, but the UI/routes/engines are already integrated and the previous
migration measured that an SSE/Socket.IO path did not meet latency targets —
see 15_ARCHITECTURE_DECISION_RECORD.
