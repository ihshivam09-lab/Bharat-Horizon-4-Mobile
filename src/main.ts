import { showMap, type MapChoice, type MenuStep } from './mapMenu.ts'
import { buildWorld, worldRenderer } from './world.ts'
import { CARS, getSelectedCarId, type CarId } from './cars.ts'
import { createSundarbansModes, getSelectedModeId, type GameModeId } from './gameModes.ts'
import { getSelectedPaint, getSettings } from './settings.ts'
import { musicPlayer } from './musicPlayer.ts'
import { installTerrainOcclusion } from './visibility.ts'
import { renderScale } from './resolution.ts'
import { glassSpray } from './spray.ts'
import { filmFormat, lens } from './lens.ts'
import { valley } from './light.ts'
import * as T from 'three'
import { bed, carShadow } from './materials.ts'
import { V, windTime } from './geometry.ts'
import { at, frame, ground, length, lookout, lookoutDistance, meters, nearby, surface, views, villagePiers, wrap } from './map.ts'
import { roadStones } from './roadStones.ts'
import {
  chaseCamera,
  chasePose,
  chaseViews,
  downhillStart,
  drivingPose,
  linkStart,
  loadCar,
  practiceStart,
  renderCar
} from './chase.ts'
import { readout, updateInstruments } from './instruments.ts'
import { drive, spawn, step } from './driving.ts'
import { circuit, driftAngle, Lap, maxTicks } from './competition.ts'
import { lapTime, reportLap, resetLaps } from './leaderboard.ts'
import { driveKeys, drivingInput, setWheelSteer } from './input.ts'
import { forestDust, gravelDust } from './dust.ts'
import { recordLap, replays } from './replay.ts'
import type { sound } from './sound.ts'
import { harbourMirror } from './lake.ts'
import { daylight, sunDirection, villageLight } from './daylight.ts'

const isMobile =
  /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) ||
  matchMedia('(any-pointer: coarse)').matches

const canvas = document.querySelector('canvas')!
const loading = document.querySelector<HTMLElement>('#loading')!
const loadingPct = document.querySelector<HTMLElement>('#loading-pct')
const setProgress = (fraction: number) => {
  const clamped = Math.max(0, Math.min(1, fraction))
  loading.style.setProperty('--ready', String(clamped))
  if (loadingPct) loadingPct.textContent = `${Math.round(clamped * 100)}%`
}
setProgress(0.02)
const renderer = worldRenderer(canvas, false, isMobile)
canvas.addEventListener('webglcontextlost', e => {
  e.preventDefault()
  renderer.setAnimationLoop(null)
})
canvas.addEventListener('webglcontextrestored', () => {
  restartFrames()
})
const { scene, sun, skyLight, sky, probe, props, time, roadMesh, flutter, showMeadow,
  vehicle, floatBoats, reflectMountains } = await buildWorld(renderer, fraction => {
  setProgress(0.05 + 0.85 * fraction)
}, false, isMobile).catch(error => {
  loading.textContent = 'Could not load the scene. Reload to try again.'
  throw error
})
const warmSun = sun.color.clone()
const clearSun = new T.Color(1, .801, .568)
const reflectBoats = harbourMirror(renderer, scene)
const spray = glassSpray(bed)
const photograph = lens(renderer, sun, spray, isMobile)
let audio: ReturnType<typeof sound>
let activeVehicle = vehicle
let activeShadow = carShadow(activeVehicle.car, sunDirection)
const vehicleCache = new Map<CarId, typeof vehicle>([[getSelectedCarId(), vehicle]])
let swappingCar = false
const originalPaintColors = new WeakMap<T.Material, T.Color>()

function applyCarPaint(root: T.Object3D, hex: string) {
  root.traverse(node => {
    if (!(node instanceof T.Mesh) || !node.material) return
    const name = (node.name || '').toLowerCase()
    if (/wheel|tire|tyre|rim|glass|window|windshield|light|lamp|brake|caliper|mirror|interior|seat|driver|exhaust|plate/.test(name)) {
      return
    }
    const mats = Array.isArray(node.material) ? node.material : [node.material]
    for (const mat of mats) {
      if (!('color' in mat) || !(mat.color instanceof T.Color)) continue
      const mName = (mat.name || '').toLowerCase()
      if (/wheel|tire|tyre|rim|glass|window|light|brake|rubber|chrome|black|interior|driver/.test(mName)) {
        continue
      }
      if ('transparent' in mat && mat.transparent && 'opacity' in mat && (mat.opacity as number) < 0.9) continue
      if (!originalPaintColors.has(mat)) {
        originalPaintColors.set(mat, mat.color.clone())
      }
      const orig = originalPaintColors.get(mat)!
      if (hex) {
        mat.color.set(hex)
      } else {
        mat.color.copy(orig)
      }
    }
  })
}
applyCarPaint(activeVehicle.car, getSelectedPaint())

