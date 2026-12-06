# my-shelfie — project roadmap

A tracker for books read, with a personal dashboard, manual (and later auto-filled) book
cards, a public home page, and an AI chat (Gemini) for finding books and information about
them.

**Project goal:** a learning pet project for a deep dive into React/Next.js, Node/Express and
MongoDB, aimed at a portfolio. Functionality is added stage by stage; the plan is adjusted as
work proceeds.

## Stack

- **Backend:** Node.js + Express, plain JS (TypeScript — a possible migration later, as its
  own stage)
- **Frontend:** Next.js (App Router) + TypeScript + Tailwind
- **Database:** MongoDB (Atlas) + Mongoose
- **Repository layout:** a monorepo, `/server` and `/client` folders in one git repository
- **AI:** series lookup through Claude Haiku 5.5 with web search, behind a swappable adapter
  (2026-11-26); the chat provider is not chosen yet. Requests go through the backend, the key
  never reaches the frontend

## Current focus — library, wishlist and series (submission by 2026-10-17)

Decided 2026-10-11. The app's main job changes from tracking reading to being the author's
catalogue: the paper books she owns plus a wishlist organised by series, replacing a Notion
table. Reading progress and stats stay, as secondary. Design:
[designs/library-and-wishlist.md](designs/library-and-wishlist.md). The course deadline is
2026-10-21; the submission goes in by 2026-10-17 to leave room for the mentor's corrections.

Decisions:

- **Thinking in series.** A book belongs to a series with a number, or is a standalone book.
  A series is `ongoing`, `complete` or `unknown`, with a free note ("book 7 delayed").
- **Ownership is separate from reading status:** "My library" (owned) and "Wishlist" (wanted).
- **Genres and tropes as free text** with suggestions from the user's own; the twelve genres
  below are only the defaults offered first (custom genres since 2026-11-05, see
  [designs/custom-genres.md](designs/custom-genres.md)).
  Proposed genres, to confirm: Fantasy, Romantasy, Romance, Science fiction, Mystery &
  thriller, Horror, Historical fiction, Contemporary fiction, Classics, Young adult,
  Non-fiction, Poetry.
- **Shop links are added by hand**, marked RU, UK, EN or other. Nothing is read from shops'
  sites: their terms generally forbid it, and it breaks whenever a site changes.
- **The annotation is optional and the author's own text** — Google's description cannot be
  stored.
- **No Firebase** for the submission; revisit only after the mentor's review.
- **"Next to buy"** — for every series of which she owns at least one book, all its wanted
  books, gaps (a wanted number below her highest owned number) first, then the rest in series
  order, then standalone wishlist books; with filters and an "I bought it" action — is the
  feature the README presents as the algorithm. No priority star.
- **The design handoff** is in [design/](design/) (tokens, components, decisions and 39 HTML
  mockups at 375, 768 and 1440). Where it and an older decision disagree, the handoff wins.
- **Light theme only** for the submission: the header switch goes, the dark theme returns
  later with its own design.
- **Series size and add-flow fixes**, 2026-10-13 — [designs/series-size-and-add-flow.md](designs/series-size-and-add-flow.md):
  an optional "books in the series" count (so "own 2 of 5" and the missing numbers are real),
  search as you type, "Save details" creates the typed series, a number never without a series.
- **No Google sign-in** for now: email and password only, and the privacy text says only what
  is true.

In order:

1. ✅ Data model and API, 2026-10-11 — `Series`, and on `Book` ownership, series and number,
   genres, tropes, links, notes, annotation; `/api/series`, `/api/next-to-buy`,
   `/api/tropes`; 82 server tests. Existing books read as owned with no migration.
   [features/series.md](features/series.md)
2. 🟨 Screens, from the handoff in [design/](design/), in three waves (A and B pushed 2026-10-13, C
   written and tested 2026-10-13):
   - ✅ **A, by 10-14 — the core path:** tokens and light-only, the shell (navy nav bar from
     768, tab bar below), Library (tabs, series groups, gap tiles, grid and list, search,
     stats), Book page, Add a book (both steps), Next to buy
   - ✅ **B, by 10-16:** filter bar and sheet on Library, Wishlist and Next to buy, skeleton and
     retry states, the series page as in the mockup —
     [designs/filters-and-states.md](designs/filters-and-states.md)
   - ✅ **C, by 10-17:** Home, sign in, create account and privacy restyled, with a password
     rule enforced on the server — [designs/public-pages.md](designs/public-pages.md)
   - ✅ **After the waves, 2026-10-14:** genres, tropes and the description belong to the
     series, as in the Notion table; a book of a series shows them read-only —
     [designs/series-tags.md](designs/series-tags.md)
   - ✅ **Paper or e-book mark and a favicon, 2026-10-17:** `Book.format`, a badge on every
     cover, a format choice on the book page and the details step —
     [designs/book-format.md](designs/book-format.md)
   - ✅ **Installable as an app, 2026-11-02:** a web app manifest, icons, theme colour, safe
     areas for the iPhone home indicator and an Install app action in the account menu —
     [designs/install-as-app.md](designs/install-as-app.md). Checked in a browser: no manifest or
     installability errors; still to try on a real iPhone and an Android tablet
   - ✅ **A loading screen while the session is checked, 2026-11-05:** after a pause the first
     request can take up to a minute and the page showed only the logo —
     [designs/auth-loading-state.md](designs/auth-loading-state.md)
   - ✅ **Genres of your own, 2026-11-05:** a free-text genre field next to the default list —
     [designs/custom-genres.md](designs/custom-genres.md)
   - ✅ **A "readable now" state for series, 2026-11-06:** still coming out, but the books out so
     far end well enough to read — [designs/readable-series.md](designs/readable-series.md)
   - ✅ **Four kinds of link, 2026-11-06:** buy paper, buy e-book, free e-book download, read
     online — [designs/link-kinds.md](designs/link-kinds.md)
   - ✅ **The add flow, 2026-11-06:** after step 2 you land on the series page, or on the Library
     or Wishlist for a book with no series; step 2 takes a note of your own
   - ✅ **Interface in English, Russian and Ukrainian, 2026-11-06:** an own small layer, a switch,
     every screen, the privacy page and the messages of the API —
     [designs/interface-languages.md](designs/interface-languages.md),
     [features/interface-languages.md](features/interface-languages.md)
