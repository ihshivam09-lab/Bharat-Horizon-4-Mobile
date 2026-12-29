import { finishes, loadAsset, models } from './sceneAssets.ts'
import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { at, frame, ground, length, lerp, meters, nearby, roadProfile, shop, smooth, wrap } from './map.ts'
import { pierHeight } from './colliders.ts'
import { carSurfaces, finishCar } from './skyline.ts'
import { fitAfterfire } from './afterfire.ts'
import { type Car, wheelbase } from './driving.ts'
import { contacts, radius, wheelSteer } from './ride.ts'

const halfWheelbase = wheelbase / 2
// A whole number of turns keeps the spokes continuous across the lap boundary.
const turns = Math.round((length * meters) / (2 * Math.PI * radius))
export const downhillStart = nearby(1312.5, 447.3).s
// Anchor concept shots to the terrain so edits elsewhere on the lap don't move the camera.
export const chaseViews = [
  { id: 'shrine', name: 'Upper shrine', s: nearby(172, 242).s },
  { id: 'chase', name: 'Downhill chase', s: downhillStart },
  { id: 'east-piers', name: 'Cherry Lane pier', s: nearby(1105, 725).s },
  { id: 'shop', name: 'Village approach', s: nearby(...shop.approach).s },
  { id: 'west-pier', name: 'Village piers', s: nearby(773, 784).s }
]
// Anchor each run-up to its bend so earlier route edits don't move turn-in.
export const practiceStart = nearby(231, 273).s
export const linkStart = nearby(477.4, 138).s
const up = new T.Vector3(0, 1, 0)
const origin = new T.Vector3()

// Sample by distance so a seek, a pause and a moving lap give the same pose.
export function chasePose(s: number) {
  const front = at(s + halfWheelbase / meters)
  const rear = at(s - halfWheelbase / meters)
  front.y += roadProfile(s + halfWheelbase / meters, 0)
  rear.y += roadProfile(s - halfWheelbase / meters, 0)
  const center = front.clone().lerp(rear, 0.5)
  const direction = front.sub(rear).normalize()
  const trailing = at(s + 1.5 / meters)
    .sub(at(s - 11.5 / meters))
    .normalize()
  // The longer chord points along the road approximately five meters back.
  const steer = Math.atan2(trailing.clone().cross(direction).y * wheelbase, 5)
  return { center, direction, trailing, steer }
}

// Blend two physical snapshots for displays whose refresh is not a
// multiple of the fixed simulation tick. Angles accumulate unwrapped.
export function renderCar(previous: Car, current: Car, alpha: number) {
  const view = { ...current }
  for (const key of [
    'x',
    'z',
    'yaw',
    'wheelAngle',
    'roll',
    'pitch',
    'heave',
    'frontSpin',
    'rearSpin',
    'frontDiff',
    'rearDiff',
    'fl',
    'fr',
    'rl',
    'rr',
    'rake',
    'camber',
    'rpm',
    'boost',
    'mudLeft',
    'mudRight',
    'cameraYaw',
    'cameraSpeed',
    'cameraLean',
    'cameraGrade',
    'cameraSurge'
  ] as const) {
    view[key] = lerp(previous[key], current[key], alpha)
  }
  const ds = wrap(current.s - previous.s + length / 2) - length / 2
  view.s = wrap(previous.s + ds * alpha)
  return view
}

