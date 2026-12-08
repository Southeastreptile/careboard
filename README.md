<img src="public/static/careboard-logo.svg" alt="SERC Careboard logo" width="88">

# SERC Careboard

The daily care board for animals in rehabilitation at [Southeastern Reptile Conservation](https://southeastreptile.org) (SERC), a licensed turtle, reptile and amphibian rescue serving Hampton Roads and Southeastern Virginia.

## What it's for

SERC keeps each patient's permanent medical record in [WRMD](https://www.wrmd.org) (Wild Rehabilitation Medical Database). WRMD is the record of truth. It isn't built for the day-to-day running of a room full of turtles: who needs a soak today, who is on antibiotics and when the next dose is due, who stopped eating.

Careboard fills that gap. It's a shared working board for the animals in care **right now**. When an animal leaves, its Careboard records are deleted once its disposition is saved in WRMD.

## What it does

- **Roster:** every animal or hatchling group in care, with a Green / Yellow / Red monitoring level and its current room or enclosure.
- **Today view:** how many adult box turtles to feed, what's due or overdue, and which Red and Yellow animals need checking first.
- **Care schedules:** one-time and repeating tasks such as soaks, feedings and medications, with optional course end dates.
- **Care history:** a running log of what was done and observed.
- **Vet follow-up:** flag an animal that needs the vet, with a short reason. It stays at the top of Today until someone closes it, with one-tap Text vet / Email vet buttons (the vet's number and email are saved on each device in Settings, not in Careboard). Flagging, contacting and closing are all written to care history.
- **Summary for an apprentice:** a teaching summary of every Red and Yellow animal, with current care, vet notes and the last 7, 14 or 30 days of history. Download it as a PDF, share it, copy it, or open it in an email. Finder contact details and caregiver names are left out.
- **Voice walkthroughs:** record a walk through the rooms, or bring in a transcript from Granola or ChatGPT. Careboard turns it into proposed care entries for a person to approve. Treatments update reminders, and if nobody said when the next dose is due, Careboard asks.
- **Photos of notes:** photograph handwritten notes or a vet visit sheet. Careboard reads the text, and vet orders such as "Baytril 0.1 ml SQ SID x 10d" become treatment reminders with a last day. Photos are never saved.
- **Care insights:** a briefing on who needs attention, plus an optional AI read of recent reports, with every point linked to the report it came from.
- **Bulk import:** add roster animals from CSV or a prepared checklist, with a preview and duplicate checks.
- **Closing a case:** download a closing PDF for WRMD, then remove the animal.

### Privacy rules

- **No collection or release locations, ever.** They belong only in WRMD. Careboard screens out statements that look like locations, but that screening is a backstop, not a guarantee.
- **No archive.** Closing a case deletes the animal's events and schedules.
- **Audio, photos and transcripts are never stored.** Only the care entries a person approves are saved.
- **The AI never changes records.** It only proposes or explains, and a person approves every change.

## Tech

| Part | What it uses |
|---|---|
| API | A serverless JavaScript worker in `src/` that also serves the static files in `public/` |
| Database | SQLite, with numbered SQL migrations in `migrations/` |
| Sign-in | An access policy in front of the deployment (configured outside this repo) |
| Frontend | Plain HTML, CSS and JavaScript modules, with no framework and no build step |
| Transcription | [ElevenLabs Scribe](https://elevenlabs.io/docs/api-reference/speech-to-text/convert), with a Whisper model as a fallback |
| Walkthrough import | [Granola API](https://docs.granola.ai/introduction) (needs a Granola Business or Enterprise plan) |
| Care insights | Llama 3.3 70B |
| Reading photos | Llama 4 Scout (vision) |
| Tests | Node's built-in test runner, with an in-memory SQLite stand-in for the database |

## Set up

You need Node.js 22+.

```bash
npm install
npm test
```

`npm test`, `npm run dev` and `npm run deploy` first run `npm run setup`. That creates a git-ignored `private/` folder from the fictional files in `example/` if you don't have one:

- Deployment settings (copied from `example/`). The example points at placeholders; put real values only in your private copy.
- `private/*-roster.js`: prepared rosters. SERC's real rosters, and the tests that check them (`tests/private/`), never get committed.

**Run it locally** with a throwaway database and fictional animals only:

```bash
npm run db:migrate:local
npm run dev
```

For local transcription or Granola, put keys in `private/.dev.vars` (one `NAME=value` per line): `ELEVENLABS_API_KEY`, `GRANOLA_API_KEY`. Without them, those features are unavailable locally. AI features that run remotely are billed.

**Deploy to production:**

1. Back up the database: `npm run db:backup` (writes to git-ignored `.careboard-backups/`).
2. If there's a new file in `migrations/`, run `npm run db:migrate:prod` and check it lists only the new file.
3. Set any new secrets with `npm run secret -- NAME`. You're prompted for the value, so keys never go into files or chat.
4. `npm test && npm run deploy`.

Keep `.careboard-backups/` private. It holds production data.

## What's next

- **WRMD integration.** This is the big one. Once WRMD offers a working read/write API, Careboard should pull the roster from WRMD instead of keeping its own, and write approved care entries and closing summaries back. That removes double entry and the manual close-out step.
- Better handwriting reading, by optionally adding Claude as the photo reader.
- Caregiver roles, and automatic checks that backups restore.

## History

| Date | Release |
|---|---|
| Oct 27, 2026 | First production roster (80 records, 121 animals), care levels, bulk import, care insights |
| Oct 30, 2026 | In-app recording and transcription, soak reminders that advance automatically |
| Nov 28, 2026 | ElevenLabs transcription, direct Granola import, ChatGPT prompt, treatment reminders with course end dates, new design |
| Nov 28, 2026 (later) | Photos of notes and vet sheets, adult box turtle feeding count, Careboard logo in the app |
| Nov 28, 2026 (night) | Vet follow-up flags, Red and Yellow summary for an apprentice |

See [CLAUDE.md](CLAUDE.md) for how the code is organized and the rules for changing it.
