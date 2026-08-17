import { test, expect } from '@playwright/test';
import { pendingUnless } from './ownership.js';
import { computeUpgradeChance } from './upgrade-chance.js';
import { getBalance, expectedBalance, seedWallet } from './wallet.js';
import { seedInventory, getInventory } from './inventory.js';

// All PENDING until upgrader (S-08)'s owning change reaches a shipped
// status — written against its plan and the parameters recovered from the
// bundle. The request/response shape below was originally provisional
// ("stakedSkinIds/stakedBalance/targetId/targetValue" in, "chance/won/
// removedSkinIds/awardedSkin" out) and has been corrected here to the real
// contract, measured by driving the actual upgrader page in a browser
// (upgrader/plan.md Phase 1-2): POST to the `upgrade` endpoint with
// { userSkins: [loser_id...], upgradeSkins: [catalogueId], userBalance },
// returning { status, data: { status, upgrade, winner_id, user: { balance } } }
// on success and { status: false, data: { status: false, refused: true,
// reason } } on refusal, with no `chance` field in the response — the
// chance is read via window.__simUpgrade.computeUpgradeChance, the same
// function handleUpgrade rolls against. Per verification-harness plan.md
// Phase 3's note, correcting this shape is expected; the formula, the
// parameter values, and the win-rate tolerance below are not, and are
// unchanged from the original spec.

const UPGRADER_PATH = '/keydrop/en/skins/Upgrader.html';

// Archive-recovered parameters (upgrader plan.md) — page values win over
// the bundle's own internal defaults (minChance .15, maxChance .75, kdp null).
const KDP = 0.1;
const MAX_CHANCE = 0.8;
const MIN_MULTIPLIER = 1.1;
const MIN_CHANCE = 0.01;
const MAX_SELECTION_COUNT = 15;

async function requestUpgrade(page, { userSkins = [], upgradeSkins, userBalance = 0 }) {
  return page.evaluate(
    async (b) => {
      const res = await fetch(window.__upgraderEndpoints.upgrade, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(b),
      });
      return res.json();
    },
    { userSkins, upgradeSkins, userBalance }
  );
}

// Every real target must come from the server's own catalogue (built by
// scripts/build-upgrade-catalogue.js from the archive's case tables) —
// handleUpgrade refuses any id it doesn't recognise. Picking the cheapest
// and most expensive entries gives stable, reusable reference points
// without hardcoding a price that could shift if the catalogue is rebuilt.
async function cheapestTarget(page) {
  return page.evaluate(() => {
    const cat = window.__upgradeCatalogue;
    return cat.reduce((min, it) => (it.price < min.price ? it : min), cat[0]);
  });
}
async function priciestTarget(page) {
  return page.evaluate(() => {
    const cat = window.__upgradeCatalogue;
    return cat.reduce((max, it) => (it.price > max.price ? it : max), cat[0]);
  });
}
async function targetNearPrice(page, price) {
  return page.evaluate(
    (p) => window.__upgradeCatalogue.reduce((best, it) => (Math.abs(it.price - p) < Math.abs(best.price - p) ? it : best)),
    price
  );
}

// Forces the next roll's outcome without any test-only hook in
// simulator.js: handleUpgrade rolls `Math.random() < chance`, and maxChance
// caps every legitimate chance at 0.8, so no real stake ratio can guarantee
// a win — only patching Math.random can. A standard Playwright technique,
// not a production code path.
async function forceRandom(page, value) {
  await page.evaluate((v) => {
    Math.random = () => v;
  }, value);
}

