# Feature: series lookup

**Last verified against code:** 2026-12-06

## What it does

Tells the add-a-book flow whether a book belongs to a series: the series' name, the book's number,
the other books with their numbers, whether each is out in the original, in Russian and in
Ukrainian, when the ones out nowhere are expected, whether the series is finished, how sure the
answer is, which web pages it came from and which book those pages are about. Google Books has no
series data, so a model with web search answers, and the answer is cached for everyone. It only
suggests: the client shows the result, the user confirms, and saving goes through the existing
book and series endpoints. Design: [../designs/series-lookup.md](../designs/series-lookup.md);
languages: [../designs/lookup-languages.md](../designs/lookup-languages.md); the book it found:
[../designs/lookup-grounding.md](../designs/lookup-grounding.md).

## Invariants

- The lookup never writes to a user's books or series. Its only writes are the shared cache and
  the caller's usage counter.
- The model's text never reaches the client. Only an answer that passes the Zod schema in
  `services/seriesLookup/answer.js` is used; anything else is `unknown`.
- Every source returned was among the URLs a web search returned in that same lookup. An answer
  left with no source is `unknown` (reason `no_source`).
- A `series` or `standalone` answer names the book it found: `foundAs`, the title and author as
  the confirming page gives them. The prompt asks for it only when a search result is about this
  very book by this author (any edition, translated title or transliterated name); without it, or
  with a malformed one, the answer is `unknown` (reason `not_found`), never an error. Control and
  invisible characters (`\p{Cc}`, `\p{Cf}`) are dropped from it first: it reaches other users
  through the shared cache.
- The cache holds no user id ([ADR 0001](../adr/0001-shared-reference-data.md)).
- A fresh series entry is never overwritten: a later answer for the same series only replaces
  an entry whose `expiresAt` has passed.
- A book's `published` is read leniently, as the quota is already spent: a missing or `null`
  language is "not out", a language other than the three is ignored, and a book whose
  `published` is absent or unreadable is left out of the list rather than failing the answer.
