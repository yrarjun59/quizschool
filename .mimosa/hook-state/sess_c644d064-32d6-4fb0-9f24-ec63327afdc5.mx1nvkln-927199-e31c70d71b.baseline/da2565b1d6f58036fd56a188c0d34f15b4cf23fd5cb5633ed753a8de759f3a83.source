"use client"

import { useEffect, useRef, useState } from "react"

// -----------------------------------------------------------------------
// CuriousBrainHero (Batch 12) — the public landing centerpiece. A child's
// side-profile silhouette (layered SVG, ink ~85%, looking up-right) while
// the brain region stages a 24s story on ONE canvas with ONE rAF loop,
// fully deterministic (seeded PRNG, no intervals, no images):
//   0–5s    questions are born — gold "?" drift up from the eyes
//   4–10s   ideas connect — the neural web lights up in sequence
//   9–16s   knowledge becomes the world — a dotted globe, Nepal pulsing
//   15–22s  curiosity reaches for the stars — nebula wash + twinkling stars
//   22–24s  gentle fade back to rest, then the loop restarts
// The caption below cross-fades with the active phase (bilingual).
// prefers-reduced-motion renders one static composite frame instead.
// The head is a recognizable child profile — generous round cranium,
// small nose/lips/chin (face ≈ 42% of head height), short neck flowing
// into a soft bust cut — and the brain sits in a visible "mind stage"
// (gold wash + faint gold outline) that frames every phase.
// Visual language reuses NepalGlobeLogo: gold rgba(214,186,120)/
// rgba(233,190,96) neurons, dark sphere + gold rim + dotted continents.
// -----------------------------------------------------------------------

const VW = 560
const VH = 400
const LOOP = 24

// the head, drawn upright and tilted up via the group transform below —
// the canvas mirrors the exact same transform so both layers stay aligned.
// Anatomy: clean circular cranium (big, like a child's) → rounded forehead
// → brow → small soft nose → gentle lips → defined small chin → throat →
// short neck → chest flare → bust sweep; back of skull → nape → trapezius.
const HEAD_PATH =
  "M238,38 C268,38 297,50 319,71 C340,93 352,122 352,152 " + // round cranium
  "C353,162 356,168 361,174 C364,180 362,188 354,196 " + // forehead, brow, bridge
  "C361,201 369,204 371,209 C373,214 363,217 352,219 " + // small soft nose
  "C348,223 349,227 356,231 C359,233 359,236 355,238 " + // gentle lips
  "C360,241 362,246 358,251 C356,254 355,257 356,260 " + // lower lip, indent
  "C361,262 362,268 356,273 C349,279 341,279 333,277 " + // defined small chin
  "C311,282 297,291 293,308 C290,326 296,342 308,356 " + // throat into short neck
  "C322,371 350,384 385,391 " + // chest / shoulder flare
  "C430,402 240,400 150,362 " + // bust sweep along the bottom edge
  "C138,356 131,350 132,340 " + // soft left shoulder tip
  "C136,318 146,300 160,284 C170,272 176,262 178,252 " + // trapezius, nape
  "C170,240 146,214 132,184 " + // occiput
  "C126,162 128,124 140,94 C150,72 190,38 238,38 Z" // back of skull to crown

// brain region — the "mind stage", nested in the cranium with padding
const BRAIN = { cx: 244, cy: 144, rx: 86, ry: 80 }
const GLOBE = { cx: 244, cy: 146, r: 62 }

