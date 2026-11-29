import { NextRequest, NextResponse } from "next/server"
import { db } from "@/lib/db"
import { getSession, jsonError } from "@/lib/server/auth"
import { readServerHealth } from "@/lib/server/audit-admin"
import { isPlatformAdmin } from "@/lib/server/competition"

// -----------------------------------------------------------------------
// GET /api/admin/health — server health snapshot (OWNER/HOST).
// Live process + db + device + error-rate observations; the same numbers
// drive the health indicators in the admin workspace.
// -----------------------------------------------------------------------

export async function GET(req: NextRequest) {
  const session = await getSession(req)
  if (!session) return jsonError("UNAUTHENTICATED", "Sign in first.", 401)

  const user = await db.user.findUnique({ where: { id: session.user.id } })
  if (!user) return jsonError("UNAUTHENTICATED", "Sign in first.", 401)
  if (!isPlatformAdmin(user)) {
    return jsonError("FORBIDDEN_ROLE", "Admin role required for server health.", 403)
  }

  const health = await readServerHealth()
  return NextResponse.json(health)
}
