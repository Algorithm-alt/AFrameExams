// Camera and guest presentation share the existing walk rig and its world coordinates.
(function (R,A) {
  'use strict';
  const T=A.THREE, clamp=T.MathUtils.clamp;
  const floors=[], grid=new Map(), doors=[], palms=[];
  const cell=x=>Math.floor(x/8);
  const key=(x,z)=>x*128+z;
  const unit=new T.Box3(new T.Vector3(-.5,-.5,-.5),new T.Vector3(.5,.5,.5));
  const round=new T.Box3(new T.Vector3(-1,-.5,-1),new T.Vector3(1,.5,1));
  const surfaces=new Set(['plaza','paving','path','asphalt','deck','stone','deckWood',
    'woodLight','marble','carpet','rubber','rug','fabricTeal']);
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
  const FOV={first:70,third:62,minWide:50,max:82,sprint:4}; // vertical degrees; portrait widens to minWide horizontal
  const DRAG=.7;           // share of the guest's sideways travel that swings the camera (1 = lens stays put)
  const WHISKER=.22;       // side probes (rad) that anticipate corners and pillars
  const SOFT=.45;          // fraction of a side-probe intrusion that is ignored
  const MOUSE_GAIN=.0022, DRAG_GAIN=.0035, TOUCH_GAIN=.006;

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
  function indexWorld(batches) {
    grid.clear(); floors.length=doors.length=palms.length=0;
    for(const {shape,mat,matrices} of batches.values()) {
      if(!['box','hip','column'].includes(shape) || mat==='grass' || mat==='field') continue;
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
  function groundAt(x,z) {
    let height=0; // The lawn is level; the pool cut-out is excluded by resort-walk.
    for(let i=0;i<floors.length;i++) {
      const {min,max,round}=floors[i];
      if(height>=max.y || x<min.x || x>max.x || z<min.z || z>max.z) continue;
      if(round && ((2*x-min.x-max.x)/(max.x-min.x))**2+((2*z-min.z-max.z)/(max.z-min.z))**2>1) continue;
      height=max.y;
    }
    return height;
  }
  function nearby(x,z) {return grid.get(key(cell(x),cell(z))) || empty;}
  function headroom(x,z) {
    const shapes=nearby(x,z);
    let ceiling=Infinity;
    for(let i=0;i<shapes.length;i++) {
      const {min,max}=shapes[i].bounds;
      if(min.y>1.8 && x>min.x-.24 && x<max.x+.24 && z>min.z-.24 && z<max.z+.24) ceiling=Math.min(ceiling,min.y);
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
      if(Math.abs(target-palm.fade)<.004) continue;
      const rate=target<palm.fade?10:5;
      let fade=snap?target:palm.fade+(target-palm.fade)*(1-Math.exp(-rate*dt));
      if(Math.abs(fade-target)<.004) fade=target;
      setFade(palm,fade);
    }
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
      const moving=clamp(speed/.42,0,1), run=T.MathUtils.smoothstep(speed,1.85,3.45);
      const weight=reset?1:1-Math.exp(-dt*23);
      Walk.weight+=(moving*(1-run)-Walk.weight)*weight;
      Run.weight+=(moving*run-Run.weight)*weight;
      Idle.weight=Math.max(0,1-Walk.weight-Run.weight);
      // The authored cycles advance 1.52 and 2.64 metres. Drive phase from accepted
      // travel, not input time, so hitting a wall cannot keep the feet marching.
      this.phase=(this.phase+distance/(1.52+1.12*run))%1;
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
      const scene=rig.sceneEl;
      this.events=new AbortController();
      const signal=this.events.signal;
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
        if(e.type==='pointerup' && drag.type==='mouse' && drag.travel<6 && !this.hovering()) this.requestLook();
      };
      listen('pointerup',release); listen('pointercancel',release); listen('lostpointercapture',release);
      listen('wheel',e=>{
        if(this.first || R.ui.blocked() || e.ctrlKey) return;
        e.preventDefault();
        this.zoom=clamp(this.zoom+Math.sign(e.deltaY)*.4,ZOOM.min,ZOOM.max);
      });
      // While the pointer is locked, mouse motion turns the camera and no click or
      // hover reaches the 3D cursor (its ray would otherwise freeze on one pixel).
      const swallow=e=>{
        if(!this.locked) return;
        if(e.type==='mousemove') this.look(e.movementX||0,e.movementY||0,MOUSE_GAIN);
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
        if(locked) {
          this.drag=null;
          // Park the 3D cursor ray in the sky so no hover state or tooltip lingers.
          scene.querySelector('[cursor]')?.setAttribute('raycaster',{origin:{x:0,y:9999,z:0},direction:{x:0,y:1,z:0}});
          R.ui.toast('Mouse look on · Esc releases the cursor');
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
    look(dx,dy,gain) {
      if(dx || dy) {this.manual=0; this.turn=0;}
      this.yaw-=dx*gain;
      this.pitch=clamp(this.pitch-dy*gain,this.first?-1.35:-.85,this.first?1.35:.5);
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
      this.yaw=view.yaw||0;
      this.pitch=view.pitch||0;
      this.turn=0;
      this.run=0;
      this.manual=Infinity;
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
    setFirst(first) {
      this.first=first;
      if(!first) this.pitch=clamp(this.pitch,-.85,.5);
      this.update(0,true);
      const button=document.getElementById('perspective');
      button.setAttribute('aria-pressed',String(first));
      button.querySelector('span').textContent=first?'First person':'Third person';
    }
    // Vertical field of view. Portrait screens widen until the horizontal view
    // reaches FOV.minWide, so phones still show the resort around the guest.
    // Sprinting opens the view slightly, as a sense of speed.
    fov(dt,snap) {
      const lens=this.cameraEl.getObject3D('camera');
      if(!lens) return;
      let fov=FOV.first;
      if(!this.first) {
        const deg=T.MathUtils.degToRad, wide=Math.tan(deg(FOV.minWide)/2);
        fov=FOV.third;
        if(Math.tan(deg(fov)/2)*lens.aspect<wide) fov=Math.min(FOV.max,T.MathUtils.radToDeg(2*Math.atan(wide/lens.aspect)));
        fov+=FOV.sprint*this.run;
      }
      const next=snap?fov:lens.fov+(fov-lens.fov)*(1-Math.exp(-6*dt));
      if(Math.abs(next-lens.fov)>1e-4) {lens.fov=next; lens.updateProjectionMatrix();}
    }
    // `#camera` stays a child of `#camera-rig`; its local position is derived each
    // frame from a world-space lens point so lag and obstacle handling stay exact.
    // vx/vz are the guest's accepted travel velocity in world space.
    update(dt,snap=false,speed=0,vx=0,vz=0) {
      const feet=this.rig.object3D.position;
      const camera=this.camera;
      this.run=snap?smooth(speed,1.9,3.6):this.run+(smooth(speed,1.9,3.6)-this.run)*(1-Math.exp(-3*dt));
      this.fov(dt,snap);
      if(this.first) {
        this.turn=0;
        camera.rotation.set(this.pitch,this.yaw,0,'YXZ');
        camera.position.set(0,R.navigation.EYE_HEIGHT,0);
        this.guest.object3D.visible=false;
        fadeOccluders(feet,feet,dt,snap,false);
        return;
      }
      if(!snap) this.follow(dt,speed,vx,vz);
      const pitch=this.pitch-TILT;
      camera.rotation.set(pitch,this.yaw,0,'YXZ');
      this.distance+=(this.zoom+ZOOM.sprint*this.run-this.distance)*(snap?1:1-Math.exp(-9*dt));
      // Vertical: follow floors and steps smoothly; follow only a third of a hop so
      // jumps read on screen instead of bouncing the whole view.
      const floor=groundAt(feet.x,feet.z);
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
      this.guest.object3D.visible=this.shown;
      fadeOccluders(lens,feet,dt,snap,true);
      camera.position.copy(lens).sub(feet);
    }
  }
  R.player={GuestCamera,indexWorld,groundAt,headroom,clearance};
})(window.Resort,window.AFRAME);
