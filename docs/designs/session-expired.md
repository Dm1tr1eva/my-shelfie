# Design: "Your session has ended" dialog

## Problem

A reader whose session ran out loses their place. On a page load `/me` answers `null` and
`useRequireAuth` (`lib/use-require-auth.ts:13`) sends them to `/login`: page, panel and scroll
are gone. Mid-use a `401` is not handled: each caller of `lib/api.ts` throws its own error.
With sliding sessions the common case is opening the app after 30 quiet days.

## Out of scope

Google sign-in (it will take the password slot), tabs agreeing on a sign-in, a timeout for
waiting requests, the public pages (`/`, `/login`, `/register`, `/privacy`).

## Scale assumptions

One reader per tab, a few per device. A mid-use `401` is rare once sessions slide; a handful
of requests may be in flight.

## Approach

**One gate in `apiFetch`.** While a reader is signed in, `AuthProvider` registers a gate in
`lib/api.ts`. A `401` from any path outside `/api/auth/` waits on it instead of throwing; the
first opens the dialog, later ones share the wait. The gate answers *retry* when the same
reader signs in, and the request is sent once more with the same body; *drop* for another
reader or "Use another account", and the original `401` is thrown.

**A failed save is retried, not reported.** The `401` comes from `requireAuth` before any
handler runs, so nothing was written and a repeat cannot double a write. Showing the error
loses: the reader would redo each save by hand, and autosaves would say "Could not save" under
a dialog they cannot reach. Meanwhile the save looks slow.

**Nothing unmounts.** Mid-use, `status` stays `authenticated` and `user` stays; only
`interrupted` turns on. SWR keys, the page, an open panel and every draft (component state)
stay. The dialog is portalled to `body`, the rest of `body` gets `inert`, the scrim blurs it.
Focus returns to where it was.

**On a page load** with `/me` `null` and the flag set, `AppFrame` draws a skeleton shell under
the dialog instead of the page, and `useRequireAuth` does not redirect. After sign-in the
opened page mounts and loads.

**Remembered reader.** `my-shelfie:signed-in` holds `{ id, name, email }` instead of `1`,
written whenever `/me` or a sign-in yields a user, removed by "Log out" and "Use another
account". An old `1` counts as signed in with nothing remembered: the dialog asks for the
email too.

**Same reader or another.** The returned id is compared with the reader in memory, else the
remembered one. Same (or nothing to compare): the dialog leaves, waiting requests retry, every
SWR key revalidates in place. Another: the gate drops, the SWR cache is cleared and
`/dashboard` loads afresh. "Use another account" forgets the reader and loads `/login` afresh.

**Password managers.** The chip variant carries `<input hidden autocomplete="username">` with
the email, as Chromium's password form guidance suggests; it stays out of the tab order.

## Trade-offs accepted

- **Name and email stay on the device** until "Log out" or "Use another account": someone else
  on the browser sees whose account it was. The handoff chose the chip over typing.
- **Waiting requests never time out**: the dialog cannot be dismissed.
- **The previous reader's drafts are dropped** when another reader signs in: never writing A's
  text into B's account outranks keeping it.
- **In the email variant a wrong email reads like a wrong password**: the server does not say
  which.
- **Another tab signing in** does not close this dialog.

## Cost

New: `components/session-expired-dialog.tsx`, `components/session-shell.tsx`, tests. Changed:
`lib/api.ts`, `lib/auth-context.tsx`, `lib/signed-in-flag.ts`, `lib/use-require-auth.ts`,
`components/app-frame.tsx`, messages, docs. No server change or dependency; ~600 lines.

## Open questions

Should another tab's sign-in close the dialog (a `storage` event would)?
