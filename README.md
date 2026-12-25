# Algorithm Haven Resort

A hospitality website and A-Frame 1.7.0 walking tour of a fictional tropical resort with seven facilities: Grand Reception, Pool & Poolside, Tropical Garden, The Canopy Restaurant, Luxury Villas, Conference & Events Centre, and Fitness & Wellness Centre. Milestone 4 adds an animated guest and two camera perspectives. First person has view-relative movement, smoothed steps, an optional camera bob (Tour guide → Comfort), an eased V switch and a centre reticle for selecting objects during mouse look. Guests can climb the Lagoon Villa staircase to its upper floor and balcony, and street lamps light the paths at night. The project is still in development.

## Start the application

1. Keep this directory at `C:\xampp\htdocs\AFrameExams` and start **Apache** in XAMPP.
2. Open [http://localhost/AFrameExams/](http://localhost/AFrameExams/) in a WebGL 2 browser. Serve over HTTP so the model and texture loaders can fetch their files.
3. Choose **Enter Virtual Tour** to start at the plaza, or choose **Visit in 3D** under a facility. The engine and 3D assets load on demand. All runtime assets are local; there is no build, database or package installation required to visit.

## Plan a visit

- **Stay** compares Garden Villa and Lagoon Villa using individual views captured from the resort. Each **Explore in 3D** button opens at that villa's entrance. The shared Luxury Villas card shows the pair together.
- **Dining** presents The Canopy and its meal times. **Facilities** links to all seven stops. **Experiences** features the pool and spa, garden and Pergola lounge, fitness and wellness, and events.
- **Enquire** opens the draft form. Both villa actions and the restaurant action preselect the relevant option. Choose an enquiry type, enter your name and email, select today or a future date, and enter 1–12 guests. Telephone and additional requests are optional.
- Choose **Prepare enquiry** to review a local summary. Use **Copy enquiry details** to copy the text, or select the summary manually if clipboard access is unavailable. Editing a field clears the previous summary. **Start another enquiry** resets the form.

**No reservation is made.** The website does not check availability, send the draft, or persist it. The visitor must share the text separately. Contact and social details are placeholders until verified information is supplied.

### Configuration

`js/config.js` defines `Resort.config.contact` (including social labels, display values and HTTPS URLs) and `Resort.config.inquiry` (choices, guest limit and draft notice). Keep option IDs in sync with `data-inquiry` in `index.html`. Empty social URLs render as text. To connect a real service later, integrate its API in the validated submit handler in `js/inquiry.js` and update the notices and response handling. Configuration alone does not enable delivery.

## Explore

The tour starts in third person with a chase camera behind and slightly above the guest, with a subtle over-the-shoulder offset. The guest is framed slightly below the centre of the screen. The guest turns toward the direction you steer at a bounded rate and carries momentum through direction changes; reversing turns them to face the camera first. Sideways travel swings the camera as if it were towed, and forward travel settles it behind the guest. Walking towards the camera never swings it round. Mouse look, drag or swipe takes over immediately; automatic realignment pauses for 1.2 s afterwards, and the pitch gently re-levels after about 2.5 s of travel without manual look. Sprinting pulls the camera back slightly and widens the view. Hops are damped so the view does not bounce. The camera closes in early and smoothly in front of walls and buildings (side probes anticipate corners) and opens out gently afterwards. It slides around palm trunks and fades palms that stand right beside the lens or between the lens and the guest. It rises to eye height (temporarily hiding the body) only in very tight spaces. Portrait phones get a wider field of view and a centred guest. Switch to first person for an eye-level view. Both modes share the same position, velocity, collision boundaries and facility destinations.

| Action | Control |
| --- | --- |
| Change perspective | V or the eye button beside Exit |
| Look / zoom | Click open scenery for free mouse look (Esc releases the cursor; information panels release it automatically), or drag the scene with the mouse, or swipe. Scroll the mouse wheel to zoom in third person. |
| Move / run | W forward, S backward, A left, D right, or arrow keys. Hold Shift to run. On touch, drag the lower-left joystick and push to the edge to run. Swipe the scene with a second finger to turn. |
| Jump | Space while grounded with overhead clearance. The short hop cannot bypass walls or pool boundaries. If a button has keyboard focus, click the scene first. |
| Nearby action | Face an object and press E or tap the contextual action button. Physical objects have a 4.5 m reach; nearby markers have an 8 m prompt. |
| Discover a facility | Select a floating gold diamond, the directory in reception, or the board south of the pool |
| Visit a viewpoint | Select a place along the bottom; the compass beside the names returns to the arrival plaza |
| Change the lighting | Select the clock, then Day, Golden hour, Night or Auto cycle |
| Take the guided tour | Select Guided tour for seven stops with text commentary and a next-stop cue. Each stop lasts 14 seconds. |
| Control the guide | Pause / Resume keeps the remaining time. Next stop skips ahead; Finish ends the last stop. End tour or Escape returns to free exploration. |
| Other interactions | Click the brass service bell on reception, the staff door, or either villa entrance door |
| Close a panel or leave | Use the close button, Escape, or Exit |

You can walk and look around while the guide is paused. Choosing a destination or gold marker ends the guide and opens that facility. **Exit** returns to the website. On narrow or touch screens, the commentary replaces the full information panel during the guide.

## Developer checks

`assets/models/guest.glb` includes the mesh, skeleton and Idle, Walk and Run clips. Regenerate it with `python tools/build-guest.py` (Python + NumPy). The generator is not needed to run the website.

Run `node tools/qa.js` from this folder while Apache is running. This developer tool requires Node.js, Chrome, and `puppeteer-core@23` resolvable locally or via `NODE_PATH`. Set `CHROME_PATH` if Chrome isn't at its default Windows location. To use the existing QA installation in this workspace's environment, run in PowerShell:

```powershell
$env:NODE_PATH = "$env:LOCALAPPDATA\Temp\opencode\qa\node_modules"
node tools/qa.js
```

`node tools/qa.js --capture` also overwrites the seven `assets/images/facility-*.jpg` previews, `assets/images/villa-garden.jpg` and `assets/images/villa-lagoon.jpg` from the live scene in first person. To save additional QA views, set `QA_SCREENSHOTS` to an existing directory. The test uses Chrome's software WebGL option, shortens the guide interval and checks the copy payload with a clipboard stub.

See [project status](PROJECT_STATUS.md) for coverage and limitations, and [asset notes](documentation/asset-attributions.md) for sources and regeneration commands.
