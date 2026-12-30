# Project Status - ALGORITHM OASIS RESORT

**Current build: 4.9.10** (30 December 2026). Verified locally at `http://localhost/Examination/` with XAMPP Apache and headless Chrome; the full `node tools/qa.js` suite passed (exit 0). The hosted copy is at **https://cb296.ceiscy.com/AFrameExams/**. Build 4.9.9 (111 files) previously passed the live smoke checks there: page load with no errors, 39 shader programs, tour audio running, both garden fountains active, bell welcome spoken without opening the panel, and the sound toggle muting and unmuting.

## Latest stage - Entrance approach, villa activities, tour sound, fountain shows and spoken welcome (28-30 December 2026, builds 4.9.4 - 4.9.10)

- **Entrance approach (4.9.10):** the walk now starts on the approach drive outside the resort gate at (0, 71.5), facing the gate (yaw 0, pitch 0.03), so the visitor walks in between the piers. `BOUNDS.maxZ` rose from 62.5 to 76; the approach asphalt now spans z 42-92; boundary trees with z >= 64 and |x| < 16 are skipped to keep the opening view clear. The gate piers (x ±5.3, z 64, 1.4 m square) and wing walls (|x| 6-58) gained walking colliders, leaving the 8 m road between the piers as the only opening (382 static colliders). The arrival button is now **Resort entrance** ("Returned to the resort entrance"), and the entry toast begins "Walk through the gate". At the start only the reception and restaurant interiors are drawn, as before.
- **QA for 4.9.10:** start-ground checks use `groundAt` (asphalt top 0.036 m); a new entrance check confirms the opening is clear, the piers and walls are solid and walking forward passes the gate. The palm-fade, chase-camera arc and marker-picking checks run from the former plaza point (-5, 51.5), because markers are selectable within 24 m. Full suite passed: 18 links, 65 models, 382 colliders, 22 files at v=4.9.10, 39 programs, 15 point lights.

- **Villa interiors and guest activities (4.9.6):** both villa interiors were completed and a guest activity system added. Guests can sit, lie, recline and use furniture across the resort; at the pool they can swim, soak in the spa and take a towel; in the fitness and wellness centre they can run on treadmills, ride spin bikes, use the bench press, lift dumbbells, stretch and take water; in the villas they can bathe, shower, wash, make tea and cook. Air conditioners switch on and off. The animated guest pose moves through approach, use and leave states, with matching sound cues.
- **Wardrobes, curtains, lamps, AC airflow and bench-press bar (4.9.7):** interactive wardrobes, curtains and lamps in the villas, visible airflow from the air conditioners, and a moving bench-press bar.
- **Tour sound and garden fountain shows (4.9.8):** `js/audio.js` adds a Web Audio engine (all sounds synthesised, no recordings) with positional beds for fountains, pool, spa, breeze, daytime birds, night crickets, air conditioners and rotors, plus cues for footsteps, doors, switches, water use, splashes, serve and bell. `js/fountains.js` turns both garden fountains into interactive multi-show water features (Garden flow, Dancing waters, Grand plume, Still water) with dynamic jet geometry, overflow sheets, ripple rings, and colour-changing lamps after dusk. A speaker button in the HUD and the **M** key mute the tour.
- **Spoken bell welcome and frame-time tuning (4.9.9):** the reception bell now rings, shows the toast "Welcome to Algorithm Oasis! How may we help?" and speaks it aloud with the Web Speech API; it no longer opens the reception information panel. Fountain geometry and audio updates were made cheaper (frame-time tuning); shader programs remain 39 and point lights remain 15.
- **Contact details:** the website contact section now shows fictional demo details for the resort (address, telephone, email, social links) instead of placeholders.
- **Verification:** full `node tools/qa.js` passed at v4.9.9 and again at v4.9.10 with desktop, tablet, touch, guided-tour, interaction, sound and fountain checks; the hosted copy passed the live smoke checks above.
- **Submission:** the project report, built on the UMaT template, is `documentation/Algorithm-Oasis-Project-Report.pdf` (32 pages, with the Word `.docx` source alongside); the VLE ZIP archive of `AFrameExams` is prepared separately.

## Earlier status history

### Stage 2B - Lagoon and Garden Villa private garden (28 December 2026, build 4.9.3)

- **QA fix:** the normal-motion slideshow check (`tools/qa.js:134`) reads the transition from `.slides .selected` instead of the first `.slides img`, which carries `transition: none` while it is the leaving slide. The expected `1.2s` is unchanged. Six repeated runs from all three starting slides passed; in two of them the first image was the leaving slide and reported `0s`.
- **Lagoon** (x 7.4–27.4, z −72.5 to −58.5): one smooth closed Catmull-Rom outline with two northern coves. The lawn slabs are not cut. A vertex-coloured bed sits at 0.045 m, darker towards the centre and sandy at the edge, and the water at 0.105 m. A bank ring rises to 0.12–0.19 m over the water's edge and slopes down through the lawn, so no edge shows. The water uses the pool's own `water` material object (one shared animated texture, no second `water-animation`), with UVs at the pool's 22 × 11 m density. Ten boulder groups of different weights, small stones between them and short open stretches of sandy bank make up the rim, which stays low on the villa side. Reeds grow through two rimless gaps (north and east), and three lily-pad clusters float on the water. Stones (112), reeds (48 tufts) and lily pads (38) are instanced and tinted per instance.
- **Arrival and boardwalk:** the villa path continues from (4.5, −55) at its own height and in the same paving, narrowing from 3.2 m to 2 m and curving north-east to the shore, with layered planting on both sides. A stone step (0.175 m) leads onto a 2 m gangway and a 7.3 × 5 m platform at 0.30 m with thin posts and two rope lines (0.36 and 0.73 m above the deck). Two loungers face north over open water either side of a small table. Four post lanterns use the existing `lantern` material. Clear widths around the platform furniture are at least 1.3 m.
- **Shore colliders:** 12 overlapping boxes, fitted offline to the outline. Every point of open water is within 0.32 m of a box (inside the 0.38 m guest radius), and no box reaches more than 0.48 m beyond the water's edge, into the stone rim. Walking at the lagoon from each side stops the guest 0.13–0.25 m outside the water. The platform rails close the deck over the water.
- **Private garden** (former Lagoon Villa plot): a 10.1 × 10.2 m paved terrace (top 0.06 m) with a raised plunge pool: 6 × 3 m of water at 0.40 m inside 0.4 m stone walls and a coping at 0.50 m, on a tiled floor, with lanterns on its corners. Two loungers face the pool under a parasol. Clear widths: 1.28 m from the coping to the loungers' feet, 1.31 m to the pergola deck, 1.36 m and 1.86 m to the terrace's west and east edges, and 1.35 m between each lounger and the parasol. A 6.5 × 4.2 m timber pergola deck (0.12 m) has four posts, beams, open rafters, a pendant lantern and a daybed. Eleven stepping stones run from the west end of the villa walk to the terrace's south-east corner between two low lanterns, well clear of the palm at (−38, −65.5). A 9.6 m, 1.45 m high slatted screen faces the walk, planted on both sides, with low layered planting along the east edge, the west hedge and the pergola. Both hedges and all three palms are unchanged. The pool is one collider matching its coping.
- **Furniture and batching:** new merged kits `lounger` (the proportions of `lounger.glb`) and `daybed` in `js/furniture.js`. The lagoon and garden share one zone, so all their furniture draws in one timber and one fabric mesh, and both water surfaces form one mesh. Everything else uses existing instanced batches. The garden parasol is the existing umbrella model. Shader programs remain 39, point lights 15. Static walking colliders: 314 → 348 (22 lagoon, 12 garden).
- **Text:** the villas commentary, summary, description and two highlights in `js/facilities.js` mention the lagoon deck and plunge pool. The website's villa cards in `index.html` are unchanged.

### Stage 2B verification

- Fixed-step walks: the full shoreline at 1.12 m from the water in both directions with a 1.2 m clearance probe; path → step → gangway → every platform corner → back; stepping stones → terrace → round the pool → pergola → back. No airborne frames, no clearance contacts. Walking at the lagoon from 4 sides and at the plunge pool from 4 sides and 3 diagonals: the guest is stopped at the rim each time; on the deck, the table, loungers and every rail hold.
- Drone, about 1.3 m above the water, pitched 27° down, crossing the lagoon (15 m) and the plunge pool (7 m) at 14:00 and 21:00: no collisions and no flicker in 52 frames. At 20 m the 24-bit depth step is about 0.25 mm, against 60 mm between bed and water and 300 mm between pool floor and water.
- New QA checks after the Lagoon Villa section: lagoon blocks walking from four sides (the guest must reach the rim, within 0.5 m of the water), open water is solid, the boardwalk is walkable to the platform table at 0.30 m with a rail holding the guest, and the plunge pool blocks walking from four sides.

### Stage 2B renderer measurements

Chrome / SwiftShader, single frames at 1440 × 855 (phone 390 × 844), identical poses, lenses, aspect ratios and clock times in both builds (46 matched pairs, plus 10 new garden and lounger views).