// A sliding car can point across the grade. Align both the body and its
// shadow to the deck, but trail the velocity so the exit stays visible.
export function drivingPose(car: Car) {
  const { p, dir, right } = frame(car.s)
  // Fit the rendered axle to the two contact heights when one side
  // crosses the gravel verge. Leave suspension motion and handling alone.
  const dx = car.x - p.x,
    dz = car.z - p.z
  const lateral = dx * right.x + dz * right.z
  const halfTrack = 0.74 / meters
  const leftY = roadProfile(car.s, lateral - halfTrack)
  const rightY = roadProfile(car.s, lateral + halfTrack)
  // Match the longitudinal taper at the ends of the gravel as well.
  const run = halfWheelbase / meters
  dir.y += (roadProfile(car.s + run, lateral) - roadProfile(car.s - run, lateral)) / (2 * run)
  right.y = (rightY - leftY) / (2 * halfTrack)
  const normal = new T.Vector3().crossVectors(right, dir).normalize()
  const terrainBlend = smooth(Math.abs(lateral), 8.5, 13.5)
  const onDeck = (x: number, z: number) => -(normal.x * x + normal.z * z) / normal.y
  const grade = onDeck(dx - lateral * right.x, dz - lateral * right.z)
  let centerY = p.y + grade + (leftY + rightY) * 0.5
  const pierY = pierHeight(car.x, car.z)
  if (pierY !== null) {
    centerY = pierY
    normal.set(0, 1, 0)
  } else if (terrainBlend > 0) {
    const ty = ground(car.x, car.z) + 0.13
    const eps = 0.8
    const hx = T.MathUtils.clamp((ground(car.x + eps, car.z) - ground(car.x - eps, car.z)) / (2 * eps * meters), -0.55, 0.55)
    const hz = T.MathUtils.clamp((ground(car.x, car.z + eps) - ground(car.x, car.z - eps)) / (2 * eps * meters), -0.55, 0.55)
    const terrainNormal = new T.Vector3(-hx, 1, -hz).normalize()
    normal.lerp(terrainNormal, terrainBlend).normalize()
    centerY = lerp(centerY, ty, terrainBlend)
  }
  const heading = (yaw: number) => {
    const x = Math.sin(yaw),
      z = -Math.cos(yaw)
    return new T.Vector3(x, -(normal.x * x + normal.z * z) / normal.y, z).normalize()
  }
  const center = new T.Vector3(car.x, centerY, car.z)
  const pace = T.MathUtils.smoothstep(car.cameraSpeed, 0, 36)
  const lean = car.cameraLean
  const rig = {
    behind: 6.35 + 0.25 * pace + 0.41 * car.cameraSurge,
    height: 2.02 - 0.19 * pace + 0.23 * lean * lean + car.heave * 0.38,
    fovBoost: 12.5 * pace + 0.65 * car.cameraSurge,
    look: 0.15 * lean,
    bank: -0.015 * lean + 0.21 * car.camber + 0.038 * car.roll
  }
  const trailing = new T.Vector3(
    Math.sin(car.cameraYaw),
    car.cameraGrade,
    -Math.cos(car.cameraYaw)
  ).normalize()
  return {
    center,
    normal,
    rig,
    direction: heading(car.yaw),
    trailing,
    steer: -car.wheelAngle
  }
}

type Pose = ReturnType<typeof chasePose> & {
  normal?: T.Vector3
  rig?: ReturnType<typeof drivingPose>['rig']
}

export function chaseCamera(
  camera: T.PerspectiveCamera,
  pose: Pose,
  heading: number,
  pitch: number,
  bottom: number,
  baseFov?: number
) {
  // At 76° horizontal FOV the blockout fills ~21% of a 16:9 frame.
  const behind = pose.rig?.behind ?? 6.95
  const height = pose.rig?.height ?? 1.72
  const fov = baseFov === undefined ? camera.fov : baseFov + (pose.rig?.fovBoost ?? 0)
  if (camera.fov !== fov) {
    camera.fov = fov
    camera.updateProjectionMatrix()
  }
  const { center, trailing, direction } = pose
  const offset = trailing.clone().multiplyScalar(-behind)
  offset.y = height + offset.y * Math.cos(heading)
  const centerAngle = Math.asin(offset.y / offset.length())
  // Compose against the boom so the horizon doesn't bob as the tail swings across it.
  const rearRay = offset.clone().addScaledVector(pose.rig ? trailing : direction, 2.3)
  rearRay.y -= 0.18
  const bumperAngle = Math.asin(rearRay.y / rearRay.length())
  const targetAngle = Math.atan((2 * bottom - 1) * Math.tan(T.MathUtils.degToRad(camera.fov / 2)))

  // Orbit around the body for inspection. Relax the low composition at side and overhead angles.
  const follow = Math.max(0, Math.cos(heading)) * (1 - T.MathUtils.smoothstep(Math.abs(pitch), 0, 0.65))
  const focus = center.clone().addScaledVector(up, ((1 - follow) * 0.68) / meters)
  offset.applyAxisAngle(up, -heading)
  offset.applyAxisAngle(new T.Vector3().crossVectors(up, offset).normalize(), -pitch)
  camera.position.copy(focus).addScaledVector(offset, 1 / meters)
  if (pose.rig) {
    const minCamY = Math.max(
      ground(camera.position.x, camera.position.z) + 0.85,
      ground((focus.x + camera.position.x) * 0.5, (focus.z + camera.position.z) * 0.5) + 0.45
    )
    if (camera.position.y < minCamY) camera.position.y = minCamY
  }
  // Lead the turn in drive mode. The automatic preview favors the rear axle.
  if (pose.rig) focus.addScaledVector(trailing.clone().cross(up), (behind * pose.rig.look) / meters)
  else focus.addScaledVector(trailing.clone().sub(direction), (1.3 * follow) / meters)
  camera.lookAt(focus)
  camera.rotateX((centerAngle - bumperAngle + targetAngle) * follow)
  if (pose.rig) camera.rotateZ(pose.rig.bank)
}

