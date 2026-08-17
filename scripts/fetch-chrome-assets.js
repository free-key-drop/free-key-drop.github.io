#!/usr/bin/env node
// Image recovery — Phase 3 (part 2): chrome-asset backstop (roadmap S-13).
//
// `graceful-missing-art`'s sibling change `offline-asset-integrity` (F-03)
// already gave 6 permanently-placeholdered page-chrome assets a styled SVG
// fallback, keyed by filename in simulator.js's ABSENT_ASSET_PLACEHOLDERS
// map (see public/keydrop/simulator.js). This script makes exactly ONE
// best-effort attempt to recover the REAL originals for those 6 assets from
// the Wayback Machine, at their original key-drop.com URLs. Anything
// recovered replaces the placeholder in place (the map's value is
// repointed at the real recovered file); anything not recovered is left
// completely untouched — the SVG placeholder remains the fallback exactly
// as F-03 shipped it.
//
// The 6 assets and their original URLs (from
// context/changes/offline-asset-integrity/research.md Finding 3, and
// simulator.js's own ABSENT_ASSET_PLACEHOLDERS comments):
//   - loser-bg.jpg              https://key-drop.com/web/KD/static/images/loser-bg.jpg
//   - uploads/skins/upgrader-blue.png    https://key-drop.com/uploads/skins/upgrader-blue.png
//   - uploads/skins/upgrader-pink.png    https://key-drop.com/uploads/skins/upgrader-pink.png
//   - uploads/skins/upgrader-red.png     https://key-drop.com/uploads/skins/upgrader-red.png
//   - uploads/skins/upgrader-violet.png  https://key-drop.com/uploads/skins/upgrader-violet.png
//   - svgs/pattern.svg          https://key-drop.com/web/KD/static/svgs/pattern.svg
//
// This is a one-time developer job making real outbound network requests
// BY DESIGN. It never runs as part of the shipped simulator.

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const MIRROR_ROOT = path.join(ROOT, 'public', 'keydrop');
const CHANGE_DIR = path.join(ROOT, 'context', 'changes', 'image-recovery');
const PROVENANCE_PATH = path.join(CHANGE_DIR, 'provenance.json');
const SIMULATOR_JS_PATH = path.join(MIRROR_ROOT, 'simulator.js');

const WAYBACK_DELAY_MS = 6000;
const REQUEST_TIMEOUT_MS = 20000;
const MAX_RETRIES = 5;

// filename -> { originalUrl, targetPath (relative to MIRROR_ROOT), kind }
const CHROME_ASSETS = {
  'loser-bg.jpg': {
    originalUrl: 'https://key-drop.com/web/KD/static/images/loser-bg.jpg',
    targetPath: 'web/KD/static/images/loser-bg.jpg',
    kind: 'raster',
  },
  'upgrader-blue.png': {
    originalUrl: 'https://key-drop.com/uploads/skins/upgrader-blue.png',
    targetPath: 'uploads/skins/upgrader-blue.png',
    kind: 'raster',
  },
  'upgrader-pink.png': {
    originalUrl: 'https://key-drop.com/uploads/skins/upgrader-pink.png',
    targetPath: 'uploads/skins/upgrader-pink.png',
    kind: 'raster',
  },
  'upgrader-red.png': {
    originalUrl: 'https://key-drop.com/uploads/skins/upgrader-red.png',
    targetPath: 'uploads/skins/upgrader-red.png',
    kind: 'raster',
  },
  'upgrader-violet.png': {
    originalUrl: 'https://key-drop.com/uploads/skins/upgrader-violet.png',
    targetPath: 'uploads/skins/upgrader-violet.png',
    kind: 'raster',
  },
  'pattern.svg': {
    originalUrl: 'https://key-drop.com/web/KD/static/svgs/pattern.svg',
    targetPath: 'web/KD/static/svgs/pattern.svg',
    kind: 'svg',
  },
};

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchWithRetry(url, { retries = MAX_RETRIES, label = url, baseBackoff = 4000 } = {}) {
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

// ── raster image verification (same header-decode approach as the other
// two recovery scripts in this change) ──────────────────────────────────

function pngDimensions(buf) {
  if (buf.length < 24) return null;
  const isPng =
    buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47 &&
    buf[4] === 0x0d && buf[5] === 0x0a && buf[6] === 0x1a && buf[7] === 0x0a;
  if (!isPng) return null;
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

function jpegDimensions(buf) {
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  let offset = 2;
  while (offset + 4 <= buf.length) {
    if (buf[offset] !== 0xff) { offset++; continue; }
    const marker = buf[offset + 1];
    const isSof = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd9)) { offset += 2; continue; }
    const segLen = buf.readUInt16BE(offset + 2);
    if (isSof && offset + 9 <= buf.length) {
      return { width: buf.readUInt16BE(offset + 7), height: buf.readUInt16BE(offset + 5) };
    }
    offset += 2 + segLen;
  }
  return null;
}

