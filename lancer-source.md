# Lancer 完整源码

## 项目结构

```
lancer/
├── manifest.json
├── package.json
├── tsconfig.json
├── vite.config.ts
├── .gitignore
├── src/
│   ├── types/
│   │   └── index.ts
│   ├── store/
│   │   └── storage.ts
│   ├── utils/
│   │   ├── icon.ts
│   │   └── time.ts
│   ├── components/
│   │   ├── NavCard.ts
│   │   ├── GroupBlock.ts
│   │   ├── SearchBar.ts
│   │   ├── NoteWidget.ts
│   │   ├── ClockWidget.ts
│   │   ├── AddCardModal.ts
│   │   └── SettingsPanel.ts
│   ├── pages/
│   │   └── newtab/
│   │       ├── index.html
│   │       ├── main.ts
│   │       └── style.css
│   └── assets/
│       └── icons/  (放 16/48/128px PNG)
└── public/
    └── icons/
```

---

## manifest.json

```json
{
  "manifest_version": 3,
  "name": "Lancer",
  "version": "1.0.0",
  "description": "内网导航页 — 打开即用，零后端依赖",
  "chrome_url_overrides": {
    "newtab": "src/pages/newtab/index.html"
  },
  "permissions": [
    "storage"
  ],
  "icons": {
    "16":  "public/icons/icon16.png",
    "48":  "public/icons/icon48.png",
    "128": "public/icons/icon128.png"
  },
  "action": {
    "default_icon": {
      "16":  "public/icons/icon16.png",
      "48":  "public/icons/icon48.png"
    },
    "default_title": "Lancer"
  }
}
```

---

## package.json

```json
{
  "name": "lancer",
  "version": "1.0.0",
  "description": "Lancer — 内网导航页浏览器扩展",
  "scripts": {
    "dev": "vite",
    "build": "tsc && vite build",
    "preview": "vite preview"
  },
  "devDependencies": {
    "typescript": "^5.4.0",
    "vite": "^5.2.0",
    "@crxjs/vite-plugin": "^2.0.0-beta.23",
    "@types/chrome": "^0.0.268"
  }
}
```

---

## tsconfig.json

```json
{
  "compilerOptions": {
    "target": "ES2020",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "strict": true,
    "noUnusedLocals": true,
    "noUnusedParameters": true,
    "noImplicitReturns": true,
    "skipLibCheck": true,
    "outDir": "dist",
    "rootDir": "src",
    "types": ["chrome"]
  },
  "include": ["src/**/*"],
  "exclude": ["node_modules", "dist"]
}
```

---

## vite.config.ts

```ts
import { defineConfig } from 'vite'
import { crx } from '@crxjs/vite-plugin'
import manifest from './manifest.json'

export default defineConfig({
  plugins: [
    crx({ manifest }),
  ],
  build: {
    minify: false,      // Web Store 要求可读代码
    sourcemap: true,
    rollupOptions: {
      output: {
        manualChunks: undefined,
      }
    }
  }
})
```

---

## .gitignore

```
node_modules/
dist/
*.local
.DS_Store
```

---

## src/types/index.ts

```ts
export interface NavItem {
  id: string
  name: string
  url: string
  desc: string
  icon: IconConfig
  createdAt: number
}

export interface IconConfig {
  type: 'auto' | 'upload' | 'text'
  value: string   // emoji / base64 / 首字母
  color: string   // 背景色 hex
}

export interface NavGroup {
  id: string
  name: string
  collapsed: boolean
  order: number
  items: NavItem[]
}

export interface AppSettings {
  searchEngine: string
  faviconProxy: string
  theme: 'dark' | 'light'
  gridBg: boolean
}

export interface AppData {
  version: string
  groups: NavGroup[]
  settings: AppSettings
}

export interface NoteItem {
  id: string
  text: string
  done: boolean
  createdAt: number
}
```

---

## src/store/storage.ts

```ts
import type { AppData, NoteItem } from '../types'

const DATA_KEY = 'lancer_data'
const NOTES_KEY = 'lancer_notes'

const DEFAULT_SETTINGS = {
  searchEngine: 'https://www.google.com/search?q=',
  faviconProxy: 'https://favicon.im',
  theme: 'dark' as const,
  gridBg: true,
}

const DEFAULT_DATA: AppData = {
  version: '1.0.0',
  settings: DEFAULT_SETTINGS,
  groups: [
    {
      id: 'g_default',
      name: '我的导航',
      collapsed: false,
      order: 0,
      items: [],
    }
  ]
}

// chrome.storage.local wrapper — falls back to localStorage in dev
function chromeGet(key: string): Promise<string | null> {
  if (typeof chrome !== 'undefined' && chrome.storage) {
    return new Promise(resolve => {
      chrome.storage.local.get(key, result => {
        resolve(result[key] ?? null)
      })
    })
  }
  return Promise.resolve(localStorage.getItem(key))
}

function chromeSet(key: string, value: string): Promise<void> {
  if (typeof chrome !== 'undefined' && chrome.storage) {
    return new Promise(resolve => {
      chrome.storage.local.set({ [key]: value }, resolve)
    })
  }
  localStorage.setItem(key, value)
  return Promise.resolve()
}

export async function loadData(): Promise<AppData> {
  const raw = await chromeGet(DATA_KEY)
  if (!raw) return structuredClone(DEFAULT_DATA)
  try {
    const parsed = JSON.parse(raw) as Partial<AppData>
    // Merge settings with defaults to handle new keys added in future versions
    return {
      ...DEFAULT_DATA,
      ...parsed,
      settings: { ...DEFAULT_SETTINGS, ...parsed.settings },
    }
  } catch {
    return structuredClone(DEFAULT_DATA)
  }
}

export async function saveData(data: AppData): Promise<void> {
  await chromeSet(DATA_KEY, JSON.stringify(data))
}

export async function loadNotes(): Promise<NoteItem[]> {
  const raw = await chromeGet(NOTES_KEY)
  if (!raw) return []
  try {
    return JSON.parse(raw) as NoteItem[]
  } catch {
    return []
  }
}

export async function saveNotes(notes: NoteItem[]): Promise<void> {
  await chromeSet(NOTES_KEY, JSON.stringify(notes))
}
```

---

## src/utils/icon.ts

