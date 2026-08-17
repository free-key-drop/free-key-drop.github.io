#!/usr/bin/env node
// Image recovery — Phase 3 (part 1): recover CS:GO/CS2 skin icons (roadmap S-13).
//
// One-time developer job. Reads context/changes/image-recovery/manifest.json,
// reconstructs each missing skin icon's Steam Community Market hash name from
// `fullTitle` + `wear` (e.g. "AK-47 | Wild Lotus" + "Factory New" ->
// "AK-47 | Wild Lotus (Factory New)"), resolves it against Steam's public,
// unauthenticated market search endpoint, and fetches the matched listing's
// economy icon image. Titles that don't resolve on Steam fall back to a
// Wayback Machine lookup of the manifest's own originalUrl (the dead
// cdn.key-drop.com URL).
//
// This script makes real outbound network requests BY DESIGN — that is what
// a one-time developer recovery job is. It never runs as part of the shipped
// simulator; the running page still makes zero network requests
// (public/keydrop/simulator.js is untouched). `npm run verify`'s
// offline-cleanliness assertion is what proves that boundary held.
//
// Resumable and idempotent: a file already present at an entry's targetPath
// is treated as already recovered and skipped. Re-running only retries
// entries that are still missing.
//
// Matching discipline (this matters more here than for game covers — a
// "close enough" match is a WRONG SKIN, not a wrong box-art crop, and is
// just as bad as no image at all): a Steam market search result is only
// accepted when its `hash_name` is EXACTLY equal (byte-for-byte, including
// the ★ glyph, "StatTrak™", the pipe, and the wear parenthetical) to the
// market hash name we reconstructed. No fuzzy/loose matching is used at all
// for skins, unlike the game-cover fetcher's loose-normalised title match —
// Steam market hash names are already the source's own canonical strings,
// so an exact match is the correct bar, not merely the safe one.
//
// Wear ambiguity: Phase 1's manifest flags `wearAmbiguous: true` on entries
// where keydrop's own item row collapses several wear tiers behind one
// shared icon (it could not commit to a single wear from the source data).
// `wear` is still populated on these — the most-referenced candidate — so
// it is tried first; `wearCandidates` (every wear the source data actually
// saw for this row) are tried next, in order, only if the primary wear's
// market hash name does not resolve. Every wear tier of the same pattern
// depicts the same skin (only the surface wear differs), so trying
// alternates on failure cannot produce a wrong-skin result — at worst a
// different wear tier of the correct pattern.

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const MIRROR_ROOT = path.join(ROOT, 'public', 'keydrop');
const CHANGE_DIR = path.join(ROOT, 'context', 'changes', 'image-recovery');
const MANIFEST_PATH = path.join(CHANGE_DIR, 'manifest.json');
const PROVENANCE_PATH = path.join(CHANGE_DIR, 'provenance.json');
const UNRESOLVED_PATH = path.join(CHANGE_DIR, 'unresolved-skins.md');
const NEEDS_REVIEW_PATH = path.join(CHANGE_DIR, 'skins-needs-review.md');

// Steam's market search endpoint is measurably more aggressively
// rate-limited than the store CDN Phase 2 used against — longer base delay,
// longer backoff, fewer concurrent assumptions.
const STEAM_SEARCH_DELAY_MS = 2200;
const STEAM_IMAGE_DELAY_MS = 500;
const WAYBACK_DELAY_MS = 6000;
const REQUEST_TIMEOUT_MS = 20000;
const MAX_RETRIES = 5;

