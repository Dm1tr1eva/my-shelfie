# Feature: interaction states and motion

**Last verified against code:** 2026-12-06

## What it does

Every control answers the pointer, the keyboard and the finger, and whatever appears or
disappears moves instead of jumping, unless the reader asked the system for reduced motion. The
rule is in `CLAUDE.md` ("UI states and motion"); this page is what is in place.

## Invariants

- Every link, button, summary, field and option has hover, `focus-visible`, active (pressed) and
  disabled states, from the shared classes or the base styles below.
- The focus ring is always visible from the keyboard: `:focus-visible` draws a 2px navy outline
  (light on navy surfaces, `focus-visible:outline-page`), and below 768px the page keeps
  `6rem` of scroll padding above the floating tab bar so a focused element is never under it.
- The header stays at the top while the page scrolls, and nothing the page scrolls to ends under
  it: links, buttons, fields, summaries, `[tabindex]` and `[id]` inside `main` and `footer` keep
  `scroll-margin-top` of the header's height plus 1rem, which focus by Tab, `#anchor` links and
  the focus returned to `main h1` honour (checked live at 320, 375, 768 and 1440: a focused
  element stops 16px below the header).
- Opening a book or Add a book leaves the page under it where it was. `globals.css` has no
  `scroll-padding-top`: Next reads it on every navigation and scrolled the page to the top when an
  overlay at `top: 0` opened. jsdom has no layout, so `app/sticky-top.test.tsx` only keeps a top
  scroll padding off the page — `scroll-padding`, `-top`, `-block` and `-block-start` in
  `globals.css`, `scroll-p-*`, `scroll-py-*` and `scroll-pt-*` there and on `<html>`, and
  `scrollPadding*` set from script; the scroll position itself is checked live (1440 and 375: scrolled to
  800, 1600 or 2400, a book or Add a book opens and `scrollY` stays).
- Durations and easings come only from the motion tokens. `app/motion-rules.test.ts` fails on
  an arbitrary or numeric Tailwind duration, delay or easing (`duration-[…]`, `duration-300`,
  `delay-75`, `ease-in-out`, `ease-linear`), on an arbitrary property `[transition…:…]` or
  `[animation…:…]`, on `animate-[…]`, on `transition…` or `animation…` in a JSX
  `style={{…}}` attribute, on a time or a `cubic-bezier` in `globals.css` outside `@theme`, on
  an `animate-*` that is not a token (Tailwind's own `spin`, `ping`, `pulse`, `bounce` are
  allowed), when the reduced-motion block stops applying to `*`, `::before` and `::after`, and
  on any time in that block other than `1ms` or `0ms`. A style object built outside a JSX
  attribute is not checked: reading every object literal for motion keys would flag data, not
  styles.
- A panel, dialog, popover or toast never stays half-gone: if its parent keeps it after the
  closing animation, it comes back and can be closed again.
- With `prefers-reduced-motion: reduce` every transition and animation lasts 1ms: changes are
  instant, and `animationend` still fires, so a closing panel still closes.

## Shape

**Tokens** (`client/app/globals.css`, `@theme`):

| Token | Value | Used for |
|---|---|---|
| `--duration-fast` | 120ms | hover, press, colour changes (the default for every `transition*`) |
| `--duration-base` | 200ms | fades, pop-ins, closing, small movements |
| `--duration-slow` | 300ms | a panel or sheet sliding in |
| `--ease-standard` | `cubic-bezier(0.2, 0, 0, 1)` | everything that appears or changes |
| `--ease-exit` | `cubic-bezier(0.4, 0, 1, 1)` | everything that leaves |

Animations, each with an `-in` and an `-out`: `fade` (scrims, expanded details), `pop` (dialogs,
popovers, menus, list boxes), `rise` (toasts), `sheet` (bottom sheets below 768px), `panel` (side
panels from 768px). `collapse` (an AI suggestion row leaving: its height through `grid-template-rows`
1fr to 0fr, and a fade) has no `-in`.

**Sticky header**: `AppNav`, `MobileHeader` and `PublicHeader` are `sticky top-0 z-40` and take
`h-header`, from the token `--spacing-header` (3.5rem, 4.25rem from 768px). z-40 puts them above
the page's popovers, lists and the tab bar (z-30 and below) and under overlays (z-50 and up),
whose scrim dims them. The privacy page's sticky contents stand 1.5rem under the header. Design:
[designs/sticky-top.md](../designs/sticky-top.md).

**Windows** stay anchored to the top: the centred `Drawer` (Add a book) keeps its top from 768px
and grows down as its content grows, scrolling inside once it reaches `100dvh - 7rem`; below
768px it is a full-height sheet. `ConfirmDialog` stands 18dvh from the top and never changes
height. The side panels and phone sheets are unchanged.

**Base styles** (`@layer base`): links, buttons, summaries, fields and options get a colour,
opacity and transform transition on `--duration-fast`; a pressed link or button is at 80%
opacity unless its own class says otherwise; a disabled control shows `cursor: not-allowed`.
`.btn-primary`, `.btn-outline`, `.btn-beige`, `.btn-round`, `.field` and `.link` carry their own
hover and pressed looks.

