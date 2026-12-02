# Running the event server — Bun (primary) and Node (fallback)

Both commands run the **same** built folder (`.next/standalone`). Switching
between them changes no data: accepted answers live in the database file.

`<repo>` = `/media/k2/TDisk/QuizSchool/codebase`.

## 0. Build once (before leaving for the venue)

```sh
cd <repo>
bun run build
```

This takes about 1–2 minutes and stops anything already serving from the
build folder. Check it is the current build:

```sh
cat <repo>/.next/BUILD_ID        # note the id
ls   <repo>/.next/standalone/.next/BUILD_ID
```

If the two differ, build again.

## 1. Primary — Bun

```sh
cd <repo>/.next/standalone
NODE_ENV=production bun server.js
```

Open `http://<LAN-IP>:3000` on another device. Expected first line in the
terminal: `Network: http://0.0.0.0:3000`.

## 2. Fallback — Node (same build, no rebuild)

Use this if the Bun process dies, hangs, or memory climbs in `htop`.

```sh
# 1. stop the Bun server: Ctrl-C in its terminal, or
pkill -f 'bun server.js'
# wait 3 seconds, then
cd <repo>/.next/standalone
NODE_ENV=production node --max-old-space-size=1200 server.js
```

Keep the terminal open. To go back to Bun later, stop Node the same way
(`pkill -f 'node server.js'`) and run the Bun command.

## 3. What each runtime was verified for

| | Bun 1.4.5 | Node 20.20.2 |
|---|---|---|
| Starts this build and answers API requests | yes | yes (measured 2026-11-30) |
| First response after start | ~1.2 s | ~1.4 s |
| CPU per request | baseline | ~1.6–1.9× Bun |
| Runs the test suite / seed scripts | yes | **no** (they use `bun`) |
| Multi-hour event run | not measured | not measured |

Node is a server fallback only. Keep using Bun for `bun run build`, tests
and scripts.

## 4. Before the demo — 2-minute checklist

- `cd <repo>/.next/standalone && grep -c '^DATABASE_URL="file:/' .env`
  must print `1` (absolute database path). If `0`, do not start; the app
  would open the stale database copy that sits inside the build folder.
- The database in use is the path shown by:
  `grep '^DATABASE_URL=' .env | cut -d'"' -f2 | cut -d'?' -f1` (never paste
  this output into chats or screenshots together with the secret lines).
- Start the server, open the host page and one participant page on another
  device, submit one answer, confirm it appears on the host cockpit.
- Open `htop`, sort by memory, note the `bun` process size (~105 MiB). Recheck
  once during the event; if it has grown by several hundred MiB, switch (§2).

## 5. If the build folder is copied to another machine

The build folder currently contains a copy of `.env` and an old database copy
(see `architecture-evaluation/round3/01_PACKAGING_DEFECT.md`). Copy only to a
machine you trust, and edit the copied `.env` to point at that machine's
absolute database path before starting.

## 6. Do not run the event on `next dev`

`bun run dev` is the development server (slower, recompiles on request). The
event and the demo both use the built server above. If port 3000 answers but
the terminal shows `next dev`, stop it first (`Ctrl-C`).
