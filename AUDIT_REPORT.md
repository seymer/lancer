# Lancer Security and Quality Review

Review date: 2026-11-23 (follow-up 2026-11-28)
Scope: Extension source, data validation, accessibility, privacy, build dependencies, timer lifecycles, and rendering performance.

## Outcome

All identified findings across accessibility, lifecycle cleanup, privacy safeguards, and test coverage have been addressed in code and documentation.

## Remediations

### Accessibility & Keyboard Ergonomics

- Added global `Escape` key listeners and automated focus restoration across all modal dialogs (`CountdownModal`, `GroupModal`, `CityPickerModal`, `QuotesModal`, `QuickLinkModal`, `WorkspaceModal`, and `ImportModeModal`).
- Upgraded the Read-Later item deletion triggers from non-semantic spans to native `<button type="button">` with descriptive `aria-label`s and visible focus states.
- Replaced plain text day elements in `CalendarPopover` with native, keyboard-navigable `<button type="button">` cells with `aria-pressed` states and focus indicators.
- Popup tab selection now uses one native checkbox per URL group with a separate title button, keyboard activation, a 44px hit area and focus restoration after rerenders.
- Localized previously hardcoded calendar navigation labels (`Previous month` / `Next month`) across all 4 locales.

### Timer Lifecycles & Resource Cleanup

- Fixed the timer cleanup leak in `CountdownWidget.destroy()`, ensuring `clearTimeout(this.timer)` is called and references are nulled to prevent stale midnight executions.
- Added regression tests verifying cleanup on destroy.

### Privacy & Intranet Host Protection

- Hardened `isIntranetHost()` to prevent loopback (`localhost`, `127.0.0.1`, `127.*`, `::1`, `[::1]`, `0.0.0.0`), link-local (`169.254.*`), and private domain suffixes (`.lan`, `.home`, `.corp`) from leaking to external favicon lookup services.
- Corrected attribute escaping in `ReadLaterWidget.ts` (`escAttr` on `data-url`).
- Dynamically calculate live UTC offsets in `CityPickerModal` via `Intl.DateTimeFormat` so Daylight Saving Time (DST) changes are reflected accurately.

### Testing & CI Consistency

- Added `tests/share-codec.test.ts` verifying `readLaterShare` encoding, decoding, validation, and malicious URI filtering.
- Added tests for `CountdownWidget` destroy cleanup and `isIntranetHost` boundaries in `tests/widgets.test.ts` and `tests/audit-regressions.test.ts`.
- Ensured consistency check script `scripts/check-consistency.mjs` and `"check"` task in `package.json` are aligned with CI workflows.

## Verification

- Automated test suites: `tests/audit-regressions.test.ts`, `tests/dev-cors.test.ts`, `tests/widgets.test.ts`, `tests/icon-upload.test.ts`, `tests/import-injection.test.ts`, and `tests/share-codec.test.ts`.
- Locale key parity: 467 keys in each of the four locales (`zh-CN`, `zh-TW`, `en`, `ja`) with 100% key parity and matching placeholders.
- Version parity: `package.json` and `manifest.json` matched at `1.0.9`.

## 2026-11-27 Follow-up Fixes

Scope: new tab, popup, side panel, shared components, storage, import/export, URL privacy and responsive layout.

### Cross-page data consistency

- Replaced timer-based "self write" guesses in the new tab and side panel with `subscribeDataStorage()`.
- `storage.ts` now serializes writes per key, recognizes its own `onChanged` events, re-merges optimistic concurrent writes, and syncs the final persisted value back into the caller's object.
- Global settings saves no longer copy the active workspace's groups into the legacy global record, so workspace data cannot be contaminated by a settings change.
- Workspace switches are queued and generation-guarded; user-initiated switches use `pushState` while hash/back-forward navigation does not create duplicate history entries.

### Accessibility & keyboard ergonomics

