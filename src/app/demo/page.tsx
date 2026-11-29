"use client"

import { useRef, useState } from "react"
import { AppHeader, AppFooter, Brand, LanguageToggle } from "@/components/shell"
import { useLang } from "@/lib/client/hooks"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import {
  BookOpenCheck, CirclePlay, Clapperboard, Code2, Download, Film, Languages,
  MonitorPlay, Play, School, Rocket, ShieldCheck, Timer, Trophy, Zap,
} from "lucide-react"

// ============================================================================
// /demo — the REAL-FOOTAGE full-system walkthrough of QuizSchool.
// One continuous story, recorded from the actual product (localhost:3000,
// event DEMO-LIVE-1): public page → staff sign-in → console tour → owner
// approval → prepare/lobby → big screen → a school joins → start → normal
// quiz with verdicts + passing → rapid fire → released results → finish +
// runtime summary → sign-out safety.
//
// The classic three-pane SIMULATION still lives at /demo/classic (source
// kept intact); the interactive DEVELOPER GUIDE (what happens behind every
// click) is served next to this video.
// ============================================================================

const VIDEO_SRC = "/demo/quizschool-demo-walkthrough.mp4"
const VIDEO_BYTES = "7.0 MB · 1280×720 · H.264 · 7 min 18 s"

interface Chapter {
  t: number // start seconds
  icon: React.ReactNode
  en: string
  ne: string
}

