# Airtable Deck Scraper

Downloads **all attachments** (pitch decks, PDFs, images, etc.) from a public
Airtable **shared view** link.

> ⚠️ Needs network access to Airtable. By default the Claude Code web/remote
> sandbox blocks `airtable.com` at the egress proxy (`Host not in allowlist`), so
> either run it on your own machine, or add the Airtable hosts to the sandbox's
> egress allowlist (see "Running inside a restricted egress sandbox" below).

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

### Running inside a restricted egress sandbox

In the Claude Code web/remote sandbox `cdn.playwright.dev` is blocked, so
`npx playwright install chromium` fails. You can instead pull a Chrome-for-Testing
build directly from Google's storage bucket (which *is* reachable) and point the
script at it:

```bash
V=149.0.7827.55   # any current Chrome-for-Testing version
curl -fSL -o chrome-linux64.zip \
  "https://storage.googleapis.com/chrome-for-testing-public/$V/linux64/chrome-linux64.zip"
unzip -q chrome-linux64.zip && chmod +x chrome-linux64/chrome
export CHROME_EXECUTABLE_PATH="$PWD/chrome-linux64/chrome"
```

The script honours `CHROME_EXECUTABLE_PATH` and already passes `--no-sandbox` and
`ignoreHTTPSErrors` so it works behind a TLS-intercepting proxy. Note this only
solves the *browser*: the sandbox must **also** have `airtable.com`,
`*.airtableusercontent.com` and `dl.airtable.com` in its network egress allowlist,
otherwise the actual Airtable requests are blocked.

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
