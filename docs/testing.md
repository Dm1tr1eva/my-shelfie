# Testing notes

Pitfalls that cost real debugging time here. The code carries no comments, so each one is
recorded here instead. How to run the suites is in [README.md](README.md).

## Server (`server/test/`, `node:test` against a real MongoDB)

- **Never run against the development database.** The helper
  (`test/helpers/db.js`) derives `<name>-test` from `MONGODB_URI` and refuses to start if
  `MONGODB_URI_TEST` resolves to the same database name — every collection is wiped between
  tests, and there is nothing to restore a wiped shelf from.
- **A passing test can be satisfied by the wrong output.** The logout test first looked
  green with `clearCookie()` disabled: no `Set-Cookie` meant an empty array, which became an
  empty `Cookie` header, which the `api()` helper treats as "no cookie" — and a request with
  no cookie also answers `/me` with `null`. The test now asserts `logout.setCookie.length > 0`
  before using it. Whenever a test builds its next request from a previous response, assert
  that the response actually contained what the next request needs.
- **Guard `after()` when `before()` can fail.** If the database connection fails in
  `before()`, no HTTP server exists yet; closing `undefined` throws a second, meaningless
  error that buries the real one.
- **Run several server test files with `--test-concurrency=1`.** `node --test a.test.js
  b.test.js` runs the files in parallel, and they wipe the same database under each other: a
  test fails for no reason in its own file. `npm test` already passes the flag. The files added
  for v3 (`bookDetails`, `seriesDetails`, `progress`, `yearGoal`) share their server, session
  and fixture setup through `test/helpers/app.js`; the older files keep their own copies.
- **Force a `500` by mocking a service, not the database.** `errors.test.js` replaces
  `bookService.listBooks` with `t.mock.method`, which works because controllers call
  `bookService.listBooks(...)` through the module object; a destructured import would keep the
  real function. Silence `console.error` the same way, and assert on its calls: the log line is
  the contract there.
- **A cross-user test can pass with the user filter gone.** In `stats.test.js`, Bob's progress
  entries point at Bob's books, which Alice's stats drop as orphans, so removing `userId` from
  `progressRepository.findAllForUser` changed nothing. The test now also inserts an entry of
  Bob's that points at Alice's book. When the code joins one user's data to another collection,
  make the foreign record point at the caller's data, or the join hides the leak.
- **A sum can hide a wrong term.** The first percent-only-entry test summed to the same total
  with the fallback replaced by 0 (30 + 120 and 0 + 150). Put the case under test where a wrong
  value changes the result, and break it to check.
- **A tie-break needs input in the opposite order.** A sort's second key (genres by name,
  books without progress by age, the series cover by number) passed with the key removed while
  the fixtures were already in the expected order: `Array.prototype.sort` is stable. Feed the
  tied items in reverse; the same goes for a date rule checked only on days where the wrong
  rule agrees (the quote by day of month matched the day number from 26 to 29 November, and
  differs across 31 January → 1 February).