| View | Calls 4.9.2 → 4.9.3 | Triangles 4.9.2 → 4.9.3 | Limit |
| --- | ---: | ---: | ---: |
| Aerial day | 343 → 352 | 459,545 → 478,469 | 360 / 485,000 |
| Aerial night | 347 → 356 | 463,685 → 482,609 | 360 / 485,000 |
| Main villas, desktop third | 119 → 129 | 256,051 → 274,819 | 150 / 300,000 |
| Main villas, desktop first | 111 → 121 | 239,303 → 258,071 | 150 / 300,000 |
| Main villas, phone third | 101 → 111 | 249,143 → 267,911 | 150 / 300,000 |
| Main villas, phone first | 90 → 100 | 232,217 → 250,985 | 150 / 300,000 |

**Views above 5%:** 38 of the 46 matched views rose by more than 5% in calls or triangles; the aerial views, both low drone views, reception and dining stayed within 5%. Every view adds 5–14 calls and 12,900–22,600 triangles, wherever it is. Instrumenting the dining, fitness, pool, reception and conference views showed why: (1) the new lagoon and garden meshes lie inside those frusta, behind buildings, and are drawn because the renderer culls by frustum only; (2) the stones and both merged furniture meshes cast sun shadows, and the sun's shadow pass covers the whole site; (3) an instanced batch reports the triangles of all its instances whenever any one is visible, so new instances in the existing box and planting batches count in nearly every view. The views at or around the gardens rise the most (platform +29% calls, the lagoon approach and boardwalk +18–19%, balcony +13%). The aerial views stay within 3% of calls and 4.1% of triangles. Shader programs stay at 39 in all 56 captures.

- **QA result:** `node tools/qa.js` passed at `http://localhost/Examination/`, including the new lagoon, boardwalk and plunge-pool checks. An earlier run stopped at the new platform-rail check: 1.5 s of third-person walking did not reach the rail. The new walks now run for 3 s and must also reach the edge. No existing assertion or timing changed. `node --check` passed for every edited script. `--capture` was not run, so the website preview images are unchanged.

## Stage 2A — Lagoon Villa relocation (28 December 2026, build 4.9.2)

- **Building:** Lagoon Villa moved 43.5 m east from (−46.5, −66) to (−3, −66). Its X coordinates now follow `lx`, including the front mullions, stairwell, slab splits, furniture, lights and collision geometry. The roof fascia spans x −10.565 to 4.565. Two recessed stone plinths support the planters outside the deck, and a recessed base closes the gap under the deck. These three boxes use existing instanced stone. The Garden Villa and its entrance remain in place.
- **Approach:** the 3.2 m crosswalk at z −55 now spans x −36.5 to 4.5, connected to the original path at x −17.4. The Lagoon entrance spur is 2.8 m wide. The two low lanterns moved to (−5.05, −53.2) and (−9.5, −53.2); street lamps and their glow pools moved to (−0.6, −52.45) and (−11.95, −57.2). The four- and two-plant borders are west of the entrance at (−7, −52.6) and (−10.65, −57.6).
- **Arrivals:** the shared sign, posts and information board are at x −12.8, with the marker at (−12.8, 4.15, −56.9). The landscape view at (−16.3, −39.8) shows both façades. Portrait screens use (−16.75, −37.2) facing Lagoon Villa. The two “Explore in 3D” destinations are (−29.5, −55.2) and (−3, −54.2); the guided tour visits the shared view at stop five. The preview preset and marker test use the landscape view. `--capture` was not run; website preview images still show the previous layout.
- **Old plot:** the audit rectangle x −54.1…−38.9, z −73.1…−57.4 contains field, lawn, portions of the three retained palms at (−54.8, −73.2), (−38, −65.5) and (−38, −74), and three base fronds by the western palm. Both privacy hedges and the three trunk colliders remain outside the rectangle. No other site geometry, walking colliders, doors, indexed bounds, floors, lights or light pools intersect it. Four fixed-step walks crossed the plot in opposite directions along both axes at y = 0.
- **Stage 2B reserve:** one existing boundary tree at x ≈ 19.568 had a 4.7 m crown reaching z ≈ −73.59. Its centre moved from z ≈ −78.29 to −80. The rendered crown and drone bounds now clear x 5…30, z −75…−56. This area remains lawn. No lagoon or new garden was built.
- **Movement and geometry:** compared generated transforms with 4.9.1, including 118 furniture parts, 58 hidden index boxes (four roof bands), 49 walking colliders and 21 explicit walking surfaces. The door opened to −100° and closed with collision restored. The 1.2 m route passes between the kitchen stools and stair rail at z −68.12. The guest climbed to 3.89 m, crossed to the 3.88 m balcony and returned downstairs to 0.31 m without losing floor contact. At 2 m altitude the drone stopped at z −59.36 in front of the closed villa and crossed the old site to z −74.11 without a hit. A vertical descent stopped above the new roof at y 8.12 m and passed below the old roof height on the vacated site.
- **QA scope:** all 17 changes in `tools/qa.js` are numeric coordinates. The preview and marker rows match the desktop preset; every other changed value is the original X plus 43.5 m. The 19 local scripts and styles load at `v=4.9.2`. The two browser capture sizes refer to the 3D canvas, with the HUD excluded.
- **QA result:** `node tools/qa.js` passed on run 3 at `http://localhost/Examination/`, including both villa links, stairs, balcony, guided stops, drone, mobile controls and 24 street lamps with 24 glow pools. Runs 1 and 2 stopped before scene load at the existing slideshow crossfade check (`tools/qa.js:134`, `0s` instead of `1.2s`). No timings or assertions were changed. `node --check` passed for all three edited scripts.

### Stage 2A renderer measurements

Reviewed 43 matched pairs at 14:00 or 21:00, with identical lens matrices, fields of view, viewport sizes and clock times. Chrome / SwiftShader, single frames at 1440 × 855 or 390 × 844. The table compares **the same camera positions** in both builds; the main view uses its new position in both. The original 4.9.1 desktop arrival measured 107 / 237,559 (third person) and 106 / 232,119 (first person). All four new main views meet the 150-call / 300,000-triangle caps. Aerial rendering adds only the 36 triangles of the three supports. The renderer still uses 39 programs. Point lights remain at 15 and static walking colliders at 314.

| View | Draw calls 4.9.1 → 4.9.2 | Triangles 4.9.1 → 4.9.2 |
| --- | ---: | ---: |
| Aerial day | 343 → 343 | 459,509 → 459,545 |
| Aerial night | 347 → 347 | 463,649 → 463,685 |
| Main villas, desktop third | 111 → 119 | 254,493 → 256,051 |
| Main villas, desktop first | 102 → 111 | 237,737 → 239,303 |
| Main villas, phone third | 72 → 101 | 204,383 → 249,143 |
| Main villas, phone first | 61 → 90 | 187,457 → 232,217 |
| Old plot | 98 → 75 | 229,433 → 216,905 |
| Pool, third | 168 → 187 | 315,873 → 324,061 |
| Conference, third | 94 → 113 | 242,185 → 267,963 |
| Conference, first | 100 → 116 | 260,165 → 262,561 |

**Visibility exceptions to 5%:** Lagoon Villa now appears behind the left-hand pool palms and to the left of the conference hall. Pool third-person calls rose 11.31%. Conference calls rose 20.21% in third person and 16% in first person; third-person triangles rose 10.64%. Eight fixed cameras now look at or into the building where they previously saw lawn: the new plot, both Lagoon entrance perspectives, villa walk, night approach, deck, east planter and stairs. These also exceeded 5% in at least one metric. Comparing the Lagoon entrance in each building location, calls and triangles both fell (93 / 232,265 → 85 / 226,911 third; 85 / 224,039 → 82 / 221,457 first). All remaining comparisons stayed within 5%.

## Stage 1 — Visible fixes (28 December 2026, build 4.9.1)

- **Conference hall:** the new 1200 × 500 presentation has a centred rising sun and no rules behind the lettering. The 6.96 × 2.90 m screen and 7.10 × 3.04 m backing share a centre at y = 2.5675 m. The backing clears the stage and beam by 0.1225 m each. Two 3 m wide vertical timber slat panels sit against the wall, clear of the lectern.
- **The Canopy:** the rear 2 cm of the sign is now slatted timber within the existing frame. The lamp moved to the west side of the paved forecourt (−33.55, 15.82). At 21:00 its pool of light falls on the paving; the grass at the arrival point is darker. The entrance, sign and marker are clear.
- **Other arrivals:** the villa lamp moved to (−43.55, −52.45), the conference lamp to (40.4, −14.3), and the low Lagoon Villa lantern to (−48.55, −53.2). No trunks needed moving. All 314 static walking colliders remain; only the three street lamp positions changed. Seven 1.2 m wide strips checked clear of static ground-floor colliders: restaurant approach and crossing, conference walk, villa arrival and crosswalk, and both villa approaches.
- **Reception:** three original 640 × 800 prints (palm leaves, a kente-inspired geometric design and ocean waves). The moon painting remains only in Garden Villa and the conference foyer. Regenerate the four changed PNGs with `python tools/generate-textures.py stage1`.
- **Review:** visually checked 28 before/after pairs with identical world camera matrices, fields of view and times, including both perspectives at all seven facilities and both villa entrances. The first restaurant lamp placement lined up with the marker when looking out; the final one clears it. Geometry uses the existing instancing and white instance colours. Shader precompilation is unchanged; 39 programs in every sampled view. No lights added.
- **QA:** `node --check` passed for both changed scripts. `node tools/qa.js` passed on run 5 (19 local scripts/styles at 4.9.1, 24 street lamps and 24 glow pools, seven facilities). Runs 1–2 timed out on a landing-page link (`qa.js:47`); runs 3–4 saw `0s` instead of `1.2s` on the slideshow crossfade (`qa.js:134`). All four stopped before the 3D tour loaded. No tests changed.

