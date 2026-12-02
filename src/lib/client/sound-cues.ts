"use client"

import { useEffect, useState } from "react"

let context: AudioContext | null = null

export async function enableSound(): Promise<boolean> {
  try {
    context ??= new AudioContext()
    await context.resume()
    return context.state === "running"
  } catch {
    return false
  }
}

/** Try immediately, then unlock at the first ordinary page interaction. */
export function useSoundReady() {
  const [ready, setReady] = useState(false)
  useEffect(() => {
    if (ready) return
    let active = true
    const unlock = () => {
      void enableSound().then((ok) => {
        if (active && ok) setReady(true)
      })
    }
    unlock()
    document.addEventListener("pointerdown", unlock, { capture: true })
    document.addEventListener("keydown", unlock, { capture: true })
    return () => {
      active = false
      document.removeEventListener("pointerdown", unlock, true)
      document.removeEventListener("keydown", unlock, true)
    }
  }, [ready])
  return ready
}

export function playTick() {
  if (!context || context.state !== "running") return
  const at = context.currentTime
  const tone = context.createOscillator()
  const gain = context.createGain()
  tone.type = "square"
  tone.frequency.setValueAtTime(900, at)
  tone.frequency.exponentialRampToValueAtTime(520, at + 0.055)
  gain.gain.setValueAtTime(0.035, at)
  gain.gain.exponentialRampToValueAtTime(0.001, at + 0.07)
  tone.connect(gain).connect(context.destination)
  tone.start(at)
  tone.stop(at + 0.07)
}

/** A short synthesized firework crackle, played only after sound is enabled. */
export function playResultBurst() {
  if (!context || context.state !== "running") return
  const sampleRate = context.sampleRate
  for (const [index, delay] of [0, 0.17, 0.36, 0.58].entries()) {
    const length = Math.floor(sampleRate * 0.26)
    const buffer = context.createBuffer(1, length, sampleRate)
    const samples = buffer.getChannelData(0)
    for (let i = 0; i < length; i++) {
      const decay = Math.pow(1 - i / length, 2)
      samples[i] = (Math.random() * 2 - 1) * decay
    }
    const source = context.createBufferSource()
    const filter = context.createBiquadFilter()
    const gain = context.createGain()
    source.buffer = buffer
    filter.type = "highpass"
    filter.frequency.value = 600 + index * 180
    const at = context.currentTime + delay
    gain.gain.setValueAtTime(0.001, at)
    gain.gain.linearRampToValueAtTime(0.14, at + 0.015)
    gain.gain.exponentialRampToValueAtTime(0.001, at + 0.25)
    source.connect(filter).connect(gain).connect(context.destination)
    source.start(at)
    source.stop(at + 0.26)
  }
}
