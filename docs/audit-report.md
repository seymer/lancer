# Lancer — Comprehensive Quality Audit

**Scope:** Newtab (topbar, search, quick links, groups, sidebar widgets) + Popup (main + select-tabs view).  
**Reference:** `.impeccable.md` (简洁、可靠、零负担); frontend-design skill DON'Ts; WCAG where noted.  
**Rule:** Audit only — document issues; do not fix. Use suggested commands to fix.

---

## Anti-Patterns Verdict

**Verdict: Pass with caveats.**

- **Not AI slop:** No Inter/Roboto; no purple/cyan gradients or gradient text; no hero-metric layout; no generic “icon + heading + body” marketing cards. Fonts (Syne, Noto Sans SC, JetBrains Mono) are intentional. Nav cards are functional links. Tinted neutrals, single accent, light/dark both supported.
- **Borderline:** Dark default + blue accent; logo dot has `box-shadow` glow + `animation: blink`; topbar/quick-links use `backdrop-filter: blur(20px)`; centered search. These sit near common AI tells but are limited in scope.
- **Conclusion:** Does not strongly read as “AI-made”; coherent for a 简洁 tool. Main risks: one decorative animation (blink) and one glass effect (topbar).

---

## Executive Summary

| Severity  | Count |
|-----------|-------|
| Critical  | 0     |
| High      | 3     |
| Medium    | 6     |
| Low       | 5     |

**Most critical issues:**  
1. Clock progress bar animates `width` (performance + anti-pattern).  
2. Hard-coded `#fff` for button text and toggle thumb (theming).  
3. Search placeholder in HTML is English-only until JS runs (i18n + a11y).

**Overall:** Solid baseline (tokens, ARIA, focus, keyboard). Biggest gaps: one layout animation, a few hard-coded colors, small touch targets, and minor a11y/i18n polish.

**Recommended next steps:** Fix High items (clock animation, replace `#fff` with tokens, search placeholder/i18n); then tackle Medium (inputs focus ring, note label, favicon alt, touch targets, modal focus trap consistency).

---

## Detailed Findings by Severity

### Critical Issues

*None.*

---

### High-Severity Issues

#### H1. Clock progress bar animates `width` (performance + anti-pattern)

- **Location:** `src/pages/newtab/style.css` — `.clock-progress-bar-fill` (line ~589).
- **Severity:** High  
- **Category:** Performance, Anti-pattern  
- **Description:** `transition: width .3s ease` animates a layout property.  
- **Impact:** Can cause layout thrash and jank; frontend-design explicitly says not to animate width/height.  
- **Recommendation:** Use `transform: scaleX()` (with `transform-origin: left`) and transition `transform` instead of `width`.  
- **Suggested command:** `/animate` or manual CSS change.

---

#### H2. Hard-coded `#fff` for text and controls (theming)

- **Location:**  
  - `src/pages/popup/popup.css`: `.popup-btn--primary` and `.popup-btn--primary.is-success` use `color: #fff` / `color: #fff !important` (lines ~184, 225).  
  - `src/pages/newtab/style.css`: `.toggle::after` uses `background: #fff` (line ~1234); modal primary buttons use `color: #fff` (lines ~704, 979, 986, 1093).  
- **Severity:** High  
- **Category:** Theming  
- **Description:** Text and thumb color on primary/accent backgrounds are hard-coded white.  
- **Impact:** If theme or contrast preferences change, these won’t adapt; violates “use design tokens” and makes future theme variants harder.  
- **Recommendation:** Introduce a token (e.g. `--text-on-accent` or `--btn-primary-text`) and use it for all “text/icon on accent/primary” surfaces.  
- **Suggested command:** `/normalize` or `/colorize`.

---

#### H3. Search placeholder and shortcut not i18n on first paint

- **Location:** `src/pages/newtab/index.html` line 23: `placeholder="Search... (/ or ⌘K)"`.  
- **Severity:** High  
- **Category:** Accessibility, i18n  
- **Description:** Placeholder is hard-coded in HTML; `main.ts` sets `searchInput.placeholder = t('searchPlaceholder')` after init. First paint (and no-JS fallback) shows English and Mac-only shortcut.  
- **Impact:** Wrong language and wrong shortcut (e.g. Windows: Ctrl+K) until JS runs; screen readers may announce English first.  
- **Recommendation:** Either (a) leave placeholder empty in HTML and set via JS from locale, or (b) inject locale at build time so HTML has correct placeholder. Ensure shortcut hint is locale-aware (⌘ vs Ctrl).  
- **WCAG/Standard:** WCAG 2.1 3.1.2 (Language of Parts) for i18n; 2.1.1 Keyboard for shortcut clarity.  
- **Suggested command:** Manual (i18n + init order) or `/clarify` for copy.

---

### Medium-Severity Issues

#### M1. Inputs use `outline: none` without guaranteed visible focus ring

