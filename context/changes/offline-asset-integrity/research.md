# Research: offline asset integrity

Measured against the tree at 2026-08-04, scoped to `public/keydrop/en/` (111 pages carrying `window.__url`).

## Method

Enumerated every remaining external host reference in `en/`, grouped by path shape, then checked each base against the filesystem to separate *recoverable* (file is in the mirror, only the URL is wrong) from *absent* (file was never captured).

## Finding 1 — fonts are the largest single fidelity break

`public/keydrop/css.css` is served locally and is linked by all 111 pages:

```html
<link href="../../../css.css?family=Cairo:300,400,600,700|Catamaran:300,400,500,600,700,800&display=swap&subset=latin-ext" rel="stylesheet">
```

It contains **10 `@font-face` rules**, every one sourcing `https://fonts.gstatic.com`:

| Family | Weights |
| --- | --- |
| Cairo | 300, 400, 600, 700 |
| Catamaran | 300, 400, 500, 600, 700, 800 |

`find public/keydrop -iname '*.woff*' -o -iname '*.ttf'` returns **nothing**. There is no local copy of either family.

Consequence: offline, every page falls back to a system font. Letterforms and metrics differ from the real site on 100% of pages — the most visible possible break, and the one most likely to be dismissed as "close enough" when seen in isolation rather than side by side.

Both families are SIL Open Font License, so bundling them into the mirror is permitted.

## Finding 2 — three asset bases still point at the dead CDN

`window.__url` on every case page (measured on `en/skins/category/ak-47.html`, identical shape on all 111):

```js
window.__url = {
  sounds: '/keydrop/web/KD/static/sounds',    // localized
  icons:  '/keydrop/web/KD/static/icons.svg', // localized, file present (84KB)
  images: 'https://key-drop.com/web/KD/static/images', // LIVE CDN
  balance: '/balance'
}
```

The bundle builds runtime URLs from these via `b(name)`, which throws if a name is absent from `window.__url`. Two of four are localized; `images` is not.

Beyond `__url`, raw references remain in page markup:

| Reference | Pages | Local counterpart |
| --- | --- | --- |
| `key-drop.com/uploads/skins/*` | 111 | **present** — 87 of 91 distinct files |
| `key-drop.com/web/KD/static/icons.svg` | 8 | **present** — same file already localized in `__url` |
| `key-drop.com/web/KD/static/images/*` | 111 | mostly **absent** — see Finding 3 |
| `key-drop.com/web/KD/static/svgs/pattern.svg` | 111 | **absent** — directory does not exist |
| `key-drop.com/web/KD/static/manifest.json` | 111 | absent; PWA manifest, cosmetic |

`cdn.key-drop.com/csgo_icons/` (2339 refs) and `image.key-drop.com/games/` are **already handled** — `simulator.js:53-60` rewrites them at runtime via `localImageUrl()`, and a `MutationObserver` catches images injected later. That mechanism is the model for the rest, but it currently covers only item artwork.

## Finding 3 — some backgrounds were never captured

Of 8 distinct files referenced under `web/KD/static/images/`, **7 are absent locally**:

```
confirm-login-modal-bg.jpg   loser-bg.jpg      nav-games.jpg
nav-gold-area.jpg            nav-skins.jpg     profile-bg.png
upgrader-bg.png
```

`loser-bg.jpg` is the background of the case-opening screen itself. The 9 files that *are* present locally (`gold-coin.png`, `star-full.png`, `freegold.png`, `freemoney.png`, `star-empty.png`, `website.png`, `event/`) are a disjoint set — they are not the ones the pages ask for.

Also absent: `uploads/skins/upgrader-{blue,pink,red,violet}.png` (4 of 91), and `svgs/pattern.svg`.

These are in the same category as the 601 missing item images: the origin CDN is dead and they are unrecoverable. Unlike item art, they are *page chrome* — a missing background degrades to a flat colour rather than a broken `<img>`, so `graceful-missing-art` (S-05) does not cover them.

## Finding 4 — the sound loader prefers a format the archive lacks

`web/KD/jsm/case.889fc8cb8525e49ba5f7.bundle.js`:

```js
kt = { tick: { src: [ Tz("loser-tick.webm"), Tz("loser-tick.mp3") ], ...
```

`Tz(name)` resolves against `window.__url.sounds`, which is correctly localized. But the mirror contains only three `.mp3` files — no `.webm`:

```
web/KD/static/sounds/loser-{tick,start,end}.mp3
```

Howler.js normally advances to the next source on load error, so this likely still plays. "Likely" is the problem: nothing asserts it, and a silent spin is a fidelity failure that no state assertion detects. Note also that `en/Daily_free.html` is the only page referencing the sound files by literal path; every case page goes through `Tz`.

## What this does not cover

- The 601 missing item icons and game covers — `graceful-missing-art` (S-05).
- Whether the animation actually *runs* and the sounds actually *fire* — `verification-harness` Tier 4.
- Analytics and socket hosts (`googletagmanager`, `key-drop.io:3001`) — expected to fail offline; `livedrop-ticker` (S-09) stubs the socket.
- The 13 non-English locale folders.
