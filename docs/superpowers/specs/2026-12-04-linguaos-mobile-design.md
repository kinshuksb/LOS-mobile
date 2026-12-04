# LinguaOS mobile copy — design

Date: 2026-12-04
Status: awaiting approval

## Intent

Make LinguaOS usable on a phone. The PC build stays exactly as it is: the
original lives in `..\LOS-repo`, and every change here lands only in this
working copy (`LOS-repo - Copy`), which becomes the mobile build.

The user picked the smallest shape that keeps the product intact: **the same
desktop, tuned for phones**, not a separate phone-style launcher.

## Goals

- Every app is usable in portrait on a 320–430 px phone, and survives
  landscape: no clipped controls, no sideways scrolling, no unreachable UI.
- Phone-platform basics: content sized against the real visible viewport
  (`dvh`), safe-area padding for notches and home indicators, 16 px form
  text so iOS does not zoom on focus, and comfortable touch targets.
- Keep the desktop/tablet experience (>= 761 px) unchanged.

## Non-goals / anti-goals

- Not turning the shell into a home-screen launcher (option B was rejected).
- No new features, no i18n/transliteration/storage changes, no native
  wrapper, no new dependencies or build step.
- A failure is a phone build where Paint still has a sliver of canvas, or
  the Browser cannot go back because the button was hidden.

## Constraints

- Plain HTML/CSS/JS, static files, offline via the existing service worker.
- The current `@media (max-width: 760px)` layout is the mobile branch; stay
  on one breakpoint instead of adding many.
- The copy must remain a drop-in static site (`npm start`) and an
  installable PWA.

## Approaches considered

- **A. Responsive desktop (chosen):** keep the shell and apps, override only
  phone layout. Smallest change, all apps keep working.
- **B. Phone-style shell:** app grid home screen, no windows/taskbar. More
  code, less like the PC product. Rejected by the user.
- **C. Separate mobile app per screen:** duplicate each app markup for
  phones. Doubles maintenance for no benefit. Rejected.

## How it will be built

### 1. One mobile override sheet

Add `css/mobile.css`, loaded last in `index.html`, containing the phone
rules under one query:

```css
@media (max-width: 760px), (max-height: 520px) and (pointer: coarse) { ... }
```

The existing mobile blocks in the six stylesheets stay where they are; the
new sheet is the last-word override layer, not a refactor. Existing PC rules
stay untouched. Exception: the standalone Deadstop document has its own
`games/deadstop/style.css` and gets its phone rules there.

Landscape phones (for example 844×390) are wider than 760 px but still
phones. `js/core/windows.js` gets one shared helper:

```js
const isPhone = () =>
    window.matchMedia("(max-width: 760px), (max-height: 520px) and (pointer: coarse)").matches;
```

The three `window.innerWidth <= 760` checks (auto-maximize, drag, resize)
use it, so a rotated phone keeps the full-screen window. The combined media
query above applies the same phone styling.

### 2. Viewport and platform sizing

- `index.html` viewport meta gains `interactive-widget=resizes-content` so
  Android Chrome shrinks the layout when the keyboard opens.
- Add `100dvh` after existing `100vh` values for the desktop, windows and
  menus, so mobile browser bars do not cover the taskbar.
- Define `--safe-top`, `--safe-right`, `--safe-bottom` and `--safe-left`
  from `env(safe-area-inset-*)`. The taskbar height includes the bottom
  inset; maximized windows start at the top inset and end above the
  taskbar; window bars pad left/right; the desktop icon area starts below
  the top inset. In landscape the Start button and toolbars stay clear of
  notches.
- Mobile form controls (`.field`, `.tabs-url`, search inputs, file editor)
  become 16 px to stop iOS focus zoom.
- Touch targets in the taskbar, window bar, tab toolbar and file toolbar
  grow to ~40 px; the window title bar grows a touch to fit them.

### 3. Paint (the actual breakage)

At 390 px the two side panels (158 px + 198 px) leave a canvas about 110 px
wide. Phone layout becomes a grid:

- row 1, full width: the canvas (the reason the app exists);
- row 2, two columns: pens/erasers left, colours/size/actions right, each
  scrolling vertically.

Both panel columns stay visible and reachable; the canvas gets roughly
55–60% of the app height. Works in landscape too, where the canvas keeps the
full width.

### 4. Browser and YouTube (missing controls)

The current phone CSS hides back, forward, home and server-switch. Restore
all of them and wrap the toolbar into two rows on phones: URL on its own
row, action buttons below. Every navigation control remains reachable.

### 5. Overflow fixes in the other apps

- **Notes:** action row wraps to two rows on narrow phones instead of
  clipping Save.
- **Files:** path bar takes its own row; six 40 px tools fit below it. Grid
  stays 2–3 columns with larger items.
- **Settings:** wallpaper grid tracks become `minmax(0, 1fr)` so tiles
  cannot exceed the half-width column.
- **Deadstop:** on short/landscape viewports the game document scrolls
  internally instead of clipping the stats.
- **Taskbar/start menu:** keep the clock, language and profile reachable;
  rely on flex shrink + safe-area padding rather than hiding controls.
- **Desktop icons:** leave the existing measured grid alone; it already
  reflows into two columns on narrow phones.

### 6. Offline + version

- Add `css/mobile.css` to the service-worker precache and bump the cache
  name so phones pick up the new styles.
- Bump the displayed version (`js/core/config.js`, `package.json`, `sw.js`)
  to mark this mobile build.

### 7. Check

- Add one small `tests/mobile-assets.test.js`: `index.html` links
  `css/mobile.css` after every other stylesheet, and `sw.js` precaches it.
  This guards the two wiring mistakes that would leave phones unstyled or
  offline-broken.
- Visual verification with headless Edge/CDP at 320×568, 360×640, 390×844
  and 844×390 for the desktop, Paint, Browser, Notes, Files and Settings.
  Pass = `document.scrollWidth === innerWidth`, Paint canvas at least 55% of
  window width, and all toolbar buttons visible.
- `npm test` must stay green.

## Files touched

`index.html`, `css/mobile.css` (new), `games/deadstop/style.css`, `sw.js`,
`js/core/config.js`, `package.json`, `tests/mobile-assets.test.js` (new).
No app logic, storage, transliteration or language files change.

## Left to the builder

Exact pixel tuning of the Paint grid split and touch-target sizes, within
the ranges above.