test.describe('upgrader: chance formula', () => {
  test('chance matches the formula across stake/target combinations, including the cap', async ({ page }) => {
    pendingUnless(test, 'upgrader');

    const table = [
      { stakeValue: 10, targetValue: 20 }, // mid-range, well under the cap
      { stakeValue: 5, targetValue: 100 }, // low chance
      { stakeValue: 100, targetValue: 100 }, // ratio alone would exceed maxChance
      { stakeValue: 1000, targetValue: 50 }, // far over — must clamp to maxChance
    ];
    for (const { stakeValue, targetValue } of table) {
      const expected = Math.min((stakeValue * (1 - KDP)) / targetValue, MAX_CHANCE);
      expect(computeUpgradeChance({ stakeValue, targetValue, kdp: KDP, maxChance: MAX_CHANCE })).toBeCloseTo(
        expected,
        9
      );
    }
    // the cap itself must actually bind somewhere in the table
    expect(
      table.some(
        ({ stakeValue, targetValue }) => (stakeValue * (1 - KDP)) / targetValue > MAX_CHANCE
      )
    ).toBe(true);
  });

  test('balance-only, skins-only, and combined stakes all compute the documented chance', async ({ page }) => {
    pendingUnless(test, 'upgrader');

    await seedWallet(page, { balance: 100 });
    await page.goto(UPGRADER_PATH, { waitUntil: 'networkidle' });
    const target = await cheapestTarget(page);

    const combos = [
      { stakedSkinsValue: 20, stakedBalance: 0 }, // skins alone
      { stakedSkinsValue: 0, stakedBalance: 20 }, // balance alone
      { stakedSkinsValue: 10, stakedBalance: 10 }, // both
    ];
    for (const { stakedSkinsValue, stakedBalance } of combos) {
      const expected = computeUpgradeChance({
        stakeValue: stakedSkinsValue + stakedBalance,
        targetValue: target.price,
        kdp: KDP,
        maxChance: MAX_CHANCE,
      });
      // window.__simUpgrade.computeUpgradeChance is the exact function
      // handleUpgrade rolls against (simulator.js) — reading it directly
      // is how "the number shown is the number played" is checked without
      // the endpoint itself echoing a chance field back.
      const actual = await page.evaluate(
        ({ stake, targetValue }) => window.__simUpgrade.computeUpgradeChance(stake, targetValue),
        { stake: stakedSkinsValue + stakedBalance, targetValue: target.price }
      );
      expect(actual).toBeCloseTo(expected, 6);
    }
  });

  test('page-supplied parameters win over the bundle internal defaults', async ({ page }) => {
    pendingUnless(test, 'upgrader');

    await page.goto(UPGRADER_PATH, { waitUntil: 'networkidle' });
    const params = await page.evaluate(() => window.__upgraderInitialData);

    // The bundle's own defaults are kdp: null, maxChance: .75 — the page
    // must override them, not fall back to the bundle's internal values.
    expect(params.kdp).toBe(KDP);
    expect(params.maxChance).toBe(MAX_CHANCE);
  });
});

