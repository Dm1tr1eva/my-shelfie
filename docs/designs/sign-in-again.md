# Design: sign in again, and come back

## Problem

When the seven-day session ends, the next page load sends the reader to `/login` with no word
of why (`client/lib/use-require-auth.ts:13`, a bare `router.replace("/login")`), and signing in
always opens Home (`client/components/login-form.tsx:31`), not the book or series they had
open. The app cannot tell "your sign-in ran out" from "first visit": the `httpOnly` cookie
disappears at expiry and `/api/auth/me` answers `null` either way.

## Out of scope

Warning before expiry, extending the session, a session-length change, server changes, a
global handler for a `401` in the middle of a page.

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
removed on "Log out". No secret, nothing personal: only that this browser signed in and did not sign out. It beats the alternatives: a readable cookie would travel
with every request for nothing; a distinct `401` cannot exist, as the expired cookie is gone.
`localStorage` can fail (private mode): then the flag is simply absent and the page behaves as
a first visit.

**What the reader sees.** `/login` shows "Please sign in again" / «Нужно войти ещё раз» /
«Потрібно увійти ще раз» above the form when the flag is set and nobody is signed in. A first
visit, and a visit after "Log out", show the plain form. A `role="status"` line: information,
not an error.

**Coming back.** `useRequireAuth` sends the reader to `/login?next=<path and query>` of the page
they were on. Sign-in reads `next`; the link to create an account carries it, and so does the
way back. The target is used only if it starts with `/`, contains no backslash or control
character, and `new URL(next, location.origin)` keeps our origin; `/login` and `/register` are
not targets. Anything else opens `/dashboard`. After sign-in the browser loads the target
afresh (`location.assign`): a book address then shows the panel over the library, as a direct
visit does, instead of the root `@panel` slot opening it over the sign-in form; nothing from
the signed-out state is cached either.

**A `401` mid-page.** A save that fails because the sign-in ran out already says "Please sign
in again" (`errors.server.invalidToken`) and keeps the typed text in its field (the book
panel's autosave). Reloading then leads here and back. A global interceptor would need a
trigger: a tab left open past seven days and then edited; it has not happened, so it is not
built.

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
