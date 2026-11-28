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
  offset?: string
}

function getDynamicOffset(timezone: string): string {
  try {
    const now = new Date()
    const str = new Intl.DateTimeFormat('en-US', { timeZone: timezone, timeZoneName: 'shortOffset' }).format(now)
    const match = str.match(/GMT([+-]\d+(:?\d+)?)/)
    return match ? `UTC${match[1]}` : 'UTC'
  } catch {
    return 'UTC'
  }
}

export interface CityPickerModalOptions {
  onAdd: (config: TimezoneConfig) => void
}

export class CityPickerModal {
  private el: HTMLElement
  private options: CityPickerModalOptions
  private onKeyDown: ((e: KeyboardEvent) => void) | null = null
  private previouslyFocused: HTMLElement | null = null

  constructor(options: CityPickerModalOptions) {
    this.options = options
    this.el = this.build()
    document.body.appendChild(this.el)
  }

  private getCities(): City[] {
    // 常用城市列表 - 参考 Apple Clock
    return [
      // 亚洲 - 东亚
      { name: t('cityBeijing'), nameEn: 'Beijing', country: t('countryChina'), countryEn: 'China', timezone: 'Asia/Shanghai', offset: 'UTC+8' },
      { name: t('cityShanghai'), nameEn: 'Shanghai', country: t('countryChina'), countryEn: 'China', timezone: 'Asia/Shanghai', offset: 'UTC+8' },
      { name: t('cityHongKong'), nameEn: 'Hong Kong', country: t('countryChina'), countryEn: 'China', timezone: 'Asia/Hong_Kong', offset: 'UTC+8' },
      { name: t('cityTaipei'), nameEn: 'Taipei', country: t('countryTaiwan'), countryEn: 'Taiwan', timezone: 'Asia/Taipei', offset: 'UTC+8' },
      { name: t('cityTokyo'), nameEn: 'Tokyo', country: t('countryJapan'), countryEn: 'Japan', timezone: 'Asia/Tokyo', offset: 'UTC+9' },
      { name: t('cityOsaka'), nameEn: 'Osaka', country: t('countryJapan'), countryEn: 'Japan', timezone: 'Asia/Tokyo', offset: 'UTC+9' },
      { name: t('citySeoul'), nameEn: 'Seoul', country: t('countryKorea'), countryEn: 'South Korea', timezone: 'Asia/Seoul', offset: 'UTC+9' },
      
      // 亚洲 - 东南亚
      { name: t('citySingapore'), nameEn: 'Singapore', country: t('countrySingapore'), countryEn: 'Singapore', timezone: 'Asia/Singapore', offset: 'UTC+8' },
      { name: t('cityBangkok'), nameEn: 'Bangkok', country: t('countryThailand'), countryEn: 'Thailand', timezone: 'Asia/Bangkok', offset: 'UTC+7' },
      { name: t('cityHanoi'), nameEn: 'Hanoi', country: t('countryVietnam'), countryEn: 'Vietnam', timezone: 'Asia/Ho_Chi_Minh', offset: 'UTC+7' },
      { name: t('cityJakarta'), nameEn: 'Jakarta', country: t('countryIndonesia'), countryEn: 'Indonesia', timezone: 'Asia/Jakarta', offset: 'UTC+7' },
      { name: t('cityManila'), nameEn: 'Manila', country: t('countryPhilippines'), countryEn: 'Philippines', timezone: 'Asia/Manila', offset: 'UTC+8' },
      { name: t('cityKualaLumpur'), nameEn: 'Kuala Lumpur', country: t('countryMalaysia'), countryEn: 'Malaysia', timezone: 'Asia/Kuala_Lumpur', offset: 'UTC+8' },
      
      // 亚洲 - 南亚
      { name: t('cityMumbai'), nameEn: 'Mumbai', country: t('countryIndia'), countryEn: 'India', timezone: 'Asia/Kolkata', offset: 'UTC+5:30' },
      { name: t('cityDelhi'), nameEn: 'Delhi', country: t('countryIndia'), countryEn: 'India', timezone: 'Asia/Kolkata', offset: 'UTC+5:30' },
      
      // 亚洲 - 中东
      { name: t('cityDubai'), nameEn: 'Dubai', country: t('countryUAE'), countryEn: 'UAE', timezone: 'Asia/Dubai', offset: 'UTC+4' },
      { name: t('cityRiyadh'), nameEn: 'Riyadh', country: t('countrySaudiArabia'), countryEn: 'Saudi Arabia', timezone: 'Asia/Riyadh', offset: 'UTC+3' },
      { name: t('cityTelAviv'), nameEn: 'Tel Aviv', country: t('countryIsrael'), countryEn: 'Israel', timezone: 'Asia/Jerusalem', offset: 'UTC+2' },
      
      // 欧洲 - 东欧
      { name: t('cityMoscow'), nameEn: 'Moscow', country: t('countryRussia'), countryEn: 'Russia', timezone: 'Europe/Moscow', offset: 'UTC+3' },
      { name: t('cityIstanbul'), nameEn: 'Istanbul', country: t('countryTurkey'), countryEn: 'Turkey', timezone: 'Europe/Istanbul', offset: 'UTC+3' },
      { name: t('cityAthens'), nameEn: 'Athens', country: t('countryGreece'), countryEn: 'Greece', timezone: 'Europe/Athens', offset: 'UTC+2' },
      
      // 欧洲 - 西欧
      { name: t('cityLondon'), nameEn: 'London', country: t('countryUK'), countryEn: 'UK', timezone: 'Europe/London', offset: 'UTC+0' },
      { name: t('cityParis'), nameEn: 'Paris', country: t('countryFrance'), countryEn: 'France', timezone: 'Europe/Paris', offset: 'UTC+1' },
      { name: t('cityBerlin'), nameEn: 'Berlin', country: t('countryGermany'), countryEn: 'Germany', timezone: 'Europe/Berlin', offset: 'UTC+1' },
      { name: t('cityRome'), nameEn: 'Rome', country: t('countryItaly'), countryEn: 'Italy', timezone: 'Europe/Rome', offset: 'UTC+1' },
      { name: t('cityMadrid'), nameEn: 'Madrid', country: t('countrySpain'), countryEn: 'Spain', timezone: 'Europe/Madrid', offset: 'UTC+1' },
      { name: t('cityAmsterdam'), nameEn: 'Amsterdam', country: t('countryNetherlands'), countryEn: 'Netherlands', timezone: 'Europe/Amsterdam', offset: 'UTC+1' },
      { name: t('cityZurich'), nameEn: 'Zurich', country: t('countrySwitzerland'), countryEn: 'Switzerland', timezone: 'Europe/Zurich', offset: 'UTC+1' },
      { name: t('cityVienna'), nameEn: 'Vienna', country: t('countryAustria'), countryEn: 'Austria', timezone: 'Europe/Vienna', offset: 'UTC+1' },
      { name: t('cityStockholm'), nameEn: 'Stockholm', country: t('countrySweden'), countryEn: 'Sweden', timezone: 'Europe/Stockholm', offset: 'UTC+1' },
      { name: t('cityDublin'), nameEn: 'Dublin', country: t('countryIreland'), countryEn: 'Ireland', timezone: 'Europe/Dublin', offset: 'UTC+0' },
      
      // 非洲
      { name: t('cityCairo'), nameEn: 'Cairo', country: t('countryEgypt'), countryEn: 'Egypt', timezone: 'Africa/Cairo', offset: 'UTC+2' },
      { name: t('cityJohannesburg'), nameEn: 'Johannesburg', country: t('countrySouthAfrica'), countryEn: 'South Africa', timezone: 'Africa/Johannesburg', offset: 'UTC+2' },
      
      // 北美 - 美国
      { name: t('cityNewYork'), nameEn: 'New York', country: t('countryUSA'), countryEn: 'USA', timezone: 'America/New_York', offset: 'UTC-5' },
      { name: t('cityLosAngeles'), nameEn: 'Los Angeles', country: t('countryUSA'), countryEn: 'USA', timezone: 'America/Los_Angeles', offset: 'UTC-8' },
      { name: t('cityChicago'), nameEn: 'Chicago', country: t('countryUSA'), countryEn: 'USA', timezone: 'America/Chicago', offset: 'UTC-6' },
      { name: t('citySanFrancisco'), nameEn: 'San Francisco', country: t('countryUSA'), countryEn: 'USA', timezone: 'America/Los_Angeles', offset: 'UTC-8' },
      { name: t('citySanJose'), nameEn: 'San Jose', country: t('countryUSA'), countryEn: 'USA', timezone: 'America/Los_Angeles', offset: 'UTC-8' },
      { name: t('citySeattle'), nameEn: 'Seattle', country: t('countryUSA'), countryEn: 'USA', timezone: 'America/Los_Angeles', offset: 'UTC-8' },
      { name: t('cityWashington'), nameEn: 'Washington DC', country: t('countryUSA'), countryEn: 'USA', timezone: 'America/New_York', offset: 'UTC-5' },
      { name: t('cityBoston'), nameEn: 'Boston', country: t('countryUSA'), countryEn: 'USA', timezone: 'America/New_York', offset: 'UTC-5' },
      { name: t('cityMiami'), nameEn: 'Miami', country: t('countryUSA'), countryEn: 'USA', timezone: 'America/New_York', offset: 'UTC-5' },
      { name: t('cityDenver'), nameEn: 'Denver', country: t('countryUSA'), countryEn: 'USA', timezone: 'America/Denver', offset: 'UTC-7' },
      { name: t('cityPhoenix'), nameEn: 'Phoenix', country: t('countryUSA'), countryEn: 'USA', timezone: 'America/Phoenix', offset: 'UTC-7' },
      { name: t('cityLasVegas'), nameEn: 'Las Vegas', country: t('countryUSA'), countryEn: 'USA', timezone: 'America/Los_Angeles', offset: 'UTC-8' },
      { name: t('cityHonolulu'), nameEn: 'Honolulu', country: t('countryUSA'), countryEn: 'USA', timezone: 'Pacific/Honolulu', offset: 'UTC-10' },
      
      // 北美 - 加拿大
      { name: t('cityToronto'), nameEn: 'Toronto', country: t('countryCanada'), countryEn: 'Canada', timezone: 'America/Toronto', offset: 'UTC-5' },
      { name: t('cityVancouver'), nameEn: 'Vancouver', country: t('countryCanada'), countryEn: 'Canada', timezone: 'America/Vancouver', offset: 'UTC-8' },
      { name: t('cityMontreal'), nameEn: 'Montreal', country: t('countryCanada'), countryEn: 'Canada', timezone: 'America/Toronto', offset: 'UTC-5' },
      
      // 北美 - 墨西哥
      { name: t('cityMexicoCity'), nameEn: 'Mexico City', country: t('countryMexico'), countryEn: 'Mexico', timezone: 'America/Mexico_City', offset: 'UTC-6' },
      
      // 南美
      { name: t('citySaoPaulo'), nameEn: 'São Paulo', country: t('countryBrazil'), countryEn: 'Brazil', timezone: 'America/Sao_Paulo', offset: 'UTC-3' },
      { name: t('cityRioDeJaneiro'), nameEn: 'Rio de Janeiro', country: t('countryBrazil'), countryEn: 'Brazil', timezone: 'America/Sao_Paulo', offset: 'UTC-3' },
      { name: t('cityBuenosAires'), nameEn: 'Buenos Aires', country: t('countryArgentina'), countryEn: 'Argentina', timezone: 'America/Argentina/Buenos_Aires', offset: 'UTC-3' },
      { name: t('citySantiago'), nameEn: 'Santiago', country: t('countryChile'), countryEn: 'Chile', timezone: 'America/Santiago', offset: 'UTC-3' },
      
      // 大洋洲
      { name: t('citySydney'), nameEn: 'Sydney', country: t('countryAustralia'), countryEn: 'Australia', timezone: 'Australia/Sydney', offset: 'UTC+10' },
      { name: t('cityMelbourne'), nameEn: 'Melbourne', country: t('countryAustralia'), countryEn: 'Australia', timezone: 'Australia/Melbourne', offset: 'UTC+10' },
      { name: t('cityAuckland'), nameEn: 'Auckland', country: t('countryNewZealand'), countryEn: 'New Zealand', timezone: 'Pacific/Auckland', offset: 'UTC+12' },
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
    overlay.querySelector('#citySearchInput')!.addEventListener('input', (e) => {
      this.filterCities((e.target as HTMLInputElement).value)
    })
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) this.close()
    })

    // 使用事件委托处理城市点击
    overlay.querySelector('#cityList')!.addEventListener('click', (e) => {
      const item = (e.target as HTMLElement).closest('.city-picker-item') as HTMLElement
      if (item) {
        const timezone = item.dataset.timezone!
        const label = item.dataset.label!
        this.options.onAdd({
          id: genId('tz'),
          label,
          timezone,
        })
        this.close()
      }
    })

    return overlay
  }

  open(): void {
    this.renderCities()
    this.previouslyFocused = document.activeElement as HTMLElement | null
    this.el.style.display = 'flex'
    if (this.onKeyDown) document.removeEventListener('keydown', this.onKeyDown)
    this.onKeyDown = (e: KeyboardEvent) => {
      const dialog = this.el.querySelector<HTMLElement>('.city-picker-modal')
      if (dialog) handleDialogKeydown(e, dialog, () => this.close())
    }
    document.addEventListener('keydown', this.onKeyDown, true)
    setTimeout(() => {
      const input = this.el.querySelector<HTMLInputElement>('#citySearchInput')
      input?.focus()
    }, 100)
  }

  close(): void {
    this.el.style.display = 'none'
    const input = this.el.querySelector<HTMLInputElement>('#citySearchInput')
    if (input) input.value = ''
    if (this.onKeyDown) {
      document.removeEventListener('keydown', this.onKeyDown, true)
      this.onKeyDown = null
    }
    restoreFocus(this.previouslyFocused)
    this.previouslyFocused = null
  }

  private renderCities(filter = ''): void {
    const cities = this.getCities()
    const list = this.el.querySelector('#cityList') as HTMLElement
    const lowerFilter = filter.toLowerCase()
    
    const filtered = filter
      ? cities.filter(c =>
          c.name.toLowerCase().includes(lowerFilter) ||
          c.nameEn.toLowerCase().includes(lowerFilter) ||
          c.country.toLowerCase().includes(lowerFilter) ||
          c.countryEn.toLowerCase().includes(lowerFilter) ||
          c.timezone.toLowerCase().includes(lowerFilter)
        )
      : cities

    if (filtered.length === 0) {
      list.innerHTML = `<div class="city-picker-empty">${t('worldClockNoResults')}</div>`
      return
    }

    list.innerHTML = filtered.map(city => {
      const offset = city.offset || getDynamicOffset(city.timezone)
      return `
      <button type="button" class="city-picker-item" data-timezone="${escAttr(city.timezone)}" data-label="${escAttr(city.nameEn)}" aria-label="${escAttr(`${city.name}, ${city.country}, ${city.timezone}, ${offset}`)}">
        <div class="city-picker-item-main">
          <span class="city-picker-city">${escHtml(city.name)}</span>
          <span class="city-picker-country">${escHtml(city.country)}</span>
        </div>
        <span class="city-picker-offset">${escHtml(offset)}</span>
      </button>
    `}).join('')
  }

  private filterCities(query: string): void {
    this.renderCities(query)
  }
}