- Added a localized skip link, a native calendar button with `aria-expanded`, localized icon-button labels, and a focus trap for the topmost visible overlay.
- Global shortcuts are suppressed while a dialog or settings panel is open, and the date label updates on wall-clock minute boundaries with proper teardown.
- Popup uses a semantic `<main>`, real disabled buttons, an associated group-name label, keyboard-accessible title buttons, focus restoration between views, and a body-level live status strip below the views.
- Components share `dialogA11y.ts` for stacked-dialog focus handling; selection rows and drag/reorder controls expose correct roles and labels.
- World-clock management follows Apple's split: the `+` picker only searches and chooses a city (already-added cities show a checkmark and close the picker after selection), while the widget's manage button opens a separate dialog for `↑` / `↓` reorder, delete with undo, custom IANA timezones, and DST-correct offsets.

### Import, URL & privacy hardening

- Backup import uses shared allowlists and collection limits; `syncEnabled` remains device-local and is never restored from a backup.
- URL normalization strips control characters, rejects script/data URLs, and centralizes file-scheme access checks before programmatic navigation or bulk opening.
- Favicon lookups only receive validated hostnames; intranet, loopback, CGNAT and raw domain-override values are never forwarded to third-party services.

### Performance & responsive layout

- Duplicate-newtab checks are debounced, and redundant full re-renders were removed from routine storage updates.
- Preserved the quick-links `1fr auto 1fr` grid contract, fluid `clamp()` sizing and ellipsis chain for long Read Later titles.
- Tokenized z-index and contrast colors, added 44px touch targets, and made toasts wrap within the viewport.

### Verification

- `npx tsc --noEmit`, `npm run build`, `npm run check`, and `git diff --check`: all passed.
- `npm test`: 28 files / 143 tests passed.
- Headless Brave/CDP checks at 320, 400, 600, 901, 1065, and 1280px: no horizontal overflow, no topbar overlap, and the quick-links menu was hit-testable at every width.
- Computed quick-links grid stayed `1fr auto 1fr` with the center in column 2, actions in column 3 (`justify-self: end`), and no `position: relative` / custom `z-index` on the menu button.
- Long Read Later titles remained ellipsized (`scrollWidth > clientWidth`, `text-overflow: ellipsis`, `overflow: hidden`), and long toasts wrapped without widening the page.

## 2026-11-28 Release Pass

Scope: final audit closeout across four batches (1 critical, 1 high, 10 medium groups, 5 low groups).

### Fixes

- Responsive layout: contained settings rows and calendar day hit areas without changing the one-row topbar, `1fr auto 1fr` quick-links grid, 52px/40px bar heights or long-title ellipsis chain.
- Performance: settings refresh now reconciles controls instead of rebuilding unrelated sections.
- Accessibility: restored keyboard equivalents and dialog semantics for add-card, Read Later, quick-link reorder, bookmark folder picking, calendar, workspace and settings controls.
- Validation: group, quick-link, workspace and card dialogs now expose visible `role="alert"` errors, `aria-invalid` state and focus on the invalid field.
- Popup: separated the native group checkbox from the tab title button, restored focus to the same control after rerenders and kept a 44px hit area.
- Release metadata: bumped to `1.0.9` and promoted the changelog entries.

### Verification

- `npx tsc --noEmit`, `npm test` (28 files / 143 tests), `npm run check` (`v1.0.9`, 4 locales with 467 keys each), `npm run build` and `git diff --check`: all passed.
- CDP smoke checks passed for dark/light themes at 320–1280px, Japanese settings at 375px, adjacent calendar day hit testing, quick-link arrow reorder, Read Later disclosure semantics, calendar dialog focus, batch 4b form validation and popup checkbox semantics.
- Screen reader and physical touch-device verification remain manual steps before store submission.

## 2026-11-28 Follow-up: Brand Logo Contrast

### Fix

