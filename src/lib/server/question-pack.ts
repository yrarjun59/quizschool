import "server-only"
import { db } from "@/lib/db"
import { DomainError } from "@/lib/server/competition"

// -----------------------------------------------------------------------
// Portable Question Pack (Batch 02 A1): versioned UTF-8 JSON canonical
// format shared by Normal and Quick. Export contains private answers and is
// CONFIDENTIAL, host/owner only. Import validates everything and returns a
// preview (new/duplicate/conflict/invalid) before an explicit commit.
// -----------------------------------------------------------------------

export const PACK_SCHEMA_VERSION = 1

export interface PackQuestion {
  id: string
  module: "normal" | "quick"
  categoryId?: string
  format: "text" | "image" | "audio" | "video" | "mixed"
  prompt: { en?: string; ne?: string }
  media: { mediaId: string; caption?: string; ord?: number }[]
  answer?: { text: string; alternatives: string[]; notes: string }
  options?: { id: string; text: { en?: string; ne?: string } }[]
  correctOptionId?: string
  points?: number
  roundId?: string
  ruleOverrides?: Record<string, unknown>
}

export interface QuestionPack {
  schemaVersion: number
  packId: string
  title: string
  categories: { id: string; name: { en: string; ne?: string } }[]
  assets: {
    mediaId: string
    kind: "image" | "audio" | "video"
    mime: string
    sizeBytes: number
    sha256: string
    // note: JSON alone is NOT a backup of binary media; assets must be
    // exported/attached separately (see docs/QUESTION_PACK_FORMAT.md)
    storageKey?: string
  }[]
  questions: PackQuestion[]
}

export interface ImportRowResult {
  packQuestionId: string
  module: string
  promptEn: string
  status: "new" | "duplicate" | "conflict" | "invalid"
  // for invalid rows: why
  reason?: string
  // for conflicts: existing logical id
  existingLogicalId?: string
}

export interface ImportPreview {
  ok: boolean
  packId: string
  title: string
  counts: { new: number; duplicate: number; conflict: number; invalid: number }
  rows: ImportRowResult[]
  missingAssets: string[] // mediaIds referenced but not present in this event
  errors: string[]
}

/** Export this event's question bank as a canonical pack (host/owner only). */
export async function exportPack(competitionId: string): Promise<QuestionPack> {
  const comp = await db.competition.findUnique({ where: { id: competitionId } })
  if (!comp) throw new DomainError("NOT_FOUND", "Event not found.", 404)
  const [categories, questions, assets] = await Promise.all([
    db.category.findMany({ where: { competitionId } }),
    db.question.findMany({
      where: { competitionId },
      orderBy: [{ moduleId: "asc" }, { order: "asc" }],
      include: { media: true, categoryRef: true },
    }),
    db.mediaAsset.findMany({ where: { competitionId } }),
  ])

  // dedupe by logical id (defensive: the bank should never hold duplicates,
  // but earlier imports or manual edits could have created them)
  const seen = new Set<string>()
  const uniqueQuestions = questions.filter((q) => {
    const key = q.logicalId ?? q.id
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })

  const packQuestions: PackQuestion[] = uniqueQuestions.map((q) => {
    const meta = safeJson(q.meta) as { alternatives?: string[]; notes?: string }
    if (q.type === "QUICK") {
      const options = q.options ? (JSON.parse(q.options) as string[]) : []
      return {
        id: q.logicalId ?? q.id,
        module: "quick",
        categoryId: q.categoryRef?.logicalId,
        format: q.format as PackQuestion["format"],
        prompt: { en: q.prompt || undefined, ne: q.promptNp ?? undefined },
        media: q.media.map((m) => ({ mediaId: m.mediaId, caption: m.caption ?? undefined, ord: m.ord })),
        options: options.map((text, i) => ({
          id: String.fromCharCode(97 + i),
          text: { en: text },
        })),
        correctOptionId: q.correctIndex !== null && q.correctIndex !== undefined
          ? String.fromCharCode(97 + q.correctIndex)
          : undefined,
        points: q.points,
        roundId: undefined,
        ruleOverrides: {},
      }
    }
    return {
      id: q.logicalId ?? q.id,
      module: "normal",
      categoryId: q.categoryRef?.logicalId,
      format: q.format as PackQuestion["format"],
      prompt: { en: q.prompt || undefined, ne: q.promptNp ?? undefined },
      media: q.media.map((m) => ({ mediaId: m.mediaId, caption: m.caption ?? undefined, ord: m.ord })),
      answer: {
        text: q.answer,
        alternatives: meta.alternatives ?? [],
        notes: q.explanation ?? meta.notes ?? "",
      },
      points: q.points,
      roundId: undefined,
      ruleOverrides: {},
    }
  })

  return {
    schemaVersion: PACK_SCHEMA_VERSION,
    packId: `pack-${comp.code.toLowerCase()}`,
    title: `${comp.name} — question pack`,
    categories: categories.map((c) => ({
      id: c.logicalId,
      name: { en: c.name, ne: c.nameNp ?? undefined },
    })),
    assets: assets.map((a) => ({
      mediaId: a.id,
      kind: a.kind as "image" | "audio" | "video",
      mime: a.mimeType,
      sizeBytes: a.sizeBytes,
      sha256: a.sha256,
    })),
    questions: packQuestions,
  }
}