async function swapVehicle(carId: CarId) {
  if (swappingCar) return
  swappingCar = true
  try {
    let next = vehicleCache.get(carId)
    if (!next) {
      const envTex = probe ? probe.texture : (null as unknown as T.Texture)
      next = await loadCar(envTex, carId)
      if (isMobile) {
        next.car.traverse(node => {
          node.castShadow = false
          node.receiveShadow = false
        })
      }
      scene.add(next.car)
      vehicleCache.set(carId, next)
    }
    applyCarPaint(next.car, getSelectedPaint())
    if (next === activeVehicle) return
    const wasVisible = activeVehicle.car.visible
    activeVehicle.car.visible = false
    next.car.visible = wasVisible
    activeVehicle = next
    activeShadow = carShadow(activeVehicle.car, sunDirection)
  } finally {
    swappingCar = false
  }
}

window.addEventListener('bh-car-changed', e => {
  void swapVehicle((e as CustomEvent<CarId>).detail)
})
window.addEventListener('bh-paint-changed', e => {
  applyCarPaint(activeVehicle.car, (e as CustomEvent<string>).detail)
})

let targetZoom = 0
let currentZoom = 0
let orbitPauseTimer = 0
window.addEventListener('bh-tab-changed', e => {
  const tab = (e as CustomEvent<string>).detail
  targetZoom = tab === 'garage' ? 1 : 0
})

let paused = false
const pauseOverlay = document.querySelector<HTMLElement>('#pause-overlay')

function applyGraphicsAndControls() {
  const s = getSettings()
  document.body.classList.toggle('tilt-controls', s.controls === 'tilt')
  document.body.classList.toggle('wheel-controls', s.controls === 'wheel')
  if (isMobile) {
    camera.far = s.graphics === 'low' ? 4200 : s.graphics === 'high' ? 9000 : 6600
  } else {
    camera.far = s.graphics === 'low' ? 6500 : s.graphics === 'high' ? 12000 : 11000
  }
  resize()
}
window.addEventListener('bh-settings-changed', applyGraphicsAndControls)

const motes = forestDust(scene, sun.shadow)

const camera = new T.PerspectiveCamera(28, 1, 0.24, isMobile ? 6600 : 11000)
roadStones(scene, roadMesh.geometry, camera)
const dust = gravelDust(renderer, scene, roadMesh.geometry, sun.shadow, spray, camera)
installTerrainOcclusion(scene, camera, props.cover.terrain)
const fog = new T.FogExp2(0xbde2fa, isMobile ? 0.00115 : 0.00091)
const gameModes = createSundarbansModes(scene, at, frame, ground, meters, length)
const modeHudEl = document.querySelector<HTMLElement>('#mode-hud')
const modeBadgeEl = document.querySelector<HTMLElement>('#mode-hud-badge')
const modePrimaryEl = document.querySelector<HTMLElement>('#mode-hud-primary')
const modeSecondaryEl = document.querySelector<HTMLElement>('#mode-hud-secondary')
const modeFlashEl = document.querySelector<HTMLElement>('#mode-hud-flash')
const modeCountdownEl = document.querySelector<HTMLElement>('#mode-countdown')
const modeSummaryEl = document.querySelector<HTMLElement>('#mode-summary')
const summaryTitleEl = document.querySelector<HTMLElement>('#summary-title')
const summarySubEl = document.querySelector<HTMLElement>('#summary-sub')
const summaryStatLabelEl = document.querySelector<HTMLElement>('#summary-stat-label')
const summaryStatValEl = document.querySelector<HTMLElement>('#summary-stat-val')
const summaryCoinsEl = document.querySelector<HTMLElement>('#summary-coins')
let activeMode: GameModeId = getSelectedModeId()
let camPreset = 0
const title = document.querySelector('h1')!,
  subtitle = document.querySelector('#subtitle')!