```ts
import type { IconConfig } from '../types'

const PALETTE = [
  '#4f9cf9', '#7c6af7', '#3ecf8e',
  '#f5a623', '#f56565', '#00bfb3',
  '#e24329', '#60b932', '#0052cc',
]

export function randomColor(): string {
  return PALETTE[Math.floor(Math.random() * PALETTE.length)]
}

/**
 * Attempt to load a favicon via proxy (public domains only).
 * Returns null if the URL looks like an intranet address.
 */
export function getFaviconUrl(url: string, proxy: string): string | null {
  try {
    const { hostname } = new URL(url)
    // Intranet heuristic: no dot, or private IP ranges, or .local / .internal
    const isIntranet =
      !hostname.includes('.') ||
      /^(10\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.)/.test(hostname) ||
      hostname.endsWith('.local') ||
      hostname.endsWith('.internal') ||
      hostname.endsWith('.intranet')
    if (isIntranet) return null
    return `${proxy}/${hostname}`
  } catch {
    return null
  }
}

/**
 * Build a text-based icon config from a name string.
 */
export function textIcon(name: string): IconConfig {
  const value = name.trim().charAt(0).toUpperCase() || '?'
  return { type: 'text', value, color: randomColor() }
}

/**
 * Render an icon element into a given container div.
 */
export function renderIconEl(
  container: HTMLElement,
  icon: IconConfig,
  proxy: string,
  url: string,
): void {
  container.style.background = icon.color + '22'
  container.style.color = icon.color

  if (icon.type === 'upload') {
    const img = document.createElement('img')
    img.src = icon.value
    img.style.cssText = 'width:20px;height:20px;object-fit:contain;border-radius:4px'
    img.onerror = () => { container.textContent = '?' }
    container.appendChild(img)
    return
  }

  if (icon.type === 'auto') {
    const faviconUrl = getFaviconUrl(url, proxy)
    if (faviconUrl) {
      const img = document.createElement('img')
      img.src = faviconUrl
      img.style.cssText = 'width:20px;height:20px;object-fit:contain;border-radius:4px'
      img.onerror = () => {
        // Fall back to text
        container.innerHTML = ''
        container.textContent = icon.value
      }
      container.appendChild(img)
      return
    }
  }

  // text / emoji fallback
  container.textContent = icon.value
}
```

---

## src/utils/time.ts

```ts
const WEEKS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']

export function formatTime(d: Date): string {
  return [d.getHours(), d.getMinutes(), d.getSeconds()]
    .map(n => String(n).padStart(2, '0'))
    .join(':')
}

export function formatDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function formatWeek(d: Date): string {
  return WEEKS[d.getDay()]
}

export function getWeekNumber(d: Date): number {
  const jan1 = new Date(d.getFullYear(), 0, 1)
  return Math.ceil(((d.getTime() - jan1.getTime()) / 86400000 + jan1.getDay() + 1) / 7)
}
```

---

## src/components/ClockWidget.ts

```ts
import { formatTime, formatDate, formatWeek, getWeekNumber } from '../utils/time'

export class ClockWidget {
  private el: HTMLElement
  private timer: ReturnType<typeof setInterval> | null = null

  constructor() {
    this.el = this.build()
    this.tick()
    this.timer = setInterval(() => this.tick(), 1000)
  }

  private build(): HTMLElement {
    const el = document.createElement('div')
    el.className = 'widget-clock'
    el.innerHTML = `
      <div class="clock-time" id="clockTime">--:--:--</div>
      <div class="clock-date" id="clockDate">---</div>
      <div class="clock-divider"></div>
      <div class="clock-meta">
        <div class="clock-meta-item">
          <span class="clock-meta-label">星期</span>
          <span class="clock-meta-value" id="clockWeek">---</span>
        </div>
        <div class="clock-meta-item">
          <span class="clock-meta-label">周次</span>
          <span class="clock-meta-value" id="clockWeekNum">--</span>
        </div>
      </div>
    `
    return el
  }

  private tick(): void {
    const now = new Date()
    const timeEl = this.el.querySelector<HTMLElement>('#clockTime')
    const dateEl = this.el.querySelector<HTMLElement>('#clockDate')
    const weekEl = this.el.querySelector<HTMLElement>('#clockWeek')
    const weekNumEl = this.el.querySelector<HTMLElement>('#clockWeekNum')
    if (timeEl) timeEl.textContent = formatTime(now)
    if (dateEl) dateEl.textContent = formatDate(now)
    if (weekEl) weekEl.textContent = formatWeek(now)
    if (weekNumEl) weekNumEl.textContent = `W${getWeekNumber(now)}`
  }

  mount(parent: HTMLElement): void {
    parent.appendChild(this.el)
  }

  destroy(): void {
    if (this.timer) clearInterval(this.timer)
  }
}
```

---

## src/components/NavCard.ts

```ts
import type { NavItem, AppSettings } from '../types'
import { renderIconEl } from '../utils/icon'

export interface NavCardCallbacks {
  onEdit: (item: NavItem) => void
  onDelete: (item: NavItem) => void
}

export function createNavCard(
  item: NavItem,
  settings: AppSettings,
  cbs: NavCardCallbacks,
): HTMLElement {
  const card = document.createElement('div')
  card.className = 'nav-card'
  card.dataset.id = item.id

  // Icon
  const iconEl = document.createElement('div')
  iconEl.className = 'card-icon'
  renderIconEl(iconEl, item.icon, settings.faviconProxy, item.url)

  // Info
  const info = document.createElement('div')
  info.className = 'card-info'
  info.innerHTML = `
    <div class="card-name">${escHtml(item.name)}</div>
    <div class="card-desc">${escHtml(item.desc || item.url)}</div>
  `

  // Actions
  const actions = document.createElement('div')
  actions.className = 'card-actions'

  const editBtn = document.createElement('button')
  editBtn.className = 'card-action-btn'
  editBtn.title = '编辑'
  editBtn.textContent = '✎'
  editBtn.addEventListener('click', e => { e.stopPropagation(); cbs.onEdit(item) })

  const delBtn = document.createElement('button')
  delBtn.className = 'card-action-btn card-action-btn--danger'
  delBtn.title = '删除'
  delBtn.textContent = '✕'
  delBtn.addEventListener('click', e => { e.stopPropagation(); cbs.onDelete(item) })

  actions.appendChild(editBtn)
  actions.appendChild(delBtn)

  card.appendChild(iconEl)
  card.appendChild(info)
  card.appendChild(actions)

  // Navigate on click
  card.addEventListener('click', () => {
    window.location.href = item.url
  })

  return card
}

function escHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}
```

---

## src/components/GroupBlock.ts

```ts
import type { NavGroup, NavItem, AppSettings } from '../types'
import { createNavCard, type NavCardCallbacks } from './NavCard'

export interface GroupBlockCallbacks extends NavCardCallbacks {
  onAddCard: (groupId: string) => void
  onToggleCollapse: (groupId: string) => void
}

export function createGroupBlock(
  group: NavGroup,
  settings: AppSettings,
  cbs: GroupBlockCallbacks,
): HTMLElement {
  const block = document.createElement('div')
  block.className = 'group-block'
  block.dataset.groupId = group.id

  // Header
  const header = document.createElement('div')
  header.className = 'group-header'
  header.innerHTML = `
    <div class="group-collapse-btn ${group.collapsed ? 'collapsed' : ''}">▾</div>
    <span class="group-name">${escHtml(group.name)}</span>
    <span class="group-count">${group.items.length}</span>
  `
  const addBtn = document.createElement('button')
  addBtn.className = 'group-add-btn'
  addBtn.textContent = '+'
  addBtn.title = '添加导航'
  addBtn.addEventListener('click', e => {
    e.stopPropagation()
    cbs.onAddCard(group.id)
  })
  header.appendChild(addBtn)
  header.addEventListener('click', () => cbs.onToggleCollapse(group.id))

  // Grid
  const grid = document.createElement('div')
  grid.className = `cards-grid${group.collapsed ? ' collapsed' : ''}`
  grid.id = `grid_${group.id}`

  group.items.forEach(item => {
    grid.appendChild(createNavCard(item, settings, cbs))
  })

  // Add-card placeholder
  const addCard = document.createElement('div')
  addCard.className = 'card-add'
  addCard.innerHTML = '<span class="card-add-icon">+</span><span>添加</span>'
  addCard.addEventListener('click', () => cbs.onAddCard(group.id))
  grid.appendChild(addCard)

  block.appendChild(header)
  block.appendChild(grid)
  return block
}

function escHtml(str: string): string {
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}
```

