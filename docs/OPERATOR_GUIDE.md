# QuizSchool — Operator Guide (Event-Day Run Book)

For the person running the competition. System docs: `docs/DATA_FLOW.md`.
Developer handoff: `docs/HANDOFF.md`.

## Accounts

| Login | Password | Use |
|---|---|---|
| `owner` | `Barna2026` | The organizer. Creates events, grants approvals, manages accounts. |
| `host1` | `host123` | A second host console (optional). |
| `presenter` | `present123` | For the projector machine (display / access-codes screens). |

Change these before a real event (Owner → Accounts & roles → Edit).

**Where to sign in:** the public landing page has **no login form** — staff
sign in at **`/login`** (type it in the address bar, or use the small
"Staff sign-in" link at the bottom of the landing page).

## Public landing page (what visitors see)

- The new badge logo: a rolling globe with the Nepal flag fluttering on top
  inside the disc, and a bigger Nepal map carrying the neural brain and a
  question-mark traced by glowing neurons.
- A one-line hero (editable in Admin → Site content) and the curious-child
  brain animation.
- An iconed participant-entry card: join with an access code — **"Code only
  — your school is recognised from it."**
- Links to released results and the discreet staff sign-in (monitor icon).
- The demo is **no longer linked here** — it moved to the host dashboard
  header ("Watch demo").

## Before the event (setup checklist)

1. **Log in** at **`/login`** with `owner`.
2. **Create the event**: Owner panel → New event → English name (code
   optional — **leave blank to auto-generate** e.g. `BARNACUP-1`; every
   link and URL uses this short code, never an internal id). You land on
   the host dashboard. Every new event ships with **7 default rounds
   (Round 1–7)** — configure them under Question Bank → Rounds (each round
   has its own question list and its own “questions to play” count).