// ── small utilities ─────────────────────────────────────────────────────

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchWithRetry(url, { retries = MAX_RETRIES, label = url, baseBackoff = 2000 } = {}) {
  let lastErr;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      const res = await fetch(url, {
        signal: controller.signal,
        headers: { 'user-agent': 'image-recovery-script/1.0 (offline mirror recovery, one-time run)' },
      });
      clearTimeout(timer);
      if (res.status === 429 || res.status === 503) {
        const backoff = baseBackoff * Math.pow(2, attempt);
        console.log(`  [retry] ${label} -> ${res.status}, backing off ${backoff}ms`);
        await sleep(backoff);
        lastErr = new Error(`HTTP ${res.status}`);
        continue;
      }
      return res;
    } catch (err) {
      clearTimeout(timer);
      lastErr = err;
      const backoff = baseBackoff * Math.pow(2, attempt);
      console.log(`  [retry] ${label} -> ${err.message}, backing off ${backoff}ms`);
      await sleep(backoff);
    }
  }
  throw lastErr || new Error('fetch failed after retries');
}

// ── image content verification ──────────────────────────────────────────
// Same header-byte decoding approach as fetch-game-covers.js (no image
// dependency in this project). Skin icons are smaller than game covers, so
// the plausibility floor is lower — enough to reject a 404/error page or a
// tracking pixel, not to second-guess a real Steam economy image.

function pngDimensions(buf) {
  if (buf.length < 24) return null;
  const isPng =
    buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47 &&
    buf[4] === 0x0d && buf[5] === 0x0a && buf[6] === 0x1a && buf[7] === 0x0a;
  if (!isPng) return null;
  const width = buf.readUInt32BE(16);
  const height = buf.readUInt32BE(20);
  return { width, height };
}

function jpegDimensions(buf) {
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  let offset = 2;
  while (offset + 4 <= buf.length) {
    if (buf[offset] !== 0xff) { offset++; continue; }
    const marker = buf[offset + 1];
    const isSof =
      marker >= 0xc0 && marker <= 0xcf &&
      marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd9)) {
      offset += 2;
      continue;
    }
    const segLen = buf.readUInt16BE(offset + 2);
    if (isSof && offset + 9 <= buf.length) {
      const height = buf.readUInt16BE(offset + 5);
      const width = buf.readUInt16BE(offset + 7);
      return { width, height };
    }
    offset += 2 + segLen;
  }
  return null;
}

function detectImage(buf) {
  const png = pngDimensions(buf);
  if (png) return { format: 'png', ...png };
  const jpeg = jpegDimensions(buf);
  if (jpeg) return { format: 'jpeg', ...jpeg };
  return null;
}

const MIN_PLAUSIBLE_DIM = 48;
const MIN_PLAUSIBLE_BYTES = 800;

async function verifyAndReadImage(res) {
  if (!res.ok) return { ok: false, reason: `HTTP ${res.status}` };
  const contentType = res.headers.get('content-type') || '';
  if (!/^image\//.test(contentType)) {
    return { ok: false, reason: `non-image content-type "${contentType}"` };
  }
  const arrayBuf = await res.arrayBuffer();
  const buf = Buffer.from(arrayBuf);
  if (buf.length < MIN_PLAUSIBLE_BYTES) {
    return { ok: false, reason: `too small (${buf.length} bytes)` };
  }
  const dims = detectImage(buf);
  if (!dims) {
    return { ok: false, reason: 'does not decode as PNG/JPEG' };
  }
  if (dims.width < MIN_PLAUSIBLE_DIM || dims.height < MIN_PLAUSIBLE_DIM) {
    return { ok: false, reason: `implausible dimensions ${dims.width}x${dims.height}` };
  }
  return { ok: true, buf, dims, contentType };
}

// ── market hash name reconstruction ─────────────────────────────────────

function candidateWears(entry) {
  if (!entry.wear) return [null];
  const seen = new Set();
  const ordered = [];
  for (const w of [entry.wear, ...(entry.wearCandidates || [])]) {
    if (w && !seen.has(w)) {
      seen.add(w);
      ordered.push(w);
    }
  }
  return ordered;
}

function marketHashName(fullTitle, wear) {
  return wear ? `${fullTitle} (${wear})` : fullTitle;
}

