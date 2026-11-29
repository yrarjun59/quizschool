"use client"

import { Suspense, useEffect, useRef, useState } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { AppFooter, LanguageToggle } from "@/components/shell"
import { NepalGlobeLogo } from "@/components/nepal-globe-logo"
import { apiPost, errMessage, ApiCallError } from "@/lib/client/api"
import { fetchSiteContent } from "@/lib/client/site"
import { useLang } from "@/lib/client/hooks"
import { t } from "@/lib/i18n"
import type { Me } from "@/lib/client/hooks"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { TriangleAlert, Loader2, LogIn } from "lucide-react"

// -----------------------------------------------------------------------
// /login — the URL-protected admin sign-in (IMPL-3: this page now serves
// only the admin — OWNER and STAFF are the same "admin" — plus the
// presenter) with DIRECT-LOGIN LINKS (Batch 16). Two link styles open
// this page and sign the user in without typing anything:
//   /login?via=TOKEN   — the owner-issued per-user secret (rotatable in
//                        the owner panel; the recommended style)
//   /login?u=NAME&p=PW — the legacy credential style the owner can copy
//                        from the accounts panel after a password reset
// Both auto-submit on load, route by role, and CLEAN THE URL so the
// secret never stays in the address bar / history.
// -----------------------------------------------------------------------

function routeByRole(role: string, router: ReturnType<typeof useRouter>) {
  // IMPL-3 (single-admin model): OWNER and STAFF are the same "admin" —
  // both land on /events, the admin's home. 2026-12-02 two-type model:
  // platform HOST accounts are event runners — /events too, without the
  // admin-only powers.
  if (role === "OWNER" || role === "STAFF" || role === "HOST") router.replace("/events")
  else if (role === "PRESENTER") router.replace("/display")
  else router.replace("/lobby")
}

export default function AdminLoginPage() {
  // useSearchParams() requires a Suspense boundary during static prerender
  return (
    <Suspense fallback={null}>
      <AdminLoginInner />
    </Suspense>
  )
}

