import { test, expect } from '@playwright/test';
import { seedWallet, getBalance, expectedBalance } from './wallet.js';
import { clickOpen } from './helpers.js';
import { getInventory, sellItem, sellAllItems, openCount } from './inventory.js';

test.describe('inventory (S-07)', () => {
  test('opening a 5-roll appends exactly 5 distinct records', async ({ page }) => {
    await seedWallet(page, { balance: 200 });
    await page.goto('/keydrop/en/skins/category/ak-47.html', { waitUntil: 'networkidle' });

    await openCount(page, 5);

    const inv = await getInventory(page);
    expect(inv).toHaveLength(5);
    expect(new Set(inv.map((r) => r.loser_id)).size).toBe(5);
  });

  test('records survive a reload and are readable from a different page', async ({ page }) => {
    await seedWallet(page, { balance: 200 });
    await page.goto('/keydrop/en/skins/category/ak-47.html', { waitUntil: 'networkidle' });
    await openCount(page, 1);
    const before = await getInventory(page);
    expect(before).toHaveLength(1);

    await page.reload({ waitUntil: 'networkidle' });
    expect(await getInventory(page)).toEqual(before);

    await page.goto('/keydrop/en/category/brass.html', { waitUntil: 'networkidle' });
    expect(await getInventory(page)).toEqual(before);
  });

  test('selling an instance credits its stored price exactly and removes it; a second sell is refused', async ({
    page,
  }) => {
    await seedWallet(page, { balance: 200 });
    await page.goto('/keydrop/en/skins/category/ak-47.html', { waitUntil: 'networkidle' });
    await openCount(page, 1);

    const [record] = await getInventory(page);
    const balanceBeforeSell = await getBalance(page);

    const result = await sellItem(page, record.loser_id);
    expect(result.status).toBe(true);
    expect(result.refused).toBeFalsy();
    expect(await getBalance(page)).toBe(expectedBalance(balanceBeforeSell + record.price));
    expect(await getInventory(page)).toHaveLength(0);

    const balanceAfterFirstSell = await getBalance(page);
    const second = await sellItem(page, record.loser_id);
    expect(second.refused, 'a second sell of the same loser_id must be refused, not double-credited').toBe(true);
    expect(await getBalance(page)).toBe(balanceAfterFirstSell);
  });

  test('sell-all credits the exact sum and leaves no sold instance behind', async ({ page }) => {
    await seedWallet(page, { balance: 300 });
    await page.goto('/keydrop/en/skins/category/ak-47.html', { waitUntil: 'networkidle' });
    await openCount(page, 5);

    const inv = await getInventory(page);
    const total = inv.reduce((s, r) => s + r.price, 0);
    const balanceBefore = await getBalance(page);

    await sellAllItems(page);

    expect(await getBalance(page)).toBe(expectedBalance(balanceBefore + total));
    expect(await getInventory(page)).toHaveLength(0);
  });

  test('a game-key award is recorded but refused on sell, including via sell-all', async ({ page }) => {
    await seedWallet(page, { balance: 200 });
    await page.goto('/keydrop/en/category/brass.html', { waitUntil: 'networkidle' });
    await clickOpen(page);

    const inv = await getInventory(page);
    expect(inv).toHaveLength(1);
    expect(inv[0].sellable).toBe(false);

    const balanceBefore = await getBalance(page);
    const result = await sellItem(page, inv[0].loser_id);
    expect(result.refused).toBe(true);
    expect(await getBalance(page)).toBe(balanceBefore);
    expect(await getInventory(page)).toHaveLength(1);

    await sellAllItems(page);
    expect(await getBalance(page)).toBe(balanceBefore);
    expect(await getInventory(page), 'sell-all must not remove a non-sellable instance').toHaveLength(1);
  });

  test('admin reset clears the inventory', async ({ page }) => {
    await seedWallet(page, { balance: 200 });
    await page.goto('/keydrop/en/skins/category/ak-47.html', { waitUntil: 'networkidle' });
    await openCount(page, 1);
    expect(await getInventory(page)).toHaveLength(1);

    await page.goto('/keydrop/kd-admin-7f3a91.html', { waitUntil: 'networkidle' });
    await page.locator('[data-admin="reset-btn"]').click();
    await page.locator('[data-admin="reset-confirm-btn"]').click();

    expect(await getInventory(page)).toHaveLength(0);
  });

  test('balance arithmetic across open -> sell round-trips shows no rounding drift', async ({ page }) => {
    await seedWallet(page, { balance: 1000 });
    await page.goto('/keydrop/en/skins/category/ak-47.html', { waitUntil: 'networkidle' });
    const price = await page.evaluate(() => window.__case.price);

    let expected = 1000;
    for (let i = 0; i < 10; i++) {
      await openCount(page, 1);
      expected = expectedBalance(expected - price);
    }

    const inv = await getInventory(page);
    expect(inv).toHaveLength(10);
    for (const record of inv) {
      await sellItem(page, record.loser_id);
      expected = expectedBalance(expected + record.price);
    }

    expect(await getBalance(page)).toBe(expected);
  });
});
