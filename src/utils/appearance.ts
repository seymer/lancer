import type { AppSettings } from '../types'
import { refreshLiquidGlass } from './liquidGlass'

export type GlassIntensity = AppSettings['glassIntensity']
export const GLASS_INTENSITIES: GlassIntensity[] = ['off', 'subtle', 'standard', 'vivid']

/**
 * Mirror the chosen material strength onto <html> for CSS and into the
 * synchronous theme-init script so the next page opens without a flash.
 */
export function applyGlassIntensity(intensity: GlassIntensity): void {
  document.documentElement.dataset.glass = intensity
  try { localStorage.setItem('lancer:glass', intensity) } catch { /* private mode */ }
  refreshLiquidGlass()
}