### Stage 1 renderer measurements

Chrome / SwiftShader, 1440 × 855, 14:00 unless marked 21:00. Single-frame counters, 4.9.0 → 4.9.1. Maximum increases: **1.322% calls** (reception gallery), **0.0151% triangles** (stage and lectern). All 28 comparisons stayed within 5% for each metric. Physical hardware and sustained frame rates were not measured.

| Arrival | Third-person calls | Third-person triangles | First-person calls | First-person triangles |
| --- | ---: | ---: | ---: | ---: |
| Reception | 306 → 309 | 439,439 → 439,475 | 298 → 301 | 427,019 → 427,055 |
| Pool | 168 → 168 | 315,843 → 315,873 | 185 → 185 | 318,535 → 318,565 |
| Garden | 191 → 191 | 328,677 → 328,707 | 191 → 191 | 323,233 → 323,263 |
| Restaurant | 220 → 220 | 384,473 → 384,503 | 218 → 218 | 377,903 → 377,933 |
| Villas | 107 → 107 | 237,529 → 237,559 | 106 → 106 | 232,089 → 232,119 |
| Garden Villa | 92 → 92 | 229,947 → 229,977 | 88 → 88 | 224,481 → 224,511 |
| Lagoon Villa | 94 → 93 | 232,247 → 232,265 | 85 → 85 | 224,009 → 224,039 |
| Conference | 94 → 94 | 242,155 → 242,185 | 100 → 100 | 260,135 → 260,165 |
| Fitness | 144 → 144 | 279,173 → 279,203 | 140 → 140 | 265,269 → 265,299 |

| Additional view | Draw calls | Triangles |
| --- | ---: | ---: |
| Restaurant arrival, third person, 21:00 | 224 → 224 | 388,613 → 388,643 |
| Conference back row | 64 → 64 | 198,975 → 199,005 |
| Stage | 63 → 63 | 198,575 → 198,605 |
| Lectern | 63 → 63 | 198,575 → 198,605 |
| Restaurant looking out | 118 → 117 | 265,353 → 265,379 |
| Reception gallery | 227 → 230 | 345,771 → 345,807 |
| Restaurant forecourt | 215 → 215 | 375,585 → 375,615 |
| Restaurant forecourt, 21:00 | 219 → 219 | 379,725 → 379,755 |
| Aerial | 340 → 343 | 459,473 → 459,509 |
| Aerial, 21:00 | 344 → 347 | 463,613 → 463,649 |

## Architectural redesign — Stage G0–G9 (27 December 2026, build 4.9.0, uncommitted)

Stage G redesigned the facility architecture and arrival infrastructure in `js/builders.js` and `js/materials.js`. The camera and drone controllers, movement speeds and website stayed unchanged. The redesigned structures changed where the guest, camera and drone encounter obstacles.

- **G0:** a shared geometry kit in `js/builders.js`.
- **G1–G7:** Garden Villa (G1), Lagoon Villa (G2), The Canopy Restaurant (G3), Conference & Events Centre (G4), Fitness & Wellness Centre (G5), Grand Reception & Entrance (G6), Swimming Pool & Relaxation Area (G7).
- **G8:** resort infrastructure and arrival: gate, lantern posts, bollards, sign frames, information boards, fingerposts and kerbs.
- **G9:** integration review; one fix (the Garden Villa veranda rafter tails now stop behind its name board).
- **Static walking colliders:** 307 → 314. The seven approved additions were four Garden Villa veranda post bases (G1), two Lagoon Villa stone wall blades (G2) and one wall covering The Canopy's closed kitchen wing (G3), equivalent to `block(-29, -6.475, 13.4, 5.05, 'wall')`. All 307 original colliders remain unchanged. G4–G9 added none. The camera and drone use a separate index that includes the new walls, verandas and roofs.
- **Scene counts:** 171 instanced meshes, 6,506 rendered instances and **590 entities**. Using the same counting method, G9 measured 583 entities before Stage G. All seven additional entities were `collider-box` elements.
- **Measured** (headless Chrome, SwiftShader, frozen clock, 214 views): at most 350 draw calls and 471,913 triangles (night aerial), 39 shader programs, 171 instanced meshes, no new textures, and the same 18 lights. Median cold load 9.74 s, against 10.38 s for build 4.9.0 before Stage G.
- **QA:** full `node tools/qa.js` PASS; G9 regression check 14/14 (colliders, walk grid, floors, camera and drone index, signs, markers and lights identical to G8).
- **Limitations:** the pergola's top rafters pass through the top of "THE PERGOLA" board (pre-existing; a fix would change the camera index, so it is deferred). No physical-device, real-GPU or second-browser testing has been done.

## Visual polish (26 December 2026, build 4.9.0)

A visual-quality pass in five stages: B materials, C furniture and interiors, D landscaping and lighting, E integration and performance, and F final verification. It does not change the layout, facilities, doors, stairs, balcony, routes, cameras, the drone, movement speeds (walk 1.9 m/s, run 4.3 m/s) or the website. The v4.8.0 tree is kept as a local backup.

### Changes
- **Materials (`js/materials.js`, `tools/generate-textures.py`):**
  - 25 new procedural texture files in `assets/textures/`, including their normal maps (boards, slats, stone, marble, timber, roof tiles and seams, thatch straw, fabric, rattan, foliage, bark, mulch and fine grass);
  - material families with a large-scale `macro` variation layer;
  - world-space UVs on instanced paving and walls (an `aoWorld` uniform);
  - an analytic sky sheen on glass and water (pool sheen 0.14).
- **Furniture (`js/furniture.js`):** a library of merged furniture pieces fits out the Garden and Lagoon villas, the restaurant and bar, reception, the conference foyer and hall, the pool bar and the fitness and wellness centre. The larger pieces have colliders.
- **Architecture and lighting (`js/builders.js`):**
  - refined roofs and eaves;
  - recessed canopy downlights at the entrances, plus warm window glow at night;
  - the conference light well;
  - the fitness night light centred in the hall.
- **Landscaping:**
  - planting beds with mulch borders;
  - instanced, tinted shrubs and blossoms;
  - textured boundary trees and hedges;
  - solid planters and pots;
  - night planting stays subdued, with no garden uplights.
- **Integration fixes:** coplanar faces in the fitness ceiling lights, Lagoon balcony deck, light well, conference path, lantern glass, doorway jambs and Lagoon upstairs glass were each separated by a few millimetres. Colliders were not changed.
- **Performance (`js/scene.js`, `js/materials.js`, `js/builders.js`, `js/player.js`):**
  - on `renderstart` the render loop pauses while `renderer.compileAsync` compiles every program, after the two sky images have loaded;
  - transparent double-sided materials and faded palms use `forceSinglePass`;
  - every instanced batch carries a white `instanceColor`, so tinted batches share programs;
  - world mapping is a uniform rather than a shader variant;
  - shrub faces that are buried or hidden inside a neighbouring dome are removed after normals are computed.

### Verification and performance
These figures come from headless Chrome with software WebGL (SwiftShader) on the development machine. They are not physical-device results; frame rates were not measured.

| Aerial view (0, 62, 78) | Stage C | Stage D | Final 4.9.0 |
| --- | --- | --- | --- |
| Draw calls | 357 | 366 | 334 |
| Triangles | 437,382 | 480,342 | 448,456 |
| Shader programs | not recorded | 50 | 39 |
| Cold load (enter tour → HUD) | 13.5–19.1 s | 20.9–22.6 s | 11.4–12.1 s |

- **Historical visual-polish measurement (Stages D–F):** 163 instanced meshes, 3,495 instances and 581 entities. See “Architectural redesign” above for the G9 comparison using a consistent counting method.
- **What fixed the load time:** most of the Stage D load was the first frame compiling programs one at a time.
  - In the final session, loads with precompilation on took 11.4–12.1 s; switched off, they took 30.0–33.6 s.
  - Load times vary between sessions on the same machine. The earlier Stage E session measured 8.5–10.9 s.
- **No new shaders while exploring:** after load, every capture viewpoint at 14:00, 18:00, 21:00 and 06:00, a palm fade, both villa doors, first and third person and all seven facility panels compiled no new programs (39 before and after).
- **Tests:**
  - `node tools/qa.js` passed;
  - the furniture collision and reachability probe passed;
  - the planter walk-into checks all stop the guest at 0.78 m.
