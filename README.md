# Algorithm Oasis Resort
*Where Luxury Meets Tranquility.*

A hospitality website and A-Frame 1.7.0 walking tour of a fictional tropical resort with seven facilities: Grand Reception, Pool & Poolside, Tropical Garden, The Canopy Restaurant, Luxury Villas, Conference & Events Centre, and Fitness & Wellness Centre. Milestone 4 adds an animated guest and three camera modes: a third-person chase camera (the default), a first-person eye-level view, and a free aerial drone view (build 4.8.0). The two guest perspectives share one walking body; the drone is a separate camera that leaves the guest where it stands. First person has view-relative movement (lower strafing and backpedalling speeds, forward-only running), a spring-smoothed eye over stairs and steps with a short landing dip, optional distance-driven bob and idle sway, smoothed look, an eased V switch that blends position and view direction, and a centre reticle for selecting objects during mouse look. Five comfort options (walking bob, look sensitivity, look smoothing, instant perspective switch, and sprint view widening with the landing dip) sit under **Tour guide → Comfort** and follow the system reduced-motion preference. Guests can climb the Lagoon Villa staircase to its upper floor and balcony, and street lamps light the paths at night. **Current build: 4.9.10** (entrance approach start, tour sound, garden fountain shows and spoken bell welcome, below). It is verified locally and hosted at **https://cb296.ceiscy.com/AFrameExams/**.

## Tour entrance, sound, fountains and activities (builds 4.9.6 – 4.9.10)

- **Entrance approach (4.9.10):** the walking tour starts on the approach drive outside the resort gate (z = 71.5 m), facing the entrance so the visitor walks in through the gate between the stone piers. The piers and wing walls have colliders, the drive and its planted borders were extended to the new start, and boundary trees were cleared from the sightline. The **Resort entrance** button, the welcome toast and the gate-entry QA check were updated to match.
- **Villa interiors and guest activities (4.9.6):** guests can sit, lie down and use furniture throughout the resort, perform activities at the pool, spa, fitness centre, wellness centre and inside both villas, and switch air conditioners on and off. Each activity plays a matching pose and, where relevant, an effect and sound.
- **Wardrobes, curtains, lamps and details (4.9.7):** interactive villa wardrobes, curtains and lamps, visible air-conditioner airflow, and a moving bench-press bar.
- **Tour sound and garden fountain shows (4.9.8):** the tour synthesises all sound with the Web Audio API (no recordings): positional fountains, pool and spa water, breeze, daytime birds, night crickets, footsteps by surface, doors, switches, air conditioners, villa water, swim splashes and the drone. Press **M** or the speaker button to mute (saved in the browser). Both garden fountains are interactive and offer four shows (Garden flow, Dancing waters, Grand plume, Still water), with colour-changing underwater lamps after dusk.
- **Spoken bell welcome (4.9.9):** ring the brass reception bell to hear the chime, see "Welcome to Algorithm Oasis! How may we help?" and hear it spoken aloud through the browser's speech synthesis. The bell no longer opens the reception information panel; the reception marker and board still do.

## Visual polish (build 4.9.0)

Build 4.9.0 improves the look of the resort. Layout, movement, cameras and interactions are unchanged.

- **Materials:**
  - procedural texture maps (boards, slats, stone, marble, timber, roof tiles and seams, thatch, fabric, rattan, foliage, bark, mulch and fine grass), with normal maps and a large-scale variation layer to break up repetition;
  - world-space mapping on instanced paving and walls;
  - an analytic sky sheen on glass and water.
- **Architecture:** refined roofs and eaves, recessed entrance downlights, warm window glow at night and the conference light well.
- **Furniture:** a shared, merged furniture library (`js/furniture.js`) fits out both villa interiors, the restaurant, bar, reception, conference foyer and hall, the pool bar and the fitness and wellness centre, with colliders on the larger pieces.
- **Landscaping:** planting beds with mulch borders, layered shrubs and blossoms, and textured boundary trees and hedges. Night planting stays subdued, with no garden uplights.
- **Performance:**
  - every shader program is compiled before the first frame, instead of one at a time during it;
  - double-sided transparent finishes draw in one pass;
  - tinted instances share their shader programs;
  - hidden shrub faces are removed.

  Section *Verification and performance* in [project status](PROJECT_STATUS.md) gives the measured results.

