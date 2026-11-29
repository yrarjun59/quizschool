// Shared domain types — used by both server routes and client components.
// Keep this file free of server-only imports so client code can import it safely.

export type Lang = "en" | "ne" // bilingual UI language (labels only)

export type Role = "OWNER" | "HOST" | "JUDGE" | "SCHOOL" | "PRESENTER"

export type CompetitionMode = "REHEARSAL" | "OFFICIAL"

export type CompetitionLifecycle =
  | "draft"
  | "prepared"
  | "lobby"
  | "running"
  | "paused"
  | "recovery"
  | "finished"
  | "finalized"
  | "released"
  | "archived"
  | "aborted"

export type PairStatus = "none" | "requested" | "paired" | "denied" // legacy, kept for type compat

export interface PublicUser {
  id: string
  username: string
  displayName: string
  platformRole: string
  isRehearsal: boolean
}

export interface SessionInfo {
  user: PublicUser
  expiresAt: string
}

export interface SchoolView {
  id: string
  code: string
  name: string
  nameNp: string | null
  location: string | null
  eligible: boolean
  ready: boolean
  readyAt: string | null
  online: boolean // presence from lease heartbeat, separate from readiness
  leasedTo: string | null // "leased" when a device holds the desk (host-visible only)
}

export interface ModuleView {
  id: string
  type: "NORMAL" | "QUICK"
  order: number
  state: "pending" | "active" | "paused" | "finished"
  revision: number
  config: Record<string, unknown>
}

export interface CompetitionSummary {
  id: string
  code: string
  name: string
  nameNp: string | null
  mode: CompetitionMode
  lifecycle: CompetitionLifecycle
  version: number
  approvals: { normalEngine?: boolean; quickEngine?: boolean; rules?: boolean; schoolsRegistered?: boolean }
  // 2026-12-02: the Launch tab's screen-warning toggle (freeze-lock) — a
  // per-event RUNTIME switch; OFF by default so the host can test split-screen
  screenLockEnabled: boolean
  createdAt: string
  startedAt: string | null // wall clock when the event started (elapsed timer)
  finishedAt: string | null // wall clock when the event closed
  schoolCount: number
  readyCount: number
}

export interface CompetitionDetail extends CompetitionSummary {
  schools: SchoolView[]
  modules: ModuleView[]
  questionCounts: { normal: number; quick: number }
  myRole: Role | null
  mySchoolId: string | null
}

// Structured error returned by every API route
export interface ApiError {
  error: {
    code: string
    message: string // human-readable, already localized server-side is NOT required; client maps code
  }
}

export type ApiResult<T> = T | ApiError

export function isApiError(x: unknown): x is ApiError {
  return (
    typeof x === "object" &&
    x !== null &&
    "error" in x &&
    typeof (x as ApiError).error === "object" &&
    (x as ApiError).error !== null &&
    "code" in (x as ApiError).error
  )
}

// ---------------- commands (typed) ----------------

export interface CommandEnvelope<T = unknown> {
  requestId: string
  expectedRevision?: number // required when the command mutates mutable shared state
  payload: T
}

export type CommandName =
  | "competition.create"
  | "competition.update"
  | "competition.setLifecycle"
  | "competition.setApprovals"
  | "school.add"
  | "school.setEligible"
  | "participant.setReady"
  | "participant.heartbeat"
  | "module.reorder"
  | "module.setState"
  | "host.startCompetition"
  | "user.create"
  | "user.resetPassword"
  | "user.deactivate"

export interface StructuredCommandResult {
  ok: true
  requestId: string
  newRevision?: number
  newVersion?: number
  data?: unknown
}
