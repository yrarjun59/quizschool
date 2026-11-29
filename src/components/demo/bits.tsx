"use client"

// ============================================================================
// Small shared building blocks for the three demo panes: countdown ring,
// progress bars, medal chips and the confetti-lite overlay. All purely
// presentational, deterministic (scrub-safe), zero side effects.
// ============================================================================

import { cn } from "@/lib/utils"
import { seeded } from "./data"

/** Clamp helper local to the bits (keeps pane code terse). */
const cl = (v: number) => Math.min(1, Math.max(0, v))

/* ------------------------------------------------------------------ ring */

/**
 * SVG countdown ring. `fraction` is the remaining time 0..1; turns
 * terracotta under 20% remaining, mirroring the real display's danger state.
 */
export function Ring({
  fraction,
  seconds,
  size = 64,
  stroke = 6,
  label,
}: {
  fraction: number
  seconds: number
  size?: number
  stroke?: number
  label?: string
}) {
  const f = cl(fraction)
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  const danger = f <= 0.2
  const color = danger ? "#d9827c" : "#f4b544"
  return (
    <div
      className="relative inline-flex shrink-0 items-center justify-center"
      role="timer"
      aria-label={label ?? "countdown"}
    >
      <svg width={size} height={size} className="-rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(255,252,244,0.12)" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - f)}
          style={{ transition: "stroke-dashoffset 120ms linear, stroke 300ms linear" }}
        />
      </svg>
      <span
        className={cn(
          "qs-clock absolute inset-0 flex items-center justify-center font-bold tabular-nums",
          danger ? "text-[#d9827c]" : "text-ivory"
        )}
        style={{ fontSize: size * 0.26 }}
      >
        {Math.ceil(Math.max(0, seconds))}
      </span>
    </div>
  )
}

/* ------------------------------------------------------------------ bars */

/** Horizontal progress bar (width-driven, compositor-cheap enough at 16fps). */
export function Bar({
  value,
  className,
  barClassName,
  height = 8,
}: {
  value: number
  className?: string
  barClassName?: string
  height?: number
}) {
  return (
    <div
      className={cn("w-full overflow-hidden rounded-full bg-ivory/10", className)}
      style={{ height }}
      role="progressbar"
      aria-valuenow={Math.round(cl(value) * 100)}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div
        className={cn("h-full rounded-full", barClassName ?? "bg-gold")}
        style={{ width: `${cl(value) * 100}%`, transition: "width 160ms linear" }}
      />
    </div>
  )
}

/* ------------------------------------------------------------------ medals */

const MEDAL_STYLES: Record<number, string> = {
  1: "bg-gold text-ink",
  2: "bg-[#e8dfc8] text-ink",
  3: "bg-[#d9827c] text-ivory",
}

/** Rank chip used by the podium (1 gold, 2 cream, 3 terracotta). */
export function Medal({ rank, size = 28 }: { rank: number; size?: number }) {
  return (
    <span
      className={cn(
        "qs-clock flex shrink-0 items-center justify-center rounded-full font-bold",
        MEDAL_STYLES[rank] ?? "bg-ivory/15 text-ivory"
      )}
      style={{ width: size, height: size, fontSize: size * 0.45 }}
      aria-label={`rank ${rank}`}
    >
      {rank}
    </span>
  )
}

/* ------------------------------------------------------------------ confetti */

const CONFETTI_COLORS = ["#f4b544", "#a8b98c", "#d9827c"]

/**
 * Confetti-lite: 16 deterministic flecks falling on a CSS transform loop.
 * Gold / sage / terracotta only, tasteful and cheap.
 */
export function Confetti({ count = 16, salt = 1 }: { count?: number; salt?: number }) {
  return (
    <div className="qs-demo-confetti pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
      {Array.from({ length: count }, (_, i) => {
        const x = seeded(i, salt)
        const dur = 2.4 + seeded(i, salt + 3) * 2.2
        const delay = -seeded(i, salt + 7) * dur
        const size = 4 + Math.round(seeded(i, salt + 11) * 4)
        const round = seeded(i, salt + 13) > 0.5
        return (
          <i
            key={i}
            style={{
              left: `${x * 100}%`,
              width: size,
              height: round ? size : size * 0.6,
              background: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
              borderRadius: round ? "50%" : "2px",
              animationDuration: `${dur}s`,
              animationDelay: `${delay}s`,
            }}
          />
        )
      })}
    </div>
  )
}

/* ------------------------------------------------------------------ misc */

/** Tiny label/value stat block used across the panes. */
export function Stat({
  label,
  value,
  tone = "plain",
}: {
  label: string
  value: string | number
  tone?: "plain" | "gold" | "leaf"
}) {
  return (
    <div
      className={cn(
        "rounded-[10px] border px-2 py-1.5 text-center",
        tone === "gold" && "border-gold/30 bg-gold/10",
        tone === "leaf" && "border-leaf/30 bg-leaf/10",
        tone === "plain" && "border-ivory/15 bg-ivory/5"
      )}
    >
      <p
        className={cn(
          "text-[8px] font-bold uppercase tracking-wide",
          tone === "gold" ? "text-gold" : tone === "leaf" ? "text-leaf" : "text-ivory/55"
        )}
      >
        {label}
      </p>
      <p className="qs-clock mt-0.5 text-lg font-bold leading-6">{value}</p>
    </div>
  )
}
