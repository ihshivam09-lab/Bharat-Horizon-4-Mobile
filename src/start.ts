import type { MapChoice } from './mapMenu.ts'

const mobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) ||
  matchMedia('(any-pointer: coarse)').matches

document.querySelector('#mobile-notice')?.remove()

async function lockLandscape() {
  if (!mobile) return
  try {
    await document.documentElement.requestFullscreen?.()
  } catch { /* Fullscreen may be blocked outside user gesture. */ }
  try {
    await (screen.orientation as unknown as { lock?: (o: string) => Promise<void> })?.lock?.('landscape')
  } catch { /* Orientation lock may not be supported on all browsers. */ }
}

// Give the aerial photograph priority over the much larger driving assets.
async function warmScene(signal: AbortSignal) {
  const connection = (navigator as Navigator & { connection?: { saveData: boolean } }).connection
  if (connection?.saveData) return
  await document.querySelector<HTMLImageElement>('#aerial img')!.decode()
  if (signal.aborted) return
  const { preloadScene } = await import('./materials.ts')
  await preloadScene(signal)
}

const [{ showMap }, { sound }] = await Promise.all([import('./mapMenu.ts'), import('./sound.ts')])
const audio = sound()
let first: MapChoice | undefined
const previewPage = document.querySelector<HTMLElement>('#preview-page')
const previewEnter = document.querySelector<HTMLButtonElement>('#preview-enter')
if (previewPage && previewEnter && (!location.hash || location.hash === '#map')) {
  const loading = document.querySelector('#loading')!
  loading.remove()
  const preload = new AbortController()
  void warmScene(preload.signal).catch(() => { /* Play can load on demand. */ })
  await new Promise<void>(resolve => {
    const dismiss = () => {
      void lockLandscape()
      previewPage.classList.add('hidden')
      setTimeout(() => previewPage.remove(), 340)
      window.removeEventListener('keydown', onKey, true)
      resolve()
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault()
        e.stopImmediatePropagation()
        dismiss()
      }
    }
    previewEnter.addEventListener('click', dismiss, { once: true })
    window.addEventListener('keydown', onKey, true)
  })
  const menu = showMap(0, audio)
  first = await menu
  void lockLandscape()
  preload.abort()
  document.body.append(loading)
} else {
  previewPage?.remove()
  if (!location.hash || location.hash === '#map') {
    const loading = document.querySelector('#loading')!
    loading.remove()
    const menu = showMap(0, audio)
    const preload = new AbortController()
    void warmScene(preload.signal).catch(() => { /* Play can load on demand. */ })
    first = await menu
    void lockLandscape()
    preload.abort()
    document.body.append(loading)
  }
}

// A tap on W can end while the world is loading. Keep a held accelerator
// through the handoff, but never start a drive with a stuck key.
const events = new AbortController()
if (first && 'key' in first) {
  const press = first
  window.addEventListener('keyup', e => {
    if (e.code === press.key.code) press.held = false
  }, { signal: events.signal })
  window.addEventListener('blur', () => { press.held = false }, { signal: events.signal })
}
const { startGame } = await import('./main.ts')
events.abort()
await startGame(audio, first)
