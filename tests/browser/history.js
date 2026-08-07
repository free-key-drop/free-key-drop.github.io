// Opening history (S-06)-specific helpers, shared by the browser specs.
// Wallet state (balance/loser-id) lives in ./wallet.js; inventory helpers
// live in ./inventory.js. History is append-only — there is no
// seedHistory-and-clear helper here beyond what window.__simWallet itself
// exposes, deliberately: the only writers this suite should exercise are
// the ones the real product exposes (an open, or the admin panel's reset).

export async function getHistory(page) {
  return page.evaluate(() => JSON.parse(localStorage.getItem('kd_history') || '[]'));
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
