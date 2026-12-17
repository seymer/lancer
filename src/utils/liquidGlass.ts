import type { AppSettings } from '../types'

type GlassLevel = Exclude<AppSettings['glassIntensity'], 'off'>

/**
 * Surfaces that receive a real refractive lens edge. Smaller controls only get
 * the tinted/rimmed CSS material, which keeps the number of SVG filters small.
 * Keep this list in sync with the glass surface rules in the stylesheets.
 */
export const GLASS_SURFACE_SELECTOR = [
  '.topbar',
  '.widget-clock',
  '.widget-world-clock',
  '.widget-read-later',
  '.widget-note',
  '.widget-countdown',
  '.widget-daily-wisdom',
  '.widget-bookmark-pick',
  '.widget-focus-dialog',
  '.modal-box',
  '.read-later-select-modal',
  '.settings-panel',
  '.toast.show',
  '.nav-card',
  '.popup-header',
  '.popup-preview:not(.is-invalid)',
  '.popup-action',
  '.popup-select-head',
  '.popup-select-row',
  '.popup-toast.is-visible',
].join(', ')

/** How far the rim bends the backdrop, as a fraction of the surface size. */
const GLASS_STRENGTH: Record<GlassLevel, number> = {
  subtle: 0.026,
  standard: 0.046,
  vivid: 0.072,
}

export function refractionStrength(level: GlassLevel): number {
  return GLASS_STRENGTH[level]
}

/** The offset field is smooth, so large surfaces can use a smaller map. */
const MAX_MAP_SIDE = 320
const MAX_FILTER_CACHE = 96
const SVG_NS = 'http://www.w3.org/2000/svg'

interface RefractionMap {
  href: string
  scale: number
}

interface FilterEntry extends RefractionMap {
  filterId: string
  key: string
}

function smoothstep(a: number, b: number, x: number): number {
  const t = Math.min(Math.max((x - a) / (b - a), 0), 1)
  return t * t * (3 - 2 * t)
}

function sdBox(px: number, py: number, bx: number, by: number): number {
  const dx = Math.abs(px) - bx
  const dy = Math.abs(py) - by
  return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0)
}

/**
 * Bakes a rounded-rect lens into an RG displacement map (R/G = x/y offset
 * around 0.5). Ported from bilalgursen/liquid-glass (MIT) with a tighter
 * edge band so large dialogs keep a crisp rim instead of bending half the pane.
 */
export function createRefractionMap(
  width: number,
  height: number,
  radius: number,
  strength: number,
): RefractionMap | null {
  if (typeof document === 'undefined') return null
  const fullW = Math.max(1, Math.round(width))
  const fullH = Math.max(1, Math.round(height))
  const down = Math.min(1, MAX_MAP_SIDE / Math.max(fullW, fullH))
  const w = Math.max(1, Math.round(fullW * down))
  const h = Math.max(1, Math.round(fullH * down))
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) return null

  const hx = fullW / 2
  const hy = fullH / 2
  const minHalf = Math.min(hx, hy)
  const r = Math.min(radius, minHalf)
  // A fixed bevel band keeps the lens edge consistent across small cards and
  // large dialogs. On a 400px card this bends the outer ~20px.
  const band = Math.min(minHalf, 56)
  const offsets = new Float32Array(w * h * 2)
  let max = 0

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const px = ((x + 0.5) / w) * fullW - hx
      const py = ((y + 0.5) / h) * fullH - hy
      const d = sdBox(px, py, hx - r, hy - r) - r
      const ratio = Math.min(Math.max(1 - Math.abs(d) / band, 0), 1)
      const len = Math.max(Math.hypot(px, py), 0.0001)
      const k = strength * Math.pow(ratio, 8) * smoothstep(1.5, -0.5, d)
      const ox = (-px / len) * k * fullW
      const oy = (-py / len) * k * fullH
      offsets[(y * w + x) * 2] = ox
      offsets[(y * w + x) * 2 + 1] = oy
      max = Math.max(max, Math.abs(ox), Math.abs(oy))
    }
  }

  const scale = Math.max(max * 2, 1)
  const image = ctx.createImageData(w, h)
  for (let i = 0; i < w * h; i++) {
    image.data[i * 4] = Math.round((offsets[i * 2] / scale + 0.5) * 255)
    image.data[i * 4 + 1] = Math.round((offsets[i * 2 + 1] / scale + 0.5) * 255)
    image.data[i * 4 + 2] = 128
    image.data[i * 4 + 3] = 255
  }
  ctx.putImageData(image, 0, 0)
  return { href: canvas.toDataURL('image/png'), scale }
}

