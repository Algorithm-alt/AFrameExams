# DEVELOPMENT HANDOVER — ALGORITHM HAVEN RESORT

Created 24 December 2026 before temporarily closing OpenCode to update it.
The next session must read `HANDOVER.md`, `PROJECT_STATUS.md` and `DEVELOPMENT_PLAN.md` before continuing.

## 1. PROJECT IDENTITY

- **Project name:** ALGORITHM HAVEN RESORT — interactive virtual tourist resort and hospitality website for the practical examination.
- **Project directory:** `C:\xampp\htdocs\AFrameExams`
- **Local URL:** `http://localhost/AFrameExams/` (XAMPP Apache)
- **Stack:** HTML5, CSS3, JavaScript ES6+ classic scripts sharing `window.Resort`, no build step.
- **Framework:** A-Frame 1.7.0 vendored locally at `vendor/aframe.min.js` (bundles Three.js; no runtime CDN dependency).
- **Development tools:** Node v24.22.3 (`tools/build-models.js`, `tools/qa.js` with `puppeteer-core@23`), Python 3.14.5 + Pillow + NumPy (`tools/generate-textures.py`, `tools/build-guest.py`).
- **Visual identity:** luxury tropical palette `#123B2D`, `#D6B56D`, `#F5F0E6`, `#263B42`.
- **Git:** this *is* a git repository (the earlier "no git repository" note was wrong).
  - Branch `main`, tracking `origin` = `https://github.com/Algorithm-alt/virtual-tourist-resort.git`.
  - Commits: `5a18dbb` Add virtual tourist resort project; `115bd8b` Enhance virtual resort experience; `62f74d1` Improve resort visitor experience (2026-12-24 22:39 UTC). `62f74d1` contains the chase-camera refinement code, `tools/qa.js` and `README.md`. It was committed and pushed outside the assistant session, and `main` showed as in sync with `origin/main` at that point.
  - The documentation updates to `PROJECT_STATUS.md`, `DEVELOPMENT_PLAN.md` and `HANDOVER.md` made after that commit are **uncommitted** in the working tree.
- No final deployment has started.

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
- **Resolved by the chase-camera refinement (see §4 and `PROJECT_STATUS.md`). Original note:** `cam.yaw` changes only from drag input. There is currently no automatic realignment of `yaw` behind the character's heading or velocity, so the camera is an orbit camera attached to the rig rather than a GTA-style chase camera that follows and realigns behind the character.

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

**Status update 4 (25 Dec 2026, build 4.4.0, first-person polish):** see `PROJECT_STATUS.md` "Milestone 4 refinement 4". The shared `GuestCamera` (`js/player.js`) gained:
- `view()`: the first-person eye, with step smoothing and the optional bob.
- `settle()`: the eased V transition and body visibility.
- `aim()`/`park()`/`pick()`: the first-person reticle selection.
- `setBob()`.

Tuning constants sit next to the chase constants: `EYE_RATE`, `EYE_LAG`, `BOB`, `SWITCH`, `LOOK_RANGE`. In `resort-walk` (`js/navigation.js`), `FIRST` holds the first-person speed shares and acceleration rates, and `THIRD` keeps the chase rates. The new `edge()` corner assist uses `CORNER` offsets and applies to both views. QA waits for `camera.blend>=1` after V before checking final poses. **Manual play testing in a real browser and on touch devices is still required**, including feel, bob comfort and real pointer lock.

**Status update 3 (25 Dec 2026, build 4.3.0):** see `PROJECT_STATUS.md` "Milestone 4 refinement 3".
- **Lagoon Villa staircase:** 17 treads on the east wall lead to a walkable upper floor (3.89 m) and the balcony (3.88 m) through a new doorway in the upstairs glass.
- **Height-aware movement:**
  - `collider-box` `y0`/`y1` give colliders a vertical extent.
  - `collides`/`groundAt`/`headroom` take the guest's `y`.
  - Explicit `walkable` floors come from `buildWorld`.
- **Gym:** recoloured with new `gym*` material presets.
- **Street lighting:** 24 lamp posts with additive ground glow driven by `day-night-cycle`, plus three point lights.
- **Ground-floor rule:** floors only count within a 0.45 m step, so ground-floor movement is unchanged.
- **Placement constraint:** lamps must stay out of the spawn path (−5, 51.5 heading −z), because the V-in-motion test walks straight ahead.