/** Normalize question text for duplicate detection: case-insensitive,
 *  punctuation and whitespace-insensitive. "What is the capital of Nepal?",
 *  "what is the capital of nepal?" and "What is the capital of Nepal ?"
 *  all collapse to the same key — duplicates are caught by TEXT, not id. */
export function normalizePromptText(input: string): string {
  return (input || "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "") // strip diacritics for latin text
    .replace(/[^\p{L}\p{N}]+/gu, " ") // punctuation/emoji/symbols → space
    .trim()
    .replace(/\s+/g, " ")
}

/** Validate + preview an import. No writes. */
export async function previewImport(
  competitionId: string,
  packInput: unknown
): Promise<ImportPreview> {
  const errors: string[] = []
  const p = packInput as Partial<QuestionPack>
  if (!p || typeof p !== "object") return emptyPreview("Not a JSON object.")
  if (p.schemaVersion !== PACK_SCHEMA_VERSION) {
    errors.push(`Unsupported schemaVersion ${String(p.schemaVersion)} (expected ${PACK_SCHEMA_VERSION}).`)
  }
  if (!Array.isArray(p.questions)) errors.push("Missing questions array.")
  if (!Array.isArray(p.categories)) errors.push("Missing categories array.")
  // R1: pack categories must satisfy the SAME logical-id rule as manual
  // creation (createCategory) — previously import bypassed the regex and
  // could store ids manual authoring would reject.
  for (const c of (p.categories ?? []) as { id?: string }[]) {
    if (typeof c?.id !== "string" || !/^[a-z0-9-]{2,30}$/.test(c.id)) {
      errors.push(`Category id '${String(c?.id)}' must be 2-30 chars: lowercase letters, digits, dashes.`)
    }
  }
  if (errors.length) return emptyPreview(errors.join(" "))

  const pk = p as QuestionPack
  const rows: ImportRowResult[] = []
  const missingAssets: string[] = []
  const counts = { new: 0, duplicate: 0, conflict: 0, invalid: 0 }

  // existing state
  const [existingQuestions, existingCategories, existingAssets] = await Promise.all([
    db.question.findMany({ where: { competitionId }, select: { logicalId: true, prompt: true, answer: true, type: true } }),
    db.category.findMany({ where: { competitionId }, select: { logicalId: true } }),
    db.mediaAsset.findMany({ where: { competitionId }, select: { id: true, sha256: true } }),
  ])
  const existingByLogical = new Map(existingQuestions.map((q) => [q.logicalId, q]))
  // normalized-text index of the EXISTING bank — catches "What is the capital
  // of Nepal?" vs "what is the capital of nepal ?" even under different ids
  const existingByNorm = new Map<string, typeof existingQuestions[number]>()
  for (const q of existingQuestions) {
    const key = normalizePromptText(q.prompt)
    if (key && !existingByNorm.has(key)) existingByNorm.set(key, q)
  }
  const existingCatIds = new Set(existingCategories.map((c) => c.logicalId))
  const packCatIds = new Set((pk.categories ?? []).map((c) => c.id))
  const existingAssetIds = new Set(existingAssets.map((a) => a.id))
  const existingAssetHashes = new Set(existingAssets.map((a) => a.sha256))

  const seenPackIds = new Set<string>()
  // normalized prompts seen WITHIN this pack — later copies are duplicates
  const seenPackNorm = new Map<string, string>()
  for (const q of pk.questions ?? []) {
    const base = {
      packQuestionId: String(q.id ?? "?"),
      module: String(q.module ?? "?"),
      promptEn: q.prompt?.en?.slice(0, 80) ?? q.prompt?.ne?.slice(0, 80) ?? "(no text)",
    }
    const invalid = (reason: string) => {
      rows.push({ ...base, status: "invalid", reason })
      counts.invalid++
    }
    if (!q.id) { invalid("question needs an id"); continue }
    if (seenPackIds.has(q.id)) { invalid(`duplicate pack id ${q.id}`); continue }
    seenPackIds.add(q.id)
    if (q.module !== "normal" && q.module !== "quick") {
      invalid("module must be 'normal' or 'quick'")
      continue
    }
    if (!["text", "image", "audio", "video", "mixed"].includes(q.format)) {
      invalid(`bad format ${q.format}`)
      continue
    }
    if (q.format === "text" && !q.prompt?.en && !q.prompt?.ne) {
      invalid("text question needs en or ne prompt")
      continue
    }
    if (q.module === "normal" && q.format === "text" && !q.answer?.text) {
      invalid("normal text question needs answer.text")
      continue
    }
    if (q.module === "quick") {
      const opts = q.options ?? []
      if (opts.length < 2) { invalid("quick question needs >= 2 options"); continue }
      const ids = new Set(opts.map((o) => o.id))
      if (ids.size !== opts.length) { invalid("option ids must be unique"); continue }
      if (!q.correctOptionId || !ids.has(q.correctOptionId)) { invalid("correctOptionId missing or unknown"); continue }
      if (opts.some((o) => !o.text?.en && !o.text?.ne)) { invalid("every option needs text"); continue }
    }
    if (q.categoryId && !packCatIds.has(q.categoryId) && !existingCatIds.has(q.categoryId)) {
      invalid(`unknown categoryId ${q.categoryId}`)
      continue
    }
    // media references
    for (const m of q.media ?? []) {
      if (!existingAssetIds.has(m.mediaId) && !existingAssetHashes.has(m.mediaId)) {
        missingAssets.push(m.mediaId)
      }
    }
    // classify vs existing: first by id, then by NORMALIZED TEXT — a
    // different-id copy of the same wording is still a duplicate
    const existing = existingByLogical.get(q.id)
    const normKey = normalizePromptText(q.prompt?.en ?? q.prompt?.ne ?? "")
    if (existing) {
      const sameText =
        existing.prompt === (q.prompt?.en ?? "") &&
        existing.answer === (q.answer?.text ?? "")
      rows.push({
        ...base,
        status: sameText ? "duplicate" : "conflict",
        existingLogicalId: existing.logicalId ?? undefined,
        reason: sameText ? undefined : "same id, different content",
      })
      if (sameText) counts.duplicate++
      else counts.conflict++
    } else if (normKey && seenPackNorm.has(normKey)) {
      // same wording appearing twice INSIDE this pack (normalized match)
      rows.push({
        ...base,
        status: "duplicate",
        reason: `same text as "${seenPackNorm.get(normKey)}" in this file`,
      })
      counts.duplicate++
    } else if (normKey && existingByNorm.has(normKey)) {
      // same wording already in the bank under a different id
      const twin = existingByNorm.get(normKey)
      rows.push({
        ...base,
        status: "duplicate",
        existingLogicalId: twin?.logicalId ?? undefined,
        reason: "same text already in the bank (different id)",
      })
      counts.duplicate++
    } else {
      rows.push({ ...base, status: "new" })
      counts.new++
      if (normKey) seenPackNorm.set(normKey, String(q.id ?? "?"))
    }
  }

  return {
    ok: errors.length === 0 && counts.invalid === 0,
    packId: pk.packId ?? "(untitled)",
    title: pk.title ?? "(untitled)",
    counts,
    rows,
    missingAssets: [...new Set(missingAssets)],
    errors,
  }
}

function emptyPreview(error: string): ImportPreview {
  return {
    ok: false,
    packId: "?",
    title: "?",
    counts: { new: 0, duplicate: 0, conflict: 0, invalid: 0 },
    rows: [],
    missingAssets: [],
    errors: [error],
  }
}

/** Commit a validated import. mode: skip existing | create-new-revision for conflicts. */
export async function commitImport(
  competitionId: string,
  actorUserId: string,
  pack: QuestionPack,
  mode: "skip_existing" | "new_revision"
): Promise<{ created: number; skipped: number; revised: number; mapping: Record<string, string> }> {
  const preview = await previewImport(competitionId, pack)
  if (preview.errors.length) {
    throw new DomainError("PACK_INVALID", preview.errors.join(" "), 400)
  }
  const rowByPackId = new Map(preview.rows.map((r) => [r.packQuestionId, r]))

  const [normalMod, quickMod] = await Promise.all([
    db.moduleRun.findUnique({ where: { competitionId_type: { competitionId, type: "NORMAL" } } }),
    db.moduleRun.findUnique({ where: { competitionId_type: { competitionId, type: "QUICK" } } }),
  ])
  if (!normalMod || !quickMod) {
    throw new DomainError("NO_MODULES", "Event modules missing; re-open the host dashboard.", 409)
  }

  // category mapping: create pack categories that do not exist yet.
  // R1: same logical-id rule as createCategory (defense-in-depth — preview
  // already rejects malformed ids, the commit re-checks before writing).
  const catMap = new Map<string, string>()
  for (const c of pack.categories ?? []) {
    if (!/^[a-z0-9-]{2,30}$/.test(c.id)) {
      throw new DomainError("PACK_INVALID", `Category id '${c.id}' must be 2-30 lowercase letters/digits/dashes.`, 400)
    }
    const existing = await db.category.findUnique({
      where: { competitionId_logicalId: { competitionId, logicalId: c.id } },
    })
    if (existing) {
      catMap.set(c.id, existing.id)
    } else {
      const created = await db.category.create({
        data: { competitionId, logicalId: c.id, name: c.name.en, nameNp: c.name.ne ?? null },
      })
      catMap.set(c.id, created.id)
    }
  }

  // asset mapping by id (media must have been uploaded into this event first)
  const assets = await db.mediaAsset.findMany({ where: { competitionId } })
  const assetById = new Map(assets.map((a) => [a.id, a]))
  const assetByHash = new Map(assets.map((a) => [a.sha256, a]))

  let created = 0
  let skipped = 0
  let revised = 0
  const mapping: Record<string, string> = {}

  for (const q of pack.questions ?? []) {
    const row = rowByPackId.get(String(q.id))
    if (!row || row.status === "invalid") continue
    if (row.status === "duplicate") { skipped++; mapping[q.id] = row.existingLogicalId ?? ""; continue }
    if (row.status === "conflict" && mode === "skip_existing") { skipped++; continue }

    const moduleId = q.module === "normal" ? normalMod.id : quickMod.id
    const mediaLinks = (q.media ?? [])
      .map((m) => {
        const asset = assetById.get(m.mediaId) ?? assetByHash.get(m.mediaId)
        return asset ? { mediaId: asset.id, caption: m.caption, ord: m.ord } : null
      })
      .filter((x): x is NonNullable<typeof x> => x !== null)

    let logicalId = q.id
    if (row.status === "conflict" && mode === "new_revision") {
      logicalId = `${q.id}-r${Date.now().toString(36)}`
    }
    // guarantee logicalId uniqueness: preview deduped within the pack, but a
    // prior import may already hold this id (e.g. re-imported export)
    while (await db.question.findFirst({ where: { competitionId, logicalId } })) {
      logicalId = `${logicalId}-i${Math.random().toString(36).slice(2, 6)}`
    }
    const count = await db.question.count({ where: { moduleId } })
    const created2 = await db.question.create({
      data: {
        competitionId,
        moduleId,
        type: q.module === "normal" ? "NORMAL" : "QUICK",
        logicalId,
        order: count + 1,
        prompt: q.prompt?.en ?? "",
        promptNp: q.prompt?.ne ?? null,
        answer: q.answer?.text ?? (q.module === "quick"
          ? q.options?.[q.correctOptionId ? q.options.findIndex((o) => o.id === q.correctOptionId) : -1]?.text?.en ?? ""
          : ""),
        answerNp: null,
        categoryId: q.categoryId ? catMap.get(q.categoryId) ?? null : null,
        explanation: q.answer?.notes ?? null,
        points: q.points ?? 10,
        options: q.module === "quick" && q.options ? JSON.stringify(q.options.map((o) => o.text?.en ?? o.text?.ne ?? "")) : null,
        correctIndex: q.module === "quick" && q.options
          ? q.options.findIndex((o) => o.id === q.correctOptionId)
          : null,
        format: q.format,
        status: "draft", // imports always land as drafts; publish is explicit
        meta: JSON.stringify({ alternatives: q.answer?.alternatives ?? [], importedFrom: pack.packId }),
      },
    })
    if (mediaLinks.length) {
      await db.questionMedia.createMany({
        data: mediaLinks.map((m, i) => ({
          questionId: created2.id,
          mediaId: m!.mediaId,
          ord: m!.ord ?? i,
          caption: m!.caption ?? null,
        })),
      })
    }
    mapping[q.id] = created2.id
    if (row.status === "conflict") revised++
    else created++
  }
  await db.competition.update({ where: { id: competitionId }, data: { version: { increment: 1 } } })
  return { created, skipped, revised, mapping }
}

function safeJson(s: string): unknown {
  try {
    return JSON.parse(s)
  } catch {
    return {}
  }
}
