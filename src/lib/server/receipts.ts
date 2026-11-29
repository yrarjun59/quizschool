import "server-only"
import { createHash } from "crypto"
import { db } from "@/lib/db"

// -----------------------------------------------------------------------
// Command receipts: RESERVE-BEFORE-EXEC idempotency. The receipt row is
// inserted BEFORE the command runs (R1 F-06 — the old code executed first
// and stored after, so a crash in between or two concurrent identical
// requests could execute the same command twice; the unique constraint then
// surfaced as a raw 500). The reservation insert is the serialization point:
//
//   * first caller: inserts the receipt, executes, fills in the result
//   * same requestId again: payload hash equal → the ORIGINAL result is
//     replayed; different payload → 409 REQUEST_ID_REUSE
//   * if the process dies between reserve and fill, the receipt stays with
//     an empty result — the command executed at most once, and a replay
//     returns that empty ack instead of re-executing (fail-safe direction)
// -----------------------------------------------------------------------

export async function withReceipt<T>(params: {
  competitionId: string
  actorUserId: string
  command: string
  requestId: string
  payload: unknown
  /** stale-revision guard result; caller resolves conflicts before exec */
  expectedRevision?: number
  currentRevision?: number
  exec: () => Promise<T>
}): Promise<{ replayed: boolean; result: T }> {
  const { competitionId, actorUserId, command, requestId, payload, exec } = params

  // revision check happens BEFORE anything else
  if (
    params.expectedRevision !== undefined &&
    params.currentRevision !== undefined &&
    params.expectedRevision !== params.currentRevision
  ) {
    const err = new (class extends Error {
      code = "REVISION_CONFLICT"
      status = 409
    })("The event changed while you were working. Refresh and try again.")
    throw err
  }

  const payloadHash = createHash("sha256")
    .update(JSON.stringify(payload ?? {}))
    .digest("hex")

  // 1. reserve the requestId (unique insert is the race-safe serialization)
  try {
    await db.commandReceipt.create({
      data: { competitionId, actorUserId, command, requestId, payloadHash, result: "{}" },
    })
  } catch (insertErr) {
    // reservation already exists — same caller retrying
    const existing = await db.commandReceipt.findUnique({
      where: { competitionId_requestId: { competitionId, requestId } },
    })
    if (existing) {
      if (existing.payloadHash !== payloadHash) {
        const err = new (class extends Error {
          code = "REQUEST_ID_REUSE"
          status = 409
        })("This requestId was already used with a different payload.")
        throw err
      }
      return { replayed: true, result: JSON.parse(existing.result || "{}") as T }
    }
    throw insertErr
  }

  // 2. execute; on failure release the reservation so the caller can retry
  let result: T
  try {
    result = await exec()
  } catch (e) {
    await db.commandReceipt
      .delete({ where: { competitionId_requestId: { competitionId, requestId } } })
      .catch(() => {})
    throw e
  }

  // 3. fill in the real result (crash before this leaves the empty ack —
  //    safe: at-most-once execution is preserved)
  await db.commandReceipt.update({
    where: { competitionId_requestId: { competitionId, requestId } },
    data: { result: JSON.stringify(result ?? {}) },
  })
  return { replayed: false, result }
}

export class ReceiptError extends Error {
  code: string
  status: number
  constructor(code: string, message: string, status: number) {
    super(message)
    this.code = code
    this.status = status
  }
}
