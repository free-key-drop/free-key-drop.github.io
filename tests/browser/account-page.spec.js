import { test, expect } from '@playwright/test';
import { seedWallet, getBalance, expectedBalance, seedNickname, getNicknameDirect, DEFAULT_NICKNAME } from './wallet.js';
import { seedInventory, getInventory } from './inventory.js';
import { seedHistory } from './history.js';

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

// account-history-view (S-15) Phase 2: the grid now renders from kd_history,
// not kd_inventory — a still-held item only shows up in the grid if it has
// a matching history entry (exactly like the real product: every item that
// ever reaches kd_inventory got there via a case-open or upgrade win, both
// of which always write a history entry first/alongside). Seeding both
// keeps these "currently held" scenarios equivalent to what a real play
// session would produce.
async function seedHeld(page, records) {
  await seedInventory(page, records);
  await seedHistory(page, records);
}

async function gotoAccount(page) {
  await page.goto(PAGE_PATH, { waitUntil: 'networkidle' });
}

// Ported from tests/browser/inventory-page.spec.js (my-account-page Phase 2:
// kd-account.html replaces kd-inventory.html's role — same data attributes,
// same sell/sell-all interception path, no behavioural change, only the
// visual layer changed from a plain list to a card grid).
//
// account-history-view (S-15) Phase 2 update: the grid's data source moved
// from kd_inventory to kd_history (see seedHeld above), and selling no
// longer removes a card from the DOM — it persists with a SOLD tag instead
// (plan.md "What We're NOT Doing" / "Desired End State": this is the
// intentional, plan-approved behaviour change this phase makes, not a
// workaround). Tests that used to assert removal-on-sell are rewritten
// below to assert SOLD-tag persistence instead.
test.describe('account page item grid (my-account-page Phase 2 / account-history-view Phase 2)', () => {
  test('lists exactly the stored instances, including duplicates as separate rows', async ({ page }) => {
    const records = [
      record({ loser_id: 1000, price: 10 }),
      record({ loser_id: 1001, price: 10 }), // same catalogue item, distinct instance
      record({ loser_id: 1002, id: 'def', title: 'M4A4 | Asiimov', price: 25 }),
    ];
    await seedHeld(page, records);
    await gotoAccount(page);

    const rows = page.locator('[data-inv-item]');
    await expect(rows).toHaveCount(3);
    for (const r of records) {
      await expect(page.locator('[data-loser-id="' + r.loser_id + '"]')).toHaveCount(1);
    }
  });

  test('total held value equals the sum of stored prices', async ({ page }) => {
    await seedHeld(page, [record({ loser_id: 1000, price: 10.5 }), record({ loser_id: 1001, price: 4.25 })]);
    await gotoAccount(page);

    await expect(page.locator('[data-inv="total"]')).toHaveText('14.75');
  });

  test('selling a row from the page credits the balance and the card persists tagged SOLD, not removed', async ({
    page,
  }) => {
    await seedWallet(page, { balance: 100 });
    await seedHeld(page, [record({ loser_id: 1000, price: 12.4 })]);
    await gotoAccount(page);

    await page.locator('[data-loser-id="1000"] [data-inv="sell-btn"]').click();

    await expect(page.locator('[data-inv-item]')).toHaveCount(1); // persists, not removed
    await expect(page.locator('[data-loser-id="1000"] [data-inv="sell-btn"]')).toHaveCount(0);
    await expect(page.locator('[data-loser-id="1000"]')).toContainText('SOLD');
    await expect(page.locator('[data-loser-id="1000"]')).toContainText('12.40 PLN');
    expect(await getBalance(page)).toBe(expectedBalance(100 + 12.4));
    expect(await getInventory(page)).toHaveLength(0); // actually sold — no longer held
  });

  test('sell-all credits the exact total and every sold card persists tagged SOLD', async ({ page }) => {
    await seedWallet(page, { balance: 50 });
    await seedHeld(page, [record({ loser_id: 1000, price: 10 }), record({ loser_id: 1001, price: 7.5 })]);
    await gotoAccount(page);

    await page.locator('[data-inv="sell-all-btn"]').click();
    await expect(page.locator('[data-inv-item]')).toHaveCount(2); // both persist
    await expect(page.locator('[data-inv="sell-btn"]')).toHaveCount(0);
    await expect(page.locator('[data-loser-id="1000"]')).toContainText('SOLD');
    await expect(page.locator('[data-loser-id="1001"]')).toContainText('SOLD');
    expect(await getBalance(page)).toBe(expectedBalance(50 + 17.5));
    expect(await getInventory(page)).toHaveLength(0);
  });

  test('an empty history renders the empty state, not an error', async ({ page }) => {
    await seedInventory(page, []);
    await gotoAccount(page);

    await expect(page.locator('[data-inv="empty"]')).toBeVisible();
    await expect(page.locator('[data-inv-item]')).toHaveCount(0);
    await expect(page.locator('[data-inv="total"]')).toHaveText('0.00');
  });

  test('a game-key entry is listed but not sellable, and is excluded from sell-all; the sellable one persists as SOLD', async ({
    page,
  }) => {
    await seedWallet(page, { balance: 20 });
    await seedHeld(page, [
      record({ loser_id: 1000, price: 5, sellable: true }),
      record({ loser_id: 1001, price: 93.26, sellable: false, title: 'Cyberpunk 2077', caseTitle: 'BRASS' }),
    ]);
    await gotoAccount(page);

    await expect(page.locator('[data-loser-id="1001"] [data-inv="sell-btn"]')).toHaveCount(0);

    await page.locator('[data-inv="sell-all-btn"]').click();
    // Only the sellable instance is credited; the game-key entry is untouched and stays held.
    expect(await getBalance(page)).toBe(expectedBalance(20 + 5));
    await expect(page.locator('[data-inv-item]')).toHaveCount(2); // both persist
    await expect(page.locator('[data-loser-id="1001"]')).toContainText('Not sellable'); // untouched, still held
    await expect(page.locator('[data-loser-id="1000"]')).toContainText('SOLD');
  });

  test('items with missing artwork render the rarity-card fallback, not a broken image', async ({ page }) => {
    await seedHeld(page, [record({ loser_id: 1000, image: '/keydrop/csgo_icons/does-not-exist.png' })]);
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
    await seedHeld(page, [record({ loser_id: 1000, price: 10 })]);
    await gotoAccount(page);
    await page.locator('[data-loser-id="1000"] [data-inv="sell-btn"]').click();

    expect(external, 'expected zero requests to a non-localhost host').toEqual([]);
  });

  test('a staked item persists with a pink UPGRADE tag and no Sell button', async ({ page }) => {
    await seedHistory(page, [
      record({ loser_id: 2000, price: 8, disposition: { type: 'staked', at: Date.now() } }),
    ]);
    await gotoAccount(page);

    await expect(page.locator('[data-inv-item]')).toHaveCount(1);
    await expect(page.locator('[data-loser-id="2000"]')).toContainText('UPGRADE');
    await expect(page.locator('[data-loser-id="2000"] [data-inv="sell-btn"]')).toHaveCount(0);
  });

  test('a sold item seeded directly in history persists with a green SOLD tag and the exact credited amount', async ({
    page,
  }) => {
    await seedHistory(page, [
      record({ loser_id: 4000, price: 9.99, disposition: { type: 'sold', at: Date.now(), credited: 9.99 } }),
    ]);
    await gotoAccount(page);

    await expect(page.locator('[data-loser-id="4000"]')).toContainText('SOLD');
    await expect(page.locator('[data-loser-id="4000"]')).toContainText('9.99 PLN');
    await expect(page.locator('[data-loser-id="4000"] [data-inv="sell-btn"]')).toHaveCount(0);
  });

  test('a history entry not currently held and without any disposition renders a neutral "No longer held" tag', async ({
    page,
  }) => {
    // Defensive fallback (plan.md Migration Notes): a pre-existing history
    // entry from before this change shipped has no disposition field at all.
    await seedHistory(page, [record({ loser_id: 3000 })]);
    await gotoAccount(page);

    await expect(page.locator('[data-loser-id="3000"]')).toContainText('No longer held');
    await expect(page.locator('[data-loser-id="3000"] [data-inv="sell-btn"]')).toHaveCount(0);
  });

  test('total held value and sell-all reflect only currently-held items, unaffected by sold/staked history entries', async ({
    page,
  }) => {
    await seedWallet(page, { balance: 0 });
    await seedInventory(page, [record({ loser_id: 6000, price: 10 })]);
    await seedHistory(page, [
      record({ loser_id: 6000, price: 10 }),
      record({ loser_id: 6001, price: 25, disposition: { type: 'sold', at: Date.now() - 1000, credited: 25 } }),
      record({ loser_id: 6002, price: 40, disposition: { type: 'staked', at: Date.now() - 2000 } }),
    ]);
    await gotoAccount(page);

    await expect(page.locator('[data-inv-item]')).toHaveCount(3);
    await expect(page.locator('[data-inv="total"]')).toHaveText('10.00');
    await expect(page.locator('[data-inv="sell-all-btn"]')).toBeEnabled();

    await page.locator('[data-inv="sell-all-btn"]').click();
    await expect(page.locator('[data-inv="total"]')).toHaveText('0.00');
    await expect(page.locator('[data-inv="sell-all-btn"]')).toBeDisabled();
    await expect(page.locator('[data-inv-item]')).toHaveCount(3); // all three still persist
    await expect(page.locator('[data-loser-id="6000"]')).toContainText('SOLD');
    await expect(page.locator('[data-loser-id="6001"]')).toContainText('SOLD');
    await expect(page.locator('[data-loser-id="6002"]')).toContainText('UPGRADE');
  });

  test('a large history paginates via "Show more" instead of rendering everything at once', async ({ page }) => {
    const records = [];
    for (let i = 0; i < 50; i++) {
      records.push(record({ loser_id: 5000 + i, id: 'p' + i, price: 1, wonAt: Date.now() - i * 1000 }));
    }
    await seedHistory(page, records);
    await gotoAccount(page);

    await expect(page.locator('[data-inv-item]')).toHaveCount(40);
    await expect(page.locator('[data-inv="more-btn"]')).toBeVisible();
    await expect(page.locator('[data-inv="more-btn"]')).toContainText('10 remaining');

    await page.locator('[data-inv="more-btn"]').click();
    await expect(page.locator('[data-inv-item]')).toHaveCount(50);
    await expect(page.locator('[data-inv="more-btn"]')).toBeHidden();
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