// ── Known title-localization override ───────────────────────────────────
// One manifest entry ("M4A4 | 龍王") carries a Chinese pattern name instead
// of the English one Steam's market uses. This is not an external guess:
// the archive's OWN data corroborates the English name internally — Phase
// 1's gap-report.md documents that m4.html's topDrops rows for this exact
// pattern carry a corrupted `condition` field that literally contains the
// substring "Dragon King) (Field-Tested" *alongside* the Chinese subtitle
// "龍王" for the same item id. Both fields describe the same skin in
// keydrop's own archived page, so this is a within-source cross-check, not
// a fuzzy trust-my-own-knowledge substitution. Verified directly against a
// live Steam market search: this pattern's actual canonical hash_name is
// "M4A4 | 龍王 (Dragon King) (<wear>)" — Steam keeps BOTH the Chinese name
// and its English translation in the market name for this specific skin,
// not just the English one, so the override appends the translation
// in parens rather than replacing the Chinese text outright. Confirmed to
// be a real, long-standing CS:GO/CS2 market listing (unlike Phase 2's
// Overwatch case, there is no rebrand/ambiguity risk here — "Dragon King"
// names exactly one skin pattern for the M4A4). Scoped to this one
// fullTitle only; no general Chinese-to-English transliteration is
// attempted for anything else.
const KNOWN_TITLE_OVERRIDES = new Map([
  ['M4A4 | 龍王', 'M4A4 | 龍王 (Dragon King)'],
]);

function resolvedFullTitle(fullTitle) {
  return KNOWN_TITLE_OVERRIDES.get(fullTitle) || fullTitle;
}

// ── Steam market search ─────────────────────────────────────────────────

async function steamMarketSearch(query) {
  const url = 'https://steamcommunity.com/market/search/render/?' + new URLSearchParams({
    query,
    appid: '730',
    norender: '1',
  }).toString();
  const res = await fetchWithRetry(url, { label: `market-search(${query})`, baseBackoff: 3000 });
  if (!res.ok) return { ok: false, reason: `HTTP ${res.status}`, results: [] };
  const data = await res.json().catch(() => null);
  if (!data || !Array.isArray(data.results)) return { ok: false, reason: 'malformed search response', results: [] };
  return { ok: true, results: data.results };
}

// Only accepts a result whose hash_name is EXACTLY the market hash name we
// asked for. No normalisation, no "closest" pick — see file header.
function findExactMatch(results, targetHashName) {
  return results.find((r) => r && r.hash_name === targetHashName) || null;
}

async function fetchSteamIcon(iconUrl) {
  const url = `https://community.akamai.steamstatic.com/economy/image/${iconUrl}`;
  await sleep(STEAM_IMAGE_DELAY_MS);
  const res = await fetchWithRetry(url, { label: `economy-image(${iconUrl.slice(0, 24)}...)`, retries: 3, baseBackoff: 1500 });
  const verified = await verifyAndReadImage(res);
  if (verified.ok) return { ...verified, sourceUrl: url };
  return { ok: false, reason: verified.reason };
}

