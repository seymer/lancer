# Lancer — Agent Guide

Chrome/Edge new tab page extension. Vanilla TypeScript + Vite + CRXJS (Manifest V3). No framework — all DOM manipulation is imperative.

## Verification Commands

```bash
npx tsc --noEmit          # typecheck (~30-50s) — run after every change
npm run build             # full build: tsc && vite build
npm run dev               # dev server with HMR (port 5173)
```

**No test framework exists yet.** The only programmatic validation is `npx tsc --noEmit`. Always run it before committing.

## Complete File Map

```
src/
  pages/newtab/
    main.ts              # Entry point: init, event wiring, group CRUD, search, theme
    sidebar.ts           # Sidebar widget mounting, ordering, Sortable.js drag
    data-io.ts           # Import/export JSON (overwrite or merge mode)
    style.css            # ALL newtab styles (1281 lines — see CSS Section Index below)
    index.html           # Newtab HTML shell
  pages/popup/
    popup.ts             # Extension popup: "add current tab to read-later"
    popup.css            # Popup styles (450 lines)
    index.html           # Popup HTML shell
  components/
    NavCard.ts           # Factory: createNavCard() — card with ⋯ context menu
    GroupBlock.ts        # Factory: createGroupBlock() — card group with Sortable.js
    AddCardModal.ts      # Class: AddCardModal — add/edit nav card modal
    ConfirmModal.ts      # Class: ConfirmModal — generic yes/no confirmation
    GroupModal.ts        # Class: GroupModal — add/rename group
    ImportModeModal.ts   # Class: ImportModeModal — overwrite vs merge picker
    QuickLinkModal.ts    # Class: QuickLinkModal — edit quick link
    QuotesModal.ts       # Class: QuotesModal — manage daily wisdom quotes
    SettingsPanel.ts     # Class: SettingsPanel — slide-out settings panel
    QuickLinks.ts        # Factory: renderQuickLinks() — top quick-links bar
    SearchBar.ts         # Utility: filterNavItems() — fuzzy search over groups
    ReadLaterWidget.ts   # Class: ReadLaterWidget (~650 lines, largest component)
    ClockWidget.ts       # Class: ClockWidget — real-time clock
    NoteWidget.ts        # Class: NoteWidget — to-do/notes
    BookmarkPickWidget.ts # Class: BookmarkPickWidget — random bookmark
    DailyWisdomWidget.ts # Class: DailyWisdomWidget — daily quote
  i18n.ts                # All 4 locales inline: zh-CN, zh-TW, en, ja (~800 lines)
  types/index.ts         # All TypeScript interfaces and type aliases
  store/storage.ts       # chrome.storage.local persistence (localStorage fallback in dev)
  data/dailyWisdom.ts    # Default quotes data + read/save helpers
  utils/
    escHtml.ts           # escHtml(), sanitizeHref() — XSS prevention
    icon.ts              # Icon rendering: renderIconEl(), icon matching, search (~480 lines)
    icon-logos.ts        # Logo favicon mapping for known domains
    icon-remix-full.json # Full Remix Icon catalog (DO NOT EDIT — large generated JSON)
    time.ts              # formatCalendarMini(), time helpers
```

## Data Flow

```
chrome.storage.local → loadData() → appData (module-level in main.ts)
  → components receive data via constructor args / callbacks
  → mutations: modify appData → saveData(appData) → re-render affected UI
```

Key storage keys: `lancer_data` (AppData), `lancer_notes`, `lancer_quick_links`, `lancer_read_later`.

## Component Patterns

Two patterns coexist:

**Class-based** (modals, widgets): constructor builds DOM, `mount(parent)` appends it.
```typescript
class MyWidget {
  private el: HTMLElement
  constructor(deps: SomeDeps) { this.el = this.build() }
  private build(): HTMLElement { ... }
  mount(parent: HTMLElement): void { parent.appendChild(this.el) }
}
```

**Factory functions** (cards, groups): return an `HTMLElement` directly.
```typescript
function createNavCard(item: NavItem, settings: AppSettings, cbs: NavCardCallbacks): HTMLElement
```

## Component API Quick Reference

| Component | Type | Constructor / Args | Key Callbacks |
|-----------|------|-------------------|---------------|
| `NavCard` | factory | `(item, settings, cbs, opts?)` | `onEdit(item)`, `onDelete(item)` |
| `GroupBlock` | factory | `(group, settings, cbs)` | `onAddCard(groupId)`, `onToggleCollapse(groupId)`, `onRenameGroup?(groupId)`, `onDeleteGroup?(groupId)`, `onCardDrop?(from, itemId, to, idx)` + NavCard cbs |
| `AddCardModal` | class | `(getSettings: () => AppSettings)` | Returns `Promise<ModalResult \| null>` via `.open(mode, item?)` |
| `ConfirmModal` | class | `()` | Returns `Promise<boolean>` via `.open(opts)` |
| `GroupModal` | class | `()` | Returns `Promise<string \| null>` via `.open(mode, currentName?)` |
| `SettingsPanel` | class | `(settings, cbs)` | `onSettingsChange(settings)`, `onExport()`, `onImport()`, `onRestorePreset?()`, `onRefreshQuickLinks?()` |
| `ReadLaterWidget` | class | `(options)` | `getOpenLinkIn()`, `confirm(opts)`, `onToast?(msg)` |
| `ClockWidget` | class | `(getSettings: () => AppSettings)` | — |
| `NoteWidget` | class | `(notes: NoteItem[])` | — |
| `QuickLinks` | factory | `renderQuickLinks(el, { openLinkIn, settings })` | — |

