export type CarId = 'r34' | 'mclaren' | 'bugatti' | 'corsa' | 'falco' | 'strale'
export type MenuCarId = CarId
export type MapId = 'sundarbans' | 'gir'

export interface CarSpec {
  id: CarId
  name: string
  tag: string
  topSpeedKmh: number
  accelScale: number
  powerScale: number
  maxSpeedScale: number
  gripScale: number
  preview: string
  girIndex: number
  powerHp: number
  weightKg: number
  engine: string
  description: string
  price: number
}

export const CAR_LIST: CarSpec[] = [
  {
    id: 'r34',
    name: 'Skyline GT-R R34',
    tag: 'JDM Legend',
    topSpeedKmh: 280,
    accelScale: 1.0,
    powerScale: 1.0,
    maxSpeedScale: 1.0,
    gripScale: 1.0,
    preview: '/cars/r34.png',
    girIndex: 3,
    powerHp: 330,
    weightKg: 1540,
    engine: 'Twin-Turbo Inline-6',
    description: 'Balanced AWD drift machine tuned for tight switchbacks and coastal bends.',
    price: 0
  },
  {
    id: 'mclaren',
    name: 'McLaren MP4-21',
    tag: 'Formula V8',
    topSpeedKmh: 355,
    accelScale: 1.32,
    powerScale: 1.32,
    maxSpeedScale: 1.27,
    gripScale: 1.16,
    preview: '/cars/mclaren.png',
    girIndex: 4,
    powerHp: 780,
    weightKg: 605,
    engine: '2.4L Naturally Aspirated V8',
    description: 'Featherweight open-wheel aero chassis with razor-sharp steering response.',
    price: 28000
  },
  {
    id: 'bugatti',
    name: 'Bugatti Bolide',
    tag: 'Hyper Track',
    topSpeedKmh: 420,
    accelScale: 1.48,
    powerScale: 1.48,
    maxSpeedScale: 1.5,
    gripScale: 1.18,
    preview: '/cars/bugatti.png',
    girIndex: 5,
    powerHp: 1600,
    weightKg: 1450,
    engine: '8.0L Quad-Turbo W16',
    description: 'Extreme track-focused hypercar delivering relentless top-end velocity.',
    price: 45000
  },
  {
    id: 'corsa',
    name: 'Corsa 6S',
    tag: 'GT Twin-Turbo',
    topSpeedKmh: 305,
    accelScale: 1.12,
    powerScale: 1.12,
    maxSpeedScale: 1.09,
    gripScale: 1.05,
    preview: '/plates/5.webp',
    girIndex: 0,
    powerHp: 518,
    weightKg: 1510,
    engine: 'Twin-Turbo Flat Six',
    description: 'Precision grand tourer built for high-speed mountain hairpins.',
    price: 9000
  },
  {
    id: 'falco',
    name: 'Falco R',
    tag: 'V10 Track',
    topSpeedKmh: 335,
    accelScale: 1.24,
    powerScale: 1.24,
    maxSpeedScale: 1.2,
    gripScale: 1.1,
    preview: '/plates/8.webp',
    girIndex: 1,
    powerHp: 702,
    weightKg: 1430,
    engine: 'Naturally Aspirated V10',
    description: 'High-revving V10 supercar with aggressive downforce and cornering grip.',
    price: 16500
  },
  {
    id: 'strale',
    name: 'Strale 82',
    tag: 'Classic Rally',
    topSpeedKmh: 278,
    accelScale: 1.04,
    powerScale: 1.04,
    maxSpeedScale: 0.99,
    gripScale: 0.98,
    preview: '/plates/6.webp',
    girIndex: 2,
    powerHp: 362,
    weightKg: 1150,
    engine: 'Turbocharged V6',
    description: 'Iconic 1982 homologation special — light, playful, and eager to slide.',
    price: 4500
  }
]

export const MAPS: Array<{ id: MapId; name: string; tag: string }> = [
  { id: 'sundarbans', name: 'Sundarbans', tag: 'Mangrove Loop' },
  { id: 'gir', name: 'Gir Forest', tag: '24 km · Crash & Traffic' }
]

export const ALL_MENU_CARS = CAR_LIST

export const CARS: Record<CarId, CarSpec> = {
  r34: CAR_LIST[0],
  mclaren: CAR_LIST[1],
  bugatti: CAR_LIST[2],
  corsa: CAR_LIST[3],
  falco: CAR_LIST[4],
  strale: CAR_LIST[5]
}

const STORAGE_KEY = 'bharat-horizon-car'
const MAP_STORAGE_KEY = 'bharat-horizon-map'
const GIR_CAR_STORAGE_KEY = 'bharat-horizon-gir-car'
const UNLOCKED_CARS_KEY = 'bharat-horizon-unlocked-cars'

export const FREE_CAR_ID: CarId = 'r34'

export function getUnlockedCarIds(): CarId[] {
  try {
    const raw = localStorage.getItem(UNLOCKED_CARS_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (Array.isArray(parsed)) {
        const valid = parsed.filter((id): id is CarId => typeof id === 'string' && id in CARS)
        if (!valid.includes(FREE_CAR_ID)) valid.unshift(FREE_CAR_ID)
        return valid
      }
    }
  } catch {}
  return [FREE_CAR_ID]
}

export function isCarUnlocked(id: CarId): boolean {
  return id === FREE_CAR_ID || getUnlockedCarIds().includes(id)
}

export function unlockCar(id: CarId) {
  const list = getUnlockedCarIds()
  if (!list.includes(id)) {
    list.push(id)
    try {
      localStorage.setItem(UNLOCKED_CARS_KEY, JSON.stringify(list))
    } catch {}
  }
}

export function getSelectedCarId(): CarId {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    if (saved && saved in CARS && isCarUnlocked(saved as CarId)) return saved as CarId
  } catch {}
  return FREE_CAR_ID
}

export function setSelectedCarId(id: CarId) {
  try {
    localStorage.setItem(STORAGE_KEY, id)
    localStorage.setItem(GIR_CAR_STORAGE_KEY, String(CARS[id].girIndex))
  } catch {}
}

export function getSelectedMapId(): MapId {
  try {
    const saved = localStorage.getItem(MAP_STORAGE_KEY)
    if (saved === 'sundarbans' || saved === 'gir') return saved
  } catch {}
  return 'sundarbans'
}

export function setSelectedMapId(id: MapId) {
  try {
    localStorage.setItem(MAP_STORAGE_KEY, id)
  } catch {}
}

export function getSelectedGirCarIndex(): number {
  return CARS[getSelectedCarId()].girIndex
}

export function setSelectedGirCarIndex(index: number) {
  const found = CAR_LIST.find((c) => c.girIndex === index)
  if (found) setSelectedCarId(found.id)
}
