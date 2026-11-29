// Reset: wipe ALL business / test data, keep only the three operator
// accounts (owner, host1, presenter — re-seedable via scripts/seed.ts)
// and the admin-editable SiteSetting content.
//
// What is removed: competitions (events), schools, memberships, rounds,
// questions, categories, rulesets, scores, turns, quick runs, accesses,
// device registries/leases, audit logs, news and every auth session
// (everyone, including the admin, is signed out — clean slate).
//
// Usage:  bun run scripts/reset-data.ts
// (add --confirm to skip the interactive prompt in CI-style contexts)
import { PrismaClient } from "@prisma/client"

const db = new PrismaClient()

// Children first — SQLite FKs are ON, so order matters.
const TABLES_IN_ORDER = [
  "deviceAck",
  "quickResponse",
  "quickAssignment",
  "quickRun",
  "normalAttempt",
  "normalTurn",
  "scoreFact",
  "roundCategory",
  "roundConfig",
  "questionMedia",
  "mediaAsset",
  "commandReceipt",
  "accessCode",
  "deviceLease",
  "deviceRegistry",
  "schoolLobbyState",
  "membership",
  "moduleRun",
  "resultRelease",
  "newsItem",
  "question",
  "category",
  "ruleset",
  "school",
  "auditLog",
  "authSession",
  "competition",
] as const

async function main() {
  const confirm = process.argv.includes("--confirm")
  if (!confirm) {
    console.log(
      "This deletes ALL events, schools, questions, scores and sessions.\n" +
      "Operator accounts and site content are kept. Pass --confirm to proceed."
    )
    process.exit(1)
  }

  console.log("Resetting QuizSchool data ...")
  for (const t of TABLES_IN_ORDER) {
    const n = await (db as any)[t].deleteMany({})
    if (n.count > 0) console.log(`  ${t}: -${n.count}`)
  }

  // Rehearsal / synthetic accounts (dev-* school logins created by code
  // redemption) go away; real operator accounts stay.
  const gone = await db.user.deleteMany({ where: { isRehearsal: true } })
  if (gone.count > 0) console.log(`  rehearsal users: -${gone.count}`)

  // Keep SiteSetting (admin-edited site content) untouched on purpose.

  const users = await db.user.findMany({
    select: { username: true, platformRole: true },
    orderBy: { username: "asc" },
  })
  console.log("Remaining accounts:")
  for (const u of users) console.log(`  ${u.username} (${u.platformRole})`)
  console.log("Done. All sessions revoked — everyone must sign in again.")
}

main()
  .catch((e) => { console.error(e); process.exit(1) })
  .finally(() => db.$disconnect())
