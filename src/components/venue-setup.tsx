"use client"

import { useState } from "react"
import { apiPost, ApiCallError } from "@/lib/client/api"
import { useLang } from "@/lib/client/hooks"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { toast } from "@/hooks/use-toast"
import {
  Monitor, Laptop, Projector, Gavel, LifeBuoy, Copy, RefreshCcw, Link2,
  Check, ExternalLink,
} from "lucide-react"

// -----------------------------------------------------------------------
// Venue setup (Session 3, copied from the reference app's "Computers &
// team" tab): a numbered checklist of every computer the venue needs,
// one-click device links per school (join screen prefills the code), and
// judge / co-host codes with copy buttons. Codes are shown ONCE here —
// issuing again revokes the previous set.
// -----------------------------------------------------------------------

interface IssuedCode {
  codeId: string
  code: string
  role: "SCHOOL" | "JUDGE" | "HOST"
  schoolId: string | null
  schoolCode: string | null
  expiresAt: string
}

interface VenueCodes {
  issued: IssuedCode[] // per-school codes
  judge: IssuedCode
  cohost: IssuedCode
}

export function VenueSetup({ competitionId, schools }: {
  competitionId: string
  schools: { id: string; code: string; name: string; pairStatus: string }[]
}) {
  const { lang } = useLang()
  const [codes, setCodes] = useState<VenueCodes | null>(null)
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState<string | null>(null)

  const origin = typeof window !== "undefined" ? window.location.origin : ""

  async function issue() {
    setBusy(true)
    try {
      const r = await apiPost<{ data: VenueCodes }>(`/api/competitions/${competitionId}/codes`, {
        op: "issueVenue",
        ttlMinutes: 240,
      })
      setCodes(r.data)
      toast({
        description: lang === "ne"
          ? "नयाँ कोड जारी भयो — अघिल्ला कोड खारेज भए।"
          : "New codes issued — previous codes revoked.",
      })
    } catch (e) {
      toast({
        variant: "destructive",
        description: e instanceof ApiCallError ? e.message : (lang === "ne" ? "असफल" : "Failed"),
      })
    } finally {
      setBusy(false)
    }
  }

  async function copy(text: string, key: string) {
    try {
      await navigator.clipboard.writeText(text)
    } catch {
      const ta = document.createElement("textarea")
      ta.value = text
      document.body.appendChild(ta)
      ta.select()
      document.execCommand("copy")
      ta.remove()
    }
    setCopied(key)
    setTimeout(() => setCopied((c) => (c === key ? null : c)), 1600)
  }

  const codeOf = (schoolId: string) =>
    codes?.issued.find((c) => c.schoolId === schoolId)?.code ?? null

  const stepCard = (
    n: number,
    icon: React.ReactNode,
    title: string,
    body: React.ReactNode
  ) => (
    <li className="flex gap-3 rounded-[14px] border border-border bg-card p-4">
      <span className="qs-clock flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-soft-green text-base font-bold text-leaf">
        {n}
      </span>
      <div className="min-w-0">
        <p className="flex items-center gap-2 text-sm font-bold text-ink">{icon} {title}</p>
        <div className="mt-1 text-xs leading-5 text-secondary-slate">{body}</div>
      </div>
    </li>
  )

  return (
    <div className="space-y-5">
      {/* setup guide */}
      <section className="rounded-[16px] border border-border bg-card p-5">
        <h3 className="font-editorial text-lg font-bold text-ink">
          {lang === "ne" ? "स्थानका कम्प्युटरहरू" : "Your computers at the venue"}
        </h3>
        <ol className="mt-3 space-y-2.5">
          {stepCard(1, <Monitor size={15} className="text-leaf" aria-hidden />,
            lang === "ne" ? "मुख्य सञ्चालक कम्प्युटर" : "Main host computer — this console",
            lang === "ne"
              ? "यही ड्यासबोर्ड। एक समयमा एउटा कम्प्युटरले मात्र राउन्ड नियन्त्रण गर्छ।"
              : "This dashboard. Only one computer controls the round at a time.")}
          {stepCard(2, <Laptop size={15} className="text-leaf" aria-hidden />,
            lang === "ne" ? "विद्यालय ल्यापटप" : "School laptops",
            lang === "ne"
              ? "तलका तालिकाबाट प्रत्येक विद्यालयको डिभाइस लिंक खोल्नुहोस् — कोड आफै भरिन्छ।"
              : "Open each school's device link from the table below on its laptop — the code prefills automatically.")}
          {stepCard(3, <Projector size={15} className="text-leaf" aria-hidden />,
            lang === "ne" ? "प्रोजेक्टर कम्प्युटर" : "Projector computer",
            <>
              <a
                href={`/display?event=${competitionId}`}
                target="_blank"
                rel="noreferrer"
                className="font-semibold text-leaf underline-offset-2 hover:underline"
              >
                {lang === "ne" ? "प्रोजेक्टर पृष्ठ खोल्नुहोस्" : "Open the projector display"} <ExternalLink size={11} className="inline" aria-hidden />
              </a>{" "}
              {lang === "ne" ? "र फुलस्क्रिन बनाउनुहोस्।" : "and make it full screen."}
            </>)}
          {stepCard(4, <Gavel size={15} className="text-leaf" aria-hidden />,
            lang === "ne" ? "निर्णायक कम्प्युटर" : "Judge computer",
            lang === "ne"
              ? "निर्णायक लिंक त्यहाँ खोल्नुहोस् — निजी उत्तर देखिन्छ; निर्णय भने सञ्चालकले गर्छ।"
              : "Open the judge device link there — it shows the private answer; only you decide.")}
          {stepCard(5, <LifeBuoy size={15} className="text-leaf" aria-hidden />,
            lang === "ne" ? "ब्याकअप सञ्चालक (वैकल्पिक)" : "Backup host (optional)",
            lang === "ne"
              ? "आफ्नै सञ्चालक खाताले साइन इन गर्नुहोस्, वा सह-सञ्चालकलाई कोड दिनुहोस्।"
              : "Sign in with your host account there, or give a co-host the code below.")}
        </ol>
      </section>

      {/* codes panel */}
      <section className="rounded-[16px] border border-leaf/30 bg-soft-green/30 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-editorial text-lg font-bold text-ink">
              {lang === "ne" ? "टिम कोडहरू" : "Team codes"}
            </h3>
            <p className="mt-1 text-xs text-secondary-slate">
              {lang === "ne"
                ? "कोड एक पटक मात्र देखिन्छ। फेरि जारी गर्दा अघिल्ला खारेज हुन्छन्।"
                : "Codes are shown once. Issuing again revokes the previous set."}
            </p>
          </div>
          <Button className="rounded-[10px]" disabled={busy} onClick={issue}>
            <RefreshCcw size={14} aria-hidden />
            {codes
              ? (lang === "ne" ? "नयाँ कोड जारी गर्नुहोस्" : "Make new codes")
              : (lang === "ne" ? "कोड जारी गर्नुहोस्" : "Issue codes")}
          </Button>
        </div>

        {codes && (
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <div className="rounded-[12px] border border-gold/40 bg-gold/10 p-3">
              <p className="text-[11px] font-bold uppercase tracking-wide text-[#8a6a1f]">
                {lang === "ne" ? "सह-सञ्चालक कोड" : "Co-host code"}
              </p>
              <div className="mt-1.5 flex items-center gap-2">
                <span className="qs-clock text-xl font-bold tracking-[0.2em] text-ink">{codes.cohost.code}</span>
                <button
                  type="button"
                  onClick={() => copy(codes.cohost.code, "cohost")}
                  className="rounded-full p-1.5 text-[#8a6a1f] hover:bg-gold/20"
                  aria-label="Copy co-host code"
                >
                  {copied === "cohost" ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />}
                </button>
              </div>
            </div>
            <div className="rounded-[12px] border border-border bg-card p-3">
              <p className="text-[11px] font-bold uppercase tracking-wide text-secondary-slate">
                {lang === "ne" ? "निर्णायक कोड" : "Judge code"}
              </p>
              <div className="mt-1.5 flex items-center gap-2">
                <span className="qs-clock text-xl font-bold tracking-[0.2em] text-ink">{codes.judge.code}</span>
                <button
                  type="button"
                  onClick={() => copy(codes.judge.code, "judge")}
                  className="rounded-full p-1.5 text-secondary-slate hover:bg-ivory"
                  aria-label="Copy judge code"
                >
                  {copied === "judge" ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />}
                </button>
              </div>
              <button
                type="button"
                onClick={() => copy(`${origin}/join?code=${codes.judge.code}`, "judgelink")}
                className="mt-2 flex items-center gap-1.5 text-[11px] font-semibold text-leaf underline-offset-2 hover:underline"
              >
                <Link2 size={11} aria-hidden />
                {copied === "judgelink"
                  ? (lang === "ne" ? "लिंक कपी भयो ✓" : "Link copied ✓")
                  : (lang === "ne" ? "निर्णायक डिभाइस लिंक कपी गर्नुहोस्" : "Copy judge device link")}
              </button>
            </div>
          </div>
        )}
      </section>

      {/* per-school device links */}
      <section className="overflow-x-auto rounded-[16px] border border-border bg-card">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
          <h3 className="font-editorial text-lg font-bold text-ink">
            {lang === "ne" ? "विद्यालय डिभाइस लिंक" : "School device links"}
          </h3>
          {codes && (
            <Button
              variant="outline" size="sm" className="h-8 rounded-[10px]"
              onClick={() => copy(
                codes.issued.map((c) => `${c.schoolCode}: ${origin}/join?code=${c.code}`).join("\n"),
                "alllinks"
              )}
            >
              <Copy size={12} aria-hidden />
              {copied === "alllinks"
                ? (lang === "ne" ? "सबै कपी भयो ✓" : "All copied ✓")
                : (lang === "ne" ? "सबै लिंक कपी" : "Copy all links")}
            </Button>
          )}
        </div>
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-secondary-slate">
              <th className="py-2.5 pl-4 pr-3 font-semibold">{lang === "ne" ? "विद्यालय" : "School"}</th>
              <th className="py-2.5 pr-3 font-semibold">{lang === "ne" ? "कोड" : "Code"}</th>
              <th className="py-2.5 pr-3 font-semibold">{lang === "ne" ? "स्थिति" : "Status"}</th>
              <th className="py-2.5 pr-4 font-semibold">{lang === "ne" ? "डिभाइस लिंक" : "Device link"}</th>
            </tr>
          </thead>
          <tbody>
            {schools.map((s) => {
              const code = codeOf(s.id)
              return (
                <tr key={s.id} className="border-b border-border/60">
                  <td className="py-2.5 pl-4 pr-3">
                    <span className="font-mono text-xs text-secondary-slate">{s.code}</span>{" "}
                    <span className="qs-wrap-anywhere">{s.name}</span>
                  </td>
                  <td className="py-2.5 pr-3 font-mono text-sm tracking-wider">
                    {code ?? "—"}
                  </td>
                  <td className="py-2.5 pr-3">
                    <Badge
                      variant="outline"
                      className={`rounded-full ${
                        s.pairStatus === "paired"
                          ? "border-leaf/30 bg-soft-green text-leaf"
                          : s.pairStatus === "requested"
                            ? "border-gold/40 bg-gold/10 text-[#8a6a1f]"
                            : "border-border bg-muted-sand text-secondary-slate"
                      }`}
                    >
                      {s.pairStatus === "paired"
                        ? (lang === "ne" ? "जडान" : "Joined")
                        : s.pairStatus === "requested"
                          ? (lang === "ne" ? "प्रतीक्षा" : "Waiting")
                          : (lang === "ne" ? "खाली" : "Empty")}
                    </Badge>
                  </td>
                  <td className="py-2.5 pr-4">
                    {code ? (
                      <div className="flex items-center gap-2">
                        <a
                          href={`/join?code=${code}`}
                          target="_blank"
                          rel="noreferrer"
                          className="font-semibold text-leaf underline-offset-2 hover:underline"
                        >
                          {lang === "ne" ? "यहाँ खोल्नुहोस्" : "Open here"} <ExternalLink size={10} className="inline" aria-hidden />
                        </a>
                        <button
                          type="button"
                          onClick={() => copy(`${origin}/join?code=${code}`, `link-${s.id}`)}
                          className="rounded-full p-1 text-secondary-slate hover:bg-ivory"
                          aria-label={`Copy device link for ${s.code}`}
                        >
                          {copied === `link-${s.id}` ? <Check size={13} className="text-leaf" aria-hidden /> : <Copy size={13} aria-hidden />}
                        </button>
                      </div>
                    ) : (
                      <span className="text-xs text-secondary-slate">
                        {lang === "ne" ? "माथि कोड जारी गर्नुहोस्" : "Issue codes above"}
                      </span>
                    )}
                  </td>
                </tr>
              )
            })}
            {schools.length === 0 && (
              <tr>
                <td colSpan={4} className="py-5 pl-4 text-sm text-secondary-slate">
                  {lang === "ne" ? "अझ कुनै विद्यालय थपिएको छैन।" : "No schools added yet."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </section>
    </div>
  )
}