3. ✅ README (what it does, the algorithm, screenshots), written 2026-10-18, with seven
   screenshots of demo data in `docs/screenshots/`. 🟨 Check of the site, 2026-10-18, on a
   production build against the demo data, at 320, 375, 768, 1024 and 1440 px: no console
   errors or warnings on any page, and no page scrolls sideways — except the home page at 320 and
   375 px, where the shelf picture was wider than the screen (fixed, not yet deployed). The
   W3C Nu validator found a rating label on a `span`, a block inside a `span` on the series
   page, three `section`s without a heading and an invalid default 404 page (all fixed; the
   served HTML of the public pages and app shells had 0 errors and 0 warnings on the live site).
   ⬜ The rendered pages could not be validated again after the fixes: the validator answered
   429 after the first run, so repeat it later. Logging out clears the session and every page
   then redirects to `/login`. The 404 line the browser prints for a mistyped address is the
   browser's own and cannot be removed. Not covered: a real phone and Safari
4. ⬜ Submit by 2026-10-17; decide on a demo account at that point

After the submission: the AI assistant (stage 8, repurposed to fill series order, status and
tropes), importing the Notion table, live Google annotations.

### Notes from the author's own use, 2026-10-13 — done 2026-10-13

All five are built; the design and what was chosen where a note was open are in
[designs/author-notes-batch.md](designs/author-notes-batch.md).

1. **Series picker as a list of known series.** Choosing a series from a dropdown of every
   series on the account should fill the rest of the form (genres, tropes, links, series
   state and size) from what is already known for another book of that series.
2. **"Add a book to this series" on a book of a series.** It opens the search; picking a
   result goes straight to the series editing step of that book.
3. **After adding from search, go straight to the details step** — or not; the current flow
   (a toast with a link) is felt to be awkward. Open question: which of the two is better.
4. **Shop links only for wishlist books.** A book already in the library needs no link to buy
   it; hide the field there (and the "Where to buy" block).
5. **Order of the Library groups.** "Standalone books" first, then series with the most
   recently added on top, instead of alphabetical.

### The home page reachable from the app, 2026-10-15 — done

Once signed in there was no way to reach the public home page by clicking: the logo in the app
nav linked to `/library`, the phone layout has no top bar, and the only link to `/` lived in
the public header. The logo now links to `/`, and the footer, shared by every page, gains a
`Home` link — the only way back to the home page on a phone. Checked in a browser at 375 and
1280 px; [design/components.md](design/components.md) notes the deviation from the handoff.

## v3 redesign — in progress

The v3 handoff (kept out of git, in `design-v3/`) turns the book page into a side panel, Next to
buy into a three-group Wishlist and adds Home with stats, progress and a year goal. It is built
in steps, each on its own branch:

1. ✅ **Data model, 2026-11-19** — audiobooks and audio links; pages, duration, moods, quotes,
   would-recommend, desire and age on a book; age, desire and expected numbers on a series; several
   languages per link; `review` read as `notes`; a progress log (`/api/progress`) and a year goal
   (`/api/year-goal`); the page count from Google Books. The current client reads the new shape
   and names audiobooks; no new screens —
   [designs/v3-data-model.md](designs/v3-data-model.md),
   [features/reading-progress.md](features/reading-progress.md)
2. ✅ **Tokens, labels and shell, 2026-11-19** — the v3 tokens, pill buttons and a round icon
   button, the logo A1 "My Shelfie" with new favicon and app icons, Library · Wishlist in the
   nav, a floating three-icon tab bar and a mobile header, reading status as a dot and a word,
   outline series and language labels, an "In wishlist" pill. Next to buy keeps its page but
   has no nav item until the Wishlist step —
   [designs/v3-tokens-shell.md](designs/v3-tokens-shell.md)
3. ✅ **One central error handler, 2026-11-19** — controllers stop catching, each route names
   its `500` text, one Zod formatter, JSON for a body that is too large or not JSON; every other
   message unchanged. New endpoints are written this way. Follow-up done 2026-11-26: `auth`
   goes through a service and `userRepository`, texts and answers unchanged —
   [designs/central-error-handler.md](designs/central-error-handler.md),
   [features/auth.md](features/auth.md)
4. ✅ **Library, 2026-11-19** — one library of owned and wanted books: a shelf per series with
   `#N` covers, dimmed wanted books, one dashed tile per run of missing numbers, a `+N more` tile
   past one row (seven slots from 64rem, four below), standalone books wrapping onto further
   shelves; `SeriesSegments` (at most ten, then `+N`); search by title, author or series; a
   filter panel in a reusable `Drawer` (side panel / bottom sheet) with the decision-37 groups
   that have data, removable filter pills and a count on the button; search and filters kept in
   the address; a gap tile shows the expected year and hides under a filter on single books.
   Tabs, the stats line, the view toggle and series notes are gone from the library; `/wishlist`
   keeps the v2 shelves in `components/wishlist.tsx` without the tabs, `/next` is unchanged —
   [designs/v3-library.md](designs/v3-library.md)