- **Home stats are tested at two levels.** `homeStats.test.js` drives the pure builder with a
  fixed `now` (year edges, weeks left, the quote's day); `stats.test.js` goes through HTTP and
  the database (isolation, query validation, documents saved before v3). The HTTP tests cannot
  fix the clock, so they use the current year and ranges rather than exact `weeksLeft`.
- **No test may reach the model.** `seriesLookup.test.js` replaces
  `seriesLookupProvider.lookUpSeries` in a `beforeEach` with a function that throws, so a test
  that forgets to say what the model answers fails instead of spending money; each test then
  mocks it with its answer. The adapter's own tests pass a fake client object to
  `createAnthropicAdapter`, and the one test of the real client stubs `globalThis.fetch` before
  creating it (the SDK takes `fetch` when it is constructed).
- **`ANTHROPIC_BASE_URL` in the environment would redirect the SDK, key included.** Shells
  started by Claude Code set it, so a value pointing elsewhere would send the series lookup key
  there. The adapter passes `baseURL` explicitly; a test sets the variable and checks where the
  request goes.
- **A test nobody has seen fail is a guess.** Break the behaviour it covers (remove the
  ownership filter, drop `.strict()`, restore the old `401`) and confirm exactly that test
  goes red.
- **A precedence rule needs both orders in its test.** The wishlist's "an owned copy wins a
  shared number" first had the wanted copy listed before the owned one, so a mutant where the
  last book simply wins stayed green (2026-11-26). The test now holds one pair in each order.
- **Break a transaction with the database, not a mock.** The series delete test sets a
  collection validator (`collMod` on `books`) that refuses to unlink one book, so the write
  fails after the series was deleted; it checks that both survive. It runs with the refused
  book first and last: when it comes first, a `bulkWrite` outside the session writes nothing
  either, so one order alone passes with the session missing (review, 2026-11-26). The validator outlives
  `clearTestDb`, which only empties collections, so the test removes it in `finally`. A mocked
  repository would skip the session, which is the thing under test.

## Client (`client/**/*.test.tsx`, Vitest + Testing Library, `fetch` mocked)

- **Leaving for another page goes through `browser.open`** (`client/lib/return-to.ts`). jsdom's
  `window.location` cannot be replaced or spied on (`location.assign` is non-configurable), so
  the sign-in and sign-up tests spy on `browser.open` instead and assert the address it got.
  The seam's own one-line body, `window.location.assign(url)`, is not covered by any test; the
  live check after touching sign-in covers it.

- **A message key named `other` turns its group into a plural.** `Localized<T>` treats any
  object with an `other` key as plural forms, so `add.place.other` ("Another series") made the
  Russian and Ukrainian `place` groups fail to type-check as if `few` and `many` were missing.
  Name such a key otherwise (`another`).
- **The Add a book window's tests use the real save and undo against a fake API.** The fake in
  `components/add/add-book-modal.test.tsx` answers creates with ids it makes up and can fail the
  n-th book (`failBookAt`) to prove the rollback; to test Undo on a new series' page the test
  sets `window.history` to that path first, because the window reads `location.pathname`.
  `failDeletes` / `failDeleteOf` make the rollback or Undo fail too. `mockApi` rejects with an
  `AbortError` when the request's `signal` aborts, as `fetch` does; a reply marked `late: true`
  ignores the signal, to prove that an answer arriving after a cancel is dropped.
- **Speed is measured in a real browser, not in the app's hidden pane.** A hidden browser pane
  runs as a background page: `IntersectionObserver` never fires, so Next prefetches nothing and
  every navigation looks ~250 ms slower than it is. The perceived-speed numbers come from a
  production build driven by headless Chrome over the DevTools protocol, with a proxy adding
  production-like delays (see the design doc).
- **Mount the panel after sign-in, as the app does.** Rendered inside a fresh `AuthProvider`,
  `BookPanel` mounts while the session check is still running, so `useBook`'s key is `null` and
  the panel's "ask again when the address comes back" effect has nothing to reload on its first
  run; a test written that way stayed green with the `shown` guard removed. The panel in the app
  opens for a signed-in reader, so `asks for a book that is not in the cached list only once`
  renders it once `useAuth().status` is `authenticated`, and two requests turn it red.
- **SWR waits a frame before revalidating data it already has.** With cached or `fallbackData`
  data, a hook's first request goes out on the next animation frame; without data it goes out at
  once. A change saved within that frame is overwritten when the request that starts after it
  answers, and a test can click that fast while a reader cannot; a request already running when
  the change is made has its answer dropped by SWR, so a later click is safe. The
  cached-panel tests click once the panel's own `GET` has started (`waitForOwnRequest`). The
  series page drawn from the library's lists shows its heading before that frame, so its test
  waits for `/api/series/<id>` to go out instead of expecting it with the heading (it failed 2
  runs in 20 that way).
- **`dedupingInterval: 0` adds requests that the app does not send.** A component that mounts
  later with the same key revalidates on its next frame, even when the first request has just
  answered. `refreshes the library under the panel after a save` counts list requests, so it
  renders with SWR's default deduping instead of waiting a fixed time; with `0`, the panel's own
  `useBooks` added a request after the count began (3 instead of 2, one run in five).

- **A date rule needs a time zone where it can fail.** `localDate` passed with `toISOString`
  on a machine in UTC; `lib/stats.test.ts` sets `process.env.TZ` to a zone on each side of UTC
  inside the test, so it fails wherever it runs.
- **jsdom keeps `pointerType`.** `fireEvent.pointerEnter(el, { pointerType: "touch" })` reaches
  the handler with that type, so "hover opens only for a mouse" is testable; the month-card test
  saw it fail when the check was removed.
- **`swr`'s `isLoading` is ambiguous.** It is `false` both while the key is still `null`
  (session not checked yet, nothing fetched) and after real data has arrived, so
  `waitFor(() => isLoading === false)` can pass before anything loaded. Render `useAuth()`
  and `useBooks()` together and wait on `auth.status` first.
- **`swr` keeps its cache at module level**, shared by every `useSWR` call in the process.
  Two tests using the same key (`/api/books?limit=100`) otherwise see each other's cached
  response. Wrap every render in `<SWRConfig value={{ provider: () => new Map() }}>`. The
  hooks that mutate through `useSWRConfig().mutate` then act on that same isolated cache.
- **Expected errors are noisy.** The test that renders `useAuth()` outside its provider
  silences `console.error` for that one render, because React logs the thrown error.
- **Mocked `fetch` cannot prove a real cross-origin cookie round trip.** After touching auth
  or CORS, check once by hand in a browser: register, reload the page and stay signed in,
  log out, visit `/dashboard` signed out and get redirected.

- **The server/client module boundary is checked by a test, not by jsdom.** Testing Library
  renders everything in one environment, so a server component that reads a constant from a
  `"use client"` module passes there and fails in Next (`LINK_LANGUAGES.find is not a
  function` on the home page, 2026-10-13). `client/app/server-boundary.test.ts` walks the
  imports of every `page.tsx` and `layout.tsx` and fails when code a server component runs
  reads a value from a client module in `lib/`; such shared constants live in
  `lib/catalogue-constants.ts`, which has no directive.

- **A catch-all in a parallel slot swallows 404s.** `app/@panel/[...rest]/page.tsx`, as the Next
  guide suggests for closing a modal, made `/nonexistent` answer `200` (2026-11-26). Neither
  Vitest nor `next dev` showed it; `next build` listed a `/[...rest]` route, and `curl` against
  `next start` gave the status. After touching route files, check an unknown address that way.

- **A parallel slot keeps its last page.** Leaving the book panel through a link left `@panel`
  on the intercepted book, and a later link to that same book did nothing at all, not even
  change the address; Back and Forward reused the mounted panel, so its SWR data was not asked
  for again (2026-11-26, Next 16.4.5, found only in a browser). Vitest cannot run interception:
  check route files with `next build` and `next start`, on `127.0.0.1`, since other sessions
  share the `localhost` cookie and `next dev` refuses `127.0.0.1` without `allowedDevOrigins`.

- **A save can outlive its test.** The panel's tests answer `PATCH` after 30 ms, as a real server
  would not answer at once; a test that ended right after a click left the answer in flight,
  and once `fetch` was unstubbed it failed into an unmounted SWR cache (an unhandled
  `TypeError`, 2026-11-26). Their `afterEach` waits 80 ms before unstubbing.

- **The book panel closes asynchronously.** Closing first waits for unsaved text, so a test that
  presses Escape and asserts at once that `router.back` was *not* called passes even when the
  panel is about to close. Three such tests stayed green under a mutation (2026-11-26); they
  now wait a few milliseconds before that assertion.

- **A loading state can be gone before the assertion.** `findByText("Loading the book…")`
  resolved with the skeleton, and by the next line the mocked `fetch` had answered and the
  skeleton was detached, so `toBeInTheDocument()` failed (2026-11-26). Hold the response with the
  helper's `wait` promise, assert the loading state, then release it.

- **`findByRole` can match the wrong state.** While the session check runs, `AppFrame` shows
  the public header, and its logo already links to `/`. A test for the signed-in logo that
  only awaited `findByRole("link", { name: "my-shelfie" })` passed on the old code (2026-10-15).
  Before asserting on an element both shells share, wait for something only the state under
  test has — here the Wishlist link of the signed-in nav — and only then look at the shared one.

- **jsdom has no CSS animations.** Nothing loads `globals.css`, so `getComputedStyle` reports no
  `animationName` and `useExit` closes a drawer, dialog, popover or toast at once: every test
  that presses × or Escape keeps passing without waiting. To test the animated path, stub
  `getComputedStyle` to report an animation and finish it by hand. jsdom has no
  `AnimationEvent` either, so React listens for the prefixed `webkitAnimationEnd`, not
  `animationend`: `fireEvent.animationEnd` does nothing there (2026-11-26).
