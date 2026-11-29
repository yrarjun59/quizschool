"use client"

// ============================================================================
// The ONE requestAnimationFrame clock that drives the whole demo timeline.
// It accumulates wall-clock delta scaled by the playback speed into a single
// "virtual elapsed" number; every pane derives its content deterministically
// from (sceneId, sceneProgress) so pause/scrub/restart are exact.
//
// State pushes to React are throttled to ~16fps of UI time — plenty for the
// countdown rings and typing animations, while the panes stay cheap.
// ============================================================================

import { useCallback, useEffect, useRef, useState } from "react"
import { SCENES, SCENE_STARTS, TOTAL_MS, locate } from "./data"

const PUSH_EVERY_MS = 60

export interface DemoClock {
  elapsed: number
  playing: boolean
  speed: number
  reducedMotion: boolean
  sceneIndex: number
  sceneMs: number
  /** 0..1 within the current scene — pinned to 1 when prefers-reduced-motion. */
  sceneProgress: number
  toggle: () => void
  restart: () => void
  setSpeed: (s: number) => void
  seekScene: (index: number) => void
  /** Reduced-motion stand-in for Play: jump to the next scene key frame. */
  step: () => void
}

export function useDemoClock(): DemoClock {
  const [elapsed, setElapsed] = useState(0)
  const [playing, setPlaying] = useState(true)
  const [speed, setSpeed] = useState(1)
  const [reducedMotion, setReducedMotion] = useState(false)

  // authoritative time lives in a ref; React state is a throttled mirror.
  // speedRef is only written from setSpeed() below, never during render.
  const elapsedRef = useRef(0)
  const speedRef = useRef(1)

  // -------------------------------------------------- reduced-motion preference
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)")
    const apply = () => {
      setReducedMotion(mq.matches)
      if (mq.matches) setPlaying(false) // freeze on key frames
    }
    apply()
    mq.addEventListener("change", apply)
    return () => mq.removeEventListener("change", apply)
  }, [])

  // -------------------------------------------------- the single rAF timeline
  useEffect(() => {
    if (!playing || reducedMotion) return
    let raf = 0
    let last: number | null = null
    let lastPush = 0
    const loop = (now: number) => {
      if (last === null) last = now
      elapsedRef.current += (now - last) * speedRef.current
      last = now
      if (elapsedRef.current >= TOTAL_MS) elapsedRef.current %= TOTAL_MS
      if (now - lastPush >= PUSH_EVERY_MS) {
        lastPush = now
        setElapsed(elapsedRef.current)
      }
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => {
      cancelAnimationFrame(raf)
      setElapsed(elapsedRef.current) // flush the final frame on pause/unmount
    }
  }, [playing, reducedMotion])

  // -------------------------------------------------- controls
  const toggle = useCallback(() => {
    setPlaying((prev) => {
      const next = !prev
      if (next) setElapsed(elapsedRef.current)
      return next
    })
  }, [])

  const restart = useCallback(() => {
    elapsedRef.current = 0
    setElapsed(0)
    setPlaying(true)
  }, [])

  const setSpeedCb = useCallback((s: number) => {
    speedRef.current = s
    setSpeed(s)
  }, [])

  const seekScene = useCallback((index: number) => {
    const i = ((index % SCENES.length) + SCENES.length) % SCENES.length
    elapsedRef.current = SCENE_STARTS[i]
    setElapsed(elapsedRef.current)
  }, [])

  const { sceneIndex, sceneMs } = locate(elapsed)

  const step = useCallback(() => {
    const next = (locate(elapsedRef.current).sceneIndex + 1) % SCENES.length
    seekScene(next)
  }, [seekScene])

  const sceneProgress = reducedMotion ? 1 : Math.min(1, sceneMs / SCENES[sceneIndex].durationMs)

  return {
    elapsed,
    playing,
    speed,
    reducedMotion,
    sceneIndex,
    sceneMs,
    sceneProgress,
    toggle,
    restart,
    setSpeed: setSpeedCb,
    seekScene,
    step,
  }
}