- Dark brand logos (X/Twitter, GitHub, MDN, Notion and similar marks) were rendered with a bright inline colour in dark theme. Switching to light theme kept that inline colour while the card background became light, leaving the logos almost invisible. `renderIconEl()` now exposes the brand colour and its dark-surface variant as CSS custom properties; the theme selector resolves the right variant for already-rendered cards without a re-render.

### Verification

- Added `tests/icon-theme-contrast.test.ts` covering the affected logos, non-remix inline colours, optional tinted backgrounds and the theme selector contract.
- CDP check confirmed both themes and the dark → light → dark switch: the three reported logos stay at 16.6:1+ on dark cards and 17:1+ on light cards, with no uncaught runtime exceptions.

## 2026-11-28 Follow-up: List Scrollbars

### Fix

- The Read Later and calendar notes lists showed a thick bottom scrollbar because the expanded `::after` hit areas on trailing action buttons extended beyond their scroll containers. The global `::-webkit-scrollbar` also set only `width`, leaving the horizontal axis at the browser default. The lists now reserve inline-end padding for those hit areas, and both scrollbar axes are set to 4px with `scrollbar-width: thin` for browsers that use the standard property.

### Verification

- Added `tests/scrollbar-layout.test.ts` covering the scrollbar height, the reserved list padding, and the continued presence of the 44px hit-area expansions.
- CDP checks at 320, 375, 768 and 1280px confirm both lists have `scrollWidth === clientWidth` (no horizontal overflow) and computed scrollbars of 4px on each axis.

## 2026-11-28 Follow-up: Settings Confirmations Row

### Fix

- The Confirmations label and its three buttons exceeded the 300px settings panel's content width, so the whole button group wrapped to a second line. The row now has its own compact class with tighter row/button gaps and padding, while the existing `::after` expansion keeps each button's hit area at about 44px.

### Verification

- Added `tests/settings-confirm-layout.test.ts` covering the row class, compact spacing and preserved hit-area expansion.
- CDP checks in all four locales at 320 and 1280px confirm the three buttons stay aligned on the same line as the label; Japanese is the tightest case at 242px of the available 247px.

## 2026-11-28 Follow-up: Settings Select Arrows

### Fix

- Settings selects inherited `width: 100%` and were capped at 55% of the row, so each box was stretched to about 136px. The browser's native arrow also hugged the right border. They now use `width: auto` with `flex: 0 1 auto`, and a themed SVG chevron replaces the native arrow with 10px of inset from the border plus 32px of trailing padding. Long option labels still shrink within the same 55% cap.

### Verification

- Added `tests/settings-select-layout.test.ts` covering the content-sized select, the custom chevron inset and the light-theme colour variant.
- CDP checks in both themes and all four locales at 320 and 1280px confirm the selects stay within their 55% cap. Pixel sampling puts the chevron about 12px inside the right edge of the box, matching the left text inset.

## 2026-11-28 Follow-up: Popup Status Strip

### Fix

- The popup toast was fixed to the bottom of the viewport, so the invalid-tab message covered the bottom row of action buttons. It is now a normal-flow body-level flex item after the switchable views. Its transition expands the popup height, keeping the message visible in both views without overlapping controls.
- The strip's old 26px height plus a bottom-only 10px padding left the text 1px from the top and 12px from the bottom. It now uses symmetric 7px padding, a 15px line-height in a 29px strip, the secondary surface colour, an inset hairline, a small status dot and 10px bottom corners on the strip itself, so it reads as part of the popup's existing card/button language. The native Chrome popup frame cannot be reshaped by extension CSS, so no `body` border-radius is applied.

### Verification

- Added `tests/popup-toast-layout.test.ts` covering the flex column body, the non-fixed status strip, its symmetric padding, status dot and single body-level live region after both views.
- CDP check confirms the visible status strip starts at or below the last action button's bottom edge, with no action covered, and that the text has equal top/bottom clearance inside the strip.
