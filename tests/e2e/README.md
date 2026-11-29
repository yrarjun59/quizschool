# tests/e2e — browser verification notes

Browser E2E in GLM Web is executed with the **agent-browser** CLI
(single Chromium instance, sequential, desktop 1440×900 + mobile 390×844)
because spinning a Playwright grid here would violate the QA protocol's
resource budget (see `qa/CAPABILITY_ASSESSMENT.md`).

The executed run (2026-11-28, agent QA-E2E) covered:

- Public pages desktop: `/`, `/join`, `/results`, `/news`, `/display`,
  `/login`, `/design` — rendered content, zero page errors, zero console
  errors, footer intact (evidence: `tmp-scripts/qa-e2e-*.png`)
- Mobile: `/`, `/join`, `/login` — no horizontal overflow, ≥ 44 px touch
  targets, footer stacks cleanly
- Admin golden path: login → `/events` empty state → create event →
  workspace tabs → delete event → typed sign-out ("i take the risk")
- Sticky-footer geometry on short and long pages (gap = 0 px)

Results and defects are recorded in `qa/QA_REPORT.md` and
`qa/BUG_REGISTRY.md` (BUG-E2E-01…07).

## Re-running manually

```bash
agent-browser open http://localhost:3000/
agent-browser snapshot -i          # inspect
agent-browser errors               # page errors
agent-browser console              # console messages
agent-browser set viewport 390 844 # mobile pass
```

Constraint: the app allows only ONE concurrent admin session (seat lock),
so never drive two admin browsers at once.
