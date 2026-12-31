import * as T from 'three'
import {
  recordTaskDistance,
  recordTaskDriftScore,
  recordTaskEventComplete,
  recordTaskNearMiss,
  recordTaskTopSpeed
} from './tasks.ts'

export type GameModeId = 'freeroam' | 'checkpoint' | 'drift' | 'dodge' | 'timetrial'

export interface GameModeMeta {
  id: GameModeId
  name: string
  tag: string
  rewardBase: number
}

export const GAME_MODES: GameModeMeta[] = [
  { id: 'freeroam', name: 'Free Roam', tag: '+15 Coins / km', rewardBase: 15 },
  { id: 'checkpoint', name: 'Checkpoint Sprint', tag: '10 Gates · Race', rewardBase: 110 },
  { id: 'drift', name: 'Drift Challenge', tag: '2:00 · 1x–5x', rewardBase: 120 },
  { id: 'dodge', name: 'Traffic Dodge', tag: 'Highway Rush', rewardBase: 90 },
  { id: 'timetrial', name: 'Time Trial', tag: 'Speed Traps', rewardBase: 130 }
]

const MODE_STORAGE_KEY = 'bharat-horizon-mode'
const PROGRESS_STORAGE_KEY = 'bharat-horizon-progress-v1'

export interface PlayerProgress {
  coins: number
  bestScores: Record<string, number>
  bestTimes: Record<string, number>
}

export function getSelectedModeId(): GameModeId {
  try {
    const saved = localStorage.getItem(MODE_STORAGE_KEY)
    if (GAME_MODES.some(m => m.id === saved)) return saved as GameModeId
  } catch {}
  return 'freeroam'
}

export function setSelectedModeId(id: GameModeId) {
  try {
    localStorage.setItem(MODE_STORAGE_KEY, id)
  } catch {}
}

export function getProgress(): PlayerProgress {
  try {
    const raw = localStorage.getItem(PROGRESS_STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      return {
        coins: Number.isFinite(parsed.coins) ? Math.max(0, Math.round(parsed.coins)) : 0,
        bestScores: typeof parsed.bestScores === 'object' && parsed.bestScores ? parsed.bestScores : {},
        bestTimes: typeof parsed.bestTimes === 'object' && parsed.bestTimes ? parsed.bestTimes : {}
      }
    }
  } catch {}
  return { coins: 0, bestScores: {}, bestTimes: {} }
}

function saveProgress(p: PlayerProgress) {
  try {
    localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(p))
  } catch {}
}

export function addCoins(amount: number): number {
  const p = getProgress()
  p.coins = Math.max(0, p.coins + Math.round(amount))
  saveProgress(p)
  return p.coins
}

export function spendCoins(amount: number): { ok: boolean; coins: number } {
  const p = getProgress()
  const cost = Math.max(0, Math.round(amount))
  if (p.coins < cost) return { ok: false, coins: p.coins }
  p.coins -= cost
  saveProgress(p)
  return { ok: true, coins: p.coins }
}

export function recordBestScore(key: string, score: number): boolean {
  const p = getProgress()
  const rounded = Math.round(score)
  if (rounded > (p.bestScores[key] ?? 0)) {
    p.bestScores[key] = rounded
    saveProgress(p)
    return true
  }
  return false
}

export function recordBestTime(key: string, ms: number): boolean {
  const p = getProgress()
  const rounded = Math.round(ms)
  if (rounded > 0 && (p.bestTimes[key] === undefined || rounded < p.bestTimes[key])) {
    p.bestTimes[key] = rounded
    saveProgress(p)
    return true
  }
  return false
}

