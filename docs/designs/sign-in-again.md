# Design: sign in again, and come back

## Problem

When the seven-day session ends, the next page load sends the reader to `/login` with no word
of why (`client/lib/use-require-auth.ts:13`, a bare `router.replace("/login")`), and signing in
always opens Home (`client/components/login-form.tsx:31`), not the book or series they had
open. The app cannot tell "your sign-in ran out" from "first visit": the `httpOnly` cookie
disappears at expiry and `/api/auth/me` answers `null` either way.

## Out of scope

Warning before expiry, extending the session, server changes, a length cap on `next`, a global
handler for a `401` mid-page: a save that fails then already says "Please sign in again" and
keeps the typed text (the panel's autosave); a reload leads here. Its trigger, a tab left open
past seven days and edited, has not happened.

## Scale assumptions

A sign-in a week per reader; a handful of readers.

## Approach

**Sources.** The Home Office pattern "Manage a service timing out" asks to say that a timeout
happened and, on signing back in, to "take them back to the home page or journey they were on";
DWP "Manage a session timeout" and ONS "Sorry, you need to sign in again" say the same, without
jargon. OWASP's Unvalidated Redirects cheat sheet: accept only local return URLs, checked with
a URL parser against our origin, never by prefix.

**Knowing the reader was signed in.** A flag in `localStorage`, `my-shelfie:signed-in` = `1`,
set whenever the app knows someone is signed in (sign-in, sign-up, `/me` answering a user) and
removed on "Log out". No secret, nothing personal: only that this browser signed in and did not
sign out. A readable cookie would travel
with every request for nothing; a distinct `401` cannot exist, the cookie is gone.
`localStorage` can fail (private mode): then the flag is simply absent and the page behaves as
a first visit.

**What the reader sees.** `/login` shows "Please sign in again" / «Нужно войти ещё раз» /
«Потрібно увійти ще раз» (`auth.login.again`) when `/me` answered `null` and the flag was set.
A first visit, a visit after "Log out", and a `/me` that failed (Render waking up) show the
plain form. The line sits in a `role="status"` container that is always mounted, so it is
announced; `next` is never displayed.

**Coming back.** `useRequireAuth` reads the path and query in its effect and sends the reader to
`/login?next=<encoded>`; after "Log out" it sends to plain `/login`. Sign-in reads the first
`next`; every link between the two forms (the 409 one included) carries it. Following OWASP,
the target must start with `/`, `new URL(next, location.origin)` must keep our origin, and
only that parsed URL's path and query are used; `/login`, `/register` (any case, a trailing
slash) and `/api/*` are not targets. The parser turns `//evil`, `/\evil` and a tab or newline
into a foreign host, so no prefix rules are needed. Anything else opens `/dashboard`. After
sign-in the browser loads the target afresh (`location.assign`): the root `@panel` slot would
otherwise open a book over the sign-in form.

## Trade-offs accepted

- **Another person on the same browser** sees "Please sign in again" until someone logs out.
- **Text typed in a failed save is lost on reload.** The field keeps it until then.
- **Hash fragments are not carried back**; none are used.
- **One more full page load** after signing in.

## Cost

One small module (`lib/return-to.ts`), edits to `auth-context`, `use-require-auth`, the two
forms and their pages (a `Suspense` around `useSearchParams`), one message key per language,
tests. No server change, no dependency.

## Open questions

None.