test.describe('upgrader: settlement', () => {
  test('a win removes every staked skin and adds exactly one target instance', async ({ page }) => {
    pendingUnless(test, 'upgrader');

    await seedWallet(page, { balance: 100 });
    await page.goto(UPGRADER_PATH, { waitUntil: 'networkidle' });
    const target = await cheapestTarget(page);
    // Stake at half the target's price: comfortably clears minMultiplier
    // (target is always ≥ 2× the stake) and lands chance at a constant
    // 45%, clear of both minChance and the maxChance cap — regardless of
    // what the cheapest catalogue price happens to be.
    const stakePrice = target.price / 2;
    await seedInventory(page, [
      { loser_id: 5001, id: 5001, title: 'Stake Skin', image: '', color: 'red', price: stakePrice, sellable: true },
    ]);
    await page.reload({ waitUntil: 'networkidle' });
    await forceRandom(page, 0); // 0 < any positive chance → guaranteed win

    const result = await requestUpgrade(page, { userSkins: [5001], upgradeSkins: [target.id], userBalance: 0 });

    expect(result.data.upgrade).toBe(true);
    expect(result.data.winner_id).toHaveLength(1);
    const inv = await getInventory(page);
    expect(inv.find((r) => r.loser_id === 5001)).toBeUndefined(); // stake gone
    expect(inv.find((r) => r.loser_id === result.data.winner_id[0])).toBeTruthy(); // target awarded
    expect(inv).toHaveLength(1);
  });

  test('a loss removes every staked skin and adds nothing', async ({ page }) => {
    pendingUnless(test, 'upgrader');

    await seedWallet(page, { balance: 100 });
    await page.goto(UPGRADER_PATH, { waitUntil: 'networkidle' });
    const target = await cheapestTarget(page);
    // Same stake-at-half-price construction as the win test above: clears
    // minMultiplier and lands chance at a constant 45%, so forcing the
    // roll is what decides the outcome, not the fixture's price choice.
    const stakePrice = target.price / 2;
    await seedInventory(page, [
      { loser_id: 5002, id: 5002, title: 'Stake Skin', image: '', color: 'red', price: stakePrice, sellable: true },
    ]);
    await page.reload({ waitUntil: 'networkidle' });
    await forceRandom(page, 0.999999); // ≥ any legitimate chance (capped at maxChance 0.8) → guaranteed loss

    const result = await requestUpgrade(page, { userSkins: [5002], upgradeSkins: [target.id], userBalance: 0 });

    expect(result.data.upgrade).toBe(false);
    const inv = await getInventory(page);
    expect(inv).toHaveLength(0); // stake gone, nothing awarded
  });

  test('staked balance is deducted in both outcomes, using the shared rounding rule', async ({ page }) => {
    pendingUnless(test, 'upgrader');

    for (const [outcome, roll] of [
      ['win', 0],
      ['loss', 0.999999],
    ]) {
      await seedWallet(page, { balance: 50 });
      await seedInventory(page, []);
      await page.goto(UPGRADER_PATH, { waitUntil: 'networkidle' });
      const target = await cheapestTarget(page);
      await forceRandom(page, roll);

      const result = await requestUpgrade(page, { userSkins: [], upgradeSkins: [target.id], userBalance: 12.345 });

      expect(result.data.upgrade, `outcome under test: ${outcome}`).toBe(roll === 0);
      expect(await getBalance(page)).toBe(expectedBalance(50 - 12.345));
    }
  });

  test('below minMultiplier is refused with no state change', async ({ page }) => {
    pendingUnless(test, 'upgrader');

    await seedWallet(page, { balance: 50 });
    const STAKE_ID = 5003;
    await page.goto(UPGRADER_PATH, { waitUntil: 'networkidle' });
    const catalogueTarget = await cheapestTarget(page);
    // Stake priced equal to the target: ratio 1.0 is below MIN_MULTIPLIER
    // (1.1), so the target isn't a real "upgrade" and must be refused.
    await seedInventory(page, [
      { loser_id: STAKE_ID, id: STAKE_ID, title: 'Stake Skin', image: '', color: 'red', price: catalogueTarget.price, sellable: true },
    ]);
    await page.reload({ waitUntil: 'networkidle' }); // pick up the freshly-seeded inventory

    const balanceBefore = await getBalance(page);
    const invBefore = await getInventory(page);
    const result = await requestUpgrade(page, {
      userSkins: [STAKE_ID],
      upgradeSkins: [catalogueTarget.id],
      userBalance: 0,
    });

    expect(result.status).toBe(false);
    expect(result.data.reason).toBe('minMultiplier');
    expect(await getBalance(page)).toBe(balanceBefore);
    expect(await getInventory(page)).toEqual(invBefore);
  });

  test('below minChance is refused with no state change', async ({ page }) => {
    pendingUnless(test, 'upgrader');

    await seedWallet(page, { balance: 50 });
    await seedInventory(page, [
      { loser_id: 5004, id: 5004, title: 'Cheap Stake', image: '', color: 'red', price: 1, sellable: true },
    ]);
    await page.goto(UPGRADER_PATH, { waitUntil: 'networkidle' });
    // A tiny stake against the priciest catalogue target drives the
    // computed chance below MIN_CHANCE (0.01), independent of what that
    // target's exact price is.
    const target = await priciestTarget(page);
    const chance = computeUpgradeChance({ stakeValue: 1, targetValue: target.price, kdp: KDP, maxChance: MAX_CHANCE });
    expect(chance, 'fixture assumption: this stake/target pair must fall below minChance').toBeLessThan(MIN_CHANCE);

    const balanceBefore = await getBalance(page);
    const result = await requestUpgrade(page, { userSkins: [5004], upgradeSkins: [target.id], userBalance: 0 });

    expect(result.status).toBe(false);
    expect(result.data.reason).toBe('minChance');
    expect(await getBalance(page)).toBe(balanceBefore);
    expect(await getInventory(page)).toHaveLength(1); // stake untouched
  });

  test('staking more than maxSelectionCount skins is refused', async ({ page }) => {
    pendingUnless(test, 'upgrader');

    await seedWallet(page, { balance: 50 });
    await page.goto(UPGRADER_PATH, { waitUntil: 'networkidle' });
    const target = await cheapestTarget(page);
    const tooMany = Array.from({ length: MAX_SELECTION_COUNT + 1 }, (_, i) => 9000 + i);

    const result = await requestUpgrade(page, { userSkins: tooMany, upgradeSkins: [target.id], userBalance: 0 });

    expect(result.status).toBe(false);
    expect(result.data.reason).toBe('maxSelectionCount');
  });

  test('observed win rate is within tolerance of the computed chance over many trials', async ({ page }) => {
    pendingUnless(test, 'upgrader');

    // Stated tolerance: 500 trials at a fixed chance of 0.5, binomial
    // std-dev ≈ sqrt(500*0.5*0.5) ≈ 11.2 → ±3 std-devs ≈ ±0.067 on the
    // observed rate. A wrong kdp shifts the true rate by more than this.
    const TRIALS = 500;
    const TARGET_CHANCE = 0.5;
    const TOLERANCE = 0.07;

    await page.goto(UPGRADER_PATH, { waitUntil: 'networkidle' });
    const target = await cheapestTarget(page);
    // Solve stake so that (stake * (1-KDP)) / target.price === TARGET_CHANCE.
    const stakedBalance = (TARGET_CHANCE * target.price) / (1 - KDP);

    let wins = 0;
    for (let i = 0; i < TRIALS; i++) {
      await page.evaluate(() => localStorage.setItem('kd_balance', '1000000')); // never run dry
      const result = await requestUpgrade(page, { userSkins: [], upgradeSkins: [target.id], userBalance: stakedBalance });
      if (result.data.upgrade) wins++;
    }
    const observedRate = wins / TRIALS;
    expect(Math.abs(observedRate - TARGET_CHANCE)).toBeLessThan(TOLERANCE);
  });

  test('no sequence of attempts increases total holdings value without a win', async ({ page }) => {
    pendingUnless(test, 'upgrader');

    await seedWallet(page, { balance: 100 });
    await page.goto(UPGRADER_PATH, { waitUntil: 'networkidle' });
    const target = await targetNearPrice(page, 100); // stake(5) vs ~100: a low, realistic chance, matching the original fixture's intent
    const before = await getBalance(page);

    for (let i = 0; i < 20; i++) {
      await requestUpgrade(page, { userSkins: [], upgradeSkins: [target.id], userBalance: 5 });
    }

    expect(await getBalance(page)).toBeLessThanOrEqual(before);
  });

  test('no request from the upgrader page reaches key-drop.com', async ({ page }) => {
    pendingUnless(test, 'upgrader');

    const escaped = [];
    page.route(
      (url) => /key-drop\.(com|io)/.test(url.hostname),
      async (route) => {
        escaped.push(route.request().url());
        await route.abort();
      }
    );
    await page.goto(UPGRADER_PATH, { waitUntil: 'networkidle' });
    const target = await cheapestTarget(page);
    await requestUpgrade(page, { userSkins: [], upgradeSkins: [target.id], userBalance: 5 });

    expect(escaped).toEqual([]);
  });
});
