---
date: 2026-08-04
researcher: Claude (Opus 5)
git_commit: 5354dc8
branch: main
repository: free-key-drop.github.io
topic: "Why the live-drop ticker is frozen and what would drive it locally"
tags: [research, codebase, livedrop, socket, fidelity]
status: complete
last_updated: 2026-08-04
last_updated_by: Claude (Opus 5)
---

# Research: Live-drop ticker (S-09)

## Research Question

The ticker across the top of every page shows frozen rows and implausible timestamps. What drives it, and can it be fed locally?

## Summary

The ticker is seeded from HTML and then driven by a websocket that is dead. Both halves are visible on every page in the archive, making this the most widespread remaining break in the 1:1 illusion — and it is also one of the cheapest to fix, because both the data shape and the injection point are fully specified in the page.

## Detailed Findings

### Two data paths, one dead

`window.__livedrop` carries seed rows inline:

```js
__livedrop = {
  bestDrops: [
    { Id: 7788146,
      Profile_link: "76561199172735568",
      Bg: "3",
      Case_image: "https://key-drop.com/uploads/skins/6.jpg",
      Case_name: "MILSPEC",
      Data_unix: "1625981220",
      Percent: "",
      Product_image: "/csgo_icons/fb/fb24b0b8fafec89ce990a2fd8a934277.png",
      … } , … ]
}
```

`window.__livedropSocket` supplies the live half:

```js
__livedropSocket = {
  init:   function () { window.__socket = window.__socket || io('https://key-drop.io:3001', …) },
  invoke: function (send) {
    window.__socket.on('drop', throttle((data) => send({ type: 'ADD_ITEMS', data }), 100))
    return function () { window.__socket.off('drop') }
  }
}
```

The contract is unusually clean: **the socket's only job is to call `send({ type: 'ADD_ITEMS', data })`.** Replacing `__livedropSocket.invoke` with a local generator that emits the same message shape drives the ticker without touching the bundle.

### The socket target is dead and ubiquitous

`io('https://key-drop.io:3001')` appears **222 times across `en/`**. It is used for the ticker's `drop` events and, separately, for a `stats` event feeding the online-user and case-count figures. Offline, every one of these connection attempts fails.

### Timestamps are the visible symptom

Seed rows carry `Data_unix` values from 2021. Rendered as relative times against today's clock, they produce the "2,664,577 min. ago" text visible on every page — the clearest single tell that the site is a frozen copy.

### Local data is abundant

The 2635 items across 101 drop tables carry everything a ticker row needs: product image, rarity `color`, price, and the case they belong to. Case box images live in `uploads/skins/` (87 files), matching the `Case_image` field's shape.

### Related but separate

The same socket carries a `stats` event (`ilosc_skrzynek_otwartych`, `ilosc_upgrade`, `kontrakty`, `users`, `online_user`) bound to `.s-users`, `.s-kontrakty`, `.s-upgrade` elements. The upgrader page uses this too. Stubbing it is adjacent work and naturally belongs with this slice.

## Code References

- `public/keydrop/en/category/brass.html` — `__livedrop` seed rows and `__livedropSocket`
- `public/keydrop/web/KD/jsm/livedrop.425a1c5a286749f4eb7b.bundle.js` — the ticker bundle (15KB)
- `public/keydrop/en/skins/Upgrader.html` — the `stats` socket handler and its bound selectors
- `public/keydrop/uploads/skins/` — 87 case box images matching `Case_image`
- `context/foundation/archive-recon.md` §Interception surface

## Architecture Insights

- **The injection point is a documented function, not a bundle internal.** `__livedropSocket.invoke` is defined in page HTML, so overriding it is a supported extension rather than a patch against minified code — the lowest-risk way to drive this.
- **This is the only slice whose value is purely perceptual.** Nothing functional depends on it, but it appears above the fold on all 101 case pages plus every hub page.
- **Network hygiene naturally belongs here.** The dead socket is the largest single source of failed requests in the running site; a stub removes noise that would otherwise clutter every other slice's browser testing.

## Historical Context (from prior changes)

No prior change addressed the ticker or the socket. `context/changes/verification-harness/plan.md` notes that page-level socket failures must not fail tests — this slice removes that source of noise entirely.

## Open Questions

None. The data shape, the injection point, and the local data source are all determined.