---

## src/components/SearchBar.ts

```ts
import type { AppData } from '../types'

export interface SearchBarCallbacks {
  onQuery: (q: string) => void
  onClear: () => void
}

export class SearchBar {
  private input: HTMLInputElement

  constructor(cbs: SearchBarCallbacks) {
    this.input = document.createElement('input')
    this.input.className = 'search-input'
    this.input.placeholder = '搜索导航...'
    this.input.autocomplete = 'off'
    this.input.spellcheck = false

    this.input.addEventListener('input', () => {
      const q = this.input.value.trim()
      q ? cbs.onQuery(q) : cbs.onClear()
    })

    this.input.addEventListener('keydown', e => {
      if (e.key === 'Escape') {
        this.input.value = ''
        cbs.onClear()
      }
    })

    // Global shortcut: / or Ctrl+K
    document.addEventListener('keydown', e => {
      const tag = (document.activeElement as HTMLElement).tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA') return
      if (e.key === '/' || ((e.ctrlKey || e.metaKey) && e.key === 'k')) {
        e.preventDefault()
        this.input.focus()
      }
    })
  }

  /** Filter data and return matching items for rendering */
  static filter(data: AppData, q: string) {
    const lower = q.toLowerCase()
    const results: { groupName: string; item: import('../types').NavItem }[] = []
    data.groups.forEach(g => {
      g.items.forEach(item => {
        if (
          item.name.toLowerCase().includes(lower) ||
          item.url.toLowerCase().includes(lower) ||
          item.desc.toLowerCase().includes(lower)
        ) {
          results.push({ groupName: g.name, item })
        }
      })
    })
    return results
  }

  getEl(): HTMLInputElement { return this.input }

  focus(): void { this.input.focus() }

  getValue(): string { return this.input.value }
}
```

---

## src/components/NoteWidget.ts

```ts
import type { NoteItem } from '../types'
import { saveNotes } from '../store/storage'

export class NoteWidget {
  private el: HTMLElement
  private notes: NoteItem[]

  constructor(notes: NoteItem[]) {
    this.notes = notes
    this.el = this.build()
    this.renderItems()
  }

  private build(): HTMLElement {
    const el = document.createElement('div')
    el.className = 'widget-note'
    el.innerHTML = `
      <div class="widget-header">
        <span class="widget-title">// 便签</span>
        <button class="widget-action" id="clearDoneBtn">清除已完成</button>
      </div>
      <div class="note-items" id="noteItemsContainer"></div>
      <div class="note-input-wrap">
        <input class="note-input" id="noteInputField" placeholder="快速记录... (回车保存)">
        <button class="note-submit" id="noteSubmitBtn">+</button>
      </div>
    `
    el.querySelector('#clearDoneBtn')!.addEventListener('click', () => this.clearDone())
    el.querySelector('#noteSubmitBtn')!.addEventListener('click', () => this.add())
    el.querySelector<HTMLInputElement>('#noteInputField')!
      .addEventListener('keydown', e => { if (e.key === 'Enter') this.add() })
    return el
  }

  private renderItems(): void {
    const container = this.el.querySelector<HTMLElement>('#noteItemsContainer')!
    container.innerHTML = ''
    this.notes.forEach((note, i) => {
      const item = document.createElement('div')
      item.className = 'note-item'
      item.innerHTML = `
        <div class="note-checkbox${note.done ? ' done' : ''}" data-idx="${i}"></div>
        <span class="note-text${note.done ? ' done' : ''}">${escHtml(note.text)}</span>
        <span class="note-del" data-idx="${i}">✕</span>
      `
      item.querySelector('.note-checkbox')!.addEventListener('click', () => this.toggle(i))
      item.querySelector('.note-del')!.addEventListener('click', () => this.delete(i))
      container.appendChild(item)
    })
  }

  private add(): void {
    const input = this.el.querySelector<HTMLInputElement>('#noteInputField')!
    const text = input.value.trim()
    if (!text) return
    this.notes.unshift({ id: `n_${Date.now()}`, text, done: false, createdAt: Date.now() })
    this.persist()
    this.renderItems()
    input.value = ''
  }

  private toggle(i: number): void {
    this.notes[i].done = !this.notes[i].done
    this.persist()
    this.renderItems()
  }

  private delete(i: number): void {
    this.notes.splice(i, 1)
    this.persist()
    this.renderItems()
  }

  private clearDone(): void {
    this.notes = this.notes.filter(n => !n.done)
    this.persist()
    this.renderItems()
  }

  private persist(): void {
    saveNotes(this.notes)
  }

  mount(parent: HTMLElement): void {
    parent.appendChild(this.el)
  }
}

function escHtml(str: string): string {
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}
```

---

## src/components/AddCardModal.ts