// ── Steam market listing page (fallback for search-invisible items) ─────
// Measured directly during this phase: Steam's search/render endpoint
// returns total_count: 0 for some genuinely-real, high-value items (e.g.
// "AWP | Dragon Lore") at every wear, even though the item's own direct
// market listing page resolves fine (HTTP 200, real icon). This matches
// Valve's known post-2023 behaviour of excluding certain very-high-value
// items from market *search* results while their listing pages remain
// public — a platform quirk, not a naming mismatch. This is a distinct
// public, unauthenticated Steam endpoint (not a different, less-trustworthy
// source), so it's tried as a second-tier check before falling back to
// Wayback.
//
// Verification is strict against false positives: Steam serves a generic
// "Market Item - Steam Community Market" <title> (with no icon anywhere in
// the page) for a market_hash_name that does not exist at all — confirmed
// directly against a deliberately-fabricated hash name. A hit is only
// accepted when the page's own <title> exactly equals
// "<the pattern's base name> - Steam Community Market" (Steam's listing
// page title omits wear and StatTrak — confirmed against known-good pages),
// AND the page contains an extractable economy image URL. Anything else is
// treated as "does not exist", never guessed at.
async function fetchSteamListingIcon(hashName, baseName) {
  const url = `https://steamcommunity.com/market/listings/730/${encodeURIComponent(hashName)}`;
  await sleep(STEAM_SEARCH_DELAY_MS);
  const res = await fetchWithRetry(url, { label: `listing-page(${hashName})`, retries: 3, baseBackoff: 3000 });
  if (!res.ok) return { ok: false, reason: `HTTP ${res.status}` };
  const html = await res.text();
  const titleMatch = html.match(/<title>([^<]*)<\/title>/);
  const title = titleMatch ? titleMatch[1].trim() : '';
  const expectedTitle = `${baseName} - Steam Community Market`;
  if (title !== expectedTitle) {
    return { ok: false, reason: `listing page title "${title}" != expected "${expectedTitle}" (item does not exist under this exact hash name)` };
  }
  const iconMatch = html.match(/economy\/image\/([a-zA-Z0-9_-]+)/);
  if (!iconMatch) {
    return { ok: false, reason: 'listing page title matched but no economy image URL found on page' };
  }
  const icon = await fetchSteamIcon(iconMatch[1]);
  if (!icon.ok) return { ok: false, reason: `listing page matched but icon fetch failed (${icon.reason})` };
  return { ok: true, ...icon, matchedHashName: hashName };
}

// Resolve one manifest entry against Steam. Tries each candidate wear's
// exact market hash name in order until one both (a) has an exact
// hash_name match in search results and (b) yields a content-verified
// image. Returns a result object or a failure reason.
async function resolveViaSteam(entry) {
  const wears = candidateWears(entry);
  const attempts = [];
  const searchTitle = resolvedFullTitle(entry.fullTitle);
  for (const wear of wears) {
    const hashName = marketHashName(searchTitle, wear);
    await sleep(STEAM_SEARCH_DELAY_MS);
    let search;
    try {
      search = await steamMarketSearch(hashName);
    } catch (err) {
      attempts.push(`"${hashName}": search error (${err.message})`);
      continue;
    }
    if (!search.ok) {
      attempts.push(`"${hashName}": search failed (${search.reason})`);
      continue;
    }
    const match = findExactMatch(search.results, hashName);
    if (!match) {
      // Search-invisible items (measured: e.g. "AWP | Dragon Lore" — see
      // fetchSteamListingIcon's header comment) get one more direct-source
      // check before this wear candidate is given up on.
      let listingResult;
      try {
        listingResult = await fetchSteamListingIcon(hashName, searchTitle);
      } catch (err) {
        listingResult = { ok: false, reason: `listing page error: ${err.message}` };
      }
      if (listingResult.ok) {
        return {
          ok: true,
          buf: listingResult.buf,
          dims: listingResult.dims,
          source: 'steam-listing-page',
          sourceUrl: listingResult.sourceUrl,
          matchedHashName: hashName,
          matchedWear: wear,
          steamMarketName: searchTitle,
        };
      }
      attempts.push(`"${hashName}": no exact hash_name match among ${search.results.length} search result(s); ${listingResult.reason}`);
      continue;
    }
    const iconUrl = match.asset_description && match.asset_description.icon_url;
    if (!iconUrl) {
      attempts.push(`"${hashName}": exact match found but no icon_url on asset_description`);
      continue;
    }
    let icon;
    try {
      icon = await fetchSteamIcon(iconUrl);
    } catch (err) {
      attempts.push(`"${hashName}": icon fetch error (${err.message})`);
      continue;
    }
    if (!icon.ok) {
      attempts.push(`"${hashName}": matched but icon fetch failed (${icon.reason})`);
      continue;
    }
    return {
      ok: true,
      buf: icon.buf,
      dims: icon.dims,
      source: 'steam',
      sourceUrl: icon.sourceUrl,
      matchedHashName: hashName,
      matchedWear: wear,
      steamMarketName: match.name,
    };
  }
  return { ok: false, reason: attempts.join('; ') || 'no wear candidates to try' };
}

