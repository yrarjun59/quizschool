"use client"

import { useEffect, useRef } from "react"

// -----------------------------------------------------------------------
// NepalGlobeLogo (Batch 13 redesign) — the QuizSchool identity as one
// coherent animated system on a single canvas + clock:
//   • revolving Earth (dotted continents, orthographic projection) — the
//     ONLY thing that rolls, low-center of the badge
//   • the flag of Nepal fluttering IN a static position ON TOP of the
//     globe, small enough to fit inside the disc (no flag outside the logo)
//   • a BIGGER Nepal map silhouette across the frame, upper layer
//   • on top of the Nepal map: a neural brain whose neurons light up, with
//     a cluster of larger neurons traced as a question mark
// prefers-reduced-motion renders a single static frame. Lightweight:
// one canvas, no WebGL, ~60 dots + ~26 neurons.
// -----------------------------------------------------------------------

type Blob = { latMin: number; latMax: number; lonMin: number; lonMax: number }
// stylized continents (lat, lon ranges) — recognizable at dot resolution
const LAND: Blob[] = [
  { latMin: 12, latMax: 70, lonMin: -168, lonMax: -56 }, // N America
  { latMin: 60, latMax: 82, lonMin: -58, lonMax: -22 }, // Greenland
  { latMin: -55, latMax: 11, lonMin: -80, lonMax: -36 }, // S America
  { latMin: 36, latMax: 68, lonMin: -9, lonMax: 58 }, // Europe→W Russia
  { latMin: 4, latMax: 74, lonMin: 40, lonMax: 178 }, // Asia
  { latMin: 7, latMax: 32, lonMin: 66, lonMax: 92 }, // India
  { latMin: -36, latMax: 36, lonMin: -18, lonMax: 52 }, // Africa
  { latMin: -40, latMax: -11, lonMin: 112, lonMax: 155 }, // Australia
  { latMin: -10, latMax: 24, lonMin: 94, lonMax: 142 }, // SE Asia
]

// deterministic PRNG so neurons are stable across renders
function mulberry(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

interface Dot { lat: number; lon: number }
const DOTS: Dot[] = (() => {
  const out: Dot[] = []
  for (let lat = -50; lat <= 74; lat += 7) {
    for (let lon = -180; lon < 180; lon += 7) {
      if (LAND.some((b) => lat >= b.latMin && lat <= b.latMax && lon >= b.lonMin && lon <= b.lonMax)) {
        out.push({ lat: lat + (Math.random() - 0.5) * 0.9, lon: lon + (Math.random() - 0.5) * 0.9 })
      }
    }
  }
  return out
})()

// ---------------------------------------------------------------- Nepal map
// Nepal silhouette in unit space (x right, y down, north = small y) traced
// from the real border: the NW chop, the western bulge, the jagged Terai
// jogs on the south, the Sikkim notch on the east, the level northern
// border. Elongated ~2.3:1, drawn BIG and kept as a static upper layer.
const NEPAL_OUTLINE: [number, number][] = [
  [0.320, 0.020], // NW cut upper end (Hilsa side)
  [0.020, 0.280], // the diagonal chop down to the west tip
  [0.030, 0.550], // western bulge
  [0.050, 0.750],
  [0.120, 0.920], // southwest jog (Lumbini side)
  [0.220, 0.850],
  [0.280, 0.975], // deep Terai notch
  [0.420, 0.880],
  [0.500, 0.975], // jog (Janakpur side)
  [0.620, 0.900],
  [0.720, 0.975], // jog (Kusaha side)
  [0.820, 0.880], // southeast
  [0.880, 0.720],
  [0.970, 0.480], // Sikkim notch pushes in
  [0.920, 0.300],
  [0.860, 0.180],
  [0.720, 0.220], // northern border (China), level with slight variation
  [0.600, 0.120],
  [0.480, 0.160],
  [0.320, 0.020],
]

// ---------------------------------------------------------------- brain
// brain outline: two-lobe blob in unit space, sampled clockwise — sits as
// the upper layer ON the Nepal map
const BRAIN_PATH: [number, number][] = (() => {
  const pts: [number, number][] = []
  const n = 44
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2
    const r =
      1 +
      0.16 * Math.sin(a * 2 + 0.6) -
      0.13 * Math.exp(-((a - 1.65) ** 2) / 0.12) +
      0.08 * Math.exp(-((a - 4.6) ** 2) / 0.3) -
      0.18 * Math.exp(-((a - 4.712) ** 2) / 0.08) // stem dent bottom
    pts.push([Math.cos(a) * r * 1.18, Math.sin(a) * r])
  }
  return pts
})()

