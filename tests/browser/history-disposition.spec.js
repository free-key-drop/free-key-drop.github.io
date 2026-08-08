import { test, expect } from '@playwright/test';
import { pendingUnless } from './ownership.js';
import { seedWallet } from './wallet.js';
import { seedInventory, getInventory, sellItem, sellAllItems, openCount } from './inventory.js';
import { getHistory } from './history.js';

// account-history-view (S-15) Phase 1: the "history disposition model".
// New file rather than folded into upgrader.spec.js or inventory.spec.js —
// this suite spans both handlers (handleSell/handleSellAll *and*
// handleUpgrade) and is about a cross-cutting concern (kd_history's new
// `disposition` field), not either feature's own core behaviour. Keeping it
// separate means a reader looking for "what does disposition do" finds one
// file, and upgrader.spec.js/inventory.spec.js stay exactly what their
// names promise: balance/inventory mechanics, unmodified by this change.
//
// PENDING until account-history-view reaches a shipped status (pendingUnless
// below) — same convention upgrader.spec.js uses for its own not-yet-shipped
// owner.

const UPGRADER_PATH = '/keydrop/en/skins/Upgrader.html';
const ADMIN_PATH = '/keydrop/kd-admin-7f3a91.html';

// ── Local upgrader helpers ──────────────────────────────────────────────
// Deliberately not imported from upgrader.spec.js (which doesn't export
// them) — duplicating this small amount of plumbing keeps this file
// self-contained rather than coupling two spec files together. Mirrors the
// exact technique upgrader.spec.js itself uses.

async function requestUpgrade(page, { userSkins = [], upgradeSkins, userBalance = 0 }) {
  return page.evaluate(
    async (b) => {
      const res = await fetch(window.__upgraderEndpoints.upgrade, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(b),
      });
      return res.json();
    },
    { userSkins, upgradeSkins, userBalance }
  );
}

async function cheapestTarget(page) {
  return page.evaluate(() => {
    const cat = window.__upgradeCatalogue;
    return cat.reduce((min, it) => (it.price < min.price ? it : min), cat[0]);
  });
}

// Forces the next roll's outcome the same way upgrader.spec.js does: a
// standard Playwright technique (patching Math.random), not a production
// code path — no real stake ratio can guarantee an outcome given maxChance
// caps every legitimate chance below 1.
async function forceRandom(page, value) {
  await page.evaluate((v) => {
    Math.random = () => v;
  }, value);
}

// Seeds a staked item with BOTH a matching kd_inventory row (so handleUpgrade
// can find it as a stakeable instance) and a matching kd_history entry built
// through window.__simWallet.buildHistoryRecord/appendHistoryRecord — the
// same real functions handleOpen itself calls (per history.js's own
// appendGoldHistoryEntry precedent: exercising the exposed primitive rather
// than hand-rolling a bespoke localStorage write). A fixed, caller-chosen
// price (rather than whatever a real weighted draw happens to produce) is
// what lets the win/loss tests below construct a known, deterministic
// upgrade chance.
async function seedStakedItemWithHistory(page, loserId, price) {
  await seedStakedItemsWithHistory(page, [{ loserId, price }]);
}

// Seeds every item in one seedInventory call — seedInventory's underlying
// page.addInitScript fully replaces kd_inventory on each navigation rather
// than merging, so two separate seedStakedItemWithHistory calls silently
// clobber each other (only the last-registered init script's write
// survives a reload), leaving an earlier-staked item absent from inventory
// and the whole upgrade request refused with reason 'unknownSkin'. Batching
// the inventory write here is what lets a multi-item stake test actually
// stake more than one item.
async function seedStakedItemsWithHistory(page, items) {
  await seedInventory(
    page,
    items.map(({ loserId, price }) => ({
      loser_id: loserId,
      id: loserId,
      title: 'Stake Skin',
      image: '',
      color: 'red',
      price,
      sellable: true,
    }))
  );
  await page.evaluate((items) => {
    var w = window.__simWallet;
    items.forEach(function (item) {
      var awarded = { loser_id: item.loserId, id: item.loserId, fullTitle: 'Stake Skin', color: 'red', price: item.price };
      var rec = w.buildHistoryRecord(awarded, { title: 'Test Case', price: 0 }, 'test-stake-' + item.loserId, 'points');
      w.appendHistoryRecord(rec);
    });
  }, items);
}

