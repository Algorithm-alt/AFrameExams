/*
 * ALGORITHM HAVEN RESORT - navigation service + dual-perspective walk controller.
 *
 * Collision registry (circle vs expanded AABB), facility teleport with a short fade,
 * an automatic guided tour, and the `resort-walk` component (WASD / arrows / sprint).
 */
(function () {
  'use strict';

  const R = (window.Resort = window.Resort || {});
  const AFRAME = window.AFRAME;

  const PLAYER_RADIUS = 0.38;
  const EYE_HEIGHT = 1.64;
  const WALK_SPEED = 1.6;
  const SPRINT_SPEED = 4.0;
  const BOUNDS = { minX: -56, maxX: 56, minZ: -76, maxZ: 62.5 };
  const START = { x: -5, z: 51.5, yaw: -0.18, pitch: 0.065 };

  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const smooth = (x, a, b) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

  const staticColliders = [];
  const dynamicColliders = new Map();

  // A collider applies when the guest's body (feet y to y + BODY) overlaps its
  // vertical extent. Colliders without one are ground-level (-1 to 3.4 m).
  const BODY = 1.8;
  const STEP = 0.45;   // highest rise the guest steps up (stairs are 0.2 m); also the snap-down limit
  // First-person locomotion. Backpedalling and strafing are a little slower than
  // walking forward, and running is forward (or forward-diagonal) only. Speed
  // changes are linear accelerations in m/s²; braking and reversing are firmer.
  const FIRST = { back: 0.72, side: 0.9, runShare: 0.35, accel: 10, brake: 14 };
  const THIRD = { accel: 13, brake: 22 };
  // Corner assist: when the body only clips the edge of an obstacle by up to
  // CORNER m, it eases sideways around the edge instead of stopping dead.
  const CORNER = [0.06, 0.12, 0.18];
  const level = (c, y) => y < (c.y1 === undefined ? 3.4 : c.y1) && y + BODY > (c.y0 === undefined ? -1 : c.y0);

  function collides(x, z, r, y) {
    const radius = r === undefined ? PLAYER_RADIUS : r;
    const feet = y === undefined ? 0 : y;
    if (x - radius < BOUNDS.minX || x + radius > BOUNDS.maxX) return true;
    if (z - radius < BOUNDS.minZ || z + radius > BOUNDS.maxZ) return true;
    for (let i = 0; i < staticColliders.length; i++) {
      const c = staticColliders[i];
      if (!c.active || !level(c, feet)) continue;
      if (x > c.x - c.hw - radius && x < c.x + c.hw + radius && z > c.z - c.hd - radius && z < c.z + c.hd + radius) {
        return true;
      }
    }
    for (const c of dynamicColliders.values()) {
      if (!level(c, feet)) continue;
      if (!c.active) {
        if (c.touches?.(x,z,radius)) return true;
        continue;
      }
      if (x > c.x - c.hw - radius && x < c.x + c.hw + radius && z > c.z - c.hd - radius && z < c.z + c.hd + radius) {
        return true;
      }
    }
    return false;
  }

  const tour = {
    active: false,
    paused: false,
    index: -1,
    timer: 0,
    dwell: 14000,
    deadline: 0,
    remaining: 0,
    token: 0,
  };

  function emitTour() {
    const detail = {
      active: tour.active,
      paused: tour.paused,
      index: tour.index,
      total: R.tourOrder.length,
      id: tour.active ? R.tourOrder[tour.index] : null,
    };
    document.dispatchEvent(new CustomEvent('resort-tour', { detail }));
  }

  function getRig() {
    return document.getElementById('camera-rig');
  }

  function applyView(view, instant) {
    const rig = getRig();
    if (!rig) return;
    const pos = rig.object3D.position;
    pos.set(view.x,R.player.groundAt(view.x,view.z),view.z);
    rig.components['resort-walk'].reset(view);
    rig.emit('resort-teleported', { x: view.x, z: view.z, instant: !!instant }, false);
  }

  function getView() {
    const rig = getRig();
    const camera = rig?.components['resort-walk']?.camera;
    return {
      x: rig ? rig.object3D.position.x : 0,
      z: rig ? rig.object3D.position.z : 0,
      y: rig ? rig.object3D.position.y : 0,
      yaw: camera?.yaw || 0,
      pitch: camera?.pitch || 0,
      firstPerson: !!camera?.first,
    };
  }

  function teleportTo(id, opts) {
    const options = opts || {};
    const facility = R.getFacility(id);
    if (!facility) return false;
    if (options.source !== 'guided') tourStop();
    const apply = () => {
      applyView(facility.entrances?.[options.entrance] || facility.view, false);
      if (R.ui) {
        if (R.ui.setActiveFacility) R.ui.setActiveFacility(id);
        if (R.ui.toast && options.source !== 'guided') R.ui.toast('Arrived at ' + facility.shortName);
      }
      if (options.openInfo) R.ui.openInfo(id, {guided: options.source === 'guided'});
      else R.ui.closeInfo();
    };
    if (R.ui && R.ui.fadeThen && !options.instant) R.ui.fadeThen(apply);
    else apply();
    return true;
  }

  function returnToReception() {
    tourStop();
    const apply = () => {
      applyView(START, false);
      if (R.ui) {
        if (R.ui.setActiveFacility) R.ui.setActiveFacility(null);
        if (R.ui.closeInfo) R.ui.closeInfo();
        if (R.ui.toast) R.ui.toast('Returned to the arrival plaza');
      }
    };
    if (R.ui && R.ui.fadeThen) R.ui.fadeThen(apply);
    else apply();
  }

  function scheduleTourStep() {
    window.clearTimeout(tour.timer);
    if (!tour.active || tour.paused) return;
    tour.deadline = performance.now() + tour.remaining;
    tour.timer = window.setTimeout(() => {
      if (tour.active && !tour.paused) tourStep();
    }, tour.remaining);
  }

  function tourStep() {
    if (!tour.active) return;
    const next = tour.index + 1;
    if (next >= R.tourOrder.length) {
      tourStop();
      if (R.ui && R.ui.toast) R.ui.toast('Guided tour complete — explore freely');
      return;
    }
    const token = tour.token;
    // Update the commentary and viewpoint together, while the scene is faded.
    R.ui.fadeThen(() => {
      if (token !== tour.token || !tour.active) return;
      tour.index = next;
      tour.remaining = tour.dwell;
      teleportTo(R.tourOrder[next], { openInfo: true, source: 'guided', instant: true });
      emitTour();
      scheduleTourStep();
    });
  }

  function startGuidedTour() {
    tour.token += 1;
    tour.active = true;
    tour.paused = false;
    tour.index = -1;
    window.clearTimeout(tour.timer);
    if (R.ui && R.ui.closeInfo) R.ui.closeInfo();
    tourStep();
  }

  function pauseGuidedTour() {
    if (!tour.active || tour.paused || tour.index < 0) return;
    tour.paused = true;
    tour.token += 1;
    tour.remaining = Math.max(0, tour.deadline - performance.now());
    window.clearTimeout(tour.timer);
    emitTour();
  }

  function resumeGuidedTour() {
    if (!tour.active || !tour.paused) return;
    tour.paused = false;
    emitTour();
    scheduleTourStep();
  }

  function nextGuidedStop() {
    if (!tour.active) return;
    window.clearTimeout(tour.timer);
    tourStep();
  }

  function tourStop() {
    if (!tour.active) return;
    tour.token += 1;
    tour.active = false;
    tour.paused = false;
    tour.index = -1;
    window.clearTimeout(tour.timer);
    R.ui.closeInfo();
    emitTour();
  }

  R.navigation = {
    BOUNDS,
    START,
    EYE_HEIGHT,
    PLAYER_RADIUS,
    tour,
    collides,
    teleportTo,
    returnToReception,
    startGuidedTour,
    pauseGuidedTour,
    resumeGuidedTour,
    nextGuidedStop,
    stopGuidedTour: function () {
      if (tour.active) {
        tourStop();
        if (R.ui && R.ui.toast) R.ui.toast('Guided tour stopped');
      }
    },
    toggleGuidedTour: function () {
      if (tour.active) this.stopGuidedTour();
      else startGuidedTour();
    },
    isTourActive: function () {
      return tour.active;
    },
    addStaticCollider: function (c) {
      if (c) staticColliders.push(c);
    },
    removeStaticCollider: function (c) {
      const i = staticColliders.indexOf(c);
      if (i !== -1) staticColliders.splice(i, 1);
    },
    addDynamicCollider: function (c) {
      if (c) dynamicColliders.set(c.id, c);
    },
    setDynamicColliderActive: function (id, active) {
      const c = dynamicColliders.get(id);
      if (c) c.active = !!active;
    },
    removeDynamicCollider: function (id) {
      dynamicColliders.delete(id);
    },
    getColliders: function () {
      return { static: staticColliders, dynamic: Array.from(dynamicColliders.values()) };
    },
    applyView,
    getView,
    teleportToStart: function () {
      applyView(START, false);
    },
  };

  // --------------------------------------------------------------------------
  // resort-walk — the same collision body carries both camera perspectives.
  // --------------------------------------------------------------------------
  AFRAME.registerComponent('resort-walk', {
    schema: {
      speed: { default: WALK_SPEED },
      sprintSpeed: { default: SPRINT_SPEED },
      enabled: { default: true },
    },

    init: function () {
      this.keys = {};
      this.virtual = { x: 0, y: 0 };
      this.camera = new R.player.GuestCamera(this.el);
      this.reset(START);

      this.onKeyDown = (e) => {
        const tag = (e.target && e.target.tagName) || '';
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (e.target && e.target.isContentEditable)) {
          return;
        }
        if (!this.el.isPlaying || R.ui.blocked()) return;
        if (e.metaKey || e.ctrlKey || e.altKey) return;
        if (e.code==='KeyV' || e.code==='KeyE' || e.code==='Space') {
          if (e.code==='Space' && tag==='BUTTON' && e.target.matches(':focus-visible')) return;
          e.preventDefault();
          if (e.repeat) return;
          if (e.code==='KeyV') this.camera.setFirst(!this.camera.first);
          if (e.code==='KeyE') R.interactions.useNearby();
          if (e.code==='Space') this.jump();
          return;
        }
        if (e.code.startsWith('Arrow')) e.preventDefault();
        this.keys[e.code] = true;
      };
      this.onKeyUp = (e) => {
        this.keys[e.code] = false;
      };
      this.onBlur = () => {
        this.keys = {};
        this.vx=this.vz=0;
        this.camera.drag=null;
        this.camera.release();
        this.setVirtualInput(0, 0);
      };
      window.addEventListener('keydown', this.onKeyDown);
      window.addEventListener('keyup', this.onKeyUp);
      window.addEventListener('blur', this.onBlur);
    },

    reset: function (view) {
      this.vx=this.vy=this.vz=0;
      this.lean=0;
      this.grounded=true;
      this.camera.reset(view);
      this.camera.guest.components?.['guest-motion']?.move(0,0,0,true);
    },

    jump: function () {
      const p=this.el.object3D.position;
      // A short hop never bypasses an XZ barrier. Reject low lintels and ceilings.
      if (!this.grounded || R.player.headroom(p.x,p.z,p.y)<p.y+2.35) return;
      this.grounded=false;
      this.vy=3.05;
    },

    // Corner assist for a blocked move along one axis (alongX: x, else z). Only for
    // travel mostly along that axis: if a short sideways offset (CORNER) clears the
    // obstacle, slide toward it at up to 80% of the travel speed and keep moving.
    // Real walls, closed doors and gaps narrower than the body still stop the guest.
    edge: function (free, p, alongX, step) {
      const v=alongX?this.vx:this.vz, other=alongX?this.vz:this.vx;
      if(Math.abs(v)<.3 || Math.abs(other)>Math.abs(v)*.5) return false;
      const reach=Math.abs(v)*step*.8;
      const ahead=v*step;
      // Try the side the guest is already drifting toward first.
      const sides=other<0?[-1,1]:[1,-1];
      for(const d of CORNER) {
        for(const side of sides) {
          const ox=alongX?0:side*d, oz=alongX?side*d:0;
          const fx=alongX?ahead:0, fz=alongX?0:ahead;
          if(!free(p.x+ox,p.z+oz) || !free(p.x+ox+fx,p.z+oz+fz)) continue;
          const m=Math.min(d,reach);
          const mx=alongX?0:side*m, mz=alongX?side*m:0;
          if(!free(p.x+mx,p.z+mz)) continue;
          p.x+=mx; p.z+=mz;
          return true;
        }
      }
      return false;
    },

    setVirtualInput: function (x, y) {
      this.virtual.x = Math.max(-1, Math.min(1, x || 0));
      this.virtual.y = Math.max(-1, Math.min(1, y || 0));
    },

    tick: function (time, dtMs) {
      this.camera.checkLock();
      if (!this.data.enabled || R.ui.blocked()) return;
      const p=this.el.object3D.position;
      const cam=this.camera;
      const k = this.keys;
      const moveZ = (k.KeyW || k.ArrowUp ? 1 : 0) - (k.KeyS || k.ArrowDown ? 1 : 0) + this.virtual.y;
      const moveX = (k.KeyD || k.ArrowRight ? 1 : 0) - (k.KeyA || k.ArrowLeft ? 1 : 0) + this.virtual.x;

      const dt=Math.min(dtMs || 16,80)/1000;
      const s=Math.sin(cam.yaw), c=Math.cos(cam.yaw);
      let sprint=k.ShiftLeft || k.ShiftRight || Math.hypot(this.virtual.x,this.virtual.y)>.88;
      const input=Math.hypot(moveX,moveZ);
      let pace=1;
      if(cam.first && input>.01) {
        const forward=moveZ/input;   // 1 = straight ahead, 0 = sideways, -1 = straight back
        sprint=sprint && forward>FIRST.runShare;
        pace=forward>=0 ? FIRST.side+(1-FIRST.side)*forward : FIRST.side+(FIRST.back-FIRST.side)*-forward;
      }
      const scale=(sprint?this.data.sprintSpeed:this.data.speed)*pace/Math.max(1,input);
      // Camera-relative input in world space; its length is the requested speed.
      const wx=(c*moveX-s*moveZ)*scale, wz=(-s*moveX-c*moveZ)*scale;
      const wanted=Math.hypot(wx,wz);
      const body=cam.guest.object3D;
      const heading=body.rotation.y;
      let tx=wx, tz=wz, accelerate=wanted>.01;
      if(cam.first) {
        // First person strafes directly; the hidden body keeps the view heading. While
        // it is still visible during the V transition it turns at the normal rate.
        const diff=wrap(cam.yaw-heading), limit=12*dt;
        body.rotation.y=body.visible ? wrap(heading+Math.max(-limit,Math.min(limit,diff))) : cam.yaw;
      }
      else if(wanted>.01) {
        // Third person: the guest turns toward the input with a bounded, eased turn
        // rate and travels the way they face, so direction changes become short arcs
        // with momentum. A reversal pivots first (speed eases off) instead of
        // flipping on the spot or moonwalking.
        const now=Math.hypot(this.vx,this.vz);
        const diff=wrap(Math.atan2(-wx,-wz)-heading);
        const limit=(now<.6?12:9-2.5*smooth(now,1.6,4))*dt;
        const turn=Math.max(-limit,Math.min(limit,diff*(1-Math.exp(-15*dt))));
        body.rotation.y=wrap(heading+turn);
        const align=Math.max(0,Math.min(1,(Math.cos(diff-turn)+.35)/.85));
        accelerate=align>.5;
        tx=-Math.sin(body.rotation.y)*wanted*align;
        tz=-Math.cos(body.rotation.y)*wanted*align;
      }
      const ax=tx-this.vx;
      const az=tz-this.vz;
      const rates=cam.first?FIRST:THIRD;
      // First person: reversing against the current velocity brakes firmly too.
      // (Third person already pivots and eases off before a reversal.)
      const firm=!accelerate || (cam.first && tx*this.vx+tz*this.vz<0);
      const approach=Math.min(1,dt*(firm?rates.brake:rates.accel)/(Math.hypot(ax,az)||1));
      this.vx+=ax*approach;
      this.vz+=az*approach;
      const x=p.x,z=p.z;
      // Small substeps keep narrow openings and step edges stable on slower devices.
      const steps=Math.ceil(dt/.02), step=dt/steps;
      // Collisions, floors and ceilings are all evaluated at the guest's own height,
      // so the Lagoon Villa's two levels and its staircase never interfere.
      const free=(x,z)=>!collides(x,z,undefined,p.y) && p.y+1.86<R.player.headroom(x,z,p.y);
      for(let i=0;i<steps;i++) {
        const nx=p.x+this.vx*step;
        if(this.vx && free(nx,p.z)) p.x=nx;
        else if(this.vx && !this.edge(free,p,true,step)) this.vx=0;
        const nz=p.z+this.vz*step;   // after the x move, which a corner assist may have shifted
        if(this.vz && free(p.x,nz)) p.z=nz;
        else if(this.vz && !this.edge(free,p,false,step)) this.vz=0;
        const floor=R.player.groundAt(p.x,p.z,p.y);
        const wasGrounded=this.grounded;
        this.vy-=10.5*step;
        p.y+=this.vy*step;
        // Walking down a stair step stays planted instead of hopping off each tread.
        if(wasGrounded && this.vy<=0 && p.y>floor && p.y-floor<=STEP) p.y=floor;
        this.grounded=p.y<=floor;
        if(this.grounded) { p.y=floor; this.vy=0; }
        else if(this.vy>0 && p.y+1.86>=R.player.headroom(p.x,p.z,p.y)) this.vy=0;
      }
      const distance=Math.hypot(p.x-x,p.z-z), speed=distance/dt;
      // A subtle lean into turns (about the guest's own forward axis), scaled by
      // the real centripetal acceleration and capped at ~5 degrees.
      const lean=cam.first?0:Math.max(-.09,Math.min(.09,.7*speed*wrap(body.rotation.y-heading)/dt/9.8));
      this.lean+=(lean-this.lean)*(1-Math.exp(-8*dt));
      body.rotation.z=this.lean;
      cam.guest.components['guest-motion']?.move(dt,distance,speed);
      // Accepted travel speed and velocity drive the chase camera's realignment.
      cam.update(dt,false,speed,(p.x-x)/dt,(p.z-z)/dt);
      R.interactions.updateNearby(time,cam);
    },

    pause: function () {
      this.onBlur();
    },

    remove: function () {
      this.camera.events.abort();
      window.removeEventListener('keydown', this.onKeyDown);
      window.removeEventListener('keyup', this.onKeyUp);
      window.removeEventListener('blur', this.onBlur);
    },
  });
})();
