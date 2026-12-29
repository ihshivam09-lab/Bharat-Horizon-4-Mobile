export type MapId = 'sundarbans' | 'gir'
export type CarId = 'r34' | 'mclaren' | 'bugatti'
export type MenuCarId = CarId | 'corsa' | 'falco' | 'strale'

export type CarSpec = {
  id: CarId
  name: string
  tag: string
  topSpeedKmh: number
  powerScale: number
  maxSpeedScale: number
  gripScale: number
  preview: string
}

export type MenuCarSpec = {
  id: MenuCarId
  map: MapId
  girIndex?: number
  name: string
  tag: string
  topSpeedKmh: number
  preview?: string
}

export const CAR_LIST: CarSpec[] = [
  {
    id: 'r34',
    name: 'Skyline GT-R R34',
    tag: 'JDM Drift',
    topSpeedKmh: 250,
    powerScale: 1,
    maxSpeedScale: 1,
    gripScale: 1,
    preview: '/cars/r34.png'
  },
  {
    id: 'mclaren',
    name: 'McLaren MP4-21',
    tag: 'F1 Aero',
    topSpeedKmh: 315,
    powerScale: 1.24,
    maxSpeedScale: 1.26,
    gripScale: 1.16,
    preview: '/cars/mclaren.png'
  },
  {
    id: 'bugatti',
    name: 'Bugatti Bolide',
    tag: 'Hypercar',
    topSpeedKmh: 380,
    powerScale: 1.45,
    maxSpeedScale: 1.52,
    gripScale: 1.08,
    preview: '/cars/bugatti.png'
  }
]

export const ALL_MENU_CARS: MenuCarSpec[] = [
  ...CAR_LIST.map(c => ({ id: c.id as MenuCarId, map: 'sundarbans' as MapId, name: c.name, tag: c.tag, topSpeedKmh: c.topSpeedKmh, preview: c.preview })),
  { id: 'corsa', map: 'gir', girIndex: 0, name: 'Corsa 6S', tag: 'Gir Forest · Flat-6', topSpeedKmh: 305, preview: '/plates/5.webp' },
  { id: 'falco', map: 'gir', girIndex: 1, name: 'Falco R', tag: 'Gir Forest · V10', topSpeedKmh: 335, preview: '/plates/8.webp' },
  { id: 'strale', map: 'gir', girIndex: 2, name: 'Strale 82', tag: 'Gir Forest · Turbo V6', topSpeedKmh: 278, preview: '/plates/6.webp' }
]

export const CARS: Record<CarId, CarSpec> = {
  r34: CAR_LIST[0],
  mclaren: CAR_LIST[1],
  bugatti: CAR_LIST[2]
}

const STORAGE_KEY = 'bharat-horizon-car'
const MAP_KEY = 'bharat-horizon-map'
const GIR_CAR_KEY = 'bharat-horizon-gir-car'

export function getSelectedCarId(): CarId {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    if (saved === 'r34' || saved === 'mclaren' || saved === 'bugatti') return saved
  } catch { /* Storage unavailable */ }
  return 'r34'
}

export function setSelectedCarId(id: CarId) {
  try {
    localStorage.setItem(STORAGE_KEY, id)
  } catch { /* Storage unavailable */ }
}

export function getSelectedMapId(): MapId {
  try {
    const saved = localStorage.getItem(MAP_KEY)
    if (saved === 'sundarbans' || saved === 'gir') return saved
  } catch { /* Storage unavailable */ }
  return 'sundarbans'
}

export function setSelectedMapId(id: MapId) {
  try {
    localStorage.setItem(MAP_KEY, id)
  } catch { /* Storage unavailable */ }
}

export function getSelectedGirCarIndex(): number {
  try {
    const n = Number(localStorage.getItem(GIR_CAR_KEY))
    if (n === 0 || n === 1 || n === 2) return n
  } catch { /* Storage unavailable */ }
  return 0
}

export function setSelectedGirCarIndex(idx: number) {
  try {
    localStorage.setItem(GIR_CAR_KEY, String(idx))
  } catch { /* Storage unavailable */ }
}
