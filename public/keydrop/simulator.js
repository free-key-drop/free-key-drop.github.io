(function () {
  var BALANCE_KEY = 'kd_balance';
  var STARTING_BALANCE = 100;
  var LOSER_ID_KEY = 'kd_next_loser_id';
  var INVENTORY_KEY = 'kd_inventory';
  var HISTORY_KEY = 'kd_history';
  // ── Gold (daily-free-case, S-10 Phase 1) ─────────────────────────────────
  // A sibling balance to points, never the same one: its own localStorage
  // key, its own read/write helpers, no code path converts between the two
  // (plan.md "Gold must not become spendable by accident"). Absent means 0,
  // not points' 100 — gold is a bonus currency a fresh session hasn't
  // earned any of yet, unlike the starting wallet.
  var GOLD_KEY = 'kd_gold';
  var STARTING_GOLD = 0;
  // ── Nickname (my-account-page, S-14 Phase 1) ─────────────────────────────
  // A plain string, not subject to the numeric round-then-clamp rule above —
  // there's no arithmetic drift to guard against, only "never persist an
  // empty identity". Absent means the default display name, not "".
  var NICKNAME_KEY = 'kd_nickname';
  var DEFAULT_NICKNAME = 'Simulator Player';
  // ── Daily case cooldown (daily-case-flow-fixes, Phase 1) ─────────────────
  // Epoch ms of the last successful daily-case open, not a Date string —
  // `Date.now() - last` stays a plain subtraction, nothing to parse on the
  // read side. Absent means "never opened, eligible now", the same
  // "absent means the default" convention every other key here follows.
  // handleLoserOpen() (the server-side gate) and the button-label/countdown
  // UI both read eligibility through msUntilDailyEligible() below — one
  // source of truth so the two can't disagree about what "24h" means.
  var DAILY_LAST_OPEN_KEY = 'kd_daily_last_open';
  var DAILY_COOLDOWN_MS = 24 * 60 * 60 * 1000;

  function getBalance() {
    var v = parseFloat(localStorage.getItem(BALANCE_KEY));
    return isNaN(v) ? STARTING_BALANCE : v;
  }

  function setBalance(val) {
    var rounded = Math.round(val * 100) / 100;
    if (rounded < 0) rounded = 0;
    localStorage.setItem(BALANCE_KEY, rounded);
    refreshBalanceUI(rounded);
  }

  function getGold() {
    var v = parseFloat(localStorage.getItem(GOLD_KEY));
    return isNaN(v) ? STARTING_GOLD : v;
  }

  // Mirrors setBalance's rounding-then-clamp rule exactly (CLAUDE.md: "Any
  // second writer ... must reproduce this exactly") — round to 2dp, then
  // clamp negatives to zero. Refreshes through the same refreshBalanceUI
  // path setBalance uses, rather than a second, parallel UI-sync function.
  function setGold(val) {
    var rounded = Math.round(val * 100) / 100;
    if (rounded < 0) rounded = 0;
    localStorage.setItem(GOLD_KEY, rounded);
    refreshBalanceUI();
  }

  function getNickname() {
    var v = localStorage.getItem(NICKNAME_KEY);
    return v === null || v === '' ? DEFAULT_NICKNAME : v;
  }

  // Trims whitespace and refuses to persist an empty string — an
  // empty/whitespace-only value falls back to the default instead of being
  // written, so a blank profile field can never read back as "".
  function setNickname(val) {
    var trimmed = (val || '').trim();
    if (!trimmed) {
      localStorage.setItem(NICKNAME_KEY, DEFAULT_NICKNAME);
      return;
    }
    localStorage.setItem(NICKNAME_KEY, trimmed);
  }

  function getDailyLastOpen() {
    var v = parseInt(localStorage.getItem(DAILY_LAST_OPEN_KEY), 10);
    return isNaN(v) ? null : v;
  }

  function setDailyLastOpen(val) {
    localStorage.setItem(DAILY_LAST_OPEN_KEY, String(val));
  }

  // 0 (or negative) means eligible now. The single calculation both
  // handleLoserOpen's server-side gate and the button/countdown UI read,
  // so a clock/format bug can't make one say "eligible" while the other
  // still refuses (or vice versa).
  function msUntilDailyEligible() {
    var last = getDailyLastOpen();
    if (last === null) return 0;
    var remaining = DAILY_COOLDOWN_MS - (Date.now() - last);
    return remaining > 0 ? remaining : 0;
  }

  function nextLoserId() {
    var n = parseInt(localStorage.getItem(LOSER_ID_KEY) || '1000', 10);
    localStorage.setItem(LOSER_ID_KEY, n + 1);
    return n;
  }

  // ── Inventory (S-07) ────────────────────────────────────────────────────
  // Durable record of every awarded item, keyed by loser_id (see
  // nextLoserId above — already the unique, monotonic per-roll id). Each
  // entry is a self-contained snapshot rather than a reference into
  // __case, because __case is page-scoped and an inventory page has no
  // access to the case that produced the award (inventory/plan.md
  // "Critical Implementation Details").
  function getInventory() {
    try {
      var arr = JSON.parse(localStorage.getItem(INVENTORY_KEY) || '[]');
      return Array.isArray(arr) ? arr : [];
    } catch (e) {
      return [];
    }
  }

  function setInventory(arr) {
    localStorage.setItem(INVENTORY_KEY, JSON.stringify(arr));
  }

  function appendInventoryRecord(record) {
    var inv = getInventory();
    inv.push(record);
    setInventory(inv);
  }

  // ── Opening history (S-06) ──────────────────────────────────────────────
  // Append-only durable log of every award, independent of inventory:
  // inventory removes a record on sell (it models holdings), history never
  // does (it models "what happened"). The two stores are deliberately not
  // shared — reusing appendInventoryRecord/setInventory here would silently
  // reintroduce the removal-on-sell behaviour history must not have
  // (opening-history-stats/plan.md "Critical Implementation Details").
  // Only doReset() in the admin panel (via resetHistory below) ever
  // shrinks this array.
  function getHistory() {
    try {
      var arr = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]');
      return Array.isArray(arr) ? arr : [];
    } catch (e) {
      return [];
    }
  }

  function setHistory(arr) {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(arr));
  }

  function appendHistoryRecord(record) {
    var hist = getHistory();
    hist.push(record);
    setHistory(hist);
  }

  // ── Disposition (account-history-view S-15 Phase 1) ─────────────────────
  // Marks a history entry's fate exactly once, found by loser_id. Guarded
  // so a second call for the same entry is a no-op — disposition, once
  // set, is terminal and never overwritten, keeping the original award
  // facts (title, price, case, wonAt) append-only while still letting the
  // entry record what later happened to it. Internal only: not exposed via
  // window.__simWallet, since only this file's own handlers (handleSell,
  // handleSellAll, handleUpgrade) ever need to call it.
  function markDisposition(loserId, disposition) {
    var hist = getHistory();
    var changed = false;
    for (var i = 0; i < hist.length; i++) {
      if (String(hist[i].loser_id) === String(loserId) && !hist[i].disposition) {
        hist[i].disposition = disposition;
        changed = true;
        break;
      }
    }
    if (changed) setHistory(hist);
  }

  // One id per handleOpen() call (not per roll), so a skins page's
  // maxRollsLength:5 multi-roll open produces 5 history entries that all
  // carry the same actionId — the "shared action identifier" the plan
  // requires. Not a persisted counter like nextLoserId(): there is nothing
  // to keep monotonic across sessions, only unique within one, so a
  // timestamp+random string avoids adding another stateful localStorage key
  // that reset would also have to know about.
  function nextActionId() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
  }

  // Mirrors buildInventoryRecord's self-contained-snapshot shape (same
  // reasoning: __case is page-scoped and unavailable wherever history is
  // later read from). `currency` is an explicit parameter, never inferred,
  // so a second caller — e.g. daily-free-case (S-10), which awards gold
  // rather than points — can tag its own entries correctly without this
  // helper guessing. Never sum a 'gold' entry's price into a 'points'
  // total (opening-history-stats/plan.md "Critical Implementation
  // Details") — that's Phase 2's concern, but the tag has to exist here
  // for Phase 2 to key off.
  function buildHistoryRecord(awarded, caseData, actionId, currency) {
    return {
      actionId: actionId,
      loser_id: awarded.loser_id,
      id: awarded.id,
      title: itemDisplayTitle(awarded),
      image: awarded.icon || awarded.cover || awarded.photo || '',
      color: awarded.color || null,
      price: parseFloat(awarded.price) || 0,
      caseTitle: caseData.title || '',
      casePrice: parseFloat(caseData.price) || 0,
      currency: currency || 'points',
      wonAt: Date.now()
    };
  }

  function refreshBalanceUI(bal) {
    if (typeof bal === 'undefined') bal = getBalance();
    if (window.updateBalanceNumbers) {
      window.updateBalanceNumbers({ pkt: bal });
    } else {
      document.querySelectorAll('.saldo_punkty').forEach(function (el) {
        el.textContent = bal.toFixed(2);
      });
    }
    document.querySelectorAll('[data-sim-bal]').forEach(function (el) {
      el.textContent = bal.toFixed(2);
    });
    // Gold is always re-read fresh here (never passed in), so any caller of
    // this single refresh path — setBalance, setGold, the storage-event
    // handler, the boot sequence — keeps the header's gold figure in sync
    // even when only the points side actually changed.
    var gold = getGold();
    document.querySelectorAll('[data-sim-gold]').forEach(function (el) {
      el.textContent = gold.toFixed(2);
    });
  }

  // Exposed so a second writer (the admin panel, hidden-admin-panel/S-04)
  // can reuse the exact rounding-then-clamp rule instead of restating it —
  // two independent copies is how rounding drift enters the wallet.
  window.__simWallet = {
    BALANCE_KEY: BALANCE_KEY,
    STARTING_BALANCE: STARTING_BALANCE,
    LOSER_ID_KEY: LOSER_ID_KEY,
    INVENTORY_KEY: INVENTORY_KEY,
    HISTORY_KEY: HISTORY_KEY,
    GOLD_KEY: GOLD_KEY,
    STARTING_GOLD: STARTING_GOLD,
    NICKNAME_KEY: NICKNAME_KEY,
    DEFAULT_NICKNAME: DEFAULT_NICKNAME,
    DAILY_LAST_OPEN_KEY: DAILY_LAST_OPEN_KEY,
    DAILY_COOLDOWN_MS: DAILY_COOLDOWN_MS,
    getBalance: getBalance,
    setBalance: setBalance,
    getGold: getGold,
    setGold: setGold,
    getNickname: getNickname,
    setNickname: setNickname,
    getDailyLastOpen: getDailyLastOpen,
    setDailyLastOpen: setDailyLastOpen,
    msUntilDailyEligible: msUntilDailyEligible,
    refreshBalanceUI: refreshBalanceUI,
    getInventory: getInventory,
    resetInventory: function () { setInventory([]); },
    getHistory: getHistory,
    resetHistory: function () { setHistory([]); },
    // Exposed (not just used internally by handleOpen below) so a future
    // second writer — daily-free-case (S-10), which awards gold instead of
    // points — can append through the exact same append-only helper
    // instead of restating the localStorage read/push/write, the same
    // "one canonical helper" discipline setBalance's rounding rule models.
    appendHistoryRecord: appendHistoryRecord,
    buildHistoryRecord: buildHistoryRecord
  };

  function weightedDrawBy(items, key) {
    var total = 0;
    for (var i = 0; i < items.length; i++) total += items[i][key];
    var rand = Math.random() * total;
    for (var j = 0; j < items.length; j++) {
      rand -= items[j][key];
      if (rand <= 0) return items[j];
    }
    return items[items.length - 1];
  }

  function weightedDraw(items) {
    return weightedDrawBy(items, 'pfPercent');
  }

  // ── Image URL localisation ──────────────────────────────────────────────────
  // Rewrite CDN URLs to local paths. Called when window.__case is assigned and
  // again via MutationObserver for any img the bundle injects later.

  // Chrome/background assets that were never captured — the origin CDN is
  // dead, so these can never resolve to anything real. Route them to a
  // deliberate local placeholder (see web/KD/static/images/placeholders/)
  // instead of letting the request fail. Matched by *filename only*, not
  // full path: the running bundle has been observed requesting some of
  // these under an alternate locale prefix at runtime (e.g.
  // ".../pl/web/KD/static/images/loser-bg.jpg") that never appears
  // anywhere in the raw markup, so a path-anchored regex (like the
  // uploads/icons ones above) would miss that variant. A filename lookup
  // catches any prefix.
  var ABSENT_ASSET_PLACEHOLDERS = {
    'confirm-login-modal-bg.jpg': '/keydrop/web/KD/static/images/placeholders/confirm-login-modal-bg.svg',
    'loser-bg.jpg': '/keydrop/web/KD/static/images/placeholders/loser-bg.svg',
    'nav-games.jpg': '/keydrop/web/KD/static/images/placeholders/nav-games.svg',
    'nav-gold-area.jpg': '/keydrop/web/KD/static/images/placeholders/nav-gold-area.svg',
    'nav-skins.jpg': '/keydrop/web/KD/static/images/placeholders/nav-skins.svg',
    'profile-bg.png': '/keydrop/web/KD/static/images/placeholders/profile-bg.svg',
    'upgrader-bg.png': '/keydrop/web/KD/static/images/placeholders/upgrader-bg.svg',
    'pattern.svg': '/keydrop/web/KD/static/images/placeholders/pattern.svg',
    'upgrader-blue.png': '/keydrop/web/KD/static/images/placeholders/upgrader-blue.svg',
    'upgrader-pink.png': '/keydrop/web/KD/static/images/placeholders/upgrader-pink.svg',
    'upgrader-red.png': '/keydrop/web/KD/static/images/placeholders/upgrader-red.svg',
    'upgrader-violet.png': '/keydrop/web/KD/static/images/placeholders/upgrader-violet.svg',
    // Not in the plan's original 12-filename inventory — found during Phase
    // 3 browser verification. Built at runtime by the case bundle itself
    // (the "top drop" winner banner shown after a case opens), the same
    // way the /pl/-prefixed loser-bg.jpg variant is built, so a static
    // markup grep never sees it. Same absent-asset treatment applies.
    'winner-top-drop-bg.png': '/keydrop/web/KD/static/images/placeholders/winner-top-drop-bg.svg',
    // Same discovery as winner-top-drop-bg.png above (the case bundle's
    // per-item card backdrop in the case-contents grid).
    'case-item-bg.png': '/keydrop/web/KD/static/images/placeholders/case-item-bg.svg',
    // The following 5 were found by grepping every web/KD/jsm/*.js bundle
    // for the same "(0,X.$o)('filename')" runtime-URL-builder call the two
    // above use, rather than one at a time by clicking around — a
    // complete sweep of every filename any bundle can construct, not just
    // the ones reachable from the brass.html fixture. browserItemBg.png
    // and loser-item-bg.jpg ship in commons.*.bundle.js (loaded on every
    // en/ page, including brass.html) and were exercised the same way as
    // case-item-bg.png/winner-top-drop-bg.png. item-placeholder.png,
    // upgrader-center-bg.png, and promo-code-bg.jpg live in
    // upgrader.*.bundle.js / promoCode.*.chunk.js — pages outside this
    // phase's tested fixtures — and are mapped defensively on the same
    // reasoning, not empirically confirmed in a browser this phase.
    'browserItemBg.png': '/keydrop/web/KD/static/images/placeholders/browserItemBg.svg',
    'loser-item-bg.jpg': '/keydrop/web/KD/static/images/placeholders/loser-item-bg.svg',
    'item-placeholder.png': '/keydrop/web/KD/static/images/placeholders/item-placeholder.svg',
    'upgrader-center-bg.png': '/keydrop/web/KD/static/images/placeholders/upgrader-center-bg.svg',
    'promo-code-bg.jpg': '/keydrop/web/KD/static/images/placeholders/promo-code-bg.svg'
  };

  // Assets that DO exist in the mirror but are referenced via the page's
  // own BASEURL ("https://key-drop.com/", en/Daily_free.html:135) rather
  // than a mirror-relative path — found during daily-free-case (S-10)
  // Phase 2 manual verification: Daily_free.html's renderSingleWinModal
  // (the 'free' case type's gold branch) builds
  // `BASEURL+'web/KD/static/images/gold-coin.png'` as a raw string concat
  // injected via jQuery .html(), which never passes through any page-level
  // asset pipeline — nothing rewrote it before this fix, so opening the
  // daily case sent a live request to key-drop.com on every win (confirmed
  // in-browser: a real 503, not a local intercept). Unlike
  // ABSENT_ASSET_PLACEHOLDERS above, this is not a missing-art case — the
  // file is present locally — so it's mapped to the real local file
  // instead of a synthesized SVG. Filename-keyed the same way, checked in
  // the same generic-filename fallback branch below.
  var LOCAL_STATIC_IMAGE_FILENAMES = {
    'gold-coin.png': '/keydrop/web/KD/static/images/gold-coin.png'
  };

  function localImageUrl(url) {
    if (!url || typeof url !== 'string') return url;
    // cdn.key-drop.com/csgo_icons/XX/hash.png → /keydrop/csgo_icons/XX/hash.png
    var csgo = url.match(/\/csgo_icons\/(.+)$/);
    if (csgo) return '/keydrop/csgo_icons/' + csgo[1];
    // image.key-drop.com/games/item/DATE/filename → /keydrop/images/games/filename
    var game = url.match(/\/games\/item\/[^/]+\/([^/?#]+)$/);
    if (game) return '/keydrop/images/games/' + game[1];
    // key-drop.com/uploads/skins/<name> → /keydrop/uploads/skins/<name>
    // (the 4 absent upgrader-*.png names are caught by the filename lookup
    // below instead, since they don't exist at this local path)
    var upload = url.match(/\/uploads\/skins\/([^?#]+)/);
    if (upload && !Object.prototype.hasOwnProperty.call(ABSENT_ASSET_PLACEHOLDERS, upload[1])) {
      return '/keydrop/uploads/skins/' + upload[1];
    }
    // key-drop.com/web/KD/static/icons.svg[?version][#fragment] → local file,
    // fragment preserved (the sprite id, e.g. "...icons.svg?33#gift" → "...icons.svg#gift").
    // Query string is dropped (the local file needs no cache-busting param); the
    // fragment is not — dropping it points every <use> at the sprite's first
    // symbol instead of the one requested.
    var icons = url.match(/\/web\/KD\/static\/icons\.svg(?:\?[^#]*)?(#.*)?$/);
    if (icons) return '/keydrop/web/KD/static/icons.svg' + (icons[1] || '');
    // Absent chrome assets — filename-only match, any path/locale prefix.
    var filename = url.split('#')[0].split('?')[0].split('/').pop();
    if (Object.prototype.hasOwnProperty.call(ABSENT_ASSET_PLACEHOLDERS, filename)) {
      return ABSENT_ASSET_PLACEHOLDERS[filename];
    }
    // Present-locally chrome assets referenced via a live BASEURL/CDN URL —
    // same filename-only match, distinct map (see LOCAL_STATIC_IMAGE_FILENAMES above).
    if (Object.prototype.hasOwnProperty.call(LOCAL_STATIC_IMAGE_FILENAMES, filename)) {
      return LOCAL_STATIC_IMAGE_FILENAMES[filename];
    }
    return url;
  }

  // Map from an item's post-rewrite (localised) image URL to that item's
  // full data (title, color, price, platform, …). Built/rebuilt in the
  // __case setter below, every time __case is assigned — never appended to,
  // so a re-assignment can't leave stale entries from a previous case.
  // Declared here (rather than only where it's built) so it reads as one
  // piece of state shared by the placeholder-resolution functions below and
  // the __case setter further down the file.
  var __itemsByImageUrl = null;

  // ── Rarity-aware placeholder rendering ──────────────────────────────────
  // keydrop's items carry a `color` field drawn from a closed six-value set
  // (measured across all 101 __case tables — see plan.md). These are the
  // same rarity bands CS:GO skins use; game-key items reuse the same field
  // for their own (unrelated) tiering. Values chosen to read as distinct
  // rarity bands, cribbed from the same visual language keydrop itself uses.
  var RARITY_COLORS = {
    red:    '#eb4b4b',
    pink:   '#d32ce6',
    violet: '#8847ff',
    gold:   '#e4ae39',
    blue:   '#4b69ff',
    gray:   '#b0c3d9'
  };
  // Degrade target for a missing/unrecognised `color` — never a crash, never
  // an empty fill.
  var NEUTRAL_RARITY = '#5a6472';
  var PLACEHOLDER_BG = '#161b22';

  function escapeForSvgText(s) {
    return (s || '').replace(/[<>&"]/g, function (c) {
      return {'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;'}[c];
    });
  }

  // Prefer fullTitle (e.g. "AK-47 | Wild Lotus", the Steam market hash name
  // for skins / the retail title for game keys) since item.title/subtitle
  // are split fragments (e.g. "AK-47 " + " Wild Lotus") meant to be styled
  // separately by the real UI, not concatenated.
  function itemDisplayTitle(item) {
    if (!item) return '';
    if (item.fullTitle) return item.fullTitle;
    return ((item.title || '') + ' ' + (item.subtitle || '')).replace(/\s+/g, ' ').trim();
  }

  // Greedy word-wrap into at most 3 lines so a long skin/game title stays
  // legible instead of running off the 200x120 card.
  function wrapPlaceholderTitle(text, maxCharsPerLine) {
    var words = text.split(/\s+/).filter(Boolean);
    var lines = [];
    var cur = '';
    for (var i = 0; i < words.length; i++) {
      var candidate = cur ? cur + ' ' + words[i] : words[i];
      if (candidate.length > maxCharsPerLine && cur) {
        lines.push(cur);
        cur = words[i];
      } else {
        cur = candidate;
      }
      if (lines.length === 3) break;
    }
    if (lines.length < 3 && cur) lines.push(cur);
    return lines.slice(0, 3);
  }

  // Renders a rarity-coloured card for `item` (title + color), falling back
  // to a neutral card when there's no item or its `color` isn't one of the
  // six known bands. Stays an inline data: URI — never a file, never a
  // network request.
  function placeholderSvg(item) {
    var title = escapeForSvgText(itemDisplayTitle(item));
    var colorKey = item && item.color;
    var accent = (colorKey && RARITY_COLORS[colorKey]) || NEUTRAL_RARITY;
    var accentHex = accent.replace('#', '');
    var lines = wrapPlaceholderTitle(title, 16);
    if (!lines.length) lines = [''];
    var lineHeight = 15;
    var startY = 60 - ((lines.length - 1) * lineHeight) / 2;
    var textEls = lines.map(function (line, i) {
      return '<text x="100" y="' + (startY + i * lineHeight) + '" font-family="sans-serif" font-size="13" font-weight="600" fill="%23e8ecf1" text-anchor="middle" dominant-baseline="middle">' + line + '</text>';
    }).join('');
    return 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="200" height="120" viewBox="0 0 200 120">' +
      '<rect width="200" height="120" fill="%23' + PLACEHOLDER_BG.replace('#', '') + '"/>' +
      '<rect width="200" height="120" fill="%23' + accentHex + '" fill-opacity="0.16"/>' +
      '<rect x="0" y="0" width="4" height="120" fill="%23' + accentHex + '"/>' +
      '<rect x="0" y="112" width="200" height="8" fill="%23' + accentHex + '"/>' +
      textEls +
      '</svg>';
  }

  // Exposed so a second consumer outside this file's own <img> patching —
  // the inventory page (S-07), which has no __case and so no
  // __itemsByImageUrl to resolve a failing <img> against — can render the
  // same rarity-coloured fallback from an item snapshot it already has in
  // hand, instead of re-implementing the SVG.
  //
  // RARITY_COLORS is exposed as a fresh object literal (a copy), not a
  // reference to the private variable above — a caller mutating the
  // exported copy must never be able to change what placeholderSvg itself
  // renders (my-account-page/plan.md "not a live reference the caller
  // could mutate").
  window.__simArt = {
    placeholderSvg: placeholderSvg,
    RARITY_COLORS: {
      red: RARITY_COLORS.red,
      pink: RARITY_COLORS.pink,
      violet: RARITY_COLORS.violet,
      gold: RARITY_COLORS.gold,
      blue: RARITY_COLORS.blue,
      gray: RARITY_COLORS.gray
    },
    // Exposed for kd-account.html (item-inspect-view P2) to open the same
    // shared inspect popup Phase 1 built for the case-contents grid, via
    // this file's existing art()-style shared-global access pattern rather
    // than a new one. Function declaration is hoisted within this IIFE, so
    // this reference is valid even though openItemInspect itself is defined
    // further down the file.
    openItemInspect: openItemInspect
  };

  // Resolves a failing image's (post-rewrite) src back to the item that was
  // meant to render there, via the map built in the __case setter below,
  // and renders that item's placeholder. Falls back to a title-only,
  // neutral-rarity card (today's alt/[data-title] sourcing) when no item
  // matches — e.g. non-item images such as banners.
  function placeholderForSrc(src, fallbackTitle) {
    var item = (__itemsByImageUrl && __itemsByImageUrl[src]) || null;
    if (!item) item = { fullTitle: fallbackTitle };
    return placeholderSvg(item);
  }

  // ── Detached Image() preload guard ──────────────────────────────────────
  // The case bundle preloads each won item's picture with a bare `new
  // Image` (never inserted into the DOM), wires `.onload = resolve` /
  // `.onerror = reject`, sets `.src`, and awaits `Promise.all(...)` of
  // those loads before ever starting the spin tween or reveal sound. Its
  // own state machine has an `onDone` transition out of this step but no
  // `onError` one, so a single 404 — near-guaranteed given how much art is
  // missing (see CLAUDE.md "Missing assets are permanent") — rejects the
  // Promise.all and leaves the whole case-opening flow stuck forever,
  // silently: no console error, the button just never finishes.
  //
  // patchImgElement() below already recovers this for <img> elements in
  // the DOM via the MutationObserver, but a detached `new Image()` never
  // enters the DOM, so that machinery never sees it. Wrapping the global
  // constructor lets us attach our error listener before the bundle
  // attaches its own (constructor runs first), so stopImmediatePropagation
  // can swallow the original failure entirely — converting it into a
  // successful load of a placeholder instead of a rejection — without
  // needing to know in advance which asset paths are missing.
  var NativeImage = window.Image;
  function SimImage(width, height) {
    var img = new NativeImage(width, height);
    img.addEventListener('error', function (ev) {
      if (img.__simRetried) return;
      var cur = img.getAttribute('src') || img.src || '';
      if (/^data:/.test(cur)) return;
      img.__simRetried = true;
      ev.stopImmediatePropagation();
      img.src = placeholderForSrc(cur, img.alt || '');
    });
    return img;
  }
  SimImage.prototype = NativeImage.prototype;
  window.Image = SimImage;

  function patchImgElement(img) {
    var src = img.getAttribute('src') || '';
    // Broadened the same way as patchStyleAttr below: an <img src> can be an
    // already-local (same-origin) path to an absent asset, not just a
    // key-drop.com one, e.g. React setting src to the local __url.images
    // base plus item-placeholder.png.
    if (src && (/key-drop\.com/.test(src) || ABSENT_ASSET_FILENAME_RE.test(src))) {
      var mapped = localImageUrl(src);
      if (mapped !== src) img.src = mapped;
    }
    if (!img.__simErr) {
      img.__simErr = true;
      img.addEventListener('error', function () {
        // Only replace if still pointing at a local path we generated
        var cur = img.getAttribute('src') || '';
        if (!/^data:/.test(cur)) {
          var fallbackTitle = img.alt || (img.closest('[data-title]') && img.closest('[data-title]').dataset.title) || '';
          img.src = placeholderForSrc(cur, fallbackTitle);
        }
      });
    }
  }

  function patchAllImages() {
    document.querySelectorAll('img').forEach(patchImgElement);
  }

  // The livedrop ticker (#livedrop-root) renders its "best drops" cards as
  // <a style="--bg: url('https://key-drop.com/uploads/skins/...')"> — a CSS
  // custom property, not an <img src>. That reference is only reachable
  // through this attribute, so the uploads/skins mapping in localImageUrl()
  // needs this hook to ever run against it; without it, every ticker card
  // still requests the dead host on page load, before any case is opened.
  //
  // Matches ANY url(...) inside a style attribute, not just key-drop.com
  // ones: some of the absent-chrome-asset references (nav-games.jpg,
  // nav-gold-area.jpg, nav-skins.jpg, profile-bg.png, upgrader-bg.png) sit
  // in the raw markup as *already mirror-relative* paths — e.g.
  // style="background-image: url(/keydrop/web/KD/static/images/nav-games.jpg)"
  // — with no "key-drop.com" substring to gate on, yet the file at that
  // path was never captured and 404s. localImageUrl() is a no-op for any
  // url it doesn't recognize, so running every url() through it is safe.
  var STYLE_URL_RE = /url\((['"]?)([^'")]+)\1\)/g;
  var ABSENT_ASSET_FILENAME_RE = new RegExp(
    Object.keys(ABSENT_ASSET_PLACEHOLDERS)
      .map(function (f) { return f.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); })
      .join('|')
  );

  function patchStyleAttr(el) {
    var style = el.getAttribute && el.getAttribute('style');
    if (!style) return;
    if (!/key-drop\.com/.test(style) && !ABSENT_ASSET_FILENAME_RE.test(style)) return;
    var rewritten = style.replace(STYLE_URL_RE, function (whole, quote, url) {
      var mapped = localImageUrl(url);
      return mapped === url ? whole : 'url(' + quote + mapped + quote + ')';
    });
    if (rewritten !== style) el.setAttribute('style', rewritten);
  }

  function patchAllStyles() {
    document.querySelectorAll('[style]').forEach(patchStyleAttr);
  }

  function startImageObserver() {
    var obs = new MutationObserver(function(mutations) {
      mutations.forEach(function(m) {
        m.addedNodes.forEach(function(node) {
          if (node.nodeType !== 1) return;
          if (node.tagName === 'IMG') patchImgElement(node);
          patchStyleAttr(node);
          node.querySelectorAll && node.querySelectorAll('img').forEach(patchImgElement);
          node.querySelectorAll && node.querySelectorAll('[style]').forEach(patchStyleAttr);
        });
        // Also catch src/style attribute changes on existing elements
        if (m.type === 'attributes' && m.target.tagName === 'IMG') {
          patchImgElement(m.target);
        }
        if (m.type === 'attributes' && m.attributeName === 'style') {
          patchStyleAttr(m.target);
        }
      });
    });
    obs.observe(document.documentElement, {
      childList: true, subtree: true, attributes: true, attributeFilter: ['src', 'style']
    });
  }

  // Intercept window.__case assignment so cover URLs are local before bundle reads them
  var __caseValue = null;
  // ── Contract-driven endpoint table ──────────────────────────────────────────
  // Captured off __case.endpoints the instant the page assigns it, so routing
  // is driven by what each page actually declares rather than by a hardcoded
  // literal (the root cause of D2: skins pages declare '.../en/skins/open',
  // which the old literal '/game/cases/open' match never saw). See
  // resolveEndpoint() below for how this table is consulted.
  var __endpointsTable = null;

  Object.defineProperty(window, '__case', {
    configurable: true,
    get: function () { return __caseValue; },
    set: function (val) {
      // Rebuilt from scratch on every assignment (never appended to), so a
      // page that re-assigns __case (or a stray double-assignment) can't
      // leave stale entries from a previous table pointing at the wrong
      // item. Keyed by the *localised* URL — by the time an <img> errors,
      // its src has already been through localImageUrl(), so keying on the
      // original CDN URL would never match.
      var byUrl = {};
      if (val && Array.isArray(val.items)) {
        val.items = val.items.map(function (item) {
          var localized = Object.assign({}, item, {
            cover: localImageUrl(item.cover),
            icon:  localImageUrl(item.icon),
            photo: localImageUrl(item.photo),
            // The compiled bundle's winner-spotlight card and win-results
            // panel read `data.winPercent` / `f[t].winPercent` — a field the
            // archive never captures (items only ever carry `pfPercent`),
            // which renders as "Chance NaN%" on every case once a spin
            // resolves. Confirmed live: an item's own `pfPercent` already
            // equals its single `pf[]` variant's `odds`, so this is a
            // straight mirror, not an aggregation.
            winPercent: item.pfPercent,
          });
          // A single image URL can be shared by multiple catalogue items
          // (e.g. several wear conditions of the same skin); last writer
          // wins, which is fine since they share the same title/color.
          [localized.cover, localized.icon, localized.photo].forEach(function (u) {
            if (u) byUrl[u] = localized;
          });
          return localized;
        });
      }
      __itemsByImageUrl = byUrl;
      __endpointsTable = (val && val.endpoints) || null;
      // "Last top drop" widget date freshening (dynamic-flavor-stats
      // plan.md Phase 1): topDrops' droppedAt timestamps are scraped and
      // frozen between 2021-07-08 and 2021-07-11 — untouched by any other
      // code. Re-roll each entry to a plausible recent moment (1h-14d ago)
      // on every assignment (i.e. every page load, never persisted), in
      // the exact "YYYY-MM-DD HH:mm:ss" scraped string shape since the
      // bundle parses this string as-is. Guarded on non-empty array so the
      // 14 game-key pages shipping an empty topDrops stay a no-op.
      if (val && Array.isArray(val.topDrops) && val.topDrops.length > 0) {
        var pad2 = function (n) { return (n < 10 ? '0' : '') + n; };
        var minMsAgo = 60 * 60 * 1000; // 1 hour
        var maxMsAgo = 14 * 24 * 60 * 60 * 1000; // 14 days
        val.topDrops = val.topDrops.map(function (drop) {
          var msAgo = minMsAgo + Math.random() * (maxMsAgo - minMsAgo);
          var d = new Date(Date.now() - msAgo);
          var droppedAt = d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) +
            ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ':' + pad2(d.getSeconds());
          return Object.assign({}, drop, { droppedAt: droppedAt });
        });
      }
      __caseValue = val;
    }
  });

  // ── Daily free case (__loser) capture (daily-free-case S-10 Phase 2) ────
  // A different global than __case (plan.md "Current State Analysis": "Its
  // data lives under window.__loser rather than window.__case — a
  // different global with a different shape"). Captured the same
  // capture-on-assignment way __case is above, so item art is localised
  // and every item is registered into the shared __itemsByImageUrl map —
  // Daily_free.html never assigns window.__case itself, so without this
  // that map would stay null on this page and a failing item image would
  // fall back to the neutral, title-less placeholder instead of one
  // carrying this item's own "<amount> GOLD" title (itemDisplayTitle
  // reads item.title + item.subtitle when there's no fullTitle, which is
  // exactly the shape every __loser item already has).
  //
  // GOLD/PLN pictogram (found 2026-08-07): all 16 GOLD-typed and 13
  // PLN-typed items point at /web/assets/daily-case/*.jpg, a directory
  // that does not exist anywhere in the archive (plan.md "Artwork is
  // entirely missing"). Unlike skins, this isn't a DOM <img> the existing
  // onerror-based graceful-missing-art (S-05) fallback can catch — the
  // reel itself is drawn on a <canvas> by loser.bundle.js's own
  // prerender(), which loads itemImg with its own resource loader and,
  // on failure, silently draws only the text label ("5000" / "GOLD") over
  // a blank tile — no error ever reaches the DOM. So instead of a
  // synthesized fallback card, GOLD/PLN items are pointed at real local
  // art already shipped in the mirror: freegold.png and freemoney.png,
  // the archive's own matching pair of neon coin-stack / cash-stack
  // icons (both 263x290, used elsewhere for gold/money contexts).
  // gold-coin.png (used for the win-modal fix below) was tried first for
  // GOLD but is a tight 129x127 crop with almost no padding — the
  // canvas's 'cover' fit scaled it edge-to-edge into an oversized, cropped
  // coin. freegold.png shares freemoney.png's exact dimensions and
  // built-in padding, so both render at a consistent, correctly-scaled
  // size. Both load successfully, so the canvas draws the actual icon
  // instead of a blank tile, matching what the real site would show.
  var GOLD_ITEM_IMG = '/keydrop/web/KD/static/images/freegold.png';
  var PLN_ITEM_IMG = '/keydrop/web/KD/static/images/freemoney.png';
  var __loserValue = null;
  Object.defineProperty(window, '__loser', {
    configurable: true,
    get: function () { return __loserValue; },
    set: function (val) {
      if (val && Array.isArray(val.items)) {
        val.items = val.items.map(function (item) {
          var img;
          if (item.subtitle === 'GOLD') img = GOLD_ITEM_IMG;
          else if (item.subtitle === 'PLN') img = PLN_ITEM_IMG;
          else img = localImageUrl(item.itemImg);
          var localized = Object.assign({}, item, { itemImg: img });
          if (localized.itemImg) registerForPlaceholder(localized.itemImg, localized);
          return localized;
        });
      }
      __loserValue = val;
    }
  });

  // Intercept window.__livedrop assignment the same way: the ticker renders
  // each bestDrops row as an <a style="--bg: url('...')"> card, and a CSS
  // custom property's url() is resolved/fetched the instant the element is
  // in the DOM with that style — a MutationObserver patch always arrives one
  // tick too late and produces a second (local) request rather than
  // preventing the first (remote) one. Rewriting the source data before the
  // ticker ever builds the string is the only way to avoid the live request
  // firing at all.
  var __livedropValue = null;
  Object.defineProperty(window, '__livedrop', {
    configurable: true,
    get: function () { return __livedropValue; },
    set: function (val) {
      if (val && Array.isArray(val.bestDrops)) {
        // Stagger each successive seed row a further 8-27s into the past
        // (cumulative), so the list still reads as "most recent first" but
        // every timestamp lands in a plausible recent window instead of
        // the seed data's real 2021 values (livedrop-ticker/plan.md
        // "Timestamps are the visible symptom").
        var nowSec = Math.floor(Date.now() / 1000);
        var agoSec = 0;
        val.bestDrops = val.bestDrops.map(function (row) {
          agoSec += 8 + Math.floor(Math.random() * 20);
          return Object.assign({}, row, {
            Case_image: localImageUrl(row.Case_image),
            Product_image: localImageUrl(row.Product_image),
            Data_unix: String(nowSec - agoSec)
          });
        });
      }
      // livedrop.bundle.js prefixes any Product_image containing
      // "csgo_icons" with this cdnUrl before setting <img src> (found
      // reading the bundle: `n.Product_image.includes("csgo_icons") ? "".
      // concat(e).concat(n.Product_image) : n.Product_image`, e === state.
      // cdnUrl). Since localImageUrl() above already rewrites those paths
      // to an absolute local "/keydrop/csgo_icons/..." URL that still
      // contains that substring, leaving cdnUrl as the dead
      // 'https://cdn.key-drop.com' would make every one of those icons
      // request the dead host regardless of the rewrite. Blanking it makes
      // the concat a no-op for every branch, live rows included (S-09's
      // generator reads this same field).
      if (val) val.cdnUrl = '';
      __livedropValue = val;
    }
  });

  // Captures window.__upgraderEndpoints (upgrader/S-08) off the Upgrader
  // page's own inline assignment, the same contract-driven-table pattern
  // __case.endpoints uses above — the upgrader is not a case page and
  // never assigns __case, so it needs its own table rather than piggy-
  // backing on __endpointsTable. Nothing to localise here (just URL
  // strings), so the setter only needs to capture, not transform.
  var __upgraderEndpointsTable = null;
  var __upgraderEndpointsValue = null;
  Object.defineProperty(window, '__upgraderEndpoints', {
    configurable: true,
    get: function () { return __upgraderEndpointsValue; },
    set: function (val) {
      __upgraderEndpointsTable = val || null;
      __upgraderEndpointsValue = val;
    }
  });

  // ── Live-drop ticker + stats socket stub (S-09) ─────────────────────────
  // Every page that reaches for a live feed does so by calling the global
  // `io(url, opts)` factory socket.io.js assigns to window — the ticker's
  // own __livedropSocket.init() does `window.__socket = window.__socket ||
  // io('https://key-drop.io:3001', ...)`, and Upgrader.html's stats
  // subscription calls the same `io(...)` directly, inline, outside any
  // page-declared object. Stubbing window.io itself (rather than
  // __livedropSocket, which is only half the picture) covers both call
  // sites — and every one of the 222 en/ references to key-drop.io:3001,
  // confirmed by grep — through one interception point, since neither
  // caller does anything but `.on(event, cb)` / `.off(event)` against
  // whatever `io()` returns (livedrop-ticker/research.md).
  //
  // A plain overwrite, not the Object.defineProperty trap used for
  // __case/__livedrop/__upgraderEndpoints above: every en/ page loads
  // web/KD/js/socket.io.js (the real library) *before* simulator.js
  // (measured: socket.io.js at head-script position 223, simulator.js at
  // 233, on every page type checked — case, hub, and Upgrader.html alike),
  // so window.io already holds the real factory's return value by the
  // time this file runs. A property trap set up now would only catch a
  // *future* assignment, which never comes; the real library has already
  // written the plain, writable global. Simulator.js runs unconditionally
  // before any inline page script calls io(...) — that only happens later,
  // async, via the ticker's React mount or jQuery's $(document).ready —
  // so a same-tick reassignment here is early enough regardless.
  window.io = simIo;

  // CS:GO rarity bands, keyed the same way livedrop.bundle.js's own `I`
  // color table is (Bg 1..7 -> hex, read straight out of the bundle) —
  // deliberately NOT RARITY_COLORS' gray..gold key order, since Bg is a
  // numeric code the real bundle switches on, not a color name.
  var TICKER_BG_BY_COLOR = { gray: 1, blue: 3, violet: 4, pink: 5, red: 6, gold: 7 };
  // Weight for the *fallback* draw only (no live __case.items to run
  // weightedDraw's real pfPercent odds against) — the seed __livedrop rows
  // are themselves a "best/biggest drops" sample, i.e. already skewed
  // toward the rare end, so picking among them uniformly would invert the
  // "common things are common" rule S-09's Success Criteria asks for.
  // Ordered common -> rare to mirror the bundle's own Bg scale.
  var TICKER_BG_RARITY_WEIGHT = { 1: 100, 2: 80, 3: 55, 4: 25, 5: 12, 6: 5, 7: 2 };

  function extractAvatarHash(avatarUrl) {
    var m = /\/avatars\/[0-9a-f]{2}\/([0-9a-f]+)/i.exec(avatarUrl || '');
    return m ? m[1] : Math.random().toString(16).slice(2, 34);
  }

  // Any row from the (already-localized, timestamp-refreshed) seed pool —
  // real per-page data, used as-is for identity/case-art since those are
  // purely decorative and carry no rarity signal of their own.
  function pickSeedTemplate() {
    var pool = (__livedropValue && __livedropValue.bestDrops) || [];
    if (!pool.length) return null;
    return pool[Math.floor(Math.random() * pool.length)];
  }

  // Rarity-weighted pick from that same pool, for when there's no live
  // __case to draw a real weighted item from (hub pages, Upgrader.html —
  // neither assigns __case).
  function pickWeightedSeedTemplate() {
    var pool = (__livedropValue && __livedropValue.bestDrops) || [];
    if (!pool.length) return null;
    var weighted = pool.map(function (row) {
      return { row: row, w: TICKER_BG_RARITY_WEIGHT[parseInt(row.Bg, 10)] || 40 };
    });
    return weightedDrawBy(weighted, 'w').row;
  }

  // Builds one row in the exact 12-element positional shape
  // assignOnlyPublicDrops (livedrop.bundle.js) destructures ADD_ITEMS.data
  // rows into — recovered by reading the bundle, since the seed data's
  // named-field shape (window.__livedrop.bestDrops) is a *different*,
  // hydration-only representation the live feed never uses:
  // [avatarHash, profileLink, userName, upgrader, percent, bg, type, lvl,
  //  dataUnix, caseImage, productImage, productName]
  // Case art and identity always come from the real, already-localized
  // seed pool (never a fabricated or dead-host URL); the item itself comes
  // from the current case's own real drop table when one exists, so the
  // rarity actually shown matches this exact case's real odds.
  function buildDropRow() {
    var template = pickSeedTemplate();
    if (!template) return null;

    var caseData = window.__case;
    var productImage = template.Product_image;
    var productName = template.Product_name;
    var bgCode = parseInt(template.Bg, 10) || 1;

    if (caseData && Array.isArray(caseData.items) && caseData.items.length) {
      var item = weightedDraw(caseData.items);
      productImage = item.icon || item.cover || item.photo || productImage;
      productName = itemDisplayTitle(item) || productName;
      bgCode = TICKER_BG_BY_COLOR[item.color] || bgCode;
    } else {
      var weightedTemplate = pickWeightedSeedTemplate();
      if (weightedTemplate) {
        productImage = weightedTemplate.Product_image;
        productName = weightedTemplate.Product_name;
        bgCode = parseInt(weightedTemplate.Bg, 10) || bgCode;
      }
    }

    return [
      extractAvatarHash(template.User_avatar),
      template.Profile_link || '',
      template.User_name || 'player',
      0,   // Upgrader
      '',  // Percent (only shown when truthy — this isn't an upgrader win)
      bgCode,
      'Skins', // Type — selects the bundle's full 7-band color table (`I`); never rendered as text
      1,   // Lvl — truthy so this row clears the bundle's "best drop" filter
      Math.floor(Date.now() / 1000),
      template.Case_image,
      productImage,
      productName
    ];
  }

  function emitDrop(cb) {
    var row = buildDropRow();
    if (row) cb([row]);
  }

  // Reads each stat's already-rendered (server-baked) figure as the
  // starting point, so the first live update is a small increment from
  // what's on screen rather than a jump to an arbitrary number.
  var STATS_SELECTORS = {
    ilosc_skrzynek_otwartych: '.s-open-case',
    ilosc_upgrade: '.s-upgrade',
    kontrakty: '.s-kontrakty',
    users: '.s-users',
    online_user: '.s-online'
  };
  var STATS_DEFAULTS = {
    ilosc_skrzynek_otwartych: 140826185,
    ilosc_upgrade: 58911818,
    kontrakty: 1245789,
    users: 6985238,
    online_user: 2121
  };
  var __statsState = null;
  function ensureStatsState() {
    if (__statsState) return __statsState;
    __statsState = {};
    Object.keys(STATS_SELECTORS).forEach(function (key) {
      var el = document.querySelector(STATS_SELECTORS[key]);
      var n = el && parseInt((el.textContent || '').replace(/\D/g, ''), 10);
      __statsState[key] = (n && !isNaN(n)) ? n : STATS_DEFAULTS[key];
    });
    return __statsState;
  }

  function emitStats(cb) {
    var s = ensureStatsState();
    s.ilosc_skrzynek_otwartych += Math.floor(Math.random() * 4);
    s.ilosc_upgrade += Math.floor(Math.random() * 2);
    if (Math.random() < 0.3) s.kontrakty += 1;
    s.users += Math.floor(Math.random() * 2);
    s.online_user += Math.floor(Math.random() * 7) - 3;
    if (s.online_user < 500) s.online_user = 500;
    cb([s.ilosc_skrzynek_otwartych, s.ilosc_upgrade, s.kontrakty, s.users, s.online_user]);
  }

  // Fake io(url, opts) — url/opts are ignored (the whole point is that no
  // connection is ever attempted). Returns a minimal socket exposing only
  // the two members either caller actually uses: `.on(event, cb)` and
  // `.off(event)`. Self-rescheduling via setTimeout (not setInterval), so
  // the gap between rows varies instead of ticking like a metronome —
  // plan.md "Emission cadence should look plausible, not frantic".
  function simIo() {
    var handlers = {};
    var timers = {};
    var fired = {};
    var EMITTERS = { drop: [emitDrop, 3000, 7000], stats: [emitStats, 4000, 9000] };
    // First tick of each event fires almost immediately rather than
    // waiting a full 3-7s, so a freshly-timestamped row lands (and
    // prepends ahead of the seed rows) as soon as the ticker is actually
    // running, instead of leaving the page's initial paint sitting for
    // several seconds before the first real update arrives.
    var FIRST_DELAY = [200, 800];

    function scheduleNext(event) {
      var cfg = EMITTERS[event];
      var range = fired[event] ? [cfg[1], cfg[2]] : FIRST_DELAY;
      fired[event] = true;
      timers[event] = setTimeout(function () {
        var cb = handlers[event];
        if (cb) cfg[0](cb);
        scheduleNext(event);
      }, range[0] + Math.random() * (range[1] - range[0]));
    }

    return {
      on: function (event, cb) {
        handlers[event] = cb;
        if (!timers[event] && EMITTERS[event]) scheduleNext(event);
      },
      off: function (event) {
        if (timers[event]) { clearTimeout(timers[event]); delete timers[event]; }
        delete handlers[event];
        // The ticker's own machine pauses (calling .off) and resumes
        // (calling .on again) as it enters/leaves the viewport or the tab
        // loses/regains visibility — the IntersectionObserver backing that
        // never fires synchronously on mount, so a pause immediately after
        // the very first .on() is routine, not exceptional. Clearing
        // `fired` on every .off() means a resumed subscription always gets
        // FIRST_DELAY again rather than inheriting the slower steady-state
        // cadence from a first attempt that got cancelled before it ever
        // ran — otherwise the fast first row this exists to guarantee can
        // silently not happen on exactly the loads that pause early.
        fired[event] = false;
      }
    };
  }

  // ── Endpoint resolution ─────────────────────────────────────────────────────
  // Resolves an intercepted request URL to one of balance | open | sell |
  // sellAll. Two tiers, in order:
  //
  //   1. Contract-driven: compare the request's pathname against the
  //      table each page declared in __case.endpoints (captured above).
  //      This is what makes routing correct for a page nobody has looked
  //      at — it never depends on a literal we happened to write down.
  //   2. Literal fallback: the old hardcoded patterns, broadened just
  //      enough to cover both known `open` shapes. Required so a page
  //      that declares a missing/partial table (or none) still behaves
  //      as it did before this change, per the plan's contract. Also
  //      what the static endpoint-coverage audit scans for, since it
  //      never executes this file.
  //
  // Ordering inside each tier matters: sellAll is tested before sell,
  // because both live under the same '/skins/Control/sell' prefix and a
  // sell_all call must not be swallowed by the single-item matcher.

  function toPathname(u) {
    if (!u || typeof u !== 'string') return null;
    try { return new URL(u, location.href).pathname; } catch (e) { return null; }
  }

  function resolveEndpoint(url) {
    if (!url) return null;
    var pathname = toPathname(url);
    var table = __endpointsTable;

    if (table) {
      if (table.sellAll) {
        var sellAllPath = toPathname(table.sellAll);
        if (sellAllPath && pathname === sellAllPath) return { type: 'sellAll' };
      }
      if (table.sell) {
        var sellPrefix = toPathname(table.sell.split('{id}')[0]);
        if (sellPrefix && pathname && pathname.indexOf(sellPrefix) === 0) {
          return { type: 'sell', id: pathname.slice(sellPrefix.length) };
        }
      }
      if (table.open) {
        var openPath = toPathname(table.open);
        if (openPath && pathname === openPath) return { type: 'open' };
      }
      if (table.balance) {
        var balPath = toPathname(table.balance);
        if (balPath && pathname === balPath && !/simulator/.test(url)) return { type: 'balance' };
      }
    }

    var upTable = __upgraderEndpointsTable;
    if (upTable) {
      if (upTable.userSkins) {
        var usPath = toPathname(upTable.userSkins);
        if (usPath && pathname === usPath) return { type: 'upgraderUserSkins' };
      }
      if (upTable.upgradeSkins) {
        // Declared without a query string; requests carry one
        // (page/text/min_price/...), so match on pathname alone and carry
        // the full url through for handleUpgradeCatalogue to parse.
        var usbPath = toPathname(upTable.upgradeSkins);
        if (usbPath && pathname === usbPath) return { type: 'upgraderCatalogue', url: url };
      }
      if (upTable.upgrade) {
        var upPath = toPathname(upTable.upgrade);
        if (upPath && pathname === upPath) return { type: 'upgraderUpgrade' };
      }
      if (upTable.userBalance) {
        var ubPath = toPathname(upTable.userBalance);
        if (ubPath && pathname === ubPath && !/simulator/.test(url)) return { type: 'balance' };
      }
    }

    // Literal fallback. `balance` appears both absolute and relative
    // ('/balance') across pages, so a plain substring test covers both
    // forms regardless of what the declared table's pathname parses to.
    if (/\/balance/.test(url) && !/simulator/.test(url)) return { type: 'balance' };
    // Matches exactly '.../game/cases/open' and '.../skins/open' — the two
    // known declared shapes — and deliberately not a bare '/\/skins\//',
    // which would also swallow '/skins/Control/sell/{id}' and
    // '/skins/Control/sell_all' into the open handler.
    if (/\/(game\/cases|skins)\/open/.test(url)) return { type: 'open' };
    // Daily free case (__loser, daily-free-case S-10 Phase 2): __loser
    // declares a single top-level `endpoint` string ('Free_money/odbierz'),
    // not the nested `endpoints` object __case uses above, so it can't run
    // through the contract-driven tier — matched here by literal pattern
    // instead, the same tier S-01 established before skins-cases-open
    // (S-02) added the contract-driven table. The real page builds the
    // request URL as `window.SITE_URL + __loser.endpoint` (read out of
    // web/KD/jsm/loser.*.bundle.js), landing on
    // "https://key-drop.com/en/Free_money/odbierz" — matched here on the
    // path fragment alone so locale/host variation can't slip past it.
    if (/\/Free_money\/odbierz/.test(url)) return { type: 'loserOpen' };
    if (/\/skins\/Control\/sell_all/.test(url)) return { type: 'sellAll' };
    if (/\/skins\/Control\/sell\//.test(url)) {
      return { type: 'sell', id: url.replace(/.*\/sell\//, '') };
    }
    if (/\/skins\/Upgrader\/my_items/.test(url)) return { type: 'upgraderUserSkins' };
    if (/\/skins\/Upgrader\/skins_base/.test(url)) return { type: 'upgraderCatalogue', url: url };
    if (/\/skins\/Upgrader\/upgrade/.test(url)) return { type: 'upgraderUpgrade' };
    // web/KD/js/app.js's new_message() — called unconditionally on every
    // en/ page's DOMContentLoaded (`if(LOGIN==1) new_message()`, and LOGIN
    // is forced to 1), via a plain jQuery $.get with no declared endpoint
    // table anywhere to route by contract. Not upgrader-specific — it was
    // simply never caught before because no prior change's fidelity check
    // happened to abort-and-record every key-drop.com host the way this
    // one does (verification-harness's own check only counts requests
    // that fail outright, and this one doesn't). Left unstubbed, it's a
    // real escape of the offline guarantee (CLAUDE.md rule 2) on all 111
    // en/ pages, not just this one.
    if (/\/Help\/new_message/.test(url)) return { type: 'newMessage' };
    // A bundled, private copy of socket.io-client inside
    // skinChanger.<hash>.bundle.js (found 2026-08-07, skin-changer S-12):
    // that bundle embeds its own engine.io/socket.io-client instead of using
    // the page's shared `window.io` global — the only thing the S-09 stub
    // above can intercept — and opens a connection to
    // `__skinChanger.API_BASE_URL` unconditionally at bundle-eval time,
    // calling XHR.open directly on its own polling transport. Matched here
    // the same host-agnostic way as the other literal patterns below.
    // Answering with a failing status (rather than emulating the engine.io
    // wire protocol byte-for-byte) is enough: the client's own Manager
    // already backs off on a failed handshake (reconnectionDelay 1000ms ..
    // reconnectionDelayMax 5000ms, read straight out of the bundle), so this
    // alone keeps retries slow and entirely local — no page ever subscribes
    // to this socket's events, so there is nothing to actually emulate.
    if (pathname === '/socket.io/') return { type: 'deadSocket' };
    // Gold area promo-code form (gold-area S-11): __promoCode.endpoints is a
    // separate global from __case.endpoints/__upgraderEndpoints, and the same
    // block (same two absolute URLs) appears verbatim on Gold.html,
    // Daily_free.html, and skin-changer.html (research.md "The promo-code
    // block is shared across three pages") — matched by literal pattern
    // rather than a captured contract table, since there's nothing
    // page-specific to key off.
    if (/\/Api\/activation_code/.test(url)) return { type: 'promoSubmit' };
    if (/\/Api\/promocode_history/.test(url)) return { type: 'promoHistory' };
    // Skin changer (skin-changer S-12): skinChanger.<hash>.bundle.js resolves
    // every call except /token against window.__skinChanger.API_BASE_URL
    // ('https://key-drop.io:3000', never overridden by the page config) via
    // its own N/S/T URL builders (skin-changer/research.md) — matched here
    // by pathname alone, the same host-agnostic approach /Free_money/odbierz
    // above uses, since the request's host is always the dead one.
    if (pathname === '/token') return { type: 'scToken' };
    if (pathname === '/UserInventoryItem') return { type: 'scUserInventory' };
    if (pathname === '/InventoryItem') return { type: 'scCatalogue', url: url };
    if (pathname === '/SkinsChanger/createOrder') return { type: 'scCreateOrder' };
    if (pathname === '/SkinsChanger/latestOrderStatus') return { type: 'scLatestOrder' };
    if (pathname && pathname.indexOf('/SkinsChanger/orderStatus/') === 0) {
      return { type: 'scOrderStatus', id: pathname.slice('/SkinsChanger/orderStatus/'.length) };
    }
    return null;
  }

  // Shared handlers — invoked by both the fetch and XHR interceptors so the
  // response shape (weighted draw, balance write, JSON payload) stays a
  // single source of truth. Each returns a plain object: { status, body }.

  // Builds the durable inventory snapshot for one awarded instance (S-07).
  // Self-contained rather than a reference into __case, which is
  // page-scoped and unavailable to the inventory page — see
  // inventory/plan.md "Critical Implementation Details". `caseData.type`
  // is `'skin'` on skins pages and `'game'` on game-key pages (measured
  // across ak-47.html / brass.html __case), which is the same signal the
  // real bundle uses to decide whether a case is sellable at all — game
  // keys have no sell UI or upgrader use, so they're recorded but flagged
  // non-sellable rather than omitted (opening-history-stats needs the
  // complete record).
  function buildInventoryRecord(awarded, caseData) {
    return {
      loser_id: awarded.loser_id,
      id: awarded.id,
      title: itemDisplayTitle(awarded),
      image: awarded.icon || awarded.cover || awarded.photo || '',
      color: awarded.color || null,
      price: parseFloat(awarded.price) || 0,
      caseTitle: caseData.title || '',
      wonAt: Date.now(),
      sellable: caseData.type === 'skin'
    };
  }

  function handleBalance() {
    var bal = getBalance();
    // `currency` is dead weight for case pages (they never read it) but
    // load-bearing for the upgrader: its assignInitialUserData action does
    // `initialData.currency = n.currency` verbatim off this same response,
    // and a later Intl.NumberFormat(currency) call throws RangeError
    // ("Invalid currency code") on the undefined that produced, which
    // React's production build unmounts the whole tree for with no visible
    // error — the archive is PLN-only throughout, so this is never a guess.
    // `coin` carries gold (daily-free-case, S-10 Phase 1) — the field
    // already existed as a vestigial `0` in the real payload shape; it now
    // reflects the actual gold balance rather than a hardcoded literal.
    // `gold` is additive: the case-opening bundle's own client code reads
    // `balance[case.priceFrom]` — i.e. `balance['gold']` — for the 15
    // gold-priced cases, and only ever saw `coin`, so the affordability
    // check always failed regardless of actual balance (gold-to-pln-rate,
    // Phase 1). `coin` stays for whatever already depends on it.
    return { status: 200, body: { pkt: bal, price: bal, PLN: bal, currency: 'PLN', coin: getGold(), gold: getGold() } };
  }

  function handleOpen(rawBody) {
    var body = {};
    try { body = JSON.parse(rawBody || '{}'); } catch (e) {}
    var count = parseInt(body.count, 10) || 1;
    var caseData = window.__case || {};
    var items = caseData.items || [];
    var price = parseFloat(caseData.price) || 0;
    // 15 real case pages declare priceFrom: 'gold' in their own __case data
    // (ruby, wild, etc. — see gold-to-pln-rate/plan.md Phase 2); everything
    // else is priced in points/PLN as before. This single flag drives the
    // affordability check, the per-roll deduction, and the history tag
    // below, so gold-priced opens spend gold and points-priced opens spend
    // points, never the other currency.
    var currency = caseData.priceFrom === 'gold' ? 'gold' : 'points';

    // FR-005 affordability gate: refuse the whole opening atomically,
    // before any draw or balance write, if the total cost exceeds the
    // balance. Checked once against price × count (not per-iteration), so
    // a multi-roll skins case can't award some items and refuse the rest.
    //
    // A real click can't reach this refusal: the compiled case bundle runs
    // its own XState checkBalance step (services.checkBalance, driven by
    // the /balance endpoint above) before ANIMATION_START is ever
    // reachable, and swaps the button into a disabled "Add funds to open"
    // link once balance < price × rollsLength — confirmed by loading
    // brass.html with a seeded low balance. This gate exists as a
    // backstop for a caller that hits the endpoint directly.
    //
    // `status: true` (not `false`) is deliberate: the bundle's winItems
    // service does `e.status ? e : Promise.reject(e)`, and a rejected
    // promise fires the generic "Something went wrong" showError toast —
    // which would make a legitimate refusal indistinguishable from a real
    // failure (the exact D2 symptom). `data: []` means nothing is awarded.
    // Rounded to 2dp before comparing, mirroring setBalance's own
    // rounding rule — a raw float multiply (e.g. 0.1 * 3 ===
    // 0.30000000000000004) can otherwise refuse a purchase whose true
    // cost exactly equals the balance.
    var totalCost = Math.round(price * count * 100) / 100;
    if (totalCost > (currency === 'gold' ? getGold() : getBalance())) {
      return { status: 200, body: { status: true, data: [], refused: true } };
    }

    var wonItems = [];
    // One id for the whole call, not per roll — every award a single
    // count>1 open produces (skins pages allow maxRollsLength:5) shares
    // this actionId in the history log, per opening-history-stats/plan.md.
    var actionId = nextActionId();
    for (var k = 0; k < count; k++) {
      var won = weightedDraw(items);
      var lid = nextLoserId();
      var awarded = Object.assign({}, won, { loser_id: lid, id_loser: lid });
      // Skins catalogue items carry no top-level `price` — the real
      // per-drop price lives per wear-condition variant in `pf[]` (each
      // variant's `odds` sum to the item's own `pfPercent`). Game-key
      // items have no `pf` array and already carry a top-level `price`,
      // so they fall through this untouched. Without this, every drawn
      // skins item prices at `undefined` and sell/sell-all credit $0.
      if (Array.isArray(won.pf) && won.pf.length) {
        var variant = weightedDrawBy(won.pf, 'odds');
        awarded.price = variant.price;
        if (variant.rarity) awarded.rarity = variant.rarity;
      }
      wonItems.push(awarded);
      appendInventoryRecord(buildInventoryRecord(awarded, caseData));
      // 15 case pages price their opens in gold, not points/PLN (see
      // `currency` above, gold-to-pln-rate Phase 2) — the history tag and
      // the deduction below both follow that same flag, so a gold-priced
      // open is recorded and paid for as gold, never points.
      appendHistoryRecord(buildHistoryRecord(awarded, caseData, actionId, currency));
      if (currency === 'gold') {
        setGold(getGold() - price);
      } else {
        setBalance(getBalance() - price);
      }
    }
    return { status: 200, body: { status: true, data: wonItems } };
  }

  // Resolves by loser_id against the durable inventory itself — never
  // against __case.items (page-scoped, wrong lifetime) or an in-memory
  // list (lost on reload) — so the record IS the source of truth for what
  // can still be sold. A sell that doesn't remove the instance is an
  // unlimited money exploit (inventory/plan.md "Critical Implementation
  // Details"): the same loser_id could be sold repeatedly for infinite
  // credit. Refuses rather than silently no-opping on an unknown,
  // already-sold, or non-sellable (game-key) instance.
  function handleSell(itemId) {
    var inv = getInventory();
    var idx = -1;
    for (var i = 0; i < inv.length; i++) {
      if (String(inv[i].loser_id) === String(itemId)) {
        idx = i;
        break;
      }
    }
    if (idx === -1 || !inv[idx].sellable) {
      return { status: 200, body: { status: true, refused: true } };
    }
    var price = parseFloat(inv[idx].price || 0);
    setBalance(getBalance() + price);
    markDisposition(inv[idx].loser_id, { type: 'sold', at: Date.now(), credited: price });
    inv.splice(idx, 1);
    setInventory(inv);
    return { status: 200, body: { status: true } };
  }

  function handleSellAll() {
    var inv = getInventory();
    var total = 0;
    var remaining = [];
    for (var i = 0; i < inv.length; i++) {
      if (inv[i].sellable) {
        var price = parseFloat(inv[i].price || 0);
        total += price;
        markDisposition(inv[i].loser_id, { type: 'sold', at: Date.now(), credited: price });
      } else {
        remaining.push(inv[i]);
      }
    }
    setBalance(getBalance() + total);
    setInventory(remaining);
    return { status: 200, body: { status: true } };
  }

  // ── Daily free case (__loser) opening (daily-free-case S-10 Phase 2) ────
  //
  // ARCHIVE CORRECTION (measured 2026-08-07): plan.md's Current State
  // Analysis describes __loser.items as "22 items awarding 5 to 500 GOLD".
  // The actual archive data (en/Daily_free.html) carries 36 items: 16 true
  // GOLD-denominated awards (5 to 5000 — not capped at 500), 13 PLN cash
  // amounts (0.08 to 79), and 7 blank-title CS:GO skin placeholders. Only
  // the 16 GOLD-typed entries (subtitle === 'GOLD') are denominated in the
  // currency this endpoint is documented to award and Phase 1 built a
  // wallet for; the 13 PLN and 7 skin entries have no defined conversion
  // into gold and no second currency/inventory flow exists to receive them
  // (plan.md "What We're NOT Doing": no new spendable currency, no
  // inventing scope). The draw pool below is therefore filtered to
  // GOLD-typed items only — a deliberate deviation from the plan's literal
  // "draws one item from __loser.items" (the full array), reported here
  // rather than silently narrowing scope.
  //
  // INVENTED, NOT KEYDROP'S REAL DISTRIBUTION (plan.md "Critical
  // Implementation Details"): __loser.items carries no pfPercent — the
  // real per-item odds were server-side and were never captured. This
  // weighting is a local approximation only, shaped by hand so small
  // awards are common and large ones rare; it is not fit to any observed
  // keydrop data and must never be mistaken for it.
  var LOSER_GOLD_WEIGHT_BY_VALUE = {
    5: 2200, 10: 1800, 15: 1500, 20: 1300, 25: 1100,
    50: 700, 100: 400, 150: 250, 200: 160, 250: 100,
    300: 60, 500: 30, 800: 12, 1000: 6, 2000: 2, 5000: 1
  };

  function loserGoldItems() {
    var items = (window.__loser && window.__loser.items) || [];
    return items.filter(function (it) { return it.subtitle === 'GOLD'; });
  }

  // Response shape reverse-engineered from web/KD/jsm/loser.*.bundle.js
  // itself (plan.md #1 "returns a response in the shape the loser bundle
  // expects for a single-row result") — this is NOT the same shape
  // handleOpen returns for paid cases. The bundle's assignWinners action
  // reads `winners: (e,t) => t.data.Data` (capital D) straight off the
  // resolved fetch/XHR body, and its canvas appendWinners matches each
  // winner back to a reel item via `winner.ID === item.id` (capital ID).
  // The page's own __loserImplementation.renderSingleWinModal (case.type
  // === 'free' branch) further expects `.Type === 'gold'` and reads
  // `.Name` as the display amount — confirmed by reading that branch
  // directly rather than assumed from the paid-case contract, since
  // Daily_free.html is the only page in the archive that loads
  // loser.bundle.js at all (contrary to plan.md's "the animation path is
  // already proven by S-01 and S-02" — no paid case page references this
  // bundle; see Phase 2 report for this correction too).
  function handleLoserOpen(rawBody) {
    try { JSON.parse(rawBody || '{}'); } catch (e) {}
    // Cooldown gate (daily-case-flow-fixes P1): refuse atomically, before
    // any weighted draw or gold credit, if under 24h has passed since the
    // last successful open — the same "refuse before any state changes"
    // shape handleOpen's own affordability gate above already uses.
    //
    // `status: true` (not `false`) is deliberate, for the exact reason
    // handleOpen's affordability-gate comment documents: the loser bundle's
    // requestWinners does `e.status ? e : Promise.reject(e)`, and a
    // rejected promise fires the generic "Something went wrong" showError
    // toast — indistinguishable from a real failure. `Data: []` means
    // nothing is awarded; assignWinners reads `t.data.Data` straight
    // through, so an empty array leaves loserService.context.winners empty
    // and the win-modal's own $.each(...winners...) loop simply never
    // runs, rather than crashing on a missing single winner.
    if (msUntilDailyEligible() > 0) {
      return { status: 200, body: { status: true, info: '', Data: [], refused: true } };
    }
    var goldItems = loserGoldItems();
    if (!goldItems.length) {
      // Never actually reached — __loser.items is baked into the page —
      // but refuse gracefully rather than throw if it somehow were empty.
      // `recaptcha` is deliberately absent so this can never reach the
      // onError recaptcha branch neutralizeCaptchaGate() also guards.
      return { status: 200, body: { status: false, info: 'Something went wrong' } };
    }
    var weighted = goldItems.map(function (it) {
      return { item: it, w: LOSER_GOLD_WEIGHT_BY_VALUE[parseFloat(it.title)] || 1 };
    });
    var won = weightedDrawBy(weighted, 'w').item;
    var award = parseFloat(won.title) || 0;
    var lid = nextLoserId();
    // `icon` aliases itemImg so buildHistoryRecord's existing image
    // resolution (icon || cover || photo) finds this item's picture —
    // __loser items carry `itemImg`, a field name buildHistoryRecord was
    // never written to look for.
    var awarded = Object.assign({}, won, {
      loser_id: lid,
      id_loser: lid,
      price: award,
      icon: won.itemImg
    });
    // Credited via the Phase 1 helper — never a direct localStorage write
    // — and recorded with currency 'gold' so opening-history-stats keeps
    // it out of the points totals (buildHistoryRecord's `currency` param).
    setGold(getGold() + award);
    appendHistoryRecord(buildHistoryRecord(awarded, { title: 'Daily free case', price: 0 }, nextActionId(), 'gold'));
    // Marks this open as the new cooldown anchor and immediately refreshes
    // the button/countdown UI so the switch away from a clickable "Open"
    // happens the instant the award lands, not on the next timer tick —
    // updateLoserButtonUI is declared later in this file but hoisted, so
    // this call is safe regardless of source order.
    setDailyLastOpen(Date.now());
    updateLoserButtonUI();
    // BUG FOUND IN MANUAL VERIFICATION (2026-08-07): all 16 GOLD-typed items
    // share the exact same itemImg ("/web/assets/daily-case/3a.jpg" — every
    // one of them, confirmed against the raw __loser.items array). The
    // __case-pattern __itemsByImageUrl map is keyed by URL and assumes
    // "same URL implies same title" (true for skin wear-condition variants,
    // false here) — the __loser setter above registers each GOLD item under
    // that one shared key as it iterates, so by page load the map holds
    // only the LAST one (5000), regardless of what's actually won. The real
    // bundle's renderSingleWinModal hardcodes the win-modal <img> src to
    // this same shared path for every Type:'gold' winner (verified by
    // reading Daily_free.html directly) and never sets alt text, so the
    // image 404s and placeholderForSrc's only source of truth is this map —
    // observed live: a 25-gold win rendered a card reading "5000 GOLD".
    // Re-registering the shared URL against the just-awarded item here,
    // immediately before the response reaches the page, means the map holds
    // the correct item by the time that <img> actually errors (which
    // happens later, asynchronously, after the bundle renders the modal) —
    // fixing the win card without touching the reel strip's own items
    // (GOLD/PLN entries render as plain text there, not <img>, so they were
    // never affected).
    registerForPlaceholder(awarded.icon, awarded);
    // daily-case-flow-fixes P2: the win-modal itself (renderSingleWinModal,
    // Daily_free.html) hardcodes its <img> src to the literal string
    // '/web/assets/daily-case/3a.jpg' for every Type:'gold' winner — it
    // never reads Image/itemImg at all. That path 404s, and by this point
    // awarded.icon is 'freegold.png' (rewritten by the __loser setter
    // above for the canvas reel strip, a different consumer), so the
    // registration above never matches what the modal actually requests.
    // Register the same awarded item under the modal's literal key too,
    // so patchImgElement's onerror fallback resolves to real gold-coin art
    // instead of the title-less neutral placeholder.
    registerForPlaceholder('/web/assets/daily-case/3a.jpg', awarded);
    var winner = {
      ID: won.id,
      ID_base: won.id,
      Type: 'gold',
      Name: won.title,
      Description: won.subtitle || 'GOLD',
      Image: awarded.icon,
      Price: award,
      EventCoin: null
    };
    return { status: 200, body: { status: true, info: '', Data: [winner] } };
  }

  // No unread messages, ever — there's no messaging feature in this
  // simulator. `data==1` is the only truthy check new_message()'s
  // callback makes, so any other value (including this bare 0) keeps
  // `#new_message` hidden, matching a real fresh session.
  function handleNewMessage() {
    return { status: 200, body: 0 };
  }

  // A failing status is the whole fix — see the `deadSocket` resolveEndpoint
  // comment above. Body content is irrelevant; nothing ever parses it.
  function handleDeadSocket() {
    return { status: 400, body: {} };
  }

  // ── Gold area promo-code form (gold-area S-11) ──────────────────────────
  // Both endpoints were account-bound server APIs; the archive holds no code
  // list, so any local behaviour here is invented (research.md "Open
  // Questions"). A blanket rejection is chosen over a fixed code list —
  // plan.md "Do not let a promo code mint points": no invented code should
  // silently grant currency and create a second, undocumented
  // balance-granting path alongside the admin panel.
  //
  // Shape reverse-engineered from promoCode.<hash>.chunk.js's own submit
  // service: `O(endpoints.submit, {...}).then(e => e.status ? e :
  // Promise.reject(e))` — a falsy `status` on an HTTP-200 body is what
  // routes the page's xstate machine to its 'failure' state, whose
  // notifyError action reads `.info` as the toast message. This is the
  // exact shape the chunk's own fallback constant T uses when
  // __promoCode.endpoints.submit is unset, so it's known to be what the
  // bundle's rejection path expects rather than guessed.
  function handlePromoSubmit() {
    return { status: 200, body: { status: false, info: 'Invalid promo code' } };
  }

  // The history service does `O(endpoints.history).then(e => e && e.length
  // ? e : Promise.reject(e))` — a bare array, not an object. An empty array
  // still rejects that check (0 is falsy), but the machine's 'init' state
  // routes onDone AND onError to the same 'typing' target, so the rejection
  // is invisible: no error toast, no history table (the page only renders
  // one when `history.length` is truthy), matching a fresh account that has
  // never redeemed a code.
  function handlePromoHistory() {
    return { status: 200, body: [] };
  }

  // ── Upgrader (S-08) ─────────────────────────────────────────────────────
  // Four endpoints declared by en/skins/Upgrader.html's own
  // __upgraderEndpoints table (upgrader/research.md): userSkins and
  // userBalance feed the page from existing state (the S-07 inventory and
  // the wallet); upgradeSkins serves a catalogue of targets the archive
  // never captured a response for (built offline by
  // scripts/build-upgrade-catalogue.js into web/KD/static/upgrade-
  // catalogue.js, loaded as a plain <script> so it's available
  // synchronously); upgrade is the mechanic itself.

  // Registers each served upgrader item into the same __itemsByImageUrl map
  // the __case setter builds, keyed by the item's *localised* image URL —
  // without this, a missing-art <img> on the Upgrader page would fall back
  // to a neutral, title-only placeholder (placeholderForSrc's no-match
  // path) instead of the rarity-coloured card graceful-missing-art (S-05)
  // gives every other page. Never rebuilt from scratch here (unlike the
  // __case setter): the map is shared with whatever a case page may have
  // already populated it with, and upgrader entries only add to it.
  function registerForPlaceholder(localUrl, itemLike) {
    if (!localUrl) return;
    if (!__itemsByImageUrl) __itemsByImageUrl = {};
    __itemsByImageUrl[localUrl] = itemLike;
  }

  function getUpgradeCatalogue() {
    return (window.__upgradeCatalogue && window.__upgradeCatalogue.length) ? window.__upgradeCatalogue : [];
  }

  // CS:GO rarity-grade codes the upgrade-skin-browser's own filter sends
  // (upgrader.bundle.js's Te options list: '' All, '1'..'7' Consumer grade
  // through Exceedingly Rare). Mapped to the archive's own six `color`
  // values (simulator.js RARITY_COLORS) rather than the bundle's own hex
  // list, since `color` is what every catalogue entry actually carries.
  // '2' (Industrial grade) has no matching color band in the archive's
  // item data — filtering on it correctly yields zero results rather than
  // guessing a color.
  var UPGRADER_RARITY_VALUE_TO_COLOR = {
    '1': 'gray', '3': 'blue', '4': 'violet', '5': 'pink', '6': 'red', '7': 'gold'
  };

  function upgraderParams() {
    var d = window.__upgraderInitialData || {};
    return {
      kdp: typeof d.kdp === 'number' ? d.kdp : 0,
      maxChance: typeof d.maxChance === 'number' ? d.maxChance : 1,
      minMultiplier: typeof d.minMultiplier === 'number' ? d.minMultiplier : 1,
      minChance: typeof d.minChance === 'number' ? d.minChance : 0,
      maxSelectionCount: typeof d.maxSelectionCount === 'number' ? d.maxSelectionCount : Infinity
    };
  }

  // The sole source of the rolled probability (plan.md "Critical
  // Implementation Details") — handleUpgrade below calls this same
  // function to decide the outcome, so the number shown before committing
  // can never drift from the number played. Reads kdp/maxChance from the
  // page's own __upgraderInitialData rather than a constant, since the
  // page's values are documented to win over the bundle's internal
  // defaults (kdp: null, maxChance: .75).
  function computeUpgradeChance(stake, targetValue) {
    if (!targetValue) return 0;
    var p = upgraderParams();
    return Math.min((stake * (1 - p.kdp)) / targetValue, p.maxChance);
  }

  // Exposed for the same reason __simWallet/__simArt are: a second,
  // independent copy of this formula (e.g. in a test) would drift
  // invisibly from the one actually used to settle an upgrade.
  window.__simUpgrade = {
    computeUpgradeChance: computeUpgradeChance
  };

  // `id: String(...)` (post-open-upgrader-prompt): the real upgrader
  // bundle's selectSkinFromQueryString entry action matches its `?item=`
  // query value — always a string, per URLSearchParams.get() — against
  // this array's `id` with a strict `===`. Every other loser_id comparison
  // in this file already coerces both sides to String(...) first
  // (handleSell, handleUpgrade, handleScCreateOrder above); this was the
  // one spot still emitting a bare Number, which silently defeated that
  // match regardless of how correct the navigating URL was.
  function handleUpgraderUserSkins() {
    var elements = getInventory().filter(function (r) { return r.sellable; }).map(function (r) {
      var localUrl = localImageUrl(r.image);
      var entry = {
        id: String(r.loser_id),
        title: r.title,
        subtitle: '',
        itemImg: localUrl,
        price: r.price,
        color: r.color
      };
      registerForPlaceholder(localUrl, { fullTitle: r.title, color: r.color });
      return entry;
    });
    return { status: 200, body: { status: true, data: { currency: 'PLN', elements: elements } } };
  }

  function handleUpgraderCatalogue(url) {
    var params;
    try { params = new URL(url, location.href).searchParams; } catch (e) { params = new URLSearchParams(); }
    var text = (params.get('text') || '').toLowerCase();
    var minPrice = parseFloat(params.get('min_price'));
    var maxPrice = parseFloat(params.get('max_price'));
    var rarityValue = params.get('rarity') || '';
    var order = params.get('order') === 'ASC' ? 'ASC' : 'DESC';
    var page = parseInt(params.get('page'), 10) || 0;

    var filtered = getUpgradeCatalogue().filter(function (it) {
      if (text) {
        var hay = ((it.title || '') + ' ' + (it.subtitle || '')).toLowerCase();
        if (hay.indexOf(text) === -1) return false;
      }
      if (!isNaN(minPrice) && it.price < minPrice) return false;
      if (!isNaN(maxPrice) && it.price > maxPrice) return false;
      if (rarityValue) {
        var wantedColor = UPGRADER_RARITY_VALUE_TO_COLOR[rarityValue];
        if (it.color !== wantedColor) return false;
      }
      return true;
    });
    filtered.sort(function (a, b) { return order === 'ASC' ? a.price - b.price : b.price - a.price; });

    var PAGE_SIZE = 15; // matches maxSelectionCount/skinsPerPage convention; the bundle sends no page-size param
    var pageItems = filtered.slice(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE);
    var elements = pageItems.map(function (it) {
      var localUrl = localImageUrl(it.itemImg);
      registerForPlaceholder(localUrl, it);
      return Object.assign({}, it, { itemImg: localUrl });
    });

    return {
      status: 200,
      body: { status: true, data: { elements: elements, count_elements: filtered.length, currency: 'PLN' } }
    };
  }

  // Settles one upgrade attempt: validate, compute, roll, and consume the
  // stake atomically. Every branch below either returns before touching
  // wallet/inventory state (a refusal) or performs the full
  // consume-then-roll-then-award sequence with no early return in between
  // (plan.md "Order of operations on resolve is a correctness question") —
  // a crash mid-sequence isn't possible in this single-threaded, fully
  // synchronous handler, so atomicity falls out of that shape rather than
  // needing an explicit transaction.
  function handleUpgrade(rawBody) {
    var body = {};
    try { body = JSON.parse(rawBody || '{}'); } catch (e) {}
    var stakedIds = Array.isArray(body.userSkins) ? body.userSkins : [];
    var targetIds = Array.isArray(body.upgradeSkins) ? body.upgradeSkins : [];
    var balanceStaked = parseFloat(body.userBalance) || 0;
    var p = upgraderParams();

    function refuse(reason) {
      return { status: 200, body: { status: false, data: { status: false, refused: true, reason: reason } } };
    }

    if (stakedIds.length > p.maxSelectionCount) return refuse('maxSelectionCount');
    if (!targetIds.length) return refuse('noTarget');

    var inv = getInventory();
    var stakedRecords = [];
    for (var i = 0; i < stakedIds.length; i++) {
      var rec = null;
      for (var j = 0; j < inv.length; j++) {
        if (String(inv[j].loser_id) === String(stakedIds[i]) && inv[j].sellable) { rec = inv[j]; break; }
      }
      if (!rec) return refuse('unknownSkin');
      stakedRecords.push(rec);
    }

    var catalogue = getUpgradeCatalogue();
    var target = null;
    for (var k = 0; k < catalogue.length; k++) {
      if (String(catalogue[k].id) === String(targetIds[0])) { target = catalogue[k]; break; }
    }
    if (!target) return refuse('unknownTarget');

    if (balanceStaked < 0 || balanceStaked > getBalance()) return refuse('insufficientBalance');

    var skinsValue = stakedRecords.reduce(function (s, r) { return s + (parseFloat(r.price) || 0); }, 0);

    // Verbatim bundle behaviour (upgrader.bundle.js's Ze guard,
    // research.md): the multiplier floor is checked against the *skins*
    // portion of the stake only, not balance — matching the real client so
    // this refusal fires in exactly the cases the shipped UI would also
    // refuse to enable the button for.
    if (target.price < skinsValue * p.minMultiplier) return refuse('minMultiplier');

    var stake = skinsValue + balanceStaked;
    var chance = computeUpgradeChance(stake, target.price);
    if (chance < p.minChance) return refuse('minChance');

    // Consume the stake before rolling — win or lose, it's gone.
    var stakedLoserIds = stakedRecords.map(function (r) { return String(r.loser_id); });
    inv = inv.filter(function (r) { return stakedLoserIds.indexOf(String(r.loser_id)) === -1; });
    setInventory(inv);
    if (balanceStaked > 0) setBalance(getBalance() - balanceStaked);

    // Every staked item's history entry is marked 'staked' here, before the
    // roll — the stake is consumed regardless of whether the upgrade is
    // ultimately won or lost, so the mark can't depend on the outcome below
    // (account-history-view/plan.md Phase 1 #3).
    stakedRecords.forEach(function (r) {
      markDisposition(r.loser_id, { type: 'staked', at: Date.now() });
    });

    var won = Math.random() < chance;
    var winnerId = null;
    if (won) {
      winnerId = nextLoserId();
      var targetImage = localImageUrl(target.itemImg);
      appendInventoryRecord({
        loser_id: winnerId,
        id: winnerId,
        title: itemDisplayTitle(target),
        image: targetImage,
        color: target.color || null,
        price: parseFloat(target.price) || 0,
        caseTitle: 'Upgrader',
        wonAt: Date.now(),
        sellable: true
      });
      // Upgrade wins never wrote a history entry before this change — this
      // closes that gap so a won target shows up in the permanent record
      // the same as any case-won item. `awardedTarget` mirrors `target`'s
      // own title/subtitle shape (buildHistoryRecord's itemDisplayTitle
      // read falls back to fullTitle || title+subtitle, the same shape the
      // inventory record just above was built from). caseData.price
      // carries the total stake risked (skins + balance) — the closest
      // analogue to a case's own cost, since an upgrade has no case price
      // of its own.
      var awardedTarget = Object.assign({}, target, {
        loser_id: winnerId,
        id: winnerId,
        icon: targetImage
      });
      appendHistoryRecord(buildHistoryRecord(awardedTarget, { title: 'Upgrader', price: stake }, nextActionId(), 'points'));
    }

    // Root-level upgrade/winner_id/user duplicate the nested data.* fields
    // below (upgrader-sound Phase 3 finding, 2026-08-07): the real
    // upgrader.bundle.js reads e.result.upgrade / e.result.winner_id /
    // e.result.user straight off the fetch response body, never through a
    // `.data` wrapper — confirmed by driving the actual Upgrade button in a
    // browser, the first test in this codebase to do so. With only the
    // nested shape (upgrader/plan.md's originally-verified request/response
    // contract), the bundle's own result.upgrade read is always undefined,
    // so the UI silently displays "LOST" and plays the lost sound on every
    // outcome, win or lose — invisible to upgrader.spec.js because none of
    // its tests render the bundle, only the raw endpoint. Keeping the
    // nested data.* copy too (untouched, same shape as before) so
    // upgrader.spec.js's existing result.data.* assertions keep passing
    // unchanged.
    return {
      status: 200,
      body: {
        status: true,
        upgrade: won,
        winner_id: won ? [winnerId] : [],
        user: { balance: getBalance() },
        data: {
          status: true,
          upgrade: won,
          winner_id: won ? [winnerId] : [],
          user: { balance: getBalance() }
        }
      }
    };
  }

  // ── Skin changer (S-12) ──────────────────────────────────────────────────
  //
  // ARCHIVE CORRECTION (found 2026-08-07, verified in-browser): both
  // research.md and plan.md's Current State Analysis claim
  // `en/skin-changer.html` "does not load its own bundle". It does —
  // `<script src="skinChanger.<hash>.bundle.js?v10">` has been present since
  // commit 8ef26042 (2026-06-30), predating that research. Confirmed live:
  // the bundle mounts into #skinChanger-root and renders real content; what
  // was actually stuck is only the auth gate — `getUserToken()` against the
  // unstubbed `/token` resolved to the local server's empty 404 body, so
  // `hasToken` was false and the machine parked in `manageToken.loggedOut`,
  // rendering "Please Login to Use Skin Changer". So there was never a
  // page-wiring step to do here, only the endpoint interception below.
  //
  // Response shapes are read directly out of the bundle's own guards/actions
  // (research.md flagged the exact field names as an open question):
  //   - list endpoints: {success, data:{elements, countElements}} — the
  //     `hasResults`/`assignItems` guards read `e.data.data.elements`, and
  //     `e.data` is the resolved fetch body, i.e. `body.data.elements`.
  //   - createOrder: {success, idOrder} — `assignOrder` reads `e.data.idOrder`.
  //   - latestOrderStatus: {success, data:{open, id, offers, userItems,
  //     amountUser, amountBots}} — `assignLatestOrder`/`isOrderOpen`.
  //   - orderStatus/{id}: {data:{open, offers}} — read with no `success`
  //     check at all; `waitForOrderUpdates()` inlines its own fetch and
  //     never goes through the shared service wrapper the other four do.

  // CS:GO weapon/knife/glove title -> the page's own 8-value `types` taxonomy
  // (`__skinChanger.types`, skin-changer.html). Built by reading every
  // distinct `title` in the shared `window.__upgradeCatalogue` (upgrader S-08
  // Phase 1) and classifying the ones that are actually CS:GO items — that
  // catalogue is built from *all* 101 case pages, so ~180 of its 239 titles
  // are game-key titles (video games, not skins), which have no place in a
  // skin changer and are filtered out below by simply not appearing in this
  // map. Never guessed: every key is a title measured directly out of the
  // generated catalogue (`scripts/build-upgrade-catalogue.js` output).
  var SC_WEAPON_TYPE_BY_TITLE = {
    'AK-47': 'rifle', 'M4A4': 'rifle', 'M4A1-S': 'rifle', 'AUG': 'rifle',
    'FAMAS': 'rifle', 'Galil AR': 'rifle', 'SG 553': 'rifle',
    'AWP': 'sniper-rifle', 'SSG 08': 'sniper-rifle', 'SCAR-20': 'sniper-rifle', 'G3SG1': 'sniper-rifle',
    'Desert Eagle': 'pistol', 'Glock-18': 'pistol', 'P250': 'pistol', 'P2000': 'pistol',
    'Tec-9': 'pistol', 'Five-SeveN': 'pistol', 'CZ75-Auto': 'pistol', 'Dual Berettas': 'pistol',
    'R8 Revolver': 'pistol', 'USP-S': 'pistol',
    'M249': 'machinegun', 'Negev': 'machinegun',
    'MAC-10': 'smg', 'MP9': 'smg', 'MP7': 'smg', 'MP5-SD': 'smg', 'Souvenir MP5-SD': 'smg',
    'UMP-45': 'smg', 'PP-Bizon': 'smg', 'P90': 'smg',
    'Nova': 'shotgun', 'XM1014': 'shotgun', 'Sawed-Off': 'shotgun', 'MAG-7': 'shotgun',
    '★ Bayonet': 'knife', '★ Bowie Knife': 'knife', '★ Butterfly Knife': 'knife', '★ Classic Knife': 'knife',
    '★ Falchion Knife': 'knife', '★ Flip Knife': 'knife', '★ Gut Knife': 'knife', '★ Huntsman Knife': 'knife',
    '★ Karambit': 'knife', '★ M9 Bayonet': 'knife', '★ Navaja Knife': 'knife', '★ Nomad Knife': 'knife',
    '★ Paracord Knife': 'knife', '★ Shadow Daggers': 'knife', '★ Skeleton Knife': 'knife', '★ Stiletto Knife': 'knife',
    '★ Survival Knife': 'knife', '★ Talon Knife': 'knife', '★ Ursus Knife': 'knife',
    // Gloves have no weapon-type band in the page's own taxonomy — 'other'
    // is that taxonomy's own catch-all, not an invented bucket.
    '★ Bloodhound Gloves': 'other', '★ Driver Gloves': 'other', '★ Hand Wraps': 'other',
    '★ Hydra Gloves': 'other', '★ Moto Gloves': 'other', '★ Specialist Gloves': 'other', '★ Sport Gloves': 'other'
  };

  // Built once per page load (the source catalogue is static after script
  // load) and cached, since /InventoryItem is queried on every filter/search
  // keystroke (plan.md "Performance Considerations").
  var __skinChangerCatalogueCache = null;
  function getSkinChangerCatalogue() {
    if (__skinChangerCatalogueCache) return __skinChangerCatalogueCache;
    var source = (window.__upgradeCatalogue && window.__upgradeCatalogue.length) ? window.__upgradeCatalogue : [];
    var out = [];
    for (var i = 0; i < source.length; i++) {
      var it = source[i];
      var type = SC_WEAPON_TYPE_BY_TITLE[(it.title || '').trim()];
      if (!type) continue; // not a recognised CS:GO weapon/knife/glove title
      var localUrl = localImageUrl(it.itemImg);
      registerForPlaceholder(localUrl, { fullTitle: (it.title || '') + (it.subtitle || ''), color: it.color });
      out.push({
        id: it.id, title: it.title, subtitle: it.subtitle, itemImg: localUrl,
        price: it.price, color: it.color, type: type, availableCount: 1
      });
    }
    __skinChangerCatalogueCache = out;
    return out;
  }

  function handleScToken() {
    // Plain text, not JSON — getUserToken() does fetch("/token").then(t =>
    // t.text()), and never inspects the value beyond truthiness.
    return { status: 200, body: 'sim-token', raw: true };
  }

  function handleScUserInventory() {
    var elements = getInventory().filter(function (r) { return r.sellable; }).map(function (r) {
      var localUrl = localImageUrl(r.image);
      var entry = { id: r.loser_id, title: r.title, subtitle: '', itemImg: localUrl, price: r.price, color: r.color };
      registerForPlaceholder(localUrl, { fullTitle: r.title, color: r.color });
      return entry;
    });
    return { status: 200, body: { success: true, data: { elements: elements, countElements: elements.length } } };
  }

  // Honours itemsPerPage/page/text/minPrice/maxPrice/rarity/type/order —
  // exactly the parameter set plan.md's Phase 1 contract lists. exterior[]
  // and feature[] are sent by the bundle but deliberately not filtered on:
  // the archive never captured per-item wear-condition or StatTrak/sticker
  // data (only price and color survive per catalogue entry), and plan.md's
  // own contract omits them too — filtering on data that doesn't exist would
  // either no-op or, worse, zero out every result the instant a checkbox is
  // touched.
  function handleScCatalogue(url) {
    var params;
    try { params = new URL(url, location.href).searchParams; } catch (e) { params = new URLSearchParams(); }
    var text = (params.get('text') || '').toLowerCase();
    var minPrice = parseFloat(params.get('minPrice'));
    var maxPrice = parseFloat(params.get('maxPrice'));
    var rarities = params.getAll('rarity');
    var types = params.getAll('type');
    var order = params.get('order') === 'asc' ? 'asc' : 'desc';
    var itemsPerPage = parseInt(params.get('itemsPerPage'), 10) || 20;
    var page = parseInt(params.get('page'), 10) || 0;

    var filtered = getSkinChangerCatalogue().filter(function (it) {
      if (text) {
        var hay = ((it.title || '') + ' ' + (it.subtitle || '')).toLowerCase();
        if (hay.indexOf(text) === -1) return false;
      }
      if (!isNaN(minPrice) && it.price < minPrice) return false;
      if (!isNaN(maxPrice) && it.price > maxPrice) return false;
      if (rarities.length && rarities.indexOf(it.color) === -1) return false;
      if (types.length && types.indexOf(it.type) === -1) return false;
      return true;
    });
    filtered.sort(function (a, b) { return order === 'asc' ? a.price - b.price : b.price - a.price; });

    var pageItems = filtered.slice(page * itemsPerPage, page * itemsPerPage + itemsPerPage);
    return {
      status: 200,
      body: { success: true, data: { elements: pageItems, countElements: filtered.length } }
    };
  }

  // ── Skin changer order flow (S-12 Phase 2) ──────────────────────────────
  // Transient, in-memory only (plan.md "Migration Notes: adds only
  // transient order records") — every swap settles synchronously inside
  // createOrder, so there is never a real in-flight order to survive a
  // reload, and nothing else in the simulator needs one to persist.
  var __skinChangerOrders = {};
  var __skinChangerLastOrderId = null;

  // Settles a swap atomically: validate both sides exist and satisfy the
  // ×1.1 bound, then consume the staked inventory and award the target(s)
  // in the same pass, with no early return in between (mirrors handleUpgrade's
  // "no early return between consume and award" discipline above). The bound
  // is re-checked here — never trusted from the request — because the
  // bundle's own Z guard (research.md) only filters the UI; a crafted
  // request could otherwise bypass it entirely.
  function handleScCreateOrder(rawBody) {
    var body = {};
    try { body = JSON.parse(rawBody || '{}'); } catch (e) {}
    var userItemIds = Array.isArray(body.userItems) ? body.userItems : [];
    var botItemIds = Array.isArray(body.botItems) ? body.botItems : [];

    if (!botItemIds.length) return { status: 200, body: { success: false, message: 'No target selected' } };

    var inv = getInventory();
    var stakedRecords = [];
    for (var i = 0; i < userItemIds.length; i++) {
      var rec = null;
      for (var j = 0; j < inv.length; j++) {
        if (String(inv[j].loser_id) === String(userItemIds[i]) && inv[j].sellable) { rec = inv[j]; break; }
      }
      if (!rec) return { status: 200, body: { success: false, message: 'Unknown or already-used skin' } };
      stakedRecords.push(rec);
    }

    var catalogue = getSkinChangerCatalogue();
    var targets = [];
    for (var k = 0; k < botItemIds.length; k++) {
      var target = null;
      for (var m = 0; m < catalogue.length; m++) {
        if (String(catalogue[m].id) === String(botItemIds[k])) { target = catalogue[m]; break; }
      }
      if (!target) return { status: 200, body: { success: false, message: 'Unknown target skin' } };
      targets.push(target);
    }

    var inventoryValue = stakedRecords.reduce(function (s, r) { return s + (parseFloat(r.price) || 0); }, 0);
    var withdrawValue = targets.reduce(function (s, it) { return s + (parseFloat(it.price) || 0); }, 0);

    // Verbatim bundle constraint (Z, research.md): withdrawValue <=
    // inventoryValue * topMultiplier, both sides strictly positive.
    if (!(inventoryValue > 0 && withdrawValue > 0 && withdrawValue <= inventoryValue * 1.1)) {
      return { status: 200, body: { success: false, message: 'Trade value exceeds the allowed bound' } };
    }

    // Consume the stake, then award — win or lose isn't a concept here (the
    // swap is deterministic), but both halves happen in the same pass so a
    // crash mid-sequence isn't possible in this single-threaded handler.
    var stakedIds = stakedRecords.map(function (r) { return String(r.loser_id); });
    inv = inv.filter(function (r) { return stakedIds.indexOf(String(r.loser_id)) === -1; });
    var offers = targets.map(function (t) {
      var lid = nextLoserId();
      inv.push({
        loser_id: lid, id: lid, title: itemDisplayTitle(t), image: t.itemImg, color: t.color,
        price: t.price, caseTitle: 'Skin Changer', wonAt: Date.now(), sellable: true
      });
      // Shape mirrors a catalogue entry (id/title/subtitle/itemImg/price/
      // color) plus `status`, matching createOffers' own client-side-built
      // shape (research.md) so overwriting order.offers with this doesn't
      // change what the render code reads off each offer.
      return { id: t.id, title: t.title, subtitle: t.subtitle, itemImg: t.itemImg, price: t.price, color: t.color, status: 'success' };
    });
    setInventory(inv);

    var orderId = nextActionId();
    __skinChangerOrders[orderId] = {
      id: orderId, offers: offers, userItems: stakedRecords, amountUser: inventoryValue, amountBots: withdrawValue
    };
    __skinChangerLastOrderId = orderId;

    return { status: 200, body: { success: true, idOrder: orderId } };
  }

  // Polled by waitForOrderUpdates() every ~1s until `open` is false
  // (research.md). Every order created above is already fully settled by
  // the time this can be called, so `open` is always false — the first
  // poll (which fires immediately, before any 1s wait) already resolves
  // it, honouring the async shape the bundle expects without an artificial
  // delay. An unrecognised id (already resolved, or never existed) answers
  // the same way rather than erroring, per plan.md's "clean error, not an
  // exception".
  function handleScOrderStatus(id) {
    var order = __skinChangerOrders[id];
    return { status: 200, body: { data: { open: false, offers: order ? order.offers : [] } } };
  }

  // No order is ever actually left open (every createOrder settles
  // synchronously), so this always reports open:false — but still echoes
  // the most recent order's shape when one exists, since assignLatestOrder
  // (research.md) reads id/offers/userItems/amountUser/amountBots off it
  // unconditionally before checking `open`.
  function handleScLatestOrder() {
    if (!__skinChangerLastOrderId) return { status: 200, body: { success: true, data: { open: false } } };
    var order = __skinChangerOrders[__skinChangerLastOrderId];
    return {
      status: 200,
      body: {
        success: true,
        data: {
          open: false, id: order.id, offers: order.offers,
          userItems: order.userItems, amountUser: order.amountUser, amountBots: order.amountBots
        }
      }
    };
  }

  function dispatchResolved(resolved, rawBody) {
    if (resolved.type === 'balance') return handleBalance();
    if (resolved.type === 'open') return handleOpen(rawBody);
    if (resolved.type === 'loserOpen') return handleLoserOpen(rawBody);
    if (resolved.type === 'sell') return handleSell(resolved.id);
    if (resolved.type === 'sellAll') return handleSellAll();
    if (resolved.type === 'upgraderUserSkins') return handleUpgraderUserSkins();
    if (resolved.type === 'upgraderCatalogue') return handleUpgraderCatalogue(resolved.url);
    if (resolved.type === 'upgraderUpgrade') return handleUpgrade(rawBody);
    if (resolved.type === 'newMessage') return handleNewMessage();
    if (resolved.type === 'deadSocket') return handleDeadSocket();
    if (resolved.type === 'promoSubmit') return handlePromoSubmit();
    if (resolved.type === 'promoHistory') return handlePromoHistory();
    if (resolved.type === 'scToken') return handleScToken();
    if (resolved.type === 'scUserInventory') return handleScUserInventory();
    if (resolved.type === 'scCatalogue') return handleScCatalogue(resolved.url);
    if (resolved.type === 'scCreateOrder') return handleScCreateOrder(rawBody);
    if (resolved.type === 'scLatestOrder') return handleScLatestOrder();
    if (resolved.type === 'scOrderStatus') return handleScOrderStatus(resolved.id);
    return null;
  }

  // ── Fetch interceptor ───────────────────────────────────────────────────────
  var _origFetch = window.fetch ? window.fetch.bind(window) : null;

  window.fetch = function (input, init) {
    var url = typeof input === 'string' ? input : (input && input.url) || '';
    var resolved = resolveEndpoint(url);

    if (resolved) {
      var result = dispatchResolved(resolved, init && init.body);
      // `raw` (skin changer's /token, S-12): the real endpoint returns plain
      // text, not JSON — JSON.stringify()-ing it would bake literal quote
      // characters into the token string.
      var body = result.raw ? result.body : JSON.stringify(result.body);
      var contentType = result.raw ? 'text/plain' : 'application/json';
      return Promise.resolve(new Response(body, {
        status: result.status, headers: { 'Content-Type': contentType }
      }));
    }

    if (_origFetch) return _origFetch(input, init);
    return Promise.reject(new Error('fetch not available'));
  };

  // ── XMLHttpRequest interceptor ──────────────────────────────────────────────
  // Applies the same routing to raw XHR so no request path — fetch, jQuery
  // ajax, or bare XHR — can escape to the dead network. Requests that don't
  // resolve to a known endpoint pass through to the real XHR untouched.
  (function patchXHR() {
    var NativeXHR = window.XMLHttpRequest;
    if (!NativeXHR) return;
    var origOpen = NativeXHR.prototype.open;
    var origSend = NativeXHR.prototype.send;

    NativeXHR.prototype.open = function (method, url) {
      this.__simResolved = resolveEndpoint(url);
      this.__simMethod = method;
      this.__simUrl = url;
      if (this.__simResolved) {
        // Don't establish a real connection for a request we're going to
        // answer locally in send().
        return;
      }
      return origOpen.apply(this, arguments);
    };

    NativeXHR.prototype.send = function (body) {
      var self = this;
      var resolved = this.__simResolved;
      if (resolved) {
        setTimeout(function () {
          var result = dispatchResolved(resolved, body);
          var responseText = result.raw ? result.body : JSON.stringify(result.body);
          // readyState/status/response* are getter-only on the native
          // prototype; shadow them with own properties on the instance so
          // both jQuery and native consumers reading xhr.status /
          // xhr.responseText see the synthetic values.
          Object.defineProperty(self, 'readyState', { value: 4, configurable: true });
          Object.defineProperty(self, 'status', { value: result.status, configurable: true });
          Object.defineProperty(self, 'statusText', { value: 'OK', configurable: true });
          Object.defineProperty(self, 'responseText', { value: responseText, configurable: true });
          Object.defineProperty(self, 'response', { value: responseText, configurable: true });
          var evt;
          try { evt = new Event('readystatechange'); } catch (e) { evt = document.createEvent('Event'); evt.initEvent('readystatechange', false, false); }
          if (typeof self.onreadystatechange === 'function') self.onreadystatechange(evt);
          self.dispatchEvent(evt);
          var loadEvt;
          try { loadEvt = new Event('load'); } catch (e) { loadEvt = document.createEvent('Event'); loadEvt.initEvent('load', false, false); }
          if (typeof self.onload === 'function') self.onload(loadEvt);
          self.dispatchEvent(loadEvt);
          var loadEndEvt;
          try { loadEndEvt = new Event('loadend'); } catch (e) { loadEndEvt = document.createEvent('Event'); loadEndEvt.initEvent('loadend', false, false); }
          if (typeof self.onloadend === 'function') self.onloadend(loadEndEvt);
          self.dispatchEvent(loadEndEvt);
        }, 0);
        return;
      }
      return origSend.apply(this, arguments);
    };

    // Probeable from a browser test/console, per the plan's "xhrPatched"
    // acceptance check.
    window.XMLHttpRequest.__simPatched = true;
  })();

  // ── jQuery balance hook ─────────────────────────────────────────────────────
  function hookJqueryAjax() {
    if (!window.$ || !window.$.ajaxPrefilter) return false;
    window.$.ajaxPrefilter(function (options, originalOptions, jqXHR) {
      if (/\/balance/.test(options.url) && !/simulator/.test(options.url)) {
        var bal = getBalance();
        // coin mirrors handleBalance()'s payload shape — actual gold, not
        // the old hardcoded 0, so the jQuery-ajax path never disagrees with
        // the fetch/XHR one about the same balance.
        var payload = JSON.stringify({ pkt: bal, price: bal, PLN: bal, coin: getGold() });
        jqXHR.abort();
        var cb = options.success || originalOptions.success;
        if (typeof cb === 'function') setTimeout(function () { cb(payload, 'success', {}); }, 0);
      }
    });
    return true;
  }

  // ── Header swap ─────────────────────────────────────────────────────────────
  // The balance element is *constructed*, not restored — the archive was
  // scraped logged out, so no keydrop markup for a logged-in balance chip
  // exists anywhere in en/ to copy. It's built as a real child of the
  // header's own `.container.flex` row (specifically the right-aligned
  // `.ml-auto` group that also holds the now-hidden "LOG IN WITH STEAM"
  // button) and reuses that row's own utility classes, so it inherits the
  // header's palette and h-20/md:h-24 sizing at both breakpoints instead of
  // floating over the page as a detached overlay.
  function swapHeaderToLoggedIn() {
    document.querySelectorAll('[data-micromodal-trigger="confirm-login-modal"]').forEach(function (el) {
      el.style.display = 'none';
    });
    if (document.getElementById('sim-header-balance')) return;
    var row = document.querySelector('header .container.flex');
    var host = (row && row.querySelector('.ml-auto')) || row || document.querySelector('header');
    if (!host) return;
    var div = document.createElement('div');
    div.id = 'sim-header-balance';
    div.className = 'flex items-center h-full ml-4 font-bold font-display text-gold whitespace-nowrap';
    // Gold (daily-free-case, S-10 Phase 1) is appended as a second
    // icon+figure pair in the same element, reusing the exact construction
    // approach wallet-session-integrity (S-03) established for points —
    // not a separate host, not a separate mechanism. The gold icon uses
    // the game's real artwork (currency-display-consistency, Phase 2) —
    // the same gold-coin.png shown in the daily-free-case win popup —
    // instead of the generic `star` sprite glyph previously used as a
    // stand-in. Points keeps the original `dollars` sprite glyph: the only
    // other candidate asset, freemoney.png, is a large dark reveal-card
    // image (designed for the GOLD-item win art, same family as
    // freegold.png), not a small icon — at this 20px slot it renders as an
    // illegible washed-out blob, confirmed visually, so it was rejected in
    // favor of keeping the crisp existing SVG.
    div.innerHTML =
      '<svg class="flex-shrink-0 w-5 h-5 mr-2 fill-current"><use xlink:href="/keydrop/web/KD/static/icons.svg#dollars"></use></svg>' +
      '<span data-sim-bal>' + getBalance().toFixed(2) + '</span>' +
      '<img class="flex-shrink-0 w-5 h-5 mr-2 ml-4" src="/keydrop/web/KD/static/images/gold-coin.png" alt="">' +
      '<span data-sim-gold>' + getGold().toFixed(2) + '</span>' +
      '<a href="/keydrop/kd-account.html" title="My account" aria-label="My account" class="flex items-center justify-center flex-shrink-0 w-8 h-8 ml-4 transition rounded-full hover:bg-white hover:bg-opacity-10">' +
      '<svg class="flex-shrink-0 w-5 h-5 fill-current"><use xlink:href="/keydrop/web/KD/static/icons.svg#user2"></use></svg>' +
      '</a>';
    host.appendChild(div);
  }

  // ── Daily free case captcha gate bypass (daily-free-case S-10 Phase 2) ──
  // __loserImplementation.onEnter() opens 'captchafree-modal' and returns
  // false, gating every spin behind a captcha this offline simulator can
  // never satisfy (plan.md "The captcha gate must be bypassed, not
  // satisfied"). The page's own inline <script> that assigns
  // window.__loserImplementation lives deep in <body>, well after this
  // file's own <head> <script> tag, but well before DOMContentLoaded fires
  // — DOMContentLoaded only fires once every synchronous inline <body>
  // script has already run — so overwriting it inside this file's own
  // DOMContentLoaded handler always wins the race without needing a
  // property trap the way __case/__loser above do.
  //
  // Returning `true` (not leaving it undefined) matters: the bundle's own
  // guard is `window.__loserImplementation.onEnter && !1===...onEnter()`,
  // which only skips the send when onEnter's return is exactly `false` —
  // any other truthy-or-not value falls through to the real send, exactly
  // the "not blocked" behaviour this needs.
  function neutralizeCaptchaGate() {
    var impl = window.__loserImplementation;
    if (!impl) return;
    impl.onEnter = function () { return true; };
    // onError's recaptcha branch re-opens the same captcha modal.
    // handleLoserOpen() above never sets `recaptcha` on its response, so
    // this branch can't be reached via the local response path — but it's
    // stripped here too, defensively, in case anything else ever
    // constructs a response shaped that way. The non-recaptcha branch
    // (scroll to the "how it works" section) is preserved via the
    // original function reference rather than re-implemented.
    var originalOnError = impl.onError;
    impl.onError = function (response) {
      if (response && response.recaptcha) return;
      if (typeof originalOnError === 'function') originalOnError(response);
    };
  }

  // ── Daily free case open-button rewire (daily-free-case S-10 Phase 2) ───
  // ARCHIVE GAP found during Phase 2 manual verification, not called out in
  // plan.md's three Changes Required: the only captured markup for
  // __loser's "ready.idle" state (en/Daily_free.html, the
  // .js-loser-btn-container block) is a plain
  // <a class="js-loser-open-btn" href="https://log-key.com/">Log in to
  // open</a>. The archive was scraped logged out (CLAUDE.md "Fidelity"),
  // and unlike paid case pages — whose open button is built entirely
  // client-side off __case and so already reflects the forced-logged-in
  // session (S-01/S-02) — no logged-in variant of this specific button was
  // ever captured. Without this, the only way to trigger a spin at all is
  // the bundle's own keyboard "Enter" binding (loser.bundle.js's Q class);
  // there is no clickable path.
  //
  // Rewired here rather than editing Daily_free.html's markup, so it stays
  // a behavioural patch in the one file the plan scopes this change to.
  // Any click on .js-loser-open-btn that is an <a> (not the win-modal's
  // own same-classed <button data-micromodal-close> "Close" control, which
  // this tagName check excludes) has its navigation to the dead login link
  // cancelled and sends the same event the keyboard binding already does —
  // DRAW if the machine currently accepts it, PRESS_ENTER otherwise, the
  // exact fallback Daily_free.html's own captcha-modal callback uses. A
  // no-op on every other page, since window.loserService only ever exists
  // here.
  function wireLoserOpenButton() {
    document.addEventListener('click', function (ev) {
      var btn = ev.target && ev.target.closest && ev.target.closest('.js-loser-open-btn');
      if (!btn || btn.tagName !== 'A' || !window.loserService) return;
      ev.preventDefault();
      // Cooldown gate (daily-case-flow-fixes P1): the container this
      // anchor lives in is shown/hidden by the loser bundle's own XState
      // "ready.idle" visibility, not by anything cooldown-aware — it
      // reappears clickable after every draw regardless of our persisted
      // timestamp. updateLoserButtonUI() below keeps the label/countdown
      // text honest, but the click itself still has to be blocked here too
      // (belt-and-suspenders with the server-side gate in
      // handleLoserOpen): without this, the unconditional DRAW dispatch
      // below would still fire during cooldown even though the label no
      // longer reads "Open".
      if (msUntilDailyEligible() > 0) return;
      var next = (window.loserService.state && window.loserService.state.nextEvents) || [];
      window.loserService.send(next.indexOf('DRAW') !== -1 ? 'DRAW' : 'PRESS_ENTER');
    }, true);
  }

  // ── Daily free case button label + cooldown countdown (daily-case-flow-
  // fixes P1) ───────────────────────────────────────────────────────────
  // The archive's only captured markup for this button is the logged-out
  // "Log in to open" scrape (see wireLoserOpenButton's comment above) —
  // nothing before this rewrote its text. Selected as `a.js-loser-open-btn`
  // specifically, not the bare `.js-loser-open-btn` class: the win-modal's
  // own "Close" control (a <button data-micromodal-close> at
  // Daily_free.html:1363) shares this exact class, and a tag-unqualified
  // selector would be one DOM-order accident away from grabbing the wrong
  // element.
  function formatDailyCountdown(ms) {
    var totalMinutes = Math.ceil(ms / 60000);
    var hours = Math.floor(totalMinutes / 60);
    var minutes = totalMinutes % 60;
    return 'Available in ' + hours + 'h ' + minutes + 'm';
  }

  // Single source of truth for what the button currently shows, called on
  // boot, on a recurring timer, and immediately after a successful open
  // (handleLoserOpen above) — so the label is never more than a tick stale
  // in any of those three cases. No-ops off this page (the anchor doesn't
  // exist elsewhere), so it's safe to wire into the shared boot sequence.
  function updateLoserButtonUI() {
    var btn = document.querySelector('a.js-loser-open-btn');
    if (!btn) return;
    var remaining = msUntilDailyEligible();
    if (remaining <= 0) {
      btn.textContent = 'Open';
      btn.classList.remove('pointer-events-none', 'opacity-50');
      btn.removeAttribute('aria-disabled');
    } else {
      btn.textContent = formatDailyCountdown(remaining);
      // Belt-and-suspenders with wireLoserOpenButton's own cooldown check:
      // pointer-events-none keeps the click from ever reaching that
      // handler in the first place, rather than relying solely on the
      // handler no-opping.
      btn.classList.add('pointer-events-none', 'opacity-50');
      btn.setAttribute('aria-disabled', 'true');
    }
  }

  // Updates at least once a minute per plan.md's "live countdown" contract
  // (30s here, comfortably under that floor) — frequent enough that the
  // displayed minute figure never visibly lags, without a per-second timer
  // this page doesn't need. One interval for the page's lifetime; nothing
  // ever tears it down, the same "fire and forget" shape the storage-event
  // listener above uses.
  function startDailyCountdown() {
    updateLoserButtonUI();
    setInterval(updateLoserButtonUI, 30000);
  }

  // ── Post-open upgrade links (post-open-upgrader-prompt) ──────────────────
  // Two broken anchor navigations shown after winning a skin: the shared
  // case bundle's own "Upgrade all" button (a literal, root-absolute
  // href="/skins/Upgrader" that only ever resolved via the live server's
  // routing) and each of the 87 skins pages' own inline per-item win-modal
  // link (href pointed at the dead https://key-drop.com/en/ host, carrying
  // a real ?item=<id> the real upgrader bundle already knows how to
  // pre-select against — see selectSkinFromQueryString in
  // upgrader.<hash>.bundle.js). Neither is a fetch/XHR/$.ajaxPrefilter
  // call, so neither is visible to any of this file's other interception
  // surfaces — this is a delegated click handler, the same shape
  // wireLoserOpenButton() above uses for a different dead-link class.
  //
  // Matched on the clicked anchor's *resolved* `.href` (the DOM property,
  // which the browser auto-resolves relative to the page's own location) —
  // never getAttribute('href') or a class selector, since the bundle-
  // rendered button's classes are generic Tailwind utilities with no
  // unique identifier (research.md). The header's own working "UPGRADER"
  // nav link (href="../skins/Upgrader.html") resolves to a local path
  // ending in "Upgrader.html", which neither match condition below can
  // ever match — (a) requires the dead key-drop.com/.io host, (b) requires
  // an exact, extension-less "/skins/Upgrader" pathname on this origin —
  // so the header link is excluded by construction, not by a special case.
  function wireUpgradeLinks() {
    document.addEventListener('click', function (ev) {
      var a = ev.target && ev.target.closest && ev.target.closest('a');
      if (!a || !a.href) return;
      var url;
      try { url = new URL(a.href); } catch (e) { return; }

      // (a) the per-item win-modal link: dead host, path containing
      // /skins/Upgrader (the page's own locale prefix, e.g. /en/, sits
      // between the host and that segment, hence indexOf rather than an
      // exact match).
      var deadHostMatch = (url.hostname === 'key-drop.com' || url.hostname === 'key-drop.io') &&
        url.pathname.indexOf('/skins/Upgrader') !== -1;
      // (b) the generic "Upgrade all" button: root-absolute, resolves
      // against this page's own origin, no locale prefix, no extension.
      var rootAbsoluteMatch = url.hostname === location.hostname && url.pathname === '/skins/Upgrader';
      if (!deadHostMatch && !rootAbsoluteMatch) return;

      ev.preventDefault();
      var item = url.searchParams.get('item');
      var target = '/keydrop/en/skins/Upgrader.html' + (item !== null ? '?item=' + item : '');
      window.location.href = target;
    }, true);
  }

  // ── Post-open profile link (post-open-profile-link) ──────────────────────
  // Every case page's post-open reveal panel shows a "tip" line — "You can
  // withdraw these items in your [profile](/panel/profil?p=my_winner)," —
  // rendered as a real, styled, clickable anchor. Unlike the per-item
  // upgrade link post-open-upgrader-prompt fixed, this one is genuinely
  // reachable in the live DOM (confirmed live in-browser, change.md
  // "Notes") and present on all 101 case pages, not just the 87 skins ones.
  // Same defect class as wireUpgradeLinks() above though: a plain anchor
  // navigation, invisible to fetch/XHR/$.ajaxPrefilter interception, fixed
  // the same delegated-click-handler way.
  //
  // Matched on the clicked anchor's *resolved* `.href` (not
  // getAttribute('href') or a class selector — same reasoning as
  // wireUpgradeLinks()), parsed and checked for an exact `/panel/profil`
  // pathname. No origin/hostname check is needed here (unlike the upgrader
  // fix's two-condition match): this route never existed under any host,
  // real or local, so a bare pathname match can't collide with a working
  // local link the way an unqualified "/skins/Upgrader" match would have.
  function wireProfileLink() {
    document.addEventListener('click', function (ev) {
      var a = ev.target && ev.target.closest && ev.target.closest('a');
      if (!a || !a.href) return;
      var url;
      try { url = new URL(a.href); } catch (e) { return; }
      if (url.pathname !== '/panel/profil') return;

      ev.preventDefault();
      window.location.href = '/keydrop/kd-account.html';
    }, true);
  }

  // ── Item inspect popup (item-inspect-view P1) ───────────────────────────
  // No item-detail modal exists anywhere in the archive to adapt — an
  // exhaustive search of every en/ page and every web/KD/jsm/*.js bundle
  // turned up nothing (plan.md "Current State Analysis"). This is genuinely
  // new UI, but built entirely from the site's own already-loaded modal
  // chrome rather than inventing new styling: MicroModal
  // (web/KD/static/vendor/micromodal.min.js) is loaded on every page, and
  // every real modal in every case page (confirmed against kyc-modal in
  // en/skins/category/dream.html) shares one skeleton — .modal[aria-hidden]
  // > .modal__overlay[data-micromodal-close] > .modal__container[role=
  // dialog] > header(.modal__header, h2 + button.modal__close-btn) +
  // content. Reusing modal/modal--narrow/modal__overlay/modal__container/
  // modal__header/modal__close-btn verbatim means the popup inherits the
  // site's real dark-theme box (background #1f1e27, white text, .75rem
  // radius) from the site's own CSS — no new rules are added here for the
  // box itself, only the content markup inside it.
  //
  // Injected into document.body lazily, on first use, idempotently — the
  // same `if (document.getElementById(...)) return;` guard idiom
  // swapHeaderToLoggedIn() above already uses for its own lazy DOM
  // injection, so there's exactly one of these per page no matter how many
  // times an item is inspected.
  function ensureItemInspectModal() {
    if (document.getElementById('item-inspect-modal')) return;
    var wrap = document.createElement('div');
    wrap.innerHTML =
      '<div id="item-inspect-modal" aria-hidden="true" class="modal modal--narrow">' +
        '<div tabindex="-1" data-micromodal-close="" class="modal__overlay">' +
          '<div role="dialog" aria-modal="true" aria-labelledby="item-inspect-modal-title" class="modal__container">' +
            '<header class="pb-5 modal__header">' +
              '<h2 id="item-inspect-modal-title" class="flex items-center justify-center text-center t-h2">' +
                '<span id="item-inspect-accent" style="display:inline-block;width:.75rem;height:.75rem;border-radius:9999px;margin-right:.625rem;flex-shrink:0;"></span>' +
                '<span id="item-inspect-title"></span>' +
              '</h2>' +
              '<button aria-label="Close modal" data-micromodal-close="" class="modal__close-btn"></button>' +
            '</header>' +
            '<div class="px-5 pb-10">' +
              '<p id="item-inspect-price" class="mb-2 font-semibold leading-tight text-center"></p>' +
              '<p id="item-inspect-chance" class="text-sm leading-tight text-center text-navy-300"></p>' +
            '</div>' +
          '</div>' +
        '</div>' +
      '</div>';
    document.body.appendChild(wrap.firstChild);
  }

  // Resolves a display price string for the inspect popup. Mirrors the
  // exact pf[] vs flat `price` branch handleOpen() above already uses when
  // pricing a drawn item (~line 1302: skins catalogue items carry no
  // top-level price — the real price lives per wear-condition variant in
  // pf[]; game-key items have no pf array and already carry a flat
  // top-level price). Deliberately does NOT reuse handleOpen's
  // weightedDrawBy random-variant pick, though: that's the right choice
  // for pricing one just-drawn instance, but wrong here — this inspects
  // the *catalogue item itself*, before any draw, so a random pick would
  // make the popup show a different price on every click of the exact same
  // unopened card. Instead, a multi-variant skin shows the same min-max
  // range its own contents-grid card already displays (verified live: on
  // dream.html, multi-variant cards render e.g. "PLN 118.66 - PLN 163.53",
  // matching a plain min/max over that item's own pf[] prices exactly); a
  // single-variant skin or a flat-priced game-key item shows one number.
  function resolveInspectPrice(item) {
    if (item && Array.isArray(item.pf) && item.pf.length) {
      var prices = item.pf.map(function (v) { return parseFloat(v.price) || 0; });
      var min = Math.min.apply(null, prices);
      var max = Math.max.apply(null, prices);
      if (min === max) return 'PLN ' + min.toFixed(2);
      return 'PLN ' + min.toFixed(2) + ' - PLN ' + max.toFixed(2);
    }
    var flat = parseFloat(item && item.price) || 0;
    return 'PLN ' + flat.toFixed(2);
  }

  // Populates and opens the shared inspect popup for `item`. `opts.chance`
  // (item.pfPercent on case-contents items) is optional — Phase 2's
  // inventory-item call site omits it entirely, since inventory records
  // carry no drop-chance data, and the chance line is hidden rather than
  // shown as blank/zero.
  function openItemInspect(item, opts) {
    opts = opts || {};
    ensureItemInspectModal();
    var accent = (item && RARITY_COLORS[item.color]) || NEUTRAL_RARITY;
    document.getElementById('item-inspect-accent').style.background = accent;
    document.getElementById('item-inspect-title').textContent = itemDisplayTitle(item);
    var priceEl = document.getElementById('item-inspect-price');
    priceEl.textContent = resolveInspectPrice(item);
    priceEl.style.color = accent;
    var chanceEl = document.getElementById('item-inspect-chance');
    if (opts.chance !== undefined && opts.chance !== null) {
      chanceEl.textContent = 'Chance: ' + opts.chance + '%';
      chanceEl.style.display = '';
    } else {
      chanceEl.textContent = '';
      chanceEl.style.display = 'none';
    }
    // MicroModal is loaded on every page (CLAUDE.md); guarded defensively
    // rather than assumed, matching this file's existing window.MicroModal
    // guard style elsewhere (see the daily-free-case win-modal call).
    window.MicroModal && window.MicroModal.show('item-inspect-modal');
  }

  // Resolves the <section> containing a case's contents grid at runtime, by
  // its heading text rather than any class — the one thing confirmed
  // identical across every case page regardless of that page's own hashed
  // CSS-module class names (verified live: dream.html and brass.html each
  // render a *different* hashed section class — e.g. "css-koebl9" collides
  // across both only by coincidence of this particular build, never relied
  // on — but both share the exact heading text "Cases contents", sourced
  // from the shared case bundle's own lang.content.title string every en
  // case page declares identically).
  function findCaseContentsSection() {
    var heads = document.querySelectorAll('h1, h2, h3, h4');
    for (var i = 0; i < heads.length; i++) {
      if (heads[i].textContent.trim() === 'Cases contents') {
        return heads[i].closest('section');
      }
    }
    return null;
  }

  // ── Case-contents click interception (item-inspect-view P1) ─────────────
  // Every contents-grid card is rendered by the shared case bundle as a
  // real <a>: skins get href="/skins/product/{slug}" (a real key-drop.com
  // URL pattern, never scraped, 404s offline); game-key items get href="#"
  // (a no-op). Today that's an actually-broken interaction, not just a
  // missing feature — same defect class wireUpgradeLinks/wireProfileLink
  // above already fix elsewhere, fixed the same delegated-click-handler
  // way.
  //
  // Resolving the clicked card back to its `window.__case.items` entry is
  // done by matching its index among findCaseContentsSection()'s own
  // anchors against the items array's index — verified live in-browser
  // (not assumed, per plan.md's stated open risk) rather than taken on
  // faith: on dream.html (20 skins items) and brass.html (24 game-key
  // items), the anchors inside the "Cases contents" section, taken in DOM
  // order, lined up 1:1 with window.__case.items in array order with zero
  // title mismatches across every single item on both pages. This holds
  // because the bundle renders the grid as one straight map() over
  // __case.items with no reordering/filtering — so index-matching is
  // reliable, not a coincidence of these two sample pages.
  function wireCaseContentsInspect() {
    document.addEventListener('click', function (ev) {
      var a = ev.target && ev.target.closest && ev.target.closest('a');
      if (!a) return;
      var section = findCaseContentsSection();
      if (!section || !section.contains(a)) return;
      var anchors = section.querySelectorAll('a');
      var idx = Array.prototype.indexOf.call(anchors, a);
      var items = (window.__case && window.__case.items) || [];
      var item = idx !== -1 ? items[idx] : null;
      if (!item) return;
      ev.preventDefault();
      openItemInspect(item, { chance: item.pfPercent });
    }, true);
  }

  // The case bundle exposes its XState interpreter globally (see the
  // useEffect that sets window.__caseService) purely as a side effect of
  // its own devtools wiring — not a documented API — but it's the only way
  // to make the "Open for" button re-evaluate affordability without a
  // reload. Its checkingBalance step only re-runs on a SET_ROLLS_LENGTH
  // event, so re-sending the current rollsLength forces a fresh /balance
  // compare against the possibly-changed balance. Absent on pages with no
  // case-open UI (hub pages), where this is a no-op.
  function nudgeCaseMachine() {
    var svc = window.__caseService;
    var ctx = svc && svc.state && svc.state.context;
    if (!ctx) return;
    svc.send({ type: 'SET_ROLLS_LENGTH', rollsLength: ctx.rollsLength || 1 });
  }

  // Cross-tab propagation (hidden-admin-panel/S-04 Phase 2): the browser
  // only fires 'storage' in *other* documents than the one that wrote the
  // key, so this never sees the admin panel's own write — no risk of the
  // panel reacting to itself. Refresh display only; never call setBalance
  // here, or two open tabs writing back at each other's events would loop.
  window.addEventListener('storage', function (ev) {
    if (ev.key !== BALANCE_KEY) return;
    refreshBalanceUI();
    nudgeCaseMachine();
  });

  // Start observer immediately so inline body <img> tags are caught during parsing.
  // document.body doesn't exist yet so observe the root element.
  startImageObserver();

  // ── Boot ────────────────────────────────────────────────────────────────────
  window.addEventListener('DOMContentLoaded', function () {
    window.LOGIN = 1;
    hookJqueryAjax();
    window.balance = function () { refreshBalanceUI(); };
    swapHeaderToLoggedIn();
    neutralizeCaptchaGate();
    wireLoserOpenButton();
    startDailyCountdown();
    wireUpgradeLinks();
    wireProfileLink();
    wireCaseContentsInspect();
    refreshBalanceUI();
    patchAllImages(); // sweep any imgs the observer missed
    patchAllStyles(); // sweep any style="--bg: url(...)" the observer missed
  });
})();