5. ✅ **Home stats API, 2026-11-26** — `GET /api/stats?year=` answers every block of Home in
   one request: read this year, pages from the progress log, waiting on the shelf, series
   complete, the goal ring with weeks left, books per month, currently reading, genres, series
   waiting for their next book, "Very much", a quote of the day and new on the shelf. UTC
   calendar; "Finished" stays two existing calls with a local `finishedAt`. Server only —
   [designs/v3-home-stats-api.md](designs/v3-home-stats-api.md),
   [features/home-stats.md](features/home-stats.md)
6. ✅ **Wishlist, 2026-11-26** — `GET /api/wishlist` answers three groups (Continue a series,
   New series, Standalone books) ordered by desire (newest first since step 36), each series row with its segments and
   cover, each row with the values the browser filters on; gaps are filled no further than 999.
   `/wishlist` draws them as rows with a desire pill that cycles (one `PATCH` once the taps
   stop, rows keep their order until the next load), the library's search, filter panel and
   address. Next to buy is gone: `/next` redirects to `/wishlist`, `GET /api/next-to-buy` and
   the v2 shelves, filter bar and view toggle are deleted —
   [designs/v3-wishlist-api.md](designs/v3-wishlist-api.md),
   [designs/v3-wishlist-page.md](designs/v3-wishlist-page.md),
   [features/wishlist.md](features/wishlist.md)
7. ✅ **Add a book: series detection, 2026-11-26** — `POST /api/series/lookup`
   asks Claude Haiku 5.5 with web search which series a book belongs to, with its number, the
   other books, announced ones, status, confidence and sources; a cache shared by all users
   ([ADR 0001](adr/0001-shared-reference-data.md)), a per-user daily limit, provider and model
   from env. Re-checked on 2026-11-26 with the trial's twelve hardest and control books: series
   12/12, number 8/9, books listed 10/10, announced 2/4, $0.37. The client is step 17 —
   [designs/series-lookup.md](designs/series-lookup.md),
   [features/series-lookup.md](features/series-lookup.md)
8. ✅ **Reading dates set by the status, 2026-11-26** — a book that enters `reading` gets
   `startedAt` and one that enters `read` gets `finishedAt`, today in UTC, when neither the
   request nor the book has one; a sent date or `null` wins, stored dates are kept. Home's
   "Read in YEAR" now counts books marked read from the client as it is —
   [designs/auto-reading-dates.md](designs/auto-reading-dates.md)
9. ✅ **A progress entry starts the book, 2026-11-26** — an entry for an owned book in `want`
   moves it to `reading`, and the reading-dates rule sets `startedAt`; other statuses and
   wishlist books are left alone, and 100% does not mark a book read —
   [features/reading-progress.md](features/reading-progress.md)
10. ✅ **Home after sign-in, 2026-11-26** — `/dashboard` draws `GET /api/stats`: four tiles,
   currently reading with "Where are you now?" (pages or percent, quick steps) and "Finished",
   the goal ring and its editor, read per month with a card per month, genres, waiting for
   continuation, very much, the quote of the day and new on the shelf, each with an empty state.
   Login, registration and the signed-in logo go there; `/` stays public —
   [designs/v3-home.md](designs/v3-home.md), [features/home-stats.md](features/home-stats.md)