function detectRaster(buf) {
  const png = pngDimensions(buf);
  if (png) return { format: 'png', ...png };
  const jpeg = jpegDimensions(buf);
  if (jpeg) return { format: 'jpeg', ...jpeg };
  return null;
}

async function verifyResponse(res, kind) {
  if (!res.ok) return { ok: false, reason: `HTTP ${res.status}` };
  const contentType = res.headers.get('content-type') || '';
  const arrayBuf = await res.arrayBuffer();
  const buf = Buffer.from(arrayBuf);
  if (buf.length < 200) return { ok: false, reason: `too small (${buf.length} bytes)` };
  if (kind === 'svg') {
    const text = buf.toString('utf8', 0, Math.min(buf.length, 2000));
    const looksLikeSvg = /<svg[\s>]/i.test(text) || /<\?xml/i.test(text);
    const looksLikeHtmlError = /<html/i.test(text) && !looksLikeSvg;
    if (!looksLikeSvg || looksLikeHtmlError) {
      return { ok: false, reason: `does not look like SVG content (content-type "${contentType}")` };
    }
    return { ok: true, buf, contentType, meta: 'svg' };
  }
  if (!/^image\//.test(contentType)) {
    return { ok: false, reason: `non-image content-type "${contentType}"` };
  }
  const dims = detectRaster(buf);
  if (!dims) return { ok: false, reason: 'does not decode as PNG/JPEG' };
  if (dims.width < 32 || dims.height < 32) return { ok: false, reason: `implausible dimensions ${dims.width}x${dims.height}` };
  return { ok: true, buf, dims, contentType };
}

// ── Wayback lookup ───────────────────────────────────────────────────────

async function fetchWaybackAsset(originalUrl, kind) {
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
  const verified = await verifyResponse(res, kind);
  if (verified.ok) return { ...verified, sourceUrl: rawUrl, snapshotTimestamp: snap.timestamp };
  return { ok: false, reason: `wayback snapshot found but ${verified.reason}` };
}

// ── simulator.js patch ───────────────────────────────────────────────────
// Repoints ABSENT_ASSET_PLACEHOLDERS[filename] from the F-03 SVG placeholder
// to the newly-recovered real local file, for exactly the filenames that
// were actually recovered this run. Leaves every other entry (and the
// placeholder SVGs themselves) completely untouched.

