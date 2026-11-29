// Seed: QuizSchool real operator accounts.
// Creates the platform owner (the event organizer) plus a host and a
// presenter account. No demo competitions, no demo questions — events,
// schools and question banks are created by the operator in the app.
// Safe to re-run: upserts by username.
import { PrismaClient } from "@prisma/client"
import { hashPassword } from "../src/lib/auth-crypto"

const db = new PrismaClient()

// Real operator credentials (change after first login if desired).
const ACCOUNTS = [
  {
    username: "owner",
    displayName: "Platform Owner",
    password: "Barna2026",
    platformRole: "OWNER",
    note: "Platform owner — creates events, grants approvals",
  },
  {
    username: "host1",
    displayName: "Quiz Host",
    password: "host123",
    platformRole: "STAFF",
    note: "Event host — runs the competition",
  },
  {
    username: "presenter",
    displayName: "Presenter Screen",
    password: "present123",
    platformRole: "PRESENTER",
    note: "Public display / access-code screen operator",
  },
]

async function main() {
  console.log("Seeding QuizSchool operator accounts ...")
  for (const a of ACCOUNTS) {
    const existing = await db.user.findUnique({ where: { username: a.username } })
    if (existing) {
      await db.user.update({
        where: { username: a.username },
        data: {
          displayName: a.displayName,
          platformRole: a.platformRole,
          canProvision: a.platformRole === "OWNER",
          active: true,
          isRehearsal: false,
          passwordHash: hashPassword(a.password),
        },
      })
    } else {
      await db.user.create({
        data: {
          username: a.username,
          displayName: a.displayName,
          passwordHash: hashPassword(a.password),
          platformRole: a.platformRole,
          canProvision: a.platformRole === "OWNER",
          active: true,
          isRehearsal: false,
          note: a.note,
        },
      })
    }
    console.log(`  ${a.platformRole.padEnd(9)} ${a.username}`)
  }
  console.log("Seed complete.")
}

main()
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
  .finally(() => db.$disconnect())