const north = document.querySelector('#north svg') as SVGElement
let replay: ReturnType<typeof recordLap> | undefined
let replayTime = 0
const status = document.querySelector('#status')!
const points = document.querySelector('#points')!
const combo = document.querySelector('#combo')!
const timer = document.querySelector('#lap-clock')!
const distance = document.querySelector('#lap-distance')!
const progress = document.querySelector<HTMLProgressElement>('#lap-progress')!
const lapNumber = document.querySelector('#lap-number')!
let lap: Lap
let round = 1
const keys = new Set<string>()
let car = spawn(0)
let input = drivingInput(keys)
const previous = { ...car }
let elapsed = 0
let startStation = 0
let mode: 'map' | 'route' | 'view' | 'drive' | 'replay' = 'map',
  s = 0,
  playing = false,
  heading = 0,
  pitch = 0
let baseFov = camera.fov
function fit() {
  camera.aspect = innerWidth / innerHeight
  camera.fov = Math.min(88, (2 * Math.atan(Math.tan((38 * Math.PI) / 180) / camera.aspect) * 180) / Math.PI)
  // A short landscape viewport needs extra headroom above the controls for Fuji.
  if (activeVehicle.car.visible) camera.fov = T.MathUtils.clamp(camera.fov, innerHeight <= 540 ? 52 : 47.5, 75)
  baseFov = camera.fov
  camera.updateProjectionMatrix()
}
const quality = renderScale()
let scale = 1
function pixelRatio() {
  const pixels = innerWidth * innerHeight
  const gfx = getSettings().graphics
  if (isMobile) {
    const cap = gfx === 'low' ? 0.65 : gfx === 'high' ? 1.15 : 0.85
    return Math.min(devicePixelRatio || 1, cap)
  }
  const gfxMul = gfx === 'low' ? 0.75 : gfx === 'high' ? 1.2 : 1.0
  const full = Math.min(devicePixelRatio, 1.65, Math.sqrt(2304000 / pixels)) * gfxMul
  const floor = scale < 0.7 ? 640000 : 900000
  return Math.min(full, Math.max(Math.sqrt(floor / pixels), full * scale))
}
function resize() {
  renderer.setPixelRatio(pixelRatio())
  renderer.setSize(innerWidth, innerHeight, false)
  fit()
}
function change(next: typeof mode) {
  if (mode === 'drive' || next === 'drive') resetLaps()
  if (next !== mode) dust.clear()
  if (next !== 'replay') replay = undefined
  if (next !== mode && (mode === 'drive' || next === 'drive' || mode === 'replay' || next === 'replay')) {
    document.body.classList.remove('clean')
  }
  mode = next
  paused = false
  if (pauseOverlay) pauseOverlay.hidden = true
  keys.clear()
  activeVehicle.car.visible = mode === 'map' || mode === 'route' || mode === 'drive' || mode === 'replay'
  document.body.classList.toggle('driving', mode === 'drive')
  document.body.classList.toggle('replay', mode === 'replay')
  document.body.classList.toggle('chase', activeVehicle.car.visible)
  pitch = mode === 'map' ? 0.09 : 0
  heading = mode === 'map' ? 0.6 : 0
  playing = false
  fit()
}
async function overview(step: MenuStep = 'home') {
  change('map')
  loading.remove()
  setProgress(1)
  audio.update(undefined, 0, 1, dust.patches)
  restartFrames()
  const choice = await showMap(s, audio, step)
  resume(choice)
  restartFrames()
}
function restartFrames() {
  last = performance.now()
  renderer.setAnimationLoop(renderFrame)
}
function preview(position: number, animate = false) {
  if (mode !== 'route') {
    change('route')
    title.textContent = 'THE BEAUTY OF BHARAT'
    subtitle.textContent = 'WE LOVE INDIA  ·  Chase camera'
  }
  if (s !== position) dust.clear()
  s = position === length ? length : wrap(position)
  playing = animate
}
function clock(seconds: number) {
  const tenths = Math.floor(seconds * 10)
  const whole = String(Math.floor(tenths / 10) % 60).padStart(2, '0')
  return Math.floor(tenths / 600) + ':' + whole + '.' + tenths % 10
}
function driftLabel() {
  const angle = driftAngle(car)
  if (!angle) return ''
  return (angle > 0 ? 'Right' : 'Left') + ' drift · ' + Math.abs(angle) + '°'
}
function showReplay(seconds: number) {
  if (!replay) return
  replayTime = T.MathUtils.clamp(seconds, 0, replay.seconds)
  const finished = replayTime === replay.seconds
  if (finished) playing = false
  const sample = replay.sample(replayTime)
  car = sample.car
  input = sample.input
  s = finished ? length : car.s
  readout(subtitle, finished
    ? 'Lap complete  ·  ' + clock(replay.seconds) + '  ·  ' + replay.average.toFixed(1) + ' km/h average'
    : 'Lap replay  ·  ' + (driftLabel() || surface(s)))
}
function seekReplay(seconds: number) {
  dust.clear()
  playing = false
  showReplay(seconds)
}
// Keep each driver's recording so returning to a lap never reruns the driver.
const recordings = new Map<typeof replays[number], ReturnType<typeof recordLap>>()
function watchLap(profile: typeof replays[number], start = 0) {
  replay = recordings.get(profile)
  if (!replay) {
    replay = recordLap(profile)
    recordings.set(profile, replay)
  }
  change('replay')
  title.textContent = profile.name
  seekReplay(start)
  playing = replayTime < replay.seconds
}
function togglePlayback() {
  if (!replay) return preview(s, !playing)
  if (replayTime === replay.seconds) seekReplay(0)
  playing = !playing
}
let accidentTimer = 0
function startDriving(recover = false) {
  accidentTimer = 0
  if (mode !== 'drive') startStation = s
  change('drive')
  const fresh = spawn(s)
  if (recover) {
    fresh.mudLeft = car.mudLeft
    fresh.mudRight = car.mudRight
  } else {
    activeMode = getSelectedModeId()
    gameModes.start(activeMode, s)
    if (modeSummaryEl) modeSummaryEl.hidden = true
    musicPlayer.startGameplayMusic()
  }
  car = fresh
  lap = new Lap(car.s)
  round = 1
  Object.assign(previous, car)
  dust.clear()
  elapsed = 0
  canvas.focus({ preventScroll: true })
  simulate(0)
}
let padIndex: number | undefined
window.addEventListener('gamepadconnected', ({ gamepad }) => {
  if (gamepad.mapping === 'standard') padIndex = gamepad.index
})
window.addEventListener('gamepaddisconnected', ({ gamepad }) => {
  if (gamepad.index === padIndex) padIndex = undefined
})
function simulate(dt: number) {
  const pad =
    padIndex !== undefined && document.hasFocus()
      ? (navigator.getGamepads()[padIndex] ?? undefined)
      : undefined
  input = drivingInput(keys, pad)
  gameModes.update(dt, car)
  if (gameModes.consumeAccident()) {
    accidentTimer = 2.2
    car.forward *= 0.2
  }
  if (accidentTimer > 0) {
    accidentTimer = Math.max(0, accidentTimer - dt)
    heading += dt * 1.15
    pitch = 0.16
    if (accidentTimer === 0) {
      heading = 0
      pitch = 0
    }
  }
  const mHud = gameModes.getHudState()
  elapsed += dt
  while (elapsed >= step) {
    elapsed -= step
    if (mHud.lockedControls || mHud.summary || accidentTimer > 0) continue
    if (round === 1 && !lap.ticks && !input.throttle && !input.brake && !input.nitro) continue
    Object.assign(previous, car)
    const hit = drive(car, input, CARS[getSelectedCarId()])
    if (hit && car.impact > 6.5 && accidentTimer <= 0) {
      accidentTimer = 2.2
      gameModes.triggerAccidentFlash('ACCIDENT · IMPACT!')
    }
    if (lap.ticks < maxTicks) {
      lap.record(input)
      lap.advance(car, hit)
      if (lap.finished) {
        reportLap(lap, round++)
        lap = lap.next(car)
      }
    }
    if (car.recovered) {
      Object.assign(previous, car)
      dust.clear()
    }
  }
  s = car.s
  if (modeHudEl && !document.body.classList.contains('clean')) {
    modeHudEl.hidden = mode !== 'drive'
    if (modeBadgeEl) modeBadgeEl.textContent = mHud.badge
    if (modePrimaryEl) modePrimaryEl.textContent = mHud.primary
    if (modeSecondaryEl) modeSecondaryEl.textContent = mHud.secondary
    if (modeFlashEl) {
      modeFlashEl.hidden = !mHud.flashText
      if (mHud.flashText) modeFlashEl.textContent = mHud.flashText
    }
  }
  if (modeCountdownEl) {
    modeCountdownEl.hidden = !mHud.countdownText || mode !== 'drive'
    if (mHud.countdownText) modeCountdownEl.textContent = mHud.countdownText
  }
  if (modeSummaryEl) {
    if (mHud.summary && mode === 'drive') {
      if (summaryTitleEl) summaryTitleEl.textContent = mHud.summary.title
      if (summarySubEl) summarySubEl.textContent = mHud.summary.subtitle
      if (summaryStatLabelEl) summaryStatLabelEl.textContent = mHud.summary.statLabel
      if (summaryStatValEl) summaryStatValEl.textContent = mHud.summary.statValue
      if (summaryCoinsEl) summaryCoinsEl.textContent = `+${mHud.summary.coinsEarned} COINS`
      modeSummaryEl.hidden = false
    } else {
      modeSummaryEl.hidden = true
    }
  }
  if (document.body.classList.contains('clean')) return
  const result = lap.result
  readout(lapNumber, String(round))
  readout(points, result.points.toLocaleString('en-US'))
  readout(combo, lap.combo > 1 ? lap.combo + '×' : '')
  readout(timer, lap.ticks >= maxTicks && !lap.finished ? 'Time limit · R to reset' : lapTime(result.ms))
  readout(distance, result.distance + ' m drift')
  progress.value = Math.max(0, lap.progress / circuit)
  const drift = driftLabel()
  if (drift) readout(status, drift)
  else if (car.forward < -0.1) readout(status, 'Reverse')
  else if (input.handbrake) readout(status, 'Handbrake')
  else readout(status, car.braking ? 'Braking' : 'WE LOVE INDIA')
}
function viewpoint(index: number) {
  const [name, x, z, azimuth, village] = views[index]
  change('view')
  title.textContent = name
  subtitle.textContent = 'THE BEAUTY OF BHARAT  /  ' + String(index + 1).padStart(2, '0')
  const road = nearby(x, z)
  // Beyond the spatial index, Drive starts at the corresponding turnoff.
  const turnoff = index === 9 ? villagePiers[0].path[0] : village?.turnoff
  s = turnoff ? nearby(...turnoff).s : Number.isFinite(road.d) ? road.s : nearby(x, 755).s
  const y = road.d < 6 ? road.y : ground(x, z)
  const eye = village?.eye ?? (index === 1 ? 3.48 : index === 5 ? 3.14 : 2.3)
  camera.position.set(x, y + eye / meters, z)
  heading = (azimuth * Math.PI) / 180
  pitch = village?.pitch ?? (index === 3 ? lookout.pitch : index === 1 ? 0.084 : -0.035)
}
function practice(linked = false) {
  s = linked ? linkStart : practiceStart
  startStation = s
  startDriving()
}
function showChase(station: number) {
  preview(station)
  heading = pitch = 0
}
function resume(choice: MapChoice) {
  if (choice instanceof HashChangeEvent) launch()
  else if ('key' in choice) {
    handleKey(choice.key)
    if (!choice.held) keys.delete(choice.key.code)
  } else if (choice.action === 'preview') preview(choice.station)
  else {
    s = choice.station
    if (choice.mode) activeMode = choice.mode
    startDriving()
  }
}
function setPaused(next: boolean) {
  if (mode !== 'drive') return
  paused = next
  if (pauseOverlay) pauseOverlay.hidden = !next
  if (next) {
    keys.clear()
    musicPlayer.pause()
  } else {
    musicPlayer.startGameplayMusic()
  }
}

