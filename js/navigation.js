/*
 * ALGORITHM HAVEN RESORT - navigation service + first-person walk controller.
 *
 * Collision registry (circle vs expanded AABB), facility teleport with a short fade,
 * an automatic guided tour, and the `resort-walk` component (WASD / arrows / sprint).
 */
(function () {
  'use strict';

  const R = (window.Resort = window.Resort || {});
  const AFRAME = window.AFRAME;

  const PLAYER_RADIUS = 0.38;
  const EYE_HEIGHT = 1.7;
  const WALK_SPEED = 3.4;
  const SPRINT_SPEED = 6.0;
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
      if (!c.active) continue;
      if (x > c.x - c.hw - radius && x < c.x + c.hw + radius && z > c.z - c.hd - radius && z < c.z + c.hd + radius) {
        return true;
      }
    }
    return false;
  }

  const tour = {
    active: false,
    index: -1,
    timer: 0,
    dwell: 8000,
    token: 0,
  };

  function emitTour() {
    const detail = {
      active: tour.active,
      index: tour.index,
      total: R.tourOrder.length,
      id: tour.active ? R.tourOrder[tour.index] : null,
    };
    document.dispatchEvent(new CustomEvent('resort-tour', { detail }));
  }

  function getRig() {
    return document.getElementById('camera-rig');
  }

  function getCamera() {
    return document.getElementById('camera');
  }

  function applyView(view, instant) {
    const rig = getRig();
    const cam = getCamera();
    if (!rig) return;
    const pos = rig.object3D.position;
    pos.x = view.x;
    pos.z = view.z;
    pos.y = 0;
    if (cam) {
      const lc = cam.components['look-controls'];
      if (lc && lc.yawObject && lc.pitchObject) {
        lc.yawObject.rotation.y = view.yaw || 0;
        lc.pitchObject.rotation.x = view.pitch || 0;
      } else {
        cam.object3D.rotation.set(view.pitch || 0, view.yaw || 0, 0);
      }
      cam.object3D.position.y = EYE_HEIGHT;
    }
    rig.emit('resort-teleported', { x: view.x, z: view.z, instant: !!instant }, false);
  }

  function getView() {
    const rig = getRig();
    const cam = getCamera();
    const yawObj = cam && cam.components['look-controls'] && cam.components['look-controls'].yawObject;
    const pitchObj = cam && cam.components['look-controls'] && cam.components['look-controls'].pitchObject;
    return {
      x: rig ? rig.object3D.position.x : 0,
      z: rig ? rig.object3D.position.z : 0,
      yaw: yawObj ? yawObj.rotation.y : 0,
      pitch: pitchObj ? pitchObj.rotation.x : 0,
    };
  }

  function teleportTo(id, opts) {
    const options = opts || {};
    const facility = R.getFacility(id);
    if (!facility) return false;
    if (options.source !== 'guided') tourStop();
    const apply = () => {
      applyView(facility.view, false);
      if (R.ui) {
        if (R.ui.setActiveFacility) R.ui.setActiveFacility(id);
        if (R.ui.toast) R.ui.toast('Arrived at ' + facility.shortName);
      }
      if (options.openInfo) R.ui.openInfo(id);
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

  function tourStep() {
    if (!tour.active) return;
    tour.index += 1;
    if (tour.index >= R.tourOrder.length) {
      tour.active = false;
      tour.index = -1;
      window.clearTimeout(tour.timer);
      emitTour();
      if (R.ui && R.ui.toast) R.ui.toast('Guided tour complete — explore freely');
      return;
    }
    const id = R.tourOrder[tour.index];
    const token = tour.token;
    emitTour();
    teleportTo(id, { openInfo: true, source: 'guided' });
    tour.timer = window.setTimeout(() => {
      if (token === tour.token && tour.active) tourStep();
    }, tour.dwell);
  }

  function startGuidedTour() {
    tour.token += 1;
    tour.active = true;
    tour.index = -1;
    if (R.ui && R.ui.closeInfo) R.ui.closeInfo();
    if (R.ui && R.ui.toast) R.ui.toast('Guided tour started');
    tourStep();
  }

  function tourStop() {
    if (!tour.active) return;
    tour.token += 1;
    tour.active = false;
    tour.index = -1;
    window.clearTimeout(tour.timer);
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
  // resort-walk — first-person movement applied to the camera rig.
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
      const THREE = AFRAME.THREE;
      this.forward = new THREE.Vector3();
      this.right = new THREE.Vector3();
      this.up = new THREE.Vector3(0, 1, 0);

      this.onKeyDown = (e) => {
        const tag = (e.target && e.target.tagName) || '';
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (e.target && e.target.isContentEditable)) {
          return;
        }
        if (!this.el.isPlaying || R.ui.blocked()) return;
        if (e.code.startsWith('Arrow')) e.preventDefault();
        this.keys[e.code] = true;
      };
      this.onKeyUp = (e) => {
        this.keys[e.code] = false;
      };
      this.onBlur = () => {
        this.keys = {};
        this.setVirtualInput(0, 0);
      };
      window.addEventListener('keydown', this.onKeyDown);
      window.addEventListener('keyup', this.onKeyUp);
      window.addEventListener('blur', this.onBlur);
    },

    setVirtualInput: function (x, y) {
      this.virtual.x = Math.max(-1, Math.min(1, x || 0));
      this.virtual.y = Math.max(-1, Math.min(1, y || 0));
    },

    tick: function (time, dtMs) {
      if (!this.data.enabled || R.ui.blocked()) return;
      const rig = this.el.object3D;
      const cam = this.el.sceneEl && this.el.sceneEl.camera;
      if (!cam) return;

      const k = this.keys;
      const moveZ = (k.KeyW || k.ArrowUp ? 1 : 0) - (k.KeyS || k.ArrowDown ? 1 : 0) + this.virtual.y;
      const moveX = (k.KeyD || k.ArrowRight ? 1 : 0) - (k.KeyA || k.ArrowLeft ? 1 : 0) + this.virtual.x;

      const dt = Math.min(dtMs || 16, 60) / 1000;
      if (!moveZ && !moveX) return;

      cam.getWorldDirection(this.forward);
      this.forward.y = 0;
      if (this.forward.lengthSq() < 1e-6) return;
      this.forward.normalize();
      this.right.crossVectors(this.forward, this.up).normalize();

      const sprint = !!(k.ShiftLeft || k.ShiftRight);
      const speed = sprint ? this.data.sprintSpeed : this.data.speed;
      let dx = this.forward.x * moveZ + this.right.x * moveX;
      let dz = this.forward.z * moveZ + this.right.z * moveX;
      const len = Math.hypot(dx, dz);
      if (len < 1e-6) return;
      dx = (dx / len) * speed * dt;
      dz = (dz / len) * speed * dt;

      const nav = R.navigation;
      const px = rig.position.x;
      const pz = rig.position.z;
      let nx = px;
      let nz = pz;
      if (!nav.collides(px + dx, pz)) nx = px + dx;
      if (!nav.collides(nx, pz + dz)) nz = pz + dz;
      rig.position.x = nx;
      rig.position.z = nz;

    },

    pause: function () {
      this.onBlur();
    },

    remove: function () {
      window.removeEventListener('keydown', this.onKeyDown);
      window.removeEventListener('keyup', this.onKeyUp);
      window.removeEventListener('blur', this.onBlur);
    },
  });
})();