let svgRoot: SVGSVGElement | null = null
let filterSeq = 0
const filterCache = new Map<string, FilterEntry>()
const observed = new Set<Element>()
const tracked = new Set<Element>()
let resizeObserver: ResizeObserver | null = null
let initialized = false
let rafId = 0
let litEl: HTMLElement | null = null
let pendingPointer: { x: number; y: number; target: Element | null } | null = null
let pointerRaf = 0

function currentIntensity(): AppSettings['glassIntensity'] {
  const value = document.documentElement.dataset.glass
  return value === 'subtle' || value === 'standard' || value === 'vivid' ? value : 'off'
}

function ensureSvgRoot(): SVGSVGElement {
  if (svgRoot && svgRoot.isConnected) return svgRoot
  const root = document.createElementNS(SVG_NS, 'svg')
  root.id = 'lancer-glass-defs'
  root.setAttribute('aria-hidden', 'true')
  root.setAttribute('focusable', 'false')
  root.style.position = 'absolute'
  root.style.width = '0'
  root.style.height = '0'
  root.style.overflow = 'hidden'
  root.style.pointerEvents = 'none'
  document.body.appendChild(root)
  svgRoot = root
  return root
}

function createFilter(entry: FilterEntry, width: number, height: number): void {
  const root = ensureSvgRoot()
  const filter = document.createElementNS(SVG_NS, 'filter')
  filter.id = entry.filterId
  filter.setAttribute('x', '0')
  filter.setAttribute('y', '0')
  filter.setAttribute('width', String(width))
  filter.setAttribute('height', String(height))
  filter.setAttribute('filterUnits', 'userSpaceOnUse')
  filter.setAttribute('primitiveUnits', 'userSpaceOnUse')
  filter.setAttribute('color-interpolation-filters', 'sRGB')

  const image = document.createElementNS(SVG_NS, 'feImage')
  image.setAttribute('href', entry.href)
  image.setAttribute('x', '0')
  image.setAttribute('y', '0')
  image.setAttribute('width', String(width))
  image.setAttribute('height', String(height))
  image.setAttribute('preserveAspectRatio', 'none')
  image.setAttribute('result', 'map')

  const displace = document.createElementNS(SVG_NS, 'feDisplacementMap')
  displace.setAttribute('in', 'SourceGraphic')
  displace.setAttribute('in2', 'map')
  displace.setAttribute('scale', String(entry.scale))
  displace.setAttribute('xChannelSelector', 'R')
  displace.setAttribute('yChannelSelector', 'G')

  filter.append(image, displace)
  root.appendChild(filter)
}

function filterFor(width: number, height: number, radius: number, strength: number): FilterEntry | null {
  const key = `${width}x${height}x${Math.round(radius)}x${strength}`
  const cached = filterCache.get(key)
  if (cached) {
    // Refresh insertion order for LRU pruning.
    filterCache.delete(key)
    filterCache.set(key, cached)
    return cached
  }
  const map = createRefractionMap(width, height, radius, strength)
  if (!map) return null
  const filterId = `lancer-glass-${++filterSeq}`
  const entry: FilterEntry = { ...map, filterId, key }
  filterCache.set(key, entry)
  createFilter(entry, width, height)
  return entry
}

function pruneFilters(activeKeys: Set<string>): void {
  if (filterCache.size <= MAX_FILTER_CACHE) return
  for (const [key, entry] of filterCache) {
    if (filterCache.size <= MAX_FILTER_CACHE) break
    if (activeKeys.has(key)) continue
    filterCache.delete(key)
    svgRoot?.querySelector(`#${entry.filterId}`)?.remove()
  }
}

function radiusOf(el: Element, width: number, height: number): number {
  const raw = getComputedStyle(el).borderTopLeftRadius
  const value = parseFloat(raw) || 0
  if (raw.trim().endsWith('%')) return (Math.min(width, height) * value) / 100
  return Math.min(value, width / 2, height / 2)
}

function clearElement(el: Element): void {
  const host = el as HTMLElement
  host.style.removeProperty('--glass-url')
  host.removeAttribute('data-glass-refract')
}

function observe(el: Element): void {
  if (observed.has(el)) return
  observed.add(el)
  resizeObserver?.observe(el)
}

function unobserve(el: Element): void {
  if (!observed.delete(el)) return
  resizeObserver?.unobserve(el)
}

