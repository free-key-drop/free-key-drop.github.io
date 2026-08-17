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
    await captureSyntheticResponses(page);

    await page.goto('/keydrop/en/category/brass.html', { waitUntil: 'networkidle' });
    await page.evaluate(async () => {
      await fetch(window.__case.endpoints.open, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ count: 1 }),
      });
    });

    expect(await getBalance(page), 'balance should be unchanged when the case is unaffordable').toBe(1);
    expect(await getLoserId(page), 'a refused opening must not consume a loser id').toBeNull();

    // The bundle's winItems service does `e.status ? e : Promise.reject(e)`
    // — a rejected promise fires the generic "Something went wrong"
    // showError toast, which would make this refusal indistinguishable
    // from a real failure (the D2 symptom). `status: true` is what keeps
    // that path from ever triggering, so assert on the response contract
    // directly rather than on a toast DOM selector this suite doesn't
    // otherwise depend on.
    // The page's own boot sequence calls /balance before our fetch ever
    // runs (the case bundle's checkBalance step), so pick out the open
    // response specifically rather than assuming it's the only capture.
    const responses = await getCapturedResponses(page);
    const openResponse = responses.find((r) => r && 'refused' in r);
    expect(openResponse, 'expected a captured response for the refused open call').toBeTruthy();
    expect(openResponse.status, 'a refusal must not use status:false, which the bundle treats as a server error').toBe(true);
    expect(openResponse.data, 'a refused opening must award nothing').toEqual([]);
  });

  // PENDING until wallet-session-integrity (S-03) lands, same feature as
  // above. Skins pages allow multi-roll opens (ak-47.html declares
  // maxRollsLength: 5), so the gate must be checked against price × count
  // as a whole — refusing a 5-roll a single roll can still afford proves
  // the check isn't happening per-iteration inside the draw loop, which
  // would otherwise award some items and refuse the rest.
  test('affordability: a 5-roll exceeding balance is refused while a 1-roll at the same balance succeeds', async ({ page }) => {
    pendingUnless(test, 'wallet-session-integrity');

    await seedWallet(page, { balance: 50 }); // ak-47.html costs 19.75; 5x = 98.75

    await page.goto('/keydrop/en/skins/category/ak-47.html', { waitUntil: 'networkidle' });
    const price = await page.evaluate(() => window.__case.price);

    await page.evaluate(async () => {
      await fetch(window.__case.endpoints.open, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ count: 5 }),
      });
    });
    expect(await getBalance(page), 'a 5-roll costing more than the balance must be refused, balance unchanged').toBe(50);

    await page.evaluate(async () => {
      await fetch(window.__case.endpoints.open, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ count: 1 }),
      });
    });
    expect(await getBalance(page), 'a 1-roll affordable at the same balance must still succeed').toBe(expectedBalance(50 - price));
  });
});