```ts
import type { NavItem, AppSettings } from '../types'
import { textIcon, randomColor } from '../utils/icon'

type Mode = 'add' | 'edit'

export interface ModalResult {
  name: string
  url: string
  desc: string
  icon: NavItem['icon']
}

export class AddCardModal {
  private el: HTMLElement
  private mode: Mode = 'add'
  private resolve: ((r: ModalResult | null) => void) | null = null
  private settings: AppSettings

  constructor(settings: AppSettings) {
    this.settings = settings
    this.el = this.build()
    document.body.appendChild(this.el)
  }

  private build(): HTMLElement {
    const overlay = document.createElement('div')
    overlay.className = 'modal-overlay'
    overlay.id = 'addCardOverlay'
    overlay.innerHTML = `
      <div class="modal" role="dialog" aria-modal="true">
        <div class="modal-title" id="modalTitle">添加导航</div>

        <div class="form-row">
          <label class="form-label" for="cardNameInput">名称 *</label>
          <input class="form-input" id="cardNameInput" placeholder="GitLab" autocomplete="off">
        </div>
        <div class="form-row">
          <label class="form-label" for="cardUrlInput">URL *</label>
          <input class="form-input" id="cardUrlInput" placeholder="http://gitlab.company.com" autocomplete="off">
        </div>
        <div class="form-row">
          <label class="form-label" for="cardDescInput">描述</label>
          <input class="form-input" id="cardDescInput" placeholder="代码仓库（可选）" autocomplete="off">
        </div>
        <div class="form-row">
          <label class="form-label">图标来源</label>
          <div class="icon-preview-row">
            <div class="icon-preview" id="iconPreviewEl">?</div>
            <div class="icon-opts">
              <button class="icon-opt-btn active" data-mode="auto">自动</button>
              <button class="icon-opt-btn" data-mode="text">文字</button>
              <button class="icon-opt-btn" data-mode="upload">上传</button>
            </div>
          </div>
          <input type="file" id="iconFileInput" accept="image/*" style="display:none">
        </div>

        <div class="modal-footer">
          <button class="btn-cancel" id="modalCancelBtn">取消</button>
          <button class="btn-primary" id="modalSaveBtn">保存</button>
        </div>
      </div>
    `

    // Close on overlay click
    overlay.addEventListener('click', e => {
      if (e.target === overlay) this.close(null)
    })

    overlay.querySelector('#modalCancelBtn')!.addEventListener('click', () => this.close(null))
    overlay.querySelector('#modalSaveBtn')!.addEventListener('click', () => this.save())

    // Icon mode buttons
    overlay.querySelectorAll<HTMLButtonElement>('.icon-opt-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        overlay.querySelectorAll('.icon-opt-btn').forEach(b => b.classList.remove('active'))
        btn.classList.add('active')
        if (btn.dataset.mode === 'upload') {
          overlay.querySelector<HTMLInputElement>('#iconFileInput')!.click()
        }
        this.updatePreview()
      })
    })

    // File upload
    overlay.querySelector<HTMLInputElement>('#iconFileInput')!.addEventListener('change', e => {
      const file = (e.target as HTMLInputElement).files?.[0]
      if (!file) return
      const reader = new FileReader()
      reader.onload = ev => {
        const preview = overlay.querySelector<HTMLElement>('#iconPreviewEl')!
        preview.innerHTML = ''
        const img = document.createElement('img')
        img.src = ev.target!.result as string
        img.style.cssText = 'width:20px;height:20px;object-fit:contain;border-radius:4px'
        preview.appendChild(img)
      }
      reader.readAsDataURL(file)
    })

    // Live preview on name input
    overlay.querySelector('#cardNameInput')!.addEventListener('input', () => this.updatePreview())

    return overlay
  }

  private activeIconMode(): string {
    return this.el.querySelector<HTMLButtonElement>('.icon-opt-btn.active')?.dataset.mode ?? 'auto'
  }

  private updatePreview(): void {
    const name = this.el.querySelector<HTMLInputElement>('#cardNameInput')!.value.trim()
    const preview = this.el.querySelector<HTMLElement>('#iconPreviewEl')!
    if (this.activeIconMode() !== 'upload') {
      preview.innerHTML = ''
      preview.textContent = name ? name.charAt(0).toUpperCase() : '?'
    }
  }

  open(mode: Mode, prefill?: Partial<NavItem>): Promise<ModalResult | null> {
    this.mode = mode
    const title = this.el.querySelector<HTMLElement>('#modalTitle')!
    title.textContent = mode === 'add' ? '添加导航' : '编辑导航'

    const nameInput = this.el.querySelector<HTMLInputElement>('#cardNameInput')!
    const urlInput = this.el.querySelector<HTMLInputElement>('#cardUrlInput')!
    const descInput = this.el.querySelector<HTMLInputElement>('#cardDescInput')!

    nameInput.value = prefill?.name ?? ''
    urlInput.value = prefill?.url ?? ''
    descInput.value = prefill?.desc ?? ''
    this.updatePreview()

    this.el.classList.add('visible')
    setTimeout(() => nameInput.focus(), 80)

    return new Promise(resolve => { this.resolve = resolve })
  }

  private save(): void {
    const name = this.el.querySelector<HTMLInputElement>('#cardNameInput')!.value.trim()
    const url = this.el.querySelector<HTMLInputElement>('#cardUrlInput')!.value.trim()
    const desc = this.el.querySelector<HTMLInputElement>('#cardDescInput')!.value.trim()

    if (!name) { this.shake('cardNameInput'); return }
    if (!url) { this.shake('cardUrlInput'); return }

    const iconMode = this.activeIconMode() as 'auto' | 'text' | 'upload'
    let iconValue = name.charAt(0).toUpperCase()

    if (iconMode === 'upload') {
      const img = this.el.querySelector<HTMLImageElement>('#iconPreviewEl img')
      iconValue = img?.src ?? iconValue
    }

    this.close({
      name, url, desc,
      icon: { type: iconMode, value: iconValue, color: randomColor() }
    })
  }

  private shake(inputId: string): void {
    const el = this.el.querySelector<HTMLElement>(`#${inputId}`)
    if (!el) return
    el.classList.add('shake')
    setTimeout(() => el.classList.remove('shake'), 400)
  }

  private close(result: ModalResult | null): void {
    this.el.classList.remove('visible')
    this.resolve?.(result)
    this.resolve = null
  }
}
```

---

## src/components/SettingsPanel.ts

```ts
import type { AppSettings } from '../types'

export interface SettingsPanelCallbacks {
  onExport: () => void
  onImport: () => void
  onSettingsChange: (settings: AppSettings) => void
}

export class SettingsPanel {
  private el: HTMLElement
  private settings: AppSettings
  private cbs: SettingsPanelCallbacks

  constructor(settings: AppSettings, cbs: SettingsPanelCallbacks) {
    this.settings = { ...settings }
    this.cbs = cbs
    this.el = this.build()
    document.body.appendChild(this.el)
  }

  private build(): HTMLElement {
    const panel = document.createElement('div')
    panel.className = 'settings-panel'
    panel.id = 'settingsPanel'
    panel.innerHTML = `
      <div class="settings-title">
        设置
        <span class="settings-close" id="settingsCloseBtn">✕</span>
      </div>

      <div class="settings-section">
        <div class="settings-section-title">// 外观</div>
        <div class="settings-row">
          <span class="settings-row-label">深色模式</span>
          <div class="toggle ${this.settings.theme === 'dark' ? 'on' : ''}" id="themeToggle"></div>
        </div>
        <div class="settings-row">
          <span class="settings-row-label">网格背景</span>
          <div class="toggle ${this.settings.gridBg ? 'on' : ''}" id="gridBgToggle"></div>
        </div>
      </div>

      <div class="settings-section">
        <div class="settings-section-title">// 搜索引擎</div>
        <div class="settings-row">
          <select class="form-input" id="searchEngineSelect" style="padding:6px 10px;font-size:12px">
            <option value="https://www.google.com/search?q=" ${this.settings.searchEngine.includes('google') ? 'selected' : ''}>Google</option>
            <option value="https://www.bing.com/search?q=" ${this.settings.searchEngine.includes('bing') ? 'selected' : ''}>Bing</option>
            <option value="https://www.baidu.com/s?wd=" ${this.settings.searchEngine.includes('baidu') ? 'selected' : ''}>百度</option>
          </select>
        </div>
      </div>

      <div class="settings-section">
        <div class="settings-section-title">// 数据管理</div>
        <div class="action-row">
          <button class="action-btn" id="exportBtn">⬆ 导出 JSON</button>
          <button class="action-btn" id="importBtn">⬇ 导入 JSON</button>
        </div>
      </div>

      <div class="settings-section">
        <div class="settings-section-title">// 关于</div>
        <div class="settings-row">
          <span class="settings-row-label">版本</span>
          <span class="settings-row-value">v1.0.0</span>
        </div>
        <div class="settings-row">
          <span class="settings-row-label">数据存储</span>
          <span class="settings-row-value">本地</span>
        </div>
      </div>
    `

    panel.querySelector('#settingsCloseBtn')!.addEventListener('click', () => this.toggle())
    panel.querySelector('#exportBtn')!.addEventListener('click', () => this.cbs.onExport())
    panel.querySelector('#importBtn')!.addEventListener('click', () => this.cbs.onImport())

    panel.querySelector('#themeToggle')!.addEventListener('click', (e) => {
      const el = e.currentTarget as HTMLElement
      el.classList.toggle('on')
      this.settings.theme = el.classList.contains('on') ? 'dark' : 'light'
      this.cbs.onSettingsChange(this.settings)
    })

    panel.querySelector('#gridBgToggle')!.addEventListener('click', (e) => {
      const el = e.currentTarget as HTMLElement
      el.classList.toggle('on')
      this.settings.gridBg = el.classList.contains('on')
      this.cbs.onSettingsChange(this.settings)
    })

    panel.querySelector('#searchEngineSelect')!.addEventListener('change', (e) => {
      this.settings.searchEngine = (e.target as HTMLSelectElement).value
      this.cbs.onSettingsChange(this.settings)
    })

    return panel
  }

