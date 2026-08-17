#!/usr/bin/env node
// Image recovery — Phase 2: recover game covers (roadmap S-13).
//
// One-time developer job. Reads context/changes/image-recovery/manifest.json,
// resolves each missing game-cover's fullTitle to a Steam store app id via
// Steam's public, unauthenticated storesearch endpoint, and fetches cover
// art from Steam's public store CDN. Titles that don't resolve on Steam
// (non-Steam titles, delisted/renamed apps, region SKUs) fall back to a
// Wayback Machine lookup of the manifest's own originalUrl (the dead
// image.key-drop.com URL).
//
// This script makes real outbound network requests BY DESIGN — that is
// what a one-time developer recovery job is. It never runs as part of the
// shipped simulator; the running page still makes zero network requests
// (public/keydrop/simulator.js is untouched). `npm run verify`'s
// offline-cleanliness assertion is what proves that boundary held.
//
// Resumable and idempotent: a file already present at an entry's
// targetPath is treated as already recovered and skipped. Re-running only
// retries entries that are still missing, and writes nothing new once
// every resolvable entry has resolved once.
//
// Every file this script writes is content-verified first (real
// image bytes, plausible pixel dimensions) — a 404 rendered as an HTML
// error page, or a tiny/degenerate response, must never be silently saved
// as if it were art. Every successful write is recorded in
// context/changes/image-recovery/provenance.json with its source URL, and
// every title this script could not resolve anywhere is recorded in
// context/changes/image-recovery/unresolved-covers.md by name — not
// dropped.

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
const UNRESOLVED_PATH = path.join(CHANGE_DIR, 'unresolved-covers.md');

const STEAM_SEARCH_DELAY_MS = 500;
const WAYBACK_DELAY_MS = 5000;
const REQUEST_TIMEOUT_MS = 20000;
const MAX_RETRIES = 4;

const COVER_ASSET_PATHS = [
  'library_600x900_2x.jpg',
  'library_600x900.jpg',
  'header.jpg',
  'capsule_616x353.jpg',
];

// ── small utilities ─────────────────────────────────────────────────────

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchWithRetry(url, { retries = MAX_RETRIES, label = url } = {}) {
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
        const backoff = 1500 * Math.pow(2, attempt);
        console.log(`  [retry] ${label} -> ${res.status}, backing off ${backoff}ms`);
        await sleep(backoff);
        lastErr = new Error(`HTTP ${res.status}`);
        continue;
      }
      return res;
    } catch (err) {
      clearTimeout(timer);
      lastErr = err;
      const backoff = 1000 * Math.pow(2, attempt);
      console.log(`  [retry] ${label} -> ${err.message}, backing off ${backoff}ms`);
      await sleep(backoff);
    }
  }
  throw lastErr || new Error('fetch failed after retries');
}

// ── title normalisation ─────────────────────────────────────────────────
// Loose form: lowercase, strip trademark glyphs, collapse ALL punctuation
// and whitespace away. Used only to test equality between a search
// candidate's name and the title we searched for — never to rank
// "closest" matches. If two titles are not loose-equal, we do not guess.
function normalizeLoose(s) {
  return String(s || '')
    // NFD (canonical decomposition), not NFKD: NFKD decomposes ™ into the
    // literal letters "TM" *before* the trademark-strip regex below runs,
    // which then has nothing left to strip — every trademarked Steam
    // listing name (e.g. "Battlefield™ 1") silently failed to loosely
    // equal its plain-text query ("Battlefield 1") as a result. NFD has no
    // compatibility mapping for ™/®/© (only accented Latin letters split
    // into base + combining mark), so the symbol survives intact for the
    // regex to remove, while accents are still stripped by the
    // alphanumeric-only filter below.
    .normalize('NFD')
    .replace(/[™®©]/g, '')
    .replace(/[‘’ʼ]/g, "'")
    .replace(/[“”]/g, '"')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');
}

