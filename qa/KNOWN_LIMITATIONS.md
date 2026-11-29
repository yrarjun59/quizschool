# QuizSchool — Known Limitations

Honest boundaries of what the current verification does and does not
establish (protocol §23: never claim unverified capability).

## Capacity

- **100+ simultaneous participants: UNVERIFIED.** Everything executed in
  GLM Web used ≤ 5 simulated HTTP clients. The staged load campaign
  (`tests/local-only/lan-load.mjs`) is prepared but must be executed on
  the real LAN server before any capacity claim. SQLite's single-writer
  design is mitigated (WAL, busy_timeout 15 s, in-process submission
  serialization) but not proven at target scale.
- The sandbox ran the full regression suite (~64 tests, 156 checks, ~35 s)
  without resource stress; that is functional evidence, not load evidence.

## Environment

- GLM Web is a 2 vCPU / 4 GB container behind a platform gateway. Latency
  numbers from here are meaningless for LAN planning; projector hardware,
  Wi-Fi contention and venue network behavior are entirely untested.
- Durable backup: git commits and `logs/checkpoint-*.tar.gz` live INSIDE
  the disposable sandbox. Migration (downloading the workspace) is the
  first durable checkpoint. Until then, treat recovery as best-effort.

## Product behavior (documented decisions)

- **Single admin**: OWNER and STAFF are one seat; only one heartbeat-fresh
  admin session (120 s) may exist — second login gets 409. By design.
- **Sign-out safety**: typing "i take the risk"; blocked while a managed
  event is running/paused. By design.
- **Access expiry is informational**: `accessExpiresAt` is surfaced but
  not enforced server-side on engine routes; revoke/extend are the
  enforcement paths. Documented.
- **Rapid cutoff is strict** (`quickGraceMs` stored but always 0);
  `quickPass` affects final scoring, not in-play UX.
- **Participant question selection is unreachable** (state machine and UI
  panes exist; `openTurn` always opens SELECTED). No SRS requirement
  violated; see FEATURE_INVENTORY §17 for the full structural-gap list
  (dead code: venue-setup.tsx, issueCode(), GET /api stub, etc.).
- **`/display` with no events** waits indefinitely ("Looking for the
  event …") — intended auto-attach behavior for a projector.
- **DB timestamps are server-authoritative**; client clocks only affect
  display. LAN deployments should keep reasonably synced clocks for
  multi-display comfort, but correctness never depends on it.

## Data & recovery

- WAL + `synchronous=NORMAL`: a power loss can lose the very last
  sub-second commits (accepted trade-off for quiz pacing). Take a
  post-event backup (see migration/BACKUP_RESTORE_GUIDE.md).
- No `prisma migrate` directory: schema is `db push`-based. Adopting
  migrate later is documented in migration/MIGRATION_GUIDE.md.
- Event deletion is permanent (cascades + media folder + rehearsal
  accounts). ResultRelease snapshots are immutable; corrections create
  new revisions, never silent edits.

## Seeded credentials (change on first boot)

`owner/Barna2026`, `host1/host1234` (seed file says host123 — live DB was
re-hashed; reset after seeding), `presenter/present123`. These ship for
first-login convenience only; the local setup guide mandates changing
them before a real event.

## Nepali copy

Bilingual strings were authored alongside the build; formal linguistic
review by a Nepali speaker has not been performed. Per protocol §15,
wording should be human-reviewed before a public-facing event (flag, do
not machine-rewrite).