- **Visual review:** the standard, night, evening, detail and interior close-up captures were checked against the previous stage.

### Limitations
- **Night lamps:** the 15 night point lights make every lit shader large. They are pre-existing and unchanged.
- **Shadow pass:** facility views draw 5–19% more triangles than Stage C, because the ±68 m sun shadow pass includes the shrubs.
- **Reflections and signs:** glass and water reflect an analytic sky, not the surrounding buildings, and signs do not glow.
- **Hidden overlaps:** a few coplanar faces remain hidden inside roofs, behind the light-well lining or against walls.
- **Carried over:**
  - restaurant table rows are 0.7 m apart;
  - the conference hall has no front aisle, and its stage cannot be walked on;
  - loungers, umbrellas and palms are the original GLB models.
- **Not measured:** physical-device performance, and manual checks on tablets and phones.

## Drone / aerial free camera (26 December 2026, build 4.8.0)

A third camera mode for viewing the resort from the air. It runs on its own rig, `#drone-rig > #drone-camera`, a sibling of the guest's `#camera-rig`. The guest's `resort-walk`, `GuestCamera` and `#camera` are not repurposed, and exactly one A-Frame camera is active at any time.

### Controls
| Action | Desktop | Touch |
| --- | --- | --- |
| Enter / exit | F, or the drone button beside the perspective switch. Esc also exits. | The drone button in the top bar, which reads **Exit drone** while flying |
| Fly | W / S forward and back, A / D strafe (arrow keys too). Travel is level: looking down never loses height. | Lower-left joystick |
| Climb / descend | Space / Ctrl. C also descends (see Limitations). | ▲ / ▼ rocker on the right (press and hold) |
| Faster | Hold Shift (×2.2) | Push the joystick to its edge |
| Speed level | `[` and `]`, or select the speed chip: Slow 3, Normal 6, Fast 10, Very fast 16 m/s. Each flight starts at Normal. | The speed chip |
| Look | Mouse look (click the scene) or drag. Pitch is limited to about +20° / −85°; the horizon never rolls. | Swipe the scene |
| Zoom | Mouse wheel (Ctrl+wheel too): 25–75° field of view in 5° steps | Not available (pinch zoom deferred) |

The heads-up display shows an "Aerial view" status pill (altitude and the speed chip), a key reminder on desktop and light viewfinder corners. It uses the existing forest, gold, ivory and teal palette. While flying, the guest-only controls (perspective switch, action button, reticle, hover tooltips) are hidden or disabled.

### Behaviour
- **Entering:** the drone starts exactly at the guest's current lens (position, heading, pitch and field of view), then rises 3 m over 1 s with an eased take-off. Vertical input or a ceiling ends the take-off early; it is skipped under reduced motion. The guest stops where it stands (its input and horizontal momentum are cleared; a hop in progress still lands) and stays visible. Its heading, perspective, zoom and look are not touched.
- **Exiting** (F, Esc, the button): a short fade, then the guest camera returns to exactly the previous first- or third-person view. Fog, the cursor raycaster and the HUD are restored.
- **Facility buttons, the arrival button, markers and the guided tour** use the existing navigation. While flying, the teleport hands the view back to the guest inside the existing teleport fade, then arrives normally; there is no separate drone teleport. Starting the drone ends a guided tour; leaving the tour while flying lands first.
- **Flight:** fixed 1/120 s steps (frame time capped at 80 ms) with eased acceleration (about 0.9 s to 90%) and firmer braking (about 1.3 s to rest), so direction changes stay smooth.
- **Limits:** at least 1.2 m above the floor below, a 90 m ceiling, and a boundary 20 m beyond the landscaped grounds (x −105…115, z −122…102). Soft cushions slow the drone before each limit.
- **Obstacles:** a 0.45 m collision sphere against the same indexed world boxes the guest uses: walls, roofs, columns, palm trunks, lamp posts and door leaves. Boundary-tree canopies and a small core in each palm crown are solid too. The drone looks ahead and brakes before structures, slides along surfaces, never moves deeper into one, and can always back out if it starts touching one. Palm fronds around the lens fade instead of blocking. Above 13 m nothing can be hit, so no collision queries run.
- **Fog** opens up with altitude (at 90 m: near about 141 m, far about 313 m, versus 76 / 235 m on the ground) so the whole resort reads from above. The edge of the 700 m ground plane always stays in full fog. The original fog values return on exit. Lighting, shadows and scenery are unchanged.
- **Comfort:** look smoothing follows the existing comfort setting (Off is direct) and look sensitivity applies. The five comfort settings and their storage keys are unchanged, and first- and third-person comfort behaviour is unchanged.
- **Keyboard isolation:** while flying, guest keys (Space jump, E, V) do nothing, and Ctrl+A / S / D / C / Space / arrows are held back from the browser. Ctrl+W cannot be intercepted in Chrome, so closing the tab while flying asks for confirmation (`beforeunload`).

### Changes
| File | Change |
| --- | --- |
| `js/drone.js` (new) | `drone-flight` component and the `Resort.drone` API (`active`, `enter`, `exit`, `toggle`, `setInput`, `setLift`, `setLevel`, `step`, `state`, `limits`). Flight model, limits, collision, fog, HUD, the `resort-drone` event and the tab-close guard. |
| `js/player.js` | `solidDepth()` (sphere overlap with indexed boxes, door leaves, canopies and palm-crown cores), `fadePalms()` and a canopy index built in `indexWorld`. `approach()` was factored out of `fadeOccluders` with the same behaviour. `GuestCamera` forwards look and wheel input to the drone while it flies, makes no picks and does not move its lens. |
| `js/navigation.js` | `resort-walk` ignores keys while the drone flies. |
| `js/scene.js` | Adds `#drone-rig` / `#drone-camera` (`active: false`, `far: 900`). Disables A-Frame's F-to-enter-VR keyboard shortcut (VR is not offered); it pinned the canvas over the HUD after F. |
| `js/ui.js` | The joystick steers the drone while flying; the Esc chain exits the drone; leaving the tour resets the drone. |
| `js/main.js` | Loads `js/drone.js` after `js/player.js` (18 local files). |
| `index.html`, `css/resort.css`, `css/responsive.css` | Drone button, HUD, viewfinder, touch altitude rocker, "F · Drone" in the control hint, a Tour guide entry and responsive rules. |
| `tools/qa.js` | Desktop and mobile drone checks (see Verification). |
| Cache-busting | Build `?v=4.8.0`. |

### Limitations
- Ctrl+W (descend while flying forward) closes the tab in Chrome and cannot be blocked; the page asks for confirmation, and C is offered as an alternative descend key.
- During mouse look, the first Esc only releases the cursor (the existing pointer-lock guard), so a second Esc or F is needed to land.
- Ctrl+F still opens the browser's find bar, and Ctrl+C does not copy while flying, because C descends.
- Pinch zoom on touch screens is deferred; touch zoom is not available in drone view. Ctrl+wheel over the on-screen controls, rather than the scene, zooms the page.
- Collision is approximate (boxes and spheres from the shared index): small decorations and individual fronds are not solid, and sloped hip roofs collide as their bounding boxes.
- Pressing F within 180 ms of choosing a facility cancels that jump (the teleport and the landing share one fade timer); the drone still lands cleanly.
- Real pointer lock, physical touch devices and the operating-system reduced-motion setting were not tested manually; headless QA stubs pointer lock and emulates touch and the media preference.

### Verification
- `node --check` passed for `js/drone.js`, `js/player.js`, `js/navigation.js`, `js/ui.js`, `js/scene.js`, `js/main.js` and `tools/qa.js`.
- **New `tools/qa.js` checks, desktop** (after the 3D picking section). They run in real time unless marked otherwise:
  - F enters on the drone lens: camera handed over, HUD shown, cursor raycaster off, perspective switch disabled. The take-off starts at the guest lens and climbs exactly 3 m.
  - Space, E and V do nothing to the guest while flying. W and Space move only the drone, and the guest stays exactly in place, grounded and visible.
  - Mouse drag and the wheel change only the drone's yaw and zoom; the guest's yaw and zoom are unchanged.
  - The `[` / `]` keys and the speed chip change the level. Ctrl shortcuts are prevented, and the tab-close guard is active while flying and removed after landing.
  - F returns to third person with an identical pose (position, yaw, pitch, zoom, body heading and lens) and restores the fog and cursor exactly. Esc returns to the same first-person eye (within 1e-6 m, bob off), and V still switches afterwards.
  - Entering while walking stops the guest at once, holds it there and leaves it at rest after landing.
  - Deterministic fixed steps on a paused scene: level speeds 3 / 6 / 10 / 16 m/s, Shift 13.2 m/s, 0.88 s to 90% and 1.28 s to rest, and level flight while looking down. Space climbs and Ctrl and C descend equally (±6.81 m in 2 s). The ceiling holds at 90 m, the floor at 1.2 m above the ground (1.29 m over the plaza) and the boundary at x = 115. Pitch is limited to +0.35 / −1.48 rad, zoom to 25–75°, and roll stays 0.
  - Obstacles: the drone stops in front of the reception colonnade (z 22.28), on the roof (7.84 m), at a palm trunk (0.77 m gap) and at a boundary-tree canopy, with zero penetration throughout. Starting 0.43 m into a structure, it backs out.
  - Fog at 90 m is 141 / 313 m, restored to 76 / 235 m exactly. The take-off is at 1.5 m after 0.5 s and 3 m at 1 s.
  - The Pool button while flying lands the guest at the pool view with the guest camera, cursor and fog restored. The Arrival button also returns to the guest. Starting the drone ends a guided tour.
  - Reduced motion: no take-off climb, and smoothing Off makes look direct.
