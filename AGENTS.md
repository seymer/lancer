# Lancer — Chrome New Tab Extension

## Cursor Cloud specific instructions

### Overview

Lancer is a pure client-side Chrome/Edge new tab extension (Manifest V3). No backend, no database, no Docker. The only service to run is the Vite dev server.

### Key commands

See `package.json` scripts and the project-overview rule for the full list. Quick reference:

| Task | Command |
|------|---------|
| Install deps | `npm install` |
| Dev server | `npm run dev` (Vite + CRXJS on port 5173) |
| Typecheck | `npx tsc --noEmit` |
| Build | `npm run build` (`tsc && vite build`) |

### Dev server notes

- `npm run dev` starts Vite with the CRXJS plugin. It builds to `dist/` and the console says "Load dist as unpacked extension."
- For browser testing without loading as an unpacked extension, open `http://localhost:5173/src/pages/newtab/index.html` directly. The app falls back to `localStorage` when `chrome.storage` is unavailable.
- The popup page is at `http://localhost:5173/src/pages/popup/index.html` but requires Chrome extension APIs (`chrome.tabs`) that are not available outside the extension context, so it will not function in a plain browser tab.

### Lint / Tests

- There is no ESLint or Prettier configuration in this project. The only static analysis is the TypeScript compiler: `npx tsc --noEmit`.
- There are no automated test files (`*.test.*` / `*.spec.*`). Manual browser testing is the primary verification method.
