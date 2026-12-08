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
| Hosting and API | [Cloudflare Workers](https://developers.cloudflare.com/workers/), with the API in `src/` and static files in `public/` |
| Database | [Cloudflare D1](https://developers.cloudflare.com/d1/) (SQLite), with SQL migrations in `migrations/` |
| Sign-in | Access policy in front of the deployment (not in this repo) |
| Frontend | Plain HTML, CSS and JavaScript modules, with no framework and no build step |
| Transcription | [ElevenLabs Scribe](https://elevenlabs.io/docs/api-reference/speech-to-text/convert), with Cloudflare Workers AI Whisper as a fallback |
| Walkthrough import | [Granola API](https://docs.granola.ai/introduction) (needs a Granola Business or Enterprise plan) |
| Care insights | Cloudflare Workers AI (Llama 3.3 70B) |
| Reading photos | Cloudflare Workers AI (Llama 4 Scout) |
| Tests | Node's built-in test runner, with an in-memory SQLite stand-in for D1 |

## Set up

You need Node.js 22+ and access to SERC's Cloudflare account.

```bash
npm install
npm test
```

`npm test` (and `npm run dev` / `npm run deploy`) first runs `npm run setup`. That creates a `private/` folder from the fictional rosters in `example/` if you don't have one. SERC's real prepared rosters, and the tests that check them, live in `private/` and `tests/private/`. Both are git-ignored because this repository is public. Never commit them.

**Run it locally** with a throwaway database and fictional animals only:

```bash
npx wrangler d1 migrations apply DB --local -c private/wrangler.toml
npx wrangler dev -c private/wrangler.toml --local --ip 127.0.0.1 --port 8797
```

For local transcription or Granola, put keys in `private/.dev.vars` (next to the Wrangler config; one `NAME=value` per line, git-ignored): `ELEVENLABS_API_KEY`, `GRANOLA_API_KEY`. Without `--local`, the AI features call the real Cloudflare service and are billed.

**Deploy to production:**

1. Back up: `npx wrangler d1 export DB --remote -c private/wrangler.toml --output .careboard-backups/<date>/production-before.sql`.
2. If there's a new file in `migrations/`, run `npx wrangler d1 migrations apply DB --remote -c private/wrangler.toml` and check it lists only the new file.
3. Set any new secrets with `npx wrangler secret put NAME -c private/wrangler.toml`. Wrangler prompts for the value, so keys never go into files or chat.
4. `npm test && npm run deploy`. Deployment settings (Worker name, hostname, database ID) live only in git-ignored `private/wrangler.toml`; `example/wrangler.toml` shows the shape.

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
