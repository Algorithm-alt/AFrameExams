# Project Status — ALGORITHM HAVEN RESORT

Milestone 4 implemented and checked locally on 24 December 2026 using XAMPP Apache and headless Chrome. The intended project URL is now `http://localhost/AFrameExams/`; rerun QA after the local web root is mapped to that path. The third-person chase camera was refined later the same day (below). Development continues; no final deployment has started.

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
| Cache-busting | Build `?v=4.3.0`. `tools/qa.js` accepts a `QA_URL` override (default `http://localhost/AFrameExams/`). |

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
