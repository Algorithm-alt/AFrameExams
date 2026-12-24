/*
 * ALGORITHM HAVEN RESORT - animation components & environment director.
 *
 * Components: fountain-jet, cloud-drift, pulse-animation.
 * Director:   UI hooks for the day/night cycle.
 */
(function () {
  'use strict';

  const R = (window.Resort = window.Resort || {});
  const AFRAME = window.AFRAME;

  // --------------------------------------------------------------------------
  // fountain-jet — pulsing vertical water jet with a little wobble
  // --------------------------------------------------------------------------
  AFRAME.registerComponent('fountain-jet', {
    schema: {
      phase: { default: 0 },
      speed: { default: 2.4 },
      min: { default: 0.68 },
      max: { default: 1.18 },
      wobble: { default: 0.03 },
      enabled: { default: true },
    },

    init: function () {
      this.base = null;
    },

    tick: function (time) {
      const obj = this.el.object3D;
      if (!this.base) {
        this.base = {
          sy: obj.scale.y,
          x: obj.position.x,
          z: obj.position.z,
          ry: obj.rotation.y,
        };
      }
      if (!this.data.enabled) return;
      const t = time * 0.001 * this.data.speed + this.data.phase;
      const pulse = this.data.min + (this.data.max - this.data.min) * (0.5 + 0.5 * Math.sin(t));
      obj.scale.y = this.base.sy * pulse;
      obj.position.x = this.base.x + Math.sin(t * 0.63 + 1.7) * this.data.wobble;
      obj.position.z = this.base.z + Math.cos(t * 0.51 + 0.4) * this.data.wobble;
      obj.rotation.y = this.base.ry + t * 0.25;
    },

    remove: function () {
      if (this.base) {
        const obj = this.el.object3D;
        obj.scale.y = this.base.sy;
        obj.position.x = this.base.x;
        obj.position.z = this.base.z;
      }
    },
  });

  // --------------------------------------------------------------------------
  // cloud-drift — slow horizontal drift with wrap-around (one tick per cloud bank)
  // --------------------------------------------------------------------------
  AFRAME.registerComponent('cloud-drift', {
    schema: {
      speed: { default: 0.55 },
      range: { default: 170 },
      phase: { default: 0 },
    },

    init: function () {
      this.originX = null;
    },

    tick: function (time) {
      const obj = this.el.object3D;
      if (this.originX === null) this.originX = obj.position.x;
      const span = this.data.range * 2;
      const d = ((time * 0.001 * this.data.speed + this.data.phase) % span) - this.data.range;
      obj.position.x = this.originX + d;
    },

    remove: function () {
      if (this.originX !== null) this.el.object3D.position.x = this.originX;
    },
  });

  // --------------------------------------------------------------------------
  // pulse-animation — gentle scale pulse for navigation markers
  // --------------------------------------------------------------------------
  AFRAME.registerComponent('pulse-animation', {
    schema: {
      amp: { default: 0.055 },
      speed: { default: 1.8 },
      phase: { default: 0 },
    },

    init: function () {
      this.base = null;
    },

    tick: function (time) {
      const obj = this.el.object3D;
      if (!this.base) this.base = obj.scale.clone();
      const s = 1 + Math.sin(time * 0.001 * this.data.speed + this.data.phase) * this.data.amp;
      obj.scale.copy(this.base).multiplyScalar(s);
    },

    remove: function () {
      if (this.base) this.el.object3D.scale.copy(this.base);
    },
  });

  // --------------------------------------------------------------------------
  // Environment director: keeps the HUD clock / preset buttons in sync.
  // --------------------------------------------------------------------------
  R.animations = {
    TIME_PRESETS: {
      day: 13.0,
      golden: 17.55,
      night: 22.5,
    },

    getCycle: function () {
      const env = document.getElementById('environment');
      return env && env.components ? env.components['day-night-cycle'] : null;
    },

    onTimeChanged: function (state) {
      const clock = document.getElementById('hud-clock');
      if (clock) {
        const h = Math.floor(state.hours);
        const m = Math.floor((state.hours - h) * 60);
        clock.textContent = String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0') + ' · ' + state.label;
      }
      const autoBtn = document.getElementById('btn-auto-cycle');
      if (autoBtn) {
        autoBtn.classList.toggle('is-active', !!state.auto);
        autoBtn.setAttribute('aria-pressed', String(!!state.auto));
      }
      const presets = { day: 13.0, golden: 17.55, night: 22.5 };
      document.querySelectorAll('[data-time-preset]').forEach((btn) => {
        const key = btn.dataset.timePreset;
        const on = !state.auto && Math.abs((presets[key] || 0) - state.hours) < 0.5;
        btn.classList.toggle('is-active', on);
        btn.setAttribute('aria-pressed', String(on));
      });
    },

    setTimePreset: function (name) {
      const cycle = this.getCycle();
      if (!cycle) return;
      const hours = this.TIME_PRESETS[name];
      if (hours === undefined) return;
      cycle.setTime(hours, { auto: false });
      if (R.ui && R.ui.toast) R.ui.toast('Lighting: ' + cycle.getPhaseLabel());
    },

    toggleAuto: function () {
      const cycle = this.getCycle();
      if (!cycle) return;
      const next = !cycle.autoTime;
      cycle.setAuto(next);
      if (R.ui && R.ui.toast) {
        R.ui.toast(next ? 'Auto day/night cycle running' : 'Auto day/night cycle paused');
      }
    },
  };
})();
