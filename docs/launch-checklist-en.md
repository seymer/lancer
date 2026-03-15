# Chrome Web Store launch checklist (English)

Use this list when submitting Lancer.

---

## Before you submit

- [ ] Build production: `npm run build`
- [ ] Test the built extension: load `dist/` from `chrome://extensions`
- [ ] Prepare store assets:
  - [ ] **Screenshots** — 1280×800 or 640×400; at least one, max 5. Suggested: new tab with link groups, sidebar with widgets, settings panel.
  - [ ] **Small promo tile** (optional) — 440×280
  - [ ] **Marquee** (optional) — 1400×560
- [ ] Host **Privacy Policy** at a public URL (e.g. GitHub Pages). Paste content from `docs/PRIVACY_POLICY.md` and add the URL in the store listing.

---

## In the Developer Dashboard

| Field | Source |
|-------|--------|
| **Short description** (132 chars max) | `docs/web-store-listing-en.md` → Short description |
| **Detailed description** | `docs/web-store-listing-en.md` → Detailed description |
| **Category** | Productivity |
| **Privacy policy URL** | Your hosted URL for the privacy policy |
| **Single purpose** (if asked) | `docs/web-store-listing-en.md` → Single purpose |
| **Permission justifications** | `docs/permission-justifications-en.md` |

---

## Package

- Upload the **ZIP of the `dist/` folder** (zip the contents of `dist/`, not the folder itself), or upload the unpacked `dist/` if the dashboard allows it. Check Chrome’s current “Package” instructions for the exact step.

---

## After submission

- [ ] Store may request a **demo video or more screenshots**; have a few extra screens ready.
- [ ] **Developer account** — One-time registration fee may apply (e.g. $5) for new publisher accounts.