function syncNow(): void {
  if (!document.body) return
  const intensity = currentIntensity()
  if (intensity === 'off') {
    for (const el of observed) {
      clearElement(el)
      resizeObserver?.unobserve(el)
    }
    observed.clear()
    tracked.clear()
    clearPointerLight()
    return
  }

  ensureSvgRoot()
  const strength = refractionStrength(intensity as GlassLevel)
  const activeKeys = new Set<string>()

  document.querySelectorAll(GLASS_SURFACE_SELECTOR).forEach(el => {
    observe(el)
    tracked.add(el)
    const host = el as HTMLElement
    // Layout size ignores the modal's open animation transform.
    const width = host.offsetWidth
    const height = host.offsetHeight
    if (width < 2 || height < 2) {
      clearElement(el)
      return
    }
    const radius = radiusOf(el, width, height)
    const entry = filterFor(width, height, radius, strength)
    if (!entry) return
    activeKeys.add(entry.key)
    const url = `url(#${entry.filterId})`
    if (host.style.getPropertyValue('--glass-url') !== url) host.style.setProperty('--glass-url', url)
    host.setAttribute('data-glass-refract', 'true')
  })

  for (const el of [...observed]) {
    if (!el.isConnected) {
      clearElement(el)
      unobserve(el)
      tracked.delete(el)
    }
  }
  pruneFilters(activeKeys)
}

function scheduleSync(): void {
  if (rafId) return
  const run = () => {
    rafId = 0
    syncNow()
  }
  if (typeof requestAnimationFrame === 'function') rafId = requestAnimationFrame(run)
  else rafId = setTimeout(run, 0) as unknown as number
}

function applyPointer(): void {
  pointerRaf = 0
  const pending = pendingPointer
  pendingPointer = null
  if (!pending || currentIntensity() === 'off') return
  const target = (pending.target?.closest?.(GLASS_SURFACE_SELECTOR) ?? null) as HTMLElement | null
  if (target !== litEl) {
    if (litEl) {
      litEl.style.removeProperty('--glass-mx')
      litEl.style.removeProperty('--glass-my')
      litEl.removeAttribute('data-glass-lit')
    }
    litEl = target
    if (litEl) litEl.setAttribute('data-glass-lit', 'true')
  }
  if (!litEl) return
  const rect = litEl.getBoundingClientRect()
  if (rect.width < 1 || rect.height < 1) return
  const x = Math.min(100, Math.max(0, ((pending.x - rect.left) / rect.width) * 100))
  const y = Math.min(100, Math.max(0, ((pending.y - rect.top) / rect.height) * 100))
  litEl.style.setProperty('--glass-mx', `${x.toFixed(1)}%`)
  litEl.style.setProperty('--glass-my', `${y.toFixed(1)}%`)
}

function onPointerMove(e: PointerEvent): void {
  if (currentIntensity() === 'off') return
  pendingPointer = { x: e.clientX, y: e.clientY, target: e.target instanceof Element ? e.target : null }
  if (pointerRaf) return
  if (typeof requestAnimationFrame === 'function') pointerRaf = requestAnimationFrame(applyPointer)
  else pointerRaf = setTimeout(applyPointer, 0) as unknown as number
}

function clearPointerLight(): void {
  pendingPointer = null
  if (!litEl) return
  litEl.style.removeProperty('--glass-mx')
  litEl.style.removeProperty('--glass-my')
  litEl.removeAttribute('data-glass-lit')
  litEl = null
}

function ensureInit(): void {
  if (initialized || typeof document === 'undefined') return
  initialized = true

  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(() => scheduleSync())
  }
  if (typeof MutationObserver !== 'undefined') {
    const attrObserver = new MutationObserver(() => scheduleSync())
    attrObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-glass'] })

    // Only resync when a glass surface itself appears or disappears. Editing
    // text inside a note or a list row must not re-measure every card.
    const touchesGlass = (node: Node): boolean => {
      if (node.nodeType !== 1) return false
      const el = node as Element
      return el.matches(GLASS_SURFACE_SELECTOR) || el.querySelector(GLASS_SURFACE_SELECTOR) !== null
    }
    const bodyObserver = new MutationObserver(records => {
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (touchesGlass(node)) { scheduleSync(); return }
        }
        for (const node of record.removedNodes) {
          if (touchesGlass(node)) { scheduleSync(); return }
        }
      }
    })
    if (document.body) {
      bodyObserver.observe(document.body, { childList: true, subtree: true })
    } else {
      document.addEventListener('DOMContentLoaded', () => {
        bodyObserver.observe(document.body, { childList: true, subtree: true })
        scheduleSync()
      }, { once: true })
    }
  }

  document.addEventListener('pointermove', onPointerMove, { passive: true })
  document.addEventListener('pointerleave', clearPointerLight, true)
  window.addEventListener('scroll', clearPointerLight, { passive: true, capture: true })
}

/** Re-measure surfaces after the glass level or DOM content changes. */
export function refreshLiquidGlass(): void {
  ensureInit()
  scheduleSync()
}
