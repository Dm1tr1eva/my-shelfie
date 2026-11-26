# Design: perceived speed

## Problem

Opening a book or a page feels slow. Measured 2026-11-26.

**Production, unauthenticated requests from Germany:** Render's first request after a pause
took 22.9 s (free tier asleep). Warm, `/api/health` through the Vercel rewrite takes ~0.3 s, a
request with one Mongo query (a failed login) ~0.44 s: Render sits far from both the reader and
Atlas (17 ms from here), so every query adds ~0.14 s. Static pages come from Vercel's Frankfurt
cache in ~0.08 s; `/books/[id]` and `/series/[id]` are dynamic and run a function in `iad1`:
0.2–0.33 s warm, ~1 s cold.

**Locally** (production build, headless Chrome, 300 ms added to every API call, 200 ms to a
dynamic route's server response; medians of three):

| Step | First change | Content |
|---|---|---|
| Library → book panel | 254 ms | 1038 ms |
| Library → series | 239 ms | 661 ms |
| → Wishlist / → Home | 6–10 ms | 511–523 ms |
| Full load: library / series / book | — | 1236 / 1152 / 1336 ms |

Causes found: the panel's book and the series page wait for their own request although the
library's list already holds the same objects; the panel asks for its book twice and SWR drops
the first answer (`book-panel.tsx`, `reload` on mount); dynamic routes have no `loading.tsx`, so
a click shows nothing until the server answers; every full load waits for `/api/auth/me` before
asking for data (keys are `null` until `authenticated`); `GET /api/books` runs find, count and
series one after another.

## Out of scope

Moving Render or Vercel functions to Frankfurt and the Render plan (the author's decisions, see
Open questions), Cache Components, service workers, other endpoints.

## Scale assumptions

One reader, hundreds of books, the list capped at 500.

## Approach

1. **Show what is cached.** `useBook` and `useSeries` take `fallbackData` from the library's
   cached `/api/books` and `/api/series` (same DTOs; a series' books sorted as the server sorts
   them). The panel and the series page draw at once and refresh when their request answers.
   The panel stops asking twice: it asks again only when the address comes back to it.
2. **React to the click.** `loading.tsx` for the panel and the series route: Next prefetches
   the boundary, so a click shows the panel or the page skeleton immediately.
3. **No auth waterfall.** After a session was seen, a `localStorage` hint lets the data requests
   and the app frame start together with `/api/auth/me` on a full load.
4. **Parallel queries.** `GET /api/books` runs find and count together.

## Trade-offs accepted

- A list copy can be up to one request old; the fresh answer replaces it within one round trip.
- With the hint, an expired session sends a few `401`s (console errors) before the redirect.
- The loading shell is replaced by the real panel, which mounts a second dialog; focus lands on
  the panel twice.
- A series of a shelf past 500 books may draw partly until its own answer.

## Cost

About six client files, one server line, tests for the cached panel and series, the hint and
the single request. No dependency.

## Open questions

- Recreate the Render service in Frankfurt? Expected: ~0.3 → ~0.05 s per call, ~0.14 s → ~5 ms
  per query.
- Keep Render awake (paid instance or a scheduled ping) to remove the 23 s first request?
- Set Vercel's function region to `fra1` for the dynamic routes?
