# Agent instructions

## Project
QuizSchool is a bilingual (English/Nepali) quiz and event platform built with Next.js, React, TypeScript, Prisma, SQLite, and Bun.

## Local setup
1. Install Bun and a supported Node.js runtime.
2. Run `bun install`.
3. Copy `.env.example` to `.env`. Set a unique `ACCESS_CODE_SECRET` with at least 32 characters. Keep `.env` private. `scripts/db-init.ts` can create a missing local env file and secret automatically.
4. Initialize a local database and media directory with `bun run db:init`. To seed clearly marked rehearsal accounts and sample event data, use `bun run db:seed` or `bun scripts/db-init.ts --seed`.
5. Start the local development server with `bun run dev`, then open `http://localhost:3000`.

Do not point local development at a production database or reuse production secrets. Never commit `.env`, database files, uploaded media, or credentials.

## Production
For a local production build, configure `.env`, initialize the database, then run `bun run build` followed by `bun run start`. `build` creates the standalone Next.js production bundle. `start` runs that bundle using `scripts/start-production.ts`, which resolves the configured SQLite path and starts the server. Rebuild and restart the production process after source changes. Do not stop, restart, or replace a running service unless the user explicitly asks.

Docker is also supported through `docker compose up -d --build`. Read `docker-compose.yml` before changing ports or volume configuration. The named volume stores persistent database and media files.

## Before making changes
- Read the relevant files and preserve existing user changes.
- Follow the current app architecture and existing API, auth, and database conventions.
- Keep server secrets and private answers out of public APIs and client code.
- Do not reset, delete, or migrate an existing database without explicit authorization.
- For participant access, distinguish expiring unused access codes from already paired participant sessions.
- Do not use live event data for local QA. Use an isolated local database and a port that is not already in use.
- Do not claim a running deployment contains source edits unless you have verified the deployed build.

## Verification
Use the checks relevant to the change. Available scripts include `bun run lint`, `bun run db:verify`, and `bun run test:quick`. Do not run database or production commands against a live deployment as a substitute for local checks.

## Useful files
- `README.md` for the project overview and quick start
- `docs/LOCAL_MIGRATION.md` for architecture and API/database contracts
- `docs/OPERATOR_GUIDE.md` for event operation
- `docs/QUESTION_PACK_FORMAT.md` for question pack structure
- `scripts/db-init.ts` for safe local database setup
- `scripts/start-production.ts` for production server startup