export type ControlMode = 'touch' | 'tilt'
export type GraphicsQuality = 'low' | 'medium' | 'high'
export type AudioVolume = 0 | 50 | 100

export interface GameSettings {
  controls: ControlMode
  graphics: GraphicsQuality
  volume: AudioVolume
}

const SETTINGS_KEY = 'bharat-horizon-settings-v1'

const DEFAULT_SETTINGS: GameSettings = {
  controls: 'touch',
  graphics: 'medium',
  volume: 100
}

export function getSettings(): GameSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      return {
        controls: parsed.controls === 'tilt' ? 'tilt' : 'touch',
        graphics:
          parsed.graphics === 'low' || parsed.graphics === 'high' ? parsed.graphics : 'medium',
        volume: parsed.volume === 0 || parsed.volume === 50 ? parsed.volume : 100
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
