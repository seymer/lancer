import type { NavItem, AppSettings, FaviconSource } from '../types'
import { randomColor, REMIX_ICON_OPTIONS, DEFAULT_REMIX_ICON, matchIconFromName, filterIconsBySearch, preloadFullIcons, getRemixClassForStyle, isDefaultChromeIcon, getFaviconUrl } from '../utils/icon'
import { t } from '../i18n'
import { escHtml } from '../utils/escHtml'

type Mode = 'add' | 'edit'
type IconStyle = 'line' | 'fill'
type IconMode = 'remix' | 'auto' | 'upload'

export interface ModalResult {
  name: string
  url: string
  desc: string
  icon: NavItem['icon']
  /** Favicon source when icon.type === 'auto' */
  faviconSource?: FaviconSource
  /** Override domain for favicon (e.g. public domain for intranet service) */
  faviconDomain?: string
}

export class AddCardModal {
  private el: HTMLElement
  private resolve: ((r: ModalResult | null) => void) | null = null
  private selectedRemixIcon = DEFAULT_REMIX_ICON
  /** Icon mode: pick from Remix or auto from link */
  private iconMode: IconMode = 'remix'
  /** Favicon source when iconMode === 'auto' */
  private selectedFaviconSource: FaviconSource
  /** Successfully loaded favicon URL */
  private loadedFaviconUrl: string | null = null
  /** Downscaled uploaded icon stored as a data URL */
  private uploadedIconValue: string | null = null
  /** Matched Remix icon (for dual preview) */
  private matchedRemixIcon: string | null = null
  private getSettings: () => AppSettings
  /** Generation counter to cancel stale favicon probes */
  private _faviconGeneration = 0

  constructor(getSettings: () => AppSettings) {
    this.getSettings = getSettings
    this.selectedFaviconSource = 'favicon_im'
    this.el = this.build()
    document.body.appendChild(this.el)
  }

