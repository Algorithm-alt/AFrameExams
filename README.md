# Algorithm Haven Resort

An A-Frame 1.7.0 walking tour of a fictional tropical resort with seven facilities: Grand Reception, Pool & Poolside, Tropical Garden, The Canopy Restaurant, Luxury Villas, Conference & Events Centre, and Fitness & Wellness Centre.

## Start the application

1. Keep this directory at `C:\xampp\htdocs\Examination` and start **Apache** in XAMPP.
2. Open [http://localhost/Examination/](http://localhost/Examination/) in a WebGL 2 browser. Serve over HTTP so the model and texture loaders can fetch their files.
3. Choose **Enter Virtual Tour** to start at the plaza, or choose **Visit in 3D** under a facility. The engine and 3D assets load on demand. All runtime assets are local; there is no build, database or package installation required to visit.

## Explore

| Action | Control |
| --- | --- |
| Look around | Drag the view with your mouse or swipe |
| Walk / move faster | WASD or arrows / hold Shift; on touch screens use the on-screen arrows |
| Discover a facility | Select a floating gold diamond, the directory in reception, or the board south of the pool |
| Visit a viewpoint | Select a place along the bottom; the compass beside the names returns to the arrival plaza |
| Change the lighting | Select the clock, then Day, Golden hour, Night or Auto cycle |
| Take the guided tour | Select Guided tour for three timed stops. Use Stop tour to interrupt it. |
| Other interactions | Click the brass service bell on reception, the staff door, or either villa entrance door |
| Close a panel or leave | Use the close button, Escape, or Exit |

## Developer checks

Run `node tools/qa.js` from this folder while Apache is running. This developer tool requires Node.js, Chrome, and `puppeteer-core@23` resolvable locally or via `NODE_PATH`. Set `CHROME_PATH` if Chrome isn't at its default Windows location. To use the existing QA installation in this workspace's environment, run in PowerShell:

```powershell
$env:NODE_PATH = "$env:LOCALAPPDATA\Temp\opencode\qa\node_modules"
node tools/qa.js
```

`node tools/qa.js --capture` also overwrites the seven `assets/images/facility-*.jpg` previews from the live scene. To save additional QA views, set `QA_SCREENSHOTS` to an existing directory. Screenshots require an active WebGL context; the test uses Chrome's software WebGL option for headless operation.

See [project status](PROJECT_STATUS.md) for coverage and limitations, and [asset notes](documentation/asset-attributions.md) for sources and regeneration commands.
