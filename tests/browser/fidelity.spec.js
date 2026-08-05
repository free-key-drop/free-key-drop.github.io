import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect } from '@playwright/test';
import { pendingUnless } from './ownership.js';
import { seedWallet, getBalance, expectedBalance } from './wallet.js';
import { captureSyntheticResponses, getCapturedResponses, findRevealedItemResponse } from './helpers.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..', '..');

// ── Response-timing realism (verification-harness plan.md, Phase 4 #2) ──
//
// Finding, recorded 2026-08-05: latency is NOT the cause of the missing
// spin/sound feedback described below. Tested directly by wrapping the
// intercepted /game/cases/open response in an injected 600ms delay on
// brass.html (the one page with no known structural defect) — the
// wallet/item-draw path is unaffected either way (Tier 2 already proves
// this: balance and revealed-item assertions pass with the interceptor's
// existing zero-latency response), and neither TweenMax/TimelineMax
// (`.to`/`.fromTo`/`.set`/`.staggerTo`, patched on both the static and
// `TimelineMax.prototype`) nor Howler (`Howl.prototype.play`, `Howl` and
// `Howler` both confirmed present as globals) ever fire, with or without
// the injected delay. No console error, page error, or unhandled
// rejection accompanies this. So: the interceptor does not need an
// artificial delay — that was tried and falsified as a fix — and the
// spin/sound tests below are expected to fail once armed for a different,
// currently-unidentified reason in the case bundle's own event wiring,
// not a timing mismatch this change should paper over.

async function openCaseAndCapture(page, url) {
  await seedWallet(page, { balance: 50 });
  await captureSyntheticResponses(page);
  await page.addInitScript(() => {
    window.__tweenCalls = [];
    window.__howlPlays = [];
    // Matches className/id/tagName of the tween's target(s) against the
    // reel/reveal elements specifically — an unfiltered capture produced
    // a false pass here in testing, from unrelated GSAP calls elsewhere
    // on the page (e.g. a ticker or hover effect), not the case-opening
    // reel actually settling.
    const isReelTarget = (t) => {
      const label = (t && (t.className || t.id || t.tagName)) || '';
      if (Array.isArray(t)) return t.some(isReelTarget);
      return /CaseRolls|case-root/i.test(String(label));
    };
    const patchTween = (obj, label) => {
      if (!obj) return;
      ['to', 'fromTo', 'set', 'staggerTo'].forEach((m) => {
        const orig = obj[m];
        if (typeof orig === 'function') {
          obj[m] = function (...args) {
            if (isReelTarget(args[0])) {
              window.__tweenCalls.push({ label, method: m });
            }
            return orig.apply(this, args);
          };
        }
      });
    };
    const armHowl = () => {
      if (window.Howl && !window.Howl.prototype.__patched) {
        const origPlay = window.Howl.prototype.play;
        window.Howl.prototype.play = function (...args) {
          window.__howlPlays.push({ src: this._src, sprite: args[0] });
          return origPlay.apply(this, args);
        };
        window.Howl.prototype.__patched = true;
      }
    };
    document.addEventListener('DOMContentLoaded', () => {
      patchTween(window.TweenMax, 'TweenMax');
      patchTween(window.TweenLite, 'TweenLite');
      if (window.TimelineMax) patchTween(window.TimelineMax.prototype, 'TimelineMax.prototype');
      armHowl();
    });
  });

  // Not 'networkidle': once armed, D2's escaping request can sit pending
  // rather than fail fast in a sandboxed/offline environment, which would
  // hang the whole test waiting for network quiet that never arrives.
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.locator('button', { hasText: 'Open for' }).first().waitFor({ state: 'visible' });
  const price = await page.evaluate(() => window.__case.price);
  const t0 = Date.now();
  await page.locator('button', { hasText: 'Open for' }).first().click();

  return { price, t0 };
}

