#!/usr/bin/env node
// Upgrader sound recovery (roadmap: upgrader-sound).
//
// The upgrader bundle expects 3 sound files that were never captured in
// the archive: upgrader-tick.mp3, upgrader-won.mp3, upgrader-lost.mp3.
// Howler.js fails silently on the resulting 404s, so the upgrader plays no
// sound at all. This script makes one resumable attempt to recover the
// real files from the Wayback Machine at their true original key-drop.com
// URLs, following the same shape as image-recovery's
// scripts/fetch-chrome-assets.js: availability lookup -> raw snapshot
// fetch -> content verification -> write -> per-file provenance.
//
// Phase 2 (fallback fill): after the Wayback pass, any of the 3 paths
// still not `recovered` gets filled from the archive's existing
// case-opening sounds (loser-tick.mp3 / loser-end.mp3) so the upgrader is
// guaranteed audible today. The fill is provenance-tagged `'fallback'`,
// distinct from `'recovered'`, so a future re-run still retries Wayback
// for it instead of treating the reused bytes as the real find.
//
// Never issues a request whose target host is key-drop.com itself — only
// archive.org / web.archive.org, matching fetch-chrome-assets.js's
// existing precedent exactly.
//
// One-time developer job making real outbound network requests BY DESIGN.
// It never runs as part of the shipped simulator.

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const MIRROR_ROOT = path.join(ROOT, 'public', 'keydrop');
const CHANGE_DIR = path.join(ROOT, 'context', 'changes', 'upgrader-sound');
const PROVENANCE_PATH = path.join(CHANGE_DIR, 'provenance.json');

const WAYBACK_DELAY_MS = 6000;
const REQUEST_TIMEOUT_MS = 20000;
const MAX_RETRIES = 5;
const MIN_MP3_BYTES = 200;

// provenance key -> { originalUrl, targetPath (relative to MIRROR_ROOT) }
const UPGRADER_SOUNDS = {
  'upgrader-tick': {
    originalUrl: 'https://key-drop.com/web/KD/static/sounds/upgrader-tick.mp3',
    targetPath: 'web/KD/static/sounds/upgrader-tick.mp3',
  },
  'upgrader-won': {
    originalUrl: 'https://key-drop.com/web/KD/static/sounds/upgrader-won.mp3',
    targetPath: 'web/KD/static/sounds/upgrader-won.mp3',
  },
  'upgrader-lost': {
    originalUrl: 'https://key-drop.com/web/KD/static/sounds/upgrader-lost.mp3',
    targetPath: 'web/KD/static/sounds/upgrader-lost.mp3',
  },
};

