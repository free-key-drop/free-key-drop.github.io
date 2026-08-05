#!/usr/bin/env node
// Image recovery — Phase 1: the authoritative manifest (roadmap S-13).
//
// Structurally parses the `items` and `topDrops` arrays out of every en/
// case page's inline `var __case = {...}` object literal, and emits one
// manifest entry per distinct LOCAL TARGET PATH (the path simulator.js's
// existing `localImageUrl()` rewrite resolves a CDN URL to). That is the
// dedup key, not the CDN URL and not the item title — the same file is
// referenced by many item rows, and a `?12`-style cache-buster on the URL
// is not part of the filename.
//
// This is a read-only, offline inventory job. It never fetches anything
// and never writes into public/keydrop/ itself — only into
// context/changes/image-recovery/ (manifest.json + gap-report.md).
//
// Deliberately NOT a line-oriented regex over the page: `__case` is a JS
// object literal (unquoted keys, single-quoted strings, trailing commas —
// not valid standalone JSON) spanning hundreds of lines. It is extracted by
// brace-balancing (quote-aware) from `var __case = ` to the matching `}`,
// then evaluated as a JS expression. That is safe here because the input is
// this repo's own already-downloaded mirror content, not third-party input
// fetched at run time.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const MIRROR_ROOT = path.join(ROOT, 'public', 'keydrop');
const EN_DIR = path.join(MIRROR_ROOT, 'en');
const OUT_DIR = path.join(ROOT, 'context', 'changes', 'image-recovery');
const MANIFEST_PATH = path.join(OUT_DIR, 'manifest.json');
const GAP_REPORT_PATH = path.join(OUT_DIR, 'gap-report.md');

const CASE_DIRS = [
  { dir: path.join(EN_DIR, 'category'), rel: 'en/category' },
  { dir: path.join(EN_DIR, 'skins', 'category'), rel: 'en/skins/category' },
];

const WEAR_CODE_TO_NAME = {
  FN: 'Factory New',
  MW: 'Minimal Wear',
  FT: 'Field-Tested',
  WW: 'Well-Worn',
  BS: 'Battle-Scarred',
};
const WEAR_NAMES = Object.values(WEAR_CODE_TO_NAME);
const WEAR_NAME_TO_CODE = Object.fromEntries(
  Object.entries(WEAR_CODE_TO_NAME).map(([code, name]) => [name, code])
);

// ---------------------------------------------------------------------------
// Page discovery
// ---------------------------------------------------------------------------

function listCasePages() {
  const pages = [];
  for (const { dir, rel } of CASE_DIRS) {
    const files = fs
      .readdirSync(dir)
      .filter((f) => f.endsWith('.html'))
      .sort(); // deterministic traversal order → deterministic manifest
    for (const f of files) {
      pages.push({ absPath: path.join(dir, f), relPath: `${rel}/${f}` });
    }
  }
  return pages;
}

// ---------------------------------------------------------------------------
// Structural extraction of `var __case = {...}`
// ---------------------------------------------------------------------------

// Quote-aware brace matcher: walks the text from the opening `{` of the
// __case object literal to its matching closing `}`, treating characters
// inside single- or double-quoted strings (including escaped quotes) as
// inert so an unbalanced brace or quote character *inside* a title string
// (e.g. an apostrophe in "'The Doctor' Romanov") can't desync the count.
function extractBalancedObjectLiteral(html, startBraceIndex) {
  let depth = 0;
  let inString = null; // "'" | '"' | null
  let escaped = false;
  for (let i = startBraceIndex; i < html.length; i++) {
    const ch = html[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === inString) {
        inString = null;
      }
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
      if (depth === 0) {
        return html.slice(startBraceIndex, i + 1);
      }
    }
  }
  return null; // unterminated — caller reports this as a parse failure
}

