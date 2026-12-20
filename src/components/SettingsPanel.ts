import type { AppSettings, CardSize, ConfirmPolicy, RemixIconStyle, LanguageSetting, OpenLinkIn, ClockFormat, SidebarWidgetId } from '../types'
import { t } from '../i18n'
import { clearSyncedCloudData, getQuickLinksMode, requestReminderReschedule, saveQuickLinksMode } from '../store/storage'
import { getTopmostDialog, syncBackgroundInert, trapDialogTab } from './dialogA11y'
import { normalizeThemeTime } from '../utils/theme'

export interface SettingsPanelCallbacks {
  onExport: () => void
  onImport: () => void
  /** Restore navigation from current-language preset (with preview + confirm in main) */
  onRestorePreset?: () => void
  onSettingsChange: (settings: AppSettings) => void | Promise<void>
  /** Refresh top quick links bar when display mode changes */
  onRefreshQuickLinks?: () => void
  /** Confirm destructive cloud-data clearing. Return true to proceed. */
  confirmClearCloud?: () => Promise<boolean>
  onToast?: (msg: string) => void
}

export class SettingsPanel {
  private el: HTMLElement
  private settings: AppSettings
  private cbs: SettingsPanelCallbacks

  private overlay: HTMLElement
  private focusTrapHandler: ((e: KeyboardEvent) => void) | null = null
  private returnFocus: HTMLElement | null = null
  private static readonly SIDEBAR_WIDGET_IDS: SidebarWidgetId[] = ['clock', 'worldClock', 'countdown', 'note', 'bookmarkPick', 'dailyWisdom', 'readLater']

  constructor(settings: AppSettings, cbs: SettingsPanelCallbacks) {
    this.settings = { ...settings }
    this.cbs = cbs
    const { overlay, panel } = this.build()
    this.overlay = overlay
    this.el = panel
    this.renderWidgetToggles()
    document.body.appendChild(overlay)
  }

  private isWidgetVisible(id: SidebarWidgetId): boolean {
    if (id === 'clock') return this.settings.clockVisible
    return !(this.settings.sidebarHidden ?? []).includes(id)
  }

  private setWidgetVisible(id: SidebarWidgetId, visible: boolean): void {
    if (id === 'clock') {
      this.settings.clockVisible = visible
    } else if (visible) {
      this.settings.sidebarHidden = (this.settings.sidebarHidden ?? []).filter(item => item !== id)
    } else if (!(this.settings.sidebarHidden ?? []).includes(id)) {
      this.settings.sidebarHidden = [...(this.settings.sidebarHidden ?? []), id]
    }
  }

  private getSidebarWidgetLabel(id: SidebarWidgetId): string {
    switch (id) {
      case 'clock': return t('clockTitle')
      case 'note': return t('noteTitle')
      case 'bookmarkPick': return t('bookmarkPickTitle')
      case 'dailyWisdom': return t('dailyWisdomTitle')
      case 'readLater': return t('readLaterTitle')
      case 'worldClock': return t('worldClockTitle')
      case 'countdown': return t('countdownTitle')
    }
  }

