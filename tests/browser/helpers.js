// Case-opening-interception-specific helpers for the Tier 2 browser specs.
// Wallet state (balance/loser-id) lives in ./wallet.js, shared with Tier 3.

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