3. **Setup tab** (first tab) shows the prepare checklist:
   - **Question banks** — Question Bank tab: add at least 10 published Normal
     questions (private answer) and 10 Rapid questions (options + key), or
     import a question pack (JSON). Import is a two-step flow: upload →
     parse → **preview list with duplicate detection** (duplicates are
     matched by normalized text — case, punctuation and whitespace
     insensitive, so "What is the capital of Nepal?" = "what is the capital
     of nepal ?"); every duplicate row shows its reason; **Confirm Import**
     (green, duplicates skipped) commits, **Cancel Import** discards.
   - **Rulebook** — Launch tab → Rulebook card: the **Normal rulebook is six
     fields**
     (question timer, minimum timer, time reduction between participants,
     correct answer points, incorrect answer penalty, pass scoring) with a
     live time-distribution preview; the **Rapid rulebook is four settings,
     its own separate thing in the Rapid tab**
     (total timer, total questions, points for correct, penalty for
     incorrect). **Each rulebook carries its own Confirm button** — yellow
     while it is a draft, a green tick "Confirmed" once approved (clicking
     it then says only confirmed rules are in effect); editing a book's
     values returns just that book to draft. The event start gate needs
     BOTH books confirmed.
   - **Engine approvals** — Setup tab, owner switches: Normal engine, Rapid
     engine, Rulebook. While this checklist is incomplete the **Prepare
     Event button stays disabled** and explains inline which items failed
     (shown in both the Setup and Launch tabs).
4. **Roster & codes** — Launch tab → School roster: paste or upload the
   school list (.txt/.csv) → generate ONE bound code per school (next
   section).
5. **Open lobby** (draft → lobby directly is fine — prepare is optional
   ceremony).

## Access codes (how schools join)

1. **Launch tab → School roster & codes**: paste the list or upload a
   .txt/.csv file (one school per line) → **Import** creates the roster
   slots (S-001…) → **Generate one code per school**. The panel totals
   show Available / Redeemed / Named schools.
2. Open **the billboard** (`/access-codes?event=…`) on the big screen. Only
   **available** codes show — the moment a code is redeemed its card
   disappears from the grid. When every code is redeemed the board reads
   **"All schools have now joined successfully. We are ready to move on to
   the Quiz phase."** The footer reminds participants to enter ONLY their
   school's code.
3. Schools open **`/join`** on their laptop and type **only the
   8-character code** — there is **no school-name field** and **no Join
   button**: as the code is typed, a read-only preview resolves the school
   and event, and the moment the full code is recognised the desk
   **forwards automatically** ("Recognised — joining automatically").
   Already-used / revoked codes show their own "no longer active"
   notice; a failed redemption (rare race) shows a manual **Try again**
   button. One code = one device; a school that changes browsers needs a
   fresh code.
4. **Walk-ins** (secondary): the collapsed "Walk-in codes" section of the
   same panel generates a pool of generic codes for late teams — redeemed
   walk-in codes auto-name **"Walk-in School XXXX"**.
5. Each school clicks **"We are ready"** in their lobby. The Launch tab's
   school table — exactly five columns (School Code · School Name ·
   Presence · Ready · Ack), colored chip indicators, 10 schools per page —
   and the public display show the counts.
6. Owner flips the **Schools-registered** approval once the counter reads
   Registered/Total full (it refuses early with a warning — force-accept
   only when absentees are known).
7. A school that never arrives: mark it **not eligible** in the Schools tab
   (otherwise launch stays blocked) — or delete its slot.

## Launch

- The **Prepare Event** button unlocks only when the engine-approval
  checklist passes — blockers are listed inline under the button.
- **Start** is a guided sequence: a **confirmation dialog** ("Confirm the
  event start?") first; after you confirm, the **quiz-style chooser**
  opens — **Normal Quiz** or **Rapid Quiz**. Both options render faded
  (unselectable) until the start is confirmed.
- The public display plays a big **5-second countdown** the moment the
  event starts, then hands over to the live quiz status.
- The elapsed timer (`+HH:MM:SS`) starts on the host header and the public
  display and runs until the event is finished — **Finish or Abort freezes
  it immediately** (verified: an aborted event holds its final time).
- Public display: the host header's **"Public display"** button opens
  `/display?event=…` in a **new tab** — it needs no login. Floating
  school pills carry the **school icon before every name** and a
  **three-state status dot** (steady green = ready, pulsing gold =
  joined-but-confirming, dimmed = offline/heartbeat lost), explained by a
  tiny legend under the joined-count chip. During play the stage mirrors
  the live question, round type and standings, and the **Now answering**
  card pulses gold with the school icon.

## Freeze-lock (focus signals) — runtime toggle on the Launch tab

> **Status (2026-12-02): a per-event RUNTIME toggle, default OFF.** The
> Launch tab carries a **Screen warning** switch: ON arms the whole chain
> (participant overlay + focus telemetry + host red signals), OFF unsets
> it completely — nothing watches anything, so the host can test with
> split / multi screens. The server ignores focus reports while it is
> OFF. New events inherit the master default
> (`SCREEN_LOCK_ENABLED` in `src/lib/feature-flags.ts`). **Before a real
> venue event: flip the toggle ON** and have every desk press fullscreen.
> Everything below describes the armed behaviour.

- While the event RUNS, a participant who leaves, minimizes or exits
  fullscreen gets a **full-screen red warning overlay** — "You left the
  quiz screen!" — with a per-desk violation counter and a Return button
  that re-locks fullscreen.
- The host sees it live: the Launch-tab school table flashes **red pulsing
  rows** and a red **"Focus violations: S-001 · …"** chip appears above it.
- This is a **best-effort deterrent**, not a proctor — treat a violation as
  a signal to look up, not as proof of cheating.

## Running the Normal Quiz (the quiz drives itself — you steer)

> 2026-12-02: the flow is **auto-advance**. After every verdict the answer
> reveals itself, a short countdown runs, and the next question asks
> itself to the next school. There is **no Ask/Swap step** anymore. Your
> only jobs: start rounds, take verdicts, choose pass recipients (when
> the rulebook says host chooses), and pause/finish.

1. The **Game Console tab appears on the host dashboard only after the
   event starts** (it pulses while a round is in play). Start a round
   from its card — the **first question asks itself** immediately.
2. **The mic gate**: the answering school's desk shows "YOUR TURN — GET
   READY" with a gold **Start answering** button. Only when the student
   takes the mic do your **Correct / Wrong** buttons unlock (Pass /
   Timeout stay available). Until then the console says the school
   "hasn't taken the mic yet".
3. **Time distribution law**: the FIRST participant of a turn gets the FULL
   timer; each subsequent participant gets HALF the previous one's time,
   never below the configured minimum (30 s → 15 s → 10 s → min). The same
   halving applies on pass/timeout — the turn simply auto-advances.
4. Hold the verdict (after the mic):
   - **Correct** — full points; the answer reveals itself; the next
     question arms itself (a skippable countdown — **Ask now** to jump,
     **Hold** to park it).
   - **Wrong** or **Pass** — you choose who receives the pass: reduced
     award (default half points) and halved time; the chain continues by
     itself.
   - **Timeout** — passes automatically in rotation.
   - Nobody correct? **End passing & reveal** closes the chain; the
     reveal and the next question still happen automatically.
5. **Two play modes** (Question Bank → Questions tab, locked while the
   quiz is live): **Rounds-wise** — the quiz plays round by round, a
   round finishes before the next starts (Round 1–7 ship by default; add
   a round live mid-quiz); **All-in-one** — the whole published bank
   plays as one straight set, no round cards, the header shows the
   remaining-question count. Both modes end with the **"Proceed to Rapid
   Quiz"** handoff.
6. Optional: Pause/Resume/Reset timer, Void, media-ready gate.
7. Participants see **only their own stats** on their desk — no other
   schools' scores are shown.

## Running the Rapid Quiz

1. The Rapid rulebook is exactly **four settings**: Total timer, Total
   questions, Points for correct, Penalty for incorrect. One shared total
   timer — **no per-question timer, no void score**.
2. **Start** — every school gets the same questions in its own shuffled
   order. Participants **select an option → NEXT** (green; clickable only
   after a selection) **or PASS** (yellow). No confirm step, no pass
   history, no going back. The header shows **"Questions left: N"** as the
   quiz status.
3. At time end each participant sees their own tally (correct / wrong /
   passed / left). Correct answers score the configured points; wrong
   answers take the configured penalty. Full scoring shows in Results
   after release.
4. After the Rapid run finishes, the cockpit offers **"Start Normal
   Quiz"** — the host keeps control of each section. Participant desks
   hold their Rapid tally until you start the next section, then follow
   automatically within a second (Round 1 → Rapid → back to more Normal
   rounds works the same way).

## Participant desk turn signals (Normal Quiz)

- **Before answering**: the answering school's desk shows the calm
  **"YOUR TURN — GET READY"** card with a gold **Start answering**
  button — the student taps it to take the mic.
- **After the mic**: the desk erupts into the **gold "YOUR TURN — answer
  verbally" banner** (shimmer + ringing mic mark + dancing equalizer
  bars) on a green-glowing card — impossible to miss across a hall. The
  host's verdict buttons unlock at exactly this moment.
- Every OTHER desk shows a **spectator card**: sand background, slate
  edge, the answering school's code in a breathing avatar and an eye
  chip that reads **"is getting ready …"** until the mic is taken and
  **"is answering"** afterwards — same question and clock, clearly not
  their mic.
- The countdown clock **breathes red** through its final 10 seconds on
  every desk.

## Results

- Results tab → **Release results** (creates an immutable revision).
- The moment results are released, the **public display turns into a
  celebration**: confetti rains over the projector, the trophy floats in
  a breathing gold halo, and the top-3 podium rises row by row — gold /
  silver / bronze medal discs **and** matching row tints, the champion
  wearing a crown, a light shimmer sweep and a larger score. Every
  school (podium and the compact list below) shows the **school icon
  before its name**; ranks 4+ keep a quiet list. Ties declare
  **"Tied scores — shared winners"**. Reduced-motion audiences get the
  same board without the animation.
- Public standings: `/results?event=…&public=1` (no login) — also linked
  from the landing page.
- CSV export and per-category breakdown are on the Results tab.
- Key correction (a wrong answer key discovered mid-event): Results tab →
  correct the key — responses are rescored with an audited reversal; re-
  release afterwards.

## Finishing

- Launch tab → **Finish rounds** — freezes the elapsed timer, expires all
  unused codes, revokes device sessions. (**Abort** does the same from any
  running/paused state when the event must be called off.)
- The public display and participant desks switch to a **results pending**
  screen. They do not show a dead results link while scores are checked.
- Results tab → review the standings → **Release results**. This is the
  single publish action; no separate finalize step is required.
- **End event** (archive) unlocks only after the release. Released results
  stay readable after archiving. The legacy `finalized` state is still
  accepted for older events, but new events go straight from `finished`
  to `released`.

## Demo & promotion

- **`/demo`** is a self-contained, auto-playing simulation of a full event:
  public display + participant desk + host cockpit side by side, 17 scenes
  (join → codes → normal quiz with verdicts → rapid quiz → results).
  Controls: pause, restart, 0.5×/1×/2× speed, scene scrubber.
- Zero server load — safe to leave running on a lobby screen all day.
- Reach it from the **host dashboard header ("Watch demo")** or Admin →
  Overview — it is no longer linked on the public landing page. Use it to
  brief stakeholders or to record a promo video (screen-record the page at
  1× for ~2 minutes).

## Troubleshooting

| Symptom | Fix |
|---|---|
| Prepare Event button disabled | The engine-approval checklist is incomplete — read the inline explanation (it lists the failed items) and switch on Normal engine / Rapid engine / Rulebook in the Setup tab. |
| Launch blocked | Read the gold blocker list under the button (missing bank / approvals / not-ready schools). |
| "That code is invalid, used or expired" | Codes are single-use — re-issue the school's bound code, or generate walk-in codes (they appear on the big screen instantly). |
| School changed laptop | Re-issue the school's bound code (same roster slot, scores intact); a walk-in code creates a fresh "Walk-in School XXXX" desk — rename/merge it in the Schools tab. |
| School shows offline | Presence needs their lobby open; 15 s grace. Frozen ≠ gone. |
| Red "You left the quiz screen!" overlay | The freeze-lock fired: the participant left, minimized or exited fullscreen while the event runs. It counts a violation and re-locks on Return — reassure, don't panic. |
| "Focus violations" chip on the host | A desk reported a focus loss in the last 3 minutes (red pulsing row in the school table). Best-effort signal — glance, verify, continue. |
| Question timer disputes | All deadlines are server-side; the snapshot's `serverNow` keeps clocks honest. Pass time is always half of the previous participant's, floored at the minimum. |
| Host browser crashed | Log in again — state lives on the server. |
| Wrong verdict pressed | Correct in the Results tab later (key correction / notes) — or Void during the turn before it closes. |
| Question bank export fails | Now a proper download with an error toast (was a silent 403 in earlier builds). |

## Local network notes

- Everything runs on one machine; screens are just browsers on the LAN.
- Share the joining URL (`/join`) — QR available in the Launch tab.
- 60+ devices poll small JSON snapshots 1–2×/s — comfortably within one
  Next.js + SQLite box. The full 100-desk analysis (request math, WAL,
  bandwidth, verdict) is `docs/CAPACITY.md`.
- The freeze-lock needs fullscreen to be meaningful — have participants
  press the lobby's fullscreen button before you start.
