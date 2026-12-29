# Bharat Horizon (Mobile) — Change Log

Changes applied specifically to `Bharat-Horizon-4-Mobile` (`https://bharathorizon4mobile.vercel.app`) without modifying any existing world/audio/R34 assets.

---

## 0B. 2nd Map (Gir Forest) + Cars, Crash/Tyre Burst, Settings & Menu (Latest)
- **Files:** `gir-forest.html`, `vite.config.ts`, `src/gir/*`, `public/{models,plates,sound,surface}/*`, `src/cars.ts`, `src/mapMenu.ts`, `src/style.css`, `index.html`
- **Changes:**
  - Added **Map 1: Sundarbans** and **Map 2: Gir Forest** (`gir-forest.html`) to the starting menu (`#map-picker`).
  - Integrated the full Gir Forest map, cars (**Corsa 6S**, **Falco R**, **Strale 82** + traffic), accident/crash scene (`incident.js`, `crash-*.js`, `damage-*.js`), tyre bursting (`torn-tread.js`), and Settings/Menu (`menu.js`, `settings.js`).
  - Stripped all Strada/Passo Sera branding text and replaced with **Bharat Horizon / Gir Forest / WE LOVE INDIA / Loading Our Bharat…**, plus a **Switch Map: Sundarbans** option in the Gir Forest pause menu.

## 0A. 3-Car Selector & Custom Vehicle Physics (Latest)
- **Files:** `src/cars.ts`, `src/chase.ts`, `src/driving.ts`, `src/world.ts`, `src/main.ts`, `src/materials.ts`, `src/sceneAssets.ts`, `src/mapMenu.ts`, `index.html`, `src/style.css`, `assets/cars/mclaren-mp421.glb`, `assets/cars/bugatti-bolide.glb`, `public/cars/*.png`
- **Changes:**
  - Added **2006 McLaren MP4-21** (`315 KM/H`, F1 Aero) and **2021 Bugatti Bolide** (`380 KM/H`, Hypercar) alongside **Skyline GT-R R34** (`250 KM/H`, JDM Drift).
  - Rigged all 4 wheel spin & front steering pivots (`spinPivot.attach`) for both new cars so tyres spin and steer cleanly on the road.
  - Added per-car top speed, acceleration, and grip scaling in `src/driving.ts`.
  - Added `#car-picker` on the starting map screen showing real 3D preview thumbnails, car names, class tags, and top speeds.

## 0. Map-Wide Solid Obstacles, Pier Deck & Lake Colliders (Latest)
- **Files:** `src/colliders.ts`, `src/geometry.ts`, `src/driving.ts`, `src/chase.ts`
- **Changes:**
  - Created `src/colliders.ts` with a spatial-hash 2D OBB collider grid (`registerObstacle`, `collideWorld`) using 3 bumper/chassis circles along the car.
  - Hooked `Props.place()` in `src/geometry.ts` to automatically register solid walls, houses, sheds, net racks, crates, poles, stone walls, lumber stacks, and tree trunks within car height (`0.32m–2.15m`) while keeping all drivable roads/lanes clear.
  - Added `pierHeight(x, z)` and pier side-rail/end-stop + lake shoreline (`shore(x)`) boundaries so cars drive cleanly on top of wooden piers without sinking and cannot enter deep lake water.
  - Clamped `chaseCamera()` above `ground(eye.x, eye.z)` and clamped `terrainNormal` slopes in `src/chase.ts` so the camera never dips underground or flips near steep hills/embankments.

## 1. Unrestricted Reverse & Driving Back (Latest)
- **Files:** `src/driving.ts`, `test/driving.test.ts`
- **Changes:**
  - Removed the 3-second wrong-way auto-reset (`wrongWayTicks`) in `drive()` so players can reverse indefinitely or turn around and drive back the way they came without being teleported forward.
  - Reduced reverse engagement hold time from `0.32s` to `0.15s` and increased reverse acceleration (`4 -> 7.5` up to `14 m/s`) so reversing works smoothly on steep hills and flat roads.
  - Updated `test/driving.test.ts` to verify unrestricted reverse and opposite-direction driving.

## 2. All 9 Jungle, Village & Side-Road Access (`8590021` + follow-up)
- **Files:** `src/map.ts`, `src/driving.ts`, `src/chase.ts`
- **Changes:**
  - Added `sideRoadInfo(x, z)` in `src/map.ts` using `CatmullRomCurve3` segments for all 9 side roads (`west-mill`, `shrine`, `jungle-1`, `jungle-2`, `cherryPier`, and all 4 village/pier lanes in `lots.ts`).
  - Widened side-road entrance window (`halfWidth + 9`) and preserved `car.s` when `nearby()` returns `Infinity` far off the main loop.
  - Updated `contact()` and `drive()` in `src/driving.ts` to open side-road entrances through main-circuit boundaries, apply terrain slope + gravel grip, and keep the car bounded within the side-road shoulder corridor.
  - Updated `drivingPose()` in `src/chase.ts` to smoothly blend vehicle elevation and surface normal to `ground(x, z)` when driving off the main circuit onto side roads.

## 3. Fast Streaming Load & WebGL Memory Crash Fix (`3754356`, `f139f5c`)
- **Files:** `src/world.ts`, `src/materials.ts`, `src/main.ts`
- **Changes:**
  - Lowered mobile WebGL context requirements (`powerPreference: 'low-power'`, `antialias: false`, `stencil: false`) and added `webglcontextlost` / `webglcontextrestored` recovery handlers.
  - Capped mobile `devicePixelRatio` to `0.85`, reduced camera far plane by 40% (`11000 -> 6600`), tightened fog (`0.00115`), and capped mobile render loop to `30 FPS`.
  - Downgraded standard/physical materials (without custom `onBeforeCompile` hooks) to `MeshLambertMaterial` at runtime on mobile, and disabled shadows, reflections (`reflections`, `reflectMountains`, `reflectBoats`), lightmap baking, and particle effects (`dust`, `motes`, `flutter`).
  - Staggered `buildWorld()` across `requestAnimationFrame` yields, parallelized asset downloads with world construction, downscaled mobile decoded textures to max `256px` using an 8-worker streaming pool, and ran `renderer.compileAsync(scene, camera)` during loading.
