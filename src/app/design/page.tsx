"use client"

import { useState } from "react"
import { AppHeader, AppFooter, Brand, LanguageToggle } from "@/components/shell"
import { NextBatchBadge, StateDisabled, StatePending } from "@/components/states"
import { useLang } from "@/lib/client/hooks"
import { t } from "@/lib/i18n"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { ScrollArea } from "@/components/ui/scroll-area"
import {
  Home, Timer, Check, X, Hand, Eye, Ban, Forward, Undo2, Mic, Volume2, ImageIcon,
  Play, Pause, ListChecks, Building2, MonitorPlay, Trophy, ArrowRight, Clock, Flame,
} from "lucide-react"

/**
 * /design — clearly watermarked rehearsal design preview.
 * NO real accounts, NO multiplayer, NO persistence: static sample data only.
 * Official routes (/owner /host /lobby /display) hold the real flows.
 */

const SAMPLE_SCHOOLS = [
  { code: "GYAN-01", name: "Gyanodaya Secondary School", nameNp: "ज्ञानोदय माध्यमिक विद्यालय", paired: true, ready: true, online: true },
  { code: "BHASA-02", name: "Bhasa Vidya Niketan", nameNp: "भाषा विद्या निकेतन", paired: true, ready: true, online: true },
  { code: "EVERE-03", name: "Everest English Boarding School", nameNp: "एभरेस्ट इन्लिस बोर्डिङ स्कूल", paired: true, ready: false, online: false },
]

export default function DesignPreview() {
  const { lang } = useLang()
  const [screen, setScreen] = useState<"cockpit-normal" | "cockpit-quick" | "participant" | "audience">("cockpit-normal")

  return (
    <div className="flex min-h-screen flex-col bg-paper qs-watermark">
      <AppHeader>
        <Brand />
        <nav className="ml-auto flex items-center gap-3">
          <Badge className="border-gold/50 bg-gold/15 text-[#8a6a1f]" variant="outline">
            {lang === "ne" ? "साइटासिस डेमो — वास्तविक खाता होइन" : "Rehearsal demo — not real accounts"}
          </Badge>
          <LanguageToggle />
          <Button variant="outline" size="sm" className="rounded-[10px]" asChild>
            <a href="/"><Home aria-hidden /> {lang === "ne" ? "लगइन फर्कनुहोस्" : "Back to login"}</a>
          </Button>
        </nav>
      </AppHeader>

      <main className="mx-auto w-full min-w-0 max-w-[1280px] flex-1 px-4 py-8 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-leaf">
              {lang === "ne" ? "उत्पादन डिजाइन अवलोकन" : "Product design preview"}
            </p>
            <h1 className="font-editorial mt-1 text-3xl font-semibold text-ink">
              {lang === "ne" ? "हरेक स्क्रिनको डिजाइन" : "Every screen, designed"}
            </h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-secondary-slate">
              {lang === "ne"
                ? "नमूना तथ्याङ्कसहित स्थिर डिजाइन। वास्तविक प्रवाह आधिकारिक लगइन हुँदै चल्छ — यो डेमोले कुनै भूमिका दिँदैन।"
                : "Static screens with sample data. Real flows run through the official login — this demo grants no role."}
            </p>
          </div>
          <div className="flex gap-2 text-xs text-secondary-slate">
            <span className="rounded-full border border-border bg-ivory px-3 py-1">1366×768 ✓</span>
            <span className="rounded-full border border-border bg-ivory px-3 py-1">1280×720 ✓</span>
            <span className="rounded-full border border-border bg-ivory px-3 py-1">1920×1080 ✓</span>
          </div>
        </div>

        <Tabs value={screen} onValueChange={(v) => setScreen(v as typeof screen)} className="mt-6 min-w-0">
          <TabsList className="grid h-auto w-full grid-cols-2 gap-1 rounded-[12px] bg-muted-sand p-1 sm:inline-flex sm:w-fit sm:flex-nowrap sm:gap-0 sm:p-[3px] [&>button]:min-w-0 [&>button]:justify-center [&>button]:px-2 [&>button]:text-[11px] sm:[&>button]:text-sm">
            <TabsTrigger value="cockpit-normal" className="rounded-[10px]"><Timer aria-hidden /> Normal cockpit</TabsTrigger>
            <TabsTrigger value="cockpit-quick" className="rounded-[10px]"><Flame aria-hidden /> Quick cockpit</TabsTrigger>
            <TabsTrigger value="participant" className="rounded-[10px]"><Building2 aria-hidden /> Participant</TabsTrigger>
            <TabsTrigger value="audience" className="rounded-[10px]"><MonitorPlay aria-hidden /> Audience</TabsTrigger>
          </TabsList>

          <TabsContent value="cockpit-normal" className="mt-4 min-w-0 w-full">
            <NormalCockpit lang={lang} />
          </TabsContent>
          <TabsContent value="cockpit-quick" className="mt-4 min-w-0 w-full">
            <QuickCockpit lang={lang} />
          </TabsContent>
          <TabsContent value="participant" className="mt-4 min-w-0 w-full">
            <ParticipantScreens lang={lang} />
          </TabsContent>
          <TabsContent value="audience" className="mt-4 min-w-0 w-full">
            <AudienceBoard lang={lang} />
          </TabsContent>
        </Tabs>
      </main>

      <AppFooter />
    </div>
  )
}

