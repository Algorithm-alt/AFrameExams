# DEVELOPMENT HANDOVER — ALGORITHM HAVEN RESORT

Created 24 December 2026 before temporarily closing OpenCode to update it.
The next session must read `HANDOVER.md`, `PROJECT_STATUS.md` and `DEVELOPMENT_PLAN.md` before continuing.

## 1. PROJECT IDENTITY

- **Project name:** ALGORITHM HAVEN RESORT — interactive virtual tourist resort and hospitality website for the practical examination.
- **Project directory:** `C:\xampp\htdocs\Examination`
- **Local URL:** `http://localhost/Examination/` (XAMPP Apache)
- **Stack:** HTML5, CSS3, JavaScript ES6+ classic scripts sharing `window.Resort`, no build step.
- **Framework:** A-Frame 1.7.0 vendored locally at `vendor/aframe.min.js` (bundles Three.js; no runtime CDN dependency).
- **Development tools:** Node v24.22.3 (`tools/build-models.js`, `tools/qa.js` with `puppeteer-core@23`), Python 3.14.5 + Pillow + NumPy (`tools/generate-textures.py`, `tools/build-guest.py`).
- **Visual identity:** luxury tropical palette `#123B2D`, `#D6B56D`, `#F5F0E6`, `#263B42`.
- No git repository; no commits or pushes have been made. No final deployment has started.

## 2. COMPLETED MILESTONES

- **Milestone 0 — Inspection and tooling:** started from an empty scaffold; added local A-Frame 1.7.0, procedural asset generators, shared material registry and automated QA.
- **Milestone 1 — Initial 3D resort environment:** terrain, sky, arrival plaza and fountain, Grand Reception, swimming pool and deck, garden promenade, palms and furniture, first-person WASD/drag-look navigation and AABB collision, shared materials, animated `ah_water`, day/night cycle, info panels, luxury landing page, tour HUD and loader.
- **Milestone 2 — Seven resort facilities:** added Luxury Villas (Garden Villa and Lagoon Villa with visible interiors and interactive doors), The Canopy Restaurant, Conference & Events Centre, Fitness & Wellness Centre, connecting paths, signage, info boards, gold markers, seven-facility HUD and seven-stop guided tour.
- **Milestone 3 — Hospitality website and guest experience:** completed Stay, Dining, Facilities, Experiences, Contact and Inquiry sections; 18 website anchors and 14 destination buttons; separate `assets/images/villa-garden.jpg` and `assets/images/villa-lagoon.jpg` plus seven `facility-*.jpg` live captures; `js/config.js` contact placeholders (`Not yet available`, `Open 24 hours`); `js/inquiry.js` local inline validation, reviewable escaped draft, copy and reset with `endpoint: null`, `maxGuests: 12`; guided-tour commentary with pause/resume/next/end.
- **Milestone 4 — Character movement and dual-perspective camera:** original skinned guest GLB, third-person default with orbit/zoom/obstruction handling, first-person toggle, shared collision body, grounded movement with gravity/jump, proximity interaction prompts, virtual joystick and expanded QA. Implementation and automated QA passed; see section 4 for the unresolved camera-feel problem.

## 3. MILESTONE 4 — CURRENT IMPLEMENTATION

### Character model and asset location
- `assets/models/guest.glb` — original 220,828-byte skinned resort guest: 2,850 vertices, 5,440 triangles, 13 bones, vertex colours (linen/khaki/teal/leather, sun hat, sunglasses, watch, satchel).
- `tools/build-guest.py` — Python + NumPy generator for the mesh, skeleton, skin weights and three embedded clips: `Idle` (3.6 s), `Walk` (0.95 s), `Run` (0.66 s). Regenerate with `python tools/build-guest.py`.
- Attribution recorded in `documentation/asset-attributions.md`.

