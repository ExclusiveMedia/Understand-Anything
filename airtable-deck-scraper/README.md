# Airtable Deck Scraper

Downloads **all attachments** (pitch decks, PDFs, images, etc.) from a public
Airtable **shared view** link.

> ⚠️ It must be run somewhere with normal internet access. It **cannot** run
> inside the Claude Code web/remote sandbox, because that environment's network
> policy blocks `airtable.com` (`403 host_not_allowed`). Run it on your own
> machine.

## How it works

Airtable shared views render their rows via a JavaScript call to an internal
`readSharedViewData` endpoint. A plain `curl`/`fetch` of the page HTML won't see
the data. This script:

1. Opens the shared view in a headless Chromium browser (Playwright).
2. Intercepts the `readSharedViewData` JSON payload the page loads (forcing JSON
   instead of Airtable's msgpack).
3. Recursively finds every attachment object (`{ url, filename, ... }`).
4. Downloads each file into `./downloads/<record name>/<filename>`.

## Setup

```bash
cd airtable-deck-scraper
npm install
npx playwright install chromium
```

## Usage

```bash
node scrape.mjs "https://airtable.com/app3eaZhwxrbyz20l/shrsHNEj7ghPBpuvw/tblgdUT6MWurBGgMJ"
```

Options:

| Flag            | Meaning                                                            |
| --------------- | ----------------------------------------------------------------- |
| `--out <dir>`   | Output directory (default `./downloads`).                         |
| `--headed`      | Show the browser window (useful for debugging / CAPTCHAs).        |
| `--dump`        | Also save the raw captured JSON to `<out>/payload.json`.          |

Example with options:

```bash
node scrape.mjs "https://airtable.com/.../tblgdUT6MWurBGgMJ" --out ./decks --dump
```

## Troubleshooting

- **"No data payload was captured"** — the view may require a login, or Airtable
  changed its API. Re-run with `--headed --dump` and watch what loads.
- **"no attachments found"** — run with `--dump` and inspect `payload.json` to
  see the field structure; the decks may be links rather than file attachments.
- **Some downloads fail / expire** — Airtable attachment URLs are signed and
  time-limited. Re-run the script to refresh them.
- **Only some rows downloaded** — very large views lazy-load in pages on scroll.
  Increase the post-load wait in `scrape.mjs` or open with `--headed` and scroll.
