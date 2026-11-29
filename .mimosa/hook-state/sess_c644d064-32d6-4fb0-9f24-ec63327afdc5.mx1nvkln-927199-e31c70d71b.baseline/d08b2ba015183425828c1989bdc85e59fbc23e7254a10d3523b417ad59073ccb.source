import "server-only"
import { createHash } from "crypto"
import { db } from "@/lib/db"

// -----------------------------------------------------------------------
// Command receipts: store-before-ack idempotency. A repeated requestId with
// the same payload returns the ORIGINAL result instead of executing twice;
// stale revisions are rejected upstream. Duplicate clicks = same receipt.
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
    return { replayed: true, result: JSON.parse(existing.result) as T }
  }

  const result = await exec()

  await db.commandReceipt.create({
    data: {
      competitionId,
      actorUserId,
      command,
      requestId,
      payloadHash,
      result: JSON.stringify(result ?? {}),
    },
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
