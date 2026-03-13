import type { NavItem, AppSettings, FaviconSource } from '../types'
import { randomColor, REMIX_ICON_OPTIONS, DEFAULT_REMIX_ICON, matchIconFromName, filterIconsBySearch, getRemixClassForStyle, getFaviconUrl, getFaviconUrlForDisplay } from '../utils/icon'
import { t } from '../i18n'

type Mode = 'add' | 'edit'
type IconStyle = 'line' | 'fill'
type IconMode = 'remix' | 'auto'

export interface ModalResult {
  name: string
  url: string
  desc: string
  icon: NavItem['icon']
  /** 当 icon.type === 'auto' 时由用户选择的图标源 */
  faviconSource?: FaviconSource
}

export class AddCardModal {
  private el: HTMLElement
  private resolve: ((r: ModalResult | null) => void) | null = null
  private selectedRemixIcon = DEFAULT_REMIX_ICON
  /** 当前图标模式：从 Remix 选 logo，或按链接自动获取 */
  private iconMode: IconMode = 'remix'
  /** 当 iconMode === 'auto' 时用户选择的图标源 */
  private selectedFaviconSource: FaviconSource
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
            <div class="icon-preview" id="iconPreviewEl"><i class="remix-icon ${DEFAULT_REMIX_ICON}" aria-hidden="true"></i></div>
            <input class="form-input icon-search-input" id="iconSearchInput" placeholder="${t('iconSearchPlaceholder')}" autocomplete="off">
            <div class="remix-icon-grid" id="remixIconGrid"></div>
          </div>
          <div class="favicon-source-row" id="faviconSourceSection" style="display:none">
            <span class="form-label-inline">${t('faviconSource')}</span>
            <div class="card-size-opts favicon-source-opts">
              <button type="button" class="card-size-btn" data-favicon-source="iconhorse">${t('faviconSourceIconHorse')}</button>
              <button type="button" class="card-size-btn" data-favicon-source="google_s2">${t('faviconSourceGoogleS2')}</button>
              <button type="button" class="card-size-btn" data-favicon-source="google_www">${t('faviconSourceGoogleWww')}</button>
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

    // Remix icon grid：只显示当前样式（line 或 fill）的 150 个 Logo
    const grid = overlay.querySelector('#remixIconGrid')!
    const optionsForStyle = this.getIconOptionsForCurrentStyle()
    const countEl = overlay.querySelector('#iconCountLabel') as HTMLElement | null
    if (countEl) countEl.textContent = `(${optionsForStyle.length})`
    this.renderIconGrid(grid, optionsForStyle)

    overlay.querySelector('#iconSearchInput')!.addEventListener('input', () => {
      const q = (overlay.querySelector('#iconSearchInput') as HTMLInputElement).value
      const style: IconStyle = this.getSettings().iconStyle ?? 'line'
      const suffix = style === 'fill' ? '-fill' : '-line'
      const filtered = filterIconsBySearch(q).filter(opt => opt.value.endsWith(suffix))
      const countEl2 = overlay.querySelector('#iconCountLabel') as HTMLElement | null
      if (countEl2) countEl2.textContent = `(${filtered.length})`
      this.renderIconGrid(grid, filtered)
    })