document.querySelector('#north')!.addEventListener('click', () => {
  if (mode !== 'map') overview('menu')
})
document.querySelector('#mobile-pause')?.addEventListener('click', () => {
  if (mode === 'drive') setPaused(!paused)
  else if (mode !== 'map') overview('menu')
})
document.querySelector('#pause-resume')?.addEventListener('click', () => setPaused(false))
document.querySelector('#pause-menu')?.addEventListener('click', () => {
  setPaused(false)
  overview('menu')
})
document.querySelector('#pause-home')?.addEventListener('click', () => {
  setPaused(false)
  overview('home')
})
document.querySelector('#mobile-cam')?.addEventListener('click', () => {
  if (mode !== 'drive') return
  camPreset = (camPreset + 1) % 3
  baseFov = camPreset === 0 ? 28 : camPreset === 1 ? 24 : 36
  pitch = camPreset === 1 ? -0.04 : camPreset === 2 ? 0.06 : 0
})
document.querySelector('#mobile-reset')?.addEventListener('click', () => {
  if (mode === 'drive') {
    s = startStation
    startDriving()
  }
})
document.querySelector('#summary-replay')?.addEventListener('click', () => {
  s = startStation
  startDriving()
})
document.querySelector('#summary-menu')?.addEventListener('click', () => {
  if (modeSummaryEl) modeSummaryEl.hidden = true
  overview('menu')
})
for (const button of document.querySelectorAll<HTMLButtonElement>('#pedals button')) {
  const key = button.dataset.key!
  button.onpointerdown = (e) => {
    e.preventDefault()
    button.setPointerCapture(e.pointerId)
    button.classList.add('active')
    audio.unlock()
    keys.add(key)
  }
  const release = () => {
    button.classList.remove('active')
    keys.delete(key)
  }
  button.onpointerup = release
  button.onpointercancel = release
  button.onlostpointercapture = release
}
window.onblur = () => keys.clear()
window.onkeyup = (e) => keys.delete(e.code)
window.onkeydown = e => {
  if (mode !== 'map') handleKey(e)
}
function handleKey(e: KeyboardEvent) {
  if (e.metaKey || e.ctrlKey || e.altKey) return
  if (e.code === 'KeyN' && !e.repeat && (mode === 'drive' || replay)) audio.toggle()
  if (!e.repeat && ((replay && e.code === 'Space') ||
    (mode === 'drive' && driveKeys.has(e.code)) || e.code === 'KeyW' || e.code === 'ArrowUp')) audio.unlock()
  if (replay && e.code === 'KeyR' && !e.repeat) {
    seekReplay(0)
    playing = true
  }
  if (mode !== 'drive' && !e.repeat && (e.code === 'KeyW' || e.code === 'ArrowUp')) startDriving()
  if (mode === 'drive') {
    if (e.code === 'KeyR' && !e.repeat) {
      if (e.shiftKey) s = startStation
      startDriving(!e.shiftKey)
    }
    if (driveKeys.has(e.code)) {
      e.preventDefault()
      keys.add(e.code)
      return
    }
    if (e.code === 'KeyC') return
  }
  if (
    e.code === 'Space' &&
    e.target instanceof HTMLButtonElement &&
    e.target.matches(':focus-visible') &&
    mode !== 'route' && !replay
  )
    return
  if (e.code === 'Space') {
    e.preventDefault()
    if (!e.repeat) togglePlayback()
  }
  if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
    e.preventDefault()
    const direction = e.key === 'ArrowRight' ? 1 : -1
    if (replay) seekReplay(replayTime + direction * (e.shiftKey ? 0.1 : 5))
    else preview(s + direction * (e.shiftKey ? 50 : 5))
  }
  if (e.code === 'KeyM' || e.key === 'Escape') overview()
  if (e.code === 'KeyC') {
    if (mode === 'route' || replay) heading = pitch = 0
    else showChase(downhillStart)
  }
  if (e.code === 'KeyH' && !e.repeat) document.body.classList.toggle('clean')
  if (/^[0-9]$/.test(e.key)) viewpoint((Number(e.key) + 9) % 10)
}
const touch = matchMedia('(any-pointer: coarse)')
const pointer = new T.Vector2()
let dragActive = false
let lastDragX = 0
let lastDragY = 0
canvas.addEventListener('pointerdown', (e) => {
  pointer.set(e.clientX, e.clientY)
  lastDragX = e.clientX
  lastDragY = e.clientY
  dragActive = true
  canvas.setPointerCapture(e.pointerId)
})
canvas.addEventListener('pointermove', (e) => {
  if (!dragActive || mode === 'drive') return
  const dx = e.clientX - lastDragX
  const dy = e.clientY - lastDragY
  lastDragX = e.clientX
  lastDragY = e.clientY
  if (mode === 'map') orbitPauseTimer = 2.0
  heading += dx * 0.006
  pitch =
    mode === 'map' || mode === 'route' || replay
      ? T.MathUtils.clamp(pitch - dy * 0.005, -0.08, 0.75)
      : T.MathUtils.clamp(pitch - dy * 0.005, -1.35, 1.35)
})
canvas.addEventListener('dblclick', () => {
  if (mode === 'route' || replay) heading = pitch = 0
})
canvas.addEventListener('pointerup', (e) => {
  dragActive = false
  if (pointer.distanceTo(new T.Vector2(e.clientX, e.clientY)) > 5) return
  if ((mode === 'drive' || replay) && e.pointerType === 'touch') document.body.classList.toggle('clean')
})
canvas.addEventListener('pointercancel', () => {
  dragActive = false
})