// provenance key -> filename (within the same sounds dir) to reuse when
// Wayback recovery doesn't land. loser-tick for the roll, loser-end (the
// existing single reveal-sound) for both the win and loss settle beat.
const FALLBACK_SOURCES = {
  'upgrader-tick': 'loser-tick.mp3',
  'upgrader-won': 'loser-end.mp3',
  'upgrader-lost': 'loser-end.mp3',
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
        headers: { 'user-agent': 'upgrader-sound-recovery-script/1.0 (offline mirror recovery, one-time run)' },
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

// ── MP3 content verification ─────────────────────────────────────────────
// A real MP3 either starts with an ID3v2 tag ("ID3") or a valid MPEG frame
// sync (0xFF followed by a byte with its top 3 bits set). Anything else —
// an HTML error page, a truncated response, a redirect stub — fails this
// check and is never written to disk.

function looksLikeMp3(buf) {
  if (buf.length < 4) return false;
  const isId3 = buf[0] === 0x49 && buf[1] === 0x44 && buf[2] === 0x33; // "ID3"
  const isFrameSync = buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0;
  return isId3 || isFrameSync;
}

async function verifyResponse(res) {
  if (!res.ok) return { ok: false, reason: `HTTP ${res.status}` };
  const contentType = res.headers.get('content-type') || '';
  const arrayBuf = await res.arrayBuffer();
  const buf = Buffer.from(arrayBuf);
  if (buf.length < MIN_MP3_BYTES) return { ok: false, reason: `too small (${buf.length} bytes)` };
  if (!looksLikeMp3(buf)) {
    return { ok: false, reason: `does not decode as MP3 (content-type "${contentType}")` };
  }
  return { ok: true, buf, contentType };
}

// ── Wayback lookup ───────────────────────────────────────────────────────

async function fetchWaybackAsset(originalUrl) {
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
  const verified = await verifyResponse(res);
  if (verified.ok) return { ...verified, sourceUrl: rawUrl, snapshotTimestamp: snap.timestamp };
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

// ── Fallback fill ────────────────────────────────────────────────────────
// Guarantees a target path is populated even when Wayback didn't recover
// it. Skips the copy when the path is already a `'fallback'` and the file
// is still on disk (nothing to do); re-copies if the file was deleted
// (round-trip restore) even though provenance still says `'fallback'`.

function fillFallback(key, asset, provenance) {
  const targetAbsPath = path.join(MIRROR_ROOT, asset.targetPath);
  const entry = provenance[key];
  const fileExists = fs.existsSync(targetAbsPath);

  if (entry && entry.status === 'fallback' && fileExists) {
    console.log(`  [skip] ${key} — already fallback-filled`);
    return { key, status: 'fallback-unchanged', reusedFrom: entry.reusedFrom };
  }

  const sourceName = FALLBACK_SOURCES[key];
  const sourceAbsPath = path.join(MIRROR_ROOT, 'web', 'KD', 'static', 'sounds', sourceName);
  fs.mkdirSync(path.dirname(targetAbsPath), { recursive: true });
  fs.copyFileSync(sourceAbsPath, targetAbsPath);
  const buf = fs.readFileSync(targetAbsPath);
  const sha256 = crypto.createHash('sha256').update(buf).digest('hex');
  provenance[key] = {
    status: 'fallback',
    reusedFrom: sourceName,
    bytes: buf.length,
    sha256,
    targetPath: asset.targetPath,
    filledAt: new Date().toISOString(),
  };
  saveJson(PROVENANCE_PATH, provenance);
  console.log(`  [fallback] ${key} <- ${sourceName} (${buf.length} bytes)`);
  return { key, status: 'fallback', reusedFrom: sourceName };
}

async function main() {
  const provenance = loadJson(PROVENANCE_PATH, {});
  const keys = Object.keys(UPGRADER_SOUNDS);

  const results = [];

  for (const key of keys) {
    const asset = UPGRADER_SOUNDS[key];
    const targetAbsPath = path.join(MIRROR_ROOT, asset.targetPath);

    // Provenance-driven skip, not file-existence-driven: Phase 2's
    // fallback fill will place bytes at this path too, but that is not a
    // real recovery — only a 'recovered' provenance status means "don't
    // retry Wayback for this file."
    if (provenance[key] && provenance[key].status === 'recovered') {
      console.log(`[skip] ${key} — already recovered from wayback`);
      results.push({ key, status: 'already-recovered', targetPath: asset.targetPath });
      continue;
    }

    console.log(`\n[wayback] ${key} <- ${asset.originalUrl}`);
    let wb;
    try {
      wb = await fetchWaybackAsset(asset.originalUrl);
    } catch (err) {
      wb = { ok: false, reason: `unexpected error: ${err.message}` };
    }

    if (!wb.ok) {
      console.log(`  not recovered: ${wb.reason}`);
      const fallbackResult = fillFallback(key, asset, provenance);
      results.push({ key, status: 'not-recovered', reason: wb.reason, originalUrl: asset.originalUrl, fallback: fallbackResult.status });
      continue;
    }

    fs.mkdirSync(path.dirname(targetAbsPath), { recursive: true });
    fs.writeFileSync(targetAbsPath, wb.buf);
    const sha256 = crypto.createHash('sha256').update(wb.buf).digest('hex');
    provenance[key] = {
      status: 'recovered',
      source: 'wayback',
      sourceUrl: wb.sourceUrl,
      snapshotTimestamp: wb.snapshotTimestamp,
      bytes: wb.buf.length,
      sha256,
      originalUrl: asset.originalUrl,
      targetPath: asset.targetPath,
      fetchedAt: new Date().toISOString(),
    };
    saveJson(PROVENANCE_PATH, provenance);
    console.log(`  WROTE ${asset.targetPath} (${wb.buf.length} bytes)`);
    results.push({ key, status: 'recovered', targetPath: asset.targetPath });
  }

  console.log('\n── Upgrader sound recovery summary ─────────────────────────');
  for (const r of results) {
    const detail = r.fallback ? ` [fallback: ${r.fallback}]` : '';
    console.log(`  ${r.key}: ${r.status}${r.reason ? ` (${r.reason})` : ''}${detail}`);
  }
  const recoveredCount = results.filter((r) => r.status === 'recovered' || r.status === 'already-recovered').length;
  const populatedCount = keys.filter((key) => fs.existsSync(path.join(MIRROR_ROOT, UPGRADER_SOUNDS[key].targetPath))).length;
  console.log(`\nRecovered: ${recoveredCount}/${keys.length}. Populated on disk: ${populatedCount}/${keys.length}.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
