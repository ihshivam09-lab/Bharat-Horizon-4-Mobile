import * as T from 'three'
import { roadReflection, uploadArtwork } from './materials.ts'
import { type CarId, getSelectedCarId } from './cars.ts'
import { Props, V, windTime } from './geometry.ts'
import { loadCar } from './chase.ts'
import { bakeAmbient } from './ambientOcclusion.ts'
import { reflections } from './reflections.ts'
import { landscape } from './land.ts'
import { horizon } from './horizon.ts'
import { mountains } from './mountains.ts'
import { roads } from './road.ts'
import { places } from './places.ts'
import { petals, plant } from './trees.ts'
import { moorings } from './boats.ts'
import { reflectionLayer } from './jetty.ts'
import { bakeSunlight } from './landscapeShadow.ts'

export function worldRenderer(canvas: HTMLCanvasElement, antialias = false) {
  return new T.WebGLRenderer({ canvas, antialias, powerPreference: 'high-performance' })
}

// The game and the offline aerial photograph share placement, materials and lighting.
export async function buildWorld(
  renderer: T.WebGLRenderer,
  progress: (fraction: number) => void,
  aerial = false,
  carId: CarId = getSelectedCarId()
) {
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap
  renderer.shadowMap.autoUpdate = false
  const scene = new T.Scene()
  const sun = new T.DirectionalLight(0xffdeae, 3.55)
  sun.castShadow = true
  sun.shadow.radius = .94
  sun.shadow.bias = -0.00015
  sun.shadow.normalBias = 0.065
  const skyLight = new T.HemisphereLight(0xd0e0ff, 0xbaa794, 1.42)
  scene.add(sun, sun.target, skyLight)
  for (const light of [sun, skyLight]) light.layers.enable(reflectionLayer)
  const sky = horizon(scene)
  for (const object of [sky, sun, skyLight]) object.layers.enable(1)
  const probe = reflections(renderer, scene, sky)
  roadReflection.value = probe.texture
  let maxProgress = 0
  const report = (v: number) => {
    if (v > maxProgress) {
      maxProgress = v
      progress(v)
    }
  }
  let artworkFrac = 0
  let modelsDone = 0
  const updateAssetProgress = () => report(0.15 + 0.61 * artworkFrac + 0.08 * modelsDone)
  const assetsPromise = Promise.all([
    loadCar(probe.texture, carId).then(v => { modelsDone++; updateAssetProgress(); return v }),
    moorings(scene, probe.texture).then(v => { modelsDone++; updateAssetProgress(); return v }),
    mountains(scene).then(v => { modelsDone++; updateAssetProgress(); return v }),
    uploadArtwork(renderer, fraction => {
      artworkFrac = fraction
      updateAssetProgress()
    })
  ])
  T.MathUtils.seededRandom(34)
  const props = new Props()
  const time = landscape(scene, props)
  report(0.03)
  const roadMesh = roads(scene, props)
  report(0.06)
  places(scene, props)
  report(0.09)
  plant(props)
  report(0.11)
  const flutter = petals(scene, roadMesh.geometry)
  const finishCrowns = props.flush(scene, aerial)
  report(0.13)
  const showMeadow = props.cover.build(scene, windTime)
  report(0.15)
  // Bake the roadside transforms once. Wind, grass and falling petals are
  // animated in shaders or instance buffers, independent of world matrices.
  scene.updateMatrixWorld()
  scene.traverse(node => {
    if (node !== sun && node !== sun.target && node !== sky) node.matrixAutoUpdate = false
  })
  const [vehicle, floatBoats, reflectMountains] = await assetsPromise
  scene.add(vehicle.car)
  floatBoats(0, new V())
  bakeSunlight(renderer, scene, sun, roadMesh.geometry)
  bakeAmbient(renderer, scene, roadMesh)
  finishCrowns?.()
  return { scene, sun, skyLight, sky, probe, props, time, roadMesh, flutter, showMeadow,
    vehicle, floatBoats, reflectMountains }
}