/* ================================================================ NORMAL COCKPIT */

function NormalCockpit({ lang }: { lang: "en" | "ne" }) {
  const [tiles, setTiles] = useState<{ n: number; cat: string; used: boolean }[]>(
    Array.from({ length: 12 }, (_, i) => ({ n: i + 1, cat: ["Geography", "History", "Science", "Culture"][i % 4], used: i < 3 }))
  )
  const [seconds, setSeconds] = useState(24)
  const [revealed, setRevealed] = useState(false)

  return (
    <div className="w-full min-w-0 rounded-[18px] border border-border bg-card p-4 qs-card-shadow sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-ink">
          {lang === "ne" ? "सामान्य क्विज — सञ्चालक ककपिट" : "Normal Quiz — host cockpit"}
        </h3>
        <div className="flex items-center gap-2 text-xs text-secondary-slate">
          <Badge variant="outline" className="rounded-full border-leaf/30 bg-soft-green text-leaf">running · rev 41</Badge>
          <NextBatchBadge label="engine — Batch 02" />
        </div>
      </div>

      {/* three-panel cockpit: no scroll for critical actions */}
      <div className="grid min-w-0 gap-4 lg:grid-cols-[240px_1fr_280px]">
        {/* LEFT: schools / turn / section */}
        <aside className="min-w-0 rounded-[14px] border border-border bg-ivory p-3">
          <p className="text-[11px] font-bold uppercase tracking-wide text-secondary-slate">
            {lang === "ne" ? "विद्यालय / पालो" : "Schools / turn"}
          </p>
          <ul className="mt-2 space-y-1.5">
            {SAMPLE_SCHOOLS.map((s, i) => (
              <li
                key={s.code}
                className={`flex items-center justify-between gap-2 rounded-[10px] px-2.5 py-2 text-xs ${
                  i === 0 ? "border border-leaf/40 bg-soft-green font-bold text-ink" : "text-secondary-slate"
                }`}
              >
                <span className="qs-wrap-anywhere truncate">{s.code}</span>
                {i === 0 && <Mic size={13} className="shrink-0 text-leaf" aria-hidden />}
                {i !== 0 && <span className="text-[10px]">{i === 1 ? "next" : "—"}</span>}
              </li>
            ))}
          </ul>
          <div className="mt-3 border-t border-border pt-3">
            <p className="text-[11px] font-bold uppercase tracking-wide text-secondary-slate">
              {lang === "ne" ? "सेक्सन बोर्ड" : "Category board"}
            </p>
            <div className="mt-2 grid grid-cols-3 gap-1.5">
              {tiles.map((tl) => (
                <button
                  key={tl.n}
                  onClick={() => setTiles(tiles.map((x) => (x.n === tl.n ? { ...x, used: true } : x)))}
                  className={`qs-clock qs-transition flex h-11 flex-col items-center justify-center rounded-[10px] border text-sm font-bold ${
                    tl.used ? "border-border bg-muted-sand text-secondary-slate/40 line-through" : "border-leaf/30 bg-soft-green text-leaf hover:bg-leaf hover:text-ivory"
                  }`}
                  aria-label={`Tile ${tl.n}: ${tl.cat}`}
                >
                  {tl.n}
                </button>
              ))}
            </div>
            <p className="mt-2 text-[10px] leading-4 text-secondary-slate">
              {lang === "ne" ? "छुपाइएका नम्बर टायल — नियमले दिए सम्म मात्र" : "Concealed numbered tiles — only when rules allow"}
            </p>
          </div>
        </aside>

        {/* CENTER: question + clock */}
        <section className="min-w-0 flex flex-col rounded-[14px] border border-border bg-ivory p-5">
          <div className="flex items-center justify-between gap-3">
            <Badge variant="outline" className="rounded-full border-gold/40 bg-gold/10 text-[#8a6a1f]">Geography · 10 pts</Badge>
            <div className="qs-clock flex items-baseline gap-1 rounded-[12px] border border-leaf/30 bg-soft-green px-4 py-1.5 text-3xl font-bold text-leaf">
              0:{String(seconds).padStart(2, "0")}
            </div>
          </div>
          <div className="mt-4 flex flex-1 flex-col items-center justify-center text-center">
            <p className="max-w-2xl text-xl font-semibold leading-relaxed text-ink qs-wrap-anywhere sm:text-2xl">
              Which mountain is the highest in Nepal and the world?
            </p>
            <p className="font-np mt-3 max-w-xl text-lg text-secondary-slate qs-wrap-anywhere">
              नेपाल र संसारको सबैभन्दा अग्लो हिमाल कुन हो?
            </p>
            {/* media preview */}
            <div className="mt-5 flex w-full max-w-md items-center justify-center gap-3 rounded-[12px] border border-dashed border-border bg-card p-4">
              <ImageIcon className="text-secondary-slate/60" size={28} aria-hidden />
              <div className="flex-1 text-left">
                <p className="text-xs font-semibold text-ink">everest.svg — image</p>
                <p className="text-[11px] text-secondary-slate">The Himalayan range — identify the highest peak.</p>
              </div>
              <Button size="sm" variant="outline" className="rounded-[10px]"><Play aria-hidden /> {lang === "ne" ? "चलाउनु" : "Play"}</Button>
            </div>
          </div>
          {/* judge recommendation strip */}
          <div className="mt-4 flex items-center justify-between gap-3 rounded-[10px] border border-border bg-soft-green/40 px-3 py-2 text-xs">
            <span className="font-semibold text-leaf">
              {lang === "ne" ? "निर्णायक सिफारिस: उत्तर मिल्यो" : "Judge recommends: answer matches"}
            </span>
            <span className="text-secondary-slate">{lang === "ne" ? "निर्णायकसँग प्रवाह नियन्त्रण छैन" : "Judge has no flow controls"}</span>
          </div>
        </section>

        {/* RIGHT: private expected answer + actions */}
        <aside className="min-w-0 flex flex-col rounded-[14px] border border-leaf/30 bg-ivory p-4">
          <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-leaf">
            <Eye size={12} aria-hidden /> {lang === "ne" ? "निजी अपेक्षित उत्तर" : "Private expected answer"}
          </p>
          <div className="mt-2 rounded-[10px] bg-soft-green/60 p-3">
            <p className="text-sm font-bold text-ink">Mount Everest (Sagarmatha)</p>
            <p className="font-np mt-1 text-sm text-secondary-slate">सगरमाथा</p>
          </div>
          <p className="mt-2 text-[10px] leading-4 text-secondary-slate">
            {lang === "ne"
              ? "यो प्यानल सञ्चालक/निर्णायकलाई मात्र; प्रसारण कहिल्यै हुँदैन।"
              : "This panel is host/judge only; never broadcast."}
          </p>

          <div className="mt-3 border-t border-border pt-3">
            <p className="text-[11px] font-bold uppercase tracking-wide text-secondary-slate">
              {lang === "ne" ? "भिन्न उत्तर" : "Variants"}
            </p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {["Sagarmatha", "Everest", "सगरमाथा"].map((v) => (
                <span key={v} className="rounded-full border border-border bg-card px-2 py-0.5 text-[11px]">{v}</span>
              ))}
            </div>
          </div>

          <div className="mt-3 border-t border-border pt-3">
            <p className="text-[11px] font-bold uppercase tracking-wide text-secondary-slate">
              {lang === "ne" ? "पास अङ्क" : "Pass score"}
            </p>
            <div className="mt-1"><StateDisabled label={t(lang, "notDecided")} reason={lang === "ne" ? "सूत्र स्वीकृति बाँकी" : "formula pending"} /></div>
          </div>

          {/* actions — always visible, no scroll */}
          <div className="mt-auto grid grid-cols-2 gap-2 pt-4">
            <Button className="rounded-[10px] bg-leaf hover:bg-leaf/90"><Check aria-hidden /> Correct</Button>
            <Button variant="outline" className="rounded-[10px] border-destructive/40 text-destructive hover:bg-destructive/10"><X aria-hidden /> Incorrect</Button>
            <Button variant="outline" className="rounded-[10px]"><Hand aria-hidden /> Pass</Button>
            <Button variant="outline" className="rounded-[10px]"><Clock aria-hidden /> Timeout</Button>
            <Button variant="outline" className="rounded-[10px]"><Ban aria-hidden /> Void</Button>
            <Button variant="outline" className="rounded-[10px]" onClick={() => setSeconds((s) => Math.max(0, s - 5))}>
              <Undo2 aria-hidden /> −5s
            </Button>
            <Button
              variant={revealed ? "secondary" : "default"}
              className={`col-span-2 rounded-[10px] ${revealed ? "" : "bg-gold text-ink hover:bg-gold/90"}`}
              onClick={() => setRevealed(!revealed)}
            >
              <Eye aria-hidden /> {revealed ? (lang === "ne" ? "उत्तर देखाइयो" : "Answer revealed") : lang === "ne" ? "उत्तर प्रकाशन" : "Reveal answer"}
            </Button>
            <Button className="col-span-2 rounded-[10px]"><Forward aria-hidden /> Next turn →</Button>
          </div>
        </aside>
      </div>

      {/* audit drawer (collapsed) */}
      <details className="mt-3 rounded-[12px] border border-border bg-ivory px-4 py-2.5 text-xs">
        <summary className="cursor-pointer font-semibold text-secondary-slate">
          {lang === "ne" ? "अडिट दराज (खुल्ने)" : "Audit drawer (collapsed)"}
        </summary>
        <ul className="mt-2 space-y-1 text-secondary-slate">
          <li>12:41:03 host1 Correct GYAN-01 +10</li>
          <li>12:40:47 host1 Reveal BHASA-02</li>
          <li>12:40:12 judge1 recommend: partial match</li>
        </ul>
      </details>
    </div>
  )
}

