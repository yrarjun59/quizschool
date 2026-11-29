"use client"

import { useEffect, useRef } from "react"
import { useLang } from "@/lib/client/hooks"

// -----------------------------------------------------------------------
// NepalMapBrain (Batch 12) — the "Proudly built for Nepal" band for the
// public landing page. A hand-approximated 13-point silhouette of Nepal
// (tilted rectangle, pointy south-east tip, north-west shoulder) filled
// dark ink, carrying a small deterministic neural network: ~12 gold nodes
// pulsing slowly with connecting lines, plus a highlighted Kathmandu node.
// One canvas, one rAF loop, seeded PRNG; prefers-reduced-motion renders a
// static frame. Same visual language as the NepalGlobeLogo neural brain.
// -----------------------------------------------------------------------

const MW = 480
const MH = 260

// Nepal's outline, roughly to scale (lon 80→88.3 E, lat 30.5→26.3 N)
const MAP_PTS: [number, number][] = [
  [62, 20], // north-west tip
  [179, 31], // northern border
  [308, 36],
  [415, 48], // north-east approach
  [468, 76], // north-east corner
  [463, 160], // eastern border
  [468, 233], // pointy south-east tip
  [401, 238], // southern border
  [288, 199], // southern rise
  [190, 177],
  [98, 132], // western rise
  [20, 92], // far-west tip
  [42, 42], // north-west shoulder
]

// Kathmandu ≈ 85.3°E, 27.7°N
const KTM: [number, number] = [308, 168]

function mulberry(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function inPoly(x: number, y: number, pts: [number, number][]): boolean {
  let inside = false
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i]
    const [xj, yj] = pts[j]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

// ~12 neural nodes, seeded and shrunk safely inside the silhouette
const NODES: [number, number][] = (() => {
  const r = mulberry(4242)
  const cx = 240
  const cy = 128
  const out: [number, number][] = []
  let guard = 0
  while (out.length < 12 && guard++ < 800) {
    const x = 40 + r() * 400
    const y = 30 + r() * 200
    const sx = cx + (x - cx) * 0.68
    const sy = cy + (y - cy) * 0.68
    if (inPoly(sx, sy, MAP_PTS)) out.push([sx, sy])
  }
  return out
})()

const LINKS: [number, number][] = (() => {
  const out: [number, number][] = []
  for (let i = 0; i < NODES.length; i++) {
    out.push([i, (i + 3) % NODES.length])
    out.push([i, (i + 7) % NODES.length])
  }
  return out
})()

export function NepalMapBrain({ height = 110 }: { height?: number }) {
  const ref = useRef<HTMLCanvasElement | null>(null)
  const { lang } = useLang()

  useEffect(() => {
    const canvasMaybe = ref.current
    if (!canvasMaybe) return
    const canvas: HTMLCanvasElement = canvasMaybe
    const ctxMaybe = canvas.getContext("2d")
    if (!ctxMaybe) return
    const ctx: CanvasRenderingContext2D = ctxMaybe

    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const cssW = Math.round((height * MW) / MH)
    canvas.style.width = `${cssW}px`
    canvas.style.height = `${height}px`
    canvas.width = Math.max(1, Math.round(cssW * dpr))
    canvas.height = Math.max(1, Math.round(height * dpr))

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches

    function draw(t: number, still: boolean) {
      const s = canvas.width / MW
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      ctx.setTransform(s, 0, 0, s, 0, 0)

      // country silhouette, dark ink with a hairline gold edge
      ctx.beginPath()
      MAP_PTS.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)))
      ctx.closePath()
      ctx.fillStyle = "rgba(20,36,51,0.92)"
      ctx.fill()
      ctx.lineWidth = 1.4
      ctx.strokeStyle = "rgba(196,150,58,0.45)"
      ctx.stroke()

      // neural web — links first
      ctx.lineWidth = 1
      for (const [i, j] of LINKS) {
        ctx.beginPath()
        ctx.moveTo(NODES[i][0], NODES[i][1])
        ctx.lineTo(NODES[j][0], NODES[j][1])
        ctx.strokeStyle = "rgba(214,186,120,0.20)"
        ctx.stroke()
      }

      // pulsing gold nodes
      for (let i = 0; i < NODES.length; i++) {
        const pulse = still ? 0.55 : 0.5 + 0.5 * Math.sin(t * 1.3 + i * 0.9)
        ctx.beginPath()
        ctx.arc(NODES[i][0], NODES[i][1], 2 + pulse * 1.5, 0, Math.PI * 2)
        ctx.fillStyle = `rgba(233,190,96,${(0.45 + 0.5 * pulse).toFixed(3)})`
        ctx.fill()
      }

      // Kathmandu — a brighter node with a slow expanding ring
      const kp = still ? 0.5 : (Math.sin(t * 2) + 1) / 2
      ctx.beginPath()
      ctx.arc(KTM[0], KTM[1], 3.2, 0, Math.PI * 2)
      ctx.fillStyle = "rgba(233,190,96,0.9)"
      ctx.fill()
      ctx.beginPath()
      ctx.arc(KTM[0], KTM[1], 5.5 + kp * 3.5, 0, Math.PI * 2)
      ctx.strokeStyle = `rgba(233,190,96,${(0.5 - 0.32 * kp).toFixed(3)})`
      ctx.lineWidth = 1.2
      ctx.stroke()
    }

    if (reduced) {
      draw(0, true)
      return
    }

    let raf = 0
    const start = performance.now()
    const loop = (now: number) => {
      draw((now - start) / 1000, false)
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [height])

  return (
    <div className="flex flex-col items-center gap-3 sm:flex-row sm:gap-5">
      <canvas
        ref={ref}
        role="img"
        aria-label={
          lang === "ne"
            ? "नेपालको नक्सा भित्र चम्किरहेको तंत्रिका सञ्जाल"
            : "Map of Nepal carrying a glowing neural network"
        }
      />
      <p
        className={`max-w-xs text-center text-sm font-bold text-secondary-slate sm:text-left ${
          lang === "ne" ? "font-np leading-7" : "uppercase tracking-[0.14em]"
        }`}
      >
        {lang === "ne"
          ? "नेपालका अन्तर-विद्यालय क्विजका लागि बर्नाद्वारा निर्मित"
          : "Proudly built for Nepal's inter-school quizzes"}
      </p>
    </div>
  )
}
