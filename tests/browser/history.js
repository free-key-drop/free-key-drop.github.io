// Opening history (S-06)-specific helpers, shared by the browser specs.
// Wallet state (balance/loser-id) lives in ./wallet.js; inventory helpers
// live in ./inventory.js.

export async function getHistory(page) {
  return page.evaluate(() => JSON.parse(localStorage.getItem('kd_history') || '[]'));
}

// Direct localStorage seeding, added for account-history-view (S-15) Phase
// 2: the account page's item grid now renders from kd_history (not just
// kd_inventory), including sold/staked/defensive-fallback statuses that
// have no live product flow that produces them on demand (a "no
// disposition" entry, for instance, only exists in a real profile that
// predates this change). Mirrors inventory.js's seedInventory — same
// addInitScript direct-write shape, same reasoning: grid-rendering tests
// need full control over record shape, not whatever a real open happens to
// draw. History-through-real-flows (an actual open/sell/upgrade) stays the
// discipline for history-disposition.spec.js, which is about proving the
// *writers* behave correctly — this is for account-page.spec.js, which is
// about proving the *reader* (the grid) renders whatever it's given.
export async function seedHistory(page, records) {
  await page.addInitScript((recs) => {
    localStorage.setItem('kd_history', JSON.stringify(recs));
  }, records);
}

// Exercises window.__simWallet.appendHistoryRecord/buildHistoryRecord
// directly, the same reusable primitive a future daily-free-case (S-10)
// handler would call with currency:'gold' — S-10 isn't built yet (it
// doesn't route through handleOpen at all, see Daily_free.html's own
// window.__loser table), so there is no live gold-awarding UI flow to
// drive a browser test through. This proves the currency tag itself is
// stored and never coerced back to 'points'.
export async function appendGoldHistoryEntry(page, overrides = {}) {
  return page.evaluate((ov) => {
    var w = window.__simWallet;
    var awarded = Object.assign({ id: 999, color: 'gold', price: 50, fullTitle: '50 GOLD' }, ov.awarded || {});
    var caseData = Object.assign({ title: 'Daily Case', price: 0 }, ov.caseData || {});
    var rec = w.buildHistoryRecord(awarded, caseData, ov.actionId || 'test-daily-action', 'gold');
    w.appendHistoryRecord(rec);
    return rec;
  }, overrides);
}
