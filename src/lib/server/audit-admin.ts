import "server-only"
import { db } from "@/lib/db"
import { DomainError } from "@/lib/server/competition"

// -----------------------------------------------------------------------
// Audit browsing (Batch 07 §8): read-only queries over the AuditLog that
// every command already writes. Receipt generation stays untouched — this
// module only READS what those receipts and audit() calls produced.
//
// Supports: pagination, action filter, actor filter, competition filter,
// ok/failure filter, time window, and a detail/entity text search.
// Detail JSON is never mutated; secrets are never stored there by design
// (see access-codes: "no code value" in every audit detail).
// -----------------------------------------------------------------------

export interface AuditQuery {
  competitionId?: string | null
  action?: string | null
  actorUserId?: string | null
  ok?: boolean | null
  since?: string | null // ISO
  until?: string | null // ISO
  search?: string | null // free text over action + entity + detail
  page?: number // 1-based
  pageSize?: number // default 50, max 200
}

export interface AuditRow {
  id: string
  competitionId: string | null
  actorUserId: string | null
  actorName: string | null
  actorUsername: string | null
  action: string
  entity: string | null
  detail: Record<string, unknown>
  ok: boolean
  createdAt: string
}

export interface AuditPage {
  rows: AuditRow[]
  total: number
  page: number
  pageSize: number
  pageCount: number
  // facet counts for the filter UI
  actions: { action: string; count: number }[]
  actors: { actorUserId: string; username: string | null; count: number }[]
}

export async function browseAudit(q: AuditQuery): Promise<AuditPage> {
  const page = Math.max(1, q.page ?? 1)
  const pageSize = Math.min(200, Math.max(10, q.pageSize ?? 50))

  const where = {
    competitionId: q.competitionId || undefined,
    action: q.action || undefined,
    actorUserId: q.actorUserId || undefined,
    ok: q.ok ?? undefined,
    ...(q.since || q.until
      ? {
          createdAt: {
            ...(q.since ? { gte: new Date(q.since) } : {}),
            ...(q.until ? { lte: new Date(q.until) } : {}),
          },
        }
      : {}),
    ...(q.search
      ? {
          OR: [
            { action: { contains: q.search } },
            { entity: { contains: q.search } },
            { detail: { contains: q.search } },
          ],
        }
      : {}),
  }

  const [rows, total, actionGroups, actorGroups] = await Promise.all([
    db.auditLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: {
        actor: { select: { username: true, displayName: true } },
      },
    }),
    db.auditLog.count({ where }),
    db.auditLog.groupBy({
      by: ["action"],
      where: { competitionId: q.competitionId || undefined },
      _count: { _all: true },
      orderBy: { _count: { action: "desc" } },
      take: 30,
    }),
    db.auditLog.groupBy({
      by: ["actorUserId"],
      where: { competitionId: q.competitionId || undefined },
      _count: { _all: true },
      orderBy: { _count: { actorUserId: "desc" } },
      take: 20,
    }),
  ])

  // resolve actor usernames for the facet list
  const actorIds = actorGroups.map((g) => g.actorUserId).filter((x): x is string => !!x)
  const actorUsers = actorIds.length
    ? await db.user.findMany({ where: { id: { in: actorIds } }, select: { id: true, username: true } })
    : []
  const nameById = new Map(actorUsers.map((u) => [u.id, u.username]))

  return {
    rows: rows.map((r) => ({
      id: r.id,
      competitionId: r.competitionId,
      actorUserId: r.actorUserId,
      actorName: r.actor?.displayName ?? null,
      actorUsername: r.actor?.username ?? null,
      action: r.action,
      entity: r.entity,
      detail: safeJson(r.detail),
      ok: r.ok,
      createdAt: r.createdAt.toISOString(),
    })),
    total,
    page,
    pageSize,
    pageCount: Math.max(1, Math.ceil(total / pageSize)),
    actions: actionGroups.map((g) => ({ action: g.action, count: g._count._all })),
    actors: actorGroups.map((g) => ({
      actorUserId: g.actorUserId ?? "",
      username: g.actorUserId ? nameById.get(g.actorUserId) ?? null : null,
      count: g._count._all,
    })),
  }
}

/** Single entry with full detail, for the detail drawer. */
export async function getAuditEntry(id: string): Promise<AuditRow | null> {
  const r = await db.auditLog.findUnique({
    where: { id },
    include: { actor: { select: { username: true, displayName: true } } },
  })
  if (!r) return null
  return {
    id: r.id,
    competitionId: r.competitionId,
    actorUserId: r.actorUserId,
    actorName: r.actor?.displayName ?? null,
    actorUsername: r.actor?.username ?? null,
    action: r.action,
    entity: r.entity,
    detail: safeJson(r.detail),
    ok: r.ok,
    createdAt: r.createdAt.toISOString(),
  }
}