- A book's `expectedYear` is kept only when it is out nowhere; `answer.js` drops it otherwise.
- `genres`, `tropes` and `age` are read field by field and never fail an answer: a genre outside
  the 12 presets (`LOOKUP_GENRES`, the client's `DEFAULT_GENRES`, matched ignoring case) is
  dropped, duplicates too, three at most; a trope loses control and invisible characters
  (`\p{Cc}`, `\p{Cf}`, as `foundAs`: it reaches other users through the shared cache), is
  trimmed, dropped if empty, over 60 characters, a case-insensitive repeat, more than four words
  or holding `, ; : . ! ?` or `…` (a description of the plot, a character or a place, not a tag
  the tag input could hold), eight at most; the
  age is the number 12, 16 or 18, read as `"12"`, `"16"`, `"18"`; 0, 6, anything else or a
  non-number is no age. A field that is not a list is empty.
- Only entries of the current answer version (`LOOKUP_ANSWER_VERSION`, 5), series and book
  entries alike, are read; an entry of another version is replaced by the next lookup as if it had
  expired.
- An answer is at most 60 books and 5 sources, and every name and title at most 150 characters, so the
  endpoint cannot relay long text from the model.
- A user makes at most `SERIES_LOOKUP_DAILY_LIMIT` model calls a UTC day; cache hits are free,
  and a server without a key answers `503` before anything is counted.
- The API key is sent only to `https://api.anthropic.com`; `ANTHROPIC_BASE_URL` is ignored. It
  is never logged or returned.

## Shape

`controllers/seriesLookupController.js` → `services/seriesLookupService.js` (cache, limit,
storing) → `repositories/seriesLookupRepository.js` (shared cache) and
`repositories/seriesLookupUsageRepository.js` (per user). The model is reached through
`services/seriesLookup/provider.js`, which picks the adapter named by `SERIES_LOOKUP_PROVIDER`.
An adapter takes the validated query and returns `{ answer, reason, usage }`: `answer` is the
parsed answer or `null`, `reason` says why it is `null`. `prompt.js` and `answer.js` belong to no
provider; a second adapter reuses them and adds one entry to the provider's map.

**The Anthropic adapter** (`anthropicAdapter.js`): model `SERIES_LOOKUP_MODEL` (default
`claude-haiku-5-5`), effort `medium`, `max_tokens` 6000 (thinking and search queries count;
the trial's largest lookup used 3182, its median 1699; since each book says where it is out,
the 15 books of Королевская кровь took 3643 on 2026-12-04, 9% under the old cap of 4000, so the
cap went up to leave 39%; the 2000 more tokens cost at most $0.001 a lookup), tool `web_search_20260318` with
`allowed_callers: ["direct"]` and `max_uses: 5`, no SDK retries, 45 s timeout. The JSON is read
from the text after the last search block. One `pause_turn` is continued by sending the paused
content back, with the same tool: the API counts the searches of earlier requests in a continued
turn against `max_uses`, so a turn makes five searches at most in all (sending the remainder
instead would count them twice). The continuation sends the first results again, billed once
more as input tokens. A second pause leaves the answer `unknown`. `refusal`, `max_tokens` and a search error
(other than `max_uses_exceeded`, which only means the model wanted more searches) make it
`unknown`. An SDK error (`APIError`, network included) is logged with its class and status and
answers `502`; a missing key answers `503`.

## Endpoints

| Method and path | Who may call it | Answers |
|---|---|---|
| `POST /api/series/lookup` | a signed-in user (`401` otherwise) | `200` with a result; `400` on an invalid body; `429` over the daily limit; `502` when the provider fails; `503` without a key |

Body, strict (an unknown field is `400`): `title` (1–200), `authors` (1–5, each 1–200),
optional `subtitle` (1–300, Google's subtitle), `isbn` (ISBN-10 or 13, spaces and dashes
removed), `googleVolumeId` (`[A-Za-z0-9_-]`, up to 40), `language` (a code such as `ru`,
`uk`, `pt-BR`).

```json
{ "title": "Шестерка воронов", "authors": ["Ли Бардуго"], "language": "ru" }
```

```json
{
  "result": "series",
  "series": {
    "name": "Шестерка воронов",
    "originalName": "Six of Crows",
    "status": "complete",
    "books": [
      {
        "number": 1,
        "title": "Шестерка воронов",
        "released": true,
        "published": { "original": true, "ru": true, "uk": true }
      },
      {
        "number": 2,
        "title": "Продажное королевство",
        "released": true,
        "published": { "original": true, "ru": true, "uk": true }
      }
    ],
    "genres": ["Fantasy", "Young adult"],
    "age": "18"
  },
  "number": 1,
  "confidence": "high",
  "sources": [{ "url": "https://en.wikipedia.org/wiki/Six_of_Crows", "domain": "en.wikipedia.org" }],
  "foundAs": { "title": "Six of Crows", "author": "Leigh Bardugo" }
}
```

`result` is `series`, `standalone` (`confidence`, `sources` and `foundAs` only) or `unknown`
(nothing else). `foundAs` is the book as the source names it, often in the original language; it
is absent when the answer came from the cache through another book of the series.
`number` is absent when the input names the whole series or no source gives it; `originalName`
and `expectedYear` are absent when unknown. `genres` (preset keys, untranslated), `tropes` (in the
input edition's language) and `age` (`"12"`, `"16"` or `"18"`, the publisher's mark) are absent
when the answer has none; they come from the pages the lookup already reads, with no search of
their own. `published` says whether a book is out in its original
language, in Russian (`ru`) and in Ukrainian (`uk`): a print or e-book edition, not a fan
translation or an audiobook alone; a Russian or Ukrainian original sets `original` and its own
language. `released` is `true` when any of the three is, and `expectedYear` is only given for a
book out nowhere. Titles are in the input edition's language (from `language`, otherwise from
the title) where that edition exists, otherwise in Russian or Ukrainian, otherwise original. `status` is
`ongoing`, `complete` or `unknown` — the values `Series.status` already has; `expectedYear`
becomes a `Series.expected` entry with `source: "ai"` when the client saves it. Error texts:
`Daily series lookup limit reached`, `Series lookup is unavailable right now`, `Series lookup is
not configured`, and `Failed to look up the series` for anything unexpected.

## Data

- `series_lookups`, one per series and edition language: `seriesKey` (normalised original
  name, normalised name in the edition's language and the sorted normalised authors of the input,
  unique), `version` (5 since a trope is a tag of up to four words, 2026-12-06; 4 since the answer
  carries genres, tropes and age; 3 since the book found was
  required; 2 carried `published`; entries without
  it, from before 2026-12-04, carry `released`; none of them is read), `name`, `originalName`, `status`, `books`, `genres`, `tropes`, `age` (`null` when none), `confidence`,
  `sources`, `titleKeys`
  (normalised input title, series names and book titles, indexed), `titleNumbers` (normalised
  title → number, for the book titles and the input title), `authorKeys`, `expiresAt`. The
  edition name is in the key because a fresh entry is not overwritten: with one entry per
  series, the Ukrainian edition would be answered with the Russian names.
