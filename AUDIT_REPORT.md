# Lancer Security and Quality Review

Review date: 2026-11-23
Scope: Extension source, data validation, accessibility, privacy, build dependencies, timer lifecycles, and rendering performance.

## Outcome

All identified findings across accessibility, lifecycle cleanup, privacy safeguards, and test coverage have been addressed in code and documentation.

## Remediations

### Accessibility & Keyboard Ergonomics

- Added global `Escape` key listeners and automated focus restoration across all modal dialogs (`CountdownModal`, `GroupModal`, `CityPickerModal`, `QuotesModal`, `QuickLinkModal`, `WorkspaceModal`, and `ImportModeModal`).
- Upgraded the Read-Later item deletion triggers from non-semantic spans to native `<button type="button">` with descriptive `aria-label`s and visible focus states.
- Replaced plain text day elements in `CalendarPopover` with native, keyboard-navigable `<button type="button">` cells with `aria-pressed` states and focus indicators.
- Added ARIA checkbox semantics (`role="checkbox"`, `aria-checked`, `tabindex="0"`) and keyboard activation (`Space` / `Enter`) for the tab selection list in `popup.ts`.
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
- Locale key parity: 425 keys in each of the four locales (`zh-CN`, `zh-TW`, `en`, `ja`) with 100% key parity.
- Version parity: `package.json` and `manifest.json` matched at `1.0.8`.