function safeJson(s: string): Record<string, unknown> {
  try {
    const v = JSON.parse(s)
    return typeof v === "object" && v !== null ? (v as Record<string, unknown>) : { value: v }
  } catch {
    return {}
  }
}

// -----------------------------------------------------------------------
// Server health (Batch 07 §8): process + db observations, no dependencies
// beyond what the app already has. Numbers come from os/process globals;
// db latency is measured with a real SELECT 1; device counts from the
// registry. The error rate is computed from the recent audit trail.
// -----------------------------------------------------------------------

export interface ServerHealth {
  status: "ok" | "degraded" | "down"
  observedAt: string
  uptimeSeconds: number
  process: {
    rssMb: number
    heapUsedMb: number
    heapTotalMb: number
    externalMb: number
    nodeVersion: string
  }
  system: {
    totalMemMb: number
    freeMemMb: number
    loadAvg1: number
    loadAvg5: number
    loadAvg15: number
    platform: string
  }
  db: {
    ok: boolean
    latencyMs: number | null
    auditEntries: number
    competitions: number
    schools: number
    questions: number
  }
  devices: {
    total: number
    active: number
    recentHeartbeat5m: number
  }
  errors: {
    last24h: number
    last1h: number
    ratePerHourLast24h: number
  }
  warnings: string[]
}

export async function readServerHealth(): Promise<ServerHealth> {
  const os = await import("os")
  const warnings: string[] = []

  // db latency probe (real query)
  let dbOk = true
  let latencyMs: number | null = null
  const t0 = Date.now()
  try {
    await db.$queryRaw`SELECT 1`
    latencyMs = Date.now() - t0
  } catch {
    dbOk = false
  }
  if (!dbOk) warnings.push("Database query failed")

  const mem = process.memoryUsage()
  const rssMb = Math.round(mem.rss / 1024 / 1024)
  const totalMemMb = Math.round(os.totalmem() / 1024 / 1024)
  const freeMemMb = Math.round(os.freemem() / 1024 / 1024)

  // memory pressure: RSS above 75% of system RAM is a warning on this class
  // of host (the 4GB sandbox OOM incident taught us to watch this).
  if (rssMb > totalMemMb * 0.75) warnings.push(`RSS ${rssMb}MB > 75% of system RAM`)
  if (freeMemMb < 256) warnings.push(`Only ${freeMemMb}MB system memory free`)

  const now = Date.now()
  const dayAgo = new Date(now - 24 * 3600_000)
  const hourAgo = new Date(now - 3600_000)

  const [auditEntries, competitions, schools, questions, deviceTotal, deviceActive, hb5m, err24h, err1h] =
    await Promise.all([
      db.auditLog.count().catch(() => 0),
      db.competition.count().catch(() => 0),
      db.school.count().catch(() => 0),
      db.question.count().catch(() => 0),
      db.deviceRegistry.count().catch(() => 0),
      db.deviceRegistry.count({ where: { approval: "approved" } }).catch(() => 0),
      db.deviceRegistry.count({ where: { lastSeenAt: { gte: new Date(now - 5 * 60_000) } } }).catch(() => 0),
      db.auditLog.count({ where: { ok: false, createdAt: { gte: dayAgo } } }).catch(() => 0),
      db.auditLog.count({ where: { ok: false, createdAt: { gte: hourAgo } } }).catch(() => 0),
    ])

  if (latencyMs !== null && latencyMs > 500) warnings.push(`DB latency ${latencyMs}ms is high`)
  if (err1h > 50) warnings.push(`${err1h} failed commands in the last hour`)

  const load = os.loadavg()
  const cores = os.cpus().length || 1
  if (load[0] > cores * 2) warnings.push(`Load average ${load[0].toFixed(2)} over ${cores} cores`)

  return {
    status: !dbOk ? "down" : warnings.length > 0 ? "degraded" : "ok",
    observedAt: new Date().toISOString(),
    uptimeSeconds: Math.round(process.uptime()),
    process: {
      rssMb,
      heapUsedMb: Math.round(mem.heapUsed / 1024 / 1024),
      heapTotalMb: Math.round(mem.heapTotal / 1024 / 1024),
      externalMb: Math.round(mem.external / 1024 / 1024),
      nodeVersion: process.version,
    },
    system: {
      totalMemMb,
      freeMemMb,
      loadAvg1: Number(load[0].toFixed(2)),
      loadAvg5: Number(load[1].toFixed(2)),
      loadAvg15: Number(load[2].toFixed(2)),
      platform: `${os.type()} ${os.release()} (${os.arch()})`,
    },
    db: {
      ok: dbOk,
      latencyMs,
      auditEntries,
      competitions,
      schools,
      questions,
    },
    devices: {
      total: deviceTotal,
      active: deviceActive,
      recentHeartbeat5m: hb5m,
    },
    errors: {
      last24h: err24h,
      last1h: err1h,
      ratePerHourLast24h: Number((err24h / 24).toFixed(2)),
    },
    warnings,
  }
}