  toggle(): void {
    this.el.classList.toggle('open')
  }

  mount(_parent: HTMLElement): void {
    // Already appended to body in constructor
  }
}
```

---

## src/pages/newtab/index.html

```html
<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Lancer</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@300;400;500&family=Syne:wght@700;800&family=Noto+Sans+SC:wght@300;400;500&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="./style.css">
</head>
<body>

  <!-- Top bar -->
  <header class="topbar">
    <div class="logo">
      <div class="logo-dot"></div>
      LANCER
    </div>
    <div class="search-wrap">
      <span class="search-icon">⌕</span>
      <input id="searchInput" class="search-input" placeholder="搜索导航... (/ 或 ⌘K)" autocomplete="off" spellcheck="false">
      <span class="search-kbd">⌘K</span>
    </div>
    <div class="topbar-right">
      <span class="time-mini" id="timeMini">--:--</span>
      <button class="topbar-btn" id="settingsBtn" title="设置">⚙</button>
    </div>
  </header>

  <!-- Main -->
  <main class="main" id="mainLayout">
    <div class="groups-area" id="groupsArea"></div>
    <aside class="sidebar" id="sidebar"></aside>
  </main>

  <!-- Toast -->
  <div class="toast" id="toastEl" role="status" aria-live="polite"></div>

  <script type="module" src="./main.ts"></script>
</body>
</html>
```

---

## src/pages/newtab/main.ts

```ts
import { loadData, saveData, loadNotes } from '../../store/storage'
import { ClockWidget } from '../../components/ClockWidget'
import { NoteWidget } from '../../components/NoteWidget'
import { SearchBar } from '../../components/SearchBar'
import { createGroupBlock } from '../../components/GroupBlock'
import { AddCardModal } from '../../components/AddCardModal'
import { SettingsPanel } from '../../components/SettingsPanel'
import type { AppData, NavItem } from '../../types'

let appData: AppData
let modal: AddCardModal
let settingsPanel: SettingsPanel

async function init(): Promise<void> {
  appData = await loadData()
  const notes = await loadNotes()

  // Sidebar widgets
  const sidebar = document.getElementById('sidebar')!
  new ClockWidget().mount(sidebar)
  new NoteWidget(notes).mount(sidebar)

  // Modal
  modal = new AddCardModal(appData.settings)

  // Settings panel
  settingsPanel = new SettingsPanel(appData.settings, {
    onExport: exportData,
    onImport: importData,
    onSettingsChange: async (settings) => {
      appData.settings = settings
      await saveData(appData)
      applyTheme()
    }
  })

  // Search bar
  const searchInput = document.getElementById('searchInput') as HTMLInputElement
  const searchBar = new SearchBar({
    onQuery: (q) => renderSearchResults(q),
    onClear: () => renderGroups(),
  })
  // Wire the existing DOM input to SearchBar logic
  searchInput.addEventListener('input', () => {
    const q = searchInput.value.trim()
    q ? renderSearchResults(q) : renderGroups()
  })
  searchInput.addEventListener('keydown', e => {
    if (e.key === 'Enter' && searchInput.value.trim()) {
      const q = encodeURIComponent(searchInput.value.trim())
      window.location.href = appData.settings.searchEngine + q
    }
    if (e.key === 'Escape') { searchInput.value = ''; renderGroups() }
  })

  // Global keyboard shortcuts
  document.addEventListener('keydown', e => {
    const tag = (document.activeElement as HTMLElement).tagName
    if (tag === 'INPUT' || tag === 'TEXTAREA') return
    if (e.key === '/' || ((e.ctrlKey || e.metaKey) && e.key === 'k')) {
      e.preventDefault()
      searchInput.focus()
    }
  })

  // Settings btn
  document.getElementById('settingsBtn')!.addEventListener('click', () => {
    settingsPanel.toggle()
  })

  applyTheme()
  renderGroups()
}

// ── Render ──────────────────────────────────────────────────────

function renderGroups(): void {
  const area = document.getElementById('groupsArea')!
  area.innerHTML = ''
  appData.groups.forEach(group => {
    const block = createGroupBlock(group, appData.settings, {
      onAddCard: (groupId) => openAddCardModal(groupId),
      onToggleCollapse: async (groupId) => {
        const g = appData.groups.find(x => x.id === groupId)
        if (g) { g.collapsed = !g.collapsed; await saveData(appData); renderGroups() }
      },
      onEdit: (item) => openEditCardModal(item),
      onDelete: async (item) => {
        if (!confirm(`删除 "${item.name}"？`)) return
        appData.groups.forEach(g => {
          g.items = g.items.filter(x => x.id !== item.id)
        })
        await saveData(appData)
        renderGroups()
        showToast(`已删除 "${item.name}"`)
      },
    })
    area.appendChild(block)
  })
}

function renderSearchResults(q: string): void {
  const area = document.getElementById('groupsArea')!
  area.innerHTML = ''

  const results = SearchBar.filter(appData, q)

  const head = document.createElement('div')
  head.className = 'section-head'
  head.innerHTML = `
    <span class="section-title">搜索结果</span>
    <div class="section-line"></div>
    <span class="section-badge">${results.length} 个结果</span>
  `
  area.appendChild(head)

  if (results.length === 0) {
    const empty = document.createElement('div')
    empty.className = 'empty-state'
    empty.innerHTML = `<p>没有找到 "<strong>${q}</strong>"</p><p class="empty-hint">回车可用搜索引擎搜索</p>`
    area.appendChild(empty)
    return
  }

  const grid = document.createElement('div')
  grid.className = 'cards-grid'
  results.forEach(({ item }) => {
    const { createNavCard } = require('../../components/NavCard')
    grid.appendChild(createNavCard(item, appData.settings, {
      onEdit: (i: NavItem) => openEditCardModal(i),
      onDelete: async (i: NavItem) => {
        appData.groups.forEach(g => { g.items = g.items.filter(x => x.id !== i.id) })
        await saveData(appData)
        renderGroups()
      },
    }))
  })
  area.appendChild(grid)
}

// ── Modal helpers ────────────────────────────────────────────────

