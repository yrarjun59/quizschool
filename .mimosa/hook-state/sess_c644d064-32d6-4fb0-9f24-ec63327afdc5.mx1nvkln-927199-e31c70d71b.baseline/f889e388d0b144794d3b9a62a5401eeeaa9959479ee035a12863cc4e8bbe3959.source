"use client"

import { useSyncExternalStore } from "react"
import { Laptop, Monitor, Plus } from "lucide-react"

// -----------------------------------------------------------------------
// DevicePulse (Batch 08): lightweight live visualization of connected
// participant devices, placed beneath the host quiz controls. Shows a
// representative slice (up to 7 nodes + overflow chip) — glanceable
// signal flow, not a management surface (details stay in the sidebar
// sections / Setup tab).
// -----------------------------------------------------------------------

export interface PulseDevice {
  id: string
  code: string
  name: string
  /** connected = paired device · waiting = pairing requested · empty = no device yet */
  status: "connected" | "waiting" | "empty"
}

const STATUS_COLOR: Record<PulseDevice["status"], string> = {
  connected: "#3e7d5a", // leaf
  waiting: "#b98a2f", // gold
  empty: "#9aa39b", // dim
}

// prefers-reduced-motion via useSyncExternalStore (no setState-in-effect)
function subscribeReducedMotion(onChange: () => void) {
  const mq = window.matchMedia("(prefers-reduced-motion: reduce)")
  mq.addEventListener?.("change", onChange)
  return () => mq.removeEventListener?.("change", onChange)
}
function readReducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches
}

export function DevicePulse({ devices, activeIds = [] }: {
  devices: PulseDevice[]
  activeIds?: string[]
}) {
  const reduced = useSyncExternalStore(subscribeReducedMotion, readReducedMotion, () => false)

  const shown = devices.slice(0, 7)
  const overflow = devices.length - shown.length
  const W = 760
  const H = 120
  const hub = { x: 64, y: H / 2 }

  return (
    <div className="rounded-[16px] border border-border bg-card p-4" data-testid="device-pulse">
      <p className="mb-1 text-[11px] font-bold uppercase tracking-wide text-secondary-slate">
        Live devices · {devices.filter((d) => d.status === "connected").length}/{devices.length} connected
        {activeIds.length > 0 && (
          <span className="ml-2 text-[#8a6a1f]">· answering now: {activeIds.length}</span>
        )}
      </p>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="h-[110px] w-full"
        role="img"
        aria-label={`Live device status: ${devices.filter((d) => d.status === "connected").length} of ${devices.length} school devices connected`}
      >
        <style>{`
          .qs-sig { stroke-dasharray: 5 7; }
          ${reduced ? "" : `.qs-sig.on { animation: qs-signal-flow 1.1s linear infinite; }
          @keyframes qs-signal-flow { to { stroke-dashoffset: -24; } }
          .qs-node-active-ring { animation: qs-ring-pulse 1.6s ease-out infinite; transform-origin: center; transform-box: fill-box; }
          @keyframes qs-ring-pulse { 0% { opacity: .85; transform: scale(1); } 70% { opacity: 0; transform: scale(1.9); } 100% { opacity: 0; transform: scale(1.9); } }`}
        `}</style>

        {/* host hub */}
        <circle cx={hub.x} cy={hub.y} r={26} className="fill-soft-green stroke-leaf" strokeWidth={2} />
        <text x={hub.x} y={hub.y + 4} textAnchor="middle" fontSize={11} fontWeight={700} fill="#3e7d5a">HOST</text>

        {shown.map((d, i) => {
          const colW = (W - 140) / shown.length
          const x = 140 + colW * i + colW / 2
          const y = 30 + (i % 2 === 0 ? 0 : 58)
          const active = activeIds.includes(d.id)
          const c = active ? "#b3801f" : STATUS_COLOR[d.status]
          const lineState = d.status === "empty" ? "off" : "on"
          return (
            <g key={d.id}>
              {/* signal line hub -> device */}
              <line
                x1={hub.x + 26} y1={hub.y} x2={x - 24} y2={y}
                stroke={d.status === "empty" ? "#c9cec9" : c}
                strokeWidth={active ? 2.4 : 1.6}
                className={`qs-sig ${lineState}`}
                opacity={d.status === "empty" ? 0.5 : 0.9}
              />
              {/* device node */}
              {active && <circle cx={x} cy={y} r={20} fill="none" stroke="#b3801f" strokeWidth={2} className="qs-node-active-ring" />}
              <circle
                cx={x} cy={y} r={18}
                fill={active ? "#f6ecd2" : d.status === "empty" ? "#f1f2ef" : "#e8f0e9"}
                stroke={c} strokeWidth={1.8}
                opacity={d.status === "empty" ? 0.55 : 1}
              />
              {/* laptop glyph */}
              <g transform={`translate(${x - 8}, ${y - 8})`} opacity={d.status === "empty" ? 0.5 : 1}>
                <rect x={2} y={2} width={12} height={8.5} rx={1.5} fill="none" stroke={c} strokeWidth={1.6} />
                <line x1={0} y1={12.6} x2={16} y2={12.6} stroke={c} strokeWidth={1.6} strokeLinecap="round" />
              </g>
              <text x={x} y={y + 34} textAnchor="middle" fontSize={10.5} fontWeight={600} fill="#42514a" opacity={d.status === "empty" ? 0.5 : 1}>
                {d.code}
              </text>
            </g>
          )
        })}

        {overflow > 0 && (
          <g>
            <circle cx={W - 28} cy={H / 2} r={17} fill="#f1f2ef" stroke="#9aa39b" strokeWidth={1.6} strokeDasharray="3 3" />
            <text x={W - 28} y={H / 2 + 4} textAnchor="middle" fontSize={11} fontWeight={700} fill="#42514a">
              +{overflow}
            </text>
          </g>
        )}
      </svg>
      <div className="mt-1 flex items-center gap-4 text-[10.5px] text-secondary-slate">
        <span className="flex items-center gap-1.5"><Monitor size={11} aria-hidden /> hub = host console</span>
        <span className="flex items-center gap-1.5"><Laptop size={11} aria-hidden /> school laptop — gold = answering, green = joined, grey = not yet paired</span>
        {overflow > 0 && <span className="flex items-center gap-1.5"><Plus size={11} aria-hidden /> {overflow} more (full list: Setup tab)</span>}
      </div>
    </div>
  )
}
