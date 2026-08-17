// Admin panel history-view/stats helpers (opening-history-stats, S-06
// Phase 2).
//
// Unlike history.js (Phase 1), which deliberately has no raw seed-and-clear
// helper — Phase 1's suite exists to prove the *write* path (an open, or
// the admin panel's reset) produces well-formed entries — this phase's
// specs need to assert pure aggregation arithmetic (sums, best-drop,
// rarity proportions) against controlled inputs. `computeStats`/
// `renderHistory` in kd-admin-7f3a91.html are a pure function of whatever
// JSON sits at `kd_history`, so directly seeding that key is a legitimate,
// narrower technique here: it isolates "is the arithmetic correct" from
// "does an open actually append a well-formed record", which Phase 1
// already covers end to end.

export async function seedHistory(page, entries) {
  await page.addInitScript((es) => {
    localStorage.setItem('kd_history', JSON.stringify(es));
  }, entries);
}

export const PANEL_PATH = '/keydrop/kd-admin-7f3a91.html';

export async function gotoPanel(page) {
  await page.goto(PANEL_PATH, { waitUntil: 'networkidle' });
}

export async function getStatsText(page) {
  return page.locator('[data-admin="stats"]').innerText();
}

export async function getHistoryListText(page) {
  return page.locator('[data-admin="history-list"]').innerText();
}

export async function getStatValue(page, label) {
  return page.evaluate((lbl) => {
    var table = document.querySelector('[data-admin="stats"] table.stat-table');
    if (!table) return null;
    var rows = Array.from(table.querySelectorAll('tr'));
    var row = rows.find((tr) => tr.querySelector('th') && tr.querySelector('th').textContent.trim() === lbl);
    return row ? row.querySelector('td').textContent.trim() : null;
  }, label);
}

export async function getPerCaseCounts(page) {
  return page.evaluate(() => {
    var tables = document.querySelectorAll('[data-admin="stats"] table.stat-table');
    var table = tables[1]; // [0]=summary, [1]=openings-per-case, [2]=rarity
    if (!table) return {};
    var out = {};
    Array.from(table.querySelectorAll('tr')).forEach((tr) => {
      var th = tr.querySelector('th');
      var td = tr.querySelector('td');
      if (th && td) out[th.textContent.trim()] = parseInt(td.textContent.trim(), 10);
    });
    return out;
  });
}

export async function getRarityRows(page) {
  return page.evaluate(() => {
    var table = document.querySelector('[data-admin="stats"] table.rarity-table');
    if (!table) return null;
    return Array.from(table.querySelectorAll('tr'))
      .slice(1)
      .map((tr) => {
        var tds = tr.querySelectorAll('td');
        return {
          color: tds[0].textContent.trim(),
          observed: tds[1].textContent.trim(),
          advertised: tds[2].textContent.trim(),
        };
      });
  });
}

export function makeEntry(overrides) {
  return Object.assign(
    {
      actionId: 'a1',
      loser_id: 1000,
      id: 1,
      title: 'Item',
      image: '',
      color: 'gray',
      price: 1,
      caseTitle: 'BRASS',
      casePrice: 1,
      currency: 'points',
      wonAt: Date.now(),
    },
    overrides
  );
}
