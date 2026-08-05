import { test, expect } from '@playwright/test';
import {
  captureSyntheticResponses,
  getCapturedResponses,
  findRevealedItemResponse,
  trackOpenEndpointEscape,
  clickOpen,
} from './helpers.js';
import { seedWallet, getBalance, getLoserId, expectedBalance } from './wallet.js';
import { pendingUnless } from './ownership.js';

test.describe('case opening', () => {
  test('brass.html (game-key): item revealed, balance deducted exactly', async ({ page }) => {
    await seedWallet(page, { balance: 50 });
    await captureSyntheticResponses(page);
    const escape = trackOpenEndpointEscape(page);

    await page.goto('/keydrop/en/category/brass.html', { waitUntil: 'networkidle' });
    const price = await page.evaluate(() => window.__case.price);
    const itemIds = await page.evaluate(() => window.__case.items.map((it) => it.id));

    await clickOpen(page);

    expect(escape.urls, 'the open call reached the real network instead of being intercepted').toEqual([]);

    const revealed = findRevealedItemResponse(await getCapturedResponses(page));
    expect(revealed, 'expected the interceptor to return a revealed item').not.toBeNull();
    expect(itemIds).toContain(revealed.data[0].id);

    expect(await getBalance(page)).toBe(expectedBalance(50 - price));
    expect(await getLoserId(page)).toBe(1001);
  });

  // Expected to fail until skins-cases-open lands: the page declares
  // `.../en/skins/open`, which simulator.js does not match (D2). This is
  // the harness correctly reporting a known defect, not a harness bug.
  test('ak-47.html (skins): item revealed, balance deducted exactly', async ({ page }) => {
    await seedWallet(page, { balance: 50 });
    await captureSyntheticResponses(page);
    const escape = trackOpenEndpointEscape(page);

    await page.goto('/keydrop/en/skins/category/ak-47.html', { waitUntil: 'networkidle' });
    const price = await page.evaluate(() => window.__case.price);
    const itemIds = await page.evaluate(() => window.__case.items.map((it) => it.id));

    await clickOpen(page);

    expect(
      escape.urls,
      'the /skins/open call reached the real network instead of being intercepted locally — this is D2 (owned by skins-cases-open), not a harness bug'
    ).toEqual([]);

    const revealed = findRevealedItemResponse(await getCapturedResponses(page));
    expect(revealed, 'expected the interceptor to return a revealed item').not.toBeNull();
    expect(itemIds).toContain(revealed.data[0].id);

    expect(await getBalance(page)).toBe(expectedBalance(50 - price));
  });

  // PENDING until wallet-session-integrity (S-03) lands: FR-005
  // (affordability) is unimplemented today — the simulator deducts
  // unconditionally and the zero-clamp masks the resulting overdraft.
  //
  // The bundle's own UI hides the "Open for" button and swaps in a
  // "top up" CTA once balance < price, so clicking through the UI can't
  // exercise this path — it tests the interceptor directly, the same way
  // a client that bypassed the UI (or a bug in that UI gate) would.
  test('affordability: an unaffordable case is refused, balance unchanged', async ({ page }) => {
    pendingUnless(test, 'wallet-session-integrity');

    await seedWallet(page, { balance: 1 }); // brass.html costs 15.80

    await page.goto('/keydrop/en/category/brass.html', { waitUntil: 'networkidle' });
    await page.evaluate(async () => {
      await fetch(window.__case.endpoints.open, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ count: 1 }),
      });
    });

    expect(await getBalance(page), 'balance should be unchanged when the case is unaffordable').toBe(1);
  });
});