- **New checks, mobile** (390×844 touch): the button reads "Exit drone" and shows its label. The rocker is shown; the action button and key hint are hidden. Nothing overflows and the controls don't overlap. The joystick flies forward, a swipe turns, the rocker climbs and descends and releases to zero, and the guest stays put. "Exit drone" returns to the same first-person view.
- **Full `node tools/qa.js` runs on the final code (build 4.8.0), in order:**

  | Run | Result | Cause |
  | --- | --- | --- |
  | 1 | Fail | New take-off check sampled the start height one frame late. Test fixed; the check is now stricter (exact 3 m from the recorded start). |
  | 2 | Fail | Existing check `qa.js:280` (guest stops after releasing W) timed out with the CPU at about 96% from other desktop applications. |
  | 3 | Fail | Existing fade check `qa.js:1281`: only 12 frames in 700 ms, so no frame landed inside the 180 ms fade. In isolation the same measurement passed 22 / 22 (normal, reduced motion and after a flight). |
  | **4** | **PASS** | Exit 0, 217 s |
  | 5, 6 | Fail | Existing landing-page link check `qa.js:47` (3 s hash wait), a known load-sensitive check that runs before the tour and the drone script load. An isolated replay passed 18 / 18 links twice. |
  | **7** | **PASS** | Exit 0, 229 s |
  | 8 | Fail | After the release-review edits (the HUD hint now lists C; documentation). Same landing-page link check `qa.js:47`, after 9 s. A diagnostic copy of the suite, logging each link, then passed that loop 3 / 3; this check also failed intermittently on 24 Dec 2026, before the drone work (see `HANDOVER.md`). |
  | **9** | **PASS** | Exit 0, 286 s, on the final files after the release-review edits |

  Three of the nine runs passed; the suite did not pass every run. All existing first- and third-person, chase-camera, comfort, guided-tour, website and mobile checks passed in runs 4, 7 and 9. The HUD hint change was also checked on its own: the text includes "Ctrl / C · Down", it fits without overlap at 1280, 1024, 900, 820 and 700 px wide, it stays hidden on touch screens, and there were no console errors. The drone work changed no existing assertion: compared with the snapshot taken before it, `tools/qa.js` has 233 added lines and none removed. Earlier adjustments, made before the drone work, are listed under "Earlier QA adjustments" below.
- All three passing runs report "Cache-busting: 18 local files at v=4.8.0".
- **Separate browser probes**, also re-run on the final code (no errors):
  - the three-mode cycle F / V / Esc;
  - stubbed pointer-lock look with no picking;
  - the help dialog pausing flight;
  - leaving the tour while flying, then re-entering;
  - resizing while flying (correct guest aspect afterwards);
  - desktop and mobile screenshots of the HUD, low and at the 85 m overview.
- **Not yet verified:**
  - manual flight feel in a real browser;
  - real pointer lock;
  - physical touch devices;
  - the real `beforeunload` prompt on Ctrl+W.

### Earlier QA adjustments (made before the drone work; approved 26 December 2026)
These `tools/qa.js` changes relative to commit `323f557` were already in the working tree before the drone work began. Commit `323f557` already contains the first-person movement code (`FIRST = {walk: 1.9, run: 4.3, side: 0.85, back: 0.70, accel: 16, …}` in `js/navigation.js`; the commit before it had 1.6 / 4.0 m/s, side 0.9, back 0.72, accel 10). However, its `tools/qa.js` still expected the old values, and the working-tree changes bring the tests back in line with the committed behaviour. Each change follows a documented first-person behaviour (refinement 4: view-relative speeds, idle breathing, eased look and an always-visible reticle). The table lists them with their rationale, checked against the current constants.

| Check | Before → now | Rationale |
| --- | --- | --- |
| First-person eye height, stationary (`qa.js` ~318, ~745, ~1308) | ±1 mm → ±6 mm | Idle breathing moves the eye by up to ±4 mm vertically (`IDLE.rise = 0.004` in `js/player.js`), so a 1 mm tolerance fails at random phases. 6 mm covers the sway with margin. The sway itself is bounded separately by the deterministic "Subtle idle sway" check (0.002–0.013 m). |
| First-person speeds (`qa.js` ~752) | W 1.6, S 1.152, A/D 1.44, Shift+W 4.0 → W 1.9, S 1.33, A/D 1.615, Shift+W 4.3 m/s | Expected values updated to the new speeds: walking 1.9, running 4.3, strafing 85% and backpedalling 70% of walking. Not a tolerance change. |
| First-person speed tolerance (`qa.js` ~761) | ±0.010 → ±0.015 m/s | The end speed is read in real time after 1.3 s, under frame-capped physics with the corner assist active. At the higher 4.3 m/s target, 0.015 is 0.35% of the speed, proportionally about the same margin the old 0.010 gave at 4.0 m/s (0.25%) plus allowance for frame quantisation. This rationale is reconstructed from the code; the original session left no note. |
| Acceleration ramp floor (`qa.js` ~762) | > 60 ms → > 55 ms | First-person acceleration is 16 m/s² (10 before commit `323f557`). Backpedalling reaches 90% of 1.33 m/s after about 75 ms in simulation, and real-time frame sampling can read it about 15 ms early, so 60 ms risked false failures. 55 ms still rejects an instant (unsmoothed) start; the 700 ms ceiling is unchanged. Rationale reconstructed from the code. |
| Camera bob (`qa.js` ~766) | walk < 0.035 → < 0.040 m; run < 0.06 → < 0.07 m; run > walk → run > 1.5 × walk | Distance-driven bob (`BOB.walk = 0.016`, `BOB.run = 0.030` amplitude) measures about 0.032 / 0.059 m peak-to-peak (deterministic results), which left only 3 mm / 1 mm under the old caps. The caps rose by 5 / 10 mm. The walk/run relation became stricter (at least 1.5×). |
| Villa doorway turn (`qa.js` ~822–826) | heading read immediately → heading read after the look filter settles | Light look smoothing trails a moving turn by a few frames, so the instantaneous yaw was not yet the target. The check now waits until `yaw` is within 0.01 rad of `yawTarget`; the 0.02 rad heading tolerance is unchanged. |
| Switching while moving (`qa.js` ~830–865) | keys pressed from Node → held and dispatched inside the page | Round-trip latency let the guest brake between samples. The rewrite is stricter: it adds checks that the V switch eases (at least 2 blend frames each way), never travels backwards and covers more than 2.2 m. |
| Reticle in first person (`qa.js` ~1107) | "shown only during mouse look" → "visible in first person" | Design change (README): a faint reticle is always shown in first person. The faint, bright and gold states are still checked separately ("Reticle states"). |

### Retained earlier fixes (approved 26 December 2026)
Both predate the drone work and are kept as they are:
- `js/components.js` (`door-interaction`): the quick bounds test before the precise door-leaf contact test now uses the same 5.5 cm contact margin (`radius + 0.055`) as the contact test itself. Previously a body inside that 5.5 cm band could be rejected by the quick test and slip into the leaf edge. The villa door QA (walking through the Garden Villa doorway, sliding along the open leaf) passes.
- `js/interactions.js`: the gold "selectable" reticle state (`aim-hover`) is applied only during first-person mouse look, where the centre ray is what selects. An unlocked mouse hovering the scene no longer marks the centre reticle.

### Deferred decisions (recorded 26 December 2026, not implemented)
- Third-person mode is kept.
- First-person mode will later return to conventional A-Frame navigation.
- Walking and running speeds will later be increased.

Each needs its own task and QA review. Build 4.8.0 does not change first-person behaviour, speeds or the third-person design.

## Reduced-motion accessibility (26 December 2026, build 4.7.0)

A read-only audit measured every camera, interface and scene animation with `prefers-reduced-motion` set to `reduce` and to `no-preference`. Bob, look smoothing, the perspective switch, slideshow autoplay and CSS transitions already responded to the preference. Sprint field-of-view widening, the third-person sprint pull-back and the landing dip did not, and the global reduced-motion CSS rule turned the teleport fade into a hard black cut. This build fixes those; the other findings are listed under "Not changed".

### Comfort settings (Tour guide → Comfort)
Five settings, each saved under its own `ah-camera-*` key in `localStorage`. A setting with no saved value follows the operating-system preference, including live changes; an explicit choice is kept when the preference changes. **Reset comfort settings** clears all five keys and applies the defaults for the current preference.

