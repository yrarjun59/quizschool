import { NextRequest, NextResponse } from "next/server"
import { db } from "@/lib/db"
import { getSession, jsonError, readJson, sameOrigin } from "@/lib/server/auth"
import { readSiteContent, writeSiteContent } from "@/lib/server/site-content"
import { isPlatformAdmin } from "@/lib/server/competition"
import type { SiteContent } from "@/lib/server/site-content"

// -----------------------------------------------------------------------
// GET /api/site — public site content (landing hero, welcome message,
// advertisement strip, footer line). Unauthenticated: the landing page and
// public displays render from this.
// -----------------------------------------------------------------------
export async function GET() {
  const content = await readSiteContent()
  return NextResponse.json({ content })
}

// -----------------------------------------------------------------------
// PUT /api/site — owner/host edits the public site content. Bilingual
// {en, ne} values per field; adEnabled is a boolean toggle.
// -----------------------------------------------------------------------
export async function PUT(req: NextRequest) {
  if (!sameOrigin(req)) return jsonError("BAD_ORIGIN", "Request origin not allowed.", 403)
  const session = await getSession(req)
  if (!session) return jsonError("UNAUTHENTICATED", "Sign in first.", 401)

  const user = await db.user.findUnique({ where: { id: session.user.id } })
  if (!user) return jsonError("UNAUTHENTICATED", "Sign in first.", 401)
  if (!isPlatformAdmin(user)) {
    return jsonError("FORBIDDEN_ROLE", "Admin role required to edit site content.", 403)
  }

  const body = await readJson<Partial<SiteContent> & { payload?: Partial<SiteContent> }>(req)
  const p = body?.payload ? body.payload : body
  if (!p || Object.keys(p).length === 0) {
    return jsonError("VALIDATION", "Nothing to update.", 400)
  }
  try {
    const content = await writeSiteContent(user.id, p)
    return NextResponse.json({ ok: true, content })
  } catch (e) {
    const { DomainError } = await import("@/lib/server/competition")
    if (e instanceof DomainError) return jsonError(e.code, e.message, e.status)
    console.error("site content update failed", e)
    return jsonError("INTERNAL", "Something went wrong.", 500)
  }
}
