import './leaderboard.ts'
import {
  ALL_MENU_CARS,
  getSelectedCarId,
  getSelectedMapId,
  isCarUnlocked,
  setSelectedCarId,
  setSelectedMapId,
  unlockCar,
  type CarId
} from './cars.ts'
import {
  GAME_MODES,
  formatTimeMs,
  getProgress,
  getSelectedModeId,
  setSelectedModeId,
  spendCoins,
  type GameModeId
} from './gameModes.ts'
import {
  PAINT_SWATCHES,
  getSelectedPaint,
  getSettings,
  setSelectedPaint,
  updateSettings,
  type ControlMode,
  type GraphicsQuality
} from './settings.ts'
import { length, meters } from './map.ts'
import { musicPlayer } from './musicPlayer.ts'
import { claimDailyTask, getDailyTasksState } from './tasks.ts'
import type { sound } from './sound.ts'

export type MapChoice =
  | { station: number; action: 'preview' | 'drive'; mode?: GameModeId }
  | { key: KeyboardEvent; held: boolean }
  | HashChangeEvent

export type MenuStep = 'home' | 'menu'
export type TabId = 'home' | 'garage' | 'maps' | 'modes' | 'tasks' | 'music'

const forzaMenu = document.querySelector<HTMLElement>('#forza-menu')!
const north = document.querySelector<HTMLButtonElement>('#north')!
const play = document.querySelector<HTMLButtonElement>('#play')!
const shortcuts = document.querySelector<HTMLDetailsElement>('#shortcuts')!

const levelBadge = document.querySelector<HTMLElement>('#level-badge')
const coinsBadge = document.querySelector<HTMLElement>('#coins-badge')
const openSettingsBtn = document.querySelector<HTMLButtonElement>('#open-settings')
const settingsModal = document.querySelector<HTMLElement>('#settings-modal')
const settingsCloseBtn = document.querySelector<HTMLButtonElement>('#settings-close')
const settingsPanel = document.querySelector<HTMLElement>('#settings-panel')

const mapPicker = document.querySelector<HTMLElement>('#map-picker')
const modePicker = document.querySelector<HTMLElement>('#mode-picker')
const carPicker = document.querySelector<HTMLElement>('#car-picker')
const paintPicker = document.querySelector<HTMLElement>('#paint-picker')

const garageClass = document.querySelector<HTMLElement>('#garage-class')
const garageName = document.querySelector<HTMLElement>('#garage-name')
const garageStats = document.querySelector<HTMLElement>('#garage-stats')
const garageBuyRow = document.querySelector<HTMLElement>('#garage-buy-row')
const garagePrev = document.querySelector<HTMLButtonElement>('#garage-prev')
const garageNext = document.querySelector<HTMLButtonElement>('#garage-next')

const tasksList = document.querySelector<HTMLElement>('#tasks-list')
const tasksCountPill = document.querySelector<HTMLElement>('#tasks-count-pill')
const tasksDot = document.querySelector<HTMLElement>('#tasks-dot')

const tabButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('.forza-tab'))
const tabPanels: Record<TabId, HTMLElement | null> = {
  home: document.querySelector<HTMLElement>('#tab-home'),
  garage: document.querySelector<HTMLElement>('#tab-garage'),
  maps: document.querySelector<HTMLElement>('#tab-maps'),
  modes: document.querySelector<HTMLElement>('#tab-modes'),
  tasks: document.querySelector<HTMLElement>('#tab-tasks'),
  music: document.querySelector<HTMLElement>('#tab-music')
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
    desc: 'Open world exploration with +15 COINS per km driven.'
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

let activeTab: TabId = 'home'
let previewCarId: CarId = getSelectedCarId()
let buyFeedback = ''

export function setMenuTab(next: TabId) {
  if (activeTab === 'garage' && next !== 'garage' && !isCarUnlocked(previewCarId)) {
    const owned = getSelectedCarId()
    previewCarId = owned
    buyFeedback = ''
    renderPickers()
    window.dispatchEvent(new CustomEvent('bh-car-changed', { detail: owned }))
  }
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
  document.body.classList.toggle('garage-zoom', next === 'garage')
  window.dispatchEvent(new CustomEvent('bh-tab-changed', { detail: next }))
}

for (const btn of tabButtons) {
  btn.addEventListener('click', () => {
    const t = btn.dataset.tab as TabId | undefined
    if (t) setMenuTab(t)
  })
}

openSettingsBtn?.addEventListener('click', () => {
  renderSettings()
  if (settingsModal) settingsModal.hidden = false
})
settingsCloseBtn?.addEventListener('click', () => {
  if (settingsModal) settingsModal.hidden = true
})
settingsModal?.addEventListener('click', e => {
  if (e.target === settingsModal) settingsModal.hidden = true
})

function selectCar(carId: CarId) {
  const prev = previewCarId
  previewCarId = carId
  buyFeedback = ''
  if (isCarUnlocked(carId)) {
    setSelectedCarId(carId)
  }
  renderPickers()
  if (prev !== carId) {
    window.dispatchEvent(new CustomEvent('bh-car-changed', { detail: carId }))
  }
}

function stepCar(delta: number) {
  const idx = Math.max(0, ALL_MENU_CARS.findIndex(c => c.id === previewCarId))
  const next = ALL_MENU_CARS[(idx + delta + ALL_MENU_CARS.length) % ALL_MENU_CARS.length]
  selectCar(next.id as CarId)
}

garagePrev?.addEventListener('click', () => stepCar(-1))
garageNext?.addEventListener('click', () => stepCar(1))

function renderGarageHero() {
  const car = ALL_MENU_CARS.find(c => c.id === previewCarId) ?? ALL_MENU_CARS[0]
  const owned = isCarUnlocked(car.id)
  const cls = car.topSpeedKmh >= 350 ? 'X' : car.topSpeedKmh >= 320 ? 'S2' : 'S1'
  if (garageClass) garageClass.textContent = `${cls} · ${car.tag.toUpperCase()}`
  if (garageName) garageName.textContent = car.name
  if (garageStats) {
    const speedPct = Math.min(100, Math.round((car.topSpeedKmh / 420) * 100))
    const accelPct = Math.min(100, Math.round((car.accelScale / 1.5) * 100))
    const gripPct = Math.min(100, Math.round((car.gripScale / 1.2) * 100))
    const nitroPct = Math.min(100, Math.round(72 + (car.powerScale - 1) * 45))
    garageStats.innerHTML = `
      <div class="stat-row"><span>Top Speed</span><div class="stat-track"><i style="width:${speedPct}%"></i></div><b>${car.topSpeedKmh}</b></div>
      <div class="stat-row"><span>Accel</span><div class="stat-track"><i style="width:${accelPct}%"></i></div><b>${(accelPct / 10).toFixed(1)}</b></div>
      <div class="stat-row"><span>Handling</span><div class="stat-track"><i style="width:${gripPct}%"></i></div><b>${(gripPct / 10).toFixed(1)}</b></div>
      <div class="stat-row"><span>Nitro</span><div class="stat-track"><i style="width:${nitroPct}%"></i></div><b>${(nitroPct / 10).toFixed(1)}</b></div>
    `
  }

  if (garageBuyRow) {
    if (owned) {
      garageBuyRow.innerHTML = `
        <span class="garage-owned-pill">${car.price === 0 ? '✓ FREE STARTER' : '✓ OWNED'}</span>
        <span class="garage-owned-sub">Ready to drive on both maps</span>
      `
    } else {
      const coins = getProgress().coins
      const canAfford = coins >= car.price
      const missing = car.price - coins
      garageBuyRow.innerHTML = `
        <button id="garage-buy-btn" type="button" class="garage-buy-btn${canAfford ? '' : ' locked'}">
          🔒 BUY FOR ${car.price.toLocaleString('en-US')} COINS
        </button>
        <span class="garage-buy-hint">${buyFeedback || (canAfford ? 'Tap to unlock permanently' : `Need ${missing.toLocaleString('en-US')} more coins`)}</span>
      `
      const buyBtn = garageBuyRow.querySelector<HTMLButtonElement>('#garage-buy-btn')
      buyBtn?.addEventListener('click', () => {
        const res = spendCoins(car.price)
        if (res.ok) {
          unlockCar(car.id)
          setSelectedCarId(car.id)
          buyFeedback = ''
          renderPickers()
        } else {
          buyFeedback = `Need ${(car.price - res.coins).toLocaleString('en-US')} more COINS — complete races or Daily Tasks!`
          renderGarageHero()
        }
      })
    }
  }

  if (paintPicker) {
    const activePaint = getSelectedPaint()
    paintPicker.innerHTML = ''
    for (const sw of PAINT_SWATCHES) {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'paint-dot' + (sw.hex === activePaint ? ' selected' : '')
      btn.setAttribute('role', 'radio')
      btn.setAttribute('aria-checked', String(sw.hex === activePaint))
      btn.setAttribute('aria-label', sw.name)
      btn.title = sw.name
      btn.style.background = sw.hex
        ? sw.hex
        : 'linear-gradient(135deg, #4f6b7a 0% 50%, #c8d6df 50% 100%)'
      btn.addEventListener('click', () => {
        setSelectedPaint(sw.hex)
        renderGarageHero()
      })
      paintPicker.append(btn)
    }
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
    makeGroup<GraphicsQuality>(
      'Graphics Quality',
      'Resolution & draw distance for Android APK',
      [
        { value: 'low', label: 'Low' },
        { value: 'medium', label: 'Medium' },
        { value: 'high', label: 'High' }
      ],
      s.graphics,
      graphics => updateSettings({ graphics })
    ),
    makeGroup<ControlMode>(
      'Steering Controls',
      'Choose steering input style',
      [
        { value: 'touch', label: 'Touch Buttons' },
        { value: 'tilt', label: 'Tilt' },
        { value: 'wheel', label: 'Steering Wheel' }
      ],
      s.controls,
      controls => updateSettings({ controls })
    )
  )

  const volCard = document.createElement('div')
  volCard.className = 'setting-card'
  volCard.innerHTML = `
    <div class="setting-head"><b>Sound Volume</b><span>Engine &amp; ambient audio (${s.volume}%)</span></div>
    <div class="vol-slider-row">
      <input id="settings-volume-slider" type="range" min="0" max="100" step="5" value="${s.volume}" aria-label="Sound Volume" />
      <b id="settings-volume-val">${s.volume}%</b>
    </div>
  `
  const slider = volCard.querySelector<HTMLInputElement>('#settings-volume-slider')!
  const valEl = volCard.querySelector<HTMLElement>('#settings-volume-val')!
  const headSub = volCard.querySelector<HTMLElement>('.setting-head span')!
  slider.addEventListener('input', () => {
    const v = Number(slider.value)
    valEl.textContent = `${v}%`
    headSub.textContent = `Engine & ambient audio (${v}%)`
    updateSettings({ volume: v })
  })
  settingsPanel.append(volCard)
}

export function renderPickers() {
  const activeMap = getSelectedMapId()
  const activeMode = getSelectedModeId()
  const progress = getProgress()
  const lvl = 1 + Math.floor(progress.coins / 500)

  if (levelBadge) levelBadge.textContent = `LVL ${lvl}`
  if (coinsBadge) coinsBadge.textContent = `${progress.coins.toLocaleString('en-US')} COINS`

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
      const isSelected = car.id === previewCarId
      const owned = isCarUnlocked(car.id)
      const card = document.createElement('button')
      card.type = 'button'
      card.className = 'car-card' + (isSelected ? ' selected' : '') + (owned ? '' : ' locked')
      card.setAttribute('role', 'radio')
      card.setAttribute('aria-checked', String(isSelected))
      const badgeText = owned ? (car.price === 0 ? 'FREE' : 'OWNED') : `🔒 ${car.price.toLocaleString('en-US')}`
      card.innerHTML = `
        <img class="car-thumb" src="${car.preview ?? '/preview.png'}" alt="${car.name}" draggable="false" />
        <div class="car-info">
          <div class="car-name">${car.name}</div>
          <div class="car-meta"><span>${car.topSpeedKmh} KM/H</span><b>${badgeText}</b></div>
        </div>
      `
      card.addEventListener('click', () => selectCar(car.id as CarId))
      carPicker.append(card)
    }
  }

  renderTasks()
  renderSettings()
}

