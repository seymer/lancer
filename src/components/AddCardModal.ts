import type { NavItem, AppSettings } from '../types'
import { randomColor, REMIX_ICON_OPTIONS, DEFAULT_REMIX_ICON, matchIconFromName, filterIconsBySearch, getRemixClassForStyle } from '../utils/icon'
import { t } from '../i18n'

type Mode = 'add' | 'edit'

export interface ModalResult {
  name: string
  url: string
  desc: string
  icon: NavItem['icon']
}

export class AddCardModal {
  private el: HTMLElement
  private resolve: ((r: ModalResult | null) => void) | null = null
  /** 当前选中的 Remix 图标（搜索过滤后可能不在网格中，需单独保存） */
  private selectedRemixIcon = DEFAULT_REMIX_ICON
  private getSettings: () => AppSettings

  constructor(getSettings: () => AppSettings) {
    this.getSettings = getSettings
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
        <div class="form-row">
          <label class="form-label">${t('iconLabel')}</label>
          <div class="icon-preview-row">
            <div class="icon-preview" id="iconPreviewEl"><i class="remix-icon ${DEFAULT_REMIX_ICON}" aria-hidden="true"></i></div>
            <input class="form-input icon-search-input" id="iconSearchInput" placeholder="${t('iconSearchPlaceholder')}" autocomplete="off">
            <div class="remix-icon-grid" id="remixIconGrid"></div>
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

    // Remix icon grid (rendered by renderIconGrid)
    const grid = overlay.querySelector('#remixIconGrid')!
    this.renderIconGrid(grid, REMIX_ICON_OPTIONS)

    overlay.querySelector('#iconSearchInput')!.addEventListener('input', () => {
      const q = (overlay.querySelector('#iconSearchInput') as HTMLInputElement).value
      this.renderIconGrid(grid, filterIconsBySearch(q))
    })

    overlay.querySelector('#cardNameInput')!.addEventListener('input', () => {
      const name = (overlay.querySelector('#cardNameInput') as HTMLInputElement).value
      const matched = matchIconFromName(name)
      if (matched) this.updatePreview(matched)
      else this.updatePreview()
    })

    return overlay
  }

  private renderIconGrid(
    grid: Element,
    options: readonly { value: string; keywords: string[] }[]
  ): void {
    const current = this.selectedRemixIcon
    grid.innerHTML = ''
    options.forEach(opt => {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'remix-icon-opt' + (opt.value === current ? ' active' : '')
      btn.dataset.icon = opt.value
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
    if (iconClass !== undefined) {
      this.selectedRemixIcon = iconClass
      this.el.querySelectorAll<HTMLButtonElement>('.remix-icon-opt').forEach(b => {
        b.classList.toggle('active', b.dataset.icon === iconClass)
      })
    }
    const style = this.getSettings().iconStyle ?? 'line'
    const cls = getRemixClassForStyle(this.selectedRemixIcon, style)
    const preview = this.el.querySelector<HTMLElement>('#iconPreviewEl')!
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
    const iconClass = prefill?.icon?.type === 'remix' ? prefill.icon.value : DEFAULT_REMIX_ICON
    this.selectedRemixIcon = iconClass
    this.updatePreview(iconClass)
    // 重新渲染完整图标网格（打开时清空搜索）
    const grid = this.el.querySelector('#remixIconGrid')!
    this.renderIconGrid(grid, REMIX_ICON_OPTIONS)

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

    const iconClass = this.getSelectedRemixIcon()

    this.close({
      name, url, desc,
      icon: { type: 'remix', value: iconClass, color: randomColor() }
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