    overlay.querySelector('#cardNameInput')!.addEventListener('input', () => {
      const name = (overlay.querySelector('#cardNameInput') as HTMLInputElement).value
      const matched = matchIconFromName(name)
      if (matched && this.iconMode === 'remix') {
        const style: IconStyle = this.getSettings().iconStyle ?? 'line'
        this.updatePreview(getRemixClassForStyle(matched, style))
      } else if (this.iconMode === 'remix') this.updatePreview()
      else this.updatePreview()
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
          this.syncFaviconSourceButtons(overlay)
          this.updatePreview()
          this.updateFaviconPreview(overlay)
        }
      })
    })

    overlay.querySelectorAll<HTMLButtonElement>('.favicon-source-opts .card-size-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        this.selectedFaviconSource = btn.dataset.faviconSource as FaviconSource
        overlay.querySelectorAll('.favicon-source-opts .card-size-btn').forEach(b => b.classList.remove('active'))
        btn.classList.add('active')
        const url = (overlay.querySelector<HTMLInputElement>('#cardUrlInput')?.value || '').trim()
        if (url) {
          const faviconUrl = getFaviconUrl(url, this.selectedFaviconSource)
          console.log('[Lancer] 图标源:', this.selectedFaviconSource, '链接:', url, '→ favicon:', faviconUrl ?? '(无)')
        } else {
          console.log('[Lancer] 图标源:', this.selectedFaviconSource, '链接: (未填写)')
        }
        this.updatePreview()
        this.updateFaviconPreview(overlay)
      })
    })

    overlay.querySelector('#cardUrlInput')!.addEventListener('input', () => {
      if (this.iconMode === 'auto') this.updateFaviconPreview(this.el)
    })

    return overlay
  }

  /** 在「按链接自动获取」时，仅根据用户填写的 URL 和选中的图标源刷新底部预览；未填 URL 时显示占位 */
  private updateFaviconPreview(container: ParentNode): void {
    const box = container.querySelector<HTMLElement>('#faviconPreviewBox')
    if (!box) return
    const urlInput = container.querySelector<HTMLInputElement>('#cardUrlInput')
    const nameInput = container.querySelector<HTMLInputElement>('#cardNameInput')
    const url = (urlInput?.value || '').trim()
    if (!url) {
      box.innerHTML = `<span class="icon-preview-fallback">—</span>`
      return
    }
    const faviconUrl = getFaviconUrlForDisplay(url, this.selectedFaviconSource)
    if (!faviconUrl) {
      const letter = (nameInput?.value || '?').trim().charAt(0).toUpperCase() || '?'
      box.innerHTML = `<span class="icon-preview-fallback">${letter}</span>`
      return
    }
    const img = document.createElement('img')
    img.src = faviconUrl
    img.alt = ''
    img.onerror = () => {
      const letter = (nameInput?.value || '?').trim().charAt(0).toUpperCase() || '?'
      box.innerHTML = `<span class="icon-preview-fallback">${letter}</span>`
    }
    box.innerHTML = ''
    box.appendChild(img)
  }

  private syncFaviconSourceButtons(container: ParentNode): void {
    container.querySelectorAll<HTMLButtonElement>('.favicon-source-opts .card-size-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.faviconSource === this.selectedFaviconSource)
    })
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

  /** 按当前设置的图标样式（线框/填充）只取 line 或 fill 的 150 个选项 */
  private getIconOptionsForCurrentStyle(): readonly { value: string; keywords: string[] }[] {
    const style: IconStyle = this.getSettings().iconStyle ?? 'line'
    const suffix = style === 'fill' ? '-fill' : '-line'
    return REMIX_ICON_OPTIONS.filter(opt => opt.value.endsWith(suffix))
  }

  private updatePreview(iconClass?: string): void {
    const preview = this.el.querySelector<HTMLElement>('#iconPreviewEl')!
    if (this.iconMode === 'auto') {
      const letter = (this.el.querySelector<HTMLInputElement>('#cardNameInput')?.value || '?').trim().charAt(0).toUpperCase() || '?'
      preview.innerHTML = `<span class="icon-preview-auto" style="font-size:14px;font-weight:600;color:inherit">${letter}</span>`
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
    preview.innerHTML = `<i class="remix-icon ${cls}" aria-hidden="true"></i>`
  }

  open(mode: Mode, prefill?: Partial<NavItem>): Promise<ModalResult | null> {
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
      const optionsForStyle = this.getIconOptionsForCurrentStyle()
      const countEl = this.el.querySelector('#iconCountLabel') as HTMLElement | null
      if (countEl) countEl.textContent = `(${optionsForStyle.length})`
      this.renderIconGrid(grid, optionsForStyle)
    } else {
      remixSection.style.display = 'none'
      faviconSection.style.display = 'block'
      this.syncFaviconSourceButtons(this.el)
      this.updateFaviconPreview(this.el)
    }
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

    if (this.iconMode === 'auto') {
      const letter = name.charAt(0).toUpperCase() || '?'
      this.close({
        name, url, desc,
        icon: { type: 'auto', value: letter, color: randomColor() },
        faviconSource: this.selectedFaviconSource,
      })
      return
    }
    const iconClass = this.getSelectedRemixIcon()
    this.close({
      name, url, desc,
      icon: { type: 'remix', value: iconClass, color: randomColor() },
      faviconSource: undefined,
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
