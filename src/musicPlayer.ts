const DB_NAME = 'bharat-horizon-music-db'
const STORE_NAME = 'tracks'
const TRACK_KEY = 'custom-track'
const PREFS_KEY = 'bharat-horizon-music-prefs-v1'

export interface MusicState {
  songName: string
  hasCustom: boolean
  playing: boolean
  volume: number // 0..100
}

function loadPrefs(): { volume: number } {
  try {
    const raw = localStorage.getItem(PREFS_KEY)
    if (raw) {
      const p = JSON.parse(raw)
      const v = Number(p.volume)
      if (Number.isFinite(v)) return { volume: Math.max(0, Math.min(100, Math.round(v))) }
    }
  } catch {}
  return { volume: 70 }
}

function savePrefs(volume: number) {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify({ volume }))
  } catch {}
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'))
      return
    }
    const req = indexedDB.open(DB_NAME, 1)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME)
      }
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

async function saveTrackToDb(name: string, blob: Blob): Promise<void> {
  try {
    const db = await openDb()
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite')
      tx.objectStore(STORE_NAME).put({ name, blob, type: blob.type }, TRACK_KEY)
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })
    db.close()
  } catch {
    // Fallback: in-memory ObjectURL still works for the current session
  }
}

async function loadTrackFromDb(): Promise<{ name: string; blob: Blob } | null> {
  try {
    const db = await openDb()
    const rec = await new Promise<{ name: string; blob: Blob } | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly')
      const req = tx.objectStore(STORE_NAME).get(TRACK_KEY)
      req.onsuccess = () => resolve((req.result as { name: string; blob: Blob }) ?? null)
      req.onerror = () => reject(req.error)
    })
    db.close()
    return rec
  } catch {
    return null
  }
}

async function clearTrackFromDb(): Promise<void> {
  try {
    const db = await openDb()
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite')
      tx.objectStore(STORE_NAME).delete(TRACK_KEY)
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })
    db.close()
  } catch {}
}

class MusicController {
  private audio: HTMLAudioElement | null = null
  private objectUrl: string | null = null
  private songName = 'Default Game Music'
  private hasCustom = false
  private playing = false
  private volume = loadPrefs().volume
  private listeners = new Set<(state: MusicState) => void>()
  private initialized = false

  private ensureAudio(): HTMLAudioElement {
    if (!this.audio) {
      this.audio = new Audio()
      this.audio.loop = true
      this.audio.preload = 'auto'
      this.audio.volume = this.volume / 100
      this.audio.addEventListener('play', () => {
        this.playing = true
        this.emit()
      })
      this.audio.addEventListener('pause', () => {
        this.playing = false
        this.emit()
      })
    }
    return this.audio
  }

  async init(): Promise<void> {
    if (this.initialized) return
    this.initialized = true
    const saved = await loadTrackFromDb()
    if (saved && saved.blob) {
      this.setSource(saved.name, saved.blob)
    }
    this.emit()
  }

  private setSource(name: string, blob: Blob) {
    const el = this.ensureAudio()
    if (this.objectUrl) URL.revokeObjectURL(this.objectUrl)
    this.objectUrl = URL.createObjectURL(blob)
    el.src = this.objectUrl
    el.load()
    this.songName = name
    this.hasCustom = true
    this.emit()
  }

  async loadFile(file: File): Promise<void> {
    this.setSource(file.name, file)
    await saveTrackToDb(file.name, file)
    await this.play()
  }

  async resetToDefault(): Promise<void> {
    if (this.audio) {
      this.audio.pause()
      this.audio.removeAttribute('src')
      this.audio.load()
    }
    if (this.objectUrl) {
      URL.revokeObjectURL(this.objectUrl)
      this.objectUrl = null
    }
    this.songName = 'Default Game Music'
    this.hasCustom = false
    this.playing = false
    await clearTrackFromDb()
    this.emit()
  }

  async play(): Promise<void> {
    if (!this.hasCustom) return
    const el = this.ensureAudio()
    el.volume = this.volume / 100
    try {
      await el.play()
    } catch {
      // Autoplay blocked until next user gesture
    }
  }

  pause(): void {
    if (this.audio && !this.audio.paused) {
      this.audio.pause()
    }
  }

  async togglePlay(): Promise<void> {
    if (!this.hasCustom) return
    const el = this.ensureAudio()
    if (el.paused) await this.play()
    else this.pause()
  }

  setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(100, Math.round(vol)))
    savePrefs(this.volume)
    if (this.audio) this.audio.volume = this.volume / 100
    this.emit()
  }

  startGameplayMusic(): void {
    if (this.hasCustom) {
      void this.play()
    }
  }

  getState(): MusicState {
    return {
      songName: this.songName,
      hasCustom: this.hasCustom,
      playing: this.playing,
      volume: this.volume
    }
  }

  subscribe(fn: (state: MusicState) => void): () => void {
    this.listeners.add(fn)
    fn(this.getState())
    return () => this.listeners.delete(fn)
  }

  private emit() {
    const s = this.getState()
    for (const fn of this.listeners) fn(s)
  }
}

export const musicPlayer = new MusicController()