export function formatTimeMs(ms: number): string {
  const totalSec = Math.max(0, ms / 1000)
  const mins = Math.floor(totalSec / 60)
  const secs = Math.floor(totalSec % 60)
  const tenths = Math.floor((totalSec * 10) % 10)
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`
}

export interface ModeSummary {
  title: string
  subtitle: string
  statLabel: string
  statValue: string
  coinsEarned: number
  isRecord: boolean
}

export interface ModeHudState {
  active: boolean
  mode: GameModeId
  countdownText: string
  lockedControls: boolean
  badge: string
  primary: string
  secondary: string
  flashText: string
  summary: ModeSummary | null
}

// Object-pooled 3D mode controller for Sundarbans (zero per-frame allocations, low draw calls)
export function createSundarbansModes(
  scene: T.Scene,
  at: (s: number) => T.Vector3,
  frame: (s: number) => { dir: T.Vector3; right: T.Vector3 },
  ground: (x: number, z: number) => number,
  meters: number,
  circuitLen: number
) {
  // 1. Single reusable glowing Checkpoint Ring
  const cpGeo = new T.TorusGeometry(0.42, 0.032, 8, 28)
  const cpMat = new T.MeshBasicMaterial({ color: 0xffbd38, transparent: true, opacity: 0.9 })
  const cpMesh = new T.Mesh(cpGeo, cpMat)
  cpMesh.visible = false
  scene.add(cpMesh)

  // 2. Single reusable Speed Trap Gate
  const trapGroup = new T.Group()
  const postGeo = new T.BoxGeometry(0.035, 0.45, 0.035)
  const barGeo = new T.BoxGeometry(0.95, 0.04, 0.04)
  const trapMat = new T.MeshBasicMaterial({ color: 0x00e5ff })
  const leftPost = new T.Mesh(postGeo, trapMat)
  leftPost.position.set(-0.46, 0.225, 0)
  const rightPost = new T.Mesh(postGeo, trapMat)
  rightPost.position.set(0.46, 0.225, 0)
  const topBar = new T.Mesh(barGeo, trapMat)
  topBar.position.set(0, 0.45, 0)
  trapGroup.add(leftPost, rightPost, topBar)
  trapGroup.visible = false
  scene.add(trapGroup)

  // 3. Object-pooled lightweight Traffic Vehicles (8 pooled cars, shared materials)
  const POOL_SIZE = 8
  const bodyGeo = new T.BoxGeometry(0.18, 0.08, 0.42)
  const cabGeo = new T.BoxGeometry(0.15, 0.06, 0.21)
  const cabMat = new T.MeshLambertMaterial({ color: 0x16222a })
  const trafficColors = [0xe63946, 0xf4a261, 0x2a9d8f, 0x457b9d, 0xe9c46a, 0xd90429]
  const bodyMats = trafficColors.map(c => new T.MeshLambertMaterial({ color: c }))

  interface PooledCar {
    group: T.Group
    s: number
    lane: number // -1 (left) or +1 (right)
    speed: number // m/s
    nearMissed: boolean
    active: boolean
  }

  const trafficPool: PooledCar[] = []
  for (let i = 0; i < POOL_SIZE; i++) {
    const g = new T.Group()
    const b = new T.Mesh(bodyGeo, bodyMats[i % bodyMats.length])
    b.position.y = 0.055
    const c = new T.Mesh(cabGeo, cabMat)
    c.position.set(0, 0.115, -0.01)
    g.add(b, c)
    g.visible = false
    scene.add(g)
    trafficPool.push({ group: g, s: 0, lane: i % 2 === 0 ? -1 : 1, speed: 14, nearMissed: false, active: false })
  }

  // Reusable scratch objects (zero-GC)
  const tmpPos = new T.Vector3()
  const tmpLook = new T.Matrix4()
  const tmpOrigin = new T.Vector3(0, 0, 0)
  const tmpUp = new T.Vector3(0, 1, 0)

  let mode: GameModeId = 'freeroam'
  let startS = 0
  let countdown = 0
  let elapsedMs = 0
  let driftTimeLeft = 120
  let checkpointIdx = 0
  const TOTAL_CHECKPOINTS = 10
  let checkpointStep = 0.08 // fraction of circuit per gate
  let checkpointTargets: number[] = []
  let trapTargets: number[] = []
  let trapIdx = 0
  let trapBestKmh = 0
  let totalScore = 0
  let liveDrift = 0
  let driftMult = 1
  let driftStreak = 0
  let nearMissCount = 0
  let flashText = ''
  let flashTimer = 0
  let finished = false
  let summary: ModeSummary | null = null
  let accidentPending = false

  function wrapS(val: number) {
    return ((val % 1) + 1) % 1
  }

  function placeOnRoad(obj: T.Object3D, roadS: number, lateralM = 0, yOffset = 0, reverse = false) {
    const p = at(wrapS(roadS))
    const f = frame(wrapS(roadS))
    tmpPos.copy(p).addScaledVector(f.right, lateralM / meters)
    tmpPos.y = Math.max(p.y, ground(tmpPos.x, tmpPos.z)) + yOffset
    obj.position.copy(tmpPos)
    if (reverse) {
      tmpPos.copy(f.dir).negate()
      tmpLook.lookAt(tmpOrigin, tmpPos, tmpUp)
    } else {
      tmpLook.lookAt(tmpOrigin, f.dir, tmpUp)
    }
    obj.quaternion.setFromRotationMatrix(tmpLook)
  }

  function hideAllVisuals() {
    cpMesh.visible = false
    trapGroup.visible = false
    for (const t of trafficPool) {
      t.active = false
      t.group.visible = false
    }
  }

  let freeRoamDistM = 0

  function start(newMode: GameModeId, s0: number) {
    mode = newMode
    startS = wrapS(s0)
    elapsedMs = 0
    freeRoamDistM = 0
    driftTimeLeft = 120
    checkpointIdx = 0
    trapIdx = 0
    trapBestKmh = 0
    totalScore = 0
    liveDrift = 0
    driftMult = 1
    driftStreak = 0
    nearMissCount = 0
    flashText = ''
    flashTimer = 0
    finished = false
    summary = null
    accidentPending = false
    hideAllVisuals()

    countdown = mode === 'freeroam' ? 0 : 3.4

    if (mode === 'checkpoint') {
      checkpointStep = 0.085
      checkpointTargets = Array.from({ length: TOTAL_CHECKPOINTS }, (_, i) =>
        wrapS(startS + (i + 1) * checkpointStep)
      )
      cpMesh.visible = true
      placeOnRoad(cpMesh, checkpointTargets[0], 0, 0.06)
    } else if (mode === 'timetrial') {
      trapTargets = [0.09, 0.22, 0.36, 0.50].map(off => wrapS(startS + off))
      trapGroup.visible = true
      placeOnRoad(trapGroup, trapTargets[0], 0, 0)
      cpMesh.visible = true
      placeOnRoad(cpMesh, wrapS(startS + 0.62), 0, 0.06)
    }

    // Spawn roaming traffic cars across all Sundarbans modes
    for (let i = 0; i < POOL_SIZE; i++) {
      const t = trafficPool[i]
      t.active = true
      t.nearMissed = false
      t.lane = i % 2 === 0 ? -1 : 1
      const baseSpeed = 11 + (i % 3) * 3.5
      t.speed = mode === 'dodge' ? baseSpeed : t.lane < 0 ? -baseSpeed : baseSpeed
      const spacing = mode === 'dodge' ? 48 : 85
      t.s = wrapS(startS + (55 + i * spacing) / (circuitLen * meters))
      t.group.visible = true
      placeOnRoad(t.group, t.s, t.lane * 2.1, 0, t.speed < 0)
    }
  }

  function triggerFlash(msg: string) {
    flashText = msg
    flashTimer = 2.0
  }

  function finishRun(title: string, subtitle: string, statLabel: string, statValue: string, coins: number, isRecord: boolean) {
    finished = true
    const totalCoins = coins > 0 ? addCoins(coins) : getProgress().coins
    void totalCoins
    summary = { title, subtitle, statLabel, statValue, coinsEarned: coins, isRecord }
    hideAllVisuals()
  }

  function forwardDeltaM(fromS: number, toS: number): number {
    let ds = toS - fromS
    if (ds > 0.5) ds -= 1
    if (ds < -0.5) ds += 1
    return ds * circuitLen * meters
  }

  function updateTraffic(dt: number, car: { s: number; x: number; z: number; forward: number }) {
    const pCar = at(wrapS(car.s))
    const fCar = frame(wrapS(car.s))
    const carLateralM = ((car.x - pCar.x) * fCar.right.x + (car.z - pCar.z) * fCar.right.z) * meters
    const kmh = Math.abs(car.forward) * 3.6
    for (let i = 0; i < POOL_SIZE; i++) {
      const t = trafficPool[i]
      if (!t.active) continue
      t.s = wrapS(t.s + (t.speed * dt) / (circuitLen * meters))
      placeOnRoad(t.group, t.s, t.lane * 2.1, 0, t.speed < 0)

      const dsM = forwardDeltaM(car.s, t.s)
      const dlM = Math.abs(carLateralM - t.lane * 2.1)
      if (dsM < -35 || dsM > 450) {
        t.s = wrapS(car.s + (220 + i * 36) / (circuitLen * meters))
        t.lane = Math.random() > 0.5 ? 1 : -1
        const baseSpeed = 11 + (i % 3) * 3.5
        t.speed = mode === 'dodge' ? baseSpeed : t.lane < 0 ? -baseSpeed : baseSpeed
        t.nearMissed = false
        continue
      }
      if (Math.abs(dsM) < 3.6 && dlM < 1.65) {
        if (mode === 'dodge') {
          const isBest = recordBestScore('sundarbans-dodge', totalScore)
          const coins = Math.max(30, Math.min(130, Math.round(totalScore / 120)))
          recordTaskEventComplete()
          finishRun(
            'TRAFFIC COLLISION!',
            `Near Misses: ${nearMissCount} · Time: ${formatTimeMs(elapsedMs)}`,
            'High Score',
            `${totalScore.toLocaleString('en-US')} PTS`,
            coins,
            isBest
          )
          return
        }
        t.s = wrapS(car.s + (260 + i * 30) / (circuitLen * meters))
        accidentPending = true
        triggerFlash('ACCIDENT · IMPACT!')
        continue
      }
      if (mode === 'dodge' && !t.nearMissed && dsM < -2.0 && dsM > -10.0 && dlM < 3.5 && kmh > 60) {
        t.nearMissed = true
        nearMissCount++
        totalScore += 250
        recordTaskNearMiss(1)
        triggerFlash('NEAR MISS! +250')
      }
    }
  }

  function update(dt: number, car: { s: number; x: number; z: number; forward: number; sideways: number; recovered?: boolean }) {
    if (flashTimer > 0) {
      flashTimer = Math.max(0, flashTimer - dt)
      if (flashTimer === 0) flashText = ''
    }
    if (finished) return
    if (countdown > 0) {
      countdown = Math.max(0, countdown - dt)
      return
    }

    const stepMeters = Math.abs(car.forward) * dt
    const kmh = Math.abs(car.forward) * 3.6
    recordTaskDistance(stepMeters)
    recordTaskTopSpeed(kmh)

    updateTraffic(dt, car)
    if (finished) return

    if (mode === 'freeroam') {
      freeRoamDistM += stepMeters
      if (freeRoamDistM >= 1000) {
        freeRoamDistM -= 1000
        addCoins(15)
        triggerFlash('+15 COINS · 1 KM EXPLORED')
      }
      return
    }

    elapsedMs += dt * 1000

    if (mode === 'checkpoint') {
      const targetS = checkpointTargets[checkpointIdx]
      const distM = Math.abs(forwardDeltaM(car.s, targetS))
      cpMesh.rotation.z += dt * 1.8
      if (distM < 12) {
        checkpointIdx++
        if (checkpointIdx >= TOTAL_CHECKPOINTS) {
          const isBest = recordBestTime('sundarbans-checkpoint', elapsedMs)
          const coins = Math.max(60, Math.min(140, Math.round(170 - elapsedMs / 1200)))
          recordTaskEventComplete()
          finishRun(
            'CHECKPOINT SPRINT COMPLETE!',
            `All ${TOTAL_CHECKPOINTS} gates cleared on Sundarbans`,
            'Completion Time',
            formatTimeMs(elapsedMs),
            coins,
            isBest
          )
        } else {
          triggerFlash(`CHECKPOINT ${checkpointIdx}/${TOTAL_CHECKPOINTS}`)
          placeOnRoad(cpMesh, checkpointTargets[checkpointIdx], 0, 0.06)
        }
      }
    } else if (mode === 'drift') {
      driftTimeLeft = Math.max(0, driftTimeLeft - dt)
      const slip = Math.abs(car.sideways)
      const isDrifting = slip > 2.4 && kmh > 25
      if (car.recovered) {
        if (liveDrift > 0) triggerFlash('CRASH! DRIFT LOST')
        liveDrift = 0
        driftStreak = 0
        driftMult = 1
      } else if (isDrifting) {
        driftStreak += dt
        driftMult = driftStreak > 6 ? 5 : driftStreak > 3.5 ? 3 : driftStreak > 1.5 ? 2 : 1
        liveDrift += (slip * 18 + kmh * 0.65) * dt
      } else if (liveDrift > 0) {
        const banked = Math.round(liveDrift * driftMult)
        totalScore += banked
        recordTaskDriftScore(banked)
        triggerFlash(`+${banked} PTS (${driftMult}×)`)
        liveDrift = 0
        driftStreak = 0
        driftMult = 1
      }
      if (driftTimeLeft <= 0) {
        const tail = Math.round(liveDrift * driftMult)
        if (tail > 0) {
          totalScore += tail
          recordTaskDriftScore(tail)
        }
        const isBest = recordBestScore('sundarbans-drift', totalScore)
        const target = 15000
        const coins = Math.max(45, Math.min(150, Math.round(totalScore / 150)))
        recordTaskEventComplete()
        finishRun(
          totalScore >= target ? 'DRIFT TARGET CLEARED!' : 'DRIFT CHALLENGE OVER',
          `Target: ${target.toLocaleString('en-US')} PTS`,
          'Final Drift Score',
          `${totalScore.toLocaleString('en-US')} PTS`,
          coins,
          isBest
        )
      }
    } else if (mode === 'dodge') {
      totalScore += Math.round(kmh * dt * 1.5)
    } else if (mode === 'timetrial') {
      if (trapIdx < trapTargets.length) {
        const dTrap = Math.abs(forwardDeltaM(car.s, trapTargets[trapIdx]))
        if (dTrap < 12) {
          const spd = Math.round(kmh)
          trapBestKmh = Math.max(trapBestKmh, spd)
          triggerFlash(`SPEED TRAP ${trapIdx + 1}: ${spd} KM/H`)
          trapIdx++
          if (trapIdx < trapTargets.length) {
            placeOnRoad(trapGroup, trapTargets[trapIdx], 0, 0)
          } else {
            trapGroup.visible = false
          }
        }
      }
      const finishS = wrapS(startS + 0.62)
      const dFin = Math.abs(forwardDeltaM(car.s, finishS))
      cpMesh.rotation.z += dt * 1.8
      if (trapIdx >= trapTargets.length && dFin < 14) {
        const targetMs = 95000
        const won = elapsedMs <= targetMs
        const isBest = recordBestTime('sundarbans-timetrial', elapsedMs)
        const coins = won ? 130 : 55
        recordTaskEventComplete()
        finishRun(
          won ? 'TIME TRIAL TARGET BEATEN!' : 'FINISH REACHED!',
          `Top Speed Trap: ${trapBestKmh} KM/H · Target: 01:35.0`,
          'Finish Time',
          formatTimeMs(elapsedMs),
          coins,
          isBest
        )
      }
    }
  }

  function getHudState(): ModeHudState {
    let countdownText = ''
    if (countdown > 0) {
      if (countdown > 2.4) countdownText = '3'
      else if (countdown > 1.4) countdownText = '2'
      else if (countdown > 0.4) countdownText = '1'
      else countdownText = 'GO!'
    }
    let badge = 'FREE ROAM'
    let primary = 'OPEN EXPLORE'
    let secondary = `Coins: ${getProgress().coins}`
    if (mode === 'checkpoint') {
      badge = 'CHECKPOINT SPRINT'
      primary = `Gate ${Math.min(checkpointIdx + 1, TOTAL_CHECKPOINTS)}/${TOTAL_CHECKPOINTS}`
      secondary = formatTimeMs(elapsedMs)
    } else if (mode === 'drift') {
      badge = 'DRIFT CHALLENGE'
      primary = `${totalScore.toLocaleString('en-US')} PTS`
      secondary = liveDrift > 0 ? `+${Math.round(liveDrift)} × ${driftMult} · ${Math.ceil(driftTimeLeft)}s` : `${Math.ceil(driftTimeLeft)}s left`
    } else if (mode === 'dodge') {
      badge = 'TRAFFIC DODGE'
      primary = `${totalScore.toLocaleString('en-US')} PTS`
      secondary = `Near Miss: ${nearMissCount}`
    } else if (mode === 'timetrial') {
      badge = 'TIME TRIAL'
      primary = formatTimeMs(elapsedMs)
      secondary = `Trap ${Math.min(trapIdx + 1, 4)}/4 · Peak ${trapBestKmh} KM/H`
    }
    return {
      active: mode !== 'freeroam',
      mode,
      countdownText,
      lockedControls: countdown > 0.4,
      badge,
      primary,
      secondary,
      flashText,
      summary
    }
  }

  return {
    start,
    update,
    getHudState,
    consumeAccident: () => {
      const v = accidentPending
      accidentPending = false
      return v
    },
    triggerAccidentFlash: (msg = 'ACCIDENT · IMPACT!') => triggerFlash(msg),
    reset: () => start(mode, startS)
  }
}
