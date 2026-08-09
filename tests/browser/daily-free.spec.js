import { test, expect } from '@playwright/test';
import { seedWallet } from './wallet.js';
import { getHistory } from './history.js';
import { captureSyntheticResponses, getCapturedResponses } from './helpers.js';

// daily-case-flow-fixes (Phase 1): handleLoserOpen() (simulator.js) now
// refuses a draw — no weighted pick, no gold credited, no history entry —
// if less than 24h has passed since the last successful open. Drives the
// underlying endpoint directly (window.SITE_URL + window.__loser.endpoint,
// which resolveEndpoint() matches by the literal 'Free_money/odbierz' path
// fragment regardless of host — see simulator.js's own comment on that
// match) rather than clicking through the UI, the same "exercise the real
// endpoint, not just the button" discipline case-opening.spec.js's
// affordability tests use for handleOpen.

async function openDailyCase(page) {
  return page.evaluate(async () => {
    const res = await fetch(window.SITE_URL + window.__loser.endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    return res.json();
  });
}

async function getGoldDirect(page) {
  const v = await page.evaluate(() => localStorage.getItem('kd_gold'));
  return v === null ? null : parseFloat(v);
}

test.describe('daily free case cooldown', () => {
  test('an immediate re-open attempt is refused: no double gold credit, no second history entry', async ({ page }) => {
    await seedWallet(page, { balance: 100 });
    await captureSyntheticResponses(page);
    await page.goto('/keydrop/en/Daily_free.html', { waitUntil: 'networkidle' });

    const first = await openDailyCase(page);
    expect(first.status, 'the first open of a fresh session must succeed').toBe(true);
    expect(first.Data.length, 'a successful open awards exactly one winner').toBe(1);

    const goldAfterFirst = await getGoldDirect(page);
    const historyAfterFirst = await getHistory(page);
    expect(historyAfterFirst.length).toBe(1);

    const second = await openDailyCase(page);
    // Mirrors handleOpen's own affordability-refusal contract
    // (case-opening.spec.js): status:true (never false, which the bundle's
    // `e.status ? e : Promise.reject(e)` treats as a hard failure and fires
    // the generic "Something went wrong" toast) with nothing awarded.
    expect(second.status, 'a cooldown refusal must not use status:false, which the bundle treats as a server error').toBe(
      true
    );
    expect(second.Data, 'a refused open must award nothing').toEqual([]);

    expect(await getGoldDirect(page), 'gold must not be credited a second time').toBe(goldAfterFirst);

    const historyAfterSecond = await getHistory(page);
    expect(historyAfterSecond.length, 'a refused open must not append a second history entry').toBe(1);

    const responses = await getCapturedResponses(page);
    const refusal = responses.find((r) => r && r.refused);
    expect(refusal, 'expected a captured response flagged as refused for the second call').toBeTruthy();
  });

  test('a last-open timestamp 24h+ in the past allows a normal open to proceed', async ({ page }) => {
    await seedWallet(page, { balance: 100 });
    await page.addInitScript(() => {
      localStorage.setItem('kd_daily_last_open', String(Date.now() - 25 * 60 * 60 * 1000));
    });
    await page.goto('/keydrop/en/Daily_free.html', { waitUntil: 'networkidle' });

    const result = await openDailyCase(page);
    expect(result.status, 'an open 25h after the last one must succeed, not be refused').toBe(true);
    expect(result.Data.length).toBe(1);

    expect(await getGoldDirect(page)).not.toBeNull();
    const history = await getHistory(page);
    expect(history.length).toBe(1);
  });
});
