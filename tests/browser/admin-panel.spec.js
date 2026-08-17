import { test, expect } from '@playwright/test';
import { pendingUnless } from './ownership.js';
import { seedWallet, getBalance, getLoserId, expectedBalance, seedNickname, getNicknameDirect, DEFAULT_NICKNAME } from './wallet.js';

// All PENDING until hidden-admin-panel (S-04) lands — written against its
// plan (panel path, reset-writes-zero semantics, storage propagation), not
// against running code. Selectors below are provisional: correcting them
// to match the real panel markup is expected; changing the asserted
// arithmetic (set/add/reset values) is not, and must be called out
// explicitly if it happens.
//
// Provisional contract assumed from hidden-admin-panel/plan.md:
//   path:   /keydrop/kd-admin-7f3a91.html
//   inputs: [data-admin="set-input"] + [data-admin="set-btn"]
//           [data-admin="add-input"] + [data-admin="add-btn"]
//   reset:  [data-admin="reset-btn"] then [data-admin="reset-confirm-btn"]
//   display:[data-admin="balance"]

const PANEL_PATH = '/keydrop/kd-admin-7f3a91.html';

async function gotoPanel(page) {
  await page.goto(PANEL_PATH, { waitUntil: 'networkidle' });
}

async function setBalanceViaPanel(page, value) {
  await page.locator('[data-admin="set-input"]').fill(String(value));
  await page.locator('[data-admin="set-btn"]').click();
}

async function addBalanceViaPanel(page, amount) {
  await page.locator('[data-admin="add-input"]').fill(String(amount));
  await page.locator('[data-admin="add-btn"]').click();
}

async function resetViaPanel(page) {
  await page.locator('[data-admin="reset-btn"]').click();
  await page.locator('[data-admin="reset-confirm-btn"]').click();
}

test.describe('hidden admin panel', () => {
  test('set writes exactly the given value', async ({ page }) => {
    pendingUnless(test, 'hidden-admin-panel');

    await seedWallet(page, { balance: 50 });
    await gotoPanel(page);
    await setBalanceViaPanel(page, 42.5);

    expect(await getBalance(page)).toBe(42.5);
  });

  test('add produces previous + amount under the shared rounding rule', async ({ page }) => {
    pendingUnless(test, 'hidden-admin-panel');

    await seedWallet(page, { balance: 10 });
    await gotoPanel(page);
    await addBalanceViaPanel(page, 5.55);

    expect(await getBalance(page)).toBe(expectedBalance(15.55));
  });

  test('repeated fractional adds accumulate with no drift', async ({ page }) => {
    pendingUnless(test, 'hidden-admin-panel');

    await seedWallet(page, { balance: 0 });
    await gotoPanel(page);
    for (let i = 0; i < 10; i++) {
      await addBalanceViaPanel(page, 0.1);
    }

    expect(await getBalance(page)).toBe(1);
  });

  test('a negative set clamps to zero', async ({ page }) => {
    pendingUnless(test, 'hidden-admin-panel');

    await seedWallet(page, { balance: 20 });
    await gotoPanel(page);
    await setBalanceViaPanel(page, -5);

    expect(await getBalance(page)).toBe(0);
  });

  test('non-numeric input leaves the balance unchanged', async ({ page }) => {
    pendingUnless(test, 'hidden-admin-panel');

    await seedWallet(page, { balance: 33 });
    await gotoPanel(page);
    await setBalanceViaPanel(page, 'not-a-number');

    expect(await getBalance(page)).toBe(33);
  });

  test('reset leaves kd_balance exactly 0 — not absent, not 100', async ({ page }) => {
    pendingUnless(test, 'hidden-admin-panel');

    await seedWallet(page, { balance: 77 });
    await gotoPanel(page);
    await resetViaPanel(page);

    // Deleting the key would read back as the 100 default (simulator.js
    // getBalance) — reset must *write* 0, which this distinguishes from.
    expect(await getBalance(page)).toBe(0);
  });

  test('reset restores the nickname to its default', async ({ page }) => {
    pendingUnless(test, 'hidden-admin-panel');

    await seedWallet(page, { balance: 77 });
    await seedNickname(page, 'Custom Name');
    await gotoPanel(page);
    await resetViaPanel(page);

    expect(await getNicknameDirect(page)).toBe(DEFAULT_NICKNAME);
  });

  test('reset restores kd_next_loser_id to its initial value', async ({ page }) => {
    pendingUnless(test, 'hidden-admin-panel');

    await seedWallet(page, { balance: 50, clearLoserId: false });
    await page.addInitScript(() => localStorage.setItem('kd_next_loser_id', '1042'));
    await gotoPanel(page);
    await resetViaPanel(page);

    expect(await getLoserId(page)).toBe(1000);
  });

  test('a storage event updates the displayed balance and does not write back', async ({ page }) => {
    pendingUnless(test, 'hidden-admin-panel');

    await seedWallet(page, { balance: 10 });
    await gotoPanel(page);
    await page.evaluate(() => {
      localStorage.setItem('kd_balance', '77');
      window.dispatchEvent(
        new StorageEvent('storage', { key: 'kd_balance', newValue: '77', storageArea: localStorage })
      );
    });

    await expect(page.locator('[data-admin="balance"]')).toContainText('77');
    // Confirms the panel only re-rendered — it must not have re-entered
    // the write path in response to the event (two open tabs must not
    // fight over the value; see hidden-admin-panel plan.md Phase 2).
    expect(await getBalance(page)).toBe(77);
  });

  test('a value written by the panel, then spent by a case opening, is exact end to end', async ({ page }) => {
    pendingUnless(test, 'hidden-admin-panel');

    // No seedWallet here: it registers via page.addInitScript, which
    // re-fires on every navigation after registration — including the
    // second goto() below — and would silently zero the panel's write
    // before brass.html ever loads. A fresh Playwright context already
    // starts with no kd_balance key, which is all this test needs.
    await gotoPanel(page);
    await setBalanceViaPanel(page, 100);

    await page.goto('/keydrop/en/category/brass.html', { waitUntil: 'networkidle' });
    const price = await page.evaluate(() => window.__case.price);
    await page.locator('button', { hasText: 'Open for' }).first().click();
    await page.waitForTimeout(1000);

    expect(await getBalance(page)).toBe(expectedBalance(100 - price));
  });
});
