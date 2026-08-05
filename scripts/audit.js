#!/usr/bin/env node
// Structural audit — Tier 1 of `npm run verify` (roadmap F-02).
//
// Asserts whole-set invariants over public/keydrop/en/, scoped to the 101
// case pages (en/category + en/skins/category) unless a check says
// otherwise. It must report the known defects D1 and D2 exactly, with
// accurate counts, until the changes that own them (gamekey-cases-open,
// skins-cases-open) land — a green run on the current tree is a broken
// audit, not a passing one.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const EN_DIR = path.join(ROOT, 'public', 'keydrop', 'en');
const SIMULATOR_PATH = path.join(ROOT, 'public', 'keydrop', 'simulator.js');

function listHtmlFiles(dir) {
  return fs
    .readdirSync(dir)
    .filter((f) => /\.html?$/.test(f))
    .map((f) => path.join(dir, f));
}

function listAllEnFiles(dir) {
  let out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out = out.concat(listAllEnFiles(full));
    else if (/\.html?$/.test(entry.name)) out.push(full);
  }
  return out;
}

function rel(p) {
  return path.relative(ROOT, p);
}

// The 101 case pages are the only pages any roadmap slice promises to open —
// every other en/ page (tos, policy, login, index...) sits outside every
// slice's scope, so "does a case open" checks are scoped to them, not the
// whole en/ tree.
const CASE_PAGES = [
  ...listHtmlFiles(path.join(EN_DIR, 'category')),
  ...listHtmlFiles(path.join(EN_DIR, 'skins', 'category')),
];
const ALL_EN_PAGES = listAllEnFiles(EN_DIR);

const checks = [];
function check(name, hint, fn) {
  checks.push({ name, hint, fn });
}

check('rocket-loader-mangling', 'D1, owned by gamekey-cases-open', () => {
  const MANGLE_RE = /type="[a-f0-9]+-text\/javascript"/g;
  let totalOccurrences = 0;
  const failingPages = [];
  for (const file of CASE_PAGES) {
    const content = fs.readFileSync(file, 'utf8');
    const matches = content.match(MANGLE_RE);
    if (matches && matches.length) {
      totalOccurrences += matches.length;
      failingPages.push(rel(file));
    }
  }
  return {
    pass: failingPages.length === 0,
    summary: failingPages.length
      ? `${failingPages.length} case page(s) retain Rocket Loader mangling (${totalOccurrences} occurrences)`
      : 'no Rocket Loader mangling on any case page',
    details: failingPages,
  };
});

check('simulator-injected', null, () => {
  const missing = CASE_PAGES.filter(
    (f) => !fs.readFileSync(f, 'utf8').includes('/keydrop/simulator.js')
  ).map(rel);
  return {
    pass: missing.length === 0,
    summary: missing.length
      ? `${missing.length} case page(s) do not reference /keydrop/simulator.js`
      : 'all case pages reference /keydrop/simulator.js',
    details: missing,
  };
});

check('session-flags-patched', null, () => {
  const bad = [];
  for (const file of CASE_PAGES) {
    const content = fs.readFileSync(file, 'utf8');
    const hasLoggedIn = /isLoggedIn\s*:\s*true/.test(content);
    const hasLoginZero = /\bLOGIN\s*=\s*0\b/.test(content);
    if (!hasLoggedIn || hasLoginZero) bad.push(rel(file));
  }
  return {
    pass: bad.length === 0,
    summary: bad.length
      ? `${bad.length} case page(s) fail the session-flag invariant`
      : 'all case pages carry isLoggedIn: true and no var LOGIN = 0',
    details: bad,
  };
});

// The load-bearing check: compares *declared* endpoints against *matched*
// interception patterns rather than hardcoding either list, so it converts
// D2's runtime-only failure class into something greppable for good.
check('endpoint-coverage', 'D2, typically owned by skins-cases-open', () => {
  const declared = new Set();
  const ENDPOINT_RE = /\b(?:open|balance|sell|sellAll)\s*:\s*'([^']+)'/g;
  for (const file of ALL_EN_PAGES) {
    const content = fs.readFileSync(file, 'utf8');
    for (const m of content.matchAll(ENDPOINT_RE)) declared.add(m[1]);
  }

  const simSource = fs.readFileSync(SIMULATOR_PATH, 'utf8');
  const PATTERN_RE = /(!)?\/((?:\\.|[^/\\\n])+)\/\.test\(url\)/g;
  const patterns = [];
  for (const m of simSource.matchAll(PATTERN_RE)) {
    if (m[1] === '!') continue; // negated guard (e.g. !/simulator/), not a match pattern
    patterns.push(new RegExp(m[2]));
  }

  const uncovered = [...declared]
    .filter((url) => !patterns.some((re) => re.test(url)))
    .sort();

  return {
    pass: uncovered.length === 0,
    summary: uncovered.length
      ? `${uncovered.length} declared endpoint(s) unmatched by any simulator.js interception pattern`
      : `all ${declared.size} declared endpoint(s) matched by an interception pattern`,
    details: uncovered,
  };
});

// Scoped narrowly to the icon/flag sprite refs (flags.svg, icons.svg), not
// the broader dead-CDN image-base problem — that's offline-asset-integrity's
// (F-03) concern, not this one's.
check('no-live-cdn-icon-flag', null, () => {
  const ICON_FLAG_RE = /key-drop\.com\/web\/KD\/static\/[^"'\s]*(?:flag|icon)[^"'\s]*/i;
  const bad = CASE_PAGES.filter((f) =>
    ICON_FLAG_RE.test(fs.readFileSync(f, 'utf8'))
  ).map(rel);
  return {
    pass: bad.length === 0,
    summary: bad.length
      ? `${bad.length} case page(s) still reference a live key-drop.com icon/flag asset`
      : 'no case page references a live key-drop.com icon/flag asset',
    details: bad,
  };
});

check('legit-script-type-survives', null, () => {
  const missing = CASE_PAGES.filter(
    (f) => !fs.readFileSync(f, 'utf8').includes('type="text/javascript"')
  ).map(rel);
  return {
    pass: missing.length === 0,
    summary: missing.length
      ? `${missing.length} case page(s) lost their one legitimate type="text/javascript" script`
      : 'the one legitimate type="text/javascript" script survives on every case page',
    details: missing,
  };
});

let allPass = true;
console.log(`Structural audit — ${CASE_PAGES.length} case pages under public/keydrop/en/\n`);
for (const { name, hint, fn } of checks) {
  const result = fn();
  if (!result.pass) allPass = false;
  const status = result.pass ? 'PASS' : 'FAIL';
  const hintText = !result.pass && hint ? ` (${hint})` : '';
  console.log(`[${status}] ${name}${hintText}: ${result.summary}`);
  if (!result.pass && result.details.length) {
    const shown = result.details.slice(0, 10);
    for (const d of shown) console.log(`    - ${d}`);
    if (result.details.length > shown.length) {
      console.log(`    ... and ${result.details.length - shown.length} more`);
    }
  }
}

console.log('');
console.log(allPass ? 'Structural audit: all checks passed.' : 'Structural audit: FAILED.');
process.exit(allPass ? 0 : 1);
