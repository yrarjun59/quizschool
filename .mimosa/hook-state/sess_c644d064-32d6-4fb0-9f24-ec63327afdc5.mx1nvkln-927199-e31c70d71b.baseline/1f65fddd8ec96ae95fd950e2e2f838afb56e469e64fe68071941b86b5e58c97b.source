import { NextRequest, NextResponse } from "next/server"
import { db } from "@/lib/db"
import { getSession, jsonError } from "@/lib/server/auth"

// -----------------------------------------------------------------------
// GET /api/public/results — events with released results, for the landing
// page. No session: returns only event name/code + latest release info
// (revision, releasedAt) — no scores here; the /results page loads those
// per event via /api/competitions/[id]/results?public=1.
// -----------------------------------------------------------------------

export async function GET(req: NextRequest) {
  const releases = await db.resultRelease.findMany({
    orderBy: { releasedAt: "desc" },
    take: 50,
    select: {
      competitionId: true,
      revision: true,
      releasedAt: true,
      competition: { select: { id: true, code: true, name: true, nameNp: true } },
    },
  })

  // newest release per event
  const seen = new Set<string>()
  type PublicEvent = {
    id: string; code: string; name: string
    nameNp: string | null
    revision: number; releasedAt: string
  }
  const events: PublicEvent[] = []
  for (const r of releases) {
    if (seen.has(r.competitionId)) continue
    seen.add(r.competitionId)
    events.push({
      id: r.competition.id,
      code: r.competition.code,
      name: r.competition.name,
      nameNp: r.competition.nameNp,
      revision: r.revision,
      releasedAt: r.releasedAt.toISOString(),
    })
  }

  return NextResponse.json({ events })
}