test.describe('history disposition: sell marks sold, never removes the entry', () => {
  test('selling an item marks its history entry sold with the exact credited price', async ({ page }) => {
    pendingUnless(test, 'account-history-view');

    await seedWallet(page, { balance: 200 });
    await page.goto('/keydrop/en/skins/category/ak-47.html', { waitUntil: 'networkidle' });
    await openCount(page, 1);

    const [record] = await getInventory(page);
    const before = await getHistory(page);
    expect(before).toHaveLength(1);
    expect(before[0].disposition).toBeUndefined();

    const result = await sellItem(page, record.loser_id);
    expect(result.status).toBe(true);

    const after = await getHistory(page);
    expect(after).toHaveLength(1); // never removed
    expect(after[0].loser_id).toBe(record.loser_id);
    expect(typeof after[0].disposition.at).toBe('number');
    expect(after[0].disposition).toMatchObject({ type: 'sold', credited: record.price });
  });

  test('sell-all marks every sold entry with its own credited price', async ({ page }) => {
    pendingUnless(test, 'account-history-view');

    await seedWallet(page, { balance: 300 });
    await page.goto('/keydrop/en/skins/category/ak-47.html', { waitUntil: 'networkidle' });
    await openCount(page, 3);

    const invBefore = await getInventory(page);
    const priceByLoserId = Object.fromEntries(invBefore.map((r) => [r.loser_id, r.price]));

    await sellAllItems(page);

    const history = await getHistory(page);
    expect(history).toHaveLength(3); // never removed
    for (const entry of history) {
      expect(entry.disposition).toMatchObject({ type: 'sold', credited: priceByLoserId[entry.loser_id] });
    }
  });

  test('a game-key (non-sellable) award is never marked sold, since selling it is always refused', async ({
    page,
  }) => {
    pendingUnless(test, 'account-history-view');

    await seedWallet(page, { balance: 200 });
    await page.goto('/keydrop/en/category/brass.html', { waitUntil: 'networkidle' });
    await openCount(page, 1);

    const [record] = await getInventory(page);
    expect(record.sellable).toBe(false);

    const result = await sellItem(page, record.loser_id);
    expect(result.refused).toBe(true);

    const history = await getHistory(page);
    expect(history[0].disposition).toBeUndefined();
  });

  test('a second sell attempt on the same instance does not overwrite the already-set disposition', async ({
    page,
  }) => {
    pendingUnless(test, 'account-history-view');

    await seedWallet(page, { balance: 200 });
    await page.goto('/keydrop/en/skins/category/ak-47.html', { waitUntil: 'networkidle' });
    await openCount(page, 1);
    const [record] = await getInventory(page);

    await sellItem(page, record.loser_id);
    const firstDisposition = (await getHistory(page))[0].disposition;

    const second = await sellItem(page, record.loser_id);
    expect(second.refused).toBe(true);

    const secondDisposition = (await getHistory(page))[0].disposition;
    expect(secondDisposition).toEqual(firstDisposition); // untouched, not re-timestamped
  });
});

