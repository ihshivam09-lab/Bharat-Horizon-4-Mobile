import './leaderboard.ts'
import {
  ALL_MENU_CARS,
  getSelectedCarId,
  getSelectedMapId,
  setSelectedCarId,
  setSelectedMapId,
  type CarId
} from './cars.ts'
import {
  GAME_MODES,
  formatTimeMs,
  getProgress,
  getSelectedModeId,
  setSelectedModeId,
  type GameModeId
} from './gameModes.ts'
import {
  getSettings,
  updateSettings,
  type AudioVolume,
  type ControlMode,
  type GraphicsQuality
} from './settings.ts'
import { length, meters } from './map.ts'
import type { sound } from './sound.ts'

export type MapChoice =
  | { station: number; action: 'preview' | 'drive'; mode?: GameModeId }
  | { key: KeyboardEvent; held: boolean }
  | HashChangeEvent

export type MenuStep = 'home' | 'menu'
type TabId = 'garage' | 'world' | 'events' | 'settings'

const homeScreen = document.querySelector<HTMLElement>('#home-screen')!
const homeEnter = document.querySelector<HTMLButtonElement>('#home-enter')!
const forzaMenu = document.querySelector<HTMLElement>('#forza-menu')!
const backHomeBtn = document.querySelector<HTMLButtonElement>('#menu-back-home')!
const north = document.querySelector<HTMLButtonElement>('#north')!
const play = document.querySelector<HTMLButtonElement>('#play')!
const shortcuts = document.querySelector<HTMLDetailsElement>('#shortcuts')!

const mapPicker = document.querySelector<HTMLElement>('#map-picker')
const modePicker = document.querySelector<HTMLElement>('#mode-picker')
const coinsBadge = document.querySelector<HTMLElement>('#coins-badge')
const carPicker = document.querySelector<HTMLElement>('#car-picker')
const settingsPanel = document.querySelector<HTMLElement>('#settings-panel')

const garageClass = document.querySelector<HTMLElement>('#garage-class')
const garageName = document.querySelector<HTMLElement>('#garage-name')
const garageDesc = document.querySelector<HTMLElement>('#garage-desc')
const garageStats = document.querySelector<HTMLElement>('#garage-stats')
const garagePrev = document.querySelector<HTMLButtonElement>('#garage-prev')
const garageNext = document.querySelector<HTMLButtonElement>('#garage-next')

const tabButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('.forza-tab'))
const tabPanels: Record<TabId, HTMLElement | null> = {
  garage: document.querySelector<HTMLElement>('#tab-garage'),
  world: document.querySelector<HTMLElement>('#tab-world'),
  events: document.querySelector<HTMLElement>('#tab-events'),
  settings: document.querySelector<HTMLElement>('#tab-settings')
}

const compact = matchMedia('(max-width: 900px), (max-height: 580px)')
shortcuts.open = !compact.matches
compact.addEventListener('change', () => {
  shortcuts.open = !compact.matches
})

const MAPS = [
  {
    id: 'sundarbans' as const,
    name: 'Map 1 · Sundarbans',
    sub: `${((length * meters) / 1000).toFixed(2)} km · Coastal Forest & Lakeside Bends`,
    desc: 'Scenic asphalt and gravel loop through cedar switchbacks, wooden bridges, and riverside villages.'
  },
  {
    id: 'gir' as const,
    name: 'Map 2 · Gir Forest',
    sub: '24.00 km · Highway Traffic, Crash & Tyre Burst',
    desc: 'High-speed multi-lane expedition with dynamic traffic, crash physics, and endurance challenges.'
  }
]

const MODE_DESCRIPTIONS: Record<GameModeId, { title: string; desc: string }> = {
  freeroam: {
    title: 'FREE ROAM',
    desc: 'Open world exploration with no timer or restrictions.'
  },
  checkpoint: {
    title: 'CHECKPOINT SPRINT',
    desc: 'Point-to-point timed race through 10 glowing gates.'
  },
  drift: {
    title: 'DRIFT CHALLENGE',
    desc: '2-minute slip-angle drift score with 1×–5× multipliers.'
  },
  dodge: {
    title: 'TRAFFIC DODGE',
    desc: 'Endless highway rush with object-pooled traffic & near-miss combos.'
  },
  timetrial: {
    title: 'SPEED TRAP & TIME TRIAL',
    desc: 'Hit peak KM/H through speed cameras & beat the target time.'
  }
}

const sundarbansPhoto = new URL('../assets/north-shore.webp', import.meta.url).href
const girPhoto = '/plates/2.webp'

let activeTab: TabId = 'garage'

function setTab(next: TabId) {
  activeTab = next
  for (const btn of tabButtons) {
    const isSel = btn.dataset.tab === next
    btn.classList.toggle('selected', isSel)
    btn.setAttribute('aria-selected', String(isSel))
  }
  for (const id of Object.keys(tabPanels) as TabId[]) {
    const panel = tabPanels[id]
    if (panel) panel.hidden = id !== next
  }
}

