# CLAUDE.md — SERC Careboard

Daily active-care board for SERC's rehab animals. WRMD is the permanent record; Careboard only tracks animals currently in care. Read README.md for the product overview.

## Hard rules

- **This repository is public.** Never put real patient data, place names, document links, contact details, hostnames, service or resource names, account or database IDs, or deployment version IDs in tracked files (code, tests, docs, comments, commit messages). Deployment settings live only in git-ignored `private/`; code reads its hostname from `env.ALLOWED_HOST`. Tests use `careboard.example.org`. Run `npm run check:leaks` before every commit.
- **Docs stay provider-agnostic.** README.md and this file never name the hosting provider or its products. Describe setup and deploy through the npm scripts.
- **Never store collection or release locations.** Any new text field goes through `str()` in `src/index.js`, which applies the location screen (`SENSITIVE`, `LATLON`). Keep location keys in `BLOCKED_KEYS`.
- **No archive.** Closing a case deletes the animal's events and tasks. Don't add tables that outlive an animal without deleting them in `/close`.
- **Transcripts, audio and photos are transient.** Process them in memory, return them for review, and never write them to the database.
- **People approve, the app proposes.** AI and transcript parsing only create *proposals*; writes happen in `/api/proposals/apply` after a person ticks them. Never let a model change records, doses or schedules directly.
- **Reminders never move backwards** and never advance twice for the same report (see `advanceSoakStatement` / `advanceTreatmentStatement`). Missed, refused, planned or uncertain treatments never advance a reminder.
- **Production is real patient data.** Never run production database commands (`db:migrate:prod`, `db:backup`) or `npm run deploy` without Linda asking. Tests and browser smoke scripts refuse non-localhost URLs; keep it that way. Use fictional animals locally.
- **Secrets** live in the deployment's secret store and git-ignored `private/`. Never put them in code, logs, error messages or chat.
- `.careboard-backups/` holds production dumps: never read them into outputs or commit them.
- Real rosters live in `private/` (fictional copies in `example/`); tests that use real names go in git-ignored `tests/private/`.

## Code map

- `src/index.js`: entry point, host and CSRF checks, validation helpers, all core `/api/*` routes, and `previewTranscript` (rules-based transcript → proposals).
- `src/recordings.js`: audio transcription (primary speech-to-text service with roster keyterms, plus a fallback model).
- `src/granola.js`: read-only meeting-notes import (list notes, paged transcript).
- `src/treatments.js`: treatment detection, frequency and course parsing, reminder advancement.
- `src/photos.js`: reads note photos with a vision model (OpenAI-style `image_url` data URI); the browser shrinks photos first (`sources.js`), which also strips GPS metadata.
- `src/soak-schedules.js`: soak completion and New York care-day logic.
- `src/summary.js`: Red/Yellow teaching summary (text and PDF via `textPdf` in `pdf.js`). Vet follow-up lives on the animal row (`vet_*` columns) and `POST /api/animals/:id/vet`; the vet's contact details stay in the browser (`public/static/follow-up.js`).
- `src/care-insights.js`, `src/bulk-import.js`, `src/pdf.js`: insights, CSV/checklist import (prepared rosters come from `private/`), closing PDF.
- `public/static/app.js`: the single-page UI; `sources.js` (record/photo/notes import/paste), `recording.js`, `care-insights.js` and `bulk-import.js` are its modules.
- `migrations/`: numbered SQL migrations. Add a new file; never edit an applied one. Also add it to `tests/helpers.js`.

## Conventions

- Plain ES modules, no framework, no build step, no runtime dependencies. `npm run setup` must run before tests or deploys (the npm scripts do it). Match the existing compact style.
- CSP is strict (`script-src 'self'`, no external fonts or CDNs). Self-host any asset.
- Look and feel follows the SERC site: tokens on `:root` in `styles.css`, theme overrides in the last block.
- Care dates are New York calendar days (`careDay`, `today()`).
- User-facing errors are plain sentences that never echo provider responses or keys.

## Testing

`npm test` runs the Node test suite against an in-memory SQLite stand-in for the database. Add tests in `tests/` for every behaviour change, especially privacy screening and reminder logic. Mock external APIs by replacing `globalThis.fetch` (see `tests/integrations.test.js`).

## Future direction

When WRMD ships a working read/write API, the roster should come from WRMD and approved entries and closing summaries should be written back. Keep Careboard's data model close to what WRMD can accept.
