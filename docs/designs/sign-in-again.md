# Design: sign in again, and come back

## Problem

When the seven-day session ends, the next page load sends the reader to `/login` with no word
of why (`client/lib/use-require-auth.ts:13`, a bare `router.replace("/login")`), and signing in
always opens Home (`client/components/login-form.tsx:31`), not the book or series they had
open. The app cannot tell "your sign-in ran out" from "first visit": the `httpOnly` cookie
disappears at expiry and `/api/auth/me` answers `null` either way.

## Out of scope

Warning before expiry, extending the session, server changes, a length cap on `next`, a global
handler for a `401` mid-page: a failed save already says "Please sign in again" and keeps the
typed text; its trigger, a tab open past seven days, has not happened.

## Scale assumptions

A sign-in a week per reader; a handful of readers.

## Approach

**Sources.** The Home Office pattern "Manage a service timing out" asks to say a timeout
happened and then to "take them back to the home page or journey they were on"; DWP "Manage a
session timeout" and ONS "Sorry, you need to sign in again" say the same. OWASP's Unvalidated
Redirects cheat sheet: accept only local return URLs, checked with a URL parser against our
origin.

**Knowing the reader was signed in.** A flag in `localStorage`, `my-shelfie:signed-in` = `1`,
set when sign-in, sign-up or `/me` yields a user and removed on "Log out". No secret, nothing
personal. A readable cookie would travel with every request for nothing; a distinct `401`
cannot exist, the cookie is gone. If `localStorage` fails (private mode), the page behaves as a
first visit.

**What the reader sees.** `/login` shows "Please sign in again" / «Нужно войти ещё раз» /
«Потрібно увійти ще раз» (`auth.login.again`) when `/me` answered `null` and the flag was set.
A first visit, a visit after "Log out", and a `/me` that failed (Render waking up) show the
plain form. The line sits in a `role="status"` container that is always mounted, so it is
announced; `next` is never displayed.

**Coming back.** `useRequireAuth` sends the reader to `/login?next=<encoded path and query>`;
after "Log out", to plain `/login`. Every link between the two forms (the 409 one included)
carries `next`. Following OWASP, the target must start with `/` and parse against our origin
with `new URL`. Dot segments let the parser turn `/..//evil` or `/./\evil` into a path that
starts with `//`, which a browser reads as another host: such a path is refused, and
`location.assign` receives the absolute URL (origin, path, query), never a bare path. `/login`,
`/register` (any case, trailing slash) and `/api/*` are not targets; anything else opens
`/dashboard`, as does a `next` that does not parse: sign-up is multi-step (principle 7), and
the error would land after the account exists. The full load also keeps the root `@panel` slot
from opening a book over the sign-in form.

## Trade-offs accepted

- **Another person on the same browser** sees "Please sign in again" until someone logs out.
- **Text typed in a failed save is lost on reload.** The field keeps it until then.
- **Hash fragments are not carried back**; none are used.
- **One more full page load** after signing in.
- **B signing in on A's expired form** opens A's address: A's book is a 404, A's library search
  shows. Nothing new leaks; the address is already in the browser history.

## Cost

`lib/return-to.ts` and `lib/signed-in-flag.ts`; `expired` and `signedOut` in
`AuthContextValue`; edits to `use-require-auth`, both forms and their pages (`Suspense` around
`useSearchParams`); one message key per language; tests. No server change, no dependency.

## Open questions

None.
