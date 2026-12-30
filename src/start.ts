const mobile =
  /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) ||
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

window.addEventListener('pointerdown', () => {
  void lockLandscape()
}, { once: true })

const { sound } = await import('./sound.ts')
const audio = sound()
const { startGame } = await import('./main.ts')
await startGame(audio)

export {}
