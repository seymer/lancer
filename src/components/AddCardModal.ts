import type { NavItem, AppSettings, FaviconSource } from '../types'
import { randomColor, REMIX_ICON_OPTIONS, DEFAULT_REMIX_ICON, matchIconFromName, filterIconsBySearch, preloadFullIcons, getRemixClassForStyle, isDefaultChromeIcon, getFaviconUrl } from '../utils/icon'
import { t } from '../i18n'
import { escHtml } from '../utils/escHtml'

type Mode = 'add' | 'edit'
type IconStyle = 'line' | 'fill'
type IconMode = 'remix' | 'auto'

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
  /** Whether user has manually edited the favicon domain input */
  private faviconDomainManuallySet = false
  private getSettings: () => AppSettings

  constructor(getSettings: () => AppSettings) {
    this.getSettings = getSettings
    this.selectedFaviconSource = getSettings().faviconSource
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
          <label class="form-label" for="cardDescInput">${t('descLabel')}</label>
          <input class="form-input" id="cardDescInput" placeholder="${t('descPlaceholder')}" autocomplete="off">
        </div>
        <div class="form-row form-row-icon">
          <div class="icon-label-row">
            <label class="form-label">${t('iconLabel')} <span class="icon-count" id="iconCountLabel"></span></label>
            <div class="icon-mode-row">
              <button type="button" class="card-size-btn icon-mode-btn active" data-icon-mode="remix" id="iconModeRemix">${t('iconModeRemix')}</button>
              <button type="button" class="card-size-btn icon-mode-btn" data-icon-mode="auto" id="iconModeAuto">${t('iconModeAuto')}</button>
            </div>
          </div>
          <div class="icon-preview-row" id="remixIconSection">
            <div class="icon-preview" id="iconPreviewEl"><span class="icon-preview-fallback">?</span></div>
            <input class="form-input icon-search-input" id="iconSearchInput" placeholder="${t('iconSearchPlaceholder')}" autocomplete="off">
            <div class="remix-icon-grid" id="remixIconGrid"></div>
          </div>
          <div class="favicon-source-row" id="faviconSourceSection" style="display:none">
            <span class="form-label-inline">${t('faviconSource')}</span>
            <select class="form-input" id="faviconSourceSelect" style="padding:6px 10px;font-size:12px">
              <option value="iconhorse">${t('faviconSourceIconHorse')}</option>
              <option value="google_s2">${t('faviconSourceGoogleS2')}</option>
              <option value="google_www">${t('faviconSourceGoogleWww')}</option>
              <option value="favicon_is">${t('faviconSourceFaviconIs')}</option>
              <option value="favicon_im">${t('faviconSourceFaviconIm')}</option>
            </select>
            <div class="favicon-domain-row" style="margin-top:8px">
              <span class="form-label-inline">${t('faviconDomainLabel')}</span>
              <input class="form-input" id="faviconDomainInput" placeholder="${t('faviconDomainPlaceholder')}" autocomplete="off" style="padding:6px 10px;font-size:12px">
            </div>
            <div class="favicon-preview-row" id="faviconPreviewRow">
              <span class="form-label-inline">${t('preview')}</span>
              <div class="favicon-preview-box" id="faviconPreviewBox"><span class="icon-preview-fallback">—</span></div>
            </div>
          </div>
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

    overlay.querySelector('#cardNameInput')!.addEventListener('input', () => {
      const name = (overlay.querySelector('#cardNameInput') as HTMLInputElement).value
      const matched = matchIconFromName(name)
      if (this.iconMode === 'remix') {
        const style: IconStyle = this.getSettings().iconStyle ?? 'line'
        if (matched) {
          this.updatePreview(getRemixClassForStyle(matched, style))
        } else {
          // No match: show initial letter, ignore last selected icon
          this.selectedRemixIcon = DEFAULT_REMIX_ICON
          this.updatePreview(getRemixClassForStyle(DEFAULT_REMIX_ICON, style))
        }
      } else this.updatePreview()
    })

    overlay.querySelectorAll<HTMLButtonElement>('.icon-mode-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.iconMode as IconMode
        this.iconMode = mode
        overlay.querySelectorAll('.icon-mode-btn').forEach(b => b.classList.remove('active'))
        btn.classList.add('active')
        const remixSection = overlay.querySelector('#remixIconSection') as HTMLElement
        const faviconSection = overlay.querySelector('#faviconSourceSection') as HTMLElement
        if (mode === 'remix') {
          remixSection.style.display = ''
          faviconSection.style.display = 'none'
          this.updatePreview(this.selectedRemixIcon)
        } else {
          remixSection.style.display = 'none'
          faviconSection.style.display = 'block'
          this.syncFaviconSourceSelect(overlay)
          if (!this.faviconDomainManuallySet) this.syncDomainFromUrl(overlay)
          this.updatePreview()
          this.updateFaviconPreview(overlay)
        }
      })
    })

    overlay.querySelector('#faviconSourceSelect')!.addEventListener('change', (e) => {
      this.selectedFaviconSource = (e.target as HTMLSelectElement).value as FaviconSource
      this.updatePreview()
      this.updateFaviconPreview(overlay)
    })

    overlay.querySelector('#faviconDomainInput')!.addEventListener('input', () => {
      const val = (overlay.querySelector('#faviconDomainInput') as HTMLInputElement).value.trim()
      this.faviconDomainManuallySet = val.length > 0
      this.updateFaviconPreview(overlay)
    })

    overlay.querySelector('#cardUrlInput')!.addEventListener('input', () => {
      if (this.iconMode === 'auto') {
        if (!this.faviconDomainManuallySet) {
          this.syncDomainFromUrl(overlay)
        }
        this.updateFaviconPreview(this.el)
      }
    })

    return overlay
  }

  private syncDomainFromUrl(container: ParentNode): void {
    const urlInput = container.querySelector<HTMLInputElement>('#cardUrlInput')
    const domainInput = container.querySelector<HTMLInputElement>('#faviconDomainInput')
    if (!urlInput || !domainInput) return
    try {
      domainInput.value = new URL(urlInput.value.trim()).hostname
    } catch {
      domainInput.value = ''
    }
  }

  private getFaviconDomainValue(container: ParentNode): string | undefined {
    const domainInput = container.querySelector<HTMLInputElement>('#faviconDomainInput')
    const val = domainInput?.value.trim()
    return val || undefined
  }

  private updateFaviconPreview(container: ParentNode): void {
    const box = container.querySelector<HTMLElement>('#faviconPreviewBox')
    if (!box) return
    const nameInput = container.querySelector<HTMLInputElement>('#cardNameInput')
    const urlInput = container.querySelector<HTMLInputElement>('#cardUrlInput')
    const letter = (nameInput?.value || '?').trim().charAt(0).toUpperCase() || '?'
    const url = urlInput?.value.trim() ?? ''
    const domainOverride = this.getFaviconDomainValue(container)
    const faviconUrl = (domainOverride || url) ? getFaviconUrl(url || 'https://placeholder', this.selectedFaviconSource, domainOverride) : null
    if (faviconUrl) {
      const img = document.createElement('img')
      img.src = faviconUrl
      img.style.width = '28px'
      img.style.height = '28px'
      img.style.objectFit = 'contain'
      img.onerror = () => {
        box.innerHTML = `<span class="icon-preview-fallback">${escHtml(letter)}</span>`
      }
      box.innerHTML = ''
      box.appendChild(img)
      return
    }
    box.innerHTML = `<span class="icon-preview-fallback">${escHtml(letter)}</span>`
  }

  private syncFaviconSourceSelect(container: ParentNode): void {
    const sel = container.querySelector<HTMLSelectElement>('#faviconSourceSelect')
    if (sel) sel.value = this.selectedFaviconSource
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
        this.updatePreview(opt.value)
      })
      grid.appendChild(btn)
    })
  }

  private getSelectedRemixIcon(): string {
    return this.selectedRemixIcon
  }

  private updatePreview(iconClass?: string): void {
    const preview = this.el.querySelector<HTMLElement>('#iconPreviewEl')!
    const nameInput = this.el.querySelector<HTMLInputElement>('#cardNameInput')
    const letter = (nameInput?.value || '?').trim().charAt(0).toUpperCase() || '?'
    if (this.iconMode === 'auto') {
      preview.innerHTML = `<span class="icon-preview-auto" style="font-size:14px;font-weight:600;color:inherit">${escHtml(letter)}</span>`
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

  open(mode: Mode, prefill?: Partial<NavItem>): Promise<ModalResult | null> {
    preloadFullIcons()
    const title = this.el.querySelector<HTMLElement>('#modalTitle')!
    title.textContent = mode === 'add' ? t('addNav') : t('editNav')

    const nameInput = this.el.querySelector<HTMLInputElement>('#cardNameInput')!
    const urlInput = this.el.querySelector<HTMLInputElement>('#cardUrlInput')!
    const descInput = this.el.querySelector<HTMLInputElement>('#cardDescInput')!

    nameInput.value = prefill?.name ?? ''
    urlInput.value = prefill?.url ?? ''
    descInput.value = prefill?.desc ?? ''
    ;(this.el.querySelector('#iconSearchInput') as HTMLInputElement).value = ''

    const isAuto = prefill?.icon?.type === 'auto'
    this.iconMode = isAuto ? 'auto' : 'remix'
    this.selectedFaviconSource = (prefill?.faviconSource ?? this.getSettings().faviconSource)
    this.faviconDomainManuallySet = !!prefill?.faviconDomain
    const domainInput = this.el.querySelector<HTMLInputElement>('#faviconDomainInput')!
    domainInput.value = prefill?.faviconDomain ?? ''
    const style: IconStyle = this.getSettings().iconStyle ?? 'line'
    const iconClass = prefill?.icon?.type === 'remix' ? prefill.icon.value : DEFAULT_REMIX_ICON
    this.selectedRemixIcon = getRemixClassForStyle(iconClass, style)

    const remixSection = this.el.querySelector('#remixIconSection') as HTMLElement
    const faviconSection = this.el.querySelector('#faviconSourceSection') as HTMLElement
    this.el.querySelectorAll('.icon-mode-btn').forEach(b => {
      b.classList.toggle('active', (b as HTMLButtonElement).dataset.iconMode === this.iconMode)
    })
    if (this.iconMode === 'remix') {
      remixSection.style.display = ''
      faviconSection.style.display = 'none'
      const grid = this.el.querySelector('#remixIconGrid')!
      const countEl = this.el.querySelector('#iconCountLabel') as HTMLElement | null
      this.renderIconGridWithOptions(grid, countEl)
    } else {
      remixSection.style.display = 'none'
      faviconSection.style.display = 'block'
      this.syncFaviconSourceSelect(this.el)
      if (!this.faviconDomainManuallySet) this.syncDomainFromUrl(this.el)
      this.updateFaviconPreview(this.el)
    }
    this.updatePreview()

    this.resolve?.(null)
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

    if (this.iconMode === 'auto') {
      const letter = name.charAt(0).toUpperCase() || '?'
      const domainVal = this.getFaviconDomainValue(this.el)
      this.close({
        name, url, desc,
        icon: { type: 'auto', value: letter, color: randomColor() },
        faviconSource: this.selectedFaviconSource,
        faviconDomain: domainVal,
      })
      return
    }
    const iconClass = this.getSelectedRemixIcon()
    const domainForRemix = this.getFaviconDomainValue(this.el)
    this.close({
      name, url, desc,
      icon: { type: 'remix', value: iconClass, color: randomColor() },
      faviconSource: undefined,
      faviconDomain: domainForRemix,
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