for (const btn of tabButtons) {
  btn.addEventListener('click', () => {
    const t = btn.dataset.tab as TabId | undefined
    if (t) setTab(t)
  })
}

function selectCar(carId: CarId) {
  const prev = getSelectedCarId()
  setSelectedCarId(carId)
  renderPickers()
  if (prev !== carId) {
    window.dispatchEvent(new CustomEvent('bh-car-changed', { detail: carId }))
  }
}

function stepCar(delta: number) {
  const active = getSelectedCarId()
  const idx = Math.max(0, ALL_MENU_CARS.findIndex(c => c.id === active))
  const next = ALL_MENU_CARS[(idx + delta + ALL_MENU_CARS.length) % ALL_MENU_CARS.length]
  selectCar(next.id as CarId)
}

garagePrev?.addEventListener('click', () => stepCar(-1))
garageNext?.addEventListener('click', () => stepCar(1))

function renderGarageHero() {
  const activeCarId = getSelectedCarId()
  const car = ALL_MENU_CARS.find(c => c.id === activeCarId) ?? ALL_MENU_CARS[0]
  const cls = car.topSpeedKmh >= 350 ? 'X' : car.topSpeedKmh >= 320 ? 'S2' : 'S1'
  if (garageClass) garageClass.textContent = `${cls} · ${car.tag.toUpperCase()}`
  if (garageName) garageName.textContent = car.name
  if (garageDesc) garageDesc.textContent = car.description
  if (garageStats) {
    const speedPct = Math.min(100, Math.round((car.topSpeedKmh / 420) * 100))
    const accelPct = Math.min(100, Math.round((car.accelScale / 1.5) * 100))
    const gripPct = Math.min(100, Math.round((car.gripScale / 1.2) * 100))
    garageStats.innerHTML = `
      <div class="stat-row"><span>Speed</span><div class="stat-track"><i style="width:${speedPct}%"></i></div><b>${car.topSpeedKmh}</b></div>
      <div class="stat-row"><span>Accel</span><div class="stat-track"><i style="width:${accelPct}%"></i></div><b>${(accelPct / 10).toFixed(1)}</b></div>
      <div class="stat-row"><span>Handling</span><div class="stat-track"><i style="width:${gripPct}%"></i></div><b>${(gripPct / 10).toFixed(1)}</b></div>
    `
  }
}

function renderSettings() {
  if (!settingsPanel) return
  const s = getSettings()
  const makeGroup = <T extends string | number>(
    title: string,
    sub: string,
    options: { value: T; label: string }[],
    current: T,
    onPick: (val: T) => void
  ) => {
    const card = document.createElement('div')
    card.className = 'setting-card'
    card.innerHTML = `<div class="setting-head"><b>${title}</b><span>${sub}</span></div><div class="setting-opts"></div>`
    const row = card.querySelector('.setting-opts')!
    for (const opt of options) {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'setting-pill' + (opt.value === current ? ' selected' : '')
      btn.textContent = opt.label
      btn.addEventListener('click', () => {
        onPick(opt.value)
        renderSettings()
      })
      row.append(btn)
    }
    return card
  }

  settingsPanel.innerHTML = ''
  settingsPanel.append(
    makeGroup<ControlMode>(
      'Controls',
      'Steering input on mobile',
      [
        { value: 'touch', label: 'Touch Buttons' },
        { value: 'tilt', label: 'Tilt (Gyro)' }
      ],
      s.controls,
      controls => updateSettings({ controls })
    ),
    makeGroup<GraphicsQuality>(
      'Graphics Quality',
      'Resolution & draw distance for mobile FPS',
      [
        { value: 'low', label: 'Low' },
        { value: 'medium', label: 'Medium' },
        { value: 'high', label: 'High' }
      ],
      s.graphics,
      graphics => updateSettings({ graphics })
    ),
    makeGroup<AudioVolume>(
      'Audio Volume',
      'Engine & ambient sound level',
      [
        { value: 0, label: 'Mute' },
        { value: 50, label: '50%' },
        { value: 100, label: '100%' }
      ],
      s.volume,
      volume => updateSettings({ volume })
    )
  )
}