- **Location:** `src/pages/newtab/style.css`: `.search-input`, `.note-input`, `.form-input`, `.read-later-select-input` use `outline: none`; focus is conveyed only by `border-color`.  
- **Severity:** Medium  
- **Category:** Accessibility  
- **Description:** Global `:focus-visible` sets a 2px outline, but inputs explicitly remove outline. Reliance on border change alone can be less visible.  
- **Impact:** Keyboard users may have weaker focus indication on form fields.  
- **Recommendation:** For inputs, use `:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }` (and keep border change if desired) instead of `outline: none` without replacement.  
- **WCAG/Standard:** WCAG 2.4.7 Focus Visible (Level AA).  
- **Suggested command:** `/harden` or manual CSS.

---

#### M2. Note input has no programmatic label

- **Location:** `src/components/NoteWidget.ts`: note input has only `placeholder="${t('notePlaceholder')}"` and no `<label>` or `aria-label`.  
- **Severity:** Medium  
- **Category:** Accessibility  
- **Description:** Form control is not explicitly associated with a label.  
- **Impact:** Screen reader users may not get a clear name for the field.  
- **Recommendation:** Add `<label for="noteInputField">` (visually hidden if needed) or `aria-label` on the input.  
- **WCAG/Standard:** WCAG 1.3.1 Info and Relationships, 3.3.2 Labels or Instructions.  
- **Suggested command:** Manual or `/clarify`.

---

#### M3. Popup tab list favicons have empty `alt`

- **Location:** `src/pages/popup/popup.ts` (select-tabs view): favicon `<img ... alt="">`.  
- **Severity:** Medium  
- **Category:** Accessibility  
- **Description:** Decorative use of `alt=""` is correct for icon-only; but in a list of tabs, the image is redundant with tab title. Empty is acceptable; optionally `alt=""` with `aria-hidden="true"` to make intent explicit.  
- **Impact:** Low; current approach is valid. Improvement: ensure parent row has clear accessible name (tab title).  
- **Recommendation:** Keep `alt=""`; confirm each row has an accessible name (e.g. tab title as visible text or aria-label on row).  
- **Suggested command:** Optional manual check; no change required if row is labeled.

---

#### M4. Touch targets below 44×44px

- **Location:**  
  - `src/pages/newtab/style.css`: `.topbar-btn` 32×32px (line ~157); `.card-more-btn` 22×22 (line ~504); `.quick-link-remove` 14×14 (line ~201); read-later action icons ~14px with small padding.  
- **Severity:** Medium  
- **Category:** Responsive / Accessibility  
- **Description:** Several interactive elements are smaller than the common 44×44px touch target.  
- **Impact:** On touch devices or for users with motor limitations, small targets are harder to use.  
- **Recommendation:** Increase tap area (e.g. min-width/min-height 44px with padding) while keeping visual size if desired; or document that newtab is desktop-optimized.  
- **Suggested command:** `/adapt` (if targeting mobile/touch) or document as known limitation.

---

#### M5. Logo dot blink animation

- **Location:** `src/pages/newtab/style.css`: `.logo-dot` — `animation: blink 2s infinite` and `box-shadow: 0 0 10px var(--accent)`.  
- **Severity:** Medium  
- **Category:** Anti-pattern, UX (安静/专业)  
- **Description:** Continuous animation and glow draw attention.  
- **Impact:** Conflicts with “安静、专业” in Design Context; can feel distracting.  
- **Recommendation:** Remove blink; optionally reduce or remove glow.  
- **Suggested command:** `/quieter`.

---

#### M6. Topbar / quick-links backdrop blur

- **Location:** `src/pages/newtab/style.css`: `.topbar`, `.quick-links-wrap` — `backdrop-filter: blur(20px)`.  
- **Severity:** Medium  
- **Category:** Anti-pattern, Performance  
- **Description:** Strong glassmorphism on two fixed bars.  
- **Impact:** Can feel decorative; blur is relatively expensive.  
- **Recommendation:** Prefer solid `var(--topbar-bg)` or much smaller blur (e.g. 6px) for subtle separation only.  
- **Suggested command:** `/quieter` or `/normalize`.

---

### Low-Severity Issues

#### L1. Settings panel close control is `<span>` with click handler

- **Location:** `src/components/SettingsPanel.ts`: close control is `<span class="settings-close" id="settingsCloseBtn">`.  
- **Severity:** Low  
- **Category:** Accessibility  
- **Description:** Not a `<button>` and may lack explicit role/keyboard support.  
- **Impact:** If not keyboard-focusable and with no role, screen reader and keyboard users might miss it.  
- **Recommendation:** Use `<button type="button">` or add `role="button"` and `tabindex="0"` and key handler.  
- **Suggested command:** Manual or `/normalize`.

---

#### L2. Some modal dialogs may not trap focus

- **Location:** Various modals (AddCardModal, ConfirmModal, GroupModal, etc.). `main.ts` implements Tab/Shift+Tab wrap for “modal” (line ~180 selector).  
- **Severity:** Low  
- **Category:** Accessibility  
- **Description:** Need to confirm focus is trapped inside each open modal and restored on close.  
- **Impact:** If focus escapes to page, keyboard users can tab behind the modal.  
- **Recommendation:** Audit each modal: focus first focusable on open, trap Tab/Shift+Tab, restore focus on close, Escape to close.  
- **Suggested command:** `/harden` or manual audit.

