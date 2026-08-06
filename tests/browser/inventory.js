// Inventory (S-07)-specific helpers, shared by the Tier 2/3 browser specs.
// Wallet state (balance/loser-id) lives in ./wallet.js.

export async function getInventory(page) {
  return page.evaluate(() => JSON.parse(localStorage.getItem('kd_inventory') || '[]'));
}

// Direct localStorage seeding for inventory-page specs, which need full
// control over record shape (duplicates, missing artwork, non-sellable
// entries) rather than whatever a real open happens to draw.
export async function seedInventory(page, records) {
  await page.addInitScript((recs) => {
    localStorage.setItem('kd_inventory', JSON.stringify(recs));
  }, records);
}

// Goes through the same literal-fallback routing simulator.js already
// exposes on window.fetch for any page — not just one with a __case — so a
// caller with no case-bundle context (the inventory page itself) sells
// through the exact same handler Phase 1 modifies, rather than a second
// copy of the logic.
export async function sellItem(page, loserId) {
  return page.evaluate(
    (id) => fetch('/keydrop/skins/Control/sell/' + id, { method: 'POST' }).then((r) => r.json()),
    loserId
  );
}

export async function sellAllItems(page) {
  return page.evaluate(() => fetch('/keydrop/skins/Control/sell_all', { method: 'POST' }).then((r) => r.json()));
}

export async function openCount(page, count) {
  return page.evaluate(
    (n) =>
      fetch(window.__case.endpoints.open, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ count: n }),
      }).then((r) => r.json()),
    count
  );
}