**Status update 2 (24 Dec 2026, build 4.2.0, GTA V-inspired polish):** see `PROJECT_STATUS.md` "Milestone 4 refinement 2" for the review findings and the full change table. Summary:
- **Framing and FOV:** aim point 1.5 m, 0.3 m shoulder, 4.0 m boom, 62° FOV with portrait widening.
- **Rotation:** towed and heading yaw terms, a 1.2 s manual hold and pitch re-levelling.
- **Mouse look:** click-to-lock with an Esc guard.
- **Locomotion:** input-led turning with momentum, pivot-on-reverse and lean.
- **Obstructions:** side-probe anticipation, gentle ease-out, palm occluder fading and damped hops.

Tuning constants are at the top of `js/player.js` (`PIVOT`, `TILT`, `SHOULDER`, `ZOOM`, `FOV`, `DRAG`, `WHISKER`, `SOFT`, `ORBIT_HOLD`, `RESUME`, `LEVEL_HOLD`, `LEVEL_PITCH`, gains). Turn rates and alignment are in `resort-walk.tick` (`js/navigation.js`). **Manual play testing in a real browser is still required**, as is a check of real pointer lock, which headless QA can only stub.

**Status update (24 Dec 2026, chase-camera refinement):** the root causes were found and fixed in `js/player.js` and `js/navigation.js`.
- **Causes:** (a) yaw never followed the guest; (b) the palm at (−5.8, 55), 3.5 m behind the spawn point, pinned the lens and collapsed the boom to 0.67 m; (c) possible stale script cache.
- **Fixes:** speed-dependent chase realignment with a 1 s manual-orbit hold; palm trunks avoided by radial lens slide; smooth eye-height lift and body-hide hysteresis; bounded focus lag; `?v=` cache-busting.
- **Testing:** automated QA passes, including the new sustained four-direction chase tests. **A manual play test in a real browser is still required** to confirm the feel. Details and measurements are in `PROJECT_STATUS.md`; tuning constants are `ORBIT_HOLD`, `FOLLOW_RATE`, `MAX_LAG` and `LENS` at the top of `js/player.js`, and the pace/behind curves in `GuestCamera.follow`.

Original problem description:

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