- `series_lookup_books`, one per input: `bookKey` (SHA-256 of the normalised title, authors,
  subtitle, ISBN, volume id and language, unique), `title` and `authors` as sent (for the
  operator), `seriesLookupId` (`null` for a standalone), `number`, `confidence`, `sources`,
  `foundAs` (`{ title, author }`), `version` (as for series entries), `expiresAt`.
- `series_lookup_usage`: `userId`, `day` (UTC, `YYYY-MM-DD`), `count`, `expiresAt`; unique
  `{ userId, day }`. A reservation is one conditional upsert; a duplicate-key error from two first
  calls of the day is retried once as a plain conditional update.

Normalising: Unicode NFKC, lower case, `ё` → `е`, typographic apostrophes → `'`, quotes removed,
spaces collapsed. Every `expiresAt` has a TTL index, so MongoDB deletes expired entries, and
reads also skip them. An answer with confidence `low` lives 7 days; a series that is
`complete` with every book out in the original, Russian and Ukrainian, 180; anything else,
standalones included, 30. Failures are not
cached; they still count toward the limit.

**Lookup order:** the book key; then a fresh series whose `titleKeys` hold the input title and
whose `authorKeys` share an author (the number comes from `titleNumbers`); then a model call.
A model answer for a series that already has a fresh entry is not stored; the book key points
at the existing entry and keeps the number from the answer.

**The picked book's number** (`services/seriesLookup/pickedBook.js`): when a fresh model answer
has a series and no number, or a cache hit by title has no entry in `titleNumbers`, the number
is that of the one listed book whose title is inside the input title plus subtitle with nothing
else left once the series names and number markers ("Книга І", "Book 2", a bare number) are
removed; or else, when the input title is the series name or the original name, of the one book
out anywhere. Words are compared after NFKC, lower case and ё as е. Two candidates or none leave
it empty; the model's own number is never replaced. An input with a subtitle does not record its
bare title in `titleNumbers`, so a number taken from the subtitle is not served to the bare
title. Design:
[../designs/lookup-match-picked.md](../designs/lookup-match-picked.md).

## Trade-offs accepted

- **The 12 preset genres are written twice**: `LOOKUP_GENRES` on the server, `DEFAULT_GENRES` on
  the client; the two packages share no code. A preset renamed on one side only is dropped by
  the parser or shown untranslated; both lists change together.

- **A crafted request can put a wrong series into the shared cache**, if it is the first to ask
  about that series. The title and subtitle are free text in the prompt, and the series answers
  later lookups of any title it lists by the same author. It cannot replace a fresh entry. Others
  see it only as a suggestion with its sources; Recovery deletes it. A standalone answer is only
  served for the exact same input.
- **The endpoint relays model text within the answer's size limits**: up to 60 titles of 150
  characters, after the prompt asked for book data. Anything longer, or not shaped as an answer,
  is `unknown`; the daily limit bounds how often.
- **The per-user limit does not stop many accounts.** The monthly spend limit set in the Claude
  Console is the ceiling; past it the API refuses and lookups answer `502`.
- **No retry.** The trial saw no transient failure; a retry doubles a wait that is already about
  ten seconds, and the user can add the book by hand.
- **Five searches, not three.** At most $0.02 more a lookup, for long series that three could
  not cover.