const wheelEl = document.querySelector<HTMLElement>('#steering-wheel')
if (wheelEl) {
  let wheelActive = false
  const updateWheel = (clientX: number, clientY: number) => {
    const r = wheelEl.getBoundingClientRect()
    const cx = r.left + r.width / 2
    const cy = r.top + r.height / 2
    const ang = Math.atan2(clientX - cx, cy - clientY)
    const val = T.MathUtils.clamp(ang / 1.15, -1, 1)
    wheelEl.style.transform = `rotate(${val * 95}deg)`
    wheelEl.setAttribute('aria-valuenow', val.toFixed(2))
    setWheelSteer(val)
  }
  const resetWheel = () => {
    wheelActive = false
    wheelEl.style.transform = 'rotate(0deg)'
    wheelEl.setAttribute('aria-valuenow', '0')
    setWheelSteer(0)
  }
  wheelEl.addEventListener('pointerdown', e => {
    e.preventDefault()
    wheelActive = true
    wheelEl.setPointerCapture(e.pointerId)
    audio.unlock()
    updateWheel(e.clientX, e.clientY)
  })
  wheelEl.addEventListener('pointermove', e => {
    if (wheelActive) updateWheel(e.clientX, e.clientY)
  })
  wheelEl.addEventListener('pointerup', resetWheel)
  wheelEl.addEventListener('pointercancel', resetWheel)
  wheelEl.addEventListener('lostpointercapture', resetWheel)
}