function parseCaseFromHtml(html, relPath) {
  const marker = 'var __case';
  const markerIdx = html.indexOf(marker);
  if (markerIdx === -1) {
    throw new Error(`${relPath}: no "var __case" declaration found`);
  }
  const braceIdx = html.indexOf('{', markerIdx);
  if (braceIdx === -1) {
    throw new Error(`${relPath}: "var __case" found but no opening brace`);
  }
  const objectText = extractBalancedObjectLiteral(html, braceIdx);
  if (!objectText) {
    throw new Error(`${relPath}: __case object literal never balanced (unterminated)`);
  }
  try {
    // eslint-disable-next-line no-new-func
    return new Function(`"use strict"; return (${objectText});`)();
  } catch (err) {
    throw new Error(`${relPath}: __case did not evaluate as a JS expression — ${err.message}`);
  }
}

// ---------------------------------------------------------------------------
// CDN URL → local target path (mirrors simulator.js's localImageUrl exactly)
// ---------------------------------------------------------------------------

function resolveIconTargetPath(url) {
  const m = String(url).match(/\/csgo_icons\/([^?#]+)/);
  return m ? `csgo_icons/${m[1]}` : null;
}

function resolveCoverTargetPath(url) {
  const m = String(url).match(/\/games\/item\/[^/]+\/([^/?#]+)$/);
  return m ? `images/games/${m[1]}` : null;
}

// ---------------------------------------------------------------------------
// Manifest accumulation
// ---------------------------------------------------------------------------

// targetPath -> accumulator
const acc = new Map();
const unnameable = [];
const parseFailures = [];
let totalItemRecords = 0;
let totalItemRecordsMissing = 0; // undeduped — for the 601 reconciliation
let totalTopDropRecords = 0;
let totalTopDropRecordsMissing = 0;
const dataAnomalies = [];

function getEntry(targetPath, assetClass) {
  let e = acc.get(targetPath);
  if (!e) {
    e = {
      targetPath,
      assetClass,
      originalUrls: new Map(), // url (no query string) -> count
      fullTitles: new Map(), // fullTitle -> count
      wearNames: new Map(), // wear full name -> count
      refs: [],
    };
    acc.set(targetPath, e);
  }
  return e;
}

function bump(map, key) {
  if (key === undefined || key === null) return;
  map.set(key, (map.get(key) || 0) + 1);
}

// Best-effort cleanup for the one known dirty record in the archive itself
// (m4.html topDrops: condition literally reads "Dragon King) (Field-Tested",
// a scrape artifact upstream in keydrop's own data, not a parsing bug here).
// Search for any of the five canonical wear names as a substring so garbage
// around it doesn't prevent resolving the real wear.
function normalizeConditionString(condition, relPath, context) {
  if (!condition) return null;
  if (WEAR_NAMES.includes(condition)) return condition;
  const found = WEAR_NAMES.find((name) => condition.includes(name));
  if (found) {
    dataAnomalies.push({
      page: relPath,
      context,
      raw: condition,
      resolvedTo: found,
      note: 'condition string contained extra characters beyond the canonical wear name; extracted the canonical substring',
    });
    return found;
  }
  dataAnomalies.push({
    page: relPath,
    context,
    raw: condition,
    resolvedTo: null,
    note: 'condition string did not contain any recognised wear name',
  });
  return null;
}

function processItems(items, relPath) {
  if (!Array.isArray(items)) return;
  for (const item of items) {
    totalItemRecords++;
    const fullTitle = typeof item.fullTitle === 'string' ? item.fullTitle.trim() : '';

    let targetPath = null;
    let assetClass = null;
    let originalUrl = null;

    if (typeof item.icon === 'string' && item.icon) {
      assetClass = 'skin-icon';
      originalUrl = item.icon.split('?')[0];
      targetPath = resolveIconTargetPath(item.icon);
    } else if (typeof item.cover === 'string' && item.cover) {
      assetClass = 'game-cover';
      originalUrl = item.cover.split('?')[0];
      targetPath = resolveCoverTargetPath(item.cover);
    }

    if (!targetPath) {
      // No recognisable image reference on this item at all (shouldn't
      // happen given the archive's own shape, but don't silently drop it).
      unnameable.push({
        page: relPath,
        section: 'items',
        itemId: item.id ?? null,
        fullTitle: fullTitle || null,
        reason: 'no resolvable icon/cover URL on this item record',
      });
      continue;
    }

    const onDiskNow = fs.existsSync(path.join(MIRROR_ROOT, targetPath));
    if (!onDiskNow) totalItemRecordsMissing++;

    if (!fullTitle) {
      unnameable.push({
        page: relPath,
        section: 'items',
        itemId: item.id ?? null,
        targetPath,
        reason: 'empty or missing fullTitle',
      });
    }

    const entry = getEntry(targetPath, assetClass);
    bump(entry.originalUrls, originalUrl);
    if (fullTitle) bump(entry.fullTitles, fullTitle);

    if (assetClass === 'skin-icon') {
      const pf = Array.isArray(item.pf) ? item.pf : [];
      if (pf.length === 0) {
        // no pf entries at all — leave wear unresolved for this reference
      }
      for (const p of pf) {
        const code = p && typeof p.rarity === 'string' ? p.rarity : '';
        if (code === '') {
          // Explicit "no wear" — CS2 agents/characters and similar items
          // have no wear tier. Not an error; just record nothing.
          continue;
        }
        const name = WEAR_CODE_TO_NAME[code];
        if (name) {
          bump(entry.wearNames, name);
        } else {
          dataAnomalies.push({
            page: relPath,
            context: `items[${item.id ?? '?'}].pf[].rarity`,
            raw: code,
            resolvedTo: null,
            note: 'unrecognised pf.rarity code (not one of FN/MW/FT/WW/BS/"")',
          });
        }
      }
    }

    entry.refs.push({
      page: relPath,
      section: 'items',
      itemId: item.id ?? null,
      fullTitle: fullTitle || null,
    });
  }
}

function processTopDrops(topDrops, relPath) {
  if (!Array.isArray(topDrops)) return; // null on all game-key pages
  for (const drop of topDrops) {
    totalTopDropRecords++;
    const title = typeof drop.title === 'string' ? drop.title.trim() : '';
    const subtitle = typeof drop.subtitle === 'string' ? drop.subtitle.trim() : '';
    const fullTitle = subtitle ? `${title} | ${subtitle}` : title;

    if (typeof drop.icon !== 'string' || !drop.icon) {
      unnameable.push({
        page: relPath,
        section: 'topDrops',
        dropId: drop.id ?? null,
        fullTitle: fullTitle || null,
        reason: 'no resolvable icon URL on this topDrops record',
      });
      continue;
    }

    const originalUrl = drop.icon.split('?')[0];
    const targetPath = resolveIconTargetPath(drop.icon);
    if (!targetPath) {
      unnameable.push({
        page: relPath,
        section: 'topDrops',
        dropId: drop.id ?? null,
        fullTitle: fullTitle || null,
        reason: 'icon URL did not match the expected csgo_icons pattern',
      });
      continue;
    }

    const onDiskNow = fs.existsSync(path.join(MIRROR_ROOT, targetPath));
    if (!onDiskNow) totalTopDropRecordsMissing++;

    if (!fullTitle) {
      unnameable.push({
        page: relPath,
        section: 'topDrops',
        dropId: drop.id ?? null,
        targetPath,
        reason: 'empty or missing title/subtitle',
      });
    }

    const entry = getEntry(targetPath, 'skin-icon');
    bump(entry.originalUrls, originalUrl);
    if (fullTitle) bump(entry.fullTitles, fullTitle);

    const wearName = normalizeConditionString(
      drop.condition,
      relPath,
      `topDrops[${drop.id ?? '?'}].condition`
    );
    if (wearName) bump(entry.wearNames, wearName);

    entry.refs.push({
      page: relPath,
      section: 'topDrops',
      dropId: drop.id ?? null,
      fullTitle: fullTitle || null,
    });
  }
}

// ---------------------------------------------------------------------------
// Run
// ---------------------------------------------------------------------------

const pages = listCasePages();
for (const { absPath, relPath } of pages) {
  const html = fs.readFileSync(absPath, 'utf8');
  let caseObj;
  try {
    caseObj = parseCaseFromHtml(html, relPath);
  } catch (err) {
    parseFailures.push({ page: relPath, error: err.message });
    continue;
  }
  processItems(caseObj.items, relPath);
  processTopDrops(caseObj.topDrops, relPath);
}

if (parseFailures.length > 0) {
  console.error('Manifest build FAILED — could not structurally parse __case on:');
  for (const f of parseFailures) console.error(`  ${f.page}: ${f.error}`);
  process.exit(1);
}

// Pick a "primary" (most-referenced) value out of a count-map, tie-broken
// alphabetically so re-running is byte-identical even when two candidates
// tie on count.
function primaryOf(countMap) {
  const entries = [...countMap.entries()].sort((a, b) => {
    if (b[1] !== a[1]) return b[1] - a[1];
    return a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0;
  });
  return entries.length ? entries[0][0] : null;
}

const manifestEntries = [];
for (const targetPath of [...acc.keys()].sort()) {
  const e = acc.get(targetPath);
  const onDisk = fs.existsSync(path.join(MIRROR_ROOT, targetPath));

  const fullTitle = primaryOf(e.fullTitles);
  const fullTitleCandidates = [...e.fullTitles.keys()].sort();
  const fullTitleAmbiguous = fullTitleCandidates.length > 1;

  let wear = null;
  let wearCode = null;
  let wearCandidates = [];
  let wearAmbiguous = false;
  if (e.assetClass === 'skin-icon') {
    wearCandidates = [...e.wearNames.keys()].sort();
    wearAmbiguous = wearCandidates.length > 1;
    wear = primaryOf(e.wearNames);
    wearCode = wear ? WEAR_NAME_TO_CODE[wear] : null;
  }

  const originalUrl = primaryOf(e.originalUrls);
  const originalUrlCandidates = [...e.originalUrls.keys()].sort();

  manifestEntries.push({
    targetPath,
    assetClass: e.assetClass,
    onDisk,
    fullTitle,
    fullTitleAmbiguous,
    ...(fullTitleAmbiguous ? { fullTitleCandidates } : {}),
    wear,
    wearCode,
    wearAmbiguous,
    ...(wearAmbiguous ? { wearCandidates } : {}),
    originalUrl,
    ...(originalUrlCandidates.length > 1 ? { originalUrlCandidates } : {}),
    refCount: e.refs.length,
    refs: e.refs.sort((a, b) => (a.page < b.page ? -1 : a.page > b.page ? 1 : 0)),
  });
}

const skinIconEntries = manifestEntries.filter((e) => e.assetClass === 'skin-icon');
const gameCoverEntries = manifestEntries.filter((e) => e.assetClass === 'game-cover');
const nameless = manifestEntries.filter((e) => !e.fullTitle);

const summary = {
  generatedBy: 'scripts/build-image-manifest.js',
  scope: 'public/keydrop/en/ only (14 en/category + 87 en/skins/category pages)',
  pageCount: pages.length,
  totals: {
    skinIcon: {
      distinctReferenced: skinIconEntries.length,
      onDisk: skinIconEntries.filter((e) => e.onDisk).length,
      missing: skinIconEntries.filter((e) => !e.onDisk).length,
    },
    gameCover: {
      distinctReferenced: gameCoverEntries.length,
      onDisk: gameCoverEntries.filter((e) => e.onDisk).length,
      missing: gameCoverEntries.filter((e) => !e.onDisk).length,
    },
  },
  reconciliation: {
    totalItemRecords,
    totalItemRecordsMissing_undeduped: totalItemRecordsMissing,
    totalTopDropRecords,
    totalTopDropRecordsMissing_undeduped: totalTopDropRecordsMissing,
    sumUndedupedMissing: totalItemRecordsMissing + totalTopDropRecordsMissing,
    distinctMissingAfterDedup:
      skinIconEntries.filter((e) => !e.onDisk).length + gameCoverEntries.filter((e) => !e.onDisk).length,
  },
  unnameableCount: unnameable.length,
  dataAnomalyCount: dataAnomalies.length,
};

const manifest = {
  meta: summary,
  unnameable,
  dataAnomalies,
  entries: manifestEntries,
};

fs.mkdirSync(OUT_DIR, { recursive: true });
fs.writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2) + '\n');

console.log(JSON.stringify(summary, null, 2));
