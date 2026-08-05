// Shared helpers for the Tier 2 (and later Tier 3) browser specs.
//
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

// simulator.js resolves its synthetic API calls via `new Response(...)`
// rather than a real network round-trip, so the only reliable way to
// observe what it returned is to capture the Response constructor's
// arguments — DOM-scraping the reveal card was found empirically
// unreliable under headless automation (see Phase 2 commit notes).
export async function captureSyntheticResponses(page) {
  await page.addInitScript(() => {
    window.__capturedResponses = [];
    const OrigResponse = window.Response;
    window.Response = new Proxy(OrigResponse, {
      construct(target, args) {
        try {
          window.__capturedResponses.push(JSON.parse(args[0]));
        } catch (e) {
          window.__capturedResponses.push(args[0]);
        }
        return new target(...args);
      },
    });
  });
}

export async function getCapturedResponses(page) {
  return page.evaluate(() => window.__capturedResponses || []);
}

export function findRevealedItemResponse(responses) {
  return responses.find((r) => r && r.status === true && Array.isArray(r.data) && r.data.length > 0) || null;
}

export async function getBalance(page) {
  const v = await page.evaluate(() => localStorage.getItem('kd_balance'));
  return v === null ? null : parseFloat(v);
}

export async function getLoserId(page) {
  const v = await page.evaluate(() => localStorage.getItem('kd_next_loser_id'));
  return v === null ? null : parseInt(v, 10);
}

// Applies simulator.js's exact round-then-clamp rule (simulator.js:12-18),
// so assertions agree with the simulator instead of restating its math.
export function expectedBalance(val) {
  const rounded = Math.round(val * 100) / 100;
  return rounded < 0 ? 0 : rounded;
}

// Scoped to the case-opening endpoints specifically (not a blanket
// key-drop.com block) so decorative dead-CDN assets — offline-asset-
// integrity's concern, not this spec's — don't produce false positives.
export function trackOpenEndpointEscape(page) {
  const state = { urls: [] };
  page.route(
    (url) => /key-drop\.(com|io)/.test(url.hostname) && /\/(game\/cases\/open|skins\/open)/.test(url.pathname),
    async (route) => {
      state.urls.push(route.request().url());
      await route.abort();
    }
  );
  return state;
}

export async function clickOpen(page) {
  await page.locator('button', { hasText: 'Open for' }).first().click();
  // The interceptor resolves synchronously; this just gives any bundle
  // reaction a moment to run before we read state back out.
  await page.waitForTimeout(1000);
}
