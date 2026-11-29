"use client"

import { useEffect } from "react"
import { AppHeader, AppFooter, Brand, LanguageToggle } from "@/components/shell"
import { useLang } from "@/lib/client/hooks"
import { Button } from "@/components/ui/button"
import { CircleAlert, House } from "lucide-react"

// -----------------------------------------------------------------------
// 404 — field-device friendly: every dead link / mistyped address lands
// here with a CLEAR bilingual message and an automatic bounce home (a
// participant phone left on this screen by accident must never dead-end).
// -----------------------------------------------------------------------
export default function NotFoundPage() {
  const { lang } = useLang()

  useEffect(() => {
    const id = setTimeout(() => { window.location.href = "/" }, 8000)
    return () => clearTimeout(id)
  }, [])

  return (
    <div className="flex min-h-screen flex-col bg-paper">
      <AppHeader connected><Brand /><nav className="ml-auto"><LanguageToggle /></nav></AppHeader>
      <main className="flex flex-1 items-center justify-center px-4 py-10">
        <div className="w-full max-w-md rounded-[18px] border border-gold/40 bg-card p-8 text-center qs-card-shadow">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-gold/15">
            <CircleAlert className="text-[#8a6a1f]" size={26} aria-hidden />
          </div>
          <p className="mt-4 text-[11px] font-bold uppercase tracking-[0.22em] text-[#8a6a1f]">404</p>
          <h1 className="font-editorial mt-1 text-2xl font-semibold text-ink">
            {lang === "ne" ? "यो पृष्ठ भेटिएन" : "This page doesn't exist"}
          </h1>
          <p className="mt-2 text-sm leading-6 text-secondary-slate">
            {lang === "ne"
              ? "ठेगाना बिग्रिएको वा लिंक पुरानो हुन सक्छ। तपाईंलाई गृह पृष्ठमा पठाइँदैछ …"
              : "The address may be mistyped or the link is old. Taking you back to the home page …"}
          </p>
          <Button
            onClick={() => { window.location.href = "/" }}
            className="mt-5 h-11 rounded-[10px] px-6 text-base"
          >
            <House aria-hidden /> {lang === "ne" ? "गृह पृष्ठमा जानुहोस्" : "Go to home page"}
          </Button>
          <p className="mt-3 text-[11px] text-secondary-slate">
            {lang === "ne" ? "८ सेकेन्डमा स्वतः जान्छ …" : "Redirecting automatically in 8 seconds …"}
          </p>
        </div>
      </main>
      <AppFooter />
    </div>
  )
}
