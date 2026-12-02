import { NextRequest, NextResponse } from "next/server"
import { db } from "@/lib/db"
import { getSession, jsonError } from "@/lib/server/auth"
import { resolveRoles, isPlatformAdmin, isPlatformHost } from "@/lib/server/competition"
import { readMediaRange } from "@/lib/server/media"

// GET /api/media/[id] — scoped media serving.
// Access: any authenticated member of the event that owns the asset.
// Supports HTTP Range for audio/video seeking. Only the currently stored
// asset is served; there is no directory listing and no future-question
// disclosure beyond assets the host has uploaded to the bank (the engine
// exposes current question media through the live snapshot instead).
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getSession(req)
  if (!session) return jsonError("UNAUTHENTICATED", "Sign in first.", 401)

  const { id } = await params
  const asset = await db.mediaAsset.findUnique({ where: { id } })
  if (!asset) return jsonError("NOT_FOUND", "Media not found.", 404)

  // membership check: user must belong to this asset's competition
  const { roles } = await resolveRoles(session.user.id, asset.competitionId)
  const user = await db.user.findUnique({ where: { id: session.user.id } })
  const isStaff = isPlatformAdmin(user) || isPlatformHost(user)
  if (!isStaff && roles.length === 0) {
    return jsonError("FORBIDDEN_NOT_MEMBER", "Not a member of this event.", 403)
  }

  // parse Range: bytes=start-end
  const rangeHeader = req.headers.get("range")
  let start: number | undefined
  let end: number | undefined
  let status = 200
  if (rangeHeader) {
    const m = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim())
    if (m && (m[1] || m[2])) {
      status = 206
      if (m[1]) start = parseInt(m[1], 10)
      if (m[2]) end = parseInt(m[2], 10)
      if (start === undefined && end !== undefined) {
        // suffix range: last N bytes
        start = Math.max(0, asset.sizeBytes - end)
        end = asset.sizeBytes - 1
      }
    }
  }

  try {
    const { chunk, total, start: s, end: e } = await readMediaRange({
      competitionId: asset.competitionId,
      storageKey: asset.storageKey,
      start,
      end,
    })
    const headers = new Headers({
      "content-type": asset.mimeType,
      "accept-ranges": "bytes",
      "cache-control": "private, max-age=300",
      "content-length": String(chunk.length),
      // no-store would break seeking; private cache is scoped to this browser
      "x-content-type-options": "nosniff",
    })
    if (status === 206) {
      headers.set("content-range", `bytes ${s}-${e}/${total}`)
    }
    return new NextResponse(new Uint8Array(chunk), { status, headers })
  } catch {
    return jsonError("MEDIA_READ_FAILED", "Could not read the stored file.", 500)
  }
}
