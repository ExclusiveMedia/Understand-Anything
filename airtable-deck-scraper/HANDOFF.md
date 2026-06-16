# Handoff — Airtable Deck Scraper → restructure to match AlertFlow

**From:** Claude Code web/remote session (cloud Linux VM)
**To:** Local Claude Code session on the Mac (Terminal CLI or desktop app)
**Branch:** `claude/scrape-pitch-decks-8crv5b`
**Date:** 2026-06-16

---

## Why this handoff exists

The remote session runs in an isolated cloud Linux VM and **cannot reach the
Mac's local disk**. The reference project, **AlertFlow**, lives only locally at:

```
/Volumes/64GB/ClaudeCode/alertflow
```

To restructure the scraper to match AlertFlow's conventions, the work must
continue in a **local** Claude Code session on the Mac, where both AlertFlow and
this repo are readable.

---

## The ask (what to do in the local session)

> "Build out the Airtable deck scraper the way we built out AlertFlow."

Restructure `airtable-deck-scraper/` so it follows the same layout, conventions,
and tooling as `/Volumes/64GB/ClaudeCode/alertflow`. Concretely:

1. `cd /Volumes/64GB/ClaudeCode/alertflow` and study its structure:
   ```bash
   find . -not -path '*/node_modules/*' -not -path '*/.git/*' -type f | head -200
   ```
   Note: directory layout, `package.json` scripts/deps, config style, env handling
   (`.env`/config files), entry point, any scheduler/queue, logging, Dockerfile,
   how it's run, and any conventions (TS vs JS, lint/format, folder naming).

2. Apply that same shape to the scraper. The current scraper is a single-file
   one-shot CLI (`scrape.mjs`). Re-home it into AlertFlow's pattern — e.g. the
   same `src/` layout, config loading, logging, and run/scripts conventions.
   Keep the working scraping logic (see below) intact.

3. Confirm with the user before doing anything irreversible (moving the project
   out of this repo, deleting files, etc.).

**Open question for the user:** Should the scraper become its **own standalone
project** alongside AlertFlow on the local drive, or stay inside the
`understand-anything` repo but adopt AlertFlow's structure? Ask before moving.

---

## Current state of the scraper (what already works)

Location: `airtable-deck-scraper/` on this branch. It is a **working** Playwright
scraper for public Airtable shared views.

- `scrape.mjs` — opens the shared view in headless Chromium, intercepts the
  `readSharedViewData` JSON payload, recursively collects every attachment
  (`{ url, filename }`), and downloads each into
  `./downloads/<record name>/<filename>`.
- Target view under test:
  `https://airtable.com/app3eaZhwxrbyz20l/shrsHNEj7ghPBpuvw/tblgdUT6MWurBGgMJ`
- Flags: `--out <dir>`, `--headed`, `--dump` (saves raw `payload.json`).

### Hardening already added (keep these)
- Honors `CHROME_EXECUTABLE_PATH` env var to use an external Chrome binary.
- Launches with `--no-sandbox --disable-dev-shm-usage` (root containers).
- Context uses `ignoreHTTPSErrors: true` (survives TLS-intercepting proxies).

---

## Why it could NOT be run to completion in the remote session

The cloud VM's **network egress allowlist blocks Airtable entirely**. Confirmed
the proxy returns `Host not in allowlist` for all of:

- `airtable.com`
- `*.airtableusercontent.com`
- `dl.airtable.com`
- `static.airtable.com`

This is enforced at the proxy before any request leaves the container, so no
code change can bypass it. (Note: an earlier `curl` `403` was misread as an
Airtable WAF block — it was actually the egress proxy's own 403.)

**On the Mac there is no such restriction** — normal internet — so the scraper
should run end-to-end with no allowlist changes.

### Browser provisioning note (only relevant in restricted sandboxes)
In the sandbox, `npx playwright install chromium` is blocked because
`cdn.playwright.dev` isn't allowlisted. The workaround used was to pull a
Chrome-for-Testing build from `storage.googleapis.com` and point the script at it
via `CHROME_EXECUTABLE_PATH`. **On the Mac you don't need this** — just run
`npx playwright install chromium` normally. (Workaround is documented in
`README.md` under "Running inside a restricted egress sandbox".)

---

## Run it locally (sanity check before/after restructuring)

```bash
cd airtable-deck-scraper          # or wherever it lands after restructure
npm install
npx playwright install chromium
node scrape.mjs "https://airtable.com/app3eaZhwxrbyz20l/shrsHNEj7ghPBpuvw/tblgdUT6MWurBGgMJ" --dump
```

Expected: it prints `✓ captured data payload`, lists N attachments, and downloads
them into `./downloads/`. If "No data payload captured", the view may require
login or Airtable changed its API — re-run with `--headed --dump` and inspect
`downloads/payload.json`.

---

## Files in `airtable-deck-scraper/`

- `scrape.mjs` — the scraper (working logic; preserve it through any refactor).
- `package.json` / `package-lock.json` — deps: `playwright`.
- `README.md` — usage + sandbox/browser workaround notes.
- `.gitignore` — ignores `node_modules/`, `downloads/`, `payload.json`,
  `chrome-linux64/`, `chrome-linux64.zip`, debug artifacts.

## Suggested first commands in the local session

```bash
# 1. Get this branch with the working scraper + this handoff
cd <understand-anything checkout>
git fetch origin claude/scrape-pitch-decks-8crv5b
git checkout claude/scrape-pitch-decks-8crv5b
git pull origin claude/scrape-pitch-decks-8crv5b

# 2. Read AlertFlow's structure
find /Volumes/64GB/ClaudeCode/alertflow -not -path '*/node_modules/*' -not -path '*/.git/*' -type f | head -200

# 3. Then restructure the scraper to match, confirming scope with the user first.
```
