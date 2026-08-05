# Font acquisition record — Phase 1

One-time developer step (see `plan.md` §Critical Implementation Details: "Acquiring the
fonts requires the only network access in this project"). Source URLs were taken verbatim
from the `@font-face` rules already present in `public/keydrop/css.css` before this change —
these are direct, versioned hotlink URLs to individual `.ttf` files on `fonts.gstatic.com`,
not the Google Fonts CSS API, so no version drift is possible between what was declared and
what was fetched.

Both families are licensed under the SIL Open Font License, which permits bundling.

Acquired 2026-08-05 via `curl` (HTTP 200 for all 10; verified with `file(1)` afterwards —
each output is genuine TrueType font data carrying the expected family/weight name and
copyright string).

Format: `.ttf` / `format('truetype')` was kept as-is rather than converted to `.woff2`.
The existing `css.css` rules already used `format('truetype')` against known-good, exact
URLs; fetching those directly is a straightforward 1:1 mirror. Producing `.woff2` would
require going through the Google Fonts CSS API (which needs a modern-browser `User-Agent`
to receive woff2 variants) and accepting a version that may not byte-match what the mirror's
`css.css` was already declaring. `.ttf` was chosen for a verifiable, exact acquisition;
nothing about the plan's success criteria requires `.woff2` specifically — only that every
`@font-face` `src` resolves locally, which it does.

## Cairo (SIL OFL)

| Weight | Source URL | Local file |
| --- | --- | --- |
| 300 | https://fonts.gstatic.com/s/cairo/v10/SLXLc1nY6HkvalqKbI6F59M.ttf | `public/keydrop/web/KD/static/fonts/cairo-300.ttf` |
| 400 | https://fonts.gstatic.com/s/cairo/v10/SLXGc1nY6HkvalIvTp4.ttf | `public/keydrop/web/KD/static/fonts/cairo-400.ttf` |
| 600 | https://fonts.gstatic.com/s/cairo/v10/SLXLc1nY6Hkvalr-ao6F59M.ttf | `public/keydrop/web/KD/static/fonts/cairo-600.ttf` |
| 700 | https://fonts.gstatic.com/s/cairo/v10/SLXLc1nY6Hkvalqaa46F59M.ttf | `public/keydrop/web/KD/static/fonts/cairo-700.ttf` |

## Catamaran (SIL OFL)

| Weight | Source URL | Local file |
| --- | --- | --- |
| 300 | https://fonts.gstatic.com/s/catamaran/v8/o-0bIpQoyXQa2RxT7-5B6Ryxs2E_6n1iPCbd5aDdvg.ttf | `public/keydrop/web/KD/static/fonts/catamaran-300.ttf` |
| 400 | https://fonts.gstatic.com/s/catamaran/v8/o-0bIpQoyXQa2RxT7-5B6Ryxs2E_6n1iPHjd5aDdvg.ttf | `public/keydrop/web/KD/static/fonts/catamaran-400.ttf` |
| 500 | https://fonts.gstatic.com/s/catamaran/v8/o-0bIpQoyXQa2RxT7-5B6Ryxs2E_6n1iPErd5aDdvg.ttf | `public/keydrop/web/KD/static/fonts/catamaran-500.ttf` |
| 600 | https://fonts.gstatic.com/s/catamaran/v8/o-0bIpQoyXQa2RxT7-5B6Ryxs2E_6n1iPKba5aDdvg.ttf | `public/keydrop/web/KD/static/fonts/catamaran-600.ttf` |
| 700 | https://fonts.gstatic.com/s/catamaran/v8/o-0bIpQoyXQa2RxT7-5B6Ryxs2E_6n1iPJ_a5aDdvg.ttf | `public/keydrop/web/KD/static/fonts/catamaran-700.ttf` |
| 800 | https://fonts.gstatic.com/s/catamaran/v8/o-0bIpQoyXQa2RxT7-5B6Ryxs2E_6n1iPPja5aDdvg.ttf | `public/keydrop/web/KD/static/fonts/catamaran-800.ttf` |

## Reproducing this step

```bash
cd public/keydrop/web/KD/static/fonts
curl -sS -o cairo-300.ttf       https://fonts.gstatic.com/s/cairo/v10/SLXLc1nY6HkvalqKbI6F59M.ttf
curl -sS -o cairo-400.ttf       https://fonts.gstatic.com/s/cairo/v10/SLXGc1nY6HkvalIvTp4.ttf
curl -sS -o cairo-600.ttf       https://fonts.gstatic.com/s/cairo/v10/SLXLc1nY6Hkvalr-ao6F59M.ttf
curl -sS -o cairo-700.ttf       https://fonts.gstatic.com/s/cairo/v10/SLXLc1nY6Hkvalqaa46F59M.ttf
curl -sS -o catamaran-300.ttf   https://fonts.gstatic.com/s/catamaran/v8/o-0bIpQoyXQa2RxT7-5B6Ryxs2E_6n1iPCbd5aDdvg.ttf
curl -sS -o catamaran-400.ttf   https://fonts.gstatic.com/s/catamaran/v8/o-0bIpQoyXQa2RxT7-5B6Ryxs2E_6n1iPHjd5aDdvg.ttf
curl -sS -o catamaran-500.ttf   https://fonts.gstatic.com/s/catamaran/v8/o-0bIpQoyXQa2RxT7-5B6Ryxs2E_6n1iPErd5aDdvg.ttf
curl -sS -o catamaran-600.ttf   https://fonts.gstatic.com/s/catamaran/v8/o-0bIpQoyXQa2RxT7-5B6Ryxs2E_6n1iPKba5aDdvg.ttf
curl -sS -o catamaran-700.ttf   https://fonts.gstatic.com/s/catamaran/v8/o-0bIpQoyXQa2RxT7-5B6Ryxs2E_6n1iPJ_a5aDdvg.ttf
curl -sS -o catamaran-800.ttf   https://fonts.gstatic.com/s/catamaran/v8/o-0bIpQoyXQa2RxT7-5B6Ryxs2E_6n1iPPja5aDdvg.ttf
```
