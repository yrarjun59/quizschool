// -----------------------------------------------------------------------
// Mnemonic school badges (demo-faithful UX, 2026-12-01): the scoreboard,
// displays and desks show a short memorable code derived from the school
// NAME — Gyanodaya → GYAN, Everest English → EVER, Annapurna → ANNA —
// instead of the opaque roster code (S-001). The roster code stays the
// stable system identity (access codes, joins); the badge is presentation
// only, derived deterministically from the name with competition-wide
// collision resolution. No schema change: derived at read time.
// -----------------------------------------------------------------------

const GENERIC_WORDS = new Set([
  "secondary", "higher", "english", "boarding", "public", "model",
  "academy", "school", "college", "campus", "madhyamik", "vidyalaya",
  "ma", "vi", "montessori",
])

/** Leading letters of the school's distinctive first word, 3–4 chars. */
export function deriveSchoolBadge(name: string): string {
  const words = (name || "")
    .toUpperCase()
    .replace(/[^A-Z\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 0)
  const distinctive = words.filter((w) => !GENERIC_WORDS.has(w.toLowerCase()))
  const pool = distinctive.length > 0 ? distinctive : words
  if (pool.length === 0) return "SCH"
  const first = pool[0]
  let badge = first.slice(0, 4)
  // a 2-3 letter word (e.g. "S xor") stretches with the next word's leading letters
  if (badge.length < 3 && pool[1]) badge += pool[1].slice(0, 4 - badge.length)
  return badge.slice(0, 4).padEnd(3, "X")
}

/**
 * Unique badge per school within one competition. Deterministic: same
 * roster → same badges every render. Collisions (two "Everest …") fold
 * in the next distinctive word, then an index digit — never silently
 * identical.
 */
export function assignSchoolBadges<T extends { id: string; name: string }>(
  schools: T[]
): Map<string, string> {
  const used = new Map<string, string>()
  const out = new Map<string, string>()
  const base = schools.map((s) => deriveSchoolBadge(s.name))
  const counts = new Map<string, number>()
  for (const b of base) counts.set(b, (counts.get(b) ?? 0) + 1)
  const seen = new Map<string, number>()
  schools.forEach((s, i) => {
    let badge = base[i]
    if ((counts.get(badge) ?? 0) > 1) {
      // fold in the next distinctive word's letters to disambiguate
      const words = s.name.toUpperCase().replace(/[^A-Z\s]/g, " ").split(/\s+/).filter(Boolean)
      const distinctive = words.filter((w) => !GENERIC_WORDS.has(w.toLowerCase()))
      const alt = (distinctive[1] ?? words[1] ?? "").slice(0, 2)
      const folded = ((badge.slice(0, 2) + alt) + "XX").slice(0, 4)
      if (!used.has(folded)) badge = folded
      const n = (seen.get(badge) ?? 0) + 1
      seen.set(badge, n)
      if (used.has(badge) || (counts.get(badge) ?? 0) > 1) {
        let candidate = badge.slice(0, 3) + String(n)
        let k = n
        while (used.has(candidate)) candidate = badge.slice(0, 3) + String(++k)
        badge = candidate
      }
    }
    used.set(badge, badge)
    out.set(s.id, badge)
  })
  return out
}