// Keep the helmet on its own pivot. In a slide the driver's head turns
// towards the exit while the chassis and front wheels point across it.
function seatDriver(chassis: T.Object3D, model: T.Group, reflection: T.Texture) {
  const suit = new T.MeshPhongMaterial({
    vertexColors: true,
    side: T.DoubleSide,
    specular: 0x242322,
    shininess: 42
  })
  const shell = suit.clone()
  shell.envMap = reflection
  shell.combine = T.MixOperation
  shell.reflectivity = 0.19
  shell.color.setScalar(0.53)
  const visor = shell.clone()
  visor.reflectivity = 0.34
  visor.specular.setHex(0xb9c0c8)
  visor.shininess = 157
  const head = new T.Group()
  chassis.add(head)
  for (const part of [...model.children]) {
    if (!(part instanceof T.Mesh)) continue
    const name: string = part.userData.name ?? part.name
    part.material = name.endsWith('Pearl') ? shell : name.endsWith('Visor') ? visor : suit
    part.receiveShadow = true
    const joint = name.startsWith('Helmet') ? head : chassis
    joint.add(part)
  }
  return (car?: Car) => {
    const lean = car?.cameraLean ?? 0
    const surge = car?.cameraSurge ?? 0
    const look = car ? T.MathUtils.clamp((car.yaw - car.cameraYaw) * 0.76 - lean * 0.11, -0.57, 0.57) : 0
    head.rotation.set(-0.04 - 0.029 * surge, look, 0.047 * lean, 'YXZ')
    head.position.set(0.36 - 0.024 * lean, 1.122, 0.194 + 0.018 * surge)
  }
}

