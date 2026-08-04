(function () {
  var BALANCE_KEY = 'kd_balance';
  var STARTING_BALANCE = 100;
  var LOSER_ID_KEY = 'kd_next_loser_id';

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

  function nextLoserId() {
    var n = parseInt(localStorage.getItem(LOSER_ID_KEY) || '1000', 10);
    localStorage.setItem(LOSER_ID_KEY, n + 1);
    return n;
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
  }

  function weightedDraw(items) {
    var total = 0;
    for (var i = 0; i < items.length; i++) total += items[i].pfPercent;
    var rand = Math.random() * total;
    for (var j = 0; j < items.length; j++) {
      rand -= items[j].pfPercent;
      if (rand <= 0) return items[j];
    }
    return items[items.length - 1];
  }

  // ── Image URL localisation ──────────────────────────────────────────────────
  // Rewrite CDN URLs to local paths. Called when window.__case is assigned and
  // again via MutationObserver for any img the bundle injects later.

  function localImageUrl(url) {
    if (!url || typeof url !== 'string') return url;
    // cdn.key-drop.com/csgo_icons/XX/hash.png → /keydrop/csgo_icons/XX/hash.png
    var csgo = url.match(/\/csgo_icons\/(.+)$/);
    if (csgo) return '/keydrop/csgo_icons/' + csgo[1];
    // image.key-drop.com/games/item/DATE/filename → /keydrop/images/games/filename
    var game = url.match(/\/games\/item\/[^/]+\/([^/?#]+)$/);
    if (game) return '/keydrop/images/games/' + game[1];
    return url;
  }

  function placeholderSvg(title) {
    var t = (title || '').replace(/[<>&"]/g, function(c) {
      return {'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;'}[c];
    });
    return 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="200" height="120" viewBox="0 0 200 120"><rect width="200" height="120" fill="%23132340"/><text x="100" y="55" font-family="sans-serif" font-size="13" fill="%23f0c040" text-anchor="middle" dominant-baseline="middle">' + t + '</text><text x="100" y="80" font-family="sans-serif" font-size="10" fill="%23889" text-anchor="middle">Game Key</text></svg>';
  }

  function patchImgElement(img) {
    var src = img.getAttribute('src') || '';
    if (/key-drop\.com/.test(src)) {
      img.src = localImageUrl(src);
    }
    if (!img.__simErr) {
      img.__simErr = true;
      img.addEventListener('error', function () {
        // Only replace if still pointing at a local path we generated
        var cur = img.getAttribute('src') || '';
        if (!/^data:/.test(cur)) {
          img.src = placeholderSvg(img.alt || img.closest('[data-title]') && img.closest('[data-title]').dataset.title || '');
        }
      });
    }
  }

  function patchAllImages() {
    document.querySelectorAll('img').forEach(patchImgElement);
  }

  function startImageObserver() {
    var obs = new MutationObserver(function(mutations) {
      mutations.forEach(function(m) {
        m.addedNodes.forEach(function(node) {
          if (node.nodeType !== 1) return;
          if (node.tagName === 'IMG') patchImgElement(node);
          node.querySelectorAll && node.querySelectorAll('img').forEach(patchImgElement);
        });
        // Also catch src attribute changes on existing imgs
        if (m.type === 'attributes' && m.target.tagName === 'IMG') {
          patchImgElement(m.target);
        }
      });
    });
    obs.observe(document.documentElement, {
      childList: true, subtree: true, attributes: true, attributeFilter: ['src']
    });
  }

  // Intercept window.__case assignment so cover URLs are local before bundle reads them
  var __caseValue = null;
  Object.defineProperty(window, '__case', {
    configurable: true,
    get: function () { return __caseValue; },
    set: function (val) {
      if (val && Array.isArray(val.items)) {
        val.items = val.items.map(function (item) {
          return Object.assign({}, item, {
            cover: localImageUrl(item.cover),
            icon:  localImageUrl(item.icon),
            photo: localImageUrl(item.photo),
          });
        });
      }
      __caseValue = val;
    }
  });

  // ── Fetch interceptor ───────────────────────────────────────────────────────
  var _origFetch = window.fetch ? window.fetch.bind(window) : null;

  window.fetch = function (input, init) {
    var url = typeof input === 'string' ? input : (input && input.url) || '';

    if (/\/balance/.test(url) && !/simulator/.test(url)) {
      var bal = getBalance();
      var payload = { pkt: bal, price: bal, PLN: bal };
      return Promise.resolve(new Response(JSON.stringify(payload), {
        status: 200, headers: { 'Content-Type': 'application/json' }
      }));
    }

    if (/\/game\/cases\/open/.test(url)) {
      return (function () {
        var body = {};
        try { body = JSON.parse((init && init.body) || '{}'); } catch (e) {}
        var count = parseInt(body.count, 10) || 1;
        var caseData = window.__case || {};
        var items = caseData.items || [];
        var price = parseFloat(caseData.price) || 0;
        var wonItems = [];
        for (var k = 0; k < count; k++) {
          var won = weightedDraw(items);
          var lid = nextLoserId();
          wonItems.push(Object.assign({}, won, { loser_id: lid, id_loser: lid }));
          setBalance(getBalance() - price);
        }
        return Promise.resolve(new Response(JSON.stringify({
          status: true, data: wonItems
        }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
      })();
    }

    if (/\/skins\/Control\/sell\//.test(url)) {
      var itemId = url.replace(/.*\/sell\//, '');
      var allItems = (window.__case && window.__case.items) || [];
      var item = allItems.find(function (it) {
        return String(it.loser_id) === itemId || String(it.id) === itemId;
      });
      if (item) setBalance(getBalance() + parseFloat(item.price || 0));
      return Promise.resolve(new Response(JSON.stringify({ status: true }), {
        status: 200, headers: { 'Content-Type': 'application/json' }
      }));
    }

    if (/\/skins\/Control\/sell_all/.test(url)) {
      var wonNow = (window.__case && window.__case._lastWon) || [];
      var total = wonNow.reduce(function (s, it) { return s + parseFloat(it.price || 0); }, 0);
      setBalance(getBalance() + total);
      return Promise.resolve(new Response(JSON.stringify({ status: true }), {
        status: 200, headers: { 'Content-Type': 'application/json' }
      }));
    }

    if (_origFetch) return _origFetch(input, init);
    return Promise.reject(new Error('fetch not available'));
  };

  // ── jQuery balance hook ─────────────────────────────────────────────────────
  function hookJqueryAjax() {
    if (!window.$ || !window.$.ajaxPrefilter) return false;
    window.$.ajaxPrefilter(function (options, originalOptions, jqXHR) {
      if (/\/balance/.test(options.url) && !/simulator/.test(options.url)) {
        var bal = getBalance();
        var payload = JSON.stringify({ pkt: bal, price: bal, PLN: bal, coin: 0 });
        jqXHR.abort();
        var cb = options.success || originalOptions.success;
        if (typeof cb === 'function') setTimeout(function () { cb(payload, 'success', {}); }, 0);
      }
    });
    return true;
  }

  // ── Header swap ─────────────────────────────────────────────────────────────
  function swapHeaderToLoggedIn() {
    document.querySelectorAll('[data-micromodal-trigger="confirm-login-modal"]').forEach(function (el) {
      el.style.display = 'none';
    });
    var bal = getBalance();
    if (!document.getElementById('sim-balance-display')) {
      var div = document.createElement('div');
      div.id = 'sim-balance-display';
      div.style.cssText = 'display:flex;align-items:center;gap:8px;margin-left:16px;color:#f0c040;font-weight:bold;font-size:14px;font-family:sans-serif;';
      div.innerHTML = '<span>Balance:</span><span data-sim-bal>' + bal.toFixed(2) + '</span><span>PLN</span>';
      var header = document.querySelector('header') || document.body;
      header.appendChild(div);
    }
  }

  // Start observer immediately so inline body <img> tags are caught during parsing.
  // document.body doesn't exist yet so observe the root element.
  startImageObserver();

  // ── Boot ────────────────────────────────────────────────────────────────────
  window.addEventListener('DOMContentLoaded', function () {
    window.LOGIN = 1;
    hookJqueryAjax();
    window.balance = function () { refreshBalanceUI(); };
    swapHeaderToLoggedIn();
    refreshBalanceUI();
    patchAllImages(); // sweep any imgs the observer missed
  });
})();