- **Author names in another script make separate cache entries** ("Сара Дж. Маас" and "Sarah
  J. Maas").
- **Two parallel misses for one series both call the model**; the first write stays.
- **The model can miss a Russian or Ukrainian edition**, most often of a book out in the last
  weeks: the Ukrainian edition of A Court of Thorns and Roses #6, out a month earlier, was found
  in 1 of 6 lookups across three prompt wordings, 1 of 2 with the wording kept (the 2026-12-04
  run below). The prompt spends a search on each language, but a missed
  edition shows as "Russian only" or "original only"; it is a suggestion with its sources, like
  everything else here.
- **Entries from before the languages were added are asked again once** (about $0.03 a series)
  and stay in the collection, unread, until their TTL.
- **A series never translated into Russian or Ukrainian is never settled** and is asked again
  every 30 days.
- **An audiobook alone is not "out"**, and an announced translation's year is not kept.
- **A series name with one book out counts as that book.** When both the series and the
  original name are spelt in another alphabet than the input (Russian «Ирій» for Ukrainian
  «Ірій» in both), that rule does not fire.
- **The server cannot tell whether `foundAs` is honest**: it only sees URLs, not pages. It makes
  the model say which book it found, so a wrong match (a book of the same title by another
  author) becomes visible to the reader. A series served through another book's title
  (`findSeriesByTitle`) has no `foundAs`, so a wrong match there stays as hidden as before.
- **A real book no page is about is `unknown`**, not a guessed standalone, and an `unknown` is
  not cached: asking again costs a model call and a slot of the daily limit.
- **Entries from before the book found was required are asked again once** (about $0.03 each).
- **A fresh entry does not learn new books.** A book announced after the entry was written
  waits for the entry to expire (30 days for a series still coming out).
- **Model and price are not checked at start.** A model id the API does not know answers `502`
  on the first lookup and is logged.
- **The Add a book window shows `published` and `foundAs`**: a label per listed book ("Russian
  only", "Ukrainian only", "original only", "announced") and "Found as: title — author" as
  plain text — [add-book.md](add-book.md). The series form's AI fill still reads only
  `released`.
- **The lookup's errors are shown, not retried**: the Add a book window translates the four
  texts (`client/lib/i18n/server-errors.ts`) and falls back to "Where to add?" —
  [add-book.md](add-book.md).

## Observability

Each model call logs one line, `series_lookup.model_call`, with the provider, model, result
(`series`, `standalone` or `unknown:<reason>`), requests, searches and tokens — never the title,
the user or the key. Cost per call at Claude Haiku 5.5 list prices is about $0.0001 per 1,000
input tokens plus $0.01 per search.

## Checking the prompt

`server/scripts/series-lookup-eval.js` replays reference books through the real adapter and
scores series, number, listed books and announced books as the November 2026 trial did, and,
where a reference names `editions` for a book, each of its `original`, `ru` and `uk` flags. It
runs only with `--run`, `--refs <file>` and `ANTHROPIC_API_KEY`, defaults to ten books, and
prints the searches, output tokens and cost of each lookup and the title of every book a
reference names in `editions`. The trial's reference list is not in the repository: it is the author's own reading
list and the repository is public.

Run on 2026-11-26 with this prompt, on the trial's eight failures and four control books (12
calls, $0.37, 7–15 s each): series 12/12, number 8/9, books listed 10/10, announced 2/4. Fixed
against the trial: the number when the title is also the series name (Королевство шипов и роз,
Ковен озера Шамплейн), two standalones no longer turned into series (Ноктикадия, Серпентарий),
and the long series now lists 13 of 14 books instead of 11. Still wrong: «Академия 505» gets no
number, and the announced next books of Двор ледяных сердец and Королевская кровь are missed.
No lookup used more than three of its five searches.

Run on 2026-12-04 for the languages, on six books with the facts checked by hand on the web
first: A Court of Thorns and Roses #6 is out in English (27 Oct 2026) and in Ukrainian (Vivat,
«Двір розколотої гармонії»), in Russian only as fan translations; Married to Magic is out in
Russian #1–4 (Эксмо) and in Ukrainian #1 only (Vivat, 2025); Королевская кровь is a Russian
original with no Ukrainian edition; Six of Crows and Empyrean #1–3 are out in both. The same
reference file before (the `released` flag) and after (`published`, the prompt without the
sentence on recent books):

| Field | Before | After |
|---|---|---|
| series | 6/6 | 6/6 |
| number | 5/5 | 5/5 |
| books listed | 6/6 | 6/6 |
| announced | 2/2 | 2/2 |
| edition flags | not asked | 43/45 |
| searches a lookup | 2–4 | 3–5 |
| cost | $0.19 | $0.29 (11–27 s a lookup) |

