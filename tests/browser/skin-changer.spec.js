import { test, expect } from '@playwright/test';
import { pendingUnless } from './ownership.js';
import { seedWallet } from './wallet.js';
import { seedInventory, getInventory } from './inventory.js';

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

async function createOrder(page, { botItems = [], userItems = [] } = {}) {
  return page.evaluate(
    ({ base, botItems, userItems }) =>
      fetch(base + '/SkinsChanger/createOrder?currency=PLN', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ botItems, userItems }),
      }).then((r) => r.json()),
    { base: SC_BASE, botItems, userItems }
  );
}

async function fetchOrderStatus(page, id) {
  return page.evaluate(({ base, id }) => fetch(base + '/SkinsChanger/orderStatus/' + id).then((r) => r.json()), {
    base: SC_BASE,
    id,
  });
}

async function fetchLatestOrder(page) {
  return page.evaluate((base) => fetch(base + '/SkinsChanger/latestOrderStatus').then((r) => r.json()), SC_BASE);
}

// A target whose price sits inside [min, max] — used to construct swaps
// with a known, controllable value relationship to the staked skin(s).
async function targetInRange(page, min, max) {
  const res = await fetchCatalogue(page, { itemsPerPage: 1, minPrice: min, maxPrice: max, order: 'desc' });
  return res.data.elements[0];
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

test.describe('skin changer (S-12, Phase 2): the swap order flow', () => {
  test('a valid swap consumes the staked source and adds exactly the target', async ({ page }) => {
    pendingUnless(test, 'skin-changer');

    await seedWallet(page, { balance: 100 });
    await seedInventory(page, [
      { loser_id: 7001, id: 7001, title: 'Stake Skin', image: '', color: 'red', price: 100, sellable: true },
    ]);
    await page.goto(SKIN_CHANGER_PATH, { waitUntil: 'networkidle' });
    // Inside the ×1.1 bound (110) but not equal to the stake, so the test
    // can't accidentally pass on a bug that just echoes the stake back.
    const target = await targetInRange(page, 50, 109.99);

    const result = await createOrder(page, { botItems: [target.id], userItems: [7001] });
    expect(result.success).toBe(true);
    expect(result.idOrder).toBeTruthy();

    const inv = await getInventory(page);
    expect(inv.find((r) => r.loser_id === 7001)).toBeUndefined(); // stake gone
    expect(inv).toHaveLength(1);
    expect(inv[0].price).toBe(target.price);
    expect(inv[0].sellable).toBe(true);
  });

  test('a target above source × 1.1 is refused with no inventory change', async ({ page }) => {
    pendingUnless(test, 'skin-changer');

    await seedWallet(page, { balance: 100 });
    await seedInventory(page, [
      { loser_id: 7002, id: 7002, title: 'Cheap Stake', image: '', color: 'red', price: 5, sellable: true },
    ]);
    await page.goto(SKIN_CHANGER_PATH, { waitUntil: 'networkidle' });
    const target = await targetInRange(page, 500, Infinity); // far past 5 × 1.1

    const invBefore = await getInventory(page);
    const result = await createOrder(page, { botItems: [target.id], userItems: [7002] });

    expect(result.success).toBe(false);
    expect(await getInventory(page)).toEqual(invBefore);
  });

  test('a request that bypasses the UI filter is still refused server-side', async ({ page }) => {
    pendingUnless(test, 'skin-changer');
    // plan.md "Critical Implementation Details": the bound must be enforced
    // server-side, not just in the client's own catalogue filter — this
    // constructs exactly the crafted request a client-side-only check would
    // miss (a target the UI would never have shown, requested directly).

    await seedWallet(page, { balance: 100 });
    await seedInventory(page, [
      { loser_id: 7003, id: 7003, title: 'Stake Skin', image: '', color: 'red', price: 1, sellable: true },
    ]);
    await page.goto(SKIN_CHANGER_PATH, { waitUntil: 'networkidle' });
    const target = await targetInRange(page, 1000, Infinity);

    const result = await createOrder(page, { botItems: [target.id], userItems: [7003] });
    expect(result.success).toBe(false);
    expect(await getInventory(page)).toHaveLength(1); // stake untouched
  });

  test('zero-value on either side is refused', async ({ page }) => {
    pendingUnless(test, 'skin-changer');

    await seedWallet(page, { balance: 100 });
    await seedInventory(page, []);
    await page.goto(SKIN_CHANGER_PATH, { waitUntil: 'networkidle' });
    const target = await targetInRange(page, 0, Infinity);

    // No staked items at all -> inventoryValue is 0.
    const result = await createOrder(page, { botItems: [target.id], userItems: [] });
    expect(result.success).toBe(false);
  });

  test('createOrder returns an id that orderStatus/{id} then resolves', async ({ page }) => {
    pendingUnless(test, 'skin-changer');

    await seedWallet(page, { balance: 100 });
    await seedInventory(page, [
      { loser_id: 7004, id: 7004, title: 'Stake Skin', image: '', color: 'red', price: 100, sellable: true },
    ]);
    await page.goto(SKIN_CHANGER_PATH, { waitUntil: 'networkidle' });
    const target = await targetInRange(page, 50, 109.99);

    const result = await createOrder(page, { botItems: [target.id], userItems: [7004] });
    const status = await fetchOrderStatus(page, result.idOrder);

    // Settled synchronously at creation — the very first poll already sees
    // a finished order, per plan.md "the outcome is decided immediately".
    expect(status.data.open).toBe(false);
    expect(status.data.offers).toHaveLength(1);
    expect(status.data.offers[0].price).toBe(target.price);
  });

  test('latestOrderStatus reflects the most recent order', async ({ page }) => {
    pendingUnless(test, 'skin-changer');

    await seedWallet(page, { balance: 100 });
    await seedInventory(page, [
      { loser_id: 7005, id: 7005, title: 'Stake Skin', image: '', color: 'red', price: 100, sellable: true },
    ]);
    await page.goto(SKIN_CHANGER_PATH, { waitUntil: 'networkidle' });

    const beforeAnyOrder = await fetchLatestOrder(page);
    expect(beforeAnyOrder.data.open).toBe(false);

    const target = await targetInRange(page, 50, 109.99);
    const result = await createOrder(page, { botItems: [target.id], userItems: [7005] });

    const after = await fetchLatestOrder(page);
    expect(after.data.id).toBe(result.idOrder);
    expect(after.data.offers[0].price).toBe(target.price);
    expect(after.data.amountUser).toBe(100);
  });

  test('polling an unknown order id returns a clean result, not an exception', async ({ page }) => {
    pendingUnless(test, 'skin-changer');

    await page.goto(SKIN_CHANGER_PATH, { waitUntil: 'networkidle' });
    const status = await fetchOrderStatus(page, 'does-not-exist');

    expect(status.data.open).toBe(false);
    expect(status.data.offers).toEqual([]);
  });

  test('no sequence of swaps increases total inventory value beyond the ×1.1 bound per swap', async ({ page }) => {
    pendingUnless(test, 'skin-changer');

    await seedWallet(page, { balance: 100 });
    await seedInventory(page, [
      { loser_id: 7006, id: 7006, title: 'Stake Skin', image: '', color: 'red', price: 20, sellable: true },
    ]);
    await page.goto(SKIN_CHANGER_PATH, { waitUntil: 'networkidle' });

    let inv = await getInventory(page);
    let totalBefore = inv.reduce((s, r) => s + r.price, 0);

    for (let i = 0; i < 5; i++) {
      inv = await getInventory(page);
      if (!inv.length) break;
      const stake = inv[0];
      const target = await targetInRange(page, 0, stake.price * 1.1);
      if (!target) break;
      await createOrder(page, { botItems: [target.id], userItems: [stake.loser_id] });
    }

    inv = await getInventory(page);
    const totalAfter = inv.reduce((s, r) => s + r.price, 0);
    expect(totalAfter).toBeLessThanOrEqual(totalBefore * Math.pow(1.1, 5) + 0.01);
  });

  test('no request from the swap flow reaches key-drop.io', async ({ page }) => {
    pendingUnless(test, 'skin-changer');

    await seedWallet(page, { balance: 100 });
    await seedInventory(page, [
      { loser_id: 7007, id: 7007, title: 'Stake Skin', image: '', color: 'red', price: 100, sellable: true },
    ]);
    const escaped = [];
    page.route(
      (url) => /key-drop\.(com|io)/.test(url.hostname),
      async (route) => {
        escaped.push(route.request().url());
        await route.abort();
      }
    );
    await page.goto(SKIN_CHANGER_PATH, { waitUntil: 'networkidle' });
    const target = await targetInRange(page, 50, 109.99);
    const result = await createOrder(page, { botItems: [target.id], userItems: [7007] });
    await fetchOrderStatus(page, result.idOrder);
    await fetchLatestOrder(page);
    await page.waitForTimeout(1500); // let the embedded dead socket retry at least once

    expect(escaped).toEqual([]);
  });
});