## CSS Section Index (style.css)

| Section | Lines | Prefix |
|---------|-------|--------|
| CSS Variables / Reset | 1–92 | `:root`, `.dark`, `*` |
| Topbar | 93–164 | `.topbar`, `.logo`, `.search-*` |
| Quick Links | 165–286 | `.quick-links-*` |
| Main Layout | 287–311 | `.main`, `.content`, `.sidebar` |
| Groups & Cards Grid | 312–379 | `.section-head`, `.group-*`, `.cards-grid` |
| Nav Cards | 380–541 | `.nav-card`, `.card-*`, `[data-card-size]` |
| Sidebar & Widgets | 542–855 | `.sidebar`, `.widget-*`, `.note-*`, `.read-later-*` |
| Modals | 856–1171 | `.modal-*`, `.form-*`, `.icon-picker-*` |
| Settings Panel | 1172–1255 | `.settings-*` |
| Utilities | 1256–1281 | `.empty-state`, `.toast`, scrollbar, animations |

When editing CSS, read only the relevant section using line offsets instead of the entire file.

## Storage API (store/storage.ts)

| Function | Storage Key | Backend | Returns |
|----------|-------------|---------|---------|
| `loadData()` | `lancer_data` | chrome.storage / localStorage | `Promise<AppData>` |
| `saveData(data)` | `lancer_data` | chrome.storage / localStorage | `Promise<void>` |
| `loadNotes()` | `lancer_notes` | chrome.storage / localStorage | `Promise<NoteItem[]>` |
| `saveNotes(notes)` | `lancer_notes` | chrome.storage / localStorage | `Promise<void>` |
| `getQuickLinks()` | `lancer_quick_links` | localStorage only | `QuickLink[]` (sync) |
| `saveQuickLinks(links)` | `lancer_quick_links` | localStorage only | `void` (sync) |
| `getReadLaterData()` | `lancer_read_later` | chrome.storage / localStorage | `Promise<ReadLaterData>` |
| `saveReadLaterData(data)` | `lancer_read_later` | chrome.storage / localStorage | `Promise<void>` |
| `getQuickLinksMode()` | `lancer_quick_links_mode` | localStorage only | `QuickLinksMode` (sync) |
| `getBookmarkFolderId()` | `lancer_bookmark_folder_id` | localStorage only | `string \| null` (sync) |
| `genId()` | — | — | `string` (`i_` + random) |
| `getPresetGroups(locale)` | — | — | `NavGroup[]` (default nav groups) |

## Recipes: Common Multi-File Changes

### Adding a new AppSettings property

1. **types/index.ts** — Add the property to `AppSettings` interface
2. **store/storage.ts** — Add default value to `DEFAULT_SETTINGS`
3. **i18n.ts** — Add label key to ALL 4 locale blocks
4. **components/SettingsPanel.ts** — Add UI control in `build()` + event listener
5. **pages/newtab/main.ts** — Handle the new setting in `handleSettingsChange()`

### Adding a new sidebar widget

1. **types/index.ts** — Add ID to `SidebarWidgetId` union
2. **store/storage.ts** — Add ID to `DEFAULT_SETTINGS.sidebarOrder`
3. **components/YourWidget.ts** — Create widget class with `mount(parent)` method
4. **pages/newtab/sidebar.ts** — Import widget, add case in `createWidget()`, add to `ALL_IDS`
5. **components/SettingsPanel.ts** — Add label in `getSidebarWidgetLabel()`
6. **i18n.ts** — Add widget title to all 4 locales

### Adding a new i18n key

Edit ALL 4 locale blocks in `i18n.ts` (zh-CN, zh-TW, en, ja). The blocks appear in that order. When using StrReplace, include 3+ surrounding lines of context because key names like `delete` and `cancel` repeat across blocks.

### Adding a new modal/component

1. Create file in `src/components/` following class or factory pattern
2. Import and instantiate in `main.ts` (or `sidebar.ts` for widgets)
3. Add CSS in `style.css` under the appropriate section
4. Add i18n keys for all UI strings

## Pitfalls

- **i18n.ts StrReplace collisions**: Keys like `delete: '删除'` appear in multiple locale blocks. Always use 3–5 surrounding lines for unique context. Prefer editing near unique keys (locale-specific strings) rather than common ones.
- **style.css is monolithic**: 1281 lines. Use the section index above to read only relevant ranges. Never read the entire file unless doing a cross-cutting change.
- **icon-remix-full.json**: Large generated JSON catalog. Never edit manually.
- **Security**: Always use `escHtml()` for user content in innerHTML, `sanitizeHref()` for URLs. Never use raw user input in innerHTML.
- **Sortable.js**: All drag-and-drop uses `forceFallback: true` and `onStart`/`onEnd` toggle `html.is-dragging`.
- **tsconfig strict mode**: `noUnusedLocals`, `noUnusedParameters` are on. Prefix unused params with `_`.
- **QuickLinks uses localStorage only** (sync), while AppData/Notes/ReadLater use chrome.storage.local (async). Don't mix up the patterns.

## Cursor Cloud Specific Instructions

This is a Chrome extension — it cannot be tested in a normal browser tab. The dev server (`npm run dev`) builds the extension for loading into Chrome.

**Validation strategy for cloud agents:**
1. Always run `npx tsc --noEmit` to catch type errors
2. Run `npm run build` to catch build errors
3. For UI changes, check that the relevant CSS selectors exist in `style.css`
4. For i18n changes, verify all 4 locale blocks were updated

Manual browser testing is not feasible in cloud environments without a Chrome extension host. Rely on typecheck + build as the primary validation.
