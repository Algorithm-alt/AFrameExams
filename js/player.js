// Camera and guest presentation share the existing walk rig and its world coordinates.
(function (R,A) {
  'use strict';
  const T=A.THREE, clamp=T.MathUtils.clamp;
  const floors=[], grid=new Map(), doors=[], palms=[];
  // Boundary-tree canopies (large foliage spheres). Only the drone treats them as
  // solid; the guest camera index above never sees them.
  const canopies=new Map();
  const cell=x=>Math.floor(x/8);
  const key=(x,z)=>x*128+z;
  const unit=new T.Box3(new T.Vector3(-.5,-.5,-.5),new T.Vector3(.5,.5,.5));
  const round=new T.Box3(new T.Vector3(-1,-.5,-1),new T.Vector3(1,.5,1));
  const surfaces=new Set(['plaza','paving','path','asphalt','deck','stone','deckWood',
    'woodLight','marble','carpet','rubber','gymFloor','rug','fabricTeal']);
  // Batch finishes that never obstruct the camera: lawns, lamp posts (indexed as
  // slim poles instead) and the stair handrail/balusters; v4.9.6: the shower screens.
  const cameraIgnore=new Set(['grass','field','lampPost','rail','railPost','showerGlass']);
  const ray=new T.Ray(), hit=new T.Vector3(), direction=new T.Vector3();
  const empty=[];
  const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
  const smooth=T.MathUtils.smoothstep;
  // Chase camera tuning. Rates are per second, distances in metres.
  const ORBIT_HOLD=1.2;    // seconds without automatic yaw realignment after mouse look, drag or swipe
  const RESUME=.6;         // seconds over which automatic realignment fades back in
  const LEVEL_HOLD=2.5;    // seconds after manual look before the pitch starts to re-level
  const LEVEL_PITCH=.04;   // pitch that travelling gently returns to (camera ~9.5 degrees down)
  const FOLLOW_RATE=16;    // horizontal focus follow: ~0.1 m behind a walk, ~0.25 m behind a sprint
  const MAX_LAG=.3;
  const LENS=.14;          // clearance kept between the lens and a palm trunk
  const PIVOT=1.5;         // aim height above the feet: the body sits slightly below screen centre
  const TILT=.2;           // the lens looks this far below the orbit pitch
  const SHOULDER=.3;       // subtle right-shoulder offset at the default distance (landscape)
  const ZOOM={min:2.4,base:4,max:6.5,sprint:.3};
  const FOV={first:70,third:62,minWide:50,max:82,sprint:4,sprintFirst:3.5}; // vertical degrees; portrait widens to minWide horizontal
  const DRAG=.7;           // share of the guest's sideways travel that swings the camera (1 = lens stays put)
  const WHISKER=.22;       // side probes (rad) that anticipate corners and pillars
  const SOFT=.45;          // fraction of a side-probe intrusion that is ignored
  const MOUSE_GAIN=.0022, DRAG_GAIN=.0035, TOUCH_GAIN=.006;
  // First-person eye. The lens sits at the head: 1.64 m above the feet and 8 cm
  // forward. Height follows the feet on a critically damped spring (stiff on the
  // ground, stiffer in the air) so stair treads, step-downs and jumps ease instead
  // of snapping; lag is bounded. A landing adds a short, separate critically
  // damped dip (peak ~5 cm for a jump, recovering in about 0.2 s) so it reads as
  // weight without leaving the resting eye height.
  const EYE_FORWARD=.08;
  const EYE_SPRING={ground:24,air:54}, EYE_LAG={low:-.24,high:.2};
  const DIP_SPRING=20, DIP_KICK=2, DIP_MAX=8;
  // Distance-driven camera bob, per step: vertical half amplitude, sideways sway
  // share, step length (metres) walking and running. No roll and no pitch nod.
  const BOB={walk:.016,run:.030,sway:.5,step:.74,stepRun:1.25};
  // Idle breathing when standing still: very small vertical and lateral drift.
  const IDLE={rise:.004,sway:.0015,rate:.22};
  const SWITCH=.32;        // seconds for the eased V transition between perspectives
  const LOOK_RANGE={first:[-1.35,1.35],third:[-.85,.5]};
  // First-person look follows the raw mouse/touch target through a short
  // exponential filter. Off = direct, light = 32/s (about 30 ms), standard = 16/s.
  const LOOK_SMOOTH={off:0,light:32,standard:16};
  const SETTING={bob:'ah-camera-bob',sensitivity:'ah-camera-sensitivity',smoothing:'ah-camera-smoothing',instant:'ah-camera-instant',effects:'ah-camera-effects'};
  function prefersReduced() {return !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;}
  function storedSetting(key) {try {return localStorage.getItem(key);} catch {/* storage unavailable */ return null;}}
  function storeSetting(key,value) {try {localStorage.setItem(key,value);} catch {/* storage unavailable */}}
  function clearSetting(key) {try {localStorage.removeItem(key);} catch {/* storage unavailable */}}
  // Defaults follow the OS reduced-motion preference; explicit choices are kept.
  function comfortDefaults() {
    const reduce=prefersReduced();
    // effects: sprint view widening (first and third person) and the landing dip.
    return {bob:!reduce,sensitivity:1,smoothing:reduce?'off':'light',instant:reduce,effects:!reduce};
  }
  function loadComfort() {
    const d=comfortDefaults();
    const bob=storedSetting(SETTING.bob), smooth=storedSetting(SETTING.smoothing), instant=storedSetting(SETTING.instant);
    const effects=storedSetting(SETTING.effects);
    const sensitivity=parseFloat(storedSetting(SETTING.sensitivity));
    return {
      bob:bob==='on'?true:bob==='off'?false:d.bob,
      sensitivity:Number.isFinite(sensitivity)?clamp(sensitivity,.5,2):d.sensitivity,
      smoothing:smooth&&smooth in LOOK_SMOOTH?smooth:d.smoothing,
      instant:instant==='on'?true:instant==='off'?false:d.instant,
      effects:effects==='on'?true:effects==='off'?false:d.effects,
    };
  }

  // Index once, before resort-architecture releases the instance matrices. Expand
  // cell coverage by the maximum boom length, so one lookup covers the entire ray.
  // `trunk` marks a narrow round palm trunk: the lens travels around it instead of
  // collapsing the boom. Building geometry never uses this path.
  function addBox(bounds,structural=false,trunk=null) {
    const shape={bounds, padded:bounds.clone().expandByScalar(.15),structural,trunk};
    for(let x=cell(bounds.min.x-7);x<=cell(bounds.max.x+7);x++) {
      for(let z=cell(bounds.min.z-7);z<=cell(bounds.max.z+7);z++) {
        const id=key(x,z);
        if(!grid.has(id)) grid.set(id,[]);
        grid.get(id).push(shape);
      }
    }
  }
  // `walkable` lists explicit floors above ground level (stair treads, the Lagoon
  // Villa's upper floor and balcony). `poles` lists isolated street-lamp posts: like
  // palm trunks, the lens slides around them instead of popping the boom in and out.
  function indexWorld(batches,walkable=[],poles=[]) {
    grid.clear(); canopies.clear(); floors.length=doors.length=palms.length=0;
    for(const {min,max} of walkable) {
      floors.push({min:new T.Vector3(min.x,min.y,min.z),max:new T.Vector3(max.x,max.y,max.z),round:false});
    }
    for(const {x,z,r,top} of poles) {
      addBox(new T.Box3(new T.Vector3(x-r,0,z-r),new T.Vector3(x+r,top,z+r)),false,{x,z,r:r+LENS,bottom:0,top});
    }
    for(const {shape,mat,matrices} of batches.values()) {
      if(shape==='ball') {
        // Unit spheres scaled to their radius: keep the large canopies (r >= 1.5 m).
        for(const matrix of matrices) {
          const e=matrix.elements, r=Math.hypot(e[0],e[1],e[2]), ry=Math.hypot(e[4],e[5],e[6]);
          if(r<1.5) continue;
          const tree={x:e[12],y:e[13],z:e[14],r,ry};
          for(let x=cell(tree.x-r);x<=cell(tree.x+r);x++) {
            for(let z=cell(tree.z-r);z<=cell(tree.z+r);z++) {
              const id=key(x,z);
              if(!canopies.has(id)) canopies.set(id,[]);
              canopies.get(id).push(tree);
            }
          }
        }
        continue;
      }
      if(!['box','hip','column'].includes(shape) || cameraIgnore.has(mat)) continue;
      for(const matrix of matrices) {
        const bounds=(shape==='column'?round:unit).clone().applyMatrix4(matrix);
        const {min,max}=bounds;
        if(max.y<=.4) {
          if(max.y>0 && surfaces.has(mat) && max.x-min.x>.4 && max.z-min.z>.4) {
            floors.push({min,max,round:shape==='column'});
          }
          continue;
        }
        if(min.y>7 || (max.y-min.y<.18 && max.x-min.x<.5 && max.z-min.z<.5)) continue;
        // Thin batch boxes keep full protection: most are facade posts, mullions and
        // slats. Side whiskers and the gentle ease-out smooth passing a single post.
        addBox(bounds, max.y-min.y>1 && (max.x-min.x>1 || max.z-min.z>1));
      }
    }
  }
  // Highest floor under (x, z) that a guest whose feet are at `y` can stand on: at
  // most STEP above them (a stair tread), never a floor overhead.
  const STEP=.45;
  function groundAt(x,z,y=0) {
    let height=0; // The lawn is level; the pool cut-out is excluded by resort-walk.
    for(let i=0;i<floors.length;i++) {
      const {min,max,round}=floors[i];
      if(height>=max.y || max.y>y+STEP || x<min.x || x>max.x || z<min.z || z>max.z) continue;
      if(round && ((2*x-min.x-max.x)/(max.x-min.x))**2+((2*z-min.z-max.z)/(max.z-min.z))**2>1) continue;
      height=max.y;
    }
    return height;
  }
  function nearby(x,z) {return grid.get(key(cell(x),cell(z))) || empty;}
  // Lowest ceiling above a guest standing at `y` (anything starting more than 1.5 m
  // above their feet, and never lower than the original 1.8 m ground threshold).
  function headroom(x,z,y=0) {
    const shapes=nearby(x,z), above=Math.max(1.8,y+1.5);
    let ceiling=Infinity;
    for(let i=0;i<shapes.length;i++) {
      const {min,max}=shapes[i].bounds;
      if(min.y>above && x>min.x-.24 && x<max.x+.24 && z>min.z-.24 && z<max.z+.24) ceiling=Math.min(ceiling,min.y);
    }
    return ceiling;
  }
  function indexEntities(scene) {
    for(const el of scene.querySelectorAll('[door-interaction]')) {
      const width=el.components['door-interaction'].data.width;
      doors.push({el, local:new T.Box3(new T.Vector3(-.14,-.12,-.19),new T.Vector3(width+.14,2.65,.19))});
    }
    for(const el of scene.querySelectorAll('[data-model="palm"],[data-model="umbrella"],[facility-info]')) {
      const p=el.object3D.position, tree=el.dataset.model==='palm', shade=el.dataset.model==='umbrella';
      const r=tree ? .32 : shade ? 1.75 : .5;
      const bottom=shade ? 2 : p.y-.75, top=tree ? 6 : shade ? 2.78 : p.y+.75;
      // Generated trunk radius is 0.27 m at the base (tools/build-models.js), scaled per placement.
      const trunk=tree ? {x:p.x,z:p.z,r:.3*el.object3D.scale.x+LENS,bottom,top} : null;
      if(tree) palms.push({el,x:p.x,z:p.z,r:.3*el.object3D.scale.x,fade:1,materials:null});
      addBox(new T.Box3(new T.Vector3(p.x-r,bottom,p.z-r),new T.Vector3(p.x+r,top,p.z+r)),false,trunk);
    }
  }
  // Swept near-plane approximation, no raycasts against the rendered resort meshes.
  // Interaction mode tests structural line of sight and is unchanged. Camera mode
  // ignores palm trunks (see avoidTrunks) and, when the guest's focus point brushes
  // an obstacle's padding, tests that obstacle's true faces instead of collapsing
  // the boom to zero.
  const localRay=new T.Ray(), inverse=new T.Matrix4();
  function clearance(origin,delta,interaction=false,ignore=null) {
    let limit=delta.length();
    ray.set(origin,direction.copy(delta).normalize());
    const shapes=nearby(origin.x,origin.z);
    for(let i=0;i<shapes.length;i++) {
      const shape=shapes[i];
      if(interaction ? !shape.structural : shape.trunk) continue;
      let box=interaction?shape.bounds:shape.padded;
      if(box.containsPoint(origin)) {
        if(interaction) return 0;
        if(shape.bounds.containsPoint(origin)) continue;
        box=shape.bounds;
      }
      if(ray.intersectBox(box,hit)) limit=Math.min(limit,origin.distanceTo(hit));
    }
    for(let i=0;i<doors.length;i++) {
      const {el,local}=doors[i];
      if(el===ignore) continue;
      el.object3D.updateMatrix();
      localRay.copy(ray).applyMatrix4(inverse.copy(el.object3D.matrix).invert());
      if(local.containsPoint(localRay.origin)) {
        if(interaction) return 0;
        continue;
      }
      if(localRay.intersectBox(local,hit)) limit=Math.min(limit,localRay.origin.distanceTo(hit));
    }
    return Math.max(0,limit-.015);
  }
  // Push a lens point radially out of any palm trunk it has entered. Trunks are
  // narrow, so the guest may pass behind one briefly, but the lens never enters it.
  function avoidTrunks(point) {
    const shapes=nearby(point.x,point.z);
    for(let pass=0;pass<2;pass++) {
      let moved=false;
      for(let i=0;i<shapes.length;i++) {
        const t=shapes[i].trunk;
        if(!t || point.y<t.bottom || point.y>t.top) continue;
        const dx=point.x-t.x, dz=point.z-t.z, d=Math.hypot(dx,dz);
        if(d>=t.r) continue;
        const ux=d>1e-4?dx/d:1, uz=d>1e-4?dz/d:0;
        point.x=t.x+ux*t.r; point.z=t.z+uz*t.r;
        moved=true;
      }
      if(!moved) break;
    }
    return point;
  }
  // Occluder fading: a palm right beside the lens, or standing between the lens
  // and the guest, fades to OCCLUDED opacity instead of filling the frame or
  // hiding the guest. Each palm parses its own GLB materials, so fading one never
  // affects another. Shadows are unaffected.
  const OCCLUDED=.25;
  function setFade(palm,fade) {
    if(!palm.materials) {
      if(!palm.el.getObject3D('mesh')) return;
      const seen=new Set();
      palm.el.object3D.traverse(node=>{
        if(node.isMesh) for(const m of [].concat(node.material)) seen.add(m);
      });
      palm.materials=[...seen].map(m=>({m,opacity:m.opacity,transparent:m.transparent,depthWrite:m.depthWrite}));
      // A faded palm draws in one pass (no second, flipped program for its double-sided fronds).
      for(const m of seen) m.forceSinglePass=true;
    }
    const faded=fade<.995;
    palm.fade=faded?fade:1;
    for(const {m,opacity,transparent,depthWrite} of palm.materials) {
      if(m.transparent!==(faded||transparent)) {m.transparent=faded||transparent; m.needsUpdate=true;}
      m.opacity=opacity*palm.fade;
      m.depthWrite=faded?false:depthWrite;
    }
  }
  function fadeOccluders(lens,guest,dt,snap,active) {
    const gx=guest.x-lens.x, gz=guest.z-lens.z, length=gx*gx+gz*gz||1;
    for(let i=0;i<palms.length;i++) {
      const palm=palms[i];
      let target=1;
      if(active) {
        const cx=palm.x-lens.x, cz=palm.z-lens.z;
        const t=clamp((cx*gx+cz*gz)/length,0,1);
        const between=Math.hypot(cx-gx*t,cz-gz*t)-palm.r;
        const beside=Math.hypot(cx,cz)-palm.r;
        // Closer trunks fade further: one almost touching the lens is nearly invisible.
        if(beside<.9) target=.03+(OCCLUDED-.03)*smooth(beside,.3,.9);
        else if(t>0 && t<1 && between<.12) target=OCCLUDED;
      }
      approach(palm,target,dt,snap);
    }
  }
  // Ease a palm's opacity toward its target: fade out quickly, restore gently.
  function approach(palm,target,dt,snap) {
    if(Math.abs(target-palm.fade)<.004) return;
    const rate=target<palm.fade?10:5;
    let fade=snap?target:palm.fade+(target-palm.fade)*(1-Math.exp(-rate*dt));
    if(Math.abs(fade-target)<.004) fade=target;
    setFade(palm,fade);
  }
  // Palm crown geometry, measured once from the loaded model: the trunk top and
  // the frond spread. tools/build-models.js builds a 7.3 m trunk (crown ~7.18 m).
  const crownBox=new T.Box3();
  function crown(palm) {
    if(palm.crown) return palm.crown;
    if(!palm.el.getObject3D('mesh')) return null;
    const o=palm.el.object3D, s=o.scale.y;
    crownBox.setFromObject(o);
    palm.crown={x:(crownBox.min.x+crownBox.max.x)/2,y:o.position.y+7.18*s,z:(crownBox.min.z+crownBox.max.z)/2,
      core:.9*s,spread:.85*Math.max(crownBox.max.x-crownBox.min.x,crownBox.max.z-crownBox.min.z)/2};
    return palm.crown;
  }
  // Drone lens: a palm whose fronds surround the lens, or whose trunk is right
  // beside it, fades like the chase camera's occluders; all others restore.
  function fadePalms(point,dt,snap) {
    for(let i=0;i<palms.length;i++) {
      const palm=palms[i], c=crown(palm);
      let target=1;
      if(c) {
        const d=Math.hypot(point.x-c.x,(point.y-c.y)*1.4,point.z-c.z);
        if(d<c.spread) target=.03+(OCCLUDED-.03)*smooth(d,c.core+.3,c.spread);
        else if(point.y<c.y) {
          const beside=Math.hypot(point.x-palm.x,point.z-palm.z)-palm.r;
          if(beside<.9) target=.03+(OCCLUDED-.03)*smooth(beside,.3,.9);
        }
      }
      approach(palm,target,dt,snap);
    }
  }
  // Drone body: the deepest overlap (metres) of a sphere with the indexed
  // structures (true faces, palm trunks and lamp posts included), door leaves,
  // boundary-tree canopies and palm crown cores. 0 means clear.
  const droneLocal=new T.Vector3(), droneInverse=new T.Matrix4();
  function sphereBox(p,r,min,max) {
    const x=clamp(p.x,min.x,max.x), y=clamp(p.y,min.y,max.y), z=clamp(p.z,min.z,max.z);
    const dx=p.x-x, dy=p.y-y, dz=p.z-z, d2=dx*dx+dy*dy+dz*dz;
    if(d2>=r*r) return 0;
    if(d2>1e-12) return r-Math.sqrt(d2);
    return r+Math.min(p.x-min.x,max.x-p.x,p.y-min.y,max.y-p.y,p.z-min.z,max.z-p.z);
  }
  function solidDepth(p,r) {
    let depth=0;
    const shapes=nearby(p.x,p.z);
    for(let i=0;i<shapes.length;i++) {
      const {min,max}=shapes[i].bounds;
      if(p.y-r<max.y && p.y+r>min.y) depth=Math.max(depth,sphereBox(p,r,min,max));
    }
    for(let i=0;i<doors.length;i++) {
      const {el,local}=doors[i];
      el.object3D.updateMatrix();
      droneLocal.copy(p).applyMatrix4(droneInverse.copy(el.object3D.matrix).invert());
      depth=Math.max(depth,sphereBox(droneLocal,r,local.min,local.max));
    }
    for(const tree of canopies.get(key(cell(p.x),cell(p.z))) || empty) {
      // Squashed spheres: measure in the canopy's unit space, back in metres.
      const d=Math.hypot(p.x-tree.x,(p.y-tree.y)*tree.r/tree.ry,p.z-tree.z);
      if(d<tree.r+r) depth=Math.max(depth,tree.r+r-d);
    }
    for(let i=0;i<palms.length;i++) {
      const c=crown(palms[i]);
      if(!c) continue;
      const d=Math.hypot(p.x-c.x,p.y-c.y,p.z-c.z);
      if(d<c.core+r) depth=Math.max(depth,c.core+r-d);
    }
    return depth;
  }

  A.registerComponent('guest-motion',{
    init() {
      this.phase=0;
      this.state='Idle';
      this.el.addEventListener('model-loaded',({detail})=>{
        const model=detail.model;
        this.mixer=new T.AnimationMixer(model);
        this.actions={};
        for(const clip of model.animations) this.actions[clip.name]=this.mixer.clipAction(clip).play();
        this.actions.Walk.paused=this.actions.Run.paused=true;
        this.move(0,0,0,true);
      },{once:true});
    },
    move(dt,distance,speed,reset=false) {
      if(!this.mixer) return;
      const {Idle,Walk,Run}=this.actions;
      this.state=speed<.05?'Idle':speed>2.6?'Run':'Walk';
      // v4.9.5: the run cycle blends in above the 2 m/s Normal pace (1.85 before).
      const moving=clamp(speed/.42,0,1), run=T.MathUtils.smoothstep(speed,2.05,3.45);
      const weight=reset?1:1-Math.exp(-dt*23);
      Walk.weight+=(moving*(1-run)-Walk.weight)*weight;
      Run.weight+=(moving*run-Run.weight)*weight;
      Idle.weight=Math.max(0,1-Walk.weight-Run.weight);
      // The authored cycles advance 1.52 and 2.64 metres. Drive phase from accepted
      // travel, not input time, so hitting a wall cannot keep the feet marching.
      // Above a 4.5 m/s run (Fast and Fastest paces) the stride lengthens instead of
      // the cadence rising, so the legs never flicker.
      this.phase=(this.phase+distance/((1.52+1.12*run)*Math.max(1,speed/4.5)))%1;
      Walk.time=this.phase*Walk.getClip().duration;
      Run.time=this.phase*Run.getClip().duration;
      this.mixer.update(dt);
    },
    remove() {this.mixer?.stopAllAction();}
  });

  class GuestCamera {
    constructor(rig) {
      this.rig=rig;
      this.cameraEl=rig.querySelector('#camera');
      this.camera=this.cameraEl.object3D;
      this.guest=rig.querySelector('#guest');
      this.first=false;
      this.zoom=this.distance=ZOOM.base;
      this.arm=0;
      this.yaw=this.pitch=0;
      this.turn=0;            // automatic realignment rate, rad/s
      this.manual=Infinity;   // seconds since the last mouse look, drag or swipe
      this.lift=0;            // 0 = shoulder height, 1 = eye height in very tight spaces
      this.run=0;             // 0 = walking pace or slower, 1 = sprinting (smoothed)
      this.shown=true;
      this.locked=false;      // desktop free mouse look (pointer lock)
      this.unlockedAt=-Infinity;
      this.origin=new T.Vector3();
      this.offset=new T.Vector3();
      this.probe=new T.Vector3();
      this.focus=new T.Vector3();
      this.focusY=0;
      this.lens=new T.Vector3();
      this.slip=new T.Vector3();
      this.target=new T.Vector3();
      this.span=new T.Vector3();
      this.drag=null;
      // The drone controller while drone mode owns the view (js/drone.js), else null.
      // Look, drag, swipe and wheel input is forwarded to it; the guest camera's own
      // state is left untouched so the previous perspective returns exactly.
      this.drone=null;
      // First person: spring eye base (world y of the eye), camera bob, idle sway,
      // smoothed look targets, and the eased V transition (start pose in rig space).
      this.eyeY=0;
      this.eyeV=0;
      this.dipY=0;
      this.dipV=0;
      const comfort=loadComfort();
      this.bob=comfort.bob;
      this.sensitivity=comfort.sensitivity;
      this.smoothing=comfort.smoothing;
      this.instantSwitch=comfort.instant;
      this.effects=comfort.effects;
      this.bobPhase=this.bobAmp=0;
      this.idlePhase=0;
      this.blend=1;
      this.from=new T.Vector3();
      this.fromPitch=0;
      this.fromFov=FOV.third;
      this.eye=new T.Vector3();
      this.fromWorld=new T.Vector3();
      this.toWorld=new T.Vector3();
      this.blendDelta=new T.Vector3();
      this.aimOrigin=new T.Vector3();
      this.aimDirection=new T.Vector3();
      this.yawTarget=this.pitchTarget=0;
      this.appliedYaw=this.appliedPitch=0;
      const scene=rig.sceneEl;
      this.events=new AbortController();
      const signal=this.events.signal;
      // Functional comfort controls (Tour guide → Comfort).
      this.controls={
        bob:document.getElementById('camera-bob'),
        sensitivity:document.getElementById('look-sensitivity'),
        sensitivityOut:document.getElementById('look-sensitivity-value'),
        smoothing:document.getElementById('look-smoothing'),
        instant:document.getElementById('camera-instant'),
        effects:document.getElementById('camera-effects'),
        reset:document.getElementById('comfort-reset'),
      };
      const c=this.controls;
      if(c.bob) c.bob.addEventListener('change',()=>this.setBob(c.bob.checked),{signal});
      if(c.sensitivity) c.sensitivity.addEventListener('input',()=>this.setSensitivity(c.sensitivity.value),{signal});
      if(c.smoothing) c.smoothing.addEventListener('change',()=>this.setSmoothing(c.smoothing.value),{signal});
      if(c.instant) c.instant.addEventListener('change',()=>this.setInstantSwitch(c.instant.checked),{signal});
      if(c.effects) c.effects.addEventListener('change',()=>this.setEffects(c.effects.checked),{signal});
      if(c.reset) c.reset.addEventListener('click',()=>this.resetComfort(),{signal});
      const motion=window.matchMedia?.('(prefers-reduced-motion: reduce)');
      if(motion) {
        const follow=()=>this.applyReducedMotion();
        motion.addEventListener?.('change',follow,{signal});
      }
      this.syncComfortUI();
      const listen=(name,fn)=>scene.addEventListener(name,fn,{signal,passive:false});
      listen('pointerdown',e=>{
        if(this.locked || this.drag || e.button!==0 || R.ui.blocked() || e.target!==scene.canvas) return;
        this.drag={id:e.pointerId,x:e.clientX,y:e.clientY,travel:0,type:e.pointerType};
        try {scene.canvas.setPointerCapture(e.pointerId);} catch {/* pointer already released */}
      });
      listen('pointermove',e=>{
        const drag=this.drag;
        if(!drag || e.pointerId!==drag.id || R.ui.blocked()) return;
        const dx=e.clientX-drag.x, dy=e.clientY-drag.y;
        drag.travel+=Math.abs(dx)+Math.abs(dy);
        this.look(dx,dy,e.pointerType==='touch' ? TOUCH_GAIN : DRAG_GAIN);
        drag.x=e.clientX; drag.y=e.clientY;
      });
      const release=e=>{
        const drag=this.drag;
        if(e.pointerId!==drag?.id) return;
        this.drag=null;
        // A plain mouse click on open scenery (not a marker, door or board) starts
        // free mouse look. Dragging keeps working as before for casual visitors.
        // v4.9.6: nor does a click on a seat, station or switch the guest can use.
        if(e.type==='pointerup' && drag.type==='mouse' && drag.travel<6 && !this.hovering() &&
          !R.interactions?.objectAt?.(e.clientX,e.clientY)) this.requestLook();
      };
      listen('pointerup',release); listen('pointercancel',release); listen('lostpointercapture',release);
      listen('wheel',e=>{
        // Drone zoom. Ctrl descends in drone mode, so Ctrl+wheel must not zoom the page.
        if(this.drone) {e.preventDefault(); if(!R.ui.blocked()) this.drone.zoomBy(Math.sign(e.deltaY)); return;}
        if(this.first || R.ui.blocked() || e.ctrlKey) return;
        e.preventDefault();
        this.zoom=clamp(this.zoom+Math.sign(e.deltaY)*.4,ZOOM.min,ZOOM.max);
      });
      // While the pointer is locked, mouse motion turns the camera and no click or
      // hover reaches the 3D cursor (its ray would otherwise freeze on one pixel).
      // In first person the 3D cursor follows the centre reticle instead, and a left
      // click selects whatever the reticle is on.
      const swallow=e=>{
        if(!this.locked) return;
        if(e.type==='mousemove') this.look(e.movementX||0,e.movementY||0,MOUSE_GAIN);
        if(e.type==='mousedown' && e.button===0 && this.first && !this.drone) this.pick();
        e.stopPropagation();
      };
      for(const type of ['mousemove','mousedown','mouseup','click','dblclick','pointerdown','pointermove','pointerup','contextmenu']) {
        window.addEventListener(type,swallow,{capture:true,signal});
      }
      document.addEventListener('pointerlockchange',()=>{
        const locked=document.pointerLockElement===scene.canvas;
        if(locked===this.locked) return;
        this.locked=locked;
        document.body.classList.toggle('mouse-look',locked);
        document.body.classList.remove('aim-hover');
        if(locked) {
          this.drag=null;
          if(this.first && !this.drone) this.aim(); else this.park();
          R.ui.toast(this.first && !this.drone?'Mouse look on · Click to select · Esc releases the cursor':'Mouse look on · Esc releases the cursor');
        } else this.unlockedAt=performance.now();
      },{signal});
      // Esc only releases the cursor; it must not also leave the tour.
      window.addEventListener('keydown',e=>{
        if(e.key!=='Escape' || !(this.locked || performance.now()-this.unlockedAt<350)) return;
        e.stopImmediatePropagation();
        e.preventDefault();
        this.release();
      },{capture:true,signal});
      scene.addEventListener('loaded',()=>indexEntities(scene),{once:true});
    }
    // Shared by mouse look, mouse drag and touch swipe. Any manual input suspends
    // automatic realignment for ORBIT_HOLD and pitch levelling for LEVEL_HOLD.
    // Third person stays direct as before; first person moves target orientation
    // immediately and eases the rendered look toward it in smoothLook().
    look(dx,dy,gain) {
      if(!dx && !dy) return;
      if(this.drone) {this.drone.look(dx,dy,gain*this.sensitivity); return;}
      this.manual=0; this.turn=0;
      const g=gain*this.sensitivity;
      const [low,high]=this.first?LOOK_RANGE.first:LOOK_RANGE.third;
      if(this.first) {
        this.yawTarget-=dx*g;
        this.pitchTarget=clamp(this.pitchTarget-dy*g,low,high);
      } else {
        this.yaw-=dx*g;
        this.pitch=clamp(this.pitch-dy*g,low,high);
        this.yawTarget=this.appliedYaw=this.yaw;
        this.pitchTarget=this.appliedPitch=this.pitch;
      }
    }
    // Ease the rendered first-person orientation toward its target. Direct writes to
    // yaw/pitch (teleports, tests or tooling) are detected and become the new target.
    smoothLook(dt) {
      if(this.yaw!==this.appliedYaw) {this.yawTarget=this.yaw; this.appliedYaw=this.yaw;}
      if(this.pitch!==this.appliedPitch) {this.pitchTarget=this.pitch; this.appliedPitch=this.pitch;}
      if(!this.first) return;
      const rate=LOOK_SMOOTH[this.smoothing]||0;
      if(!rate || dt<=0) {this.yaw=this.yawTarget; this.pitch=this.pitchTarget;}
      else {
        const k=1-Math.exp(-rate*dt);
        this.yaw+=(this.yawTarget-this.yaw)*k;
        this.pitch+=(this.pitchTarget-this.pitch)*k;
        if(Math.abs(this.yawTarget-this.yaw)<1e-5) this.yaw=this.yawTarget;
        if(Math.abs(this.pitchTarget-this.pitch)<1e-5) this.pitch=this.pitchTarget;
      }
      const [low,high]=LOOK_RANGE.first;
      this.pitch=clamp(this.pitch,low,high);
      this.appliedYaw=this.yaw; this.appliedPitch=this.pitch;
    }
    syncComfortUI() {
      const c=this.controls; if(!c) return;
      if(c.bob) c.bob.checked=this.bob;
      if(c.smoothing) c.smoothing.value=this.smoothing;
      if(c.sensitivity) c.sensitivity.value=String(this.sensitivity);
      if(c.sensitivityOut) c.sensitivityOut.textContent=this.sensitivity.toFixed(1)+'×';
      if(c.instant) c.instant.checked=this.instantSwitch;
      if(c.effects) c.effects.checked=this.effects;
    }
    setBob(on,persist=true) {
      this.bob=Boolean(on);
      if(persist) storeSetting(SETTING.bob,this.bob?'on':'off');
      this.syncComfortUI();
    }
    setSensitivity(value,persist=true) {
      const n=parseFloat(value);
      this.sensitivity=Math.round(clamp(Number.isFinite(n)?n:1,.5,2)*10)/10;
      if(persist) storeSetting(SETTING.sensitivity,String(this.sensitivity));
      this.syncComfortUI();
    }
    setSmoothing(mode,persist=true) {
      if(!(mode in LOOK_SMOOTH)) return;
      this.smoothing=mode;
      if(persist) storeSetting(SETTING.smoothing,mode);
      this.syncComfortUI();
    }
    setInstantSwitch(on,persist=true) {
      this.instantSwitch=Boolean(on);
      if(persist) storeSetting(SETTING.instant,this.instantSwitch?'on':'off');
      this.syncComfortUI();
    }
    // Sprint view widening (FOV and third-person pull-back) and the landing dip.
    setEffects(on,persist=true) {
      this.effects=Boolean(on);
      if(persist) storeSetting(SETTING.effects,this.effects?'on':'off');
      this.syncComfortUI();
    }
    // Back to the OS-aware defaults and forget saved overrides.
    resetComfort() {
      for(const key of Object.values(SETTING)) clearSetting(key);
      this.applyReducedMotion();
    }
    // Apply the current reduced-motion defaults to every setting the visitor has
    // not explicitly overridden.
    applyReducedMotion() {
      const d=comfortDefaults();
      if(storedSetting(SETTING.bob)===null) this.bob=d.bob;
      if(storedSetting(SETTING.sensitivity)===null) this.sensitivity=d.sensitivity;
      if(storedSetting(SETTING.smoothing)===null) this.smoothing=d.smoothing;
      if(storedSetting(SETTING.instant)===null) this.instantSwitch=d.instant;
      if(storedSetting(SETTING.effects)===null) this.effects=d.effects;
      this.syncComfortUI();
    }
    cursorEl() {return this.rig.sceneEl.querySelector('[cursor]');}
    // Park the 3D cursor ray in the sky so no hover state or tooltip lingers.
    park() {
      this.cursorEl()?.setAttribute('raycaster',{origin:{x:0,y:9999,z:0},direction:{x:0,y:1,z:0}});
    }
    // First-person mouse look: cast the 3D cursor ray through the centre reticle.
    aim() {
      const cursor=this.cursorEl(), lens=this.cameraEl.getObject3D('camera');
      if(!cursor || !lens) return;
      lens.updateWorldMatrix(true,false);
      const o=lens.getWorldPosition(this.aimOrigin), d=lens.getWorldDirection(this.aimDirection);
      cursor.setAttribute('raycaster',{origin:{x:o.x,y:o.y,z:o.z},direction:{x:d.x,y:d.y,z:d.z}});
    }
    // Select the object under the reticle. Range, line-of-sight and facing rules are
    // the usual ones in interactions.js ('resort-interact').
    pick() {
      const raycaster=this.cursorEl()?.components.raycaster;
      if(!raycaster || R.ui.blocked()) return;
      this.aim();
      raycaster.checkIntersections?.();
      const target=raycaster.intersectedEls?.map(el=>el.closest?.('.interactive')).find(Boolean);
      target?.components['interactive-object']?.onClick();
    }
    hovering() {
      return Boolean(this.rig.sceneEl.querySelector('[cursor]')?.components.cursor?.intersectedEl?.closest?.('.interactive'));
    }
    requestLook() {
      const canvas=this.rig.sceneEl.canvas;
      if(this.locked || !canvas?.requestPointerLock || R.ui.blocked()) return;
      try {canvas.requestPointerLock()?.catch?.(()=>{});} catch {/* unsupported: drag look still works */}
    }
    release() {
      if(this.locked && document.pointerLockElement) document.exitPointerLock();
    }
    // Release the cursor whenever the visitor needs it for an information panel or dialog.
    checkLock() {
      if(this.locked && (R.ui.blocked() || !document.getElementById('info-panel').hidden)) this.release();
    }
    reset(view) {
      this.yaw=this.yawTarget=this.appliedYaw=view.yaw||0;
      this.pitch=this.pitchTarget=this.appliedPitch=view.pitch||0;
      this.turn=0;
      this.run=0;
      this.manual=Infinity;
      this.bobAmp=this.bobPhase=this.idlePhase=0;
      this.eyeY=0; this.eyeV=0; this.dipY=0; this.dipV=0; this.blend=1;
      this.guest.object3D.rotation.set(0,this.yaw,0);
      this.update(0,true);
    }
    // GTA-style chase. Two terms swing the orbit yaw while the guest travels:
    //  - drag: sideways travel turns the camera as if the lens were towed, so turns
    //    read immediately and the guest never leaves the frame;
    //  - heading: forward-ish travel settles the lens behind the guest's facing.
    // Travel toward the lens contributes neither, so walking back never spins the
    // camera. Manual look suspends both for ORBIT_HOLD, then they fade back in.
    follow(dt,speed,vx,vz) {
      this.manual=this.drag?0:this.manual+dt;
      const s=Math.sin(this.yaw), c=Math.cos(this.yaw);
      const lateral=vx*c-vz*s;                        // + = travelling to the lens's right
      const towed=-DRAG*lateral/Math.max(this.distance,1.5);
      const diff=wrap(this.guest.object3D.rotation.y-this.yaw);
      // The towed term already scales with speed; heading adds only a little more
      // at a sprint, so faster travel turns faster in rad/s along a wider arc.
      const pace=smooth(speed,.15,1.2)*(.16+.06*smooth(speed,1.6,4));
      const behind=smooth(Math.cos(diff),-.5,.3);
      const resume=smooth(this.manual,ORBIT_HOLD,ORBIT_HOLD+RESUME);
      const target=(towed+pace*Math.sin(diff)*behind)*resume;
      this.turn+=(target-this.turn)*(1-Math.exp(-6*dt));
      let step=this.turn*dt;
      if(step*diff>0 && Math.abs(step)>Math.abs(diff)) step=diff;
      this.yaw+=step;
      // Pitch: after a longer pause in manual look, travelling gently re-levels the view.
      const level=smooth(this.manual,LEVEL_HOLD,LEVEL_HOLD+1)*smooth(speed,.6,2);
      this.pitch+=(LEVEL_PITCH-this.pitch)*level*(1-Math.exp(-.9*dt));
    }
    // V / the eye button. The guest's position and heading never change. The view
    // direction is kept too: the chase lens looks TILT below its orbit pitch, so the
    // pitch is converted. The camera then eases from its current pose to the new one
    // over SWITCH seconds (`instant` cuts, e.g. for preview captures).
    setFirst(first,instant=false) {
      const feet=this.rig.object3D.position;
      if(first!==this.first) {
        const lens=this.cameraEl.getObject3D('camera');
        this.from.copy(this.camera.position);
        this.fromPitch=this.camera.rotation.x;
        this.fromFov=lens?lens.fov:(first?FOV.third:FOV.first);
        const [low,high]=first?LOOK_RANGE.first:LOOK_RANGE.third;
        this.pitch=clamp(this.pitch+(first?-TILT:TILT),low,high);
        this.yawTarget=this.appliedYaw=this.yaw;
        this.pitchTarget=this.appliedPitch=this.pitch;
        this.blend=(instant||this.instantSwitch)?1:0;
      }
      this.first=first;
      this.turn=0;
      this.eyeY=feet.y;
      this.eyeV=0;
      this.dipY=0;
      this.dipV=0;
      this.bobAmp=0;
      this.bobPhase=0;
      this.idlePhase=0;
      if(!first) {
        // The chase focus restarts at the guest (it is not updated in first person).
        this.focus.set(feet.x,0,feet.z);
        this.focusY=feet.y;
        this.slip.set(0,0,0);
      }
      document.body.classList.toggle('first-view',first);
      if(this.locked) {if(first) this.aim(); else this.park();}
      this.update(0,instant);
      const button=document.getElementById('perspective');
      button.setAttribute('aria-pressed',String(first));
      button.querySelector('span').textContent=first?'First person':'Third person';
    }
    // Vertical field of view. Portrait screens widen third person until the
    // horizontal view reaches FOV.minWide, so phones still show the resort around
    // the guest. Sprinting opens the view slightly in both perspectives: +4° in
    // third person, and +3.5° in first person while running forward. The Camera
    // effects comfort setting turns the sprint widening off.
    fov(dt,snap) {
      const lens=this.cameraEl.getObject3D('camera');
      if(!lens) return;
      const sprint=this.effects?this.run:0;
      let fov=FOV.first+FOV.sprintFirst*sprint;
      if(!this.first) {
        const deg=T.MathUtils.degToRad, wide=Math.tan(deg(FOV.minWide)/2);
        fov=FOV.third;
        if(Math.tan(deg(fov)/2)*lens.aspect<wide) fov=Math.min(FOV.max,T.MathUtils.radToDeg(2*Math.atan(wide/lens.aspect)));
        fov+=FOV.sprint*sprint;
      }
      // During a perspective switch the field of view follows the same eased blend.
      const next=snap?fov:this.blend<1?this.fromFov+(fov-this.fromFov)*smooth(this.blend,0,1):
        lens.fov+(fov-lens.fov)*(1-Math.exp(-6*dt));
      if(Math.abs(next-lens.fov)>1e-4) {lens.fov=next; lens.updateProjectionMatrix();}
    }
    // `#camera` stays a child of `#camera-rig`; its local position is derived each
    // frame from a world-space lens point so lag and obstacle handling stay exact.
    // vx/vz are the guest's accepted travel velocity in world space.
    update(dt,snap=false,speed=0,vx=0,vz=0) {
      // The drone camera is rendering: keep the guest visible from the air and leave
      // the lens, field of view and palm fading to the drone until it hands back.
      if(this.drone) {this.guest.object3D.visible=true; return;}
      const feet=this.rig.object3D.position;
      const camera=this.camera;
      // Running blends in above the Normal walking pace (2 m/s) and is complete at the
      // Shift run (4 m/s); first person needs a little more speed (v4.9.5: third person
      // started at 1.9 m/s, under the new Normal pace).
      const targetRun=smooth(speed,...(this.first?[2.3,3.9]:[2.1,3.6]));
      this.run=snap?targetRun:this.run+(targetRun-this.run)*(1-Math.exp(-3*dt));
      const blending=this.blend<1;
      if(snap) this.blend=1;
      else if(blending) this.blend=Math.min(1,this.blend+dt/SWITCH);
      // The frame that completes a perspective switch lands exactly on the new lens.
      this.fov(dt,snap || (blending && this.blend>=1));
      if(this.first) {
        this.turn=0;
        this.view(dt,snap,speed);
        fadeOccluders(feet,feet,dt,snap,false);
        this.settle(false);
        return;
      }
      if(!snap) this.follow(dt,speed,vx,vz);
      const pitch=this.pitch-TILT;
      camera.rotation.set(pitch,this.yaw,0,'YXZ');
      this.distance+=(this.zoom+ZOOM.sprint*(this.effects?this.run:0)-this.distance)*(snap?1:1-Math.exp(-9*dt));
      // Vertical: follow floors and steps smoothly; follow only a third of a hop so
      // jumps read on screen instead of bouncing the whole view.
      const floor=groundAt(feet.x,feet.z,feet.y);
      const height=feet.y>floor+.002 ? floor+(feet.y-floor)*.3 : feet.y;
      this.focusY=snap?height:this.focusY+(height-this.focusY)*(1-Math.exp(-10*dt));
      // Subtle, bounded horizontal follow so starts and stops read as a camera
      // operator, not a rigid mount. The rig still carries the camera every frame.
      const focus=this.focus;
      if(snap) focus.set(feet.x,0,feet.z);
      else {
        const k=1-Math.exp(-FOLLOW_RATE*dt);
        focus.x+=(feet.x-focus.x)*k;
        focus.z+=(feet.z-focus.z)*k;
        const lx=focus.x-feet.x, lz=focus.z-feet.z, lag=Math.hypot(lx,lz);
        if(lag>MAX_LAG) {focus.x=feet.x+lx*MAX_LAG/lag; focus.z=feet.z+lz*MAX_LAG/lag;}
      }
      const origin=this.origin.set(focus.x,this.focusY+PIVOT,focus.z);
      // The shoulder offset narrows on portrait screens and in close, so the guest stays central.
      const aspect=this.cameraEl.getObject3D('camera')?.aspect || 1.6;
      const shoulder=SHOULDER*clamp(aspect/1.5,.3,1)*clamp(this.distance/ZOOM.base,.6,1.2);
      const back=Math.cos(pitch)*this.distance;
      const s=Math.sin(this.yaw), c=Math.cos(this.yaw);
      const delta=this.offset.set(back*s+shoulder*c,-Math.sin(pitch)*this.distance,back*c-shoulder*s);
      const length=delta.length();
      // Hard limit: the direct boom never passes through a wall, roof or the ground.
      let allowed=clearance(origin,delta);
      if(delta.y<0) allowed=Math.min(allowed,Math.max(0,origin.y-this.focusY-.45)*length/-delta.y);
      // Soft limit: side whiskers see a corner or pillar before the boom reaches it,
      // so the lens starts closing in early instead of snapping at the last moment.
      let soft=length;
      for(const angle of [WHISKER,-WHISKER]) {
        const ca=Math.cos(angle), sa=Math.sin(angle);
        const probe=this.probe.set(delta.x*ca+delta.z*sa,delta.y,delta.z*ca-delta.x*sa);
        const hit=clearance(origin,probe);
        if(hit<length) soft=Math.min(soft,hit+(length-hit)*SOFT);
      }
      const wanted=Math.min(allowed,soft);
      // Close in quickly, open out gently (bounded speed): no zoom pops after an obstacle.
      if(snap) this.arm=wanted;
      else if(wanted<this.arm) this.arm+=(wanted-this.arm)*(1-Math.exp(-18*dt));
      else this.arm+=Math.min((wanted-this.arm)*(1-Math.exp(-3.5*dt)),2.5*dt);
      this.arm=Math.min(this.arm,allowed);
      const lens=this.lens.copy(delta).multiplyScalar(this.arm/length).add(origin);
      // Palm trunks: slide the lens around them rather than pinning it.
      const slip=avoidTrunks(this.target.copy(lens)).sub(lens);
      // Move clear quickly (also at sprint speed), then relax back gently.
      if(snap) this.slip.copy(slip);
      else this.slip.lerp(slip,1-Math.exp(-(slip.lengthSq()>this.slip.lengthSq()?40:14)*dt));
      // Easing smooths the path; the trunk boundary itself is a hard limit at any speed.
      const boom=this.target.copy(lens);
      avoidTrunks(lens.add(this.slip));
      // A slid lens must still respect walls and structures (only re-tested when it moved).
      let reach=this.arm;
      if(lens.distanceToSquared(boom)>1e-8) {
        const span=this.span.copy(lens).sub(origin);
        reach=span.length();
        const clear=reach>1e-4 ? clearance(origin,span) : reach;
        if(clear<reach) {lens.copy(origin).addScaledVector(span,clear/reach); reach=clear;}
      }
      // In very tight spaces rise smoothly toward eye height; never jump there.
      const close=clamp(1-reach/1.05,0,1);
      this.lift=snap?close:this.lift+(close-this.lift)*(1-Math.exp(-7*dt));
      lens.y+=(feet.y+R.navigation.EYE_HEIGHT-origin.y)*this.lift;
      // Hide the body only when the lens is inside it; hysteresis prevents flicker.
      if(snap) this.shown=reach>.95;
      else if(this.shown ? reach<.85 : reach>1.05) this.shown=!this.shown;
      fadeOccluders(lens,feet,dt,snap,true);
      camera.position.copy(lens).sub(feet);
      this.settle(this.shown);
    }
    // First-person eye: spring-damped eye height above the feet, a small forward
    // head offset, view-relative camera bob plus subtle idle breathing, and a level
    // horizon (yaw and pitch only, never roll).
    view(dt,snap,speed) {
      const feet=this.rig.object3D.position, camera=this.camera;
      const walk=this.rig.components['resort-walk'];
      const grounded=walk?walk.grounded:true;
      const impact=walk?.landing||0;
      if(walk) walk.landing=0;
      if(snap) {this.eyeY=feet.y; this.eyeV=0; this.dipY=0; this.dipV=0; this.bobAmp=0; this.idlePhase=0;}
      else if(dt>0) {
        // Critically damped springs, integrated in short substeps so they are stable
        // at any frame rate: stair treads, step-downs and jumps ease in and settle.
        const w=grounded?EYE_SPRING.ground:EYE_SPRING.air;
        const n=Math.max(1,Math.ceil(dt/(1/120))), h=dt/n;
        if(impact>1.2&&this.effects) this.dipV-=Math.min(DIP_MAX,impact*DIP_KICK);
        for(let i=0;i<n;i++) {
          const err=this.eyeY-feet.y;
          this.eyeV+=(-w*w*err-2*w*this.eyeV)*h;
          this.eyeY+=this.eyeV*h;
          // Landing dip returns to zero on its own.
          this.dipV+=(-DIP_SPRING*DIP_SPRING*this.dipY-2*DIP_SPRING*this.dipV)*h;
          this.dipY+=this.dipV*h;
        }
        // Bound the lag so a long fall cannot leave the eye far from the body.
        const lag=this.eyeY-feet.y;
        if(lag>EYE_LAG.high) {this.eyeY=feet.y+EYE_LAG.high; if(this.eyeV>0) this.eyeV=0;}
        else if(lag<EYE_LAG.low) {this.eyeY=feet.y+EYE_LAG.low; if(this.eyeV<0) this.eyeV=0;}
        if(Math.abs(this.dipY)<1e-5&&Math.abs(this.dipV)<1e-4) {this.dipY=0; this.dipV=0;}
      }
      // Bob amplitude fades in with walking pace and grows toward a run; the phase
      // advances with distance travelled, so it never runs while blocked by a wall.
      // At the Fast and Fastest paces the cadence holds at a 4.5 m/s run and the bob
      // softens, so quick travel stays comfortable.
      const wanted=this.bob&&grounded?smooth(speed,.25,1.3)*(BOB.walk+(BOB.run-BOB.walk)*this.run)*(1-.5*smooth(speed,5,10)):0;
      if(!snap&&dt>0) {
        const rate=wanted>this.bobAmp?6:9;
        this.bobAmp+=(wanted-this.bobAmp)*(1-Math.exp(-rate*dt));
        this.bobPhase=(this.bobPhase+Math.min(speed,4.5)*dt/(BOB.step+(BOB.stepRun-BOB.step)*this.run)*Math.PI)%(Math.PI*2);
        this.idlePhase=(this.idlePhase+dt*Math.PI*2*IDLE.rate)%(Math.PI*2);
      }
      const idle=this.bob&&grounded?1-smooth(speed,.06,.45):0;
      const rise=this.bobAmp*Math.cos(2*this.bobPhase)+idle*IDLE.rise*Math.sin(this.idlePhase);
      const sway=this.bobAmp*BOB.sway*Math.sin(this.bobPhase)+idle*IDLE.sway*Math.sin(this.idlePhase);
      const sin=Math.sin(this.yaw), cos=Math.cos(this.yaw);
      camera.rotation.set(this.pitch,this.yaw,0,'YXZ');
      // Forward is -Z of the yaw; sway runs along the right vector (cos, -sin).
      camera.position.set(
        -sin*EYE_FORWARD+cos*sway,
        this.eyeY-feet.y+R.navigation.EYE_HEIGHT+rise+this.dipY,
        -cos*EYE_FORWARD-sin*sway
      );
    }
    // Apply the eased perspective switch on top of the pose just computed (rig space),
    // keep the blended lens on the starting side of any obstacle it would cross, and
    // show the body only when the camera is clear of the guest's head.
    settle(shown) {
      const camera=this.camera;
      if(this.blend<1) {
        const t=smooth(this.blend,0,1);
        camera.position.lerpVectors(this.from,camera.position,t);
        camera.rotation.x=this.fromPitch+(camera.rotation.x-this.fromPitch)*t;
        const feet=this.rig.object3D.position;
        const fromW=this.fromWorld.copy(this.from).add(feet);
        const toW=this.toWorld.copy(camera.position).add(feet);
        const delta=this.blendDelta.copy(toW).sub(fromW), length=delta.length();
        if(length>1e-4) {
          const allowed=clearance(fromW,delta);
          if(allowed<length) camera.position.lerpVectors(this.from,camera.position,allowed/length);
        }
        const head=this.eye.set(0,R.navigation.EYE_HEIGHT,0);
        shown=camera.position.distanceTo(head)>.9&&(this.first||shown);
      }
      this.guest.object3D.visible=shown;
      if(this.first&&this.locked) this.aim();
    }
  }
  R.player={GuestCamera,indexWorld,groundAt,headroom,clearance,solidDepth,fadePalms};
})(window.Resort,window.AFRAME);