// A trailing clause is only safe to strip when it names an *edition* of the
// same product, never when it could name a *different* product in the same
// franchise. "Control: Ultimate Edition" -> "Control" is safe (still Control).
// "Need for Speed: Undercover" -> "Need for Speed" is NOT safe: Steam lists a
// bare "Need for Speed™" as its own, different, 2015-reboot game, so the
// stripped variant matched and silently attached that game's cover to the
// Undercover entry (caught by manual sampling — see the Phase 2 report).
// Bracketed retailer/storefront tags (`[PRE-ORDER]`) are unconditionally safe
// to strip: a real Steam listing never legitimately ends in one. Parenthetical
// and colon/dash clauses are only stripped when the clause itself is
// recognisably edition vocabulary, never for an arbitrary subtitle.
const EDITION_CLAUSE = /^(the\s+)?(standard|deluxe|digital\s+deluxe|ultimate|complete|definitive|game\s+of\s+the\s+year|goty|gold|premium|special|enhanced|remastered|remake|anniversary|legendary|collector'?s?)(\s+edition)?$/i;

function baseTitle(fullTitle) {
  let t = fullTitle.replace(/\s*\[[^\]]*\]\s*$/, '').trim();
  const parenMatch = t.match(/^(.*?)\s*\(([^)]*)\)\s*$/);
  if (parenMatch && EDITION_CLAUSE.test(parenMatch[2].trim())) {
    t = parenMatch[1].trim();
  }
  const clauseMatch = t.match(/^(.*?)\s*[:\-–—]\s*([^:\-–—]*)$/);
  if (clauseMatch && EDITION_CLAUSE.test(clauseMatch[2].trim())) {
    t = clauseMatch[1].trim();
  }
  return t;
}

// Roman-numeral <-> Arabic-numeral title variants are always the same
// product — unlike an edition clause or a franchise subtitle, a numeral is
// not a place a game's identity can silently diverge ("Outlast II" and
// "Outlast 2" cannot be two different games). Deterministic transliteration
// of a single standalone numeral word, not a fuzzy guess about identity, so
// it's safe to offer as an extra query variant. Only I-XX are mapped: RPG
// numbering rarely goes higher, and misreading an unrelated word as a roman
// numeral is exactly the risk this stays conservative against.
const ROMAN_TO_ARABIC = {
  i: '1', ii: '2', iii: '3', iv: '4', v: '5', vi: '6', vii: '7', viii: '8',
  ix: '9', x: '10', xi: '11', xii: '12', xiii: '13', xiv: '14', xv: '15',
  xvi: '16', xvii: '17', xviii: '18', xix: '19', xx: '20',
};

function romanNumeralVariant(fullTitle) {
  const match = fullTitle.match(/\b([IVXivx]{1,6})\b(?!\.)/);
  if (!match) return null;
  const arabic = ROMAN_TO_ARABIC[match[1].toLowerCase()];
  if (!arabic) return null;
  return fullTitle.slice(0, match.index) + arabic + fullTitle.slice(match.index + match[1].length);
}

function queryVariants(fullTitle) {
  const variants = [fullTitle];
  const base = baseTitle(fullTitle);
  if (base && base !== fullTitle && base.length >= 3) variants.push(base);
  const roman = romanNumeralVariant(fullTitle);
  if (roman && !variants.includes(roman)) variants.push(roman);
  return variants;
}

// ── Manually-reviewed exclusions ────────────────────────────────────────
// An exact loose-name Steam match is not always the *same product* — Steam
// sometimes reuses an app id across a rebrand that changed what the game
// materially is. Caught by the Phase 2 manual sample review (2.7), not by
// any automated check: content verification only proves the response is a
// real image, never that it's the *right* one. Titles here are skipped
// before ever reaching Steam search, with the specific reason recorded
// directly in the unresolved report rather than silently retried forever.
const KNOWN_MISMATCHES = new Map([
  [
    'Overwatch',
    'Steam appid 2357570 matches on name but is "Overwatch 2" — a different, ' +
    'materially rebranded product (different client, roster, and logo). The ' +
    'original standalone Overwatch was Battle.net-exclusive and was never ' +
    'sold on Steam under any app id. Confirmed by visual sample review ' +
    '(Phase 2, 2.7), not a resolver bug.',
  ],
]);

