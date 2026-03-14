import type { AppSettings, CardSize, RemixIconStyle, LanguageSetting, OpenLinkIn, ClockFormat } from '../types'
import { t } from '../i18n'
import { getQuickLinksMode, saveQuickLinksMode } from '../store/storage'

export interface SettingsPanelCallbacks {
  onExport: () => void
  onImport: () => void
  /** 加载示例数据（会覆盖当前数据） */
  onLoadSample?: () => void
  onSettingsChange: (settings: AppSettings) => void
  /** 快捷入口显示方式变更后刷新顶部快捷入口栏 */
  onRefreshQuickLinks?: () => void
}

export class SettingsPanel {
  private el: HTMLElement
  private settings: AppSettings
  private cbs: SettingsPanelCallbacks

  private overlay: HTMLElement

  constructor(settings: AppSettings, cbs: SettingsPanelCallbacks) {
    this.settings = { ...settings }
    this.cbs = cbs
    const { overlay, panel } = this.build()
    this.overlay = overlay
    this.el = panel
    document.body.appendChild(overlay)
  }

  private build(): { overlay: HTMLElement; panel: HTMLElement } {
    const overlay = document.createElement('div')
    overlay.className = 'settings-overlay'
    overlay.id = 'settingsOverlay'
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) this.toggle()
    })

    const panel = document.createElement('div')
    panel.className = 'settings-panel'
    panel.id = 'settingsPanel'
    const lang = this.settings.language ?? 'auto'
    panel.innerHTML = `
      <div class="settings-title">
        ${t('settings')}
        <span class="settings-close" id="settingsCloseBtn"><i class="ri-close-line" aria-hidden="true"></i></span>
      </div>

      <div class="settings-section">
        <div class="settings-section-title">// ${t('appearance')}</div>
        <div class="settings-row">
          <span class="settings-row-label">${t('darkMode')}</span>
          <div class="toggle ${this.settings.theme === 'dark' ? 'on' : ''}" id="themeToggle"></div>
        </div>
        <div class="settings-row">
          <span class="settings-row-label">${t('gridBg')}</span>
          <div class="toggle ${this.settings.gridBg ? 'on' : ''}" id="gridBgToggle"></div>
        </div>
        <div class="settings-row">
          <span class="settings-row-label">${t('cardSize')}</span>
          <div class="card-size-opts">
            <button type="button" class="card-size-btn ${this.settings.cardSize === 's' ? 'active' : ''}" data-size="s">${t('sizeS')}</button>
            <button type="button" class="card-size-btn ${this.settings.cardSize === 'm' ? 'active' : ''}" data-size="m">${t('sizeM')}</button>
            <button type="button" class="card-size-btn ${this.settings.cardSize === 'l' ? 'active' : ''}" data-size="l">${t('sizeL')}</button>
          </div>
        </div>
        <div class="settings-row">
          <span class="settings-row-label">${t('iconStyle')}</span>
          <div class="card-size-opts">
            <button type="button" class="card-size-btn ${this.settings.iconStyle === 'line' ? 'active' : ''}" data-icon-style="line">${t('iconStyleLine')}</button>
            <button type="button" class="card-size-btn ${this.settings.iconStyle === 'fill' ? 'active' : ''}" data-icon-style="fill">${t('iconStyleFill')}</button>
          </div>
        </div>
        <div class="settings-row">
          <span class="settings-row-label">${t('language')}</span>
          <select class="form-input" id="languageSelect" style="padding:6px 10px;font-size:12px">
            <option value="auto" ${lang === 'auto' ? 'selected' : ''}>${t('languageAuto')}</option>
            <option value="zh-CN" ${lang === 'zh-CN' ? 'selected' : ''}>简体中文</option>
            <option value="zh-TW" ${lang === 'zh-TW' ? 'selected' : ''}>繁體中文</option>
            <option value="en" ${lang === 'en' ? 'selected' : ''}>English</option>
          </select>
        </div>
        <div class="settings-row">
          <span class="settings-row-label">${t('searchEngine')}</span>
          <select class="form-input" id="searchEngineSelect" style="padding:6px 10px;font-size:12px">
            <option value="https://www.google.com/search?q=" ${this.settings.searchEngine.includes('google.com') ? 'selected' : ''}>Google</option>
            <option value="https://duckduckgo.com/?q=" ${this.settings.searchEngine.includes('duckduckgo.com') ? 'selected' : ''}>DuckDuckGo</option>
            <option value="https://kagi.com/search?q=" ${this.settings.searchEngine.includes('kagi.com') ? 'selected' : ''}>Kagi</option>
            <option value="https://yandex.com/search/?text=" ${this.settings.searchEngine.includes('yandex') ? 'selected' : ''}>Yandex</option>
            <option value="https://www.baidu.com/s?wd=" ${this.settings.searchEngine.includes('baidu.com') ? 'selected' : ''}>百度</option>
          </select>
        </div>
        <div class="settings-row">
          <span class="settings-row-label">${t('showQuickLinksBar')}</span>
          <div class="toggle ${getQuickLinksMode() !== 'hidden' ? 'on' : ''}" id="quickLinksBarToggle"></div>
        </div>
        <div class="settings-row">
          <span class="settings-row-label">${t('openLinkIn')}</span>
          <div class="card-size-opts">
            <button type="button" class="card-size-btn ${this.settings.openLinkIn === 'newTab' ? 'active' : ''}" data-open-link="newTab">${t('openLinkNewTab')}</button>
            <button type="button" class="card-size-btn ${this.settings.openLinkIn === 'currentTab' ? 'active' : ''}" data-open-link="currentTab">${t('openLinkCurrentTab')}</button>
          </div>
        </div>
        <div class="settings-row">
          <span class="settings-row-label">${t('showClock')}</span>
          <div class="toggle ${this.settings.clockVisible ? 'on' : ''}" id="clockVisibleToggle"></div>
        </div>
        <div class="settings-row">
          <span class="settings-row-label">${t('clockFormat')}</span>
          <div class="card-size-opts">
            <button type="button" class="card-size-btn ${this.settings.clockFormat === 'auto' ? 'active' : ''}" data-clock-format="auto">${t('clockFormatAuto')}</button>
            <button type="button" class="card-size-btn ${this.settings.clockFormat === '12h' ? 'active' : ''}" data-clock-format="12h">${t('clockFormat12h')}</button>
            <button type="button" class="card-size-btn ${this.settings.clockFormat === '24h' ? 'active' : ''}" data-clock-format="24h">${t('clockFormat24h')}</button>
          </div>
        </div>
      </div>

      <div class="settings-section">
        <div class="settings-section-title">// ${t('dataMgmt')}</div>
        <div class="action-row">
          <button class="action-btn" id="exportBtn"><i class="ri-upload-2-line" aria-hidden="true"></i> ${t('exportJson')}</button>
          <button class="action-btn" id="importBtn"><i class="ri-download-2-line" aria-hidden="true"></i> ${t('importJson')}</button>
          <button class="action-btn" id="loadSampleBtn"><i class="ri-file-list-3-line" aria-hidden="true"></i> ${t('loadSample')}</button>
        </div>
      </div>

      <div class="settings-section">
        <div class="settings-section-title">// ${t('about')}</div>
        <div class="settings-row">
          <span class="settings-row-label">${t('version')}</span>
          <span class="settings-row-value">v1.0.0</span>
        </div>
        <div class="settings-row">
          <span class="settings-row-label">${t('storage')}</span>
          <span class="settings-row-value">${t('storageLocal')}</span>
        </div>
      </div>
    `

    overlay.appendChild(panel)
    panel.querySelector('#settingsCloseBtn')!.addEventListener('click', () => this.toggle())
    panel.querySelector('#exportBtn')!.addEventListener('click', () => this.cbs.onExport())
    panel.querySelector('#importBtn')!.addEventListener('click', () => this.cbs.onImport())
    const loadSampleBtn = panel.querySelector('#loadSampleBtn')
    if (loadSampleBtn && this.cbs.onLoadSample) {
      loadSampleBtn.addEventListener('click', () => this.cbs.onLoadSample!())
    }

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

    panel.querySelectorAll<HTMLButtonElement>('.card-size-btn[data-size]').forEach(btn => {
      btn.addEventListener('click', () => {
        panel.querySelectorAll('.card-size-btn[data-size]').forEach(b => b.classList.remove('active'))
        btn.classList.add('active')
        this.settings.cardSize = btn.dataset.size as CardSize
        this.cbs.onSettingsChange(this.settings)
      })
    })

    panel.querySelectorAll<HTMLButtonElement>('.card-size-btn[data-icon-style]').forEach(btn => {
      btn.addEventListener('click', () => {
        panel.querySelectorAll('.card-size-btn[data-icon-style]').forEach(b => b.classList.remove('active'))
        btn.classList.add('active')
        this.settings.iconStyle = btn.dataset.iconStyle as RemixIconStyle
        this.cbs.onSettingsChange(this.settings)
      })
    })
    panel.querySelectorAll<HTMLButtonElement>('.card-size-btn[data-open-link]').forEach(btn => {
      btn.addEventListener('click', () => {
        panel.querySelectorAll('.card-size-btn[data-open-link]').forEach(b => b.classList.remove('active'))
        btn.classList.add('active')
        this.settings.openLinkIn = (btn.dataset.openLink as OpenLinkIn)
        this.cbs.onSettingsChange(this.settings)
      })
    })
    panel.querySelector('#clockVisibleToggle')!.addEventListener('click', (e) => {
      const el = e.currentTarget as HTMLElement
      el.classList.toggle('on')
      this.settings.clockVisible = el.classList.contains('on')
      this.cbs.onSettingsChange(this.settings)
    })
    panel.querySelectorAll<HTMLButtonElement>('.card-size-btn[data-clock-format]').forEach(btn => {
      btn.addEventListener('click', () => {
        panel.querySelectorAll('.card-size-btn[data-clock-format]').forEach(b => b.classList.remove('active'))
        btn.classList.add('active')
        this.settings.clockFormat = (btn.dataset.clockFormat as ClockFormat)
        this.cbs.onSettingsChange(this.settings)
      })
    })

    panel.querySelector('#languageSelect')!.addEventListener('change', (e) => {
      this.settings.language = (e.target as HTMLSelectElement).value as LanguageSetting
      this.cbs.onSettingsChange(this.settings)
    })

    panel.querySelector('#quickLinksBarToggle')!.addEventListener('click', (e) => {
      const el = e.currentTarget as HTMLElement
      el.classList.toggle('on')
      const visible = el.classList.contains('on')
      saveQuickLinksMode(visible ? 'more' : 'hidden')
      this.cbs.onRefreshQuickLinks?.()
    })

    return { overlay, panel }
  }

  toggle(): void {
    this.overlay.classList.toggle('open')
    this.el.classList.toggle('open')
    if (this.el.classList.contains('open')) {
      const tgl = this.el.querySelector('#quickLinksBarToggle') as HTMLElement | null
      if (tgl) {
        if (getQuickLinksMode() !== 'hidden') tgl.classList.add('on')
        else tgl.classList.remove('on')
      }
    }
  }

  mount(_parent: HTMLElement): void {
    // Already appended to body in constructor
  }
}