// deterministic PRNG (same construction as NepalGlobeLogo)
function mulberry(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// phase-1 question marks: born at the brow/forehead (not the cheek, where
// they read as a stray scribble near the nose), drifting up into the stage
const QUESTIONS = [
  { from: [330, 168], to: [222, 122], size: 24, spawn: 0.15, sway: 1.0 },
  { from: [336, 148], to: [258, 96], size: 17, spawn: 0.75, sway: 0.7 },
  { from: [318, 158], to: [200, 156], size: 27, spawn: 1.35, sway: 1.2 },
  { from: [340, 138], to: [276, 132], size: 16, spawn: 1.95, sway: 0.5 },
  { from: [322, 150], to: [250, 176], size: 21, spawn: 2.5, sway: 0.9 },
] as const
const Q_LIFE = 3.1

// phase-2 neural web, ~22 nodes seeded inside the brain ellipse
// (kept within ~0.86 of the stage radii so the web has comfortable padding)
const NEURONS: [number, number][] = (() => {
  const r = mulberry(20261212)
  const pts: [number, number][] = []
  while (pts.length < 22) {
    const x = (r() * 2 - 1) * 0.88
    const y = (r() * 2 - 1) * 0.82
    if (x * x + y * y < 0.74) pts.push([BRAIN.cx + x * BRAIN.rx, BRAIN.cy + y * BRAIN.ry])
  }
  return pts
})()

const LINKS: [number, number][] = (() => {
  const out: [number, number][] = []
  for (let i = 0; i < NEURONS.length; i++) {
    out.push([i, (i + 1) % NEURONS.length])
    if (i % 2 === 0) out.push([i, (i + 7) % NEURONS.length])
    if (i % 3 === 0) out.push([i, (i + 13) % NEURONS.length])
  }
  return out
})()

// phase-3 globe: stylized continents (lat/lon ranges) at dot resolution —
// the same blob set as NepalGlobeLogo, seeded jitter for determinism
type Blob = { latMin: number; latMax: number; lonMin: number; lonMax: number }
const LAND: Blob[] = [
  { latMin: 12, latMax: 70, lonMin: -168, lonMax: -56 },
  { latMin: 60, latMax: 82, lonMin: -58, lonMax: -22 },
  { latMin: -55, latMax: 11, lonMin: -80, lonMax: -36 },
  { latMin: 36, latMax: 68, lonMin: -9, lonMax: 58 },
  { latMin: 4, latMax: 74, lonMin: 40, lonMax: 178 },
  { latMin: 7, latMax: 32, lonMin: 66, lonMax: 92 },
  { latMin: -36, latMax: 36, lonMin: -18, lonMax: 52 },
  { latMin: -40, latMax: -11, lonMin: 112, lonMax: 155 },
  { latMin: -10, latMax: 24, lonMin: 94, lonMax: 142 },
  { latMin: 28, latMax: 32, lonMin: 80, lonMax: 89 },
]

interface GlobeDot { lat: number; lon: number; dx: number; dy: number }
const GLOBE_DOTS: GlobeDot[] = (() => {
  const r = mulberry(8899)
  const out: GlobeDot[] = []
  for (let lat = -50; lat <= 74; lat += 6) {
    for (let lon = -180; lon < 180; lon += 6) {
      if (LAND.some((b) => lat >= b.latMin && lat <= b.latMax && lon >= b.lonMin && lon <= b.lonMax)) {
        if (r() < 0.2) continue // thin the grid a little so dots scatter, not row up
        const a = r() * Math.PI * 2
        out.push({ lat: lat + (r() - 0.5) * 4.4, lon: lon + (r() - 0.5) * 4.4, dx: Math.cos(a), dy: Math.sin(a) })
      }
    }
  }
  return out
})()

// phase-4 galaxy: twinkling stars + soft nebula wash (gold/sage/terracotta)
interface Star { x: number; y: number; r: number; ph: number; big: boolean }
const STARS: Star[] = (() => {
  const r = mulberry(60613)
  const out: Star[] = []
  while (out.length < 48) {
    const x = (r() * 2 - 1) * 0.88
    const y = (r() * 2 - 1) * 0.84
    if (x * x + y * y < 0.72) {
      out.push({
        x: BRAIN.cx + x * BRAIN.rx,
        y: BRAIN.cy + y * BRAIN.ry,
        r: 1.0 + r() * 1.8,
        ph: r() * Math.PI * 2,
        big: r() < 0.16,
      })
    }
  }
  return out
})()

const NEBULAE: { x: number; y: number; r: number; color: [number, number, number] }[] = [
  { x: 212, y: 120, r: 104, color: [233, 190, 96] }, // gold
  { x: 274, y: 170, r: 94, color: [168, 185, 140] }, // sage
  { x: 246, y: 106, r: 80, color: [217, 130, 124] }, // terracotta
]

// ---------------------------------------------------------------- helpers

function smooth01(x: number): number {
  const c = Math.min(1, Math.max(0, x))
  return c * c * (3 - 2 * c)
}

/** Smooth in/out window between [in0,in1] and [out0,out1]. */
function win(t: number, in0: number, in1: number, out0: number, out1: number): number {
  return smooth01((t - in0) / (in1 - in0)) * (1 - smooth01((t - out0) / (out1 - out0)))
}

/** Orthographic projection with the logo's slight tilt. */
function project(lat: number, lon: number, R: number, cx: number, cy: number, rot: number) {
  const la = (lat * Math.PI) / 180
  const lo = ((lon + rot) * Math.PI) / 180
  const x = Math.cos(la) * Math.sin(lo)
  let y = Math.sin(la)
  let z = Math.cos(la) * Math.cos(lo)
  const tilt = -0.22
  const y2 = y * Math.cos(tilt) - z * Math.sin(tilt)
  const z2 = y * Math.sin(tilt) + z * Math.cos(tilt)
  y = y2; z = z2
  return { x: cx + x * R, y: cy - y * R, z }
}

const ACT = (i: number) => 4.3 + i * 0.22 // neuron i lights up at this time

type P3 = ReturnType<typeof project>

// ---------------------------------------------------------------- component

export function CuriousBrainHero({ lang }: { lang: "en" | "ne" }) {
  const ref = useRef<HTMLCanvasElement | null>(null)

  useEffect(() => {
    const canvasMaybe = ref.current
    if (!canvasMaybe) return
    const canvas: HTMLCanvasElement = canvasMaybe
    const ctxMaybe = canvas.getContext("2d")
    if (!ctxMaybe) return
    const ctx: CanvasRenderingContext2D = ctxMaybe

    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const headPath = new Path2D(HEAD_PATH)
    const brainPath = (() => {
      const p = new Path2D()
      const n = 40
      for (let i = 0; i <= n; i++) {
        const a = (i / n) * Math.PI * 2
        // gently wavy two-lobe blob, echoing the logo's brain
        const k = 1 + 0.07 * Math.sin(a * 2 + 0.6) - 0.05 * Math.cos(a * 3 + 1.2)
        const x = BRAIN.cx + Math.cos(a) * BRAIN.rx * k
        const y = BRAIN.cy + Math.sin(a) * BRAIN.ry * k
        if (i === 0) p.moveTo(x, y)
        else p.lineTo(x, y)
      }
      p.closePath()
      return p
    })()

    function fit() {
      const rect = canvas.getBoundingClientRect()
      canvas.width = Math.max(1, Math.round(rect.width * dpr))
      canvas.height = Math.max(1, Math.round(rect.height * dpr))
    }

    function draw(t: number, still: boolean) {
      const w = canvas.width
      const h = canvas.height
      if (!w || !h) return
      const s = Math.min(w / VW, h / VH)
      const ox = (w - VW * s) / 2
      const oy = (h - VH * s) / 2
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.clearRect(0, 0, w, h)
      ctx.setTransform(s, 0, 0, s, ox, oy)

      ctx.save()
      // the same upward tilt as the SVG silhouette
      ctx.translate(270, 190)
      ctx.rotate((-12 * Math.PI) / 180)
      ctx.translate(-270, -190)
      ctx.clip(headPath)

      const qA = still ? 0 : win(t, 0.15, 0.9, 4.5, 5.3)
      const nA = still ? 0.8 : win(t, 4.2, 5.0, 9.0, 10.2)
      const gA = still ? 1 : win(t, 9.4, 10.8, 15.0, 16.4)
      const sA = still ? 0.75 : win(t, 15.0, 16.0, 22.0, 23.2)

      // ---- the mind stage: a deliberate container, visible even between
      // phases — warm wash + radial vignette + gold outline ----
      ctx.fillStyle = "rgba(214,186,120,0.16)"
      ctx.fill(brainPath)
      const stageGlow = ctx.createRadialGradient(
        BRAIN.cx, BRAIN.cy - BRAIN.ry * 0.35, BRAIN.rx * 0.12,
        BRAIN.cx, BRAIN.cy - BRAIN.ry * 0.05, BRAIN.rx * 1.05
      )
      stageGlow.addColorStop(0, "rgba(214,186,120,0.20)")
      stageGlow.addColorStop(1, "rgba(214,186,120,0)")
      ctx.fillStyle = stageGlow
      ctx.fill(brainPath)
      ctx.lineWidth = 1.6
      ctx.strokeStyle = "rgba(196,150,58,0.45)"
      ctx.stroke(brainPath)

      // ---- phase 4 backdrop: nebula wash (gold/sage/terracotta) ----
      if (sA > 0.01) {
        ctx.save()
        ctx.globalCompositeOperation = "lighter"
        NEBULAE.forEach((n, i) => {
          const cx = n.x + (still ? 0 : Math.sin(t * 0.14 + i * 2.1) * 9)
          const cy = n.y + (still ? 0 : Math.cos(t * 0.11 + i * 1.7) * 7)
          const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, n.r)
          g.addColorStop(0, `rgba(${n.color[0]},${n.color[1]},${n.color[2]},${(0.19 * sA).toFixed(3)})`)
          g.addColorStop(1, "rgba(0,0,0,0)")
          ctx.fillStyle = g
          ctx.fillRect(cx - n.r, cy - n.r, n.r * 2, n.r * 2)
        })
        ctx.restore()
      }

      // ---- phase 4: twinkling stars ----
      if (sA > 0.01) {
        for (const st of STARS) {
          const tw = still ? 0.6 : 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * 1.9 + st.ph))
          const x = st.x + (still ? 0 : Math.sin(t * 0.12 + st.ph) * 4)
          const y = st.y + (still ? 0 : Math.cos(t * 0.1 + st.ph * 1.3) * 3)
          const a = sA * tw
          ctx.beginPath()
          ctx.arc(x, y, st.r, 0, Math.PI * 2)
          ctx.fillStyle = `rgba(233,190,96,${(a * 0.95).toFixed(3)})`
          ctx.fill()
          if (st.big) {
            ctx.beginPath()
            ctx.arc(x, y, st.r * 3, 0, Math.PI * 2)
            ctx.fillStyle = `rgba(233,190,96,${(a * 0.14).toFixed(3)})`
            ctx.fill()
          }
        }
      }

      // ---- phase 1: questions are born ----
      if (qA > 0.01) {
        ctx.textAlign = "center"
        ctx.textBaseline = "middle"
        for (const q of QUESTIONS) {
          const p = (t - q.spawn) / Q_LIFE
          if (p < 0 || p > 1) continue
          const e = smooth01(p)
          const x = q.from[0] + (q.to[0] - q.from[0]) * e + Math.sin(t * 1.6 + q.sway * 5) * 4 * (1 - e)
          const y = q.from[1] + (q.to[1] - q.from[1]) * e
          const a = qA * smooth01(p / 0.18) * (1 - smooth01((p - 0.72) / 0.28))
          ctx.font = `italic 700 ${q.size}px Georgia, 'Times New Roman', serif`
          ctx.shadowColor = "rgba(233,190,96,0.8)"
          ctx.shadowBlur = 12
          ctx.fillStyle = `rgba(233,190,96,${a.toFixed(3)})`
          ctx.fillText("?", x, y)
          ctx.shadowBlur = 0
        }
      }

      // ---- phase 2: ideas connect ----
      if (nA > 0.01) {
        const shrink = still ? 0 : smooth01((t - 9) / 1.5) * 0.82 // contract into the globe
        const pos = (i: number): [number, number] => [
          NEURONS[i][0] + (GLOBE.cx - NEURONS[i][0]) * shrink,
          NEURONS[i][1] + (GLOBE.cy - NEURONS[i][1]) * shrink,
        ]
        const act = (i: number) => (still ? nA : nA * smooth01((t - ACT(i)) / 0.4))
        ctx.lineWidth = 1.1
        for (const [i, j] of LINKS) {
          const a = Math.min(act(i), act(j)) * 0.38
          if (a < 0.01) continue
          const p1 = pos(i)
          const p2 = pos(j)
          ctx.beginPath()
          ctx.moveTo(p1[0], p1[1])
          ctx.lineTo(p2[0], p2[1])
          ctx.strokeStyle = `rgba(214,186,120,${a.toFixed(3)})`
          ctx.stroke()
        }
        for (let i = 0; i < NEURONS.length; i++) {
          const a = act(i)
          if (a < 0.01) continue
          const pulse = still ? 0.55 : 0.5 + 0.5 * Math.sin(t * 2.2 + i * 1.1)
          const [x, y] = pos(i)
          ctx.beginPath()
          ctx.arc(x, y, 2.4 + pulse * 1.9, 0, Math.PI * 2)
          ctx.fillStyle = `rgba(233,190,96,${(a * (0.5 + 0.5 * pulse)).toFixed(3)})`
          ctx.fill()
        }
      }

      // ---- phase 3: knowledge becomes the world ----
      if (gA > 0.01) {
        const grow = still ? 1 : 0.55 + 0.45 * smooth01((t - 9.4) / 1.3)
        const R = GLOBE.r * grow
        const rot = still ? 40 : 40 + (t - 9) * 22
        const dissolve = still ? 0 : smooth01((t - 15) / 1.5)
        const g = ctx.createRadialGradient(
          GLOBE.cx - R * 0.4, GLOBE.cy - R * 0.45, R * 0.2,
          GLOBE.cx, GLOBE.cy, R
        )
        g.addColorStop(0, "#1e2a25")
        g.addColorStop(1, "#10160f")
        ctx.globalAlpha = gA
        ctx.beginPath()
        ctx.arc(GLOBE.cx, GLOBE.cy, R, 0, Math.PI * 2)
        ctx.fillStyle = g
        ctx.fill()
        // faint graticule (latitude rings + meridians) so the sphere reads as a globe
        ctx.lineWidth = 1.1
        ctx.strokeStyle = `rgba(214,186,120,${(0.4 * (1 - dissolve)).toFixed(3)})`
        const arc = (pts: P3[]) => {
          ctx.beginPath()
          let pen = false
          for (const p of pts) {
            if (p.z > 0.02) {
              if (pen) ctx.lineTo(p.x, p.y)
              else {
                ctx.moveTo(p.x, p.y)
                pen = true
              }
            } else {
              pen = false
            }
          }
          ctx.stroke()
        }
        for (const latR of [-40, 0, 40]) {
          const ring: P3[] = []
          for (let lon = -180; lon <= 180; lon += 6) ring.push(project(latR, lon, R, GLOBE.cx, GLOBE.cy, rot))
          arc(ring)
        }
        for (const L of [-60, -30, 0, 30, 60]) {
          const mer: P3[] = []
          for (let lat = -84; lat <= 84; lat += 6) mer.push(project(lat, L - rot, R, GLOBE.cx, GLOBE.cy, rot))
          arc(mer)
        }
        // crisp, confident gold rim
        ctx.lineWidth = 3
        ctx.strokeStyle = "rgba(196,150,58,0.95)"
        ctx.beginPath()
        ctx.arc(GLOBE.cx, GLOBE.cy, R, 0, Math.PI * 2)
        ctx.stroke()
        for (const d of GLOBE_DOTS) {
          const p = project(d.lat, d.lon, R, GLOBE.cx, GLOBE.cy, rot)
          if (p.z <= -0.05) continue
          // keep dots clear of the rim so continents read inside the sphere
          if (Math.hypot(p.x - GLOBE.cx, p.y - GLOBE.cy) > R - 3.2) continue
          const a = (p.z > 0 ? 0.55 + p.z * 0.5 : 0.18) * gA * (1 - dissolve * 0.85)
          ctx.beginPath()
          ctx.arc(p.x + d.dx * dissolve * GLOBE.r, p.y + d.dy * dissolve * GLOBE.r, Math.max(0.75, 1.8 * (0.85 + p.z * 0.35)), 0, Math.PI * 2)
          ctx.fillStyle = `rgba(214,186,120,${a.toFixed(3)})`
          ctx.fill()
        }
        // Nepal pinned in gold, pulsing
        const np = project(28.4, 84, R, GLOBE.cx, GLOBE.cy, rot)
        if (np.z > -0.1) {
          const pulse = still ? 0.5 : (Math.sin(t * 2.4) + 1) / 2
          ctx.beginPath()
          ctx.arc(np.x, np.y, 3.8, 0, Math.PI * 2)
          ctx.fillStyle = `rgba(233,190,96,${(gA * (0.35 + pulse * 0.5)).toFixed(3)})`
          ctx.fill()
          ctx.beginPath()
          ctx.arc(np.x, np.y, 6.5 + pulse * 4.5, 0, Math.PI * 2)
          ctx.strokeStyle = `rgba(233,190,96,${(gA * (0.5 - pulse * 0.35)).toFixed(3)})`
          ctx.lineWidth = 1.2
          ctx.stroke()
        }
        ctx.globalAlpha = 1
      }

      ctx.restore()
    }

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    let raf = 0

    if (reduced) {
      fit()
      draw(0, true) // one static frame
    } else {
      fit() // size the bitmap to the layout box BEFORE the loop — otherwise
      // the canvas stays at the default 300x150 and gets stretched (squashed
      // + blurry) into the 560x400 box
      const start = performance.now()
      const loop = (now: number) => {
        const t = ((now - start) / 1000) % LOOP
        draw(t, false)
        raf = requestAnimationFrame(loop)
      }
      raf = requestAnimationFrame(loop)
      window.addEventListener("resize", fit)
    }
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener("resize", fit)
    }
  }, [])

  return (
    <figure className="flex w-[min(70vw,360px)] flex-col items-center">
      <div className="relative w-full">
        <svg viewBox="0 0 560 400" className="block h-auto w-full" aria-hidden="true">
          <g transform="rotate(-12 270 190)">
            {/* curious child, side profile looking up-right — ink at ~85%,
                pure silhouette: the profile shape + glowing mind stage carry
                the design (hair/eye strokes read as artifacts at this size) */}
            <path d={HEAD_PATH} fill="rgba(20,36,51,0.85)" />
          </g>
        </svg>
        <canvas
          ref={ref}
          className="absolute inset-0 h-full w-full"
          role="img"
          aria-label={
            lang === "ne"
              ? "जिज्ञासु बालकको दिमागमा प्रश्न, विचार, संसार र ताराहरू बन्ने क्रम"
              : "Inside a curious child's mind: questions become ideas, a world, and stars"
          }
        />
      </div>
    </figure>
  )
}
