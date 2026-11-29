"use client"

import { useEffect, useRef, useState } from "react"
import { AppHeader, AppFooter, Brand, LanguageToggle } from "@/components/shell"
import { apiPost, ApiCallError } from "@/lib/client/api"
import { useLang } from "@/lib/client/hooks"
import { t } from "@/lib/i18n"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { KeyRound, School, ArrowRight, Loader2, CircleAlert, CircleX, Sparkles } from "lucide-react"

interface CodePreview {
  found: boolean
  schoolName: string | null
  eventCode: string | null
  eventName: string | null
  status: "issued" | "redeemed" | "revoked" | "expired" | "unknown"
}

// -----------------------------------------------------------------------
// /join — the fill board. Access-code redemption, that's ALL the
// participant does: the CODE alone resolves BOTH the event and the
// school identity (the host imports the roster and binds one code per
// school) — there is no event picker anymore. As the code is typed, a
// read-only preview shows the school name and the event it belongs to
// — styled as its own identity block — and the moment the code is
// RECOGNISED the board forwards AUTOMATICALLY (UX round 2026-11-30,
// user request): no Join button, no extra tap. The preview beat lets
// the school identity register on screen before the redirect fires.
// -----------------------------------------------------------------------
export default function JoinPage() {
  const { lang } = useLang()
  // big-screen links land here as /join?code=XXXX — prefill the code
  const [code, setCode] = useState("")
  useEffect(() => {
    const c = new URL(window.location.href).searchParams.get("code")
    if (c) setCode(c.toUpperCase())
  }, [])
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [done, setDone] = useState<{ name: string; role: string } | null>(null)

  // live fill-board preview — debounced, read-only, never redeems; the
  // code itself resolves the school AND the event server-side
  const [preview, setPreview] = useState<CodePreview | null>(null)
  const [previewBusy, setPreviewBusy] = useState(false)
  const seqRef = useRef(0)
  useEffect(() => {
    const c = code.trim()
    if (c.length < 4) {
      setPreview(null)
      setPreviewBusy(false)
      return
    }
    const seq = ++seqRef.current
    setPreviewBusy(true)
    const id = setTimeout(() => {
      fetch(`/api/join?code=${encodeURIComponent(c)}`)
        .then((r) => r.json())
        .then((d: { preview?: CodePreview }) => {
          if (seqRef.current === seq) setPreview(d.preview ?? null)
        })
        .catch(() => {})
        .finally(() => {
          if (seqRef.current === seq) setPreviewBusy(false)
        })
    }, 400)
    return () => clearTimeout(id)
  }, [code])

  async function joinNow() {
    if (busy || done || code.trim().length < 4) return
    setBusy(true); setErr(null)
    try {
      // the code alone is enough — the server resolves the event from it
      const r = await apiPost<{ data: { displayName: string; role: string; competition: { id: string; code: string } } }>("/api/join", {
        code: code.trim().toUpperCase(),
      })
      setDone({ name: r.data.displayName, role: r.data.role })
      // hard navigation to the lobby so the new session cookie applies
      setTimeout(() => { window.location.href = `/lobby?event=${r.data.competition.code}` }, 900)
    } catch (e2) {
      // bilingual, code-specific messages — the raw server text is the
      // English fallback (BUG-09 companion fix)
      if (e2 instanceof ApiCallError) {
        if (e2.code === "NOT_FOUND") {
          setErr(lang === "ne"
            ? "त्यो कोड चिनिएन — बिलबोर्डमा देखिएको कोड फेरि जाँच्नुहोस्।"
            : "That code isn't recognised — double-check the code on the billboard.")
        } else if (e2.code === "CODE_INVALID") {
          setErr(lang === "ne"
            ? "त्यो कोड अमान्य, पहिले नै प्रयोग भइसकेको वा म्याद सकिएको हो।"
            : "That code is invalid, already used or expired.")
        } else if (e2.code === "INVALID_STATE") {
          setErr(lang === "ne"
            ? "यो कार्यक्रमले अहिले यन्त्र स्वीकार गरिरहेको छैन।"
            : "This event is not accepting devices right now.")
        } else if (e2.code === "TOO_MANY_ATTEMPTS") {
          setErr(lang === "ne"
            ? "धेरै प्रयास भयो — केही क्षण प्रतीक्षा गरेर फेरि प्रयास गर्नुहोस्।"
            : "Too many attempts — wait a moment and try again.")
        } else {
          setErr(e2.message)
        }
      } else {
        setErr(t(lang, "error"))
      }
    } finally { setBusy(false) }
  }

  // AUTO-FORWARD: once the read-only preview resolves the code to a
  // school, the join fires by itself after a short beat. autoTriedRef
  // remembers the code we already auto-attempted so a failed redeem
  // (e.g. another desk raced the same code) never loops — the error
  // state shows a manual retry instead. Retyping a DIFFERENT code
  // re-arms the auto-forward.
  const autoTriedRef = useRef<string | null>(null)
  const previewReady = !!preview?.found && code.trim().length >= 8 && preview.status === "issued"
  useEffect(() => {
    if (busy || done || err) return
    if (!previewReady) return
    if (autoTriedRef.current === code) return
    const id = setTimeout(() => {
      autoTriedRef.current = code
      void joinNow()
    }, 900)
    return () => clearTimeout(id)
  }, [previewReady, code, busy, done, err])

  if (done) {
    return (
      <div className="flex min-h-screen flex-col bg-paper">
        <AppHeader connected><Brand /><nav className="ml-auto"><LanguageToggle /></nav></AppHeader>
        <main className="flex flex-1 items-center justify-center px-4">
          <div className="w-full max-w-md rounded-[18px] border border-leaf/30 bg-card p-8 text-center qs-card-shadow">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-soft-green">
              <School className="text-leaf" size={26} aria-hidden />
            </div>
            {/* the school identity — the headline of the receipt */}
            <h1 className="font-editorial mt-4 text-2xl font-semibold text-ink qs-wrap-anywhere">{done.name}</h1>
            <p className="mt-2 text-sm text-secondary-slate">
              {lang === "ne"
                ? "तपाईंको विद्यालय दर्ता भयो — लबीमा जाँदै …"
                : "Your school is registered — entering the lobby …"}
            </p>
            <Loader2 className="mx-auto mt-4 animate-spin text-leaf" size={22} aria-hidden />
          </div>
        </main>
        <AppFooter />
      </div>
    )
  }

  const previewUnknown = !preview?.found && code.trim().length >= 8 && !previewBusy && !err
  // found but no longer redeemable (already used / revoked / expired) —
  // its own clear state so the desk never waits on a dead code
  const previewDead = !!preview?.found && preview.status !== "issued" && preview.status !== "unknown" && !err

  return (
    <div className="flex min-h-screen flex-col bg-paper">
      <AppHeader connected><Brand /><nav className="ml-auto"><LanguageToggle /></nav></AppHeader>

      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-8">
        <div className="text-center">
          <h1 className="font-editorial mt-2 text-3xl font-semibold text-ink">
            {lang === "ne" ? "कार्यक्रममा सामेल हुनुहोस्" : "Join the event"}
          </h1>
          <p className="mt-2 text-sm leading-6 text-secondary-slate">
            {lang === "ne"
              ? "ठूलो स्क्रिनमा देखिने आफ्नो विद्यालयको पहुँच कोड राख्नुहोस् — कोड चिनिएपछि आफैँ सामेल हुन्छ, थिच्नु पर्दैन।"
              : "Enter your school's access code from the big screen — it's detected and you're forwarded automatically. No button needed."}
          </p>
        </div>

        <form onSubmit={(e) => { e.preventDefault(); void joinNow() }} className="mt-8 space-y-4 rounded-[18px] border border-border bg-card p-6 qs-card-shadow">
          {/* THE CODE — the fill board's centerpiece: oversized,
              letter-spaced, ringed in the school's own accent once the
              code resolves */}
          <div className="space-y-1.5">
            <Label htmlFor="j-code" className="flex items-center gap-1.5">
              <KeyRound size={12} aria-hidden /> {lang === "ne" ? "पहुँच कोड" : "School access code"}
            </Label>
            <div className="relative">
              <Input
                id="j-code"
                autoComplete="off"
                spellCheck={false}
                placeholder="ABCD1234"
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8))}
                className={`qs-clock h-14 rounded-[12px] border-2 bg-ivory text-center text-2xl tracking-[0.42em] uppercase qs-transition ${
                  previewReady
                    ? "border-leaf/60"
                    : previewUnknown
                      ? "border-gold/60"
                      : "border-input"
                }`}
                required
                autoFocus
              />
              {previewBusy && code.trim().length >= 4 && (
                <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 animate-spin text-secondary-slate/50" size={16} aria-hidden />
              )}
            </div>
            <p className="text-[11px] leading-4 text-secondary-slate">
              {lang === "ne"
                ? "ठूलो स्क्रिन वा सञ्चालकबाट आएको ८-अक्षर-अङ्क कोड। विद्यालयको नाम लेख्नु पर्दैन — कोड चिनिएपछि आफैँ अगाडि बढ्छ।"
                : "8-character code from the big screen or your host. No school name needed — the code knows your school and forwards you."}
            </p>
          </div>

          {/* THE SCHOOL — the fill board identity block: appears live
              while the code is typed, confirmed before joining. The
              resolved event rides along so the participant sees which
              event the code belongs to before committing */}
          {previewReady && (
            <div
              className="qs-receipt relative overflow-hidden rounded-[14px] border px-5 py-4 text-center"
              style={{
                borderColor: "rgba(50,115,74,0.4)",
                background: "linear-gradient(160deg, rgba(229,238,220,0.7), rgba(255,252,244,0.9))",
              }}
            >
              <p className="flex items-center justify-center gap-1.5 text-[9px] font-bold uppercase tracking-[0.22em] text-leaf">
                <School size={11} aria-hidden />
                {lang === "ne" ? "तपाईंको विद्यालय" : "Your school"}
              </p>
              {preview.schoolName ? (
                <p className="font-editorial mt-1.5 text-xl font-semibold leading-tight text-ink qs-wrap-anywhere">
                  {preview.schoolName}
                </p>
              ) : (
                <p className="font-editorial mt-1.5 text-lg font-semibold text-ink">
                  {lang === "ne" ? "कोड पहिचान भयो" : "Code recognised"}
                </p>
              )}
              {/* the event the code resolves into — small labelled badge
                  beside the school identity */}
              {(preview.eventName || preview.eventCode) && (
                <p className="qs-wrap-anywhere mt-2 inline-flex max-w-full flex-wrap items-center justify-center gap-1.5 text-[11px] font-semibold text-secondary-slate">
                  <span className="rounded-full border border-leaf/25 bg-ivory/70 px-2.5 py-0.5 text-[10px] font-bold text-leaf">
                    {lang === "ne" ? "कार्यक्रम" : "Event"}
                  </span>
                  <span>
                    {preview.eventCode ? `${preview.eventCode} · ` : ""}{preview.eventName}
                  </span>
                </p>
              )}
              {/* auto-forward replaces the Join button (UX 2026-11-30):
                  the code is recognised — joining automatically */}
              <p className="mt-2.5 inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide text-leaf">
                {busy ? (
                  <>
                    <Loader2 size={11} className="animate-spin" aria-hidden />
                    {lang === "ne" ? "सामेल हुँदै …" : "Joining …"}
                  </>
                ) : (
                  <>
                    <Sparkles size={11} aria-hidden />
                    {lang === "ne" ? "कोड चिनियो — आफैँ सामेल हुँदै" : "Recognised — joining automatically"}
                  </>
                )}
              </p>
            </div>
          )}
          {previewDead && (
            <p
              className="flex items-center justify-center gap-1.5 rounded-[10px] border border-gold/50 bg-gold/10 px-3 py-2 text-xs font-semibold text-[#8a6a1f]"
              role="status"
            >
              <CircleX size={13} aria-hidden />
              {lang === "ne"
                ? "यो कोड पहिले नै प्रयोग भइसकेको वा निष्क्रिय छ — सञ्चालकलाई भन्नुहोस्।"
                : "This code has already been used or is no longer active — ask the host."}
            </p>
          )}

          {previewUnknown && (
            <p
              className="flex items-center justify-center gap-1.5 rounded-[10px] border border-gold/50 bg-gold/10 px-3 py-2 text-xs font-semibold text-[#8a6a1f]"
              role="status"
            >
              <CircleAlert size={13} aria-hidden />
              {lang === "ne"
                ? "यो कोड भेटिएन — बिलबोर्डमा देखिएको कोड जाँच्नुहोस्।"
                : "That code isn't recognised — double-check the code on the billboard."}
            </p>
          )}

          {err && (
            <div className="rounded-[10px] border border-destructive/30 bg-destructive/10 px-3 py-2.5 text-sm font-semibold text-destructive" role="alert">
              <p>{err}</p>
              {/* manual retry — the auto-forward does not loop on failure */}
              <button
                type="button"
                onClick={() => { setErr(null); autoTriedRef.current = null; void joinNow() }}
                className="mt-1.5 inline-flex items-center gap-1.5 rounded-full border border-destructive/40 bg-ivory/60 px-3 py-1 text-xs font-bold text-destructive qs-transition hover:bg-ivory"
              >
                <ArrowRight size={12} aria-hidden />
                {lang === "ne" ? "फेरि प्रयास गर्नुहोस्" : "Try again"}
              </button>
            </div>
          )}

          {/* Enter still submits for keyboard users; the visible Join
              button is gone — the recognised code forwards itself */}
          <noscript>
            <Button type="submit" className="h-11 w-full rounded-[10px] text-base" disabled={busy || !code}>
              {busy ? t(lang, "loading") : (<><ArrowRight aria-hidden /> {lang === "ne" ? "सामेल हुनुहोस्" : "Join"}</>)}
            </Button>
          </noscript>

          <p className="text-center text-[11px] leading-4 text-secondary-slate">
            {lang === "ne"
              ? "कोड एक-पटक मात्र प्रयोग हुन्छ; डिभाइस फेरबदल गर्न सञ्चालकलाई भन्नुहोस्।"
              : "Codes are single-use. Ask the host to replace your device if you change browsers."}
          </p>
        </form>

        <p className="mt-4 text-center text-xs text-secondary-slate">
          {lang === "ne" ? "सञ्चालक/प्रशासक?" : "Host or admin?"}{" "}
          <a href="/login" className="font-semibold text-leaf underline underline-offset-2">
            {lang === "ne" ? "पासवर्ड लगइन" : "Password login"}
          </a>
        </p>
      </main>

      <AppFooter />
    </div>
  )
}