| Setting | Storage key | Default | Default with reduced motion |
| --- | --- | --- | --- |
| Gentle walking bob | `ah-camera-bob` | On | Off |
| Look sensitivity | `ah-camera-sensitivity` | 1.0× | 1.0× |
| Look smoothing | `ah-camera-smoothing` | Light | Off |
| Instant perspective switch | `ah-camera-instant` | Off | On |
| **Sprint view widening and landing dip** (new) | `ah-camera-effects` | On | Off |

### Changes
| Area | Change |
| --- | --- |
| Sprint view widening and landing dip (`js/player.js`, `index.html`) | New fifth comfort setting, implemented like the other four (`setEffects()`, `comfortDefaults()`, `loadComfort()`, `syncComfortUI()`, `applyReducedMotion()`; checkbox `#camera-effects`). When off: the first-person sprint FOV stays at 70° (otherwise up to 73.4°), the third-person sprint FOV stays at 62° (otherwise 66.0°), the third-person camera stays at 4.0 m (otherwise 4.3 m), and landing has no dip (otherwise about 5-8 cm). When on, behaviour is identical to build 4.6.0. Walking and running speeds, jump physics and arc, collisions, the stair eye spring, third-person auto-follow, boom and obstruction handling and the perspective switch are unchanged in both states. |
| Teleport fade (`css/responsive.css`) | The reduced-motion rule `*{transition:none!important}` removed the veil's 0.17 s fade, so facility jumps and guided-tour stops cut to full black for about 180 ms. `#fade-veil{transition:opacity .17s!important}` exempts the veil, so it fades gently under reduced motion too. All other transitions, including the 1.2 s slideshow crossfade, stay disabled. |
| Landing slideshow (`js/ui.js`, unchanged) | Autoplay (every 3 s) stops under reduced motion and resumes when the preference is turned off, live; the crossfade is disabled under reduced motion. This behaviour already existed and is now covered by QA. |
| Cache-busting (`index.html`) | Build `?v=4.7.0`. All 17 local stylesheets and scripts (8 in `index.html`, 9 engine scripts through `js/main.js`) load at the new version. |

### Not changed (audit findings kept by design or deferred)
- Kept: the stair eye-height easing (it prevents a 0.2 m jolt per tread), the third-person guest lean in turns (it rolls the character, not the camera), ambient scenery motion (palm sway, clouds, fountains, water, fans, day-night cycle) and functional feedback (door swing, service bell, guest animation).
- Deferred: holding the navigation markers still under reduced motion (optional), and an opt-out for third-person automatic camera follow, which needs a design decision because it changes verified chase-camera behaviour.

### Verification
- `node --check` passed for `js/player.js`, `js/ui.js` and `tools/qa.js`.
- New `tools/qa.js` checks:
  - all five comfort defaults in both modes, toggle and save, explicit choices kept across preference changes, untouched settings following them, and reset in both modes;
  - with camera effects off: sprint FOV 70° (first person) and 62° (third person), 4.0 m camera distance, no landing dip, and unchanged run speed, jump arc and 1.64 m landing eye height;
  - the teleport fade runs a 170 ms opacity transition under both preferences;
  - slideshow autoplay stops and restarts with live preference changes.
- **Latest full `node tools/qa.js` run at build 4.7.0: PASS** (236 s, exit 0), including the check that all 17 local files load at `v=4.7.0`. A separate browser check confirmed all 17 requests returned HTTP 200 at the new version with no console errors, and that the served code contains the new setting and the fade exemption.
- Before the version bump, five full runs were made: two passed. The first failure was the new fade check, which sampled opacity once per frame and missed the peak at about 23 fps; it now reads the CSS transition directly. The other two failures were existing real-time tests ("Switching while moving keeps travelling forward" and "First-person stair climb is smooth") while the machine was under load: physics caps each frame at 80 ms, so slow frames shorten travel and enlarge per-frame eye steps. Neither test touches the changed code path, and both assertions were left unchanged.
- **Not yet verified:** a manual check with the operating-system reduced-motion setting in a real browser.

## Rebrand - ALGORITHM OASIS RESORT (26 December 2026, build 4.6.0)

The project was renamed from ALGORITHM HAVEN RESORT to **ALGORITHM OASIS RESORT** (short name ALGORITHM OASIS, tagline "Where Luxury Meets Tranquility."). Branding only: page title, description metadata, header, hero, footer, loading screen, completion message, reception greeting, facility text, enquiry subject, documentation, and eleven regenerated sign textures (entrance logo and gate, pool and villas signs, resort directory, conference screen and five information boards). Layouts, colours, models, camera, movement, collision and interaction logic are unchanged. Technical identifiers such as `haven.svg`, `art-haven.png`, the `artHaven` material and the `ah-camera-*` storage keys keep their names.

## Milestone 4 refinement 4 — first-person polish (25 December 2026, build 4.4.0)

### Review findings (first person before this pass)
1. **Steps popped the view.** The eye was rigidly 1.64 m above the feet, so every 0.2 m stair tread and step-down jerked the camera.
2. **The V switch cut.** It cut instantly from a 4 m boom to the eye. The view direction also jumped about 11°, because the chase lens looks 0.2 rad (`TILT`) below its orbit pitch and first person ignored that offset. The body also snapped to the view heading while it was still on screen.
3. **Locomotion was not first-person specific.** Backpedalling and strafing ran at full forward speed, including sprinting backwards at 4 m/s. Acceleration and braking were shared with third person, with no firmer braking on a reversal.
4. **No camera bob,** and no comfort option for one.
5. **Selection with mouse look on.** The 3D cursor ray was parked, so the only way to interact was E.
6. **Corners stopped the guest dead (both views).** The body is an expanded square, so grazing the edge of a post, pillar or door frame by a few centimetres halted movement.

### Changes (same `GuestCamera` and `resort-walk`; no new controller or camera)
| Area | Change |
| --- | --- |
| Eye | 1.64 m above smoothed feet. Treads and step-downs ease in at 14/s with the lag capped at 0.3 m; jumps follow at 40/s. Yaw and pitch only, never roll (level horizon). Pitch range ±1.35 rad. |
| Camera bob (optional) | Driven by distance travelled, so it never runs while pushing against a wall. Vertical bob is ±1.1 cm walking and ±2 cm running, once per step; sideways sway is 60% of that, once per stride. No roll or pitch bob. Fades in and out with speed. Toggle: **Tour guide → Comfort**, saved in `localStorage` (`ah-camera-bob`); defaults off when the OS asks for reduced motion. |
| Movement | View-relative WASD. Forward walk 1.6 m/s, strafe 90% (1.44), backpedal 72% (1.15). Running (4 m/s) is forward or forward-diagonal only. Acceleration 10 m/s², braking and reversing 14 m/s². Third person keeps its own rates (13/22) and turning model. |
| Perspective switch | Position and heading unchanged. The view direction is preserved by converting pitch across `TILT`. The camera, pitch and FOV ease over 0.3 s (smoothstep) between the chase lens and the eye. The body hides when the camera is within 0.9 m of the head, and reappears once it is clear. While visible it turns at the normal rate instead of snapping. Teleports still cut. The chase focus restarts at the guest when returning to third person. |
| Selection | With mouse look in first person, a centre reticle appears. The 3D cursor ray follows it, and the hovered label shows under it. A left click selects the target through the normal `interactive-object` path, so range, line-of-sight and facing rules are unchanged. E, the action button and normal (unlocked) clicks are unchanged. |
| Corner assist (both views) | When travel is mostly along a blocked axis and a sideways offset of 6–18 cm clears the obstacle, the guest eases around the edge at up to 80% of travel speed and keeps moving. Head-on walls, closed doors and gaps narrower than the body still stop the guest. |
| QA fix | The mobile "touch walking, orbit and release" check asserted zero speed two frames after release, but braking takes ~0.07 s. It now waits for the halt. This was the intermittent failure seen in refinement 3. |

## Milestone 4 refinement 3 — staircase, gym contrast and street lighting (25 December 2026, build 4.3.0)

| Area | Change |
| --- | --- |
| Lagoon Villa stairs | The only two-storey building now has 17 interior treads (0.2 m rise, 0.3 m run, 1.8 m wide) on the east wall. They rise south from z −67.5 to a landing at 3.89 m. The slab and ceiling are split around the stairwell. A sloped handrail, balusters, an upstairs glass balustrade and a closed wall under the landing finish it. The ground-floor dining set moved 1.8 m west to clear the stairs. |
| Upper floor | Walkable wood floor (top 3.89 m) covering the bedroom and landing. The upstairs glass front has a doorway onto the balcony (deck top 3.88 m), which keeps its glass rail. An upstairs light was added. |
| Levels | `collider-box` has a vertical extent (`y0`, default −1; `y1`, default 3.4), so existing colliders are unchanged. Upstairs colliders use 3–9 m. `collides(x,z,r,y)`, `groundAt(x,z,y)` and `headroom(x,z,y)` evaluate at the guest's height. Floors are reachable only within one 0.45 m step. Walking down holds the guest on each tread instead of hopping. `buildWorld` returns the explicit `walkable` floors and lamp `poles`. |
| Fitness centre | New presets: mid-grey `gymFloor`, teal `gymLane` training zones, a teal-blue `gymWall` feature wall, brushed-steel `gymFrame`, near-black `gymPad` and teal `gymAccent` consoles. Frames are about 2× the floor's luminance; pads are about 15× darker. Previously, dark frames sat on a dark rubber floor. |
| Street lighting | 24 lamp posts, 3.6 m tall, run along the entrance road, plaza, side paths, promenade, garden, villa walk and forecourt, conference, fitness, restaurant and pool approaches. Each has a glowing globe and an additive pool of light on the ground. Both fade in through dusk in `day-night-cycle`. All parts are batched, and three extra point lights cover the longest stretches. Posts are solid (0.34 m collider); the camera slides around them like palm trunks. |
| Cache-busting | Build `?v=4.3.0`. `tools/qa.js` accepts a `QA_URL` override (default `http://localhost/Examination/`). |