function AdminLoginInner() {
  const { lang } = useLang()
  const router = useRouter()
  const search = useSearchParams()
  // the admin-replaceable brand mark ("" keeps the built-in NepalGlobeLogo)
  const [headerLogo, setHeaderLogo] = useState("")
  useEffect(() => {
    let alive = true
    fetchSiteContent().then((c) => { if (alive) setHeaderLogo(c.headerLogoUrl.trim()) })
    return () => { alive = false }
  }, [])
  const [username, setUsername] = useState("")
  const [password, setPassword] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [offline, setOffline] = useState(false)
  // 409 ADMIN_SEAT_TAKEN — the single-admin seat is held elsewhere: the
  // server message must land prominently in the form error area
  const [seatTaken, setSeatTaken] = useState(false)
  // direct-login state: while a link signs the user in
  const [linkBusy, setLinkBusy] = useState(false)
  const linkTriedRef = useRef(false)

  // ---- direct-login links: auto-submit once, then clean the URL ----
  useEffect(() => {
    if (linkTriedRef.current) return
    const via = search.get("via")
    const u = search.get("u")
    const p = search.get("p")
    if (!via && !(u && p)) return
    linkTriedRef.current = true
    setLinkBusy(true)
    setError(null)
    // strip the secret from the address bar + history IMMEDIATELY — even
    // before the request resolves, a failure must not leave it behind
    window.history.replaceState(null, "", "/login")
    const attempt = via
      ? apiPost<{ ok: true; user: Me }>("/api/auth/login", { via })
      : apiPost<{ ok: true; user: Me }>("/api/auth/login", { username: u!, password: p! })
    attempt
      .then((res) => {
        routeByRole(res.user.platformRole, router)
      })
      .catch((e2) => {
        const msg = errMessage(e2, lang, (l) => t(l, "error"))
        setError(msg)
        setSeatTaken(e2 instanceof ApiCallError && e2.code === "ADMIN_SEAT_TAKEN")
        if (msg.includes("reach the server") || msg.includes("जडान")) setOffline(true)
        setLinkBusy(false)
      })
  }, [search])

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    setOffline(false)
    setSeatTaken(false)
    try {
      const res = await apiPost<{ ok: true; user: Me }>("/api/auth/login", {
        command: "auth.login",
        username,
        password,
      })
      // route by role: admin (owner/staff) -> /events, presenter -> /display
      routeByRole(res.user.platformRole, router)
    } catch (e2) {
      const msg = errMessage(e2, lang, (l) => t(l, "error"))
      setError(msg)
      setSeatTaken(e2 instanceof ApiCallError && e2.code === "ADMIN_SEAT_TAKEN")
      if (msg.includes("reach the server") || msg.includes("जडान")) setOffline(true)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="relative flex min-h-screen flex-col bg-paper">
      {/* discreet language toggle, top-right — no header chrome */}
      <div className="absolute right-4 top-4 z-10 sm:right-6 sm:top-6">
        <LanguageToggle />
      </div>

      <main className="mx-auto flex w-full max-w-md flex-1 flex-col items-center px-4 py-12 sm:px-6">
        {/* small brand mark (admin-replaceable via the site content) */}
        <div
          className="qs-brand-mark inline-flex items-center justify-center rounded-full p-[3px]"
          style={{ background: "linear-gradient(135deg, rgba(200,16,46,0.55), rgba(196,150,58,0.75), rgba(62,125,90,0.55))" }}
        >
          <span className="rounded-full bg-ivory p-[2px]">
            {headerLogo ? (
              // admin-configured URL only ever points at in-app media or an
              // explicit https source (validateLogoUrl on the write path)
              // eslint-disable-next-line @next/next/no-img-element
              <img src={headerLogo} alt="" width={64} height={64} className="rounded-full object-contain" />
            ) : (
              <NepalGlobeLogo size={64} />
            )}
          </span>
        </div>
        <p className="font-editorial mt-3 text-xl font-semibold tracking-tight text-ink">
          Quiz<span className="text-leaf">School</span>
        </p>

        <h1 className="mt-7 text-center text-lg font-bold tracking-tight text-ink">
          {lang === "ne" ? "एडमिन साइन इन" : "Admin sign in"}
        </h1>
        <p className="mt-1.5 text-center text-xs leading-5 text-secondary-slate">
          {lang === "ne"
            ? "प्रणाली एडमिन र प्रस्तोताका लागि — विद्यालयहरू पहुँच कोडले सामेल हुन्छन्।"
            : "For the system admin and the presenter — schools join with their access code."}
        </p>

        {/* compact sign-in card */}
        <div className="mt-4 w-full rounded-[18px] border border-border bg-card p-6 qs-card-shadow sm:p-7">
          {linkBusy ? (
            /* a direct-login link is signing the user in */
            <div className="flex flex-col items-center gap-3 py-6 text-center" role="status">
              <span className="flex h-11 w-11 items-center justify-center rounded-full bg-soft-green text-leaf">
                <Loader2 className="animate-spin" size={20} aria-hidden />
              </span>
              <p className="text-sm font-semibold text-ink">
                {lang === "ne" ? "लिंकबाट साइन-इन हुँदै …" : "Signing you in with the link …"}
              </p>
              <p className="text-xs text-secondary-slate">
                {lang === "ne" ? "केही क्षण पर्खनुहोस्।" : "One moment, please."}
              </p>
            </div>
          ) : (
            <form onSubmit={submit} className="space-y-4" noValidate>
              <div className="space-y-2">
                <Label htmlFor="username">{t(lang, "username")}</Label>
                <Input
                  id="username"
                  name="username"
                  autoComplete="username"
                  autoCapitalize="none"
                  spellCheck={false}
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="e.g. host1"
                  className="h-11 rounded-[10px] bg-ivory"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="password">{t(lang, "password")}</Label>
                <Input
                  id="password"
                  name="password"
                  type="password"
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="h-11 rounded-[10px] bg-ivory"
                />
              </div>

              {error && (
                <Alert variant="destructive" className="py-3" role="alert">
                  <TriangleAlert aria-hidden />
                  <AlertDescription>
                    {/* ADMIN_SEAT_TAKEN: the server message (single-admin
                        seat held on another device) renders prominently */}
                    <span className={seatTaken ? "block font-semibold" : undefined}>{error}</span>
                    {seatTaken && (
                      <span className="mt-1 block text-xs font-normal leading-5">
                        {lang === "ne"
                          ? "एडमिन सिट एकल छ — अर्को यन्त्रबाट साइन-आउट भएपछि (वा ट्याब बन्द भएको देढ मिनेटपछि) पुनः प्रयास गर्नुहोस्।"
                          : "The admin seat is single — try again after the other device signs out (or ~2 minutes after its tab closes)."}
                      </span>
                    )}
                  </AlertDescription>
                </Alert>
              )}

              <Button
                type="submit"
                disabled={busy || !username || !password}
                className="h-11 w-full rounded-[10px] text-[15px] font-semibold"
              >
                {busy ? t(lang, "signingIn") : (<><LogIn aria-hidden /> {t(lang, "signIn")}</>)}
              </Button>
            </form>
          )}

          {offline && !linkBusy && (
            <p className="mt-3 text-xs leading-5 text-secondary-slate">
              {t(lang, "offlineNotice")}
            </p>
          )}
        </div>

        <a
          href="/"
          className="qs-transition mt-6 text-sm font-semibold text-secondary-slate hover:text-ink"
        >
          {lang === "ne" ? "← सार्वजनिक पृष्ठमा फर्कनुहोस्" : "← Back to the public page"}
        </a>
      </main>

      <AppFooter />
    </div>
  )
}
