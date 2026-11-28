import { t } from '../i18n'
import { escAttr, escHtml } from '../utils/escHtml'
import { genId } from '../store/storage'
import type { TimezoneConfig } from '../types'
import { handleDialogKeydown, restoreFocus } from './dialogA11y'

interface City {
  name: string
  nameEn: string
  country: string
  countryEn: string
  timezone: string
}

export interface CityPickerModalOptions {
  onAdd: (config: TimezoneConfig) => void
  /** Used only to mark cities that are already in the clock list. */
  getClocks?: () => TimezoneConfig[]
}

export class CityPickerModal {
  private el: HTMLElement
  private options: CityPickerModalOptions
  private onKeyDown: ((e: KeyboardEvent) => void) | null = null
  private previouslyFocused: HTMLElement | null = null
  private focusTimer: ReturnType<typeof setTimeout> | null = null

  constructor(options: CityPickerModalOptions) {
    this.options = options
    this.el = this.build()
    document.body.appendChild(this.el)
  }

  private getCities(): City[] {
    // 常用城市列表 - 参考 Apple Clock
    return [
      // 亚洲 - 东亚
      { name: t('cityBeijing'), nameEn: 'Beijing', country: t('countryChina'), countryEn: 'China', timezone: 'Asia/Shanghai' },
      { name: t('cityShanghai'), nameEn: 'Shanghai', country: t('countryChina'), countryEn: 'China', timezone: 'Asia/Shanghai' },
      { name: t('cityHongKong'), nameEn: 'Hong Kong', country: t('countryChina'), countryEn: 'China', timezone: 'Asia/Hong_Kong' },
      { name: t('cityTaipei'), nameEn: 'Taipei', country: t('countryTaiwan'), countryEn: 'Taiwan', timezone: 'Asia/Taipei' },
      { name: t('cityTokyo'), nameEn: 'Tokyo', country: t('countryJapan'), countryEn: 'Japan', timezone: 'Asia/Tokyo' },
      { name: t('cityOsaka'), nameEn: 'Osaka', country: t('countryJapan'), countryEn: 'Japan', timezone: 'Asia/Tokyo' },
      { name: t('citySeoul'), nameEn: 'Seoul', country: t('countryKorea'), countryEn: 'South Korea', timezone: 'Asia/Seoul' },
      
      // 亚洲 - 东南亚
      { name: t('citySingapore'), nameEn: 'Singapore', country: t('countrySingapore'), countryEn: 'Singapore', timezone: 'Asia/Singapore' },
      { name: t('cityBangkok'), nameEn: 'Bangkok', country: t('countryThailand'), countryEn: 'Thailand', timezone: 'Asia/Bangkok' },
      { name: t('cityHanoi'), nameEn: 'Hanoi', country: t('countryVietnam'), countryEn: 'Vietnam', timezone: 'Asia/Ho_Chi_Minh' },
      { name: t('cityJakarta'), nameEn: 'Jakarta', country: t('countryIndonesia'), countryEn: 'Indonesia', timezone: 'Asia/Jakarta' },
      { name: t('cityManila'), nameEn: 'Manila', country: t('countryPhilippines'), countryEn: 'Philippines', timezone: 'Asia/Manila' },
      { name: t('cityKualaLumpur'), nameEn: 'Kuala Lumpur', country: t('countryMalaysia'), countryEn: 'Malaysia', timezone: 'Asia/Kuala_Lumpur' },
      
      // 亚洲 - 南亚
      { name: t('cityMumbai'), nameEn: 'Mumbai', country: t('countryIndia'), countryEn: 'India', timezone: 'Asia/Kolkata' },
      { name: t('cityDelhi'), nameEn: 'Delhi', country: t('countryIndia'), countryEn: 'India', timezone: 'Asia/Kolkata' },
      
      // 亚洲 - 中东
      { name: t('cityDubai'), nameEn: 'Dubai', country: t('countryUAE'), countryEn: 'UAE', timezone: 'Asia/Dubai' },
      { name: t('cityRiyadh'), nameEn: 'Riyadh', country: t('countrySaudiArabia'), countryEn: 'Saudi Arabia', timezone: 'Asia/Riyadh' },
      { name: t('cityTelAviv'), nameEn: 'Tel Aviv', country: t('countryIsrael'), countryEn: 'Israel', timezone: 'Asia/Jerusalem' },
      
      // 欧洲 - 东欧
      { name: t('cityMoscow'), nameEn: 'Moscow', country: t('countryRussia'), countryEn: 'Russia', timezone: 'Europe/Moscow' },
      { name: t('cityIstanbul'), nameEn: 'Istanbul', country: t('countryTurkey'), countryEn: 'Turkey', timezone: 'Europe/Istanbul' },
      { name: t('cityAthens'), nameEn: 'Athens', country: t('countryGreece'), countryEn: 'Greece', timezone: 'Europe/Athens' },
      
      // 欧洲 - 西欧
      { name: t('cityLondon'), nameEn: 'London', country: t('countryUK'), countryEn: 'UK', timezone: 'Europe/London' },
      { name: t('cityParis'), nameEn: 'Paris', country: t('countryFrance'), countryEn: 'France', timezone: 'Europe/Paris' },
      { name: t('cityBerlin'), nameEn: 'Berlin', country: t('countryGermany'), countryEn: 'Germany', timezone: 'Europe/Berlin' },
      { name: t('cityRome'), nameEn: 'Rome', country: t('countryItaly'), countryEn: 'Italy', timezone: 'Europe/Rome' },
      { name: t('cityMadrid'), nameEn: 'Madrid', country: t('countrySpain'), countryEn: 'Spain', timezone: 'Europe/Madrid' },
      { name: t('cityAmsterdam'), nameEn: 'Amsterdam', country: t('countryNetherlands'), countryEn: 'Netherlands', timezone: 'Europe/Amsterdam' },
      { name: t('cityZurich'), nameEn: 'Zurich', country: t('countrySwitzerland'), countryEn: 'Switzerland', timezone: 'Europe/Zurich' },
      { name: t('cityVienna'), nameEn: 'Vienna', country: t('countryAustria'), countryEn: 'Austria', timezone: 'Europe/Vienna' },
      { name: t('cityStockholm'), nameEn: 'Stockholm', country: t('countrySweden'), countryEn: 'Sweden', timezone: 'Europe/Stockholm' },
      { name: t('cityDublin'), nameEn: 'Dublin', country: t('countryIreland'), countryEn: 'Ireland', timezone: 'Europe/Dublin' },
      
      // 非洲
      { name: t('cityCairo'), nameEn: 'Cairo', country: t('countryEgypt'), countryEn: 'Egypt', timezone: 'Africa/Cairo' },
      { name: t('cityJohannesburg'), nameEn: 'Johannesburg', country: t('countrySouthAfrica'), countryEn: 'South Africa', timezone: 'Africa/Johannesburg' },
      
      // 北美 - 美国
      { name: t('cityNewYork'), nameEn: 'New York', country: t('countryUSA'), countryEn: 'USA', timezone: 'America/New_York' },
      { name: t('cityLosAngeles'), nameEn: 'Los Angeles', country: t('countryUSA'), countryEn: 'USA', timezone: 'America/Los_Angeles' },
      { name: t('cityChicago'), nameEn: 'Chicago', country: t('countryUSA'), countryEn: 'USA', timezone: 'America/Chicago' },
      { name: t('citySanFrancisco'), nameEn: 'San Francisco', country: t('countryUSA'), countryEn: 'USA', timezone: 'America/Los_Angeles' },
      { name: t('citySanJose'), nameEn: 'San Jose', country: t('countryUSA'), countryEn: 'USA', timezone: 'America/Los_Angeles' },
      { name: t('citySeattle'), nameEn: 'Seattle', country: t('countryUSA'), countryEn: 'USA', timezone: 'America/Los_Angeles' },
      { name: t('cityWashington'), nameEn: 'Washington DC', country: t('countryUSA'), countryEn: 'USA', timezone: 'America/New_York' },
      { name: t('cityBoston'), nameEn: 'Boston', country: t('countryUSA'), countryEn: 'USA', timezone: 'America/New_York' },
      { name: t('cityMiami'), nameEn: 'Miami', country: t('countryUSA'), countryEn: 'USA', timezone: 'America/New_York' },
      { name: t('cityDenver'), nameEn: 'Denver', country: t('countryUSA'), countryEn: 'USA', timezone: 'America/Denver' },
      { name: t('cityPhoenix'), nameEn: 'Phoenix', country: t('countryUSA'), countryEn: 'USA', timezone: 'America/Phoenix' },
      { name: t('cityLasVegas'), nameEn: 'Las Vegas', country: t('countryUSA'), countryEn: 'USA', timezone: 'America/Los_Angeles' },
      { name: t('cityHonolulu'), nameEn: 'Honolulu', country: t('countryUSA'), countryEn: 'USA', timezone: 'Pacific/Honolulu' },
      
      // 北美 - 加拿大
      { name: t('cityToronto'), nameEn: 'Toronto', country: t('countryCanada'), countryEn: 'Canada', timezone: 'America/Toronto' },
      { name: t('cityVancouver'), nameEn: 'Vancouver', country: t('countryCanada'), countryEn: 'Canada', timezone: 'America/Vancouver' },
      { name: t('cityMontreal'), nameEn: 'Montreal', country: t('countryCanada'), countryEn: 'Canada', timezone: 'America/Toronto' },
      
      // 北美 - 墨西哥
      { name: t('cityMexicoCity'), nameEn: 'Mexico City', country: t('countryMexico'), countryEn: 'Mexico', timezone: 'America/Mexico_City' },
      
      // 南美
      { name: t('citySaoPaulo'), nameEn: 'São Paulo', country: t('countryBrazil'), countryEn: 'Brazil', timezone: 'America/Sao_Paulo' },
      { name: t('cityRioDeJaneiro'), nameEn: 'Rio de Janeiro', country: t('countryBrazil'), countryEn: 'Brazil', timezone: 'America/Sao_Paulo' },
      { name: t('cityBuenosAires'), nameEn: 'Buenos Aires', country: t('countryArgentina'), countryEn: 'Argentina', timezone: 'America/Argentina/Buenos_Aires' },
      { name: t('citySantiago'), nameEn: 'Santiago', country: t('countryChile'), countryEn: 'Chile', timezone: 'America/Santiago' },
      
      // 大洋洲
      { name: t('citySydney'), nameEn: 'Sydney', country: t('countryAustralia'), countryEn: 'Australia', timezone: 'Australia/Sydney' },
      { name: t('cityMelbourne'), nameEn: 'Melbourne', country: t('countryAustralia'), countryEn: 'Australia', timezone: 'Australia/Melbourne' },
      { name: t('cityAuckland'), nameEn: 'Auckland', country: t('countryNewZealand'), countryEn: 'New Zealand', timezone: 'Pacific/Auckland' },
    ]
  }

