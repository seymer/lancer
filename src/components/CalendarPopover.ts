import { getLocale, t } from '../i18n'
import { getHolidays } from '../data/holidays'
import type { HolidayLocale } from '../data/holidays'
import type { CalendarNote } from '../types'
import { genId, getCalendarNotes, saveCalendarNotes, subscribeCalendarNotes } from '../store/storage'
import { escHtml, escAttr } from '../utils/escHtml'
import { getTopmostDialog } from './dialogA11y'
import { noteOccursOn, upcomingNotes } from '../utils/reminders'
import { showUndoToast } from '../utils/toast'
import { IMPORT_LIMITS } from '../validation'

export interface CalendarPopoverOptions {
  onToast?: (msg: string) => void
  /** Fired when the popover becomes visible, so the host can acknowledge reminders. */
  onOpen?: () => void
}

function toDateStr(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

const MAX_NOTE_LENGTH = IMPORT_LIMITS.calendarText

/** Map stored offsets back to one of the UI's reminder schemes. */
function remindScheme(days: number[] | undefined): string {
  if (!days?.length) return ''
  const sorted = [...days].sort((a, b) => a - b)
  if (sorted.length === 1 && sorted[0] === 0) return '0'
  if (sorted.length === 2 && sorted[1] === 0 && [1, 3, 7].includes(sorted[0])) return String(sorted[0])
  return 'custom'
}

export class CalendarPopover {
  private el: HTMLElement
  private viewDate: Date
  private holidays: [string, string][] = []
  private notes: CalendarNote[] = []
  private selectedDate = toDateStr(new Date())
  private editingNoteId: string | null = null
  private options: CalendarPopoverOptions | null = null
  private onClickOutside: ((e: MouseEvent) => void) | null = null
  private onKeyDown: ((e: KeyboardEvent) => void) | null = null
  private triggerElement: HTMLElement | null = null
  private unsubscribeStorage: () => void = () => { }

  constructor(options?: CalendarPopoverOptions) {
    this.options = options ?? null
    this.viewDate = new Date()
    this.el = this.build()
    document.body.appendChild(this.el)
    this.unsubscribeStorage = subscribeCalendarNotes(() => { void this.loadNotes() })
  }

  private build(): HTMLElement {
    const el = document.createElement('div')
    el.className = 'calendar-popover'
    el.setAttribute('role', 'dialog')
    el.setAttribute('aria-label', t('openCalendar'))
    el.addEventListener('click', e => e.stopPropagation())
    return el
  }

  private async loadNotes(): Promise<void> {
    const notes = await getCalendarNotes()
    if (JSON.stringify(notes) === JSON.stringify(this.notes)) return
    this.notes = notes
    if (this.el.classList.contains('visible')) this.render()
  }

  /** Mutate in place so storage.ts keeps the merge origin attached to the array. */
  private replaceNotes(next: CalendarNote[]): void {
    this.notes.splice(0, this.notes.length, ...next)
  }

  private notesFor(date: string): CalendarNote[] {
    return this.notes.filter(n => noteOccursOn(n, date))
  }

  private canAdd(date: string): boolean {
    return date >= toDateStr(new Date())
  }

  private render(): void {
    const focusKey = this.captureFocusKey()
    const year = this.viewDate.getFullYear()
    const month = this.viewDate.getMonth()
    const today = new Date()
    const locale = getLocale()
    const monthName = new Intl.DateTimeFormat(locale, { year: 'numeric', month: 'long' }).format(this.viewDate)

    const weekdays = Array.from({ length: 7 }, (_, i) => {
      const d = new Date(2024, 0, i + 1) // 2024-01-01 is Monday
      return new Intl.DateTimeFormat(locale, { weekday: 'narrow' }).format(d)
    })

    const firstDay = new Date(year, month, 1).getDay()
    const offset = (firstDay + 6) % 7
    const daysInMonth = new Date(year, month + 1, 0).getDate()

    const monthStr = `${year}-${String(month + 1).padStart(2, '0')}`
    const holidayMap = new Map<number, string>()
    for (const [date, name] of this.holidays) {
      if (date.startsWith(monthStr)) {
        const day = parseInt(date.slice(8), 10)
        const existing = holidayMap.get(day)
        holidayMap.set(day, existing ? `${existing}\n${name}` : name)
      }
    }

    const noteDates = new Set<string>()
    for (let d = 1; d <= daysInMonth; d++) {
      const dateStr = `${monthStr}-${String(d).padStart(2, '0')}`
      if (this.notesFor(dateStr).length > 0) noteDates.add(dateStr)
    }
    let cells = ''
    for (let i = 0; i < offset; i++) cells += '<span class="cal-day cal-empty"></span>'
    for (let d = 1; d <= daysInMonth; d++) {
      const dateStr = `${monthStr}-${String(d).padStart(2, '0')}`
      const isToday = d === today.getDate() && month === today.getMonth() && year === today.getFullYear()
      const holiday = holidayMap.get(d)
      const cls = [
        'cal-day',
        isToday ? 'cal-today' : '',
        holiday ? 'cal-holiday' : '',
        noteDates.has(dateStr) ? 'cal-has-note' : '',
        this.selectedDate === dateStr ? 'cal-selected' : '',
      ].filter(Boolean).join(' ')
      const title = holiday ? ` title="${escAttr(holiday)}"` : ''
      const isSelected = this.selectedDate === dateStr
      const dateLabel = new Intl.DateTimeFormat(locale, { year: 'numeric', month: 'long', day: 'numeric' }).format(new Date(year, month, d))
      const labelParts = [dateLabel]
      if (holiday) labelParts.push(holiday.replace(/\n/g, ', '))
      const dayNotes = this.notesFor(dateStr).length
      if (dayNotes > 0) labelParts.push(`${t('calNoteTitle')}: ${dayNotes}`)
      if (isToday) labelParts.push(t('calNoteToday'))
      cells += `<button type="button" class="${cls}" data-date="${dateStr}"${title} aria-label="${escAttr(labelParts.join(', '))}" aria-pressed="${isSelected}">${d}</button>`
    }

    this.el.innerHTML = `
      <div class="cal-header">
        <button type="button" class="cal-nav" id="calPrev" aria-label="${escAttr(t('calPrevMonth'))}"><i class="ri-arrow-left-s-line"></i></button>
        <span class="cal-month">${monthName}</span>
        <button type="button" class="cal-nav" id="calNext" aria-label="${escAttr(t('calNextMonth'))}"><i class="ri-arrow-right-s-line"></i></button>
      </div>
      <div class="cal-weekdays">${weekdays.map(w => `<span>${w}</span>`).join('')}</div>
      <div class="cal-grid">${cells}</div>
      ${this.renderNotesSection()}
      ${this.renderUpcomingSection()}
    `

    this.el.querySelector('#calPrev')!.addEventListener('click', () => {
      this.viewDate = new Date(this.viewDate.getFullYear(), this.viewDate.getMonth() - 1, 1)
      this.render()
    })
    this.el.querySelector('#calNext')!.addEventListener('click', () => {
      this.viewDate = new Date(this.viewDate.getFullYear(), this.viewDate.getMonth() + 1, 1)
      this.render()
    })
    this.el.querySelectorAll<HTMLElement>('.cal-day[data-date]').forEach(cell => {
      cell.addEventListener('click', () => {
        this.selectedDate = cell.dataset.date!
        this.render()
      })
    })
    this.el.querySelector('#calNoteAdd')?.addEventListener('click', () => this.addNote())
    this.el.querySelector<HTMLTextAreaElement>('#calNoteInput')?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault()
        this.addNote()
      }
    })
    this.el.querySelectorAll<HTMLElement>('.cal-note-del').forEach(btn => {
      btn.addEventListener('click', () => { void this.deleteNote(btn.dataset.id!) })
    })
    this.el.querySelectorAll<HTMLElement>('.cal-note-edit').forEach(edit => {
      const wrap = edit.closest<HTMLElement>('.cal-note-wrap')!
      const note = this.notes.find(n => n.id === wrap.dataset.id)
      if (!note) return
      edit.querySelector<HTMLSelectElement>('[data-role="remind"]')!.value = remindScheme(note.remindDays)
      edit.querySelector<HTMLSelectElement>('[data-role="repeat"]')!.value = note.recurring ?? ''
    })
    this.el.querySelectorAll<HTMLElement>('.cal-note-remind-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.id!
        const wrap = btn.closest<HTMLElement>('.cal-note-wrap')!
        const edit = wrap.querySelector<HTMLElement>('.cal-note-edit')!
        const opening = edit.hidden
        this.el.querySelectorAll<HTMLElement>('.cal-note-edit').forEach(e => { e.hidden = true })
        edit.hidden = !opening
        this.editingNoteId = opening ? id : null
      })
    })
    this.el.querySelectorAll<HTMLElement>('.cal-note-edit').forEach(edit => {
      const id = edit.closest<HTMLElement>('.cal-note-wrap')!.dataset.id!
      edit.querySelector('[data-role="cancel"]')!.addEventListener('click', () => {
        edit.hidden = true
        if (this.editingNoteId === id) this.editingNoteId = null
      })
      edit.querySelector('[data-role="save"]')!.addEventListener('click', () => this.saveNoteEdit(id, edit))
    })
    this.el.querySelectorAll<HTMLElement>('.cal-upcoming-item').forEach(btn => {
      btn.addEventListener('click', () => {
        const date = btn.dataset.date!
        this.selectedDate = date
        const [y, m] = date.split('-').map(Number)
        this.viewDate = new Date(y, m - 1, 1)
        this.render()
      })
    })

    this.restoreFocusKey(focusKey)
  }

  private captureFocusKey(): { id?: string; date?: string; noteId?: string } | null {
    const active = document.activeElement as HTMLElement | null
    if (!active || !this.el.contains(active)) return null
    return {
      id: active.id || undefined,
      date: active.dataset.date,
      noteId: active.closest<HTMLElement>('.cal-note-wrap')?.dataset.id,
    }
  }

  private restoreFocusKey(key: { id?: string; date?: string; noteId?: string } | null): void {
    if (!key) return
    let target: HTMLElement | null = null
    if (key.id) target = this.el.querySelector<HTMLElement>(`#${CSS.escape(key.id)}`)
    if (!target && key.date) target = this.el.querySelector<HTMLElement>(`.cal-day[data-date="${CSS.escape(key.date)}"]`)
    if (!target && key.noteId) target = this.el.querySelector<HTMLElement>(`.cal-note-wrap[data-id="${CSS.escape(key.noteId)}"] .cal-note-remind-btn`)
    if (target && !target.hasAttribute('disabled')) target.focus()
  }

  private renderNotesSection(): string {
    const selected = this.selectedDate
    const [y, m, d] = selected.split('-').map(Number)
    const label = new Intl.DateTimeFormat(getLocale(), { month: 'long', day: 'numeric' }).format(new Date(y, m - 1, d))
    const notes = this.notesFor(selected)
    const canAdd = this.canAdd(selected)

    const items = notes.length
      ? notes.map(note => `
        <div class="cal-note-wrap" data-id="${escAttr(note.id)}">
          <div class="cal-note-item">
            <span class="cal-note-text">${escHtml(note.text)}</span>
            <button type="button" class="cal-note-remind-btn ${note.remindDays?.length ? 'is-active' : ''}" data-id="${escAttr(note.id)}" aria-label="${escAttr(`${t('calNoteRemindSettings')}: ${note.text}`)}"><i class="ri-alarm-line" aria-hidden="true"></i></button>
            <button type="button" class="cal-note-del" data-id="${escAttr(note.id)}" aria-label="${escAttr(`${t('delete')}: ${note.text}`)}"><i class="ri-close-line" aria-hidden="true"></i></button>
          </div>
          ${this.renderNoteEdit(note.id === this.editingNoteId)}
        </div>`).join('')
      : `<p class="cal-note-empty">${t('calNoteEmpty')}</p>`

    const input = canAdd
      ? `<textarea class="cal-note-input" id="calNoteInput" maxlength="${MAX_NOTE_LENGTH}" placeholder="${t('calNotePlaceholder')}"></textarea>`
      : `<p class="cal-note-past">${t('calNotePastHint')}</p>`

    return `
      <div class="cal-notes">
        <div class="cal-notes-head">
          <span class="cal-notes-title">${label} · ${t('calNoteTitle')}</span>
          ${canAdd ? `<button type="button" class="cal-note-add" id="calNoteAdd">${t('add')}</button>` : ''}
        </div>
        <div class="cal-note-list">${items}</div>
        ${input}
      </div>
    `
  }

  private renderNoteEdit(expanded: boolean): string {
    const schemeOptions = [
      `<option value="">${t('calNoteRemindNone')}</option>`,
      `<option value="0">${t('calNoteRemindToday')}</option>`,
      ...[1, 3, 7].map(n => `<option value="${n}">${t('calNoteRemindLeadAndDay', { count: String(n) })}</option>`),
      `<option value="custom" hidden>${escHtml(t('calNoteRemind'))}</option>`,
    ].join('')
    const repeatOptions = [
      `<option value="">${t('calNoteRepeatNone')}</option>`,
      `<option value="weekly">${t('calNoteRepeatWeekly')}</option>`,
      `<option value="monthly">${t('calNoteRepeatMonthly')}</option>`,
      `<option value="yearly">${t('calNoteRecurring')}</option>`,
    ].join('')
    return `
      <div class="cal-note-edit" ${expanded ? '' : 'hidden'}>
        <div class="cal-note-edit-row">
          <label><span>${t('calNoteRemind')}</span><select data-role="remind">${schemeOptions}</select></label>
          <label><span>${t('calNoteRepeat')}</span><select data-role="repeat">${repeatOptions}</select></label>
        </div>
        <div class="cal-note-edit-actions">
          <button type="button" class="cal-note-edit-btn" data-role="cancel">${t('cancel')}</button>
          <button type="button" class="cal-note-edit-btn cal-note-edit-save" data-role="save">${t('save')}</button>
        </div>
      </div>`
  }

  private saveNoteEdit(id: string, edit: HTMLElement): void {
    const note = this.notes.find(n => n.id === id)
    if (!note) return
    const scheme = edit.querySelector<HTMLSelectElement>('[data-role="remind"]')?.value ?? ''
    const repeat = edit.querySelector<HTMLSelectElement>('[data-role="repeat"]')?.value ?? ''
    // Imported notes can carry combinations the four preset schemes cannot
    // express; leaving the hidden `custom` choice untouched preserves them.
    if (scheme !== 'custom') {
      note.remindDays = scheme === '' ? [] : scheme === '0' ? [0] : [Number(scheme), 0]
    }
    if (repeat === 'weekly' || repeat === 'monthly' || repeat === 'yearly') note.recurring = repeat
    else delete note.recurring
    edit.hidden = true
    if (this.editingNoteId === id) this.editingNoteId = null
    const wrap = edit.closest<HTMLElement>('.cal-note-wrap')
    wrap?.querySelector('.cal-note-remind-btn')?.classList.toggle('is-active', !!note.remindDays?.length)
    void saveCalendarNotes(this.notes)
  }

  private renderUpcomingSection(): string {
    const upcoming = upcomingNotes(this.notes, 7)
    if (upcoming.length === 0) return ''
    const items = upcoming.slice(0, 8).map(o => {
      const when = o.daysUntil === 0 ? t('calNoteToday') : t('calNoteInDays', { count: String(o.daysUntil) })
      return `<button type="button" class="cal-upcoming-item" data-date="${escAttr(o.date)}">
        <span class="cal-upcoming-date">${escHtml(o.date.slice(5))}</span>
        <span class="cal-upcoming-text">${escHtml(o.note.text)}</span>
        <span class="cal-upcoming-when">${when}</span>
      </button>`
    }).join('')
    return `<div class="cal-upcoming"><div class="cal-upcoming-head">${t('calNoteUpcoming')}</div><div class="cal-upcoming-list">${items}</div></div>`
  }

  private async addNote(): Promise<void> {
    const input = this.el.querySelector<HTMLTextAreaElement>('#calNoteInput')
    const text = (input?.value ?? '').trim()
    if (!text || !this.canAdd(this.selectedDate)) return
    this.notes.push({ id: genId(), date: this.selectedDate, text: text.slice(0, MAX_NOTE_LENGTH), createdAt: Date.now(), remindDays: [1, 0] })
    await saveCalendarNotes(this.notes)
    this.render()
    this.options?.onToast?.(t('calNoteAdded'))
  }

  private async deleteNote(id: string): Promise<void> {
    const note = this.notes.find(n => n.id === id)
    if (!note) return
    const originalIndex = this.notes.indexOf(note)
    this.replaceNotes(this.notes.filter(n => n.id !== id))
    await saveCalendarNotes(this.notes)
    this.render()
    const message = t('calNoteDeleted')
    this.options?.onToast?.(message)
    showUndoToast(message, async () => {
      if (this.notes.some(item => item.id === id)) return
      const restored = [...this.notes]
      restored.splice(Math.min(originalIndex, restored.length), 0, note)
      this.replaceNotes(restored)
      await saveCalendarNotes(this.notes)
      this.render()
    })
  }

  /** Open the popover focused on a specific date (used by notification clicks). */
  openAt(date: string): void {
    this.selectedDate = date
    const [y, m] = date.split('-').map(Number)
    this.viewDate = new Date(y, m - 1, 1)
    this.holidays = getHolidays(getLocale() as HolidayLocale)
    void this.loadNotes()
    this.render()
    const anchor = document.getElementById('dateMini')
    if (!anchor || this.el.classList.contains('visible')) return
    const rect = anchor.getBoundingClientRect()
    // Viewport flip: open upward when there is not enough room below.
    const popover = this.el.getBoundingClientRect()
    const above = rect.bottom + 8 + popover.height > window.innerHeight - 8 && rect.top > popover.height
    this.el.style.top = above ? `${rect.top - popover.height - 8}px` : `${rect.bottom + 8}px`
    this.el.style.right = `${Math.max(8, window.innerWidth - rect.right)}px`
    this.el.classList.add('visible')
    this.options?.onOpen?.()
    this.registerDismissHandlers(anchor)
    requestAnimationFrame(() => {
      this.el.querySelector<HTMLElement>(`.cal-day[data-date="${CSS.escape(date)}"]`)?.focus()
    })
  }

  toggle(anchor: HTMLElement): void {
    if (this.el.classList.contains('visible')) {
      this.close()
      return
    }
    this.viewDate = new Date()
    this.selectedDate = toDateStr(new Date())
    this.holidays = getHolidays(getLocale() as HolidayLocale)
    void this.loadNotes()
    this.render()

    const rect = anchor.getBoundingClientRect()
    this.triggerElement = anchor
    // Viewport flip: open upward when there is not enough room below.
    const popover = this.el.getBoundingClientRect()
    const above = rect.bottom + 8 + popover.height > window.innerHeight - 8 && rect.top > popover.height
    this.el.style.top = above ? `${rect.top - popover.height - 8}px` : `${rect.bottom + 8}px`
    this.el.style.right = `${Math.max(8, window.innerWidth - rect.right)}px`
    this.el.classList.add('visible')
    this.options?.onOpen?.()
    this.registerDismissHandlers(anchor)
    requestAnimationFrame(() => {
      this.el.querySelector<HTMLElement>('.cal-day.cal-selected, .cal-day.cal-today, .cal-day:not(.cal-empty)')?.focus()
    })
  }

  /** Shared Escape / outside-click lifecycle for toggle() and openAt(). */
  private registerDismissHandlers(anchor: HTMLElement): void {
    if (this.onKeyDown) document.removeEventListener('keydown', this.onKeyDown)
    if (this.onClickOutside) document.removeEventListener('click', this.onClickOutside)
    this.triggerElement = anchor

    this.onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || getTopmostDialog()) return
      e.preventDefault()
      this.close()
    }
    document.addEventListener('keydown', this.onKeyDown)

    this.onClickOutside = (e: MouseEvent) => {
      const target = e.target as Element
      if (this.el.contains(target) || anchor.contains(target)) return
      // Confirm dialogs and other modals live outside this popover — clicking
      // them must not dismiss the calendar.
      if (target.closest?.('.modal-overlay, .read-later-select-overlay')) return
      this.close()
    }
    setTimeout(() => {
      if (this.onClickOutside) document.addEventListener('click', this.onClickOutside)
    }, 0)
  }

  private close(): void {
    this.el.classList.remove('visible')
    if (this.onClickOutside) {
      document.removeEventListener('click', this.onClickOutside)
      this.onClickOutside = null
    }
    if (this.onKeyDown) {
      document.removeEventListener('keydown', this.onKeyDown)
      this.onKeyDown = null
    }
    this.triggerElement?.focus()
    this.triggerElement = null
  }

  destroy(): void {
    this.close()
    this.unsubscribeStorage()
  }
}
