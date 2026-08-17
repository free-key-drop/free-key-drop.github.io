import { test, expect } from '@playwright/test';
import { seedWallet } from './wallet.js';
import { clickOpen } from './helpers.js';
import { openCount, sellItem, sellAllItems } from './inventory.js';
import { getHistory, appendGoldHistoryEntry } from './history.js';

const PANEL_PATH = '/keydrop/kd-admin-7f3a91.html';

async function resetViaPanel(page) {
  await page.goto(PANEL_PATH, { waitUntil: 'networkidle' });
  await page.locator('[data-admin="reset-btn"]').click();
  await page.locator('[data-admin="reset-confirm-btn"]').click();
}

test.describe('opening history (S-06, Phase 1: append-only log)', () => {
  test('opening a single case appends one history entry', async ({ page }) => {
    await seedWallet(page, { balance: 200 });
    await page.goto('/keydrop/en/category/brass.html', { waitUntil: 'networkidle' });
    await clickOpen(page);

    const hist = await getHistory(page);
    expect(hist).toHaveLength(1);
    expect(hist[0].currency).toBe('points');
    expect(typeof hist[0].actionId).toBe('string');
    expect(hist[0].actionId.length).toBeGreaterThan(0);
  });

  test('a five-roll open appends five entries sharing one action id', async ({ page }) => {
    await seedWallet(page, { balance: 200 });
    await page.goto('/keydrop/en/skins/category/ak-47.html', { waitUntil: 'networkidle' });

    await openCount(page, 5);

    const hist = await getHistory(page);
    expect(hist).toHaveLength(5);
    const actionIds = new Set(hist.map((h) => h.actionId));
    expect(actionIds.size, 'all five rolls of one open must share a single actionId').toBe(1);
    // Distinct rolls, not five copies of the same award.
    expect(new Set(hist.map((h) => h.loser_id)).size).toBe(5);
  });

  test('two separate opens produce two distinct action ids', async ({ page }) => {
    await seedWallet(page, { balance: 200 });
    await page.goto('/keydrop/en/skins/category/ak-47.html', { waitUntil: 'networkidle' });

    await openCount(page, 1);
    await openCount(page, 1);

    const hist = await getHistory(page);
    expect(hist).toHaveLength(2);
    expect(new Set(hist.map((h) => h.actionId)).size).toBe(2);
  });

  test('entries persist after the corresponding item is sold from inventory', async ({ page }) => {
    await seedWallet(page, { balance: 200 });
    await page.goto('/keydrop/en/skins/category/ak-47.html', { waitUntil: 'networkidle' });
    await openCount(page, 1);

    const before = await getHistory(page);
    expect(before).toHaveLength(1);

    await sellItem(page, before[0].loser_id);

    const after = await getHistory(page);
    expect(after).toHaveLength(1); // never removed — this test's own point
    // account-history-view (S-15) Phase 1 added a one-time-settable
    // `disposition` field: selling now marks the matching entry sold
    // instead of leaving it byte-for-byte untouched (tests/browser/
    // history-disposition.spec.js covers that in full). The original
    // award facts this test actually exists to protect — everything
    // except the new field — still must not change.
    const { disposition: beforeDisposition, ...beforeCore } = before[0];
    const { disposition: afterDisposition, ...afterCore } = after[0];
    expect(afterCore).toEqual(beforeCore);
    expect(beforeDisposition).toBeUndefined();
    expect(afterDisposition).toMatchObject({ type: 'sold', credited: before[0].price });
  });

  test('entries persist across a reload and are readable from another page', async ({ page }) => {
    await seedWallet(page, { balance: 200 });
    await page.goto('/keydrop/en/skins/category/ak-47.html', { waitUntil: 'networkidle' });
    await openCount(page, 1);
    const before = await getHistory(page);
    expect(before).toHaveLength(1);

    await page.reload({ waitUntil: 'networkidle' });
    expect(await getHistory(page)).toEqual(before);

    await page.goto('/keydrop/en/category/brass.html', { waitUntil: 'networkidle' });
    expect(await getHistory(page)).toEqual(before);
  });

  test('a daily-case-shaped award is recorded with gold as its currency, not points', async ({ page }) => {
    await seedWallet(page, { balance: 200 });
    await page.goto('/keydrop/en/category/brass.html', { waitUntil: 'networkidle' });

    const record = await appendGoldHistoryEntry(page, { awarded: { price: 100 } });

    const hist = await getHistory(page);
    expect(hist).toHaveLength(1);
    expect(hist[0].currency).toBe('gold');
    expect(hist[0]).toMatchObject({ price: 100, actionId: record.actionId });
  });

  test('a points open recorded alongside a gold entry keeps the two currencies distinct', async ({ page }) => {
    await seedWallet(page, { balance: 200 });
    await page.goto('/keydrop/en/category/brass.html', { waitUntil: 'networkidle' });
    await clickOpen(page);
    await appendGoldHistoryEntry(page);

    const hist = await getHistory(page);
    expect(hist).toHaveLength(2);
    const currencies = hist.map((h) => h.currency).sort();
    expect(currencies).toEqual(['gold', 'points']);
  });

  test('loading a page with the live-drop ticker never writes to the history log', async ({ page }) => {
    await seedWallet(page, { balance: 200 });
    await page.goto('/keydrop/en/category/brass.html', { waitUntil: 'networkidle' });
    // The ticker (#livedrop-root, window.__livedrop) renders on load with no
    // user action taken; give it a moment to run before asserting nothing
    // leaked into the log it must never write to.
    await page.waitForTimeout(500);

    expect(await getHistory(page)).toEqual([]);
  });

  test('admin panel reset clears the history', async ({ page }) => {
    await seedWallet(page, { balance: 200 });
    await page.goto('/keydrop/en/skins/category/ak-47.html', { waitUntil: 'networkidle' });
    await openCount(page, 3);
    expect(await getHistory(page)).toHaveLength(3);

    await resetViaPanel(page);

    expect(await getHistory(page)).toEqual([]);
  });

  test('nothing but reset removes an entry: selling and sell-all never shrink the log', async ({ page }) => {
    await seedWallet(page, { balance: 300 });
    await page.goto('/keydrop/en/skins/category/ak-47.html', { waitUntil: 'networkidle' });
    await openCount(page, 3);
    expect(await getHistory(page)).toHaveLength(3);

    await sellAllItems(page);
    expect(await getHistory(page)).toHaveLength(3);

    await openCount(page, 1);
    expect(await getHistory(page)).toHaveLength(4);
  });
});
