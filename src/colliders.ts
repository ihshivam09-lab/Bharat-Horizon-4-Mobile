import * as T from 'three'
import { clamp, ground, lerp, meters, nearby, piers, shore, sideRoadInfo } from './map.ts'

type OBB = {
  x: number
  z: number
  hw: number
  hd: number
  cos: number
  sin: number
}

const CELL = 12
const grid = new Map<number, OBB[]>()

const nonSolid = new Set([
  'branch', 'leaves', 'shadeLeaves', 'maple', 'cherry', 'blossom', 'petals',
  'fern', 'swordFern', 'woodFern', 'foxtail', 'thicket', 'tuft', 'satsukiBuds',
  'ajisai', 'sunflower', 'sunflowerTall', 'creeper', 'cabbage', 'harvested',
  'greenOnions', 'vine', 'fruit', 'pebble', 'wire', 'produce'
])

function cellKey(cx: number, cz: number) {
  return cx + 4096 * cz
}

export function clearObstacles() {
  grid.clear()
}

const _v = new T.Vector3()
const _m = new T.Matrix4()

export function registerObstacle(
  shape: string,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  rotation: number | T.Quaternion
) {
  if (nonSolid.has(shape)) return
  if (Math.max(w, d) < 0.13 || h < 0.35) return

  const gy = ground(x, z)
  if (y + h * 0.5 <= gy + 0.32 || y - h * 0.5 >= gy + 2.15) return

  if (nearby(x, z).d < 5.0) return
  const sr = sideRoadInfo(x, z)
  if (sr.dist < sr.halfWidth - 0.05) return
  if (piers.some(p => Math.abs(x - p.x) < 1.3 && z >= p.z - 4.5 && z <= p.end)) return

  let hw = w * 0.5
  let hd = d * 0.5
  let cos = 1
  let sin = 0

  if (typeof rotation === 'number') {
    cos = Math.cos(rotation)
    sin = Math.sin(rotation)
  } else {
    if (Math.abs(rotation.x) > 0.25 || Math.abs(rotation.z) > 0.25) {
      _m.makeRotationFromQuaternion(rotation)
      const e = _m.elements
      hw = (Math.abs(e[0]) * w + Math.abs(e[4]) * h + Math.abs(e[8]) * d) * 0.5
      hd = (Math.abs(e[2]) * w + Math.abs(e[6]) * h + Math.abs(e[10]) * d) * 0.5
    } else {
      _v.set(0, 0, 1).applyQuaternion(rotation)
      const yaw = Math.atan2(_v.x, _v.z)
      cos = Math.cos(yaw)
      sin = Math.sin(yaw)
    }
  }

  const obb: OBB = { x, z, hw, hd, cos, sin }
  const maxR = Math.hypot(hw, hd)
  const minCx = Math.floor((x - maxR) / CELL)
  const maxCx = Math.floor((x + maxR) / CELL)
  const minCz = Math.floor((z - maxR) / CELL)
  const maxCz = Math.floor((z + maxR) / CELL)
  for (let cz = minCz; cz <= maxCz; cz++) {
    for (let cx = minCx; cx <= maxCx; cx++) {
      const k = cellKey(cx, cz)
      let list = grid.get(k)
      if (!list) {
        list = []
        grid.set(k, list)
      }
      list.push(obb)
    }
  }
}

export function pierHeight(x: number, z: number): number | null {
  for (const p of piers) {
    if (Math.abs(x - p.x) < 2.05 && z >= p.z - 4.5 && z <= p.end) {
      return lerp(ground(x, z), 1.07, clamp((z - (p.z - 4.5)) / 4.5, 0, 1))
    }
  }
  return null
}

const visited = new Set<OBB>()

export function collideWorld(car: {
  x: number
  z: number
  yaw: number
  forward: number
  sideways: number
  yawRate: number
  impact: number
}): boolean {
  let anyHit = false
  const sin = Math.sin(car.yaw)
  const cos = Math.cos(car.yaw)
  const R = 0.92 / meters
  const halfLen = 1.52 / meters

  const applyPush = (nx: number, nz: number, pen: number) => {
    car.x += nx * pen
    car.z += nz * pen
    // Convert car (forward, sideways) to world velocity (vx, vz)
    const vx = sin * car.forward + cos * car.sideways
    const vz = sin * car.sideways - cos * car.forward
    const vn = nx * vx + nz * vz
    if (vn < 0) {
      const impact = -vn
      car.impact = Math.max(car.impact, impact)
      const along = nx * sin - nz * cos
      const across = nx * cos + nz * sin
      car.forward += 1.12 * impact * along
      car.sideways += 1.12 * impact * across
      const scrub = Math.max(0.48, 1 - impact * 0.085)
      car.forward *= scrub
      car.sideways *= scrub
    }
    anyHit = true
  }

  // 1. Pier rails / pier ends and lake shoreline protection
  let onPier = false
  for (const p of piers) {
    if (Math.abs(car.x - p.x) < 2.25 && car.z >= p.z - 4.5 && car.z <= p.end + 2) {
      onPier = true
      if (car.z >= p.z - 0.8) {
        const minX = p.x - 1.05
        const maxX = p.x + 1.05
        if (car.x < minX) applyPush(1, 0, minX - car.x)
        else if (car.x > maxX) applyPush(-1, 0, car.x - maxX)
      }
      const maxZ = p.end - 2.3
      if (car.z > maxZ) applyPush(0, -1, car.z - maxZ)
      break
    }
  }
  if (!onPier) {
    const maxShoreZ = shore(car.x) - 1.8
    if (car.z > maxShoreZ) {
      applyPush(0, -1, car.z - maxShoreZ)
    }
  }

  // 2. Spatial-hash OBB collision against buildings, sheds, crates, poles, walls, and trees
  if (grid.size > 0) {
    visited.clear()
    const baseCx = Math.floor(car.x / CELL)
    const baseCz = Math.floor(car.z / CELL)
    const offsets = [-halfLen, 0, halfLen]

    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const list = grid.get(cellKey(baseCx + dx, baseCz + dz))
        if (!list) continue
        for (let i = 0; i < list.length; i++) {
          const obb = list[i]
          if (visited.has(obb)) continue
          visited.add(obb)

          for (let k = 0; k < 3; k++) {
            const off = offsets[k]
            const cx = car.x + sin * off
            const cz = car.z - cos * off
            const rx = cx - obb.x
            const rz = cz - obb.z
            const lx = rx * obb.cos - rz * obb.sin
            const lz = rx * obb.sin + rz * obb.cos
            const clx = clamp(lx, -obb.hw, obb.hw)
            const clz = clamp(lz, -obb.hd, obb.hd)
            const dlx = lx - clx
            const dlz = lz - clz
            const distSq = dlx * dlx + dlz * dlz
            if (distSq >= R * R) continue

            let lnx = 0
            let lnz = 0
            let pen = 0
            if (distSq > 1e-8) {
              const dist = Math.sqrt(distSq)
              lnx = dlx / dist
              lnz = dlz / dist
              pen = R - dist
            } else {
              const px = obb.hw - Math.abs(lx)
              const pz = obb.hd - Math.abs(lz)
              if (px < pz) {
                lnx = lx >= 0 ? 1 : -1
                pen = px + R
              } else {
                lnz = lz >= 0 ? 1 : -1
                pen = pz + R
              }
            }
            // Rotate local normal back to world space
            const wnx = lnx * obb.cos + lnz * obb.sin
            const wnz = -lnx * obb.sin + lnz * obb.cos
            applyPush(wnx, wnz, pen)
          }
        }
      }
    }
  }

  return anyHit
}
