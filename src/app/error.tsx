"use client"

import { useEffect, useSyncExternalStore } from "react"
import { AppHeader, AppFooter, Brand, LanguageToggle } from "@/components/shell"
import { useLang } from "@/lib/client/hooks"
import { Button } from "@/components/ui/button"
import { CircleX, House, RotateCw } from "lucide-react"

// -----------------------------------------------------------------------
// Route error boundary — an unexpected crash on ANY page lands here with
// a CLEAR bilingual message instead of a blank screen. Field devices
// (school phones on plain-HTTP LAN) get: Retry (reload this page) and
// Home (safe exit that always works).
// -----------------------------------------------------------------------
export default function RouteError({
  error,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  const { lang } = useLang()
  // Hydration-safe: the server snapshot is empty, then the client reads the
  // real origin. The error boundary only renders after a failure, but using
  // an external store keeps this free of setState-in-effect.
  const origin = useSyncExternalStore(
    () => () => {},
    () => window.location.origin,
    () => ""
  )

  useEffect(() => {
    // digest only — never the raw message (may carry internals)
    console.error("route error", error.digest ?? error.name)
  }, [error])

  return (
    <div className="flex min-h-screen flex-col bg-paper">
      <AppHeader connected><Brand /><nav className="ml-auto"><LanguageToggle /></nav></AppHeader>
      <main className="flex flex-1 items-center justify-center px-4 py-10">
        <div className="w-full max-w-md rounded-[18px] border border-destructive/30 bg-card p-8 text-center qs-card-shadow">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-destructive/10">
            <CircleX className="text-destructive" size={26} aria-hidden />
          </div>
          <h1 className="font-editorial mt-4 text-2xl font-semibold text-ink">
            {lang === "ne" ? "यो पृष्ठमा समस्या आयो" : "This page hit a problem"}
          </h1>
          <p className="mt-2 text-sm leading-6 text-secondary-slate">
            {lang === "ne"
              ? "यो पृष्ठ लोड गर्न सकिएन। फेरि प्रयास गर्नुहोस् — समस्या रह्यो भने गृह पृष्ठबाट फेरि सुरु गर्नुहोस्।"
              : "The page could not load. Try again — if it keeps failing, start again from the home page."}
          </p>
          <div className="mt-5 flex items-center justify-center gap-2">
            <Button onClick={() => window.location.reload()} className="h-11 rounded-[10px] px-5 text-base">
              <RotateCw aria-hidden /> {lang === "ne" ? "फेरि प्रयास" : "Try again"}
            </Button>
            <Button
              variant="outline"
              onClick={() => { window.location.href = "/" }}
              className="h-11 rounded-[10px] px-5 text-base"
            >
              <House aria-hidden /> {lang === "ne" ? "गृह" : "Home"}
            </Button>
          </div>
          {origin && (
            <p className="mt-3 break-all text-[11px] text-secondary-slate">
              {lang === "ne" ? "अहिलेको ठेगाना:" : "Current address:"}{" "}
              <span className="font-mono">{origin}</span>
            </p>
          )}
          <p className="mt-1 text-[11px] leading-5 text-secondary-slate">
            {lang === "ne"
              ? "होस्टको वाइफाइ ठेगाना परिवर्तन भयो भने, होस्ट स्क्रिनमा देखिएको नयाँ LAN ठेगाना खोल्नुहोस्।"
              : "If the host's Wi-Fi address changed, open the new LAN address shown on the host screen."}
          </p>
          {error.digest && (
            <p className="mt-3 text-[11px] text-secondary-slate">
              {lang === "ne" ? "समस्या कोड:" : "Problem code:"} <span className="font-mono">{error.digest}</span>
            </p>
          )}
        </div>
      </main>
      <AppFooter />
    </div>
  )
}
