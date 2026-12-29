/*
 * ALGORITHM OASIS RESORT - custom A-Frame ECS components.
 *
 * Components registered here:
 *   shared-material      reuse a small cache of THREE materials (performance)
 *   interactive-object   hover + click behaviour for any 3D object
 *   facility-info        binds a facility's content to an entity and opens its panel
 *   facility-navigation  teleports the visitor to a facility viewpoint
 *   water-animation      scrolls water normal maps (pool, fountains, spa)
 *   day-night-cycle      functional sun / sky / lamp / fog simulation
 *   sway-animation       wind sway for palms, canopies and tropical leaves
 *   rotating-object      ceiling fans, marker rings
 *   door-interaction     animated, collidable opening/closing doors
 *   collider-box         registers a static AABB collider with the navigation service
 *
 * Extra animation components (fountain-jet, cloud-drift, pulse-animation) live in animations.js.
 */
(function () {
  'use strict';

  const R = (window.Resort = window.Resort || {});
  const AFRAME = window.AFRAME;

  let uidCounter = 0;
  const clamp01 = (v) => Math.max(0, Math.min(1, v));
  const smoothstep = (a, b, x) => {
    const t = clamp01((x - a) / (b - a));
    return t * t * (3 - 2 * t);
  };

  // --------------------------------------------------------------------------
  // shared-material — one THREE material shared by many entities
  // --------------------------------------------------------------------------
  AFRAME.registerComponent('shared-material', {
    schema: {
      preset: { default: 'plaster' },
    },

    init: function () {
      this.applyMaterial = this.applyMaterial.bind(this);
      this.el.addEventListener('object3dset', this.applyMaterial);
      this.el.addEventListener('model-loaded', this.applyMaterial);
      this.applyMaterial();
    },

    update: function (oldData) {
      if (oldData && oldData.preset !== this.data.preset) this.applyMaterial();
    },

    applyMaterial: function () {
      const mesh = this.el.getObject3D('mesh');
      if (!mesh) return;
      const material = R.materials.get(this.data.preset);
      if (!material) return;
      mesh.traverse((node) => {
        if (node.isMesh) node.material = material;
      });
    },

    remove: function () {
      this.el.removeEventListener('object3dset', this.applyMaterial);
      this.el.removeEventListener('model-loaded', this.applyMaterial);
    },
  });

  // --------------------------------------------------------------------------
  // interactive-object — hover highlight, tooltip and click dispatch
  // --------------------------------------------------------------------------
  AFRAME.registerComponent('interactive-object', {
    schema: {
      label: { default: 'Interact' },
      action: { default: 'info' }, // info | visit | bell | door
      target: { default: '' },
      hoverScale: { default: 1.06 },
      enabled: { default: true },
    },

    init: function () {
      this.hovered = false;
      this.leaveTimer = 0;
      this.baseScale = null;
      this.prevHighlight = null;
      this.onEnter = this.onEnter.bind(this);
      this.onLeave = this.onLeave.bind(this);
      this.onClick = this.onClick.bind(this);
      this.el.classList.add('interactive');
      this.el.addEventListener('mouseenter', this.onEnter);
      this.el.addEventListener('mouseleave', this.onLeave);
      this.el.addEventListener('click', this.onClick);
    },

    update: function () {
      if (!this.data.enabled) this.clearHover();
    },

    onEnter: function () {
      if (!this.data.enabled) return;
      window.clearTimeout(this.leaveTimer);
      if (this.hovered) return;
      this.hovered = true;

      const obj = this.el.object3D;
      if (!this.baseScale) this.baseScale = obj.scale.clone();
      obj.scale.copy(this.baseScale).multiplyScalar(this.data.hoverScale);

      // Entities with their own (non-shared) material also get a warm emissive glow.
      if (!this.el.components['shared-material'] && this.el.components.material) {
        const mat = this.el.components.material.material;
        if (mat && mat.emissive && mat.emissive.isColor) {
          this.prevHighlight = { color: mat.emissive.clone(), intensity: mat.emissiveIntensity };
          mat.emissive.set('#d6b56d');
          mat.emissiveIntensity = 0.85;
        }
      }

      document.dispatchEvent(
        new CustomEvent('resort:hover', { detail: { label: this.data.label, action: this.data.action, el: this.el } })
      );
    },

    onLeave: function () {
      if (!this.hovered) return;
      window.clearTimeout(this.leaveTimer);
      this.leaveTimer = window.setTimeout(() => this.clearHover(), 70);
    },

    clearHover: function () {
      if (!this.hovered) return;
      this.hovered = false;
      const obj = this.el.object3D;
      if (this.baseScale) obj.scale.copy(this.baseScale);
      if (this.prevHighlight && this.el.components.material) {
        const mat = this.el.components.material.material;
        if (mat && mat.emissive) {
          mat.emissive.copy(this.prevHighlight.color);
          mat.emissiveIntensity = this.prevHighlight.intensity;
        }
        this.prevHighlight = null;
      }
      document.dispatchEvent(new CustomEvent('resort:hover-end'));
    },

    onClick: function (evt) {
      if (!this.data.enabled || (evt && R.interactions.wasDragging?.())) return;
      evt && evt.stopPropagation && evt.stopPropagation();
      const detail = {
        action: this.data.action,
        target: this.data.target,
        label: this.data.label,
        el: this.el,
      };
      this.el.emit('interacted', detail, false);
      const sceneEl = this.el.sceneEl;
      if (sceneEl) sceneEl.emit('resort-interact', detail);
    },

    remove: function () {
      window.clearTimeout(this.leaveTimer);
      this.el.removeEventListener('mouseenter', this.onEnter);
      this.el.removeEventListener('mouseleave', this.onLeave);
      this.el.removeEventListener('click', this.onClick);
      if (this.hovered) document.dispatchEvent(new CustomEvent('resort:hover-end'));
    },
  });

  // --------------------------------------------------------------------------
  // facility-info — binds facility content to an entity and opens the info panel
  // --------------------------------------------------------------------------
  AFRAME.registerComponent('facility-info', {
    schema: {
      facility: { default: '' },
    },

    init: function () {
      this.facility = null;
      this.onInteract = this.onInteract.bind(this);
    },

    update: function () {
      this.facility = R.getFacility(this.data.facility);
      if (!this.facility) {
        console.warn('[facility-info] Unknown facility:', this.data.facility);
      }
    },

    getFacility: function () {
      return this.facility;
    },

    show: function (opts) {
      if (!this.facility) return;
      this.el.emit('facility-info-shown', { facility: this.facility.id }, false);
      if (R.ui && typeof R.ui.openInfo === 'function') {
        R.ui.openInfo(this.facility.id, opts || {});
      }
    },

    onInteract: function () {
      this.show();
    },

    remove: function () {
      this.facility = null;
    },
  });

  // --------------------------------------------------------------------------
  // facility-navigation — teleports the visitor to a facility viewpoint
  // --------------------------------------------------------------------------
  AFRAME.registerComponent('facility-navigation', {
    schema: {
      facility: { default: '' },
      openInfo: { default: true },
    },

    init: function () {
      this.go = this.go.bind(this);
    },

    go: function (opts) {
      const id = this.data.facility;
      const facility = R.getFacility(id);
      if (!facility || !R.navigation) return;
      const openInfo = opts && opts.openInfo !== undefined ? opts.openInfo : this.data.openInfo;
      R.navigation.teleportTo(id, { openInfo: openInfo, source: 'marker' });
    },

    remove: function () {
      this.go = null;
    },
  });

  // --------------------------------------------------------------------------
  // water-animation — scrolls the shared water normal map (and map/emissiveMap)
  // --------------------------------------------------------------------------
  AFRAME.registerComponent('water-animation', {
    schema: {
      speedX: { default: 0.012 },
      speedY: { default: 0.02 },
      enabled: { default: true },
    },

    init: function () {
      this.surfaces = [];
      this.collect = this.collect.bind(this);
      this.el.addEventListener('object3dset', this.collect);
      this.collect();
    },

    collect: function () {
      const surfaces = [];
      const add = (tex, kind, factor) => {
        if (!tex) return;
        if (surfaces.some((s) => s.tex === tex && s.kind === kind)) return;
        const start = tex.offset ? tex.offset.clone() : { x: 0, y: 0 };
        surfaces.push({ tex, kind, factor, u: start.x || 0, v: start.y || 0 });
      };

      let material = null;
      const preset = this.el.getAttribute('shared-material');
      const pname = preset && (preset.preset || preset);
      if (pname) {
        material = R.materials.get(pname);
      } else if (this.el.components.material) {
        material = this.el.components.material.material;
      }
      if (material) {
        add(material.map, 'map', 1);
        add(material.normalMap, 'normalMap', 1.35);
        add(material.emissiveMap, 'emissiveMap', 1.15);
      }
      this.surfaces = surfaces;
    },

    tick: function (time, dt) {
      if (!this.data.enabled || !this.surfaces.length) return;
      const step = Math.min(dt || 16, 100) / 1000;
      for (let i = 0; i < this.surfaces.length; i++) {
        const s = this.surfaces[i];
        s.u = (s.u + this.data.speedX * step * s.factor) % 1;
        s.v = (s.v + this.data.speedY * step * s.factor) % 1;
        s.tex.offset.set(s.u, s.v);
      }
    },

    remove: function () {
      this.el.removeEventListener('object3dset', this.collect);
      this.surfaces = [];
    },
  });

  // --------------------------------------------------------------------------
  // sway-animation — gentle wind sway around the entity's origin
  // --------------------------------------------------------------------------
  AFRAME.registerComponent('sway-animation', {
    schema: {
      amp: { default: 1.2 }, // degrees
      speed: { default: 0.8 },
      phase: { default: 0 },
      axis: { default: 'z' },
      secondary: { default: 0 },
    },

    init: function () {
      this.base = null;
      this.DEG = Math.PI / 180;
    },

    tick: function (time) {
      const obj = this.el.object3D;
      if (!this.base) this.base = obj.rotation.clone();
      const t = time * 0.001 * this.data.speed + this.data.phase;
      const angle = Math.sin(t) * this.data.amp * this.DEG;
      obj.rotation[this.data.axis] = this.base[this.data.axis] + angle;
      if (this.data.secondary) {
        obj.rotation.x = this.base.x + Math.sin(t * 0.7 + 1.1) * this.data.secondary * this.DEG;
      }
    },

    remove: function () {
      if (this.base) this.el.object3D.rotation.copy(this.base);
    },
  });

  // --------------------------------------------------------------------------
  // rotating-object — continuous rotation at a constant angular speed (deg/s)
  // --------------------------------------------------------------------------
  AFRAME.registerComponent('rotating-object', {
    schema: {
      speed: { default: 90 },
      axis: { default: 'y' },
      enabled: { default: true },
    },

    init: function () {
      this.base = null;
      this.angle = 0;
      this.rate = null;   // current speed (deg/s), easing to `speed` or to rest
    },

    // v4.9.6: the angle accumulates, so switching off (enabled: false, the villa fan's
    // switch) winds the blades down over about two seconds and switching on winds them
    // back up, without a jump.
    tick: function (time, dt) {
      const obj = this.el.object3D;
      const axis = this.data.axis;
      if (this.base === null) this.base = obj.rotation[axis];
      const target = this.data.enabled ? this.data.speed : 0;
      if (this.rate === null) this.rate = target;
      const step = Math.min(Math.max(dt || 0, 0), 100) * 0.001;
      this.rate += (target - this.rate) * (1 - Math.exp(-1.6 * step));
      if (Math.abs(this.rate) < 0.5 && target === 0) this.rate = 0;
      if (!this.rate) return;
      this.angle = (this.angle + this.rate * step) % 360;
      obj.rotation[axis] = this.base + (this.angle * Math.PI) / 180;
    },

    remove: function () {
      if (this.base !== null) this.el.object3D.rotation[this.data.axis] = this.base;
    },
  });

  // --------------------------------------------------------------------------
  // day-night-cycle — sun arc, sky cross-fade, lamps, fog, night lights
  // --------------------------------------------------------------------------
  AFRAME.registerComponent('day-night-cycle', {
    schema: {
      time: { default: 13.5 }, // hours, 0..24
      auto: { default: true },
      cycleSeconds: { default: 360 },
    },

    init: function () {
      const THREE = AFRAME.THREE;
      this.hours = this.data.time;
      this.autoTime = !!this.data.auto;
      this.ready = false;
      this.refs = null;
      this._accum = 0;
      this._lastEmit = 0;
      this._lastKey = '';
      this.onSceneLoaded = this.onSceneLoaded.bind(this);

      this.C = {
        sunDay: new THREE.Color('#fff4e0'),
        sunGold: new THREE.Color('#ffa45c'),
        sunNight: new THREE.Color('#93a9d8'),
        hemiDay: new THREE.Color('#d6ebff'),
        // v4.9.5 night fill: moonlit blue sky, a green-grey bounce off the lawns.
        hemiNight: new THREE.Color('#33466e'),
        gndDay: new THREE.Color('#7c8460'),
        gndNight: new THREE.Color('#2a3828'),
        ambDay: new THREE.Color('#fff4e8'),
        ambNight: new THREE.Color('#46557a'),
        skyDayTint: new THREE.Color('#a1d4ff'),
        skyNightTint: new THREE.Color('#4a5878'),
        skyGoldTint: new THREE.Color('#ffd2a6'),
        fogDay: new THREE.Color('#cfe3ec'),
        fogGold: new THREE.Color('#ffd2ad'),
        fogNight: new THREE.Color('#0e1626'),
        cloudDay: new THREE.Color('#ffffff'),
        cloudNight: new THREE.Color('#39445e'),
        waterDay: new THREE.Color('#2f9fb8'),
        waterNight: new THREE.Color('#1b4a63'),
        // Conference lantern diffuser: daylight by day, a warm cove glow at night.
        lanternDay: new THREE.Color('#f2f6ff'),
        lanternNight: new THREE.Color('#ffd29c'),
      };
      this.tmp = new THREE.Color();
      this.tmp2 = new THREE.Color();
      if (this.el.sceneEl.hasLoaded) this.onSceneLoaded();
      else this.el.sceneEl.addEventListener('loaded', this.onSceneLoaded, { once: true });
    },

    onSceneLoaded: function () {
      const sc = this.el.sceneEl;
      const byId = (id) => sc.querySelector('#' + id);
      this.refs = {
        sun: byId('sun'),
        hemi: byId('hemi'),
        ambient: byId('ambient'),
        skyDay: byId('sky-day'),
        skyNight: byId('sky-night'),
        nightLights: Array.from(sc.querySelectorAll('[data-night-light]')).map((el) => ({
          el,
          base: parseFloat(el.dataset.baseIntensity || '1'),
        })),
      };
      this.ready = true;
      this.apply(true);
      this.emitTime(true);
    },

    update: function (oldData) {
      if (!oldData) return;
      if (oldData.time !== this.data.time) {
        this.hours = this.data.time;
        if (this.ready) {
          this.apply(true);
          this.emitTime(true);
        }
      }
      if (oldData.auto !== this.data.auto) this.autoTime = !!this.data.auto;
    },

    tick: function (time, dt) {
      if (!this.ready || !this.autoTime) return;
      const stepMs = Math.min(dt || 16, 100);
      this.hours = (this.hours + (stepMs / 1000) * (24 / this.data.cycleSeconds)) % 24;
      this._accum += stepMs;
      if (this._accum >= 140) {
        this._accum = 0;
        this.apply(false);
      }
      this.emitTime(false);
    },

    getPhaseLabel: function () {
      const h = this.hours;
      if (h < 5) return 'Night';
      if (h < 7) return 'Sunrise';
      if (h < 12) return 'Morning';
      if (h < 14) return 'Midday';
      if (h < 17) return 'Afternoon';
      if (h < 19) return 'Golden hour';
      if (h < 20.5) return 'Dusk';
      return 'Night';
    },

    getState: function () {
      return { hours: this.hours, label: this.getPhaseLabel(), auto: this.autoTime };
    },

    emitTime: function (force) {
      const now = performance.now();
      if (!force && now - this._lastEmit < 450) return;
      this._lastEmit = now;
      const state = this.getState();
      this.el.emit('daynight-change', state, false);
      if (R.animations && typeof R.animations.onTimeChanged === 'function') {
        R.animations.onTimeChanged(state);
      }
    },

    setTime: function (hours, opts) {
      const options = opts || {};
      if (options.auto !== undefined) this.autoTime = !!options.auto;
      const normalized = ((hours % 24) + 24) % 24;
      this.hours = normalized;
      this.el.setAttribute('day-night-cycle', { time: normalized, auto: this.autoTime });
      if (this.ready) {
        this.apply(true);
        this.emitTime(true);
      }
    },

    setAuto: function (enabled) {
      this.autoTime = !!enabled;
      this.el.setAttribute('day-night-cycle', 'auto', this.autoTime);
      if (this.ready) this.emitTime(true);
    },

    apply: function (force) {
      if (!this.ready || !this.refs) return;
      const key = Math.round(this.hours * 160);
      if (!force && key === this._lastKey) return;
      this._lastKey = key;

      const C = this.C;
      const tmp = this.tmp;
      const h = this.hours;
      const angle = ((h - 6) / 12) * Math.PI;
      const elev = Math.sin(angle);
      const s = smoothstep(-0.05, 0.22, elev); // daylight 0..1
      const twilight = clamp01(1 - Math.abs(elev) / 0.28);
      const night = 1 - s;
      const refs = this.refs;

      // --- directional sun / moon ---
      if (refs.sun && refs.sun.components.light) {
        const light = refs.sun.components.light.light;
        const obj = refs.sun.object3D;
        if (elev > -0.04) {
          obj.position.set(Math.cos(angle) * 105, Math.max(elev, 0.07) * 100 + 10, 34);
        } else {
          obj.position.set(-72, 88, 42);
        }
        tmp.copy(C.sunNight).lerp(C.sunDay, s).lerp(C.sunGold, twilight * 0.85);
        light.color.copy(tmp);
        // v4.9.5: a brighter moon at night (0.21 before); daylight is unchanged.
        light.intensity = 0.55 + s * 1.68 + twilight * 0.38;
      }

      // --- hemisphere light ---
      if (refs.hemi && refs.hemi.components.light) {
        const light = refs.hemi.components.light.light;
        light.color.copy(C.hemiNight).lerp(C.hemiDay, s);
        light.groundColor.copy(C.gndNight).lerp(C.gndDay, s);
        // v4.9.5: more night sky fill (1.05 before), so lawns and roofs read at night.
        light.intensity = 1.45 + s * 0.25 + twilight * 0.07;
      }

      // --- ambient light ---
      if (refs.ambient && refs.ambient.components.light) {
        const light = refs.ambient.components.light.light;
        light.color.copy(C.ambNight).lerp(C.ambDay, s);
        light.intensity = 0.3 - s * 0.1;   // v4.9.5: 0.3 at night (0.1 before), 0.2 by day
      }

      // --- sky cross-fade & tint ---
      if (refs.skyDay && refs.skyDay.components.material) {
        const mat = refs.skyDay.components.material.material;
        tmp.copy(C.skyNightTint).lerp(C.skyDayTint, s).lerp(C.skyGoldTint, twilight * 0.55);
        mat.color.copy(tmp);
      }
      if (refs.skyNight && refs.skyNight.components.material) {
        const mat = refs.skyNight.components.material.material;
        mat.opacity = night;
        mat.visible = night > 0.01;
      }

      // --- fog ---
      const sceneObj = this.el.sceneEl.object3D;
      if (sceneObj && sceneObj.fog) {
        sceneObj.fog.color.copy(C.fogNight).lerp(C.fogDay, s).lerp(C.fogGold, twilight * 0.7);
      }

      // --- lamps & clouds (live shared materials) ---
      const lamp = R.materials.getLive('lamp');
      if (lamp) lamp.emissiveIntensity = 0.2 + night * 1.75;
      const lampCool = R.materials.getLive('lampCool');
      if (lampCool) lampCool.emissiveIntensity = 0.25 + night * 1.05;
      const lantern = R.materials.getLive('lantern');
      if (lantern) lantern.emissiveIntensity = 0.25 + night * 1.35;
      // Fabric lamp shades (v4.9 furniture): a soft daytime glow, warm at night.
      const lampShade = R.materials.getLive('lampShade');
      if (lampShade) lampShade.emissiveIntensity = 0.12 + night * 0.95;
      // Street lamps switch on through dusk; their ground glow is drawn only when lit.
      const dusk = smoothstep(0.15, 0.75, night);
      const streetLamp = R.materials.getLive('streetLamp');
      if (streetLamp) streetLamp.emissiveIntensity = 0.2 + dusk * 2.6;
      const pool = R.materials.getLive('lightPool');
      if (pool) {
        pool.opacity = 0.8 * dusk;   // v4.9.5 (0.62 before)
        pool.visible = dusk > 0.01;
      }
      const cloud = R.materials.getLive('cloud');
      if (cloud) {
        cloud.color.copy(C.cloudNight).lerp(C.cloudDay, s);
        cloud.opacity = 0.5 + 0.32 * s;
      }
      const water = R.materials.getLive('water');
      if (water) water.color.copy(C.waterDay).lerp(C.waterNight, night * 0.55);

      // --- v4.9 sky sheen: the reflected sky follows the hemisphere and fog colours ---
      if (R.materials.setSky && refs.hemi && refs.hemi.components.light) {
        const hemi = refs.hemi.components.light.light;
        this.tmp2.copy(hemi.groundColor).multiplyScalar(0.7);
        R.materials.setSky(hemi.color, sceneObj && sceneObj.fog ? sceneObj.fog.color : hemi.color, this.tmp2);
      }
      // --- v4.9 architectural night lighting (emissive and additive, no lights) ---
      // Glazing catches the warm interior light after dusk.
      const glass = R.materials.getLive('glass');
      if (glass) glass.emissiveIntensity = dusk * 0.3;
      const glassDark = R.materials.getLive('glassDark');
      if (glassDark) glassDark.emissiveIntensity = dusk * 0.28;
      // Canopy downlights: ground spill and soffit glare.
      for (const [name, peak] of [['downPool', 0.5], ['downHalo', 0.55]]) {
        const m = R.materials.getLive(name);
        if (m) {
          m.opacity = peak * dusk;
          m.visible = dusk > 0.01;
        }
      }
      // Conference light well: diffuser and plaster lining.
      const diffuser = R.materials.getLive('skylight');
      if (diffuser) {
        diffuser.emissiveIntensity = 0.3 + s * 0.42;
        diffuser.emissive.copy(C.lanternNight).lerp(C.lanternDay, s);
      }
      const wellPlaster = R.materials.getLive('wellPlaster');
      if (wellPlaster) wellPlaster.emissiveIntensity = 0.1 + s * 0.17;

      // --- warm interior / pool lights ---
      for (let i = 0; i < refs.nightLights.length; i++) {
        const item = refs.nightLights[i];
        if (item.el.components.light) {
          // v4.9.5: 1.4x brighter at night (0.16 + 0.84 night before), unchanged by day.
          item.el.components.light.light.intensity = item.base * (0.16 + 1.24 * night);
        }
      }
    },

    remove: function () {
      this.el.sceneEl.removeEventListener('loaded', this.onSceneLoaded);
      this.ready = false;
      this.refs = null;
    },
  });

  // --------------------------------------------------------------------------
  // door-interaction — animated animated door with dynamic collider
  // --------------------------------------------------------------------------
  AFRAME.registerComponent('door-interaction', {
    schema: {
      openAngle: { default: -100 },
      duration: { default: 1.15 },
      startOpen: { default: false },
      width: { default: 1.6 },
      thickness: { default: 0.3 },
      label: { default: 'Door' },
    },

    init: function () {
      this.id = 'door-' + ++uidCounter;
      this.openState = !!this.data.startOpen;
      this.current = this.openState ? this.data.openAngle : 0;
      this.target = this.current;
      this.animating = false;
      this.startAngle = this.current;
      this.startTime = 0;
      this.baseYaw = null;
      this.collider = null;
      this.toggle = this.toggle.bind(this);
      this.open = this.open.bind(this);
      this.close = this.close.bind(this);
    },

    tick: function () {
      const obj = this.el.object3D;
      if (this.baseYaw === null) {
        this.baseYaw = (obj.rotation.y * 180) / Math.PI;
        this.registerCollider();
      }
      if (!this.animating) return;
      const p = Math.min(1, (performance.now() - this.startTime) / (this.data.duration * 1000));
      const e = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
      this.current = this.startAngle + (this.target - this.startAngle) * e;
      obj.rotation.y = ((this.baseYaw + this.current) * Math.PI) / 180;
      if (!this.openState && this.collider) {
        const pos = this.el.sceneEl.querySelector('#camera-rig').object3D.position;
        if (this.collider.touches(pos.x,pos.z,R.navigation.PLAYER_RADIUS)) {
          this.open();
          return;
        }
      }
      if (p >= 1) {
        this.animating = false;
        this.current = this.target;
        obj.rotation.y = ((this.baseYaw + this.current) * Math.PI) / 180;
        if (this.openState) {
          this.el.emit('door-opened', { id: this.id }, false);
        } else {
          // A visitor can step into the doorway during the closing animation.
          const visitor = R.navigation.getView();
          const c = this.collider;
          if (c && Math.abs(visitor.x - c.x) < c.hw + R.navigation.PLAYER_RADIUS &&
              Math.abs(visitor.z - c.z) < c.hd + R.navigation.PLAYER_RADIUS) {
            this.open();
            return;
          }
          this.setColliderActive(true);
          this.el.emit('door-closed', { id: this.id }, false);
        }
      }
    },

    registerCollider: function () {
      if (!R.navigation || this.collider) return;
      const pos = this.el.getAttribute('position') || { x: 0, z: 0 };
      const yaw = (this.baseYaw * Math.PI) / 180;
      const cx = pos.x + Math.cos(yaw) * (this.data.width / 2);
      const cz = pos.z - Math.sin(yaw) * (this.data.width / 2);
      const c = Math.abs(Math.cos(yaw));
      const s = Math.abs(Math.sin(yaw));
      const hw = c * (this.data.width / 2) + s * (this.data.thickness / 2);
      const hd = s * (this.data.width / 2) + c * (this.data.thickness / 2);
      this.collider = { id: this.id, x: cx, z: cz, hw: hw, hd: hd, active: !this.openState, tag: 'door', y0: -1, y1: 3.4 };
      // Once the doorway opens, keep the rotated leaf solid at its actual hinge:
      // `touches` answers the collision predicate, `push` supplies a contact normal
      // so the walk resolver slides around the open leaf instead of stopping dead.
      this.collider.touches = (x,z,radius) => {
        const angle=this.el.object3D.rotation.y;
        const dx=x-pos.x, dz=z-pos.z;
        const limit=radius+.055, reach=this.data.width+limit;
        if (Math.abs(dx)>reach || Math.abs(dz)>reach) return false;
        const cs=Math.cos(angle), sn=Math.sin(angle);
        const along=Math.max(0,Math.min(this.data.width,dx*cs-dz*sn));
        return (dx-along*cs)**2+(dz+along*sn)**2 < limit*limit;
      };
      this.collider.push = (x,z,radius) => {
        const angle=this.el.object3D.rotation.y;
        const dx=x-pos.x, dz=z-pos.z;
        const limit=radius+.055, reach=this.data.width+limit;
        if (Math.abs(dx)>reach || Math.abs(dz)>reach) return null;
        const cs=Math.cos(angle), sn=Math.sin(angle);
        const along=Math.max(0,Math.min(this.data.width,dx*cs-dz*sn));
        const ox=dx-along*cs, oz=dz+along*sn, d=Math.hypot(ox,oz);
        if (d>=limit) return null;
        if (d>1e-5) return {nx:ox/d,nz:oz/d,depth:limit-d};
        return {nx:sn,nz:cs,depth:limit};   // centre on the leaf line: push perpendicular
      };
      R.navigation.addDynamicCollider(this.collider);
    },

    setColliderActive: function (active) {
      if (this.collider) {
        this.collider.active = active;
        if (R.navigation) R.navigation.setDynamicColliderActive(this.id, active);
      }
    },

    startAnimation: function (targetAngle, openState) {
      // v4.9.8: the latch, then a hinge sigh (opening) or the leaf meeting its frame.
      if (R.audio && openState !== this.openState) {
        R.audio.cue('door', this.el.object3D.getWorldPosition(new AFRAME.THREE.Vector3()), { open: openState, ref: 2.5 });
      }
      this.openState = openState;
      this.target = targetAngle;
      this.startAngle = this.current;
      this.startTime = performance.now();
      this.animating = true;
    },

    open: function () {
      if (this.openState && !this.animating) return;
      this.setColliderActive(false);
      this.startAnimation(this.data.openAngle, true);
      this.el.emit('door-opening', { id: this.id }, false);
    },

    close: function () {
      if (!this.openState && !this.animating) return;
      this.startAnimation(0, false);
      this.el.emit('door-closing', { id: this.id }, false);
    },

    toggle: function () {
      if (this.openState) this.close();
      else this.open();
      return this.openState;
    },

    isOpen: function () {
      return this.openState;
    },

    remove: function () {
      if (this.collider && R.navigation) R.navigation.removeDynamicCollider(this.id);
      this.collider = null;
    },
  });

  // --------------------------------------------------------------------------
  // collider-box — registers a static AABB collider (players cannot pass)
  // --------------------------------------------------------------------------
  AFRAME.registerComponent('collider-box', {
    schema: {
      w: { default: 1 },
      d: { default: 1 },
      rot: { default: 0 },
      active: { default: true },
      tag: { default: 'static' },
      // Vertical extent. Ground-level colliders stop below the Lagoon Villa's upper
      // floor (3.89 m), so they never block a guest upstairs, and vice versa.
      y0: { default: -1 },
      y1: { default: 3.4 },
    },

    init: function () {
      this.id = 'col-' + ++uidCounter;
      this.collider = null;
      this.register();
    },

    update: function (oldData) {
      if (oldData && oldData.active !== this.data.active && this.collider) {
        this.collider.active = this.data.active;
      }
    },

    register: function () {
      if (!R.navigation) return;
      const pos = this.el.getAttribute('position') || { x: 0, y: 0, z: 0 };
      const rot = ((this.data.rot || 0) * Math.PI) / 180;
      const c = Math.abs(Math.cos(rot));
      const s = Math.abs(Math.sin(rot));
      const hw = c * (this.data.w / 2) + s * (this.data.d / 2);
      const hd = s * (this.data.w / 2) + c * (this.data.d / 2);
      this.collider = {
        id: this.id,
        x: pos.x,
        z: pos.z,
        hw: hw,
        hd: hd,
        active: this.data.active !== false,
        tag: this.data.tag,
        y0: this.data.y0,
        y1: this.data.y1,
      };
      R.navigation.addStaticCollider(this.collider);
    },

    remove: function () {
      if (R.navigation && this.collider) R.navigation.removeStaticCollider(this.collider);
      this.collider = null;
    },
  });

  R.componentUtils = { smoothstep, clamp01 };
})();
