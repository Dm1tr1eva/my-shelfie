# Feature: auth

**Last verified against code:** 2026-12-06

## What it does

Register, log in, log out, and know who is currently signed in — the identity every other
feature (books) is scoped to. Backend since Stage 3; the frontend (this doc's newest part)
lets a browser actually use it.

## Invariants

- A session is a JWT in an `httpOnly` cookie, never readable from JavaScript, never stored in
  `localStorage`.
- Login answers the same generic error either way — "no such email" and "wrong password"
  both read `Invalid email or password`, and the page shows one banner without naming a field.
  Registration, by design, does say that an email is taken (`409`): the create-account page
  shows it under the email field with a link to sign in. See the trade-offs.
- Both bodies are validated with a strict schema (`server/validation/authSchemas.js`) before
  anything touches the database: an email that is not a string is a `400`, never a query.
- The frontend never talks to MongoDB, and never sees a password hash; it only ever sees
  `{ id, email, name }`.

## Endpoints

All mounted at `/api/auth`.

| Method and path | Auth required | Answers |
|---|---|---|
| `POST /register` | no | `201` with `{ id, email, name }`. `400` with `field: message` unless `email` is a valid address (at most 254 characters), `name` is 1–100 characters and `password` is 8 characters to 72 bytes; unknown fields are rejected. `409` if the email is taken. Does **not** set the session cookie — a client must call `/login` after. |
| `POST /login` | no | `200` with `{ id, email, name }`, sets the `token` cookie (`httpOnly`, `SameSite=Lax`, `Secure` when `NODE_ENV` is `production`, 30-day `maxAge`). `401` on any credential mismatch; `400` when `email` or `password` is missing or not a string. Accounts saved with a shorter password keep signing in: the length rule is on registration only. |
| `POST /logout` | no | `204`, clears the `token` cookie with the same attributes. Must be a server round trip: `httpOnly` means client JS cannot delete the cookie itself. |
| `GET /me` | no | `200` with `{ id, email, name }` for the signed-in user. `200` with `null` when there is no session: no cookie, an invalid or expired token, or a token whose user no longer exists. Like every signed-in request, it may renew the session (below). |

**Why `/me` answers `null` instead of `401`:** the frontend calls it on every page load to find
out who is signed in, and "nobody" is the normal answer for a first visit, not an error. The
browser logs every 4xx response as a console error no matter how the code handles it, so a
`401` here put a red error in the console of every signed-out visitor — and the course this
project is submitted to requires a clean console. `/me` therefore goes through
`optionalAuth` (sets `req.userId` when the cookie is valid, never rejects), while every books
route keeps `requireAuth` (`401` on a missing or invalid cookie). Both share one token check,
`authenticate` in `server/middleware/auth.js`.

## Sliding session

Added 2026-12-06, at the author's request: seven days from sign-in was too short.

- **A session lives 30 days after the last visit, not after sign-in.** The JWT's `expiresIn` and
  the cookie's `maxAge` both come from one constant, `SESSION_LIFETIME_SECONDS` in
  `server/constants/session.js`.
- **Renewal.** Any request with a valid token whose `iat` is more than 24 hours old
  (`SESSION_RENEWAL_AGE_SECONDS`) gets a new token with a fresh 30 days, in a `Set-Cookie` with
  the same attributes as sign-in (`setSessionCookie`, shared by login and the middleware). Both
  `requireAuth` and `optionalAuth` do it, so `/me` on page load is enough to keep a reader
  signed in. A younger token is not reissued: at most one new cookie a day per browser. So the
  real window is 29 to 30 days after the last visit.
- **Unchanged:** an expired, tampered or missing token is signed out (`/me` answers `null`, other
  routes `401`), with no cookie set; logout clears the cookie. A token signed before this change
  (7 days) is renewed to 30 on its first use after a day.
- **Only an existing user is renewed.** When a token is due, `authService.readSession(token)`
  looks the user up once (`userRepository.findById`) and renews only if the user is there; a
  younger token costs no database read. Without this, `/me` on every page load would keep a
  deleted user's token alive for ever. The middleware only writes the cookie. No server-side
  store, no new dependency.

## Shape

Backend, three layers since 2026-11-26: `controllers/authController.js` (validation, the
`409` / `401` answers, the session cookie, `dto/userDto.js` for `{ id, email, name }`) →
`services/authService.js` (the taken-email check, bcrypt hashing and comparison, signing the
30-day JWT and reading it back, with the renewal decision) → `repositories/userRepository.js` (`findByEmail`, `findById`, `create`, beside the
year goal's methods). No controller imports a model. The email is looked up exactly as the
schema leaves it — trimmed, not lower-cased — as before the move. Like every controller it
catches nothing: a validation failure is a `400` from `validation/validate.js`,
anything unexpected reaches the central handler, which answers `500` with the route's text
(`Registration failed`, `Login failed`, `Failed to fetch the current user`) —
[central-error-handler.md](../designs/central-error-handler.md). One difference kept from before:
an issue about the whole body (an unknown field) reads `: Unrecognized key: "x"` here, with no
`body` in front, unlike the other modules. Frontend
(`client/`): `lib/api.ts` (a `fetch` wrapper — always `credentials: "include"`, throws
`ApiError` with the backend's message) and `lib/auth-context.tsx` (`AuthProvider`/`useAuth`;
signing in and out also clears the SWR cache, whose keys are not per reader, so another account's
lists never show as cached data,
the single source of session state, checks `/me` once on mount). `app/login`,
`app/register` are thin pages around Client Components (`login-form.tsx`,
`register-form.tsx`, with show/hide password in `auth-fields.tsx`) — no Server Actions. Both
send you afterwards to the page you were sent from, or to Home, `/dashboard`; the logo while signed in goes to Home ([home-stats.md](home-stats.md)). See "Signing in again" below. The create-account page
validates per field with the same rule as the server and falls back to a banner for an error it
cannot place. Design: [public-pages.md](../designs/public-pages.md). While `/me` is
unanswered, `AppFrame` shows `AuthLoading` (a spinner, then after five seconds a note that the
server may be waking up) on every path except `/`, `/login`, `/register` and `/privacy`, which
draw at once — Render's free tier can take up to a minute to answer after a pause. Design:
[auth-loading-state.md](../designs/auth-loading-state.md).

**Why not Next.js's own auth pattern** (Server Actions + `next/headers` `cookies()` + Proxy):
that model assumes Next.js itself issues and reads the session cookie. Here the session is
issued by a separate Express origin. On `localhost` a host-only cookie happens to cross ports,
so it would appear to work in dev — but Stage 10 deploys the two to different real domains
(Vercel, Render), where a Next.js server process could never read it. Route protection is
client-side only: `AuthProvider` redirects on `status === "anonymous"`. This is a UX trade-off
(a short wait, with a loading message, before the redirect), not a security one — `requireAuth` still gates
every API response regardless of what the page shows. With the Stage 10 rewrites (below) the
cookie ends up on the Next.js origin, but Express still issues and checks it, so the
client-side model stays.

## Signing in again

Design: [sign-in-again.md](../designs/sign-in-again.md).

- A page behind sign-in sends a signed-out reader to `/login?next=<path and query, encoded>`
  (`lib/use-require-auth.ts`). Sign-in and sign-up read the first `next`; every link between the
  two forms keeps it, the one offered for a taken email included.
- **The return address** (`lib/return-to.ts`, `safeReturnUrl`): it must start with `/`, and
  `new URL(next, location.origin)` must parse and keep our origin (OWASP Unvalidated Redirects
  cheat sheet). The parser resolves dot segments, so `/..//evil.com`, `/.//evil.com`,
  `/%2e%2e//evil.com` and `/./\evil.com` come out as a path starting with `//`, which a browser
  reads as another host: a parsed path starting with `//` is refused. `/login`, `/register` (any
  case, with a trailing slash) and `/api/*` are not targets either. Anything refused, and a
  `next` that does not parse (`//[`), opens `/dashboard`; a parse error is not thrown, because
  after sign-up the account already exists and a retry would meet `409`. The result is always
  absolute, our origin plus the parsed path and query (the hash is dropped), so the browser can
  never read it as a scheme-relative address. After signing in the browser loads it afresh
  (`location.assign`): a soft navigation would let the root `@panel` slot open a book over the
  sign-in form.
- **The remembered reader** (`lib/signed-in-flag.ts`): `localStorage` key
  `my-shelfie:signed-in` holds `{ id, name, email }` of the last reader, written whenever `/me`,
  sign-in or sign-up yields a user, removed by "Log out" and by "Use another account". No
  secret. A value from before (`1`) or anything unreadable still means "someone was signed in
  here", with nothing remembered.
- **"Please sign in again"** (`auth.login.again`) shows above the sign-in form only when `/me`
  answered `null` and the key is set. A first visit, a visit after "Log out", and a `/me` that
  failed (Render waking up) show the plain form. The line lives in a `role="status"` container
  that is always mounted. With the dialog below, a reader sees it only by opening `/login`.
- **After "Log out"** the page goes to plain `/login`, without `next`: whoever signs in next
  starts at Home, not on the page the previous reader left. `useAuth().signedOut` tells
  `useRequireAuth` the reader left on purpose.

## Session expired dialog

Design: [session-expired.md](../designs/session-expired.md).
`components/session-expired-dialog.tsx`, drawn by `AppFrame`.

- **When:** (a) any request outside `/api/auth/` answers `401` while a reader is signed in in
  this tab; (b) a page that is not public (`/`, `/login`, `/register`, `/privacy` are) loads with
  `/me` `null` and the key set. In (b) `AppFrame` draws `components/session-shell.tsx` (header
  and shelf placeholders) instead of the page, so no `useRequireAuth` mounts to redirect;
  `/login` is left for a device where nobody signed in.
- **The `401` gate** (`lib/api.ts`, `setSignInGate`): while `status` is `authenticated`,
  `AuthProvider` registers a gate. A `401` waits on it instead of throwing; the first opens the
  dialog (`interrupted`), later ones share the wait. After the same reader signs in, each waiting
  request is sent once more with the same body: `requireAuth` answered before any handler ran,
  so nothing was written. For another account or "Use another account" the original `401` is
  thrown. A repeat that meets another `401` waits again behind a fresh dialog; it is never sent
  twice without a sign-in in between. Mid-use `status` and `user` stay as they were, so the page, an open panel, scroll and
  typed text stay mounted under the dialog.
- **The dialog:** a centred box from `md`, a bottom sheet below; the scrim blurs the page, the
  rest of `body` is `inert`, Tab stays inside, Escape is swallowed on `window` in the capture
  phase so it reaches no panel underneath, and there is no close button. It shows the account
  chip of the reader in memory or, after a reload, the remembered one, with a `hidden`
  `autocomplete="username"` input carrying the email for password managers; with nobody
  remembered it asks for the email as well. Focus goes to the first empty field and returns to
  where it was after the dialog leaves.
- **Signing in:** the button shows "Signing in…" and the fields are disabled. A `401` clears the
  password, marks it invalid and keeps focus there: "Wrong password", or "That email and
  password do not match an account" when the email was typed. Typing removes the error.
- **Same reader** (same id as the one in memory, else the remembered one, or nothing to
  compare): the dialog leaves, waiting requests retry and every SWR key revalidates in place.
  **Another id** (an account re-created with the same email): the SWR cache is cleared and
  `/dashboard` loads afresh. **"Use another account"** forgets the reader and loads `/login`
  afresh.

## Cross-origin cookies

The browser only exposes a credentialed response (`fetch` with `credentials: "include"`, how
the frontend sends the `httpOnly` cookie) when the server names the exact origin and answers
`Access-Control-Allow-Credentials: true`; a wildcard origin is refused. So the backend runs
`cors({ origin: CLIENT_URL, credentials: true })`, and `client/lib/api.ts` always sends
`credentials: "include"`. A bare `cors()` looks fine in a server-side test and fails only in a
real browser.

## Same origin through rewrites

`vercel.app` and `onrender.com` are different sites, so a cookie set by the API would be
third-party to the page, and Safari blocks those by default. The frontend therefore never calls
the API origin: `client/next.config.ts` rewrites `/api/:path*` to `API_ORIGIN`, and
`client/lib/api.ts` requests relative paths. The browser sees one origin, so the cookie is
first-party and CORS is not exercised from the browser — it stays configured for direct API
use. Development takes the same route, so a cookie bug shows locally. Whether the proxy passes
`Set-Cookie` through unchanged is confirmed by hand after the first deploy, per
[designs/deploy.md](../designs/deploy.md).

## Trade-offs accepted

- **Emails are compared as typed.** `Alice@example.com` and `alice@example.com` are two
  accounts, as they always were; lower-casing would change who can sign in to an existing
  account, so it waits for a decision of its own.
- **No CSRF token.** The cookie is `SameSite=Lax`, set explicitly (and `Secure` in
  production), which blocks the classic cross-site form-post CSRF shape. A `Lax` cookie is
  still sent on top-level GET navigations, which is acceptable because no GET endpoint changes
  state.
- **Client-side-only route gating** — see Shape.
- **A taken email is revealed at registration.** The handoff asks for it, and without email
  verification the alternative is a confusing silent failure. No rate limit on registration:
  one deployment, a handful of users (principle 2); revisit if it is ever opened wider.
- **A length rule only.** No strength meter and no breached-password check.
- **A stolen cookie lives as long as it is used, and cannot be revoked.** The session is a
  stateless JWT with no server-side store, so whoever holds the cookie keeps renewing it.
  Changing `JWT_SECRET` signs everybody out; nothing finer exists. The cookie is `httpOnly`,
  `Secure` and first-party, which is the defence we have; a revocation list waits for a real
  incident (principle 2).
- **Logout is per device.** It clears the cookie in that browser only; there is no "sign out
  everywhere", for the same reason.
- **A request racing "Log out" can sign the reader back in.** On the first visit of a day, a
  request already in flight when `POST /logout` is sent (an SWR revalidation on focus, say) may
  be answered later and set a renewed cookie after the cleared one. It needs both on the same
  second and a day-old token; the result is a reader still signed in, who can log out again.
- **No absolute cap.** A reader who visits at least once every 30 days is never asked to sign in
  again. The author chose this; a cap would mean a second claim in the token and a forced
  sign-in for the one reader the app has.
- **A failed login still answers `401`, and still shows up in the console.** That one is a
  real failure the user caused and is told about on the page; bending the status code to
  hide it would make the API lie. Only `/me`, where "nobody signed in" is the normal state,
  was changed.
- **The last reader's name and email stay on the device** until "Log out" or "Use another
  account", so another person on the same browser sees whose account it was in the dialog. The
  handoff chose the account chip over asking for the email every time.
- **Requests behind the dialog wait without a timeout**: the dialog cannot be dismissed.
- **A reader typing when the dialog opens** types on into the password field, which takes focus;
  a wrong password costs one more try.
- **Another tab signing in** does not close the dialog in this one.
- **No length cap on `next`**: nothing builds a long one; a hand-made one fails harmlessly.
- **Reader B signing in on reader A's expired form** opens A's address: A's book answers 404
  to B, and A's library search (`?q=`) shows in B's search field. Nothing new leaks: the address
  is already in the browser's history.
- **Client auth tests mock `fetch`**, they do not hit a live server the way the backend's
  Atlas integration tests do. The live cross-origin cookie round trip was checked by hand in
  a real browser for this PR (register → reload persists the session → logout → direct
  `/dashboard` visit while signed out redirects → login with the same credentials).

## Recovery

No known drift scenario yet — no user-deletion endpoint, no way for a `token` to outlive the
user it names except the JWT's own 30-day expiry, which self-heals: renewal checks that
the user still exists.

## ADRs

None yet.
