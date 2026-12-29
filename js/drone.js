/*
 * ALGORITHM OASIS RESORT - drone / aerial free camera.
 *
 * `drone-flight` lives on its own rig (#drone-rig > #drone-camera), a sibling of
 * the guest's #camera-rig. Entering hands the active A-Frame camera to
 * #drone-camera; exiting hands it back. resort-walk and GuestCamera keep their
 * state throughout (GuestCamera only forwards look and wheel input here), so the
 * guest's position, heading and previous perspective return exactly.
 *
 * Flight runs in fixed 1/120 s steps: velocity eases toward a heading-relative
 * target (level translation, so looking down never changes altitude), with soft
 * cushions before the ground, ceiling and boundary, sphere collision against the
 * shared world index (R.player.solidDepth) and look-ahead braking before walls.
 * The horizon stays level: yaw and pitch only, never roll.
 */
(function (R, A) {
  'use strict';
  const T=A.THREE, clamp=T.MathUtils.clamp, smooth=T.MathUtils.smoothstep;

  // Tuning. Speeds in m/s, distances in metres, rates per second.
  const SPEEDS=[8,20,40];              // adjustable levels: [ and ], or the speed chip
  const LEVELS=['Normal','Fast','Fastest'];
  const START_LEVEL=0;
  const BOOST=2;                       // Shift, or the joystick pushed to its edge
  const CLIMB=.7;                      // vertical speed as a share of the horizontal speed...
  const CLIMB_MAX=16;                  // ...up to this many m/s (the resort is 90 m tall)
  const ACCEL=2.6, BRAKE=3.6;          // exponential velocity response
  const MIN_AGL=1.2, MAX_ALT=90;       // above the floor below / absolute ceiling (lawn = 0)
  const BOUNDS={minX:-105,maxX:115,minZ:-122,maxZ:102};  // landscape extent plus 20 m
  const CUSHION={edge:6,top:6,ground:2,floor:.08};       // soft approach, then a hard limit
  const RADIUS=.45;                    // collision sphere around the lens
  const SAFE=13;                       // nothing solid reaches this high (canopies top out at 12.5 m)
  const MICRO=.1;                      // largest collision sub-step
  const AHEAD=.45;                     // seconds of look-ahead braking before a wall
  const BRAKE_HARD=9;                  // velocity response while an obstacle limits the speed
  const SEGMENT=6.5;                   // the world index covers 7 m around each structure
  const PITCH=[-1.48,.35];             // about -85 to +20 degrees
  const ZOOM={min:25,max:75,step:5};   // vertical field of view, degrees
  const LOOK={off:0,light:12,standard:7};  // follows the comfort look-smoothing setting
  const TAKEOFF={rise:3,seconds:1};
  const FOG={near:150,far:330,edge:350};   // the 700 m ground plane ends 350 m out
  const PHYS={step:1/120,maxSteps:12};
  const HUD_RATE=100;                  // ms between altitude readouts
  const KEYS_FOR=6000;                 // ms the flight key list stays up
  // Flight keys. Ctrl descends as requested; C is an alternative because Ctrl+W
  // (descend while flying forward) closes the tab in Chrome and cannot be blocked.
  const FLIGHT=new Set(['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight',
    'Space','ControlLeft','ControlRight','KeyC','ShiftLeft','ShiftRight']);

  function prefersReduced() {return !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;}
  const coarse=()=>!!window.matchMedia?.('(pointer: coarse)').matches;
  const NONE={}, STILL={x:0,y:0};
  const euler=new T.Euler(), quat=new T.Quaternion(), probe=new T.Vector3(), origin=new T.Vector3(), sample=new T.Vector3();

  A.registerComponent('drone-flight',{
    init() {
      this.active=false;
      this.exiting=false;
      this.cameraEl=this.el.querySelector('#drone-camera');
      this.pos=this.el.object3D.position;
      this.vel=new T.Vector3();
      this.yaw=this.pitch=this.yawTarget=this.pitchTarget=0;
      this.fov=this.fovTarget=60;
      this.level=START_LEVEL;
      this.keys={};
      this.stick={x:0,y:0};
      this.lift=0;
      this.acc=0;
      this.takeoff=null;
      this.fog=null;
      this.hit=false;           // the last step was stopped by a structure (QA)
      this.hudAt=-Infinity;
      const $=id=>document.getElementById(id);
      this.keysUntil=0;          // the flight key list fades at this time (ms)
      this.hud={button:$('drone'),panel:$('drone-hud'),alt:$('drone-alt'),speed:$('drone-speed'),
        keys:$('drone-keys'),help:$('drone-help'),places:$('places'),placesToggle:$('places-toggle'),
        frame:$('drone-frame'),lift:$('drone-lift'),up:$('drone-up'),down:$('drone-down'),
        pad:$('touch-pad'),perspective:$('perspective'),tooltip:$('cursor-tooltip')};

      this.onKeyDown=e=>{
        const tag=(e.target && e.target.tagName) || '';
        if(tag==='INPUT' || tag==='TEXTAREA' || tag==='SELECT' || (e.target && e.target.isContentEditable)) return;
        if(!this.el.sceneEl.isPlaying || R.ui.blocked()) return;
        if(e.code==='KeyF' && !e.ctrlKey && !e.metaKey && !e.altKey) {
          e.preventDefault();
          if(!e.repeat) this.toggle();
          return;
        }
        if(!this.active || e.metaKey || e.altKey) return;
        if(e.code==='BracketLeft' || e.code==='BracketRight') {
          e.preventDefault();
          if(!e.repeat) this.setLevel(this.level+(e.code==='BracketRight'?1:-1));
          return;
        }
        if(e.code==='KeyH' && !e.ctrlKey) {
          e.preventDefault();
          if(!e.repeat) this.showKeys(this.hud.keys?.classList.contains('faded'));
          return;
        }
        if(!FLIGHT.has(e.code)) return;
        // A focused HUD button keeps Space for keyboard activation (as in resort-walk).
        if(e.code==='Space' && tag==='BUTTON' && e.target.matches(':focus-visible')) return;
        e.preventDefault();   // also blocks Ctrl+A / S / D / C and page scrolling while flying
        this.keys[e.code]=true;
      };
      this.onKeyUp=e=>{this.keys[e.code]=false;};
      this.onBlur=()=>this.release();
      // Ctrl+W cannot be intercepted; while flying, ask before the tab closes.
      this.onBeforeUnload=e=>{if(this.active) {e.preventDefault(); e.returnValue='';}};
      window.addEventListener('keydown',this.onKeyDown);
      window.addEventListener('keyup',this.onKeyUp);
      window.addEventListener('blur',this.onBlur);
      // Facility buttons, the arrival button, markers and the guided tour all move
      // the guest through navigation.applyView. While flying, that hands the view
      // back to the guest camera first (inside the existing teleport fade); there
      // is no separate drone teleport.
      this.rig=this.el.sceneEl.querySelector('#camera-rig');
      this.onTeleport=()=>{if(this.active) this.exit({instant:true});};
      this.rig.addEventListener('resort-teleported',this.onTeleport);

      const h=this.hud;
      if(h.button) h.button.onclick=()=>{this.toggle(); document.getElementById('scene-mount')?.focus({preventScroll:true});};
      if(h.speed) h.speed.onclick=()=>this.setLevel((this.level+1)%SPEEDS.length);
      if(h.help) h.help.onclick=()=>this.showKeys(h.keys?.classList.contains('faded'));
      // While flying, the places bar folds into one Places button.
      if(h.placesToggle) h.placesToggle.onclick=()=>this.showPlaces(!h.places?.classList.contains('open'));
      // Touch altitude rocker: press and hold. Each button tracks its own pointer.
      const hold=(button,value)=>{
        if(!button) return;
        let id=null;
        const end=e=>{if(e.pointerId!==id) return; id=null; button.classList.remove('held'); if(this.lift===value) this.lift=0;};
        button.onpointerdown=e=>{
          if(id!==null || !this.active) return;
          e.preventDefault();
          id=e.pointerId; button.classList.add('held'); this.lift=value;
          try {button.setPointerCapture(id);} catch {/* pointer already released */}
        };
        button.onpointerup=button.onpointercancel=button.onlostpointercapture=end;
        button.oncontextmenu=e=>e.preventDefault();
      };
      hold(h.up,1); hold(h.down,-1);

      const self=this;
      R.drone={
        get active() {return self.active;},
        enter:o=>self.enter(o),
        exit:o=>self.exit(o),
        toggle:()=>self.toggle(),
        setInput:(x,y)=>self.setStick(x,y),
        setLift:v=>{self.lift=clamp(Number(v)||0,-1,1);},
        setLevel:n=>self.setLevel(n),
        // QA and tooling: one fixed physics step, then the pose is applied.
        step:dt=>{self.step(dt||PHYS.step); self.apply();},
        state:()=>self.state(),
        component:self,
        limits:{SPEEDS,BOOST,CLIMB,CLIMB_MAX,MIN_AGL,MAX_ALT,BOUNDS,PITCH,ZOOM,RADIUS,TAKEOFF,FOG},
      };
    },

    walk() {return this.rig.components['resort-walk'];},

    toggle() {return this.active ? this.exit() : this.enter();},

    enter(opts={}) {
      if(this.active || R.ui.blocked()) return false;
      const walk=this.walk(), cam=walk?.camera, scene=this.el.sceneEl;
      const guestLens=cam?.cameraEl.getObject3D('camera');
      if(!guestLens) return false;
      if(R.navigation.isTourActive()) R.navigation.stopGuidedTour();
      // Start exactly at the guest lens, so the hand-over is seamless.
      guestLens.updateWorldMatrix(true,false);
      guestLens.getWorldPosition(this.pos);
      euler.setFromQuaternion(guestLens.getWorldQuaternion(quat),'YXZ');
      this.yaw=this.yawTarget=euler.y;
      this.pitch=this.pitchTarget=clamp(euler.x,PITCH[0],PITCH[1]);
      this.fov=guestLens.fov;
      this.fovTarget=clamp(this.fov,ZOOM.min,ZOOM.max);
      this.vel.set(0,0,0);
      this.release();
      this.acc=0;
      this.hit=false;
      // The guest comes to rest exactly where it stands: no input, no horizontal
      // momentum (an airborne hop still lands). Its heading, perspective, zoom and
      // look state are not touched.
      walk.keys={};
      walk.setVirtualInput(0,0);
      walk.vx=walk.vz=0;
      cam.drag=null;
      cam.drone=this;
      this.active=true;
      this.exiting=false;
      this.apply();
      this.cameraEl.setAttribute('camera','active',true);
      scene.resize();
      const fog=scene.object3D.fog;
      this.fog=fog?{near:fog.near,far:fog.far}:null;
      // No hover, tooltips or selection from the air.
      cam.cursorEl()?.setAttribute('raycaster','enabled',false);
      if(this.hud.tooltip) this.hud.tooltip.hidden=true;
      document.body.classList.remove('aim-hover');
      if(cam.locked) cam.park();
      // Cinematic take-off, skipped under reduced motion.
      this.takeoff=opts.takeoff===false || prefersReduced() ? null : {t:0,y0:this.pos.y};
      window.addEventListener('beforeunload',this.onBeforeUnload);
      this.showHud(true);
      R.ui.toast(coarse()?'Drone view · Joystick flies · Arrows change altitude · Swipe to look':
        'Drone view · F or Esc returns to the guest');
      return true;
    },

    exit(opts={}) {
      if(!this.active || (this.exiting && !opts.instant)) return false;
      const finish=()=>{
        this.exiting=false;
        if(!this.active) return;
        const walk=this.walk(), cam=walk.camera, scene=this.el.sceneEl;
        this.active=false;
        this.release();
        this.vel.set(0,0,0);
        this.takeoff=null;
        walk.keys={};
        walk.setVirtualInput(0,0);
        cam.drone=null;
        cam.cameraEl.setAttribute('camera','active',true);
        scene.resize();
        const fog=scene.object3D.fog;
        if(fog && this.fog) {fog.near=this.fog.near; fog.far=this.fog.far;}
        this.fog=null;
        cam.cursorEl()?.setAttribute('raycaster','enabled',true);
        // Snap the previous perspective back: lens, field of view, palm fading and
        // body visibility are recomputed from the untouched guest camera state.
        cam.update(0,true);
        if(cam.locked) {if(cam.first) cam.aim(); else cam.park();}
        window.removeEventListener('beforeunload',this.onBeforeUnload);
        this.showHud(false);
        if(!opts.quiet) R.ui.toast(cam.first?'Back to first person':'Back to third person');
      };
      if(opts.instant || !R.ui.fadeThen) finish();
      else {this.exiting=true; R.ui.fadeThen(finish);}
      return true;
    },

    release() {
      this.keys={};
      this.stick.x=this.stick.y=0;
      this.lift=0;
    },

    setStick(x,y) {
      this.stick.x=clamp(Number(x)||0,-1,1);
      this.stick.y=clamp(Number(y)||0,-1,1);
    },

    setLevel(n) {
      this.level=clamp(Math.round(n),0,SPEEDS.length-1);
      this.hudAt=-Infinity;
      if(this.active) this.updateHud(performance.now());
    },

    // Mouse look, drag and touch swipe arrive here from GuestCamera.look (the gain
    // already includes the comfort sensitivity). Zoomed in, the look gets finer.
    look(dx,dy,gain) {
      if(!this.active || this.exiting) return;
      const g=gain*this.fovTarget/60;
      this.yawTarget-=dx*g;
      this.pitchTarget=clamp(this.pitchTarget-dy*g,PITCH[0],PITCH[1]);
    },

    zoomBy(sign) {
      if(!this.active || !sign) return;
      this.fovTarget=clamp(this.fovTarget+sign*ZOOM.step,ZOOM.min,ZOOM.max);
    },

    floor() {return R.player.groundAt(this.pos.x,this.pos.z,this.pos.y-MIN_AGL);},

    // One fixed step: input → heading-relative target → eased velocity →
    // collision-resolved travel → hard limits → eased look and zoom.
    step(h) {
      const p=this.pos, v=this.vel, k=this.exiting?NONE:this.keys, s=this.exiting?STILL:this.stick;
      let fwd=(k.KeyW||k.ArrowUp?1:0)-(k.KeyS||k.ArrowDown?1:0)+s.y;
      let side=(k.KeyD||k.ArrowRight?1:0)-(k.KeyA||k.ArrowLeft?1:0)+s.x;
      const up=clamp((k.Space?1:0)-(k.ControlLeft||k.ControlRight||k.KeyC?1:0)+(this.exiting?0:this.lift),-1,1);
      const input=Math.hypot(fwd,side);
      if(input>1) {fwd/=input; side/=input;}
      const boost=k.ShiftLeft || k.ShiftRight || Math.hypot(s.x,s.y)>.88;
      const speed=SPEEDS[this.level]*(boost?BOOST:1);
      const sin=Math.sin(this.yaw), cos=Math.cos(this.yaw);
      let tx=(cos*side-sin*fwd)*speed, tz=(-sin*side-cos*fwd)*speed, ty=up*Math.min(speed*CLIMB,CLIMB_MAX);
      // Soft cushions: the target fades before each limit (never fully, so the
      // limit itself is still reached), then the hard clamp below holds it.
      const floor=this.floor(), keep=CUSHION.floor;
      if(ty>0) ty*=Math.max(keep,smooth(MAX_ALT-p.y,0,CUSHION.top));
      else if(ty<0) ty*=Math.max(keep,smooth(p.y-floor-MIN_AGL,0,CUSHION.ground));
      if(tx>0) tx*=Math.max(keep,smooth(BOUNDS.maxX-p.x,0,CUSHION.edge));
      else if(tx<0) tx*=Math.max(keep,smooth(p.x-BOUNDS.minX,0,CUSHION.edge));
      if(tz>0) tz*=Math.max(keep,smooth(BOUNDS.maxZ-p.z,0,CUSHION.edge));
      else if(tz<0) tz*=Math.max(keep,smooth(p.z-BOUNDS.minZ,0,CUSHION.edge));
      // Look-ahead braking: slow down before a wall, column, roof or tree in the
      // travel direction, across the whole width of the body.
      const wanted=Math.hypot(tx,tz);
      let capped=false;
      if(wanted>.01 && p.y-RADIUS<SAFE) {
        const reach=wanted*AHEAD+RADIUS+.6;
        const clear=this.ahead(tx/wanted,tz/wanted,reach);
        if(clear<reach) {
          const cap=Math.max(.8,(clear-RADIUS-.15)/AHEAD);
          if(wanted>cap) {tx*=cap/wanted; tz*=cap/wanted; capped=true;}
        }
      }
      // Eased velocity: firmer when slowing down or without input, firmest when an
      // obstacle ahead is what limits the speed.
      const now=Math.hypot(v.x,v.z), target=Math.hypot(tx,tz);
      const rh=capped && target<now ? BRAKE_HARD : input>.01 && target>=now-.05 ? ACCEL : BRAKE;
      const rv=Math.abs(ty)>.01 && Math.abs(ty)>=Math.abs(v.y)-.05 ? ACCEL : BRAKE;
      const kh=1-Math.exp(-rh*h), kv=1-Math.exp(-rv*h);
      v.x+=(tx-v.x)*kh; v.z+=(tz-v.z)*kh; v.y+=(ty-v.y)*kv;
      if(!tx && Math.abs(v.x)<1e-4) v.x=0;
      if(!tz && Math.abs(v.z)<1e-4) v.z=0;
      if(!ty && Math.abs(v.y)<1e-4) v.y=0;
      // Take-off: a one-second eased climb, unless the pilot takes the altitude.
      let lift=0;
      if(this.takeoff) {
        const t=this.takeoff;
        if(Math.abs(up)>.01) this.takeoff=null;
        else {
          t.t+=h;
          lift=t.y0+TAKEOFF.rise*smooth(t.t,0,TAKEOFF.seconds)-p.y;
          v.y=0;
          if(t.t>=TAKEOFF.seconds) this.takeoff=null;
        }
      }
      this.hit=false;
      const climbed=this.move(v.x*h,v.y*h+lift,v.z*h);
      if(this.takeoff && lift>0 && !climbed) this.takeoff=null;   // a ceiling ends the climb
      // Hard limits.
      const ground=this.floor()+MIN_AGL;
      if(p.y<ground) {p.y=ground; if(v.y<0) v.y=0;}
      if(p.y>MAX_ALT) {p.y=MAX_ALT; if(v.y>0) v.y=0;}
      if(p.x<BOUNDS.minX) {p.x=BOUNDS.minX; if(v.x<0) v.x=0;} else if(p.x>BOUNDS.maxX) {p.x=BOUNDS.maxX; if(v.x>0) v.x=0;}
      if(p.z<BOUNDS.minZ) {p.z=BOUNDS.minZ; if(v.z<0) v.z=0;} else if(p.z>BOUNDS.maxZ) {p.z=BOUNDS.maxZ; if(v.z>0) v.z=0;}
      // Look and zoom follow the comfort look-smoothing setting (Off = direct).
      const rate=LOOK[this.walk()?.camera.smoothing] ?? LOOK.light;
      if(!rate) {this.yaw=this.yawTarget; this.pitch=this.pitchTarget; this.fov=this.fovTarget;}
      else {
        const f=1-Math.exp(-rate*h);
        this.yaw+=(this.yawTarget-this.yaw)*f;
        this.pitch+=(this.pitchTarget-this.pitch)*f;
        this.fov+=(this.fovTarget-this.fov)*f;
        if(Math.abs(this.yawTarget-this.yaw)<1e-5) this.yaw=this.yawTarget;
        if(Math.abs(this.pitchTarget-this.pitch)<1e-5) this.pitch=this.pitchTarget;
        if(Math.abs(this.fovTarget-this.fov)<1e-4) this.fov=this.fovTarget;
      }
    },

    // Free distance ahead along a horizontal direction: five rays across the body
    // (centre, sides, above and below) against the shared index, in segments that
    // stay inside its 7 m coverage, plus sphere samples for canopies, palm crowns
    // and door leaves.
    ahead(ux,uz,reach) {
      const p=this.pos, w=RADIUS*.85;
      let clear=reach;
      for(const [ox,oy,oz] of [[0,0,0],[-uz*w,0,ux*w],[uz*w,0,-ux*w],[0,w,0],[0,-w,0]]) {
        for(let start=0;start<clear;start+=SEGMENT) {
          const length=Math.min(SEGMENT,clear-start);
          origin.set(p.x+ox+ux*start,p.y+oy,p.z+oz+uz*start);
          const free=R.player.clearance(origin,probe.set(ux*length,0,uz*length));
          if(free<length-1e-6) {clear=start+free; break;}
        }
      }
      for(const f of [.25,.5,.75,1]) {
        const d=f*reach;
        if(d>=clear) break;
        sample.set(p.x+ux*d,p.y,p.z+uz*d);
        if(R.player.solidDepth(sample,RADIUS)>0) {clear=Math.max(0,d-RADIUS); break;}
      }
      return clear;
    },

    // Axis-separated travel in short sub-steps against the shared world index. A
    // sub-step is refused only if it would overlap a structure more deeply than
    // now, so the drone slides along surfaces, never enters one, and can always
    // move out if it starts touching something (it is never trapped). Above SAFE
    // nothing can be hit, so no queries run. Returns false if the climb was refused.
    move(dx,dy,dz) {
      const p=this.pos, n=Math.max(1,Math.ceil(Math.max(Math.abs(dx),Math.abs(dy),Math.abs(dz))/MICRO));
      let depth=null, climbed=true;
      const axis=(a,d)=>{
        if(!d) return true;
        if(Math.min(p.y,p.y+(a==='y'?d:0))-RADIUS>=SAFE) {p[a]+=d; depth=null; return true;}
        if(depth===null) depth=R.player.solidDepth(p,RADIUS);
        p[a]+=d;
        const after=R.player.solidDepth(p,RADIUS);
        // Refuse only a deeper overlap: sliding along or backing out of a surface
        // that the drone already touches stays possible.
        if(after>1e-4 && after>depth+1e-6) {p[a]-=d; this.vel[a]=0; this.hit=true; return false;}
        depth=after;
        return true;
      };
      for(let i=0;i<n;i++) {
        axis('x',dx/n);
        axis('z',dz/n);
        if(!axis('y',dy/n) && dy>0) climbed=false;
      }
      return climbed;
    },

    apply() {
      this.cameraEl.object3D.rotation.set(this.pitch,this.yaw,0,'YXZ');
      const lens=this.cameraEl.getObject3D('camera');
      if(lens && Math.abs(lens.fov-this.fov)>1e-4) {lens.fov=this.fov; lens.updateProjectionMatrix();}
    },

    // Fog opens up with altitude so the whole resort reads from the air, but the
    // edge of the ground plane always stays inside full fog. Restored on exit.
    updateFog(dt,snap=false) {
      const fog=this.el.sceneEl.object3D.fog, base=this.fog;
      if(!fog || !base) return;
      const p=this.pos, lift=smooth(p.y,10,MAX_ALT);
      const edge=Math.hypot(FOG.edge-Math.max(Math.abs(p.x),Math.abs(p.z)),p.y+1.6)-10;
      const far=Math.max(base.far,Math.min(base.far+(FOG.far-base.far)*lift,edge));
      const near=Math.max(base.near,Math.min(base.near+(FOG.near-base.near)*lift,far*.45));
      const k=snap?1:1-Math.exp(-2*dt);
      fog.near+=(near-fog.near)*k;
      fog.far+=(far-fog.far)*k;
    },

    tick(time,dtMs) {
      if(!this.active) return;
      if(R.ui.blocked()) {this.release(); return;}
      const dt=Math.max(0,Math.min(dtMs||16,80))/1000;
      if(!dt) return;
      this.acc+=dt;
      let steps=0;
      while(this.acc>=PHYS.step && steps<PHYS.maxSteps) {this.step(PHYS.step); this.acc-=PHYS.step; steps++;}
      if(steps===PHYS.maxSteps) this.acc=0;   // drop unused time after a long stall
      this.apply();
      R.player.fadePalms(this.pos,dt,false);
      this.updateFog(dt);
      this.updateHud(time);
    },

    showHud(on) {
      const h=this.hud;
      document.body.classList.toggle('drone-mode',on);
      if(h.button) {
        h.button.setAttribute('aria-pressed',String(on));
        h.button.setAttribute('aria-label',on?'Exit drone view':'Drone view');
        h.button.querySelector('span').textContent=on?'Exit drone':'Drone';
      }
      if(h.panel) h.panel.hidden=!on;
      if(h.frame) h.frame.hidden=!on;
      if(h.lift) h.lift.hidden=!on;
      if(h.perspective) h.perspective.disabled=on;
      if(h.pad) h.pad.setAttribute('aria-label',on?'Drag to fly, push to the edge to fly faster':'Drag to walk, push to the edge to run');
      this.showPlaces(false);
      this.showKeys(on);
      document.dispatchEvent(new CustomEvent('resort-drone',{detail:{active:on}}));
      if(on) {this.hudAt=-Infinity; this.updateHud(performance.now());}
    },

    // The flight key list: shown on entry, with H or the ? button; fades after KEYS_FOR.
    showKeys(on) {
      const h=this.hud;
      this.keysUntil=on?performance.now()+KEYS_FOR:0;
      h.keys?.classList.toggle('faded',!on);
      h.help?.setAttribute('aria-expanded',String(!!on));
    },

    showPlaces(open) {
      const h=this.hud;
      h.places?.classList.toggle('open',!!open);
      h.placesToggle?.setAttribute('aria-expanded',String(!!open));
    },

    updateHud(time) {
      if(this.keysUntil && performance.now()>this.keysUntil) this.showKeys(false);
      if(time-this.hudAt<HUD_RATE) return;
      this.hudAt=time;
      const h=this.hud, alt=`${Math.max(0,Math.round(this.pos.y))} m`;
      if(h.alt && h.alt.textContent!==alt) h.alt.textContent=alt;
      const name=LEVELS[this.level];
      if(h.speed && h.speed.textContent!==name) {
        h.speed.textContent=name;
        h.speed.setAttribute('aria-label',`Flight speed ${name}, ${this.level+1} of ${SPEEDS.length}. Select to change`);
      }
    },

    state() {
      const lens=this.cameraEl.getObject3D('camera'), scene=this.el.sceneEl, fog=scene.object3D.fog;
      return {active:this.active,exiting:this.exiting,cameraActive:scene.camera===lens,
        x:this.pos.x,y:this.pos.y,z:this.pos.z,vx:this.vel.x,vy:this.vel.y,vz:this.vel.z,
        yaw:this.yaw,pitch:this.pitch,yawTarget:this.yawTarget,pitchTarget:this.pitchTarget,
        fov:this.fov,fovTarget:this.fovTarget,lensFov:lens?.fov,level:this.level,speed:SPEEDS[this.level],
        takeoff:!!this.takeoff,hit:this.hit,floor:this.floor(),depth:R.player.solidDepth(this.pos,RADIUS),
        fog:fog?{near:fog.near,far:fog.far}:null,savedFog:this.fog};
    },

    remove() {
      if(this.active) this.exit({instant:true,quiet:true});
      window.removeEventListener('keydown',this.onKeyDown);
      window.removeEventListener('keyup',this.onKeyUp);
      window.removeEventListener('blur',this.onBlur);
      window.removeEventListener('beforeunload',this.onBeforeUnload);
      this.rig?.removeEventListener('resort-teleported',this.onTeleport);
    },
  });
})(window.Resort, window.AFRAME);