// ── Wayback fallback ─────────────────────────────────────────────────────
// Same domain-wide-CDX-first strategy as fetch-game-covers.js, applied to
// cdn.key-drop.com (the icon CDN) rather than image.key-drop.com (the game
// cover CDN) — a different domain, so it is checked fresh here rather than
// assumed from Phase 2's result.

async function waybackHasAnySnapshotForDomain(domain) {
  const url = `https://web.archive.org/cdx/search/cdx?url=${encodeURIComponent(domain)}&matchType=domain&output=json&limit=5`;
  try {
    const res = await fetchWithRetry(url, { label: `cdx-domain-check(${domain})`, retries: 5, baseBackoff: 4000 });
    if (!res.ok) return { checked: false, hasSnapshots: null, reason: `CDX domain check HTTP ${res.status}` };
    const data = await res.json().catch(() => null);
    const hasSnapshots = Array.isArray(data) && data.length > 1;
    return { checked: true, hasSnapshots, reason: null };
  } catch (err) {
    return { checked: false, hasSnapshots: null, reason: `CDX domain check failed: ${err.message}` };
  }
}

async function fetchWaybackIcon(originalUrl) {
  await sleep(WAYBACK_DELAY_MS);
  const availUrl = `https://archive.org/wayback/available?url=${encodeURIComponent(originalUrl)}`;
  let availRes;
  try {
    availRes = await fetchWithRetry(availUrl, { label: `wayback-available(${originalUrl})`, retries: 4, baseBackoff: 4000 });
  } catch (err) {
    return { ok: false, reason: `wayback availability check failed: ${err.message}` };
  }
  if (!availRes.ok) return { ok: false, reason: `wayback availability HTTP ${availRes.status}` };
  const availData = await availRes.json().catch(() => null);
  const snap = availData && availData.archived_snapshots && availData.archived_snapshots.closest;
  if (!snap || !snap.available || !snap.timestamp) {
    return { ok: false, reason: 'no wayback snapshot exists for original URL' };
  }
  await sleep(WAYBACK_DELAY_MS);
  const rawUrl = `https://web.archive.org/web/${snap.timestamp}id_/${originalUrl}`;
  const res = await fetchWithRetry(rawUrl, { label: `wayback-raw(${rawUrl})`, retries: 4, baseBackoff: 4000 });
  const verified = await verifyAndReadImage(res);
  if (verified.ok) return { ...verified, sourceUrl: rawUrl };
  return { ok: false, reason: `wayback snapshot found but ${verified.reason}` };
}

// ── main ─────────────────────────────────────────────────────────────────

function loadJson(p, fallback) {
  if (!fs.existsSync(p)) return fallback;
  return JSON.parse(fs.readFileSync(p, 'utf8'));
}

function saveJson(p, data) {
  fs.writeFileSync(p, JSON.stringify(data, null, 2) + '\n');
}

