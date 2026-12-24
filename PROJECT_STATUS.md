# Project Status — ALGORITHM HAVEN RESORT

Milestone 4 implemented and checked locally on 24 December 2026 at `http://localhost/Examination/` using XAMPP Apache and headless Chrome. Development continues; no final deployment has started.

## Current milestone: 4 — Animated guest and dual-perspective exploration

| Area | Implemented |
| --- | --- |
| Character | Original 220,828-byte `assets/models/guest.glb`, 13 joints, 5,440 triangles. `tools/build-guest.py` generates the skinned guest and Idle, Walk and Run animations. |
| Movement | Camera-relative walking and running, eased turning, acceleration/braking, floor sampling, gravity and clearance-limited Space hop on the existing collision rig. |
| Camera | Third person by default. Drag or swipe to orbit, wheel to zoom, V or eye button to switch to first person. Padded obstruction tests retract the camera in tight spaces. |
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

- Navigation samples ground-level surfaces and low steps. Body and camera obstacles are approximate; small decorations, plants and limb contacts are not individually simulated. Very close obstructions can temporarily hide the third-person body. The pool is viewable from the deck; swimming is not simulated.
- Villa upper balcony and conference stage are architectural rather than walkable areas.
- Mobile checks used Chrome emulation. Real phones, headsets, other browser engines and sustained frame rates have not been verified.
