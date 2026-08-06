# Image Recovery — Residue Report (Phase 3)

Final accounting for roadmap S-13, all three phases. States what got recovered, what didn't,
and why — honestly, not rounded up. Counts below are reconciled directly against
`manifest.json` (re-run at the time of writing) and the filesystem, not estimated.

## Summary

| Class | Missing (Phase 1 baseline) | Recovered | Still missing | Recovery rate |
| --- | --- | --- | --- | --- |
| Skin icons (`csgo_icons/`) | 196 | **196** | **0** | 100% |
| Game covers (`images/games/`) | 152 (see note) | 114 | 42 | ~73% |
| Chrome assets (page backgrounds/gloss) | 6 | 0 | 6 | 0% |

Game covers are Phase 2's own closed-out work, included here only for a complete picture — see
`unresolved-covers.md` for that class's detail and `plan.md` Progress 2.1–2.9 for how it was
verified. The manifest's *current* "missing" figure for covers reads 42 (down from the
152-vs-42 discrepancy — see Phase 1/2 progress notes: the true structurally-scoped baseline was
196 icons + 152 covers = 348 per `gap-report.md`; the corrupt-on-disk-repair pass folded a few
more in). Nothing in Phase 3 touched game-cover files.

## Skin icons: 196 of 196 recovered (0 residue)

Every one of the 196 skin icons Phase 1's manifest flagged missing (`assetClass: "skin-icon"`,
`onDisk: false`) is now on disk at its manifest `targetPath`, content-verified before write
(real PNG decode, plausible dimensions, non-degenerate byte size).

Recovery source breakdown (from `provenance.json`):

| Source | Count | What it means |
| --- | --- | --- |
| Steam Community Market search (exact `hash_name` match) | 189 | The primary path: reconstructed `<fullTitle> (<wear>)`, searched Steam's public unauthenticated `market/search/render` endpoint, accepted only a byte-exact `hash_name` match. |
| Steam Community Market **listing page** (fallback) | 7 | See "A genuine platform quirk, not a naming bug" below. |
| Wayback Machine | 0 | Not needed — every entry resolved via Steam. |

No entry needed a human "needs-review" escalation. No entry was written from a fuzzy/loose
title match — every accepted match was either a byte-exact Steam market hash-name equality, or
(for the listing-page fallback) an exact `<title>` match confirming the listing genuinely
exists under that precise hash name.

### A genuine platform quirk, not a naming bug

7 items — several of them among CS2's most recognizable skins (`AWP | Dragon Lore`,
`AK-47 | Wild Lotus`, `AWP | Gungnir`, plus 4 gloves/knives) — returned **zero** results from
Steam's market *search* endpoint at every wear tried, including wears outside what the manifest
recorded. Direct verification (`curl` against `steamcommunity.com/market/listings/730/...`)
confirmed these items are real and their direct listing page resolves fine (HTTP 200, a real
icon embedded in the page) — Steam's search index simply excludes them, a known Valve behaviour
for certain high-value/low-liquidity items. The fetcher's second-tier fallback
(`fetchSteamListingIcon` in `scripts/fetch-skin-icons.js`) hits the listing page directly and
only accepts a result when the page's own `<title>` exactly matches
`"<pattern name> - Steam Community Market"` — verified against a deliberately-fabricated fake
hash name first, which correctly returns a generic, icon-less `"Market Item - Steam Community
Market"` page, so this path cannot silently accept a nonexistent item.

### One title-language bug caught and fixed mid-run

`M4A4 | 龍王` — the manifest's `fullTitle` carried keydrop's own Chinese localization of this
pattern's name instead of the English name Steam's market uses. This surfaced as a real
resolution failure (0/2 search results exact-matched), not a silent wrong-skin write. The
archive's *own* data corroborated the fix internally: `gap-report.md` (Phase 1) had already
documented that this exact item's `topDrops` rows carry a corrupted `condition` field
containing the literal substring `"Dragon King) (Field-Tested"` alongside the Chinese
`subtitle` "龍王" — i.e. keydrop's own scrape has the English name sitting right next to the
Chinese one for the same item. A live Steam market query confirmed the actual canonical
`hash_name` keeps *both*: `"M4A4 | 龍王 (Dragon King) (<wear>)"`. A one-entry, tightly-scoped
override (`KNOWN_TITLE_OVERRIDES` in `scripts/fetch-skin-icons.js`) resolves exactly this title
and nothing else — no general Chinese-to-English transliteration was added. Visually confirmed
correct in sampling (below): the recovered icon is the well-known blue/white dragon M4A4 skin.

## Chrome assets: 0 of 6 recovered (residue: all 6, staying on the F-03 placeholder)

| Asset | Original URL | Result |
| --- | --- | --- |
| `loser-bg.jpg` | `key-drop.com/web/KD/static/images/loser-bg.jpg` | Not recovered — Wayback `429 Too Many Requests` on every retry |
| `upgrader-blue.png` | `key-drop.com/uploads/skins/upgrader-blue.png` | Not recovered — `429` |
| `upgrader-pink.png` | `key-drop.com/uploads/skins/upgrader-pink.png` | Not recovered — `429` |
| `upgrader-red.png` | `key-drop.com/uploads/skins/upgrader-red.png` | Not recovered — `429` |
| `upgrader-violet.png` | `key-drop.com/uploads/skins/upgrader-violet.png` | Not recovered — `429` |
| `svgs/pattern.svg` | `key-drop.com/web/KD/static/svgs/pattern.svg` | Not recovered — request aborted after repeated `429`s |

