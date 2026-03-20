import { t } from '../i18n'
import { escHtml } from '../utils/escHtml'
import { genId } from '../store/storage'
import type { TimezoneConfig } from '../types'

interface City {
  name: string
  nameEn: string
  country: string
  countryEn: string
  timezone: string
  offset: string
}

export interface CityPickerModalOptions {
  onAdd: (config: TimezoneConfig) => void
}

export class CityPickerModal {
  private el: HTMLElement
  private options: CityPickerModalOptions

  constructor(options: CityPickerModalOptions) {
    this.options = options
    this.el = this.build()
    document.body.appendChild(this.el)
  }

  private getCities(): City[] {
    // 常用城市列表 - 在调用时获取翻译
    return [
      { name: t('cityBeijing'), nameEn: 'Beijing', country: t('countryChina'), countryEn: 'China', timezone: 'Asia/Shanghai', offset: 'UTC+8' },
      { name: t('cityShanghai'), nameEn: 'Shanghai', country: t('countryChina'), countryEn: 'China', timezone: 'Asia/Shanghai', offset: 'UTC+8' },
      { name: t('cityHongKong'), nameEn: 'Hong Kong', country: t('countryChina'), countryEn: 'China', timezone: 'Asia/Hong_Kong', offset: 'UTC+8' },
      { name: t('cityTaipei'), nameEn: 'Taipei', country: t('countryTaiwan'), countryEn: 'Taiwan', timezone: 'Asia/Taipei', offset: 'UTC+8' },
      { name: t('cityTokyo'), nameEn: 'Tokyo', country: t('countryJapan'), countryEn: 'Japan', timezone: 'Asia/Tokyo', offset: 'UTC+9' },
      { name: t('citySeoul'), nameEn: 'Seoul', country: t('countryKorea'), countryEn: 'South Korea', timezone: 'Asia/Seoul', offset: 'UTC+9' },
      { name: t('citySingapore'), nameEn: 'Singapore', country: t('countrySingapore'), countryEn: 'Singapore', timezone: 'Asia/Singapore', offset: 'UTC+8' },
      { name: t('cityBangkok'), nameEn: 'Bangkok', country: t('countryThailand'), countryEn: 'Thailand', timezone: 'Asia/Bangkok', offset: 'UTC+7' },
      { name: t('cityDubai'), nameEn: 'Dubai', country: t('countryUAE'), countryEn: 'UAE', timezone: 'Asia/Dubai', offset: 'UTC+4' },
      { name: t('cityMoscow'), nameEn: 'Moscow', country: t('countryRussia'), countryEn: 'Russia', timezone: 'Europe/Moscow', offset: 'UTC+3' },
      { name: t('cityIstanbul'), nameEn: 'Istanbul', country: t('countryTurkey'), countryEn: 'Turkey', timezone: 'Europe/Istanbul', offset: 'UTC+3' },
      { name: t('cityParis'), nameEn: 'Paris', country: t('countryFrance'), countryEn: 'France', timezone: 'Europe/Paris', offset: 'UTC+1' },
      { name: t('cityLondon'), nameEn: 'London', country: t('countryUK'), countryEn: 'UK', timezone: 'Europe/London', offset: 'UTC+0' },
      { name: t('cityBerlin'), nameEn: 'Berlin', country: t('countryGermany'), countryEn: 'Germany', timezone: 'Europe/Berlin', offset: 'UTC+1' },
      { name: t('cityRome'), nameEn: 'Rome', country: t('countryItaly'), countryEn: 'Italy', timezone: 'Europe/Rome', offset: 'UTC+1' },
      { name: t('cityNewYork'), nameEn: 'New York', country: t('countryUSA'), countryEn: 'USA', timezone: 'America/New_York', offset: 'UTC-5' },
      { name: t('cityLosAngeles'), nameEn: 'Los Angeles', country: t('countryUSA'), countryEn: 'USA', timezone: 'America/Los_Angeles', offset: 'UTC-8' },
      { name: t('cityChicago'), nameEn: 'Chicago', country: t('countryUSA'), countryEn: 'USA', timezone: 'America/Chicago', offset: 'UTC-6' },
      { name: t('citySanFrancisco'), nameEn: 'San Francisco', country: t('countryUSA'), countryEn: 'USA', timezone: 'America/Los_Angeles', offset: 'UTC-8' },
      { name: t('citySeattle'), nameEn: 'Seattle', country: t('countryUSA'), countryEn: 'USA', timezone: 'America/Los_Angeles', offset: 'UTC-8' },
      { name: t('cityToronto'), nameEn: 'Toronto', country: t('countryCanada'), countryEn: 'Canada', timezone: 'America/Toronto', offset: 'UTC-5' },
      { name: t('cityVancouver'), nameEn: 'Vancouver', country: t('countryCanada'), countryEn: 'Canada', timezone: 'America/Vancouver', offset: 'UTC-8' },
      { name: t('cityMexicoCity'), nameEn: 'Mexico City', country: t('countryMexico'), countryEn: 'Mexico', timezone: 'America/Mexico_City', offset: 'UTC-6' },
      { name: t('citySaoPaulo'), nameEn: 'São Paulo', country: t('countryBrazil'), countryEn: 'Brazil', timezone: 'America/Sao_Paulo', offset: 'UTC-3' },
      { name: t('cityBuenosAires'), nameEn: 'Buenos Aires', country: t('countryArgentina'), countryEn: 'Argentina', timezone: 'America/Argentina/Buenos_Aires', offset: 'UTC-3' },
      { name: t('citySydney'), nameEn: 'Sydney', country: t('countryAustralia'), countryEn: 'Australia', timezone: 'Australia/Sydney', offset: 'UTC+10' },
      { name: t('cityMelbourne'), nameEn: 'Melbourne', country: t('countryAustralia'), countryEn: 'Australia', timezone: 'Australia/Melbourne', offset: 'UTC+10' },
      { name: t('cityAuckland'), nameEn: 'Auckland', country: t('countryNewZealand'), countryEn: 'New Zealand', timezone: 'Pacific/Auckland', offset: 'UTC+12' },
    ]
  }

  private build(): HTMLElement {
    const overlay = document.createElement('div')
    overlay.className = 'modal-overlay'

    overlay.innerHTML = `
      <div class="modal-box city-picker-modal">
        <div class="modal-header">
          <h3>${t('worldClockAddCity')}</h3>
          <button type="button" class="modal-close" id="cityPickerClose">
            <i class="ri-close-line"></i>
          </button>
        </div>
        <div class="modal-body">
          <div class="city-picker-search">
            <i class="ri-search-line"></i>
            <input type="text" id="citySearchInput" placeholder="${t('worldClockSearchCity')}" />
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
    this.el.style.display = 'flex'
    setTimeout(() => {
      const input = this.el.querySelector<HTMLInputElement>('#citySearchInput')
      input?.focus()
    }, 100)
  }

  close(): void {
    this.el.style.display = 'none'
    const input = this.el.querySelector<HTMLInputElement>('#citySearchInput')
    if (input) input.value = ''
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

    list.innerHTML = filtered.map(city => `
      <div class="city-picker-item" data-timezone="${escHtml(city.timezone)}" data-label="${escHtml(city.nameEn)}">
        <div class="city-picker-item-main">
          <span class="city-picker-city">${escHtml(city.name)}</span>
          <span class="city-picker-country">${escHtml(city.country)}</span>
        </div>
        <span class="city-picker-offset">${escHtml(city.offset)}</span>
      </div>
    `).join('')
  }

  private filterCities(query: string): void {
    this.renderCities(query)
  }
}