11. ✅ **Book panel, 2026-11-26** — `/books/[id]` opens as a side panel (sheet on phones) over the
   page it was opened from through an intercepting `@panel` route, and over the library on a
   direct visit; cover with "Change cover", rename in place, Have/Want, three formats with
   duration for audiobooks, status-dependent rows with progress shown from the log, links with
   several languages, moods, recommend, quotes, my note; every book its own annotation (the API
   no longer returns the series' in its place), a standalone book its genres and tropes; autosave
   with an Undo toast, a shared `Toast` and `ConfirmDialog`; the book page and its Save bar are
   gone — [designs/v3-book-panel.md](designs/v3-book-panel.md)
12. ✅ **Series page, 2026-11-26** — a read-only header (title with the age glued to its last
   word, author, status, genre, tropes, annotation), a navy "2 of 6 owned" card with segments and
   My note edited in place with Undo; on a phone a strip and a "more" button; an edit mode behind
   the pencil (title, author, status, count, age, genre, tropes, annotation, Delete series with a
   confirmation, Cancel / Done), a sheet on a phone; roomy book rows into the book panel and one
   row per run of missing numbers with the expected year and its source —
   [designs/v3-series-page.md](designs/v3-series-page.md)
13. ✅ **Deleting a series keeps its tags, 2026-11-26** — its books take the series' genres and
   tropes, followed by their own, in the same transaction as the delete; the confirmation says
   so — [designs/series-delete-keeps-tags.md](designs/series-delete-keeps-tags.md)
14. ✅ **Interaction states and motion, 2026-11-26** — a working rule in `CLAUDE.md` ("UI states
   and motion"); motion tokens (three durations, two easings, fade / pop / rise / sheet / panel
   animations); a smooth default transition, pressed and disabled states and reduced motion in
   the base styles; drawers, dialogs, popovers and toasts animate in and out; hover and pressed
   states added across the shell, library, book panel, series page, wishlist and home. The add
   flow follows the rule in its own step —
   [features/interaction-states.md](features/interaction-states.md)
15. ✅ **No "Free" link kind, 2026-11-26** — a link is Paper, E-book, Audio or Online; stored
   `free` links become e-book links by `server/scripts/retire-free-links.js`, run before and
   again after the deploy, merging a free link into an e-book one with the same address —
   [features/books.md](features/books.md) (Recovery)
16. ✅ **Interface texts, 2026-12-03** — Russian and Ukrainian rewritten on «вы» / «ви», each in
   its own words, UK with «книжка»; errors say what failed and never mention the server; a test
   fails on the informal «ты» / «ти» everywhere, the Add a book window included; since
   2026-12-04 the service is «Google Книги» in both, as Google names itself there —
   [copy-guide.md](copy-guide.md)
17. ✅ **Add a book window, 2026-12-03** — one window over the current page: search with
   Have / Want, the series card with its sources and the other books, one "Add N books", "Where
   to add?" when the series is unknown, unsure or the lookup fails, the slot of a series with
   "Wait for release", a quiet "#N is already in the series" for a second edition, and an Undo
   toast for ten seconds that goes back to where the window was opened; the two add pages and
   their details step are gone —
   [designs/v3-add-modal.md](designs/v3-add-modal.md), [features/add-book.md](features/add-book.md)
18. ✅ **Perceived speed, 2026-11-26** — measured first: Render sleeps (23 s first request),
   sits far from the reader and from Atlas (~0.3 s a call, ~0.14 s a query), and dynamic routes
   run in `iad1`. In code: the book panel and the series page draw from the library's cached
   lists, the panel asks for its book once, `loading.tsx` makes a click show the panel or the
   page at once, the cache is cleared on sign-in and sign-out, and the book list and its count
   are read together. Library → book panel: content 1038 → 350 ms locally with production-like
   delays. Region and plan are open questions for the author —
   [designs/perceived-speed.md](designs/perceived-speed.md)
19. ✅ **Closing by an action animates, 2026-12-03** — Apply, Save, Done, Delete, Undo and Retry
   close their panel, sheet, popover, dialog or toast through the same exit as ×, in
   `--duration-base`, only after the action succeeded; a navigation waits for the exit —
   [features/interaction-states.md](features/interaction-states.md)
20. ✅ **Signing in again, 2026-12-04** — when the session has run out, the sign-in page says
   "Please sign in again" (not on a first visit, not after "Log out"; a `localStorage` flag
   without secrets remembers that this browser was signed in), and signing in or creating an
   account returns to the page the reader was sent from; the return address is checked against
   our origin with a URL parser, so another site is never a target —
   [designs/sign-in-again.md](designs/sign-in-again.md)
21. ✅ **Unreleased books of a series, 2026-12-04** — every other book on the series card has
   Have / Want, an unreleased one starts on Want and is added to the wishlist as an ordinary
   book (its number no longer goes to `expected`; cleared, it does), so "Add N books" counts the
   whole series. The lookup's `released` flag proved wrong once and no longer hides anything —
   [designs/add-unreleased.md](designs/add-unreleased.md), [features/add-book.md](features/add-book.md)
22. ✅ **Covers for the other books of a series, 2026-12-04** — each other book on the series
   card is looked up live in Google Books (title and author, three at a time) and shows and
   saves a cover only when the title and the author's surname match, or the whole title of
   three words or more across scripts; otherwise the placeholder stays, silently. A query is
   sent once per window, and "Powered by Google" stands beside the list once a cover shows —
   [designs/add-series-covers.md](designs/add-series-covers.md), [features/add-book.md](features/add-book.md)
23. ✅ **Changing the cover, 2026-12-04** — "Change cover" in the book panel opens a card with
   tabs Google Books · From a link · No cover on the current cover's tab, 64 px Google thumbnails
   with a ring and a check, a link checked as an image on paste or on leaving the field, a plain
   cover; the big cover shows the choice live, Save writes it and fades the card out after
   success with Undo, Cancel and Escape bring the old cover back —
   [designs/cover-picker.md](designs/cover-picker.md), [features/books.md](features/books.md)
24. ✅ **The cover address checked on the server, 2026-12-04** — `coverUrl` is `""` or an
   `http(s)` address under `z.httpUrl()`, the links' rule, of at most 2,000 characters;
   `javascript:`, `data:` and longer addresses answer `400`, `""` and `null` still clear it.
   Stored covers are not cleaned and do not block other edits —
   [designs/cover-url-validation.md](designs/cover-url-validation.md), [features/books.md](features/books.md)
25. ✅ **Add a book to the series, 2026-12-04** — a button under the books of a series page opens
   the Add a book window in slot mode (`/add?series=<id>`), so a book the lookup does not
   recognise goes straight into the series, at the first missing number or the whole number after the last —
   [features/series.md](features/series.md)
26. ✅ **Series lookup by language, 2026-12-04** — each book of a lookup says
   whether it is out in the original, in Russian and in Ukrainian (`published`), `released`
   stays as "out anywhere", the prompt checks Russian and Ukrainian editions separately with
   Ukrainian sources named, titles fall back from the edition's language to the other of the
   two, and cached series from before are asked again. The Add a book window labels each listed
   book "Ukrainian only", "Russian only", "original only" or "announced" —
   [designs/lookup-languages.md](designs/lookup-languages.md),
   [features/series-lookup.md](features/series-lookup.md)
27. ✅ **The picked book's number in a series lookup, 2026-12-04** — when the model leaves the
   number out, the server gives the picked book its number: a listed book whose title is all the
   input names besides the series and a number marker, or the only book out of a series the
   input names. «Ірій» is no longer offered twice; a companion or a boxed set gets no number —
   [designs/lookup-match-picked.md](designs/lookup-match-picked.md),
   [features/series-lookup.md](features/series-lookup.md)
28. ✅ **A sticky header, 2026-12-04** — the header (app, phone and public) stays at the top while
   the page scrolls, and focus, anchors and the privacy page's contents stop below it through
   `scroll-margin-top` (not `scroll-padding-top`, which Next reads and which scrolled the page
   under an opening overlay to the top); the Add a book window, already anchored to the top from
   768px, keeps that anchor under a test. Checked live at 320, 375, 768 and 1440; not on a real
   iPhone —
   [designs/sticky-top.md](designs/sticky-top.md),
   [features/interaction-states.md](features/interaction-states.md)
29. ✅ **Wishlist sections as tabs, 2026-12-04** — Continue a series, New series and Standalone
   books are tabs with counts, in the address as `?section=` (Back and Forward move between
   them), opening on the first section with rows; search and filters narrow all three. After
   adding only wanted books the Add a book window opens the section the series or book is now
   in, as the server groups it —
   [designs/wishlist-tabs.md](designs/wishlist-tabs.md), [features/wishlist.md](features/wishlist.md)
30. ✅ **A series lookup answers only about a book it found, 2026-12-04** — the model names the
   book its sources are about (`foundAs`, title and author); without such a page, or without a
   source it searched, the answer is "unknown" instead of a guessed standalone or another
   author's series. Cached answers are asked again once. The Add a book window shows it as
   "Found as: title — author", in plain text —
   [designs/lookup-grounding.md](designs/lookup-grounding.md),
   [designs/lookup-client.md](designs/lookup-client.md),
   [features/series-lookup.md](features/series-lookup.md)
31. ✅ **AI in series edit mode, 2026-12-04** — "Fill empty fields with AI" suggests the status,
   the count and expected numbers from series lookup, each accepted (✓) or rejected (✕) and
   saved only with Done; expected numbers are edited by hand in the same form —
   [designs/series-ai-fill.md](designs/series-ai-fill.md), [features/series.md](features/series.md)
32. ✅ **AI fills genres, tropes and age of a series, 2026-12-04** — the series lookup answer
   carries preset genres, tropes and the publisher's age mark, each parsed on its own so a bad
   field cannot void the answer; "Fill empty fields with AI" suggests them for empty fields only —
   [designs/series-ai-tags.md](designs/series-ai-tags.md), [features/series.md](features/series.md)
33. ✅ **"Write with AI" for a book's annotation, 2026-12-05** — in the book panel, the model
   writes a short annotation or continues the one there, in the interface's language (or the
   annotation's own), with the book it found and its sources; the text is editable, appended on
   ✓ and never stored on the server; its own daily limit, `ANNOTATION_DRAFT_DAILY_LIMIT` —
   [designs/ai-write-annotation.md](designs/ai-write-annotation.md),
   [features/annotation-draft.md](features/annotation-draft.md)
34. ✅ **A cover saves as soon as it is chosen, 2026-12-04** — the author's decision over the
   handoff: the cover card loses Cancel · Save and the live preview; a thumbnail, a link that
   loads as an image or "Use a plain cover" saves at once with Undo, the card stays open to try
   another and closes with Done or Escape, nothing else can be chosen while a cover saves; the
   title and author lose their Done button too and save on Enter or on leaving, an empty title
   coming back with a short error —
   [designs/cover-picker.md](designs/cover-picker.md), [features/books.md](features/books.md)
35. ✅ **Sharper Google Books covers, 2026-12-04** — every cover larger than the search list's
   comes from Google at up to 400×600 instead of 128 px wide; a library scan that may show
   another page keeps the small cover. Nothing is copied: covers stay Google's own URLs —
   [designs/cover-quality.md](designs/cover-quality.md), [features/books.md](features/books.md)
36. ✅ **The wishlist newest first, 2026-12-04** — the author's decision over the handoff:
   every section lists what was added last on top, a series by its newest wanted book (or its
   own date when that is later, or its newest book when nothing is wanted), ties by id; the
   desire level no longer orders rows, so changing it moves nothing; search and filters keep
   the order — [features/wishlist.md](features/wishlist.md)
37. ✅ **The series name off a book's title, 2026-12-04** — a title from Google or the series
   lookup added into a series (step 2 or a slot) loses the series name in front of it when a
   separator follows, and a number marker after that («Літопис Сірого Ордену. Книжка 3. Пісня
   дібров» → «Пісня дібров»). A title that is only the series name takes Google's subtitle
   (which the series lookup now gets too), and no cut leaves two books of a save with one title; a typed title and books already on
   the shelf are not touched —
   [designs/add-strip-series-prefix.md](designs/add-strip-series-prefix.md), [features/add-book.md](features/add-book.md)
38. ✅ **Where the Add a book window goes, 2026-12-04** — the author's rule: a book added to a
   series opens the series page, Have or Want; a standalone Want opens the wishlist on Standalone
   books; a standalone Have keeps the library. No wishlist read before leaving, and the window
   slides away first, then goes, with the Undo toast on the new page —
   [features/add-book.md](features/add-book.md)
39. ✅ **Larger covers and a cover lightbox, 2026-12-05** — covers outside the library shelves
   grow (panel 144 / 104, series rows 104 / 80, wishlist 88 / 72, the Add window and the cover
   card too); a cover whose large image passed opens larger from the book panel, closing on ×,
   Escape or a click anywhere —
   [designs/cover-sizes.md](designs/cover-sizes.md), [features/books.md](features/books.md)
40. ✅ **A book keeps its year, 2026-12-04** — `Book.year` (1000–2100, optional, `null`
   clears it); the Add a book window saves the picked result's year, and for another book of the
   series the year of the result whose cover it took; the book panel shows "Author · 2023" and
   edits the year beside the author with the pencil. Only in the panel; older books stay without
   a year until one is typed — [designs/book-year.md](designs/book-year.md),
   [features/books.md](features/books.md), [features/add-book.md](features/add-book.md)
41. ✅ **A book already on the shelf, 2026-12-05** — the Add a book window says so for another
   edition in the search, for a hand-typed title and author, and for a book of the found series
   shelved outside it, naming and linking the shelf book; adding is never blocked, and step 2
   holds a series book back only when title and both surnames agree —
   [designs/add-duplicate-notice.md](designs/add-duplicate-notice.md), [features/add-book.md](features/add-book.md)
42. ✅ **Finished on Home opens the book for a review, 2026-12-06** — after "Finished" or
   "Listened" succeeds, the book panel opens over Home (`/books/<id>?review`) on Impressions,
   the cursor in "My note"; Back returns to Home — [features/home-stats.md](features/home-stats.md)
43. ✅ **AI writes a series' annotation, 2026-12-06** — "Fill empty fields with AI" in series
   edit mode also asks step 33's endpoint (`subject: "series"`) when the annotation is empty, in
   the interface's language and under the same daily limit, and offers the text as one more ✓/✕
   row, saved only with Done; the thinking and "not sure" blocks of both AI panels are now one
   component — [designs/series-ai-annotation.md](designs/series-ai-annotation.md),
   [features/series.md](features/series.md), [features/annotation-draft.md](features/annotation-draft.md)
44. ✅ **A session that slides, 2026-12-06** — a session lives 30 days after the last visit
   instead of 7 from sign-in: a signed-in request with a token older than a day gets a new
   30-day token in the same cookie. No server-side store and no absolute cap; a stolen cookie
   cannot be revoked and logout is per device, written down as accepted. No design doc: the
   decision and trade-offs are in auth.md — [features/auth.md](features/auth.md)
45. ✅ **The session ran out: sign in where you are, 2026-12-06** — a `401` in the middle of
   use, or a page opened after the session ended on a device that was signed in, shows the
   "Your session has ended" dialog over the page instead of the sign-in page: the remembered
   reader's chip and a password field (an email field too when nobody is remembered); a save
   that met the `401` is sent again once the same reader signs in, and the page, an open panel
   and typed text stay — [designs/session-expired.md](designs/session-expired.md),
   [features/auth.md](features/auth.md)
46. ✅ **"Fill empty fields with AI" in the book panel, 2026-12-06** — one button instead of
   "Write with AI": the empty genres, tropes and annotation of a standalone book, the annotation
   of a series book, offered in the series panel's ✓/✕ review; each ✓ saves its field at once
   with Undo, "Accept all" saves them in one change; the draft endpoint takes `fields`, and an
   annotation is no longer continued — [designs/book-ai-fill.md](designs/book-ai-fill.md),
   [features/annotation-draft.md](features/annotation-draft.md), [features/books.md](features/books.md)
47. ⬜ The following steps: the Anthropic helpers, the URL matching and the JSON reading that
   annotation drafts repeat from the series lookup move to one shared module, as a refactor of
   its own ([adr/0002-annotation-drafts-use-lookup-helpers.md](adr/0002-annotation-drafts-use-lookup-helpers.md));
   the rest to be planned

## Course submission MVP — done 2026-10-09

The project is being submitted as a replacement pet project for a course homework. The
course's general criteria: React/Next.js with TypeScript, a UI matching a design/spec that
works on mobile and tablet, semantic valid markup, no browser console errors, formatted code
without extra comments, a README (about, stack, design, spec), and a live deployment. This
list takes priority over the stage order below; items marked "stage N" pull that stage
forward.

Decisions:

- **English everywhere** — UI, docs, code. Other interface languages come later (see Backlog).
- **No Firebase.** The course's Firebase criterion belongs to its own project #1; this project
  keeps its Express + MongoDB backend, and the README says why. Revisit only if the mentor
  insists.
- **No mockup.** The design is our own; the README shows screenshots and links this roadmap as
  the spec.

In order:

0. ✅ Commit the stage 5 book list work
1. ✅ Upgrade Next.js past the critical advisory in `16.2.10` (GHSA-p293-qw3h-jr36) — now
   `16.3.8`. What `npm audit` still reports in `client/` is the ESLint plugin chain
   (`@next/eslint-plugin-next` → `fast-glob` → `micromatch` → `braces`): dev-only, never
   shipped, waiting on an upstream fix. `server/` audit is still to do before deploy (item 6)
2. ✅ `GET /api/auth/me` answers `200` with `null` for a signed-out visitor instead of `401` —
   the browser logs every 4xx as a console error, so every logged-out page load showed one
3. ✅ Book forms: add a book, change status, rating and review, delete (rest of stage 5) —
   [designs/book-forms.md](designs/book-forms.md)
4. ✅ Home page (stage 6), a header with navigation, a real page title, responsive layout,
   dark mode fixed — [designs/site-shell.md](designs/site-shell.md)
5. ✅ Prettier for both packages (shared config, exact-pinned, enforced by `verify`, which now
   also type-checks the client); code comments moved out of the code (the course reads "no
   comments" literally) into `docs/` — see [testing.md](testing.md); `CLAUDE.md`'s Comments
   rule changed with it
6. ✅ Deploy (stage 10) — [designs/deploy.md](designs/deploy.md). Live: frontend
   `https://my-shelfie-ecru.vercel.app` (Vercel), backend `https://my-shelfie.onrender.com`
   (Render). `/api` goes through Next.js rewrites so the session cookie is first-party —
   `vercel.app` and `onrender.com` are different sites, and Safari blocks third-party cookies
   by default. Checked in a browser on 2026-10-08: sign-in survives a reload, the cookie is
   invisible to JavaScript, the console is clean. Render's free tier sleeps; the README warns
   that the first request can take up to a minute
7. ✅ README: what it is, stack, why not Firebase, link to this roadmap, live URL; screenshots
   under `docs/screenshots/`, referenced from the README (2026-10-18)
8. ✅ Final check on the deployed site, 2026-10-08 — before the library redesign, so it is
   repeated under Current focus, item 3. The W3C Nu validator reports 0 errors and
   0 warnings for the served HTML of `/`, `/login`, `/register` and `/dashboard`. No page
   scrolls horizontally at 320, 375, 768 and 1440 px (home, login, register, dashboard, book
   page). The console is empty signed in and signed out. Logout clears the session, and
   `/dashboard` then redirects to `/login`. Not covered: a visual review by eye, a real
   phone, and Safari. Red errors seen in a signed-in desktop browser on 2026-10-14
   (`Cannot read properties of undefined (reading 'startTime')` and `Permissions-Policy:
   Unrecognized feature`) are most likely not ours: neither Vercel nor Render sends a
   `Permissions-Policy` header, and the stack is an anonymous injected script calling
   web-vitals' `reportAllChanges` (DevTools Live Metrics or an extension). A private window
   shows whether the console is really clean

## Stage 0 — Planning ✅ (decisions made)

### Data model

Scope at the start is **a single user's personal list only**: no recommendations, no public
library, no "best across users" ratings. Decided not to split a shared book catalogue from
personal data — that split only pays off once cross-user features exist, and none do yet.

**2 entities:**

```
User
- email
- passwordHash
- name

Book
- userId (ref → User)
- title
- author
- coverUrl
- description
- status: "want" | "reading" | "dropped" | "read"
- rating (1-5, optional)
- review (text, optional)
- startedAt / finishedAt
```

If cross-user features show up later (recommendations, a public library), split the shared
book fields into a `Book` collection plus a personal `UserBook` link. At a pet project's data
volume, that migration is cheap.

### Wireframes

Deferred — a sketch of the screens (home, login/register, dashboard, book page, AI chat) will
be made right before building the matching stage.

### Book data source

At the start — **manual entry** (the user types in title/author/cover themselves).
Integration with an external API (Google Books or Open Library) for auto-fill is a separate
future stage; it does not block the MVP.

## Stage 1 — Project skeleton ✅

- Monorepo: `/server` (Express) and `/client` (Next.js) in one repository
- `server`: Express in plain JS + nodemon
- `client`: Next.js (App Router) + TypeScript + Tailwind
- CORS configured between `client` (e.g. `localhost:3000`) and `server` (e.g.
  `localhost:5000`)
- A basic `GET /api/health` on the backend, requested and displayed on the frontend — proof
  the whole chain works

## Stage 2 — MongoDB and models ✅

- MongoDB Atlas + Mongoose
- `User` and `Book` schemas (see Stage 0), files `server/models/user.js` and
  `server/models/book.js`
- Connection through `.env`, connection error handling

## Stage 3 — Authentication ✅ (backend)

- Register/login: bcrypt for passwords, JWT (httpOnly cookie) —
  `server/controllers/authController.js`, `server/routes/auth.js`
- Middleware for protected routes — `server/middleware/auth.js`
- The frontend half (`useAuth` hook/context, login/register forms) — moved to Stage 5, to be
  built together with the personal dashboard

## Stage 4 — Book CRUD (backend)

- ✅ `POST /api/books`, `GET /api/books`, `GET /api/books/:id`, `PATCH /api/books/:id`,
  `DELETE /api/books/:id` — 17 tests passing, feature doc at
  [features/books.md](features/books.md)
- ✅ Request body validation via `zod`, at the controller boundary — replaces the earlier
  Mongoose-only validation
- ✅ Pagination and status filters at the API level
- ✅ The books module on three layers (controller → service → repository), with DTOs instead
  of raw Mongoose documents — [designs/books-three-layer-refactor.md](designs/books-three-layer-refactor.md)

**Stage 4 is done.**

### Test and verify scaffolding ✅

Arrived together with the rules in `CLAUDE.md`: the built-in `node:test`, `npm run verify` in
`server/`, a separate test database, `.gitattributes`. `npm run verify` passes 9/9 from a
network where port 27017 is open. The decision and the alternatives rejected —
[designs/test-and-verify-scaffolding.md](designs/test-and-verify-scaffolding.md). Documentation
index — [README.md](README.md).

## Stage 5 — Personal dashboard (frontend)

- ✅ Frontend auth: `useAuth`/`AuthProvider`, login/register forms, session-aware routing,
  logout — [features/auth.md](features/auth.md),
  [designs/frontend-auth.md](designs/frontend-auth.md)
- ✅ The user's book list with a status filter (all / want / reading / read / dropped),
  wired to the API via `swr` — [designs/book-list.md](designs/book-list.md)
- ✅ A manual add-book form + a review/rating form, delete —
  [designs/book-forms.md](designs/book-forms.md)
- ✅ Client test scaffolding: Vitest + React Testing Library, `npm run verify` in `client/`

## Stage 6 — Public home page ✅

- ✅ Available without registration, prerendered as static content
- ✅ A description of the service — [designs/site-shell.md](designs/site-shell.md)

## Stage 7 — Book search via an external API

Built 2026-10-09 — [designs/google-books-search.md](designs/google-books-search.md),
[features/books.md](features/books.md). Backend `GET /api/books/search`, the search box in the
add form, covers on the shelf, the "Powered by Google" mark and the `/privacy` page. Checked
against the real API and in a browser on a throwaway test database; not yet deployed — Render
needs `GOOGLE_BOOKS_API_KEY` first.

- ✅ Integration with the Google Books API, to auto-fill a book card when adding one
- ⬜ Caching query results — dropped on purpose: the terms leave no room for it (see below)
- ⬜ Check what the deployed backend's region gets back from the API (see the last bullet of
  the constraints)

Checked live on 2026-10-06: Google Books answers `429` to every request without a key (the
anonymous quota is shared and spent), so it needs our own key; Open Library works without one
but finds almost no Ukrainian titles (it files "Тіні забутих предків" under its English title,
and has no Zhadan or Zabuzhko).

**Decision: Google Books, with our own key, as the only source.** Re-run with a key on
2026-10-07: it found every title tested — Kotsiubynsky, Shevchenko, Zhadan's "Інтернат",
Zabuzhko, Bulgakov, Weir — where Open Library found none of the modern Ukrainian ones. No
second source until a real gap shows up. What the run showed for the implementation:

- **Free-text `q` only.** `inauthor:Жадан` and `intitle:… inauthor:…` return 0 for Cyrillic;
  "Інтернат Сергій Жадан" as plain text finds the book.
- **Ranking is noisy.** The right book is often third, behind books *about* Ukrainian
  literature, and English titles come with foreign-language summaries. Show around ten results
  with author, year and cover so the user picks; many entries have no cover, author or
  description, so every field is optional in the UI.
- **Cover thumbnails come as `http://`.** Rewrite to `https://` on the backend, or the deployed
  HTTPS site gets mixed-content warnings in the console.
- **Responses carry no `Cache-Control` header**, so the terms leave no room for a long-lived
  cache. Quota protection comes from debouncing on the client, not from storing results.
- **0.5–2 s per search** — needs a visible loading state.

Constraints from Google's terms, read on 2026-10-06 — the stage 7 design must honour them:

- **The key stays secret.** Google APIs ToS: credentials "may not be embedded in open source
  projects" — this repository is public. The key lives only in `server/.env` and the host's
  environment variables, never a `NEXT_PUBLIC_` variable; the browser talks to our backend,
  never to Google with the key.
- **Attribution** (Books branding guidelines): a "powered by Google" logo adjacent to search
  results, the official asset unaltered; every result links prominently to its Google Books
  page (`infoLink` / `canonicalVolumeLink`). Nothing may suggest Google endorses the app.
- **No permanent copies of Google content.** Google APIs ToS §5 forbids building databases or
  keeping copies longer than the response's cache headers allow. What a user saves to their
  shelf is their own entry: title and author pre-filled but editable, the Google volume id,
  and the cover as a URL pointing at Google rather than a stored image. The description is
  shown live or not stored — never copied into `Book.description`. The backend keeps no search
  cache: the responses carry no cache headers to allow one.
- **A privacy policy page** describing what the app collects (email, name, password hash,
  reading list) — required for any API client by the Google APIs ToS.
- **A takedown contact.** Books API ToS: remove content alleged to infringe third-party rights
  and give rights holders a way to ask — a contact on the privacy page covers it.
- **Free to use.** Books API ToS forbids charging users without Google's agreement.
- **Respect quotas** — debounced search input on the client, no repeated calls for one window
  (there is no server cache, see above), no rotating keys to get around limits.
- **Results depend on the server's location.** The API restricts results "based on your server
  or client application's IP address"; check what the deployed backend's region gets back.

## Stage 8 — AI chat (Gemini API)

**Series detection, decided 2026-11 with the author:** free sources (Google Books, Open Library,
Wikidata) found 7 of 40 test series and none of 15 Russian or Ukrainian ones, and FantLab is
rejected, so series detection uses Claude Haiku 5.5 with web search through the author's
Anthropic API credits: 38 of 40 series right in a trial, about $0.027 and 9 s a lookup. Built as
v3 step 6 — [designs/series-lookup.md](designs/series-lookup.md). The chat below is still open.

- `POST /api/chat` on Express, proxying requests to Gemini (the key stays on the backend
  only)
- A chat widget in the dashboard, to help find books and information about them

Researched 2026-10-07, not started — deferred until after the submission. The author's later
idea is to repurpose it to fill a series' order, status and tropes; the findings still apply.

- **Architecture, whatever the model:** facts come from Google Books, never from the model's
  memory. The model calls our own search endpoint as a tool (function calling) and answers; the
  UI shows only books the search confirmed, as cards with cover, a link to Google Books and the
  "Powered by Google" mark. The user adds one with a click, through the existing add endpoint.
  The model never writes to the database itself.
- **Gemini terms, read 2026-10-07** (Gemini API Additional Terms): "You may use only Paid
  Services when making API Clients available to users in the European Economic Area,
  Switzerland, or the United Kingdom." No exception for personal or non-commercial projects.
  Access counts as paid only through a Cloud project with an active billing account. Free-tier
  content is used to improve Google's products and human reviewers may read it (for developers
  in the EEA the paid data terms apply to the free quota); users must be 18 or older. The
  author is in Germany and the deployed site is open to the EU, so the free tier is formally
  out. Options: Gemini on a billing-enabled project with a budget alert (cents at this volume;
  whether the trial credit covers the Gemini API is unverified), or Groq on its free plan.
