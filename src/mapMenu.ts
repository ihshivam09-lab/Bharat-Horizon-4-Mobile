import { Vector2 } from 'three'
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
  getProgress,
  getSelectedModeId,
  setSelectedModeId,
  type GameModeId
} from './gameModes.ts'
import { length, meters } from './map.ts'
import { course, mapWidth, mapHeight, mapPoint, pickRoad } from './mapProjection.ts'
import type { sound } from './sound.ts'

export type MapChoice =
  | { station: number, action: 'preview' | 'drive', mode?: GameModeId }
  | { key: KeyboardEvent, held: boolean }
  | HashChangeEvent

const map = document.querySelector<HTMLElement>('#map')!
const aerial = document.querySelector<HTMLElement>('#aerial')!
const photo = aerial.querySelector('img')!
const trace = aerial.querySelector('svg')!
const marker = document.querySelector<HTMLElement>('#marker')!
const north = document.querySelector<HTMLButtonElement>('#north')!
const play = document.querySelector<HTMLButtonElement>('#play')!
const shortcuts = document.querySelector<HTMLDetailsElement>('#shortcuts')!
const mapPicker = document.querySelector<HTMLElement>('#map-picker')
const modePicker = document.querySelector<HTMLElement>('#mode-picker')
const coinsBadge = document.querySelector<HTMLElement>('#coins-badge')
const carPicker = document.querySelector<HTMLElement>('#car-picker')
const compact = matchMedia('(max-width: 900px), (max-height: 580px)')
shortcuts.open = !compact.matches
compact.addEventListener('change', () => { shortcuts.open = !compact.matches })

const MAPS = [
  { id: 'sundarbans' as const, name: '1. Sundarbans', sub: '3.56 km · Forest & Lake' },
  { id: 'gir' as const, name: '2. Gir Forest', sub: '24 km · Crash, Tyre Burst & Traffic' }
]

const sundarbansPhoto = new URL('../assets/north-shore.webp', import.meta.url).href
const girPhoto = '/plates/2.webp'

const previewModal = document.querySelector<HTMLElement>('#car-preview-modal')
const previewImg = document.querySelector<HTMLImageElement>('#car-preview-img')
const previewTag = document.querySelector<HTMLElement>('#car-preview-tag')
const previewName = document.querySelector<HTMLElement>('#car-preview-name')
const previewDesc = document.querySelector<HTMLElement>('#car-preview-desc')
const previewSpecs = document.querySelector<HTMLElement>('#car-preview-specs')
const previewSelect = document.querySelector<HTMLButtonElement>('#car-preview-select')
const previewClose = document.querySelector<HTMLButtonElement>('#car-preview-close')
let previewTarget: (typeof ALL_MENU_CARS)[number] | null = null

function openCarPreview(car: (typeof ALL_MENU_CARS)[number]) {
  if (!previewModal || !previewImg || !previewName || !previewSpecs) return
  previewTarget = car
  previewImg.src = car.preview ?? '/preview.png'
  previewImg.alt = car.name
  if (previewTag) previewTag.textContent = car.tag
  previewName.textContent = car.name
  if (previewDesc) previewDesc.textContent = car.description
  previewSpecs.innerHTML = `
    <div class="car-spec-cell"><span>Top Speed</span><b>${car.topSpeedKmh} KM/H</b></div>
    <div class="car-spec-cell"><span>Power</span><b>${car.powerHp} HP</b></div>
    <div class="car-spec-cell"><span>Weight</span><b>${car.weightKg} KG</b></div>
    <div class="car-spec-cell"><span>Engine</span><b>${car.engine}</b></div>
    <div class="car-spec-cell car-spec-wide"><span>Maps</span><b>Sundarbans &amp; Gir Forest</b></div>
  `
  previewModal.hidden = false
}

function closeCarPreview() {
  if (previewModal) previewModal.hidden = true
  previewTarget = null
}

previewClose?.addEventListener('click', closeCarPreview)
previewModal?.addEventListener('click', e => {
  if (e.target === previewModal) closeCarPreview()
})
previewSelect?.addEventListener('click', () => {
  if (previewTarget) {
    setSelectedCarId(previewTarget.id as CarId)
    renderPickers()
  }
  closeCarPreview()
})

function syncMapPreview() {
  const activeMap = getSelectedMapId()
  const isGir = activeMap === 'gir'
  photo.src = isGir ? girPhoto : sundarbansPhoto
  trace.style.display = isGir ? 'none' : ''
  marker.style.display = isGir ? 'none' : ''
  const sub = document.querySelector('#subtitle')
  if (sub) {
    sub.textContent = isGir
      ? 'Gir Forest  ·  24.00 km · Crash, Tyre Burst & Traffic'
      : 'Sundarbans  ·  ' + ((length * meters) / 1000).toFixed(2) + ' km loop'
  }
}