  private build(): HTMLElement {
    const overlay = document.createElement('div')
    overlay.className = 'modal-overlay'

    overlay.innerHTML = `
      <div class="modal-box city-picker-modal" role="dialog" aria-modal="true" aria-labelledby="cityPickerTitle">
        <div class="modal-header">
          <h3 id="cityPickerTitle">${t('worldClockAddCity')}</h3>
          <button type="button" class="modal-close" id="cityPickerClose" aria-label="${escAttr(t('close'))}">
            <i class="ri-close-line" aria-hidden="true"></i>
          </button>
        </div>
        <div class="modal-body">
          <div class="city-picker-search">
            <i class="ri-search-line" aria-hidden="true"></i>
            <input type="text" id="citySearchInput" aria-label="${escAttr(t('worldClockSearchCity'))}" placeholder="${escAttr(t('worldClockSearchCity'))}" />
          </div>
          <div class="city-picker-list" id="cityList"></div>
        </div>
      </div>
    `

    overlay.querySelector('#cityPickerClose')!.addEventListener('click', () => this.close())
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) this.close()
    })

    const searchInput = overlay.querySelector<HTMLInputElement>('#citySearchInput')!
    searchInput.addEventListener('input', () => this.renderCities(searchInput.value))
    searchInput.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowDown') return
      e.preventDefault()
      e.stopPropagation()
      this.focusCityAt(0)
    })

    const cityList = overlay.querySelector<HTMLElement>('#cityList')!
    cityList.addEventListener('click', (e) => {
      const item = (e.target as HTMLElement).closest<HTMLButtonElement>('.city-picker-item')
      if (!item || item.disabled) return
      this.options.onAdd({
        id: genId('tz'),
        label: item.dataset.label!,
        timezone: item.dataset.timezone!,
      })
      // Apple's pickers dismiss after selection and return to the list.
      this.close()
    })
    cityList.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
      e.preventDefault()
      e.stopPropagation()
      this.focusCityAt(e.key === 'ArrowDown' ? 1 : -1)
    })

    return overlay
  }

  open(): void {
    this.renderCities()
    this.previouslyFocused = document.activeElement as HTMLElement | null
    this.el.style.display = 'flex'
    if (this.onKeyDown) document.removeEventListener('keydown', this.onKeyDown, true)
    this.onKeyDown = (e: KeyboardEvent) => {
      const dialog = this.el.querySelector<HTMLElement>('.city-picker-modal')
      if (dialog) handleDialogKeydown(e, dialog, () => this.close())
    }
    document.addEventListener('keydown', this.onKeyDown, true)
    this.focusTimer = setTimeout(() => {
      const input = this.el.querySelector<HTMLInputElement>('#citySearchInput')
      input?.focus()
      this.focusTimer = null
    }, 100)
  }

  close(): void {
    this.el.style.display = 'none'
    if (this.focusTimer) {
      clearTimeout(this.focusTimer)
      this.focusTimer = null
    }
    const input = this.el.querySelector<HTMLInputElement>('#citySearchInput')
    if (input) input.value = ''
    if (this.onKeyDown) {
      document.removeEventListener('keydown', this.onKeyDown, true)
      this.onKeyDown = null
    }
    restoreFocus(this.previouslyFocused)
    this.previouslyFocused = null
  }

  private focusCityAt(step: number): void {
    const items = Array.from(this.el.querySelectorAll<HTMLButtonElement>('.city-picker-item:not(:disabled)'))
    if (items.length === 0) return
    const current = items.indexOf(document.activeElement as HTMLButtonElement)
    const next = current < 0
      ? (step > 0 ? 0 : items.length - 1)
      : (current + step + items.length) % items.length
    items[next].focus()
    items[next].scrollIntoView?.({ block: 'nearest' })
  }

  private renderCities(filter = ''): void {
    const list = this.el.querySelector('#cityList') as HTMLElement
    const lowerFilter = filter.trim().toLowerCase()
    const selected = new Set(this.options.getClocks?.().map(c => c.label) ?? [])

    const filtered = this.getCities().filter(c =>
      !lowerFilter ||
      c.name.toLowerCase().includes(lowerFilter) ||
      c.nameEn.toLowerCase().includes(lowerFilter) ||
      c.country.toLowerCase().includes(lowerFilter) ||
      c.countryEn.toLowerCase().includes(lowerFilter) ||
      c.timezone.toLowerCase().includes(lowerFilter)
    )

    if (filtered.length === 0) {
      list.innerHTML = `<div class="city-picker-empty">${t('worldClockNoResults')}</div>`
      return
    }

    list.innerHTML = filtered.map(city => {
      const added = selected.has(city.nameEn)
      const label = `${city.name}, ${city.country}${added ? `, ${t('added')}` : ''}`
      return `
        <button type="button" class="city-picker-item" data-timezone="${escAttr(city.timezone)}" data-label="${escAttr(city.nameEn)}" aria-label="${escAttr(label)}" ${added ? 'disabled' : ''}>
          <span class="city-picker-city">${escHtml(city.name)}</span>
          <span class="city-picker-country">${escHtml(city.country)}</span>
          <span class="city-picker-item-status" aria-hidden="true">${added ? '<i class="ri-check-line"></i>' : ''}</span>
        </button>
      `
    }).join('')
  }
}