  private renderWidgetToggles(): void {
    const container = this.el.querySelector<HTMLElement>('#widgetTogglesContainer')
    if (!container) return
    container.innerHTML = SettingsPanel.SIDEBAR_WIDGET_IDS.map(id => {
      const on = this.isWidgetVisible(id)
      const labelId = `widget-label-${id}`
      return `
      <div class="settings-row" data-widget-toggle="${id}">
        <span class="settings-row-label" id="${labelId}">${this.getSidebarWidgetLabel(id)}</span>
        <div class="toggle ${on ? 'on' : ''}" role="switch" aria-checked="${on}" aria-labelledby="${labelId}" tabindex="0"></div>
      </div>
    `}).join('')

    container.querySelectorAll<HTMLElement>('[data-widget-toggle]').forEach(row => {
      const toggle = row.querySelector('.toggle')!
      toggle.addEventListener('click', () => {
        const id = row.dataset.widgetToggle as SidebarWidgetId
        toggle.classList.toggle('on')
        const on = toggle.classList.contains('on')
        toggle.setAttribute('aria-checked', String(on))
        this.setWidgetVisible(id, on)
        this.cbs.onSettingsChange(this.settings)
      })
    })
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
    panel.setAttribute('role', 'dialog')
    panel.setAttribute('aria-modal', 'true')
    panel.setAttribute('aria-labelledby', 'settingsPanelTitle')
    this.setPanelInteractivity(panel, false)
    const lang = this.settings.language ?? 'auto'
    panel.innerHTML = `
      <div class="settings-title" id="settingsPanelTitle">
        ${t('settings')}
        <button type="button" class="settings-close" id="settingsCloseBtn" aria-label="${t('close')}"><i class="ri-close-line" aria-hidden="true"></i></button>
      </div>

      <div class="settings-section">
        <div class="settings-section-title">${t('appearance')}</div>
        <div class="settings-row settings-row--theme">
          <span class="settings-row-label">${t('themeMode')}</span>
          <div class="card-size-opts">
            <button type="button" class="card-size-btn ${this.settings.theme === 'light' ? 'active' : ''}" data-theme-option="light" aria-pressed="${this.settings.theme === 'light'}">${t('themeLight')}</button>
            <button type="button" class="card-size-btn ${this.settings.theme === 'dark' ? 'active' : ''}" data-theme-option="dark" aria-pressed="${this.settings.theme === 'dark'}">${t('themeDark')}</button>
            <button type="button" class="card-size-btn ${this.settings.theme === 'auto' ? 'active' : ''}" data-theme-option="auto" aria-pressed="${this.settings.theme === 'auto'}">${t('themeAuto')}</button>
            <button type="button" class="card-size-btn ${this.settings.theme === 'schedule' ? 'active' : ''}" data-theme-option="schedule" aria-pressed="${this.settings.theme === 'schedule'}">${t('themeSchedule')}</button>
          </div>
        </div>
        <div class="settings-row settings-row--theme-schedule" id="themeScheduleRow"${this.settings.theme === 'schedule' ? '' : ' hidden'}>
          <span class="settings-row-label">${t('themeDarkHours')}</span>
          <div class="theme-time-range">
            <input type="time" class="form-input theme-time-input" id="themeDarkStartInput" value="${normalizeThemeTime(this.settings.themeDarkStart, '19:00')}" aria-label="${t('themeDarkStart')}" title="${t('themeDarkStart')}">
            <span class="theme-time-sep" aria-hidden="true">–</span>
            <input type="time" class="form-input theme-time-input" id="themeDarkEndInput" value="${normalizeThemeTime(this.settings.themeDarkEnd, '07:00')}" aria-label="${t('themeDarkEnd')}" title="${t('themeDarkEnd')}">
          </div>
        </div>
        <div class="settings-row">
          <span class="settings-row-label" id="gridBgLabel">${t('gridBg')}</span>
          <div class="toggle ${this.settings.gridBg ? 'on' : ''}" id="gridBgToggle" role="switch" aria-checked="${this.settings.gridBg}" aria-labelledby="gridBgLabel" tabindex="0"></div>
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
          <span class="settings-row-label" id="languageSelectLabel">${t('language')}</span>
          <select class="form-input" id="languageSelect" aria-labelledby="languageSelectLabel">
            <option value="auto" ${lang === 'auto' ? 'selected' : ''}>${t('languageAuto')}</option>
            <option value="zh-CN" ${lang === 'zh-CN' ? 'selected' : ''}>简体中文</option>
            <option value="zh-TW" ${lang === 'zh-TW' ? 'selected' : ''}>繁體中文</option>
            <option value="en" ${lang === 'en' ? 'selected' : ''}>English</option>
            <option value="ja" ${lang === 'ja' ? 'selected' : ''}>日本語</option>
          </select>
        </div>
        <div class="settings-row">
          <span class="settings-row-label" id="searchEngineSelectLabel">${t('searchEngine')}</span>
          <select class="form-input" id="searchEngineSelect" aria-labelledby="searchEngineSelectLabel">
            <option value="https://www.google.com/search?q=" ${this.settings.searchEngine.includes('google.com') ? 'selected' : ''}>Google</option>
            <option value="https://www.bing.com/search?q=" ${this.settings.searchEngine.includes('bing.com') ? 'selected' : ''}>Bing</option>
            <option value="https://duckduckgo.com/?q=" ${this.settings.searchEngine.includes('duckduckgo.com') ? 'selected' : ''}>DuckDuckGo</option>
            <option value="https://kagi.com/search?q=" ${this.settings.searchEngine.includes('kagi.com') ? 'selected' : ''}>Kagi</option>
            <option value="https://yandex.com/search/?text=" ${this.settings.searchEngine.includes('yandex') ? 'selected' : ''}>Yandex</option>
            <option value="https://www.baidu.com/s?wd=" ${this.settings.searchEngine.includes('baidu.com') ? 'selected' : ''}>百度</option>
          </select>
        </div>
        <div class="settings-row">
          <span class="settings-row-label" id="quickLinksBarLabel">${t('showQuickLinksBar')}</span>
          <div class="toggle" id="quickLinksBarToggle" role="switch" aria-checked="true" aria-labelledby="quickLinksBarLabel" tabindex="0"></div>
        </div>
        <div class="settings-row settings-row--open-link">
          <span class="settings-row-label">${t('openLinkIn')}</span>
          <div class="card-size-opts">
            <button type="button" class="card-size-btn ${this.settings.openLinkIn === 'currentTab' ? 'active' : ''}" data-open-link="currentTab">${t('openLinkCurrentTab')}</button>
            <button type="button" class="card-size-btn ${this.settings.openLinkIn === 'newTab' ? 'active' : ''}" data-open-link="newTab">${t('openLinkNewTab')}</button>
            <button type="button" class="card-size-btn ${this.settings.openLinkIn === 'focusTab' ? 'active' : ''}" data-open-link="focusTab">${t('openLinkFocusTab')}</button>
          </div>
        </div>
        <div class="settings-row settings-row--open-link settings-row--confirm-policy">
          <span class="settings-row-label">${t('confirmPolicyLabel')}</span>
          <div class="card-size-opts">
            <button type="button" class="card-size-btn ${this.settings.confirmPolicy === 'all' ? 'active' : ''}" data-confirm-policy="all">${t('confirmPolicyAll')}</button>
            <button type="button" class="card-size-btn ${this.settings.confirmPolicy === 'essential' ? 'active' : ''}" data-confirm-policy="essential">${t('confirmPolicyEssential')}</button>
            <button type="button" class="card-size-btn ${this.settings.confirmPolicy === 'none' ? 'active' : ''}" data-confirm-policy="none">${t('confirmPolicyNone')}</button>
          </div>
        </div>
        <div class="settings-row">
          <span class="settings-row-label" id="clockFormatSelectLabel">${t('clockFormat')}</span>
          <select class="form-input" id="clockFormatSelect" aria-labelledby="clockFormatSelectLabel">
            <option value="auto" ${this.settings.clockFormat === 'auto' ? 'selected' : ''}>${t('clockFormatAuto')}</option>
            <option value="12h" ${this.settings.clockFormat === '12h' ? 'selected' : ''}>${t('clockFormat12h')}</option>
            <option value="24h" ${this.settings.clockFormat === '24h' ? 'selected' : ''}>${t('clockFormat24h')}</option>
          </select>
        </div>
      </div>

      <div class="settings-section">
        <div class="settings-section-title">${t('sidebarWidgets')}</div>
        <div id="widgetTogglesContainer"></div>
      </div>

      <div class="settings-section">
        <div class="settings-section-title">${t('dataMgmt')}</div>
        <div class="settings-row">
          <span class="settings-row-label" id="syncToggleLabel">${t('syncToggle')}</span>
          <div class="toggle ${this.settings.syncEnabled ? 'on' : ''}" id="syncToggle" role="switch" aria-checked="${this.settings.syncEnabled}" aria-labelledby="syncToggleLabel" tabindex="0"></div>
        </div>
        <p class="settings-hint">${t('syncHint')}</p>
        <div class="settings-row settings-row--cloud-clear">
          <span class="settings-row-label">${t('cloudClear')}</span>
          <button type="button" class="action-btn action-btn--danger" id="clearCloudBtn"><i class="ri-delete-bin-line" aria-hidden="true"></i>${t('cloudClearBtn')}</button>
        </div>
        <p class="settings-hint">${t('cloudClearHint')}</p>
        <div class="settings-row">
          <span class="settings-row-label" id="notificationsToggleLabel">${t('notificationsToggle')}</span>
          <div class="toggle ${this.settings.notificationsEnabled ? 'on' : ''}" id="notificationsToggle" role="switch" aria-checked="${this.settings.notificationsEnabled}" aria-labelledby="notificationsToggleLabel" tabindex="0"></div>
        </div>
        <p class="settings-hint">${t('notificationsHint')}</p>
        <p class="settings-hint">${t('backupHint')}</p>
        <div class="action-row action-row--data">
          <button class="action-btn" id="exportBtn"><i class="ri-upload-2-line" aria-hidden="true"></i>${t('dataExport')}</button>
          <button class="action-btn" id="importBtn"><i class="ri-download-2-line" aria-hidden="true"></i>${t('dataImport')}</button>
          <button class="action-btn" id="restorePresetBtn"><i class="ri-restart-line" aria-hidden="true"></i>${t('dataPreset')}</button>
        </div>
      </div>

      <div class="settings-section">
        <div class="settings-section-title">${t('about')}</div>
        <div class="settings-row">
          <span class="settings-row-label">${t('version')}</span>
          <span class="settings-row-value">v${typeof chrome !== 'undefined' && chrome.runtime?.getManifest ? chrome.runtime.getManifest().version : '—'}</span>
        </div>
        <div class="settings-row">
          <span class="settings-row-label">${t('storage')}</span>
          <span class="settings-row-value">${t('storageLocal')}</span>
        </div>
      </div>
    `

    panel.querySelectorAll<HTMLButtonElement>('.card-size-btn').forEach(btn => {
      btn.setAttribute('aria-pressed', String(btn.classList.contains('active')))
    })

    overlay.appendChild(panel)
    panel.querySelector('#settingsCloseBtn')!.addEventListener('click', () => this.toggle())
    panel.querySelector('#exportBtn')!.addEventListener('click', () => this.cbs.onExport())
    panel.querySelector('#importBtn')!.addEventListener('click', () => this.cbs.onImport())
    panel.querySelector('#restorePresetBtn')!.addEventListener('click', () => this.cbs.onRestorePreset?.())

    panel.querySelectorAll<HTMLButtonElement>('.card-size-btn[data-theme-option]').forEach(btn => {
      btn.addEventListener('click', () => {
        panel.querySelectorAll('.card-size-btn[data-theme-option]').forEach(b => { b.classList.remove('active'); b.setAttribute('aria-pressed', 'false') })
        btn.classList.add('active')
        btn.setAttribute('aria-pressed', 'true')
        this.settings.theme = btn.dataset.themeOption as 'dark' | 'light' | 'auto' | 'schedule'
        const scheduleRow = panel.querySelector<HTMLElement>('#themeScheduleRow')
        if (scheduleRow) scheduleRow.hidden = this.settings.theme !== 'schedule'
        this.cbs.onSettingsChange(this.settings)
      })
    })

    const syncThemeTimeInput = (input: HTMLInputElement, key: 'themeDarkStart' | 'themeDarkEnd', fallback: string): void => {
      input.addEventListener('change', () => {
        const next = normalizeThemeTime(input.value, this.settings[key] || fallback)
        input.value = next
        if (this.settings[key] === next) return
        this.settings[key] = next
        this.cbs.onSettingsChange(this.settings)
      })
    }
    const startInput = panel.querySelector<HTMLInputElement>('#themeDarkStartInput')
    const endInput = panel.querySelector<HTMLInputElement>('#themeDarkEndInput')
    if (startInput) syncThemeTimeInput(startInput, 'themeDarkStart', '19:00')
    if (endInput) syncThemeTimeInput(endInput, 'themeDarkEnd', '07:00')

    panel.querySelector('#gridBgToggle')!.addEventListener('click', (e) => {
      const el = e.currentTarget as HTMLElement
      el.classList.toggle('on')
      const on = el.classList.contains('on')
      el.setAttribute('aria-checked', String(on))
      this.settings.gridBg = on
      this.cbs.onSettingsChange(this.settings)
    })

    panel.querySelector('#syncToggle')!.addEventListener('click', (e) => {
      const el = e.currentTarget as HTMLElement
      el.classList.toggle('on')
      const on = el.classList.contains('on')
      el.setAttribute('aria-checked', String(on))
      this.settings.syncEnabled = on
      this.cbs.onSettingsChange(this.settings)
    })

    panel.querySelector('#clearCloudBtn')!.addEventListener('click', async () => {
      const ok = this.cbs.confirmClearCloud ? await this.cbs.confirmClearCloud() : true
      if (!ok) return
      // Turn sync off first so the cleared cloud copy isn't immediately pushed back.
      if (this.settings.syncEnabled) {
        this.settings.syncEnabled = false
        const toggle = panel.querySelector<HTMLElement>('#syncToggle')!
        toggle.classList.remove('on')
        toggle.setAttribute('aria-checked', 'false')
        await this.cbs.onSettingsChange(this.settings)
      }
      await clearSyncedCloudData()
      this.cbs.onToast?.(t('cloudCleared'))
    })

    panel.querySelector('#notificationsToggle')!.addEventListener('click', (e) => {
      const el = e.currentTarget as HTMLElement
      const turningOn = !el.classList.contains('on')
      el.classList.toggle('on', turningOn)
      el.setAttribute('aria-checked', String(turningOn))
      this.settings.notificationsEnabled = turningOn
      this.cbs.onSettingsChange(this.settings)
      requestReminderReschedule()
    })

    panel.querySelector('#searchEngineSelect')!.addEventListener('change', (e) => {
      this.settings.searchEngine = (e.target as HTMLSelectElement).value
      this.cbs.onSettingsChange(this.settings)
    })

    panel.querySelectorAll<HTMLButtonElement>('.card-size-btn[data-size]').forEach(btn => {
      btn.addEventListener('click', () => {
        panel.querySelectorAll('.card-size-btn[data-size]').forEach(b => { b.classList.remove('active'); b.setAttribute('aria-pressed', 'false') })
        btn.classList.add('active')
        btn.setAttribute('aria-pressed', 'true')
        this.settings.cardSize = btn.dataset.size as CardSize
        this.cbs.onSettingsChange(this.settings)
      })
    })

    panel.querySelectorAll<HTMLButtonElement>('.card-size-btn[data-icon-style]').forEach(btn => {
      btn.addEventListener('click', () => {
        panel.querySelectorAll('.card-size-btn[data-icon-style]').forEach(b => { b.classList.remove('active'); b.setAttribute('aria-pressed', 'false') })
        btn.classList.add('active')
        btn.setAttribute('aria-pressed', 'true')
        this.settings.iconStyle = btn.dataset.iconStyle as RemixIconStyle
        this.cbs.onSettingsChange(this.settings)
      })
    })

    panel.querySelectorAll<HTMLButtonElement>('.card-size-btn[data-open-link]').forEach(btn => {
      btn.addEventListener('click', () => {
        panel.querySelectorAll('.card-size-btn[data-open-link]').forEach(b => { b.classList.remove('active'); b.setAttribute('aria-pressed', 'false') })
        btn.classList.add('active')
        btn.setAttribute('aria-pressed', 'true')
        this.settings.openLinkIn = (btn.dataset.openLink as OpenLinkIn)
        this.cbs.onSettingsChange(this.settings)
      })
    })

    panel.querySelectorAll<HTMLButtonElement>('.card-size-btn[data-confirm-policy]').forEach(btn => {
      btn.addEventListener('click', () => {
        panel.querySelectorAll('.card-size-btn[data-confirm-policy]').forEach(b => { b.classList.remove('active'); b.setAttribute('aria-pressed', 'false') })
        btn.classList.add('active')
        btn.setAttribute('aria-pressed', 'true')
        this.settings.confirmPolicy = btn.dataset.confirmPolicy as ConfirmPolicy
        this.cbs.onSettingsChange(this.settings)
      })
    })
    panel.querySelector('#clockFormatSelect')!.addEventListener('change', (e) => {
      this.settings.clockFormat = (e.target as HTMLSelectElement).value as ClockFormat
      this.cbs.onSettingsChange(this.settings)
    })

    panel.querySelector('#languageSelect')!.addEventListener('change', (e) => {
      this.settings.language = (e.target as HTMLSelectElement).value as LanguageSetting
      this.cbs.onSettingsChange(this.settings)
    })

    panel.querySelector('#quickLinksBarToggle')!.addEventListener('click', async (e) => {
      const el = e.currentTarget as HTMLElement
      el.classList.toggle('on')
      const visible = el.classList.contains('on')
      el.setAttribute('aria-checked', String(visible))
      await saveQuickLinksMode(visible ? 'more' : 'hidden')
      this.cbs.onRefreshQuickLinks?.()
    })

    return { overlay, panel }
  }

