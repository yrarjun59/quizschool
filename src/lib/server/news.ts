import "server-only"
import { db } from "@/lib/db"
import { DomainError } from "@/lib/server/competition"
import { audit } from "@/lib/server/auth"

// -----------------------------------------------------------------------
// News & announcements (Session 2): host/owner publishes event-scoped
// updates shown on the public /news page. Categories are free-form slugs
// (general | schedule | results | urgent …) so each venue defines its own
// sections; the manager UI offers the common ones plus custom values.
// Draft items are invisible publicly. Pinned items float to the top.
// -----------------------------------------------------------------------

const MAX_TITLE = 140
const MAX_BODY = 4000

export const NEWS_CATEGORIES = ["general", "schedule", "results", "urgent"] as const

export interface NewsItemView {
  id: string
  competitionId: string
  category: string
  title: string
  body: string
  status: string
  pinned: boolean
  publishedAt: string
  editedAt: string | null
}

function validate(title: string, body: string, category: string) {
  if (title.length < 3 || title.length > MAX_TITLE) {
    throw new DomainError("VALIDATION", `Title must be 3-${MAX_TITLE} characters.`, 400)
  }
  if (body.length < 1 || body.length > MAX_BODY) {
    throw new DomainError("VALIDATION", `Body must be 1-${MAX_BODY} characters.`, 400)
  }
  if (!/^[a-z0-9-]{2,24}$/.test(category)) {
    throw new DomainError("VALIDATION", "Category must be 2-24 chars: lowercase letters, digits, dashes.", 400)
  }
}

function view(n: {
  id: string; competitionId: string; category: string; title: string; body: string
  status: string; pinned: boolean; publishedAt: Date; editedAt: Date | null
}): NewsItemView {
  return {
    id: n.id,
    competitionId: n.competitionId,
    category: n.category,
    title: n.title,
    body: n.body,
    status: n.status,
    pinned: n.pinned,
    publishedAt: n.publishedAt.toISOString(),
    editedAt: n.editedAt?.toISOString() ?? null,
  }
}

/** Public list: published items, optional category filter + text search. */
export async function listNews(
  competitionId: string,
  opts: { category?: string | null; search?: string | null; includeDrafts?: boolean; limit?: number }
): Promise<{ items: NewsItemView[]; categories: string[] }> {
  const items = await db.newsItem.findMany({
    where: {
      competitionId,
      ...(opts.includeDrafts ? {} : { status: "published" }),
      ...(opts.category ? { category: opts.category } : {}),
      ...(opts.search
        ? { OR: [{ title: { contains: opts.search } }, { body: { contains: opts.search } }] }
        : {}),
    },
    orderBy: [{ pinned: "desc" }, { publishedAt: "desc" }],
    take: Math.min(100, opts.limit ?? 50),
  })

  // facet list of categories actually in use (published only)
  const groups = await db.newsItem.groupBy({
    by: ["category"],
    where: { competitionId, status: "published" },
    _count: { _all: true },
  })

  return {
    items: items.map(view),
    categories: groups.map((g) => g.category),
  }
}

export async function createNews(params: {
  competitionId: string
  actorUserId: string
  title: string
  body: string
  category?: string
  pinned?: boolean
  status?: "draft" | "published"
}): Promise<NewsItemView> {
  const comp = await db.competition.findUnique({ where: { id: params.competitionId } })
  if (!comp) throw new DomainError("NOT_FOUND", "Event not found.", 404)
  if (["archived", "aborted"].includes(comp.lifecycle)) {
    throw new DomainError("INVALID_STATE", "This event is archived.", 409)
  }
  const category = (params.category ?? "general").toLowerCase()
  validate(params.title.trim(), params.body.trim(), category)

  const n = await db.newsItem.create({
    data: {
      competitionId: params.competitionId,
      category,
      title: params.title.trim(),
      body: params.body.trim(),
      status: params.status ?? "published",
      pinned: params.pinned ?? false,
      createdById: params.actorUserId,
    },
  })
  await audit({
    competitionId: params.competitionId,
    actorUserId: params.actorUserId,
    action: "news.create",
    entity: `NewsItem:${n.id}`,
    detail: { category, title: n.title, status: n.status, pinned: n.pinned },
  })
  return view(n)
}

export async function updateNews(params: {
  competitionId: string
  actorUserId: string
  newsId: string
  title?: string
  body?: string
  category?: string
  pinned?: boolean
  status?: "draft" | "published"
}): Promise<NewsItemView> {
  const n = await db.newsItem.findFirst({
    where: { id: params.newsId, competitionId: params.competitionId },
  })
  if (!n) throw new DomainError("NOT_FOUND", "News item not found in this event.", 404)

  const title = params.title ?? n.title
  const body = params.body ?? n.body
  const category = (params.category ?? n.category).toLowerCase()
  validate(title.trim(), body.trim(), category)

  const updated = await db.newsItem.update({
    where: { id: n.id },
    data: {
      title: title.trim(),
      body: body.trim(),
      category,
      pinned: params.pinned ?? n.pinned,
      status: params.status ?? n.status,
      editedAt: new Date(),
    },
  })
  await audit({
    competitionId: params.competitionId,
    actorUserId: params.actorUserId,
    action: "news.update",
    entity: `NewsItem:${n.id}`,
    detail: { category, status: updated.status, pinned: updated.pinned },
  })
  return view(updated)
}

export async function deleteNews(params: {
  competitionId: string
  actorUserId: string
  newsId: string
}): Promise<{ deleted: true }> {
  const n = await db.newsItem.findFirst({
    where: { id: params.newsId, competitionId: params.competitionId },
  })
  if (!n) throw new DomainError("NOT_FOUND", "News item not found in this event.", 404)
  await db.newsItem.delete({ where: { id: n.id } })
  await audit({
    competitionId: params.competitionId,
    actorUserId: params.actorUserId,
    action: "news.delete",
    entity: `NewsItem:${n.id}`,
    detail: { title: n.title },
  })
  return { deleted: true }
}
