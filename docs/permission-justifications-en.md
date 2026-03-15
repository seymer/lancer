# Chrome Web Store — Permission justifications (English)

When submitting, Chrome may ask why the extension needs each permission. Use the text below in the "Justification" or "Details" field for each permission.

---

## Permissions

| Permission | Justification |
|------------|---------------|
| **storage** | Used to save the user’s link groups, settings, notes, quick links, and read-later list locally in the browser. No data is sent to any server. |
| **bookmarks** | Used only by the “Bookmark pick of the day” sidebar widget to read the list of bookmark folders and URLs from the chosen folder, so one link can be suggested per day. Bookmarks are not modified. |
| **tabs** | Used by the read-later feature: when the user clicks “Add current tab” or “Add all tabs” in the extension popup, the extension reads the title and URL of the current tab or all open tabs to add them to the read-later list. Tab content is not read. |

---

## Host permissions

| Host | Justification |
|------|----------------|
| **https://icon.horse/** | Optional favicon service: when the user chooses “auto” icon for a link, the extension may fetch a favicon from this service to display on the card. |
| **https://s2.googleusercontent.com/** | When using Google’s favicon endpoint for “auto” icons (e.g. for Google domains), the extension fetches favicon images from this host. |
| **https://www.google.com/s2/** | Same as above: Google’s favicon API used for link card icons when the user selects automatic favicon. |
