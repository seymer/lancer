import { t } from '../i18n'
import { getQuoteOfDay, getOnThisDay } from '../data/dailyWisdom'

export interface DailyWisdomWidgetOptions {
  onManage?: () => void
}

export class DailyWisdomWidget {
  private el: HTMLElement
  private onManage?: () => void

  constructor(options?: DailyWisdomWidgetOptions) {
    this.onManage = options?.onManage
    this.el = this.build()
  }

  private build(): HTMLElement {
    const quote = getQuoteOfDay()
    const onThisDay = getOnThisDay()

    const el = document.createElement('div')
    el.className = 'widget-daily-wisdom'
    el.innerHTML = `
      <div class="widget-header">
        <span class="widget-title">// ${t('dailyWisdomTitle')}</span>
        ${this.onManage ? `<button type="button" class="widget-action daily-wisdom-manage" id="dailyWisdomManageBtn">${t('manageQuotes')}</button>` : ''}
      </div>
      <div class="daily-wisdom-quote">
        <p class="daily-wisdom-text">${escapeHtml(quote.text)}</p>
        ${quote.author ? `<p class="daily-wisdom-author">— ${escapeHtml(quote.author)}</p>` : ''}
      </div>
      ${onThisDay ? `
        <div class="daily-wisdom-divider"></div>
        <div class="daily-wisdom-history">
          <span class="daily-wisdom-history-label">${t('onThisDay')}</span>
          <p class="daily-wisdom-history-text">${escapeHtml(onThisDay)}</p>
        </div>
      ` : ''}
    `
    const manageBtn = el.querySelector('#dailyWisdomManageBtn')
    if (manageBtn && this.onManage) {
      manageBtn.addEventListener('click', () => this.onManage!())
    }
    return el
  }

  mount(parent: HTMLElement): void {
    parent.appendChild(this.el)
  }
}

function escapeHtml(str: string): string {
  const div = document.createElement('div')
  div.textContent = str
  return div.innerHTML
}
