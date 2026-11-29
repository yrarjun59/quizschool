# 17 — Open Decisions & Missing References

## A. Organizer rule decisions still open (from SRS §2.2 — mapped to what the code does today)

| ID | Question | What the code does NOW | Decision needed |
|---|---|---|---|
| O01/D03 | Participant question selection (category / concealed tiles) | Engine plumbing exists; UI never opens SELECTION_OPEN — host + random draw only | Build the selection flow, or accept random-draw as final (then strip dead code) |
| O05/D21 | Normal scoring schedule | STANDARD_POLICY seeded as the visible draft; owner edits + per-book Confirm before start | Confirm values per event (UI already enforces) |
| O06/D22 | Rapid scoring | 4-field rulebook, confirmed pre-start; strict cutoff | Confirm values per event |
| O09/D26 | Tie-break | Ties simply share rank ("Tied — shared winners"); no host tie-break session exists | Build a tie-break flow, or declare shared winners final |
| O10/D34 | Grace policy | `quickGraceMs` stored but ALWAYS 0 (strict cutoff), not among the 4 gate fields | Ratify strict cutoff as official, or define grace + add to gate |
| O12/D31–33 | Collective outage / crash policy | suspend/recover/abort ops + recovery state exist; threshold/who-can-freeze undefined | Write the outage rulebook section (operator manual) |
| O13/D36 | Disputes | Judge recommendation field + host verdict; judge has NO login surface | Decide: judge role stays latent, or build the judge screen |
| O16 | Footer copy | "System imagined & built by Barna" pill (admin-editable) | Confirm final wording (SRS recorded "Bara" variant) |
| NEW | Reveal ceremony | Projector shows a "reveal" chip; the answer TEXT appears only on the host screen | Confirm the host-reads-aloud ceremony is intended (vs rendering the answer publicly) |
| NEW | Capacity claim | 100-device target unmeasured in this lineage | Approve the load campaign (Phase R3) + target hardware |
| NEW | Bundled DB reset | NEWTEST-1 draft event + stale sessions remain | Approve `reset-data.ts --confirm` (destructive; keeps accounts) |
| NEW | Remediation scope | F-01..F-06 fixes are small but touch engines | Approve Phase R1 before any code change |

## B. Missing references register (searched; not invented)

| Document | Status | Where found / closest substitute |
|---|---|---|
| Original SRS | **recovered** (not in TDisk workspace) | `/media/k2/SDisk/B&B/QuizSchool/QuizSchool_Development_Package [OG]/01_QuizSchool_SRS.md` |
| Decision register (42) | **recovered** | same folder, `03_Decision_Register.md` |
| QuizSchool redesign / Logo prompt / master prompts / Day-prompts 00–07 | present in SDisk (read as reference) | SDisk OG folder + `QuizSchool Prompts/` |
| Previous Phase A/B audits | present, read-only | `/media/k2/SDisk/.quizschool-phaseb-build-*` + `.quizschool-sse-build-check` |
| `docs/ARCHITECTURE.md`, `API_EVENTS.md`, `DATABASE_SCHEMA.md` (named in the master prompt) | **not present** in this export | replaced by this audit's 03/07/08; SDisk copies exist for the old tree |
| `QuizSchool_Prompt_02/03/04_V3_2_Complete.md` (named by master prompt) | **not found** on either disk | missing — flag if owner has copies |
| Team decision register updates post-SRS | only `decisons/Decisons.txt` (0 bytes, empty) | GLM contract items in `GLM-HANDOFF-PROMPT.md` + DEVLOG serve as the de-facto decision log |
| Licenses for fonts/media | **missing** | fonts (Fraunces/Manrope/Noto Sans Devanagari) bundled without license files — verify before any redistribution (LAN-internal use assumed fine) |
| Media bundle for past events | not applicable | bundled DB carries no media (verified zero rows) |

## C. Questions only the owner can answer

1. Approve Phase R1 integrity fixes now, or after the empirical repro?
2. Free the admin seat when I should run the queued verification + browser pass.
3. Reset the bundled DB to the true skeleton? (approved destructive op)
4. Target event hardware (laptop spec, AP model, expected device count) — needed before the load campaign means anything.
5. Is the judge role ever wanted? Is tie-break needed for event #1?
6. Confirm strict Rapid cutoff as the official grace policy.