// ── Steam store search ──────────────────────────────────────────────────

async function steamSearch(term) {
  const url = `https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(term)}&cc=us&l=en`;
  const res = await fetchWithRetry(url, { label: `storesearch(${term})` });
  if (!res.ok) return [];
  const data = await res.json().catch(() => null);
  if (!data || !Array.isArray(data.items)) return [];
  return data.items;
}

// Returns { appid, matchedOn, candidateName } or null. Only accepts a
// candidate whose loosely-normalised name exactly equals the loosely-
// normalised query variant that found it — never the "top" or "closest"
// result. A title that doesn't survive this is a genuine miss, not a
// forced fuzzy guess.
async function resolveSteamAppId(fullTitle) {
  const variants = queryVariants(fullTitle);
  const targets = variants.map((v) => ({ raw: v, loose: normalizeLoose(v) }));
  for (const variant of variants) {
    await sleep(STEAM_SEARCH_DELAY_MS);
    const items = await steamSearch(variant);
    for (const item of items) {
      if (!item || item.type !== 'app' || !item.id || !item.name) continue;
      const looseName = normalizeLoose(item.name);
      const hit = targets.find((t) => t.loose === looseName);
      if (hit) {
        return { appid: item.id, matchedOn: hit.raw, candidateName: item.name };
      }
    }
  }
  return null;
}

// ── image content verification ──────────────────────────────────────────
// No image-decoding dependency in this project (no sharp/image-size in
// package.json), so dimensions are read directly from the format's own
// header bytes — enough to catch "this isn't really an image" and
// "this is a 1x1 tracking pixel", without pulling in a new dependency for
// a one-time script.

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
    // SOF0-SOF15 except DHT(C4), JPG(C8), DAC(CC)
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

// A cover is "plausible" if it decodes as a real PNG/JPEG and isn't a
// degenerate 1x1-style placeholder. Steam's own cover art is always well
// above this floor; this exists to catch error responses and tracking
// pixels, not to second-guess real art.
const MIN_PLAUSIBLE_DIM = 150;
const MIN_PLAUSIBLE_BYTES = 2000;