function positionCamera() {
  if (activeVehicle.car.visible) {
    const driving = replay ? car : mode === 'drive' ? renderCar(previous, car, elapsed / step) : undefined
    const pose = driving ? drivingPose(driving) : chasePose(s)
    activeVehicle.update(s, pose, driving)
    const hud = !document.body.classList.contains('clean')
    if (driving && hud) updateInstruments(driving, input.brake)
    const pedalsVisible = mode === 'drive' && hud && touch.matches
    const inset = pedalsVisible ? (innerHeight <= 540 ? 80 : 112) : 0
    const bottom = Math.min(0.84, 1 - inset / innerHeight, 0.52 + camera.aspect * 0.22)
    const fovNow = mode === 'map' ? baseFov - currentZoom * 6.5 : accidentTimer > 0 ? baseFov - 4 : baseFov
    chaseCamera(camera, pose, heading, pitch, bottom, fovNow)
  } else {
    // The portrait field of view crops the summit off the right edge.
    // Keep the framing offset separate from the player's drag angle.
    const narrow = lookoutDistance(camera.position) < 1 ? Math.max(0, .74 - camera.aspect) : 0
    camera.rotation.set(pitch, -heading - narrow * .71, 0, 'YXZ')
  }
  const forward = camera.getWorldDirection(new V())
  north.style.transform = 'rotate(' + Math.atan2(-forward.x, -forward.z) + 'rad)'
  const shade = valley(camera.position)
  const ridge = 1 - T.MathUtils.smoothstep(lookoutDistance(camera.position), 12, 72)
  fog.density = 0.00123 + 0.0039 * shade - 0.00057 * ridge
  fog.color.setRGB(.18-.125*shade,.26-.186*shade,.38-.292*shade)
  daylight(camera.position, true)
  sun.color.copy(warmSun).lerp(clearSun, villageLight.value)
  sun.intensity = 5.65 + 0.83 * shade + .41 * villageLight.value
  skyLight.intensity = 1.64 - 0.38 * shade + 0.24 * ridge - .13 * villageLight.value
  scene.fog = fog
}