QA additions: climb to the landing, enter the bedroom, reach the balcony through the doorway (the rail holds), walk back down; balustrade blocks side entry; per-level collider and floor checks; 24 lamps lit with visible ground glow at night and off by day; posts solid; gym luminance contrast.

## Milestone 4 refinement 2 — GTA V-inspired third-person polish (24 December 2026, build 4.2.0)

### Review findings (what still prevented the target)
1. **No free mouse look.** The mouse only turned the camera while a button was held.
2. **Framing.** The lens aimed at chest height (1.25 m) with a 0.55 m shoulder offset and a 70° FOV, so the guest sat dead centre. On portrait phones the guest filled half the screen and drifted toward the left edge, behind the joystick.
3. **Character turning.** Facing snapped toward the travel direction (rate 18/s) while velocity changed independently, so reversals flipped at zero speed. Direction changes had no arc or momentum.
4. **Obstructions.** The boom eased back out at 12/s, causing a "zoom pop" after every pillar or corner. Nothing anticipated an obstacle before the boom hit it.
5. **Vertical and pitch behaviour.** The view followed the full height of every hop. Pitch never re-levelled, and the ground limit used world Y rather than the floor height.
6. **The arrival palm.** It stood 0.6 m from the lens and filled a third of the desktop view. On mobile it hid the guest.

### Changes (same `GuestCamera` and `resort-walk`; no new controllers)
| Area | Change |
| --- | --- |
| Framing | Aim point 1.5 m above the feet, so the guest's centre sits about 61% down the screen. Shoulder offset 0.3 m, narrowed on portrait screens and in close. Default boom 4.0 m (zoom 2.4–6.5 m). Third-person vertical FOV 62°; portrait widens until the horizontal FOV reaches 50° (max 82°). First person stays at 70°. Sprinting adds +0.3 m distance and +4° FOV, eased. |
| Rotation | Yaw follows a "towed" term (0.7 × sideways velocity ÷ boom length) plus a small heading term (0.16–0.22 rad/s × sin offset, only for forward-ish travel), eased at 6/s. Travel toward the lens adds nothing. Mouse look, drag or swipe is direct and suspends realignment for 1.2 s, fading back in over 0.6 s. Pitch re-levels to 0.04 after 2.5 s without manual look while travelling. |
| Mouse look | A plain click on open scenery requests pointer lock. Clicking a marker, door or board still interacts, and dragging still orbits. While locked, mouse motion turns the camera (0.0022 rad/px) and clicks and hover never reach the 3D cursor. Esc releases the cursor without leaving the tour. Panels, the help dialog, exit and window blur also release it. |
| Character movement | In third person the guest turns toward the input at an eased rate, capped at 12 rad/s near standstill and 9 → 6.5 rad/s from walk to sprint, and travels the way they face. 90° changes keep momentum. A reversal pivots first (speed eases off) instead of flipping or moonwalking. A centripetal lean into turns is capped at about 5°. First person keeps direct strafing. |
| Obstructions | The direct boom is still a hard limit against walls, roofs and floors. The ground limit is now relative to the floor. Two side probes (±0.22 rad) start closing in before a corner or pillar reaches the boom. The boom closes in fast (18/s) and opens out gently (3.5/s, capped at 2.5 m/s). |
| Palms | The trunk slide is kept. Palms beside the lens (< 0.9 m) fade with proximity to 3–25% opacity, and palms between the lens and the guest fade to 25%. They restore when clear. Each palm owns its GLB materials, and shadows are unchanged. |
| Jumps | The camera follows floors and steps smoothly (10/s) but only 30% of a hop. |
| Animation | Unchanged clips. Walk/run phase still follows accepted travel, so blending tracks the new acceleration and turning. |
| Cache-busting | Build `?v=4.2.0`. |

A thin-post "slide-around" rule was prototyped and then reverted, because it conflicts with the earlier finding that 388 facade posts and slats need full line-of-sight protection.

### Refinement 2 verification (headless Chrome, software WebGL)
See the QA results recorded in `HANDOVER.md` §5.

## Milestone 4 refinement — GTA-style chase camera (24 December 2026)

### Problem found during manual testing
The camera appeared to stay at its original world position while the guest moved. Investigation (headless Chrome, frame-by-frame world positions) found the camera hierarchy was correct (`#camera` is the only camera, a child of `#camera-rig`) and translated with the rig in open space. The symptom had two real causes:

1. **No chase behaviour.** `GuestCamera.yaw` changed only on drag, so the view kept one world heading. S made the guest run straight at the lens; A/D ran across the screen. The camera moved but never got behind the guest.
2. **The arrival palm pinned the camera.** The palm at (−5.8, 55) sits 3.5 m behind the spawn point on the camera boom. Its padded 6.75 m box retracted the boom instantly, so moving back or left held the lens at z ≈ 54.52 while the guest approached. The boom then collapsed from 3.68 m to 0.67 m, the camera jumped toward eye height and the body was hidden.

A possible secondary factor was stale browser caching: Apache sends no cache headers and the engine scripts had no version query.

### Changes
| Area | Change |
| --- | --- |
| Chase realignment (`js/player.js` `GuestCamera.follow`) | While travelling, yaw eases toward the guest's heading at `pace × sin(offset) × behind`. Rates: 0.40 rad/s walking, 0.62 rad/s sprinting, eased in and out (rate 4/s). Sideways travel makes a wide arc. The effect fades to zero when travelling toward the lens, so walking backwards never swings the camera. |
| Manual orbit | Drag and swipe stay immediate. Each orbit movement stops auto-turning and suspends it for 1 s, after which it eases back in over 0.5 s. |
| Follow smoothing | Horizontal focus follows the rig at rate 16/s (about 0.1 m behind a walk, 0.25 m behind a sprint, never more than 0.35 m). The rig still carries the camera every frame. |
| Palm trunks | Palms are indexed as round trunks (0.3 × scale + 0.14 m lens clearance). The lens slides radially around them, with fast-out/slow-back easing and a hard boundary, instead of pinning or collapsing the boom. Trunks no longer block line of sight. All building and batch geometry keeps full padded boom collision. A generic "slim object" rule was rejected because it would have caught 388 facade posts and slats. |
| Obstruction handling | Walls still retract the boom immediately. If the guest's focus point brushes an obstacle's padding, that obstacle's true faces are tested instead of returning 0. The rise toward eye height is eased (rate 7/s). Body hiding uses hysteresis (hide below 0.85 m, show above 1.05 m). Interaction line-of-sight tests are unchanged. |
| Movement (`js/navigation.js`) | `resort-walk` passes accepted travel speed to `GuestCamera.update`. No other movement change. |
| Cache-busting | `index.html` sets `?v=4.1.0` on all stylesheets and scripts. `js/main.js` reuses its own `?v=` for the nine lazily loaded engine scripts, so there is one place to bump the version. |

### Refinement verification (headless Chrome 1280×760, software WebGL)
- `node tools/qa.js` **passed** in the final runs (see `HANDOVER.md` §5 for run history), with HTTP 200 and no console errors, page errors, failed requests or HTTP errors. Syntax checks passed for `js/player.js`, `js/navigation.js`, `js/main.js` and `tools/qa.js`.
- Representative chase measurements, with key holds timed in simulated seconds:

| Test | Result |
| --- | --- |
| W 1.8 s | 2.82 m travelled; yaw change 0; boom 3.64–3.71 m; behind ≥ 0.989; body always visible |
| S 1.8 s past the arrival palm | 2.86 m travelled; yaw change 0.003 rad; boom never below 3.56 m (previously collapsed to 0.67 m); lens ≥ 0.48 m from palm trunks |
| A / D 2.6 s | 4.0 m wide arc, yaw +0.91 / −0.91 rad; peak turn 0.378 rad/s; boom ≥ 3.5 m; lens ≥ 0.16 m from trunks |
| Shift+A 2.6 s | 9.2 m, 1.38 rad; peak 0.59 rad/s (faster turn, wider arc); lens ≥ 0.16 m from trunks |
| A then W | guest heading aligned with camera (offset 0) |
| Manual orbit | 120 px drag turns −0.46 rad immediately; 0.0 rad auto-turn in the following 0.8 s; −0.45 rad once resumed |
| Backing into the reception rear wall | boom retracts to 0.06 m; lens never beyond z 16.65 (wall-side limit 16.4); max lift change 0.074 per frame; yaw unchanged |
| Cache-busting | 17 local files load at v=4.1.0 |

