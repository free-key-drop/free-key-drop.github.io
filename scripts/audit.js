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
const LOGIN_PAGE_PATH = path.join(EN_DIR, 'Login_page.html');
const INDEX_PAGE_PATH = path.join(EN_DIR, 'index.htm');

function listHtmlFiles(dir) {
  return fs
    .readdirSync(dir)
    .filter((f) => /\.html?$/.test(f))
    .map((f) => path.join(dir, f));
}

function listAllHtmlFilesRecursive(dir) {
  let out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out = out.concat(listAllHtmlFilesRecursive(full));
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
const ALL_EN_PAGES = listAllHtmlFilesRecursive(EN_DIR);
// The one check scoped to the whole mirror, not just en/: the admin panel
// (hidden-admin-panel, S-04) carries no auth, so its only protection is
// obscurity — a link from *any* locale, patched or not, defeats that.
const MIRROR_DIR = path.join(ROOT, 'public', 'keydrop');
const ADMIN_PANEL_FILENAME = 'kd-admin-7f3a91.html';
const ALL_MIRROR_PAGES = listAllHtmlFilesRecursive(MIRROR_DIR).filter(
  (f) => path.basename(f) !== ADMIN_PANEL_FILENAME
);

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

// A second, narrowly-scoped D1 check, deliberately separate from
// 'rocket-loader-mangling' above rather than widening that check's
// CASE_PAGES scope — Login_page.html is owned by my-account-page, not
// gamekey-cases-open, and index.htm/policy.html/tos.html still carry the
// same mangling but are out of scope for this change (my-account-page/
// plan.md Phase 1, item 5). Reuses the identical hex-pattern regex so a
// future re-mangling is still caught generically, never via a token list.
check('login-page-rocket-loader-mangling', 'D1, owned by my-account-page', () => {
  const MANGLE_RE = /type="[a-f0-9]+-text\/javascript"/g;
  const content = fs.readFileSync(LOGIN_PAGE_PATH, 'utf8');
  const matches = content.match(MANGLE_RE);
  const count = matches ? matches.length : 0;
  return {
    pass: count === 0,
    summary: count
      ? `Login_page.html retains Rocket Loader mangling (${count} occurrences)`
      : 'Login_page.html has no Rocket Loader mangling',
    details: count ? [rel(LOGIN_PAGE_PATH)] : [],
  };
});

// homepage-timelimited-countdown: index.htm carried the same D1-class
// Rocket Loader mangling as the 13 game-key case pages, deliberately
// deferred by gamekey-cases-open. Fixed here so the countdown script
// (and everything else inline on the homepage) can actually run.
check('homepage-rocket-loader-mangling', 'D1, owned by homepage-timelimited-countdown', () => {
  const MANGLE_RE = /type="[a-f0-9]+-text\/javascript"/g;
  const content = fs.readFileSync(INDEX_PAGE_PATH, 'utf8');
  const matches = content.match(MANGLE_RE);
  const count = matches ? matches.length : 0;
  return {
    pass: count === 0,
    summary: count
      ? `index.htm retains Rocket Loader mangling (${count} occurrences)`
      : 'index.htm has no Rocket Loader mangling',
    details: count ? [rel(INDEX_PAGE_PATH)] : [],
  };
});

// my-account-page Phase 3: the "My account" nav link used to point at
// Login_page.html?p=my_winner (unconditional static "not logged in"
// markup) — now repointed at /keydrop/kd-account.html everywhere. Scoped
// to ALL_EN_PAGES, not just the 9 template pages the plan started from:
// every one of the 101 case pages shares the same site-wide header and
// carried the identical link, discovered only by grepping the whole tree.
check('no-stale-my-account-link', 'my-account-page', () => {
  const STALE_RE = /href="(?:\.\.\/)*Login_page\.html\?p=my_winner"/;
  const bad = ALL_EN_PAGES.filter((f) => STALE_RE.test(fs.readFileSync(f, 'utf8'))).map(rel);
  return {
    pass: bad.length === 0,
    summary: bad.length
      ? `${bad.length} en/ page(s) still link "My account" to Login_page.html?p=my_winner`
      : 'no en/ page links "My account" to Login_page.html?p=my_winner',
    details: bad,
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

// Runs today, not gated behind hidden-admin-panel's ownership: the panel
// carries no auth (prd.md §Access Control), so a stray link anywhere in
// the mirror — including the unpatched locale folders — would defeat its
// only protection. Scoped to the whole mirror deliberately (every other
// check here is en/-only).
check('no-admin-panel-links', null, () => {
  const linking = ALL_MIRROR_PAGES.filter((f) =>
    fs.readFileSync(f, 'utf8').includes(ADMIN_PANEL_FILENAME)
  ).map(rel);
  return {
    pass: linking.length === 0,
    summary: linking.length
      ? `${linking.length} page(s) under public/keydrop/ link to the admin panel path`
      : `no page under public/keydrop/ links to the admin panel path (${ADMIN_PANEL_FILENAME})`,
    details: linking,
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