function buildCustomCar(car: T.Group, reflection: T.Texture | null, flipForward = false) {
  const root = new T.Group()
  const chassis = new T.Group()
  chassis.name = 'Chassis'
  root.add(chassis)

  if (flipForward) {
    car.rotation.y = Math.PI
  }
  car.updateMatrixWorld(true)
  const box = new T.Box3().setFromObject(car)
  car.position.y -= box.min.y
  chassis.add(car)
  root.updateMatrixWorld(true)

  const corners: { meshes: T.Mesh[]; tag: 'FL' | 'FR' | 'RL' | 'RR' }[] = [
    { tag: 'FL', meshes: [] },
    { tag: 'FR', meshes: [] },
    { tag: 'RL', meshes: [] },
    { tag: 'RR', meshes: [] }
  ]
  const tmpBox = new T.Box3()
  const tmpCenter = new T.Vector3()

  car.traverse(part => {
    if (!(part instanceof T.Mesh)) return
    part.frustumCulled = false
    part.castShadow = false
    part.receiveShadow = false
    const mats = Array.isArray(part.material) ? part.material : [part.material]
    for (const m of mats) {
      if (!m) continue
      if ('envMap' in m) {
        (m as T.MeshStandardMaterial).envMap = reflection ?? null
      }
      const mn = (m.name || '').toLowerCase()
      if ((mn.includes('tyre') || mn.includes('tread')) && 'envMapIntensity' in m) {
        (m as T.MeshStandardMaterial).envMapIntensity = 0.25
      }
    }

    const n = part.name.toUpperCase()
    if (n.includes('CALIPER') || n.includes('STEERING_WHEEL')) return
    if (n.includes('WHEEL_')) {
      tmpBox.setFromObject(part)
      tmpBox.getCenter(tmpCenter)
      const isLeft = tmpCenter.x < 0
      const isFront = tmpCenter.z < 0
      const idx = (isFront ? 0 : 2) + (isLeft ? 0 : 1)
      corners[idx].meshes.push(part)
    }
  })

  const uprights: T.Group[] = []
  const wheels: T.Group[] = []
  const baseY: number[] = []
  for (const { meshes } of corners) {
    const upright = new T.Group()
    const wheel = new T.Group()
    upright.add(wheel)
    if (meshes.length > 0) {
      const spinning = meshes.filter((m) => !/caliper/i.test(m.name))
      const spinList = spinning.length > 0 ? spinning : meshes
      const tireMeshes = spinList.filter((m) => /tyre|tire|tread/i.test(m.name))
      let refMeshes = tireMeshes
      if (refMeshes.length === 0) {
        // Pick the largest-bounds mesh (the outer rubber tire) so small asymmetric hubs/bolts don't offset the axle
        let best = spinList[0]
        let bestVol = -1
        const tmpBox = new T.Box3()
        const tmpSize = new T.Vector3()
        for (const m of spinList) {
          tmpBox.setFromObject(m).getSize(tmpSize)
          const vol = tmpSize.x * tmpSize.y * tmpSize.z
          if (vol > bestVol) {
            bestVol = vol
            best = m
          }
        }
        refMeshes = [best]
      }
      const wBox = new T.Box3()
      for (const m of refMeshes) wBox.expandByObject(m)
      const center = wBox.getCenter(new T.Vector3())
      upright.position.copy(center)
      root.add(upright)
      root.updateMatrixWorld(true)
      for (const m of meshes) {
        if (/caliper/i.test(m.name)) upright.attach(m)
        else wheel.attach(m)
      }
      baseY.push(center.y)
    } else {
      root.add(upright)
      baseY.push(radius)
    }
    uprights.push(upright)
    wheels.push(wheel)
  }

  root.scale.setScalar(1 / meters)
  const align = new T.Matrix4()
  return {
    car: root,
    update(s: number, { center, direction, steer, normal }: Pose, driving?: Car) {
      root.position.copy(center)
      align.lookAt(origin, direction, normal ?? up)
      root.quaternion.setFromRotationMatrix(align)
      const spin = -(s / length) * turns * 2 * Math.PI
      const height = driving ?? contacts(s, center.x, center.z, Math.atan2(direction.x, -direction.z))
      const keys = ['fl', 'fr', 'rl', 'rr'] as const
      wheels.forEach((wheel, i) => {
        const side = i % 2 ? 1 : -1
        wheel.rotation.x = driving
          ? i < 2
            ? driving.frontSpin + side * driving.frontDiff
            : driving.rearSpin + side * driving.rearDiff
          : spin
        uprights[i].position.y = baseY[i] + height[keys[i]]
        if (i < 2) uprights[i].rotation.y = wheelSteer(steer, side)
      })
      chassis.position.y = driving?.heave ?? (height.fl + height.fr + height.rl + height.rr) * 0.25
      chassis.rotation.set(
        driving ? driving.pitch + driving.rake : 0,
        0,
        driving ? driving.roll + driving.camber : 0
      )
    }
  }
}