const CHAPTERS: Chapter[] = [
  { t: 0, icon: <MonitorPlay size={14} aria-hidden />, en: "The public page", ne: "सार्वजनिक पृष्ठ" },
  { t: 19, icon: <School size={14} aria-hidden />, en: "Staff sign-in", ne: "कर्मचारी साइन-इन" },
  { t: 30, icon: <BookOpenCheck size={14} aria-hidden />, en: "Console tour — checklist, roster, rulebooks", ne: "कन्सोल भ्रमण" },
  { t: 58, icon: <ShieldCheck size={14} aria-hidden />, en: "The owner seals the rulebooks + approvals", ne: "स्वामीको स्वीकृति" },
  { t: 89, icon: <Rocket size={14} aria-hidden />, en: "Prepare & open the lobby", ne: "तयारी र लबी" },
  { t: 108, icon: <MonitorPlay size={14} aria-hidden />, en: "The big screen (projector)", ne: "ठूलो स्क्रिन" },
  { t: 117, icon: <School size={14} aria-hidden />, en: "A school joins — fill board & desk", ne: "विद्यालय सामेल" },
  { t: 141, icon: <Play size={14} aria-hidden />, en: "Start — round cards, ask question", ne: "सुरु — राउन्ड कार्ड" },
  { t: 182, icon: <School size={14} aria-hidden />, en: "On the participant desk", ne: "सहभागी डेस्कमा" },
  { t: 196, icon: <Timer size={14} aria-hidden />, en: "Verdicts, passing, round 2", ne: "निर्णय र पास" },
  { t: 273, icon: <Zap size={14} aria-hidden />, en: "Rapid Fire — on the desk", ne: "र्‍यापिड — डेस्कमा" },
  { t: 301, icon: <Zap size={14} aria-hidden />, en: "Rapid Fire — host closes the set", ne: "र्‍यापिड — सञ्चालक" },
  { t: 360, icon: <Trophy size={14} aria-hidden />, en: "Released results — public view", ne: "प्रकाशित नतिजा" },
  { t: 370, icon: <Trophy size={14} aria-hidden />, en: "Finish + runtime summary", ne: "समाप्ति र सारांश" },
  { t: 415, icon: <ShieldCheck size={14} aria-hidden />, en: "Sign-out safety + outro", ne: "सुरक्षित साइन-आउट" },
]

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`

export default function DemoPage() {
  const { lang, setLang } = useLang()
  const videoRef = useRef<HTMLVideoElement>(null)
  const [current, setCurrent] = useState(-1)

  const seek = (t: number) => {
    const v = videoRef.current
    if (!v) return
    v.currentTime = t
    void v.play().catch(() => {})
  }

  return (
    <div className="flex min-h-screen flex-col bg-paper">
      <AppHeader connected>
        <Brand />
        <nav className="ml-auto flex items-center gap-3">
          <LanguageToggle />
        </nav>
      </AppHeader>

      <main className="mx-auto w-full max-w-[1080px] flex-1 px-4 py-6 sm:px-6">
        {/* header line */}
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0">
            <h1 className="font-editorial text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
              {lang === "ne" ? "पूरा प्रणालीको वास्तविक डेमो" : "The full system — real footage"}
            </h1>
            <p className="mt-1 max-w-2xl text-sm leading-6 text-secondary-slate">
              {lang === "ne"
                ? "वास्तविक उत्पादनबाटै रेकर्ड गरिएको एक सत्य घटनाको यात्रा — सार्वजनिक पृष्ठदेखि साइन-आउट सुरक्षासम्म।"
                : "One true event, recorded from the running product itself — from the public page all the way to sign-out safety."}
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-leaf/30 bg-soft-green px-3 py-1 text-[11px] font-bold text-leaf">
            <Film size={13} aria-hidden />
            {VIDEO_BYTES}
          </span>
        </div>

        {/* the player */}
        <div className="mt-4 overflow-hidden rounded-[18px] border border-border bg-card qs-card-shadow">
          <video
            ref={videoRef}
            className="aspect-video w-full bg-ink"
            src={VIDEO_SRC}
            poster="/demo/demo-poster.jpg"
            controls
            playsInline
            preload="metadata"
            aria-label={lang === "ne" ? "क्विजस्कुल पूरा प्रणालीको डेमो भिडियो" : "QuizSchool full-system demo video"}
            onTimeUpdate={(e) => {
              const t = e.currentTarget.currentTime
              let idx = -1
              for (let i = 0; i < CHAPTERS.length; i++) if (t >= CHAPTERS[i].t) idx = i
              setCurrent(idx)
            }}
          />
        </div>

        {/* action row */}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button asChild size="sm" className="rounded-[10px]">
            <a href={VIDEO_SRC} download="quizschool-demo-walkthrough.mp4">
              <Download aria-hidden /> {lang === "ne" ? "भिडियो डाउनलोड" : "Download the video"}
            </a>
          </Button>
          <Button asChild size="sm" variant="outline" className="rounded-[10px]">
            <a href="/demo/quizschooldocs.html" target="_blank" rel="noreferrer">
              <Code2 aria-hidden /> {lang === "ne" ? "विकासकर्ता गाइड (quizschooldocs)" : "Developer guide (quizschooldocs)"}
            </a>
          </Button>
          <Button asChild size="sm" variant="outline" className="rounded-[10px]">
            <a href="/demo/classic" target="_blank" rel="noreferrer">
              <Clapperboard aria-hidden /> {lang === "ne" ? "पुरानो सिमुलेशन" : "Classic simulation"}
            </a>
          </Button>
          <p className="ml-auto text-[11px] text-secondary-slate">
            {lang === "ne" ? "दृश्य छानेर सिधै त्यहीँ जानुहोस्" : "Pick a chapter to jump straight to it"}
          </p>
        </div>

        {/* chapters */}
        <ol className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3" aria-label={lang === "ne" ? "दृश्य सूची" : "Chapters"}>
          {CHAPTERS.map((c, i) => (
            <li key={c.t}>
              <button
                type="button"
                onClick={() => seek(c.t)}
                aria-current={i === current ? "true" : undefined}
                className={cn(
                  "qs-transition flex w-full items-center gap-2.5 rounded-[12px] border px-3 py-2.5 text-left",
                  i === current
                    ? "border-leaf bg-soft-green shadow-[0_0_0_3px_rgba(62,125,90,0.15)]"
                    : "border-border bg-card hover:border-leaf/50 hover:bg-soft-green/50"
                )}
              >
                <span
                  className={cn(
                    "flex h-7 w-7 shrink-0 items-center justify-center rounded-[8px]",
                    i === current ? "bg-leaf text-ivory" : "bg-ivory text-leaf"
                  )}
                >
                  {c.icon}
                </span>
                <span className="min-w-0 flex-1">
                  <span className={cn("block truncate text-[13px] font-semibold", i === current ? "text-ink" : "text-ink/90")}>
                    {lang === "ne" ? c.ne : c.en}
                  </span>
                  <span className="qs-clock block text-[10.5px] font-bold text-secondary-slate">
                    {lang === "ne" ? "दृश्य" : "Chapter"} {i + 1} · {fmt(c.t)}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ol>

        {/* companion cards */}
        <div className="mt-6 grid gap-4 md:grid-cols-2">
          <section className="rounded-[16px] border border-border bg-card p-5 qs-card-shadow">
            <h2 className="flex items-center gap-2 text-sm font-bold text-ink">
              <Code2 size={15} className="text-leaf" aria-hidden />
              {lang === "ne" ? "विकासकर्ताका लागि — पर्दा पछाडि के चल्छ" : "For developers — what happens behind the screens"}
            </h2>
            <p className="mt-1.5 text-xs leading-5 text-secondary-slate">
              {lang === "ne"
                ? "सिनेमाटिक आर्किटेक्चर वाकथ्रु, ३३ क्रिया→निष्पादन प्रवाह, स्रोत नक्सा, त्रुटि क्याटलग र अनबोर्डिङ — सबै एउटै इन्टरएक्टिभ गाइडमा।"
                : "A cinematic architecture walkthrough, 33 action→execution flows, the source map, the failure catalog and onboarding — one interactive guide."}
            </p>
            <Button asChild size="sm" variant="outline" className="mt-3 rounded-[10px]">
              <a href="/demo/quizschooldocs.html" target="_blank" rel="noreferrer">
                {lang === "ne" ? "गाइड खोल्नुहोस्" : "Open quizschooldocs"}
              </a>
            </Button>
          </section>
          <section className="rounded-[16px] border border-border bg-card p-5 qs-card-shadow">
            <h2 className="flex items-center gap-2 text-sm font-bold text-ink">
              <CirclePlay size={15} className="text-leaf" aria-hidden />
              {lang === "ne" ? "पुरानो तीन-प्यान सिमुलेशन" : "The classic three-pane simulation"}
            </h2>
            <p className="mt-1.5 text-xs leading-5 text-secondary-slate">
              {lang === "ne"
                ? "यो भिडियो भन्दा अघिको आत्म-चालित सिमुलेशन — तीन सतह एउटै घडीले चलाउँछन्। स्रोत सुरक्षित छ।"
                : "The self-running simulation that preceded this video — three surfaces driven by one clock. The source is kept intact."}
            </p>
            <Button asChild size="sm" variant="outline" className="mt-3 rounded-[10px]">
              <a href="/demo/classic" target="_blank" rel="noreferrer">
                {lang === "ne" ? "सिमुलेशन हेर्नुहोस्" : "Watch the simulation"}
              </a>
            </Button>
          </section>
        </div>

        <p className="mt-5 text-center text-[11px] leading-4 text-secondary-slate">
          {lang === "ne"
            ? "यो डेमो DEMO-LIVE-1 भनिने एउटै वास्तविक कार्यक्रमबाट रेकर्ड गरिएको हो — कुनै कागजात वा अभिनय छैन।"
            : "Recorded as one real event (DEMO-LIVE-1) on the live build — no staging, no acting, no mock data."}
        </p>
      </main>

      <AppFooter />
    </div>
  )
}
