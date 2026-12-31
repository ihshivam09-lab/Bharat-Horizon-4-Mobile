export type ControlMode = 'touch' | 'tilt' | 'wheel'
export type GraphicsQuality = 'low' | 'medium' | 'high'

export interface GameSettings {
  controls: ControlMode
  graphics: GraphicsQuality
  volume: number
}

const SETTINGS_KEY = 'bharat-horizon-settings-v1'
const PAINT_KEY = 'bharat-horizon-car-paint-v1'

const DEFAULT_SETTINGS: GameSettings = {
  controls: 'touch',
  graphics: 'medium',
  volume: 100
}

export const PAINT_SWATCHES = [
  { id: 'default', name: 'Factory', hex: '' },
  { id: 'saffron', name: 'Saffron', hex: '#ff6b1a' },
  { id: 'cobalt', name: 'Cobalt', hex: '#1b6ef3' },
  { id: 'crimson', name: 'Crimson', hex: '#d91e36' },
  { id: 'emerald', name: 'Emerald', hex: '#129456' },
  { id: 'pearl', name: 'Pearl', hex: '#eef3f7' },
  { id: 'obsidian', name: 'Obsidian', hex: '#171c22' },
  { id: 'gold', name: 'Gold', hex: '#f4b41a' }
] as const

export function getSelectedPaint(): string {
  try {
    return localStorage.getItem(PAINT_KEY) ?? ''
  } catch {
    return ''
  }
}

export function setSelectedPaint(hex: string) {
  try {
    localStorage.setItem(PAINT_KEY, hex)
  } catch {}
  window.dispatchEvent(new CustomEvent('bh-paint-changed', { detail: hex }))
}

export function getSettings(): GameSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      const vol = Number(parsed.volume)
      return {
        controls:
          parsed.controls === 'tilt' || parsed.controls === 'wheel' ? parsed.controls : 'touch',
        graphics:
          parsed.graphics === 'low' || parsed.graphics === 'high' ? parsed.graphics : 'medium',
        volume: Number.isFinite(vol) ? Math.max(0, Math.min(100, Math.round(vol))) : 100
      }
    }
  } catch {}
  return { ...DEFAULT_SETTINGS }
}

export function saveSettings(next: GameSettings) {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(next))
  } catch {}
  window.dispatchEvent(new CustomEvent('bh-settings-changed', { detail: next }))
}

export function updateSettings(patch: Partial<GameSettings>): GameSettings {
  const next = { ...getSettings(), ...patch }
  saveSettings(next)
  return next
}