  /** Keep the closed panel out of the tab order and the accessibility tree. */
  private setPanelInteractivity(panel: HTMLElement, open: boolean): void {
    panel.toggleAttribute('inert', !open)
    panel.setAttribute('aria-hidden', String(!open))
    panel.style.visibility = open ? '' : 'hidden'
  }

  toggle(): void {
    const wasOpen = this.overlay.classList.contains('open')
    this.overlay.classList.toggle('open')
    this.el.classList.toggle('open')
    this.setPanelInteractivity(this.el, !wasOpen)

    if (!wasOpen) {
      this.returnFocus = document.activeElement as HTMLElement | null
      const tgl = this.el.querySelector('#quickLinksBarToggle') as HTMLElement | null
      if (tgl) {
        getQuickLinksMode().then(mode => {
          if (mode !== 'hidden') {
            tgl.classList.add('on')
            tgl.setAttribute('aria-checked', 'true')
          } else {
            tgl.classList.remove('on')
            tgl.setAttribute('aria-checked', 'false')
          }
        })
      }
      this.enableFocusTrap()
      syncBackgroundInert()
      const closeBtn = this.el.querySelector('#settingsCloseBtn') as HTMLElement | null
      closeBtn?.focus()
    } else {
      this.disableFocusTrap()
      // Clear the background inert state before restoring focus; the trigger
      // button lives in the top bar, which was inert while the panel was open.
      syncBackgroundInert()
      const focusTarget = this.returnFocus
      this.returnFocus = null
      if (focusTarget?.isConnected) focusTarget.focus()
    }
  }

