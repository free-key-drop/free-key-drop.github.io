// Canonical wallet rules, shared by every tier that asserts on `kd_balance`.
//
// Both tiers must agree with simulator.js's actual round-then-clamp rule
// (simulator.js:12-18) rather than each restating it — a second, drifted
// copy would silently validate a wrong panel/upgrader. `tests/browser/
// wallet.spec.js` asserts this function actually agrees with the real
// simulator across a value table, so this is checked, not just declared.

export function expectedBalance(val) {
  const rounded = Math.round(val * 100) / 100;
  return rounded < 0 ? 0 : rounded;
}

// `kd_next_loser_id` is stateful across runs (research.md), so every spec
// must seed/clear wallet state itself rather than relying on page reloads.
export async function seedWallet(page, { balance = 100, clearLoserId = true } = {}) {
  await page.addInitScript(
    ({ balance, clearLoserId }) => {
      localStorage.setItem('kd_balance', String(balance));
      if (clearLoserId) localStorage.removeItem('kd_next_loser_id');
    },
    { balance, clearLoserId }
  );
}

export async function getBalance(page) {
  const v = await page.evaluate(() => localStorage.getItem('kd_balance'));
  return v === null ? null : parseFloat(v);
}

export async function setBalanceDirect(page, val) {
  await page.evaluate((v) => localStorage.setItem('kd_balance', String(v)), val);
}

export async function getLoserId(page) {
  const v = await page.evaluate(() => localStorage.getItem('kd_next_loser_id'));
  return v === null ? null : parseInt(v, 10);
}

// Nickname (my-account-page, S-14 Phase 1) — a plain string, not subject to
// expectedBalance's round-then-clamp rule, so it gets its own small set of
// helpers rather than reusing the balance ones.
export const DEFAULT_NICKNAME = 'Simulator Player';

export async function seedNickname(page, nickname) {
  await page.addInitScript((v) => {
    localStorage.setItem('kd_nickname', v);
  }, nickname);
}

export async function getNicknameDirect(page) {
  return page.evaluate(() => localStorage.getItem('kd_nickname'));
}
