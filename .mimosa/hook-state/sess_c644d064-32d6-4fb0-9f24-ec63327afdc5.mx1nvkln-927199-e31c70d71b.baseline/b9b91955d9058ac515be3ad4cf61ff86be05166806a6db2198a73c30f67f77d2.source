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
  Languages, MonitorPlay, Pause, Play, RotateCcw, School, Rocket, ShieldCheck, SkipForward,
} from "lucide-react"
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
    <div className="flex min-h-screen flex-col bg-paper">
      <style dangerouslySetInnerHTML={{ __html: DEMO_CSS }} />

      {/* ------------------------------------------------ sticky control bar */}
      <header className="sticky top-0 z-30 border-b border-border bg-paper/95 shadow-[0_1px_2px_rgba(20,36,51,0.05)] backdrop-blur">
        <div className="mx-auto flex w-full max-w-[1600px] flex-col gap-2.5 px-4 py-3 lg:px-8">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <div className="min-w-0">
              <h1 className="font-editorial truncate text-lg font-semibold leading-tight text-ink">
                QuizSchool — full-system demo
              </h1>
              <p className="font-np text-[11px] font-semibold text-[#8a6a1f]">
                क्विजस्कुल — पूरा प्रणालीको डेमो
              </p>
            </div>

            <span className="inline-flex items-center gap-1.5 rounded-full border border-leaf/30 bg-soft-green px-3 py-1 text-[11px] font-bold text-leaf">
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
                className="rounded-[10px]"
                onClick={clock.restart}
                aria-label="Restart the simulation from scene 1"
              >
                <RotateCcw aria-hidden />
                {lang === "ne" ? "फेरि सुरु" : "Restart"}
              </Button>

              <div
                className="inline-flex overflow-hidden rounded-[10px] border border-input"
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
                        : "bg-ivory text-secondary-slate hover:bg-soft-green hover:text-ink"
                    )}
                  >
                    {s}x
                  </button>
                ))}
              </div>

              <Button
                size="sm"
                variant="outline"
                className="rounded-[10px]"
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
            <p className="text-[11px] font-bold text-ink">
              <span className="text-secondary-slate">{lang === "ne" ? "दृश्य" : "Scene"}</span>{" "}
              <span className="qs-clock">{scene.n}</span>
              <span className="text-secondary-slate">/{SCENES.length}</span>
              <span className="mx-1.5 text-secondary-slate/60">·</span>
              {scene.label[lang]}
            </p>
            <div
              className="h-1.5 min-w-[160px] flex-1 overflow-hidden rounded-full bg-muted-sand"
              role="progressbar"
              aria-label={lang === "ne" ? "समग्र प्रगति" : "overall progress"}
              aria-valuenow={Math.round((clock.elapsed / TOTAL_MS) * 100)}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div
                className="h-full rounded-full bg-leaf"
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
                          ? "border-leaf/40 bg-soft-green text-leaf hover:border-leaf"
                          : "border-border bg-ivory text-secondary-slate hover:border-gold/60 hover:text-ink"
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
      <main className="mx-auto w-full max-w-[1600px] flex-1 px-4 py-5 lg:px-8">
        <div className="grid gap-4 lg:grid-cols-3">
          <PaneFrame
            icon={<MonitorPlay aria-hidden />}
            title={lang === "ne" ? "सार्वजनिक प्रदर्शन" : "Public display"}
            route="/display"
            sceneN={scene.n}
            caption={scene.captions.public[lang]}
            lang={lang}
          >
            <PublicPane {...paneProps} />
          </PaneFrame>

          <PaneFrame
            icon={<School aria-hidden />}
            title={lang === "ne" ? "सहभागी डेस्क" : "Participant desk"}
            route="/join → /lobby"
            sceneN={scene.n}
            caption={scene.captions.participant[lang]}
            lang={lang}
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
          >
            <HostPane {...paneProps} />
          </PaneFrame>
        </div>

        <p className="mt-5 text-center text-[11px] leading-4 text-secondary-slate">
          {lang === "ne"
            ? "तीन सतहहरू एउटै घटनाको तीन दृष्टिकोण हुन् — सबै यो पृष्ठभित्रै निर्धारित घडीले चलाउँछन्।"
            : "Three surfaces, one event, three viewpoints — all driven by a single deterministic clock inside this page."}
        </p>
      </main>
    </div>
  )
}

/* ------------------------------------------------------------------ pane frame */

function PaneFrame({
  icon, title, route, sceneN, caption, lang, children,
}: {
  icon: React.ReactNode
  title: string
  route: string
  sceneN: number
  caption: string
  lang: "en" | "ne"
  children: React.ReactNode
}) {
  return (
    <section className="flex flex-col overflow-hidden rounded-[18px] border border-border bg-card qs-card-shadow">
      <div className="flex shrink-0 items-center gap-2 border-b border-border bg-ivory px-3 py-2">
        <span className="flex shrink-0 items-center gap-1" aria-hidden>
          <i className="block h-2 w-2 rounded-full bg-[#d9827c]" />
          <i className="block h-2 w-2 rounded-full bg-gold" />
          <i className="block h-2 w-2 rounded-full bg-[#a8b98c]" />
        </span>
        <span className="flex min-w-0 items-center gap-1.5 text-[11px] font-bold text-ink">
          {icon}
          <span className="truncate">{title}</span>
        </span>
        <code className="ml-auto shrink-0 rounded bg-muted-sand px-1.5 py-0.5 text-[9.5px] font-semibold text-secondary-slate">
          {route}
        </code>
      </div>
      <div className="h-[500px] sm:h-[540px] lg:h-[560px]">{children}</div>
      <p className="shrink-0 border-t border-border bg-ivory px-3 py-2 text-[11px] leading-4 text-secondary-slate">
        <span className="font-bold text-ink">
          {lang === "ne" ? `दृश्य ${sceneN}` : `Scene ${sceneN}`}
        </span>{" "}
        — {caption}
      </p>
    </section>
  )
}
