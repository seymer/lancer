# Lancer Security and Quality Review

Review date: 2026-11-21
Scope: Extension source, data validation, accessibility, privacy, build dependencies, and rendering performance.

## Outcome

The findings from the initial review have been addressed in code and documentation. Automated tests, production build, and the full dependency audit pass. Manual browser, screen-reader, and touch-device verification has not been performed, so this is not a claim of formal accessibility certification.

## Remediations

### Dependency and development-server security

- Upgraded the build toolchain and refreshed the lockfile; the prior 7 dependency advisories are no longer reported.
- Replaced wildcard dev-server CORS with a restrictive Chrome extension origin pattern in `vite.config.ts`.
- Added a regression test asserting that the configured CORS origin accepts an extension origin and rejects an arbitrary website origin.

### Keyboard accessibility

- Replaced the note-completion and deletion click targets with native buttons, including accessible names, state, and focus treatment.
- Replaced the group-collapse click target with a native button and exposed its expanded state and accessible name.
- Added regression tests for semantics, accessible state, and activation.

### Privacy and storage disclosure

- Rewrote `PRIVACY_POLICY.md` to distinguish local storage, opt-in browser sync, favicon-provider requests, search submissions, and normal link navigation.
- Updated settings copy to identify sync as off by default and clarify which data syncs and that disabling sync does not remove existing cloud copies.
- Made remote favicon loading an explicit, unchecked opt-in for new cards. The dialog discloses that the site domain is sent to `favicon.im`; existing cards saved with a remote favicon continue to request their configured provider until changed to a local icon.
- Added tests verifying that entering a site URL does not trigger a favicon request by default and that enabling the option does.

### Runtime data validation

- Added normalization for app data, notes, quick links, workspaces, and workspace data loaded from storage.
- Invalid collections fall back to safe defaults, and malformed entries are discarded rather than passed unchecked to rendering code.
- Added regression tests for malformed notes, groups, and workspace collections.

### Build output and widget work

- Fixed the stray CSS declaration around `.modal-footer-left`; the production build no longer emits the prior CSS syntax warning.
- Cached clock DOM references and updates greeting/calendar fields only when their period, date, or locale changes.
- Cached world-clock date/time formatters per timezone.
- Changed countdown refreshes to schedule at the next local midnight, avoiding hourly staleness after date rollover.
- Added regression tests for cached DOM work, cached formatters, and midnight countdown rollover.

## Verification

- `npm test`: passed, 12 tests across 3 files.
- `npm run build`: passed, TypeScript and Vite production build completed without CSS warnings.
- `npm audit --audit-level=moderate`: found 0 vulnerabilities.
- Locale key parity: 420 keys in each of the four locales, no mismatches.
- Manual browser, screen-reader, and touch-device checks: not performed.
