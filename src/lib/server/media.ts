import "server-only"
import { createHash, randomBytes } from "crypto"
import { mkdir, readFile, writeFile, stat } from "fs/promises"
import path from "path"
import { db } from "@/lib/db"
import { DomainError } from "@/lib/server/competition"

// -----------------------------------------------------------------------
// Media storage: files live in the application's own storage directory
// (MEDIA_STORAGE_DIR, default <project>/storage/media) — NOT public/, NOT
// the platform upload mount. Served only through the scoped, authenticated
// /api/media/[id] route with Range support. Storage keys are random; user
// filenames are sanitized and kept for host reference only.
// -----------------------------------------------------------------------

const STORAGE_ROOT =
  process.env.MEDIA_STORAGE_DIR || path.join(process.cwd(), "storage", "media")

export const MAX_UPLOAD_BYTES = 100 * 1024 * 1024 // 100 MB per file

// magic-byte signatures for allowed formats
const SIGNATURES: { kind: "image" | "audio" | "video"; mime: string; bytes: number[]; offset?: number }[] = [
  { kind: "image", mime: "image/png", bytes: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] },
  { kind: "image", mime: "image/jpeg", bytes: [0xff, 0xd8, 0xff] },
  { kind: "image", mime: "image/webp", bytes: [0x52, 0x49, 0x46, 0x46], offset: 0 }, // RIFF....WEBP checked below
  { kind: "audio", mime: "audio/wav", bytes: [0x52, 0x49, 0x46, 0x46] }, // RIFF....WAVE checked below
  { kind: "audio", mime: "audio/mpeg", bytes: [0x49, 0x44, 0x33] }, // ID3
  { kind: "audio", mime: "audio/mpeg", bytes: [0xff, 0xfb] },
  { kind: "audio", mime: "audio/mpeg", bytes: [0xff, 0xf3] },
  { kind: "audio", mime: "audio/mpeg", bytes: [0xff, 0xf2] },
  { kind: "audio", mime: "audio/mp4", bytes: [0x66, 0x74, 0x79, 0x70, 0x4d, 0x34, 0x41], offset: 4 }, // ....ftypM4A
  { kind: "video", mime: "video/mp4", bytes: [0x66, 0x74, 0x79, 0x70], offset: 4 }, // ....ftyp
  { kind: "video", mime: "video/webm", bytes: [0x1a, 0x45, 0xdf, 0xa3] },
]

const ALLOWED_MIMES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "audio/wav",
  "audio/x-wav", // historical alias browsers/clients use for RIFF WAVE
  "audio/mpeg",
  "audio/mp4",
  "video/mp4",
  "video/webm",
])

export function detectKind(buf: Buffer): { kind: "image" | "audio" | "video"; mime: string } | null {
  for (const sig of SIGNATURES) {
    const off = sig.offset ?? 0
    if (buf.length < off + sig.bytes.length) continue
    if (sig.bytes.every((b, i) => buf[off + i] === b)) {
      // disambiguate RIFF containers
      if (sig.bytes[0] === 0x52 && sig.bytes[1] === 0x49) {
        const tag = buf.slice(8, 12).toString("latin1")
        if (tag === "WAVE") return { kind: "audio", mime: "audio/wav" }
        if (tag === "WEBP") return { kind: "image", mime: "image/webp" }
        continue
      }
      // ftyp brands: M4A -> audio; anything else with ftyp at 4 -> video/mp4
      if (sig.mime === "audio/mp4") {
        const brand = buf.slice(8, 12).toString("latin1")
        if (brand.startsWith("M4A")) return { kind: "audio", mime: "audio/mp4" }
        continue
      }
      if (sig.mime === "video/mp4") return { kind: "video", mime: "video/mp4" }
      return { kind: sig.kind, mime: sig.mime }
    }
  }
  return null
}

/** Reject anything that smells like SVG/HTML (executable-ish content). */
export function looksDangerous(buf: Buffer, name: string): boolean {
  const head = buf.slice(0, 512).toString("latin1").toLowerCase()
  if (head.includes("<svg") || head.includes("<!doctype html") || head.includes("<html")) return true
  if (/\.(svg|html?|js|jsx|ts|tsx|sh|exe|dll|bat|cmd)$/i.test(name)) return true
  return false
}

export function sanitizeOriginalName(name: string): string {
  return name
    .replace(/[^a-zA-Z0-9._-]/g, "_")
    .replace(/\.{2,}/g, ".")
    .slice(0, 80)
}

export interface StoredMedia {
  id: string
  kind: "image" | "audio" | "video"
  mime: string
  sizeBytes: number
  sha256: string
  storageKey: string
}

