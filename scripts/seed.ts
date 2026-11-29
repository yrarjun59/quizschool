// Seed: QuizSchool real operator accounts.
// Creates the platform owner (the event organizer) plus a host and a
// presenter account. No demo competitions, no demo questions — events,
// schools and question banks are created by the operator in the app.
// Safe to re-run: upserts by username.
//
// R2: passwords can (and for real deployments SHOULD) be provisioned via
// environment variables instead of the documented bootstrap defaults:
//   QUIZSCHOOL_SEED_OWNER_PASSWORD / QUIZSCHOOL_SEED_HOST_PASSWORD /
//   QUIZSCHOOL_SEED_PRESENTER_PASSWORD
// When no override is provided the bootstrap defaults are used and a loud
// warning is printed — change the passwords after first login (LOCAL_SETUP §3).
import { PrismaClient } from "@prisma/client"
import { hashPassword } from "../src/lib/auth-crypto"

const db = new PrismaClient()

// Real operator credentials (change after first login if desired).
const ACCOUNTS = [
  {
    username: "owner",
    displayName: "Platform Owner",
    password: process.env.QUIZSCHOOL_SEED_OWNER_PASSWORD || "Barna2026",
    platformRole: "OWNER",
    note: "Platform owner — creates events, grants approvals",
  },
  {
    username: "host1",
    displayName: "Quiz Host",
    password: process.env.QUIZSCHOOL_SEED_HOST_PASSWORD || "host123",
    // 2026-12-02 two-type model: the seeded host is a HOST account — it runs
    // events but holds none of the admin-only powers (was STAFF = admin)
    platformRole: "HOST",
    note: "Event host — runs the competition (no admin-only powers)",
  },
  {
    username: "presenter",
    displayName: "Presenter Screen",
    password: process.env.QUIZSCHOOL_SEED_PRESENTER_PASSWORD || "present123",
    platformRole: "PRESENTER",
    note: "Public display / access-code screen operator",
  },
]

async function main() {
  console.log("Seeding QuizSchool operator accounts ...")
  if (!process.env.QUIZSCHOOL_SEED_OWNER_PASSWORD && !process.env.QUIZSCHOOL_SEED_HOST_PASSWORD && !process.env.QUIZSCHOOL_SEED_PRESENTER_PASSWORD) {
    console.warn(
      "  WARNING: seeding with the documented bootstrap passwords (no QUIZSCHOOL_SEED_* env overrides).\n" +
      "  Change all three passwords after first login (admin workspace → accounts) before any real event."
    )
  }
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