### Relevant JavaScript components and files
- `js/player.js` — `R.player` namespace: `indexWorld`, `groundAt`, `headroom`, `clearance`, `GuestCamera` class and `guest-motion` A-Frame component.
- `js/navigation.js` — collision registry, `applyView`, `getView`, teleports, guided tour, and `resort-walk` component.
- `js/scene.js` — creates `#camera-rig`, `#guest` (`guest-motion`, `gltf-model="url(assets/models/guest.glb)"`) and sibling `#camera` (no `look-controls`); calls `R.player.indexWorld(world.batches)`; raycaster `far: 31`.
- `js/main.js` — script load order: `vendor/aframe.min.js`, `js/materials.js`, `js/components.js`, `js/animations.js`, `js/navigation.js`, `js/player.js`, `js/builders.js`, `js/interactions.js`, `js/scene.js`.
- `js/interactions.js` — `R.interactions.updateNearby`, `useNearby`, `wasDragging`, proximity/facing/clearance scoring and `resort-interact` dispatch.
- `js/components.js` — `interactive-object` drag guard; `door-interaction` rotated open-leaf collision and auto-reopen if visitor is in doorway.
- `js/builders.js` — static instanced geometry; low planter colliders only near ground; upper-level furniture excluded from ground movement.
- `index.html`, `css/resort.css`, `css/responsive.css` — `#scene-mount`, `#perspective`, `#touch-pad` joystick, `#control-hint`, `#interact`.
- `js/ui.js` — HUD and perspective-button binding.
- `tools/qa.js` — automated browser verification and capture.

### Movement controller architecture
- `#camera-rig` is the guest's foot position. Both perspectives share its position, velocity and collisions.
- `resort-walk` constants in `js/navigation.js`: `EYE_HEIGHT = 1.64`, `WALK_SPEED = 1.6`, `SPRINT_SPEED = 4.0`, `PLAYER_RADIUS = 0.38`, world `BOUNDS = {minX:-56,maxX:56,minZ:-76,maxZ:62.5}`, `START = {x:-5,z:51.5,yaw:-0.18,pitch:0.065}`.
- Input is camera-relative using `cam.yaw`: `ax=(c*moveX-s*moveZ)*scale-this.vx`, `az=(-s*moveX-c*moveZ)*scale-this.vz`, with acceleration 13 / braking 22.
- X and Z are resolved separately in substeps of at most 20 ms using `R.navigation.collides`, `R.player.headroom` and `R.player.groundAt`.
- Player body facing (`cam.guest.object3D.rotation.y`) eases toward actual travel direction at rate 18; this is independent of `cam.yaw`.
- `guest-motion.move(dt, distance, speed)` blends `Idle`, `Walk`, `Run` weights and advances the walk/run cycle phase from accepted travel (1.52 m and 2.64 m per cycle) so walking into a wall does not keep feet marching. Uses Three.js `AnimationMixer`.

### Third-person camera implementation
- `GuestCamera` in `js/player.js:133` owns mouse/touch drag orbit, wheel zoom (`2.6–6.25`), obstruction avoidance and first/third-person state.
- `update(dt, snap)` sets `camera.rotation.set(this.pitch-.21, this.yaw, 0, 'YXZ')`, computes a shoulder-offset boom behind `yaw` (`back = cos(pitch)*distance`, `shoulder = min(.58, distance*.15)`), and places it relative to the rig at focus height `1.25`.
- Obstruction uses `clearance(origin, delta)` against 8 m spatial-grid boxes extracted by `indexWorld` before `resort-architecture` clears instance matrices, plus three rotated door-leaf boxes. Padded boxes are expanded by 0.15 m; camera arm retracts immediately and eases back at `1-exp(-12*dt)`.
- Guest body is hidden when `arm <= 1.05`; camera height blends toward eye height in very tight spaces.
- **Important gap:** `cam.yaw` changes only from drag input. There is currently no automatic realignment of `yaw` behind the character's heading or velocity, so the camera is an orbit camera attached to the rig rather than a GTA-style chase camera that follows and realigns behind the character.

### First-person camera implementation
- When `first === true`, `#camera` is placed at `(0, EYE_HEIGHT, 0)` relative to the rig, `camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ')`, and `#guest` is hidden. It shares the same movement and collision body.

