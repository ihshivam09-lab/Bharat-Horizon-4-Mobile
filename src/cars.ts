export type CarId = 'r34' | 'mclaren' | 'bugatti'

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

export const CARS: Record<CarId, CarSpec> = {
  r34: CAR_LIST[0],
  mclaren: CAR_LIST[1],
  bugatti: CAR_LIST[2]
}

const STORAGE_KEY = 'bharat-horizon-car'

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