/* ================================================================ QUICK COCKPIT */

function QuickCockpit({ lang }: { lang: "en" | "ne" }) {
  return (
    <div className="w-full min-w-0 rounded-[18px] border border-border bg-card p-4 qs-card-shadow sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-ink">
          {lang === "ne" ? "छिटो प्रश्न — सञ्चालक ककपिट" : "Quick Fire — host cockpit"}
        </h3>
        <div className="flex items-center gap-2">
          <Badge variant="outline" className="rounded-full border-gold/40 bg-gold/10 text-[#8a6a1f]">20s / 120s</Badge>
          <NextBatchBadge label="engine — Batch 03" />
        </div>
      </div>

      <div className="grid min-w-0 gap-4 lg:grid-cols-[1fr_300px]">
        {/* aggregate progress — no private answer broadcast */}
        <section className="min-w-0 rounded-[14px] border border-border bg-ivory p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm font-bold text-ink">
              {lang === "ne" ? "समग्र प्रगति" : "Aggregate progress"}
            </p>
            <div className="qs-clock flex items-baseline gap-2 rounded-[12px] border border-gold/40 bg-gold/10 px-4 py-1.5 text-2xl font-bold text-[#8a6a1f]">
              1:47 <span className="text-xs font-semibold">/ 2:00</span>
            </div>
          </div>
          <p className="mt-1 text-xs text-secondary-slate">
            {lang === "ne"
              ? "निजी उत्तर कहिल्यी प्रसारण हुँदैन — सञ्चालकले समग्र प्रगति मात्र देख्छ।"
              : "No private answer broadcast — the host sees aggregate progress only."}
          </p>

          <div className="mt-4 space-y-3">
            {SAMPLE_SCHOOLS.map((s, i) => (
              <div key={s.code} className="rounded-[12px] border border-border bg-card p-3">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-bold text-ink">{s.code}</span>
                  <span className="text-secondary-slate">
                    {lang === "ne" ? "प्रश्न" : "Q"} {i + 3}/5 · {["answering", "committed", "waiting"][i]}
                  </span>
                </div>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-muted-sand">
                  <div
                    className={`h-full rounded-full ${i === 0 ? "bg-leaf" : i === 1 ? "bg-gold" : "bg-secondary-slate/40"}`}
                    style={{ width: `${[60, 100, 20][i]}%` }}
                  />
                </div>
              </div>
            ))}
          </div>

          <div className="mt-4 flex flex-wrap gap-2">
            <Button className="rounded-[10px]"><Play aria-hidden /> {lang === "ne" ? "सेट सुरु" : "Start set"}</Button>
            <Button variant="outline" className="rounded-[10px]"><Pause aria-hidden /> {t(lang, "pause")}</Button>
            <Button variant="outline" className="rounded-[10px]"><Forward aria-hidden /> {lang === "ne" ? "अर्को सेट" : "Next set"}</Button>
          </div>
        </section>

        {/* set config panel */}
        <aside className="min-w-0 rounded-[14px] border border-border bg-ivory p-4">
          <p className="text-[11px] font-bold uppercase tracking-wide text-secondary-slate">
            {lang === "ne" ? "सेट कन्फिगरेसन" : "Set configuration"}
          </p>
          <dl className="mt-3 space-y-2 text-xs">
            <div className="flex justify-between border-b border-border/70 pb-1.5">
              <dt className="text-secondary-slate">{lang === "ne" ? "प्रश्न समय" : "Question time"}</dt>
              <dd className="qs-clock font-bold text-ink">20s</dd>
            </div>
            <div className="flex justify-between border-b border-border/70 pb-1.5">
              <dt className="text-secondary-slate">{lang === "ne" ? "सेट समय" : "Set time"}</dt>
              <dd className="qs-clock font-bold text-ink">120s</dd>
            </div>
            <div className="flex justify-between border-b border-border/70 pb-1.5">
              <dt className="text-secondary-slate">{lang === "ne" ? "पास" : "Pass"}</dt>
              <dd className="font-bold text-ink">{lang === "ne" ? "छुट्टै बटन" : "separate button"}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-secondary-slate">{lang === "ne" ? "फर्केर हेर्ने" : "Back / live feedback"}</dt>
              <dd className="font-bold text-destructive">{lang === "ne" ? "छैन" : "none"}</dd>
            </div>
          </dl>
          <div className="mt-4 rounded-[10px] border border-dashed border-border bg-card p-3 text-[11px] leading-4 text-secondary-slate">
            {lang === "ne"
              ? "एकल-क्लिक प्रतिबद्धता; कुनै फर्केर हेर्ने वा तत्काल प्रतिक्रिया छैन।"
              : "Single-click commit; no back navigation, no live feedback."}
          </div>
        </aside>
      </div>
    </div>
  )
}

