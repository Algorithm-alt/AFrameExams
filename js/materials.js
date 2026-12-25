/*
 * ALGORITHM HAVEN RESORT - material registry.
 *
 * Textures are preloaded once with real progress reporting, then shared across the whole
 * resort through a small set of cached THREE materials (see the shared-material component).
 */
(function () {
  'use strict';

  const R = (window.Resort = window.Resort || {});

  const TEXTURE_BASE = 'assets/textures/';

  // name -> file. "skyDay"/"skyNight" are preloaded so the browser cache serves the a-sky elements.
  const FILES = {
    grass: 'grass.png',
    paving: 'paving.png',
    plaster: 'plaster.png',
    concrete: 'concrete.png',
    wood: 'wood.png',
    thatch: 'thatch.png',
    leaf: 'leaf.png',
    poolTiles: 'pool-tiles.png',
    waterNormal: 'water-normal.png',
    cloud: 'cloud.png',
    leafBig: 'leaf-big.png',
    signLogo: 'sign-logo.png',
    signGate: 'sign-gate.png',
    signReception: 'sign-reception.png',
    signPool: 'sign-pool.png',
    signGarden: 'sign-garden.png',
    signPergola: 'sign-pergola.png',
    signDirectory: 'sign-directory.png',
    signPoolInfo: 'sign-pool-info.png',
    signDiningInfo: 'sign-dining-info.png',
    signVillasInfo: 'sign-villas-info.png',
    signConferenceInfo: 'sign-conference-info.png',
    signFitnessInfo: 'sign-fitness-info.png',
    signDining: 'sign-dining.png',
    signVillas: 'sign-villas.png',
    signGardenVilla: 'sign-garden-villa.png',
    signLagoonVilla: 'sign-lagoon-villa.png',
    signConference: 'sign-conference.png',
    signFitness: 'sign-fitness.png',
    signPresentation: 'sign-presentation.png',
    artHaven: 'art-haven.png',
    skyDay: 'sky-day.png',
    skyNight: 'sky-night.png',
  };

  /*
   * Material presets.
   *  - map / normalMap refer to keys in FILES
   *  - repeat: [x, y] texture tiling for the main map
   *  - basic: use MeshBasicMaterial (unlit signage / clouds) instead of MeshStandardMaterial
   *  - live: kept in the live registry so day-night-cycle can drive emissiveIntensity / colour
   */
  const PRESETS = {
    // --- ground & paving ---
    grass: { map: 'grass', repeat: [28, 28], roughness: 1, metalness: 0 },
    field: { color: '#5d7552', roughness: 1, metalness: 0 },
    paving: { map: 'paving', repeat: [4, 4], roughness: 0.92 },
    path: { map: 'paving', repeat: [2, 8], color: '#f1e7d6', roughness: 0.92 },
    plaza: { map: 'paving', repeat: [9, 9], color: '#f7efe0', roughness: 0.9 },
    deck: { map: 'paving', repeat: [6, 4], color: '#f3e7d2', roughness: 0.9 },
    asphalt: { map: 'concrete', repeat: [3, 9], color: '#6b6a66', roughness: 0.95 },

    // --- walls & structure ---
    plaster: { map: 'plaster', repeat: [2, 2], roughness: 0.93 },
    concrete: { map: 'concrete', repeat: [2, 2], roughness: 0.9 },
    stone: { map: 'concrete', repeat: [3, 3], color: '#ece2d0', roughness: 0.86 },
    stoneDark: { map: 'concrete', repeat: [2, 2], color: '#8b8377', roughness: 0.86 },
    wood: { map: 'wood', repeat: [2, 2], roughness: 0.72 },
    woodDark: { map: 'wood', repeat: [2, 2], color: '#86705b', roughness: 0.76 },
    woodLight: { map: 'wood', repeat: [2, 2], color: '#ffe9cc', roughness: 0.7 },
    ceilingWood: { map: 'wood', repeat: [10, 5], color: '#d2bda2', roughness: 0.8 },
    deckWood: { map: 'wood', repeat: [4, 10], color: '#d8c4a8', roughness: 0.82 },
    marble: { map: 'paving', repeat: [6, 6], color: '#f7f2e8', roughness: 0.46 },
    carpet: { color: '#263b42', roughness: 1 },
    thatch: { map: 'thatch', repeat: [3, 2], roughness: 0.96, side: 'double' },
    tealRoof: { color: '#284e53', roughness: 0.52, metalness: 0.2, side: 'double' },
    trunk: { map: 'wood', repeat: [1, 3], color: '#a98a6a', roughness: 0.9 },
    soil: { color: '#3d2f24', roughness: 1 },

    // --- vegetation ---
    leaf: { map: 'leaf', repeat: [2, 2], roughness: 0.9, side: 'double' },
    leafDark: { map: 'leaf', repeat: [2, 2], color: '#9fae9a', roughness: 0.9, side: 'double' },
    leafLight: { map: 'leaf', repeat: [2, 2], color: '#ffe6b0', roughness: 0.9, side: 'double' },
    hedge: { map: 'leaf', repeat: [3, 1], color: '#b3c2ac', roughness: 0.94 },
    frond: { map: 'leafBig', alphaTest: 0.4, transparent: true, side: 'double', roughness: 0.85, fog: false },

    // --- water ---
    water: {
      color: '#2f9fb8', roughness: 0.06, metalness: 0.38, transparent: true, opacity: 0.84,
      depthWrite: false, normalMap: 'waterNormal', normalRepeat: [7, 4], normalScale: [0.85, 0.85],
      live: true,
    },
    waterSmall: {
      color: '#35a8c0', roughness: 0.07, metalness: 0.3, transparent: true, opacity: 0.86,
      depthWrite: false, normalMap: 'waterNormal', normalRepeat: [2, 2], normalScale: [0.7, 0.7],
      live: true,
    },
    waterJet: {
      color: '#d7f6fd', roughness: 0.1, metalness: 0, transparent: true, opacity: 0.72,
      emissive: '#7fd9ea', emissiveIntensity: 0.35, depthWrite: false,
    },
    poolTile: {
      map: 'poolTiles', repeat: [7, 4], roughness: 0.34, emissive: '#0d4a61', emissiveIntensity: 0.14,
    },
    poolFloor: {
      map: 'poolTiles', repeat: [9, 5], color: '#d6f2fc', roughness: 0.4, emissive: '#1d6f88', emissiveIntensity: 0.16,
    },

    // --- fabrics & finishes ---
    fabricIvory: { color: '#efe7d5', roughness: 0.96 },
    fabricWhite: { color: '#ffffff', roughness: 0.96 },
    fabricTeal: { color: '#2f5560', roughness: 0.95 },
    fabricGreen: { color: '#1c4a3a', roughness: 0.95 },
    fabricGold: { color: '#c9a45e', roughness: 0.92 },
    rug: { color: '#b8a27d', roughness: 0.98 },
    canvasIvory: { color: '#f1e8d5', roughness: 0.92, side: 'double' },
    towel: { color: '#ffffff', roughness: 1 },
    towelTeal: { color: '#2f5560', roughness: 1 },
    gold: { color: '#d6b56d', roughness: 0.28, metalness: 0.82 },
    metalDark: { color: '#2b2e31', roughness: 0.38, metalness: 0.7 },
    metalLight: { color: '#c8ccce', roughness: 0.3, metalness: 0.85 },
    black: { color: '#15181a', roughness: 0.55 },
    glass: {
      color: '#bfe3ec', roughness: 0.05, metalness: 0.25, transparent: true, opacity: 0.24,
      side: 'double', depthWrite: false,
    },
    glassDark: {
      color: '#3c6b78', roughness: 0.08, metalness: 0.4, transparent: true, opacity: 0.42,
      side: 'double', depthWrite: false,
    },
    mirror: { color: '#cfe0e6', roughness: 0.04, metalness: 0.95 },
    rubber: { color: '#2b2f33', roughness: 0.96 },
    // Fitness centre: light sports floor, brushed-steel frames, dark pads and teal
    // accents, so the equipment reads clearly against the floor and walls.
    gymFloor: { map: 'concrete', repeat: [6, 4], color: '#82938f', roughness: 0.88 },
    gymLane: { color: '#2f7f7a', roughness: 0.9 },
    gymFrame: { color: '#c3cbcf', roughness: 0.32, metalness: 0.6 },
    gymPad: { color: '#20262b', roughness: 0.8 },
    gymAccent: { color: '#1f8f88', roughness: 0.45, metalness: 0.2 },
    gymWall: { map: 'plaster', repeat: [3, 1], color: '#5b949c', roughness: 0.9 },
    // Street lamp posts use their own key so the camera can treat them as slim poles.
    lampPost: { color: '#2b2e31', roughness: 0.38, metalness: 0.7 },
    // Stair handrail and balusters: same finishes as gold / woodDark, separate keys so
    // the sloped rail's bounding box never counts as a camera obstruction.
    rail: { color: '#d6b56d', roughness: 0.28, metalness: 0.82 },
    railPost: { map: 'wood', repeat: [2, 2], color: '#86705b', roughness: 0.76 },
    screen: { color: '#0a1620', roughness: 0.25, emissive: '#1d4258', emissiveIntensity: 0.6 },
    bottleGreen: { color: '#2f6b4a', roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.85 },
    bottleAmber: { color: '#b0712f', roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.85 },

    // --- lamps (live emissive) ---
    lamp: { color: '#fff4dc', roughness: 0.4, emissive: '#ffd9a0', emissiveIntensity: 1.25, live: true },
    lampCool: { color: '#ffffff', roughness: 0.4, emissive: '#eaf4ff', emissiveIntensity: 1.05, live: true },
    lantern: { color: '#ffe9c4', roughness: 0.5, emissive: '#ffb85c', emissiveIntensity: 1.2, live: true },
    streetLamp: { color: '#fff1d6', roughness: 0.35, emissive: '#ffd08a', emissiveIntensity: 0.2, live: true },
    // Warm pool of lamplight on the ground: additive radial glow, faded in at night.
    lightPool: {
      basic: true, canvas: 'glow', color: '#ffc77a', transparent: true, opacity: 0, depthWrite: false,
      blending: 'additive', fog: false, live: true,
    },

    // --- flowers ---
    flowerGold: { color: '#e8c25a', roughness: 0.8 },
    flowerPink: { color: '#e58fa5', roughness: 0.8 },
    flowerWhite: { color: '#f7f4ea', roughness: 0.8 },
    flowerRed: { color: '#cf5a52', roughness: 0.8 },

    // --- unlit signage, screens & markers ---
    signBoard: { basic: true, color: '#123b2d', fog: false },
    markerGold: { basic: true, color: '#e9c887', fog: false },
    markerBeam: { basic: true, color: '#e9c887', transparent: true, opacity: 0.22, depthWrite: false, fog: false, side: 'double' },
    signLogo: { basic: true, map: 'signLogo', transparent: true, alphaTest: 0.05, side: 'double', depthWrite: false, fog: false },
    signGate: { basic: true, map: 'signGate', transparent: true, alphaTest: 0.05, side: 'double', depthWrite: false, fog: false },
    signReception: { basic: true, map: 'signReception', transparent: true, alphaTest: 0.05, side: 'double', depthWrite: false, fog: false },
    signPool: { basic: true, map: 'signPool', transparent: true, alphaTest: 0.05, side: 'double', depthWrite: false, fog: false },
    signGarden: { basic: true, map: 'signGarden', transparent: true, alphaTest: 0.05, side: 'double', depthWrite: false, fog: false },
    signPergola: { basic: true, map: 'signPergola', transparent: true, alphaTest: 0.05, side: 'double', depthWrite: false, fog: false },
    signDirectory: { basic: true, map: 'signDirectory', side: 'double' },
    signPoolInfo: { basic: true, map: 'signPoolInfo', side: 'double' },
    signDiningInfo: { basic: true, map: 'signDiningInfo', side: 'double' },
    signVillasInfo: { basic: true, map: 'signVillasInfo', side: 'double' },
    signConferenceInfo: { basic: true, map: 'signConferenceInfo', side: 'double' },
    signFitnessInfo: { basic: true, map: 'signFitnessInfo', side: 'double' },
    signDining: { basic: true, map: 'signDining', transparent: true, alphaTest: 0.05, side: 'double', depthWrite: false, fog: false },
    signVillas: { basic: true, map: 'signVillas', transparent: true, alphaTest: 0.05, side: 'double', depthWrite: false, fog: false },
    signGardenVilla: { basic: true, map: 'signGardenVilla', transparent: true, alphaTest: 0.05, side: 'double', depthWrite: false, fog: false },
    signLagoonVilla: { basic: true, map: 'signLagoonVilla', transparent: true, alphaTest: 0.05, side: 'double', depthWrite: false, fog: false },
    signConference: { basic: true, map: 'signConference', transparent: true, alphaTest: 0.05, side: 'double', depthWrite: false, fog: false },
    signFitness: { basic: true, map: 'signFitness', transparent: true, alphaTest: 0.05, side: 'double', depthWrite: false, fog: false },
    signPresentation: { basic: true, map: 'signPresentation', side: 'double', fog: false },
    artHaven: { basic: true, map: 'artHaven', side: 'double', fog: false },
    cloud: {
      basic: true, map: 'cloud', transparent: true, opacity: 0.8, depthWrite: false, side: 'double',
      fog: false, color: '#ffffff', live: true,
    },
  };

  const state = {
    textures: {},
    cache: {},
    live: {},
    loaded: false,
  };

  function fallbackTexture(hex) {
    const THREE = window.AFRAME.THREE;
    const c = document.createElement('canvas');
    c.width = c.height = 32;
    const g = c.getContext('2d');
    g.fillStyle = hex || '#8a8a84';
    g.fillRect(0, 0, 32, 32);
    g.strokeStyle = 'rgba(0,0,0,0.18)';
    g.strokeRect(0.5, 0.5, 31, 31);
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
  }

  function preload(onProgress) {
    const THREE = window.AFRAME.THREE;
    const loader = new THREE.TextureLoader();
    const entries = Object.entries(FILES);
    let done = 0;
    return Promise.all(
      entries.map(([key, file]) =>
        loader
          .loadAsync(TEXTURE_BASE + file)
          .then((tex) => {
            const isData = key === 'waterNormal';
            tex.colorSpace = isData ? THREE.NoColorSpace : THREE.SRGBColorSpace;
            tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
            tex.anisotropy = 4;
            tex.name = key;
            state.textures[key] = tex;
          })
          .catch((err) => {
            console.warn('[materials] Could not load texture', file, '- using fallback.', err && err.message);
            state.textures[key] = fallbackTexture('#8a8a84');
          })
          .then(() => {
            done += 1;
            if (typeof onProgress === 'function') onProgress(done / entries.length, file);
          })
      )
    ).then(() => {
      state.loaded = true;
    });
  }

  function textureFor(name, repeat) {
    const base = state.textures[name];
    if (!base) return null;
    const r = repeat || [1, 1];
    const key = name + '@' + r[0] + 'x' + r[1];
    if (state.cache[key]) return state.cache[key];
    let tex = base;
    if (r[0] !== 1 || r[1] !== 1) {
      tex = base.clone();
      tex.repeat.set(r[0], r[1]);
      tex.needsUpdate = true;
      tex.wrapS = tex.wrapT = window.AFRAME.THREE.RepeatWrapping;
    }
    state.cache[key] = tex;
    return tex;
  }

  // Soft radial falloff generated once in a canvas (no extra image download).
  let glow = null;
  function glowTexture() {
    if (glow) return glow;
    const THREE = window.AFRAME.THREE;
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    const gradient = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gradient.addColorStop(0, 'rgba(255,255,255,1)');
    gradient.addColorStop(0.35, 'rgba(255,255,255,0.55)');
    gradient.addColorStop(0.7, 'rgba(255,255,255,0.16)');
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gradient;
    g.fillRect(0, 0, 128, 128);
    glow = new THREE.CanvasTexture(c);
    glow.colorSpace = THREE.SRGBColorSpace;
    return glow;
  }

  function sideOf(value) {
    const THREE = window.AFRAME.THREE;
    return value === 'double' ? THREE.DoubleSide : THREE.FrontSide;
  }

  function get(name) {
    const key = name || 'plaster';
    if (state.cache[key] && state.cache[key].isMaterial) return state.cache[key];
    const p = PRESETS[key];
    if (!p) {
      console.warn('[materials] Unknown material preset:', name, '- falling back to plaster.');
      return get('plaster');
    }
    const THREE = window.AFRAME.THREE;
    let mat;
    if (p.basic) {
      const map = p.canvas === 'glow' ? glowTexture() : p.map ? textureFor(p.map, p.repeat) : null;
      mat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(p.color || '#ffffff'),
        map,
        transparent: !!p.transparent,
        opacity: p.opacity !== undefined ? p.opacity : 1,
        alphaTest: p.alphaTest || 0,
        side: sideOf(p.side),
        depthWrite: p.depthWrite !== undefined ? p.depthWrite : !p.transparent,
        fog: p.fog !== false,
      });
      if (p.blending === 'additive') {
        mat.blending = THREE.AdditiveBlending;
        // Sit just above paths and lawns without z-fighting.
        mat.polygonOffset = true;
        mat.polygonOffsetFactor = -2;
        mat.polygonOffsetUnits = -2;
      }
    } else {
      const params = {
        color: new THREE.Color(p.color || '#ffffff'),
        roughness: p.roughness !== undefined ? p.roughness : 0.8,
        metalness: p.metalness !== undefined ? p.metalness : 0,
        emissive: new THREE.Color(p.emissive || '#000000'),
        emissiveIntensity: p.emissiveIntensity !== undefined ? p.emissiveIntensity : 1,
        transparent: !!p.transparent,
        opacity: p.opacity !== undefined ? p.opacity : 1,
        alphaTest: p.alphaTest || 0,
        side: sideOf(p.side),
        depthWrite: p.depthWrite !== undefined ? p.depthWrite : !p.transparent,
        fog: p.fog !== false,
      };
      if (p.map) params.map = textureFor(p.map, p.repeat);
      if (p.normalMap) {
        params.normalMap = textureFor(p.normalMap, p.normalRepeat || p.repeat);
        if (p.normalScale) params.normalScale = new THREE.Vector2(p.normalScale[0], p.normalScale[1]);
      }
      mat = new THREE.MeshStandardMaterial(params);
    }
    mat.name = 'ah_' + key;
    state.cache[key] = mat;
    if (p.live) state.live[key] = mat;
    return mat;
  }

  function getLive(name) {
    return state.live[name] || get(name);
  }

  R.materials = {
    FILES,
    PRESETS,
    preload,
    get,
    getLive,
    textureFor,
    get loaded() {
      return state.loaded;
    },
    get textures() {
      return state.textures;
    },
  };
})();
