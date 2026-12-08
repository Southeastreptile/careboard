# CLAUDE.md — SERC Careboard

Daily active-care board for SERC's rehab animals. WRMD is the permanent record; Careboard only tracks animals currently in care. Read README.md for the product overview.

## Hard rules

- **Never store collection or release locations.** Any new text field goes through `str()` in `src/index.js`, which applies the location screen (`SENSITIVE`, `LATLON`). Keep location keys in `BLOCKED_KEYS`.
- **No archive.** Closing a case deletes the animal's events and tasks. Don't add tables that outlive an animal without deleting them in `/close`.
- **Transcripts, audio and photos are transient.** Process them in memory, return them for review, and never write them to D1.
- **People approve, the app proposes.** AI and transcript parsing only create *proposals*; writes happen in `/api/proposals/apply` after a person ticks them. Never let a model change records, doses or schedules directly.
- **Reminders never move backwards** and never advance twice for the same report (see `advanceSoakStatement` / `advanceTreatmentStatement`). Missed, refused, planned or uncertain treatments never advance a reminder.
- **Production is real patient data.** Never run `--remote` D1 commands or `wrangler deploy` without Linda asking. Tests and browser smoke scripts refuse non-localhost URLs; keep it that way. Use fictional animals locally.
- **Secrets** (`ELEVENLABS_API_KEY`, `GRANOLA_API_KEY`) live in Worker secrets and the git-ignored `private/.dev.vars`. Never put them in code, logs, error messages or chat.
- `.careboard-backups/` holds production dumps: never read them into outputs or commit them.
- **Never reveal where Careboard is hosted.** No hostnames, Worker names, D1 database names or IDs, account or zone IDs, deployment version IDs, or Access team names in tracked files (code, tests, docs, comments, commit messages). They live only in git-ignored `private/wrangler.toml`; code reads the hostname from `env.ALLOWED_HOST`. Tests use `careboard.example.org`. Before committing: `git diff --cached | grep -niE 'careboard\.southeastreptile|cardbard|workers\.dev|cloudflareaccess|[0-9a-f]{8}-[0-9a-f]{4}-'` must print nothing.
- Wrangler commands always take `-c private/wrangler.toml`; there is no root `wrangler.toml`.
- **README stays provider-agnostic.** Never name where Careboard is hosted or the provider's products in README.md. Describe setup and deploy through the npm scripts.
- **This repository is public.** Real rosters live in git-ignored `private/` (fictional copies in `example/`); tests that use real names or place names go in git-ignored `tests/private/`. Never put real patient data, place names, document links or contact details in tracked files.

## Code map

- `src/index.js`: Worker entry, host and CSRF checks, validation helpers, all core `/api/*` routes, and `previewTranscript` (rules-based transcript → proposals).
- `src/recordings.js`: audio transcription (ElevenLabs Scribe with roster keyterms; Cloudflare Whisper fallback).
- `src/granola.js`: read-only Granola API (list notes, paged transcript).
- `src/treatments.js`: treatment detection, frequency and course parsing, reminder advancement.
- `src/photos.js`: reads note photos with Workers AI vision (Llama 4 Scout, OpenAI-style `image_url` data URI); the browser shrinks photos first (`sources.js`), which also strips GPS metadata.
- `src/soak-schedules.js`: soak completion and New York care-day logic.
- `src/summary.js`: Red/Yellow teaching summary (text and PDF via `textPdf` in `pdf.js`). Vet follow-up lives on the animal row (`vet_*` columns) and `POST /api/animals/:id/vet`; the vet's contact details stay in the browser (`public/static/follow-up.js`).
- `src/care-insights.js`, `src/bulk-import.js`, `src/pdf.js`: insights, CSV/checklist import (prepared rosters come from `private/`), closing PDF.
- `public/static/app.js`: the single-page UI; `sources.js` (record/photo/Granola/ChatGPT/paste), `recording.js`, `care-insights.js` and `bulk-import.js` are its modules.
- `migrations/`: numbered D1 migrations. Add a new file; never edit an applied one. Also add it to `tests/helpers.js`.

## Conventions

- Plain ES modules, no framework, no build step, no runtime dependencies. `npm run setup` must run before tests or deploys (the npm scripts do it). Match the existing compact style.
- CSP is strict (`script-src 'self'`, no external fonts or CDNs). Self-host any asset.
- Look and feel follows Landkeep and the SERC site: tokens on `:root` in `styles.css`, theme overrides in the last block.
- Care dates are New York calendar days (`careDay`, `today()`).
- User-facing errors are plain sentences that never echo provider responses or keys.

## Testing

`npm test` runs the Node test suite against an in-memory SQLite D1 stand-in. Add tests in `tests/` for every behaviour change, especially privacy screening and reminder logic. Mock external APIs by replacing `globalThis.fetch` (see `tests/integrations.test.js`).

## Future direction

When WRMD ships a working read/write API, the roster should come from WRMD and approved entries and closing summaries should be written back. Keep Careboard's data model close to what WRMD can accept.
