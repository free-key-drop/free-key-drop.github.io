import { test, expect } from '@playwright/test';
import { seedWallet, getBalance, expectedBalance, seedNickname, getNicknameDirect, DEFAULT_NICKNAME } from './wallet.js';
import { seedInventory, getInventory } from './inventory.js';

const PAGE_PATH = '/keydrop/kd-account.html';
const OLD_PAGE_PATH = '/keydrop/kd-inventory.html';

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

async function gotoAccount(page) {
  await page.goto(PAGE_PATH, { waitUntil: 'networkidle' });
}

// Ported from tests/browser/inventory-page.spec.js (my-account-page Phase 2:
// kd-account.html replaces kd-inventory.html's role — same data attributes,
// same sell/sell-all interception path, no behavioural change, only the
// visual layer changed from a plain list to a card grid).
test.describe('account page item grid (my-account-page Phase 2, ported from S-07)', () => {
  test('lists exactly the stored instances, including duplicates as separate rows', async ({ page }) => {
    const records = [
      record({ loser_id: 1000, price: 10 }),
      record({ loser_id: 1001, price: 10 }), // same catalogue item, distinct instance
      record({ loser_id: 1002, id: 'def', title: 'M4A4 | Asiimov', price: 25 }),
    ];
    await seedInventory(page, records);
    await gotoAccount(page);

    const rows = page.locator('[data-inv-item]');
    await expect(rows).toHaveCount(3);
    for (const r of records) {
      await expect(page.locator('[data-loser-id="' + r.loser_id + '"]')).toHaveCount(1);
    }
  });

  test('total held value equals the sum of stored prices', async ({ page }) => {
    await seedInventory(page, [record({ loser_id: 1000, price: 10.5 }), record({ loser_id: 1001, price: 4.25 })]);
    await gotoAccount(page);

    await expect(page.locator('[data-inv="total"]')).toHaveText('14.75');
  });

  test('selling a row from the page credits the balance and removes the row', async ({ page }) => {
    await seedWallet(page, { balance: 100 });
    await seedInventory(page, [record({ loser_id: 1000, price: 12.4 })]);
    await gotoAccount(page);

    await page.locator('[data-loser-id="1000"] [data-inv="sell-btn"]').click();

    await expect(page.locator('[data-inv-item]')).toHaveCount(0);
    expect(await getBalance(page)).toBe(expectedBalance(100 + 12.4));
    expect(await getInventory(page)).toHaveLength(0);
  });

  test('sell-all empties the inventory and credits the exact total', async ({ page }) => {
    await seedWallet(page, { balance: 50 });
    await seedInventory(page, [record({ loser_id: 1000, price: 10 }), record({ loser_id: 1001, price: 7.5 })]);
    await gotoAccount(page);

    await page.locator('[data-inv="sell-all-btn"]').click();
    await expect(page.locator('[data-inv-item]')).toHaveCount(0);
    expect(await getBalance(page)).toBe(expectedBalance(50 + 17.5));
    expect(await getInventory(page)).toHaveLength(0);
  });

  test('an empty inventory renders the empty state, not an error', async ({ page }) => {
    await seedInventory(page, []);
    await gotoAccount(page);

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
    await gotoAccount(page);

    await expect(page.locator('[data-loser-id="1001"] [data-inv="sell-btn"]')).toHaveCount(0);

    await page.locator('[data-inv="sell-all-btn"]').click();
    // Only the sellable instance is credited/removed; the game-key entry stays.
    expect(await getBalance(page)).toBe(expectedBalance(20 + 5));
    await expect(page.locator('[data-inv-item]')).toHaveCount(1);
    await expect(page.locator('[data-loser-id="1001"]')).toBeVisible();
  });

  test('items with missing artwork render the rarity-card fallback, not a broken image', async ({ page }) => {
    await seedInventory(page, [record({ loser_id: 1000, image: '/keydrop/csgo_icons/does-not-exist.png' })]);
    await gotoAccount(page);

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
    await gotoAccount(page);
    await page.locator('[data-loser-id="1000"] [data-inv="sell-btn"]').click();

    expect(external, 'expected zero requests to a non-localhost host').toEqual([]);
  });
});

test.describe('kd-inventory.html redirect (my-account-page Phase 2)', () => {
  test('navigating to the old inventory page redirects to kd-account.html', async ({ page }) => {
    await page.goto(OLD_PAGE_PATH, { waitUntil: 'networkidle' });
    expect(page.url()).toContain('kd-account.html');
  });
});

