import { test, expect } from '@playwright/test';
import { pendingUnless } from './ownership.js';
import { seedWallet } from './wallet.js';
import { getInventory } from './inventory.js';
import { captureSyntheticResponses, getCapturedResponses, findRevealedItemResponse } from './helpers.js';

// post-open-upgrader-prompt: the two post-open "upgrade this item" links.
//
// LIVE-DOM FINDING (2026-08-08, this phase's own manual verification —
// research.md's per-item link analysis was based on reading each skins
// page's inline <script> source, not on driving the real rendered page):
// `.win-modal-upgrade-link` / `#win-modal` NEVER appear in the live DOM on
// any real case open. Proven three ways: (1) a MutationObserver armed
// before a real open and watched through the full animate -> settle cycle
// recorded zero win-modal-related nodes; (2) the compiled case bundle
// (case.889fc8cb8525e49ba5f7.bundle.js) contains zero references to
// `loserService` or `__loserImplementation` — the inline
// `window.__loserImplementation.renderSingleWinModal()` that sets
// `.win-modal-upgrade-link`'s href is dead code nothing ever calls; (3)
// even if it somehow ran, it reads `v.ID_base` off the winner object,
// a field simulator.js's own handleOpen() response never carries (only
// `id`/`loser_id`/`id_loser`) — it would produce `?item=undefined`.
// The REAL, reachable, bundle-rendered win-reveal UI (confirmed live) is a
// cross-fading action row containing exactly one upgrade affordance: the
// generic "Upgrade all" anchor (href="/skins/Upgrader"). It sits in the
// DOM from page load, gated to invisible via `opacity-0 pointer-events-none`
// until the case's XState machine reaches `{ showingResults: 'viewing' }`
// (~9-10s after clicking "Open for" on ak-47.html, measured directly —
// matches fidelity.spec.js's own measured settle time).
//
// Given the per-item anchor is confirmed unreachable through any real user
// action, the first test below cannot honestly "click the real rendered
// link" the way the second test does for "Upgrade all". Instead it
// synthesizes an anchor carrying the exact broken href shape the dead code
// specifies (research.md), anchored to a REAL won item's REAL loser_id (a
// genuine case open, not a hand-seeded fixture) — proving wireUpgradeLinks()
// correctly intercepts and redirects that href shape, and that the real
// upgrader bundle's pre-selection mechanism, once reachable, genuinely
// stakes the item. This is reported as a deviation, not silently assumed.

const UPGRADER_PATH = '/keydrop/en/skins/Upgrader.html';
const FIXTURE = '/keydrop/en/skins/category/ak-47.html';
// The upgrader page's "your stake" summary panel — a generated
// (emotion/styled-components) hash class, the only selector distinguishing
// it from the "choose target" panel and the browsable catalogue list.
// Verified live: reads "Choose your item / Item, that you want to upgrade"
// when nothing is staked, and the staked item's own title + price once a
// valid `?item=` has been resolved by the bundle's own
// selectSkinFromQueryString action — this is what "genuinely pre-staked,
// not just present in inventory" actually looks like in the real UI.
const STAKE_SUMMARY_SELECTOR = '.css-17mc673';

async function openRealCaseAndAwait(page) {
  await captureSyntheticResponses(page);
  await page.goto(FIXTURE, { waitUntil: 'domcontentloaded' });
  await page.locator('button', { hasText: 'Open for' }).first().waitFor({ state: 'visible' });
  await page.locator('button', { hasText: 'Open for' }).first().click();
  // Real settle signal (not a fixed sleep): the case machine's own state
  // value, measured live to reach this shape ~9-10s after the click.
  await page.waitForFunction(
    () => {
      const v = window.__caseService && window.__caseService.state && window.__caseService.state.value;
      return !!(v && typeof v === 'object' && 'showingResults' in v);
    },
    undefined,
    { timeout: 20000 }
  );
}

