# Changelog

## Unreleased

- Add local icon upload in the add/edit card dialog: PNG/JPG/WebP images are center-cropped to 64×64 and stored as compressed data URLs.
- Make `package.json` the single source of truth for the manifest version at build time.
- Share settings allowlists between storage normalization and backup import.
- Tighten the extension CSP by removing unused remote font/style origins.
- Update README and store listings to describe opt-in browser sync accurately.
- CI and release workflows now run consistency checks and tests; release tags are checked against the package version.

## 1.0.8

- Security and accessibility audit fixes: data validation, keyboard-accessible controls, favicon privacy opt-in, and rendering performance improvements.
- Full backup export/import with workspace, notes, read-later, calendar, and widget data.