Before, ACOTAR #6 came out as released this time (a month after the author's lookup, with more
sources), so the flag was not wrong here, only silent on languages. After, Married to Magic is
right in all twelve flags, and the Ukrainian lookup titles #2–4 in Russian, the edition that
exists; Королевская кровь is `ru` without `uk`. Missed in both ACOTAR lookups: the Ukrainian #6,
so it would show as "original only"; both used all five searches. Two more lookups of ACOTAR
alone ($0.24) tried a sentence on searching a recent book's editions by its own title: with it
(kept), the Ukrainian lookup found «Двір розколотої гармонії» with `uk`, the Russian one did
not; a stricter wording ("one search per language", dropped) did worse, the Ukrainian lookup
calling #6 not out at all. On a book a few weeks old, Haiku's answer varies from run to run.
One more lookup of Королевская кровь ($0.05) measured the output: 15 books, 4 searches, 3643
tokens, which raised `max_tokens` to 6000. In all, $0.89.

One lookup of «Ірій» (Вікторія Задорська, typed by hand, no Google Books volume) after the rule
on the picked book ($0.05): the model itself gave number 1 and listed «Гряде Велике Полювання»
once, out in Ukrainian only; it spelt the series «Ирій», which the reference did not list as an
alias, so the script counted the series as missed.

Run on 2026-12-04 for the book found ([../designs/lookup-grounding.md](../designs/lookup-grounding.md)),
the reference file before the rule (three books, $0.09) and after (five, $0.20). «Принцесса-рыцарь»
by «Кейт Джейкобс», the transliterated «The Princess Knight» by Cait Jacobs (no Russian edition
exists; G. A. Aiken has a series book of the same title): standalone both times; after, found as
"The Princess Knight — Cait Jacobs" with Google Books and Goodreads pages about that book. The
made-up «Пепельная корона Велиара» by «Алина Остроградская» (no page found by a web search):
before, "standalone" with low confidence; after, `unknown` (`not_found`). «Цирцея» by «Мадлин
Миллер»: standalone, found as "Circe — Madeline Miller". The regressions, «Шестерка воронов» and
«Ірій», kept their series, number, books and all 9 edition flags; «Ірій» was found as its
Ukrainian edition, «Ирій. Гряде Велике Полювання. Книга 1». In all, $0.29.

Run on 2026-12-04 for genres, tropes and age ([../designs/series-ai-tags.md](../designs/series-ai-tags.md)),
nine series, Russian and Ukrainian editions (9 calls, $0.46, 13–30 s, 2.5–5.3k output tokens, the
same as without the fields): series, number and books listed 9/9. Genres were right in all nine
(Six of Crows and Shadow and Bone "Fantasy, Young adult"; Empyrean "Fantasy, Romantasy"; ACOTAR
"Romantasy, Fantasy, Romance"; Dune "Science fiction"). Age: 18+ for Six of Crows (AST's pages
show 18+ on several editions), Empyrean, ACOTAR and Blood and Ash; 16+ for The Witcher; none for
Dune and the two Ukrainian editions; 18+ for The Hunger Games could not be confirmed on AST's
pages. Tropes came only for Empyrean and Blood and Ash, in Russian. Edition flags were not scored: the
reference file named no `editions`. Checked by hand against the facts of the languages run above,
on the books both runs share, `published` held up under the longer prompt: Six of Crows #1–2
6/6; Empyrean #1–3 8/9 (#3 without `uk`); A Court of Thorns and Roses #6 2/3 (`ru` set, though
only fan translations exist), 16/18 in all, against 43/45 on that run's six books.

## Recovery

Entries of an older answer version are never read; to drop them at once:
`db.series_lookups.deleteMany({ version: { $ne: 5 } })` and
`db.series_lookup_books.deleteMany({ version: { $ne: 5 } })`.

Delete a wrong answer so the next lookup asks the model again (mongosh, on the production
database):

```js
const s = db.series_lookups.findOne({ name: "<series name as returned>" })
db.series_lookup_books.deleteMany({ seriesLookupId: s._id })
db.series_lookups.deleteOne({ _id: s._id })
```

A wrong standalone answer: `db.series_lookup_books.deleteMany({ title: "<title>", seriesLookupId:
null })`. Everything at once: `db.series_lookups.deleteMany({})` and
`db.series_lookup_books.deleteMany({})`. To lift one user's limit for today:
`db.series_lookup_usage.deleteOne({ userId: ObjectId("<id>"), day: "<YYYY-MM-DD>" })`. To stop
model calls without a code change, set `SERIES_LOOKUP_DAILY_LIMIT=0` on Render.

## ADRs

- [0001: reference data with no user data may be shared across users](../adr/0001-shared-reference-data.md)
