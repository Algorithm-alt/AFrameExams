/*
 * ALGORITHM OASIS RESORT - navigation service + dual-perspective walk controller.
 *
 * Collision registry (circle vs rounded AABB), fixed-step movement, facility
 * teleport with a short fade, an automatic guided tour, and the `resort-walk`
 * component (WASD / arrows / sprint). First-person walking, running, braking,
 * sliding and edge-free corner rounding share the same body as third person.
 */
(function () {
  'use strict';

  const R = (window.Resort = window.Resort || {});
  const AFRAME = window.AFRAME;

  const PLAYER_RADIUS = 0.38;
  const EYE_HEIGHT = 1.64;
  // Walking pace levels, the same in both perspectives: [ and ], or the pace chip.
  // Shift (or the joystick at its edge) doubles the selected pace.
  const PACES = [{ name: 'Normal', speed: 2 }, { name: 'Fast', speed: 4 }, { name: 'Fastest', speed: 7 }];
  const SHIFT = 2;
  const START_PACE = 0;
  const WALK_SPEED = PACES[START_PACE].speed;
  const SPRINT_SPEED = WALK_SPEED * SHIFT;
  // The walk starts on the approach drive outside the resort gate (z = 64) so
  // the visitor walks in through the entrance. The bound extends past the gate
  // to give the opening view and backing room; the piers and wing walls have
  // colliders (js/builders.js), leaving the road between the piers as the way in.
  const BOUNDS = { minX: -56, maxX: 56, minZ: -76, maxZ: 76 };
  const START = { x: 0, z: 71.5, yaw: 0, pitch: 0.03 };

  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const smooth = (x, a, b) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

  const staticColliders = [];
  const dynamicColliders = new Map();

  // A collider applies when the guest's body (feet y to y + BODY) overlaps its
  // vertical extent. Colliders without one are ground-level (-1 to 3.4 m).
  const BODY = 1.8;
  const STEP = 0.45;   // highest rise the guest steps up (stairs are 0.2 m); also the snap-down limit
  // First-person locomotion: the selected pace (Shift doubles it), strafing 85% and
  // backpedalling 70% of it. Shift needs mostly-forward input. Acceleration and braking
  // are linear in m/s² (scaled up with the pace, see stepPhysics); sharp direction
  // changes use the turn rate and airborne control is reduced.
  const FIRST = {
    side: 0.85, back: 0.70, runShare: 0.35,
    accel: 16, runAccel: 10, brake: 28, turn: 30, air: 0.4,
  };
  // Third person keeps its existing acceleration and braking rates.
  const THIRD = { accel: 13, brake: 22 };
  // Movement, gravity and contact resolution always run at this fixed step, so a
  // given input timeline produces the same trajectory at any render frame rate.
  const PHYS = { step: 1/120, maxSteps: 12, micro: 0.03, restitution: 1e-4 };
  const level = (c, y) => y < (c.y1 === undefined ? 3.4 : c.y1) && y + BODY > (c.y0 === undefined ? -1 : c.y0);

  // True when a circle of radius r at (x, z) overlaps the collider. The closest
  // point on the AABB gives rounded corners, which lets the body slide naturally
  // around corners and posts while gaps narrower than the body stay blocked.
  function overlaps(x, z, r, c) {
    const px = x < c.x - c.hw ? c.x - c.hw : x > c.x + c.hw ? c.x + c.hw : x;
    const pz = z < c.z - c.hd ? c.z - c.hd : z > c.z + c.hd ? c.z + c.hd : z;
    const dx = x - px, dz = z - pz;
    return dx * dx + dz * dz < r * r;
  }

  function collides(x, z, r, y) {
    const radius = r === undefined ? PLAYER_RADIUS : r;
    const feet = y === undefined ? 0 : y;
    if (x - radius < BOUNDS.minX || x + radius > BOUNDS.maxX) return true;
    if (z - radius < BOUNDS.minZ || z + radius > BOUNDS.maxZ) return true;
    for (let i = 0; i < staticColliders.length; i++) {
      const c = staticColliders[i];
      if (!c.active || !level(c, feet)) continue;
      if (overlaps(x, z, radius, c)) return true;
    }
    for (const c of dynamicColliders.values()) {
      if (!level(c, feet)) continue;
      if (!c.active) {
        if (c.touches?.(x,z,radius)) return true;
        continue;
      }
      if (overlaps(x, z, radius, c)) return true;
    }
    return false;
  }

  // Push a circle out of an axis-aligned collider. Returns false when clear;
  // otherwise writes the unit contact normal and penetration depth into `out`.
  const push = { nx: 0, nz: 0, depth: 0 };
  function aabbPush(x, z, r, c, out) {
    const minX = c.x - c.hw, maxX = c.x + c.hw, minZ = c.z - c.hd, maxZ = c.z + c.hd;
    const px = x < minX ? minX : x > maxX ? maxX : x;
    const pz = z < minZ ? minZ : z > maxZ ? maxZ : z;
    const dx = x - px, dz = z - pz, d2 = dx * dx + dz * dz;
    if (d2 >= r * r) return false;
    if (d2 > 1e-12) {
      const d = Math.sqrt(d2);
      out.nx = dx / d; out.nz = dz / d; out.depth = r - d;
      return true;
    }
    // Centre inside the box (normally prevented by micro-stepping): leave by the nearest face.
    const left = x - minX, right = maxX - x, back = z - minZ, front = maxZ - z;
    const m = Math.min(left, right, back, front);
    if (m === left) { out.nx = -1; out.nz = 0; out.depth = left + r; }
    else if (m === right) { out.nx = 1; out.nz = 0; out.depth = right + r; }
    else if (m === back) { out.nx = 0; out.nz = -1; out.depth = back + r; }
    else { out.nx = 0; out.nz = 1; out.depth = front + r; }
    return true;
  }
  // Remove the velocity component heading into a contact normal.
  function killNormal(w, nx, nz) {
    const vn = w.vx * nx + w.vz * nz;
    if (vn < 0) { w.vx -= vn * nx; w.vz -= vn * nz; }
  }
  // Predicate-only dynamic leaves and low ceilings/headroom at a candidate point.
  function blockedAt(x, z, r, y) {
    if (x - r < BOUNDS.minX || x + r > BOUNDS.maxX || z - r < BOUNDS.minZ || z + r > BOUNDS.maxZ) return true;
    for (const c of dynamicColliders.values()) {
      if (!c.active && !c.push && level(c, y) && c.touches?.(x, z, r)) return true;
    }
    return y + 1.86 >= R.player.headroom(x, z, y);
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
        if (R.ui.toast) R.ui.toast('Returned to the resort entrance');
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
      pace: { default: START_PACE },
      enabled: { default: true },
    },

    init: function () {
      this.keys = {};
      this.virtual = { x: 0, y: 0 };
      this.camera = new R.player.GuestCamera(this.el);
      this.pace = START_PACE;
      this.paceChip = document.getElementById('pace');
      if (this.paceChip) {
        this.paceChip.onclick = () => this.setPace((this.pace + 1) % PACES.length);
      }
      this.setPace(this.data.pace);
      this.reset(START);

      this.onKeyDown = (e) => {
        const tag = (e.target && e.target.tagName) || '';
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (e.target && e.target.isContentEditable)) {
          return;
        }
        if (!this.el.isPlaying || R.ui.blocked()) return;
        // Drone mode owns the keyboard (js/drone.js); the guest stays at rest.
        if (R.drone && R.drone.active) return;
        if (e.metaKey || e.ctrlKey || e.altKey) return;
        if (e.code==='BracketLeft' || e.code==='BracketRight') {
          e.preventDefault();
          if (!e.repeat) this.setPace(this.pace + (e.code==='BracketRight' ? 1 : -1));
          return;
        }
        if (e.code==='KeyV' || e.code==='KeyE' || e.code==='Space') {
          if (e.code==='Space' && tag==='BUTTON' && e.target.matches(':focus-visible')) return;
          e.preventDefault();
          if (e.repeat) return;
          // Sitting, lying or exercising: E, Space and V get up (E via interactions).
          if (R.activities?.active && e.code!=='KeyE') { R.activities.stop(); return; }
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
      // A teleport (facility, tour, arrival) ends an activity where the view lands.
      if (R.activities?.active) R.activities.stop({ stay: true, instant: true });
      this.vx=this.vy=this.vz=0;
      this.lean=0;
      this.grounded=true;
      this.acc=0;
      this.landing=0;
      this.moved=0;
      this.camera.reset(view);
      this.camera.guest.components?.['guest-motion']?.move(0,0,0,true);
    },

    // Walking pace level (0 Normal, 1 Fast, 2 Fastest), shown on the pace chip.
    setPace: function (n) {
      this.pace = Math.max(0, Math.min(PACES.length - 1, Math.round(Number(n) || 0)));
      const chip = this.paceChip, name = PACES[this.pace].name;
      if (chip) {
        chip.querySelector('span').textContent = name;
        chip.setAttribute('aria-label', `Walking speed ${name}, ${this.pace + 1} of ${PACES.length}. Select to change`);
      }
      return this.pace;
    },

    jump: function () {
      const p=this.el.object3D.position;
      // A short hop never bypasses an XZ barrier. Reject low lintels and ceilings.
      if (!this.grounded || R.player.headroom(p.x,p.z,p.y)<p.y+2.35) return;
      this.grounded=false;
      this.vy=3.05;
    },

    setVirtualInput: function (x, y) {
      this.virtual.x = Math.max(-1, Math.min(1, x || 0));
      this.virtual.y = Math.max(-1, Math.min(1, y || 0));
    },

    // One fixed physics step: input → view-relative target velocity → acceleration
    // → collision-resolved travel → gravity and floor following. Fixed stepping makes
    // a given input timeline produce the same trajectory at any render frame rate.
    stepPhysics: function (dt) {
      const p=this.el.object3D.position, cam=this.camera, k=this.keys, v=this.virtual;
      const moveZ=(k.KeyW||k.ArrowUp?1:0)-(k.KeyS||k.ArrowDown?1:0)+v.y;
      const moveX=(k.KeyD||k.ArrowRight?1:0)-(k.KeyA||k.ArrowLeft?1:0)+v.x;
      const s=Math.sin(cam.yaw), c=Math.cos(cam.yaw);
      let sprint=k.ShiftLeft||k.ShiftRight||Math.hypot(v.x,v.y)>.88;
      const input=Math.hypot(moveX,moveZ);
      const first=cam.first;
      let pace=1;
      if(first && input>.01) {
        const forward=moveZ/input;   // 1 = straight ahead, 0 = sideways, -1 = straight back
        sprint=sprint&&forward>FIRST.runShare;
        pace=forward>=0?FIRST.side+(1-FIRST.side)*forward:FIRST.side+(FIRST.back-FIRST.side)*-forward;
      }
      // Acceleration and braking scale with the pace, so Fast and Fastest reach their
      // speed and stop in about the same time as Normal.
      const walkSpeed=PACES[this.pace].speed, gain=walkSpeed/PACES[0].speed;
      const base=walkSpeed*(sprint?SHIFT:1);
      const scale=base*pace/Math.max(1,input);
      // Camera-relative input in world space; its length is the requested speed.
      const wx=(c*moveX-s*moveZ)*scale, wz=(-s*moveX-c*moveZ)*scale;
      const wanted=Math.hypot(wx,wz);
      const body=cam.guest.object3D, heading=body.rotation.y;
      let tx=wx, tz=wz, accelerate=wanted>.01;
      if(first) {
        // First person strafes directly; the hidden body keeps the view heading. While
        // it is still visible during the V transition it turns at the normal rate.
        const diff=wrap(cam.yaw-heading), limit=12*dt;
        body.rotation.y=body.visible?wrap(heading+Math.max(-limit,Math.min(limit,diff))):cam.yaw;
      } else if(wanted>.01) {
        // Third person: unchanged turn-toward-input model with a pivot on reversal.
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
      // Velocity approaches the target at a rate limit (linear acceleration in m/s²).
      const ax=tx-this.vx, az=tz-this.vz, delta=Math.hypot(ax,az);
      if(delta>1e-9) {
        const now=Math.hypot(this.vx,this.vz);
        let rate;
        if(first) {
          const dot=tx*this.vx+tz*this.vz, cos=now>.05&&wanted>.01?dot/(now*wanted):1;
          if(wanted<=.01) rate=FIRST.brake;
          else if(now>.05&&dot<0) rate=FIRST.brake;       // reversing against travel
          else if(now>.05&&cos<.86) rate=FIRST.turn;      // sharp direction change
          else if(wanted<now-.02) rate=FIRST.brake;       // slowing (for example run to walk)
          else if(now<walkSpeed-.01) rate=FIRST.accel;    // walking pace or breakaway
          else rate=wanted>walkSpeed+.05?FIRST.runAccel:FIRST.accel;
          if(!this.grounded) rate*=FIRST.air;
        } else {
          // Third person keeps its existing acceleration/braking rules.
          const firm=!accelerate||(tx*this.vx+tz*this.vz<0);
          rate=firm?THIRD.brake:THIRD.accel;
        }
        rate*=gain;
        const step=rate*dt;
        if(delta<=step) {this.vx=tx; this.vz=tz;}
        else {this.vx+=ax*step/delta; this.vz+=az*step/delta;}
      }
      // Horizontal travel in micro-steps, pushing out of obstacles with true contact
      // normals. The remaining velocity slides along each surface; corners are rounded
      // by the body circle, while gaps narrower than the body still block it.
      const radius=PLAYER_RADIUS;
      const micro=Math.max(1,Math.ceil(Math.hypot(this.vx,this.vz)*dt/PHYS.micro));
      const mdt=dt/micro;
      for(let m=0;m<micro;m++) {
        const prevX=p.x, prevZ=p.z;
        p.x+=this.vx*mdt; p.z+=this.vz*mdt;
        for(let iter=0;iter<4;iter++) {
          let moved=false;
          if(p.x-radius<BOUNDS.minX) {p.x=BOUNDS.minX+radius; if(this.vx<0) this.vx=0; moved=true;}
          else if(p.x+radius>BOUNDS.maxX) {p.x=BOUNDS.maxX-radius; if(this.vx>0) this.vx=0; moved=true;}
          if(p.z-radius<BOUNDS.minZ) {p.z=BOUNDS.minZ+radius; if(this.vz<0) this.vz=0; moved=true;}
          else if(p.z+radius>BOUNDS.maxZ) {p.z=BOUNDS.maxZ-radius; if(this.vz>0) this.vz=0; moved=true;}
          for(let i=0;i<staticColliders.length;i++) {
            const col=staticColliders[i];
            if(!col.active||!level(col,p.y)) continue;
            if(aabbPush(p.x,p.z,radius,col,push)) {
              p.x+=push.nx*(push.depth+PHYS.restitution); p.z+=push.nz*(push.depth+PHYS.restitution);
              killNormal(this,push.nx,push.nz); moved=true;
            }
          }
          for(const col of dynamicColliders.values()) {
            if(!level(col,p.y)) continue;
            if(!col.active) {
              if(col.push) {
                const r=col.push(p.x,p.z,radius);
                if(r) {
                  p.x+=r.nx*(r.depth+PHYS.restitution); p.z+=r.nz*(r.depth+PHYS.restitution);
                  killNormal(this,r.nx,r.nz); moved=true;
                }
              }
              continue;
            }
            if(aabbPush(p.x,p.z,radius,col,push)) {
              p.x+=push.nx*(push.depth+PHYS.restitution); p.z+=push.nz*(push.depth+PHYS.restitution);
              killNormal(this,push.nx,push.nz); moved=true;
            }
          }
          if(!moved) break;
        }
        // Predicate-only door leaves (no push function) and low ceilings/lintels:
        // keep the move on whichever axis stays clear, otherwise stop.
        if(blockedAt(p.x,p.z,radius,p.y)) {
          const keepX=p.x!==prevX&&!blockedAt(prevX,p.z,radius,p.y);
          const keepZ=p.z!==prevZ&&!blockedAt(p.x,prevZ,radius,p.y);
          if(keepX) {p.x=prevX; if(this.vx) this.vx=0;}
          else if(keepZ) {p.z=prevZ; if(this.vz) this.vz=0;}
          else if(p.x!==prevX||p.z!==prevZ) {p.x=prevX; p.z=prevZ; this.vx=0; this.vz=0;}
        }
      }
      // Vertical: gravity, stair snap-down, landing impact and ceilings.
      const floor=R.player.groundAt(p.x,p.z,p.y);
      const wasGrounded=this.grounded;
      this.vy-=10.5*dt;
      p.y+=this.vy*dt;
      // Walking down a stair step stays planted instead of hopping off each tread.
      if(wasGrounded&&this.vy<=0&&p.y>floor&&p.y-floor<=STEP) p.y=floor;
      this.grounded=p.y<=floor;
      if(this.grounded) {
        if(!wasGrounded&&this.vy<-1.2) this.landing=Math.max(this.landing,-this.vy);
        p.y=floor; this.vy=0;
      } else if(this.vy>0&&p.y+1.86>=R.player.headroom(p.x,p.z,p.y)) this.vy=0;
    },

    tick: function (time, dtMs) {
      this.camera.checkLock();
      // v4.9.7: wardrobe doors and curtains on the move, air-conditioner airflow (also
      // while the drone flies or a panel is open).
      R.activities?.animate?.(Math.max(0,Math.min(dtMs||16,80))/1000);
      if (!this.data.enabled || R.ui.blocked()) return;
      const dt=Math.max(0,Math.min(dtMs||16,80))/1000;
      if (!dt) return;
      const p=this.el.object3D.position, cam=this.camera, body=cam.guest.object3D;
      cam.smoothLook(dt);
      this.landing=0; this.moved=0;
      // Sitting, lying or exercising (js/activities.js): the body holds its pose and
      // physics waits; any movement input gets up.
      const act=R.activities;
      if (act?.active) {
        const k=this.keys, v=this.virtual;
        const input=k.KeyW||k.KeyA||k.KeyS||k.KeyD||k.ArrowUp||k.ArrowDown||k.ArrowLeft||k.ArrowRight||Math.hypot(v.x,v.y)>.25;
        if (act.steerable) {
          // v4.9.6: in the pool the movement keys swim (camera-relative, Shift faster).
          const flying=R.drone && R.drone.active;
          const mz=flying?0:(k.KeyW||k.ArrowUp?1:0)-(k.KeyS||k.ArrowDown?1:0)+v.y;
          const mx=flying?0:(k.KeyD||k.ArrowRight?1:0)-(k.KeyA||k.ArrowLeft?1:0)+v.x;
          const s=Math.sin(cam.yaw), c=Math.cos(cam.yaw), n=Math.max(1,Math.hypot(mx,mz));
          act.steer((c*mx-s*mz)/n,(-s*mx-c*mz)/n,k.ShiftLeft||k.ShiftRight||Math.hypot(v.x,v.y)>.88);
        } else if (input && !act.leaving && !(R.drone && R.drone.active)) act.stop();
        this.acc=0; this.vx=this.vz=0;
        act.tick(dt);
        if (act.active) {
          const m=act.motion?.();
          cam.update(dt,false,m?m.speed:0,m?m.vx:0,m?m.vz:0);
          R.interactions.updateNearby(time,cam);
          return;
        }
      }
      const heading=body.rotation.y;
      this.acc+=dt;
      let steps=0;
      while(this.acc>=PHYS.step && steps<PHYS.maxSteps) {
        const x=p.x, z=p.z;
        this.stepPhysics(PHYS.step);
        this.moved+=Math.hypot(p.x-x,p.z-z);
        this.acc-=PHYS.step; steps++;
      }
      if(steps===PHYS.maxSteps) this.acc=0;   // drop unused time after a long stall
      const speed=Math.hypot(this.vx,this.vz);
      // A subtle lean into turns (third person only), capped at ~5 degrees.
      const lean=cam.first?0:Math.max(-.09,Math.min(.09,.7*speed*wrap(body.rotation.y-heading)/dt/9.8));
      this.lean+=(lean-this.lean)*(1-Math.exp(-8*dt));
      body.rotation.z=this.lean;
      // Accepted travel drives the walk/run animation phase; velocity drives its blend.
      cam.guest.components['guest-motion']?.move(dt,this.moved,speed);
      act?.overlay?.(dt);   // v4.9.6: the reach towards a switch (air conditioning, fan, towel)
      cam.update(dt,false,speed,this.vx,this.vz);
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
