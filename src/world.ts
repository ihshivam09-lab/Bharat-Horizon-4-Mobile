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

export function worldRenderer(canvas: HTMLCanvasElement, antialias = false, mobile = false) {
  return new T.WebGLRenderer({
    canvas,
    antialias: mobile ? false : antialias,
    powerPreference: mobile ? 'low-power' : 'high-performance',
    stencil: !mobile
  })
}

const nextFrame = (mobile: boolean) =>
  mobile ? new Promise<void>(resolve => requestAnimationFrame(() => resolve())) : Promise.resolve()

function toLambertMaterial(mat: T.Material, cache: Map<T.Material, T.Material>): T.Material {
  const cached = cache.get(mat)
  if (cached) return cached
  if (
    (mat instanceof T.MeshStandardMaterial || mat instanceof T.MeshPhysicalMaterial) &&
    mat.onBeforeCompile === T.Material.prototype.onBeforeCompile
  ) {
    const lambert = new T.MeshLambertMaterial({
      color: mat.color,
      map: mat.map,
      transparent: mat.transparent,
      opacity: mat.opacity,
      side: mat.side,
      alphaTest: mat.alphaTest,
      vertexColors: mat.vertexColors,
      emissive: mat.emissive,
      emissiveIntensity: mat.emissiveIntensity,
      emissiveMap: mat.emissiveMap,
      depthWrite: mat.depthWrite,
      depthTest: mat.depthTest,
      fog: mat.fog
    })
    cache.set(mat, lambert)
    return lambert
  }
  if ('envMap' in mat) {
    (mat as T.MeshStandardMaterial).envMap = null
  }
  if ('envMapIntensity' in mat) {
    (mat as T.MeshStandardMaterial).envMapIntensity = 0
  }
  cache.set(mat, mat)
  return mat
}

function downgradeMobileMaterials(scene: T.Scene) {
  const cache = new Map<T.Material, T.Material>()
  scene.traverse(node => {
    node.castShadow = false
    node.receiveShadow = false
    if (node instanceof T.Mesh && node.material) {
      if (Array.isArray(node.material)) {
        node.material = node.material.map(m => toLambertMaterial(m, cache))
      } else {
        node.material = toLambertMaterial(node.material, cache)
      }
    }
  })
}

// The game and the offline aerial photograph share placement, materials and lighting.
export async function buildWorld(
  renderer: T.WebGLRenderer,
  progress: (fraction: number) => void,
  aerial = false,
  mobile = false,
  carId: CarId = getSelectedCarId()
) {
  renderer.shadowMap.enabled = !mobile
  renderer.shadowMap.type = T.PCFShadowMap
  renderer.shadowMap.autoUpdate = false
  const scene = new T.Scene()
  const sun = new T.DirectionalLight(0xffdeae, 3.55)
  sun.castShadow = !mobile
  sun.shadow.radius = .94
  sun.shadow.bias = -0.00015
  sun.shadow.normalBias = 0.065
  const skyLight = new T.HemisphereLight(0xd0e0ff, 0xbaa794, 1.42)
  scene.add(sun, sun.target, skyLight)
  for (const light of [sun, skyLight]) light.layers.enable(reflectionLayer)
  const sky = horizon(scene)
  for (const object of [sky, sun, skyLight]) object.layers.enable(1)
  const probe = mobile ? null : reflections(renderer, scene, sky)
  if (probe) roadReflection.value = probe.texture
  const envTex = probe ? probe.texture : (null as unknown as T.Texture)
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
    loadCar(envTex, carId).then(v => { modelsDone++; updateAssetProgress(); return v }),
    moorings(scene, envTex).then(v => { modelsDone++; updateAssetProgress(); return v }),
    mountains(scene).then(v => { modelsDone++; updateAssetProgress(); return v }),
    uploadArtwork(renderer, fraction => {
      artworkFrac = fraction
      updateAssetProgress()
    }, mobile)
  ])
  T.MathUtils.seededRandom(34)
  const props = new Props()
  const time = landscape(scene, props)
  report(0.03)
  await nextFrame(mobile)
  const roadMesh = roads(scene, props)
  report(0.06)
  await nextFrame(mobile)
  places(scene, props)
  report(0.09)
  await nextFrame(mobile)
  plant(props)
  report(0.11)
  await nextFrame(mobile)
  const flutter = mobile ? (() => {}) : petals(scene, roadMesh.geometry)
  const finishCrowns = props.flush(scene, aerial)
  report(0.13)
  await nextFrame(mobile)
  const showMeadow = props.cover.build(scene, windTime)
  report(0.15)
  await nextFrame(mobile)
  // Bake the roadside transforms once. Wind, grass and falling petals are
  // animated in shaders or instance buffers, independent of world matrices.
  scene.updateMatrixWorld()
  scene.traverse(node => {
    if (node !== sun && node !== sun.target && node !== sky) node.matrixAutoUpdate = false
  })
  const [vehicle, floatBoats, reflectMountains] = await assetsPromise
  scene.add(vehicle.car)
  floatBoats(0, new V())
  if (!mobile) {
    bakeSunlight(renderer, scene, sun, roadMesh.geometry)
    bakeAmbient(renderer, scene, roadMesh)
  } else {
    scene.environment = null
    downgradeMobileMaterials(scene)
  }
  finishCrowns?.()
  return { scene, sun, skyLight, sky, probe, props, time, roadMesh, flutter, showMeadow,
    vehicle, floatBoats, reflectMountains }
}
