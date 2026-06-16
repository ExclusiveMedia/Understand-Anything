#!/usr/bin/env node
/**
 * Airtable shared-view attachment scraper.
 *
 * Opens a public Airtable shared view in a headless browser, intercepts the
 * `readSharedViewData` payload that Airtable's frontend loads, walks it for
 * attachment objects (pitch decks, PDFs, images, etc.), and downloads every
 * file into ./downloads, organising files into per-record folders.
 *
 * Usage:
 *   node scrape.mjs "<shared-view-url>" [--out ./downloads] [--headed] [--dump]
 *
 * Example:
 *   node scrape.mjs "https://airtable.com/app3eaZhwxrbyz20l/shrsHNEj7ghPBpuvw/tblgdUT6MWurBGgMJ"
 *
 * Requires: Node >= 18 and Playwright (`npm install` then `npx playwright install chromium`).
 */

import { chromium } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';
import { createWriteStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';
import path from 'node:path';

// ---------- args ----------
const argv = process.argv.slice(2);
const url = argv.find((a) => !a.startsWith('--'));
const getFlagValue = (name) => {
  const i = argv.indexOf(name);
  return i !== -1 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : null;
};
const outDir = path.resolve(getFlagValue('--out') || './downloads');
const headed = argv.includes('--headed');
const dump = argv.includes('--dump'); // write the raw JSON payload to disk for inspection

if (!url) {
  console.error('Usage: node scrape.mjs "<airtable-shared-view-url>" [--out ./downloads] [--headed] [--dump]');
  process.exit(1);
}

// ---------- helpers ----------
const sanitize = (s) =>
  String(s ?? '')
    .replace(/[/\\?%*:|"<>]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 150) || 'untitled';

/** An Airtable attachment cell value is an array of objects with url + filename. */
const isAttachment = (o) =>
  o && typeof o === 'object' && typeof o.url === 'string' && typeof o.filename === 'string';

/** Recursively collect every attachment object found anywhere in a JSON blob. */
function collectAttachments(node, acc = []) {
  if (Array.isArray(node)) {
    for (const v of node) collectAttachments(v, acc);
  } else if (node && typeof node === 'object') {
    if (isAttachment(node)) acc.push(node);
    for (const v of Object.values(node)) collectAttachments(v, acc);
  }
  return acc;
}

/**
 * Try to associate each row with a human-readable label so downloads land in a
 * sensibly named folder. Airtable rows look like { id, cellValuesByColumnId: {...} }.
 */
function extractRows(payload) {
  const rows = payload?.data?.table?.rows || payload?.data?.rows || payload?.rows || [];
  return Array.isArray(rows) ? rows : [];
}

function rowLabel(row, index) {
  const cells = row?.cellValuesByColumnId || row?.cellValuesByColumnName || {};
  for (const v of Object.values(cells)) {
    if (typeof v === 'string' && v.trim()) return v.trim();
    if (typeof v === 'number') return String(v);
  }
  return `record-${index + 1}`;
}

async function download(url, dest) {
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
  await pipeline(Readable.fromWeb(res.body), createWriteStream(dest));
}

// ---------- main ----------
const browser = await chromium.launch({
  headless: !headed,
  // Allow pointing at a manually-provisioned Chrome/Chromium binary (e.g. a
  // Chrome-for-Testing build) when Playwright's own browser download is blocked.
  executablePath: process.env.CHROME_EXECUTABLE_PATH || undefined,
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
});
const context = await browser.newContext({
  // Some corporate / sandbox egress proxies do TLS interception with a CA the
  // bundled browser doesn't trust; don't let that block the scrape.
  ignoreHTTPSErrors: true,
  userAgent:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',
});
const page = await context.newPage();

// Force Airtable to answer with JSON (the app normally requests msgpack).
await page.route('**/readSharedViewData**', async (route) => {
  const headers = { ...route.request().headers() };
  delete headers['x-airtable-accept-msgpack'];
  headers['accept'] = 'application/json';
  await route.continue({ headers });
});

const payloads = [];
page.on('response', async (response) => {
  if (!response.url().includes('readSharedViewData')) return;
  try {
    const json = await response.json();
    payloads.push(json);
    console.log(`✓ captured data payload (${response.url().split('?')[0]})`);
  } catch (e) {
    console.warn(`! could not parse a readSharedViewData response as JSON: ${e.message}`);
  }
});

console.log(`→ opening ${url}`);
await page.goto(url, { waitUntil: 'networkidle', timeout: 90_000 }).catch(() => {});
// Give late XHRs / lazy rows a moment.
await page.waitForTimeout(5_000);
await browser.close();

if (!payloads.length) {
  console.error(
    '✗ No data payload was captured. The view may require a login, or Airtable changed its API.\n' +
      '  Re-run with --headed to watch the browser, and with --dump to save raw responses.',
  );
  process.exit(2);
}

await mkdir(outDir, { recursive: true });
if (dump) {
  await writeFile(path.join(outDir, 'payload.json'), JSON.stringify(payloads, null, 2));
  console.log(`• wrote raw payload(s) to ${path.join(outDir, 'payload.json')}`);
}

// Build a download plan: prefer per-row folders, fall back to a flat dump.
const plan = [];
const seen = new Set();
for (const payload of payloads) {
  const rows = extractRows(payload);
  if (rows.length) {
    rows.forEach((row, i) => {
      const folder = sanitize(rowLabel(row, i));
      for (const att of collectAttachments(row)) {
        if (seen.has(att.url)) continue;
        seen.add(att.url);
        plan.push({ folder, att });
      }
    });
  }
  // Catch any attachments not nested under a recognisable row shape.
  for (const att of collectAttachments(payload)) {
    if (seen.has(att.url)) continue;
    seen.add(att.url);
    plan.push({ folder: '_misc', att });
  }
}

if (!plan.length) {
  console.error('✗ Data captured but no attachments found. Re-run with --dump and inspect payload.json.');
  process.exit(3);
}

console.log(`\nFound ${plan.length} attachment(s). Downloading to ${outDir}\n`);
let ok = 0;
let fail = 0;
for (const [i, { folder, att }] of plan.entries()) {
  const dir = path.join(outDir, folder);
  await mkdir(dir, { recursive: true });
  const base = sanitize(att.filename) || `file-${i + 1}`;
  const dest = path.join(dir, base);
  process.stdout.write(`[${i + 1}/${plan.length}] ${folder}/${base} ... `);
  try {
    await download(att.url, dest);
    console.log('done');
    ok++;
  } catch (e) {
    console.log(`FAILED (${e.message})`);
    fail++;
  }
}

console.log(`\n✔ Finished: ${ok} downloaded, ${fail} failed. Files in ${outDir}`);
