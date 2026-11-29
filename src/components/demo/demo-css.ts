// ============================================================================
// Demo-only keyframes, injected via <style> from the page component so the
// global stylesheet is never touched. Everything animates transform/opacity
// (compositor-friendly); the global prefers-reduced-motion rule plus our own
// explicit fallback freeze all of it.
// ============================================================================

export const DEMO_CSS = `
/* ---- scene content transition: one gentle fade+rise per scene change ---- */
@keyframes qs-demo-in {
  from { opacity: 0; transform: translateY(8px); }
  to   { opacity: 1; transform: translateY(0); }
}
.qs-demo-scene-in { animation: qs-demo-in 320ms ease-out both; }

/* ---- typing caret blink (participant join form) ---- */
@keyframes qs-demo-blink {
  0%, 49% { opacity: 1; }
  50%, 100% { opacity: 0; }
}
.qs-demo-caret { animation: qs-demo-blink 900ms steps(1) infinite; }

/* ---- synchronized launch flash: a soft gold wash over every pane ---- */
@keyframes qs-demo-flash {
  0%, 100% { opacity: 0; }
  50% { opacity: 0.55; }
}
.qs-demo-launch-flash {
  background: radial-gradient(circle at 50% 38%, rgba(244, 181, 68, 0.55), rgba(244, 181, 68, 0) 72%);
  animation: qs-demo-flash 850ms ease-in-out 2;
}

/* ---- wrong-answer flash: a single crimson wash ---- */
.qs-demo-flash-red {
  background: radial-gradient(circle at 50% 38%, rgba(200, 16, 46, 0.4), rgba(200, 16, 46, 0) 72%);
  animation: qs-demo-flash 700ms ease-in-out 1;
}

/* ---- button press feedback (host controls, ready button) ---- */
@keyframes qs-demo-press {
  0% { transform: scale(1); }
  35% { transform: scale(0.93); }
  100% { transform: scale(1); }
}
.qs-demo-press { animation: qs-demo-press 650ms ease-out 1; }

/* ---- receipt pop (verdicts, confirmations) ---- */
@keyframes qs-demo-pop {
  0% { transform: scale(0.9); opacity: 0; }
  60% { transform: scale(1.04); }
  100% { transform: scale(1); opacity: 1; }
}
.qs-demo-pop { animation: qs-demo-pop 480ms ease-out both; }

/* ---- end-card shimmer sweep (gold light travelling through the wordmark) ---- */
@keyframes qs-demo-shimmer {
  0% { background-position: 200% 0; }
  100% { background-position: -200% 0; }
}
.qs-demo-shimmer-text {
  background-image: linear-gradient(
    100deg,
    #f4b544 0%, #f4b544 32%,
    #fff3d0 46%, #fff3d0 54%,
    #f4b544 68%, #f4b544 100%
  );
  background-size: 200% 100%;
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
  animation: qs-demo-shimmer 3.2s linear infinite;
}

/* ---- confetti-lite: transform-only falling flecks (gold / sage / terracotta) ---- */
@keyframes qs-demo-fall {
  0% { transform: translate3d(0, -16px, 0) rotate(0deg); opacity: 0; }
  8% { opacity: 1; }
  100% { transform: translate3d(0, 360px, 0) rotate(320deg); opacity: 0; }
}
.qs-demo-confetti i {
  position: absolute;
  top: -10px;
  display: block;
  animation: qs-demo-fall linear infinite;
  will-change: transform, opacity;
}

/* ---- explicit reduced-motion fallback (belt and braces alongside globals.css) ---- */
@media (prefers-reduced-motion: reduce) {
  .qs-demo-scene-in,
  .qs-demo-caret,
  .qs-demo-launch-flash,
  .qs-demo-flash-red,
  .qs-demo-press,
  .qs-demo-pop,
  .qs-demo-confetti i {
    animation: none !important;
  }
  .qs-demo-shimmer-text {
    animation: none !important;
    background: none !important;
    color: #f4b544 !important;
    -webkit-text-fill-color: #f4b544 !important;
  }
}
`
