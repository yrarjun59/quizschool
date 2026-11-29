"use client"

// ============================================================================
// /demo/classic — the ORIGINAL self-running simulation (kept as a companion
// to the new real-footage demo at /demo). 100% client-side mock data:
// Three panes (public display · participant desk · host cockpit) act out a
// complete event story driven by ONE requestAnimationFrame timeline clock.
//
// This page is 100% client-side mock data: no fetch, no API routes, no
// sessions, no database. It must never add load to the server.
// ============================================================================

import { useLang } from "@/lib/client/hooks"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import {
  Languages, MonitorPlay, Pause, Play, RotateCcw, School, Rocket, ShieldCheck, SkipForward, Sparkles,
} from "lucide-react"
import { AppFooter, Brand } from "@/components/shell"
import { DEMO_CSS } from "@/components/demo/demo-css"
import { SCENES, TOTAL_MS, type PaneProps } from "@/components/demo/data"
import { useDemoClock } from "@/components/demo/use-demo-clock"
import { PublicPane } from "@/components/demo/public-pane"
import { ParticipantPane } from "@/components/demo/participant-pane"
import { HostPane } from "@/components/demo/host-pane"

export default function ClassicDemoPage() {
  const { lang, setLang } = useLang()
  const clock = useDemoClock()
  const scene = SCENES[clock.sceneIndex]

  const paneProps: PaneProps = {
    sceneId: scene.id,
    sceneN: scene.n,
    p: clock.sceneProgress,
    elapsed: clock.elapsed,
    lang,
  }

  const handlePlayPause = () => {
    if (clock.reducedMotion) clock.step()
    else clock.toggle()
  }

  return (
    <div className="qs-arena flex min-h-screen flex-col overflow-hidden bg-[#071225] text-ivory">
      <style dangerouslySetInnerHTML={{ __html: DEMO_CSS }} />

      {/* ------------------------------------------------ sticky control bar */}
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#071225]/95 shadow-[0_12px_40px_rgba(0,0,0,.3)] backdrop-blur-xl">
        <div className="mx-auto flex w-full max-w-[1600px] flex-col gap-2.5 px-4 py-3 lg:px-8">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <Brand compact size={30} light />
            <span aria-hidden className="h-9 w-px bg-white/15" />
            <div className="min-w-0">
              <h1 className="font-editorial truncate text-lg font-semibold leading-tight text-white">
                {lang === "ne" ? "क्विजस्कुल — लाइभ एरिना" : "QuizSchool — live arena"}
              </h1>
              <p className="font-np text-[11px] font-semibold text-[#f4b544]">
                {lang === "ne" ? "पूरा प्रणालीको अन्तरक्रियात्मक डेमो" : "Full-system interactive demo"}
              </p>
            </div>

            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#5f9c78]/35 bg-[#163629]/70 px-3 py-1 text-[11px] font-bold text-[#a8d2b4]">
              <ShieldCheck size={13} aria-hidden />
              {lang === "ne"
                ? "यो एक स्वतन्त्र सिमुलेशन हो — कुनै प्रत्यक्ष डाटा छैन"
                : "This is a self-contained simulation — no live data"}
            </span>

            <div className="ml-auto flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                className="rounded-[10px]"
                onClick={handlePlayPause}
                aria-label={
                  clock.reducedMotion
                    ? "Step to the next scene"
                    : clock.playing
                      ? "Pause the simulation"
                      : "Play the simulation"
                }
              >
                {clock.reducedMotion ? (
                  <SkipForward aria-hidden />
                ) : clock.playing ? (
                  <Pause aria-hidden />
                ) : (
                  <Play aria-hidden />
                )}
                {clock.reducedMotion
                  ? lang === "ne" ? "अर्को दृश्य" : "Step"
                  : clock.playing
                    ? lang === "ne" ? "रोक्नुहोस्" : "Pause"
                    : lang === "ne" ? "चलाउनुहोस्" : "Play"}
              </Button>

              <Button
                size="sm"
                variant="outline"
                className="rounded-[10px] border-white/15 !bg-white/5 !text-white hover:!bg-white/10 hover:!text-white"
                onClick={clock.restart}
                aria-label="Restart the simulation from scene 1"
              >
                <RotateCcw aria-hidden />
                {lang === "ne" ? "फेरि सुरु" : "Restart"}
              </Button>

              <div
                className="inline-flex overflow-hidden rounded-[10px] border border-white/15"
                role="group"
                aria-label={lang === "ne" ? "प्लेब्याक गति" : "playback speed"}
              >
                {[0.5, 1, 2].map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => clock.setSpeed(s)}
                    aria-pressed={clock.speed === s}
                    className={cn(
                      "qs-clock px-2.5 py-1.5 text-[11px] font-bold",
                      clock.speed === s
                        ? "bg-ink text-ivory"
                        : "bg-white/5 text-white/65 hover:bg-white/10 hover:text-white"
                    )}
                  >
                    {s}x
                  </button>
                ))}
              </div>

              <Button
                size="sm"
                variant="outline"
                className="rounded-[10px] border-white/15 !bg-white/5 !text-white hover:!bg-white/10 hover:!text-white"
                onClick={() => setLang(lang === "en" ? "ne" : "en")}
                aria-label="Toggle language"
              >
                <Languages aria-hidden />
                {lang === "en" ? "नेपाली" : "English"}
              </Button>
            </div>
          </div>

          {/* scene label + progress + scrubber chips */}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <p className="text-[11px] font-bold text-white">
              <span className="text-white/50">{lang === "ne" ? "दृश्य" : "Scene"}</span>{" "}
              <span className="qs-clock">{scene.n}</span>
              <span className="text-white/50">/{SCENES.length}</span>
              <span className="mx-1.5 text-white/30">·</span>
              {scene.label[lang]}
            </p>
            <div
              className="h-1.5 min-w-[160px] flex-1 overflow-hidden rounded-full bg-white/10"
              role="progressbar"
              aria-label={lang === "ne" ? "समग्र प्रगति" : "overall progress"}
              aria-valuenow={Math.round((clock.elapsed / TOTAL_MS) * 100)}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#32734a] via-[#f4b544] to-[#c8102e]"
                style={{ width: `${(clock.elapsed / TOTAL_MS) * 100}%`, transition: "width 120ms linear" }}
              />
            </div>
            <ol className="flex flex-wrap items-center gap-1" aria-label={lang === "ne" ? "दृश्य छनोट" : "scene scrubber"}>
              {SCENES.map((s, i) => (
                <li key={s.id}>
                  <button
                    type="button"
                    onClick={() => clock.seekScene(i)}
                    title={`${s.n} — ${s.label.en} · ${s.label.ne}`}
                    aria-label={`${lang === "ne" ? "दृश्य" : "Jump to scene"} ${s.n}: ${s.label[lang]}`}
                    aria-current={i === clock.sceneIndex ? "true" : undefined}
                    className={cn(
                      "qs-clock flex h-7 min-w-7 items-center justify-center rounded-[8px] border px-1 text-[11px] font-bold",
                      i === clock.sceneIndex
                        ? "border-gold bg-gold text-ink shadow-[0_0_0_3px_rgba(244,181,68,0.25)]"
                        : i < clock.sceneIndex
                          ? "border-[#32734a]/60 bg-[#163629] text-[#a8d2b4] hover:border-[#65a77e]"
                          : "border-white/10 bg-white/5 text-white/50 hover:border-gold/60 hover:text-white"
                    )}
                  >
                    {s.n}
                  </button>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </header>

      {/* ------------------------------------------------ the three panes */}
      <main className="relative mx-auto w-full max-w-[1600px] flex-1 px-4 py-6 lg:px-8">
        <div aria-hidden className="pointer-events-none absolute left-1/2 top-0 h-[430px] w-[85%] -translate-x-1/2 rounded-full bg-[radial-gradient(ellipse,rgba(244,181,68,.11),rgba(50,115,74,.08)_40%,transparent_72%)]" />
        <div className="relative mb-4 flex flex-wrap items-center gap-2" aria-label={lang === "ne" ? "क्विजका चरण" : "Quiz phases"}>
          <span className="mr-1 flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-[.18em] text-white/45"><Sparkles size={13} className="text-[#f4b544]" /> {lang === "ne" ? "अध्याय" : "Chapters"}</span>
          {[
            { label: lang === "ne" ? "प्रवेश" : "Lobby", start: 0, end: 3 },
            { label: lang === "ne" ? "सुरुवात" : "Launch", start: 3, end: 4 },
            { label: lang === "ne" ? "सामान्य क्विज" : "Normal quiz", start: 4, end: 10 },
            { label: lang === "ne" ? "र्‍यापिड फायर" : "Rapid fire", start: 10, end: 14 },
            { label: lang === "ne" ? "समापन" : "Finale", start: 14, end: SCENES.length },
          ].map((phase) => {
            const active = clock.sceneIndex >= phase.start && clock.sceneIndex < phase.end
            return <button key={phase.start} type="button" onClick={() => clock.seekScene(phase.start)} aria-current={active ? "step" : undefined} className={cn("rounded-full border px-3 py-1.5 text-[11px] font-bold transition-colors", active ? "border-[#f4b544]/70 bg-[#f4b544] text-[#071225]" : "border-white/10 bg-white/5 text-white/65 hover:border-white/30 hover:text-white")}>{phase.label}</button>
          })}
        </div>
        <div className="relative grid items-start gap-4 lg:grid-cols-[minmax(0,1.8fr)_minmax(330px,1fr)]">
          <PaneFrame
            icon={<MonitorPlay aria-hidden />}
            title={lang === "ne" ? "सार्वजनिक प्रदर्शन" : "Public display"}
            route="/display"
            featured
            sceneN={scene.n}
            caption={scene.captions.public[lang]}
            lang={lang}
          >
            <PublicPane {...paneProps} />
          </PaneFrame>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1">
            <PaneFrame
              icon={<School aria-hidden />}
              title={lang === "ne" ? "सहभागी डेस्क" : "Participant desk"}
              route="/join → /lobby"
              sceneN={scene.n}
              caption={scene.captions.participant[lang]}
              lang={lang}
              compact
            >
              <ParticipantPane {...paneProps} />
            </PaneFrame>

            <PaneFrame
              icon={<Rocket aria-hidden />}
              title={lang === "ne" ? "सञ्चालक ककपिट" : "Host cockpit"}
              route="/host"
              sceneN={scene.n}
              caption={scene.captions.host[lang]}
              lang={lang}
              compact
            >
              <HostPane {...paneProps} />
            </PaneFrame>
          </div>
        </div>

        <p className="relative mt-5 text-center text-[11px] leading-4 text-white/45">
          {lang === "ne"
            ? "तीन सतहहरू एउटै घटनाको तीन दृष्टिकोण हुन् — सबै यो पृष्ठभित्रै निर्धारित घडीले चलाउँछन्।"
            : "Three surfaces, one event, three viewpoints — all driven by a single deterministic clock inside this page."}
        </p>
      </main>
      <AppFooter />
    </div>
  )
}

/* ------------------------------------------------------------------ pane frame */

function PaneFrame({
  icon, title, route, sceneN, caption, lang, children, featured = false, compact = false,
}: {
  icon: React.ReactNode
  title: string
  route: string
  sceneN: number
  caption: string
  lang: "en" | "ne"
  featured?: boolean
  compact?: boolean
  children: React.ReactNode
}) {
  return (
    <section className={cn("flex flex-col overflow-hidden rounded-[18px] border bg-[#0c1b2c] shadow-[0_24px_70px_rgba(0,0,0,.32)]", featured ? "border-[#f4b544]/25" : "border-white/10")}>
      <div className="flex shrink-0 items-center gap-2 border-b border-white/10 bg-white/[.035] px-3 py-2.5">
        <span className="flex shrink-0 items-center gap-1" aria-hidden>
          <i className="block h-2 w-2 rounded-full bg-[#c8102e]" />
          <i className="block h-2 w-2 rounded-full bg-[#f4b544]" />
          <i className="block h-2 w-2 rounded-full bg-[#32734a]" />
        </span>
        <span className="flex min-w-0 items-center gap-1.5 text-[11px] font-bold text-white">
          {icon}
          <span className="truncate">{title}</span>
        </span>
        <code className="ml-auto shrink-0 rounded border border-white/10 bg-white/5 px-1.5 py-0.5 text-[9.5px] font-semibold text-white/45">
          {route}
        </code>
      </div>
      <div className={cn("bg-[#071225]", featured ? "h-[500px] sm:h-[580px] lg:h-[680px]" : compact ? "h-[390px] sm:h-[450px] lg:h-[430px]" : "h-[500px] sm:h-[540px] lg:h-[560px]")}>{children}</div>
      <p className="shrink-0 border-t border-white/10 bg-white/[.035] px-3 py-2 text-[11px] leading-4 text-white/55">
        <span className="font-bold text-white">
          {lang === "ne" ? `दृश्य ${sceneN}` : `Scene ${sceneN}`}
        </span>{" "}
        — {caption}
      </p>
    </section>
  )
}
