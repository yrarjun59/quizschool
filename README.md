# QuizSchool

Live quiz / competition platform: admin-managed events, host-run sessions,
participant desks joining via access codes, a projector display view, and
real-time polling sync.

## Stack

- Next.js 16 (App Router, standalone output) + React 19
- Prisma + SQLite
- Tailwind CSS 4 + shadcn/ui
- Bun (runtime, package manager, test runner)

## Running locally

```bash
cp .env.example .env   # fill in DATABASE_URL (absolute path), ACCESS_CODE_SECRET, AUTH_SECRET
bun install
bunx prisma db push
bun scripts/seed.ts
bun run dev            # http://localhost:3000
```

Secrets are fail-closed: the server refuses to start without
`ACCESS_CODE_SECRET` (or `AUTH_SECRET`). See
`docs/system-audit/R2_SECURITY_HARDENING.md`.

## Tests

The integration suite runs against a live server (`QS_TEST_BASE`, default
`http://localhost:3000`). CI builds the standalone, seeds a fresh database,
starts it, and runs the full suite — see `.github/workflows/ci.yml`.

```bash
QS_TEST_BASE=http://127.0.0.1:3100 bun test tests/
```

## Roles

- **ADMIN** — platform owner: branding/site content, accounts, health/audit,
  event deletion.
- **HOST** — creates and runs events; no admin-only powers.
- **JUDGE / PRESENTER** — scoring and presentation desks.
- **Participant desks** — join via access codes issued per event.