function patchSimulatorJs(recoveredFilenames) {
  if (recoveredFilenames.length === 0) return { patched: false, reason: 'nothing recovered' };
  let src = fs.readFileSync(SIMULATOR_JS_PATH, 'utf8');
  let changedCount = 0;
  for (const filename of recoveredFilenames) {
    const asset = CHROME_ASSETS[filename];
    const newUrl = '/keydrop/' + asset.targetPath;
    // Match the exact existing map line for this filename, e.g.:
    //   'loser-bg.jpg': '/keydrop/web/KD/static/images/placeholders/loser-bg.svg',
    const re = new RegExp(
      `('${filename.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}':\\s*)'[^']*'`
    );
    if (!re.test(src)) {
      console.log(`  [warn] could not find ABSENT_ASSET_PLACEHOLDERS entry for "${filename}" in simulator.js — skipping patch for this file`);
      continue;
    }
    src = src.replace(re, `$1'${newUrl}'`);
    changedCount++;
  }
  if (changedCount > 0) {
    fs.writeFileSync(SIMULATOR_JS_PATH, src);
  }
  return { patched: changedCount > 0, changedCount };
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
  const provenance = loadJson(PROVENANCE_PATH, {});
  const filenames = Object.keys(CHROME_ASSETS);

  const results = [];
  const recoveredFilenames = [];

  for (const filename of filenames) {
    const asset = CHROME_ASSETS[filename];
    const targetAbsPath = path.join(MIRROR_ROOT, asset.targetPath);
    const provenanceKey = `chrome-asset:${asset.targetPath}`;

    if (fs.existsSync(targetAbsPath)) {
      console.log(`[skip] ${filename} — already present at ${asset.targetPath}`);
      results.push({ filename, status: 'already-recovered', targetPath: asset.targetPath });
      recoveredFilenames.push(filename); // ensure simulator.js stays patched even on re-run
      continue;
    }

    console.log(`\n[wayback] ${filename} <- ${asset.originalUrl}`);
    let wb;
    try {
      wb = await fetchWaybackAsset(asset.originalUrl, asset.kind);
    } catch (err) {
      wb = { ok: false, reason: `unexpected error: ${err.message}` };
    }

    if (!wb.ok) {
      console.log(`  not recovered: ${wb.reason}`);
      results.push({ filename, status: 'not-recovered', reason: wb.reason, originalUrl: asset.originalUrl });
      continue;
    }

    fs.mkdirSync(path.dirname(targetAbsPath), { recursive: true });
    fs.writeFileSync(targetAbsPath, wb.buf);
    const sha256 = crypto.createHash('sha256').update(wb.buf).digest('hex');
    provenance[provenanceKey] = {
      assetClass: 'chrome-asset',
      filename,
      status: 'recovered',
      source: 'wayback',
      sourceUrl: wb.sourceUrl,
      snapshotTimestamp: wb.snapshotTimestamp,
      ...(wb.dims ? { width: wb.dims.width, height: wb.dims.height } : {}),
      bytes: wb.buf.length,
      sha256,
      originalUrl: asset.originalUrl,
      targetPath: asset.targetPath,
      fetchedAt: new Date().toISOString(),
    };
    saveJson(PROVENANCE_PATH, provenance);
    console.log(`  WROTE ${asset.targetPath} (${wb.buf.length} bytes)`);
    results.push({ filename, status: 'recovered', targetPath: asset.targetPath });
    recoveredFilenames.push(filename);
  }

  const patchResult = patchSimulatorJs(recoveredFilenames);
  console.log(`\nsimulator.js patch: ${patchResult.patched ? `updated ${patchResult.changedCount} entr${patchResult.changedCount === 1 ? 'y' : 'ies'}` : 'no changes needed'}`);

  console.log('\n── Chrome-asset backstop summary ──────────────────────────');
  for (const r of results) {
    console.log(`  ${r.filename}: ${r.status}${r.reason ? ` (${r.reason})` : ''}`);
  }
  const recoveredCount = results.filter((r) => r.status === 'recovered' || r.status === 'already-recovered').length;
  console.log(`\nRecovered: ${recoveredCount}/${filenames.length}. Everything else stays on the F-03 SVG placeholder.`);

  fs.writeFileSync(
    path.join(CHANGE_DIR, 'chrome-assets-result.json'),
    JSON.stringify({ generatedAt: new Date().toISOString(), results }, null, 2) + '\n'
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
