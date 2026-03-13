import { getBookmarkFolderId, saveBookmarkFolderId } from '../store/storage'
import { t } from '../i18n'

interface BookmarkFolder {
  id: string
  title: string
  path: string
}

interface BookmarkLink {
  title: string
  url: string
}

function hasBookmarksAPI(): boolean {
  return typeof chrome !== 'undefined' && !!chrome?.bookmarks
}

function collectFolders(node: chrome.bookmarks.BookmarkTreeNode, path: string): BookmarkFolder[] {
  const out: BookmarkFolder[] = []
  const title = node.title || t('bookmarkUnnamed')
  const currentPath = path ? `${path} / ${title}` : title
  if (node.children) {
    if (node.id) {
      out.push({ id: node.id, title, path: currentPath })
    }
    for (const child of node.children) {
      out.push(...collectFolders(child, currentPath))
    }
  }
  return out
}

function collectLinks(node: chrome.bookmarks.BookmarkTreeNode): BookmarkLink[] {
  const out: BookmarkLink[] = []
  if (node.url) {
    out.push({ title: node.title || new URL(node.url).hostname || node.url, url: node.url })
  }
  if (node.children) {
    for (const child of node.children) {
      out.push(...collectLinks(child))
    }
  }
  return out
}

function pickIndexForToday(length: number): number {
  if (length <= 0) return 0
  const today = new Date().toISOString().slice(0, 10)
  let hash = 0
  for (let i = 0; i < today.length; i++) {
    hash = (hash * 31 + today.charCodeAt(i)) >>> 0
  }
  return hash % length
}

export class BookmarkPickWidget {
  private el: HTMLElement
  private folderSelectOpen = false

  constructor() {
    this.el = this.build()
  }

  private build(): HTMLElement {
    const el = document.createElement('div')
    el.className = 'widget-bookmark-pick'
    el.innerHTML = `
      <div class="widget-header">
        <span class="widget-title">// ${t('bookmarkPickTitle')}</span>
        <button type="button" class="widget-action" id="bookmarkPickChooseFolder">${t('bookmarkPickChooseFolder')}</button>
      </div>
      <div class="bookmark-pick-content" id="bookmarkPickContent"></div>
      <div class="bookmark-pick-folders" id="bookmarkPickFolders" hidden></div>
    `
    el.querySelector('#bookmarkPickChooseFolder')!.addEventListener('click', () => this.toggleFolderList())
    return el
  }

  private async loadFolders(): Promise<BookmarkFolder[]> {
    if (!hasBookmarksAPI()) return []
    const tree = await chrome.bookmarks.getTree()
    const folders: BookmarkFolder[] = []
    for (const root of tree) {
      if (root.children) {
        for (const child of root.children) {
          folders.push(...collectFolders(child, ''))
        }
      }
    }
    return folders
  }

  private async toggleFolderList(): Promise<void> {
    const container = this.el.querySelector('#bookmarkPickFolders') as HTMLElement
    const content = this.el.querySelector('#bookmarkPickContent') as HTMLElement
    if (this.folderSelectOpen) {
      container.hidden = true
      container.innerHTML = ''
      this.folderSelectOpen = false
      content.style.display = ''
      this.renderPick(content)
      return
    }
    if (!hasBookmarksAPI()) {
      content.innerHTML = `<p class="bookmark-pick-hint">${t('bookmarkPickNoPermission')}</p>`
      return
    }
    content.innerHTML = ''
    content.style.display = 'none'
    const folders = await this.loadFolders()
    container.hidden = false
    container.innerHTML = ''
    if (folders.length === 0) {
      container.innerHTML = `<p class="bookmark-pick-hint">${t('bookmarkPickNoFolders')}</p>`
    } else {
      const currentId = getBookmarkFolderId()
      for (const f of folders) {
        const btn = document.createElement('button')
        btn.type = 'button'
        btn.className = 'bookmark-folder-btn' + (f.id === currentId ? ' active' : '')
        btn.textContent = f.path || f.title
        btn.title = f.id
        btn.dataset.id = f.id
        btn.addEventListener('click', () => {
          saveBookmarkFolderId(f.id)
          this.toggleFolderList()
        })
        container.appendChild(btn)
      }
      const clearBtn = document.createElement('button')
      clearBtn.type = 'button'
      clearBtn.className = 'bookmark-folder-btn bookmark-folder-clear'
      clearBtn.textContent = t('bookmarkPickClearFolder')
      clearBtn.addEventListener('click', () => {
        saveBookmarkFolderId(null)
        this.toggleFolderList()
      })
      container.appendChild(clearBtn)
    }
    this.folderSelectOpen = true
  }

  private async renderPick(container: HTMLElement): Promise<void> {
    const folderId = getBookmarkFolderId()
    if (!folderId || !hasBookmarksAPI()) {
      container.innerHTML = `<p class="bookmark-pick-hint">${t('bookmarkPickSelectHint')}</p>`
      return
    }
    try {
      const sub = await chrome.bookmarks.getSubTree(folderId)
      const node = sub[0]
      if (!node) {
        container.innerHTML = `<p class="bookmark-pick-hint">${t('bookmarkPickNoLinks')}</p>`
        return
      }
      const links = collectLinks(node)
      if (links.length === 0) {
        container.innerHTML = `<p class="bookmark-pick-hint">${t('bookmarkPickNoLinks')}</p>`
        return
      }
      const index = pickIndexForToday(links.length)
      const link = links[index]
      container.innerHTML = `
        <a class="bookmark-pick-link" href="${link.url}" target="_blank" rel="noopener noreferrer" title="${link.url}">
          <span class="bookmark-pick-label">${t('bookmarkPickToday')}</span>
          <span class="bookmark-pick-title">${escapeHtml(link.title)}</span>
        </a>
      `
    } catch {
      container.innerHTML = `<p class="bookmark-pick-hint">${t('bookmarkPickLoadFailed')}</p>`
    }
  }

  mount(parent: HTMLElement): void {
    parent.appendChild(this.el)
    const content = this.el.querySelector('#bookmarkPickContent') as HTMLElement
    this.renderPick(content)
  }
}

function escapeHtml(str: string): string {
  const div = document.createElement('div')
  div.textContent = str
  return div.innerHTML
}
