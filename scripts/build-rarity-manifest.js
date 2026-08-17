#!/usr/bin/env node
// Opening history and stats — rarity manifest (roadmap S-06, Phase 2).
//
// The admin panel's observed-vs-advertised rarity comparison needs the
// *advertised* side: each case page's own `pfPercent` weights, summed per
// `color` band. Those weights live only inside each page's inline
// `var __case = {...}` object literal (101 pages, never centralized) — the
// admin panel is a separate static page with no access to any one case
// page's inline data at runtime.
//
// Rather than have the admin panel fetch and parse up to 101 HTML pages on
// every load (slow, and against the spirit of "compute on read from a
// stored source", not "re-derive from the archive on every render"), this
// script does the extraction once, offline, at build time — the same
// pattern build-upgrade-catalogue.js already established for the Upgrader
// page: parse everything out of the mirror, write one generated static
// JS file back into the mirror, load it as a plain <script> so the data is
// available synchronously with zero runtime requests.
//
// Extraction technique (brace-balancing, quote-aware, then `new Function`
// eval) is copied from build-image-manifest.js's parseCaseFromHtml — that
// script already solved "read var __case out of an HTML page reliably";
// no reason to re-derive it.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const MIRROR_ROOT = path.join(ROOT, 'public', 'keydrop');
const EN_DIR = path.join(MIRROR_ROOT, 'en');
const OUT_PATH = path.join(MIRROR_ROOT, 'web', 'KD', 'static', 'rarity-manifest.js');

const CASE_DIRS = [
  path.join(EN_DIR, 'category'),
  path.join(EN_DIR, 'skins', 'category'),
];

function listCasePages() {
  const pages = [];
  for (const dir of CASE_DIRS) {
    for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.html')).sort()) {
      pages.push(path.join(dir, f));
    }
  }
  return pages;
}

// Quote-aware brace matcher — identical to build-image-manifest.js's
// extractBalancedObjectLiteral. Duplicated rather than imported: these are
// small standalone build scripts with no shared module today, and neither
// is on any runtime path.
function extractBalancedObjectLiteral(html, startBraceIndex) {
  let depth = 0;
  let inString = null;
  let escaped = false;
  for (let i = startBraceIndex; i < html.length; i++) {
    const ch = html[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === inString) inString = null;
      continue;
    }
    if (ch === "'" || ch === '"') {
      inString = ch;
      continue;
    }
    if (ch === '{') {
      depth++;
    } else if (ch === '}') {
      depth--;
      if (depth === 0) return html.slice(startBraceIndex, i + 1);
    }
  }
  return null;
}

function parseCaseFromHtml(html, relPath) {
  const markerIdx = html.indexOf('var __case');
  if (markerIdx === -1) throw new Error(`${relPath}: no "var __case" declaration found`);
  const braceIdx = html.indexOf('{', markerIdx);
  if (braceIdx === -1) throw new Error(`${relPath}: "var __case" found but no opening brace`);
  const objectText = extractBalancedObjectLiteral(html, braceIdx);
  if (!objectText) throw new Error(`${relPath}: __case object literal never balanced`);
  // eslint-disable-next-line no-new-func
  return new Function(`"use strict"; return (${objectText});`)();
}

const manifest = {};
const failures = [];
let caseCount = 0;
let itemCount = 0;

for (const file of listCasePages()) {
  const relPath = path.relative(ROOT, file);
  const html = fs.readFileSync(file, 'utf8');
  let data;
  try {
    data = parseCaseFromHtml(html, relPath);
  } catch (err) {
    failures.push(`${relPath}: ${err.message}`);
    continue;
  }
  const title = typeof data.title === 'string' ? data.title.trim() : '';
  const items = Array.isArray(data.items) ? data.items : [];
  if (!title || !items.length) {
    failures.push(`${relPath}: missing title or empty items array`);
    continue;
  }
  if (manifest[title]) {
    // Titles are the join key the admin panel uses (history entries store
    // caseTitle, not a page path) — measured unique across all 101 pages
    // (roadmap S-06 research), so a collision here is a real archive
    // anomaly worth surfacing rather than silently overwriting.
    failures.push(`${relPath}: duplicate case title "${title}" (already seen from another page)`);
    continue;
  }

  const colors = {};
  let total = 0;
  for (const item of items) {
    itemCount++;
    const color = typeof item.color === 'string' && item.color ? item.color : 'unknown';
    const pf = typeof item.pfPercent === 'number' ? item.pfPercent : 0;
    colors[color] = (colors[color] || 0) + pf;
    total += pf;
  }
  caseCount++;
  manifest[title] = {
    colors,
    total: Math.round(total * 10000) / 10000,
  };
}

if (failures.length) {
  console.error(`build-rarity-manifest: ${failures.length} page(s) failed extraction:`);
  for (const f of failures) console.error(`  - ${f}`);
  process.exit(1);
}

const header =
  '// GENERATED by scripts/build-rarity-manifest.js — do not hand-edit.\n' +
  '// Per-case-title advertised drop-rarity weights: for every one of the\n' +
  "// mirror's case pages, the summed pfPercent of every item sharing a\n" +
  '// `color` band. Keyed by case `title` (unique across all 101 pages),\n' +
  '// the same field opening-history-stats (S-06) history entries record as\n' +
  '// `caseTitle` — this is how kd-admin-7f3a91.html joins an observed\n' +
  '// history entry back to the drop table that produced it. See\n' +
  '// opening-history-stats/plan.md Phase 2.\n';

fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true });
fs.writeFileSync(OUT_PATH, `${header}window.__rarityManifest = ${JSON.stringify(manifest)};\n`);

console.log(`build-rarity-manifest: ${caseCount} case(s), ${itemCount} item(s)`);
console.log(`written to ${path.relative(ROOT, OUT_PATH)}`);
