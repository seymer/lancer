# Lancer Privacy Policy

Last updated: November 21, 2026

Lancer does not operate a user-data backend and does not use analytics or tracking.

## Data stored by the extension

Navigation links, notes, settings, workspaces, and widget data are stored in your browser with `chrome.storage.local`. This data remains on the device unless you choose to use a feature that sends a request to an external service or enable browser sync.

Cross-device sync is off by default. If enabled in Settings, Read Later items and calendar notes are copied to `chrome.storage.sync` and handled by your browser account provider. Turning sync off does not delete an existing cloud copy; use the clear-sync action in Settings to remove Lancer's sync copies.

## External requests

The add/edit card dialog has an unchecked option to load a website favicon from `favicon.im`. Enabling it sends the website's domain to that service. Cards saved with a remote favicon continue to request their configured favicon provider when displayed; change the card to a local Remix icon to stop those requests. Lancer does not send your notes or other stored content to the favicon provider.

When you submit a search, your query is sent to the search engine selected in Settings. Opening a navigation link or a Read Later item also connects your browser to that destination.

## Browser permissions

- `storage`: Save extension data locally and, when enabled, sync Read Later items and calendar notes.
- `bookmarks`: Read bookmark folders for daily picks.
- `tabs`: Read the active tab for Read Later and related browser actions.
- `sidePanel`: Provide the side-panel interface.
- `notifications` and `alarms`: Schedule and display calendar-note reminders when enabled.

Lancer does not collect data on its own servers. External favicon providers, search engines, link destinations, and your browser account provider process requests according to their own privacy policies.
