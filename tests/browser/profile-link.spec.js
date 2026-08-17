import { test, expect } from '@playwright/test';
import { pendingUnless } from './ownership.js';
import { seedWallet } from './wallet.js';
import { captureSyntheticResponses } from './helpers.js';

// post-open-profile-link: the "profile" link in the post-open reveal
// panel's tip text ("You can withdraw these items in your [profile]
// (/panel/profil?p=my_winner),") currently hard-errors — it points at a
// route that never existed in this static mirror. wireProfileLink()
// (simulator.js) intercepts the click and redirects to the real local
// /keydrop/kd-account.html instead.
//
// Unlike the per-item upgrade link post-open-upgrader-prompt fixed, this
// anchor IS genuinely reachable in the live DOM on a real case open —
// confirmed live in-browser (change.md "Notes"): a real, styled
// `<a href="/panel/profil?p=my_winner" class="text-red underline
// hover:text-white transition-colors duration-200">profile</a>` sits in
// the reveal panel's tip line once the case machine reaches
// `{ showingResults: 'viewing' }`. So both tests below click the real
// rendered link rather than synthesizing one.
//
// Present on all 101 case pages (change.md — confirmed via
// `grep -rl "panel/profil?p=my_winner"` across both category directories),
// not just the 87 skins ones the upgrade-link defect was scoped to. The
// two fixtures below cover both of the two different ways a page's own
// source constructs the dead href — a hardcoded `tip:` string (skins) vs.
// the same route additionally carried in a separate `inventoryUrl` config
// field (game-key) — proving the resolved-href-matching approach in
// wireProfileLink() is robust to the source, not just re-testing the same
// code path twice.

const ACCOUNT_PATH = '/keydrop/kd-account.html';
const PROFILE_LINK_SELECTOR = 'a[href="/panel/profil?p=my_winner"]';

async function openRealCaseAndAwait(page, fixture) {
  await captureSyntheticResponses(page);
  await page.goto(fixture, { waitUntil: 'domcontentloaded' });
  await page.locator('button', { hasText: 'Open for' }).first().waitFor({ state: 'visible' });
  await page.locator('button', { hasText: 'Open for' }).first().click();
  // Real settle signal (not a fixed sleep) — same shape upgrade-link.spec.js
  // uses, measured live to reach this state ~9-10s after the click.
  await page.waitForFunction(
    () => {
      const v = window.__caseService && window.__caseService.state && window.__caseService.state.value;
      return !!(v && typeof v === 'object' && 'showingResults' in v);
    },
    undefined,
    { timeout: 20000 }
  );
}

test.describe('post-open profile link', () => {
  test.setTimeout(30000);

  test('the "profile" link redirects to the real local My Account page on a skins page', async ({ page }) => {
    pendingUnless(test, 'post-open-profile-link');

    // ak-47.html costs 19.75 (matches upgrade-link.spec.js's own fixture
    // choice) — bloodshot.html was tried first but costs 1580, well past
    // this balance, which silently hides the "Open for" button entirely.
    await seedWallet(page, { balance: 50 });
    await openRealCaseAndAwait(page, '/keydrop/en/skins/category/ak-47.html');

    const link = page.locator(PROFILE_LINK_SELECTOR);
    await expect(link).toBeVisible();
    await expect(link).toHaveText('profile');
    await link.click();

    await page.waitForURL((url) => url.pathname === ACCOUNT_PATH, { timeout: 10000 });
    expect(new URL(page.url()).pathname).toBe(ACCOUNT_PATH);
  });

  test('the "profile" link redirects to the real local My Account page on a game-key page', async ({ page }) => {
    pendingUnless(test, 'post-open-profile-link');

    // Covers the game-key page's inventoryUrl-config-field source path,
    // not just the hardcoded-string one the skins fixture above exercises
    // — see the file-level comment. The click-handler approach matches by
    // resolved href regardless of source, so this proves that robustness.
    await seedWallet(page, { balance: 50 });
    await openRealCaseAndAwait(page, '/keydrop/en/category/brass.html');

    const link = page.locator(PROFILE_LINK_SELECTOR);
    await expect(link).toBeVisible();
    await expect(link).toHaveText('profile');
    await link.click();

    await page.waitForURL((url) => url.pathname === ACCOUNT_PATH, { timeout: 10000 });
    expect(new URL(page.url()).pathname).toBe(ACCOUNT_PATH);
  });
});
