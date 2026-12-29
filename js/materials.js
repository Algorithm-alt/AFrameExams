/*
 * ALGORITHM OASIS RESORT - material registry.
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
    signPresentation: 'sign-presentation.png?v=4.9.1',
    artHaven: 'art-haven.png',
    artPalms: 'art-palms.png',
    artKente: 'art-kente.png',
    artWaves: 'art-waves.png',
    skyDay: 'sky-day.png',
    skyNight: 'sky-night.png',
    // v4.9 world-mapped surface set (tools/generate-textures.py surfaces).
    timber: 'timber.jpg',
    boards: 'boards.jpg',
    boardsNormal: 'boards-normal.jpg',
    stoneBlocks: 'stone.jpg',
    stoneNormal: 'stone-normal.jpg',
    marble: 'marble.jpg',
    roofTiles: 'roof-tiles.jpg',
    roofTilesNormal: 'roof-tiles-normal.jpg',
    roofSeam: 'roof-seam.jpg',
    roofSeamNormal: 'roof-seam-normal.jpg',
    thatchStraw: 'thatch-straw.jpg',
    thatchNormal: 'thatch-straw-normal.jpg',
    slats: 'slats.jpg',
    slatsNormal: 'slats-normal.jpg',
    grassFine: 'grass-fine.jpg',
    macro: 'macro.jpg',
    // v4.9 furnishing set (tools/generate-textures.py furnishings).
    fabric: 'fabric.jpg',
    fabricNormal: 'fabric-normal.jpg',
    rattan: 'rattan.jpg',
    rattanNormal: 'rattan-normal.jpg',
    // v4.9 landscaping set (tools/generate-textures.py landscaping).
    foliage: 'foliage.jpg',
    foliageNormal: 'foliage-normal.jpg',
    bark: 'bark.jpg',
    barkNormal: 'bark-normal.jpg',
    mulch: 'mulch.jpg',
  };
  // Non-colour data: normal maps and the large-scale variation map.
  const DATA = (key) => key === 'waterNormal' || key === 'macro' || /Normal$/.test(key);

  /*
   * Material presets.
   *  - map / normalMap refer to keys in FILES
   *  - repeat: [x, y] texture tiling for the main map
   *  - basic: use MeshBasicMaterial (unlit signage / clouds) instead of MeshStandardMaterial
   *  - live: kept in the live registry so day-night-cycle can drive emissiveIntensity / colour
   */
  /*
   * World-space presets (v4.9): `world: [along, across]` is the size of one texture tile
   * in metres. Static, instanced scenery then takes its texture from world position
   * instead of mesh UVs, so detail stays the same size on a 0.1 m post and a 30 m floor
   * (see worldMapping below). `mode`: 'grain' runs the texture's u axis along each
   * part's longest side (timber, boards); 'slope' runs it along each roof slope's eave.
   * `macro: [metres, strength]` adds slow large-scale variation (lawns, paving).
   * Entities (doors, fans, the bell) and GLB models keep their normal UV mapping, so
   * moving parts never show a texture sliding across them; `repeat` still applies there.
   */
  const PRESETS = {
    // --- ground & paving ---
    grass: { map: 'grassFine', repeat: [28, 28], world: [3.2, 3.2], macro: [42, 0.2], roughness: 1, metalness: 0 },
    field: { color: '#5d7552', roughness: 1, metalness: 0 },
    paving: { map: 'paving', repeat: [4, 4], world: [2.4, 2.4], macro: [30, 0.07], roughness: 0.92 },
    path: { map: 'paving', repeat: [2, 8], world: [1.8, 1.8], macro: [30, 0.07], color: '#f1e7d6', roughness: 0.92 },
    plaza: { map: 'paving', repeat: [9, 9], world: [2.8, 2.8], macro: [30, 0.07], color: '#f7efe0', roughness: 0.9 },
    deck: { map: 'paving', repeat: [6, 4], world: [2.4, 2.4], macro: [30, 0.06], color: '#f3e7d2', roughness: 0.9 },
    asphalt: { map: 'concrete', repeat: [3, 9], world: [3, 3], color: '#6b6a66', roughness: 0.95 },

    // --- walls & structure ---
    plaster: { map: 'plaster', repeat: [2, 2], world: [2.6, 2.6], macro: [11, 0.05], roughness: 0.93 },
    concrete: { map: 'concrete', repeat: [2, 2], world: [2.2, 2.2], roughness: 0.9 },
    stone: {
      map: 'stoneBlocks', repeat: [3, 3], world: [2.4, 1.2], normalMap: 'stoneNormal', normalScale: [0.7, 0.7],
      roughness: 0.84,
    },
    stoneDark: { map: 'concrete', repeat: [2, 2], world: [1.6, 1.6], color: '#8b8377', roughness: 0.86 },
    wood: { map: 'timber', repeat: [2, 2], world: [2.0, 0.5], mode: 'grain', roughness: 0.68 },
    woodDark: { map: 'timber', repeat: [2, 2], world: [2.0, 0.5], mode: 'grain', color: '#7a6250', roughness: 0.7 },
    woodLight: { map: 'timber', repeat: [2, 2], world: [2.0, 0.5], mode: 'grain', color: '#ffe8cc', roughness: 0.66 },
    ceilingWood: {
      map: 'boards', repeat: [10, 5], world: [3.2, 1.6], mode: 'grain', normalMap: 'boardsNormal',
      normalScale: [0.5, 0.5], color: '#e6d3b8', roughness: 0.8,
    },
    deckWood: {
      map: 'boards', repeat: [4, 10], world: [3.2, 1.6], mode: 'grain', normalMap: 'boardsNormal',
      normalScale: [0.6, 0.6], color: '#e4cfb2', roughness: 0.78,
    },
    // Polished marble: glossier, with a soft sky reflection (v4.9).
    marble: { map: 'marble', repeat: [6, 6], world: [1.6, 1.6], roughness: 0.24, sheen: 0.45 },
    // Conference carpet: woven, warm taupe so the teal seating reads against it (v4.9;
    // was a flat #263b42 on which the chairs disappeared).
    carpet: { map: 'fabric', normalMap: 'fabricNormal', world: [0.6, 0.6], normalScale: [0.35, 0.35], color: '#6a625a', roughness: 1 },
    thatch: {
      map: 'thatchStraw', repeat: [3, 2], world: [3.0, 1.5], mode: 'slope', normalMap: 'thatchNormal',
      normalScale: [0.9, 0.9], roughness: 0.97, side: 'double',
    },
    thatchRidge: { map: 'thatchStraw', world: [1.5, 0.75], mode: 'grain', color: '#a8916c', roughness: 1 },
    // Glazed clay-style roof tiles (reception, fitness) and standing-seam metal
    // (conference centre, Lagoon Villa); both in the resort's deep teal.
    tealRoof: {
      map: 'roofTiles', world: [2.0, 1.0], mode: 'slope', normalMap: 'roofTilesNormal', normalScale: [0.8, 0.8],
      color: '#3b6a70', roughness: 0.5, metalness: 0.12, side: 'double', sheen: 0.35,
    },
    seamRoof: {
      map: 'roofSeam', world: [2.0, 2.0], mode: 'slope', normalMap: 'roofSeamNormal', normalScale: [0.8, 0.8],
      color: '#3a6c72', roughness: 0.42, metalness: 0.45, side: 'double', sheen: 0.5,
    },
    roofRidge: { color: '#1e3b3f', roughness: 0.45, metalness: 0.3, sheen: 0.3 },
    // Vertical timber battens: louvred transoms and clerestory screens.
    slats: {
      map: 'slats', world: [1.2, 1.2], normalMap: 'slatsNormal', normalScale: [0.8, 0.8], color: '#c9b39a',
      roughness: 0.74,
    },
    // Boundary-tree trunks: fissured bark (v4.9 texture only; geometry unchanged).
    trunk: { map: 'bark', normalMap: 'barkNormal', repeat: [2, 3], normalScale: [0.8, 0.8], color: '#b29a82', roughness: 0.94 },
    soil: { color: '#3d2f24', roughness: 1 },
    // Planting beds: shredded-bark mulch under every shrub border.
    mulch: { map: 'mulch', world: [1.2, 1.2], macro: [9, 0.12], color: '#d8c8b8', roughness: 1 },

    // --- vegetation ---
    // Boundary-tree canopies (v4.9 texture only): dense leaf clusters with depth
    // instead of the old blotchy map; repeat sized for the 3.5-4.7 m canopies.
    leaf: { map: 'foliage', normalMap: 'foliageNormal', repeat: [7, 4], normalScale: [0.9, 0.9], color: '#c3d1b1', roughness: 0.88, side: 'double' },
    leafDark: { map: 'foliage', normalMap: 'foliageNormal', repeat: [7, 4], normalScale: [0.9, 0.9], color: '#8b9d86', roughness: 0.9, side: 'double' },
    leafLight: { map: 'leaf', repeat: [2, 2], color: '#ffe6b0', roughness: 0.9, side: 'double' },
    hedge: { map: 'foliage', normalMap: 'foliageNormal', world: [1.3, 1.3], normalScale: [0.9, 0.9], color: '#a3b59a', roughness: 0.92 },
    // Border shrubs (v4.9): lobed broadleaf mounds in four foliage tones (glossy
    // green, deep green, lime and a bronze croton).
    shrub: { map: 'foliage', normalMap: 'foliageNormal', repeat: [3, 2], normalScale: [1, 1], color: '#b8cba6', roughness: 0.82, side: 'double' },
    shrubDark: { map: 'foliage', normalMap: 'foliageNormal', repeat: [3, 2], normalScale: [1, 1], color: '#80977d', roughness: 0.84, side: 'double' },
    shrubLime: { map: 'foliage', normalMap: 'foliageNormal', repeat: [3, 2], normalScale: [1, 1], color: '#dbe59a', roughness: 0.82, side: 'double' },
    shrubBronze: { map: 'foliage', normalMap: 'foliageNormal', repeat: [3, 2], normalScale: [1, 1], color: '#d79a6c', roughness: 0.82, side: 'double' },
    // Shared, white-based versions of the shrub tones and blossom colours: border
    // shrubs and blossoms are drawn with per-instance colour (see TINTS), one draw
    // call per shape instead of one per shape and colour.
    famShrub: { map: 'foliage', normalMap: 'foliageNormal', repeat: [3, 2], normalScale: [1, 1], color: '#ffffff', roughness: 0.83, side: 'double' },
    famBloom: { color: '#ffffff', roughness: 0.7, side: 'double' },
    frond: { map: 'leafBig', alphaTest: 0.4, transparent: true, side: 'double', roughness: 0.85, fog: false },

    // --- water ---
    // `sheen` (v4.9): strength of the analytic sky reflection (see SHEEN below).
    water: {
      color: '#2f9fb8', roughness: 0.06, metalness: 0.38, transparent: true, opacity: 0.84,
      depthWrite: false, normalMap: 'waterNormal', normalRepeat: [7, 4], normalScale: [0.85, 0.85],
      live: true, sheen: 0.14,
    },
    waterSmall: {
      color: '#35a8c0', roughness: 0.07, metalness: 0.3, transparent: true, opacity: 0.86,
      depthWrite: false, normalMap: 'waterNormal', normalRepeat: [2, 2], normalScale: [0.7, 0.7],
      live: true, sheen: 0.4,
    },
    waterJet: {
      color: '#d7f6fd', roughness: 0.1, metalness: 0, transparent: true, opacity: 0.72,
      emissive: '#7fd9ea', emissiveIntensity: 0.35, depthWrite: false, sheen: 0.6,
    },
    // v4.9.8 garden fountains (js/fountains.js): streams and droplets, and the sheets
    // spilling over the bowls, as waterJet (same program); their glow at night is
    // driven by the fountain's show, one jet and one glow finish per fountain.
    fountainJet0: {
      color: '#e6f9fe', roughness: 0.08, metalness: 0, transparent: true, opacity: 0.66,
      emissive: '#86dcec', emissiveIntensity: 0.38, depthWrite: false, sheen: 0.7,
    },
    fountainJet1: {
      color: '#e6f9fe', roughness: 0.08, metalness: 0, transparent: true, opacity: 0.66,
      emissive: '#86dcec', emissiveIntensity: 0.38, depthWrite: false, sheen: 0.7,
    },
    fountainSheet: {
      color: '#d2f1f8', roughness: 0.06, metalness: 0, transparent: true, opacity: 0.24,
      emissive: '#7fd9ea', emissiveIntensity: 0.28, depthWrite: false, sheen: 0.9,
    },
    // Underwater lamps: additive glow on the basin and bowls, faded in at dusk.
    fountainGlow0: {
      basic: true, canvas: 'glow', color: '#8fe3ff', transparent: true, opacity: 0, depthWrite: false,
      blending: 'additive', fog: false,
    },
    fountainGlow1: {
      basic: true, canvas: 'glow', color: '#8fe3ff', transparent: true, opacity: 0, depthWrite: false,
      blending: 'additive', fog: false,
    },
    poolTile: {
      map: 'poolTiles', repeat: [7, 4], world: [1.2, 1.2], roughness: 0.3, emissive: '#0d4a61', emissiveIntensity: 0.14, sheen: 0.3,
    },
    poolFloor: {
      map: 'poolTiles', repeat: [9, 5], world: [1.2, 1.2], color: '#d6f2fc', roughness: 0.4, emissive: '#1d6f88',
      emissiveIntensity: 0.16,
    },

    // --- fabrics & finishes ---
    // Upholstery: a woven fabric mapped at its real 0.3 m tile (world space on
    // instanced furniture), tinted per finish.
    fabricIvory: { map: 'fabric', normalMap: 'fabricNormal', world: [0.3, 0.3], normalScale: [0.5, 0.5], color: '#efe5d0', roughness: 0.96 },
    fabricWhite: { map: 'fabric', normalMap: 'fabricNormal', world: [0.3, 0.3], normalScale: [0.35, 0.35], color: '#ffffff', roughness: 0.96 },
    fabricTeal: { map: 'fabric', normalMap: 'fabricNormal', world: [0.3, 0.3], normalScale: [0.5, 0.5], color: '#2f5862', roughness: 0.95 },
    fabricGreen: { map: 'fabric', normalMap: 'fabricNormal', world: [0.3, 0.3], normalScale: [0.5, 0.5], color: '#1d4b3c', roughness: 0.95 },
    fabricGold: { map: 'fabric', normalMap: 'fabricNormal', world: [0.3, 0.3], normalScale: [0.5, 0.5], color: '#c9a35c', roughness: 0.92 },
    fabricSand: { map: 'fabric', normalMap: 'fabricNormal', world: [0.3, 0.3], normalScale: [0.5, 0.5], color: '#cdbb9c', roughness: 0.95 },
    fabricRust: { map: 'fabric', normalMap: 'fabricNormal', world: [0.3, 0.3], normalScale: [0.5, 0.5], color: '#b06a45', roughness: 0.94 },
    fabricCharcoal: { map: 'fabric', normalMap: 'fabricNormal', world: [0.3, 0.3], normalScale: [0.5, 0.5], color: '#4a4c4e', roughness: 0.95 },
    // Sheer linen curtains, lit from both sides.
    curtain: { map: 'fabric', world: [0.3, 0.3], color: '#f4eee2', roughness: 0.98, side: 'double' },
    leather: { map: 'fabric', normalMap: 'fabricNormal', world: [0.6, 0.6], normalScale: [0.2, 0.2], color: '#6b4630', roughness: 0.55, sheen: 0.3 },
    rattan: {
      map: 'rattan', normalMap: 'rattanNormal', world: [0.12, 0.12], normalScale: [0.8, 0.8], color: '#f2e2c6', roughness: 0.78,
      side: 'double',
    },
    crystal: {
      color: '#eef8fa', roughness: 0.04, metalness: 0.1, transparent: true, opacity: 0.38, side: 'double', depthWrite: false,
      sheen: 1.0,
    },
    pastry: { color: '#d9a35e', roughness: 0.72 },
    // Furniture timber: finer than structural timber, oiled walnut and pale oak.
    walnut: { map: 'timber', world: [1.0, 0.25], mode: 'grain', color: '#8a6248', roughness: 0.5 },
    oak: { map: 'timber', world: [1.0, 0.25], mode: 'grain', color: '#f1d6b4', roughness: 0.55 },
    teak: { map: 'timber', world: [1.0, 0.25], mode: 'grain', color: '#c99a6c', roughness: 0.66 },
    ceramic: { color: '#f8f6f0', roughness: 0.18, metalness: 0, sheen: 0.5 },
    ceramicDark: { color: '#2e3a3c', roughness: 0.25, metalness: 0, sheen: 0.5 },
    paper: { color: '#f6f3ea', roughness: 0.9 },
    chrome: { color: '#e4e8ea', roughness: 0.14, metalness: 1, sheen: 1.4 },
    // Fabric lamp shades and glass globes glow at night (live, like the other lamps).
    lampShade: { color: '#f6ecd8', roughness: 0.9, emissive: '#ffcf8a', emissiveIntensity: 0.55, side: 'double', live: true },
    // Furniture families (see FAMILIES below): shared material, tinted per vertex.
    famFabric: { map: 'fabric', normalMap: 'fabricNormal', world: [0.3, 0.3], normalScale: [0.5, 0.5], roughness: 0.95, vertexColors: true },
    famTimber: { map: 'timber', world: [1.0, 0.25], mode: 'grain', roughness: 0.56, vertexColors: true },
    // 0.6 like gymFrame: with no environment map, higher metalness only darkens.
    famMetal: { roughness: 0.3, metalness: 0.6, vertexColors: true, sheen: 1.2 },
    famGloss: { roughness: 0.2, vertexColors: true, sheen: 0.55 },
    famMatte: { roughness: 0.75, vertexColors: true },
    rug: { map: 'fabric', world: [0.45, 0.45], color: '#bda784', roughness: 0.98 },
    rugTeal: { map: 'fabric', world: [0.45, 0.45], color: '#56767a', roughness: 0.98 },
    canvasIvory: { color: '#f1e8d5', roughness: 0.92, side: 'double' },
    towel: { color: '#ffffff', roughness: 1 },
    towelTeal: { color: '#2f5560', roughness: 1 },
    // Brass and steel: the sky sheen gives them their highlights (no env map).
    gold: { color: '#d6b56d', roughness: 0.28, metalness: 0.82, sheen: 1.2 },
    // Stage G6: oiled bronze for the reception's reveals, shoes and threshold inlays.
    bronze: { color: '#9a7650', roughness: 0.34, metalness: 0.72, sheen: 1.0 },
    metalDark: { color: '#2b2e31', roughness: 0.38, metalness: 0.7, sheen: 0.8 },
    metalLight: { color: '#c8ccce', roughness: 0.3, metalness: 0.85, sheen: 1.2 },
    black: { color: '#15181a', roughness: 0.55 },
    // Glazing reflects the sky (sheen), and at night catches the warm interior light
    // (live emissive, driven by day-night-cycle). Balustrades and stair screens use
    // glassRail: the same glass without the night glow.
    glass: {
      color: '#bfe3ec', roughness: 0.05, metalness: 0.25, transparent: true, opacity: 0.24,
      side: 'double', depthWrite: false, sheen: 1.0, emissive: '#ffcb8a', emissiveIntensity: 0, live: true,
    },
    glassRail: {
      color: '#bfe3ec', roughness: 0.05, metalness: 0.25, transparent: true, opacity: 0.24,
      side: 'double', depthWrite: false, sheen: 1.0,
    },
    // v4.9.6: villa shower screens. glassRail's finish under its own key, so the chase
    // camera can look in through them at a guest in the shower (js/player.js).
    showerGlass: {
      color: '#bfe3ec', roughness: 0.05, metalness: 0.25, transparent: true, opacity: 0.24,
      side: 'double', depthWrite: false, sheen: 1.0,
    },
    glassDark: {
      color: '#3c6b78', roughness: 0.08, metalness: 0.4, transparent: true, opacity: 0.42,
      side: 'double', depthWrite: false, sheen: 0.9, emissive: '#ffcb8a', emissiveIntensity: 0, live: true,
    },
    // No environment map in the scene, so a true metal renders black; a pale glossy
    // dielectric reads as silvered glass under the room light instead.
    mirror: { color: '#b4c6cb', roughness: 0.1, metalness: 0.25, sheen: 1.2 },
    rubber: { color: '#2b2f33', roughness: 0.96 },
    // Fitness centre: light sports floor, brushed-steel frames, dark pads and teal
    // accents, so the equipment reads clearly against the floor and walls.
    gymFloor: { map: 'concrete', repeat: [6, 4], world: [2.2, 2.2], color: '#82938f', roughness: 0.88 },
    gymLane: { color: '#2f7f7a', roughness: 0.9 },
    gymFrame: { color: '#c3cbcf', roughness: 0.32, metalness: 0.6, sheen: 1.2 },
    gymPad: { color: '#20262b', roughness: 0.8 },
    // Cast-iron plates and hex dumbbell heads (v4.9): satin graphite, not flat black.
    castIron: { color: '#33383d', roughness: 0.5, metalness: 0.35, sheen: 0.7 },
    gymAccent: { color: '#1f8f88', roughness: 0.45, metalness: 0.2 },
    gymWall: { map: 'plaster', repeat: [3, 1], world: [2.6, 2.6], color: '#5b949c', roughness: 0.9 },
    // Wellness studio boards (v4.9): pale oak strip floor under the yoga mats.
    studioFloor: {
      map: 'boards', world: [2.4, 1.2], mode: 'grain', normalMap: 'boardsNormal', normalScale: [0.4, 0.4], color: '#f2e2c8',
      roughness: 0.55, sheen: 0.25,
    },
    // Street lamp posts use their own key so the camera can treat them as slim poles.
    lampPost: { color: '#2b2e31', roughness: 0.38, metalness: 0.7, sheen: 0.7 },
    // Stair handrail and balusters: same finishes as gold / woodDark, separate keys so
    // the sloped rail's bounding box never counts as a camera obstruction.
    rail: { color: '#d6b56d', roughness: 0.28, metalness: 0.82, sheen: 1.2 },
    railPost: { map: 'timber', repeat: [2, 2], world: [2.0, 0.5], mode: 'grain', color: '#7a6250', roughness: 0.7 },
    screen: { color: '#0a1620', roughness: 0.25, emissive: '#1d4258', emissiveIntensity: 0.6, sheen: 0.6 },
    bottleGreen: { color: '#2f6b4a', roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.85, sheen: 0.8 },
    bottleAmber: { color: '#b0712f', roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.85, sheen: 0.8 },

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
    // v4.9 architectural night lighting (no extra lights): the spill of a recessed
    // canopy downlight on the ground (downPool) and its glare on the soffit
    // (downHalo), both faded in at dusk like the street-lamp pools.
    downPool: {
      basic: true, canvas: 'glow', color: '#ffbf73', transparent: true, opacity: 0, depthWrite: false,
      blending: 'additive', fog: false, live: true,
    },
    downHalo: {
      basic: true, canvas: 'glow', color: '#ffd29a', transparent: true, opacity: 0, depthWrite: false,
      blending: 'additive', fog: false, live: true, side: 'double',
    },
    // Conference light well (v4.9): the lantern soffit is a daylight diffuser lit by
    // the clerestory (cool white by day, a warm cove glow at night) and the plaster
    // lining catches its bounce, so the well no longer reads as a dark shaft.
    skylight: { color: '#f6f3ec', roughness: 0.9, emissive: '#f2f6ff', emissiveIntensity: 0.7, live: true },
    wellPlaster: {
      map: 'plaster', world: [2.6, 2.6], color: '#f3efe7', roughness: 0.93, emissive: '#fff3e0', emissiveIntensity: 0.25,
      live: true,
    },

    // --- flowers --- (v4.9: five-petal blossoms, seen from both sides)
    flowerGold: { color: '#e8c25a', roughness: 0.7, side: 'double' },
    flowerPink: { color: '#e58fa5', roughness: 0.7, side: 'double' },
    flowerWhite: { color: '#f7f4ea', roughness: 0.7, side: 'double' },
    flowerRed: { color: '#cf5a52', roughness: 0.7, side: 'double' },
    flowerMagenta: { color: '#c2407e', roughness: 0.7, side: 'double' },
    flowerCoral: { color: '#ee8058', roughness: 0.7, side: 'double' },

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
    artPalms: { basic: true, map: 'artPalms', side: 'double', fog: false },
    artKente: { basic: true, map: 'artKente', side: 'double', fog: false },
    artWaves: { basic: true, map: 'artWaves', side: 'double', fog: false },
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
            tex.colorSpace = DATA(key) ? THREE.NoColorSpace : THREE.SRGBColorSpace;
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

  /*
   * World-space texture mapping for instanced scenery (presets with `world`).
   * Per vertex, the instance's world position and normal pick a projection plane
   * (top, side or front), so every face shows the texture at its real size. Mode
   * 'grain' then swaps u/v so u follows the part's longest side; mode 'slope' uses
   * each roof face's own eave and fall line; cylinders (aoWrap = 1, set by
   * js/builders.js) wrap u around their true circumference. Merged furniture
 * (js/furniture.js) supplies each part's extents per vertex (aoExt). Only `#ifdef
   * USE_INSTANCING` code changes UVs; non-instanced meshes sharing the material
   * compile a separate program and keep their mesh UVs. Since Stage E the block is in
   * every standard program and the `aoWorld` uniform switches it on, so world-mapped
   * and ordinary presets with the same maps share one compiled program.
   */
  const WORLD_VERTEX_HEAD = `
#if defined(USE_INSTANCING) && defined(USE_MAP)
attribute float aoWrap;
attribute vec3 aoExt;
uniform vec2 aoTile;
uniform float aoMode;
uniform float aoWorld;
#endif
#ifdef AO_MACRO
uniform float aoMacroSize;
varying vec2 vAoMacro;
#endif
`;
  const WORLD_VERTEX_MAIN = `
#ifdef AO_MACRO
vAoMacro = vec2(0.5);
#endif
#if defined(USE_INSTANCING) && defined(USE_MAP)
if (aoWorld > 0.5) {
  mat4 aoM = modelMatrix * instanceMatrix;
  vec3 aoP = (aoM * vec4(transformed, 1.0)).xyz;
  vec3 aoN = normalize(transpose(inverse(mat3(aoM))) * objectNormal);
  // Part extents: merged furniture carries each part's own (aoExt); instanced
  // unit shapes take them from the instance matrix.
  vec3 aoE = aoExt.x + aoExt.y + aoExt.z > 0.0 ? aoExt : abs(aoM[0].xyz) + abs(aoM[1].xyz) + abs(aoM[2].xyz);
  vec3 aoA = abs(aoN);
  vec2 aoUv;
  float aoLa = 0.0, aoLb = 0.0;
  if (aoWrap > 0.5 && aoA.y < 0.9) {
    float aoC = 6.2831853 * length(aoM[0].xyz);
    aoUv = vec2(uv.x * aoC, aoP.y); aoLa = aoC; aoLb = aoE.y;
  } else if (aoMode > 1.5 && aoA.y < 0.999) {
    vec3 aoT = normalize(vec3(-aoN.z, 0.0, aoN.x));
    aoUv = vec2(dot(aoP, aoT), dot(aoP, cross(aoN, aoT)));
  } else if (aoA.y >= aoA.x && aoA.y >= aoA.z) {
    aoUv = aoP.xz; aoLa = aoE.x; aoLb = aoE.z;
  } else if (aoA.x >= aoA.z) {
    aoUv = vec2(aoP.z, aoP.y); aoLa = aoE.z; aoLb = aoE.y;
  } else {
    aoUv = aoP.xy; aoLa = aoE.x; aoLb = aoE.y;
  }
  if (aoMode > 0.5 && aoMode < 1.5 && aoLb > aoLa) aoUv = aoUv.yx;
  vMapUv = aoUv / aoTile;
  #ifdef USE_NORMALMAP
  vNormalMapUv = vMapUv;
  #endif
  #ifdef AO_MACRO
  vAoMacro = aoP.xz / aoMacroSize;
  #endif
}
#endif
`;
  const WORLD_FRAGMENT_HEAD = `
#ifdef AO_MACRO
uniform sampler2D aoMacroMap;
uniform float aoMacroAmount;
varying vec2 vAoMacro;
#endif
`;
  const WORLD_FRAGMENT_MAP = `
#ifdef AO_MACRO
diffuseColor.rgb *= 1.0 + aoMacroAmount * (texture2D(aoMacroMap, vAoMacro).r * 2.0 - 1.0);
#endif
`;
  /*
   * Sky sheen (v4.9). The scene has no environment map, so glossy surfaces had only
   * point highlights and metals looked flat or black. Presets with `sheen: k` add an
   * analytic reflection instead: the view ray reflected about the shaded normal picks
   * a colour from a three-stop gradient (zenith, horizon, ground), weighted by Schlick
   * Fresnel (F0 from albedo and metalness) and by gloss (1 - roughness)^2, times k.
   * The gradient uniforms are shared by every material and set by day-night-cycle
   * from the sky, fog and hemisphere colours, so reflections dim and warm with the
   * time of day and go dark at night (unlike a baked environment map). Transparent
   * presets also gain opacity where they reflect, as real glass and water do.
   * Cost: a few ALU ops per fragment; no textures, passes or extra draw calls.
   */
  const SKY = {
    aoSkyTop: { value: null },
    aoSkyHor: { value: null },
    aoSkyGnd: { value: null },
  };
  const SHEEN_FRAGMENT_HEAD = `
uniform vec3 aoSkyTop;
uniform vec3 aoSkyHor;
uniform vec3 aoSkyGnd;
uniform float aoSheen;
uniform float aoSheenAlpha;
`;
  const SHEEN_FRAGMENT = `
if (aoSheen > 0.0) {
  vec3 aoV = normalize(vViewPosition);
  vec3 aoR = inverseTransformDirection(reflect(-aoV, normal), viewMatrix);
  vec3 aoEnv = aoR.y >= 0.0 ? mix(aoSkyHor, aoSkyTop, sqrt(aoR.y)) : mix(aoSkyHor, aoSkyGnd, sqrt(-aoR.y));
  float aoNV = clamp(dot(normal, aoV), 0.0, 1.0);
  vec3 aoF0 = mix(vec3(0.04), diffuseColor.rgb, metalnessFactor);
  vec3 aoFr = aoF0 + (1.0 - aoF0) * pow(1.0 - aoNV, 5.0);
  float aoGloss = (1.0 - roughnessFactor) * (1.0 - roughnessFactor);
  vec3 aoAdd = aoEnv * aoFr * (aoGloss * aoSheen);
  outgoingLight += aoAdd;
  diffuseColor.a = clamp(diffuseColor.a + aoSheenAlpha * dot(aoAdd, vec3(0.3333)), 0.0, 1.0);
}
`;
  // Called by day-night-cycle with linear colours.
  function setSky(top, horizon, ground) {
    const THREE = window.AFRAME.THREE;
    for (const [u, c] of [[SKY.aoSkyTop, top], [SKY.aoSkyHor, horizon], [SKY.aoSkyGnd, ground]]) {
      if (!u.value) u.value = new THREE.Color();
      u.value.copy(c);
    }
  }

  const MODES = { box: 0, grain: 1, slope: 2 };
  /*
   * Shader patch for every standard material: the sky sheen (strength and the
   * transparent-alpha switch are uniforms, 0 = off) and, for instanced scenery with
   * `world`, world-space mapping (switched by the `aoWorld` uniform). Keeping both in
   * one shared program per combination of maps, instead of separate variants, keeps
   * the number of compiled shader programs down, which dominates the cold-load time.
   */
  function patch(mat, p, world) {
    const THREE = window.AFRAME.THREE;
    const macro = world && p.macro && state.textures.macro ? p.macro : null;
    const sheen = p.sheen || 0;
    if (!SKY.aoSkyTop.value) setSky(new THREE.Color(0.62, 0.78, 0.95), new THREE.Color(0.6, 0.75, 0.83), new THREE.Color(0.16, 0.18, 0.1));
    mat.onBeforeCompile = (shader) => {
      // Every program gets the same source; per-material behaviour is in uniforms
      // (programs are shared by cache key, so the source must not depend on `p`).
      shader.uniforms.aoWorld = { value: world ? 1 : 0 };
      shader.uniforms.aoTile = { value: new THREE.Vector2(world ? p.world[0] : 1, world ? p.world[1] : 1) };
      shader.uniforms.aoMode = { value: world ? MODES[p.mode || 'box'] : 0 };
      if (macro) {
        shader.defines = Object.assign(shader.defines || {}, { AO_MACRO: '' });
        shader.uniforms.aoMacroSize = { value: macro[0] };
        shader.uniforms.aoMacroAmount = { value: macro[1] };
        shader.uniforms.aoMacroMap = { value: state.textures.macro };
      }
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\n' + WORLD_VERTEX_HEAD)
        .replace('#include <fog_vertex>', '#include <fog_vertex>\n' + WORLD_VERTEX_MAIN);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\n' + WORLD_FRAGMENT_HEAD)
        .replace('#include <map_fragment>', '#include <map_fragment>\n' + WORLD_FRAGMENT_MAP);
      Object.assign(shader.uniforms, SKY, { aoSheen: { value: sheen }, aoSheenAlpha: { value: p.transparent ? 1 : 0 } });
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\n' + SHEEN_FRAGMENT_HEAD)
        .replace('#include <opaque_fragment>', SHEEN_FRAGMENT + '\n#include <opaque_fragment>');
    };
    // Programs differ only by the macro define; everything else is uniforms.
    mat.customProgramCacheKey = () => 'ah' + (macro ? '-macro' : '');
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
        vertexColors: !!p.vertexColors,
      };
      if (p.map) params.map = textureFor(p.map, p.repeat);
      if (p.normalMap) {
        params.normalMap = textureFor(p.normalMap, p.normalRepeat || p.repeat);
        if (p.normalScale) params.normalScale = new THREE.Vector2(p.normalScale[0], p.normalScale[1]);
      }
      mat = new THREE.MeshStandardMaterial(params);
      patch(mat, p, !!(p.world && params.map));
    }
    // Double-sided transparent finishes (glazing, signs, fronds, beams, halos) draw in
    // one pass. three.js otherwise draws them twice (back faces, then front faces),
    // which also compiles a second, flipped program for each; these are thin panels
    // and planes of uniform colour, where the two-pass order makes no visible change.
    if (mat.transparent && mat.side === THREE.DoubleSide) mat.forceSinglePass = true;
    mat.name = 'ah_' + key;
    state.cache[key] = mat;
    if (p.live) state.live[key] = mat;
    return mat;
  }

  /*
   * Furniture families (v4.9). Merged furniture (js/furniture.js) draws every member
   * finish of a family with the family's single material, tinted per vertex with the
   * member's own colour, so a facility's furniture needs only a handful of draw calls.
   * Members share the family's texture and shading; anything else keeps its own preset.
   */
  const FAMILIES = {
    famFabric: ['fabricIvory', 'fabricWhite', 'fabricTeal', 'fabricGreen', 'fabricGold', 'fabricSand', 'fabricRust', 'fabricCharcoal', 'towel', 'towelTeal'],
    famTimber: ['walnut', 'oak', 'teak'],
    famMetal: ['chrome', 'gold', 'metalDark', 'gymFrame', 'castIron'],
    famGloss: ['ceramic', 'ceramicDark'],
    famMatte: ['paper', 'black', 'pastry', 'flowerWhite', 'flowerRed', 'flowerPink', 'flowerGold', 'gymPad', 'gymAccent', 'leaf'],
  };
  const TINT = { leaf: '#5d8a43' };
  const memberOf = {};
  for (const [fam, list] of Object.entries(FAMILIES)) for (const m of list) memberOf[m] = fam;
  // -> {material, color: THREE.Color (linear)} for a family member, else null.
  function family(name) {
    const fam = memberOf[name];
    if (!fam) return null;
    return { material: fam, color: new window.AFRAME.THREE.Color(TINT[name] || PRESETS[name].color || '#ffffff') };
  }

  // Instanced tints: batches of these members are drawn as one InstancedMesh of the
  // shared material with the member colour per instance (builders, landscaping only).
  const TINTS = {
    famShrub: ['shrub', 'shrubDark', 'shrubLime', 'shrubBronze'],
    famBloom: ['flowerGold', 'flowerPink', 'flowerWhite', 'flowerRed', 'flowerMagenta', 'flowerCoral'],
  };
  const tintOf = {};
  for (const [fam, list] of Object.entries(TINTS)) for (const m of list) tintOf[m] = fam;
  function tint(name) {
    const fam = tintOf[name];
    if (!fam) return null;
    return { material: fam, color: new window.AFRAME.THREE.Color(PRESETS[name].color) };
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
    family,
    tint,
    setSky,
    textureFor,
    get loaded() {
      return state.loaded;
    },
    get textures() {
      return state.textures;
    },
  };
})();
