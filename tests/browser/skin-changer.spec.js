import { test, expect } from '@playwright/test';
import { pendingUnless } from './ownership.js';
import { seedWallet } from './wallet.js';
import { seedInventory } from './inventory.js';

// PENDING until skin-changer (S-12)'s owning change reaches a shipped
// status. skinChanger.<hash>.bundle.js resolves every endpoint except
// /token against `window.__skinChanger.API_BASE_URL`
// ('https://key-drop.io:3000') via its own URL builder (research.md), so
// tests call the endpoints directly at that absolute URL — simulator.js's
// resolveEndpoint() matches by pathname alone, the same host-agnostic
// pattern used for the other literal endpoints, so this is exactly what
// the bundle itself sends. Response shapes ({success, data:{elements,
// countElements}} for the two list endpoints) were read directly out of
// the bundle's own guards/actions (assignItems/hasResults), not assumed —
// see simulator.js's "Skin changer (S-12)" section comment for the exact
// derivation.

const SKIN_CHANGER_PATH = '/keydrop/en/skin-changer.html';
const SC_BASE = 'https://key-drop.io:3000';

async function fetchToken(page) {
  return page.evaluate(() => fetch('/token').then((r) => r.text()));
}

async function fetchUserInventory(page) {
  return page.evaluate((base) => fetch(base + '/UserInventoryItem?currency=PLN').then((r) => r.json()), SC_BASE);
}

async function fetchCatalogue(page, params = {}) {
  return page.evaluate(
    ({ base, params }) => {
      const url = new URL(base + '/InventoryItem');
      Object.entries(params).forEach(([k, v]) => {
        if (Array.isArray(v)) v.forEach((x) => url.searchParams.append(k, x));
        else if (v !== undefined && v !== null) url.searchParams.append(k, String(v));
      });
      return fetch(url.toString()).then((r) => r.json());
    },
    { base: SC_BASE, params }
  );
}