/* ================================================================ PARTICIPANT SCREENS */

function ParticipantScreens({ lang }: { lang: "en" | "ne" }) {
  return (
    <div className="space-y-5">
      <div className="min-w-0 rounded-[18px] border border-border bg-card p-5 qs-card-shadow">
        <h3 className="text-sm font-bold text-ink">{lang === "ne" ? "सहभागी स्क्रिनहरू" : "Participant screens"}</h3>
        <p className="mt-1 text-xs text-secondary-slate">
          {lang === "ne"
            ? "विद्यालय पहिचान, जोडा अवस्था, तयारी — भविष्यको प्रश्न वा कुञ्जी कहिल्यै देखिँदैन।"
            : "School identity, pairing status, ready — future questions or keys never appear."}
        </p>
        <div className="mt-4 grid min-w-0 gap-4 lg:grid-cols-3">
          {/* selection screen */}
          <div className="rounded-[14px] border border-border bg-ivory p-4">
            <p className="text-[11px] font-bold uppercase tracking-wide text-leaf">
              {lang === "ne" ? "विषय/टायल छनोट (योग्य विद्यालय मात्र)" : "Category/tile select (eligible school only)"}
            </p>
            <p className="mt-2 text-xs text-secondary-slate">Gyanodaya — your turn</p>
            <div className="mt-3 grid grid-cols-4 gap-1.5">
              {Array.from({ length: 8 }, (_, i) => (
                <span
                  key={i}
                  className={`qs-clock flex h-10 items-center justify-center rounded-[10px] border text-sm font-bold ${
                    i < 2 ? "border-border bg-muted-sand text-secondary-slate/40 line-through" : "border-leaf/30 bg-soft-green text-leaf"
                  }`}
                >
                  {i + 1}
                </span>
              ))}
            </div>
            <p className="mt-2 text-[10px] text-secondary-slate">{lang === "ne" ? "अरू विद्यालयले 'प्रतीक्षामा' देख्छन्" : "Other schools see “waiting”"}</p>
          </div>

          {/* question screen */}
          <div className="rounded-[14px] border border-leaf/30 bg-ivory p-4">
            <p className="text-[11px] font-bold uppercase tracking-wide text-leaf">
              {lang === "ne" ? "प्रश्न स्क्रिन" : "Question screen"}
            </p>
            <p className="mt-2 text-xs font-semibold text-ink">GYAN-01 · Geography · 10 pts</p>
            <p className="mt-2 text-sm font-semibold leading-relaxed text-ink qs-wrap-anywhere">
              Which mountain is the highest in Nepal and the world?
            </p>
            <p className="font-np mt-1 text-sm text-secondary-slate qs-wrap-anywhere">नेपाल र संसारको सबैभन्दा अग्लो हिमाल कुन हो?</p>
            <div className="mt-3 flex items-center justify-between">
              <span className="qs-clock rounded-[10px] bg-soft-green px-3 py-1 text-xl font-bold text-leaf">0:24</span>
              <span className="rounded-full border border-leaf/30 bg-soft-green px-3 py-1 text-[11px] font-bold text-leaf">
                {lang === "ne" ? "आवाजमा उत्तर दिनुहोस्" : "Answer verbally"}
              </span>
            </div>
          </div>

          {/* quick fire screen */}
          <div className="rounded-[14px] border border-gold/40 bg-ivory p-4">
            <p className="flex items-center gap-1 text-[11px] font-bold uppercase tracking-wide text-[#8a6a1f]">
              <Flame size={12} aria-hidden /> {lang === "ne" ? "छिटो प्रश्न — एमसीक्यू" : "Quick Fire — MCQ"}
            </p>
            <div className="mt-2 flex items-center justify-between text-xs text-secondary-slate">
              <span>{lang === "ne" ? "प्रश्न ३/५" : "Question 3/5"}</span>
              <span className="qs-clock font-bold text-[#8a6a1f]">0:14</span>
            </div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted-sand">
              <div className="h-full w-[60%] rounded-full bg-gold" />
            </div>
            <p className="mt-3 text-sm font-semibold leading-snug text-ink qs-wrap-anywhere">
              How many provinces does Nepal have?
            </p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              {["5", "6", "7", "8"].map((o, i) => (
                <button
                  key={o}
                  className={`rounded-[10px] border px-3 py-2.5 text-sm font-bold qs-transition ${
                    i === 2 ? "border-leaf bg-leaf text-ivory" : "border-border bg-card text-ink hover:border-leaf/40"
                  }`}
                >
                  {String.fromCharCode(65 + i)}. {o}
                </button>
              ))}
            </div>
            <div className="mt-2.5 flex gap-2">
              <Button size="sm" variant="outline" className="flex-1 rounded-[10px]"><Hand aria-hidden /> Pass</Button>
              <Button size="sm" className="flex-1 rounded-[10px]"><Check aria-hidden /> {lang === "ne" ? "पक्का" : "Commit"}</Button>
            </div>
            <p className="mt-2 text-[10px] text-secondary-slate">
              {lang === "ne" ? "एकल-क्लिक; फर्कन वा प्रतिक्रिया छैन" : "single click; no back, no feedback"}
            </p>
          </div>
        </div>

        {/* state strip */}
        <div className="mt-4 flex flex-wrap items-center gap-2 rounded-[12px] bg-muted-sand/60 px-4 py-3 text-xs">
          <span className="font-bold text-secondary-slate">{lang === "ne" ? "अवस्थाहरू:" : "States:"}</span>
          {[
            lang === "ne" ? "पुनःजडान" : "reconnect",
            lang === "ne" ? "समय सकियो" : "time-expired",
            lang === "ne" ? "पूरा भयो" : "completed",
            lang === "ne" ? "विश्राम" : "intermission",
            lang === "ne" ? "अप्रकाशित नतिजा" : "unreleased results",
            lang === "ne" ? "प्रकाशन" : "release",
          ].map((s) => (
            <span key={s} className="rounded-full border border-border bg-ivory px-2.5 py-1 font-semibold text-secondary-slate">{s}</span>
          ))}
          <NextBatchBadge label={lang === "ne" ? "सबै अवस्था प्रवाह — चरण ०२/०३" : "full state flows — Batch 02/03"} />
        </div>
      </div>
    </div>
  )
}

