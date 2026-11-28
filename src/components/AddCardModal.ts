import type { NavItem, AppSettings, FaviconSource } from '../types'
import { randomColor, REMIX_ICON_OPTIONS, DEFAULT_REMIX_ICON, matchIconFromName, filterIconsBySearch, preloadFullIcons, getRemixClassForStyle, isDefaultChromeIcon, getFaviconUrl } from '../utils/icon'
import { t } from '../i18n'
import { escAttr, escHtml } from '../utils/escHtml'
import { normalizeFaviconDomain, normalizeHttpUrl, normalizeNavItemUrl } from '../validation'
import { focusDialog, handleDialogKeydown, restoreFocus } from './dialogA11y'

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
  /** Pending debounce timer for favicon probes */
  private faviconTimer: number | null = null
  private onKeyDown: ((e: KeyboardEvent) => void) | null = null
  private previouslyFocused: HTMLElement | null = null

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
      <div class="modal" role="dialog" aria-modal="true" aria-labelledby="modalTitle">
        <div class="modal-title" id="modalTitle">${t('addNav')}</div>

        <div class="form-row">
          <label class="form-label" for="cardNameInput">${t('nameLabel')}</label>
          <input class="form-input" id="cardNameInput" placeholder="${t('namePlaceholder')}" autocomplete="off"
            aria-invalid="false" aria-describedby="cardNameError">
          <span class="form-error" id="cardNameError" role="alert" hidden></span>
        </div>
        <div class="form-row">
          <label class="form-label" for="cardUrlInput">${t('urlLabel')}</label>
          <input class="form-input" id="cardUrlInput" placeholder="${t('urlPlaceholder')}" autocomplete="off"
            aria-invalid="false" aria-describedby="cardUrlHint cardUrlError">
          <span class="settings-hint" id="cardUrlHint">${t('urlPlaceholder')}</span>
          <span class="form-error" id="cardUrlError" role="alert" hidden></span>
        </div>
        <div class="form-row">
          <label class="form-label" for="cardFaviconDomainInput">${t('faviconDomainLabel')}</label>
          <input class="form-input" id="cardFaviconDomainInput" placeholder="${t('faviconDomainPlaceholder')}" autocomplete="off"
            aria-invalid="false" aria-describedby="cardFaviconDomainHint cardFaviconDomainError">
          <span class="settings-hint" id="cardFaviconDomainHint">${t('faviconDomainPlaceholder')}</span>
          <span class="form-error" id="cardFaviconDomainError" role="alert" hidden></span>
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
            <button type="button" class="icon-preview-option" id="remixPreviewOption" style="display: none;" aria-pressed="false"
              aria-label="${escAttr(t('iconLabel'))}: Remix Icon">
              <span class="icon-preview" id="remixPreviewEl"><span class="icon-preview-fallback">?</span></span>
              <span class="icon-preview-label">Remix Icon</span>
            </button>
            <button type="button" class="icon-preview-option" id="faviconPreviewOption" style="display: none;" aria-pressed="false"
              aria-label="${escAttr(t('iconLabel'))}: Favicon">
              <span class="icon-preview" id="faviconPreviewEl"><span class="icon-preview-fallback">?</span></span>
              <span class="icon-preview-label">Favicon</span>
            </button>
            <button type="button" class="icon-preview-option" id="uploadPreviewOption" style="display: none;" aria-pressed="false"
              aria-label="${escAttr(t('iconUploadLabel'))}">
              <span class="icon-preview" id="uploadPreviewEl"></span>
              <span class="icon-preview-label">${t('iconUploadLabel')}</span>
            </button>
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
          <input class="form-input icon-search-input" id="iconSearchInput" placeholder="${t('iconSearchPlaceholder')}" aria-label="${escAttr(t('iconSearchPlaceholder'))}" autocomplete="off">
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

    // Escape/Tab are handled by the capture-phase dialog helper; Enter still
    // submits from text inputs.
    overlay.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !(e.target instanceof HTMLButtonElement)) this.save()
    })

    // Default: show Logos; when searching, filter from full list
    const grid = overlay.querySelector('#remixIconGrid')!
    const countEl = overlay.querySelector('#iconCountLabel') as HTMLElement | null
    this.renderIconGridWithOptions(grid, countEl)

    overlay.querySelector('#remixPreviewOption')!.addEventListener('click', () => {
      if (!this.matchedRemixIcon) return
      this.iconMode = 'remix'
      this.selectedRemixIcon = this.matchedRemixIcon
      this.updatePreview(this.selectedRemixIcon)
      this.updateDualPreview()
    })
    overlay.querySelector('#faviconPreviewOption')!.addEventListener('click', () => {
      if (!this.loadedFaviconUrl) return
      this.iconMode = 'auto'
      this.updateDualPreview()
    })
    overlay.querySelector('#uploadPreviewOption')!.addEventListener('click', () => {
      if (!this.uploadedIconValue) return
      this.iconMode = 'upload'
      this.updateDualPreview()
    })

    overlay.querySelector<HTMLInputElement>('#remoteFaviconToggle')!.addEventListener('change', e => {
      const enabled = (e.currentTarget as HTMLInputElement).checked
      this.cancelFaviconProbe()
      if (!enabled) {
        this.loadedFaviconUrl = null
        if (this.iconMode === 'auto') this.iconMode = 'remix'
        this.updateDualPreview()
      } else {
        // The user explicitly opted in: probe immediately instead of waiting
        // for the typing debounce.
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
      this.setInputInvalid('cardNameInput', false)
      this.tryAutoMatchIcon(overlay)
      // If no Remix match, try favicon
      const nameInput = overlay.querySelector<HTMLInputElement>('#cardNameInput')
      const name = nameInput?.value.trim() ?? ''
      if (name) {
        const matched = matchIconFromName(name)
        if (!matched) {
          this.scheduleFaviconProbe(overlay)
        }
      }
    })

    // Auto-fetch favicon when URL changes
    overlay.querySelector('#cardUrlInput')!.addEventListener('input', () => {
      this.setInputInvalid('cardUrlInput', false)
      this.scheduleFaviconProbe(overlay)
    })

    // Auto-fetch favicon when domain override changes
    overlay.querySelector('#cardFaviconDomainInput')!.addEventListener('input', () => {
      this.setInputInvalid('cardFaviconDomainInput', false)
      this.scheduleFaviconProbe(overlay)
    })

    return overlay
  }

  private inputErrorId(inputId: string): string {
    return `${inputId.replace(/Input$/, '')}Error`
  }

  private setInputInvalid(inputId: string, invalid: boolean): void {
    this.el.querySelector<HTMLElement>(`#${inputId}`)?.setAttribute('aria-invalid', String(invalid))
    if (!invalid) {
      const error = this.el.querySelector<HTMLElement>(`#${this.inputErrorId(inputId)}`)
      if (error) {
        error.textContent = ''
        error.hidden = true
      }
    }
  }

  private showInputError(inputId: string, message: string): void {
    this.setInputInvalid(inputId, true)
    const error = this.el.querySelector<HTMLElement>(`#${this.inputErrorId(inputId)}`)!
    error.textContent = message
    error.hidden = false
    this.el.querySelector<HTMLInputElement>(`#${inputId}`)?.focus()
    this.shake(inputId)
  }

  /** Debounce favicon probes while the user is typing a URL or domain. */
  private scheduleFaviconProbe(container: ParentNode): void {
    if (this.faviconTimer !== null) window.clearTimeout(this.faviconTimer)
    this.faviconTimer = window.setTimeout(() => {
      this.faviconTimer = null
      void this.tryAutoFetchFavicon(container)
    }, 350)
  }

  /** Cancel both pending and in-flight favicon probes. */
  private cancelFaviconProbe(): void {
    if (this.faviconTimer !== null) {
      window.clearTimeout(this.faviconTimer)
      this.faviconTimer = null
    }
    this._faviconGeneration++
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

    if (!urlInput) return
    if (!container.querySelector<HTMLInputElement>('#remoteFaviconToggle')?.checked) return

    const url = urlInput.value.trim()
    const rawDomain = domainInput?.value.trim() || ''
    this.cancelFaviconProbe()

    // Only a validated hostname may be sent to a third-party favicon service.
    const safeDomain = rawDomain ? normalizeFaviconDomain(rawDomain) : undefined
    this.setInputInvalid('cardFaviconDomainInput', !!rawDomain && !safeDomain)
    if (rawDomain && !safeDomain) {
      this.loadedFaviconUrl = null
      this.updateDualPreview()
      return
    }

    const safeUrl = normalizeHttpUrl(url)
    const faviconUrl = safeUrl ? getFaviconUrl(safeUrl, 'favicon_im', safeDomain) : null
    if (!faviconUrl) {
      this.loadedFaviconUrl = null
      this.updateDualPreview()
      return
    }

    // Increment generation to cancel any in-flight probes
    const gen = ++this._faviconGeneration

    const success = await new Promise<boolean>((resolve) => {
      const img = new Image()
      let settled = false
      const finish = (ok: boolean) => {
        if (settled) return
        settled = true
        img.onload = null
        img.onerror = null
        window.clearTimeout(timeout)
        resolve(ok)
      }
      const timeout = window.setTimeout(() => {
        img.src = ''
        finish(false)
      }, 3000)
      img.onload = () => finish(true)
      img.onerror = () => finish(false)
      img.src = faviconUrl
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
      btn.setAttribute('aria-label', base)
      btn.setAttribute('aria-pressed', String(opt.value === current))
      btn.innerHTML = `<i class="remix-icon ${opt.value}" aria-hidden="true"></i>`
      btn.addEventListener('click', () => {
        this.selectedRemixIcon = opt.value
        this.el.querySelectorAll<HTMLButtonElement>('.remix-icon-opt').forEach(b => {
          const active = b === btn
          b.classList.toggle('active', active)
          b.setAttribute('aria-pressed', String(active))
        })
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
        const active = b.dataset.icon === iconClass
        b.classList.toggle('active', active)
        b.setAttribute('aria-pressed', String(active))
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

    const setOption = (option: HTMLElement, visible: boolean, selected: boolean): void => {
      option.style.display = visible ? 'flex' : 'none'
      option.classList.toggle('selected', selected)
      option.setAttribute('aria-pressed', String(selected))
    }
    const appendImage = (container: HTMLElement, src: string): void => {
      const img = document.createElement('img')
      img.src = src
      img.style.width = '28px'
      img.style.height = '28px'
      img.style.objectFit = 'contain'
      container.innerHTML = ''
      container.appendChild(img)
    }

    if (this.iconMode === 'upload' && this.uploadedIconValue) {
      setOption(remixOption, false, false)
      setOption(faviconOption, false, false)
      setOption(uploadOption, true, true)
      appendImage(uploadPreview, this.uploadedIconValue)
      return
    }
    setOption(uploadOption, false, false)

    // Show/hide options based on availability
    const hasRemix = !!this.matchedRemixIcon
    const hasFavicon = !!this.loadedFaviconUrl

    if (!hasRemix && !hasFavicon) {
      setOption(remixOption, false, false)
      setOption(faviconOption, false, false)
      return
    }

    if (hasRemix && !hasFavicon) {
      setOption(remixOption, true, true)
      setOption(faviconOption, false, false)
      remixPreview.innerHTML = `<i class="remix-icon ${this.matchedRemixIcon}" aria-hidden="true"></i>`
      return
    }

    if (!hasRemix && hasFavicon) {
      setOption(remixOption, false, false)
      setOption(faviconOption, true, true)
      appendImage(faviconPreview, this.loadedFaviconUrl!)
      return
    }

    // Both available - show dual preview
    setOption(remixOption, true, this.iconMode === 'remix')
    setOption(faviconOption, true, this.iconMode === 'auto')
    remixPreview.innerHTML = `<i class="remix-icon ${this.matchedRemixIcon}" aria-hidden="true"></i>`
    appendImage(faviconPreview, this.loadedFaviconUrl!)
  }

  open(mode: Mode, prefill?: Partial<NavItem>): Promise<ModalResult | null> {
    preloadFullIcons()
    this.cancelFaviconProbe()
    this.setInputInvalid('cardNameInput', false)
    this.setInputInvalid('cardUrlInput', false)
    this.setInputInvalid('cardFaviconDomainInput', false)
    this.previouslyFocused = document.activeElement as HTMLElement | null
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
    if (isAuto && urlInput.value) this.scheduleFaviconProbe(this.el)

    this.resolve?.(null)
    this.el.classList.add('visible')
    const dialog = this.el.querySelector<HTMLElement>('[role="dialog"]')!
    if (this.onKeyDown) document.removeEventListener('keydown', this.onKeyDown, true)
    this.onKeyDown = (e: KeyboardEvent) => handleDialogKeydown(e, dialog, () => this.close(null))
    document.addEventListener('keydown', this.onKeyDown, true)
    focusDialog(dialog, nameInput)

    return new Promise(resolve => { this.resolve = resolve })
  }

  private save(): void {
    const name = this.el.querySelector<HTMLInputElement>('#cardNameInput')!.value.trim()
    const rawUrl = this.el.querySelector<HTMLInputElement>('#cardUrlInput')!.value.trim()
    const faviconDomain = this.el.querySelector<HTMLInputElement>('#cardFaviconDomainInput')!.value.trim()
    const desc = this.el.querySelector<HTMLInputElement>('#cardDescInput')!.value.trim()

    if (!name) {
      this.showInputError('cardNameInput', t('validationNameRequired'))
      return
    }
    this.setInputInvalid('cardNameInput', false)
    if (!rawUrl) {
      this.showInputError('cardUrlInput', t('validationUrlRequired'))
      return
    }
    // Auto-prefix https:// if user omitted protocol (e.g. "github.com")
    const candidate = !/^https?:\/\//i.test(rawUrl) && !rawUrl.startsWith('/') && !rawUrl.startsWith('#')
      ? `https://${rawUrl}`
      : rawUrl
    const url = normalizeNavItemUrl(candidate)
    if (!url) {
      this.showInputError('cardUrlInput', t('validationUrlInvalid'))
      return
    }
    this.setInputInvalid('cardUrlInput', false)

    const safeFaviconDomain = faviconDomain ? normalizeFaviconDomain(faviconDomain) : undefined
    if (faviconDomain && !safeFaviconDomain) {
      this.showInputError('cardFaviconDomainInput', t('validationDomainInvalid'))
      return
    }
    this.setInputInvalid('cardFaviconDomainInput', false)

    if (this.iconMode === 'upload' && this.uploadedIconValue) {
      this.close({
        name, url, desc,
        icon: { type: 'upload', value: this.uploadedIconValue, color: randomColor() },
        faviconSource: this.selectedFaviconSource,
        faviconDomain: safeFaviconDomain,
      })
      return
    }

    if (this.iconMode === 'auto') {
      const letter = name.charAt(0).toUpperCase() || '?'
      this.close({
        name, url, desc,
        icon: { type: 'auto', value: letter, color: randomColor() },
        faviconSource: this.selectedFaviconSource,
        faviconDomain: safeFaviconDomain,
      })
      return
    }
    const iconClass = this.getSelectedRemixIcon()
    this.close({
      name, url, desc,
      icon: { type: 'remix', value: iconClass, color: randomColor() },
      faviconSource: this.selectedFaviconSource,
      faviconDomain: safeFaviconDomain,
    })
  }

  private shake(inputId: string): void {
    const el = this.el.querySelector<HTMLElement>(`#${inputId}`)
    if (!el) return
    el.classList.add('shake')
    setTimeout(() => el.classList.remove('shake'), 400)
  }

  private close(result: ModalResult | null): void {
    this.cancelFaviconProbe()
    if (this.onKeyDown) {
      document.removeEventListener('keydown', this.onKeyDown, true)
      this.onKeyDown = null
    }
    this.el.classList.remove('visible')
    restoreFocus(this.previouslyFocused)
    this.previouslyFocused = null
    this.resolve?.(result)
    this.resolve = null
  }
}
