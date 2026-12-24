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

  const staticColliders = [];
  const dynamicColliders = new Map();

  function collides(x, z, r) {
    const radius = r === undefined ? PLAYER_RADIUS : r;
    if (x - radius < BOUNDS.minX || x + radius > BOUNDS.maxX) return true;
    if (z - radius < BOUNDS.minZ || z + radius > BOUNDS.maxZ) return true;
    for (let i = 0; i < staticColliders.length; i++) {
      const c = staticColliders[i];
      if (!c.active) continue;
      if (x > c.x - c.hw - radius && x < c.x + c.hw + radius && z > c.z - c.hd - radius && z < c.z + c.hd + radius) {
        return true;
      }
    }
    for (const c of dynamicColliders.values()) {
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
        this.setVirtualInput(0, 0);
      };
      window.addEventListener('keydown', this.onKeyDown);
      window.addEventListener('keyup', this.onKeyUp);
      window.addEventListener('blur', this.onBlur);
    },

    reset: function (view) {
      this.vx=this.vy=this.vz=0;
      this.grounded=true;
      this.camera.reset(view);
      this.camera.guest.components?.['guest-motion']?.move(0,0,0,true);
    },

    jump: function () {
      const p=this.el.object3D.position;
      // A short hop never bypasses an XZ barrier. Reject low lintels and ceilings.
      if (!this.grounded || R.player.headroom(p.x,p.z)<p.y+2.35) return;
      this.grounded=false;
      this.vy=3.05;
    },

    setVirtualInput: function (x, y) {
      this.virtual.x = Math.max(-1, Math.min(1, x || 0));
      this.virtual.y = Math.max(-1, Math.min(1, y || 0));
    },

    tick: function (time, dtMs) {
      if (!this.data.enabled || R.ui.blocked()) return;
      const p=this.el.object3D.position;
      const cam=this.camera;
      const k = this.keys;
      const moveZ = (k.KeyW || k.ArrowUp ? 1 : 0) - (k.KeyS || k.ArrowDown ? 1 : 0) + this.virtual.y;
      const moveX = (k.KeyD || k.ArrowRight ? 1 : 0) - (k.KeyA || k.ArrowLeft ? 1 : 0) + this.virtual.x;

      const dt=Math.min(dtMs || 16,80)/1000;
      const s=Math.sin(cam.yaw), c=Math.cos(cam.yaw);
      const sprint=k.ShiftLeft || k.ShiftRight || Math.hypot(this.virtual.x,this.virtual.y)>.88;
      const scale=(sprint?this.data.sprintSpeed:this.data.speed)/Math.max(1,Math.hypot(moveX,moveZ));
      const ax=(c*moveX-s*moveZ)*scale-this.vx;
      const az=(-s*moveX-c*moveZ)*scale-this.vz;
      const approach=Math.min(1,dt*(moveX||moveZ?13:22)/(Math.hypot(ax,az)||1));
      this.vx+=ax*approach;
      this.vz+=az*approach;
      const x=p.x,z=p.z;
      // Small substeps keep narrow openings and step edges stable on slower devices.
      const steps=Math.ceil(dt/.02), step=dt/steps;
      for(let i=0;i<steps;i++) {
        const nx=p.x+this.vx*step, nz=p.z+this.vz*step;
        if(this.vx && !collides(nx,p.z) && p.y+1.86<R.player.headroom(nx,p.z)) p.x=nx;
        else this.vx=0;
        if(this.vz && !collides(p.x,nz) && p.y+1.86<R.player.headroom(p.x,nz)) p.z=nz;
        else this.vz=0;
        const floor=R.player.groundAt(p.x,p.z);
        this.vy-=10.5*step;
        p.y+=this.vy*step;
        this.grounded=p.y<=floor;
        if(this.grounded) { p.y=floor; this.vy=0; }
        else if(this.vy>0 && p.y+1.86>=R.player.headroom(p.x,p.z)) this.vy=0;
      }
      const distance=Math.hypot(p.x-x,p.z-z);
      if(distance>1e-5) {
        const body=cam.guest.object3D;
        const angle=Math.atan2(x-p.x,z-p.z)-body.rotation.y;
        body.rotation.y+=Math.atan2(Math.sin(angle),Math.cos(angle))*(1-Math.exp(-18*dt));
      }
      cam.guest.components['guest-motion']?.move(dt,distance,distance/dt);
      // Accepted travel speed drives the chase camera's realignment strength.
      cam.update(dt,false,distance/dt);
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