function renderTasks() {
  const state = getDailyTasksState()
  if (tasksCountPill) tasksCountPill.textContent = `${state.completedCount} / ${state.tasks.length} DONE`
  if (tasksDot) tasksDot.hidden = state.claimableCount === 0
  if (!tasksList) return
  tasksList.innerHTML = ''
  for (const t of state.tasks) {
    const pct = Math.min(100, Math.round((t.progress / t.target) * 100))
    const row = document.createElement('div')
    row.className = 'task-item' + (t.claimed ? ' claimed' : t.completed ? ' ready' : '')
    row.innerHTML = `
      <div class="task-main">
        <div class="task-title-row">
          <b>${t.title}</b>
          <span class="task-reward">+${t.reward} COINS</span>
        </div>
        <p>${t.description}</p>
        <div class="task-progress-row">
          <div class="task-bar"><i style="width:${pct}%"></i></div>
          <span>${t.progressLabel}</span>
        </div>
      </div>
      <div class="task-action">
        <button type="button" class="task-claim-btn${t.completed && !t.claimed ? ' ready' : ''}" ${!t.completed || t.claimed ? 'disabled' : ''}>
          ${t.claimed ? '✓ CLAIMED' : t.completed ? 'CLAIM' : 'IN PROGRESS'}
        </button>
      </div>
    `
    const btn = row.querySelector<HTMLButtonElement>('.task-claim-btn')
    btn?.addEventListener('click', () => {
      const res = claimDailyTask(t.id)
      if (res.ok) renderPickers()
    })
    tasksList.append(row)
  }
}
renderPickers()

