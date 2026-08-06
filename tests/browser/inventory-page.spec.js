import { test, expect } from '@playwright/test';
import { seedWallet, getBalance, expectedBalance } from './wallet.js';
import { seedInventory, getInventory } from './inventory.js';

const PAGE_PATH = '/keydrop/kd-inventory.html';

function record(overrides) {
  return Object.assign(
    {
      loser_id: 1000,
      id: 'abc',
      title: 'AK-47 | Redline',
      image: '/keydrop/csgo_icons/aa/aa.png',
      color: 'red',
      price: 10,
      caseTitle: 'AK-47',
      wonAt: Date.now(),
      sellable: true,
    },
    overrides
  );
}

async function gotoInventory(page) {
  await page.goto(PAGE_PATH, { waitUntil: 'networkidle' });
}

test.describe('inventory page (S-07)', () => {
  test('lists exactly the stored instances, including duplicates as separate rows', async ({ page }) => {
    const records = [
      record({ loser_id: 1000, price: 10 }),
      record({ loser_id: 1001, price: 10 }), // same catalogue item, distinct instance
      record({ loser_id: 1002, id: 'def', title: 'M4A4 | Asiimov', price: 25 }),
    ];
    await seedInventory(page, records);
    await gotoInventory(page);

    const rows = page.locator('[data-inv-item]');
    await expect(rows).toHaveCount(3);
    for (const r of records) {
      await expect(page.locator('[data-loser-id="' + r.loser_id + '"]')).toHaveCount(1);
    }
  });

  test('total held value equals the sum of stored prices', async ({ page }) => {
    await seedInventory(page, [record({ loser_id: 1000, price: 10.5 }), record({ loser_id: 1001, price: 4.25 })]);
    await gotoInventory(page);

    await expect(page.locator('[data-inv="total"]')).toHaveText('14.75');
  });

  test('selling a row from the page credits the balance and removes the row', async ({ page }) => {
    await seedWallet(page, { balance: 100 });
    await seedInventory(page, [record({ loser_id: 1000, price: 12.4 })]);
    await gotoInventory(page);

    await page.locator('[data-loser-id="1000"] [data-inv="sell-btn"]').click();

    await expect(page.locator('[data-inv-item]')).toHaveCount(0);
    expect(await getBalance(page)).toBe(expectedBalance(100 + 12.4));
    expect(await getInventory(page)).toHaveLength(0);
  });

  test('sell-all empties the inventory and credits the exact total', async ({ page }) => {
    await seedWallet(page, { balance: 50 });
    await seedInventory(page, [record({ loser_id: 1000, price: 10 }), record({ loser_id: 1001, price: 7.5 })]);
    await gotoInventory(page);

    await page.locator('[data-inv="sell-all-btn"]').click();
    await expect(page.locator('[data-inv-item]')).toHaveCount(0);
    expect(await getBalance(page)).toBe(expectedBalance(50 + 17.5));
    expect(await getInventory(page)).toHaveLength(0);
  });

  test('an empty inventory renders the empty state, not an error', async ({ page }) => {
    await seedInventory(page, []);
    await gotoInventory(page);

    await expect(page.locator('[data-inv="empty"]')).toBeVisible();
    await expect(page.locator('[data-inv-item]')).toHaveCount(0);
    await expect(page.locator('[data-inv="total"]')).toHaveText('0.00');
  });

  test('a game-key entry is listed but not sellable, and is excluded from sell-all', async ({ page }) => {
    await seedWallet(page, { balance: 20 });
    await seedInventory(page, [
      record({ loser_id: 1000, price: 5, sellable: true }),
      record({ loser_id: 1001, price: 93.26, sellable: false, title: 'Cyberpunk 2077', caseTitle: 'BRASS' }),
    ]);
    await gotoInventory(page);

    await expect(page.locator('[data-loser-id="1001"] [data-inv="sell-btn"]')).toHaveCount(0);

    await page.locator('[data-inv="sell-all-btn"]').click();
    // Only the sellable instance is credited/removed; the game-key entry stays.
    expect(await getBalance(page)).toBe(expectedBalance(20 + 5));
    await expect(page.locator('[data-inv-item]')).toHaveCount(1);
    await expect(page.locator('[data-loser-id="1001"]')).toBeVisible();
  });

  test('items with missing artwork render the rarity-card fallback, not a broken image', async ({ page }) => {
    await seedInventory(page, [record({ loser_id: 1000, image: '/keydrop/csgo_icons/does-not-exist.png' })]);
    await gotoInventory(page);

    const img = page.locator('[data-loser-id="1000"] .inv-item__img');
    // The placeholder is always a data: URI SVG (window.__simArt.placeholderSvg) —
    // a broken image never leaves a resolved src pointing back at the 404 path.
    await expect(img).toHaveAttribute('src', /^data:image\/svg\+xml/);
  });

  test('the page issues no external network requests', async ({ page }) => {
    const external = [];
    page.on('request', (req) => {
      const url = new URL(req.url());
      if (url.hostname !== 'localhost') external.push(req.url());
    });

    await seedWallet(page, { balance: 50 });
    await seedInventory(page, [record({ loser_id: 1000, price: 10 })]);
    await gotoInventory(page);
    await page.locator('[data-loser-id="1000"] [data-inv="sell-btn"]').click();

    expect(external, 'expected zero requests to a non-localhost host').toEqual([]);
  });
});