test.describe('post-open upgrade links', () => {
  test.setTimeout(30000);

  test('the per-item upgrade link redirects to the real upgrader with the won item genuinely staked', async ({ page }) => {
    pendingUnless(test, 'post-open-upgrader-prompt');

    // Deliberately no seedInventory(page, []) here: inventory.js's
    // seedInventory uses page.addInitScript, which re-fires on every
    // subsequent navigation in this page — including the navigation to
    // Upgrader.html below — and would wipe the real win the instant it
    // landed (found the hard way: the first version of this test always
    // saw an empty userSkins response after navigating, even though the
    // win was recorded correctly beforehand). A fresh Playwright context
    // already starts with empty localStorage, so no seeding is needed.
    await seedWallet(page, { balance: 50 });
    await openRealCaseAndAwait(page);

    const revealed = findRevealedItemResponse(await getCapturedResponses(page));
    expect(revealed).not.toBeNull();
    const inv = await getInventory(page);
    expect(inv).toHaveLength(1);
    const wonLoserId = inv[0].loser_id; // real, awarded by handleOpen — not hand-picked

    // Synthesize the one broken shape the dead per-item code specifies
    // (SITE_URL + '/skins/Upgrader?item=' + ID_base) — see the file-level
    // comment for why this can't be "found and clicked" on a real page.
    await page.evaluate((id) => {
      const a = document.createElement('a');
      a.className = 'win-modal-upgrade-link';
      a.href = `https://key-drop.com/en/skins/Upgrader?item=${id}`;
      a.textContent = 'Upgrade this item';
      document.body.appendChild(a);
    }, wonLoserId);

    await page.click('.win-modal-upgrade-link');
    await page.waitForURL((url) => url.pathname === UPGRADER_PATH, { timeout: 10000 });
    expect(new URL(page.url()).pathname).toBe(UPGRADER_PATH);

    // The bundle's own selectSkinFromQueryString runs once the page's
    // inventory has loaded and strips the query string afterward — wait
    // for the real staked-item text to appear rather than a fixed sleep.
    await expect(page.locator(STAKE_SUMMARY_SELECTOR)).toContainText(inv[0].title, { timeout: 10000 });
    await expect(page.locator(STAKE_SUMMARY_SELECTOR)).not.toContainText('Choose your item');
  });

  test('"Upgrade all" redirects to the real upgrader with no item param', async ({ page }) => {
    pendingUnless(test, 'post-open-upgrader-prompt');

    await seedWallet(page, { balance: 50 });
    await openRealCaseAndAwait(page);

    // Real, live-confirmed element — present from page load, gated
    // invisible via opacity/pointer-events until the reveal state above.
    const upgradeAll = page.getByRole('link', { name: 'Upgrade all' });
    await expect(upgradeAll).toBeVisible();
    await upgradeAll.click();

    await page.waitForURL((url) => url.pathname === UPGRADER_PATH, { timeout: 10000 });
    const landed = new URL(page.url());
    expect(landed.pathname).toBe(UPGRADER_PATH);
    expect(landed.searchParams.get('item')).toBeNull();
  });

  test("the header's UPGRADER nav link still works exactly as before", async ({ page }) => {
    pendingUnless(test, 'post-open-upgrader-prompt');

    await seedWallet(page, { balance: 50 });
    await page.goto(FIXTURE, { waitUntil: 'domcontentloaded' });

    // Two "UPGRADER" nav links exist (desktop/mobile header variants, one
    // hidden at any given viewport width) — both share the same real,
    // working href; :visible picks whichever one this viewport shows.
    const navLink = page.locator('a:visible', { hasText: 'UPGRADER' }).first();
    await expect(navLink).toHaveAttribute('href', '../Upgrader.html');
    await navLink.click();

    await page.waitForURL((url) => url.pathname === UPGRADER_PATH, { timeout: 10000 });
    expect(new URL(page.url()).pathname).toBe(UPGRADER_PATH);
  });
});