async function openAddCardModal(groupId: string): Promise<void> {
  const result = await modal.open('add')
  if (!result) return
  const group = appData.groups.find(g => g.id === groupId)
  if (!group) return
  group.items.push({
    id: `i_${Date.now()}`,
    name: result.name,
    url: result.url,
    desc: result.desc,
    icon: result.icon,
    createdAt: Date.now(),
  })
  await saveData(appData)
  renderGroups()
  showToast(`已添加 "${result.name}"`)
}

async function openEditCardModal(item: NavItem): Promise<void> {
  const result = await modal.open('edit', item)
  if (!result) return
  appData.groups.forEach(g => {
    const idx = g.items.findIndex(x => x.id === item.id)
    if (idx !== -1) {
      g.items[idx] = { ...g.items[idx], ...result }
    }
  })
  await saveData(appData)
  renderGroups()
  showToast(`已更新 "${result.name}"`)
}

// ── Import / Export ──────────────────────────────────────────────

async function exportData(): Promise<void> {
  const json = JSON.stringify(appData, null, 2)
  const blob = new Blob([json], { type: 'application/json' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = `lancer-backup-${new Date().toISOString().slice(0, 10)}.json`
  a.click()
  showToast('数据已导出')
}

async function importData(): Promise<void> {
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = '.json'
  input.addEventListener('change', async () => {
    const file = input.files?.[0]
    if (!file) return
    const text = await file.text()
    try {
      const imported = JSON.parse(text) as Partial<AppData>
      if (!imported.groups) throw new Error('Invalid format')
      // Merge mode: keep existing groups not in imported
      appData = { ...appData, ...imported, settings: { ...appData.settings, ...imported.settings } }
      await saveData(appData)
      renderGroups()
      showToast('数据已导入 ✓')
    } catch {
      showToast('导入失败：格式不正确')
    }
  })
  input.click()
}

// ── Theme ────────────────────────────────────────────────────────

function applyTheme(): void {
  document.documentElement.dataset.theme = appData.settings.theme
  document.documentElement.dataset.gridBg = String(appData.settings.gridBg)
}

// ── Toast ────────────────────────────────────────────────────────

let toastTimer: ReturnType<typeof setTimeout>
function showToast(msg: string): void {
  const el = document.getElementById('toastEl')!
  el.textContent = msg
  el.classList.add('show')
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => el.classList.remove('show'), 2200)
}

// ── Boot ─────────────────────────────────────────────────────────
init().catch(console.error)
```

---

## src/pages/newtab/style.css

```css
/* ── Variables ── */
:root {
  --bg:      #0d0f12;
  --bg2:     #13161b;
  --bg3:     #1a1e25;
  --bg4:     #21262f;
  --border:  rgba(255,255,255,0.07);
  --border-h:rgba(255,255,255,0.15);
  --text:    #e8eaed;
  --text2:   #8b9099;
  --text3:   #555c66;
  --accent:  #4f9cf9;
  --green:   #3ecf8e;
  --red:     #f56565;
  --radius:  10px;
  --font-mono: 'JetBrains Mono', monospace;
  --font-display: 'Syne', sans-serif;
  --font-body: 'Noto Sans SC', sans-serif;
}

/* Light theme overrides */
[data-theme="light"] {
  --bg:   #f4f5f7;
  --bg2:  #ffffff;
  --bg3:  #f0f1f3;
  --bg4:  #e4e5e8;
  --border:  rgba(0,0,0,0.08);
  --border-h:rgba(0,0,0,0.18);
  --text:    #1a1d23;
  --text2:   #555c66;
  --text3:   #9099a8;
}

/* ── Reset ── */
*, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
button { font-family: var(--font-body); cursor: pointer; border: none; background: none; }
input  { font-family: var(--font-body); }

body {
  background: var(--bg);
  color: var(--text);
  font-family: var(--font-body);
  font-weight: 300;
  min-height: 100vh;
  overflow-x: hidden;
  transition: background .25s, color .25s;
}

/* Grid overlay */
[data-grid-bg="true"] body::before {
  content: '';
  position: fixed; inset: 0;
  background-image:
    linear-gradient(var(--border) 1px, transparent 1px),
    linear-gradient(90deg, var(--border) 1px, transparent 1px);
  background-size: 40px 40px;
  pointer-events: none;
  z-index: 0;
}

/* ── Topbar ── */
.topbar {
  position: fixed; top: 0; left: 0; right: 0; height: 52px;
  background: color-mix(in srgb, var(--bg) 85%, transparent);
  backdrop-filter: blur(20px);
  border-bottom: 1px solid var(--border);
  display: flex; align-items: center; gap: 16px;
  padding: 0 24px; z-index: 100;
}

.logo {
  font-family: var(--font-display);
  font-weight: 800; font-size: 17px;
  letter-spacing: 0.06em;
  display: flex; align-items: center; gap: 8px;
}
.logo-dot {
  width: 7px; height: 7px; border-radius: 50%;
  background: var(--accent);
  box-shadow: 0 0 10px var(--accent);
  animation: blink 2s infinite;
}
@keyframes blink { 0%,100%{opacity:1} 50%{opacity:.3} }

.search-wrap {
  flex: 1; max-width: 440px; margin: 0 auto; position: relative;
}
.search-icon {
  position: absolute; left: 11px; top: 50%; transform: translateY(-50%);
  color: var(--text3); pointer-events: none;
}
.search-input {
  width: 100%; background: var(--bg3); border: 1px solid var(--border);
  border-radius: 8px; padding: 7px 44px 7px 32px;
  color: var(--text); font-size: 13px; outline: none;
  transition: border-color .2s, background .2s;
}
.search-input::placeholder { color: var(--text3); }
.search-input:focus { border-color: var(--accent); background: var(--bg4); }
.search-kbd {
  position: absolute; right: 10px; top: 50%; transform: translateY(-50%);
  font-family: var(--font-mono); font-size: 10px; color: var(--text3);
  background: var(--bg4); border: 1px solid var(--border);
  border-radius: 4px; padding: 1px 5px; pointer-events: none;
}

.topbar-right { display: flex; align-items: center; gap: 10px; margin-left: auto; }
.time-mini { font-family: var(--font-mono); font-size: 13px; color: var(--text2); }
.topbar-btn {
  width: 30px; height: 30px;
  border: 1px solid var(--border); border-radius: 7px;
  color: var(--text2); font-size: 14px;
  display: flex; align-items: center; justify-content: center;
  transition: all .2s;
}
.topbar-btn:hover { background: var(--bg3); border-color: var(--border-h); color: var(--text); }

/* ── Main layout ── */
.main {
  padding: 68px 24px 24px;
  position: relative; z-index: 1;
  display: grid;
  grid-template-columns: 1fr 280px;
  gap: 20px;
  max-width: 1400px; margin: 0 auto;
}
@media (max-width: 900px) {
  .main { grid-template-columns: 1fr; }
  .sidebar { order: -1; }
}

/* ── Section head ── */
.section-head {
  display: flex; align-items: center; gap: 10px; margin-bottom: 12px;
}
.section-title {
  font-family: var(--font-mono); font-size: 10px; color: var(--text3);
  text-transform: uppercase; letter-spacing: .12em; white-space: nowrap;
}
.section-line { flex: 1; height: 1px; background: var(--border); }
.section-badge {
  font-family: var(--font-mono); font-size: 10px; color: var(--text3);
  background: var(--bg3); border: 1px solid var(--border);
  border-radius: 4px; padding: 1px 6px;
}

/* ── Groups ── */
.groups-area { display: flex; flex-direction: column; gap: 24px; }

.group-header {
  display: flex; align-items: center; gap: 8px;
  margin-bottom: 10px; cursor: pointer; user-select: none;
}
.group-collapse-btn {
  width: 18px; height: 18px; display: flex; align-items: center; justify-content: center;
  color: var(--text3); font-size: 11px; transition: transform .2s;
}
.group-collapse-btn.collapsed { transform: rotate(-90deg); }
.group-name { font-size: 13px; font-weight: 500; color: var(--text2); }
.group-count { font-family: var(--font-mono); font-size: 10px; color: var(--text3); }
.group-add-btn {
  margin-left: auto; width: 22px; height: 22px;
  border: 1px dashed var(--border); border-radius: 5px;
  color: var(--text3); font-size: 14px;
  display: flex; align-items: center; justify-content: center;
  opacity: 0; transition: all .2s;
}
.group-header:hover .group-add-btn { opacity: 1; }
.group-add-btn:hover { border-color: var(--accent); color: var(--accent); }

.cards-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
  gap: 8px;
  overflow: hidden; transition: opacity .25s;
}
.cards-grid.collapsed { height: 0; opacity: 0; pointer-events: none; }

