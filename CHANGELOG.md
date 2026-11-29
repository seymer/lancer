# Changelog

## 1.0.9

- Fixed dark brand logos (X/Twitter, GitHub, MDN and similar marks) staying bright after switching from dark to light theme. Their light and dark colours are now resolved from CSS custom properties, so theme changes update existing cards without a re-render.
- Removed the thick horizontal scrollbars at the bottom of the Read Later and calendar notes lists. Expanded action hit areas are now reserved inside their scroll containers, and both scrollbar axes are consistently slim.
- Kept the three Confirmations buttons on the same row as their label in the settings panel, including the longer Japanese label.
- Settings dropdowns now size to their content and use a themed chevron with more inset from the right border, instead of a stretched box with a browser arrow hugging the edge.
- The popup status message now expands a dedicated bottom strip below the action buttons instead of overlaying them, with balanced vertical padding, a matching surface, a subtle status dot and rounded bottom corners on the strip itself.
- Completed the release audit across accessibility, responsive layout, focus handling, validation and rendering performance. Dialogs and controls now expose consistent keyboard/ARIA semantics, settings changes no longer rebuild unrelated sections, and form errors are announced with `role="alert"` and invalid-field focus.
- Popup tab selection uses one native checkbox per URL group with a separate title button, a 44px hit area and focus restoration after rerenders.
- Refined quick-link editing, Read Later notes/grouping and the workspace indicator; added regression coverage for each audit batch.
- Read Later links now open through `chrome.tabs.create` / `chrome.tabs.update` instead of `window.open`, which could be blocked and could not open `file://` URLs. Absolute local file links are supported; when file access is disabled a hint is shown and the item is kept.
- Clicking a link no longer triggers two full list rebuilds (the storage echo already re-renders).
- Added a new "Open in" mode — **Focus / 已打开 / 定位**: if the link is already open it jumps to that tab (across windows when needed) instead of opening a duplicate. Matching ignores `www.` and URL fragments, understands `twitter.com` → `x.com`, and falls back to a new tab when nothing matches. Applies to Read Later links, nav cards, quick links and keyboard shortcuts.
- All collect flows (widget Add all / Select some, popup Save all / Save selected) clean up extra newtab pages and keep exactly one dashboard, across all windows. A banner appears on the newtab page only when duplicates exist, with a one-click cleanup action.
- Toolbar badge shows the number of real web tabs, colour-coded green / amber / red at 10 / 20 tabs.
- Local links show a port prefix (`3000 App`, `5173 Vite`) and the by-domain view groups them by `host:port`.
- Settings "Open in" buttons use concise labels and a stable order so they fit the panel.
- The popup tab list collapses tabs with the same URL into one `Nx` row, marks links already saved in Read Later, shows a tab/duplicate summary, and can jump to a tab by clicking its title. "Close only" removes tabs without saving them.
- Read Later group actions are consolidated into a "..." menu. A group (or the ungrouped bundle) can be moved to a navigation group in the current workspace or exported to a bookmark folder under Other bookmarks. The bundle is removed from Read Later after a successful transfer, and the dashboard refreshes after a navigation transfer.
- Added a three-level "Confirmations" setting (All / Essential / Never, default Essential). Secondary confirms were removed from reversible actions — restoring/opening tabs, closing already-saved tabs, single-item deletes and dedupe — which now show an Undo toast instead. Irreversible operations (clearing lists/cloud data, restoring presets/defaults, deleting workspaces) keep their confirmation.
- Quote import now uses an explicit Merge / Replace / Cancel chooser instead of abusing OK/Cancel on a confirmation dialog.
- Regression tests added for link opening modes, focus matching, tab cleanup, badge and local link labels.

## 1.0.8

- Add local icon upload in the add/edit card dialog: PNG/JPG/WebP images are center-cropped to 64×64 and stored as compressed data URLs.
- Make `package.json` the single source of truth for the manifest version at build time.
- Share settings allowlists between storage normalization and backup import.
- Tighten the extension CSP by removing unused remote font/style origins.
- Update README and store listings to describe opt-in browser sync accurately.
- CI and release workflows now run consistency checks and tests; release tags are checked against the package version.
- Security and accessibility audit fixes: data validation, keyboard-accessible controls, favicon privacy opt-in, and rendering performance improvements.
- Full backup export/import with workspace, notes, read-later, calendar, and widget data.