async function main() {
  const manifest = loadJson(MANIFEST_PATH, null);
  if (!manifest) {
    console.error(`Manifest not found at ${MANIFEST_PATH}. Run scripts/build-image-manifest.js first.`);
    process.exit(1);
  }

  const provenance = loadJson(PROVENANCE_PATH, {});

  const missingIcons = manifest.entries.filter(
    (e) => e.assetClass === 'skin-icon' && e.onDisk === false
  );
  console.log(`Skin icons missing per manifest: ${missingIcons.length}`);

  let alreadyPresent = 0;
  let recoveredSteam = 0;
  let recoveredSteamListing = 0;
  let recoveredWayback = 0;
  const unresolved = [];
  const needsReview = [];

  function writeResult(entry, result) {
    const targetPath = path.join(MIRROR_ROOT, entry.targetPath);
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    fs.writeFileSync(targetPath, result.buf);
    const sha256 = crypto.createHash('sha256').update(result.buf).digest('hex');
    provenance[entry.targetPath] = {
      assetClass: 'skin-icon',
      fullTitle: entry.fullTitle,
      wear: entry.wear,
      wearAmbiguous: !!entry.wearAmbiguous,
      status: 'recovered',
      source: result.source,
      sourceUrl: result.sourceUrl,
      matchedHashName: result.matchedHashName || null,
      matchedWear: result.matchedWear || null,
      steamMarketName: result.steamMarketName || null,
      width: result.dims.width,
      height: result.dims.height,
      bytes: result.buf.length,
      sha256,
      originalUrl: entry.originalUrl,
      fetchedAt: new Date().toISOString(),
    };
    if (result.source === 'steam') recoveredSteam++;
    else if (result.source === 'steam-listing-page') recoveredSteamListing++;
    else recoveredWayback++;
    console.log(`  WROTE via ${result.source}: ${result.dims.width}x${result.dims.height}, ${result.buf.length} bytes${result.matchedWear ? ` (wear: ${result.matchedWear})` : ''}`);
    // Persist incrementally so an interrupted run loses no progress.
    saveJson(PROVENANCE_PATH, provenance);
  }

  const toResolve = [];
  for (const entry of missingIcons) {
    const targetPath = path.join(MIRROR_ROOT, entry.targetPath);
    if (fs.existsSync(targetPath)) {
      alreadyPresent++;
      if (!provenance[entry.targetPath]) {
        provenance[entry.targetPath] = {
          assetClass: 'skin-icon',
          fullTitle: entry.fullTitle,
          wear: entry.wear,
          status: 'recovered',
          source: 'unknown-prior-run',
          note: 'file present on disk with no provenance record from this script; left untouched',
          recordedAt: new Date().toISOString(),
        };
        saveJson(PROVENANCE_PATH, provenance);
      }
      continue;
    }
    toResolve.push(entry);
  }
  console.log(`Already on disk (skip): ${alreadyPresent}`);
  console.log(`To resolve this run: ${toResolve.length}`);

  // ── Pass 1: Steam only, for every still-missing entry ──────────────────
  const steamFailures = [];
  let doneCount = 0;
  for (const entry of toResolve) {
    doneCount++;
    console.log(`\n[steam ${doneCount}/${toResolve.length}] [${entry.targetPath}] "${entry.fullTitle}" (wear: ${entry.wear}${entry.wearAmbiguous ? `, ambiguous: ${JSON.stringify(entry.wearCandidates)}` : ''})`);
    let result;
    try {
      result = await resolveViaSteam(entry);
    } catch (err) {
      result = { ok: false, reason: `unexpected error: ${err.message}` };
    }
    if (result.ok) {
      writeResult(entry, result);
    } else {
      console.log(`  steam unresolved: ${result.reason}`);
      steamFailures.push({ entry, reason: result.reason });
    }
  }

  // ── Pass 2: Wayback, only for what Steam could not resolve ─────────────
  console.log(`\n[wayback] checking whether the Wayback Machine has ever archived cdn.key-drop.com at all...`);
  const domainCheck = await waybackHasAnySnapshotForDomain('cdn.key-drop.com');
  let waybackUsable = domainCheck.hasSnapshots === true;
  if (domainCheck.checked && domainCheck.hasSnapshots === false) {
    console.log(`  CDX confirms ZERO archived snapshots exist for cdn.key-drop.com (domain-wide, not per-URL) — skipping ${steamFailures.length} individual Wayback lookups as foregone conclusions.`);
  } else if (!domainCheck.checked) {
    console.log(`  domain check inconclusive (${domainCheck.reason}) — attempting individual Wayback lookups anyway, since (unlike image.key-drop.com) this domain has not been independently confirmed to have zero snapshots.`);
    waybackUsable = true;
  } else {
    console.log(`  domain has archived history — proceeding with individual lookups.`);
  }

  const waybackSkipReason = 'wayback: skipped — Wayback Machine has no archived snapshots for cdn.key-drop.com at all (verified via CDX domain-wide query)';

  for (const { entry, reason: steamReason } of steamFailures) {
    if (!waybackUsable) {
      unresolved.push({
        fullTitle: entry.fullTitle,
        wear: entry.wear,
        targetPath: entry.targetPath,
        originalUrl: entry.originalUrl,
        reason: `${steamReason}; ${waybackSkipReason}`,
      });
      continue;
    }
    console.log(`\n[wayback] [${entry.targetPath}] "${entry.fullTitle}" — falling back for ${entry.originalUrl}`);
    try {
      const wb = await fetchWaybackIcon(entry.originalUrl);
      if (wb.ok) {
        writeResult(entry, { ok: true, buf: wb.buf, dims: wb.dims, source: 'wayback', sourceUrl: wb.sourceUrl });
      } else {
        console.log(`  wayback failed: ${wb.reason}`);
        unresolved.push({
          fullTitle: entry.fullTitle,
          wear: entry.wear,
          targetPath: entry.targetPath,
          originalUrl: entry.originalUrl,
          reason: `${steamReason}; wayback: ${wb.reason}`,
        });
      }
    } catch (err) {
      console.log(`  wayback error: ${err.message}`);
      unresolved.push({
        fullTitle: entry.fullTitle,
        wear: entry.wear,
        targetPath: entry.targetPath,
        originalUrl: entry.originalUrl,
        reason: `${steamReason}; wayback lookup threw: ${err.message}`,
      });
    }
  }

  // Unresolved report (rewritten fresh each run to reflect current state).
  const lines = [];
  lines.push('# Image Recovery — Unresolved Skin Icons');
  lines.push('');
  lines.push(`Generated by \`scripts/fetch-skin-icons.js\`. ${unresolved.length} of ${missingIcons.length} missing skin icons could not be recovered from the Steam Community Market or the Wayback Machine.`);
  lines.push('');
  lines.push('| Title | Wear | Target path | Reason | Original URL |');
  lines.push('| --- | --- | --- | --- | --- |');
  for (const u of unresolved.sort((a, b) => a.fullTitle.localeCompare(b.fullTitle))) {
    lines.push(`| ${u.fullTitle} | ${u.wear || 'n/a'} | \`${u.targetPath}\` | ${u.reason} | ${u.originalUrl} |`);
  }
  lines.push('');
  lines.push('These remain on `graceful-missing-art`\'s rarity-coloured placeholder card — the permanent fallback for this residue.');
  lines.push('');
  fs.writeFileSync(UNRESOLVED_PATH, lines.join('\n'));

  if (needsReview.length > 0) {
    const nrLines = ['# Image Recovery — Skin Icons Needing Human Review', '', ...needsReview];
    fs.writeFileSync(NEEDS_REVIEW_PATH, nrLines.join('\n'));
  }

  console.log('\n── Summary ──────────────────────────────────────────────');
  console.log(`Missing per manifest:     ${missingIcons.length}`);
  console.log(`Already present (skip):   ${alreadyPresent}`);
  console.log(`Recovered via Steam search:   ${recoveredSteam}`);
  console.log(`Recovered via Steam listing:  ${recoveredSteamListing}`);
  console.log(`Recovered via Wayback:        ${recoveredWayback}`);
  console.log(`Still unresolved:             ${unresolved.length}`);
  console.log(`(sanity: recovered+unresolved+alreadyPresent = ${recoveredSteam + recoveredSteamListing + recoveredWayback + unresolved.length + alreadyPresent}, missing = ${missingIcons.length})`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