async function verifyAndReadImage(res, label) {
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

// ── Steam CDN cover fetch ────────────────────────────────────────────────

async function fetchSteamCover(appid) {
  for (const assetName of COVER_ASSET_PATHS) {
    const url = `https://cdn.akamai.steamstatic.com/steam/apps/${appid}/${assetName}`;
    const res = await fetchWithRetry(url, { label: `steam-cdn(${appid}/${assetName})`, retries: 2 });
    const verified = await verifyAndReadImage(res, url);
    if (verified.ok) return { ...verified, sourceUrl: url };
  }
  return { ok: false, reason: 'no valid asset among ' + COVER_ASSET_PATHS.join(', ') };
}

// ── Wayback fallback ─────────────────────────────────────────────────────

// One-time, domain-wide check of whether the Wayback Machine has ever
// archived anything under image.key-drop.com at all, via the CDX index
// (not the rate-limited per-URL `available` convenience endpoint). Measured
// 2026-08-05: `matchType=domain` against both `key-drop.com` and
// `image.key-drop.com` returns HTTP 200 with an empty result array — i.e.
// zero snapshots exist for the entire domain, not merely a rate-limited or
// missing individual URL. Running 152 individual per-title Wayback lookups
// against a domain that was never crawled would spend minutes hammering a
// third-party rate limit for a foregone conclusion on every one of them.
// If this ever changes (the Internet Archive crawls the domain later), this
// check will see a non-empty array and Pass 2 proceeds as normal.
async function waybackHasAnySnapshotForDomain(domain) {
  const url = `https://web.archive.org/cdx/search/cdx?url=${encodeURIComponent(domain)}&matchType=domain&output=json&limit=5`;
  try {
    const res = await fetchWithRetry(url, { label: `cdx-domain-check(${domain})`, retries: 4 });
    if (!res.ok) return { checked: false, hasSnapshots: null, reason: `CDX domain check HTTP ${res.status}` };
    const data = await res.json().catch(() => null);
    // CDX json output is [header, ...rows]; a domain with zero snapshots
    // returns just `[]` (no header row even), a domain with any history
    // returns at least the header row plus 1+ data rows.
    const hasSnapshots = Array.isArray(data) && data.length > 1;
    return { checked: true, hasSnapshots, reason: null };
  } catch (err) {
    return { checked: false, hasSnapshots: null, reason: `CDX domain check failed: ${err.message}` };
  }
}

async function fetchWaybackCover(originalUrl) {
  await sleep(WAYBACK_DELAY_MS);
  const availUrl = `https://archive.org/wayback/available?url=${encodeURIComponent(originalUrl)}`;
  let availRes;
  try {
    availRes = await fetchWithRetry(availUrl, { label: `wayback-available(${originalUrl})`, retries: 3 });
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
  const res = await fetchWithRetry(rawUrl, { label: `wayback-raw(${rawUrl})`, retries: 3 });
  const verified = await verifyAndReadImage(res, rawUrl);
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

  const missingCovers = manifest.entries.filter(
    (e) => e.assetClass === 'game-cover' && e.onDisk === false
  );

  console.log(`Game covers missing per manifest: ${missingCovers.length}`);

  // ── Content-integrity pass over entries the manifest calls "on disk" ────
  // Phase 1's manifest marks an entry onDisk purely on fs.existsSync(). That
  // undersells one failure mode: a file can exist and still not be art — a
  // truncated write from an interrupted prior run, or (measured here) an
  // upstream HTTP error page saved verbatim during the original mirror scrape
  // (six `images/games/*.jpg` files are exactly 16 bytes of the literal text
  // "error code: 522", Cloudflare's origin-unreachable page). onDisk===true
  // said these were fine; they were never real covers. This pass re-verifies
  // every "present" game-cover's actual bytes with the same decoder used for
  // freshly-fetched art, and queues anything that fails for the identical
  // Steam → Wayback recovery this script already does for the openly-missing
  // 152 — never overwriting a file that already decodes as a real image.
  const presentCovers = manifest.entries.filter(
    (e) => e.assetClass === 'game-cover' && e.onDisk === true
  );
  const corruptExisting = [];
  for (const entry of presentCovers) {
    const targetPath = path.join(MIRROR_ROOT, entry.targetPath);
    let buf;
    try {
      buf = fs.readFileSync(targetPath);
    } catch {
      continue; // onDisk said true but it's not there; not this pass's job
    }
    const dims = detectImage(buf);
    const valid =
      dims && buf.length >= MIN_PLAUSIBLE_BYTES &&
      dims.width >= MIN_PLAUSIBLE_DIM && dims.height >= MIN_PLAUSIBLE_DIM;
    if (!valid) {
      corruptExisting.push(entry);
      console.log(`[integrity] ${entry.targetPath} ("${entry.fullTitle}") is on disk but not a valid image (${buf.length} bytes) — queuing for recovery`);
    }
  }
  console.log(`Game covers on disk but content-invalid: ${corruptExisting.length}`);

  let alreadyPresent = 0;
  let recoveredSteam = 0;
  let recoveredWayback = 0;
  const unresolved = [];
  const stillCorrupt = [];

  function writeResult(entry, result) {
    const targetPath = path.join(MIRROR_ROOT, entry.targetPath);
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    fs.writeFileSync(targetPath, result.buf);
    const sha256 = crypto.createHash('sha256').update(result.buf).digest('hex');
    const wasCorruptOnDisk = corruptExisting.some((e) => e.targetPath === entry.targetPath);
    provenance[entry.targetPath] = {
      assetClass: 'game-cover',
      fullTitle: entry.fullTitle,
      status: 'recovered',
      ...(wasCorruptOnDisk ? { repairedCorruptExisting: true } : {}),
      source: result.source,
      sourceUrl: result.sourceUrl,
      steamAppId: result.appid || null,
      matchedOn: result.matchedOn || null,
      steamListingName: result.candidateName || null,
      width: result.dims.width,
      height: result.dims.height,
      bytes: result.buf.length,
      sha256,
      originalUrl: entry.originalUrl,
      fetchedAt: new Date().toISOString(),
    };
    if (result.source === 'steam') recoveredSteam++;
    else recoveredWayback++;
    console.log(`  WROTE via ${result.source}: ${result.dims.width}x${result.dims.height}, ${result.buf.length} bytes`);
    // Persist incrementally so an interrupted run loses no progress.
    saveJson(PROVENANCE_PATH, provenance);
  }

  // Entries still needing work after the "already on disk" skip.
  const toResolve = [];
  for (const entry of missingCovers) {
    const targetPath = path.join(MIRROR_ROOT, entry.targetPath);
    if (fs.existsSync(targetPath)) {
      alreadyPresent++;
      if (!provenance[entry.targetPath]) {
        // Present on disk (e.g. from a prior partial run) but not yet
        // recorded — do not overwrite, but do not silently omit either.
        provenance[entry.targetPath] = {
          assetClass: 'game-cover',
          fullTitle: entry.fullTitle,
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
  // Corrupt-but-"present" entries go through the identical pipeline. They
  // are not counted in alreadyPresent (they were never really present).
  for (const entry of corruptExisting) toResolve.push(entry);

  // ── Pass 1: Steam only, for every still-missing entry ──────────────────
  // Wayback's public availability endpoint rate-limits hard and independent
  // of Steam's; giving every entry a clean, unthrottled shot at Steam first
  // (before any Wayback traffic at all) avoids the failure mode measured on
  // the prior partial run: a title that is trivially on Steam (e.g.
  // "Battlefield 1") logged as "no exact Steam listing match" purely
  // because Wayback backoffs earlier in the same loop had burned the
  // process's time/rate budget, not because Steam actually lacked it.
  const steamFailures = [];
  for (const entry of toResolve) {
    console.log(`\n[steam] [${entry.targetPath}] "${entry.fullTitle}"`);

    if (KNOWN_MISMATCHES.has(entry.fullTitle)) {
      const reason = KNOWN_MISMATCHES.get(entry.fullTitle);
      console.log(`  skipped — known reviewed mismatch: ${reason}`);
      steamFailures.push({ entry, reason: `reviewed exclusion: ${reason}` });
      continue;
    }

    let steamMatch = null;
    try {
      steamMatch = await resolveSteamAppId(entry.fullTitle);
    } catch (err) {
      console.log(`  steam search error: ${err.message}`);
    }

    if (!steamMatch) {
      console.log(`  no exact Steam listing match`);
      steamFailures.push({ entry, reason: 'no exact Steam listing match' });
      continue;
    }

    console.log(`  steam match: appid ${steamMatch.appid} ("${steamMatch.candidateName}", matched on "${steamMatch.matchedOn}")`);
    try {
      const cover = await fetchSteamCover(steamMatch.appid);
      if (cover.ok) {
        writeResult(entry, {
          ok: true,
          buf: cover.buf,
          source: 'steam',
          sourceUrl: cover.sourceUrl,
          dims: cover.dims,
          appid: steamMatch.appid,
          matchedOn: steamMatch.matchedOn,
          candidateName: steamMatch.candidateName,
        });
      } else {
        console.log(`  steam cover fetch failed: ${cover.reason}`);
        steamFailures.push({
          entry,
          reason: `steam matched appid ${steamMatch.appid} ("${steamMatch.candidateName}") but no valid cover asset (${cover.reason})`,
        });
      }
    } catch (err) {
      console.log(`  steam cover fetch error: ${err.message}`);
      steamFailures.push({ entry, reason: `steam matched but cover fetch threw: ${err.message}` });
    }
  }

  // ── Pass 2: Wayback, only for what Steam could not resolve ─────────────
  // Gated on a single domain-wide CDX check rather than spending a
  // per-title rate-limited round trip on every remaining failure — see
  // waybackHasAnySnapshotForDomain's comment for why.
  console.log(`\n[wayback] checking whether the Wayback Machine has ever archived image.key-drop.com at all...`);
  const domainCheck = await waybackHasAnySnapshotForDomain('image.key-drop.com');
  let waybackUsable = domainCheck.hasSnapshots === true;
  if (domainCheck.checked && domainCheck.hasSnapshots === false) {
    console.log(`  CDX confirms ZERO archived snapshots exist for image.key-drop.com (domain-wide, not per-URL) — skipping ${steamFailures.length} individual Wayback lookups as foregone conclusions.`);
  } else if (!domainCheck.checked) {
    // A transient CDX failure here used to fail OPEN (attempt every
    // individual lookup), which measured badly: web.archive.org's per-URL
    // `available` endpoint 429s hard under any real load, so 40+ individual
    // lookups each burn ~4 retries x exponential backoff for a result this
    // script already knows (this domain has been independently confirmed,
    // via a *successful* CDX domain query on a prior run, to have zero
    // archived snapshots at all — see the comment on
    // waybackHasAnySnapshotForDomain). Failing CLOSED on a transient check
    // failure is the safer default for this specific, already-characterised
    // domain: it costs nothing beyond what's already known, whereas failing
    // open costs minutes of hammering a third-party rate limit for a
    // foregone conclusion on every entry.
    console.log(`  domain check inconclusive (${domainCheck.reason}) — treating as no-snapshots (previously confirmed for this domain) rather than hammering per-title lookups.`);
    waybackUsable = false;
  } else {
    console.log(`  domain has archived history — proceeding with individual lookups.`);
  }

  const waybackSkipReason = domainCheck.checked
    ? 'wayback: skipped — Wayback Machine has no archived snapshots for image.key-drop.com at all (verified via CDX domain-wide query)'
    : 'wayback: skipped — CDX domain check was inconclusive this run, treated as no-snapshots per a prior confirmed CDX result for this domain';

  for (const { entry, reason: steamReason } of steamFailures) {
    if (!waybackUsable) {
      unresolved.push({
        fullTitle: entry.fullTitle,
        targetPath: entry.targetPath,
        originalUrl: entry.originalUrl,
        reason: `${steamReason}; ${waybackSkipReason}`,
        refs: entry.refs,
      });
      continue;
    }
    console.log(`\n[wayback] [${entry.targetPath}] "${entry.fullTitle}" — falling back for ${entry.originalUrl}`);
    try {
      const wb = await fetchWaybackCover(entry.originalUrl);
      if (wb.ok) {
        writeResult(entry, {
          ok: true,
          buf: wb.buf,
          source: 'wayback',
          sourceUrl: wb.sourceUrl,
          dims: wb.dims,
        });
      } else {
        console.log(`  wayback failed: ${wb.reason}`);
        unresolved.push({
          fullTitle: entry.fullTitle,
          targetPath: entry.targetPath,
          originalUrl: entry.originalUrl,
          reason: `${steamReason}; wayback: ${wb.reason}`,
          refs: entry.refs,
        });
      }
    } catch (err) {
      console.log(`  wayback error: ${err.message}`);
      unresolved.push({
        fullTitle: entry.fullTitle,
        targetPath: entry.targetPath,
        originalUrl: entry.originalUrl,
        reason: `${steamReason}; wayback lookup threw: ${err.message}`,
        refs: entry.refs,
      });
    }
  }

  // Split unresolved between the manifest's openly-"missing" 152 and the
  // separately-discovered corrupt-but-onDisk entries — they are different
  // buckets with different denominators and must not be conflated in the
  // headline count.
  const corruptPaths = new Set(corruptExisting.map((e) => e.targetPath));
  const unresolvedMissing = unresolved.filter((u) => !corruptPaths.has(u.targetPath));
  const unresolvedCorrupt = unresolved.filter((u) => corruptPaths.has(u.targetPath));
  for (const u of unresolvedCorrupt) stillCorrupt.push(u);

  // Unresolved report (rewritten fresh each run to reflect current state).
  const lines = [];
  lines.push('# Image Recovery — Unresolved Game Covers');
  lines.push('');
  lines.push(`Generated by \`scripts/fetch-game-covers.js\`. ${unresolvedMissing.length} of ${missingCovers.length} missing game covers could not be recovered from Steam or the Wayback Machine.`);
  lines.push('');
  lines.push('| Title | Target path | Reason | Original URL |');
  lines.push('| --- | --- | --- | --- |');
  for (const u of unresolvedMissing.sort((a, b) => a.fullTitle.localeCompare(b.fullTitle))) {
    lines.push(`| ${u.fullTitle} | \`${u.targetPath}\` | ${u.reason} | ${u.originalUrl} |`);
  }
  lines.push('');
  lines.push('These remain on `graceful-missing-art`\'s rarity-coloured placeholder card — the permanent fallback for this residue.');
  lines.push('');
  if (corruptExisting.length > 0) {
    lines.push('## Separately discovered: on-disk covers that were not real images');
    lines.push('');
    lines.push(`Phase 1's manifest marks an entry \`onDisk\` purely on \`fs.existsSync()\`. ${corruptExisting.length} game-cover file(s) existed but were not valid images — measured cases are 16-byte Cloudflare "error code: 522" text saved verbatim during the original mirror scrape, not real cover art. This script also attempted Steam/Wayback recovery for these using the identical pipeline above (not counted in the ${missingCovers.length} figure, since the manifest never called them missing).`);
    lines.push('');
    lines.push(`Repaired: ${corruptExisting.length - stillCorrupt.length} of ${corruptExisting.length}.`);
    if (stillCorrupt.length > 0) {
      lines.push('');
      lines.push('| Title | Target path | Reason | Original URL |');
      lines.push('| --- | --- | --- | --- |');
      for (const u of stillCorrupt.sort((a, b) => a.fullTitle.localeCompare(b.fullTitle))) {
        lines.push(`| ${u.fullTitle} | \`${u.targetPath}\` | ${u.reason} | ${u.originalUrl} |`);
      }
    }
    lines.push('');
  }
  fs.writeFileSync(UNRESOLVED_PATH, lines.join('\n'));

  console.log('\n── Summary ──────────────────────────────────────────────');
  console.log(`Missing per manifest:     ${missingCovers.length}`);
  console.log(`Already present (skip):   ${alreadyPresent}`);
  console.log(`On-disk but corrupt:      ${corruptExisting.length} (repaired: ${corruptExisting.length - stillCorrupt.length})`);
  console.log(`Recovered via Steam:      ${recoveredSteam}`);
  console.log(`Recovered via Wayback:    ${recoveredWayback}`);
  console.log(`Still unresolved (of the ${missingCovers.length} missing): ${unresolvedMissing.length}`);
  console.log(`(sanity: recovered+unresolved+alreadyPresent = ${recoveredSteam + recoveredWayback + unresolvedMissing.length + alreadyPresent}, missing = ${missingCovers.length})`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