- **Browser and environment:** headless Chrome via `puppeteer-core@23` at `C:\Users\baido\AppData\Local\Temp\opencode\qa\node_modules`, software WebGL (`--use-gl=angle --use-angle=swiftshader` style options), XAMPP Apache target `http://localhost/AFrameExams/`; viewports 1280×760, 900×1024 and emulated touch 390×844. Standard QA: set `QA_SCREENSHOTS` to an existing directory and `NODE_PATH` to QA `node_modules`, then `node tools/qa.js` (or `--capture` to refresh previews).
- **Tests performed:** syntax checks on all modified JS modules and `tools/qa.js`; final full `tools/qa.js` pass; visual inspection of `guest.jpg`, `walking.jpg`, `running.jpg`, `first-person.jpg`, `wall.jpg`, `villa-inside.jpg`, `mobile-tour.jpg`, `mobile-guide.jpg`, `tour-guide.jpg`; earlier `--capture` runs for all seven facilities and villa cards from Milestones 2–3.
- **Previous automated results (before the path adjustment):** `PASS` at the former local URL, HTTP 200, no console errors, uncaught page errors, failed asset requests or HTTP error responses. `Guest: { bones: 13, clips: [ 'Idle', 'Walk', 'Run' ], triangles: 5440 }`. `Scene: { version: '1.7.0', models: 68, colliders: 211, renderer: { frame: 11, calls: 280, triangles: 287942, points: 0, lines: 0 }, water: 'ah_water', facilities: 7, markers: 7, pathsClear: true }`. `Website: { villas: 2, villaImages: [ true, true ], diningFacts: 4, experiences: 4, cardLinks: 7, placeholders: 3, inquiryTypes: 6 }`. Confirmed planted clip keys (<1 mm error), idle motion, walk/run blending, turning, jump, floors, camera retraction at wall, V in motion, E/proximity interactions, villa door traversal, 7 guided stops, 18 website links, 14 entry buttons, lighting and mobile touch controls. Rerun QA after serving the project at `http://localhost/AFrameExams/`.
- **Chase-camera refinement QA history (24 Dec 2026):**
  - Development runs exposed and fixed:
    - a sideways yaw-step threshold that depended on frame rate (now a rate in rad/s);
    - jitter from wall-clock timing (now A-Frame's simulation clock);
    - a sprint lens-to-trunk gap of 2.2 cm (now a hard trunk boundary, 16 cm);
    - an intermittent pre-existing V-in-motion failure caused by a one-ulp float difference (1e-9 tolerance added).
  - Under 81–85% CPU load, one run rendered 8 frames in 3.2 s. The chase tests now hold keys for simulated time. Two runs failed in the unchanged landing-page link checks (`qa.js` lines 40–48: "Node is not clickable" and a 3000 ms hash wait).
  - The three runs that followed passed against the former local root. **The final three consecutive clean runs against the finished code all passed.**
- **Known failures / incomplete tests:** the landing-page link checks can time out when the machine is under heavy CPU load (pre-existing, not changed). The chase camera has **not** yet been play-tested manually in a real browser or on physical touch devices. Earlier note: manual play feel of third-person camera fails the intended chase-camera behaviour (section 4); automated QA checks mechanics, not feel. `--capture` was not re-run after the guest integration, so facility previews are from Milestone 3's live first-person scene. Physical phones, headsets, other browser engines, OS clipboard permissions and sustained frame-rate profiling are untested. Renderer counters are single-frame samples, not a performance benchmark.

- **Refinement 2 QA (build 4.2.0):** `tools/qa.js` gained checks for:
  - framing (NDC position of feet, hip and head) on desktop and portrait;
  - third-person, first-person and portrait FOV;
  - per-frame "guest on screen" tracking in all chase runs;
  - W→D turn momentum and turn rate;
  - reverse pivot, jump damping and boom ease-out when leaving a wall;
  - arrival-palm fade and restore;
  - mouse-look wiring (pointer lock API stubbed).

  Final runs are recorded in the session report.

- **Refinement 3 QA (build 4.3.0):** new checks:
  - stair climb, bedroom, balcony doorway and rail, and the descent;
  - the stair balustrade blocks a side entry;
  - per-level colliders and floors;
  - street lamps lit with visible ground glow at night and off by day;
  - lamp posts are solid;
  - gym luminance contrast.

  This machine serves the project at `/Examination/`, so runs use `QA_URL=http://localhost/Examination/`. Development runs caught two problems, both fixed:
  - an entrance lamp in the spawn walking path;
  - gym frames that were too close in brightness to the first floor colour.

  Final-code results:
  - Five full runs: four passed and one failed. The failure was the unchanged mobile "Touch walking, orbit and release" check, which depends on frame timing and passed on the next run. Its assertion message now prints the positions and speeds.
  - The last two runs passed back to back.
  - The landing-page link check also timed out once during development and passed on rerun.

## 6. NEXT DEVELOPMENT TASK

**Steps 1–2 below are implemented; step 3 has automated QA and documentation done, but the manual real-browser check is outstanding.** Next:
- Have the user play-test the chase camera and tune the constants if needed.
- Optionally run `node tools/qa.js --capture` (it rewrites the facility images in `assets/images/`).
- Then continue with Milestone 5 (optimisation and performance measurement).
- Bump `?v=` in `index.html` whenever shipped JS/CSS changes.

Original task:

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

- **Version control:** git repo on `main` with remote `origin` (see §1). Latest commit is `62f74d1`, which includes the chase-camera code. Uncommitted: the documentation updates to `PROJECT_STATUS.md`, `DEVELOPMENT_PLAN.md` and `HANDOVER.md`. Shipped build version is `?v=4.1.0`.
- **Documentation status:** `README.md`, `PROJECT_STATUS.md`, `DEVELOPMENT_PLAN.md` and `documentation/asset-attributions.md` were updated for Milestone 4 implementation and automated QA results; they do **not** yet record the manual third-person chase-camera problem from section 4. `HANDOVER.md` is the authoritative note for the immediate next task.
- **Outstanding tasks:** refine third-person chase-camera behaviour; verify manually and with QA; update `PROJECT_STATUS.md` and `DEVELOPMENT_PLAN.md`; optional `node tools/qa.js --capture` to refresh previews after camera changes; later supply verified contact details, backend enquiry service, physical-device/VR checks and final deployment documentation.
- **Key implementation decisions:** keep the existing `#camera-rig` as the shared foot position; keep indexed world boxes instead of rendered-mesh raycasts; keep third person as default; keep proximity-aware interactions; keep all asset generation reproducible via `tools/build-models.js`, `tools/build-guest.py` and `tools/generate-textures.py`.