const musicSongName = document.querySelector<HTMLElement>('#music-song-name')
const musicPlayToggle = document.querySelector<HTMLButtonElement>('#music-play-toggle')
const musicVolumeSlider = document.querySelector<HTMLInputElement>('#music-volume-slider')
const musicVolumeVal = document.querySelector<HTMLElement>('#music-volume-val')
const musicPickBtn = document.querySelector<HTMLButtonElement>('#music-pick-btn')
const musicResetBtn = document.querySelector<HTMLButtonElement>('#music-reset-btn')
const musicFileInput = document.querySelector<HTMLInputElement>('#music-file-input')

musicPlayer.subscribe(state => {
  if (musicSongName) musicSongName.textContent = state.songName
  if (musicPlayToggle) {
    musicPlayToggle.disabled = !state.hasCustom
    musicPlayToggle.textContent = state.playing ? 'Pause' : 'Play'
  }
  if (musicVolumeSlider) musicVolumeSlider.value = String(state.volume)
  if (musicVolumeVal) musicVolumeVal.textContent = `${state.volume}%`
  if (musicPickBtn) musicPickBtn.textContent = state.hasCustom ? 'Change Music' : 'Select from Device'
  if (musicResetBtn) musicResetBtn.hidden = !state.hasCustom
})

musicPickBtn?.addEventListener('click', () => musicFileInput?.click())
musicFileInput?.addEventListener('change', () => {
  const file = musicFileInput.files?.[0]
  if (file) {
    void musicPlayer.loadFile(file)
    musicFileInput.value = ''
  }
})
musicPlayToggle?.addEventListener('click', () => {
  void musicPlayer.togglePlay()
})
musicVolumeSlider?.addEventListener('input', () => {
  musicPlayer.setVolume(Number(musicVolumeSlider.value))
})
musicResetBtn?.addEventListener('click', () => {
  void musicPlayer.resetToDefault()
})
void musicPlayer.init()

export function showMap(station: number, audio: ReturnType<typeof sound>, initialStep: MenuStep = 'home') {
  previewCarId = getSelectedCarId()
  buyFeedback = ''
  renderPickers()
  setMenuTab(initialStep === 'home' ? 'home' : activeTab === 'home' ? 'modes' : activeTab)
  north.disabled = true
  forzaMenu.hidden = false
  if (settingsModal) settingsModal.hidden = true
  document.body.classList.add('mapping')

  return new Promise<MapChoice>(resolve => {
    const events = new AbortController()
    const options = { signal: events.signal }

    function close(choice: MapChoice) {
      document.querySelector<HTMLDialogElement>('#rankings[open]')?.close()
      events.abort()
      forzaMenu.hidden = true
      if (settingsModal) settingsModal.hidden = true
      north.disabled = false
      document.body.classList.remove('mapping', 'garage-zoom')
      resolve(choice)
    }

    play.addEventListener(
      'click',
      () => {
        if (!isCarUnlocked(previewCarId)) {
          const lockedCar = ALL_MENU_CARS.find(c => c.id === previewCarId)
          buyFeedback = `Unlock ${lockedCar?.name ?? 'this car'} first or select an owned car!`
          setMenuTab('garage')
          renderGarageHero()
          return
        }
        audio.unlock()
        musicPlayer.startGameplayMusic()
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
        if (e.code === 'Escape' && settingsModal && !settingsModal.hidden) {
          e.preventDefault()
          settingsModal.hidden = true
          return
        }
        if (e.code === 'Enter') {
          e.preventDefault()
          play.click()
        }
      },
      options
    )
  })
}
