import { addCoins } from './gameModes.ts'

export type DailyTaskId =
  | 'drive-5km'
  | 'top-speed-200'
  | 'drift-8k'
  | 'near-miss-8'
  | 'finish-3-events'

export interface DailyTaskDef {
  id: DailyTaskId
  title: string
  description: string
  target: number
  reward: number
  unit: 'km' | 'kmh' | 'pts' | 'count'
}

export interface DailyTaskView extends DailyTaskDef {
  progress: number
  completed: boolean
  claimed: boolean
  progressLabel: string
}

interface StoredDailyState {
  date: string
  progress: Record<DailyTaskId, number>
  claimed: Record<DailyTaskId, boolean>
}

const TASKS_STORAGE_KEY = 'bharat-horizon-daily-tasks-v1'

export const DAILY_TASKS: DailyTaskDef[] = [
  {
    id: 'drive-5km',
    title: 'Road Warrior',
    description: 'Drive 5.0 km across Sundarbans or Gir Forest',
    target: 5000,
    reward: 150,
    unit: 'km'
  },
  {
    id: 'top-speed-200',
    title: 'Speed Demon',
    description: 'Hit 200 KM/H top speed in any event or free roam',
    target: 200,
    reward: 120,
    unit: 'kmh'
  },
  {
    id: 'drift-8k',
    title: 'Drift King',
    description: 'Score 8,000 drift points in Drift Challenge',
    target: 8000,
    reward: 200,
    unit: 'pts'
  },
  {
    id: 'near-miss-8',
    title: 'Close Shave',
    description: 'Pull off 8 Near Misses in Traffic Dodge',
    target: 8,
    reward: 180,
    unit: 'count'
  },
  {
    id: 'finish-3-events',
    title: 'Event Finisher',
    description: 'Complete 3 timed events (Sprint, Drift, Dodge, or Time Trial)',
    target: 3,
    reward: 250,
    unit: 'count'
  }
]

function todayKey(): string {
  try {
    return new Date().toLocaleDateString('en-CA')
  } catch {
    return new Date().toISOString().slice(0, 10)
  }
}

function emptyState(date: string): StoredDailyState {
  return {
    date,
    progress: {
      'drive-5km': 0,
      'top-speed-200': 0,
      'drift-8k': 0,
      'near-miss-8': 0,
      'finish-3-events': 0
    },
    claimed: {
      'drive-5km': false,
      'top-speed-200': false,
      'drift-8k': false,
      'near-miss-8': false,
      'finish-3-events': false
    }
  }
}

function loadState(): StoredDailyState {
  const today = todayKey()
  try {
    const raw = localStorage.getItem(TASKS_STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<StoredDailyState>
      if (parsed.date === today) {
        const base = emptyState(today)
        for (const t of DAILY_TASKS) {
          const p = parsed.progress?.[t.id]
          if (typeof p === 'number' && Number.isFinite(p) && p >= 0) {
            base.progress[t.id] = p
          }
          base.claimed[t.id] = Boolean(parsed.claimed?.[t.id])
        }
        return base
      }
    }
  } catch {}
  const fresh = emptyState(today)
  saveState(fresh)
  return fresh
}

function saveState(state: StoredDailyState) {
  try {
    localStorage.setItem(TASKS_STORAGE_KEY, JSON.stringify(state))
  } catch {}
}

function formatProgress(def: DailyTaskDef, val: number): string {
  const clamped = Math.min(def.target, val)
  if (def.unit === 'km') {
    return `${(clamped / 1000).toFixed(1)} / ${(def.target / 1000).toFixed(1)} km`
  }
  if (def.unit === 'kmh') {
    return `${Math.round(clamped)} / ${def.target} KM/H`
  }
  if (def.unit === 'pts') {
    return `${Math.round(clamped).toLocaleString('en-US')} / ${def.target.toLocaleString('en-US')} PTS`
  }
  return `${Math.round(clamped)} / ${def.target}`
}

export function getDailyTasksState() {
  const state = loadState()
  const tasks: DailyTaskView[] = DAILY_TASKS.map(def => {
    const progress = Math.min(def.target, state.progress[def.id] ?? 0)
    const completed = progress >= def.target
    const claimed = Boolean(state.claimed[def.id])
    return {
      ...def,
      progress,
      completed,
      claimed,
      progressLabel: formatProgress(def, progress)
    }
  })
  const claimableCount = tasks.filter(t => t.completed && !t.claimed).length
  const completedCount = tasks.filter(t => t.completed).length
  return { date: state.date, tasks, claimableCount, completedCount }
}

export function claimDailyTask(id: DailyTaskId): { ok: boolean; reward: number; totalCoins: number } {
  const state = loadState()
  const def = DAILY_TASKS.find(t => t.id === id)
  if (!def) return { ok: false, reward: 0, totalCoins: addCoins(0) }
  const progress = state.progress[id] ?? 0
  if (progress < def.target || state.claimed[id]) {
    return { ok: false, reward: 0, totalCoins: addCoins(0) }
  }
  state.claimed[id] = true
  saveState(state)
  const totalCoins = addCoins(def.reward)
  return { ok: true, reward: def.reward, totalCoins }
}

let pendingMeters = 0
export function recordTaskDistance(deltaMeters: number) {
  if (!Number.isFinite(deltaMeters) || deltaMeters <= 0) return
  pendingMeters += deltaMeters
  if (pendingMeters < 25) return
  const add = pendingMeters
  pendingMeters = 0
  const state = loadState()
  if (state.progress['drive-5km'] >= 5000) return
  state.progress['drive-5km'] = Math.min(5000, state.progress['drive-5km'] + add)
  saveState(state)
}

export function recordTaskTopSpeed(kmh: number) {
  if (!Number.isFinite(kmh) || kmh <= 0) return
  const state = loadState()
  const rounded = Math.round(kmh)
  if (rounded > state.progress['top-speed-200']) {
    state.progress['top-speed-200'] = Math.min(200, rounded)
    saveState(state)
  }
}

export function recordTaskDriftScore(pts: number) {
  if (!Number.isFinite(pts) || pts <= 0) return
  const state = loadState()
  if (state.progress['drift-8k'] >= 8000) return
  state.progress['drift-8k'] = Math.min(8000, state.progress['drift-8k'] + Math.round(pts))
  saveState(state)
}

export function recordTaskNearMiss(count = 1) {
  if (!Number.isFinite(count) || count <= 0) return
  const state = loadState()
  if (state.progress['near-miss-8'] >= 8) return
  state.progress['near-miss-8'] = Math.min(8, state.progress['near-miss-8'] + Math.round(count))
  saveState(state)
}

export function recordTaskEventComplete() {
  const state = loadState()
  if (state.progress['finish-3-events'] >= 3) return
  state.progress['finish-3-events'] = Math.min(3, state.progress['finish-3-events'] + 1)
  saveState(state)
}