test.describe('skin changer (S-12, Phase 1): bundle wiring and data endpoints', () => {
  test('the page loads the changer bundle and renders its UI, not a static shell', async ({ page }) => {
    pendingUnless(test, 'skin-changer');

    await page.goto(SKIN_CHANGER_PATH, { waitUntil: 'networkidle' });
    const rootChildCount = await page.evaluate(() => document.getElementById('skinChanger-root').children.length);
    expect(rootChildCount).toBeGreaterThan(0);
    // The archive's own logged-out fallback text (the bundle's own render,
    // not page markup) — must be gone once /token resolves and the auth
    // gate passes.
    expect(await page.locator('text=Please Login to Use Skin Changer').count()).toBe(0);
  });

  test('/token returns a token with no auth error', async ({ page }) => {
    pendingUnless(test, 'skin-changer');

    await page.goto(SKIN_CHANGER_PATH, { waitUntil: 'networkidle' });
    const token = await fetchToken(page);
    expect(token.length).toBeGreaterThan(0);
  });

  test('the player inventory appears; game-key awards are excluded', async ({ page }) => {
    pendingUnless(test, 'skin-changer');

    await seedWallet(page, { balance: 100 });
    await seedInventory(page, [
      { loser_id: 1, id: 1, title: 'AK-47 | Redline', image: '', color: 'red', price: 12.5, sellable: true },
      { loser_id: 2, id: 2, title: 'Half-Life 3', image: '', color: null, price: 9.99, sellable: false },
    ]);
    await page.goto(SKIN_CHANGER_PATH, { waitUntil: 'networkidle' });

    const res = await fetchUserInventory(page);
    expect(res.success).toBe(true);
    expect(res.data.elements).toHaveLength(1);
    expect(res.data.elements[0].id).toBe(1);
    expect(res.data.countElements).toBe(1);
  });

  test('the target catalogue is non-empty, skins-only, and paginates', async ({ page }) => {
    pendingUnless(test, 'skin-changer');

    await page.goto(SKIN_CHANGER_PATH, { waitUntil: 'networkidle' });
    const page0 = await fetchCatalogue(page, { itemsPerPage: 5, page: 0 });
    expect(page0.success).toBe(true);
    expect(page0.data.elements).toHaveLength(5);
    expect(page0.data.countElements).toBeGreaterThan(5);

    const page1 = await fetchCatalogue(page, { itemsPerPage: 5, page: 1 });
    expect(page1.data.elements[0].id).not.toBe(page0.data.elements[0].id);

    // The shared upgrade-catalogue.js pool is built from all 101 case
    // pages, including the 14 game-key ones — the skin changer must only
    // ever surface CS:GO weapon/knife/glove titles from it.
    const all = await fetchCatalogue(page, { itemsPerPage: 3000 });
    const leaked = all.data.elements.filter((it) => /Fallout|Witcher|Cyberpunk|Grand Theft/.test(it.title));
    expect(leaked).toEqual([]);
  });

  test('text search narrows the catalogue', async ({ page }) => {
    pendingUnless(test, 'skin-changer');

    await page.goto(SKIN_CHANGER_PATH, { waitUntil: 'networkidle' });
    const all = await fetchCatalogue(page, { itemsPerPage: 3000 });
    const filtered = await fetchCatalogue(page, { itemsPerPage: 3000, text: 'AK-47' });
    expect(filtered.data.countElements).toBeGreaterThan(0);
    expect(filtered.data.countElements).toBeLessThan(all.data.countElements);
    for (const it of filtered.data.elements) {
      expect((it.title + ' ' + it.subtitle).toLowerCase()).toContain('ak-47');
    }
  });

  test('price filtering respects minPrice and maxPrice', async ({ page }) => {
    pendingUnless(test, 'skin-changer');

    await page.goto(SKIN_CHANGER_PATH, { waitUntil: 'networkidle' });
    const res = await fetchCatalogue(page, { itemsPerPage: 3000, minPrice: 10, maxPrice: 20 });
    expect(res.data.elements.length).toBeGreaterThan(0);
    for (const it of res.data.elements) {
      expect(it.price).toBeGreaterThanOrEqual(10);
      expect(it.price).toBeLessThanOrEqual(20);
    }
  });

  test('a maxPrice the bundle would send after computing source × 1.1 is honoured server-side', async ({ page }) => {
    pendingUnless(test, 'skin-changer');
    // The ×1.1 computation itself (setWithdrawMaxPrice, run client-side in
    // the bundle off the selected source item's value) is exercised
    // manually in-browser — this asserts the server half of that contract:
    // once the bundle sends a maxPrice, /InventoryItem actually honours it.

    await page.goto(SKIN_CHANGER_PATH, { waitUntil: 'networkidle' });
    const sourcePrice = 27.77;
    const bound = Math.round(sourcePrice * 1.1 * 10000) / 10000;
    const res = await fetchCatalogue(page, { itemsPerPage: 3000, maxPrice: bound });
    expect(res.data.elements.length).toBeGreaterThan(0);
    for (const it of res.data.elements) expect(it.price).toBeLessThanOrEqual(bound);
  });

  test('rarity and type filters narrow to matching items only', async ({ page }) => {
    pendingUnless(test, 'skin-changer');

    await page.goto(SKIN_CHANGER_PATH, { waitUntil: 'networkidle' });
    const knives = await fetchCatalogue(page, { itemsPerPage: 3000, type: ['knife'] });
    expect(knives.data.elements.length).toBeGreaterThan(0);
    for (const it of knives.data.elements) expect(it.type).toBe('knife');

    const gold = await fetchCatalogue(page, { itemsPerPage: 3000, rarity: ['gold'] });
    expect(gold.data.elements.length).toBeGreaterThan(0);
    for (const it of gold.data.elements) expect(it.color).toBe('gold');
  });

  test('no request reaches key-drop.io or key-drop.com', async ({ page }) => {
    pendingUnless(test, 'skin-changer');

    const escaped = [];
    page.route(
      (url) => /key-drop\.(com|io)/.test(url.hostname),
      async (route) => {
        escaped.push(route.request().url());
        await route.abort();
      }
    );
    await page.goto(SKIN_CHANGER_PATH, { waitUntil: 'networkidle' });
    await fetchUserInventory(page);
    await fetchCatalogue(page, { itemsPerPage: 20 });
    // The bundle's own embedded socket.io-client (found 2026-08-07 — see
    // simulator.js's `deadSocket` comment) reconnects on a ~1-5s backoff;
    // give it time to retry at least once.
    await page.waitForTimeout(2000);

    expect(escaped).toEqual([]);
  });

  test('an empty inventory shows the endpoint own empty state, not an error', async ({ page }) => {
    pendingUnless(test, 'skin-changer');

    await seedWallet(page, { balance: 100 });
    await seedInventory(page, []);
    await page.goto(SKIN_CHANGER_PATH, { waitUntil: 'networkidle' });

    const res = await fetchUserInventory(page);
    expect(res.success).toBe(true);
    expect(res.data.elements).toEqual([]);
    expect(res.data.countElements).toBe(0);
    // No crashed React root.
    const rootChildCount = await page.evaluate(() => document.getElementById('skinChanger-root').children.length);
    expect(rootChildCount).toBeGreaterThan(0);
  });
});