// Basic profile-card smoke coverage, ported ahead of Phase 3's dedicated
// nickname/persistence suite (plan.md Phase 3 "Profile card automated
// tests" targets this same file). This is intentionally not exhaustive —
// default/edit/persist/empty-reset edge cases and the balance/gold-vs-
// wallet cross-check are Phase 3's job; this only proves the profile card
// renders and the nickname edit round-trips through window.__simWallet.
test.describe('account page profile card — smoke coverage (my-account-page Phase 2)', () => {
  test('shows the default nickname when none is stored', async ({ page }) => {
    await gotoAccount(page);
    await expect(page.locator('[data-account="nickname"]')).toHaveText(DEFAULT_NICKNAME);
  });

  test('shows a previously seeded nickname', async ({ page }) => {
    await seedNickname(page, 'Cool Trader');
    await gotoAccount(page);
    await expect(page.locator('[data-account="nickname"]')).toHaveText('Cool Trader');
  });

  test('editing the nickname persists across reload', async ({ page }) => {
    await gotoAccount(page);

    await page.locator('[data-account="nickname-edit-btn"]').click();
    const input = page.locator('[data-account="nickname-input"]');
    await expect(input).toBeVisible();
    await input.fill('New Nickname');
    await input.press('Enter');

    await expect(page.locator('[data-account="nickname"]')).toHaveText('New Nickname');
    expect(await getNicknameDirect(page)).toBe('New Nickname');

    await page.reload({ waitUntil: 'networkidle' });
    await expect(page.locator('[data-account="nickname"]')).toHaveText('New Nickname');
  });

  test('balance and gold displayed on the page match the wallet', async ({ page }) => {
    await seedWallet(page, { balance: 42.5 });
    await page.addInitScript(() => localStorage.setItem('kd_gold', '17.25'));
    await gotoAccount(page);

    await expect(page.locator('[data-account="balance"]')).toHaveText('42.50');
    await expect(page.locator('[data-account="gold"]')).toHaveText('17.25');
  });
});

// Phase 3: the nickname edge cases Phase 2's smoke coverage deliberately
// deferred (simulator.js setNickname trims and refuses to persist an
// empty/whitespace-only value, falling back to the default instead —
// simulator.js:55-65).
test.describe('account page profile card — nickname edge cases (my-account-page Phase 3)', () => {
  test('committing an empty-string nickname resets the display to the default', async ({ page }) => {
    await seedNickname(page, 'Cool Trader');
    await gotoAccount(page);

    await page.locator('[data-account="nickname-edit-btn"]').click();
    const input = page.locator('[data-account="nickname-input"]');
    await input.fill('');
    await input.press('Enter');

    await expect(page.locator('[data-account="nickname"]')).toHaveText(DEFAULT_NICKNAME);
    // No reload re-check here: seedNickname uses page.addInitScript, which
    // Playwright re-runs on every navigation including reload — a reload
    // would re-seed 'Cool Trader' before this page's own scripts ever run,
    // masking the persisted value rather than testing it (the same
    // addInitScript-vs-reload trap wallet.js's kd_next_loser_id comment
    // already documents). The direct localStorage read below is the
    // reload-free way to confirm persistence.
    expect(await getNicknameDirect(page)).toBe(DEFAULT_NICKNAME);
  });

  test('committing a whitespace-only nickname is rejected and resets to the default', async ({ page }) => {
    await seedNickname(page, 'Cool Trader');
    await gotoAccount(page);

    await page.locator('[data-account="nickname-edit-btn"]').click();
    const input = page.locator('[data-account="nickname-input"]');
    await input.fill('   ');
    await input.press('Enter');

    await expect(page.locator('[data-account="nickname"]')).toHaveText(DEFAULT_NICKNAME);
    expect(await getNicknameDirect(page)).toBe(DEFAULT_NICKNAME);
  });
});

// Phase 3: exercises the site-wide nav repoint itself (scripts/audit.js's
// no-stale-my-account-link check), not just the account page in isolation
// — navigates a real site page, opens the mobile nav (the only place the
// "My account" link exists in the captured markup — the hamburger button
// is `md:hidden`, so a real user only sees it at a narrow viewport), and
// clicks the actual link the way a player would.
test.describe('site-wide "My account" nav link (my-account-page Phase 3)', () => {
  test('clicking "My account" from the homepage nav lands on kd-account.html', async ({ page }) => {
    await page.setViewportSize({ width: 480, height: 900 });
    await page.goto('/keydrop/en/index.htm', { waitUntil: 'networkidle' });

    await page.locator('.js-nav-btn').first().click();
    await page.locator('a[href="/keydrop/kd-account.html"]').first().click();

    await expect(page).toHaveURL(/kd-account\.html/);
    await expect(page.locator('[data-account="nickname"]')).toBeVisible();
  });

  test('clicking "My account" from a case page nav lands on kd-account.html', async ({ page }) => {
    await page.setViewportSize({ width: 480, height: 900 });
    await page.goto('/keydrop/en/skins/category/bloodshot.html', { waitUntil: 'networkidle' });

    await page.locator('.js-nav-btn').first().click();
    await page.locator('a[href="/keydrop/kd-account.html"]').first().click();

    await expect(page).toHaveURL(/kd-account\.html/);
    await expect(page.locator('[data-account="nickname"]')).toBeVisible();
  });
});