function renderPickers() {
  const activeMap = getSelectedMapId()
  const activeMode = getSelectedModeId()
  const activeCar = getSelectedCarId()

  if (coinsBadge) {
    coinsBadge.textContent = `${getProgress().coins.toLocaleString('en-US')} COINS`
  }

  if (mapPicker) {
    mapPicker.innerHTML = ''
    for (const m of MAPS) {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'map-pill' + (m.id === activeMap ? ' selected' : '')
      btn.setAttribute('role', 'radio')
      btn.setAttribute('aria-checked', String(m.id === activeMap))
      btn.innerHTML = `<b>${m.name}</b><span>${m.sub}</span>`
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
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'mode-pill' + (gm.id === activeMode ? ' selected' : '')
      btn.setAttribute('role', 'radio')
      btn.setAttribute('aria-checked', String(gm.id === activeMode))
      btn.innerHTML = `<b>${gm.name}</b><span>${gm.tag}</span>`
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
      const card = document.createElement('div')
      card.className = 'car-card' + (isSelected ? ' selected' : '')
      card.setAttribute('role', 'radio')
      card.setAttribute('tabindex', '0')
      card.setAttribute('aria-checked', String(isSelected))
      card.innerHTML = `
        <img class="car-thumb" src="${car.preview ?? '/preview.png'}" alt="${car.name}" draggable="false" />
        <div class="car-info">
          <div class="car-name">${car.name}</div>
          <div class="car-meta"><span>${car.tag}</span><b>${car.topSpeedKmh} KM/H</b></div>
          <button type="button" class="car-preview-btn">Preview</button>
        </div>
      `
      const selectThis = () => {
        setSelectedCarId(car.id as CarId)
        renderPickers()
      }
      card.querySelector('.car-preview-btn')!.addEventListener('click', e => {
        e.stopPropagation()
        openCarPreview(car)
      })
      card.addEventListener('click', selectThis)
      card.addEventListener('keydown', e => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          selectThis()
        }
      })
      carPicker.append(card)
    }
  }
  syncMapPreview()
}
renderPickers()

export function showMap(station: number, audio: ReturnType<typeof sound>) {
  trace.setAttribute('viewBox', `0 0 ${mapWidth} ${mapHeight}`)
  trace.querySelector('polyline')!.setAttribute('points', course.map(p => p.x + ',' + p.y).join(' '))
  document.querySelector('h1')!.textContent = 'THE BEAUTY OF BHARAT'
  renderPickers()
  document.body.classList.add('mapping')
  map.hidden = false
  const pin = mapPoint(station)
  marker.style.left = pin.x / mapWidth * 100 + '%'
  marker.style.top = pin.y / mapHeight * 100 + '%'

  north.disabled = true
  const centre = new Vector2()
  let portrait = false, scale = 1
  function fit() {
    const w = map.clientWidth, h = map.clientHeight
    portrait = w / h < .82
    const cover = getSelectedMapId() === 'gir' || matchMedia('(any-pointer: coarse)').matches || w <= 900
    scale = (cover ? Math.max : Math.min)((portrait ? h : w) / mapWidth, (portrait ? w : h) / mapHeight)
    centre.set(w / 2, h / 2)
    aerial.style.width = mapWidth * scale + 'px'
    aerial.style.height = mapHeight * scale + 'px'
    const rotation = portrait ? 'rotate(-90deg)' : ''
    aerial.style.transform = 'translate(-50%, -50%) ' + rotation
    north.querySelector('svg')!.style.transform = rotation
  }
  fit()
  const observer = new ResizeObserver(fit)
  observer.observe(map)

  return new Promise<MapChoice>(resolve => {
    const events = new AbortController()
    const options = { signal: events.signal }
    function close(choice: MapChoice) {
      document.querySelector<HTMLDialogElement>('#rankings[open]')?.close()
      events.abort()
      observer.disconnect()
      map.hidden = true
      north.disabled = false
      document.body.classList.remove('mapping')
      resolve(choice)
    }
    function choose(s: number, pointer: string) {
      close({ station: s, action: pointer === 'touch' ? 'drive' : 'preview' })
    }
    play.addEventListener('click', () => {
      audio.unlock()
      const activeMode = getSelectedModeId()
      if (getSelectedMapId() === 'gir') {
        location.href = `/gir-forest.html?car=${getSelectedCarId()}&mode=${activeMode}`
        return
      }
      close({ station, action: 'drive', mode: activeMode })
    }, options)
    marker.addEventListener('click', e => choose(station, e.pointerType), options)
    window.addEventListener('hashchange', close, options)
    window.addEventListener('keydown', e => {
      if (document.querySelector('dialog[open]') || e.metaKey || e.ctrlKey || e.altKey || e.repeat) return
      if (e.code === 'KeyH') return void document.body.classList.toggle('clean')
      if (e.target instanceof Element && e.target.closest('button, summary, a[href]') &&
          (e.key === 'Enter' || e.code === 'Space')) return
      if (e.key === 'Enter') return play.click()
      if (!['KeyW', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'Space', 'KeyC'].includes(e.code) && !/^[0-9]$/.test(e.key)) return
      if (e.code === 'KeyW' || e.code === 'ArrowUp') audio.unlock()
      e.preventDefault()
      close({ key: e, held: true })
    }, options)

    // Only a single tap or click should select a start.
    const down = new Vector2()
    let pointer: number | undefined
    map.addEventListener('pointerdown', e => {
      if (!e.isPrimary || e.button !== 0 || e.target === marker) {
        pointer = undefined
        return
      }
      pointer = e.pointerId
      map.setPointerCapture(pointer)
      down.set(e.clientX, e.clientY)
    }, options)
    map.addEventListener('pointermove', e => {
      if (pointer === e.pointerId && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5)
        pointer = undefined
    }, options)
    map.addEventListener('pointerup', e => {
      if (pointer !== e.pointerId) return
      pointer = undefined
      const point = new Vector2(e.clientX, e.clientY).sub(centre)
      if (portrait) point.set(-point.y, point.x)
      point.divideScalar(scale).add(new Vector2(mapWidth / 2, mapHeight / 2))
      const hit = pickRoad(point, Math.max(22, (e.pointerType === 'touch' ? 18 : 8) / scale))
      if (hit !== undefined) choose(hit, e.pointerType)
    }, options)
  })
}
