import type { Input } from './driving.ts'
import { clamp } from './map.ts'
import { getSettings } from './settings.ts'

export const driveKeys = new Set([
  'KeyW',
  'KeyA',
  'KeyS',
  'KeyD',
  'KeyZ',
  'Space',
  'ShiftLeft',
  'ShiftRight',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight'
])

let tiltSteer = 0
let wheelSteerInput = 0

export function setWheelSteer(val: number) {
  wheelSteerInput = clamp(val, -1, 1)
}

if (typeof window !== 'undefined') {
  window.addEventListener('deviceorientation', e => {
    if (getSettings().controls !== 'tilt') {
      tiltSteer = 0
      return
    }
    const raw = (e.beta ?? 0) / 32
    const sign = screen.orientation?.angle === 270 ? -1 : 1
    const val = raw * sign
    tiltSteer = Math.abs(val) < 0.08 ? 0 : clamp(val, -1, 1)
  })
}

export function drivingInput(keys: ReadonlySet<string>, pad?: Gamepad): Input {
  const right = keys.has('KeyD') || keys.has('ArrowRight')
  const left = keys.has('KeyA') || keys.has('ArrowLeft')
  const gas = keys.has('KeyW') || keys.has('ArrowUp')
  const partial = keys.has('KeyZ')
  const stick = pad?.axes[0] ?? 0
  const padSteer = Math.sign(stick) * clamp((Math.abs(stick) - 0.1) / 0.9, 0, 1)
  const ctrl = getSettings().controls
  const useTilt = ctrl === 'tilt' && Math.abs(tiltSteer) > 0.01
  const useWheel = ctrl === 'wheel' && Math.abs(wheelSteerInput) > 0.01
  const steer =
    left || right ? Number(right) - Number(left) : useWheel ? wheelSteerInput : useTilt ? tiltSteer : padSteer
  const trigger = pad?.buttons[7]?.value ?? 0
  const brake = pad?.buttons[6]?.value ?? 0
  return {
    steer,
    throttle: gas ? (partial ? 0.7 : 1) : trigger > 0.03 ? trigger : 0,
    brake: keys.has('KeyS') || keys.has('ArrowDown') || (brake > 0.03 && brake),
    handbrake: keys.has('Space') || !!pad?.buttons[0]?.pressed,
    nitro: keys.has('ShiftLeft') || keys.has('ShiftRight') || !!pad?.buttons[5]?.pressed
  }
}