### Perspective switching
- `V` key or `#perspective` button calls `GuestCamera.setFirst(!first)`.
- `setFirst` clamps third-person pitch to `[-.85,.55]`, calls `update(0,true)`, updates `aria-pressed` and button label (`First person` / `Third person`). Perspective change preserves player world position and velocity; teleports call `resort-walk.reset(view)` and `GuestCamera.reset(view)`.

### Keyboard and mobile controls
- Desktop: WASD/arrows walk, Shift run, mouse drag orbit/look, wheel zoom, V perspective, E proximity interaction, Space short hop with headroom check (`headroom < p.y + 2.35` rejects). Focused buttons can swallow Space by design.
- Mobile: `#touch-pad` virtual joystick feeds `setVirtualInput(x,y)` (push to edge to sprint); swipe scene for look; `#perspective` and `#interact` buttons; simultaneous joystick and scene drag tested.

### Collision and grounding
- `R.player.indexWorld(batches)` extracts low walkable surfaces (`plaza`, `paving`, `path`, `asphalt`, `deck`, `stone`, `deckWood`, `woodLight`, `marble`, `carpet`, `rubber`, `rug`, `fabricTeal`) into `floors` and bins obstruction boxes into 8 m grid cells keyed `x*128+z`. `indexEntities(scene)` adds palm/umbrella/info boxes and door leaves.
- `groundAt(x,z)` returns highest supporting floor (default lawn height 0); `headroom(x,z)` finds lowest ceiling above 1.8 m; `clearance` tests padded boxes and rotated door leaves.
- `R.interactions` scores `.interactive` targets within 4.5 m (8 m markers; 24 m pointed markers), requires facing >= 0.28 for non-pointed targets beyond 1.2 m, checks `clearance(..., true, el)` for structural visibility, and refreshes every 100 ms.

## 4. CURRENT PROBLEM

Manual testing indicates the third-person camera **does not yet provide the intended GTA-style chase-camera behaviour**, even though automated `tools/qa.js` passes.

Desired behaviour:
- Camera remains behind and slightly above the character.
- Camera smoothly follows character movement and rotation.
- Movement is camera-relative.
- Mouse controls camera orientation.
- Camera smoothly realigns behind the character.
- Camera avoids clipping through buildings and objects.
- Both first-person and third-person perspectives work correctly.

Current mismatch to investigate first:
- In `js/player.js:184` and `js/navigation.js:326`, camera orientation (`cam.yaw`, `cam.pitch`) is changed by drag only; movement direction is computed from `cam.yaw`, while the character mesh independently eases toward travel direction (`js/navigation.js:355`). Because `cam.yaw` does not smoothly follow the character's heading or velocity, the view can stay off to the side or front rather than settling behind the character. Fix the existing `GuestCamera` / `resort-walk` coupling; do not add a second camera or movement controller.

## 5. TESTING