export function renderPickers() {
  const activeMap = getSelectedMapId()
  const activeMode = getSelectedModeId()
  const activeCar = getSelectedCarId()
  const progress = getProgress()

  if (coinsBadge) {
    coinsBadge.textContent = `${progress.coins.toLocaleString('en-US')} COINS`
  }

  renderGarageHero()

  if (mapPicker) {
    mapPicker.innerHTML = ''
    for (const m of MAPS) {
      const isSelected = m.id === activeMap
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'world-card' + (isSelected ? ' selected' : '')
      btn.setAttribute('role', 'radio')
      btn.setAttribute('aria-checked', String(isSelected))
      const imgUrl = m.id === 'gir' ? girPhoto : sundarbansPhoto
      btn.innerHTML = `
        <img class="world-thumb" src="${imgUrl}" alt="${m.name}" draggable="false" />
        <div class="world-overlay">
          <span class="world-check">${isSelected ? '✓ SELECTED' : 'SELECT MAP'}</span>
          <h3>${m.name}</h3>
          <div class="world-sub">${m.sub}</div>
          <p>${m.desc}</p>
        </div>
      `
      btn.addEventListener('click', () => {
        setSelectedMapId(m.id)
        renderPickers()
      })
      mapPicker.append(btn)
    }
  }

  if (modePicker) {
    modePicker.innerHTML = ''
    for (const gm of GAME_MODES) {
      const isSelected = gm.id === activeMode
      const info = MODE_DESCRIPTIONS[gm.id]
      const prefix = activeMap === 'gir' ? 'gir' : 'sundarbans'
      let bestLabel = gm.tag
      if (gm.id === 'checkpoint' && progress.bestTimes[`${prefix}-checkpoint`]) {
        bestLabel = `Best: ${formatTimeMs(progress.bestTimes[`${prefix}-checkpoint`])}`
      } else if (gm.id === 'timetrial' && progress.bestTimes[`${prefix}-timetrial`]) {
        bestLabel = `Best: ${formatTimeMs(progress.bestTimes[`${prefix}-timetrial`])}`
      } else if (gm.id === 'drift' && progress.bestScores[`${prefix}-drift`]) {
        bestLabel = `Best: ${progress.bestScores[`${prefix}-drift`].toLocaleString('en-US')} PTS`
      } else if (gm.id === 'dodge' && progress.bestScores[`${prefix}-dodge`]) {
        bestLabel = `Best: ${progress.bestScores[`${prefix}-dodge`].toLocaleString('en-US')} PTS`
      }

      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'event-tile' + (isSelected ? ' selected' : '')
      btn.setAttribute('role', 'radio')
      btn.setAttribute('aria-checked', String(isSelected))
      btn.innerHTML = `
        <div class="event-top">
          <span class="event-tag">${bestLabel}</span>
          <span class="event-check">${isSelected ? '✓' : ''}</span>
        </div>
        <b>${info.title}</b>
        <p>${info.desc}</p>
      `
      btn.addEventListener('click', () => {
        setSelectedModeId(gm.id)
        renderPickers()
      })
      modePicker.append(btn)
    }
  }

  if (carPicker) {
    carPicker.innerHTML = ''
    for (const car of ALL_MENU_CARS) {
      const isSelected = car.id === activeCar
      const card = document.createElement('button')
      card.type = 'button'
      card.className = 'car-card' + (isSelected ? ' selected' : '')
      card.setAttribute('role', 'radio')
      card.setAttribute('aria-checked', String(isSelected))
      card.innerHTML = `
        <img class="car-thumb" src="${car.preview ?? '/preview.png'}" alt="${car.name}" draggable="false" />
        <div class="car-info">
          <div class="car-name">${car.name}</div>
          <div class="car-meta"><span>${car.tag}</span><b>${car.topSpeedKmh} KM/H</b></div>
        </div>
      `
      card.addEventListener('click', () => selectCar(car.id as CarId))
      carPicker.append(card)
    }
  }

  renderSettings()
}
renderPickers()

export function showMap(station: number, audio: ReturnType<typeof sound>, initialStep: MenuStep = 'home') {
  renderPickers()
  setTab(activeTab)
  north.disabled = true

  let step: MenuStep = initialStep
  const syncStep = () => {
    const isHome = step === 'home'
    homeScreen.hidden = !isHome
    forzaMenu.hidden = isHome
    document.body.classList.toggle('home-mode', isHome)
    document.body.classList.toggle('mapping', !isHome)
  }
  syncStep()

  return new Promise<MapChoice>(resolve => {
    const events = new AbortController()
    const options = { signal: events.signal }

    function close(choice: MapChoice) {
      document.querySelector<HTMLDialogElement>('#rankings[open]')?.close()
      events.abort()
      homeScreen.hidden = true
      forzaMenu.hidden = true
      north.disabled = false
      document.body.classList.remove('home-mode', 'mapping')
      resolve(choice)
    }

    homeEnter.addEventListener(
      'click',
      () => {
        audio.unlock()
        step = 'menu'
        syncStep()
      },
      options
    )

    backHomeBtn.addEventListener(
      'click',
      () => {
        step = 'home'
        syncStep()
      },
      options
    )

    play.addEventListener(
      'click',
      () => {
        audio.unlock()
        const activeMode = getSelectedModeId()
        if (getSelectedMapId() === 'gir') {
          location.href = `/gir-forest.html?car=${getSelectedCarId()}&mode=${activeMode}`
          return
        }
        close({ station, action: 'drive', mode: activeMode })
      },
      options
    )

    window.addEventListener('hashchange', close, options)
    window.addEventListener(
      'keydown',
      e => {
        if (document.querySelector('dialog[open]') || e.metaKey || e.ctrlKey || e.altKey || e.repeat) return
        if (e.code === 'Enter') {
          e.preventDefault()
          if (step === 'home') {
            audio.unlock()
            step = 'menu'
            syncStep()
          } else {
            play.click()
          }
          return
        }
        if (e.code === 'Escape' && step === 'menu') {
          e.preventDefault()
          step = 'home'
          syncStep()
        }
      },
      options
    )
  })
}
