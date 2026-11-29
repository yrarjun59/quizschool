import { NextRequest, NextResponse } from "next/server"
import { db } from "@/lib/db"
import { getSession, jsonError, sameOrigin, audit } from "@/lib/server/auth"
import { requireRole , resolveCompetition } from "@/lib/server/competition"
import { storeMedia } from "@/lib/server/media"

// POST /api/competitions/[id]/media — host/owner/judge upload a media asset.
// multipart/form-data with a single "file" field. Content is validated by
// magic bytes; SVG/HTML/executables rejected; stored under the app storage
// dir with a random key.
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  if (!sameOrigin(req)) return jsonError("BAD_ORIGIN", "Request origin not allowed.", 403)
  const session = await getSession(req)
  if (!session) return jsonError("UNAUTHENTICATED", "Sign in first.", 401)

  const { id: rawParam } = await params
  // ?event= may carry the short event CODE — resolve and use the internal id
  const compResolved = await resolveCompetition(rawParam)
  if (!compResolved) return jsonError("NOT_FOUND", "Event not found.", 404)
  const competitionId = compResolved.id

  const role = await requireRole(session.user.id, competitionId, ["HOST", "OWNER", "JUDGE"])
  if (!role.ok) return jsonError(role.code, role.message, 403)

  let form: FormData
  try {
    form = await req.formData()
  } catch {
    return jsonError("VALIDATION", "Expected multipart/form-data.", 400)
  }
  const file = form.get("file")
  if (!(file instanceof File)) {
    return jsonError("VALIDATION", "A 'file' field is required.", 400)
  }

  try {
    const stored = await storeMedia({
      competitionId,
      uploaderId: session.user.id,
      file,
    })
    await audit({
      competitionId,
      actorUserId: session.user.id,
      action: "media.upload",
      entity: `MediaAsset:${stored.id}`,
      detail: { kind: stored.kind, mime: stored.mime, size: stored.sizeBytes },
    })
    return NextResponse.json({
      ok: true,
      data: {
        id: stored.id,
        kind: stored.kind,
        mime: stored.mime,
        sizeBytes: stored.sizeBytes,
        // scoped URL — requires an authenticated session of this event
        url: `/api/media/${stored.id}`,
      },
    })
  } catch (e) {
    if (typeof e === "object" && e && "code" in e) {
      const err = e as { code: string; message: string; status?: number }
      return jsonError(err.code, err.message, err.status ?? 400)
    }
    console.error("media upload failed", e)
    return jsonError("INTERNAL", "Upload failed.", 500)
  }
}

// GET /api/competitions/[id]/media — list this event's media (host view)
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getSession(req)
  if (!session) return jsonError("UNAUTHENTICATED", "Sign in first.", 401)
  const { id: rawParam } = await params
  // ?event= may carry the short event CODE — resolve and use the internal id
  const compResolved = await resolveCompetition(rawParam)
  if (!compResolved) return jsonError("NOT_FOUND", "Event not found.", 404)
  const competitionId = compResolved.id

  const role = await requireRole(session.user.id, competitionId, ["HOST", "OWNER", "JUDGE"])
  if (!role.ok) return jsonError(role.code, role.message, 403)

  const assets = await db.mediaAsset.findMany({
    where: { competitionId },
    orderBy: { createdAt: "desc" },
    select: {
      id: true, kind: true, mimeType: true, sizeBytes: true,
      originalName: true, createdAt: true, sha256: true,
    },
  })
  return NextResponse.json({
    assets: assets.map((a) => ({ ...a, url: `/api/media/${a.id}` })),
  })
}