- **Browser and environment:** headless Chrome via `puppeteer-core@23` at `C:\Users\baido\AppData\Local\Temp\opencode\qa\node_modules`, software WebGL (`--use-gl=angle --use-angle=swiftshader` style options), XAMPP Apache `http://localhost/Examination/`; viewports 1280×760, 900×1024 and emulated touch 390×844. Standard QA: set `QA_SCREENSHOTS` to an existing directory and `NODE_PATH` to QA `node_modules`, then `node tools/qa.js` (or `--capture` to refresh previews).
- **Tests performed:** syntax checks on all modified JS modules and `tools/qa.js`; final full `tools/qa.js` pass; visual inspection of `guest.jpg`, `walking.jpg`, `running.jpg`, `first-person.jpg`, `wall.jpg`, `villa-inside.jpg`, `mobile-tour.jpg`, `mobile-guide.jpg`, `tour-guide.jpg`; earlier `--capture` runs for all seven facilities and villa cards from Milestones 2–3.
- **Actual automated results:** `PASS http://localhost/Examination/`, HTTP 200, no console errors, uncaught page errors, failed asset requests or HTTP error responses. `Guest: { bones: 13, clips: [ 'Idle', 'Walk', 'Run' ], triangles: 5440 }`. `Scene: { version: '1.7.0', models: 68, colliders: 211, renderer: { frame: 11, calls: 280, triangles: 287942, points: 0, lines: 0 }, water: 'ah_water', facilities: 7, markers: 7, pathsClear: true }`. `Website: { villas: 2, villaImages: [ true, true ], diningFacts: 4, experiences: 4, cardLinks: 7, placeholders: 3, inquiryTypes: 6 }`. Confirmed planted clip keys (<1 mm error), idle motion, walk/run blending, turning, jump, floors, camera retraction at wall, V in motion, E/proximity interactions, villa door traversal, 7 guided stops, 18 website links, 14 entry buttons, lighting and mobile touch controls.
- **Known failures / incomplete tests:** manual play feel of third-person camera fails the intended chase-camera behaviour (section 4); automated QA checks mechanics, not feel. `--capture` was not re-run after the guest integration, so facility previews are from Milestone 3's live first-person scene. Physical phones, headsets, other browser engines, OS clipboard permissions and sustained frame-rate profiling are untested. Renderer counters are single-frame samples, not a performance benchmark.

## 6. NEXT DEVELOPMENT TASK

Refine the existing third-person camera and character movement system in `js/player.js` and `js/navigation.js`, **not rebuild it**:
1. Make `GuestCamera` behave as a chase camera behind and slightly above the character: smooth follow and realignment behind character heading/travel while keeping mouse-controlled orbit and camera-relative movement.
2. Preserve obstruction avoidance, easing, zoom, first-person toggle, collisions, grounding, interactions, guided tour and all seven facilities.
3. Verify manually in a real browser and with `tools/qa.js`, then update `PROJECT_STATUS.md` and `DEVELOPMENT_PLAN.md`.

## 7. IMPORTANT DEVELOPMENT RULES

- Preserve all completed milestones (1–4) and their visual identity, facilities, website, inquiry workflow and guided tour.
- Do not rebuild the project or replace the existing architecture.
- Avoid duplicate camera or movement controllers; one `#camera` under `#camera-rig`, one `resort-walk`, one `GuestCamera`, one `guest-motion`.
- Maintain A-Frame 1.7.0 compatibility; classic scripts, `window.Resort` namespace, no runtime CDN or build step.
- Prioritize performance: keep the indexed-box collision/clearance approach; avoid per-frame Three.js raycasts against rendered meshes and avoid new heavy lights/shadows.
- Test changes before reporting completion: run syntax checks and `node tools/qa.js` plus manual browser verification for camera feel.
- Update `PROJECT_STATUS.md` and `DEVELOPMENT_PLAN.md` with actual changes and test results.

## 8. PROJECT STATE

- **Uncommitted changes:** entire project is unversioned (not a git repo). All files are saved on disk.
- **Documentation status:** `README.md`, `PROJECT_STATUS.md`, `DEVELOPMENT_PLAN.md` and `documentation/asset-attributions.md` were updated for Milestone 4 implementation and automated QA results; they do **not** yet record the manual third-person chase-camera problem from section 4. `HANDOVER.md` is the authoritative note for the immediate next task.
- **Outstanding tasks:** refine third-person chase-camera behaviour; verify manually and with QA; update `PROJECT_STATUS.md` and `DEVELOPMENT_PLAN.md`; optional `node tools/qa.js --capture` to refresh previews after camera changes; later supply verified contact details, backend enquiry service, physical-device/VR checks and final deployment documentation.
- **Key implementation decisions:** keep the existing `#camera-rig` as the shared foot position; keep indexed world boxes instead of rendered-mesh raycasts; keep third person as default; keep proximity-aware interactions; keep all asset generation reproducible via `tools/build-models.js`, `tools/build-guest.py` and `tools/generate-textures.py`.
