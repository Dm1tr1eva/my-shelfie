# Design: perceived speed

## Problem

Opening a book or a page feels slow. Measured 2026-11-26.

**Production, unauthenticated, from Germany:** Render's first request after a pause took 22.9 s
(free tier asleep). Warm, `/api/health` takes ~0.3 s, a failed login (one query) ~0.44 s: Render
is far from the reader and from Atlas (17 ms from here). Static pages come from Vercel's Frankfurt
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

Causes: the panel and the series page wait for their own request although the library's list
holds the same objects; the panel asks twice and SWR drops the first answer (`reload` on mount
in `book-panel.tsx`); dynamic routes lack `loading.tsx`, so a click shows nothing until the
server answers; full loads wait for `/api/auth/me` before any data; `GET /api/books` queries
one after another.

## Out of scope

Render's or Vercel's region and plan (the author's call, see Open questions), Cache
Components, service workers, other endpoints.

## Scale assumptions

One reader, hundreds of books, the list capped at 500.

## Approach

1. **Show what is cached.** `useBook` and `useSeries` take `fallbackData` from the library's
   cached `/api/books` and `/api/series` (same DTOs; the series page orders its rows itself).
   The panel and the series page draw at once and refresh when their request answers. The
   panel asks again only when the address comes back to it, not twice on opening.
2. **React to the click.** `loading.tsx` in `@panel/(.)books/[id]` (a dialog with the cached
   title and series, a skeleton and no fields), `series/[id]` (a skeleton) and an empty one in
   `@panel/series/[id]`, without which the series link still waited. Next prefetches them.
3. **Forget on sign-in and sign-out.** The SWR cache is not per reader, so `login` and `logout`
   clear it; otherwise a second account would see the first one's books as a fallback.
4. **Parallel queries.** `GET /api/books` runs find and count together.

**After** (same setup, medians of five):

| Step | First change | Content |
|---|---|---|
| Library → book panel | 27 ms | 350 ms |
| Library → series | 11 ms | 333 ms |
| Full load: library / series / book | — | 898 / 748 / 785 ms |

Wishlist and Home are unchanged; a panel opening sends one request.

## Trade-offs accepted

- A list copy can be up to one request old; a failed refresh behind it shows no error.
- The placeholder is replaced by the panel without a second slide-in; a dialog mounts twice.
- Full loads still wait for `/api/auth/me`; a `localStorage` hint would save ~0.3 s.

## Cost

Seven client files, three `loading.tsx`, one server line, eight tests.

## Review

Cut after review: the sign-in hint and a client copy of the server's sort.

## Open questions

- Recreate Render in Frankfurt? ~0.3 → ~0.05 s a call, ~0.14 s → ~5 ms a query.
- Keep Render awake (paid instance or a ping) against the 23 s first request?
- Vercel functions in `fra1` for the dynamic routes?