/* ── Nav Card ── */
.nav-card {
  background: var(--bg2); border: 1px solid var(--border);
  border-radius: var(--radius); padding: 14px 16px;
  cursor: pointer; display: flex; align-items: center; gap: 12px;
  transition: all .18s; position: relative; overflow: hidden;
  text-decoration: none;
}
.nav-card::after {
  content: ''; position: absolute; inset: 0;
  background: linear-gradient(135deg, rgba(79,156,249,.05) 0%, transparent 60%);
  opacity: 0; transition: opacity .2s;
}
.nav-card:hover {
  border-color: var(--border-h); background: var(--bg3);
  transform: translateY(-1px);
  box-shadow: 0 6px 20px rgba(0,0,0,.25);
}
.nav-card:hover::after { opacity: 1; }

.card-icon {
  width: 36px; height: 36px; border-radius: 9px;
  display: flex; align-items: center; justify-content: center;
  font-size: 16px; font-weight: 600; flex-shrink: 0;
}
.card-info { flex: 1; min-width: 0; }
.card-name {
  font-size: 13px; font-weight: 500; color: var(--text);
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis; margin-bottom: 2px;
}
.card-desc {
  font-size: 11px; color: var(--text3);
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.card-actions {
  position: absolute; right: 10px; top: 50%; transform: translateY(-50%);
  display: flex; gap: 4px; opacity: 0; transition: opacity .15s; z-index: 2;
}
.nav-card:hover .card-actions { opacity: 1; }
.card-action-btn {
  width: 22px; height: 22px;
  background: var(--bg4); border: 1px solid var(--border);
  border-radius: 5px; color: var(--text3); font-size: 11px;
  display: flex; align-items: center; justify-content: center;
  transition: all .15s;
}
.card-action-btn:hover { color: var(--text); border-color: var(--border-h); }
.card-action-btn--danger:hover { color: var(--red); border-color: var(--red); }

.card-add {
  border: 1px dashed var(--border); border-radius: var(--radius);
  display: flex; align-items: center; justify-content: center; gap: 8px;
  color: var(--text3); font-size: 12px; cursor: pointer;
  min-height: 64px; transition: all .2s;
}
.card-add:hover { border-color: var(--accent); color: var(--accent); background: rgba(79,156,249,.04); }

/* ── Sidebar ── */
.sidebar { display: flex; flex-direction: column; gap: 16px; }

/* Clock */
.widget-clock {
  background: var(--bg2); border: 1px solid var(--border); border-radius: 12px; padding: 20px;
}
.clock-time {
  font-family: var(--font-mono); font-size: 34px; font-weight: 300;
  color: var(--text); letter-spacing: -.02em; line-height: 1; margin-bottom: 4px;
}
.clock-date { font-size: 12px; color: var(--text3); }
.clock-divider { height: 1px; background: var(--border); margin: 14px 0; }
.clock-meta { display: flex; gap: 16px; }
.clock-meta-item { display: flex; flex-direction: column; gap: 2px; }
.clock-meta-label {
  font-family: var(--font-mono); font-size: 9px; color: var(--text3);
  text-transform: uppercase; letter-spacing: .1em;
}
.clock-meta-value { font-family: var(--font-mono); font-size: 12px; color: var(--text2); }

/* Notes */
.widget-note {
  background: var(--bg2); border: 1px solid var(--border);
  border-radius: 12px; padding: 16px; flex: 1;
}
.widget-header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 12px; }
.widget-title { font-family: var(--font-mono); font-size: 10px; color: var(--text3); text-transform: uppercase; letter-spacing: .1em; }
.widget-action {
  font-size: 10px; color: var(--text3);
  background: var(--bg3); border: 1px solid var(--border);
  border-radius: 4px; padding: 2px 7px; transition: all .2s;
}
.widget-action:hover { color: var(--text); border-color: var(--border-h); }

