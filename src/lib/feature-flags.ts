// -----------------------------------------------------------------------
// Venue-operational feature flags (plain constants — client + server safe).
//
// SCREEN_LOCK (screen-violation freeze-lock): when armed, participants who
// leave / minimize / split the quiz screen during the live event get the
// red freeze overlay on their desk, and the host's Launch table pulses red
// with focus-violation chips.
//
// OFF (2026-12-01, rounds round): the host desk runs split / multi screens
// while testing, and an armed blur/visibility listener froze those desks
// out of play. Flip to `true` to re-arm the whole chain in one place —
// participant overlay + focus telemetry + host red signals. The server
// command (participant.focusEvent) stays available either way; with the
// flag off no client sends violation-grade events, so nothing is displayed.
// -----------------------------------------------------------------------
export const SCREEN_LOCK_ENABLED = false
