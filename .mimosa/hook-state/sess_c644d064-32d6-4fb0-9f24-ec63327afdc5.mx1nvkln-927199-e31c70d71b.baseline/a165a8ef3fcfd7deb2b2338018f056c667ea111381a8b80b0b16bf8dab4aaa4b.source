// -----------------------------------------------------------------------
// NepalFlag (Batch 12) — the constitutional double-pennant flag as clean
// SVG: two stacked crimson pennants (upper smaller than lower) inside the
// navy #003893 border, a white rayed crescent moon on the upper pennant
// and a white 12-ray sun on the lower. The navy border is the real-world
// flag detail and the one sanctioned blue in the UI.
// Gentle continuous wave via .qs-flag-wave (globals.css, ~5s loop around
// the hoist edge); collapses to a static flag under prefers-reduced-motion.
// -----------------------------------------------------------------------

const CRIMSON = "#DC143C"
const NAVY = "#003893"
const WHITE = "#FFFFFF"

/** Triangular rays fanned from a0° to a1° (screen degrees, 90° = down). */
function rays(
  cx: number,
  cy: number,
  count: number,
  a0: number,
  a1: number,
  base: number,
  tip: number,
  half: number
): string {
  let d = ""
  for (let i = 0; i < count; i++) {
    const a = ((a0 + ((a1 - a0) * i) / (count - 1)) * Math.PI) / 180
    const w = (half * Math.PI) / 180
    const x1 = cx + base * Math.cos(a - w)
    const y1 = cy + base * Math.sin(a - w)
    const x2 = cx + base * Math.cos(a + w)
    const y2 = cy + base * Math.sin(a + w)
    const xt = cx + tip * Math.cos(a)
    const yt = cy + tip * Math.sin(a)
    d += `M${x1.toFixed(1)},${y1.toFixed(1)}L${xt.toFixed(1)},${yt.toFixed(1)}L${x2.toFixed(1)},${y2.toFixed(1)}Z`
  }
  return d
}

// moon: 8 rays fanned across the crescent's lower arc
const MOON_RAYS = rays(72, 76, 8, 25, 155, 13.5, 24, 6.5)
// sun: 12 rays evenly around
const SUN_RAYS = rays(80, 212, 12, 0, 330, 15, 25.5, 5.5)

export function NepalFlag({ height = 72 }: { height?: number }) {
  const width = Math.round((height * 230) / 278)
  return (
    <svg
      width={width}
      height={height}
      viewBox="8 6 230 278"
      className="qs-flag-wave"
      role="img"
      aria-label="Flag of Nepal"
    >
      {/* navy border — the full double-pennant silhouette */}
      <path d="M12,10 L192,74 L12,136 L234,218 L12,280 Z" fill={NAVY} />
      {/* crimson pennants, inset by the border width (upper smaller than lower) */}
      <path d="M21,23 L165,74 L21,123.5 Z" fill={CRIMSON} />
      <path d="M21,149 L205,217 L21,268 Z" fill={CRIMSON} />
      {/* upper pennant: crescent moon with rays, horns up */}
      <path d={MOON_RAYS} fill={WHITE} />
      <path
        d="M59.7,65.75 A16,16 0 1 0 84.3,65.75 A13,13 0 1 1 59.7,65.75 Z"
        fill={WHITE}
      />
      {/* lower pennant: sun with 12 rays */}
      <path d={SUN_RAYS} fill={WHITE} />
      <circle cx="80" cy="212" r="14" fill={WHITE} />
    </svg>
  )
}