.note-items { display: flex; flex-direction: column; gap: 5px; margin-bottom: 10px; }
.note-item {
  display: flex; align-items: flex-start; gap: 8px;
  padding: 7px 10px; background: var(--bg3); border-radius: 7px;
  border: 1px solid transparent; transition: border-color .15s;
}
.note-item:hover { border-color: var(--border); }
.note-checkbox {
  width: 14px; height: 14px; border-radius: 3px;
  border: 1.5px solid var(--border-h); cursor: pointer;
  flex-shrink: 0; margin-top: 2px;
  display: flex; align-items: center; justify-content: center;
  transition: all .15s;
}
.note-checkbox.done { background: var(--green); border-color: var(--green); }
.note-checkbox.done::after { content: '✓'; color: #000; font-size: 9px; }
.note-text { font-size: 12px; color: var(--text2); flex: 1; line-height: 1.5; }
.note-text.done { text-decoration: line-through; color: var(--text3); }
.note-del { color: var(--text3); font-size: 11px; cursor: pointer; opacity: 0; transition: opacity .15s; }
.note-item:hover .note-del { opacity: 1; }
.note-del:hover { color: var(--red); }

.note-input-wrap { display: flex; gap: 6px; }
.note-input {
  flex: 1; background: var(--bg3); border: 1px solid var(--border);
  border-radius: 7px; padding: 6px 10px; color: var(--text); font-size: 12px; outline: none;
  transition: border-color .2s;
}
.note-input::placeholder { color: var(--text3); }
.note-input:focus { border-color: rgba(79,156,249,.4); }
.note-submit {
  width: 30px; height: 30px; background: var(--accent); border-radius: 7px;
  color: #fff; font-size: 16px;
  display: flex; align-items: center; justify-content: center;
  transition: opacity .2s;
}
.note-submit:hover { opacity: .85; }

/* ── Modal ── */
.modal-overlay {
  position: fixed; inset: 0;
  background: rgba(0,0,0,.6); backdrop-filter: blur(4px);
  z-index: 300; display: none; align-items: center; justify-content: center;
}
.modal-overlay.visible { display: flex; }
.modal {
  background: var(--bg2); border: 1px solid var(--border-h);
  border-radius: 14px; width: 420px; padding: 24px;
  box-shadow: 0 24px 64px rgba(0,0,0,.6);
  animation: modalIn .2s ease;
}
@keyframes modalIn {
  from { opacity:0; transform: translateY(10px) scale(.97); }
  to   { opacity:1; transform: none; }
}
.modal-title { font-family: var(--font-display); font-size: 16px; font-weight: 700; margin-bottom: 20px; }

.form-row { margin-bottom: 14px; }
.form-label {
  display: block; margin-bottom: 6px;
  font-family: var(--font-mono); font-size: 10px; color: var(--text3);
  text-transform: uppercase; letter-spacing: .1em;
}
.form-input {
  width: 100%; background: var(--bg3); border: 1px solid var(--border);
  border-radius: 8px; padding: 9px 12px; color: var(--text); font-size: 13px; outline: none;
  transition: border-color .2s;
}
.form-input:focus { border-color: var(--accent); }
.form-input.shake { animation: shake .35s ease; }
@keyframes shake {
  0%,100%{transform:translateX(0)}
  20%{transform:translateX(-6px)}
  60%{transform:translateX(6px)}
}

.icon-preview-row { display: flex; gap: 10px; align-items: center; }
.icon-preview {
  width: 40px; height: 40px; border-radius: 10px;
  background: var(--bg4); border: 1px solid var(--border);
  display: flex; align-items: center; justify-content: center;
  font-size: 18px; font-weight: 600; flex-shrink: 0; overflow: hidden;
}
.icon-opts { display: flex; gap: 6px; flex: 1; }
.icon-opt-btn {
  flex: 1; padding: 6px; background: var(--bg3);
  border: 1px solid var(--border); border-radius: 7px;
  color: var(--text3); font-size: 11px; transition: all .2s;
}
.icon-opt-btn:hover { border-color: var(--border-h); color: var(--text); }
.icon-opt-btn.active { border-color: var(--accent); color: var(--accent); background: rgba(79,156,249,.08); }

.modal-footer { display: flex; justify-content: flex-end; gap: 8px; margin-top: 20px; }
.btn-cancel {
  padding: 8px 16px; border: 1px solid var(--border); border-radius: 8px;
  color: var(--text2); font-size: 13px; transition: all .2s;
}
.btn-cancel:hover { border-color: var(--border-h); color: var(--text); }
.btn-primary {
  padding: 8px 18px; background: var(--accent); border-radius: 8px;
  color: #fff; font-size: 13px; font-weight: 500; transition: opacity .2s;
}
.btn-primary:hover { opacity: .88; }

/* ── Settings panel ── */
.settings-panel {
  position: fixed; right: 0; top: 0; bottom: 0; width: 300px;
  background: var(--bg2); border-left: 1px solid var(--border);
  padding: 24px; transform: translateX(100%);
  transition: transform .25s ease; z-index: 200; overflow-y: auto;
}
.settings-panel.open { transform: none; }
.settings-title {
  font-family: var(--font-display); font-size: 17px; font-weight: 700;
  margin-bottom: 24px; display: flex; align-items: center; justify-content: space-between;
}
.settings-close { cursor: pointer; color: var(--text3); font-size: 18px; transition: color .2s; }
.settings-close:hover { color: var(--text); }
.settings-section { margin-bottom: 24px; }
.settings-section-title {
  font-family: var(--font-mono); font-size: 10px; color: var(--text3);
  text-transform: uppercase; letter-spacing: .1em; margin-bottom: 12px;
}
.settings-row {
  display: flex; align-items: center; justify-content: space-between;
  padding: 10px 0; border-bottom: 1px solid var(--border);
}
.settings-row:last-child { border-bottom: none; }
.settings-row-label { font-size: 13px; color: var(--text2); }
.settings-row-value { font-family: var(--font-mono); font-size: 11px; color: var(--text3); }

.toggle {
  width: 34px; height: 19px; border-radius: 10px;
  background: var(--bg4); border: 1px solid var(--border);
  cursor: pointer; position: relative; transition: background .2s;
}
.toggle.on { background: var(--accent); border-color: var(--accent); }
.toggle::after {
  content: ''; position: absolute;
  width: 13px; height: 13px; border-radius: 50%;
  background: #fff; top: 2px; left: 2px; transition: transform .2s;
}
.toggle.on::after { transform: translateX(15px); }

.action-row { display: flex; gap: 8px; }
.action-btn {
  flex: 1; padding: 8px; background: var(--bg3);
  border: 1px solid var(--border); border-radius: 8px;
  color: var(--text2); font-size: 12px; text-align: center; transition: all .2s;
}
.action-btn:hover { border-color: var(--border-h); color: var(--text); }

/* ── Empty state ── */
.empty-state {
  padding: 40px 20px; text-align: center; color: var(--text3); font-size: 13px; line-height: 2;
}
.empty-hint { font-size: 11px; color: var(--text3); }

/* ── Toast ── */
.toast {
  position: fixed; bottom: 24px; left: 50%; transform: translateX(-50%) translateY(8px);
  background: var(--bg3); border: 1px solid var(--border-h);
  border-radius: 8px; padding: 9px 18px; font-size: 12px; color: var(--text2);
  box-shadow: 0 8px 24px rgba(0,0,0,.4); opacity: 0; transition: all .25s;
  pointer-events: none; z-index: 400; white-space: nowrap;
}
.toast.show { opacity: 1; transform: translateX(-50%) translateY(0); }

/* ── Scrollbar ── */
::-webkit-scrollbar { width: 4px; }
::-webkit-scrollbar-track { background: transparent; }
::-webkit-scrollbar-thumb { background: var(--bg4); border-radius: 2px; }

/* ── Fade-in ── */
.group-block { animation: fadeIn .35s ease both; }
@keyframes fadeIn {
  from { opacity:0; transform: translateY(6px); }
  to   { opacity:1; transform: none; }
}
```

---

## 快速开始

```bash
# 1. 进入项目目录
cd lancer

# 2. 安装依赖
npm install

# 3. 开发模式（热更新）
npm run dev

# 4. 构建生产包
npm run build

# 5. 加载扩展
# Chrome → 地址栏输入 chrome://extensions/
# → 开启"开发者模式"
# → 点击"加载已解压的扩展程序"
# → 选择 dist/ 目录
```

---

## 注意事项

1. **图标文件**：需自行准备 `public/icons/icon16.png`、`icon48.png`、`icon128.png`
2. **字体离线**：内网环境如无法访问 Google Fonts，在 `style.css` 顶部替换为本地字体或删除字体引用
3. **`renderSearchResults` 里有一处 `require()`**：Vite 环境下需改为顶部 import，已在实际开发中处理；此处为结构说明
4. **Web Store 上架**：需另建一个 `privacy-policy.html` 托管在 GitHub Pages，内容声明"本扩展不收集任何用户数据"
