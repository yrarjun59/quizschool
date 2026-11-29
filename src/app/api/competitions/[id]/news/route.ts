import { NextRequest, NextResponse } from "next/server"
import { db } from "@/lib/db"
import {getSession, jsonError, readBody, sameOrigin} from "@/lib/server/auth"
import { requireRole } from "@/lib/server/competition"
import { listNews, createNews, updateNews, deleteNews } from "@/lib/server/news"

// -----------------------------------------------------------------------
// /api/competitions/[id]/news — event-scoped news & announcements.
//
// GET  (public)  ?category=&search=          → published items + categories
// GET  (staff)   ?all=1                      → includes drafts
// POST (HOST/OWNER) {op:"create"|"update"|"delete", ...}
// -----------------------------------------------------------------------

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id: competitionId } = await params
  const comp = await db.competition.findUnique({ where: { id: competitionId } })
  if (!comp) return jsonError("NOT_FOUND", "Event not found.", 404)

  // staff (host/owner/judge) may include drafts via ?all=1
  let includeDrafts = false
  if (req.nextUrl.searchParams.get("all") === "1") {
    const session = await getSession(req)
    const user = session
      ? await db.user.findUnique({ where: { id: session.user.id } })
      : null
    const isOwner = user?.platformRole === "OWNER" && user.canProvision
    if (isOwner || (user && await requireRole(user.id, competitionId, ["HOST", "JUDGE"]).then((r) => r.ok))) {
      includeDrafts = true
    }
  }

  const result = await listNews(competitionId, {
    category: req.nextUrl.searchParams.get("category"),
    search: req.nextUrl.searchParams.get("search"),
    includeDrafts,
  })
  return NextResponse.json({ ...result, competition: { id: comp.id, code: comp.code, name: comp.name } })
}

interface Body {
  op: "create" | "update" | "delete"
  newsId?: string
  title?: string
  body?: string
  category?: string
  pinned?: boolean
  status?: "draft" | "published"
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  if (!sameOrigin(req)) return jsonError("BAD_ORIGIN", "Request origin not allowed.", 403)
  const session = await getSession(req)
  if (!session) return jsonError("UNAUTHENTICATED", "Sign in first.", 401)

  const { id: competitionId } = await params
  const role = await requireRole(session.user.id, competitionId, ["HOST", "OWNER"])
  if (!role.ok) return jsonError(role.code, role.message, 403)

  const body = await readBody<Body>(req)
  if (!body?.op) return jsonError("VALIDATION", "op is required.", 400)

  try {
    if (body.op === "create") {
      if (!body.title || !body.body) {
        return jsonError("VALIDATION", "title and body are required.", 400)
      }
      const n = await createNews({
        competitionId,
        actorUserId: session.user.id,
        title: body.title,
        body: body.body,
        category: body.category,
        pinned: body.pinned,
        status: body.status,
      })
      return NextResponse.json({ ok: true, data: n })
    }
    if (body.op === "update") {
      if (!body.newsId) return jsonError("VALIDATION", "newsId is required.", 400)
      const n = await updateNews({
        competitionId,
        actorUserId: session.user.id,
        newsId: body.newsId,
        title: body.title,
        body: body.body,
        category: body.category,
        pinned: body.pinned,
        status: body.status,
      })
      return NextResponse.json({ ok: true, data: n })
    }
    if (body.op === "delete") {
      if (!body.newsId) return jsonError("VALIDATION", "newsId is required.", 400)
      const r = await deleteNews({ competitionId, actorUserId: session.user.id, newsId: body.newsId })
      return NextResponse.json({ ok: true, data: r })
    }
    return jsonError("UNKNOWN_OP", `Unknown op: ${body.op}`, 400)
  } catch (e) {
    if (e && typeof e === "object" && "code" in e && "status" in e) {
      const err = e as { code: string; message: string; status: number }
      return jsonError(err.code, err.message, err.status)
    }
    console.error("news failed", e)
    return jsonError("INTERNAL", "Something went wrong.", 500)
  }
}
