# QuizSchool System Audit — Document Index

Audit of the TDisk export (GLM lineage, Batch 18), executed 2026-11-29 under
the owner's comprehensive audit brief. Inspection/verification only — no
remediation applied. Baseline evidence: `../BASELINE_LOCAL.md` (70/70 tests,
lint clean, production build proven on this machine).

| # | Document | Contents |
|---|---|---|
| 00 | EXECUTIVE_SUMMARY.md | Overall status, headline findings, readiness verdict, next steps |
| 01 | COMPLETE_SYSTEM_GUIDE.md | How the whole app works, action-by-action |
| 02 | TECHNOLOGY_INVENTORY.md | Used vs installed technologies, verdicts |
| 03 | SYSTEM_ARCHITECTURE.md | Mermaid reconstructions, boundaries, coupling |
| 04 | SOURCE_CODE_MAP.md | Directory/module map with LOC + roles |
| 05 | WORKFLOW_AND_STATE_MACHINES.md | Lifecycle, turn machine, workflows, dead ends |
| 06 | REQUIREMENTS_TRACEABILITY.md | FR-001…021 + NFRs + 42 decisions vs implementation |
| 07 | DATABASE_AND_DATA_FLOW.md | 29-model schema, transactions, bundled-DB state |
| 08 | API_AND_SYNCHRONIZATION.md | Route/auth matrix, polling behaviour, envelope |
| 09 | SECURITY_AND_PRIVACY_AUDIT.md | All findings w/ file:line evidence + prev-audit comparison |
| 10 | TEST_COVERAGE_AND_EVIDENCE.md | What the 70 tests verify — and what they don't |
| 11 | PERFORMANCE_AND_SCALABILITY.md | Request math, targets, missing load evidence |
| 12 | UI_UX_AND_PRODUCT_AUDIT.md | Surfaces, usability, accessibility, to-reverify list |
| 13 | DEPLOYMENT_AND_RECOVERY.md | Proven runbook, export gaps, backup/restore |
| 14 | GAP_ANALYSIS_AND_REMEDIATION.md | F-01…F-16 + G-09…G-13 register w/ severity/effort |
| 15 | ARCHITECTURE_DECISION_RECORD.md | Next.js / bun / SQLite / polling / Docker decisions |
| 16 | FINAL_DEVELOPMENT_ROADMAP.md | R0…R5 phased plan, integrity-first |
| 17 | OPEN_DECISIONS_AND_MISSING_REFERENCES.md | Organizer questions + missing-docs register |
| — | EXECUTION_LOG.md | Audit method log + reference inventory |

**Remediation phase (owner-approved, same day):**

| # | Document | Contents |
|---|---|---|
| R0 | R0_VERIFICATION_REPORT.md | Empirical reproduction of F-01/F-03 (+F-02 baseline, G-12, CLOSED-turn finding) on an isolated stack |
| R1 | R1_INTEGRITY_REMEDIATION.md | F-01..F-05 + additional fixes: cause, change, before/after evidence |
| R2 | R2_SECURITY_HARDENING.md | Fail-closed secret, ts enforcement, migrations baseline, CSRF/TRUST_PROXY, backup/restore proof, performance investigation + historical polling-vs-SSE benchmarks |
| — | UPDATED_REQUIREMENTS_TRACEABILITY.md | Post-fix FR statuses + owner requirement clarifications |
| — | REGRESSION_TEST_REPORT.md | 80/80 suite, gates, per-defect before/after summary |
| — | REMAINING_GAPS.md | What is left for R3+ (functionality, evidence, hygiene) |

Cross-references: findings are numbered F-x (14 is the canonical register);
gaps G-x; requirements FR-x (06). Headline items: **F-01** (correction
double-count, P0), **F-02** (revoked devices keep answering, P0), **F-03**
(zero-award pass scores full points, P0), **G-09/G-10** (no capacity/load
evidence; load harness missing), previous-migration P0s (secret fallback /
ignoreBuildErrors / no migrations) still present here.
