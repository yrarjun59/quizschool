"use client"

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react"
import type { Lang } from "@/lib/types"
import { nextPollDelay } from "@/lib/client/poll-rhythm"
import { newRequestId } from "@/lib/client/api"

// ---------------------------------------------------------------- language

interface LangCtx {
  lang: Lang
  setLang: (l: Lang) => void
  toggle: () => void
}

const LanguageContext = createContext<LangCtx>({ lang: "en", setLang: () => {}, toggle: () => {} })

// The stored preference is an EXTERNAL store, not React state: reading it
// during the first client render made the SSR HTML disagree with the client
// tree whenever a visitor had previously picked Nepali (hydration mismatch).
// useSyncExternalStore hydrates on the server snapshot ("en"), then re-syncs
// to the real stored value — no mismatch, no setState-in-effect.
let langCache: Lang | null = null

function readStoredLang(): Lang {
  if (langCache === null) {
    langCache = window.localStorage.getItem("qs-lang") === "ne" ? "ne" : "en"
  }
  return langCache
}

function subscribeLang(onChange: () => void) {
  window.addEventListener("qs-lang-change", onChange)
  return () => window.removeEventListener("qs-lang-change", onChange)
}

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const stored = useSyncExternalStore(subscribeLang, readStoredLang, () => "en" as Lang)
  const lang = stored
  // Keep the document language in sync with the stored preference. This runs
  // after hydration, so it cannot cause a server/client mismatch.
  useEffect(() => {
    document.documentElement.lang = stored === "ne" ? "ne" : "en"
  }, [stored])
  const setLang = useCallback((l: Lang) => {
    langCache = l
    window.localStorage.setItem("qs-lang", l)
    document.documentElement.lang = l === "ne" ? "ne" : "en"
    window.dispatchEvent(new Event("qs-lang-change"))
  }, [])
  const toggle = useCallback(() => setLang(lang === "en" ? "ne" : "en"), [lang, setLang])
  const value = useMemo(() => ({ lang, setLang, toggle }), [lang, setLang, toggle])
  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>
}

export function useLang(): LangCtx {
  return useContext(LanguageContext)
}

// ---------------------------------------------------------------- polling

interface PollingOptions {
  intervalMs?: number // active interval (0.5–1s proposed for live play)
  idleIntervalMs?: number // slower when tab hidden
  paused?: boolean
  onUpdate?: (data: unknown) => void
}

/**
 * Version-aware bounded polling. The server snapshot carries `revision`;
 * when it changes we notify. Jitter avoids thundering herds; the tab-hidden
 * path slows down to idleIntervalMs.
 */
export function usePolling<T>(fetcher: () => Promise<T>, opts: PollingOptions = {}) {
  const { intervalMs = 2000, idleIntervalMs = 8000, paused = false } = opts
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [connected, setConnected] = useState(true)
  const revisionRef = useRef<string>("")
  const fetcherRef = useRef(fetcher)
  fetcherRef.current = fetcher

  useEffect(() => {
    if (paused) return
    let stopped = false
    let timer: ReturnType<typeof setTimeout>

    const tick = async () => {
      if (stopped) return
      let lastError: unknown = null
      try {
        const d = await fetcherRef.current()
        if (stopped) return
        setData(d)
        setError(null)
        setConnected(true)
        const rev = JSON.stringify(d).length + ":" + ((d as { revision?: number })?.revision ?? 0)
        revisionRef.current = rev
        opts.onUpdate?.(d)
      } catch (e) {
        if (stopped) return
        lastError = e
        setError(e instanceof Error ? e.message : "error")
        setConnected(false)
      } finally {
        if (!stopped) {
          // cadence decision lives in poll-rhythm (unit-tested): a 401
          // (session gone) backs off hard instead of hammering the API
          // from a stale tab; network blips keep the normal rhythm.
          const hidden = typeof document !== "undefined" && document.hidden
          timer = setTimeout(tick, nextPollDelay({ lastError, hidden, intervalMs, idleIntervalMs }))
        }
      }
    }
    tick()
    return () => {
      stopped = true
      clearTimeout(timer)
    }
  }, [intervalMs, idleIntervalMs, paused])

  const refresh = useCallback(async () => {
    try {
      const d = await fetcherRef.current()
      setData(d)
      setError(null)
      setConnected(true)
    } catch (e) {
      setError(e instanceof Error ? e.message : "error")
      setConnected(false)
    }
  }, [])

  return { data, error, connected, refresh }
}

// ---------------------------------------------------------------- heartbeat

/** Participant presence heartbeat — separate from readiness, every 5s.
 * Carries the latest event revision the client has APPLIED so the host's
 * Launch Center can show acknowledged vs pending devices. */
export function useHeartbeat(
  url: string | null,
  opts?: { intervalMs?: number; revision?: number }
) {
  const intervalMs = opts?.intervalMs ?? 5000
  const revision = opts?.revision ?? 0
  useEffect(() => {
    if (!url) return
    // capture the revision at effect time; each new revision re-runs cleanly
    const ackedRevision = revision || undefined
    const beat = () => {
      fetch(url, {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          requestId: newRequestId(),
          payload: { command: "participant.heartbeat", ackedRevision },
        }),
      }).catch(() => {})
    }
    beat()
    const id = setInterval(beat, intervalMs)
    return () => clearInterval(id)
  }, [url, intervalMs, revision])
}

// ---------------------------------------------------------------- session

export interface Me {
  id: string
  username: string
  displayName: string
  platformRole: string
  isRehearsal: boolean
}

export function useMe() {
  const [me, setMe] = useState<Me | null | "loading">("loading")
  useEffect(() => {
    fetch("/api/auth/login", { credentials: "same-origin" })
      .then((r) => r.json())
      .then((j: { user: Me | null }) => setMe(j.user))
      .catch(() => setMe(null))
  }, [])
  return me
}
