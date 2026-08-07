import { test, expect } from '@playwright/test';
import { seedWallet, getBalance, expectedBalance, seedNickname, getNicknameDirect, DEFAULT_NICKNAME } from './wallet.js';

// Unowned — this runs today, not gated by any feature. It proves
// wallet.js's expectedBalance() actually agrees with simulator.js's real
// round-then-clamp rule (simulator.js:12-18), rather than just declaring
// agreement. If simulator.js's rule ever changes, this is the spec that
// catches wallet.js drifting out of sync with it.
//
// Drives the deduction through the real `/game/cases/open` interception
// path (with `window.__case.price` overridden per case) rather than
// calling a private function directly — setBalance() isn't exposed
// outside simulator.js's closure until hidden-admin-panel's Phase 1
// exposes it, and going through the real endpoint exercises the actual
// runtime path, not just the formula in isolation.
test.describe('wallet rounding agrees with simulator.js', () => {
  const cases = [
    { name: 'exact positive deduction', balance: 100, price: 3.33, count: 1 },
    { name: 'third-decimal precision', balance: 10, price: 3.336, count: 1 },
    { name: 'repeated fractional deductions do not drift', balance: 100, price: 0.1, count: 10 },
  ];

  for (const c of cases) {
    test(c.name, async ({ page }) => {
      await seedWallet(page, { balance: c.balance });
      await page.goto('/keydrop/en/category/brass.html', { waitUntil: 'networkidle' });

      await page.evaluate(
        async ({ price, count }) => {
          window.__case.price = price;
          await fetch(window.__case.endpoints.open, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ count }),
          });
        },
        { price: c.price, count: c.count }
      );

      const expected = expectedBalance(c.balance - c.price * c.count);
      expect(await getBalance(page)).toBe(expected);
    });
  }

  // These two used to also drive `price * count` past the balance through
  // the same /open path above, relying on setBalance's unconditional
  // deduct-then-clamp. wallet-session-integrity (S-03) added a pre-flight
  // affordability gate in front of that endpoint, so an overdraft call is
  // now refused before any deduction — the endpoint can no longer reach
  // setBalance() with a negative value at all. These two cases are about
  // the clamp rule itself (simulator.js:12-18), not the gate, so they now
  // call window.__simWallet.setBalance() directly — exposed for exactly
  // this by hidden-admin-panel (S-04) — to exercise the same formula the
  // gated endpoint path no longer lets an overdraft reach. The asserted
  // outcome (clamped to 0) is unchanged.
  const clampCases = [
    { name: 'overdraft clamps to zero', balance: 2, price: 50, count: 1 },
    { name: 'small overdraft with third-decimal price still clamps to zero', balance: 5, price: 5.006, count: 1 },
  ];

  for (const c of clampCases) {
    test(c.name, async ({ page }) => {
      await seedWallet(page, { balance: c.balance });
      await page.goto('/keydrop/en/category/brass.html', { waitUntil: 'networkidle' });

      await page.evaluate(
        ({ balance, price, count }) => {
          window.__simWallet.setBalance(balance - price * count);
        },
        { balance: c.balance, price: c.price, count: c.count }
      );

      const expected = expectedBalance(c.balance - c.price * c.count);
      expect(await getBalance(page)).toBe(expected);
    });
  }
});

// my-account-page (S-14 Phase 1): nickname get/set/default/round-trip,
// exercised through window.__simWallet directly (a case page just gives us
// a page with simulator.js loaded) rather than through any account-page UI,
// since Phase 1 adds only the wallet layer, not the page itself.
test.describe('nickname wallet layer (my-account-page Phase 1)', () => {
  test('getNickname() returns the default when kd_nickname is absent', async ({ page }) => {
    await page.goto('/keydrop/en/category/brass.html', { waitUntil: 'networkidle' });

    const nickname = await page.evaluate(() => window.__simWallet.getNickname());
    expect(nickname).toBe(DEFAULT_NICKNAME);
    expect(await getNicknameDirect(page)).toBeNull();
  });

  test('setNickname() persists and round-trips', async ({ page }) => {
    await page.goto('/keydrop/en/category/brass.html', { waitUntil: 'networkidle' });

    await page.evaluate(() => window.__simWallet.setNickname('  Cool Trader  '));

    expect(await getNicknameDirect(page)).toBe('Cool Trader');
    const nickname = await page.evaluate(() => window.__simWallet.getNickname());
    expect(nickname).toBe('Cool Trader');
  });

  test('setNickname() refuses an empty string and falls back to the default', async ({ page }) => {
    await seedNickname(page, 'Previous Name');
    await page.goto('/keydrop/en/category/brass.html', { waitUntil: 'networkidle' });

    await page.evaluate(() => window.__simWallet.setNickname(''));

    expect(await page.evaluate(() => window.__simWallet.getNickname())).toBe(DEFAULT_NICKNAME);
  });

  test('setNickname() refuses a whitespace-only string and falls back to the default', async ({ page }) => {
    await seedNickname(page, 'Previous Name');
    await page.goto('/keydrop/en/category/brass.html', { waitUntil: 'networkidle' });

    await page.evaluate(() => window.__simWallet.setNickname('   '));

    expect(await page.evaluate(() => window.__simWallet.getNickname())).toBe(DEFAULT_NICKNAME);
  });

  test('a seeded nickname round-trips through getNickname() unchanged', async ({ page }) => {
    await seedNickname(page, 'Seeded Name');
    await page.goto('/keydrop/en/category/brass.html', { waitUntil: 'networkidle' });

    expect(await page.evaluate(() => window.__simWallet.getNickname())).toBe('Seeded Name');
  });
});