## Start the application

1. Keep this directory at `C:\xampp\htdocs\Examination` and start **Apache** in XAMPP.
2. Open [http://localhost/Examination/](http://localhost/Examination/) in a WebGL 2 browser. Serve over HTTP so the model and texture loaders can fetch their files. The hosted copy is at [https://cb296.ceiscy.com/AFrameExams/](https://cb296.ceiscy.com/AFrameExams/).
3. Choose **Enter Virtual Tour** to start on the approach drive outside the resort gate and walk in through the entrance, or choose **Visit in 3D** under a facility. The engine and 3D assets load on demand. All runtime assets are local; there is no build, database or package installation required to visit.

## Plan a visit

- **Stay** compares Garden Villa and Lagoon Villa using individual views captured from the resort. Each **Explore in 3D** button opens at that villa's entrance. The shared Luxury Villas card shows the pair together.
- **Dining** presents The Canopy and its meal times. **Facilities** links to all seven stops. **Experiences** features the pool and spa, garden and Pergola lounge, fitness and wellness, and events.
- **Enquire** opens the draft form. Both villa actions and the restaurant action preselect the relevant option. Choose an enquiry type, enter your name and email, select today or a future date, and enter 1–12 guests. Telephone and additional requests are optional.
- Choose **Prepare enquiry** to review a local summary. Use **Copy enquiry details** to copy the text, or select the summary manually if clipboard access is unavailable. Editing a field clears the previous summary. **Start another enquiry** resets the form.

**No reservation is made.** The website does not check availability, send the draft, or persist it. The visitor must share the text separately. The contact and social details shown on the site are fictional demo details for the resort; replace them with real information before any real-world use.

### Configuration

`js/config.js` defines `Resort.config.contact` (address, telephone, email, reception hours, social labels, display values and HTTPS URLs) and `Resort.config.inquiry` (choices, guest limit and draft notice). Keep option IDs in sync with `data-inquiry` in `index.html`. Empty social URLs render as plain text. To connect a real service later, integrate its API in the validated submit handler in `js/inquiry.js` and update the notices and response handling. Configuration alone does not enable delivery.

## Explore

The tour starts in third person with a chase camera behind and slightly above the guest, with a subtle over-the-shoulder offset. The guest is framed slightly below the centre of the screen. The guest turns toward the direction you steer at a bounded rate and carries momentum through direction changes; reversing turns them to face the camera first. Sideways travel swings the camera as if it were towed, and forward travel settles it behind the guest. Walking towards the camera never swings it round. Mouse look, drag or swipe takes over immediately; automatic realignment pauses for 1.2 s afterwards, and the pitch gently re-levels after about 2.5 s of travel without manual look. Sprinting pulls the camera back slightly and widens the view. Hops are damped so the view does not bounce. The camera closes in early and smoothly in front of walls and buildings (side probes anticipate corners) and opens out gently afterwards. It slides around palm trunks and fades palms that stand right beside the lens or between the lens and the guest. It rises to eye height (temporarily hiding the body) only in very tight spaces. Portrait phones get a wider field of view and a centred guest. Press V to switch to the first-person eye-level view. The two guest perspectives share the same position, velocity, collision boundaries and facility destinations; the drone view below is a third, separate camera.

In first person the lens sits 1.64 m above the feet, 8 cm forward. The eye follows steps, stair treads and landings on a damped spring (stiffer in the air) so stairs ease instead of popping, and each landing adds a short downward dip that settles in about 0.2 s. Movement is view-relative: walking is 1.9 m/s and running 4.3 m/s only while steering mostly forward; strafing is 85% and backpedalling 70% of walking pace, and Shift never sprints backwards or sideways. Walking and running bob is subtle and driven by distance travelled (it never runs while standing still or pushing a wall), idle sway is a few millimetres, and the horizon never rolls. Look input is applied to an immediate target and gently filtered on screen. The V switch eases pose, pitch and field of view over 0.32 s while keeping position and view direction; the body is hidden while the lens is inside it. A faint centre reticle is always shown in first person: it brightens during mouse look and turns gold and larger when the locked centre ray rests on something selectable. Comfort options live under **Tour guide → Comfort** and are saved in this browser.

The drone view (press F) is a free aerial camera on its own rig. It starts at your current view, rises 3 m (no take-off climb with reduced motion) and flies level at four speed levels (3, 6, 10 and 16 m/s; Shift ×2.2). Look pitch is limited and the horizon never rolls. It stays at least 1.2 m above the ground, below 90 m and within 20 m of the landscaped grounds. It brakes before and slides along walls, roofs, columns, trunks, lamp posts, doors and tree canopies, and fades palm fronds around the lens. The fog opens up with altitude so the whole resort is visible from above. Meanwhile the guest stays exactly where it stood. Landing restores the previous first- or third-person view, the fog and the cursor; choosing a facility, the resort entrance or the guided tour lands first and then travels as usual.

| Action | Control |
| --- | --- |
| Change perspective | V or the eye button beside Exit. The switch eases over 0.32 s; enable **Instant perspective switch** under Comfort for a cut. |
| Drone view | F or the drone button for a free aerial camera; the guest waits where you left them. Fly with W/A/S/D or the arrow keys, climb with Space, descend with Ctrl (or C), hold Shift to fly faster, change the speed with [ and ] (or the speed chip), look with the mouse and zoom with the wheel. On touch screens the joystick flies, the arrow buttons change altitude and a swipe looks. F, Esc or **Exit drone** returns to the previous view; choosing a place also returns to the guest. During mouse look the first Esc only releases the cursor, so press Esc again (or F) to land. |
| Look / zoom | Click open scenery for free mouse look (Esc releases the cursor; information panels release it automatically), or drag the scene with the mouse, or swipe. Scroll the mouse wheel to zoom in third person and in the drone view. |
| Move / run | W forward, S backward, A left, D right, or arrow keys. Hold Shift to run while moving forward (or forward-diagonally). On touch, drag the lower-left joystick and push to the edge to run. Swipe the scene with a second finger to turn. |
| Select with the reticle | In first person, mouse look aims the centre reticle; left-click selects the marker, door or board under it. E and the action button work in both views. |
| Comfort settings | **Tour guide → Comfort**: gentle walking bob, look sensitivity (0.5–2.0×), look smoothing (Off / Light / Standard), instant perspective switch, sprint view widening and landing dip, and **Reset comfort settings**. Changes are saved in this browser. When the system asks for reduced motion, untouched defaults are bob off, smoothing Off, instant switching and no sprint widening or landing dip. The drone view follows the look smoothing and sensitivity settings. |
| Jump | Space while grounded with overhead clearance. The short hop cannot bypass walls or pool boundaries. If a button has keyboard focus, click the scene first. |
| Nearby action | Face an object and press E or tap the contextual action button. Physical objects have a 4.5 m reach; nearby markers have an 8 m prompt. |
| Discover a facility | Select a floating gold diamond, the directory in reception, or the board south of the pool |
| Visit a viewpoint | Select a place along the bottom; the compass beside the names returns to the resort entrance |
| Change the lighting | Select the clock, then Day, Golden hour, Night or Auto cycle |
| Take the guided tour | Select Guided tour for seven stops with text commentary and a next-stop cue. Each stop lasts 14 seconds. |
| Control the guide | Pause / Resume keeps the remaining time. Next stop skips ahead; Finish ends the last stop. End tour or Escape returns to free exploration. |
| Other interactions | Click the brass service bell on reception, the staff door, or either villa entrance door |
| Close a panel or leave | Use the close button, Escape, or Exit |

You can walk and look around while the guide is paused. Choosing a destination or gold marker ends the guide and opens that facility. **Exit** returns to the website. On narrow or touch screens, the commentary replaces the full information panel during the guide.

## Known limitations

- **Drone keys:**
  - Ctrl+W (descend while flying forward) closes the tab in Chrome and cannot be blocked, so the page asks for confirmation while flying; C is an alternative descend key.
  - Ctrl+F still opens the browser's find bar.
  - Ctrl+C does not copy while flying, because C descends.
- **Drone zoom:** touch screens have no pinch zoom in the drone view. Ctrl+wheel over the on-screen controls (rather than the scene) zooms the page.
- **Collision is approximate:** bodies and cameras use boxes and spheres from a shared index. Small decorations, plants and individual fronds are not solid; sloped roofs are treated as boxes in the drone view. Swimming is not simulated.
- **VR:** not offered. Headset controls are future work, and A-Frame's F-to-enter-VR shortcut is turned off because F is the drone key.
- **Manual testing outstanding:** camera and flight feel are tuned by measurement in headless Chrome. They still need manual checks in a real browser, with real pointer lock and on physical touch devices. Other browser engines and sustained frame rates are untested.
- **Performance measured in software only:**
  - load times and draw-call figures come from headless Chrome's software renderer (SwiftShader);
  - no physical GPU, tablet or phone has been measured;
  - the 15 night lamps add work to every lit surface.
- **Visual simplifications:**
  - glass and water reflect an analytic sky, not the surrounding buildings;
  - signs do not glow at night;
  - loungers, umbrellas and palms are the original models.
- **QA timing:** some real-time QA checks can time out when the machine is under heavy load. See [project status](PROJECT_STATUS.md).
- **Bookings:** enquiries are local drafts only; no booking is made (see above). Contact and social details are fictional demo details until replaced in `js/config.js`.

## Developer checks

`assets/models/guest.glb` includes the mesh, skeleton and Idle, Walk and Run clips. Regenerate it with `python tools/build-guest.py` (Python + NumPy). The generator is not needed to run the website.

Run `node tools/qa.js` from this folder while Apache is running. This developer tool requires Node.js, Chrome, and `puppeteer-core@23` resolvable locally or via `NODE_PATH`. Set `CHROME_PATH` if Chrome isn't at its default Windows location. To use the existing QA installation in this workspace's environment, run in PowerShell:

```powershell
$env:NODE_PATH = "$env:LOCALAPPDATA\Temp\opencode\qa\node_modules"
node tools/qa.js
```

`node tools/qa.js --capture` also overwrites the seven `assets/images/facility-*.jpg` previews, `assets/images/villa-garden.jpg` and `assets/images/villa-lagoon.jpg` from the live scene in first person. To save additional QA views, set `QA_SCREENSHOTS` to an existing directory. The test uses Chrome's software WebGL option, shortens the guide interval and checks the copy payload with a clipboard stub. It runs real-time third-person, mobile, touch, guided-tour and interaction checks plus deterministic 120 Hz fixed-step checks for first-person speeds, braking, reversal, bob and sprint FOV, the landing dip, stair eye smoothing, look smoothing and sensitivity, synthetic collision/sliding/gaps/overhead clearance, the perspective blend near walls and repeated toggles, reticle states, comfort persistence/reduced-motion/reset, sliding around the open Garden Villa door leaf, and the drone view (camera hand-over and guest preservation, flight speeds, limits, obstacles, fog, navigation while flying, reduced motion and the touch controls). Automated tests check mechanics and measured motion; camera feel and comfort still need a manual check in a real browser.

See [project status](PROJECT_STATUS.md) for coverage and limitations, and [asset notes](documentation/asset-attributions.md) for sources and regeneration commands.