async function buildGirCarInSundarbans(girId: number, paintHex: string, reflection: T.Texture | null) {
  const res = await fetch(`/models/${girId}.car`)
  if (!res.ok) throw new Error(`Vehicle ${girId} unavailable`)
  const buf = await res.arrayBuffer()
  if (new Uint32Array(buf, 0, 1)[0] !== 0x31525453) throw new Error('Invalid vehicle data')
  const [offset, wRadius, frontRadius, rear, front] = new Float32Array(buf, 4, 6)
  let p = 28
  const paintColor = new T.Color(paintHex)
  function parseGroup(isWheel = false) {
    const [n, i] = new Uint32Array(buf, p, 2)
    p += 8
    const v = new Int16Array(buf, p, n * 8)
    p += n * 16
    const idx = new Uint32Array(buf, p, i)
    p += i * 4
    const g = new T.BufferGeometry()
    const pos = new Float32Array(n * 3)
    const normal = new Int16Array(n * 3)
    const colors = new Float32Array(n * 3)
    const tmp = new T.Color()
    for (let k = 0; k < n; k++) {
      for (let j = 0; j < 3; j++) {
        pos[k * 3 + j] = v[k * 8 + j] / 12000
        normal[k * 3 + j] = v[k * 8 + j + 3]
      }
      const m = v[k * 8 + 6]
      const occ = Math.max(0.25, v[k * 8 + 7] / 255)
      if (m === 0) tmp.copy(paintColor)
      else if (m === 1) tmp.setRGB(0.05, 0.08, 0.11)
      else if (m === 2 || m === 3 || m === 6 || m === 19) tmp.setRGB(0.04, 0.04, 0.05)
      else if (m === 4 || m === 5 || m === 15 || m === 17) tmp.setRGB(0.62, 0.64, 0.67)
      else if (m === 7 || m === 8 || m === 9) tmp.setRGB(0.85, 0.06, 0.08)
      else if (m === 10 || m === 11) tmp.setRGB(0.92, 0.94, 0.98)
      else if (m === 13 || m === 16) tmp.setRGB(0.88, 0.45, 0.05)
      else tmp.setRGB(0.15, 0.15, 0.16)
      if (isWheel && m === 3) tmp.setRGB(0.05, 0.05, 0.06)
      colors[k * 3] = tmp.r * occ
      colors[k * 3 + 1] = tmp.g * occ
      colors[k * 3 + 2] = tmp.b * occ
    }
    g.setAttribute('position', new T.BufferAttribute(pos, 3))
    g.setAttribute('normal', new T.BufferAttribute(normal, 3, true))
    g.setAttribute('color', new T.BufferAttribute(colors, 3))
    g.setIndex(new T.BufferAttribute(idx, 1))
    g.computeBoundingSphere()
    return g
  }
  const bodyGeo = parseGroup(false)
  const wheelGeo = parseGroup(true)
  const mat = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.34,
    metalness: 0.42,
    envMap: reflection,
    envMapIntensity: 0.95,
    side: T.DoubleSide
  })
  const root = new T.Group()
  const chassis = new T.Group()
  const bodyMesh = new T.Mesh(bodyGeo, mat)
  bodyMesh.castShadow = true
  bodyMesh.receiveShadow = true
  chassis.add(bodyMesh)
  root.add(chassis)

  const uprights: T.Group[] = []
  const wheels: T.Group[] = []
  const baseY: number[] = []
  // Order: FL, FR, RL, RR
  const coords: Array<[number, number, number]> = [
    [-offset, frontRadius, front],
    [offset, frontRadius, front],
    [-offset, wRadius, rear],
    [offset, wRadius, rear]
  ]
  for (const [x, r, z] of coords) {
    const side = x < 0 ? -1 : 1
    const upright = new T.Group()
    upright.position.set(x, r, z)
    const wheel = new T.Group()
    const wMesh = new T.Mesh(wheelGeo, mat)
    wMesh.scale.set(side, r / wRadius, side * (r / wRadius))
    wMesh.castShadow = true
    wheel.add(wMesh)
    upright.add(wheel)
    root.add(upright)
    uprights.push(upright)
    wheels.push(wheel)
    baseY.push(r)
  }
  root.scale.setScalar(1 / meters)
  const align = new T.Matrix4()
  return {
    car: root,
    update(s: number, { center, direction, steer, normal }: Pose, driving?: Car) {
      root.position.copy(center)
      align.lookAt(origin, direction, normal ?? up)
      root.quaternion.setFromRotationMatrix(align)
      const spin = -(s / length) * turns * 2 * Math.PI
      const height = driving ?? contacts(s, center.x, center.z, Math.atan2(direction.x, -direction.z))
      const keys = ['fl', 'fr', 'rl', 'rr'] as const
      wheels.forEach((wheel, i) => {
        const side = i % 2 ? 1 : -1
        wheel.rotation.x = driving
          ? i < 2
            ? driving.frontSpin + side * driving.frontDiff
            : driving.rearSpin + side * driving.rearDiff
          : spin
        uprights[i].position.y = baseY[i] + height[keys[i]]
        if (i < 2) uprights[i].rotation.y = wheelSteer(steer, side)
      })
      chassis.position.y = driving?.heave ?? (height.fl + height.fr + height.rl + height.rr) * 0.25
      chassis.rotation.set(
        driving ? driving.pitch + driving.rake : 0,
        0,
        driving ? driving.roll + driving.camber : 0
      )
    }
  }
}