---

#### L3. Single breakpoint at 900px

- **Location:** `src/pages/newtab/style.css` line ~307: `@media (max-width: 900px)` — sidebar order and grid only.  
- **Severity:** Low  
- **Category:** Responsive  
- **Description:** No intermediate or mobile-specific breakpoints; search width uses `max-width: calc(100vw - 32px)` which is good.  
- **Impact:** Layout may feel cramped or oversized on some viewports.  
- **Recommendation:** Acceptable for desktop-first; add breakpoints only if targeting tablets/small screens.  
- **Suggested command:** `/adapt` if expanding to mobile.

---

#### L4. Scrollbar styling is WebKit-only

- **Location:** `src/pages/newtab/style.css`: `::-webkit-scrollbar` (lines ~1279–1281).  
- **Severity:** Low  
- **Category:** Theming / Consistency  
- **Description:** Firefox and others ignore WebKit scrollbar rules.  
- **Impact:** Scrollbars look different across browsers.  
- **Recommendation:** Document as known; optionally add `scrollbar-color` / `scrollbar-width` for Firefox.  
- **Suggested command:** Optional manual CSS.

---

#### L5. Duplicate token definitions in popup.css

- **Location:** `src/pages/popup/popup.css`: full `:root` and `[data-theme="light"]` palette duplicated from newtab.  
- **Severity:** Low  
- **Category:** Theming, Maintainability  
- **Description:** Same tokens defined in two files; future theme changes must be edited in both.  
- **Impact:** Risk of drift between newtab and popup.  
- **Recommendation:** Shared tokens (e.g. one CSS file or build-time variable) or document “keep in sync” in conventions.  
- **Suggested command:** `/extract` (shared design tokens) or manual sync process.

---

## Patterns & Systemic Issues

1. **Hard-coded colors:** `#fff` and a few `rgba(...,.08)` / `rgba(...,.12)` used for “on accent” backgrounds and button text. Replacing with tokens would improve theme consistency.  
2. **Focus on inputs:** Multiple inputs use `outline: none`; focus visibility relies on border. Standardizing a visible focus ring (e.g. `:focus-visible` with outline) would improve a11y.  
3. **Touch targets:** Many icon buttons and small controls are &lt; 44px; acceptable for desktop-only but worth documenting or improving if audience includes touch devices.

---

## Positive Findings

- **Design tokens:** Consistent `--bg`, `--text`, `--accent`, `--green`, `--red`, `--radius`, fonts in newtab; popup mirrors. Light/dark both supported.
- **ARIA and roles:** Modals use `role="dialog"` and `aria-modal="true"`; toast uses `role="status"` and `aria-live="polite"`; custom buttons use `role="button"` and `tabindex="0"`; menu uses `role="menu"` / `role="menuitem"`; read-later checkbox uses `aria-pressed`.
- **Keyboard:** Escape closes modals and context menus; Tab/Shift+Tab wrap in modal (main.ts); arrow keys in card context menu; Enter for search and note add.
- **Focus-visible:** Global `:focus-visible` outline for buttons and `[role="button"]`; specific overrides for primary/cancel/topbar/quick-link.
- **Form labels:** AddCardModal, GroupModal, QuickLinkModal, ReadLaterWidget group-name inputs use `<label for="...">`. Note input is the main gap.
- **No layout animation elsewhere:** Aside from the clock bar, transitions use transform/opacity. Card collapse uses opacity; context menu uses scale/translate.

---

## Recommendations by Priority

1. **Immediate:** None (no Critical).  
2. **Short-term:** H1 (clock `width` → `transform: scaleX`), H2 (replace `#fff` with tokens), H3 (search placeholder/shortcut i18n and platform).  
3. **Medium-term:** M1–M6 (input focus ring, note label, favicon/row a11y, touch targets, logo blink, topbar blur).  
4. **Long-term:** L1–L5 (settings close button, modal focus trap audit, breakpoints, scrollbar, shared tokens).

---

## Suggested Commands for Fixes

| Issue(s) | Command | Notes |
|----------|---------|--------|
| H1 (clock width animation) | `/animate` | Use transform-based progress bar. |
| H2 (hard-coded #fff) | `/normalize` or `/colorize` | Introduce and use `--text-on-accent` (or similar). |
| H3 (search placeholder) | Manual + i18n | Set placeholder from locale; optional build-time injection. |
| M1 (input focus ring) | `/harden` | Add `:focus-visible` outline for inputs. |
| M2 (note label) | Manual or `/clarify` | Add label or aria-label for note input. |
| M4 (touch targets) | `/adapt` | Only if targeting touch/mobile. |
| M5 (logo blink) | `/quieter` | Remove or reduce animation/glow. |
| M6 (topbar blur) | `/quieter` or `/normalize` | Solid or lighter blur. |
| L1 (settings close) | Manual or `/normalize` | Use `<button>` or proper role + keyboard. |
| L2 (modal focus trap) | `/harden` | Audit and standardize focus trap. |
| L5 (duplicate tokens) | `/extract` | Shared tokens file or build step. |

---

*Audit completed. Do not fix in place — use this report and the suggested commands to address issues.*
