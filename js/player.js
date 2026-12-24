// Camera and guest presentation share the existing walk rig and its world coordinates.
(function (R,A) {
  'use strict';
  const T=A.THREE, clamp=T.MathUtils.clamp;
  const floors=[], grid=new Map(), doors=[];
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
  // Chase camera tuning. Rates are per second.
  const ORBIT_HOLD=1;      // seconds without automatic realignment after drag or swipe
  const FOLLOW_RATE=16;    // horizontal focus follow: ~0.1 m behind a walk, ~0.25 m behind a sprint
  const MAX_LAG=.35;
  const LENS=.14;          // clearance kept between the lens and a palm trunk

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
    grid.clear(); floors.length=doors.length=0;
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
      this.camera=rig.querySelector('#camera').object3D;
      this.guest=rig.querySelector('#guest');
      this.first=false;
      this.zoom=this.distance=3.65;
      this.arm=0;
      this.yaw=this.pitch=0;
      this.turn=0;            // automatic realignment rate, rad/s
      this.manual=Infinity;   // seconds since the last drag/swipe orbit input
      this.lift=0;            // 0 = shoulder height, 1 = eye height in very tight spaces
      this.shown=true;
      this.origin=new T.Vector3();
      this.offset=new T.Vector3();
      this.focus=new T.Vector3();
      this.lens=new T.Vector3();
      this.slip=new T.Vector3();
      this.target=new T.Vector3();
      this.span=new T.Vector3();
      this.drag=null;
      const scene=rig.sceneEl;
      this.events=new AbortController();
      const listen=(name,fn)=>scene.addEventListener(name,fn,{signal:this.events.signal,passive:false});
      listen('pointerdown',e=>{
        if(this.drag || e.button!==0 || R.ui.blocked() || e.target!==scene.canvas) return;
        this.drag={id:e.pointerId,x:e.clientX,y:e.clientY};
        scene.canvas.setPointerCapture(e.pointerId);
      });
      listen('pointermove',e=>{
        const drag=this.drag;
        if(!drag || e.pointerId!==drag.id || R.ui.blocked()) return;
        const gain=e.pointerType==='touch' ? .006 : .0035;
        if(e.clientX!==drag.x || e.clientY!==drag.y) {this.manual=0; this.turn=0;}
        this.yaw-=(e.clientX-drag.x)*gain;
        this.pitch=clamp(this.pitch-(e.clientY-drag.y)*gain,this.first?-1.35:-.85,this.first?1.35:.55);
        drag.x=e.clientX; drag.y=e.clientY;
      });
      const release=e=>{if(e.pointerId===this.drag?.id) this.drag=null;};
      listen('pointerup',release); listen('pointercancel',release); listen('lostpointercapture',release);
      listen('wheel',e=>{
        if(this.first || R.ui.blocked() || e.ctrlKey) return;
        e.preventDefault();
        this.zoom=clamp(this.zoom+Math.sign(e.deltaY)*.4,2.6,6.25);
      });
      scene.addEventListener('loaded',()=>indexEntities(scene),{once:true});
    }
    reset(view) {
      this.yaw=view.yaw||0;
      this.pitch=view.pitch||0;
      this.turn=0;
      this.manual=Infinity;
      this.guest.object3D.rotation.y=this.yaw;
      this.update(0,true);
    }
    // GTA-style chase: while the guest travels, ease the orbit yaw toward the body's
    // heading. Turning is speed-dependent and follows sin(heading offset), so
    // sideways travel produces a wide arc and forward travel settles directly behind.
    // Travel toward the lens fades the effect to zero, so walking backwards never
    // swings the camera around. Drag or swipe input suspends it for ORBIT_HOLD.
    follow(dt,speed) {
      this.manual=this.drag?0:this.manual+dt;
      const diff=wrap(this.guest.object3D.rotation.y-this.yaw);
      const pace=smooth(speed,.15,1.2)*(.4+.22*smooth(speed,1.6,4));
      const behind=smooth(Math.cos(diff),-.8,.15);
      const resume=smooth(this.manual,ORBIT_HOLD,ORBIT_HOLD+.5);
      const target=pace*Math.sin(diff)*behind*resume;
      this.turn+=(target-this.turn)*(1-Math.exp(-4*dt));
      let step=this.turn*dt;
      if(step*diff>0 && Math.abs(step)>Math.abs(diff)) step=diff;
      this.yaw+=step;
    }
    setFirst(first) {
      this.first=first;
      if(!first) this.pitch=clamp(this.pitch,-.85,.55);
      this.update(0,true);
      const button=document.getElementById('perspective');
      button.setAttribute('aria-pressed',String(first));
      button.querySelector('span').textContent=first?'First person':'Third person';
    }
    // `#camera` stays a child of `#camera-rig`; its local position is derived each
    // frame from a world-space lens point so lag and obstacle handling stay exact.
    update(dt,snap=false,speed=0) {
      const feet=this.rig.object3D.position;
      const camera=this.camera;
      if(this.first) {
        this.turn=0;
        camera.rotation.set(this.pitch,this.yaw,0,'YXZ');
        camera.position.set(0,R.navigation.EYE_HEIGHT,0);
        this.guest.object3D.visible=false;
        return;
      }
      if(!snap) this.follow(dt,speed);
      const pitch=this.pitch-.21;
      camera.rotation.set(pitch,this.yaw,0,'YXZ');
      const blend=snap?1:1-Math.exp(-12*dt);
      this.distance+=(this.zoom-this.distance)*blend;
      this.focusY=snap?feet.y:this.focusY+(feet.y-this.focusY)*blend;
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
      const origin=this.origin.set(focus.x,this.focusY+1.25,focus.z);
      const back=Math.cos(pitch)*this.distance, shoulder=Math.min(.58,this.distance*.15);
      const s=Math.sin(this.yaw), c=Math.cos(this.yaw);
      const delta=this.offset.set(back*s+shoulder*c,-Math.sin(pitch)*this.distance,back*c-shoulder*s);
      const length=delta.length();
      let allowed=clearance(origin,delta);
      if(delta.y<0) allowed=Math.min(allowed,(origin.y-.55)*length/-delta.y);
      // Walls and structures: retract immediately so the lens never passes through
      // them; ease back out only when the path clears.
      this.arm=snap?allowed:Math.min(allowed,this.arm+(allowed-this.arm)*blend);
      const lens=this.lens.copy(delta).multiplyScalar(this.arm/length).add(origin);
      // Palm trunks: slide the lens around the trunk rather than pinning it in place.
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
      camera.position.copy(lens).sub(feet);
    }
  }
  R.player={GuestCamera,indexWorld,groundAt,headroom,clearance};
})(window.Resort,window.AFRAME);