export async function storeMedia(params: {
  competitionId: string
  uploaderId: string
  file: File
}): Promise<StoredMedia> {
  const { competitionId, uploaderId, file } = params
  // fail closed: the storage directory is keyed on competitionId — a stray
  // or forged path-ish id must never escape STORAGE_ROOT (path-traversal
  // hardening; real ids are bare cuids)
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(competitionId)) {
    throw new DomainError("VALIDATION", "Malformed competition id.", 400)
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new DomainError("MEDIA_TOO_LARGE", `File exceeds the ${MAX_UPLOAD_BYTES / 1024 / 1024} MB limit.`, 413)
  }
  const declared = file.type || "application/octet-stream"
  if (!ALLOWED_MIMES.has(declared)) {
    throw new DomainError(
      "MEDIA_TYPE_REJECTED",
      `Type ${declared} is not allowed. Use PNG/JPEG/WebP, MP3/WAV/M4A or MP4/WebM.`,
      415
    )
  }
  const buf = Buffer.from(await file.arrayBuffer())
  if (looksDangerous(buf, file.name)) {
    throw new DomainError("MEDIA_DANGEROUS", "This file type or content is not accepted.", 415)
  }
  const detected = detectKind(buf)
  if (!detected || !ALLOWED_MIMES.has(detected.mime)) {
    throw new DomainError(
      "MEDIA_CONTENT_MISMATCH",
      "The file content does not match an allowed media type.",
      415
    )
  }
  // kind from CONTENT, cross-checked against declaration
  if (declared.split("/")[0] !== detected.kind) {
    throw new DomainError(
      "MEDIA_CONTENT_MISMATCH",
      `Declared ${declared} but content looks like ${detected.mime}.`,
      415
    )
  }

  const sha256 = createHash("sha256").update(buf).digest("hex")
  const ext = extensionFor(detected.mime)
  const storageKey = `${randomBytes(12).toString("hex")}${ext}`
  const dir = path.join(STORAGE_ROOT, competitionId)
  await mkdir(dir, { recursive: true })
  await writeFile(path.join(dir, storageKey), buf)

  const row = await db.mediaAsset.create({
    data: {
      competitionId,
      uploaderId,
      kind: detected.kind,
      storageKey,
      originalName: sanitizeOriginalName(file.name || "upload"),
      mimeType: detected.mime,
      sizeBytes: buf.length,
      sha256,
    },
  })
  return {
    id: row.id,
    kind: detected.kind as StoredMedia["kind"],
    mime: detected.mime,
    sizeBytes: buf.length,
    sha256,
    storageKey,
  }
}

export function mediaPath(competitionId: string, storageKey: string): string {
  // storageKey is server-generated [a-f0-9]{24}(\.\w+)? — still, be strict:
  if (!/^[a-f0-9]{24}\.[a-z0-9]{2,5}$/.test(storageKey)) {
    throw new DomainError("BAD_STORAGE_KEY", "Invalid storage key.", 400)
  }
  // competitionId keys the storage directory — a stray or forged path-ish
  // id must never escape STORAGE_ROOT (path-traversal hardening; real ids
  // are bare cuids)
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(competitionId)) {
    throw new DomainError("BAD_STORAGE_KEY", "Invalid storage key.", 400)
  }
  return path.join(STORAGE_ROOT, competitionId, storageKey)
}

export async function readMediaRange(params: {
  competitionId: string
  storageKey: string
  start?: number
  end?: number
}): Promise<{ chunk: Buffer; total: number; start: number; end: number }> {
  const p = mediaPath(params.competitionId, params.storageKey)
  const info = await stat(p)
  const total = info.size
  let start = params.start ?? 0
  let end = params.end ?? total - 1
  if (start >= total) start = total - 1
  if (end >= total) end = total - 1
  const fh = await import("fs/promises").then((m) => m.open(p, "r"))
  try {
    const length = end - start + 1
    const chunk = Buffer.alloc(length)
    await fh.read(chunk, 0, length, start)
    return { chunk, total, start, end }
  } finally {
    await fh.close()
  }
}

function extensionFor(mime: string): string {
  switch (mime) {
    case "image/png": return ".png"
    case "image/jpeg": return ".jpg"
    case "image/webp": return ".webp"
    case "audio/wav": return ".wav"
    case "audio/mpeg": return ".mp3"
    case "audio/mp4": return ".m4a"
    case "video/mp4": return ".mp4"
    case "video/webm": return ".webm"
    default: return ".bin"
  }
}

// re-export readFile for small files (thumbnails/preview)
export { readFile as readMediaFile }