- Existing Milestone 1–4 checks still pass: first person and V in motion, walk/run animation, jump, floors, collisions, doors, E interactions, picking, seven-stop guided tour, 14 destination entries, lighting, tablet layout and touch joystick/swipe. Two QA robustness fixes:
  - The V-in-motion speed comparison failed intermittently on a one-ulp float difference (`1.5999999999999999 < 1.6`), so it now allows 1e-9.
  - New chase tests hold keys for simulated rather than wall-clock time. On a heavily loaded machine one run rendered only 8 frames in 3.2 s.
- Screenshots reviewed: `walking.jpg` (camera behind and above the guest) and `wall-back.jpg` (lens at eye height in front of the wall, no see-through).
- **Not yet verified:** a manual play test in a real browser and on physical touch devices. The landing-page link checks (`qa.js` lines 40–48, unchanged) failed twice while the machine was under 81–85% CPU load and passed in every other run.

## Milestone 4 — Animated guest and dual-perspective exploration

| Area | Implemented |
| --- | --- |
| Character | Original 220,828-byte `assets/models/guest.glb`, 13 joints, 5,440 triangles. `tools/build-guest.py` generates the skinned guest and Idle, Walk and Run animations. |
| Movement | Camera-relative walking and running, eased turning, acceleration/braking, floor sampling, gravity and clearance-limited Space hop on the existing collision rig. |
| Camera | Third person by default, with a chase camera that follows and realigns behind the guest (see refinement above). Drag or swipe to orbit, wheel to zoom, V or eye button to switch to first person. Padded obstruction tests retract the camera in tight spaces. |
| Interaction | E or contextual action button for nearby objects, existing direct picking and HUD travel. Virtual joystick and simultaneous touch look. |

### Milestone 4 verification

- Final `tools/qa.js` run passed at localhost (HTTP 200). No console errors, uncaught page errors, failed requests or HTTP error responses were detected. Syntax checks passed for the modified JS modules and test script.
- Confirmed the decoded skin and clips, idle bone motion, changing walk/run weights, planted left ankle positions at stance keys (under 1 mm error), directional turning, jumping and landing, plaza/reception/pool/villa floor heights, wall and pool collision. Walked through the opened Garden Villa doorway.
- Checked camera following, drag orbit, wheel zoom and retraction at a reception wall. Tested V at rest and in motion, visibility, eye height and position continuity. Exercised pointer and nearby actions in both views, the staff door, both villa doors, service bell, pool board, and reception plus four expansion markers.
- Rechecked seven guided stops and controls, lighting presets and auto toggle, water motion, 18 website anchors, 14 destination buttons and the local draft workflow. Desktop 1280×760, tablet-width 900×1024, and emulated touch 390×844. Tested simultaneous joystick and scene drag, release, touch perspective and interaction controls.
- Third-person arrival sample: 68 GLB placements, 211 static colliders plus dynamic doors, 7 facilities, 7 markers, 280 draw calls and 287,942 triangles. Three upper-storey furniture/planter colliders were excluded from ground movement. The prior arrival sample was 278 calls and 281,102 triangles. These counters are not a frame-rate test.

## Previous milestone: 3 — Website and guest experience

| Area | Implemented |
| --- | --- |
| Stay and dining | Separate Garden Villa and Lagoon Villa scene captures, features, direct 3D entrances and preselected enquiry actions. The Canopy has meal times, cuisine, an image, a 3D link and a dining enquiry action. |
| Facilities and experiences | Seven facility cards and four experience cards link to the existing scene. Responsive header and footer navigation support desktop, tablet and phone layouts. |
| Contact | Contact and social placeholders, reception hours and display text in `js/config.js`. No verified address, telephone, email or social URLs supplied. |
| Enquiries | Local validation, inline errors, a reviewable draft, copy and reset. No submission, storage, availability check or booking confirmation. |
| Guided tour | Seven named stops, text commentary, next-stop prompts, pause/resume with remaining time, skip and end controls. Manual destinations return to free navigation. |

### Milestone 3 verification

- `node tools/qa.js --capture` **passed** (HTTP 200). No page exceptions, console errors, failed requests or HTTP error responses in the final run. JavaScript syntax checks passed for the changed modules and QA script.
- Clicked 18 website anchors and all 14 destination buttons (7 facilities, 2 villas, 1 restaurant, 4 experiences). Checked arrival coordinates, collision clearance, panel titles and return to the site.
- Checked the three enquiry shortcuts, empty fields, whitespace-only name, malformed email, past date, fractional guest count, valid draft, escaped requests, copy payload, invalidation on edit and reset. Clipboard writes were stubbed; OS clipboard permissions were not tested.
- Verified all seven guided names, commentary and next-stop cues, pause beyond an accelerated interval, resume, skip, completion, early exit and manual override. QA shortened the 14-second dwell to 1.9 seconds.
- Checked desktop (1280×760), tablet width (900×1024) and emulated touch phone (390×844). Rechecked walking, drag look, touch walking, markers, panels, pool collision, water movement, lighting controls, reception door, bell, pool board, Garden Villa door and scene re-entry.
- Scene sample: 7 markers, 67 placed GLB entities, 214 static colliders, 278 draw calls and 281,102 triangles. These are single-frame counters, not a sustained performance benchmark.

## Previous milestone: 2 — Four Additional Facilities

| # | Deliverable | Status | Notes |
| --- | --- | --- | --- |
| 1 | Existing project inspection | Done | Preserved A-Frame 1.7.0 architecture, ECS components, instanced batches and navigation service |
| 2 | Luxury Villas and Accommodation | Done | Garden Villa & Lagoon Villa, balconies/verandas, visible interiors, two interactive doors |
| 3 | Restaurant and Dining | Done | The Canopy thatched pavilion, six dining sets, serving counter, show kitchen and bar |
| 4 | Conference and Events Centre | Done | Glazed lobby, 32 seats with tables, raised stage, lectern and presentation screen |
| 5 | Fitness and Wellness Centre | Done | Four treadmills, three spin bikes, dumbbell racks, bench, welcome desk and wellness basin |
| 6 | Connecting paths and landscaping | Done | West garden walk, villa walk, gym and conference forecourts, palms and flower beds |
| 7 | Facility content, markers and info boards | Done | Seven facilities in HUD, guided tour, gold markers and five new info boards/facade signs |
| 8 | Updated procedural signage | Done | Directory board updated; 11 new signs/info boards/presentation PNGs |
| 9 | Extended automated browser QA | Passed | `tools/qa.js --capture` at 1280×760 and emulated 390×844 |
| 10 | Documentation and previews | Done | `PROJECT_STATUS.md`, `DEVELOPMENT_PLAN.md`, `README.md`, asset notes, seven live screenshots |

### Milestone 2 verification

- JavaScript syntax checks passed. `node tools/qa.js --capture` passed with HTTP 200, zero failed asset requests, zero page exceptions and zero console errors.
- Scene at final run: A-Frame 1.7.0, 7 facilities, 7 navigation markers, 67 placed GLB model entities, 214 static colliders plus dynamic doors, 278 renderer draw calls, 281,102 triangles, `ah_water` animated pool material and all seven viewpoints clear of colliders.
- Exercised landing slideshow, guide and 7 cards, scene loading, WASD walking, drag look, pool and villa door collisions, marker picking for reception, dining, villas, conference and fitness, all seven HUD facility jumps and info panels, staff door, service bell, pool and new info boards, water animation, lighting presets, auto cycle, seven-stop guided tour, exit/pause, mobile layout, touch walking and re-entry.
- Reviewed rendered screenshots of all four new facilities, card images, night lighting and the landing cards section. Adjusted marker positions and foreground planting after visual inspection.

## Remaining after Milestone 4

- Supply verified resort contact details and social profiles. A real enquiry delivery service would require a backend integration and server-side validation.
- Headset controls, performance profiling on physical devices, cross-browser checks, full academic documentation and deployment guide.

## Scope limits

- Chase-camera feel is tuned by measurement in headless Chrome; manual tuning in a real browser is still pending. A palm trunk may briefly come between the lens and the guest. In rare cases a wall clamp applied after a trunk slide could place the lens close to a trunk.
- Navigation samples ground-level surfaces and low steps. Body and camera obstacles are approximate; small decorations, plants and limb contacts are not individually simulated. Very close obstructions can temporarily hide the third-person body. The pool is viewable from the deck; swimming is not simulated.
- The conference stage is architectural rather than a walkable area. The Lagoon Villa's upper floor and balcony are walkable by the staircase (build 4.3.0); the Garden Villa and the other buildings are single storey.
- Mobile checks used Chrome emulation. Real phones, headsets, other browser engines and sustained frame rates have not been verified.
