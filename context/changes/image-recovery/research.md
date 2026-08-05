# Research: image recovery

Measured 2026-08-05 against `public/keydrop/en/`.

## The premise that was wrong

`roadmap.md` §Parked states:

> **Recovering the 601 missing images from any source** — Why parked: the origin CDN is verifiably dead.

The origin *is* dead. But the parking decision quietly assumed the origin was the only address for those images, and for two of the three asset classes it is not. Every missing image is identified by name in data that shipped with the archive.

## What the drop tables actually carry

Each item in `__case.items` is a full record. From `en/skins/category/ak-47.html`:

```json
{
  "id": "c503c1038d4b419f61aac17f9fbd9ac2",
  "productID": 159,
  "url": "/skins/product/AK-47-Wild-Lotus",
  "fullTitle": "AK-47 | Wild Lotus",
  "title": "AK-47 ",
  "subtitle": " Wild Lotus",
  "icon": "https://cdn.key-drop.com/csgo_icons/e0/e0482832f5ac1f41a646a8a58b28abbf.png",
  "color": "red",
  "pfPercent": 0.021,
  "pf": [ { "rarity": "BS", "price": 3887.35, … } ]
}
```

`fullTitle` is the **Steam market hash name** in the exact format Steam uses, modulo the wear suffix which lives separately in `pf[].rarity`. Game-key items follow the same shape with `fullTitle` as the game's retail name and a `cover` field:

```
"fullTitle": "Cyberpunk 2077"   → cover: image.key-drop.com/games/item/2021-04-16/88c2a317….jpg
"fullTitle": "FIFA 21"          → …/542b318f….jpg
"fullTitle": "Borderlands 3"    → …/774aa410….jpg
"fullTitle": "RAGE 2"           → …/f4306b45….jpg
```

The CDN filenames are opaque hashes — useless. The titles are not.

## Measured gap

| Class | Referenced | On disk | Missing |
| --- | --- | --- | --- |
| CS:GO icons (`csgo_icons/**.png`) | 1743 distinct | 1549 | **198** |
| Game covers (`images/games/`) | 158 distinct | 6 | **152** |

785 distinct `fullTitle` values exist across the skins pages; a single title maps to several icon hashes because wear levels render differently.

**The roadmap's "601" figure does not reconcile with this.** Measured now, the item-artwork gap is 198 + 152 = **350**. The 601 in `archive-recon.md` either counts a different denominator (per-page references rather than distinct files) or bundles in the page-chrome assets that `offline-asset-integrity` (F-03) owns. Phase 1 of this change exists to settle that, because every later decision depends on the true denominator.

## Recovery routes, most to least reliable

**1. Game covers → Steam.** Titles are unambiguous retail names. Steam's public app-list endpoint maps name → appid, and store CDN paths (`…/steam/apps/<appid>/header.jpg`, `library_600x900.jpg`) serve cover art without authentication. Expect a high hit rate, with misses on non-Steam titles — `FIFA 21` is EA/Origin, and some entries are likely region or bundle SKUs rather than store apps.

**2. Skin icons → Steam economy images.** `fullTitle` + wear reconstructs the market hash name (`AK-47 | Wild Lotus (Factory New)`). Steam's market endpoints return an `icon_url` hash that resolves against the community economy image CDN. Rate-limited and occasionally unavailable, so this route needs throttling and retry, and must be resumable — 198 lookups is enough that restarting from scratch on a failure is painful.

**3. Anything else → Wayback Machine.** The original `cdn.key-drop.com` and `image.key-drop.com` URLs are known exactly, and the CDN was live for years. The availability API answers whether a snapshot exists for a given URL. This is also the only route that could recover the page-chrome assets F-03 gave up on (`loser-bg.jpg`, the four `upgrader-*.png`, `pattern.svg`) — those have no public equivalent anywhere else.

## Constraints found while measuring

- **Item records span multiple lines and are not valid standalone JSON** in the page — a line-oriented regex mapping hash → title fails silently. It failed for me on the first attempt. The manifest builder must parse the `items` array structurally.
- Icons are referenced with a cache-buster (`…png?12`); the query string is not part of the filename.
- The same icon hash recurs across many pages, so dedupe by hash before fetching or the job does an order of magnitude more work than needed.
- `topDrops` (the per-page recent-drops strip) references icons too, and is a *different* set from `items`. Both must be swept or the ticker keeps holes the case grid no longer has.

## Scope boundary

Recovered artwork is fetched once by a developer, stored in the mirror, and served locally forever after. The running simulator never fetches anything — that guarantee is F-03's, and this change must not weaken it. The material is publicly available game and item artwork, used in a personal, local, never-published simulator, consistent with the project's standing local-only decision.