`scripts/fetch-chrome-assets.js` made a genuine attempt at each, with exponential backoff (up
to 64s) and multiple retries per asset. The Wayback Machine's `archive.org/wayback/available`
endpoint returned `429` on essentially every request during this run — plausibly because this
same IP had already spent a large request budget against Wayback earlier in Phase 2 and
Phase 3's own skin-icon fallback pass, within the same day. This is exactly the "try once,
best-effort" case the plan anticipated (`plan.md`: "Anything not recovered stays exactly as-is
— this is a try once best-effort, not a hard requirement"). All 6 assets remain on
`offline-asset-integrity` (F-03)'s existing rarity-toned SVG placeholders, which were always the
permanent fallback for this residue regardless of outcome here. The script is idempotent and
can simply be re-run later (outside this phase) if a lower-traffic Wayback window is wanted —
no code change needed, and `simulator.js`'s `ABSENT_ASSET_PLACEHOLDERS` map would only be
repointed for whichever specific filenames a future run actually recovers.

## Visual sampling (Success Criterion 3.8)

13 recovered icons (exceeds the required 10) were read and visually compared against their
`fullTitle` + wear by direct image inspection:

| Item | Wear | Source | Visual match |
| --- | --- | --- | --- |
| AWP \| Gungnir | Well-Worn | listing page | Correct — ornate blue/gold Norse-styled AWP |
| ★ Sport Gloves \| Hedge Maze | Battle-Scarred | listing page | Correct — green/gray maze-camo gloves |
| ★ Butterfly Knife \| Slaughter | Field-Tested | listing page | Correct — red/black blood-pattern blade |
| AK-47 \| Hydroponic | Battle-Scarred | listing page | Correct — green plant/vine AK |
| ★ Specialist Gloves \| Crimson Kimono | Battle-Scarred | listing page | Correct — dark gloves, crimson kimono trim |
| AWP \| Dragon Lore | Field-Tested | listing page | Correct — the iconic gold dragon AWP |
| AK-47 \| Wild Lotus | Battle-Scarred | listing page | Correct — green AK, pink/red lotus pattern |
| M4A4 \| 龍王 (Dragon King) | Field-Tested | search (title-fix) | Correct — blue/white dragon M4A4 |
| MP9 \| Stained Glass | Well-Worn | search | Correct — mosaic stained-glass pattern |
| ★ M9 Bayonet \| Blue Steel | Battle-Scarred | search | Correct — worn gunmetal blade (Blue Steel fades to near-black at BS, consistent with this wear) |
| Galil AR \| Rocket Pop | Battle-Scarred | search | Correct — red/white/blue popsicle theme |
| ★ Butterfly Knife \| Forest DDPAT | Well-Worn | search | Correct — green/tan digital camo |
| P2000 \| Oceanic | Battle-Scarred | search | Correct — blue wave/splatter pistol skin |

No wrong-skin matches found. No bugs surfaced during this sampling pass beyond the one already
caught and fixed *during* the fetch run itself (the M4A4 Chinese-title case above), which was
resolved before this sampling was performed.

## Browser check (Success Criterion 3.9)

`en/skins/category/knives.html` was chosen because it had the most recovered icons of any
single page (65). Loaded via the local dev server and inspected directly (screenshots, DOM
scroll-through, console, network):

- The case-open carousel and the full "Cases Contents" grid (~80+ items scrolled through) show
  real, distinct artwork throughout — no rarity-coloured placeholder cards were seen anywhere
  on the page.
- Zero console errors.
- The only `key-drop.com`-hosted network activity observed was the pre-existing, already-known
  "escaping request" pattern documented in `tests/browser/fidelity.spec.js` (a raw `<img src>`
  briefly requests the original CDN URL before `simulator.js`'s rewrite swaps it, then sits
  pending rather than firing `requestfailed` — the exact behaviour that test file's own comments
  describe and route around) plus one unrelated `key-drop.com/en/Help/new_message` 503 from a
  live-chat widget, not an image path. Neither is a regression introduced by this phase.

## Honesty check (Success Criterion 3.10)

- Skin icons: residue is genuinely zero — `unresolved-skins.md` lists no rows.
- Chrome assets: residue is all 6, and the report above states the exact, verifiable reason
  (`429` rate limiting on Wayback's availability endpoint) rather than a vague "couldn't find
  it." Nothing here was quietly written as "good enough."
- Game covers: unchanged from Phase 2's own already-reviewed 42-item residue in
  `unresolved-covers.md` — restated here for a complete picture, not re-litigated.

## Files

- `scripts/fetch-skin-icons.js` — the skin-icon fetcher (Steam search → Steam listing-page
  fallback → Wayback fallback), resumable and idempotent.
- `scripts/fetch-chrome-assets.js` — the chrome-asset backstop (Wayback-only, 6 fixed targets),
  resumable and idempotent; repoints `simulator.js`'s `ABSENT_ASSET_PLACEHOLDERS` map in place
  for whichever filenames it recovers.
- `context/changes/image-recovery/provenance.json` — source URL + sha256 + dimensions per
  recovered file (skin icons and game covers share this file; chrome assets record under a
  `chrome-asset:<path>` key namespace).
- `context/changes/image-recovery/unresolved-skins.md` — empty (0 of 196).
- `context/changes/image-recovery/unresolved-covers.md` — Phase 2's own, unchanged.
- `context/changes/image-recovery/chrome-assets-result.json` — machine-readable backstop result.