  private enableFocusTrap(): void {
    this.focusTrapHandler = (e: KeyboardEvent) => {
      // A confirm dialog or other modal may be stacked above the settings panel.
      const topmost = getTopmostDialog()
      if (topmost && !this.el.contains(topmost)) return
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        this.toggle()
        return
      }
      if (e.key !== 'Tab') return
      if (trapDialogTab(e, this.el)) e.stopPropagation()
    }
    document.addEventListener('keydown', this.focusTrapHandler, true)
  }

  private disableFocusTrap(): void {
    if (this.focusTrapHandler) {
      document.removeEventListener('keydown', this.focusTrapHandler, true)
      this.focusTrapHandler = null
    }
  }


  /** Reconcile every bound control after settings change from another page. */
  private syncControls(): void {
    const panel = this.el
    const syncButtons = (selector: string, attr: string, value: string | undefined): void => {
      panel.querySelectorAll<HTMLButtonElement>(selector).forEach(btn => {
        const active = btn.dataset[attr] === value
        btn.classList.toggle('active', active)
        btn.setAttribute('aria-pressed', String(active))
      })
    }
    syncButtons('.card-size-btn[data-theme-option]', 'themeOption', this.settings.theme)
    syncButtons('.card-size-btn[data-size]', 'size', this.settings.cardSize)
    const scheduleRow = panel.querySelector<HTMLElement>('#themeScheduleRow')
    if (scheduleRow) scheduleRow.hidden = this.settings.theme !== 'schedule'
    const startInput = panel.querySelector<HTMLInputElement>('#themeDarkStartInput')
    if (startInput) startInput.value = normalizeThemeTime(this.settings.themeDarkStart, '19:00')
    const endInput = panel.querySelector<HTMLInputElement>('#themeDarkEndInput')
    if (endInput) endInput.value = normalizeThemeTime(this.settings.themeDarkEnd, '07:00')
    syncButtons('.card-size-btn[data-icon-style]', 'iconStyle', this.settings.iconStyle)
    syncButtons('.card-size-btn[data-open-link]', 'openLink', this.settings.openLinkIn)
    syncButtons('.card-size-btn[data-confirm-policy]', 'confirmPolicy', this.settings.confirmPolicy)

    const syncSwitch = (selector: string, on: boolean): void => {
      const el = panel.querySelector<HTMLElement>(selector)
      if (!el) return
      el.classList.toggle('on', on)
      el.setAttribute('aria-checked', String(on))
    }
    syncSwitch('#gridBgToggle', this.settings.gridBg)
    syncSwitch('#syncToggle', this.settings.syncEnabled)
    syncSwitch('#notificationsToggle', this.settings.notificationsEnabled)

    const syncSelect = (selector: string, value: string): void => {
      const el = panel.querySelector<HTMLSelectElement>(selector)
      if (el) el.value = value
    }
    syncSelect('#languageSelect', this.settings.language ?? 'auto')
    syncSelect('#searchEngineSelect', this.settings.searchEngine)
    syncSelect('#clockFormatSelect', this.settings.clockFormat)
  }

  refresh(settings: AppSettings): void {
    this.settings = { ...settings }
    this.renderWidgetToggles()
    this.syncControls()
  }

  /** Rebuild entire panel content for locale change (keeps open/close state) */
  rebuildContent(): void {
    const wasOpen = this.overlay.classList.contains('open')
    this.disableFocusTrap()
    this.overlay.remove()
    const { overlay, panel } = this.build()
    this.overlay = overlay
    this.el = panel
    this.renderWidgetToggles()
    document.body.appendChild(overlay)
    if (wasOpen) {
      this.overlay.classList.add('open')
      this.el.classList.add('open')
      this.setPanelInteractivity(this.el, true)
      this.enableFocusTrap()
      this.el.querySelector<HTMLElement>('#settingsCloseBtn')?.focus()
    }
  }
}