function launch() {
  const [id, value] = location.hash.slice(1).split('/')
  const profile = replays.find(p => p.id === id)
  const shot = chaseViews.find(v => v.id === id)
  const view = id === 'view' ? Number(value) - 1 : views.findIndex(v => v[4]?.id === id)
  if (profile) watchLap(profile, Number(value) || 0)
  else if (views[view]) viewpoint(view)
  else if (id === 'shrine-approach') viewpoint(1)
  else if (id === 'fuji-lookout') viewpoint(3)
  else if (id === 'timber-yard') viewpoint(5)
  else if (location.hash === '#menu') void overview('menu')
  else if (!location.hash || location.hash === '#map') void overview('home')
  else if (location.hash === '#drift') practice()
  else if (location.hash === '#link') practice(true)
  else if (shot) showChase(shot.s)
  else {
    s = startStation = 0
    startDriving()
  }
}
window.onhashchange = () => {
  if (mode !== 'map') launch()
}
window.onresize = resize
const lastEye = new V()
let resting = 0

// positionCamera updates the world matrix before this test. Paused laps
// and scenic views can reuse the same instance lists while the shaders
// continue to animate. Check the unjittered projection for orbit and resize.
const lastView = new T.Matrix4(), lastProjection = new T.Matrix4()
let lastDensity = -1
function selectScenery() {
  const density = scene.fog ? fog.density : 0
  if (density === lastDensity && lastView.equals(camera.matrixWorld) &&
      lastProjection.equals(camera.projectionMatrix)) return
  lastDensity = density
  lastView.copy(camera.matrixWorld)
  lastProjection.copy(camera.projectionMatrix)
  showMeadow(camera)
  props.cull(camera, density)
}