// scattered neurons inside the brain (deterministic)
const NEURONS = (() => {
  const rnd = mulberry(20261127)
  const pts: [number, number][] = []
  while (pts.length < 12) {
    const x = (rnd() * 2 - 1) * 0.85
    const y = (rnd() * 2 - 1) * 0.72
    if (x * x / (1.1 * 1.1) + y * y < 0.88) pts.push([x, y])
  }
  return pts
})()

// the QUESTION MARK traced by neurons — defined in MAP space (fractions
// of the map box) so it sits BIG over the gold side of the Nepal map.
// The hook sweeps clockwise over the top: 10 o'clock → 12 → 3 → ~4:30
// (canvas angles, y down: 200° → 410°), then the stem drops, then a dot.
const QUESTION_MAP: [number, number][] = (() => {
  const cx = 0.63, cy = 0.40, r = 0.125 // hook centre + radius (map units)
  const pts: [number, number][] = []
  for (let i = 0; i <= 8; i++) {
    const aDeg = 200 + (i / 8) * 210 // 200° → 410° (clockwise over the top)
    const a = (aDeg * Math.PI) / 180
    pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r])
  }
  pts.push([cx + 0.010, cy + r + 0.085]) // stem
  pts.push([cx + 0.010, cy + r + 0.140])
  return pts
})()
const QUESTION_MAP_DOT: [number, number] = [0.635 + 0.010, 0.40 + 0.125 + 0.215]