  private build(): HTMLElement {
    const overlay = document.createElement('div')
    overlay.className = 'modal-overlay'
    overlay.id = 'addCardOverlay'
    overlay.innerHTML = `
      <div class="modal" role="dialog" aria-modal="true">
        <div class="modal-title" id="modalTitle">${t('addNav')}</div>

        <div class="form-row">
          <label class="form-label" for="cardNameInput">${t('nameLabel')}</label>
          <input class="form-input" id="cardNameInput" placeholder="${t('namePlaceholder')}" autocomplete="off">
        </div>
        <div class="form-row">
          <label class="form-label" for="cardUrlInput">${t('urlLabel')}</label>
          <input class="form-input" id="cardUrlInput" placeholder="${t('urlPlaceholder')}" autocomplete="off">
        </div>
        <div class="form-row">
          <label class="form-label" for="cardFaviconDomainInput">${t('faviconDomainLabel')}</label>
          <input class="form-input" id="cardFaviconDomainInput" placeholder="${t('faviconDomainPlaceholder')}" autocomplete="off">
        </div>
        <div class="form-row">
          <label class="form-label" for="cardDescInput">${t('descLabel')}</label>
          <input class="form-input" id="cardDescInput" placeholder="${t('descPlaceholder')}" autocomplete="off">
        </div>
        <div class="form-row form-row-icon">
          <div class="icon-label-row">
            <label class="form-label">${t('iconLabel')} <span class="icon-count" id="iconCountLabel"></span></label>
          </div>
          <div class="icon-preview-row">
            <div class="icon-preview-option" id="remixPreviewOption" style="display: none;">
              <div class="icon-preview" id="remixPreviewEl"><span class="icon-preview-fallback">?</span></div>
              <div class="icon-preview-label">Remix Icon</div>
            </div>
            <div class="icon-preview-option" id="faviconPreviewOption" style="display: none;">
              <div class="icon-preview" id="faviconPreviewEl"><span class="icon-preview-fallback">?</span></div>
              <div class="icon-preview-label">Favicon</div>
            </div>
            <div class="icon-preview-option" id="uploadPreviewOption" style="display: none;">
              <div class="icon-preview" id="uploadPreviewEl"></div>
              <div class="icon-preview-label">${t('iconUploadLabel')}</div>
            </div>
          </div>
          <div class="form-row">
            <label class="form-label" for="cardIconUpload">${t('iconUploadLabel')}</label>
            <input type="file" class="form-input" id="cardIconUpload" accept="image/png,image/jpeg,image/webp">
            <span class="settings-hint" id="iconUploadHint">${t('iconUploadHint')}</span>
          </div>
          <label class="favicon-remote-toggle">
            <input type="checkbox" id="remoteFaviconToggle">
            <span>${t('remoteFaviconNotice')}</span>
          </label>
          <input class="form-input icon-search-input" id="iconSearchInput" placeholder="${t('iconSearchPlaceholder')}" autocomplete="off">
          <div class="remix-icon-grid" id="remixIconGrid"></div>
        </div>

        <div class="modal-footer">
          <button class="btn-cancel" id="modalCancelBtn">${t('cancel')}</button>
          <button class="btn-primary" id="modalSaveBtn">${t('save')}</button>
        </div>
      </div>
    `

    // Close on overlay click
    overlay.addEventListener('click', e => {
      if (e.target === overlay) this.close(null)
    })

    overlay.querySelector('#modalCancelBtn')!.addEventListener('click', () => this.close(null))
    overlay.querySelector('#modalSaveBtn')!.addEventListener('click', () => this.save())

    overlay.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') this.close(null)
      if (e.key === 'Enter' && !(e.target instanceof HTMLButtonElement)) this.save()
    })

    // Default: show Logos; when searching, filter from full list
    const grid = overlay.querySelector('#remixIconGrid')!
    const countEl = overlay.querySelector('#iconCountLabel') as HTMLElement | null
    this.renderIconGridWithOptions(grid, countEl)

    overlay.querySelector<HTMLInputElement>('#remoteFaviconToggle')!.addEventListener('change', e => {
      const enabled = (e.currentTarget as HTMLInputElement).checked
      this._faviconGeneration++
      if (!enabled) {
        this.loadedFaviconUrl = null
        if (this.iconMode === 'auto') this.iconMode = 'remix'
        this.updateDualPreview()
      } else {
        void this.tryAutoFetchFavicon(overlay)
      }
    })

    overlay.querySelector<HTMLInputElement>('#cardIconUpload')!.addEventListener('change', (e) => {
      const input = e.currentTarget as HTMLInputElement
      const file = input.files?.[0]
      if (file) void this.handleIconUpload(file)
    })

    overlay.querySelector('#iconSearchInput')!.addEventListener('input', () => {
      const q = (overlay.querySelector('#iconSearchInput') as HTMLInputElement).value.trim()
      const countEl2 = overlay.querySelector('#iconCountLabel') as HTMLElement | null
      const style: IconStyle = this.getSettings().iconStyle ?? 'line'
      const suffix = style === 'fill' ? '-fill' : '-line'
      if (!q) {
        this.renderIconGridWithOptions(grid, countEl2)
        return
      }
      const filtered = filterIconsBySearch(q).filter(opt => opt.value.endsWith(suffix))
      if (countEl2) countEl2.textContent = `(${filtered.length})`
      this.renderIconGrid(grid, filtered)
    })

    // Auto-match Remix Icon when name changes
    overlay.querySelector('#cardNameInput')!.addEventListener('input', () => {
      this.tryAutoMatchIcon(overlay)
      // If no Remix match, try favicon
      const nameInput = overlay.querySelector<HTMLInputElement>('#cardNameInput')
      const name = nameInput?.value.trim() ?? ''
      if (name) {
        const matched = matchIconFromName(name)
        if (!matched) {
          this.tryAutoFetchFavicon(overlay)
        }
      }
    })

    // Auto-fetch favicon when URL changes
    overlay.querySelector('#cardUrlInput')!.addEventListener('input', () => {
      this.tryAutoFetchFavicon(overlay)
    })

    // Auto-fetch favicon when domain override changes
    overlay.querySelector('#cardFaviconDomainInput')!.addEventListener('input', () => {
      this.tryAutoFetchFavicon(overlay)
    })

    return overlay
  }

  private tryAutoMatchIcon(container: ParentNode): void {
    // An explicit upload wins over name-based auto matching.
    if (this.iconMode === 'upload') return
    const nameInput = container.querySelector<HTMLInputElement>('#cardNameInput')
    if (!nameInput) return
    
    const name = nameInput.value.trim()
    if (!name) {
      this.matchedRemixIcon = null
      this.updateDualPreview()
      return
    }

    const matched = matchIconFromName(name)
    const style: IconStyle = this.getSettings().iconStyle ?? 'line'
    
    if (matched) {
      // Remix icon matched - store it
      this.matchedRemixIcon = getRemixClassForStyle(matched, style)
      this.selectedRemixIcon = this.matchedRemixIcon
      this.iconMode = 'remix'
      this.updateDualPreview()
    } else {
      // No Remix match
      this.matchedRemixIcon = null
      if (this.loadedFaviconUrl) {
        // Keep favicon (already loaded)
        this.iconMode = 'auto'
        this.updateDualPreview()
      } else {
        // No favicon either, show letter
        this.iconMode = 'remix'
        this.selectedRemixIcon = DEFAULT_REMIX_ICON
        this.updateDualPreview()
      }
    }
  }

  private async tryAutoFetchFavicon(container: ParentNode): Promise<void> {
    const urlInput = container.querySelector<HTMLInputElement>('#cardUrlInput')
    const domainInput = container.querySelector<HTMLInputElement>('#cardFaviconDomainInput')
    const nameInput = container.querySelector<HTMLInputElement>('#cardNameInput')
    
    if (!urlInput || !nameInput) return
    if (!container.querySelector<HTMLInputElement>('#remoteFaviconToggle')?.checked) return

    const url = urlInput.value.trim()
    const domainOverride = domainInput?.value.trim() || undefined

    if (!url) {
      this._faviconGeneration++
      this.loadedFaviconUrl = null
      this.updateDualPreview()
      return
    }
    
    const faviconUrl = getFaviconUrl(url, 'favicon_im', domainOverride)
    if (!faviconUrl) {
      this.loadedFaviconUrl = null
      this.updateDualPreview()
      return
    }
    
    // Increment generation to cancel any in-flight probes
    const gen = ++this._faviconGeneration
    
    const success = await new Promise<boolean>((resolve) => {
      const img = new Image()
      img.onload = () => resolve(true)
      img.onerror = () => resolve(false)
      img.src = faviconUrl
      setTimeout(() => { img.src = ''; resolve(false) }, 3000)
    })
    
    // Stale probe — a newer one has started, discard result
    if (gen !== this._faviconGeneration) return
    
    if (success) {
      this.selectedFaviconSource = 'favicon_im'
      this.loadedFaviconUrl = faviconUrl
      if (!this.matchedRemixIcon) {
        this.iconMode = 'auto'
      }
      this.updateDualPreview()
    } else {
      this.loadedFaviconUrl = null
      this.updateDualPreview()
    }
  }

  /** Downscale a selected image to 64×64 before storing it as a data URL. */
  private async handleIconUpload(file: File): Promise<void> {
    const hint = this.el.querySelector<HTMLElement>('#iconUploadHint')!
    if (!/^image\/(png|jpeg|webp)$/i.test(file.type) || file.size > 2_000_000) {
      hint.textContent = t('iconUploadError')
      return
    }
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onerror = () => reject(new Error('read failed'))
        reader.onload = () => resolve(String(reader.result))
        reader.readAsDataURL(file)
      })
      const image = await new Promise<HTMLImageElement>((resolve, reject) => {
        const img = new Image()
        img.onload = () => resolve(img)
        img.onerror = () => reject(new Error('decode failed'))
        img.src = dataUrl
      })
      const canvas = document.createElement('canvas')
      canvas.width = 64
      canvas.height = 64
      const ctx = canvas.getContext('2d')
      if (!ctx) throw new Error('canvas unavailable')
      const side = Math.min(image.naturalWidth, image.naturalHeight)
      ctx.drawImage(image, (image.naturalWidth - side) / 2, (image.naturalHeight - side) / 2, side, side, 0, 0, 64, 64)
      this.uploadedIconValue = canvas.toDataURL('image/webp', 0.8)
      this.iconMode = 'upload'
      this.updateDualPreview()
      hint.textContent = t('iconUploadHint')
    } catch {
      hint.textContent = t('iconUploadError')
    }
  }

  private getSelectedRemixIcon(): string {
    return this.selectedRemixIcon
  }

  /** Get Logos options for current style (default grid) */
  private getLogosOptionsForStyle(): readonly { value: string; keywords: string[] }[] {
    const style: IconStyle = this.getSettings().iconStyle ?? 'line'
    const suffix = style === 'fill' ? '-fill' : '-line'
    return REMIX_ICON_OPTIONS.filter(opt => opt.value.endsWith(suffix))
  }

  /** Show Logos grid by default and update count label */
  private renderIconGridWithOptions(grid: Element, countEl: HTMLElement | null): void {
    const options = this.getLogosOptionsForStyle()
    if (countEl) countEl.textContent = `(${options.length})`
    this.renderIconGrid(grid, options)
  }

  private renderIconGrid(
    grid: Element,
    options: readonly { value: string; keywords: string[] }[]
  ): void {
    const current = this.selectedRemixIcon
    grid.innerHTML = ''
    options.forEach(opt => {
      const base = opt.value
        .replace(/^ri-/, '')
        .replace(/-(line|fill)$/, '')
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'remix-icon-opt' + (opt.value === current ? ' active' : '')
      btn.dataset.icon = opt.value
      btn.title = base
      btn.innerHTML = `<i class="remix-icon ${opt.value}" aria-hidden="true"></i>`
      btn.addEventListener('click', () => {
        this.selectedRemixIcon = opt.value
        this.el.querySelectorAll('.remix-icon-opt').forEach(b => b.classList.remove('active'))
        btn.classList.add('active')
        this.iconMode = 'remix'
        this.updatePreview(opt.value)
        this.updateDualPreview()
      })
      grid.appendChild(btn)
    })
  }

  private updatePreview(iconClass?: string): void {
    const preview = this.el.querySelector<HTMLElement>('#iconPreviewEl')!
    const nameInput = this.el.querySelector<HTMLInputElement>('#cardNameInput')
    const letter = (nameInput?.value || '?').trim().charAt(0).toUpperCase() || '?'
    
    if (this.iconMode === 'upload') {
      if (this.uploadedIconValue) {
        const img = document.createElement('img')
        img.src = this.uploadedIconValue
        img.style.width = '28px'
        img.style.height = '28px'
        img.style.objectFit = 'contain'
        preview.innerHTML = ''
        preview.appendChild(img)
      } else {
        preview.innerHTML = `<span class="icon-preview-fallback">${escHtml(letter)}</span>`
      }
      return
    }

    if (this.iconMode === 'auto') {
      if (this.loadedFaviconUrl) {
        const img = document.createElement('img')
        img.src = this.loadedFaviconUrl
        img.style.width = '28px'
        img.style.height = '28px'
        img.style.objectFit = 'contain'
        img.onerror = () => {
          preview.innerHTML = `<span class="icon-preview-fallback">${escHtml(letter)}</span>`
        }
        preview.innerHTML = ''
        preview.appendChild(img)
        return
      }
      preview.innerHTML = `<span class="icon-preview-fallback">${escHtml(letter)}</span>`
      return
    }
    
    if (iconClass !== undefined) {
      this.selectedRemixIcon = iconClass
      this.el.querySelectorAll<HTMLButtonElement>('.remix-icon-opt').forEach(b => {
        b.classList.toggle('active', b.dataset.icon === iconClass)
      })
    }
    const style = this.getSettings().iconStyle ?? 'line'
    const cls = getRemixClassForStyle(this.selectedRemixIcon, style)
    if (isDefaultChromeIcon(cls)) {
      preview.innerHTML = `<span class="icon-preview-fallback">${escHtml(letter)}</span>`
      return
    }
    preview.innerHTML = `<i class="remix-icon ${cls}" aria-hidden="true"></i>`
  }

  private updateDualPreview(): void {
    const remixOption = this.el.querySelector<HTMLElement>('#remixPreviewOption')!
    const faviconOption = this.el.querySelector<HTMLElement>('#faviconPreviewOption')!
    const remixPreview = this.el.querySelector<HTMLElement>('#remixPreviewEl')!
    const faviconPreview = this.el.querySelector<HTMLElement>('#faviconPreviewEl')!
    const uploadOption = this.el.querySelector<HTMLElement>('#uploadPreviewOption')!
    const uploadPreview = this.el.querySelector<HTMLElement>('#uploadPreviewEl')!

    if (this.iconMode === 'upload' && this.uploadedIconValue) {
      remixOption.style.display = 'none'
      faviconOption.style.display = 'none'
      uploadOption.style.display = 'flex'
      uploadOption.classList.add('selected')
      uploadPreview.innerHTML = ''
      const uploaded = document.createElement('img')
      uploaded.src = this.uploadedIconValue
      uploaded.style.width = '28px'
      uploaded.style.height = '28px'
      uploaded.style.objectFit = 'contain'
      uploadPreview.appendChild(uploaded)
      return
    }
    uploadOption.style.display = 'none'

    // Show/hide options based on availability
    const hasRemix = !!this.matchedRemixIcon
    const hasFavicon = !!this.loadedFaviconUrl

    if (!hasRemix && !hasFavicon) {
      // No options, hide both
      remixOption.style.display = 'none'
      faviconOption.style.display = 'none'
      return
    }

    if (hasRemix && !hasFavicon) {
      // Only Remix, show single
      remixOption.style.display = 'flex'
      faviconOption.style.display = 'none'
      remixOption.classList.add('selected')
      remixPreview.innerHTML = `<i class="remix-icon ${this.matchedRemixIcon}" aria-hidden="true"></i>`
      return
    }

    if (!hasRemix && hasFavicon) {
      // Only favicon, show single
      remixOption.style.display = 'none'
      faviconOption.style.display = 'flex'
      faviconOption.classList.add('selected')
      const img = document.createElement('img')
      img.src = this.loadedFaviconUrl!
      img.style.width = '28px'
      img.style.height = '28px'
      img.style.objectFit = 'contain'
      faviconPreview.innerHTML = ''
      faviconPreview.appendChild(img)
      return
    }

    // Both available - show dual preview
    remixOption.style.display = 'flex'
    faviconOption.style.display = 'flex'

    // Update Remix preview
    remixPreview.innerHTML = `<i class="remix-icon ${this.matchedRemixIcon}" aria-hidden="true"></i>`
    
    // Update Favicon preview
    const img = document.createElement('img')
    img.src = this.loadedFaviconUrl!
    img.style.width = '28px'
    img.style.height = '28px'
    img.style.objectFit = 'contain'
    faviconPreview.innerHTML = ''
    faviconPreview.appendChild(img)

    // Update selection state
    remixOption.classList.toggle('selected', this.iconMode === 'remix')
    faviconOption.classList.toggle('selected', this.iconMode === 'auto')

    // Add click handlers
    remixOption.onclick = () => {
      this.iconMode = 'remix'
      this.selectedRemixIcon = this.matchedRemixIcon!
      remixOption.classList.add('selected')
      faviconOption.classList.remove('selected')
    }

    faviconOption.onclick = () => {
      this.iconMode = 'auto'
      remixOption.classList.remove('selected')
      faviconOption.classList.add('selected')
    }
  }

  open(mode: Mode, prefill?: Partial<NavItem>): Promise<ModalResult | null> {
    preloadFullIcons()
    const title = this.el.querySelector<HTMLElement>('#modalTitle')!
    title.textContent = mode === 'add' ? t('addNav') : t('editNav')

    const nameInput = this.el.querySelector<HTMLInputElement>('#cardNameInput')!
    const urlInput = this.el.querySelector<HTMLInputElement>('#cardUrlInput')!
    const domainInput = this.el.querySelector<HTMLInputElement>('#cardFaviconDomainInput')!
    const descInput = this.el.querySelector<HTMLInputElement>('#cardDescInput')!

    nameInput.value = prefill?.name ?? ''
    urlInput.value = prefill?.url ?? ''
    domainInput.value = prefill?.faviconDomain ?? ''
    descInput.value = prefill?.desc ?? ''
    ;(this.el.querySelector('#iconSearchInput') as HTMLInputElement).value = ''

    const isAuto = prefill?.icon?.type === 'auto'
    const isUpload = prefill?.icon?.type === 'upload'
    this.iconMode = isUpload ? 'upload' : isAuto ? 'auto' : 'remix'
    this.uploadedIconValue = isUpload && typeof prefill?.icon?.value === 'string' ? prefill.icon.value : null
    this.el.querySelector<HTMLInputElement>('#remoteFaviconToggle')!.checked = isAuto
    this.selectedFaviconSource = prefill?.faviconSource ?? 'favicon_im'
    this.loadedFaviconUrl = null
    this.matchedRemixIcon = null
    const style: IconStyle = this.getSettings().iconStyle ?? 'line'
    const iconClass = prefill?.icon?.type === 'remix' ? prefill.icon.value : DEFAULT_REMIX_ICON
    this.selectedRemixIcon = getRemixClassForStyle(iconClass, style)
    
    const grid = this.el.querySelector('#remixIconGrid')!
    const countEl = this.el.querySelector('#iconCountLabel') as HTMLElement | null
    this.renderIconGridWithOptions(grid, countEl)
    
    this.updateDualPreview()
    if (isAuto && urlInput.value) void this.tryAutoFetchFavicon(this.el)

    this.resolve?.(null)
    this.el.classList.add('visible')
    setTimeout(() => nameInput.focus(), 80)

    return new Promise(resolve => { this.resolve = resolve })
  }

  private save(): void {
    const name = this.el.querySelector<HTMLInputElement>('#cardNameInput')!.value.trim()
    let url = this.el.querySelector<HTMLInputElement>('#cardUrlInput')!.value.trim()
    const faviconDomain = this.el.querySelector<HTMLInputElement>('#cardFaviconDomainInput')!.value.trim()
    const desc = this.el.querySelector<HTMLInputElement>('#cardDescInput')!.value.trim()

    if (!name) { this.shake('cardNameInput'); return }
    if (!url) { this.shake('cardUrlInput'); return }
    // Auto-prefix https:// if user omitted protocol (e.g. "github.com")
    if (!/^https?:\/\//i.test(url) && !url.startsWith('/') && !url.startsWith('#')) {
      url = `https://${url}`
    }
    // Validate URL scheme (only allow http/https)
    if (!/^https?:\/\//i.test(url)) { this.shake('cardUrlInput'); return }

    if (this.iconMode === 'upload' && this.uploadedIconValue) {
      this.close({
        name, url, desc,
        icon: { type: 'upload', value: this.uploadedIconValue, color: randomColor() },
        faviconSource: this.selectedFaviconSource,
        faviconDomain: faviconDomain || undefined,
      })
      return
    }

    if (this.iconMode === 'auto') {
      const letter = name.charAt(0).toUpperCase() || '?'
      this.close({
        name, url, desc,
        icon: { type: 'auto', value: letter, color: randomColor() },
        faviconSource: this.selectedFaviconSource,
        faviconDomain: faviconDomain || undefined,
      })
      return
    }
    const iconClass = this.getSelectedRemixIcon()
    this.close({
      name, url, desc,
      icon: { type: 'remix', value: iconClass, color: randomColor() },
      faviconSource: this.selectedFaviconSource,
      faviconDomain: faviconDomain || undefined,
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
