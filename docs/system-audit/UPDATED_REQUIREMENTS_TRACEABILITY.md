# UPDATED Requirements Traceability (post-R1/R2 remediation)

Supersedes the status columns of `06_REQUIREMENTS_TRACEABILITY.md` for the
repaired items. Requirement clarifications from the owner's remediation
authorization are incorporated as **established requirements** (not open
decisions). Remaining gaps moved to `REMAINING_GAPS.md` and deferred to R3+
per the authorization ("document the implementation gaps, do not introduce
major new functionality during this phase").

## Changed statuses

| Req | Was | Now | Evidence |
|---|---|---|---|
| FR-004 lease validation on every command | PI (engines unchecked) | **IU→IV for the repaired paths** — `requireActiveDesk` on quick.submit, participantSelect, triggerAnswer, school snapshots (live play); setReady/heartbeat were already lease-bound; registry approval + access expiry enforced | integrity suite: revoked desk 403 read+submit; replacement flow preserves scores |
| FR-011 pass scoring | PI (F-03) | **IV** — explicit-zero honored (ordinal-based award); zero model + floored awards tested | integrity suite F-03 (`normalCorrect:1` → recipient +0) |
| FR-014 receipt semantics | PI (store-after-exec, non-actor-scope) | **IV for double-execution + replay/reuse** — reserve-before-exec; REQUEST_ID_REUSE 409; P2002 mapped | integrity suite F-06 + G-12 |
| FR-019 "no duplicate counting" | PI (F-01) | **IV for corrections** — ledger whitelist; double-correction isolation proven | integrity suite F-01 (normal 0 across two corrections; combined identity) |
| FR-020 correction workflow | PI (F-05 bypass) | **IV for the bypass** — used-question keys frozen to ordinary edits (QUESTION_USED); authoring audited | integrity suite F-05 |
| FR-006 history preservation | PI (F-04) | **IV for deletion** — QUESTION_HAS_HISTORY on used questions | integrity suite F-04 |
| FR-015 "no per-second DB writes" | PI (F-07) | **PI (documented + proposal)** — session-touch writes quantified (~2.9/s/desk); throttling proposal delivered, NOT implemented (awaiting owner approval + measurement) | R2 §10 |
| NFR-08 secure by design | PI | **improved**: fail-closed secret, CSRF no-Origin rejection, TRUST_PROXY gates, build typechecks; secret provisioned in machine-local `.env` | R2 report |
| NFR-09 reproducible build/migrations | PI | **PI→improved**: build typechecks; migration baseline created + resolve proven on synthetic DB; `.env.example` restored; destructive scripts removed | R2 report |
| SRS FR-010 public reveal | PI | **established requirement, gap for R3** — owner directive: the projector must display actual correct-answer content at the authorized reveal stage (currently chip-only) | REMAINING_GAPS |

## Owner clarifications incorporated as requirements

| Requirement | Status | Notes |
|---|---|---|
| Schools select concealed questions in applicable Normal rounds | **Established requirement — MISSING (R3 gap)** | engine plumbing exists (`SELECTION_OPEN`/`participantSelect`/tiles); UI never opens it. Traceability updated per directive; no build in this phase |
| Projector displays real answer content on authorized reveal | **Established requirement — PARTIAL (R3 gap)** | reveal flag + chip exist; answer TEXT must be added to the public snapshot (post-reveal only) |
| Judge optional, never required for host operation | **Conforms** | single-host flow complete without a judge; judge role stays latent |
| Tie-break capability must be supported | **Established requirement — MISSING (R3 gap)** | ties currently share rank; a host-managed tie-break flow is required (rules pending organizer) |
| Verbal judging without mic/audio dependencies | **Conforms** | the mic trigger is a BUTTON (`normal.triggerAnswer`) — zero audio capture anywhere (grep-verified) |

## Unchanged statuses (from 06)

FR-001/002/003/005/007/008/009/012/013/016/017/018/021 keep their prior
status except where R1/R2 evidence upgraded them above. FR-016 (grace) and
the remaining §2.2 open rules stay as recorded in 17_OPEN_DECISIONS.

## Coverage after remediation (same methodology as 06)

- Implementation coverage: unchanged (~74 % of FRs — R1/R2 repaired defects,
  they did not add features).
- Verified-functional coverage: **raised** — corrections interplay,
  revocation/replacement, zero-award scoring, receipt semantics, category
  consistency and the isolation fix are now regression-covered (22 new
  checks). Estimated verified share of implemented behaviour:
  **≈55–60 %**. Capacity/offline/venue evidence remains outside this phase
  by definition (R3+).