export function NepalGlobeLogo({ size = 44, className = "" }: { size?: number; className?: string }) {
  const ref = useRef<HTMLCanvasElement | null>(null)

  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    const ctxMaybe = canvas.getContext("2d")
    if (!ctxMaybe) return
    const ctx: CanvasRenderingContext2D = ctxMaybe

    const dpr = Math.min(window.devicePixelRatio || 1, 3)
    canvas.width = size * dpr
    canvas.height = size * dpr
    ctx.scale(dpr, dpr)

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    let raf = 0
    const start = performance.now()

    function project(lat: number, lon: number, R: number, cx: number, cy: number, rot: number) {
      const la = (lat * Math.PI) / 180
      const lo = ((lon + rot) * Math.PI) / 180
      const x = Math.cos(la) * Math.sin(lo)
      const y = Math.sin(la)
      const z = Math.cos(la) * Math.cos(lo)
      // FRONT-FACING (Batch 15): no axial tilt — the globe looks straight at
      // the viewer, so the whole composition reads as a symmetric badge
      return { x: cx + x * R, y: cy - y * R, z }
    }

    function draw(t: number) {
      const S = size
      // globe sits low so the bigger Nepal map + flag own the top
      const cx = S / 2
      const cy = S * 0.62
      const R = S * 0.30
      ctx.clearRect(0, 0, S, S)

      // circular clip: the badge renders as one clean disc
      ctx.save()
      ctx.beginPath()
      ctx.arc(S / 2, S / 2, S / 2 - Math.max(0.5, S * 0.006), 0, Math.PI * 2)
      ctx.clip()

      // ---- quiet dark backdrop (no ridges — they read as noise) ----
      const bg = ctx.createLinearGradient(0, 0, 0, S)
      bg.addColorStop(0, "#1c2722")
      bg.addColorStop(1, "#141b15")
      ctx.fillStyle = bg
      ctx.fillRect(0, 0, S, S)

      // ---- globe sphere (the only ROLLING element) ----
      const grad = ctx.createRadialGradient(cx - R * 0.4, cy - R * 0.45, R * 0.2, cx, cy, R)
      grad.addColorStop(0, "#2e4638")
      grad.addColorStop(1, "#16211a")
      ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2)
      ctx.fillStyle = grad; ctx.fill()
      // gold rim
      ctx.lineWidth = Math.max(1, S * 0.02)
      ctx.strokeStyle = "rgba(196,150,58,0.85)"
      ctx.stroke()

      const rot = reduced ? 40 : t * 14 // deg/sec — slow stately spin

      // ---- dotted continents (fewer, more distinct) ----
      const dotR = Math.max(0.8, S * 0.016)
      for (const d of DOTS) {
        const p = project(d.lat, d.lon, R, cx, cy, rot)
        if (p.z <= -0.05) continue
        const a = p.z > 0 ? 0.5 + p.z * 0.45 : 0.14
        ctx.beginPath()
        ctx.arc(p.x, p.y, dotR * (0.8 + p.z * 0.35), 0, Math.PI * 2)
        ctx.fillStyle = `rgba(214,186,120,${a.toFixed(3)})`
        ctx.fill()
      }

      // ---- BIGGER Nepal map silhouette (static upper layer on the frame) ----
      // spans most of the badge width above the globe's equator; it does
      // NOT rotate — the globe rolls beneath it. Navy silhouette slightly
      // larger = the flag-style border; crimson→gold fill inside.
      const mapW = S * 0.64
      const mapH = S * 0.275 // Nepal's true ~2.3:1 aspect
      const mapX = (S - mapW) / 2
      const mapY = S * 0.20
      ctx.save()
      const outline = (scale: number) => {
        ctx.beginPath()
        NEPAL_OUTLINE.forEach(([x, y], i) => {
          const px = mapX + (x - 0.5) * mapW * scale + mapW / 2
          const py = mapY + (y - 0.5) * mapH * scale + mapH / 2
          if (i === 0) ctx.moveTo(px, py)
          else ctx.lineTo(px, py)
        })
        ctx.closePath()
      }
      // soft glow behind the map
      ctx.shadowColor = "rgba(233,190,96,0.55)"
      ctx.shadowBlur = S * 0.05
      outline(1.13)
      ctx.fillStyle = "rgba(0,56,147,0.95)" // navy border, like the flag
      ctx.fill()
      ctx.shadowBlur = 0
      outline(1.0)
      const mapGrad = ctx.createLinearGradient(mapX, mapY, mapX + mapW, mapY + mapH)
      mapGrad.addColorStop(0, "rgba(200,16,46,0.95)") // crimson hoist side
      mapGrad.addColorStop(1, "rgba(226,184,92,0.95)") // bright gold fly side
      ctx.fillStyle = mapGrad
      ctx.fill()
      ctx.restore()

      // ---- neural brain ON TOP of the Nepal map (left/crimson side) ----
      const bs = S * 0.105
      const bx = mapX + mapW * 0.235
      const by = mapY + mapH * 0.46
      ctx.save()
      ctx.translate(bx, by)
      ctx.beginPath()
      BRAIN_PATH.forEach(([x, y], i) => {
        const px = x * bs, py = y * bs
        if (i === 0) ctx.moveTo(px, py)
        else ctx.lineTo(px, py)
      })
      ctx.closePath()
      ctx.fillStyle = "rgba(10,14,11,0.55)"
      ctx.fill()
      ctx.strokeStyle = "rgba(240,208,120,0.8)"
      ctx.lineWidth = Math.max(1, S * 0.008)
      ctx.stroke()
      // midline
      ctx.beginPath(); ctx.moveTo(0, -bs * 0.85); ctx.lineTo(0, bs * 0.8)
      ctx.strokeStyle = "rgba(214,186,120,0.3)"; ctx.stroke()

      // scattered neurons: links + nodes — the SAME travelling light that
      // walks the question mark on the other side (Batch 15: both sides of
      // the map share one animation rhythm, identical style and speed)
      for (let i = 0; i < NEURONS.length; i++) {
        const [x, y] = NEURONS[i] as [number, number]
        const [nx, ny] = NEURONS[(i + 3) % NEURONS.length] as [number, number]
        ctx.beginPath(); ctx.moveTo(x * bs, y * bs); ctx.lineTo(nx * bs, ny * bs)
        ctx.strokeStyle = "rgba(214,186,120,0.22)"; ctx.stroke()
        const lit = reduced
          ? 0.7
          : 0.25 + 0.75 * Math.max(0, Math.cos((t * 1.4 - i / NEURONS.length) * Math.PI * 2))
        // glow halo on the currently-lit neuron
        if (lit > 0.8) {
          ctx.beginPath(); ctx.arc(x * bs, y * bs, S * 0.030, 0, Math.PI * 2)
          ctx.fillStyle = "rgba(240,208,120,0.30)"
          ctx.fill()
        }
        // dark contrast halo + bright gold dot — same rendering as the "?"
        ctx.beginPath(); ctx.arc(x * bs, y * bs, S * 0.0095 + lit * S * 0.0075 + S * 0.006, 0, Math.PI * 2)
        ctx.fillStyle = "rgba(10,14,11,0.55)"
        ctx.fill()
        ctx.beginPath(); ctx.arc(x * bs, y * bs, S * 0.0095 + lit * S * 0.0075, 0, Math.PI * 2)
        ctx.fillStyle = `rgba(250,230,150,${(0.55 + lit * 0.45).toFixed(3)})`
        ctx.fill()
      }
      ctx.restore() // end brain translate

      // ---- question-mark neurons: the STAR of the map — BIG glowing dots
      // tracing an unmistakable "?" over the gold side, each with a dark
      // halo for contrast, and a travelling light walking the shape ----
      const qPts = [...QUESTION_MAP, QUESTION_MAP_DOT]
      qPts.forEach(([fx, fy], i) => {
        const isDot = i === qPts.length - 1
        const x = mapX + fx * mapW
        const y = mapY + fy * mapH
        const lit = reduced
          ? 0.7
          : 0.25 + 0.75 * Math.max(0, Math.cos((t * 1.4 - i / qPts.length) * Math.PI * 2))
        // glow halo on the currently-lit neuron
        if (lit > 0.8) {
          ctx.beginPath(); ctx.arc(x, y, S * (isDot ? 0.036 : 0.028), 0, Math.PI * 2)
          ctx.fillStyle = "rgba(240,208,120,0.30)"
          ctx.fill()
        }
        // dark contrast halo + bright gold dot
        const base = isDot ? S * 0.019 : S * 0.013
        ctx.beginPath(); ctx.arc(x, y, base + lit * S * 0.008 + S * 0.007, 0, Math.PI * 2)
        ctx.fillStyle = "rgba(10,14,11,0.55)"
        ctx.fill()
        ctx.beginPath(); ctx.arc(x, y, base + lit * S * 0.008, 0, Math.PI * 2)
        ctx.fillStyle = `rgba(250,230,150,${(0.55 + lit * 0.45).toFixed(3)})`
        ctx.fill()
      })
      ctx.restore()

      // ---- Nepal flag fluttering ON TOP of the globe, INSIDE the disc ----
      // static position (only the globe rolls); small so it fits within the
      // circle. Proper double-pennant geometry (two stacked right-pointing
      // triangles with a notch, navy border + crimson fill, crescent moon
      // and rayed sun), fluttered with a gentle skew around the hoist.
      const mastBaseX = cx + S * 0.005
      const mastBaseY = mapY + mapH * 0.28
      const mastTopY = S * 0.075
      // mast + finial
      ctx.beginPath(); ctx.moveTo(mastBaseX, mastBaseY); ctx.lineTo(mastBaseX, mastTopY)
      ctx.strokeStyle = "#d8c288"; ctx.lineWidth = Math.max(1, S * 0.011); ctx.stroke()
      ctx.beginPath(); ctx.arc(mastBaseX, mastTopY - S * 0.007, S * 0.007, 0, Math.PI * 2)
      ctx.fillStyle = "#e9c460"; ctx.fill()

      const fw = S * 0.175 // fly width
      const fh = S * 0.145 // total pennant height (constitutional ~1.2:1)
      const h1 = fh * 0.42 // upper pennant height at the hoist
      const notch = fh * 0.07 // gap between the pennants at the hoist
      const skew = reduced ? 0 : Math.sin(t * 4.6) * 0.085 // flutter skew
      const drawPennant = (scale: number, fill: string) => {
        ctx.save()
        ctx.translate(mastBaseX, mastTopY)
        ctx.transform(1, skew, 0, 1, 0, 0) // skew around the hoist
        const W = fw * scale
        const H = fh * scale
        const H1 = h1 * scale
        const N = notch * scale
        // upper pennant: hoist (0,0)→(0,H1), tip at (W, H1*0.60)
        ctx.beginPath()
        ctx.moveTo(0, 0)
        ctx.lineTo(0, H1)
        ctx.lineTo(W, H1 * 0.60)
        ctx.closePath()
        ctx.fillStyle = fill
        ctx.fill()
        // lower pennant: hoist (0,H1+N)→(0,H), tip at (W*0.96, (H1+N+H)/2)
        ctx.beginPath()
        ctx.moveTo(0, H1 + N)
        ctx.lineTo(0, H)
        ctx.lineTo(W * 0.96, (H1 + N + H) / 2)
        ctx.closePath()
        ctx.fillStyle = fill
        ctx.fill()
        ctx.restore()
      }
      drawPennant(1.18, "rgba(0,56,147,0.95)") // navy border pass
      drawPennant(1.0, "#c8102e") // crimson pass
      // white emblems (unscaled positions on the crimson pass)
      ctx.save()
      ctx.translate(mastBaseX, mastTopY)
      ctx.transform(1, skew, 0, 1, 0, 0)
      // crescent moon on the upper pennant
      const mx = fw * 0.26, my = h1 * 0.52, mr = S * 0.011
      ctx.beginPath()
      ctx.arc(mx, my, mr, 0.35 * Math.PI, 1.65 * Math.PI)
      ctx.strokeStyle = "#f4f1e6"
      ctx.lineWidth = Math.max(1, S * 0.006)
      ctx.stroke()
      // rayed sun on the lower pennant
      const sx = fw * 0.26, sy = h1 + notch + (fh - h1 - notch) * 0.5, sr = S * 0.010
      ctx.beginPath(); ctx.arc(sx, sy, sr * 0.55, 0, Math.PI * 2)
      ctx.fillStyle = "#f4f1e6"; ctx.fill()
      for (let r = 0; r < 8; r++) {
        const a = (r / 8) * Math.PI * 2
        ctx.beginPath()
        ctx.moveTo(sx + Math.cos(a) * sr * 0.6, sy + Math.sin(a) * sr * 0.6)
        ctx.lineTo(sx + Math.cos(a) * sr, sy + Math.sin(a) * sr)
        ctx.strokeStyle = "#f4f1e6"
        ctx.lineWidth = Math.max(0.6, S * 0.004)
        ctx.stroke()
      }
      ctx.restore()

      ctx.restore() // end circular clip

      if (!reduced) raf = requestAnimationFrame(loop)
    }

    function loop(now: number) {
      draw((now - start) / 1000)
    }

    draw(0)
    return () => cancelAnimationFrame(raf)
  }, [size])

  return (
    <canvas
      ref={ref}
      style={{ width: size, height: size }}
      className={className}
      role="img"
      aria-label="QuizSchool — front-facing rolling Earth with a bigger gold Nepal map, a neural brain and question-mark neurons sharing one travelling light on both sides, and the flag of Nepal fluttering on top of the globe"
    />
  )
}

// -----------------------------------------------------------------------
// HimalayaBand: full-width layered mountain silhouette for public pages —
// part of the same identity system as the logo, static and unobtrusive.
// -----------------------------------------------------------------------
export function HimalayaBand({ className = "" }: { className?: string }) {
  const ridge1 =
    "M0,96 L90,44 L170,88 L260,18 L340,80 L430,40 L520,90 L610,30 L700,84 L790,52 L880,92 L970,36 L1060,86 L1150,60 L1240,96 L1240,160 L0,160 Z"
  const ridge2 =
    "M0,120 L110,84 L230,116 L350,74 L470,118 L590,88 L710,120 L830,80 L950,116 L1070,92 L1240,124 L1240,160 L0,160 Z"
  return (
    <svg
      viewBox="0 0 1240 160"
      preserveAspectRatio="none"
      className={className}
      aria-hidden="true"
    >
      <path d={ridge1} fill="rgba(23,32,28,0.10)" />
      <path d={ridge2} fill="rgba(23,32,28,0.18)" />
      <line x1="0" y1="159.5" x2="1240" y2="159.5" stroke="rgba(196,150,58,0.35)" strokeWidth="1" />
    </svg>
  )
}