test.describe('history disposition: upgrader stakes and wins', () => {
  test('staking an item into a win marks it staked and logs a new Upgrader history entry', async ({ page }) => {
    pendingUnless(test, 'account-history-view');

    await seedWallet(page, { balance: 200 });
    await page.goto(UPGRADER_PATH, { waitUntil: 'networkidle' });
    const target = await cheapestTarget(page);
    // Stake at half the target's price: comfortably clears minMultiplier
    // and lands chance at a constant 45% (same construction upgrader.spec.js
    // uses), well clear of both minChance and the maxChance cap.
    const stakePrice = target.price / 2;
    await seedStakedItemWithHistory(page, 6001, stakePrice);
    await page.reload({ waitUntil: 'networkidle' }); // pick up freshly-seeded inventory
    await forceRandom(page, 0); // guaranteed win

    const result = await requestUpgrade(page, { userSkins: [6001], upgradeSkins: [target.id], userBalance: 0 });
    expect(result.data.upgrade).toBe(true);

    const history = await getHistory(page);
    expect(history).toHaveLength(2); // the pre-seeded staked entry + the new win entry

    const stakedEntry = history.find((h) => h.loser_id === 6001);
    expect(typeof stakedEntry.disposition.at).toBe('number');
    expect(stakedEntry.disposition).toMatchObject({ type: 'staked' });

    const wonEntry = history.find((h) => h.loser_id === result.data.winner_id[0]);
    expect(wonEntry).toBeTruthy();
    expect(wonEntry.caseTitle).toBe('Upgrader');
    expect(wonEntry.currency).toBe('points');
    expect(wonEntry.disposition).toBeUndefined(); // freshly won, not yet sold/staked
  });

  test('staking an item into a loss marks it staked and adds no new history entry', async ({ page }) => {
    pendingUnless(test, 'account-history-view');

    await seedWallet(page, { balance: 200 });
    await page.goto(UPGRADER_PATH, { waitUntil: 'networkidle' });
    const target = await cheapestTarget(page);
    const stakePrice = target.price / 2; // same 45%-chance construction as the win test above
    await seedStakedItemWithHistory(page, 6002, stakePrice);
    await page.reload({ waitUntil: 'networkidle' });
    await forceRandom(page, 0.999999); // >= any legitimate chance (capped at maxChance) → guaranteed loss

    const result = await requestUpgrade(page, { userSkins: [6002], upgradeSkins: [target.id], userBalance: 0 });
    expect(result.data.upgrade).toBe(false);

    const history = await getHistory(page);
    expect(history).toHaveLength(1); // no new entry on a loss — only the staked mark

    const stakedEntry = history.find((h) => h.loser_id === 6002);
    expect(typeof stakedEntry.disposition.at).toBe('number');
    expect(stakedEntry.disposition).toMatchObject({ type: 'staked' });
  });

  test('staking multiple items marks every one of them staked, win or lose', async ({ page }) => {
    pendingUnless(test, 'account-history-view');

    await seedWallet(page, { balance: 200 });
    await page.goto(UPGRADER_PATH, { waitUntil: 'networkidle' });
    const target = await cheapestTarget(page);
    const halfEach = target.price / 4; // two stakes summing to target.price/2 — same 45% chance
    await seedStakedItemsWithHistory(page, [
      { loserId: 6003, price: halfEach },
      { loserId: 6004, price: halfEach },
    ]);
    await page.reload({ waitUntil: 'networkidle' });
    await forceRandom(page, 0.999999); // guaranteed loss — simplest case to prove both get marked

    const result = await requestUpgrade(page, { userSkins: [6003, 6004], upgradeSkins: [target.id], userBalance: 0 });
    expect(result.data.upgrade).toBe(false);

    const history = await getHistory(page);
    for (const loserId of [6003, 6004]) {
      const entry = history.find((h) => h.loser_id === loserId);
      expect(entry.disposition).toMatchObject({ type: 'staked' });
    }
  });
});

test.describe('history disposition: admin reset', () => {
  test('reset clears disposition along with everything else in kd_history', async ({ page }) => {
    pendingUnless(test, 'account-history-view');

    await seedWallet(page, { balance: 200 });
    await page.goto('/keydrop/en/skins/category/ak-47.html', { waitUntil: 'networkidle' });
    await openCount(page, 1);
    const [record] = await getInventory(page);
    await sellItem(page, record.loser_id);
    expect((await getHistory(page))[0].disposition).toBeTruthy();

    await page.goto(ADMIN_PATH, { waitUntil: 'networkidle' });
    await page.locator('[data-admin="reset-btn"]').click();
    await page.locator('[data-admin="reset-confirm-btn"]').click();

    expect(await getHistory(page)).toEqual([]);
  });
});