export async function loadCar(
  reflection: T.Texture,
  carId: 'r34' | 'mclaren' | 'bugatti' | 'corsa' | 'falco' | 'strale' = 'r34'
) {
  const loader = new GLTFLoader()
  if (carId === 'corsa') return buildGirCarInSundarbans(0, '#ab1e0a', reflection)
  if (carId === 'falco') return buildGirCarInSundarbans(1, '#f2a218', reflection)
  if (carId === 'strale') return buildGirCarInSundarbans(2, '#184e8a', reflection)
  if (carId === 'mclaren' || carId === 'bugatti') {
    const url = carId === 'mclaren' ? models.mclaren : models.bugatti
    const { scene: customCar } = await loadAsset(url, loader)
    return buildCustomCar(customCar, reflection, carId === 'mclaren')
  }
  const [{ scene: car }, { scene: person }, spray, surfaces] = await Promise.all([
    loadAsset(models.car, loader),
    loadAsset(models.driver, loader),
    loadAsset(finishes.spray, new T.TextureLoader()),
    carSurfaces()
  ])
  spray.wrapS = T.RepeatWrapping
  spray.anisotropy = 4
  car.scale.setScalar(1 / meters)
  const updateFinish = finishCar(car, reflection, spray, surfaces)
  const wheels = ['FL', 'FR', 'RL', 'RR'].map((id) => car.getObjectByName('Wheel' + id)!)
  const uprights = ['FL', 'FR', 'RL', 'RR'].map((id) => car.getObjectByName('Upright' + id)!)
  const chassis = car.getObjectByName('Chassis')!
  const updateAfterfire = fitAfterfire(chassis)
  const driverPose = seatDriver(chassis, person, reflection)
  const align = new T.Matrix4()
  return {
    car,
    update(s: number, { center, direction, steer, normal }: Pose, driving?: Car) {
      car.position.copy(center)
      align.lookAt(origin, direction, normal ?? up)
      car.quaternion.setFromRotationMatrix(align)
      const spin = -(s / length) * turns * 2 * Math.PI
      const height = driving ?? contacts(s, center.x, center.z, Math.atan2(direction.x, -direction.z))
      const corners = ['fl', 'fr', 'rl', 'rr'] as const
      wheels.forEach((wheel, i) => {
        const side = i % 2 ? 1 : -1
        wheel.rotation.x = driving
          ? i < 2
            ? driving.frontSpin + side * driving.frontDiff
            : driving.rearSpin + side * driving.rearDiff
          : spin
        uprights[i].position.y = radius + height[corners[i]]
        if (i < 2) uprights[i].rotation.y = wheelSteer(steer, side)
      })
      chassis.position.y = driving?.heave ?? (height.fl + height.fr + height.rl + height.rr) * 0.25
      chassis.rotation.set(
        driving ? driving.pitch + driving.rake : 0,
        0,
        driving ? driving.roll + driving.camber : 0
      )
      driverPose(driving)
      updateAfterfire(driving)
      updateFinish(!!driving?.braking, driving?.mudLeft, driving?.mudRight, driving?.forward)
    }
  }
}
