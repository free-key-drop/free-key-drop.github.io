import { test, expect } from '@playwright/test';
import { pendingUnless } from './ownership.js';
import { computeUpgradeChance } from './upgrade-chance.js';
import { getBalance, expectedBalance, seedWallet } from './wallet.js';

// All PENDING until upgrader (S-08) lands — written against its plan and
// the parameters recovered from the bundle, not against running code.
// The request/response shape assumed below (POST to the `upgrade`
// endpoint with stakedSkinIds/stakedBalance/targetId, returning
// chance/won/removedSkinIds/awardedSkin) is provisional and expected to
// be corrected to match the real contract. The formula, the parameter
// values, and the win-rate tolerance are not — a change to those must be
// called out explicitly (verification-harness plan.md, Phase 3 note).

const UPGRADER_PATH = '/keydrop/en/skins/Upgrader.html';

// Archive-recovered parameters (upgrader plan.md) — page values win over
// the bundle's own internal defaults (minChance .15, maxChance .75, kdp null).
const KDP = 0.1;
const MAX_CHANCE = 0.8;
const MIN_MULTIPLIER = 1.1;
const MIN_CHANCE = 0.01;
const MAX_SELECTION_COUNT = 15;

async function requestUpgrade(page, body) {
  return page.evaluate(async (b) => {
    const res = await fetch(window.__upgraderEndpoints.upgrade, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(b),
    });
    return res.json();
  }, body);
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

    const targetValue = 40;
    const combos = [
      { stakedSkinsValue: 20, stakedBalance: 0 }, // skins alone
      { stakedSkinsValue: 0, stakedBalance: 20 }, // balance alone
      { stakedSkinsValue: 10, stakedBalance: 10 }, // both
    ];
    for (const { stakedSkinsValue, stakedBalance } of combos) {
      const expected = computeUpgradeChance({
        stakeValue: stakedSkinsValue + stakedBalance,
        targetValue,
        kdp: KDP,
        maxChance: MAX_CHANCE,
      });
      const result = await requestUpgrade(page, {
        stakedSkinIds: [], // provisional: real IDs come from the S-07 inventory fixture
        stakedSkinsValue,
        stakedBalance,
        targetId: 'fixture-target',
        targetValue,
      });
      expect(result.chance).toBeCloseTo(expected, 6);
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

    // Deterministic win: chance forced to 1 by staking far more than needed.
    const result = await requestUpgrade(page, {
      stakedSkinIds: ['fixture-skin-1'],
      stakedSkinsValue: 1000,
      stakedBalance: 0,
      targetId: 'fixture-target',
      targetValue: 1,
    });
    expect(result.won).toBe(true);
    expect(result.removedSkinIds).toEqual(['fixture-skin-1']);
    expect(result.awardedSkinIds).toHaveLength(1);
  });

  test('a loss removes every staked skin and adds nothing', async ({ page }) => {
    pendingUnless(test, 'upgrader');

    // Forced loss requires stubbing the roll — left to the real spec once
    // the interceptor's roll entrypoint is known; asserts the shape here.
    const result = await requestUpgrade(page, {
      stakedSkinIds: ['fixture-skin-1'],
      stakedSkinsValue: 1,
      stakedBalance: 0,
      targetId: 'fixture-target',
      targetValue: 1000,
      forceOutcome: 'loss', // provisional test-only hook
    });
    expect(result.won).toBe(false);
    expect(result.removedSkinIds).toEqual(['fixture-skin-1']);
    expect(result.awardedSkinIds ?? []).toHaveLength(0);
  });

  test('staked balance is deducted in both outcomes, using the shared rounding rule', async ({ page }) => {
    pendingUnless(test, 'upgrader');

    for (const forceOutcome of ['win', 'loss']) {
      await seedWallet(page, { balance: 50 });
      await page.goto(UPGRADER_PATH, { waitUntil: 'networkidle' });
      await requestUpgrade(page, {
        stakedSkinIds: [],
        stakedSkinsValue: 0,
        stakedBalance: 12.345,
        targetId: 'fixture-target',
        targetValue: 1,
        forceOutcome,
      });
      expect(await getBalance(page)).toBe(expectedBalance(50 - 12.345));
    }
  });

  test('below minMultiplier is refused with no state change', async ({ page }) => {
    pendingUnless(test, 'upgrader');

    await seedWallet(page, { balance: 50 });
    await page.goto(UPGRADER_PATH, { waitUntil: 'networkidle' });
    const balanceBefore = await getBalance(page);
    const result = await requestUpgrade(page, {
      stakedSkinIds: [],
      stakedSkinsValue: 10,
      stakedBalance: 0,
      targetId: 'fixture-target',
      targetValue: 10 * MIN_MULTIPLIER - 0.01, // just under the required multiplier
    });
    expect(result.status).toBe(false);
    expect(await getBalance(page)).toBe(balanceBefore);
  });

  test('below minChance is refused with no state change', async ({ page }) => {
    pendingUnless(test, 'upgrader');

    await seedWallet(page, { balance: 50 });
    await page.goto(UPGRADER_PATH, { waitUntil: 'networkidle' });
    const balanceBefore = await getBalance(page);
    // stake tiny relative to target so the computed chance falls below minChance
    const targetValue = (1 * (1 - KDP)) / (MIN_CHANCE / 2);
    const result = await requestUpgrade(page, {
      stakedSkinIds: [],
      stakedSkinsValue: 1,
      stakedBalance: 0,
      targetId: 'fixture-target',
      targetValue,
    });
    expect(result.status).toBe(false);
    expect(await getBalance(page)).toBe(balanceBefore);
  });

  test('staking more than maxSelectionCount skins is refused', async ({ page }) => {
    pendingUnless(test, 'upgrader');

    await page.goto(UPGRADER_PATH, { waitUntil: 'networkidle' });
    const tooMany = Array.from({ length: MAX_SELECTION_COUNT + 1 }, (_, i) => `fixture-skin-${i}`);
    const result = await requestUpgrade(page, {
      stakedSkinIds: tooMany,
      stakedSkinsValue: tooMany.length * 5,
      stakedBalance: 0,
      targetId: 'fixture-target',
      targetValue: 10,
    });
    expect(result.status).toBe(false);
  });

  test('observed win rate is within tolerance of the computed chance over many trials', async ({ page }) => {
    pendingUnless(test, 'upgrader');

    // Stated tolerance: 500 trials at a fixed chance of 0.5, binomial
    // std-dev ≈ sqrt(500*0.5*0.5) ≈ 11.2 → ±3 std-devs ≈ ±0.067 on the
    // observed rate. A wrong kdp shifts the true rate by more than this.
    const TRIALS = 500;
    const TARGET_CHANCE = 0.5;
    const TOLERANCE = 0.07;

    let wins = 0;
    for (let i = 0; i < TRIALS; i++) {
      const result = await requestUpgrade(page, {
        stakedSkinIds: [],
        stakedSkinsValue: 0,
        stakedBalance: TARGET_CHANCE * (1 / (1 - KDP)) * 10,
        targetId: 'fixture-target',
        targetValue: 10,
      });
      if (result.won) wins++;
    }
    const observedRate = wins / TRIALS;
    expect(Math.abs(observedRate - TARGET_CHANCE)).toBeLessThan(TOLERANCE);
  });

  test('no sequence of attempts increases total holdings value without a win', async ({ page }) => {
    pendingUnless(test, 'upgrader');

    await seedWallet(page, { balance: 100 });
    await page.goto(UPGRADER_PATH, { waitUntil: 'networkidle' });
    const before = await getBalance(page);

    for (let i = 0; i < 20; i++) {
      await requestUpgrade(page, {
        stakedSkinIds: [],
        stakedSkinsValue: 0,
        stakedBalance: 5,
        targetId: 'fixture-target',
        targetValue: 100,
      });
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
    await requestUpgrade(page, {
      stakedSkinIds: [],
      stakedSkinsValue: 0,
      stakedBalance: 5,
      targetId: 'fixture-target',
      targetValue: 100,
    });

    expect(escaped).toEqual([]);
  });
});