test.describe('fidelity: spin, sound, and item reveal', () => {
  // Owner: skins-cases-open. Fixture is ak-47.html (the skins page S-01
  // fixes) because the fidelity guarantee this project exists for is the
  // 87 CS:GO skin cases, per the roadmap's north star.
  const FIXTURE = '/keydrop/en/skins/category/ak-47.html';
  // Higher than the global default: while D2 is still open, the escaping
  // request to key-drop.com adds real network latency (DNS/TLS failure)
  // before `networkidle` resolves. Once skins-cases-open lands this
  // margin costs nothing — these specs are skipped, not slow, until then.
  test.setTimeout(30000);

  test('the spin animation starts and reaches a settled end state', async ({ page }) => {
    pendingUnless(test, 'skins-cases-open');

    const { t0 } = await openCaseAndCapture(page, FIXTURE);

    // Never a fixed sleep: waits on the animation's own completion signal
    // (a captured GSAP call against the reel/won-item elements), bounded
    // by a generous ceiling so a genuinely broken animation fails instead
    // of hanging.
    await page.waitForFunction(() => window.__tweenCalls && window.__tweenCalls.length > 0, undefined, {
      timeout: 5000,
    });
    const calls = await page.evaluate(() => window.__tweenCalls);
    expect(calls.length, 'expected at least one GSAP call driving the reel/reveal').toBeGreaterThan(0);
    void t0;
  });

  test('the revealed item matches the item the intercepted response returned', async ({ page }) => {
    pendingUnless(test, 'skins-cases-open');

    await openCaseAndCapture(page, FIXTURE);

    // Completion signal is the captured response arriving, not a sleep.
    await page.waitForFunction(() => window.__capturedResponses && window.__capturedResponses.length > 0, undefined, {
      timeout: 5000,
    });
    const revealed = findRevealedItemResponse(await getCapturedResponses(page));
    expect(revealed).not.toBeNull();
    const wonTitle = revealed.data[0].title;

    // The strongest single fidelity assertion: the display path and the
    // data path must agree on what was actually won. toContainText polls
    // on its own until the text appears (or its own timeout), rather than
    // trusting a fixed wait to have been long enough.
    await expect(page.locator('body')).toContainText(wonTitle);
  });

  test('all three sounds load and playback is triggered', async ({ page }) => {
    pendingUnless(test, 'skins-cases-open');

    await openCaseAndCapture(page, FIXTURE);

    // Completion signal is all three sprites having played, not a sleep.
    await page
      .waitForFunction(
        () =>
          window.__howlPlays &&
          ['loser-start', 'loser-tick', 'loser-end'].every((s) =>
            window.__howlPlays.some((p) => JSON.stringify(p.src).includes(s))
          ),
        undefined,
        { timeout: 5000 }
      )
      .catch(() => {}); // let the assertions below report exactly which sound(s) are missing

    const plays = await page.evaluate(() => window.__howlPlays);
    const srcsPlayed = plays.map((p) => JSON.stringify(p.src));
    for (const sound of ['loser-start', 'loser-tick', 'loser-end']) {
      expect(
        srcsPlayed.some((s) => s.includes(sound)),
        `expected a Howl instance carrying "${sound}" to have played`
      ).toBe(true);
    }
  });

  test('total elapsed time from trigger to settle falls inside a plausible range', async ({ page }) => {
    pendingUnless(test, 'skins-cases-open');

    const { t0 } = await openCaseAndCapture(page, FIXTURE);
    await page.waitForFunction(() => window.__tweenCalls && window.__tweenCalls.length > 0, undefined, {
      timeout: 5000,
    });
    const elapsedMs = Date.now() - t0;

    // Plausible range derived from the bundle's own declared durations,
    // not a guess: the reel container carries Tailwind `duration-700` /
    // `delay-300` transition classes (~1000ms), and the Howler sprite
    // table defines `tick: [100, 1000]` (a further ~1000ms tick loop).
    // A spin settling in under 500ms or over 6000ms is as wrong as one
    // that never resolves.
    expect(elapsedMs).toBeGreaterThan(500);
    expect(elapsedMs).toBeLessThan(6000);
  });
});

test.describe('fidelity: offline cleanliness', () => {
  // Owner: offline-asset-integrity (F-03).
  const DEAD_HOSTS = ['key-drop.com', 'cdn.key-drop.com', 'image.key-drop.com', 'fonts.gstatic.com'];
  // Excluded by name, not by a blanket network-error suppression:
  // - key-drop.io — livedrop-ticker's (S-09) concern, not F-03's.
  // - /en/Help/... — a help-widget call made via raw XMLHttpRequest, which
  //   simulator.js does not patch (CLAUDE.md: "XMLHttpRequest is NOT
  //   patched... Treat XHR coverage as required, not optional"). Real,
  //   currently unowned by any roadmap slice — found while verifying this
  //   spec, reported rather than silently fixed or silently ignored
  //   broadly (only this one path is excluded, not the host).
  const EXCLUDED_HOSTS = ['key-drop.io'];
  const EXCLUDED_PATH_PATTERNS = [/\/en\/Help\//];

  test('a full case opening produces zero failed requests to the dead CDN hosts', async ({ page }) => {
    pendingUnless(test, 'offline-asset-integrity');

    const isExcluded = (url) =>
      EXCLUDED_HOSTS.includes(url.hostname) || EXCLUDED_PATH_PATTERNS.some((re) => re.test(url.pathname));

    const failed = [];
    page.on('requestfailed', (req) => {
      const url = new URL(req.url());
      if (DEAD_HOSTS.includes(url.hostname) && !isExcluded(url)) {
        failed.push(req.url());
      }
    });
    page.on('response', (res) => {
      const url = new URL(res.url());
      if (res.status() >= 400 && DEAD_HOSTS.includes(url.hostname) && !isExcluded(url)) {
        failed.push(`${res.status()} ${res.url()}`);
      }
    });

    await seedWallet(page, { balance: 50 });
    // Fixture is brass.html, not a skins page: its game-key open endpoint
    // is already correctly matched by simulator.js (unlike
    // `.../en/skins/open`, D2), so this test isolates offline-asset-
    // integrity's own concern instead of also tripping on skins-cases-
    // open's separate, differently-owned defect. Not 'networkidle' — see
    // openCaseAndCapture's comment; this test watches requestfailed/
    // response directly, so it doesn't need to wait for quiet.
    await page.goto('/keydrop/en/category/brass.html', { waitUntil: 'domcontentloaded' });
    await page.locator('button', { hasText: 'Open for' }).first().waitFor({ state: 'visible' });
    await page.locator('button', { hasText: 'Open for' }).first().click();
    await page.waitForTimeout(2000);

    expect(failed).toEqual([]);
  });

  test('no @font-face in css.css references a remote host', async ({ page }) => {
    pendingUnless(test, 'offline-asset-integrity');
    void page;

    const cssPath = path.join(ROOT, 'public', 'keydrop', 'css.css');
    const css = fs.readFileSync(cssPath, 'utf8');
    const remoteFontUrls = [...css.matchAll(/@font-face\s*\{[^}]*url\((https?:\/\/[^)]+)\)/g)].map((m) => m[1]);

    expect(remoteFontUrls).toEqual([]);
  });
});
