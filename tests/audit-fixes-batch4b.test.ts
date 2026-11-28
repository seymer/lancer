import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { AppSettings } from '../src/types'
import { AddCardModal } from '../src/components/AddCardModal'
import { GroupModal } from '../src/components/GroupModal'
import { QuickLinkModal } from '../src/components/QuickLinkModal'
import { initLocale } from '../src/i18n'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const workspaceSource = readFileSync(join(root, 'src/components/WorkspaceModal.ts'), 'utf8')
const popupSource = readFileSync(join(root, 'src/pages/popup/popup.ts'), 'utf8')
const popupCss = readFileSync(join(root, 'src/pages/popup/popup.css'), 'utf8')

function settings(): AppSettings {
  return { iconStyle: 'line' } as AppSettings
}

describe('visible form validation', () => {
  beforeEach(async () => {
    document.body.innerHTML = ''
    await initLocale('en')
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('announces an empty group name and returns focus to the field', async () => {
    const modal = new GroupModal()
    const pending = modal.open('add')
    const input = document.querySelector<HTMLInputElement>('#groupNameInput')!
    input.value = '   '

    document.querySelector('#groupModalOkBtn')!.dispatchEvent(new MouseEvent('click', { bubbles: true }))

    const error = document.querySelector<HTMLElement>('#groupModalError')!
    expect(input.getAttribute('aria-invalid')).toBe('true')
    expect(error.hidden).toBe(false)
    expect(error.textContent).toBe('Please enter a name')
    expect(document.activeElement).toBe(input)

    document.querySelector('#groupModalCancelBtn')!.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await expect(pending).resolves.toBeNull()
  })

  it('announces empty quick-link fields and focuses the invalid field', async () => {
    const modal = new QuickLinkModal()
    const pending = modal.open()
    const name = document.querySelector<HTMLInputElement>('#quickLinkName')!
    const url = document.querySelector<HTMLInputElement>('#quickLinkUrl')!
    const error = document.querySelector<HTMLElement>('#quickLinkModalError')!

    document.querySelector('#quickLinkSaveBtn')!.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(error.textContent).toBe('Please enter a name')
    expect(name.getAttribute('aria-invalid')).toBe('true')
    expect(document.activeElement).toBe(name)

    name.value = 'Docs'
    name.dispatchEvent(new Event('input', { bubbles: true }))
    document.querySelector('#quickLinkSaveBtn')!.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(error.textContent).toBe('Please enter a URL')
    expect(url.getAttribute('aria-invalid')).toBe('true')
    expect(document.activeElement).toBe(url)

    document.querySelector('#quickLinkCancelBtn')!.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await expect(pending).resolves.toBeNull()
  })

  it('announces card name, URL and favicon domain errors with field focus', async () => {
    const modal = new AddCardModal(() => settings())
    const pending = modal.open('add')
    const name = document.querySelector<HTMLInputElement>('#cardNameInput')!
    const url = document.querySelector<HTMLInputElement>('#cardUrlInput')!
    const domain = document.querySelector<HTMLInputElement>('#cardFaviconDomainInput')!
    const save = () => document.querySelector('#modalSaveBtn')!.dispatchEvent(new MouseEvent('click', { bubbles: true }))

    save()
    expect(document.querySelector('#cardNameError')!.textContent).toBe('Please enter a name')
    expect(name.getAttribute('aria-invalid')).toBe('true')
    expect(document.activeElement).toBe(name)

    name.value = 'Example'
    name.dispatchEvent(new Event('input', { bubbles: true }))
    url.value = 'javascript:alert(1)'
    url.dispatchEvent(new Event('input', { bubbles: true }))
    save()
    expect(document.querySelector('#cardUrlError')!.textContent).toBe('Please enter a valid URL')
    expect(url.getAttribute('aria-invalid')).toBe('true')
    expect(document.activeElement).toBe(url)

    url.value = 'https://example.com'
    url.dispatchEvent(new Event('input', { bubbles: true }))
    domain.value = 'bad domain'
    domain.dispatchEvent(new Event('input', { bubbles: true }))
    save()
    expect(document.querySelector('#cardFaviconDomainError')!.textContent).toBe('Please enter a valid domain')
    expect(domain.getAttribute('aria-invalid')).toBe('true')
    expect(document.activeElement).toBe(domain)

    domain.value = ''
    domain.dispatchEvent(new Event('input', { bubbles: true }))
    save()
    const result = await pending
    expect(result?.name).toBe('Example')
    expect(result?.url).toBe('https://example.com')
  })
})

describe('workspace dialog a11y details', () => {
  it('describes the delete dialog and restores focus after rename and delete', () => {
    expect(workspaceSource).toContain("setAttribute('aria-describedby', 'workspaceDeleteDesc')")
    expect(workspaceSource).toContain('id="workspaceDeleteDesc"')
    expect(workspaceSource).toContain("this.focusManageAction('btn-rename', workspace.id)")
    expect(workspaceSource).toContain("this.focusManageAction('btn-create-workspace')")
    expect(workspaceSource).toContain("t('workspace.nameRequired')")
  })
})

describe('popup checkbox semantics', () => {
  it('uses a native checkbox instead of nesting a button inside a checkbox row', () => {
    expect(popupSource).not.toContain("li.setAttribute('role', 'checkbox')")
    expect(popupSource).not.toContain("li.setAttribute('aria-checked'")
    expect(popupSource).toContain('<input type="checkbox" class="popup-select-checkbox">')
    expect(popupSource).toContain("checkbox.setAttribute('aria-label', `${t('popupSelectTabs')}: ${tab.title}`)")
    expect(popupSource).toContain("checkbox.addEventListener('change', () => toggleGroup(group, li))")
    expect(popupSource).toContain("if (checkbox) checkbox.checked = checked")
    expect(popupSource).toContain("if (checkbox) checkbox.checked = true")
  })

  it('restores focus to the same checkbox or title button after a rerender', () => {
    expect(popupSource).toContain("active?.classList.contains('popup-select-checkbox')")
    expect(popupSource).toContain("active?.classList.contains('popup-select-row-title')")
    expect(popupSource).toContain("focusedControl === 'title' ? '.popup-select-row-title' : '.popup-select-checkbox'")
  })

  it('keeps a 44px hit area and a visible focus ring for the checkbox', () => {
    expect(popupCss).toMatch(/\.popup-select-checkbox\s*\{[^}]*inset: -15px/s)
    expect(popupCss).toContain('.popup-select-checkbox:focus-visible + .popup-select-cb')
    expect(popupCss).toContain('.popup-select-cb')
    expect(popupCss).toContain('pointer-events: none')
  })
})