**Closing** (`client/lib/use-exit.ts`): `useExit(ref, onDone)` returns `leaving`, `leave` and
`onAnimationEnd`. `leave()` switches the element to its `-out` animation and calls `onDone` when
that animation ends (only its own: a child's `animationend` bubbling up is ignored; asking
twice calls `onDone` once); with no animation (jsdom, no CSS) it calls `onDone` at once. If
`onDone` returns `true` the parent is removing the element on its own time (a navigation) and it
stays in its last frame; otherwise it returns to its open state, so a parent that keeps it never
leaves an invisible layer over the page. `Drawer` (×, Escape, scrim), `ConfirmDialog` (Cancel,
Escape, scrim), `CoverLightbox` (×, Escape, a click anywhere), the popover card (Escape, a click
outside) and `Toast` (its timer, ×) close through it. `CoverLightbox` sits inside the book
panel but closes with its own `leave`, never `useOverlayClose`, which there is the panel's. `Drawer` also takes `beforeClose`, asked before the animation starts: the book panel
passes its "save what is unsaved" there, so a failed save keeps the panel open with its error
instead of sliding it away first, and its `onClose` navigates and returns `true`. An owner whose
action lives outside the `Drawer` closes it through `ref`, which hands it `leaveThen(next)`: the
Add a book window saves, then slides away, and only then goes to where the books landed.

**Closing by an action** animates the same way, in `--duration-base` (every `-out` animation
uses it). The action runs first; only when it succeeded does the overlay leave, so a failed save
or delete keeps it open with its error. Content inside a `Drawer` or a popover card closes it with
`useOverlayClose(fallback)` (the overlay's own exit, skipping `beforeClose`, since the action
already decided; outside an overlay it calls the fallback): "Show N books" applies the filters at
once and then slides the panel away, the series form's Done and Cancel, the goal editor's Save
and Cancel, Where are you now's Save and Cancel. A confirmation runs its action itself:
`ConfirmDialog` awaits `onConfirm`, which says whether it succeeded, with both buttons, Escape and
the scrim unavailable and the focus on the dialog meanwhile, so a slow delete cannot be cancelled
into a deleted item the reader still looks at. While it is open it (and `CoverLightbox`) takes Escape on `document` in
the capture phase, so the panel or sheet under it never hears Escape, wherever the focus is. On success it slides away and calls `onConfirmed`; on failure it slides
away as if cancelled and the parent shows the error. Deleting a book slides the dialog and the
panel away together, and the panel's `onClose` goes back once; deleting a series slides the
dialog away and then goes to the library. A toast's Undo and Retry run at once and the toast
slides away after, its buttons disabled meanwhile so a double click cannot undo twice. An exit
already under way is not replaced: Escape pressed while a confirmation slides away after Delete
still ends in `onConfirmed`.

**Opening**: `Drawer` slides up as a sheet below 768px and in from the right above, with the
scrim fading — unless it mounts with `appear={false}`, then it takes `animate-still` (an empty
keyframe, so `useExit` still slides it out): the book panel does this when it replaces its
`loading.tsx` placeholder, which has already slid in; dialogs and popovers pop in from their origin; the account menu and the select
and tag-input lists pop in; toasts rise; the series details expand with a fade on phones; the book panel's cover card
fades in, and fades out through `useExit` after Done or Escape (it is part
of the panel, not an overlay, so it does not use `useOverlayClose`).

## Trade-offs accepted

- **The series form on a wide screen switches back to the header at once.** It is part of the
  page there, not an overlay, so Done and Cancel change the mode instead of closing anything.
- **Finished in Where are you now closes the popover at once, before the finish is saved.** It is
  the row's action, the same as the row's own Finished: on success the book leaves the list with
  its row and popover, and a failure is shown in the row, which the open popover would cover.
- **Deleting a series on a phone slides only the dialog away.** The form's sheet goes with the
  page when the app moves to the library.
- **The account menu and the list boxes close instantly.** The menu is a native `<details>`;
  animating its close needs script for one rarely used menu.
- **A kept element slides back in.** When a parent keeps a closed drawer, dialog or popover,
  it replays its opening animation; nothing in the app keeps one today (the book panel asks
  `beforeClose` first).
- **A close that navigates trusts the navigation.** The book panel's `onClose` returns `true`,
  so if `router.back()` never landed the panel would stay in its last frame; no such case is
  known.
- **Pressed is opacity for most controls.** One rule covers every link and button; a control
  that needs another look sets its own `active:` class.
- **The Add a book window** follows the rule; its own controls are listed in
  [add-book.md](add-book.md). `Drawer` with `centered` slides up as a sheet on a phone and pops
  in from 768px. The toast waits while the pointer or the keyboard focus is on it.
- **A popover open on the page slides under the sticky header when the page scrolls.** It closes
  on the next click outside; following its anchor needs positioning code for a rare case.
- **Hover on touch screens** follows the browser: some keep the hover look until the next tap.

## Recovery

Nothing is stored.

## ADRs

None.