- **Groq:** free plan, e.g. `openai/gpt-oss-120b` at 30 requests a minute and 1,000 a day; all
  its models support tool use. For Ukrainian the one that officially lists it is Qwen3.8-27B
  (Qwen3 names Ukrainian and Russian among 119 languages) but it is a preview model that can be
  withdrawn; Llama 3.3 70B and GPT-OSS are production models with weaker Ukrainian. No EEA
  restriction found in the pages read; the full services agreement could not be read.
- **Decision pending.** Run the same Ukrainian and Russian scenarios on both ("tell me about
  the Witcher series", "find Інтернат by Zhadan") and choose by the result. Keep a thin provider
  layer in the backend so switching is one file — the Shape rule allows a seam when a second
  implementation is really considered. Only the chat text goes to the provider, never the
  email or name; keys live in the server environment only; the privacy page must name the
  provider.

## Stage 9 — Polish

- ✅ Visual refresh, 2026-10-09 — [designs/visual-refresh.md](designs/visual-refresh.md): a palette
  from the author's colour card in a light and a dark theme, Playfair Display and Inter with
  Cyrillic, stat cards, a "Currently reading" strip and a list/grid view on the dashboard, and
  a light/dark switch in the header (it starts from the system theme and remembers the choice)
- Search/sort/filter in the personal list
- Error handling, loaders, empty states
- Responsive layout

## Stage 10 — Deploy ✅

Done as MVP item 6 — see [designs/deploy.md](designs/deploy.md).

- Backend → Render/Railway
- Frontend → Vercel
- MongoDB Atlas
- Environment variables on both platforms

## Backlog of ideas (post-MVP)

Yearly reading goals, statistics/charts of what was read, tags/genres, list export, a public
user profile, social features. Interface translations (the UI is English-only for now).

---

Descriptions of individual features will be added to `docs/` as separate files as they are
built.
