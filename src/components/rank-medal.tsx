"use client"

import { Trophy, Medal, Award } from "lucide-react"

/**
 * RankMedal — the shared final-standings rank treatment (2026-12-02):
 * ranks 1–4 each wear their OWN animated medal — gold trophy (1st), silver
 * medal (2nd), bronze medal (3rd), green laurel award (4th) — and every
 * rank beyond 4 gets the plain numbered disc, static by design. The medal
 * pops in on mount and each rank breathes a halo in its own metal color;
 * both animations are compositor-only and the global prefers-reduced-motion
 * rule collapses them to an instant still frame.
 */
export function RankMedal({ rank, size = "md" }: { rank: number | null; size?: "sm" | "md" | "lg" }) {
  const box = size === "lg" ? "h-12 w-12 text-2xl" : size === "sm" ? "h-7 w-7" : "h-10 w-10 text-lg"
  const icon = size === "lg" ? 24 : size === "sm" ? 14 : 18
  if (rank !== null && rank >= 1 && rank <= 4) {
    const spec = {
      1: { cls: "qs-rank-1 bg-gold text-ink", Icon: Trophy, title: "1st — gold" },
      2: { cls: "qs-rank-2 bg-[#c8ccd4] text-ink", Icon: Medal, title: "2nd — silver" },
      3: { cls: "qs-rank-3 bg-[#cd9a6a] text-ink", Icon: Medal, title: "3rd — bronze" },
      4: { cls: "qs-rank-4 bg-soft-green text-leaf", Icon: Award, title: "4th" },
    }[rank]!
    return (
      <span
        className={`qs-rank inline-flex shrink-0 items-center justify-center rounded-full ${spec.cls} ${box}`}
        title={spec.title}
        role="img"
        aria-label={`${rank}${rank === 1 ? "st" : rank === 2 ? "nd" : rank === 3 ? "rd" : "th"} place`}
      >
        <spec.Icon size={icon} aria-hidden />
      </span>
    )
  }
  return (
    <span
      className={`qs-clock inline-flex shrink-0 items-center justify-center rounded-full bg-muted-sand text-xs font-bold text-secondary-slate ${
        size === "lg" ? "h-12 w-12 text-base" : size === "sm" ? "h-7 w-7" : "h-10 w-10 text-sm"
      }`}
    >
      {rank ?? "—"}
    </span>
  )
}
