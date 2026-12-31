import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { models } from '../sceneAssets.ts'

const gltfLoader = new GLTFLoader()

function findWheelMeshes(root) {
  const buckets = { fl: [], fr: [], rl: [], rr: [] }
  const fallback = []
  root.traverse((obj) => {
    if (!(obj instanceof T.Mesh)) return
    obj.castShadow = true
    obj.receiveShadow = true
    obj.frustumCulled = false
    let cur = obj
    let corner = null
    while (cur && cur !== root) {
      const n = (cur.name || '').toLowerCase()
      if (/wheel_?fl|front_?left|\bfl\b/.test(n)) { corner = 'fl'; break }
      if (/wheel_?fr|front_?right|\bfr\b/.test(n)) { corner = 'fr'; break }
      if (/wheel_?rl|wheel_?bl|rear_?left|\brl\b|\bbl\b/.test(n)) { corner = 'rl'; break }
      if (/wheel_?rr|wheel_?br|rear_?right|\brr\b|\bbr\b/.test(n)) { corner = 'rr'; break }
      if (/wheel|tyre|tire|rim/.test(n)) { fallback.push(obj); break }
      cur = cur.parent
    }
    if (corner) buckets[corner].push(obj)
  })
  return { buckets, fallback }
}

export class CustomMotor extends T.Group {
  constructor(baseData, gltfScene, customKey) {
    super()
    this.data = baseData
    this.params = {
      paintRGB: { value: new T.Color(0x184e8a) },
      brake: { value: 0 },
      lamps: { value: 0 },
      reverse: { value: 0 },
      interiorShade: { value: 1 },
      coachFinish: { value: new T.Vector4(0, 0, 0, baseData.id) },
      surfaceTag: { value: 0.78 },
      playerPos: { value: new T.Vector3() },
      playerDir: { value: new T.Vector3(0, 0, -1) },
      odometer: { value: 0 },
      coatState: { value: new T.Vector4() },
      sillState: { value: new T.Vector3() }
    }
    this.material = new T.ShaderMaterial({
      uniforms: this.params,
      defines: {},
      side: T.DoubleSide,
      vertexShader: 'void main(){gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: 'void main(){gl_FragColor=vec4(0.12,0.3,0.85,1.);}'
    })
    this.shell = new T.Group()
    this.rims = []
    this.uprights = []
    this.baseY = []

    const model = gltfScene.clone(true)
    if (customKey === 'mclaren') model.rotation.y = Math.PI
    model.updateMatrixWorld(true)
    const box = new T.Box3().setFromObject(model)
    const size = box.getSize(new T.Vector3())
    const maxDim = Math.max(size.x, size.y, size.z) || 1
    const scale = 4.4 / maxDim
    model.scale.setScalar(scale)
    model.updateMatrixWorld(true)

    const scaledBox = new T.Box3().setFromObject(model)
    const center = scaledBox.getCenter(new T.Vector3())
    model.position.set(-center.x, -scaledBox.min.y, -center.z)
    model.updateMatrixWorld(true)

    const { buckets, fallback } = findWheelMeshes(model)
    if (
      buckets.fl.length === 0 &&
      buckets.fr.length === 0 &&
      buckets.rl.length === 0 &&
      buckets.rr.length === 0 &&
      fallback.length > 0
    ) {
      const p = new T.Vector3()
      for (const m of fallback) {
        m.getWorldPosition(p)
        const key = (p.z < 0 ? 'f' : 'r') + (p.x < 0 ? 'l' : 'r')
        buckets[key].push(m)
      }
    }

    const wheelMeshSet = new Set([...buckets.fl, ...buckets.fr, ...buckets.rl, ...buckets.rr])
    this.shell.add(model)
    this.add(this.shell)

    // Motor.rims order is [RL, RR, FL, FR]
    const order = ['rl', 'rr', 'fl', 'fr']
    for (const key of order) {
      const meshes = buckets[key]
      const upright = new T.Group()
      const wheel = new T.Group()
      upright.add(wheel)
      if (meshes.length > 0) {
        const spinning = meshes.filter((m) => !/caliper/i.test(m.name))
        const spinList = spinning.length > 0 ? spinning : meshes
        const tireMeshes = spinList.filter((m) => /tyre|tire|tread/i.test(m.name))
        let refMeshes = tireMeshes
        if (refMeshes.length === 0) {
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
        const wCenter = wBox.getCenter(new T.Vector3())
        upright.position.copy(wCenter)
        this.add(upright)
        this.updateMatrixWorld(true)
        for (const m of meshes) {
          if (/caliper/i.test(m.name)) upright.attach(m)
          else wheel.attach(m)
        }
        this.baseY.push(wCenter.y)
      } else {
        this.add(upright)
        this.baseY.push(baseData.radius)
      }
      this.uprights.push(upright)
      this.rims.push(wheel)
    }

    // Ensure lighting on custom PBR materials looks crisp even without full env probe
    this.traverse((o) => {
      if (o instanceof T.Mesh && o.material && !wheelMeshSet.has(o)) {
        o.castShadow = true
      }
    })
  }

  setPaint() {}
  setDesign() {}

  pose(rollRad, steer, pitch, roll, heave, brake, light, reverse = 0, frontRad = rollRad, ride = null) {
    const turn = ride ? Math.tan(steer) : 0
    const rack = turn * this.data.offset / (this.data.rear - this.data.front)
    for (let i = 0; i < 4; i++) {
      const wheel = this.rims[i]
      wheel.rotation.x = i > 1 ? -frontRad : -rollRad
      const contact = ride?.wheels[(i + 2) % 4]
      this.uprights[i].position.y = this.baseY[i] + (contact?.travel ?? 0)
      if (i > 1) {
        this.uprights[i].rotation.y = ride ? -Math.atan(turn / (1 + (i === 2 ? 1 : -1) * rack)) : -steer
      }
    }
    this.shell.rotation.set(pitch, 0, roll)
    this.shell.position.y = heave
    this.params.brake.value = brake
    this.params.lamps.value = light
    this.params.reverse.value = reverse ? 1 : 0
  }
}

const customCache = new Map()
export async function loadCustomMotorScene(customKey) {
  if (customCache.has(customKey)) return customCache.get(customKey)
  const url = customKey === 'mclaren' ? models.mclaren : customKey === 'bugatti' ? models.bugatti : models.car
  const gltf = await gltfLoader.loadAsync(url.href)
  customCache.set(customKey, gltf.scene)
  return gltf.scene
}
