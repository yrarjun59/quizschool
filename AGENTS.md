# Agent instructions

## Project
QuizSchool is a bilingual English/Nepali quiz and event platform built with Next.js, React, TypeScript, Prisma, SQLite, and Bun.

## Fresh local clone and setup
When asked to install or run this app on a machine, use a new, separate checkout and a new local database. Never reuse, reset, or delete an existing checkout, database, media directory, Docker volume, or running service.

1. Check that Git, Bun, and a supported Node.js runtime are installed. If one is missing, explain the install needed and continue with independent inspection.
2. Clone `https://github.com/yrarjun59/quizschool.git` into a new folder. Do not overwrite an existing folder. Work from the new clone.
3. Run `bun install` from the clone root.
4. Create `.env` from `.env.example` only in this clone. Set a fresh, unique `ACCESS_CODE_SECRET` of at least 32 characters. Keep `.env` private and never print or commit its secret.
5. Confirm the configured `DATABASE_URL` points inside this clone’s own `data` directory and that this database file does not already exist. The sample URL resolves there. If it points elsewhere or the target already exists, choose a new clone-local SQLite path. Do not remove an existing database to make it fresh.
6. Run `bun run db:init` to create the empty database, apply migrations, and prepare the media directory. Then run `bun run db:seed` only when rehearsal login accounts and sample event data are wanted. Seeding is for local rehearsal only.
7. Start development on port 3001 with `bunx next dev -p 3001`. Do not use or alter port 3000 unless the user explicitly asks.
8. Confirm the local health endpoint and login page respond. Report the URL, whether the database is empty or seeded, and any issue encountered.

## Rehearsal accounts
`bun run db:seed` creates rehearsal-only accounts. The owner login is username `owner`, password `owner123`. The host login is `host1` / `host123`. A judge login is `judge1` / `judge123`. School participant users use access codes issued inside the rehearsal event, not these passwords. These credentials are unsuitable for production. Do not create, guess, or claim a production administrator password. The owner account here is only a seeded local rehearsal account.

## Production
`bun run build` creates the standalone Next.js production bundle. `bun run start` serves that bundle and does not rebuild it. Source changes require a build and a process restart to appear in production. Never stop, restart, or replace a running service unless the user explicitly asks. Do not use live event data for local QA.

Docker is also supported through `docker compose up -d --build`. Read `docker-compose.yml` before changing ports or volume configuration. Docker stores persistent database and media files in a named volume. Do not reset or remove that volume.

## Before making changes
- Read relevant files and preserve existing user changes.
- Follow the app’s API, auth, and database conventions.
- Keep secrets and private answers out of public APIs and client code.
- Do not reset, delete, or migrate an existing database without explicit authorization.
- Expiring unused participant access codes must not revoke already paired participant sessions needed for released results.
- Use an isolated local database and an unused port for QA.
- Do not claim a running deployment contains source edits unless you have verified the deployed build.

## Verification
Use relevant checks from `bun run lint`, `bun run db:verify`, and `bun run test:quick`. Do not point checks at production or a live event database.

## Useful files
- `README.md` for the project overview
- `docs/LOCAL_MIGRATION.md` for architecture and API/database contracts
- `docs/OPERATOR_GUIDE.md` for event operation
- `docs/QUESTION_PACK_FORMAT.md` for question pack structure
- `scripts/db-init.ts` for database initialization
- `scripts/seed.ts` for rehearsal account details
- `scripts/start-production.ts` for production startup