/* ================================================================ AUDIENCE BOARD */

function AudienceBoard({ lang }: { lang: "en" | "ne" }) {
  return (
    <div className="w-full min-w-0 overflow-hidden rounded-[18px] border border-border bg-ink p-5 text-ivory qs-card-shadow">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-ivory">{lang === "ne" ? "सार्वजनिक प्रदर्शन — १६:९" : "Public display — 16:9"}</h3>
        <span className="rounded-full border border-gold/40 bg-gold/10 px-2.5 py-0.5 text-[11px] font-bold text-gold">
          {lang === "ne" ? "सञ्चालकको निजी टिपोट कहिल्यै देखाइने छैन" : "never mirrors host private notes"}
        </span>
      </div>

      <div className="rounded-[14px] border border-ivory/15 bg-ivory/5 p-6">
        <div className="flex items-center justify-between">
          <span className="rounded-full bg-leaf px-4 py-1 text-xs font-bold">Geography · Q4</span>
          <span className="qs-clock text-3xl font-bold">0:18</span>
        </div>
        <div className="mt-8 text-center">
          <p className="font-editorial text-2xl font-semibold leading-snug qs-wrap-anywhere lg:text-3xl">
            Which lake in Nepal is the deepest in the country?
          </p>
          <p className="font-np mt-3 text-lg text-ivory/70 qs-wrap-anywhere">नेपालको सबैभन्दा गहिरो ताल कुन हो?</p>
          <div className="mx-auto mt-6 flex h-32 w-full max-w-lg items-center justify-center rounded-[12px] border border-dashed border-ivory/25">
            <ImageIcon className="text-ivory/40" size={40} aria-hidden />
            <span className="ml-3 text-sm text-ivory/50">phoksundo.svg</span>
          </div>
        </div>
        <div className="mt-8 grid gap-3 sm:grid-cols-3">
          <div className="rounded-[12px] border border-gold/40 bg-gold/10 px-4 py-2.5 text-center">
            <p className="text-[10px] font-bold uppercase tracking-wide text-gold">{lang === "ne" ? "अहिले उत्तर दिँदै" : "Now answering"}</p>
            <p className="mt-0.5 text-sm font-bold">BHASA-02</p>
          </div>
          <div className="rounded-[12px] border border-ivory/15 bg-ivory/5 px-4 py-2.5 text-center">
            <p className="text-[10px] font-bold uppercase tracking-wide text-ivory/60">{lang === "ne" ? "विषय बोर्ड" : "Category board"}</p>
            <p className="mt-0.5 text-sm font-bold">Geography · History · Science · Culture</p>
          </div>
          <div className="rounded-[12px] border border-ivory/15 bg-ivory/5 px-4 py-2.5 text-center">
            <p className="text-[10px] font-bold uppercase tracking-wide text-ivory/60">{lang === "ne" ? "हालको मोड्युल" : "Current module"}</p>
            <p className="mt-0.5 text-sm font-bold">{lang === "ne" ? "सामान्य क्विज" : "Normal Quiz"}</p>
          </div>
        </div>
        <div className="mt-5 flex flex-wrap items-center gap-2 text-xs text-ivory/60">
          <Volume2 size={14} aria-hidden />
          {lang === "ne"
            ? "अडियो/भिडियो सञ्चालक-नियन्त्रित; उत्तर प्रकाशन सबै पास सकिएपछि मात्र।"
            : "Host-controlled audio/video; answer reveal only after all passes."}
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px] text-ivory/60">
        <ListChecks size={13} aria-hidden />
        {lang === "ne" ? "लबी · विषय बोर्ड · प्रश्न · टाइमर · प्रगति · विश्राम · लिडरबोर्ड · विजेता" : "lobby · category board · question · timer · progress · intermission · leaderboard · winners"}
        <NextBatchBadge label={lang === "ne" ? "एचडीएमआई विस्तारित प्रदर्शन — पछि" : "HDMI extended display — later"} />
      </div>
    </div>
  )
}
