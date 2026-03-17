import type { AppData, NavItem } from '../../types'
import { saveData, genId } from '../../store/storage'
import { t } from '../../i18n'
import { ImportModeModal } from '../../components/ImportModeModal'

function sanitizeItem(raw: Partial<NavItem>): NavItem {
  return {
    id: raw.id && typeof raw.id === 'string' ? raw.id : genId(),
    name: typeof raw.name === 'string' ? raw.name : '',
    url: typeof raw.url === 'string' ? raw.url : '',
    desc: typeof raw.desc === 'string' ? raw.desc : '',
    icon: raw.icon && typeof raw.icon === 'object' ? raw.icon : { type: 'remix', value: 'ri-link-line', color: '#4f9cf9' },
    createdAt: typeof raw.createdAt === 'number' ? raw.createdAt : Date.now(),
    faviconSource: raw.faviconSource,
  }
}

export interface DataIODeps {
  getAppData: () => AppData
  setAppData: (data: AppData) => void
  importModeModal: ImportModeModal
  showToast: (msg: string) => void
  onDataChanged: () => void
}

export async function exportData(deps: DataIODeps): Promise<void> {
  const json = JSON.stringify(deps.getAppData(), null, 2)
  const blob = new Blob([json], { type: 'application/json' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = `lancer-backup-${new Date().toISOString().slice(0, 10)}.json`
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  deps.showToast(t('toastExported'))
}

export async function importData(deps: DataIODeps): Promise<void> {
  const mode = await deps.importModeModal.open()
  if (mode === null) return

  const input = document.createElement('input')
  input.type = 'file'
  input.accept = '.json'
  input.addEventListener('change', async () => {
    const file = input.files?.[0]
    if (!file) return
    const text = await file.text()
    try {
      const imported = JSON.parse(text) as Partial<AppData>
      if (!imported.groups || !Array.isArray(imported.groups)) throw new Error('Invalid format')
      const appData = deps.getAppData()

      let newData: AppData
      if (mode === 'overwrite') {
        newData = {
          version: imported.version ?? appData.version,
          settings: { ...appData.settings, ...imported.settings },
          groups: imported.groups.map(g => ({
            id: g.id ?? `g_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            name: g.name ?? '',
            collapsed: g.collapsed ?? false,
            order: g.order ?? 0,
            items: Array.isArray(g.items) ? g.items.map(sanitizeItem) : [],
          })),
        }
      } else {
        const mergedGroups = [...appData.groups]
        for (const g of imported.groups) {
          const name = g.name ?? ''
          const existing = mergedGroups.find(x => x.name === name)
          const items = Array.isArray(g.items) ? g.items.map(sanitizeItem) : []
          if (existing) {
            const existingIds = new Set(existing.items.map(x => x.id))
            for (const it of items) {
              if (!existingIds.has(it.id)) {
                existing.items.push(it)
                existingIds.add(it.id)
              }
            }
          } else {
            mergedGroups.push({
              id: g.id ?? `g_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              name,
              collapsed: g.collapsed ?? false,
              order: g.order ?? mergedGroups.length,
              items: [...items],
            })
          }
        }
        newData = { ...appData, groups: mergedGroups, settings: { ...appData.settings, ...imported.settings } }
      }

      deps.setAppData(newData)
      await saveData(newData)
      deps.onDataChanged()
      deps.showToast(t('toastImported'))
    } catch {
      deps.showToast(t('toastImportFailed'))
    }
  })
  input.click()
}