// Warm up the same fog and linear output variants used by the driving
// camera, including materials first seen around a bend.
async function prepareDrive() {
  positionCamera()
  selectScenery()
  sky.position.copy(camera.position)
  if (isMobile) {
    setProgress(0.95)
    await Promise.race([
      renderer.compileAsync(scene, camera).catch(() => {}),
      new Promise<void>(resolve => setTimeout(resolve, 900))
    ])
    return
  }
  activeShadow(renderer)
  reflectMountains(renderer,camera.position)
  probe?.update(activeVehicle.car.visible ? activeVehicle.car : camera)
  // Metal also specializes pipelines by sample count on first draw.
  // Exercise the single-sample path before switching quality in motion.
  const warmup = new T.WebGLRenderTarget(16, 16, filmFormat(renderer))
  renderer.setRenderTarget(warmup)
  await renderer.compileAsync(scene, camera)
  renderer.render(scene, camera)
  renderer.setRenderTarget(null)
  warmup.dispose()
}
let last = 0
export async function startGame(soundEngine: ReturnType<typeof sound>, first?: MapChoice) {
  audio = soundEngine
  applyGraphicsAndControls()
  if (first) resume(first)
  else launch()
  await prepareDrive()
  setProgress(1)
  restartFrames()
}

function renderFrame(now: number) {
  if (isMobile && last > 0 && now - last < 32.5) return
  // The first animation timestamp can predate restartFrames by the time
  // spent loading shaders. Don't count that time as motion on frame two.
  now = Math.max(last, now)
  const interval = (now - last) / 1000
  const dt = T.MathUtils.clamp(interval, 0, 0.1)
  last = now
  currentZoom += (targetZoom - currentZoom) * Math.min(1, dt * 6)
  if (mode === 'map') {
    if (orbitPauseTimer > 0) orbitPauseTimer = Math.max(0, orbitPauseTimer - dt)
    else if (!dragActive) heading += dt * 0.22
  }
  else if (mode === 'drive' && !paused) simulate(dt)
  else if (replay && playing) showReplay(replayTime + dt)
  else if (playing) s = wrap(s + (dt * 22) / meters)
  positionCamera()
  const active = (mode === 'drive' && !paused) || (replay && playing)
  const forest = valley(camera.position)
  resting = lastEye.distanceToSquared(camera.position) < 0.00001 ? resting + dt : 0
  lastEye.copy(camera.position)
  const next = quality(interval, resting < 0.6)
  if (next !== scale) {
    scale = next
    if (pixelRatio() !== renderer.getPixelRatio()) renderer.setPixelRatio(pixelRatio())
  }
  if (!isMobile) activeShadow(renderer)
  if (!isMobile) {
    if (replay) dust.update(playing ? dt : 0, activeVehicle.car, car)
    else if (mode === 'drive' && !paused) dust.update(dt, activeVehicle.car, car)
    else if (mode === 'route') dust.update(playing ? dt : 0, activeVehicle.car)
  }
  audio.update(active ? car : undefined, forest, 1, dust.patches)
  windTime.value = time.value = now / 1000
  if (!isMobile) motes(time.value, forest, canvas.height)
  floatBoats(time.value,camera.position)
  if (!isMobile) flutter(time.value,camera.position,mode==='drive'||replay ? car.forward : mode==='route'&&playing?22:0)
  selectScenery()
  if (!isMobile) {
    reflectMountains(renderer,camera.position)
    probe?.update(activeVehicle.car.visible ? activeVehicle.car : camera)
  }
  sky.position.copy(camera.position)
  if (!isMobile) reflectBoats(camera)
  photograph(scene, camera, activeVehicle.car, dt, scale)
  if (loading.isConnected) loading.remove()
}
