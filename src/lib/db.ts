import path from "path"
import { PrismaClient } from '@prisma/client'

// Deployment audit fix: a relative `file:./db/custom.db` DATABASE_URL is
// resolved against the process working directory so the SAME .env works in
// dev (`next dev`), standalone production (`.next/standalone/server.js`) and
// on any other machine. Prisma's CLI resolves relative paths against the
// prisma/ folder instead — always prefer an absolute path in .env for CLI
// commands; this shim only guarantees runtime safety.
const rawDbUrl = process.env.DATABASE_URL
if (rawDbUrl?.startsWith("file:")) {
  const filePath = rawDbUrl.slice("file:".length)
  if (filePath && !path.isAbsolute(filePath)) {
    process.env.DATABASE_URL = "file:" + path.resolve(process.cwd(), filePath)
  }
}

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined
  prismaWalReady: boolean | undefined
}

export const db =
  globalForPrisma.prisma ??
  new PrismaClient({
    // no query logging: keeps credentials and event data out of dev.log
  })

// SQLite durability (Batch 04 §B): enable WAL + NORMAL sync once per
// process. WAL survives across connections within the same file once set,
// but re-asserting is cheap and guards a fresh DB file after restore.
if (!globalForPrisma.prismaWalReady) {
  globalForPrisma.prismaWalReady = true
  db.$queryRawUnsafe('PRAGMA journal_mode=WAL')
    .then(() => db.$queryRawUnsafe('PRAGMA synchronous=NORMAL'))
    .then(() => db.$queryRawUnsafe('PRAGMA foreign_keys=ON'))
    // SQLite busy timeout: concurrent writers wait instead of failing fast
    // (load-tested with 20 concurrent answer submissions)
    .then(() => db.$queryRawUnsafe('PRAGMA busy_timeout=15000'))
    .catch((e) => {
      // non-fatal: non-SQLite deployments (if any) ignore these pragmas
      console.warn('sqlite pragmas not applied:', (e as { message?: string }).message)
    })
}

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = db
