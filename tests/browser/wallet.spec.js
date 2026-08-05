import { test, expect } from '@playwright/test';
import { seedWallet, getBalance, expectedBalance } from './wallet.js';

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
    { name: 'overdraft clamps to zero', balance: 2, price: 50, count: 1 },
    { name: 'repeated fractional deductions do not drift', balance: 100, price: 0.1, count: 10 },
    { name: 'small overdraft with third-decimal price still clamps to zero', balance: 5, price: 5.006, count: 1 },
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
});
