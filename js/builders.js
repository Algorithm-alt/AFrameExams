// Metres, Y up, north = -Z. Static scenery is batched by geometry and finish;
// moving and interactive parts remain individually addressable A-Frame entities.
(function (R, A) {
  'use strict';
  const T = A.THREE;
  const rad = Math.PI / 180;
  const sides = [-1, 1];
  const repeat = (count, fn) => Array.from({ length: count }, (_, i) => fn(i)).join('');
  const point = (x, y, z) => `position="${x} ${y} ${z}"`;
  const group = (attrs, body) => `<a-entity ${attrs}>${body}</a-entity>`;
  const part = (mat, shape, x, y, z, attrs = '') => group(
    `${point(x,y,z)} geometry="primitive: ${shape}" shared-material="preset: ${mat}" ${attrs}`, '');
  const board = (mat,w,h,z) => part(mat, `plane; width: ${w}; height: ${h}`,0,0,z);
  const hit = (r,h) => group(`geometry="primitive: cylinder; radius: ${r}; height: ${h}" material="transparent: true; opacity: 0; depthWrite: false"`, '');

  /*
   * Stage 2C: buildings whose indoor furniture is drawn only while the active camera
   * is near (interior-visibility, below). `zone` is the furniture zone the building's
   * pieces are merged in; `walls` (x0, x1, z0, z1) is the inner footprint that decides
   * which pieces are indoors (verandas, decks and the balcony lie outside it and stay
   * drawn); `bounds` (x0, x1, y0, y1, z0, z1) is the whole building with its roof,
   * eaves and verandas, measured from the built geometry, for the camera distance.
   * The Garden Villa and the Lagoon Villa share the 'villas' zone but switch apart.
   * `range` [show, hide] is the switching distance in metres: shown under `show`, hidden
   * over `hide`. It is set per building from night-time pop-in tests: open-sided and
   * glazed interiors that read from further away switch further out.
   */
  const INTERIORS = {
    reception:   {zone:'reception',  walls:[-14.8,14.8,16.2,29.7],     bounds:[-16.8,16.8,0,9.1,14.2,33.7],     range:[75,80]},
    dining:      {zone:'dining',     walls:[-39.2,-18.8,-3.8,10.6],    bounds:[-40.5,-15.5,0,12.9,-9.4,13.4],   range:[75,80]},
    conference:  {zone:'conference', walls:[26.1,49.9,-47.1,-30.0],    bounds:[23.9,52.1,0,9.4,-49.4,-26.9],    range:[75,80]},
    fitness:     {zone:'fitness',    walls:[-47.1,-24.9,-42.25,-29.8], bounds:[-48.5,-23.8,0,7.5,-43.5,-26.6],  range:[55,60]},
    gardenVilla: {zone:'villas',     walls:[-36.6,-22.4,-72.0,-60.0],  bounds:[-38.1,-21.2,0,11.3,-73.3,-57.0], range:[65,70]},
    lagoonVilla: {zone:'villas',     walls:[-9.9,3.9,-72.1,-59.9],     bounds:[-10.6,4.6,0,7.9,-73.1,-56.7],    range:[75,80]},
  };
  const roomAt = (zone,x,z) => Object.keys(INTERIORS).find(id => {
    const {zone:zn, walls:[x0,x1,z0,z1]} = INTERIORS[id];
    return zn === zone && x >= x0 && x <= x1 && z >= z0 && z <= z1;
  }) || null;

  // `extend` (optional) receives the Stage G architectural kit after the resort is
  // built; scene.js passes nothing. It is the seam used by out-of-repo test scenes.
  function buildWorld(extend) {
    const batches = new Map();
    const attrs = [];
    R.activities?.clear();
    const unit = new T.Object3D();
    // Reuse unit geometry. Dimensions, pitch and yaw are baked into instance matrices.
    // `geo` ({key, spec}) gives a batch its own unit geometry (roofs); the shape name
    // still decides how the collision index reads it. `cast: false` (Stage G) puts the
    // part in a separate batch of the same material that casts no sun shadow.
    function mesh(shape, mat, x,y,z, w,h,d, yaw=0, pitch=0, roll=0, geo=null, cast=true) {
      const key = shape + ':' + mat + (geo ? ':' + geo.key : '') + (cast ? '' : ':noshadow');
      if (!batches.has(key)) batches.set(key, cast ? {shape, mat, geo: geo && geo.key, spec: geo && geo.spec, matrices: []}
        : {shape, mat, geo: geo && geo.key, spec: geo && geo.spec, noShadow: true, matrices: []});
      unit.position.set(x,y,z);
      unit.rotation.set(pitch*rad,yaw*rad,roll*rad,'YXZ');
      unit.scale.set(w,h,d);
      unit.updateMatrix();
      batches.get(key).matrices.push(unit.matrix.clone());
    }
    // Stage G1: instance spanned by the world edge vectors ex, ey, ez about centre c
    // (triangular lining panels in an arbitrary plane); batch keys as mesh().
    const basis = new T.Matrix4(), ea = new T.Vector3(), eb = new T.Vector3(), ec = new T.Vector3();
    function oriented(shape, mat, c, ex, ey, ez, cast=true) {
      const key = shape + ':' + mat + (cast ? '' : ':noshadow');
      if (!batches.has(key)) batches.set(key, cast ? {shape, mat, geo: null, spec: null, matrices: []}
        : {shape, mat, geo: null, spec: null, noShadow: true, matrices: []});
      basis.makeBasis(ea.set(...ex), eb.set(...ey), ec.set(...ez)).setPosition(c[0], c[1], c[2]);
      batches.get(key).matrices.push(basis.clone());
    }
    // Instance with a ready-made matrix (oriented details such as blossoms).
    function place(shape, mat, matrix) {
      const key = shape + ':' + mat;
      if (!batches.has(key)) batches.set(key, {shape, mat, geo: null, spec: null, matrices: []});
      batches.get(key).matrices.push(matrix);
    }
    // Box of cross-section w x h running from point a to point b. `shape` and `cast`
    // (Stage G kit) pass through to mesh(); the defaults are the original box.
    function beam(mat,a,b,w,h,shape='box',cast=true) {
      const dx=b[0]-a[0], dy=b[1]-a[1], dz=b[2]-a[2], run=Math.hypot(dx,dz);
      mesh(shape,mat,(a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2,w,h,Math.hypot(run,dy),
        Math.atan2(dx,dz)/rad,-Math.atan2(dy,run)/rad,0,null,cast);
    }
    /*
     * Roof: a closed hipped shell over a w x d footprint, base y0, height h. Every
     * slope rises at the same pitch from a thick eave (`eave` m) to a ridge, or to a
     * flat top when `inset` is less than half the depth (truncated hip). `skirt`
     * leaves the bottom of the box empty: an upper tier rising out of a lower roof.
     * `hole` ([x0,x1,z0,z1], local) cuts a light well through soffit and top.
     * `open` ([x0,x1,z0,z1], local; Stage G) cuts only the soffit, over a room whose
     * raked ceiling (vault()) rises into the roof; the room's lining and gable infill
     * close it from below. `top: false` (Stage G) leaves a truncated hip without its
     * flat top: the lower tier of a two-tier roof whose raised upper tier (with an
     * `open` soffit) lets a raked ceiling continue up into it.
     * Each roof stays a 'hip' instance spanning y0..y0+h, so the collision index
     * reads it as the same bounding box as the old frustum roofs. `caps` adds hip
     * and ridge capping.
     */
    function roof(mat,x,y0,z,w,d,h,o={}) {
      const s=Math.min(o.inset ?? Math.min(w,d)/2, Math.min(w,d)/2), e=o.eave ?? .12, skirt=o.skirt ?? 0;
      if (o.hole && o.open) throw kitError('roof: use either hole or open');
      const spec={w,d,h,s,e,skirt,hole:o.hole||null};
      if (o.open) spec.open=o.open;
      if (o.top===false) spec.top=false;
      const key=[w,d,h,s,e,skirt,...(o.hole||[])].map(v=>+v.toFixed(3)).join(',')+
        (o.open ? '|open:'+o.open.map(v=>+v.toFixed(3)).join(',') : '')+(o.top===false ? '|notop' : '');
      mesh('hip',mat,x,y0+h/2,z,w,h,d,0,0,0,{key,spec});
      if (!o.caps) return;
      const hx=Math.max(0,w/2-s), hz=Math.max(0,d/2-s), ye=y0+skirt+e, yt=y0+h+.04;
      const [cw,ch]=o.capSize || [.24,.12];
      for (const sx of sides) for (const sz of sides) {
        beam(o.caps,[x+sx*w/2,ye,z+sz*d/2],[x+sx*hx,yt,z+sz*hz],cw,ch);
      }
      if (hx>.01 && hz<.01) beam(o.caps,[x-hx,yt,z],[x+hx,yt,z],cw,ch);
      else if (hz>.01 && hx<.01) beam(o.caps,[x,yt,z-hz],[x,yt,z+hz],cw,ch);
      else if (hx>.01 && hz>.01 && o.topCaps!==false) {
        for (const sz of sides) beam(o.caps,[x-hx,yt,z+sz*hz],[x+hx,yt,z+sz*hz],cw,ch);
        for (const sx of sides) beam(o.caps,[x+sx*hx,yt,z-hz],[x+sx*hx,yt,z+hz],cw,ch);
      }
    }
    /*
     * Furniture (js/furniture.js). furn() places a kit: its parts are collected per
     * facility (`zone`) and finish, then merged into one mesh each by
     * resort-architecture. Every solid slot also adds a hidden box with the slot's
     * bounds to the collision/camera index, exactly as a batched box would; loose
     * slots (cushions, place settings, lamp shades) stay out of the index. Walking
     * collision still comes from explicit block() colliders.
     */
    let zone = 'site';
    const furniture = new Map();
    // Only furniture in the open air casts sun shadows; indoors it sits in the roof's
    // shadow anyway, so casting would just redraw it in the shadow pass.
    const OUTDOOR = new Set(['pool','garden','villaGardens']);
    function indexBox(mat,x,y,z,w,h,d,yaw=0) {
      const key = 'index:' + mat;
      if (!batches.has(key)) batches.set(key, {shape:'box', mat, hidden:true, matrices: []});
      unit.position.set(x,y,z);
      unit.rotation.set(0,yaw*rad,0,'YXZ');
      unit.scale.set(w,h,d);
      unit.updateMatrix();
      batches.get(key).matrices.push(unit.matrix.clone());
    }
    function furn(spec,x,y,z,yaw=0,o={}) {
      const k = R.furniture.kit(spec), c = Math.cos(yaw*rad), s = Math.sin(yaw*rad);
      // v4.9.5: seats, beds, loungers and gym stations become activity anchors (js/activities.js).
      // v4.9.6: `act` adjusts the anchor (the floor under a wall unit, a drink served).
      const anchors = o.activity !== false ? R.activities?.register(Array.isArray(spec) ? spec : [spec], x, y, z, yaw, o.act) : null;
      const matrix = new T.Matrix4().makeRotationY(yaw*rad).setPosition(x,y,z);
      const room = roomAt(zone,x,z);   // Stage 2C: indoors in this building, or null
      // v4.9.7: a kit's moving parts (wardrobe doors, drawable curtains, lamp shades, the
      // bench-press bar) are drawn by js/activities.js, which moves them, when its anchor
      // takes them; they then stay out of the merged furniture.
      const moving = {};
      if (k.moving && anchors?.length) {
        const parts = {};
        for (const [name,slots] of Object.entries(k.moving)) {
          parts[name] = slots.filter(sl => k.slots[sl]).map(sl => ({geometry:k.slots[sl].geometry, mat:(o.mats && o.mats[sl]) || k.mats[sl]}));
          for (const sl of slots) moving[sl] = true;
        }
        R.activities.attach(anchors[0], {matrix, room, outdoor:OUTDOOR.has(zone), parts});
      }
      for (const [slot,{geometry,size,centre}] of Object.entries(k.slots)) {
        const mat = (o.mats && o.mats[slot]) || k.mats[slot];
        const loose = k.loose.includes(slot);
        if (moving[slot]) {
          if (!loose && o.index !== false) {
            const [ox,oy,oz] = centre;
            indexBox(mat,x+ox*c+oz*s,y+oy,z-ox*s+oz*c,size[0],size[1],size[2],yaw);
          }
          continue;
        }
        // Finishes of one family share a material, tinted per vertex (js/materials.js).
        const fam = R.materials.family(mat), group = fam ? fam.material : mat;
        const key = zone + ':' + group;
        if (!furniture.has(key)) furniture.set(key, {mat:group, outdoor:OUTDOOR.has(zone), items: []});
        furniture.get(key).items.push({geometry, matrix, color: fam && fam.color, room});
        if (!loose && o.index !== false) {
          const [ox,oy,oz] = centre;
          indexBox(mat,x+ox*c+oz*s,y+oy,z-ox*s+oz*c,size[0],size[1],size[2],yaw);
        }
      }
    }
    // v4.9.6: a wall-mounted split air conditioner, its bottom centre on the wall face
    // at height y, facing the room along yaw; switched from the floor 1.3 m in front.
    const airCon = (x,y,z,yaw,floor,reach) => furn('airCon',x,y,z,yaw,{act:reach?{y:floor,reach}:{y:floor}});
    const box = (...args) => mesh('box', ...args);
    const ball = (m,x,y,z,r,sy=1) => mesh(m.startsWith('flower')?'bloom':'ball',m,x,y,z,r,r*sy,r);
    const cyl = (m,x,y,z,r,h) => mesh('column',m,x,y,z,r,h,r);
    const sign = (m,x,y,z,w,h,yaw=0) => mesh('plane',m,x,y,z,w,h,1,yaw);
    const block = (x,z,w,d,tag,rot=0) => attrs.push(group(
      `${point(x,0,z)} collider-box="w: ${w}; d: ${d}; rot: ${rot}; tag: ${tag}"`,''));
    // Collider with an explicit vertical extent (upper floors, stair balustrades).
    const levelBlock = (x,z,w,d,tag,y0,y1) => attrs.push(group(
      `${point(x,0,z)} collider-box="w: ${w}; d: ${d}; tag: ${tag}; y0: ${y0}; y1: ${y1}"`,''));
    // Explicit walkable surfaces above ground level, and isolated street-lamp poles.
    const walkable = [], poles = [];
    const walk = (x0,x1,z0,z1,top) => walkable.push({min:{x:x0,y:top-0.05,z:z0},max:{x:x1,y:top,z:z1}});
    // Axis-aligned box from extents (slabs split around a stairwell).
    const span = (m,x0,x1,y,h,z0,z1) => box(m,(x0+x1)/2,y,(z0+z1)/2,x1-x0,h,z1-z0);
    function solid(m,x,y,z,w,h,d,tag,yaw=0) {
      box(m,x,y,z,w,h,d,yaw);
      if (y-h/2 < 2) block(x,z,w,d,tag,yaw);
    }
    function model(name,x,y,z,yaw=0,size=1) {
      if (name === 'lounger') R.activities?.register(['lounger'], x, y, z, yaw);   // v4.9.5
      const wind = name === 'palm' ? `sway-animation="amp: 0.65; phase: ${x+z}"` : '';
      attrs.push(group(`${point(x,y,z)} rotation="0 ${yaw} 0" scale="${size} ${size} ${size}" ${wind}
        data-model="${name}" gltf-model="url(assets/models/${name}.glb)" shadow="cast: true; receive: true"`, ''));
    }
    function light(x,y,z,power,color='#ffce88') {
      attrs.push(group(`${point(x,y,z)} data-night-light data-base-intensity="${power}"
        light="type: point; color: ${color}; intensity: 1; distance: 24; decay: 1.65"`,''));   // v4.9.5: 24 m reach (17 before)
    }
    // Recessed canopy downlight (v4.9 night lighting, no light source): a lit lens in
    // the soffit at `ceil`, its glare on the soffit and its spill on the floor below
    // (or at `spillZ` when the floor under the lens is a step edge). The glare and
    // spill fade in at dusk with the street-lamp pools; the lens is the live 'lamp'.
    // Stage G1: `tilt` (degrees, +z side down) sets the lens into a raked soffit, with a
    // `halo` sized to fit between its rafters. tilt 0 draws exactly the v4.9 fitting.
    function downlight(x,ceil,z,floor,spill=3.4,spillZ=z,tilt=0,halo=1.0) {
      mesh('column','lamp',x,ceil-0.012,z,0.075,0.024,0.075,0,tilt);
      mesh('column','gold',x,ceil-0.004,z,0.11,0.008,0.11,0,tilt);
      mesh('plane','downHalo',x,ceil-0.03,z,halo,halo,1,0,90+tilt);
      mesh('plane','downPool',x,floor+0.012,spillZ,spill,spill,1,0,-90);
    }
    // 3.6 m street lamp and a warm pool of light on the ground. All parts are batched;
    // the glow fades in with the day-night cycle. Stage G8: an architectural lantern
    // post on the unchanged collider and pole: a natural-stone base with a bronze band,
    // a slim square dark-metal shaft, and a framed lantern (glowing glass between bronze
    // corner mullions under a two-step metal roof, bronze finial). As before, nothing
    // here is a camera obstacle: lamp-post metal is camera-ignored, the base is under
    // 0.4 m and narrower than 0.4 m, trim is not indexed; the pole entry covers it.
    function streetLamp(x,z,pool=14) {
      const tr=(m,y,w,h,d,dx=0,dz=0)=>mesh('trim',m,x+dx,y,z+dz,w,h,d,0,0,0,null,false);
      box('stone',x,0.19,z,0.36,0.38,0.36);
      tr('bronze',0.395,0.3,0.03,0.3);
      box('lampPost',x,1.85,z,0.13,2.9,0.13);                            // 0.40 .. 3.30
      box('lampPost',x,3.29,z,0.3,0.04,0.3);
      tr('streetLamp',3.48,0.22,0.34,0.22);
      for (const sx of sides) for (const sz of sides) tr('bronze',3.48,0.03,0.34,0.03,sx*0.115,sz*0.115);
      box('lampPost',x,3.675,z,0.36,0.05,0.36);
      box('lampPost',x,3.73,z,0.22,0.06,0.22);
      tr('bronze',3.8,0.05,0.08,0.05);
      mesh('plane','lightPool',x,0.1,z,pool,pool,1,0,-90);   // v4.9.5: 14 m (11 before)
      block(x,z,0.34,0.34,'lamp');
      poles.push({x,z,r:0.09,top:3.9});
    }
    const infoSigns = {
      reception: 'signDirectory',
      pool: 'signPoolInfo',
      dining: 'signDiningInfo',
      villas: 'signVillasInfo',
      conference: 'signConferenceInfo',
      fitness: 'signFitnessInfo',
    };
    function infoBoard(id,x,y,z,yaw) {
      const mat = infoSigns[id] || 'signDirectory';
      const face = part('woodDark','box; width: 1; height: 1.36; depth: 0.07',0,0,0) + board(mat,0.92,1.27,0.04);
      attrs.push(group(`${point(x,y+1.1,z)} rotation="-9 ${yaw} 0" class="interactive" facility-info="facility: ${id}"
        interactive-object="action: info; label: ${R.getFacility(id).shortName} information"`,face));
      cyl('woodDark',x,y+0.45,z,0.085,0.9);
      block(x,z,1,0.48,'directory',yaw);
      // Stage G8 (replaces the round stone disc, which was outside the index): a dark
      // stone plinth, twin dark-timber posts behind the tilted face and a timber hood
      // with a bronze edge. All trim, inside the board's 1 x 0.48 collider except the
      // hood's ends (6 cm), above head height.
      const F=frame(x,z,yaw);
      F.part('trim','stoneDark',0,y+0.11,-0.02,0.96,0.22,0.4,0,0,0,false);
      for (const su of sides) F.part('trim','woodDark',su*0.42,y+1.04,-0.16,0.09,1.64,0.09,0,0,0,false);
      F.part('trim','woodDark',0,y+1.9,-0.08,1.12,0.07,0.36,0,0,0,false);
      F.part('trim','bronze',0,y+1.855,0.1,1.12,0.02,0.02,0,0,0,false);
    }
    // Stage G8: dark-timber frame with a bronze fillet on both faces around a facility
    // signboard (the w x h x d board box centred on x, y, z, its faces along z). Trim.
    function signFrame(x,y,z,w,h,d) {
      const t=0.07, D=d+0.04, tr=(m,px,py,pz,a,b,c)=>mesh('trim',m,px,py,pz,a,b,c,0,0,0,null,false);
      for (const sy of sides) tr('woodDark',x,y+sy*(h/2+t/2),z,w+2*t,t,D);
      for (const sx of sides) tr('woodDark',x+sx*(w/2+t/2),y,z,t,h,D);
      for (const sz of sides) {
        const fz=z+sz*(d/2+0.006);
        for (const sy of sides) tr('bronze',x,y+sy*(h/2-0.03),fz,w-0.06,0.012,0.008);
        for (const sx of sides) tr('bronze',x+sx*(w/2-0.03),y,fz,0.012,h-0.048,0.008);
      }
    }
    // Stage G8 wayfinding: timber finger blades on an existing lamp post at a path
    // junction, each carrying a facility's own sign artwork on both faces and a bronze
    // point. blades: [artwork, dx, dz (direction of travel), level 0 | 1]. The blades
    // sit at 2.73-3.22 m, above head height and under the lantern; trim and planes only.
    function fingerpost(x,z,blades) {
      const L=1.2, H=0.22;
      for (const level of new Set(blades.map(b=>b[3]))) mesh('trim','bronze',x,2.84+level*0.27,z,0.17,0.05,0.17,0,0,0,null,false);
      for (const [art,dx,dz,level] of blades) {
        const n=Math.hypot(dx,dz), ux=dx/n, uz=dz/n, y=2.84+level*0.27, yaw=Math.atan2(-uz,ux)/rad;
        const at=s=>[x+ux*s, z+uz*s], [cx,cz]=at(0.085+L/2), [tx,tz]=at(0.085+L), [ax,az]=at(0.085+L/2-0.04);
        mesh('trim','woodDark',cx,y,cz,L,H,0.05,yaw,0,0,null,false);
        mesh('trim','bronze',tx,y,tz,H*0.71,H*0.71,0.054,yaw,0,45,null,false);
        for (const s of sides) sign(art,ax-uz*s*0.028,y,az+ux*s*0.028,1.04,0.203,s>0 ? yaw : yaw+180);
      }
    }
    function foliage(x,z,size=1,y=0) {
      for (let i=0;i<9;i++) {
        const angle = i*137.5;
        const h = size*(1.35+i%3*0.36);
        const tilt = 12+i*6;
        const r = h*0.48*Math.sin(tilt*rad);
        mesh('plane','frond',x+r*Math.sin(angle*rad),y+h*0.48*Math.cos(tilt*rad),z+r*Math.cos(angle*rad),
          h*0.54,h,1,angle,tilt);
      }
    }
    function planter(x,z,y=0) {
      cyl('stone',x,y+0.3,z,0.42,0.6);
      cyl('gold',x,y+0.55,z,0.44,0.06);
      foliage(x,z,0.82,y+0.57);
      if (y < 2) block(x,z,0.8,0.8,'pot');
    }
    function post(x,z,y=0,h=3.7) {
      cyl('stoneDark',x,y+0.25,z,0.34,0.5);
      cyl('woodLight',x,y+0.5+h/2,z,0.25,h);
      cyl('gold',x,y+0.58,z,0.28,0.12);
      box('woodDark',x,y+0.5+h+0.1,z,0.8,0.2,0.8);
      block(x,z,0.65,0.65,'column');
    }
    // Furniture finishes: structural timber names map to the finer furniture timbers.
    const FINISH = {woodDark:'walnut', woodLight:'oak', wood:'teak'};
    // Chairs face -z at yaw 0 (back towards +z). A metal frame gives the slim
    // conference chair; timber frames give the dining chair with a cane back.
    function chair(x,y,z,yaw=0,cushion='fabricIvory',frame='woodDark') {
      if (frame==='metalDark') furn('confChair',x,y,z,yaw,{mats:{shell:cushion}});
      else furn('diningChair',x,y,z,yaw,{mats:{seat:cushion,frame:FINISH[frame]||frame}});
    }
    // Tables 1.2 m and longer are four-legged dining tables; smaller ones are round
    // pedestal tables (diameter = the smaller side).
    function table(x,y,z,w=1.8,d=0.9,top='wood') {
      if (w>=1.2) furn(['diningTable',w,d],x,y,z,0,{mats:{wood:FINISH[top]||top}});
      else furn(['cafeTable',Math.min(w,d)/2],x,y,z,0,{mats:{top:FINISH[top]||top}});
    }
    function diningSet(x,y,z) {
      table(x,y,z);
      for (const ox of [-0.45,0.45]) {
        chair(x+ox,y,z-0.82,180,'fabricTeal');
        chair(x+ox,y,z+0.82,0,'fabricTeal');
      }
      furn('tableSetting',x,y+0.76,z);
      block(x,z,2.9,2.5,'table');
    }
    function villaDoor(id,x,z,label) {
      const frame = (w,h,d,ox,oy,oz,mat='woodDark') =>
        part(mat,`box; width: ${w}; height: ${h}; depth: ${d}`,ox,oy,oz);
      const panel = frame(1.56,0.12,0.09,0.8,2.45,0)+frame(1.56,0.12,0.09,0.8,0.08,0)+
        frame(0.1,2.4,0.09,0.06,1.26,0)+frame(0.1,2.4,0.09,1.54,1.26,0)+
        frame(1.36,2.24,0.04,0.8,1.26,0,'glassDark')+
        part('gold','sphere; radius: 0.055',1.36,1.15,0.09);
      attrs.push(group(`id="${id}" position="${x} 0.31 ${z}" class="interactive"
        interactive-object="action: door; label: ${label}; hoverScale: 1"
        door-interaction="width: 1.6; openAngle: -100"`,panel));
    }
    /*
     * Planting border (v4.9; replaces the rows of faceted spheres with gem flowers).
     * Along a line of `count` positions `step` apart, centred on (x, z): a mulched bed
     * with a stone kerb, then a layered, deterministic mix per position of lobed
     * broadleaf mounds in four foliage tones, flowering shrubs carrying five-petal
     * blossoms on their upper face (bougainvillea, hibiscus, frangipani palettes),
     * spiky tropical accents (frond clusters) and low groundcover along the edges.
     * Nothing here is in the collision or camera index, exactly as before.
     */
    let bedSeed=1;
    const TONES=['shrub','shrub','shrubDark','shrubDark','shrubLime','shrubBronze'];
    const PALETTES=[['flowerMagenta','flowerPink'],['flowerRed','flowerCoral'],['flowerWhite','flowerGold'],['flowerPink','flowerWhite']];
    function border(x,z,count,yaw=0,step=0.72,y=0) {
      let st=(bedSeed++)*2654435761%2147483647||7;
      const rnd=()=>((st=(st*16807)%2147483647)-1)/2147483646;
      const c=Math.cos(yaw*rad), s=Math.sin(yaw*rad);
      const at=(u,v)=>[x+u*c+v*s, z-u*s+v*c];     // u along the bed, v across it
      const len=(count-1)*step+1.1, palette=PALETTES[Math.floor(rnd()*PALETTES.length)];
      box('mulch',x,y+0.018,z,len,0.035,1.3,yaw);
      for (const v of [-0.68,0.68]) {
        const [kx,kz]=at(0,v);
        box('stoneDark',kx,y+0.04,kz,len+0.1,0.08,0.07,yaw);
      }
      for (let i=0;i<count;i++) {
        const u=(i-(count-1)/2)*step+(rnd()-0.5)*0.12, v=(rnd()-0.5)*0.3;
        const [px,pz]=at(u,v);
        if (i%4===2 && count>2) {
          // Tropical accent: an upright frond cluster over a low mound.
          foliage(px,pz,0.46+rnd()*0.16,y);
          mesh('shrubLow','shrubDark',px,y+0.12,pz,0.42,0.3,0.42,rnd()*360);
        } else {
          const r=0.58+rnd()*0.16, sy=0.82+rnd()*0.16, tone=TONES[Math.floor(rnd()*TONES.length)];
          const cy=y+r*sy*0.6;
          mesh(rnd()<0.5?'shrubA':'shrubB',tone,px,cy,pz,r,r*sy,r,rnd()*360);
          if ((tone==='shrub' || tone==='shrubDark') && rnd()<0.7) {
            const n=6+Math.floor(rnd()*3);
            for (let j=0;j<n;j++) {
              // Blossoms on the upper face, tilted outwards.
              const a=rnd()*Math.PI*2, el=0.35+rnd()*0.8, ce=Math.cos(el), se=Math.sin(el);
              const bx=px+Math.sin(a)*ce*r*0.92, bz=pz+Math.cos(a)*ce*r*0.92, by=cy+se*r*sy*0.92;
              const size=0.09+rnd()*0.035;
              place('bloom',palette[j%2],new T.Matrix4().compose(new T.Vector3(bx,by,bz),
                new T.Quaternion().setFromEuler(new T.Euler((Math.PI/2-el)*0.9,a,0,'YXZ')),
                new T.Vector3(size,size,size)));
            }
          }
        }
        // Groundcover at the bed's edges, alternating sides between the shrubs.
        if (i<count-1 || count===1) {
          const [gx,gz]=at(u+step/2,(i%2?1:-1)*(0.38+rnd()*0.1));
          mesh('shrubLow',rnd()<0.6?'shrubDark':'shrubLime',gx,y+0.08,gz,0.32+rnd()*0.08,0.2,0.32+rnd()*0.08,rnd()*360);
        }
      }
    }
    // `y` lifts the bed onto a paved forecourt (its top), so it is not buried in it.
    const flowerStrip=(x,z,count,yaw=0,step=0.72,y=0)=>border(x,z,count,yaw,step,y);

    /*
     * Stage G architectural kit (G0): eave rafter tails, timber screens and louvres,
     * entrance porticos, mono-pitch roof slabs, raked ceilings with exposed trusses,
     * and a triangular infill. Every part goes through mesh(), so it joins the
     * existing instanced batches (one draw call per shape and finish, shared shader
     * programs). The shape name decides what the collision, camera and drone index
     * (js/player.js indexWorld, which reads only 'box', 'hip' and 'column') sees:
     *   'box'    indexed like every other box: a camera and drone obstacle, a ceiling
     *            for headroom, and a walkable floor if it is low and in a paving finish;
     *   'trim'   the same unit box, not indexed: small detail (rafter tails, louvre
     *            blades, linings) that sits inside or under an indexed volume;
     *   'wedge'  a right-triangular prism, not indexed: wedge() adds a hidden index box
     *            over it (as furniture does) unless the volume is already covered.
     * `cast: false` keeps a part out of the sun-shadow pass (interior structure, fine
     * detail). Walking collision still comes only from block(); helpers add colliders
     * only for columns, or for screens when asked. Nothing here is used by v4.9.
     */
    const kitError = msg => new Error('[architecture] ' + msg);
    // Local frame at (x, z) turned by `yaw` degrees (as mesh()): u along local x,
    // v along local z; part() places a mesh in it.
    function frame(x,z,yaw=0) {
      const c=Math.cos(yaw*rad), s=Math.sin(yaw*rad);
      const at=(u,v)=>[x+u*c+v*s, z-u*s+v*c];
      return {at, yaw, part(shape,mat,u,y,v,w,h,d,ly=0,pitch=0,roll=0,cast=true) {
        const [px,pz]=at(u,v);
        mesh(shape,mat,px,y,pz,w,h,d,yaw+ly,pitch,roll,null,cast);
      }};
    }
    // Plan line a -> b ([x, z]): at(s, n) is s metres along it and n to its +n side,
    // where +n is the local +x of a part yawed by `yaw` (local z runs along the line).
    function line(a,b) {
      const dx=b[0]-a[0], dz=b[1]-a[1], len=Math.hypot(dx,dz);
      if (!(len>1e-6)) throw kitError('zero-length line');
      const ux=dx/len, uz=dz/len;
      return {len, ux, uz, yaw:Math.atan2(ux,uz)/rad, at:(s,n=0)=>[a[0]+ux*s+uz*n, a[1]+uz*s-ux*n]};
    }
    /*
     * eaveRafters(mat, a, b, y, o): exposed rafter tails crossing the wall-plate line
     * a -> b. They project `out` (0.6) beyond it on the side away from `from` ([x, z],
     * usually the building centre; default the +n side) and run `back` (0.3) under the
     * soffit. `y` is the top of the tails at the line; `pitch` (0) drops them outwards
     * with the roof. `size` [width, depth] ([0.08, 0.14]), `spacing` (0.6) apart,
     * starting `end` (spacing / 2) from either end. Default trim, no shadow. `clip`
     * ([[s0, s1, out], ...], Stage G9) shortens the tails lying s0..s1 along a -> b to
     * that `out` (where they would run into something hung on the plate). Returns
     * the number of tails.
     */
    function eaveRafters(mat,a,b,y,o={}) {
      const {spacing=0.6,out=0.6,back=0.3,size=[0.08,0.14],pitch=0,from=null,shape='trim',cast=false,clip=[]}=o;
      if (!(spacing>0) || !(out>=0) || !(back>=0)) throw kitError('eaveRafters: spacing > 0, out and back >= 0');
      const L=line(a,b), end=Math.min(o.end ?? spacing/2, L.len/2);
      let side=1;
      if (from) {
        const [mx,mz]=L.at(L.len/2);
        side=((from[0]-mx)*L.uz-(from[1]-mz)*L.ux)>0 ? -1 : 1;
      }
      const span=L.len-2*end, n=Math.floor(span/spacing+1e-6)+1, step=n>1 ? span/(n-1) : 0;
      const fall=Math.tan(pitch*rad), cy=y-size[1]/2;
      for (let i=0;i<n;i++) {
        const s=n>1 ? end+i*step : L.len/2;
        let reach=out;
        for (const [s0,s1,o2] of clip) if (s>=s0 && s<=s1) reach=Math.min(reach,o2);
        const [x0,z0]=L.at(s,-side*back), [x1,z1]=L.at(s,side*reach);
        beam(mat,[x0,cy+back*fall,z0],[x1,cy-reach*fall,z1],size[0],size[1],shape,cast);
      }
      return n;
    }
    /*
     * eaveRaftersRect(mat, x, z, w, d, y, o): tails along the edges of an axis-aligned
     * w x d wall-plate rectangle centred on (x, z). `sides` picks edges ('n' -z, 's' +z,
     * 'e' +x, 'w' -x; default 'nsew'); `corner` (0.45) keeps tails clear of the
     * corners; `hips` adds a diagonal tail at each corner whose two edges have tails.
     * Other options as eaveRafters(). Returns the number of tails.
     */
    function eaveRaftersRect(mat,x,z,w,d,y,o={}) {
      const {sides:pick='nsew',corner=0.45,hips=false}=o, hw=w/2, hd=d/2;
      const edges={n:[[x-hw,z-hd],[x+hw,z-hd]], s:[[x-hw,z+hd],[x+hw,z+hd]], w:[[x-hw,z-hd],[x-hw,z+hd]], e:[[x+hw,z-hd],[x+hw,z+hd]]};
      let n=0;
      for (const k of pick) {
        if (!edges[k]) throw kitError(`eaveRaftersRect: unknown side '${k}'`);
        n+=eaveRafters(mat,...edges[k],y,{...o,from:[x,z],end:corner});
      }
      if (hips) {
        const {out=0.6,back=0.3,size=[0.08,0.14],pitch=0,shape='trim',cast=false}=o;
        // A hip rafter falls tan(pitch)/sqrt(2) per metre of its diagonal run, so its
        // tip meets the common tails' eave line.
        const fall=Math.tan(pitch*rad), cy=y-size[1]/2, k=Math.SQRT1_2;
        for (const [ex,ez,p,q] of [[-1,-1,'n','w'],[1,-1,'n','e'],[-1,1,'s','w'],[1,1,'s','e']]) {
          if (!pick.includes(p) || !pick.includes(q)) continue;
          const cx=x+ex*hw, cz=z+ez*hd;
          beam(mat,[cx-ex*back*k,cy+back*fall*k,cz-ez*back*k],[cx+ex*out,cy-out*fall,cz+ez*out],size[0],size[1]*1.2,shape,cast);
          n++;
        }
      }
      return n;
    }
    /*
     * screen(mat, a, b, y0, y1, o): timber screen on the plan line a -> b, y0 to y1.
     *   type 'battens' (default): vertical members, `size` [width along, depth]
     *     ([0.05, 0.09]) at `spacing` (0.12) centres;
     *   type 'louvres': horizontal blades, `size` [chord, thickness] ([0.16, 0.03]),
     *     `spacing` (0.2) apart vertically, tilted `tilt` (35) degrees about the line.
     * `gaps` ([[s0, s1], ...], metres from a) stay open, e.g. doorways and routes.
     * `frame` ({mat, size: [width, depth]}) frames each solid segment; `panels` (1)
     * divides it into equal framed panels. `index`: 'proxy' (default) adds one hidden
     * index box per segment, so the camera and drone see a solid panel (and never a
     * doorway gap); 'members' indexes each member (they join the 'box' batches, no
     * extra draw call); false leaves the screen out. `collide` (false) adds walking
     * colliders per segment, split into pieces of at most 0.5 m on an oblique line
     * (colliders are axis-aligned boxes). `cast` (true): slatted shadows.
     * Returns {segments, members}.
     */
    function screen(mat,a,b,y0,y1,o={}) {
      const louvres=o.type==='louvres';
      if (o.type && !['battens','louvres'].includes(o.type)) throw kitError(`screen: unknown type '${o.type}'`);
      const {spacing=louvres?0.2:0.12,size=louvres?[0.16,0.03]:[0.05,0.09],tilt=louvres?35:0,gaps=[],frame:fr=null,
        panels=1,index='proxy',collide=false,cast=true}=o;
      if (!(spacing>0) || !(y1>y0) || !(panels>=1)) throw kitError('screen: spacing > 0, y1 > y0 and panels >= 1');
      const L=line(a,b), shape=index==='members' ? 'box' : 'trim', h=y1-y0;
      const segs=[]; let s=0;
      for (const [g0,g1] of [...gaps].sort((p,q)=>p[0]-q[0])) {
        if (g0>s) segs.push([s,Math.min(g0,L.len)]);
        s=Math.max(s,g1);
      }
      if (s<L.len) segs.push([s,L.len]);
      // Member centred `sc` along the line: `along` x `hh` x `across`, rolled about the line.
      const put=(m,sc,y,along,hh,across,roll=0)=>{
        const [px,pz]=L.at(sc);
        mesh(shape,m,px,y,pz,across,hh,along,L.yaw,0,roll,null,cast);
      };
      const [fw,fd]=fr ? (fr.size || [0.1,0.12]) : [0,0], fm=fr && (fr.mat || 'woodDark');
      const ext=louvres ? size[0]*Math.cos(tilt*rad)+size[1]*Math.sin(tilt*rad) : size[1];
      const out={segments:[],members:0};
      for (const [s0,s1] of segs) {
        const len=s1-s0;
        if (len<0.02) continue;
        out.segments.push([s0,s1]);
        const P=(len-fw)/panels, iy0=y0+fw, iy1=y1-fw, ih=iy1-iy0;
        if (fr) {
          for (let k=0;k<=panels;k++) { put(fm,s0+fw/2+k*P,y0+h/2,fw,h,fd); out.members++; }
          for (const y of [y0+fw/2,y1-fw/2]) { put(fm,(s0+s1)/2,y,len,fw,fd); out.members++; }
        }
        for (let k=0;k<panels;k++) {
          const b0=s0+fw+k*P, b1=s0+(k+1)*P, B=b1-b0;
          if (louvres) {
            const vert=size[0]*Math.sin(tilt*rad)+size[1]*Math.cos(tilt*rad);
            if (B<0.05 || ih<vert) continue;
            const n=Math.floor((ih-vert)/spacing+1e-6)+1, start=iy0+(ih-(n-1)*spacing)/2;
            for (let i=0;i<n;i++) { put(mat,(b0+b1)/2,start+i*spacing,B,size[1],size[0],tilt); out.members++; }
          } else {
            if (B<size[0]) continue;
            const n=Math.floor((B-size[0])/spacing+1e-6)+1, start=b0+(B-(n-1)*spacing)/2;
            for (let i=0;i<n;i++) { put(mat,start+i*spacing,iy0+ih/2,size[0],ih,size[1]); out.members++; }
          }
        }
        const depth=Math.max(ext,fd), [cx,cz]=L.at((s0+s1)/2);
        if (index==='proxy') indexBox(fr ? fm : mat,cx,y0+h/2,cz,depth,h,len,L.yaw);
        if (collide && y0<2) {
          const axis=Math.abs(L.ux)<1e-3 || Math.abs(L.uz)<1e-3, pieces=axis ? 1 : Math.ceil(len/0.5);
          for (let k=0;k<pieces;k++) {
            const [px,pz]=L.at(s0+(k+0.5)*len/pieces);
            block(px,pz,Math.max(depth,0.1),len/pieces,'screen',L.yaw);
          }
        }
      }
      return out;
    }
    /*
     * wedge(mat, x, y, z, w, h, d, yaw, o): right-triangular prism centred on its
     * bounding box. Its right angle is at local (-w/2, -h/2): a vertical edge on the
     * local -x side, the hypotenuse falling to +x; yaw + 180 mirrors it. `index` (true)
     * adds a hidden index box over the bounds; `cast` (true).
     * gable(mat, x, y0, z, w, h, d, yaw, o): isosceles infill, base w at y0, apex h
     * above it, depth d (two wedges).
     */
    function wedge(mat,x,y,z,w,h,d,yaw=0,o={}) {
      if (!(w>0 && h>0 && d>0)) throw kitError('wedge: w, h and d must be > 0');
      mesh('wedge',mat,x,y,z,w,h,d,yaw,0,0,null,o.cast ?? true);
      if (o.index ?? true) indexBox(mat,x,y,z,w,h,d,yaw);
    }
    function gable(mat,x,y0,z,w,h,d,yaw=0,o={}) {
      const F=frame(x,z,yaw);
      for (const su of sides) {
        const [px,pz]=F.at(su*w/4,0);
        wedge(mat,px,y0+h/2,pz,w/2,h,d,su>0 ? yaw : yaw+180,o);
      }
    }
    /*
     * shed(o): mono-pitch roof slab (skillion) or near-flat floating plane. Plan w x d
     * (overhangs included) centred on (x, z), turned by `yaw`; it rises towards local
     * +z at `pitch` degrees (0) from the underside height `low` at the low edge.
     * `thickness` (0.25), `mat` ('seamRoof'). `soffit` ('ceilingWood', or false) lines
     * the underside; `fascia` ({mat, h}) adds edge boards (plumb at the low and high
     * edges, raked at the sides; `shape` 'box' (Stage G2) draws them in the finish's
     * box batch instead of trim). The slab is a 'box', indexed by its bounding box like
     * the existing roofs; lining and fascia are trim. Returns {low, high, rise,
     * under(v)}: the underside height at local v (-d/2 .. d/2), for walls and infill.
     */
    function shed(o) {
      const {x,z,yaw=0,w,d,low,pitch=0,thickness:t=0.25,mat='seamRoof',soffit='ceilingWood',fascia=null,cast=true}=o;
      if (!(w>0 && d>0 && t>0) || !(Math.abs(pitch)<60) || !Number.isFinite(low)) throw kitError('shed: w, d, thickness > 0, finite low, |pitch| < 60');
      const F=frame(x,z,yaw), tp=Math.tan(pitch*rad), cp=Math.cos(pitch*rad), sp=Math.sin(pitch*rad);
      const under=v=>low+(v+d/2)*tp, slope=d/cp, lt=0.03, ym=under(0);
      // The slab's underside runs through (v = +-d/2, under(v)); its centre is lifted
      // t/2 along the normal (0, cos, -sin). mesh() pitch is negative for a rise to +z.
      F.part('box',mat,0,ym+cp*t/2,-sp*t/2,w,t,slope,0,-pitch,0,cast);
      if (soffit) F.part('trim',soffit,0,ym-cp*lt/2,sp*lt/2,w-0.02,lt,slope-0.02,0,-pitch,0,false);
      if (fascia) {
        const fh=fascia.h || 0.3, fd=0.04, fm=fascia.mat || 'woodDark', fs=fascia.shape || 'trim';
        for (const [v,yTop] of [[-d/2,low+cp*t],[d/2,under(d/2)+cp*t]]) {
          F.part(fs,fm,0,yTop-fh/2,v+Math.sign(v)*fd/2-sp*t,w+2*fd,fh,fd,0,0,0,cast);
        }
        for (const su of sides) {
          F.part(fs,fm,su*(w/2+fd/2),ym+cp*(t-fh/2),-sp*(t-fh/2),fd,fh,slope,0,-pitch,0,cast);
        }
      }
      return {low, high:under(d/2), rise:d*tp, under};
    }
    /*
     * vault(o): raked ceiling with optional exposed structure over a span x length
     * plan centred on (x, z). The ridge runs along `axis` ('z' or 'x'), or along local
     * z of `yaw`. The lining's top face follows the line from the springing (height y,
     * at +-span/2) to the ridge (y + rise, or `pitch` degrees, default 30), so pass the
     * underside of the roof above; it is `thickness` (0.04) thick, `mat`
     * ('ceilingWood'). trusses: {count | spacing (3), size [w, h] ([0.14, 0.22]), mat,
     * type 'king' | 'collar' | 'rafter', tie (true for king), skip: [v, ...] (local
     * positions along the ridge to keep free, e.g. a ceiling fan), clear (0.6)}.
     * `purlins` per side (0); `ridgeBeam` (with trusses). Members are indexed boxes by
     * default (`shape`), and nothing casts a shadow (`cast` false): interiors are in
     * the roof's shadow. The lining's bounding box starts at y, so headroom under it
     * is y (tie beams, if any, are lower). Under a hipped roof() (rise h, inset s,
     * length D along its ridge) run the vault along the roof's ridge and keep it
     * inside the hip ends, rise <= h (D - length) / 2s, closing its ends with gable()
     * infill, and open the roof's soffit over it (roof option `open`). Returns {ridge, rise, trusses: [[x, z], ...]}.
     *
     * ends: 'hip' (Stage G1) gives a hipped raked ceiling that follows a hipped roof
     * instead: four planes rising from the whole span x length perimeter (height y)
     * to a central `opening` [across, along] (default a ridge line, [0, length -
     * span]). With `rise` the opening's rim is level and each pair of planes takes its
     * own pitch; otherwise all four share `pitch` (30). The planes overlap at the
     * corners and the lower one is the ceiling seen from below, so the corners close
     * as hips. `hips` (true) adds hip rafters; trusses (also `at: [v, ...]`) continue
     * the side planes to an apex over the centre; purlins are cut at the hips.
     */
    function vault(o) {
      const {x,z,span,length,y,thickness:t=0.04,mat='ceilingWood',trusses=null,purlins=0,memberMat='woodDark',
        ridgeBeam=!!trusses,shape='box',liningShape='box',cast=false}=o;
      const yaw=o.yaw ?? (o.axis==='x' ? 90 : 0);
      if (o.ends && !['gable','hip'].includes(o.ends)) throw kitError(`vault: unknown ends '${o.ends}'`);
      if (o.ends==='hip') return hipVault(o,yaw);
      const rise=o.rise ?? (span/2)*Math.tan((o.pitch ?? 30)*rad);
      if (!(span>0 && length>0 && rise>0) || !Number.isFinite(y)) throw kitError('vault: span, length, rise > 0 and finite y');
      const F=frame(x,z,yaw), hs=span/2, p=Math.atan2(rise,hs), cp=Math.cos(p), sp=Math.sin(p), slope=Math.hypot(hs,rise);
      // Lining below the line (su*hs, y) -> (0, y + rise): centre moved t/2 along -normal.
      for (const su of sides) F.part(liningShape,mat,su*hs/2-su*sp*t/2,y+rise/2-cp*t/2,0,slope,t,length,0,0,-su*p/rad,cast);
      const out={ridge:y+rise, rise, trusses:[]};
      const W=(u,yy,v)=>{ const [px,pz]=F.at(u,v); return [px,yy,pz]; };
      if (trusses) {
        const {size:[tw,th]=[0.14,0.22],mat:tm=memberMat,type='king',tie=type==='king',skip=[],clear=0.6}=trusses;
        if (!['king','collar','rafter'].includes(type)) throw kitError(`vault: unknown truss type '${type}'`);
        const n=trusses.count ?? Math.max(1,Math.round(length/(trusses.spacing || 3))-1);
        const drop=(t+th/2)/cp;   // member centre line, vertically below the lining's top line
        for (let k=0;k<n;k++) {
          const v=-length/2+(k+1)*length/(n+1);
          if (skip.some(q=>Math.abs(q-v)<clear)) continue;
          out.trusses.push(F.at(0,v));
          const foot=y-drop, apex=y+rise-drop;
          for (const su of sides) beam(tm,W(su*hs,foot,v),W(0,apex,v),tw,th,shape,cast);
          if (tie) beam(tm,W(-hs,foot,v),W(hs,foot,v),tw,th,shape,cast);
          if (type==='king') beam(tm,W(0,foot,v),W(0,apex,v),tw,th,shape,cast);
          if (type==='collar') { const f=0.6, yc=foot+f*rise; beam(tm,W(-hs*(1-f),yc,v),W(hs*(1-f),yc,v),tw,th*0.8,shape,cast); }
        }
      }
      for (let j=1;j<=purlins;j++) {
        const f=j/(purlins+1);
        for (const su of sides) F.part(shape,memberMat,su*hs*(1-f),y+f*rise-(t+0.08)/cp,0,0.12,0.16,length,0,0,-su*p/rad,cast);
      }
      if (ridgeBeam) F.part(shape,memberMat,0,y+rise-(t+0.12)/cp,0,0.16,0.24,length,0,0,0,cast);
      return out;
    }
    function hipVault(o,yaw) {
      const {x,z,span,length:L,y,thickness:t=0.04,mat='ceilingWood',trusses=null,purlins=0,memberMat='woodDark',
        shape='box',liningShape='box',cast=false,hips=true}=o;
      const hs=span/2, hl=L/2, [ou,ov]=o.opening || [0,Math.max(0,L-span)];
      const ru=hs-ou/2, rv=hl-ov/2, tp=Math.tan((o.pitch ?? 30)*rad);
      if (!(ru>0 && rv>0) || !Number.isFinite(y)) throw kitError('vault: the opening must be smaller than the plan, y finite');
      const riseU=o.rise ?? ru*tp, riseV=o.rise ?? rv*tp;
      if (!(riseU>0 && riseV>0)) throw kitError('vault: rise > 0');
      if (Math.abs(riseU-riseV)>1e-3) throw kitError('vault: hipped planes must meet at the opening corners (give a level `rise`, or the default ridge)');
      const pu=Math.atan2(riseU,ru), pv=Math.atan2(riseV,rv), F=frame(x,z,yaw);
      const W=(u,yy,v)=>{ const [px,pz]=F.at(u,v); return [px,yy,pz]; };
      const c=Math.cos(yaw*rad), s=Math.sin(yaw*rad), dir=([du,dy,dv])=>[du*c+dv*s,dy,-du*s+dv*c];
      // Each plane is a trapezoid: a box over the opening's extent plus two right-
      // triangular wedges whose hypotenuses meet the neighbouring plane's on the hip
      // line (so nothing rises outside the roof). P: right-angle corner, A: leg along
      // the springing, B: leg up the slope, n: the plane's upward normal (local u, y, v).
      const tri=(P,A,B,n)=>{
        const ex=dir(A), ey=dir(B), cx=[ex[1]*ey[2]-ex[2]*ey[1],ex[2]*ey[0]-ex[0]*ey[2],ex[0]*ey[1]-ex[1]*ey[0]];
        const k=t/Math.hypot(...cx);
        oriented('wedge',mat,W(P[0]+(A[0]+B[0]-n[0]*t)/2,P[1]+(A[1]+B[1]-n[1]*t)/2,P[2]+(A[2]+B[2]-n[2]*t)/2),
          ex,ey,cx.map(q=>q*k),false);
      };
      const su_=Math.hypot(ru,riseU), sv_=Math.hypot(rv,riseV);
      for (const su of sides) {
        if (ov>0.01) F.part(liningShape,mat,su*(hs+ou/2)/2-su*Math.sin(pu)*t/2,y+riseU/2-Math.cos(pu)*t/2,0,su_,t,ov,0,0,-su*pu/rad,cast);
        const B=[-su*Math.cos(pu)*su_,Math.sin(pu)*su_,0], n=[su*Math.sin(pu),Math.cos(pu),0];
        for (const sv of sides) tri([su*hs,y,sv*ov/2],[0,0,sv*rv],B,n);
      }
      for (const sv of sides) {
        if (ou>0.01) F.part(liningShape,mat,0,y+riseV/2-Math.cos(pv)*t/2,sv*(hl+ov/2)/2-sv*Math.sin(pv)*t/2,ou,t,sv_,0,sv*pv/rad,0,cast);
        const B=[0,Math.sin(pv)*sv_,-sv*Math.cos(pv)*sv_], n=[0,Math.cos(pv),sv*Math.sin(pv)];
        for (const su of sides) tri([su*ou/2,y,sv*hl],[su*ru,0,0],B,n);
      }
      const out={ridge:y+Math.max(riseU,riseV), rise:riseU, riseEnd:riseV, trusses:[]};
      const mh=0.16, mw=0.12;
      if (hips) {
        // Hip line: from the springing corner to where both planes reach the lower rim.
        const he=Math.min(riseU,riseV), du=he/Math.tan(pu), dv=he/Math.tan(pv), ph=Math.atan2(he,Math.hypot(du,dv));
        const drop=(t+mh/2)/Math.cos(ph)+mw/2*Math.tan(Math.max(pu,pv));
        for (const su of sides) for (const sv of sides) {
          beam(memberMat,W(su*hs,y-drop,sv*hl),W(su*(hs-du),y+he-drop,sv*(hl-dv)),mw,mh,shape,cast);
        }
      }
      if (trusses) {
        const {size:[tw,th]=[0.14,0.22],mat:tm=memberMat,tie=true,skip=[],clear=0.6}=trusses;
        const n=trusses.count ?? Math.max(1,Math.round(L/(trusses.spacing || 3))-1);
        const at=trusses.at || Array.from({length:n},(_,k)=>-hl+(k+1)*L/(n+1));
        const drop=(t+th/2)/Math.cos(pu), apex=y+hs*Math.tan(pu)-drop, foot=y-drop;
        for (const v of at) {
          if (skip.some(q=>Math.abs(q-v)<clear)) continue;
          out.trusses.push(F.at(0,v));
          for (const su of sides) beam(tm,W(su*hs,foot,v),W(0,apex,v),tw,th,shape,cast);
          if (tie) beam(tm,W(-hs,foot,v),W(hs,foot,v),tw,th,shape,cast);
          beam(tm,W(0,foot,v),W(0,apex,v),tw,th,shape,cast);
        }
        out.apex=apex;
      }
      for (let j=1;j<=purlins;j++) {
        const f=j/(purlins+1);
        // A purlin f up a plane stops at the hips, where the other plane becomes lower.
        const lu=L-2*f*riseU/Math.tan(pv), lv=span-2*f*riseV/Math.tan(pu);
        for (const s of sides) {
          if (lu>0.3) F.part(shape,memberMat,s*(hs-f*ru),y+f*riseU-(t+0.08)/Math.cos(pu),0,mw,mh,lu,0,0,-s*pu/rad,cast);
          if (lv>0.3) F.part(shape,memberMat,0,y+f*riseV-(t+0.08)/Math.cos(pv),s*(hl-f*rv),lv,mh,mw,0,s*pv/rad,0,cast);
        }
      }
      if (o.ridgeBeam && ou<0.01 && ov>0.3) F.part(shape,memberMat,0,y+riseU-(t+0.12)/Math.cos(pu),0,0.16,0.24,ov,0,0,0,cast);
      return out;
    }
    /*
     * portico(o): entrance portico on a plan centred on (x, z), turned by `yaw`; its
     * front faces local +z. `width` and `depth` are between column centres; `height`
     * (3.2) is the clear height to the underside of the beams above floor `y` (0).
     * roof 'gable' (ridge running front to back, gable end facing the approach; the
     * roof plane sits on the side beams and its overhang falls below them), 'hip'
     * (yaw a multiple of 90) or 'flat'. `pitch` (30), `thickness` (0.22), `roofMat`
     * ('tealRoof'), `ridgeMat` ('roofRidge'), `overhang` (number, or {sides, front,
     * back}; default 0.6 / 0.6 / 0 so the back meets the building). `columns` 'front'
     * (the back beam rests on the building), 'all' or 'none' (Stage G6: the beams are
     * carried by the building, e.g. cantilevered from an existing colonnade; no columns
     * and no colliders); `column` 'post' (the resort's
     * round timber post) or 'square'. `gableEnd` 'screen' | 'solid' | 'open',
     * `endMat`. `ceiling`: raked lining under a gable, flat lining under hip and flat
     * roofs, or false. `rafters` (true): tails under the side eaves of a gable. Columns
     * get walking colliders. Returns {beamUnderside, plate, eave, ridge, columns}.
     */
    function portico(o) {
      const {x,z,yaw=0,y=0,width,depth,height=3.2,roof:form='gable',pitch=30,thickness:t=0.22,roofMat='tealRoof',
        ridgeMat='roofRidge',beamMat='woodDark',beam:bs=[0.3,0.42],column='post',columnMat='woodLight',columns='front',
        gableEnd='screen',endMat='slats',ceiling=true,ceilingMat='ceilingWood',rafters=true}=o;
      if (!(width>0 && depth>0)) throw kitError('portico: width and depth must be > 0');
      if (!['gable','hip','flat'].includes(form)) throw kitError(`portico: unknown roof '${form}'`);
      if (form==='hip' && Math.abs(yaw/90-Math.round(yaw/90))>1e-6) throw kitError('portico: a hipped roof needs yaw in steps of 90');
      const ov={sides:0.6,front:0.6,back:0,...(typeof o.overhang==='number' ? {sides:o.overhang,front:o.overhang} : o.overhang)};
      const F=frame(x,z,yaw), hw=width/2, hd=depth/2, [bw,bh]=bs, tp=Math.tan(pitch*rad);
      const yb=y+height, yt=yb+bh, E=hw+bw/2, U=E+ov.sides;
      const v0=-hd-bw/2-ov.back, v1=hd+bw/2+ov.front, Lr=v1-v0, vm=(v0+v1)/2;
      const eave=form==='gable' ? yt-ov.sides*tp : yt;
      if (height<2.4 || eave<y+2.4) throw kitError('portico: beams and eaves must clear 2.4 m');
      const cols=[];
      if (columns!=='none') for (const su of sides) for (const sv of (columns==='all' ? sides : [1])) cols.push(F.at(su*hw,sv*hd));
      for (const [px,pz] of cols) {
        if (column==='post') post(px,pz,y,height-0.7);
        else {
          solid('stoneDark',px,y+0.25,pz,0.5,0.5,0.5,'column',yaw);   // the wider plinth carries the collider
          box(columnMat,px,y+0.5+(height-0.5)/2,pz,0.34,height-0.5,0.34,yaw);
        }
      }
      for (const sv of sides) F.part('box',beamMat,0,yb+bh/2,sv*hd,width+bw,bh,bw);
      for (const su of sides) F.part('box',beamMat,su*hw,yb+bh/2,0,bw,bh,depth+bw);
      let ridge=yt+t;
      if (form==='gable') {
        // Roof plane through the side-beam tops (u = +-E, yt), rising to the ridge.
        const cp=Math.cos(pitch*rad), sp=Math.sin(pitch*rad), yr=yt+E*tp, slope=U/cp;
        for (const su of sides) F.part('box',roofMat,su*(U/2+sp*t/2),(yr+eave)/2+cp*t/2,vm,slope,t,Lr,0,0,-su*pitch);
        ridge=yr+t/cp;
        F.part('box',ridgeMat,0,ridge,vm,0.28,0.14,Lr+0.04);
        const lt=0.03;
        if (ceiling) {
          const [cx,cz]=F.at(0,vm);
          vault({x:cx,z:cz,yaw,span:2*U,length:Lr-0.02,y:eave,rise:U*tp,thickness:lt,mat:ceilingMat,liningShape:'trim'});
        }
        if (gableEnd==='solid') {
          const [gx,gz]=F.at(0,hd);
          gable(endMat,gx,yt,gz,2*E,E*tp-0.01,0.12,yaw,{index:false});
        } else if (gableEnd==='screen') {
          const n=Math.floor((2*E-0.1)/0.14);
          for (let i=0;i<n;i++) {
            const u=-E+0.05+(i+0.5)*(2*E-0.1)/n, top=yt+(E-Math.abs(u))*tp-0.03;
            if (top-yt>0.05) F.part('trim',endMat,u,(yt+top)/2,hd,0.05,top-yt,0.08);
          }
        }
        if (rafters) {
          for (const su of sides) {
            eaveRafters(beamMat,F.at(su*E,v0),F.at(su*E,v1),yt-(ceiling ? lt/cp : 0),
              {from:F.at(0,vm),out:Math.max(0,ov.sides-0.04),back:0.25,pitch,end:0.3});
          }
        }
      } else {
        const [cx,cz]=F.at(0,vm), turned=Math.round(yaw/90)%2!==0;
        const [ww,dd]=turned ? [Lr,2*U] : [2*U,Lr];
        if (form==='hip') {
          const rise=Math.min(U,Lr/2)*tp;
          roof(roofMat,cx,yt,cz,ww,dd,rise,{caps:ridgeMat});
          ridge=yt+rise;
        } else F.part('box',roofMat,0,yt+t/2,vm,2*U,t,Lr);
        if (ceiling) F.part('trim',ceilingMat,0,yt-0.02,vm,2*U-0.02,0.04,Lr-0.02,0,0,0,false);
      }
      return {beamUnderside:yb, plate:yt, eave, ridge, columns:cols};
    }
    const kit = {eaveRafters, eaveRaftersRect, screen, portico, shed, vault, wedge, gable};
    function grounds() {
      // Split the lawn to leave an actual opening down to the tiled pool floor.
      box('field',0,-1.65,0,700,0.15,700);
      for (const [x,z,w,d] of [[-52.5,-6,135,250],[78.5,-6,83,250],[26,-65.75,22,130.5],[26,64.75,22,108.5]]) {
        box('grass',x,-0.11,z,w,0.22,d);
      }
      box('asphalt',0,0.016,67,8,0.04,50);   // approach drive: outside the gate (z 64) to the plaza
      cyl('plaza',0,0.045,43,13,0.09);
      cyl('plaza',0,0.04,-14,6.5,0.08);
      box('path',0,0.027,3,3.6,0.06,26);
      box('path',0,0.025,-25,3.6,0.06,11);
      box('path',-2,0.02,14,35,0.06,3.2);
      box('paving',6.45,0.025,4.5,9.4,0.05,2.7);
      box('paving',23,0.022,16.1,12,0.05,3.5);
      box('signBoard',0,5,64,10.6,2.1,0.45);
      for (const s of sides) {
        box('path',17.5*s,0.023,27,3.2,0.06,26);
        box('paving',15*s,0.016,40,6,0.06,3.2);
        box('stone',5.3*s,2.6,64,1.4,5.2,1.4);
        box('woodDark',5.3*s,5.25,64,1.65,0.22,1.65);
        sign('signGate',0,5,64+s*0.24,8,2,s>0?0:180);
        box('stone',32*s,0.5,64,52,1,0.7);
        box('hedge',32*s,1.35,64,52,0.85,0.72);
        for (let i=0;i<14;i++) box('hedge',57*s,1,58-i*10,1.4,2,10);
        for (let i=0;i<6;i++) box('hedge',(5+i*10)*s,1,-77,10,2,1.4);
      }
      gateShell();
      // v4.9.10: the walk starts on the approach drive outside the gate, so the piers
      // and wing walls get walking colliders. Between the piers (|x| < 4.6) is the
      // only opening; the wing walls run past the side limits of the walk bounds.
      for (const s of sides) {
        block(5.3*s, 64, 1.4, 1.4, 'gate');
        block(32*s, 64, 52, 0.7, 'wall');
      }
    }
    /*
     * Stage G8: the resort gate (stone piers x +-5.3, z 64, 1.4 m square, 5.2 m; timber
     * caps; the 10.6 m name board at 3.95-6.05 m) dressed as an arrival portal at the
     * entrance to the resort. Every part is trim lying within 0.45 m (the drone's
     * radius) of the piers', caps', board's and wing walls' index boxes, so no lens
     * reaches through it; the walking opening is the road between the piers.
     *  - Piers: dark stone plinth with a bronze band, bronze-lined reveals, a dark stone
     *    string course under the span, a natural-stone coping over the timber cap, and
     *    a bronze-framed lantern on each road face (the glow is the downlight lens
     *    finish; no light source).
     *  - Span: the name board framed in dark timber with a bronze fillet round the name,
     *    exposed timber joists across its top, and knee braces from the piers.
     *  - Wing walls: the resort name again at eye level, on bronze-edged dark timber
     *    plaques either side of the gate, on both faces.
     */
    function gateShell() {
      const tr=(m,x,y,z,w,h,d,yaw=0,pitch=0,roll=0)=>mesh('trim',m,x,y,z,w,h,d,yaw,pitch,roll,null,false);
      const gz=64;
      for (const s of sides) {
        const px=5.3*s, fx=px-s*0.7;                                        // road face of the pier
        tr('stoneDark',px,0.45,gz,1.52,0.9,1.52);
        tr('bronze',px,0.915,gz,1.48,0.03,1.48);
        tr('stoneDark',px,3.78,gz,1.5,0.14,1.5);
        tr('stone',px,5.42,gz,1.8,0.12,1.8);
        for (const sz of sides) for (const k of [-0.36,0.36]) tr('bronze',px+k,2.34,gz+sz*0.706,0.03,2.72,0.012);
        for (const k of [-0.36,0.36]) tr('bronze',fx-s*0.006,2.34,gz+k,0.012,2.72,0.03);
        // Lantern on the road face.
        const lx=fx-s*0.24;
        tr('bronze',fx-s*0.09,2.5,gz,0.18,0.05,0.05);
        tr('lamp',lx,2.5,gz,0.2,0.32,0.2);
        for (const sz of sides) for (const k of [-1,1]) tr('bronze',lx+k*0.1,2.5,gz+sz*0.1,0.025,0.32,0.025);
        tr('woodDark',lx,2.69,gz,0.28,0.06,0.28);
        tr('bronze',lx,2.32,gz,0.24,0.04,0.24);
        // Knee braces from the pier to the underside of the span.
        for (const sz of sides) beam('woodDark',[fx,3.3,gz+sz*0.16],[fx-s*0.6,3.94,gz+sz*0.16],0.1,0.12,'trim',false);
      }
      // Span: frame rails, end stiles and the bronze fillet on both faces.
      for (const sz of sides) {
        const fz=gz+sz*0.245;
        for (const y of [3.99,6.01]) tr('woodDark',0,y,fz,9.2,0.12,0.04);
        for (const k of [-1,1]) tr('woodDark',k*4.54,5.0,fz,0.12,2.14,0.04);
        for (const y of [4.12,5.88]) tr('bronze',0,y,fz+sz*0.004,8.6,0.014,0.008);
        for (const k of [-1,1]) tr('bronze',k*4.3,5.0,fz+sz*0.004,0.014,1.774,0.008);
      }
      for (let i=0;i<13;i++) tr('woodDark',-4.8+i*0.8,6.11,gz,0.1,0.12,0.9);   // joists, 6.05 .. 6.17
      tr('woodDark',0,6.2,gz,9.8,0.06,0.16);
      // Name plaques on the wing walls (faces z 63.65 / 64.35), both sides of the gate.
      for (const s of sides) for (const sz of sides) {
        const x=9.6*s, fz=gz+sz*0.36;
        tr('woodDark',x,0.55,fz,2.5,0.6,0.03);
        for (const y of [0.27,0.83]) tr('bronze',x,y,fz+sz*0.018,2.5,0.02,0.008);
        for (const k of [-1,1]) tr('bronze',x+k*1.24,0.55,fz+sz*0.018,0.02,0.58,0.008);
        sign('signGate',x,0.55,fz+sz*0.02,2.2,0.55,sz>0 ? 0 : 180);
      }
    }
    // Lounge group: three-seat sofas facing across a coffee table, armchairs at the
    // ends. `garden` (the pergola) has one sofa and outdoor finishes.
    function lounge(x,y,z,garden=false) {
      box(garden?'rug':'rugTeal',x,y+0.012,z,5.6,0.024,4.3);
      for (const s of sides) {
        if (!garden || s<0) {
          const sz = z+s*1.85;
          furn(['sofa',2.6],x,y,sz,s>0?0:180,garden?{mats:{base:'teak',upholstery:'fabricSand'}}:{});
          block(x,sz,2.65,0.9,'sofa');
        }
        furn('armchair',x+s*2.25,y,z,s*90,garden?{mats:{base:'teak',upholstery:'fabricSand',pillow:'fabricTeal'}}:{});
        block(x+s*2.25,z,0.85,0.85,'chair');
      }
      furn(['coffeeTable',1.5,0.8,0.42],x,y,z,0,{mats:{top:garden?'teak':'marble',frame:garden?'teak':'walnut'}});
      block(x,z,1.5,0.8,'table');
      furn('tableDecor',x,y+0.42,z);
    }
    /*
     * Stage G6: the Grand Reception as the resort's signature arrival pavilion (from
     * reception()). The two-tier roof and the colonnade stay as they were.
     *  - Entrance: a gabled timber portico (portico(), with no columns of its own)
     *    springs from the lower roof over the arrival step. Its glulam side beams
     *    cantilever 3.3 m past the colonnade on raking struts from two stone pylons,
     *    which wrap the entrance columns (on their colliders) and, with a timber
     *    header, bronze reveals and a bronze threshold inlay, frame the way in. Its
     *    raked timber ceiling is closed at the main eave by a lined tympanum; a
     *    battened gable with a king post faces the approach.
     *  - Eaves: a glulam plate on the colonnade, exposed rafter tails under the deep
     *    soffit on all four sides, and timber brackets from the columns and piers.
     *  - Columns: square stone plinths with brass collars.
     *  - Sides: stone piers on the old mullion lines, a deep timber head and a stone
     *    sill set the glazing back in deep reveals lined in bronze; the rear bay is
     *    timber battens outside and slats inside.
     *  - Rear: stone piers, a stone-framed garden portal with timber battens beside it
     *    and natural stone in the outer bays (the staff door framed in bronze).
     *  - Inside: two glulam beams on the entrance axis run from the pylons to the
     *    garden portal, and a timber frame under the ceiling marks out the lounge.
     * No new walking colliders: below 2.6 m, new parts stay within ~0.12 m of the
     * existing colliders (pylons and plinths on the column colliders, piers, sills and
     * panels on the wall colliders).
     */
    function receptionShell() {
      const tp=Math.tan(30*rad), bronze=(x,y,z,w,h,d)=>mesh('trim','bronze',x,y,z,w,h,d,0,0,0,null,false);
      const tim=(x,y,z,w,h,d)=>mesh('trim','woodDark',x,y,z,w,h,d,0,0,0,null,false);
      // Portico: side beams over the entrance columns (x +-3) from the colonnade to a
      // front beam at z 33; the roof runs back into the lower roof up to the clerestory.
      const P=portico({x:0,z:31.35,y:0.27,width:6.0,depth:3.3,height:4.41,roof:'gable',pitch:30,thickness:0.22,
        roofMat:'tealRoof',beam:[0.3,0.5],columns:'none',gableEnd:'open',overhang:{sides:0.75,front:0.5,back:3.15}});
      const E=3.15, U=3.9, zf=33.0, yA=P.plate+E*tp;          // yA: underside at the apex
      // Battened gable on the front beam, with a king post; ridge beam and downlights.
      for (let i=0;i<=40;i++) {
        const u=-3.0+i*0.15, top=P.plate+(E-Math.abs(u))*tp-0.04;
        if (Math.abs(u)>0.12 && top-P.plate>0.06) tim(u,(P.plate+top)/2,zf,0.05,top-P.plate,0.06);
      }
      box('woodDark',0,(P.plate+yA)/2,zf,0.2,yA-P.plate,0.22);
      box('woodDark',0,yA-0.17,32.68,0.2,0.28,1.94);
      for (const z of [32.1,33.25]) downlight(0,yA-0.31,z,0.09,3.2,z,0,0.3);
      // Tympanum: the raked ceiling closes at the main roof's eave.
      gable('ceilingWood',0,P.eave,31.73,2*U,U*tp,0.04,0,{index:false,cast:false});
      // Entrance pylons on the entrance columns' colliders, a timber header, bronze
      // reveals, raking struts to the portico beams and a bronze threshold.
      for (const s of sides) {
        const x=s*3.0;
        box('stoneDark',x,0.52,29.625,0.94,0.5,0.79);
        box('stone',x,2.66,29.625,0.9,3.78,0.75);
        bronze(x-s*0.451,2.4,29.625,0.012,3.7,0.5);
        for (const dx of [-0.24,0.24]) bronze(x+dx,2.55,30.004,0.035,3.4,0.012);
        bronze(x,0.79,30.024,0.94,0.03,0.012);
        beam('woodDark',[x,3.0,30.02],[x,P.beamUnderside,32.45],0.22,0.26);
        for (const [z,y] of [[30.06,3.03],[32.4,P.beamUnderside-0.03]]) bronze(x,y,z,0.26,0.06,0.16);
      }
      box('woodDark',0,4.225,29.625,5.1,0.65,0.7);
      bronze(0,3.897,29.625,5.1,0.012,0.5);
      for (const z of [29.27,30.05]) bronze(0,0.2735,z,5.1,0.007,0.05);
      for (const x of [-1.4,1.4]) downlight(x,4.55,30.9,0.19,2.6,30.9);   // over the step
      // Colonnade: glulam plate, plinths and collars, brackets to the eave.
      box('woodDark',0,4.4,29.7,30.2,0.3,0.34);
      for (const s of sides) for (const x of [s*8.8,s*14.6]) {
        box('stone',x,0.66,29.7,0.96,0.78,0.96);
        box('stoneDark',x,1.08,29.7,1.0,0.06,1.0);
        cyl('gold',x,1.15,29.7,0.345,0.08);
        beam('woodDark',[x,3.55,29.9],[x,4.5,31.2],0.16,0.2);
      }
      // Rafter tails under the deep soffit (clear of the portico and the logo board).
      const tail={from:[0,23],back:0,size:[0.09,0.16],spacing:0.6};
      for (const [a,b] of [[[-14.8,29.7],[-4.0,29.7]],[[4.0,29.7],[14.8,29.7]]]) eaveRafters('woodDark',a,b,4.545,{...tail,out:1.7,end:0.3});
      eaveRafters('woodDark',[-14.8,16.2],[14.8,16.2],4.545,{...tail,out:1.65,end:0.45});
      for (const s of sides) eaveRafters('woodDark',[s*14.8,16.2],[s*14.8,29.7],4.545,{...tail,out:1.6,end:0.45});
      // Sides: stone piers (0.12 m proud of the wall collider either side), deep head
      // and sill, bronze reveals; the rear bay in stone outside, slats inside.
      for (const s of sides) {
        const x=s*14.8;
        for (const z of [16.4,19.0,21.6,24.2,26.8]) {
          box('stone',x,2.185,z,0.56,3.83,0.45);
          for (const [dx,dz] of [[0.24,0.225],[0.24,-0.225],[-0.24,0.225],[-0.24,-0.225]]) bronze(x+dx,2.69,z+dz*1.003,0.04,2.81,0.012);
        }
        box('woodDark',x,4.325,23.0,0.56,0.45,13.6);
        box('stone',x,1.25,23.0,0.56,0.07,13.6);
        for (const dx of [0.25,-0.25]) { bronze(x+dx,4.094,23.0,0.04,0.012,13.6); bronze(x+dx,1.289,23.0,0.04,0.008,13.6); }
        box('woodDark',x+s*0.11,2.6925,17.7,0.04,2.815,2.15);
        screen('wood',[x+s*0.17,16.625],[x+s*0.17,18.775],1.285,4.1,{type:'battens',spacing:0.12,size:[0.05,0.07],index:'members'});
        box('slats',x-s*0.13,2.6925,17.7,0.1,2.815,2.15);
        for (const z of [19.0,24.2,26.8]) beam('woodDark',[x+s*0.2,3.55,z],[x+s*1.5,4.5,z],0.16,0.2);
      }
      // Rear (garden) elevation, 0.12 m proud of the wall's collider: stone piers and
      // corner piers, a stone-framed garden portal with timber battens beside it and
      // stone in the outer bays (the staff door's opening and frame kept clear).
      const zr=16.0775, dr=0.245;
      box('woodDark',0,4.325,zr,29.6,0.45,dr);
      for (const s of sides) {
        box('stone',s*14.64,2.185,zr,0.88,3.83,dr);
        box('stone',s*8.8,2.185,zr,0.6,3.83,dr);
        box('stone',s*3.0,2.4475,zr,0.8,4.355,dr);
        bronze(s*2.6,1.77,16.2,0.012,3.0,0.25);
        for (const xb of [s*3.4,s*8.5,s*9.1]) bronze(xb,2.185,15.95,0.03,3.83,0.012);
        box('stone',s*5.95,0.635,16.03,5.1,0.73,0.09);
        screen('wood',[s*3.4,15.99],[s*8.5,15.99],1.0,4.1,{type:'battens',spacing:0.12,size:[0.05,0.07],index:'members'});
      }
      box('stone',0,3.6875,16.015,6.8,0.825,0.12);
      bronze(0,3.269,16.2,5.2,0.012,0.25);
      for (const [x0,x1,y0] of [[-14.2,-12.5,0.27],[-10.8,-9.1,0.27],[-12.5,-10.8,2.78],[9.1,14.2,0.27]]) {
        box('stone',(x0+x1)/2,(y0+4.1)/2,16.015,x1-x0,4.1-y0,0.12);
      }
      for (const x of [-12.5,-10.8]) bronze(x,1.525,15.95,0.03,2.51,0.012);
      bronze(-11.65,2.78,15.95,1.73,0.03,0.012);
      // Inside: beams on the entrance axis and a timber frame over the lounge.
      for (const s of sides) box('woodDark',s*3.0,4.42,22.79,0.26,0.26,12.92);
      for (const z of [22.0,28.0]) box('woodDark',8.2,4.45,z,6.4,0.2,0.18);
      for (const x of [5.0,11.4]) box('woodDark',x,4.45,25.0,0.18,0.2,6.0);
    }
    function reception() {
      box('stone',0,0.11,23,30.9,0.22,14.9);
      box('plaza',0,0.245,23,30.2,0.05,14.2);
      box('stone',0,0.12,30.8,7,0.14,0.9);
      for (const [x,w] of [[-13.55,2.5],[-6.8,8.4],[8.7,12.2]]) solid('plaster',x,2.445,16.2,w,4.35,0.25,'wall');
      box('plaster',-11.65,3.57,16.2,1.3,2.1,0.25);
      for (const s of sides) {
        box('woodDark',-11.65+s*0.715,1.4,16.2,0.134,2.3,0.34);   // 2 mm proud of the wall ends
      }
      box('woodDark',-11.65,2.62,16.2,1.56,0.16,0.34);
      box('woodDark',0,3.95,16.2,5.2,1.35,0.25);
      sign('signGarden',0,3.95,16.34,4.3,0.84);
      attrs.push(group(`id="staff-door" position="-12.3 0.27 16.2" class="interactive"
        interactive-object="action: door; label: Toggle door; hoverScale: 1" door-interaction="width: 1.3; openAngle: -100"`,
        part('wood','box; width: 1.29; height: 2.24; depth: 0.1',0.65,1.12,0)+
        sides.map(s=>part('gold','sphere; radius: 0.07',1.13,1,0.08*s)+
          part('woodDark','box; width: 1.02; height: 0.75; depth: 0.025',0.65,1.65,0.055*s)+
          part('glassDark','box; width: 0.92; height: 0.65; depth: 0.02',0.65,1.65,0.075*s)).join('')));
      for (const s of sides) {
        solid('stone',s*14.8,0.74,23,0.32,0.95,13.6,'wall');
        box('glass',s*14.8,2.9,23,0.1,3.36,13.6);
        // G6: the other mullion lines carry stone piers (receptionShell()).
        box('woodDark',s*14.8,2.47,29.4,0.36,4.4,0.24);
        // G6: the entrance columns become stone pylons and the others stand on square
        // stone plinths (receptionShell()); the colliders are unchanged.
        for (const offset of [3,8.8,14.6]) {
          const x=s*offset;
          if (offset>3) {
            cyl('woodLight',x,2.61,29.7,0.32,3.8);
            box('woodDark',x,4.43,29.7,0.92,0.3,0.92);
          }
          block(x,29.7,0.8,0.8,'column');
        }
        planter(s*4.1,30.95);
        planter(s*13.45,27.9,0.27);
        const xf = s*7;
        cyl('metalDark',xf,4.35,25,0.05,0.5);
        attrs.push(group(`${point(xf,4.1,25)} rotating-object="speed: 112"`,repeat(4,i=>group(`rotation="0 ${i*90} 0"`,
          part('woodDark','box; width: 1.26; height: 0.045; depth: 0.23',0.64,0,0)))));
      }
      // Deep eaves and stepped fascia under a two-tier tiled roof: a 23-degree lower
      // roof (same 4.87-7.39 m extent as before) and an upper hipped tier lifted on a
      // louvred clerestory band that rises out of the lower slopes.
      box('ceilingWood',0,4.63,23,33,0.16,17);
      box('woodDark',0,4.77,23,33.2,0.22,17.2);
      box('gold',0,4.85,23,33.34,0.07,17.34);
      roof('tealRoof',0,4.87,23,33.4,17.4,2.52,{inset:6,eave:.1,caps:'roofRidge',topCaps:false});
      for (const s of sides) {
        box('slats',0,7.27,23+s*3.45,22.9,0.7,0.08);
        box('slats',s*11.45,7.27,23,0.08,0.7,6.9);
      }
      roof('tealRoof',0,6.9,23,23.4,7.4,2.1,{skirt:.7,eave:.08,caps:'roofRidge'});
      box('signBoard',0,4.28,30.1,7.6,1.45,0.18);
      signFrame(0,4.28,30.1,7.6,1.45,0.18);
      sign('signLogo',0,4.28,30.21,6.6,1.42);
      for(let i=0;i<27;i++) box('wood',-10.38+i*0.275,2.35,16.4,0.2,4.12,0.17);
      box('signBoard',-6.8,3,16.54,6.3,1.4,0.08);
      signFrame(-6.8,3,16.54,6.3,1.4,0.08);
      sign('signReception',-6.8,3,16.6,6,1.17);
      for (const [x,art] of [[6,'artPalms'],[9,'artKente'],[12,'artWaves']]) {
        sign(art,x,2.5,16.35,2,2.5);
      }
      // Concierge desk: fluted oak front, brass band and kick plate, marble top
      // (1.415 m, the service bell's base), with staff chairs behind and an orchid.
      furn(['counter',9,0.8,1.145],-4.5,0.27,21.6,180);
      block(-4.5,21.6,9,0.8,'desk');
      for (const x of [-5.8,-2.6]) {
        furn('confChair',x,0.27,20.75,180,{mats:{shell:'leather'}});
        block(x,20.75,0.5,0.5,'chair');
      }
      furn('orchid',-8.3,1.415,21.55);
      for (const x of [-7.5,-4.5,-1.5]) {
        cyl('metalDark',x,3.98,21.6,0.015,1.2);
        cyl('lamp',x,3.25,21.6,0.29,0.33);
        cyl('gold',x,3.42,21.6,0.3,0.05);
        box('metalDark',x-0.45,1.52,21.5,0.08,0.22,0.18);
        box('screen',x-0.45,1.79,21.5,0.67,0.4,0.065);
      }
      attrs.push(group(`id="service-bell" position="-1 1.55 21.85" class="interactive" interactive-object="label: Ring service bell; action: bell; hoverScale: 1.15"`,
        part('metalDark','cylinder; radius: 0.2; height: 0.05',0,-0.11,0)+part('gold','sphere; radius: 0.15',0,-0.03,0)+
        part('gold','cylinder; radius: 0.04; height: 0.08',0,0.14,0)+hit(0.34,0.46)));
      lounge(8.2,0.27,25);
      infoBoard('reception',11.3,0.27,28.55,-28);
      light(-4.5,3.4,23,30);
      light(8.2,3.4,25,24);
      // v4.9.6: air conditioning on the rear wall, over the artworks and by the staff door.
      airCon(9.0,3.95,16.33,180,0.27);
      airCon(-13.45,3.3,16.33,180,0.27);
      for (const x of [-11.7,-5.9,5.9,11.7]) downlight(x,4.55,28.5,0.27);
      receptionShell();
    }
    let fountains = 0;   // garden fountains built (js/fountains.js index)
    function fountain(x,z,base,spa=false) {
      const r = spa?1.9:2.4;
      const y = base+(spa?0.78:0.56);
      cyl('stone',x,(base+y)/2,z,r,y-base);
      cyl('waterSmall',x,y+0.03,z,r-0.08,0.045);
      mesh('ring','stoneDark',x,y+0.08,z,r,1,r);
      block(x,z,r*2,r*2,spa?'spa':'fountain');
      if (!spa) {
        for (const [dy,width] of [[0,1],[0.85,0.63]]) {
          cyl('stoneDark',x,y+dy+0.34,z,width*0.3,0.7);
          mesh('bowl','stone',x,y+dy+0.73,z,width,0.27,width);
          cyl('waterSmall',x,y+dy+0.88,z,width*0.94,0.04);
        }
        ball('gold',x,y+1.89,z,0.17);
      }
      if (!spa) {
        // v4.9.8: the garden fountains' water (js/fountains.js) and the control that
        // changes their show (E, or select the fountain).
        const n = fountains++;
        attrs.push(group(`id="fountain-${n}" ${point(x,0,z)} resort-fountain="index: ${n}; top: ${y}"`,'')+
          group(`id="fountain-${n}-control" class="interactive" ${point(x,y+1.05,z)} data-fountain="${n}"
            interactive-object="action: fountain; label: Start the dancing waters; hoverScale: 1"`,hit(1.05,2.1)));
        return;
      }
      const jets = (count, radius, height, offset) => repeat(count,i=> {
        const a=360*i/count;
        return group(`${point(x+radius*Math.sin(rad*a),y+offset,z+radius*Math.cos(rad*a))} rotation="12 ${a} 0" fountain-jet="phase: ${i}; speed: 5"`,
          part('waterJet',`cone; radiusBottom: 0.055; radiusTop: 0.013; height: ${height}; segmentsRadial: 7`,0,height/2,0));
      });
      attrs.push(jets(8,1.1,0.35,0.04));
    }
    function garden() {
      fountain(0,43,0.09);
      fountain(0,-14,0.08);
      box('deckWood',0,0.12,-33,9,0.24,7);
      // Deck fascia boards and a stone entry step.
      for (const s of sides) {
        box('woodDark',0,0.12,-33+s*3.53,9.12,0.24,0.06);
        box('woodDark',s*4.53,0.12,-33,0.06,0.24,7.0);
      }
      box('stone',0,0.06,-29.2,3.0,0.12,0.55);
      for (const s of sides) {
        for (const z of [-36.2,-29.8]) solid('wood',s*3.9,1.82,z,0.25,3.16,0.25,'post');
        box('woodDark',0,3.45,-33+3.2*s,9,0.26,0.26);
        cyl('metalDark',s*2.3,3.3,-33,0.025,0.65);
        box('lantern',s*2.3,2.8,-33,0.3,0.46,0.3);
        planter(s*3,-29.95,0.24);
        // Garden benches facing the path: cast frames, teak slats.
        for (const z of [9,-3,-23]) {
          furn(['parkBench',1.85],s*2.92,0.02,z,s*90);
          block(s*2.92,z,0.6,1.85,'bench');
        }
      }
      for(let i=-9;i<=9;i++) box('woodLight',i*0.47,3.64,-33,0.15,0.12,7.85);
      box('signBoard',0,3.34,-29.6,4,0.8,0.1);
      signFrame(0,3.34,-29.6,4,0.8,0.1);
      sign('signPergola',0,3.34,-29.53,3.8,0.74);
      lounge(0,0.24,-32.6,true);
      light(0,2.6,-33,19);
    }
    function pool() {
      for (const s of sides) {
        box('deck',26+s*13,0.09,5,4,0.18,19);
        box('deck',26,0.09,5+s*7.5,22,0.18,4);
        box('poolTile',26,-0.57,5+s*5.48,22,1.48,0.09);
        box('poolTile',26+s*10.98,-0.57,5,0.09,1.48,11);
        box('stone',26,0.202,5+s*5.57,22.9,0.08,0.54);
        box('stone',26+s*11.1,0.2,5,0.54,0.08,10.7);
      }
      box('poolFloor',26,-1.35,5,22,0.1,11);
      for(let i=0;i<3;i++) box('poolTile',15.43+0.66*i,-0.72-i*0.18,5,0.66,1.17-i*0.36,5);
      attrs.push(part('water','plane; width: 22; height: 11',26,0.125,5,'rotation="-90 0 0" id="pool-water" water-animation'));
      block(26,5,22,11,'pool');
      for (const [x,z,yaw] of [[14.15,-2.75,0],[16.85,-2.75,0],[19.55,-2.75,0],[22.25,-2.75,0],[24.95,-2.75,0],
        [39.25,3,-90],[39.25,6.7,-90],[12.75,1.5,90],[12.75,8.6,90]]) {
        model('lounger',x,0.18,z,yaw);
        block(x,z,0.71,1.95,'lounger',yaw);
      }
      for (const [x,z] of [[15.5,-3],[20.9,-3],[26.3,-3],[39.6,4.85],[12.4,7.1]]) {
        model('umbrella',x,0.18,z);
        block(x,z,0.4,0.4,'umbrella');
        furn(['cafeTable',0.28,0.55],x,0.18,z+0.72,0,{mats:{top:'teak',base:'teak'}});
        block(x,z+0.72,0.56,0.56,'table');
      }
      // Rolled towels in rattan baskets at the ends of the lounger rows.
      for (const [x,z] of [[12.3,-3.7],[40.3,8.6]]) {
        furn('towelBasket',x,0.18,z);
        block(x,z,0.5,0.5,'basket');
      }
      // Pool bar: teak counter with a cane-fluted front and a stone top (1.355 m).
      furn(['counter',5.4,0.54,1.175],37,0.18,-1.85,180,{mats:{body:'teak',flutes:'rattan'}});
      block(37,-1.85,5.4,0.54,'bar');
      // Back wall (Stage G7): the same collider; stone plinth, timber battens, louvres.
      block(37,-4,5.2,0.28,'shelf');
      poolBackWall();
      for (const y of [1.4,1.9]) {
        box('woodLight',37,y,-3.75,4.9,0.06,0.42);
        for(let i=0;i<12;i++) cyl(i%3?'bottleGreen':'bottleAmber',34.9+0.38*i,y+0.19,-3.66,0.067,0.32);
      }
      for (const x of [35.55,37,38.45]) {
        // v4.9.6: a guest at the pool bar is served a coconut cooler (counter top 1.355 m).
        furn(['barStool',1,0.74],x,0.18,-0.98,0,{mats:{frame:'teak',seat:'fabricSand'},act:{serve:[x,1.36,-1.72,'juice'],work:1.175}});
        block(x,-0.98,0.45,0.45,'stool');
      }
      // v4.9.6: swimming. The water (x 15.07..36.93, z -0.45..10.45, surface 0.125) is
      // entered from the deck at the edge point nearest the guest; the floor is -1.30
      // with the three entry steps at the west end (tops -0.135, -0.495, -0.855).
      R.activities?.add({name:'pool',kind:'swim',label:'Swim in the pool',leave:'Get out of the pool',
        x:26,z:5,y:0.18,seat:0.125,zone:[15.07,36.93,-0.45,10.45],margin:0.42,water:0.125,floor:-1.30,deck:0.18,
        steps:[[15.07,15.76,2.5,7.5,-0.135],[15.76,16.42,2.5,7.5,-0.495],[16.42,17.08,2.5,7.5,-0.855]]});
      poolPavilion();
      box('signBoard',37,2.56,-1.16,4.86,0.88,0.11);
      signFrame(37,2.56,-1.16,4.86,0.88,0.11);
      sign('signPool',37,2.56,-1.09,4.3,0.84);
      fountain(37.6,12.3,0.18,true);
      // v4.9.6: six places in the spa (water at 0.99 m), backs to the rim, facing the jets.
      for (let i=0;i<6;i++) {
        const a=(i+0.5)*Math.PI/3, x=37.6+Math.sin(a)*1.38, z=12.3+Math.cos(a)*1.38;
        R.activities?.add({name:'spa',kind:'soak',label:'Relax in the spa',leave:'Get out of the spa',
          x,z,y:0.42,seat:0.86,yaw:Math.atan2(x-37.6,z-12.3),reach:1.6});
      }
      infoBoard('pool',19,0.06,16.3,16);
      light(26,1,5,52,'#62efff');
      light(37,2.3,-1,18);
      poolsideEdges();
    }
    /*
     * Stage G7: the pool bar becomes a crowned thatched pavilion (x 37) over the unchanged
     * counter, shelving, stools, sign and walking colliders (bar 37, -1.85; back wall 37, -4).
     *  - Structure: four square dark-timber posts on x 34.55 / 39.45, at z -4 (inside the
     *    back wall's collider) and z -1.85 (rising through the counter, inside its
     *    collider; the old front posts stood in the walkway at z -1.3, outside any
     *    collider). Plate 2.87-3.05 m with knee braces; outriggers and dragon beams on
     *    raking struts with bronze shoes carry an eave beam under every edge.
     *  - Lower tier: 42-degree thatched hip 7.6 x 5.4 (z -5.3..0.1, eave soffit 3.05 m,
     *    1.1-1.85 m overhangs), truncated at 4.91 m. Boarded soffit with exposed rafter
     *    tails; opened over the bar, where a hipped raked ceiling (hip rafters, a purlin)
     *    rises to a timber coffer at 4.15 m with two downlights.
     *  - Raised crown: 52-degree thatched hip 4.6 x 2.4 lifted 0.35 m on a slatted lantern
     *    band with its own rafter tails; ridge 7.04 m; finials with brass caps, given
     *    hidden index proxies from 6.95 m (the index skips anything starting above 7 m).
     *  - The palm at (41, -6) keeps 0.7 m to the roof's corner.
     * No walking collider is added, removed or moved.
     */
    function poolBackWall() {
      const cx=37, z=-4;
      box('stoneDark',cx,0.49,z,5.2,0.62,0.28);                            // 0.18 .. 0.80
      box('stone',cx,0.83,z,5.2,0.06,0.28);
      box('wood',cx,1.69,z,5.2,1.66,0.2);                                  // 0.86 .. 2.52
      // Framed battens on the outside face (z -4.14 .. -4.10), within the collider.
      screen('woodDark',[cx-2.3,z-0.12],[cx+2.3,z-0.12],0.9,2.48,
        {frame:{mat:'woodDark',size:[0.08,0.04]},panels:3,spacing:0.11,size:[0.045,0.04],index:false,cast:false});
      // Louvred band between the shelving and the plate.
      screen('woodDark',[cx-2.34,z],[cx+2.34,z],2.52,2.87,{type:'louvres',size:[0.14,0.025],spacing:0.09,tilt:35,index:false,cast:false});
    }
    function poolPavilion() {
      const cx=37, pz0=-4, pz1=-1.85, px=2.45, zc=(pz0+pz1)/2, rz=-2.6;
      const t42=Math.tan(42*rad), t52=Math.tan(52*rad);
      const y1=3.05, e=0.24, inset=1.8, W=7.6, D=5.4;
      const top1=y1+e+inset*t42;                                          // 4.91
      const hx=W/2-inset, hz=D/2-inset;                                    // top opening 4.0 x 1.8
      const xo=px+0.1, zf=pz1+0.1, zb=pz0-0.1;                             // plate faces x +-2.55, z -1.75 / -4.1
      const tr=(m,x,y,z,w,h,d)=>mesh('trim',m,x,y,z,w,h,d,0,0,0,null,false);
      const tb=(a,b,w=0.14,h=0.2)=>beam('woodDark',a,b,w,h,'trim',false);
      roof('thatch',cx,y1,rz,W,D,top1-y1,{inset,eave:e,caps:'thatchRidge',capSize:[.46,.28],topCaps:false,
        open:[-xo,xo,zb-rz,zf-rz]});
      // Crown on the lantern band.
      const y2=top1+0.35, cw=hx+0.3, cd=hz+0.3, ridge=y2+e+cd*t52;          // 4.6 x 2.4, ridge 7.04
      roof('thatch',cx,y2,rz,2*cw,2*cd,ridge-y2,{eave:e,caps:'thatchRidge',capSize:[.42,.26]});
      const bx=hx-0.03, bz=hz-0.03;
      for (const s of sides) box('slats',cx,(top1+y2)/2,rz+s*bz,2*bx+0.06,y2-top1,0.06);
      for (const s of sides) box('slats',cx+s*bx,(top1+y2)/2,rz,0.06,y2-top1,2*bz);
      for (const y of [top1+0.03,y2-0.03]) {
        for (const s of sides) tr('woodDark',cx,y,rz+s*(bz+0.04),2*bx+0.2,0.06,0.08);
        for (const s of sides) tr('woodDark',cx+s*(bx+0.04),y,rz,0.08,0.06,2*bz);
      }
      eaveRaftersRect('woodDark',cx,rz,2*bx,2*bz,y2-0.005,{out:0.26,back:0.04,size:[0.06,0.1],spacing:0.42,corner:0.25,hips:true});
      const fx=cw-cd;                                                       // ridge half-length 1.1
      for (const s of sides) {
        cyl('woodDark',cx+s*fx,ridge+0.32,rz,0.1,0.46);
        cyl('gold',cx+s*fx,ridge+0.58,rz,0.14,0.07);
        indexBox('woodDark',cx+s*fx,(6.95+ridge+0.62)/2,rz,0.16,ridge+0.62-6.95,0.16);
      }
      indexBox('thatch',cx,(6.95+ridge+0.17)/2,rz,2*fx+0.42,ridge+0.17-6.95,0.42);
      // Raked hipped ceiling over the bar, closed by a timber coffer.
      const rise=1.1, rim=y1+rise;
      vault({x:cx,z:zc,axis:'x',span:zf-zb,length:2*xo,y:y1,ends:'hip',opening:[0.6,3.4],rise,purlins:1,shape:'trim',liningShape:'trim'});
      tr('ceilingWood',cx,rim-0.02,zc,3.5,0.04,0.7);
      for (const s of sides) tr('woodDark',cx,rim-0.07,zc+s*0.32,3.5,0.1,0.08);
      for (const s of sides) tr('woodDark',cx+s*1.71,rim-0.07,zc,0.08,0.1,0.56);
      for (const s of sides) downlight(cx+s*0.8,rim-0.04,zc,0.18,1.6,zc,0,0.5);
      // Posts, plate and knee braces.
      for (const z of [pz0,pz1]) box('woodDark',cx,2.96,z,2*xo+0.1,0.18,0.2);
      for (const s of sides) box('woodDark',cx+s*px,2.96,zc,0.2,0.18,pz1-pz0-0.2);
      // Eave beam lines just inside the roof's edges.
      const ex0=cx-W/2+0.15, ex1=cx+W/2-0.15, ez0=rz-D/2+0.15, ez1=rz+D/2-0.15;   // x 33.35 / 40.65, z -5.15 / -0.05
      for (const sx of sides) for (const z of [pz0,pz1]) {
        const x=cx+sx*px, sz=z===pz0 ? -1 : 1, xe=sx>0 ? ex1 : ex0, ze=sz>0 ? ez1 : ez0;
        box('woodDark',x,(0.18+2.87)/2,z,0.22,2.69,0.22);
        tr('bronze',x,2.34,z,0.25,0.06,0.25);
        beam('woodDark',[x-sx*0.11,2.42,z],[x-sx*0.62,2.88,z],0.08,0.1,'trim',false);
        tb([x,2.95,z+sz*0.11],[x,2.95,ze]);                                  // outriggers
        tb([x+sx*0.11,2.95,z],[xe,2.95,z]);
        tb([x+sx*0.11,2.95,z+sz*0.11],[xe,2.95,ze]);                         // dragon beam
        beam('woodDark',[x,2.2,z+sz*0.11],[x,2.86,z+sz*0.95],0.1,0.12,'trim',false);   // raking struts
        beam('woodDark',[x+sx*0.11,2.2,z],[x+sx*0.8,2.86,z],0.1,0.12,'trim',false);
        tr('bronze',x,2.2,z+sz*0.125,0.14,0.12,0.03);
        tr('bronze',x+sx*0.125,2.2,z,0.03,0.12,0.14);
      }
      for (const z of [ez0,ez1]) tr('woodDark',cx,2.94,z,ex1-ex0+0.14,0.22,0.14);
      for (const x of [ex0,ex1]) tr('woodDark',x,2.94,(ez0+ez1)/2,0.14,0.22,ez1-ez0-0.14);
      // Rafter tails from the plate to the eave beams, under a boarded soffit.
      eaveRafters('woodDark',[cx-xo,zf],[cx+xo,zf],3.03,{from:[cx,zc],out:ez1-zf,back:0.1,end:0.35,spacing:0.5});
      eaveRafters('woodDark',[cx-xo,zb],[cx+xo,zb],3.03,{from:[cx,zc],out:zb-ez0,back:0.1,end:0.35,spacing:0.5});
      for (const s of sides) eaveRafters('woodDark',[cx+s*xo,zb],[cx+s*xo,zf],3.03,{from:[cx,zc],out:(cx-xo)-ex0,back:0.1,end:0.3,spacing:0.5});
      const X0=cx-W/2+0.02, X1=cx+W/2-0.02, Z0=rz-D/2+0.02, Z1=rz+D/2-0.02;
      const sb=(x0,x1,z0,z1)=>tr('ceilingWood',(x0+x1)/2,3.04,(z0+z1)/2,x1-x0,0.02,z1-z0);
      sb(X0,X1,zf,Z1); sb(X0,X1,Z0,zb); sb(X0,cx-xo,zb,zf); sb(cx+xo,X1,zb,zf);
      // Downlights in the front soffit, their spill on the walkway (not the water).
      for (const s of sides) downlight(cx+s*1.7,3.03,-0.7,0.18,1.2,-1.0,0,0.6);
    }
    /*
     * Stage G7 poolside: a natural-stone band on the deck's outer edge over a dark stone
     * fascia; raised stone kerbs around the three deck-side planting beds (same rows
     * as landscape()); square stone planters in three corners of the spa's own collider
     * square (the fourth is the pool's corner). Bands, fascias and kerbs are under 0.4 m
     * and narrower than 0.4 m, so the index adds no floor or obstacle for them; the
     * planters are camera obstacles inside the spa's collider. No collider is added and
     * deck levels are unchanged.
     */
    function poolsideEdges() {
      for (const sz of sides) {
        const z=sz<0 ? -4.5 : 14.5;
        box('stone',26,0.19,z-sz*0.15,30,0.03,0.3);
        box('stoneDark',26,0.1,z+sz*0.025,30.1,0.2,0.05);
      }
      for (const sx of sides) {
        const x=26+sx*15;
        box('stone',x-sx*0.15,0.19,5,0.3,0.03,18.4);
        box('stoneDark',x+sx*0.025,0.1,5,0.05,0.2,19);
      }
      // [first plant x, z, count, kerb start z]: the west bed overlaps the deck edge.
      for (const [x,z,count,cut] of [[11,-5.8,45,0],[30,15.4,8,0],[12,15.1,6,14.55]]) {
        const cx=x+(count-1)*0.36, len=(count-1)*0.72+1.1, z0=cut || z-0.79, z1=z+0.79;
        for (const v of [-0.72,0.72]) if (z+v-0.07>=z0-1e-6) box('stone',cx,0.11,z+v,len+0.28,0.22,0.14);
        for (const s of sides) box('stone',cx+s*(len/2+0.07),0.11,(z0+z1)/2,0.14,0.22,z1-z0);
      }
      let st=4127;
      const rnd=()=>((st=(st*16807)%2147483647)-1)/2147483646;
      for (const [x,z] of [[35.97,13.93],[39.23,10.67],[39.23,13.93]]) {
        box('stone',x,0.38,z,0.38,0.4,0.38);                                // 0.18 .. 0.58
        box('stoneDark',x,0.6,z,0.42,0.04,0.42);
        const r=0.3, sy=0.82, cy=0.62+r*sy*0.6;
        mesh('shrubA','shrubDark',x,cy,z,r,r*sy,r,rnd()*360);
        for (let j=0;j<6;j++) {
          const a=rnd()*Math.PI*2, el=0.4+rnd()*0.7, ce=Math.cos(el), se=Math.sin(el), size=0.05+rnd()*0.02;
          place('bloom',j%2 ? 'flowerWhite' : 'flowerPink',new T.Matrix4().compose(
            new T.Vector3(x+Math.sin(a)*ce*r*0.92,cy+se*r*sy*0.92,z+Math.cos(a)*ce*r*0.92),
            new T.Quaternion().setFromEuler(new T.Euler((Math.PI/2-el)*0.9,a,0,'YXZ')),new T.Vector3(size,size,size)));
        }
      }
    }
    function landscape() {
      const palms = [[17,-7],[25,-7.8],[32,-7],[41,-6],[45,0],[46,9],[43,17],[33,19],[23,20],[8,0]];
      for(const s of sides) {
        for(const [x,z] of [[5.8,55],[5.9,61],[9.4,49.6],[9.4,36.4],[19.8,24],[19.8,33],
          [6,-5],[9,-15],[6.4,-23],[9,-31],[14,-37],[3.5,-41],[25,48],[35,34]]) palms.push([s*x,z]);
        for(const [x,z] of [[4.6,57],[4.6,61],[19,20],[19,28],[19,38],[2.1,10],[2.1,3],[2.1,-6],[4,-20],[2,-26],[7,-14],[6,32]]) {
          cyl('metalDark',s*x,0.4,z,0.087,0.8);
          // Stage G8 bollard: dark stone foot, timber sleeve over the metal column,
          // bronze collar, a square lantern head and cap (thin parts the index skips).
          box('stoneDark',s*x,0.05,z,0.2,0.1,0.2);
          mesh('trim','woodDark',s*x,0.41,z,0.2,0.62,0.2,0,0,0,null,false);
          mesh('trim','bronze',s*x,0.735,z,0.21,0.03,0.21,0,0,0,null,false);
          box('lamp',s*x,0.83,z,0.18,0.16,0.18);
          box('gold',s*x,0.935,z,0.22,0.05,0.22);
          mesh('plane','downPool',s*x,0.09,z,3.2,3.2,1,0,-90);   // v4.9.5: its glow on the path at night
        }
      }
      palms.forEach(([x,z],i)=> {
        model('palm',x,0,z,i*137.5,0.82+(i%5)*0.087);
        block(x,z,0.55,0.55,'palm');
        foliage(x+0.33,z,0.75);
      });
      // Staggered canopy silhouettes soften the skyline beyond the boundary.
      for(let i=0;i<120;i++) {
        const a=i*2.4, r=68+(i%7)*4;
        const x=Math.cos(a)*r;
        let z=Math.sin(a)*r-9;
        if(Math.abs(x)<57 && z>-77 && z<64) continue;
        // Keep the arrival drive outside the gate (z >= 64) open to the skyline.
        if(z>=64 && Math.abs(x)<16) continue;
        // Keep the boundary crowns (radius 4.7 m) outside the future lagoon.
        if (z<=-77 && x>5-4.7 && x<30+4.7) z=Math.min(z,-80);
        cyl('trunk',x,2.6,z,0.43,5.2);
        ball('leafDark',x,5.4,z,4.7,0.82);
        ball('leaf',x+2,6+i%4,z,3.5);
      }
      for(const [x,z,count] of [[-13,32,9],[6.5,32,9],[-7,-8.5,6],[4,-8.5,6],[-8,-19,7],[4,-19,7],
        [-7,-26,6],[3,-26,6],[11,-5.8,45],[12,15.1,6],[30,15.4,8],[-11,12,11],[4,12,7]]) {
        // Same rows as before (first plant at x, 0.72 m apart), now planted borders.
        border(x+(count-1)*0.36,z,count);
      }
    }
    /*
     * Stage G3: The Canopy's pavilion roof, verandas, facades and kitchen wing, on the
     * unchanged 20.4 x 14.4 m hall (walls x cx +-10.2, z cz +-7.2) centred on (cx, cz).
     *  - Lower tier: thatched hip 22.4 x 16.4 (1.0 m eaves), soffit 5.0 m over a high
     *    louvred band on the walls, 36 degrees, its soffit opened over the hall.
     *  - Raised crown: a 42-degree thatched gable (ridge along x) on a slatted lantern
     *    band (8.7 - 9.55 m inside) with louvred gable ends; thatch ridge 12.51 m,
     *    capping 12.70 m, finials 12.83 m: under the drone's 13 m collision ceiling
     *    (drone.js SAFE), and indexed by hidden proxies from 6.95 m (player.js skips
     *    anything starting above 7 m).
     *  - Inside: a hipped raked ceiling (5.0 m at the walls, rim 8.7 m) with four king-
     *    post trusses, purlins and hip rafters, and the crown's own raked lining; lantern
     *    beams under the outer trusses carry the existing pendants at their 4.37 m.
     *  - Verandas: 18-degree thatched lean-tos on the front (to z 13.25) and the east
     *    (to x -16.2, over the path), tucked under the lower tier's eaves, on exposed
     *    rafters and eave beams carried by branching timber arms from the facade posts
     *    and from pilasters on the east mullions: no posts in the forecourt or the path.
     *  - Facades: glazed bifold leaves and folding louvred timber shutters (closed over
     *    two western bays), all within the walls' collider margins; a stone-clad rear.
     *  - Kitchen wing (its collider approved for G3): a closed 13.4 x 5.05 m stone volume
     *    behind the hall, a low thatched hip tucked under the main rear eave, a louvred
     *    clerestory, a service door and a wood-fired oven chimney.
     */
    function canopyShell(cx,cz) {
      const tA=Math.tan(36*rad), tB=Math.tan(42*rad), cB=Math.cos(42*rad), sB=Math.sin(42*rad), t18=Math.tan(18*rad);
      const hx=10.2, hz=7.2, y1=5.0, e=0.26, ov=1.0, W=2*(hx+ov), D=2*(hz+ov), s=5.33;
      const top1=y1+e+s*tA, cu=W/2-s, cv=D/2-s;                            // 9.132; opening 5.87 x 2.87
      roof('thatch',cx,y1,cz,W,D,top1-y1,{inset:s,eave:e,caps:'thatchRidge',capSize:[.5,.3],topCaps:false,
        open:[-hx,hx,-hz,hz],top:false});

      // Crown: two 42-degree planes from 0.35 m beyond the opening to the ridge, gable
      // ends 0.6 m beyond the band. under(r): its underside r metres from the ridge line.
      const rim=8.7, yb=9.55, ct=0.28, hd=cv+0.35, gx=cu+0.6;
      const under=r=>yb+(cv-r)*tB, ridge=under(0)+ct/cB;                    // 12.511
      for (const sz of sides) {
        const m=[cB*ct/2,sz*sB*ct/2];                                       // to the planes' mid-thickness
        box('thatch',cx,(under(hd)+under(0))/2+m[0],cz+sz*hd/2+m[1],2*gx,ct,hd/cB,0,sz*42);
        for (const sx of sides) {   // barge boards over the planes' gable ends
          const x=cx+sx*(gx+0.03);
          beam('woodDark',[x,under(hd)+m[0],cz+sz*hd+m[1]],[x,under(0)+m[0],cz+m[1]],0.06,ct+0.14);
        }
      }
      beam('thatchRidge',[cx-gx-0.05,ridge+0.04,cz],[cx+gx+0.05,ridge+0.04,cz],0.5,0.3);   // top 12.70
      for (const sx of sides) cyl('woodDark',cx+sx*(gx+0.03),ridge+0.16,cz,0.14,0.32);     // finials, top 12.83
      // Lantern band: slats on the long sides, louvred battens filling the gable ends up
      // to the rake, with sills, the crown plates, corner posts and the gable king posts.
      for (const sz of sides) {
        box('slats',cx,(rim+yb)/2,cz+sz*cv,2*cu,yb-rim,0.08);
        box('woodDark',cx,rim+0.05,cz+sz*cv,2*cu+0.16,0.1,0.16);
        box('woodDark',cx,yb-0.07,cz+sz*cv,2*gx-0.1,0.14,0.2);
        for (const sx of sides) box('woodDark',cx+sx*cu,(rim+yb)/2,cz+sz*cv,0.16,yb-rim,0.16);
      }
      for (const sx of sides) {
        const x=cx+sx*cu, n=Math.floor((2*cv-0.2)/0.13);
        box('woodDark',x,rim+0.05,cz,0.16,0.1,2*cv);
        for (let i=0;i<=n;i++) {
          const z=-cv+0.1+i*(2*cv-0.2)/n, top=under(Math.abs(z))-0.03;
          box('wood',x,(rim+0.1+top)/2,cz+z,0.06,top-rim-0.1,0.05);
        }
        box('woodDark',x,yb-0.07,cz,0.18,0.14,2*cv);
        box('woodDark',x,(yb+under(0))/2,cz,0.14,under(0)-yb,0.14);
      }
      // Camera / drone index: the crown in five steps following its planes (tops at each
      // step's mid-slope), the ridge capping and the finials, rising from 6.95 m inside
      // the lower tier's own bounds (to 9.13 m), so nothing below that changes.
      const yp=6.95, nst=5, stp=hd/nst;
      for (let k=0;k<nst;k++) {
        const r=hd-k*stp, top=under(r-stp/2)+ct/cB;
        indexBox('thatch',cx,(yp+top)/2,cz,2*gx+0.12,top-yp,2*r);
      }
      indexBox('thatch',cx,(yp+ridge+0.19)/2,cz,2*gx+0.1,ridge+0.19-yp,0.5);
      for (const sx of sides) indexBox('woodDark',cx+sx*(gx+0.03),(yp+ridge+0.32)/2,cz,0.14,ridge+0.32-yp,0.14);

      // Raked ceilings: the hall's (hipped, rim 8.7 m, ~40 degrees) and the crown's.
      vault({x:cx,z:cz,axis:'x',span:2*hz,length:2*hx,y:y1,ends:'hip',opening:[2*cv,2*cu],rise:rim-y1,
        trusses:{at:[-5.5,-1.8,1.8,5.5],size:[0.16,0.26]},purlins:2,cast:true});
      vault({x:cx,z:cz,axis:'x',span:2*cv,length:2*cu,y:yb-0.03,pitch:42,purlins:1,ridgeBeam:true,cast:true});
      // Lantern beams under the outer trusses' ties: the pendants keep their 4.37 m mount.
      const pu=Math.atan2(rim-y1,hz-cv), tieBottom=y1-(0.04+0.13)/Math.cos(pu)-0.13;
      for (const v of [-5.5,5.5]) box('woodDark',cx+v,(4.37+tieBottom)/2,cz,0.14,tieBottom-4.37,2*hz-0.1);
      // High louvred band to 4.86 m (the side transoms are raised in dining()) and wall
      // plates under the eave soffit.
      box('slats',cx,(4.65+4.86)/2,cz-hz,2*hx,0.21,0.12);
      box('slats',cx,(4.7+4.86)/2,cz+hz,2*hx,0.16,0.12);
      for (const sv of sides) box('woodDark',cx,4.93,cz+sv*hz,2*hx+0.24,0.14,0.26);
      for (const su of sides) box('woodDark',cx+su*hx,4.93,cz,0.24,0.14,2*hz);
      // Eave soffit boards and rafter tails (west; rear either side of the kitchen wing).
      for (const sv of sides) box('ceilingWood',cx,y1-0.02,cz+sv*(hz+ov/2),W-0.04,0.04,ov-0.04);
      for (const su of sides) box('ceilingWood',cx+su*(hx+ov/2),y1-0.02,cz,ov-0.04,0.04,2*hz);
      const tails={out:ov+0.2,back:0.1,from:[cx,cz]};
      eaveRafters('woodDark',[cx-hx,cz-hz+0.4],[cx-hx,cz+hz-0.4],y1-0.04,tails);
      eaveRafters('woodDark',[cx-hx+0.4,cz-hz],[-36.3,cz-hz],y1-0.04,tails);
      eaveRafters('woodDark',[-21.7,cz-hz],[cx+hx-0.4,cz-hz],y1-0.04,tails);

      // Verandas: 18-degree lean-tos whose high edges (underside 4.70 m) tuck under the
      // lower tier's front and east eaves; the front one runs on round the south-east
      // corner. fUnder / eUnder: their undersides.
      const vHigh=4.70, fz0=11.42, fz1=13.25, vx0=cx-hx-ov, vx1=-16.2, ex0=-18.0, ez0=cz-hz-ov;
      const fUnder=z=>vHigh-(z-fz0)*t18, eUnder=x=>vHigh-(x-ex0)*t18;
      shed({x:(vx0+vx1)/2,z:(fz0+fz1)/2,yaw:180,w:vx1-vx0,d:fz1-fz0,low:fUnder(fz1),pitch:18,mat:'thatch',soffit:'ceilingWood'});
      shed({x:(ex0+vx1)/2,z:(ez0+fz0)/2,yaw:-90,w:fz0-ez0,d:vx1-ex0,low:eUnder(vx1),pitch:18,mat:'thatch',soffit:'ceilingWood'});
      // Rafters from the facades (under the lower tier's soffit boards) to beyond the
      // eave beams, which they sit on.
      const rz=13.05, rx=-16.45, bt=0.2, fl=cz+hz+0.2, el=cx+hx+0.2;
      const nf=eaveRafters('woodDark',[vx0+0.15,fl],[vx1-0.15,fl],fUnder(fl)-0.03,{from:[cx,cz],out:rz+0.15-fl,back:0,pitch:18,spacing:0.75});
      eaveRafters('woodDark',[el,ez0+0.15],[el,fz0-0.1],eUnder(el)-0.03,{from:[cx,cz],out:rx+0.15-el,back:0,pitch:18,spacing:0.75});
      const fbTop=fUnder(rz)-0.17, ebTop=eUnder(rx)-0.17;
      box('woodDark',(vx0+vx1)/2,fbTop-bt/2,rz,vx1-vx0-0.24,bt,0.22);
      box('woodDark',rx,ebTop-bt/2,(ez0+0.12+rz+0.11)/2,0.22,bt,rz+0.11-ez0-0.12);
      // Branching arms: each support's node at 2.8 m sends three arms to the eave beam.
      // They are trim (no shadow); hidden boxes along each arm index it in four short
      // pieces, so the headroom and the camera see the arm, not its whole bounding box.
      const nodeY=2.8;
      const arm=(a,b)=>{
        beam('woodDark',a,b,0.13,0.13,'trim',false);
        for (let k=0;k<4;k++) {
          const c=[0,1,2].map(i=>a[i]+(b[i]-a[i])*(k+0.5)/4), d=[0,1,2].map(i=>Math.abs(b[i]-a[i])/4+0.13);
          indexBox('woodDark',c[0],c[1],c[2],d[0],d[1],d[2]);
        }
      };
      for (const x of [cx-hx,-34,-24,cx+hx]) {
        cyl('woodDark',x,nodeY,cz+hz,0.34,0.2);
        for (const k of [-1,0,1]) {
          const tx=x+k*1.5;
          if (tx<vx0+0.3 || tx>vx1-0.3) continue;                            // no arm beyond the beam's ends
          arm([x+k*0.08,nodeY+0.05,cz+hz+0.12],[tx,fbTop-bt,rz]);
        }
      }
      cyl('woodDark',cx+hx,nodeY,cz-hz,0.34,0.2);
      for (const z of [cz-hz,-2.5,0.5,3.5,6.5,9.5,cz+hz]) {
        const post=z===cz-hz || z===cz+hz;
        if (!post) box('woodDark',cx+hx+0.13,(1.0+nodeY+0.25)/2,z,0.12,nodeY+0.25-1.0,0.18);  // pilaster on the mullion
        for (const k of [-1,0,1]) {
          const tz=z+k*1.3;
          if (tz<ez0+0.3 || tz>rz-0.1) continue;
          arm([cx+hx+(post ? 0.14 : 0.2),nodeY+0.05,z+k*0.06],[rx,ebTop-bt,tz]);
        }
      }
      // Front downlights in the veranda soffit, between the rafters (lenses only).
      const f0=vx0+0.15+0.375, fs=(vx1-vx0-0.3-0.75)/(nf-1);
      for (const x of [-36.6,-31.4,-26.6,-21.4]) {
        const lx=f0+(Math.floor((x-f0)/fs)+0.5)*fs, z=12.4;
        downlight(lx,fUnder(z)-0.03,z,0.045,3.4,z,18,0.55);
      }

      // Facades: glazed bifold leaves (stiles in the glass) and folding louvred shutters
      // outside it, 0.1 m off the glass line (within the walls' collider margins). The
      // front and east leaves have real blades; the western ones (seen only from the
      // lawn) are framed slatted panels, which keeps the instance count down.
      let bladed=true;
      const leaf=(a,b)=>{
        if (bladed) return screen('wood',a,b,1.02,3.66,{type:'louvres',tilt:40,spacing:0.16,size:[0.08,0.016],
          frame:{mat:'woodDark',size:[0.05,0.05]},index:'members'});
        const dx=b[0]-a[0], dz=b[1]-a[1], len=Math.hypot(dx,dz), yaw=Math.atan2(dx,dz)/rad, ux=dx/len, uz=dz/len;
        box('slats',(a[0]+b[0])/2,2.34,(a[1]+b[1])/2,0.04,2.54,len-0.08,yaw);
        for (const k of [0.025,len-0.025]) box('woodDark',a[0]+ux*k,2.34,a[1]+uz*k,0.05,2.64,0.05,yaw);
        for (const y of [1.045,3.635]) box('woodDark',(a[0]+b[0])/2,y,(a[1]+b[1])/2,0.05,0.05,len,yaw);
      };
      const fold=(p,al,n,sgn)=>{   // two 0.5 m leaves folded back at p, stacking towards sgn
        const c=0.5*Math.cos(16*rad), sn=0.5*Math.sin(16*rad);
        const q0=[p[0]+n[0]*0.1,p[1]+n[1]*0.1];
        const q1=[q0[0]+sgn*al[0]*c+n[0]*sn,q0[1]+sgn*al[1]*c+n[1]*sn];
        const q2=[q1[0]+sgn*al[0]*c-n[0]*sn,q1[1]+sgn*al[1]*c-n[1]*sn];
        leaf(q0,q1); leaf(q1,q2);
      };
      const closed=(z0,z1)=>{      // four leaves closed over a western bay
        let prev=null;
        for (let i=0;i<=4;i++) {
          const q=[cx-hx-0.1-(i%2)*0.08,z0+0.1+i*(z1-z0-0.2)/4];
          if (prev) leaf(prev,q);
          prev=q;
        }
      };
      for (const xc of [-36.6,-21.4]) for (const k of [-1.24,0,1.24]) box('woodDark',xc+k,2.3,cz+hz,0.06,2.75,0.1);
      for (const [x,sg] of [[cx-hx+0.3,1],[-34.3,-1],[-23.7,1],[cx+hx-0.3,-1]]) fold([x,cz+hz],[1,0],[0,1],sg);
      for (const su of sides) for (const z of [-1.0,2.0,5.0,8.0]) box('woodDark',cx+su*hx,2.3,z,0.1,2.75,0.06);
      for (const z of [-2.5,0.5,3.5,6.5,9.5]) fold([cx+hx,z+0.15],[0,1],[1,0],1);
      bladed=false;
      closed(0.5,3.5); closed(6.5,9.5);
      for (const [z,sg] of [[-2.35,1],[3.65,1],[6.35,-1]]) fold([cx-hx,z],[0,1],[-1,0],sg);
      // Rear bays beside the kitchen wing: stone cladding and framed timber battens.
      for (const [x0,x1] of [[cx-hx,-35.7],[-22.3,cx+hx]]) {
        const xm=(x0+x1)/2;
        box('stone',xm,2.45,cz-hz-0.18,x1-x0-0.3,4.4,0.06);
        screen('wood',[xm-0.8,cz-hz-0.25],[xm+0.8,cz-hz-0.25],0.9,4.1,
          {frame:{mat:'woodDark',size:[0.08,0.06]},spacing:0.12,size:[0.05,0.05],index:'members'});
      }

      // Kitchen wing: one closed stone volume and its approved walking collider.
      const kx0=-35.7, kx1=-22.3, kz0=-9.0, kz1=cz-hz-0.15, kh=4.0;
      const kxc=(kx0+kx1)/2, kzc=(kz0+kz1)/2, kw=kx1-kx0, kd=kz1-kz0;
      box('stone',kxc,kh/2,kzc,kw,kh,kd);
      block(kxc,kzc,kw,kd,'wall');                                          // (-29, -6.475, 13.4 x 5.05)
      // Dark stone plinth and corner quoins (0.05 - 0.06 m proud), a louvred clerestory
      // on the three outer faces, louvred windows in the sides, a service door with a
      // timber hood (2.74 m clear) and the oven chimney.
      box('stoneDark',kxc,0.3,kz0-0.025,kw+0.1,0.6,0.05);
      for (const su of sides) {
        const fx=su<0 ? kx0 : kx1;
        box('stoneDark',fx+su*0.025,0.3,kzc,0.05,0.6,kd);
        box('stoneDark',fx-su*0.25,kh/2,kz0+0.25,0.62,kh,0.62);
        box('woodDark',fx+su*0.04,2.95,kzc+0.3,0.1,0.08,kd-1.6);
        box('slats',fx+su*0.03,3.35,kzc+0.3,0.06,0.72,kd-1.6);
        box('woodDark',fx+su*0.04,3.75,kzc+0.3,0.1,0.08,kd-1.6);
        screen('wood',[fx+su*0.05,-5.0],[fx+su*0.05,-7.6],1.1,2.5,{type:'louvres',tilt:35,spacing:0.14,size:[0.09,0.018],
          frame:{mat:'woodDark',size:[0.08,0.08]},index:'members'});
        box('woodDark',fx+su*0.05,2.6,-6.3,0.1,0.16,2.9);
      }
      box('woodDark',kxc,2.95,kz0-0.04,kw-1.4,0.08,0.1);
      box('slats',kxc,3.35,kz0-0.03,kw-1.4,0.72,0.06);
      box('woodDark',kxc,3.75,kz0-0.04,kw-1.4,0.08,0.1);
      box('woodDark',-31.0,1.3,kz0-0.04,1.4,2.6,0.08);
      box('wood',-31.0,1.22,kz0-0.07,1.16,2.36,0.04);
      box('woodDark',-31.0,2.78,kz0-0.4,1.8,0.08,0.8);
      // Short knee braces under the hood (kept >= 2.6 m clear beside the door).
      for (const sx of sides) beam('woodDark',[-31.0+sx*0.8,2.67,kz0-0.03],[-31.0+sx*0.8,2.75,kz0-0.42],0.08,0.08);
      const chx=-25.4, chz=-7.6;
      box('stone',chx,3.65,chz,1.2,7.3,1.2);
      box('stoneDark',chx,6.95,chz,1.36,0.16,1.36);
      box('metalDark',chx,7.36,chz,1.44,0.08,1.44);
      cyl('metalDark',chx,7.6,chz,0.36,0.4);
      indexBox('metalDark',chx,(6.95+7.8)/2,chz,1.44,0.85,1.44);
      // Its roof: a 36-degree thatched hip from 4.0 m, 0.4 m eaves at the sides and rear,
      // the front edge on the hall's rear wall; 4.82 m under the main eave's soffit.
      const kdr=kd+0.4, kh2=0.2+(kdr/2)*tA;
      roof('thatch',kxc,kh,kz1-kdr/2,kw+0.8,kdr,kh2,{eave:0.2,caps:'thatchRidge',capSize:[.42,.26]});
    }
    function dining() {
      const cx=-29, cz=3.4;
      box('stone',cx,0.11,cz,20.8,0.22,14.8);
      box('deckWood',cx,0.245,cz,20.2,0.05,14.2);
      box('stone',cx,0.09,11.25,8.2,0.18,1.0);
      box('paving',-28,0.02,14.0,20,0.05,4.2);
      solid('plaster',cx,2.45,-3.8,20.4,4.4,0.3,'wall');
      for (const s of sides) {
        solid('stone',cx+s*10.2,0.55,cz,0.34,0.9,14.4,'wall');
        box('glass',cx+s*10.2,2.3,cz,0.08,2.75,14.0);
        for (let i=0;i<5;i++) box('woodDark',cx+s*10.2,2.3,-2.5+i*3.0,0.14,2.8,0.16);
        box('woodDark',cx+s*10.2,3.85,cz,0.22,0.18,14.2);
        // Louvred transom between the head beam and the ceiling (was an open band);
        // G3: raised to 4.86 m as the high ventilation band under the new eave.
        box('slats',cx+s*10.2,4.40,cz,0.12,0.92,14.2);
      }
      for (const [x,w] of [[-36.6,5.2],[-21.4,5.2]]) {
        solid('stone',x,0.55,10.6,w,0.7,0.34,'wall');
        box('glass',x,2.3,10.6,w-0.25,2.75,0.08);
        box('woodDark',x,3.85,10.6,w,0.18,0.2);
      }
      for (const x of [-39.2,-34.0,-24.0,-18.8]) {
        post(x,10.6,0.2,4.1);
        post(x,-3.8,0.2,4.1);
      }
      // G3: the flat ceiling, its beams, the roof deck, gold band and hipped roof give
      // way to the two-tier pavilion roof, raked ceiling and verandas (canopyShell()).
      canopyShell(cx,cz);
      box('woodDark',cx,4.25,10.6,20.4,0.9,0.3);
      // Fascia sign at the artwork's true 5.12:1 proportion (it was stretched to 8.6:1);
      // G3: mounted on the facade's head beam, 0.5 m further back and 0.4 m lower than
      // before (it hung in front of the old ceiling edge), so it reads in full below the
      // veranda's eave from the forecourt; 2.92 m clear above the open entrance.
      // Use the rear 2 cm of the board for the slatted lining, inside the same frame.
      box('slats',cx,3.6,10.78,6.7,1.36,0.02);
      box('signBoard',cx,3.6,10.83,6.7,1.36,0.08);
      signFrame(cx,3.6,10.82,6.7,1.36,0.1);
      sign('signDining',cx,3.6,10.88,6.4,1.25);
      // Serving bar: fluted counter with a brass foot rail, back bar of walnut and oak
      // shelves lit from underneath, a stainless chef's station with its hood, pastry
      // case and espresso machine on the counter, leather bar stools.
      furn(['counter',13.4,0.8,1.13],cx,0.27,-0.8,180);
      block(cx,-0.8,13.4,0.8,'counter');
      box('gold',cx,0.42,-0.28,13.2,0.035,0.035);
      for (let i=0;i<7;i++) box('gold',-35.2+i*2.2,0.34,-0.34,0.03,0.14,0.1);
      solid('walnut',cx,1.4,-3.52,13.4,2.34,0.22,'shelf');
      for (const y of [1.45,2.0,2.55]) {
        box('oak',cx,y,-3.2,13.1,0.05,0.42);
        box('lamp',cx,y-0.035,-3.02,12.9,0.012,0.025);
        for (let i=0;i<14;i++) cyl(i%3?'bottleGreen':'bottleAmber',-35.0+0.47*i,y+0.19,-3.12,0.062,0.3);
      }
      furn(['chefStation',3.2],-36.3,0.27,-2.2,180);
      block(-36.3,-2.2,3.2,0.8,'kitchen');
      furn(['displayCase',1.3],-26.4,1.4,-0.85,180);
      furn('coffeeMachine',-33.0,1.4,-1.02,0);
      box('metalDark',-22.3,0.85,-2.8,1.5,1.2,0.8);
      box('screen',-22.3,0.9,-2.38,1.15,0.75,0.04);
      for (let i=0;i<6;i++) {
        const x=-34.25+i*2.1;
        // v4.9.6: a guest at the bar is served a coffee on the counter (top 1.40 m).
        furn('barStool',x,0.27,0.15,0,{act:{serve:[x,1.405,-0.56,'coffee'],work:1.13}});
        block(x,0.15,0.45,0.45,'stool');
      }
      // v4.9.6: air conditioning on the rear wall above the back bar, switched from
      // either side of the counter (3.3 m reach).
      airCon(-32.0,3.05,-3.65,180,0.27,3.3);
      airCon(-25.5,3.05,-3.65,180,0.27,3.3);
      for (const x of [-34.5,-23.5]) for (const z of [2.4,5.6,8.8]) diningSet(x,0.27,z);
      // Woven rattan pendants over every table (no collision: they hang above heads).
      for (const x of [-34.5,-23.5]) for (const z of [2.4,5.6,8.8]) furn(['pendant',1.5,0.3],x,4.37,z,0,{index:false});
      // Host stand inside the entrance.
      furn('lectern',-25.2,0.27,9.4,180,{mats:{wood:'walnut'}});
      block(-25.2,9.4,0.65,0.55,'desk');
      for (const x of [-37.9,-20.1]) {
        furn(['vase',0.72],x,0.27,9.85);
        block(x,9.85,0.4,0.4,'pot');
      }
      for (const [x,z] of [[-35.0,11.6],[-23.0,11.6],[-38.2,12.2],[-19.8,12.2]]) planter(x,z);
      flowerStrip(-37.0,13.8,5,90,0.62,0.045);
      flowerStrip(-21.0,13.8,5,90,0.62,0.045);
      infoBoard('dining',-20.5,0.06,13.9,0);
      light(cx,3.5,4.5,26);
      light(cx,3.0,-1.5,14);
      // G3: the four front downlights now sit in the veranda soffit (canopyShell()).
    }
    /*
     * Stage G1: Garden Villa roof, veranda and elevations, on the unchanged 14.2 x 12 m
     * walls (x gx +-7.1, z -72..-60) of the villa centred on (gx, gz).
     *  - Lower tier: thatched hip, 16.6 x 14.0, eave soffit 4.6 m, 33 degrees, no flat
     *    top; its soffit is opened over the room (roof `open` / `top: false`).
     *  - Raised crown: 40-degree thatched hip, 8.0 x 5.4, lifted 0.3 m over the lower
     *    tier on a slatted lantern band; ridge 10.67 m.
     *  - Inside: a hipped raked ceiling (4.6 m at the walls, rim 7.55 m) with two king-
     *    post trusses at +-1.85 m (the fan at the centre keeps 0.6 m), purlins and hip
     *    rafters; the lantern with three stepped timber rings (tumpang sari); the
     *    crown's own raked lining up to 10.16 m.
     *  - Veranda: a 2.6 m thatched lean-to (29 degrees, eave 3.4 m) under the lower
     *    tier's front eave, with a boarded soffit, exposed rafters and a plate on four
     *    square posts on stone bases (x -36.6, -34.4, -24.6, -22.4; z -57.85), clear of
     *    the door swing, the route (x -30.9..-28.1), the furniture and the planters. The
     *    villas marker sits between the two villas.
     *  - Rear: stone base, timber pilasters, framed batten privacy screens and a high
     *    louvred band, all within the back wall's collider margin.
     */
    function gardenVillaRoof(gx,gz) {
      const t33=Math.tan(33*rad), t40=Math.tan(40*rad), t29=Math.tan(29*rad);
      // Lower tier: eave soffit 4.6, fascia 0.26, rises 4.6 m (inset) at 33 degrees.
      const y1=4.6, e=0.26, inset=4.6, top1=y1+e+inset*t33;             // 7.847
      const [cu,cv]=[8.3-inset,7.0-inset];                                  // crown opening half-sizes 3.7 x 2.4
      roof('thatch',gx,y1,gz,16.6,14.0,top1-y1,{inset,eave:e,caps:'thatchRidge',capSize:[.5,.3],topCaps:false,
        open:[-7.1,7.1,-6,6],top:false});
      // Crown: 0.3 m band, 0.3 m overhang beyond the opening, 40 degrees.
      const y2=top1+0.3, hw=cu+0.3, hd=cv+0.3, ridge=y2+e+hd*t40;           // 10.673
      roof('thatch',gx,y2,gz,2*hw,2*hd,ridge-y2,{eave:e,caps:'thatchRidge',capSize:[.42,.26],open:[-cu,cu,-cv,cv]});
      for (const sx of sides) {   // ridge finials
        cyl('woodDark',gx+sx*(hw-hd),ridge+0.3,gz,0.12,0.42);
        cyl('gold',gx+sx*(hw-hd),ridge+0.55,gz,0.16,0.08);
      }
      // The camera / drone index skips anything starting above 7 m (player.js), so the
      // crown gets hidden index proxies rising from 6.95 m (inside the lower tier's own
      // bounds, so nothing changes below 7.85 m): five steps following its 40-degree
      // hips (tops at each step's mid-slope), the ridge with its caps, and the finials.
      const yp=6.95, foot=y2+e, step=hd/5;
      for (let k=0;k<5;k++) {
        const a=k*step, top=foot+(a+step/2)*t40;
        indexBox('thatch',gx,(yp+top)/2,gz,2*(hw-a),top-yp,2*(hd-a));
      }
      indexBox('thatch',gx,(yp+ridge+0.13)/2,gz,2*(hw-hd)+0.42,ridge+0.13-yp,0.42);
      for (const sx of sides) indexBox('woodDark',gx+sx*(hw-hd),(yp+ridge+0.59)/2,gz,0.16,ridge+0.59-yp,0.16);
      // Lantern: slatted band from the inner rim to the stepped rings; the rings close
      // the band to the crown soffit and step in under the crown lining.
      const rim=7.55;
      for (const sz of sides) box('slats',gx,(rim+7.95)/2,gz+sz*cv,2*cu+0.06,7.95-rim,0.06);
      for (const sx of sides) box('slats',gx+sx*cu,(rim+7.95)/2,gz,0.06,7.95-rim,2*cv);
      for (let k=0;k<3;k++) {
        const i0=0.25*k, yc=7.95+0.2*k+0.1, m=k%2 ? 'wood' : 'woodDark';
        for (const sz of sides) box(m,gx,yc,gz+sz*(cv-i0-0.125),2*(cu-i0),0.2,0.25);
        for (const sx of sides) box(m,gx+sx*(cu-i0-0.125),yc,gz,0.25,0.2,2*(cv-i0)-0.5);
      }
      // Raked ceilings: the room's (hipped, rim level at 7.55) and the crown's (40 deg).
      vault({x:gx,z:gz,axis:'x',span:12,length:14.2,y:y1,ends:'hip',opening:[2*cv,2*cu],rise:rim-y1,
        trusses:{at:[-1.85,1.85],size:[0.14,0.22]},purlins:2,cast:true});
      vault({x:gx,z:gz,axis:'x',span:2*cv,length:2*cu,y:y2,ends:'hip',pitch:40,ridgeBeam:true,cast:true});
      box('woodDark',gx,5.0,gz,3.56,0.2,0.14);                             // fan beam between the king posts
      // Wall plates (the front wall's head beam already reaches 4.625).
      for (const s of sides) box('woodDark',gx+s*7.1,4.54,gz,0.22,0.12,12.0);
      box('woodDark',gx,4.54,-72.0,14.4,0.12,0.32);
      // Eave soffits beside and behind the walls: boards, and rafter tails beyond the fascia.
      box('ceilingWood',gx,4.58,-72.585,16.56,0.04,0.83);
      for (const s of sides) box('ceilingWood',gx+s*7.785,4.58,gz,1.03,0.04,13.96);
      eaveRaftersRect('woodDark',gx,gz,14.2,12,4.56,{sides:'we',out:1.45,back:0.1,corner:0.4});
      eaveRaftersRect('woodDark',gx,gz,14.2,12,4.56,{sides:'n',out:1.25,back:0.1,corner:0.4});

      // Veranda lean-to: low edge (3.4) at z -57.4, rising 29 degrees to the facade.
      // The plate carries the rafters: its top is their underside over the posts
      // (soffit lining 0.034 m, rafters 0.14 m deep).
      const vz=-57.85, plateTop=3.4+(-57.4-vz)*t29-0.034-0.14;
      shed({x:gx,z:-58.7,yaw:180,w:14.8,d:2.6,low:3.4,pitch:29,thickness:0.25,mat:'thatch',soffit:'ceilingWood'});
      // G9: the tails over the name board (x gx-3.6, frame 3.26 m wide, top 3.545, back
      // face z -57.72) stop against the back of its frame instead of running through
      // the board's top edge; their top edge meets the frame's top (s 3.8 +- 1.665).
      eaveRafters('woodDark',[gx-7.4,-60],[gx+7.4,-60],3.4+2.6*t29-0.034,{from:[gx,gz],out:2.9,back:0,pitch:29,
        clip:[[3.8-1.665,3.8+1.665,2.275-0.07*Math.sin(29*rad)]]});
      box('woodDark',gx,plateTop-0.16,vz,14.8,0.32,0.3);
      for (const x of [-36.6,-34.4,-24.6,-22.4]) {
        const y0=x>-35.1 && x<-23.9 ? 0.37 : 0, corner=Math.abs(x-gx)>7;   // deck posts / lawn posts
        solid('stoneDark',x,(y0+0.75)/2,vz,0.5,0.75-y0,0.5,'column');
        box('stone',x,0.79,vz,0.38,0.08,0.38);
        box('gold',x,0.86,vz,0.28,0.06,0.28);
        const yt=plateTop-0.32;
        box('wood',x,(0.83+yt)/2,vz,0.24,yt-0.83,0.24);
        for (const sx of sides) {
          if (corner && sx===Math.sign(x-gx)) continue;                   // no bracket beyond the plate end
          beam('woodDark',[x+sx*0.12,yt-0.62,vz],[x+sx*0.72,yt-0.02,vz],0.1,0.12);
        }
      }

      // Rear elevation: privacy without a blank wall. Stone base band, pilasters,
      // framed vertical batten screens either side and a high louvred band in the
      // middle; everything is within 0.16 m of the wall face (its collider margin).
      const rz=-72.22;
      box('stoneDark',gx,0.58,rz,14.2,0.64,0.14);
      for (const sx of sides) box('woodDark',gx+sx*2.5,2.6,rz,0.22,3.4,0.14);
      for (const sx of sides) {
        screen('wood',[gx+sx*6.75,rz-0.02],[gx+sx*2.7,rz-0.02],1.0,4.3,
          {frame:{mat:'woodDark',size:[0.08,0.1]},panels:2,spacing:0.14,size:[0.05,0.06],index:'members'});
      }
      screen('wood',[gx-2.3,rz-0.02],[gx+2.3,rz-0.02],3.0,4.3,{type:'louvres',tilt:40,spacing:0.18,frame:{mat:'woodDark'},index:'members'});
    }
    /*
     * Stage G2: the Lagoon Villa's contemporary shell (lx, lz: its centre). A floating
     * standing-seam roof plane on stone blades and slim steel posts, a stone-framed upper
     * front with a timber lintel, a west brise-soleil, timber battens on the upper east
     * and rear walls, and a composed rear elevation. The building's footprint, floors,
     * rooms, doors and walking colliders are unchanged except for the blades' two
     * ground-level colliders.
     */
    function lagoonVillaShell(lx,lz) {
      // Roof plane: 2 degrees, rising to the front. Overhangs from the upper storey it
      // shelters: 2.4 m beyond its glazing line (z -61.0), 1.5 m beyond its side and rear
      // wall faces (x lx +- 6.025, z -71.525).
      const z0=-71.525-1.5, z1=-61.0+2.4, xw=6.025+1.5, d=z1-z0, zc=(z0+z1)/2;
      const pitch=2, t=0.2, low=7.2;
      const R=shed({x:lx,z:zc,w:2*xw,d,low,pitch,thickness:t,mat:'seamRoof',soffit:'ceilingWood',
        fascia:{mat:'metalDark',h:0.32,shape:'box'}});
      const under=z=>R.under(z-zc)-0.03;                  // underside of the soffit lining at world z
      // The camera / drone index skips anything starting above 7 m (player.js): four
      // hidden bands from 6.95 m to the roof's top surface (at each band's mid-slope),
      // inside the old roof's bounds (6.85 m and up), so nothing below 6.95 m changes.
      const nb=4, bd=(d+0.08)/nb;
      for (let k=0;k<nb;k++) {
        const zm=z0-0.04+(k+0.5)*bd, top=R.under(zm-zc)+t/Math.cos(pitch*rad);
        indexBox('seamRoof',lx,(6.95+top)/2,zm,2*xw+0.08,top-6.95,bd);
      }
      // Slim steel posts carry the plane over the upper storey's timber ceiling (top
      // 6.91 m): a ventilated shadow gap under the soffit.
      for (const s of sides) for (let k=0;k<5;k++) {
        const z=-69.4+k*2.2;
        box('metalDark',lx+s*6.4,(6.91+under(z))/2,z,0.1,under(z)-6.91,0.1);
      }
      for (let k=0;k<6;k++) box('metalDark',lx-6.4+k*2.56,(6.91+under(-71.8))/2,-71.8,0.1,under(-71.8)-6.91,0.1);

      // Stone blades at the balcony's ends; their inner faces (lx +- 5.025) are the
      // balcony's side-rail colliders. Full height under the roof, stepping down to the
      // handrail beyond its edge; an upper pier closes each end of the upper glazing; a
      // steel bearing plate meets the soffit (a shadow joint).
      const bt=0.45, zf=-59.85, zr=z1-0.1, zb=-57.45, rail=4.88, zg=-60.96;
      const top=under(zg)-0.08;                            // lowest soffit over the blade, less the plate
      for (const s of sides) {
        const bx=lx+s*(5.025+bt/2), px=lx+s*5.525;
        box('stone',bx,top/2,(zf+zr)/2,bt,top,zr-zf);
        box('stone',bx,rail/2,(zr+zb)/2,bt,rail,zb-zr);
        box('stone',px,(3.69+top)/2,(zg+zf)/2,1.0,top-3.69,zf-zg);
        box('metalDark',bx,top+0.04,(zf+zr)/2,bt-0.1,0.08,zr-zf-0.1);
        box('metalDark',px,top+0.04,(zg+zf)/2,0.9,0.08,zf-zg-0.1);
        block(bx,(zf+zb)/2,bt,zb-zf,'wall');
      }
      // Timber lintel between the piers over the upper glazing, up to the soffit.
      const lt=under(-60.22);
      box('woodDark',lx,(6.76+lt)/2,-60.11,10.05,lt-6.76,0.22);
      // Two soffit downlights over the balcony (lenses only; no light source).
      for (const x of [lx-2.6,lx+2.4]) downlight(x,under(-59.35),-59.35,3.88,3.0,-59.35,-pitch,0.6);

      // West brise-soleil: angled timber fins on the slab ledge, in front of the upper
      // storey's blank west wall, from a sill rail to a head rail under the soffit.
      // Fins 0.32 m deep at 0.41 m centres turned -35 degrees: edge-on to the approach
      // from the south-west, closed to the low western sun; the rails (0.26 m) cover
      // their corners.
      const wx=lx-6.75, fz0=-71.8, fz1=-60.2, nf=28;
      for (let i=0;i<=nf;i++) {
        const z=fz0+i*(fz1-fz0)/nf, ft=under(z)-0.12;
        box('wood',wx,(3.79+ft)/2,z,0.04,ft-3.79,0.32,-35);
      }
      box('woodDark',wx,3.74,(fz0+fz1)/2,0.26,0.1,fz1-fz0+0.5);
      beam('woodDark',[wx,under(fz0-0.25)-0.07,fz0-0.25],[wx,under(fz1+0.25)-0.07,fz1+0.25],0.26,0.1);
      for (const z of [fz0-0.2,fz1+0.2]) box('woodDark',wx,(3.69+under(z)-0.02)/2,z,0.12,under(z)-0.02-3.69,0.12);
      // Upper east and rear walls: framed vertical timber battens on the plaster.
      const bat={frame:{mat:'woodDark',size:[0.08,0.1]},panels:4,spacing:0.11,size:[0.045,0.07],index:'members'};
      screen('wood',[lx+6.075,-71.45],[lx+6.075,-61.1],3.95,6.75,bat);
      screen('wood',[lx-5.9,-71.575],[lx+5.9,-71.575],3.95,6.75,bat);

      // Rear elevation (ground): stone corner piers, a natural-stone panel over the
      // living-room half and a framed panel of horizontal timber boards over the kitchen
      // half; all within 0.12 m of the wall's face (its collider margin).
      const rz=-72.09;
      for (const s of sides) box('stone',lx+s*6.6,1.835,-71.9,0.5,3.15,0.5);
      box('stone',lx-3.375,1.815,rz,5.95,3.11,0.08);
      screen('wood',[lx-0.1,rz-0.02],[lx+6.35,rz-0.02],0.5,3.3,
        {type:'louvres',tilt:12,spacing:0.16,size:[0.14,0.025],frame:{mat:'woodDark',size:[0.1,0.12]},panels:2,index:'members'});
    }
    /*
     * Stage 3: Garden Villa rooms in its one 14.2 x 12 m space (inner faces x -36.43 ..
     * -22.57, z -71.85 .. -59.85; deck floor top 0.31).
     *  - Bedroom behind a slatted timber screen (z -67.35, top 2.91 m) from the west glazing
     *    to the bathroom, with a 3 m opening on the bed's axis (x -31 .. -28). The trusses'
     *    ties are at 4.6 m; the fan's blades (3.75 m) reach z -67.15.
     *  - A full-width timber headboard wall on the back wall; the wardrobe backs onto the
     *    screen, facing the bed.
     *  - Bathroom in the rear east corner (x -26 .. -22.6, z -71.85 .. -67.3): plastered
     *    partitions 2.7 m high, open above under the raked roof, a 1.2 m doorway off the
     *    bed lane, a stone floor (top 0.33, walkable), a glass-screened rain shower, a
     *    freestanding bath, a vanity with basin and round mirror, and a toilet. A slatted
     *    screen on a plaster backing closes the east glazing beside it.
     *  - Living area: a side table by the sofa and a tea and coffee cabinet; a reading
     *    corner beside the desk on a larger rug. The artwork and the vase move here.
     * Partitions and screens are architecture (always drawn); the furniture merges into
     * the villa's interior meshes (interior-visibility).
     */
    function gardenVillaInterior() {
      const fl=0.31, y=0.33, sz=-67.31;   // the frame's south face is flush with the bathroom wall
      screen('wood',[-36.43,sz],[-26.06,sz],fl,fl+2.6,{frame:{mat:'woodDark',size:[0.08,0.1]},panels:3,spacing:0.11,
        size:[0.05,0.07],gaps:[[5.43,8.43]],index:'members',collide:true});
      // Headboard wall: boarded timber with fine joints and a capping rail.
      const hx0=-36.43, hx1=-26.06, hz=-71.8, hc=(hx0+hx1)/2;
      box('wood',hc,fl+1.3,hz,hx1-hx0,2.6,0.1);
      box('woodDark',hc,fl+2.625,hz+0.01,hx1-hx0,0.05,0.13);
      for (let x=hx0+0.6;x<hx1-0.3;x+=0.6) box('woodDark',x,fl+1.3,hz+0.052,0.012,2.55,0.006);
      block(hc,hz,hx1-hx0,0.1,'wall');
      furn(['wardrobe',2.0,2.3,0.6],-34.9,fl,-67.7,0);
      block(-34.9,-67.7,2.0,0.6,'cabinet');
      sign('artHaven',-26.075,1.86,-70.2,1.2,1.5,-90);   // the 4:5 print, on the bedroom side

      // Bathroom shell.
      const top=fl+2.7, pm=(fl+top)/2;
      solid('plaster',-24.315,pm,-67.30,3.49,2.7,0.12,'wall');        // north: x -26.06 .. -22.57
      solid('plaster',-26.0,pm,-70.205,0.12,2.7,3.29,'wall');         // west: z -71.85 .. -68.56
      box('plaster',-26.0,(fl+2.1+top)/2,-67.96,0.12,top-fl-2.1,1.2);  // over the doorway
      box('paving',-24.275,0.32,-69.605,3.33,0.02,4.49);
      walk(-25.94,-22.61,-71.85,-67.36,y);
      box('plaster',-22.63,(fl+3.76)/2,-69.605,0.04,3.76-fl,4.49);    // privacy backing
      screen('wood',[-22.69,-71.85],[-22.69,-67.36],fl,3.76,{spacing:0.1,size:[0.045,0.04],index:'proxy'});
      // Fittings.
      furn(['rainShower',1.24,1.5],-23.33,y,-71.10,180);
      box('showerGlass',-23.965,y+1.0,-71.10,0.012,2.0,1.5);   // v4.9.6: camera looks in through it
      box('showerGlass',-23.665,y+1.0,-70.35,0.6,2.0,0.012);
      block(-23.33,-71.10,1.26,1.5,'shower');
      furn(['bathtub',1.7,0.8],-25.0,y,-71.32,0);
      block(-25.0,-71.32,1.7,0.8,'bath');
      furn(['vanity',1.2,0.5],-22.96,y,-68.6,90);
      block(-22.96,-68.6,0.5,1.2,'counter');
      furn(['roundMirror',0.35],-22.72,y+1.62,-68.6,90);
      furn('toilet',-25.61,y,-69.6,-90);
      block(-25.61,-69.6,0.66,0.4,'toilet');

      // Living area and reading corner.
      furn(['cafeTable',0.22,0.5],-35.75,fl,-62.15);
      block(-35.75,-62.15,0.44,0.44,'table');
      furn(['teaCabinet',1.2,0.45,0.9],-36.2,fl,-66.1,-90);
      block(-36.2,-66.1,0.45,1.2,'cabinet');
      furn(['vase',0.72],-31.55,fl,-66.85);
      block(-31.55,-66.85,0.35,0.35,'pot');
      box('rug',-24.4,0.315,-64.9,3.2,0.02,4.4);
      furn('armchair',-23.55,fl,-63.55,135,{mats:{upholstery:'fabricSand',pillow:'fabricTeal'}});
      block(-23.55,-63.55,1.0,1.0,'chair');
      furn(['cafeTable',0.25,0.5],-24.55,fl,-62.95);
      block(-24.55,-62.95,0.5,0.5,'table');
      furn('floorLamp',-22.95,fl,-62.75);
    }
    /*
     * Stage 3: Lagoon Villa ground-floor shower room in the rear west corner (x -9.43 ..
     * -6.4, z -71.75 .. -68.7): full-height plastered partitions to the ceiling (3.41 m)
     * with a 1.2 m doorway in the east wall, a stone floor, a glass-screened shower, a
     * toilet, a vanity with basin and round mirror, and a slatted privacy screen inside
     * the west glazing. The console, lamp and vase stand against its north wall, facing
     * the living room.
     */
    function lagoonVillaInterior(lx) {
      const fl=0.31, y=0.33, ceil=3.41, ph=ceil-fl, pm=(fl+ceil)/2, xe=lx-3.4;   // east wall x -6.4
      solid('plaster',(lx-6.43+xe+0.06)/2,pm,-68.70,xe+0.06-(lx-6.43),ph,0.12,'wall');   // north
      solid('plaster',xe,pm,-70.855,0.12,ph,1.79,'wall');                                // east: z -71.75 .. -69.96
      box('plaster',xe,(fl+2.1+ceil)/2,-69.36,0.12,ceil-fl-2.1,1.2);                     // over the doorway
      box('paving',lx-4.945,0.32,-70.255,2.97,0.02,2.99);
      walk(lx-6.43,xe-0.06,-71.75,-68.76,y);
      box('plaster',lx-6.41,pm,-70.255,0.04,ph,2.99);                                    // privacy backing
      screen('wood',[lx-6.36,-71.75],[lx-6.36,-68.76],fl,ceil,{spacing:0.1,size:[0.045,0.04],index:'proxy'});
      furn(['rainShower',1.2,1.3],lx-5.74,y,-71.10,180);
      box('showerGlass',lx-5.13,y+1.0,-71.10,0.012,2.0,1.3);   // v4.9.6: camera looks in through it
      box('showerGlass',lx-6.04,y+1.0,-70.45,0.6,2.0,0.012);
      block(lx-5.74,-71.10,1.21,1.3,'shower');
      furn('toilet',lx-4.25,y,-71.42,180);
      block(lx-4.25,-71.42,0.4,0.66,'toilet');
      furn(['vanity',1.2,0.5],lx-6.09,y,-69.55,-90);
      block(lx-6.09,-69.55,0.5,1.2,'counter');
      furn(['roundMirror',0.33],lx-6.33,y+1.62,-69.55,-90);
      // Console, lamp and vase, moved from the back wall.
      furn(['desk',1.8,0.45],lx-4.9,fl,-68.415,180);
      block(lx-4.9,-68.415,1.8,0.45,'cabinet');
      furn('tableLamp',lx-5.5,1.07,-68.45,0,{act:{y:fl}});
      furn('vase',lx-4.3,1.07,-68.415);
    }
    function villas() {
      const lx=-3, lz=-66;   // Lagoon Villa centre; all its X positions follow lx
      box('path',-17.4,0.025,-20.5,3.0,0.06,69);
      box('paving',-16,0.024,-55.0,41,0.055,3.2);
      box('paving',-29.5,0.03,-58.3,2.8,0.055,4.4);
      box('paving',lx,0.03,-58.3,2.8,0.055,4.4);
      box('hedge',-55.5,1,-68.5,0.8,2,15);
      box('hedge',-37,1,-75.8,36,2,0.8);
      for (const x of [-24,-32,lx-2.05,lx-6.5]) {
        cyl('metalDark',x,0.45,-53.2,0.08,0.9);
        box('lantern',x,1.0,-53.2,0.26,0.42,0.26);
        cyl('gold',x,1.24,-53.2,0.18,0.06);
      }
      flowerStrip(-25.5,-53.2,4,0,0.62);
      flowerStrip(lx-4,-52.6,4,0,0.62);

      // Garden Villa — single-storey thatched pavilion (Stage G1: a bale / joglo-inspired
      // two-tier roof with a raised crown and a lean-to veranda roof; see gardenVillaRoof()).
      const gx=-29.5, gz=-66.0;
      box('stone',gx,0.13,gz,14.8,0.26,12.6);
      box('deckWood',gx,0.285,gz,13.6,0.05,11.4);   // boarded floor (a walkable surface finish)
      box('deckWood',gx,0.28,-58.8,11.2,0.18,2.4);
      box('stone',gx,0.1,-57.25,3.2,0.2,0.8);
      // Back wall runs up to the ceiling; above the side glazing, a timber head beam
      // and louvred transom close the former open band under the eaves.
      solid('plaster',gx,2.34,-72.0,14.4,4.28,0.3,'wall');
      for (const s of sides) {
        solid('stone',gx+s*7.1,0.55,gz,0.34,0.9,12.0,'wall');
        box('glass',gx+s*7.1,2.3,gz,0.08,2.75,11.8);
        // G1: deep timber reveals. The mullions become 0.5 m fins (0.25 m proud of the
        // glass outside, within the stone wall's collider margin) over a timber sill,
        // and each fin carries a pair of folding slatted shutters, folded open on
        // either side of it.
        for (let i=0;i<4;i++) {
          const zf=-70.2+i*3.0;
          box('woodDark',gx+s*7.15,2.3,zf,0.5,2.8,0.16);
          for (const sz of sides) {
            const xa=gx+s*7.16, xb=gx+s*7.33, z0=zf+sz*0.09, z1=z0+sz*0.38, z2=z1+sz*0.38;
            beam('slats',[xa,2.32,z0],[xb,2.32,z1],0.035,2.6);
            beam('slats',[xb,2.32,z1],[xa,2.32,z2],0.035,2.6);
          }
        }
        box('woodDark',gx+s*7.1,1.03,gz,0.5,0.06,12.0);
        box('woodDark',gx+s*7.1,3.76,gz,0.2,0.16,12.0);
        box('slats',gx+s*7.1,4.16,gz,0.12,0.64,12.0);
      }
      for (const [x,w] of [[-33.475,6.25],[-25.525,6.25]]) {
        solid('stone',x,0.55,-60.0,w,0.7,0.3,'wall');
        box('glass',x,2.3,-60.0,w-0.2,2.75,0.08);
        box('woodDark',x,3.85,-60.0,w,0.18,0.2);
        // Timber mullions (G1: deep reveal fins, 0.2 m proud of the glass, short of the
        // lounger) and a transom in line with the door head, over a timber sill.
        for (let k=1;k<4;k++) box('woodDark',x-w/2+k*w/4,2.3,-60.0,0.08,2.75,0.4);
        box('woodDark',x,2.76,-60.0,w-0.2,0.07,0.14);
        box('woodDark',x,0.93,-60.0,w,0.06,0.42);
      }
      // G1: the glazed transom now sits over the doorway (x -30.35..-28.65; it was
      // centred 0.8 m to the west, leaving a slot above the door), on a door head.
      box('glass',gx,3.25,-60.0,1.7,0.85,0.06);
      box('woodDark',gx,2.88,-60.0,1.7,0.08,0.14);
      box('woodDark',gx,4.15,-60.0,14.4,0.95,0.3);
      villaDoor('garden-villa-door',gx-0.8,-60.0,'Open Garden Villa door');
      // G1: the name board hangs on the veranda plate's face (top 3.475, front z -57.7),
      // in the west bay off the entrance route, so it still reads from the path.
      box('signBoard',gx-3.6,3.115,-57.66,3.12,0.72,0.08);   // true 4.27:1 artwork proportion
      signFrame(gx-3.6,3.115,-57.66,3.12,0.72,0.08);
      sign('signGardenVilla',gx-3.6,3.115,-57.615,2.82,0.66);
      gardenVillaRoof(gx,gz);
      // Corner posts (as post(), same 0.65 m colliders) ending in a slim cap under the
      // eave soffit (4.6 m) so that nothing reaches into the raked ceiling.
      for (const [x,z] of [[-36.6,-72.0],[-22.4,-72.0],[-36.6,-60.0],[-22.4,-60.0]]) {
        cyl('stoneDark',x,0.51,z,0.34,0.5);
        cyl('woodLight',x,2.62,z,0.25,3.72);
        cyl('gold',x,0.84,z,0.28,0.12);
        box('woodDark',x,4.54,z,0.42,0.12,0.42);
        block(x,z,0.65,0.65,'column');
      }
      // Bedroom: king bed against the back wall with bedside tables and lamps, a bench
      // at its foot, a wardrobe in the west corner; a writing desk looks out through
      // the east glazing. The doorway lane (x -31.5..-28) stays clear.
      box('rug',gx,0.315,-69.7,4.4,0.02,3.4);
      furn('bed',gx,0.31,-70.55,180);
      block(gx,-70.55,2.2,2.3,'bed');
      for (const s of sides) {
        furn('nightstand',gx+s*1.45,0.31,-71.38,180);
        block(gx+s*1.45,-71.38,0.6,0.45,'table');
        furn('tableLamp',gx+s*1.45,0.92,-71.42,0,{act:{y:0.31}});   // v4.9.7: switched from the floor
      }
      furn(['bench',1.5,0.42],gx,0.31,-69.15);
      block(gx,-69.15,1.5,0.42,'bench');
      // Stage 3: the artwork, the wardrobe and the vase move (gardenVillaInterior()).
      furn(['desk',1.3,0.6],-23.05,0.31,-66.2,90);
      block(-23.05,-66.2,0.6,1.3,'desk');
      chair(-23.85,0.31,-66.2,-90,'fabricSand');
      furn('tableLamp',-23.0,1.07,-66.7,0,{act:{y:0.31}});
      furn('tableDecor',-23.05,1.07,-66.0,90);
      // Living area by the west glazing: sofa, coffee table, armchair, floor lamp.
      box('rugTeal',-33.4,0.315,-63.6,3.8,0.02,2.9);
      furn(['sofa',2.2],-35.75,0.31,-63.6,-90);
      block(-35.75,-63.6,0.86,2.2,'sofa');
      furn(['coffeeTable',1.1,0.6,0.4],-34.15,0.31,-63.6,90);
      block(-34.15,-63.6,0.6,1.1,'table');
      furn('tableDecor',-34.15,0.71,-63.6,90);
      furn('armchair',-32.4,0.31,-63.3,90,{mats:{upholstery:'fabricGold',pillow:'fabricTeal'}});
      block(-32.4,-63.3,0.85,0.85,'chair');
      furn('floorLamp',-35.9,0.31,-61.5);
      // Linen curtains gathered at the corners of the glazing (Stage 3: none in the
      // bathroom corner, which has a privacy screen).
      // v4.9.7: they draw. The two west panels meet over the west glazing, short of the
      // bedroom screen (z -67.31) and the tea cabinet (from z -65.5); the east panel
      // stops short of the bathroom wall; the front pair closes each glazed bay,
      // leaving the doorway (x -30.35..-28.65) clear. Spans run along each kit's x.
      // The side panels hang 4 cm further in (x 6.78 / 6.79 out), so the folds clear
      // the window sills (inner face 6.85 out) and, drawn, the desk (from 6.75).
      for (const [s,z,span] of [[-1,-71.25,-4.2],[-1,-60.85,5.0],[1,-60.85,6.5]]) {
        furn(['curtain',0.9,3.25,8,span],gx+s*(s<0?6.78:6.79),0.31,z,90,{act:s<0?{pair:'gardenWest'}:{}});
      }
      for (const [x,span] of [[-35.95,5.9],[-23.05,-5.9]]) furn(['curtain',0.9,3.25,8,span],x,0.31,-60.4,0,{act:{pair:'gardenFront'}});
      gardenVillaInterior();
      // G1: the fan's downrod now reaches the beam between the trusses' king posts.
      cyl('metalDark',gx,4.33,-66.0,0.04,1.16);
      attrs.push(group(`id="garden-villa-fan" ${point(gx,3.75,-66.0)} rotating-object="speed: 95"`,repeat(4,i=>group(`rotation="0 ${i*90} 0"`,
        part('woodDark','box; width: 1.15; height: 0.045; depth: 0.2',0.6,0,0)))));
      // v4.9.6: the fan switches on and off from beneath it; air conditioning over the
      // bedroom (back wall, west of the bed) and the living area (the bathroom
      // partition's north face, top 3.01 m, above the desk corner).
      R.activities?.add({name:'fan',kind:'toggle',toggle:'fan',el:'garden-villa-fan',x:gx,z:-65.4,y:0.31,reach:2.4});
      airCon(-34.0,3.02,-71.85,180,0.31);
      airCon(-24.6,2.6,-67.24,180,0.31);
      model('lounger',gx-2.5,0.37,-58.8,0);
      block(gx-2.5,-58.8,0.71,1.95,'lounger');
      // Veranda: teak lounge chair facing the garden, with a side table.
      furn('outdoorChair',gx+2.2,0.37,-58.75,180);
      block(gx+2.2,-58.75,0.72,0.72,'chair');
      furn(['cafeTable',0.27,0.5],gx+3.15,0.37,-58.75,0,{mats:{top:'teak',base:'teak'}});
      block(gx+3.15,-58.75,0.54,0.54,'table');
      for (const [x,z] of [[-35.6,-58.2],[-23.4,-58.2]]) planter(x,z,0.37);
      light(gx,3.1,-62.5,16);
      // G1: the three veranda downlights sit in the raked veranda soffit, each between
      // two rafters (rafters at x -36.6 + i * 0.6174), spilling on the deck as before.
      for (const i of [1,13,19]) {
        const x=-36.6+(i+0.5)*14.2/23, z=-59.3, ceil=3.4+(-57.4-z)*Math.tan(29*rad)-0.034;
        downlight(x,ceil,z,0.37,3.0,-59.0,29,0.48);
      }

      // Lagoon Villa — two-level modern residence with upper balcony (Stage G2: a
      // floating roof plane, stone blades and timber screens; see lagoonVillaShell()).
      box('stone',lx,0.13,lz,13.8,0.26,12.2);
      box('marble',lx,0.285,lz,12.8,0.05,11.2);
      box('stoneDark',lx,0.095,-58.8,10,0.19,2.2);  // recessed support below the deck
      box('deckWood',lx,0.28,-58.8,10.8,0.18,2.4);
      box('stone',lx,0.1,-57.25,3.0,0.2,0.8);
      solid('plaster',lx,1.9,-71.9,13.4,3.5,0.3,'wall');
      for (const s of sides) {
        solid('stone',lx+s*6.6,0.55,lz,0.34,0.8,11.9,'wall');
        box('glass',lx+s*6.6,2.2,lz,0.08,2.5,11.7);
        // G2: deep timber mullions (within the stone wall's collider) over a timber sill.
        for (let i=0;i<4;i++) box('woodDark',lx+s*6.6,2.2,-70.0+i*3.0,0.3,2.6,0.12);
        box('woodDark',lx+s*6.6,0.98,lz,0.42,0.06,11.9);
      }
      for (const [x,w] of [[lx-3.725,5.75],[lx+3.725,5.75]]) {
        solid('stone',x,0.55,-60.0,w,0.7,0.3,'wall');
        box('glass',x,2.2,-60.0,w-0.2,2.5,0.08);
      }
      // Glazed transom centred over the 1.7 m doorway.
      box('glass',lx,3.13,-60.0,1.7,0.55,0.06);
      box('woodDark',lx,2.86,-60.0,1.7,0.06,0.14);
      villaDoor('lagoon-villa-door',lx-0.8,-60.0,'Open Lagoon Villa door');
      box('signBoard',lx-3.4,3.2,-59.82,2.86,0.66,0.08);    // true 4.27:1 artwork proportion
      signFrame(lx-3.4,3.2,-59.82,2.86,0.66,0.08);
      sign('signLagoonVilla',lx-3.4,3.2,-59.76,2.56,0.6);
      // Split the slab, ceiling and walking surface at the same stairwell edges.
      const west=lx+3.9, east=lx+5.775, sx=lx+4.85;
      for (const [x0,x1,z0,z1] of [[lx-6.9,west,-72.1,-59.9],[west,lx+6.9,-72.1,-66.1],[west,lx+6.9,-62.4,-59.9],[east,lx+6.9,-66.1,-62.4]]) {
        span('woodDark',x0,x1,3.55,0.28,z0,z1);
        span('ceilingWood',Math.max(x0,lx-6.75),Math.min(x1,lx+6.75),3.72,0.08,Math.max(z0,-71.95),Math.min(z1,-60.05));
      }
      // Walkable upper floor (top 3.89 m): bedroom, stair landing and balcony.
      for (const [x0,x1,z0,z1] of [[lx-5.8,west,-71.3,-61.0],[west,east,-71.3,-66.1],[west,east,-62.4,-61.0]]) {
        span('deckWood',x0,x1,3.875,0.03,z0,z1);
        walk(x0,x1,z0,z1,3.89);
      }
      walk(lx-5.1,lx+5.1,-61.0,-57.6,3.88);
      // Staircase along the east wall: 17 treads of 0.2 m rising south to the
      // landing; the 18th rise is the upper floor. Bottom step at z -67.5.
      const rise=(3.89-0.31)/18;
      for (let k=1;k<=17;k++) {
        const top=0.31+k*rise, z0=-67.5+(k-1)*0.3, zc=z0+0.15;
        box('plaster',sx,(0.31+top-0.04)/2,zc,1.8,top-0.04-0.31,0.3);
        box('deckWood',sx,top-0.02,zc,1.82,0.04,0.32);
        walk(sx-0.9,sx+0.9,z0,z0+0.3,top);
        if (k%4===1) box('railPost',west,top+0.475,zc,0.05,0.95,0.05);
      }
      // Sloped handrail (bottom 1.26 m at z -67.5, top 4.64 m at z -62.4), stair
      // wall under the upper east wall, and the wall closing the space under the landing.
      box('rail',west,2.95,-64.95,0.06,0.06,6.12,0,-33.5);
      box('plaster',lx+5.88,1.86,-63.825,0.25,3.1,7.35);
      box('plaster',west,1.86,-61.275,0.1,3.1,2.25);
      // Upstairs glass balustrade around the stairwell.
      box('glassRail',west,4.39,-64.25,0.04,1.0,3.7);
      box('gold',west,4.92,-64.25,0.08,0.06,3.75);
      box('glassRail',lx+4.84,4.39,-66.1,1.87,1.0,0.04);
      box('gold',lx+4.84,4.92,-66.1,1.95,0.06,0.08);
      for (const [x,z] of [[west,-66.1],[west,-62.4],[sx+0.9,-66.1]]) box('woodDark',x,4.4,z,0.07,1.04,0.07);
      // Stair colliders: a balustrade on every level, the walls at ground level and
      // the upstairs stairwell rail above head height of anyone on the stairs.
      levelBlock(west,-64.95,0.1,5.1,'balustrade',-1,9);
      block(west,-61.275,0.1,2.25,'wall');
      block(lx+5.88,-63.825,0.25,7.35,'wall');
      levelBlock(lx+4.84,-66.1,1.9,0.1,'rail',3.6,9);
      box('deckWood',lx,3.785,-59.3,10.4,0.19,3.4);   // underside clear of the ceiling (no z-fighting)
      // Crisp rendered slab edge around the upper floor and the balcony.
      box('plaster',lx,3.55,-72.17,13.95,0.36,0.1);
      for (const s of sides) box('plaster',lx+s*6.93,3.55,-66.0,0.1,0.36,12.3);
      box('plaster',lx,3.55,-59.84,13.95,0.36,0.1);
      box('plaster',lx,3.74,-57.56,10.5,0.32,0.08);
      // G2: slim steel columns on stone plinths under the balcony's front edge (same
      // 0.65 m colliders as the former round posts); the stone blades close its ends,
      // so the side glass rails go; a timber handrail replaces the gold cap.
      for (const x of [lx-4.1,lx+4.1]) {
        box('stoneDark',x,0.495,-57.8,0.36,0.25,0.36);
        box('metalDark',x,(0.62+3.69)/2,-57.8,0.16,3.69-0.62,0.16);
        block(x,-57.8,0.65,0.65,'column');
      }
      for (const x of [lx-3.7,lx+2.9]) downlight(x,3.68,-58.9,0.37,3.0);
      box('glassRail',lx,4.35,-57.65,10.05,0.95,0.06);
      box('woodDark',lx,4.85,-57.65,10.05,0.06,0.1);
      // Balcony: teak lounge chairs facing the view, either side of a side table
      // (the doorway lane at lx+1.4 stays clear).
      const balconyChairs=[lx-2.1,lx+2.75], balconyPots=[lx-4,lx+4];
      for (const x of balconyChairs) furn('outdoorChair',x,3.88,-58.5,180,{mats:{cushion:'fabricSand'}});
      furn(['cafeTable',0.3,0.5],lx,3.88,-58.4,0,{mats:{top:'teak',base:'teak'}});
      for (const x of balconyPots) planter(x,-58.2,3.88);
      box('plaster',lx,5.3,-71.4,12.0,3.0,0.25);
      for (const s of sides) box('plaster',lx+s*5.9,5.3,-66.2,0.25,3.0,10.4);
      // Upstairs glass front with a 1.55 m open doorway onto the balcony.
      // Panes end 2 cm inside the door jambs (their edges were flush with the jamb faces).
      box('glass',lx-2.61,5.3,-61.0,6.38,2.7,0.08);
      box('glass',lx+3.985,5.3,-61.0,3.63,2.7,0.08);
      box('woodDark',lx+1.375,6.45,-61.0,1.55,0.4,0.16);
      for (const x of [lx+0.55,lx+2.2]) box('woodDark',x,5.3,-61.0,0.1,2.8,0.18);
      // G2: the end mullions meet the stone piers' faces; the head beam ends at the walls.
      for (const x of [lx-4.965,lx-2.45,lx,lx+2.45,lx+4.965]) box('woodDark',x,5.3,-61.0,0.12,2.8,0.16);
      box('woodDark',lx,6.72,-61.0,12.05,0.14,0.18);   // head beam closing the strip under the ceiling
      box('ceilingWood',lx,6.85,lz,13.0,0.12,11.8);
      // G2: the hipped roof, its deck and gold band give way to the floating roof plane.
      lagoonVillaShell(lx,lz);
      // Living room by the west glazing: sofa, two armchairs, coffee table, floor lamp,
      // and a console with a lamp against the back wall.
      box('rugTeal',lx-4.1,0.315,-65.3,3.9,0.02,3.4);
      furn(['sofa',2.4],lx-5.95,0.31,-65.3,-90,{mats:{upholstery:'fabricCharcoal',pillowA:'fabricRust',pillowB:'fabricSand'}});
      block(lx-5.95,-65.3,0.86,2.4,'sofa');
      furn(['coffeeTable',1.2,0.65,0.4],lx-4.35,0.31,-65.3,90,{mats:{top:'marble'}});
      block(lx-4.35,-65.3,0.65,1.2,'table');
      furn('tableDecor',lx-4.35,0.71,-65.3,90);
      for (const z of [-64.45,-66.15]) {
        furn('armchair',lx-2.75,0.31,z,90,{mats:{upholstery:'fabricSand',pillow:'fabricRust'}});
        block(lx-2.75,z,0.85,0.85,'chair');
      }
      furn('floorLamp',lx-6.1,0.31,-63.55);
      // Stage 3: the console, lamp and vase move to the shower room's north wall, and
      // the rear west curtain gives way to its privacy screen (lagoonVillaInterior()).
      furn(['curtain',0.9,3.0,8,2.9],lx-6.32,0.31,-60.7,90);   // v4.9.7: draws to the floor lamp, clear of the sill
      lagoonVillaInterior(lx);
      // Dining for four west of the staircase, under a rattan pendant.
      const diningX=lx+1.7;
      table(diningX,0.31,-64.0,1.5,0.85,'woodLight');
      for (const ox of [-0.4,0.4]) {
        chair(diningX+ox,0.31,-64.65,180,'fabricSand','woodLight');
        chair(diningX+ox,0.31,-63.35,0,'fabricSand','woodLight');
      }
      furn(['tableSetting',0.85],diningX,1.07,-64.0);
      block(diningX,-64.0,1.5,1.9,'table');
      furn(['pendant',1.05,0.26],diningX,3.41,-64.0,0,{index:false});
      // Kitchen: fitted run along the back wall and an island with counter stools.
      furn(['kitchenRun',4.4],lx+3.95,0.31,-71.44,180);
      block(lx+3.95,-71.44,4.4,0.62,'counter');
      furn(['island',3.2,0.8],lx+3.5,0.31,-69.9,180);
      block(lx+3.5,-69.9,3.2,0.8,'counter');
      for (const x of [lx+2.5,lx+3.6]) {
        // v4.9.6: a coffee is served on the island (top 1.23 m).
        furn(['barStool',1,0.58],x,0.31,-68.95,0,{act:{serve:[x,1.232,-69.42,'coffee'],work:0.92}});
        block(x,-68.95,0.42,0.42,'stool');
      }
      // Upstairs suite: bed with bedside tables and lamps, bench, wardrobe, reading
      // chair by the glazing and a writing desk on the landing side.
      box('rugTeal',lx,3.905,-68.35,3.8,0.02,3.0);
      furn('bed',lx,3.89,-68.85,180,{mats:{headboard:'fabricTeal',throw:'fabricSand',accent:'fabricRust'}});
      for (const s of sides) {
        furn('nightstand',lx+s*1.45,3.89,-69.78,180);
        furn('tableLamp',lx+s*1.45,4.5,-69.82,0,{act:{y:3.89}});
      }
      furn(['bench',1.5,0.42],lx,3.89,-67.45);
      const wardrobe=lx-5.45, reading=lx-4.2, sideTable=lx-3.25, writing=lx+5.45, seat=lx+4.65;
      furn(['wardrobe',2.0,2.3,0.6],wardrobe,3.89,-68.4,-90);
      furn('armchair',reading,3.89,-62.3,180,{mats:{upholstery:'fabricSand',pillow:'fabricTeal'}});
      furn(['cafeTable',0.25,0.5],sideTable,3.89,-62.2);
      furn(['desk',1.2,0.55],writing,3.89,-69.6,90);
      chair(seat,3.89,-69.6,-90,'fabricTeal');
      furn('tableLamp',writing,4.65,-70.0,0,{act:{y:3.89}});
      // v4.9.7: the pair meets in the middle of the west pane.
      for (const [x,span] of [[lx-5.2,2.975],[lx-0.15,-2.975]]) furn(['curtain',0.9,2.55,8,span],x,3.89,-61.28,0,{act:{pair:'lagoonUpper'}});
      // v4.9.6: air conditioning in the upstairs suite (back wall, ceiling 6.79 m) and
      // downstairs on the shower room's north wall, facing the living room.
      airCon(lx+3.2,6.19,-71.275,180,3.89);
      airCon(lx-4.9,2.75,-68.64,180,0.31);
      model('lounger',lx+2.2,0.37,-58.8,0);
      block(lx+2.2,-58.8,0.71,1.95,'lounger');
      for (const x of [lx-6.1,lx+6.1]) {
        box('stoneDark',x,0.185,-58.2,0.8,0.37,0.8);  // pots sit beyond the raised deck
        planter(x,-58.2,0.37);
      }
      light(lx,3.0,-62.5,16);
      // Upper level colliders (apply only to a guest whose body reaches above 3 m).
      const up=(x,z,w,d,tag)=>levelBlock(x,z,w,d,tag,3,9);
      up(lx,-71.4,12.2,0.3,'wall');
      for (const s of sides) up(lx+s*5.9,-66.2,0.3,10.4,'wall');
      up(lx-2.6,-61.0,6.4,0.2,'glass');
      up(lx+3.975,-61.0,3.65,0.2,'glass');
      up(lx,-68.85,2.3,2.3,'bed');
      for (const s of sides) up(lx+s*1.45,-69.78,0.6,0.45,'table');
      up(lx,-67.45,1.5,0.42,'bench');
      up(wardrobe,-68.4,0.6,2.0,'cabinet');
      up(reading,-62.3,0.85,0.85,'chair');
      up(sideTable,-62.2,0.5,0.5,'table');
      up(writing,-69.6,0.55,1.2,'desk');
      up(seat,-69.6,0.5,0.5,'chair');
      for (const x of balconyChairs) up(x,-58.5,0.72,0.72,'chair');
      up(lx,-58.4,0.6,0.6,'table');
      up(lx,-57.65,10.4,0.15,'rail');
      for (const s of sides) up(lx+s*5.1,-59.3,0.15,3.4,'rail');
      for (const x of balconyPots) up(x,-58.2,0.8,0.8,'pot');
      up(lx,-58.3,0.9,0.65,'table');
      light(lx,6.2,-66.5,12,'#ffe6bd');

      const signX=R.getFacility('villas').marker.x;
      box('signBoard',signX,2.4,-60.2,3.2,0.7,0.1);
      signFrame(signX,2.4,-60.2,3.2,0.7,0.1);
      sign('signVillas',signX,2.4,-60.12,3.0,0.586);   // true 5.12:1 artwork proportion
      for (const s of sides) box('woodDark',signX+s*1.6,1.2,-60.2,0.12,2.4,0.12);
      infoBoard('villas',signX,0,-59.6,0);
      for (const [x,z,size] of [[-38.0,-65.5,0.75],[-20.8,-63.0,0.9],[-54.8,-73.2,0.85],[-22.0,-73.5,0.85],[-38.0,-74.0,0.9]]) {
        model('palm',x,0,z,Math.round(x+z),size);
        block(x,z,0.55,0.55,'palm');
        foliage(x+0.3,z,0.72*size);
      }
      flowerStrip(-34.0,-57.6,2,0,0.6);
      flowerStrip(lx-7.65,-57.6,2,0,0.6);
    }

    // Site-specific shapes use the same instance colours, materials and precompile
    // pass as the unit shapes. Water shares the pool's non-instanced shader too.
    function siteShape(shape,mat,geometry,cast=false) {
      const batch={shape,mat,geometry,matrices:[],colors:[],noShadow:!cast};
      batches.set(shape+':'+mat,batch);
      return (x=0,y=0,z=0,w=1,h=1,d=1,yaw=0,color=0xffffff)=>{
        mesh(shape,mat,x,y,z,w,h,d,yaw);
        batch.colors.push(new T.Color(color));
      };
    }
    function surface(pos,indices,colors) {
      const g=new T.BufferGeometry(), uv=[];
      // Pool UV density and direction before the shared 7 × 4 normal-map repeat.
      for(let i=0;i<pos.length;i+=3) uv.push(pos[i]/22,-pos[i+2]/11);
      g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
      g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
      if(colors) g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
      g.setIndex(indices);
      g.computeVertexNormals();
      return g;
    }

    function lagoon() {
      let seed=728;
      const rnd=()=>((seed=seed*16807%2147483647)-1)/2147483646;
      // Clockwise in plan, with a shallow inlet between the two northern coves.
      // All rings share the same samples, including the buried edge under the jetty.
      const curve=new T.CatmullRomCurve3([
        [7.75,-65],[8.55,-69.1],[12.7,-72.1],[17.8,-70.4],[22.9,-72.05],
        [26.35,-69.8],[27.15,-66.55],[25.05,-63.15],[24.15,-60.3],
        [21.2,-59.15],[17,-58.92],[13.6,-59.4],[10,-60.35],[8.95,-63]
      ].map(([x,z])=>new T.Vector3(x,0,z)),true);
      const n=112, shore=curve.getSpacedPoints(n).slice(0,n);
      const GROUPS=[[9,0.5],[25,1],[34,0.75],[44,1],[50,0.65],[64,0.9],[72,1],[79,0.65],[95,0.85],[106,0.55]];
      const bed=[], colors=[], faces=[], water=[], fan=[];
      // Stage 2C: the main boulder of each group casts a shadow; the smaller stones
      // beside and between them (same geometry and material) do not.
      const rockGeometry=new T.IcosahedronGeometry(1);
      const rock=siteShape('bankRock','stoneDark',rockGeometry,true);
      const stone=siteShape('bankStone','stoneDark',rockGeometry);
      const reed=siteShape('rushes','famBloom',rushGeometry());
      const pad=siteShape('lily','famBloom',lilyGeometry());
      const gaps=(x,z)=>(z<-71.5 && x>11.6 && x<13.3) || (x>26.4 && z>-67.4 && z<-65.9);
      const vertex=(x,y,z,c)=>{bed.push(x,y,z); colors.push(...new T.Color(c).toArray());};
      vertex(17,0.045,-65.5,0x04252b);
      water.push(17,0.105,-65.5);
      for(let i=0;i<n;i++) {
        const {x,z}=shore[i], {x:tx,z:tz}=curve.getTangentAt(i/n);
        const gap=gaps(x,z), w=0.14+rnd()*0.12, crest=gap?0.122:0.145+rnd()*0.045;
        // Opaque sand grades into deep teal. The bank rises through the water,
        // then slopes down through the uncut lawn, including in both reed beds.
        vertex(17+(x-17)*0.68,0.045,-65.5+(z+65.5)*0.68,0x09353c);
        vertex(x-tz*0.22,0.045,z+tx*0.22,0xc4b889);
        vertex(x-tz*0.05,crest,z+tx*0.05,gap?0x645941:0x9e9176);
        vertex(x+tz*w,-0.02,z-tx*w,gap?0x544935:0x84745c);
        water.push(x,0.105,z);
        const j=(i+1)%n, a=1+i*4,b=1+j*4;
        faces.push(0,b,a);
        fan.push(0,j+1,i+1);
        for(let k=0;k<3;k++) faces.push(a+k,b+k,b+k+1,a+k,b+k+1,a+k+1);

        if(z>-60 && x>15.9 && x<18.1) continue;
        // Boulder groups of different weights (sample, strength), small stones in
        // between and short open stretches of bank. Low on the villa (west) side.
        let g=0;
        for(const [c,k] of GROUPS) {
          const d=Math.min(Math.abs(i-c),n-Math.abs(i-c));
          g=Math.max(g,k*Math.exp(-((d/2.1)**2)));
        }
        const yaw=Math.atan2(-tz,tx)/rad, tone=[0xfff6dc,0xc8c5be,0xe1d2b4,0xffedd3,0xd8cbb8][i%5];
        const at=(o,y,w,h,d,turn,c,big=false)=>(big?rock:stone)(x+tz*o,y,z-tx*o,w,h,d,yaw+turn,c);
        if(!gap && g>0.28) {
          const s=g*(0.75+0.25*rnd());
          at(0.04+0.08*rnd(),0.04,0.26+0.5*s,0.1+0.32*s,0.2+0.32*s,rnd()*40-20,tone,true);
          if(rnd()<0.75) at(0.3+0.06*rnd(),0.03,0.16+0.2*s,0.08+0.12*s,0.15+0.14*s,35+rnd()*40,0xd1c1af);
          if(g>0.6 && rnd()<0.5) at(-0.3,0.05,0.2+0.18*rnd(),0.09+0.06*rnd(),0.18,rnd()*90,0xb9b2a6);
        } else if(!gap && rnd()<0.55) {
          at(rnd()*0.12,0.04,0.15+rnd()*0.15,0.07+rnd()*0.06,0.12+rnd()*0.1,rnd()*60,tone);
        }
        const group=g>0.5;
        if(gap || (group && i%3===1) || (x<9 && z<-67 && i%2)) {
          for(let k=0;k<(gap?4:2);k++) {
            const r=0.28*rnd()+0.1, h=0.48+rnd()*0.6;
            reed(x-tz*r+tx*(rnd()-0.5),0.04,z+tx*r+tz*(rnd()-0.5),
              h,h,h,rnd()*360,[0x638033,0x91a43a,0x476b31][k%3]);
          }
        }
      }
      siteShape('lagoonBed','famMatte',surface(bed,faces,colors))();

      for(const [cx,cz,count] of [[11.7,-69.3,17],[24.6,-66.2,13],[22.7,-61.4,8]]) {
        for(let i=0;i<count;i++) {
          const t=i*2.4,r=0.37*Math.sqrt(i),size=0.14+rnd()*0.12;
          const x=cx+r*Math.sin(t),z=cz+r*Math.cos(t)*0.78;
          pad(x,0.124+i%3*0.007,z,size,size,size,rnd()*360,[0x487735,0x68953b,0x87a746][i%3]);
          if(i%5===1) {
            ball('flowerPink',x,0.163,z,0.125,1.9);
            ball('flowerWhite',x,0.188,z,0.084,1.8);
            ball('flowerGold',x,0.207,z,0.04);
          }
        }
      }
      lagoonPath();
      lagoonDeck();
      lagoonBlocks();
      return {pos:water,idx:fan};
    }

    // Stage 2B: the Lagoon Villa's lagoon and the Garden Villa's private garden. Both
    // water surfaces form one mesh with the pool's own material (one program, one call),
    // and their furniture shares this zone's merged timber and fabric meshes.
    function villaGardens() {
      const water=lagoon();
      privateGarden(water);
      siteShape('villaWater','water',surface(water.pos,water.idx))();
    }

    function lagoonPath() {
      const path=new T.CubicBezierCurve3(new T.Vector3(4.5,0,-55),new T.Vector3(10,0,-55),
        new T.Vector3(17,0,-54.8),new T.Vector3(17,0,-58.05));
      const pos=[], faces=[], steps=48, top=0.0515;
      let prev;
      for(let i=0;i<=steps;i++) {
        const t=i/steps, {x,z}=path.getPoint(t), v=path.getTangent(t);
        const w=1+0.6*Math.max(0,1-t*4)**2;
        const edges=sides.map(s=>[x-s*v.z*w,z+s*v.x*w]);
        for(const [px,pz] of edges) pos.push(px,top,pz,px,-0.005,pz);
        if(i) {
          const a=i*4;
          faces.push(a-4,a-2,a,a,a-2,a+2, a-4,a,a+1,a-4,a+1,a-3, a-2,a-1,a+3,a-2,a+3,a+2);
          // Short overlapping floor strips follow the bend without one large
          // rotated bounding box raising the lawn inside the curve.
          walk(prev[0][0],edges[1][0],edges[0][1],prev[1][1],top);
        }
        prev=edges;
        if(i>2 && i%2===1 && i<46) {
          for(const s of sides) {
            if(s<0 && i>34) continue;
            const d=w+0.51+0.1*Math.sin(i);
            const px=x-s*v.z*d,pz=z+s*v.x*d;
            mesh('shrubLow',i%4===1?'shrubDark':'shrubLime',px,0.14,pz,0.55,0.37,0.49,i*71);
            if(i%6===3) foliage(px,pz,s>0?0.55:0.42);
            else for(let k=0;k<4;k++) ball(s>0?'flowerCoral':'flowerWhite',
              px+0.22*Math.cos(k*2.4),0.404+0.04*Math.sin(k),pz+0.18*Math.sin(k*2.4),0.084);
          }
        }
      }
      siteShape('lagoonWalk','paving',surface(pos,faces))();
      span('stone',15.95,18.05,0.0875,0.175,-58.55,-58.05);
      walk(15.95,18.05,-58.55,-58.05,0.175);
    }

    function lagoonDeck() {
      const left=13.35,right=20.65,north=-64.95,south=-59.95;
      // Timber starts at the wet bank. Dark bearers and inset piles below the fascia.
      for(const [x0,x1,z0,z1] of [[16,18,south,-58.55],[left,right,north,south]]) {
        span('deckWood',x0,x1,0.26,0.08,z0,z1);
        span('woodDark',x0+0.03,x1-0.03,0.175,0.09,z0+0.03,z1-0.03);
        walk(x0,x1,z0,z1,0.3);
      }
      function post(x,z,lit) {
        box('railPost',x,0.57,z,0.075,1.08,0.075);
        box('rail',x,1.115,z,0.095,0.025,0.095);
        if(lit) {
          box('lantern',x,1.22,z,0.14,0.19,0.14);
          box('woodDark',x,1.33,z,0.18,0.04,0.18);
        }
      }
      function rail(x0,z0,x1,z1) {
        for(const y of [0.66,1.03]) beam('rail',[x0,y,z0],[x1,y,z1],0.022,0.022);
        block((x0+x1)/2,(z0+z1)/2,Math.abs(x1-x0)+0.08,Math.abs(z1-z0)+0.08,'jetty');
      }
      rail(left,north,right,north);
      for(let i=1;i<4;i++) post(left+i*(right-left)/4,north,false);
      for(const s of sides) {
        const edge=s<0?left:right;
        for(let i=0;i<=3;i++) post(edge,north+i*5/3,i===3);
        post(17+s,south,false);
        post(17+s,-58.55,true);
        rail(edge,north,edge,south);
        rail(edge,south,17+s,south);
        rail(17+s,south,17+s,-58.55);
        const x=17+s*1.95;
        furn('lounger',x,0.3,-62.45,180);
        block(x,-62.45,0.71,1.95,'lounger');
      }
      furn(['cafeTable',0.29,0.5],17,0.3,-62.45,0,{mats:{top:'teak',base:'teak'}});
      block(17,-62.45,0.58,0.58,'table');
    }

    function lagoonBlocks() {
      // Twelve overlapping boxes, fitted offline to the water outline: every point of
      // open water lies within 0.32 m of a box (inside the 0.38 m guest radius), and no
      // box reaches more than 0.48 m past the water's edge, i.e. into the stone rim.
      // The platform and gangway stay clear; their rails close them over the water.
      for (const [x0,x1,z0,z1] of [
        [8,26.9,-69.1,-64.95],[9.4,26.1,-70.8,-64.95],[10.8,15.3,-71.8,-64.95],[20.4,24.8,-71.8,-64.95],
        [8,13.35,-69.1,-63.6],[9.1,13.35,-70.5,-60.9],[9.7,13.35,-71,-60],[11.3,16,-59.95,-59.3],
        [18,23.2,-59.95,-59.2],[20.65,24.5,-71.9,-60],[20.65,25.2,-71.5,-61.9],[20.65,26.3,-70.6,-64.2]
      ]) block((x0+x1)/2,(z0+z1)/2,+(x1-x0).toFixed(3),+(z1-z0).toFixed(3),'lagoon');
    }

    /*
     * Garden Villa's private garden on the former Lagoon Villa plot. All of it stands on
     * the uncut lawn: a stone-paved terrace (top 0.06 m) with a raised stone plunge pool
     * (6 x 3 m of water at 0.40 m, coping at 0.50 m), two loungers facing the pool under
     * a parasol, and a timber pergola deck (0.12 m) with a daybed. Clear walking widths
     * round the pool: 1.28 m to the loungers' feet, 1.31 m to the pergola deck, 1.36 m
     * and 1.86 m to the terrace edges. Stepping stones lead from the villa walk; a slatted
     * screen and layered planting face the walk. The hedges and three palms are unchanged.
     */
    function privateGarden(water) {
      const px=-47.5, pz=-66, hw=3, hd=1.5;
      box('deck',-47.25,0.03,-64.3,10.1,0.06,10.2);            // x -52.3..-42.2, z -69.4..-59.2
      for (const s of sides) {
        box('stone',px,0.25,pz+s*(hd+0.2),2*hw+0.8,0.38,0.4);   // walls 0.06..0.44
        box('stone',px+s*(hw+0.2),0.25,pz,0.4,0.38,2*hd);
        box('stone',px,0.47,pz+s*(hd+0.21),2*hw+0.88,0.06,0.44); // coping with a drip edge
        box('stone',px+s*(hw+0.21),0.47,pz,0.44,0.06,2*hd);
        for (const t of sides) {                                // lanterns on the corners
          box('lantern',px+s*(hw+0.22),0.6,pz+t*(hd+0.22),0.17,0.2,0.17);
          box('woodDark',px+s*(hw+0.22),0.715,pz+t*(hd+0.22),0.21,0.03,0.21);
        }
      }
      box('poolTile',px,0.08,pz,2*hw,0.04,2*hd);
      const base=water.pos.length/3, ex=hw+0.02, ez=hd+0.02;
      water.pos.push(px-ex,0.4,pz-ez, px+ex,0.4,pz-ez, px+ex,0.4,pz+ez, px-ex,0.4,pz+ez);
      water.idx.push(base,base+2,base+1, base,base+3,base+2);
      block(px,pz,2*hw+0.88,2*hd+0.88,'pool');

      // Loungers face the pool (heads to the south) either side of the parasol.
      for (const s of sides) {
        furn('lounger',px+s*1.9,0.06,-61.8,180);
        block(px+s*1.9,-61.8,0.71,1.95,'lounger');
      }
      model('umbrella',px,0.06,-61.3);
      block(px,-61.3,0.4,0.4,'umbrella');

      // Pergola: four posts on a timber deck, beams and open rafters, a pendant lantern.
      const [x0,x1,z0,z1]=[-51.75,-45.25,-73.45,-69.25], cx=(x0+x1)/2, cz=(z0+z1)/2;
      box('deckWood',cx,0.06,cz,x1-x0,0.12,z1-z0);
      for (const z of [z0+0.3,z1-0.3]) {
        for (const x of [x0+0.3,x1-0.3]) solid('wood',x,1.42,z,0.15,2.6,0.15,'post');
        box('woodDark',cx,2.83,z,6.9,0.22,0.12);
      }
      for (let i=0;i<13;i++) box('woodLight',x0+0.1+i*0.525,3.0,cz,0.06,0.12,4.4);
      box('metalDark',cx,2.6,cz-0.25,0.02,0.44,0.02);
      box('lantern',cx,2.24,cz-0.25,0.24,0.3,0.24);
      box('woodDark',cx,2.405,cz-0.25,0.3,0.04,0.3);
      furn('daybed',cx,0.12,-71.6);
      block(cx,-71.6,2.0,1.4,'bed');

      // Stepping stones from the west end of the villa walk to the terrace's corner,
      // with two low lanterns on the outside of the bend.
      const route=new T.CatmullRomCurve3([[-36.9,-55.05],[-38.9,-55.45],[-40.45,-56.75],
        [-41.15,-58.55],[-42.05,-59.95]].map(([x,z])=>new T.Vector3(x,0,z)));
      const stones=11;
      for (let i=0;i<stones;i++) {
        const t=i/(stones-1), {x,z}=route.getPointAt(t), v=route.getTangentAt(t);
        box('stone',x,0.02,z,0.66-0.08*(i%2),0.04,0.46+0.05*(i%3),Math.atan2(v.x,v.z)/rad+(i%3-1)*7);
      }
      for (const t of [0.28,0.78]) {
        const {x,z}=route.getPointAt(t), v=route.getTangentAt(t), lx=x+v.z*1.05, lz=z-v.x*1.05;
        box('woodDark',lx,0.35,lz,0.1,0.7,0.1);
        box('lantern',lx,0.8,lz,0.16,0.2,0.16);
        box('woodDark',lx,0.915,lz,0.2,0.03,0.2);
        block(lx,lz,0.25,0.25,'lantern');
      }

      // Slatted privacy screen along the walk side, planted on both faces.
      screen('wood',[-52.3,-58.05],[-42.7,-58.05],0,1.45,{frame:{mat:'woodDark',size:[0.09,0.1]},
        panels:4,spacing:0.125,size:[0.09,0.05],index:'members',collide:true});
      box('mulch',-47.5,0.018,-57.3,10.2,0.035,0.95);
      const TONE=['shrubDark','shrubLime','shrub','shrubBronze'];
      const plant=(x,z,i,size=0.5,bloom=null)=>{
        if (i%2) { foliage(x,z,size); return; }
        mesh('shrubLow',TONE[i%4===0?(i/4)%4:1],x,0.13,z,0.55,0.36,0.5,i*67);
        if (bloom) for (let k=0;k<3;k++) ball(bloom,x+0.2*Math.cos(k*2.1+i),0.38+0.03*k,z+0.16*Math.sin(k*2.1+i),0.08);
      };
      for (let i=0;i<14;i++) plant(-52.1+i*0.72,-57.3+0.12*Math.sin(i*1.7),i,0.56,i%4===2?'flowerMagenta':'flowerWhite');
      for (let i=0;i<9;i++) plant(-51.8+i*1.1,-58.62,i+1,0.4);
      for (let i=0;i<7;i++) plant(-41.5+0.15*Math.sin(i),-61.6-i*1.05,i,0.5,i%4===0?'flowerCoral':null);
      for (let i=0;i<8;i++) plant(-54.45,-59.6-i*1.55,i+1,0.55);
      for (const [x,z,i] of [[-44.2,-70.4,0],[-43.2,-71.3,1],[-44.0,-72.5,2],[-42.9,-72.9,3]]) plant(x,z,i,0.52,'flowerGold');
    }
    /*
     * Stage G4: the Conference Centre's contemporary civic envelope (from conference()).
     *  - Roof: a 25-degree standing-seam hip (was 17 degrees) over 28 x 20 m, its eaves
     *    1.65 m beyond the fins at the sides and rear, lined in timber over exposed
     *    glulam outriggers that continue the facade fins, with a dark metal fascia.
     *  - Lantern: the light well (x 31..45, z -42.5..-36.5) rises through the steeper
     *    roof to a taller clerestory, 1.3 m of glass between metal fins, under a
     *    floating flat roof with 1 m overhangs, a timber soffit and a metal fascia.
     *  - Porte-cochere: the flat entrance canopy becomes a floating plane at 5.75 m on
     *    the two existing column positions (their colliders unchanged): square timber
     *    shafts on stone plinths with metal shoes and nodes, steel Y-arms to a glulam
     *    beam, exposed joists, a slatted soffit and a deep slat-faced lintel carrying the sign.
     *  - Facades: metal fins on the front glazing under a timber brise-soleil, a timber
     *    entrance portal and a slatted head band; metal-edged side and rear fins over a
     *    taller stone base with a dark coping; a stone-clad bay on the rear, behind the stage.
     *  - Interior: glulam beams under the slatted ceiling, two of them framing the light
     *    well, and slatted timber linings on the hall's side walls.
     * No new walking colliders: outside, everything new stays within ~0.12 m of the
     * existing wall colliders, inside a column's collider, or above 3.6 m.
     */
    function conferenceShell(cx,cz) {
      const well=[31,45,-42.5,-36.5], tP=Math.tan(25*rad);
      // Main roof: x 24..52, z -49.3..-29.3. The 5.5 m inset keeps a flat top round the
      // light well; the roof stays one 'hip' instance (its bounding box 4.98..7.69 m).
      const rz=-39.3, rw=28, rd=20, rs=5.5, re=0.14, rh=re+rs*tP, top=4.98+rh;
      const X0=cx-rw/2, X1=cx+rw/2, Z0=rz-rd/2, Z1=rz+rd/2;
      roof('seamRoof',cx,4.98,rz,rw,rd,rh,{inset:rs,eave:re,hole:[well[0]-cx,well[1]-cx,well[2]-rz,well[3]-rz],
        caps:'roofRidge',capSize:[.2,.08]});
      for (const s of sides) {
        box('metalDark',cx+s*(rw/2+0.02),5.06,rz,0.04,0.2,rd+0.08);
        box('metalDark',cx,5.06,rz+s*(rd/2+0.02),rw,0.2,0.04);
      }
      // Timber soffit round the eaves (the deck rim, x 25.5..50.5, z -47.4..-29.6, is
      // the wall plate), and glulam outriggers on the fin lines of the sides and rear.
      const lin=(x0,x1,z0,z1)=>mesh('trim','ceilingWood',(x0+x1)/2,4.965,(z0+z1)/2,x1-x0,0.03,z1-z0,0,0,0,null,false);
      lin(X0+0.03,25.5,Z0+0.03,Z1-0.03); lin(50.5,X1-0.03,Z0+0.03,Z1-0.03);
      lin(25.5,50.5,Z0+0.03,-47.4); lin(25.5,50.5,-29.6,Z1-0.03);
      for (const s of sides) for (let i=0;i<12;i++) box('woodDark',cx+s*12.93,4.76,-46.3+i*1.42,1.74,0.38,0.16);
      for (let i=0;i<16;i++) box('woodDark',26.6+i*1.52,4.76,-48.18,0.16,0.38,1.84);
      // Lantern: the well's plaster lining rises to the roof's flat top; a metal curb,
      // the clerestory glass with transoms and fins, and a floating flat roof. Above
      // 7 m the parts are not indexed, so a hidden proxy gives the camera and drone
      // the lantern's volume.
      const gy0=top+0.1, gy1=gy0+1.3, ly=gy1+0.04, gm=(gy0+gy1)/2, gh=gy1-gy0;
      for (const s of sides) {
        const zE=s>0 ? well[3] : well[2], xE=s>0 ? well[1] : well[0];
        box('wellPlaster',38,(4.77+top)/2,zE-s*0.05,14,top-4.77,0.1);
        box('wellPlaster',xE-s*0.05,(4.77+top)/2,-39.5,0.1,top-4.77,6);
        box('metalDark',38,top+0.05,zE,14.2,0.1,0.16);
        box('metalDark',xE,top+0.05,-39.5,0.16,0.1,6.2);
        box('glass',38,gm,zE,14,gh,0.06);
        box('glass',xE,gm,-39.5,0.06,gh,6);
        for (const y of [gy0+0.04,gy1-0.04]) {
          box('metalDark',38,y,zE,14.08,0.08,0.1);
          box('metalDark',xE,y,-39.5,0.1,0.08,6.08);
        }
      }
      for (let i=0;i<=10;i++) for (const z of [well[2],well[3]]) box('metalDark',31+i*1.4,gm,z,0.06,gh,0.26);
      for (let i=1;i<5;i++) for (const x of [well[0],well[1]]) box('metalDark',x,gm,-42.5+i*1.2,0.26,gh,0.06);
      box('skylight',38,ly-0.05,-39.5,13.9,0.04,5.9);   // diffuser (lit by the clerestory)
      mesh('trim','ceilingWood',38,ly-0.015,-39.5,15.96,0.03,7.96,0,0,0,null,false);
      box('seamRoof',38,ly+0.125,-39.5,16,0.25,8);
      for (const s of sides) {
        box('metalDark',38,ly+0.12,-39.5+s*4.02,16.08,0.32,0.04);
        box('metalDark',38+s*8.02,ly+0.12,-39.5,0.04,0.32,8);
      }
      indexBox('metalDark',38,(6.95+ly+0.28)/2,-39.5,16.1,ly+0.28-6.95,8.1);
      // Porte-cochere on the two existing column positions.
      for (const x of [31.0,45.0]) {
        block(x,-25.2,0.65,0.65,'column');
        box('stoneDark',x,0.25,-25.2,0.6,0.5,0.6);
        box('metalDark',x,0.56,-25.2,0.44,0.12,0.44);
        box('woodLight',x,2.06,-25.2,0.34,2.88,0.34);
        box('metalDark',x,3.62,-25.2,0.44,0.24,0.44);
        box('metalDark',x,4.47,-25.2,0.16,1.46,0.16);
        for (const s of sides) beam('metalDark',[x+s*0.12,3.66,-25.2],[x+s*2.3,5.2,-25.2],0.16,0.16);
      }
      box('woodDark',cx,5.45,-25.2,21.8,0.5,0.3);                       // glulam beam
      for (let k=0;k<=10;k++) box('woodDark',28+2*k,5.59,-26.5,0.12,0.26,6.0);   // joists
      box('slats',cx,5.735,-26.5,21.96,0.03,6.16);                      // soffit
      box('seamRoof',cx,5.875,-26.5,22,0.25,6.2);                       // x 27..49, z -29.6..-23.4
      box('metalDark',cx,5.35,-23.45,22.08,1.3,0.1);                    // front lintel, 4.7..6.0
      box('slats',cx,5.35,-23.392,21.9,1.12,0.016);                     // its slatted face
      box('gold',cx,4.715,-23.45,22.1,0.03,0.12);
      for (const s of sides) box('metalDark',cx+s*11.02,5.825,-26.55,0.04,0.35,6.1);
      box('metalDark',cx,5.825,-29.62,22.08,0.35,0.04);
      for (const x of [29,33,43,47]) downlight(x,5.715,-27.3,0.052,3.4,-27.3,0,0.8);
      // Canopy sign at the artwork's true 5.12:1 proportion, on the lintel (G4: it was
      // on the old canopy's fascia, 0.6 m further out and 0.5 m lower).
      box('signBoard',cx,5.35,-23.36,6.5,1.32,0.06);
      signFrame(cx,5.35,-23.36,6.5,1.32,0.06);
      sign('signConference',cx,5.35,-23.32,6.15,1.2);
      // Front: a slatted head band, a metal band under the eave, a timber entrance portal
      // and a timber brise-soleil over the upper glass of both bays.
      box('slats',cx,4.1,-29.825,24.0,1.0,0.02);
      box('metalDark',cx,4.79,-29.82,25.0,0.38,0.06);
      for (const x of [35.0,41.0]) box('woodDark',x,1.935,-30.0,0.14,3.33,0.36);
      box('woodDark',cx,3.54,-30.0,6.14,0.12,0.36);
      for (const [x0,x1] of [[26.2,34.9],[41.1,49.8]]) {
        screen('wood',[x0,-29.77],[x1,-29.77],2.9,3.6,{type:'louvres',tilt:35,spacing:0.17,size:[0.12,0.025],
          frame:{mat:'metalDark',size:[0.04,0.05]},index:'members'});
      }
      // Side and rear fins edged in metal; the rear's central bay (x 32.75..43.25,
      // behind the stage) is stone-clad with two dark reveals.
      for (const s of sides) for (let i=0;i<12;i++) box('metalDark',cx+s*12.365,2.55,-46.3+i*1.42,0.03,3.3,0.14);
      for (let i=0;i<16;i++) if (i<5 || i>10) box('metalDark',26.6+i*1.52,2.55,-47.585,0.14,3.3,0.03);
      box('stone',38,2.755,-47.32,10.36,2.99,0.1);
      for (const y of [2.26,3.26]) box('stoneDark',38,y,-47.38,10.36,0.04,0.02);
      // Hall: glulam beams under the slatted ceiling (underside 4.21 m), two framing the
      // light well with trimmers at its ends; slatted linings on the side walls.
      for (const z of [-42.65,-36.35,-34.0,-31.3]) box('woodDark',cx,4.42,z,23.6,0.42,0.3);
      for (const x of [30.85,45.15]) box('woodDark',x,4.42,-39.5,0.3,0.42,5.7);
      for (const s of sides) box('slats',cx+s*11.735,2.45,-41.55,0.03,4.36,10.8);
    }
    function conference() {
      const cx=38, cz=-38.5;
      box('path',38,0.023,-12.875,4.0,0.06,16.75);   // ends at the paving (z -21.25)
      box('paving',38,0.024,-24.5,20,0.055,6.5);
      box('stone',cx,0.11,cz,24.8,0.22,17.6);
      box('carpet',cx,0.245,-41.5,23.4,0.05,11.0);
      box('marble',cx,0.245,-33.0,23.4,0.05,6.0);
      solid('plaster',cx,2.4,-47.1,24.2,4.4,0.3,'wall');
      for (const s of sides) solid('plaster',cx+s*11.9,2.4,cz,0.3,4.4,17.0,'wall');
      // Side and rear elevations: stone plinth, a rhythm of vertical timber fins with
      // tall slot windows between them, and a timber cornice under the eaves.
      // G4: the stone base rises to 1.2 m under a dark coping.
      for (const s of sides) {
        const xo=cx+s*12.1;
        box('stone',xo,0.65,cz,0.12,1.1,17.2);
        box('stoneDark',xo+s*0.02,1.23,cz,0.18,0.06,17.3);
        box('woodDark',cx+s*12.15,4.35,cz,0.3,0.2,17.6);
        for (let i=0;i<12;i++) {
          const z=-46.3+i*1.42;
          box('woodDark',cx+s*12.2,2.55,z,0.3,3.3,0.14);
          if (i<11) box('glassDark',cx+s*12.07,2.6,z+0.71,0.03,2.2,0.86);
        }
        block(cx+s*12.15,cz,0.6,17.4,'wall');
      }
      box('stone',cx,0.65,-47.31,24.6,1.1,0.12);
      box('stoneDark',cx,1.23,-47.33,24.7,0.06,0.18);
      box('woodDark',cx,4.35,-47.36,24.9,0.2,0.3);
      // G4: fins 5..10 and their slots give way to the stone-clad central bay.
      for (let i=0;i<16;i++) {
        const x=26.6+i*1.52;
        if (i<5 || i>10) box('woodDark',x,2.55,-47.42,0.14,3.3,0.3);
        if (i<4 || (i>10 && i<15)) box('glassDark',x+0.76,2.6,-47.28,0.94,2.2,0.03);
      }
      block(cx,-47.35,24.9,0.6,'wall');
      for (const [x,w] of [[30.55,8.9],[45.45,8.9]]) {
        solid('stone',x,0.55,-30.0,w,0.9,0.34,'wall');
        box('glass',x,2.35,-30.0,w-0.25,2.9,0.08);
        // G4: metal fins at twice the old mullions' rhythm, inside the wall's collider.
        for (let i=0;i<11;i++) box('metalDark',x-w/2+0.5+i*(w-1)/10,2.35,-30.0,0.07,2.95,0.32);
      }
      box('plaster',cx,4.1,-30.0,24.0,1.0,0.32);
      for (const [x,w] of [[29.65,7.1],[46.35,7.1]]) {
        solid('plaster',x,2.15,-36.0,w,3.9,0.28,'wall');
        for (let i=0;i<5;i++) box('woodLight',x-w/2+0.6+i*(w-1.2)/4,2.1,-35.82,0.14,3.2,0.08);
      }
      for (const x of [33.2,42.8]) box('woodDark',x,2.0,-36.0,0.22,3.8,0.32);
      // The light well (x 31..45, z -42.5..-36.5) runs through the ceiling and the roof,
      // lined in plaster, so daylight reaches the seating. G4: the ceiling is slatted
      // timber; roof, lantern, entrance canopy and sign are in conferenceShell().
      const well=[31,45,-42.5,-36.5];
      for (const [x0,x1,z0,z1] of [[25.7,50.3,-47.2,well[2]],[25.7,50.3,well[3],-29.8],[25.7,well[0],well[2],well[3]],[well[1],50.3,well[2],well[3]]]) {
        span('slats',x0,x1,4.7,0.14,z0,z1);
      }
      // Eave plate and brass reveal framed around the light well (v4.9: they were
      // full slabs that capped the well, so it read as a dark timber ceiling).
      // Both stop 1 cm short of the opening so their faces are not flush with the ceiling's.
      const rim=[well[0]-0.01,well[1]+0.01,well[2]-0.01,well[3]+0.01];
      for (const [m,y,h,ex,ez] of [['woodDark',4.85,0.25,12.5,8.9],['gold',4.95,0.06,12.525,8.925]]) {
        const X0=cx-ex, X1=cx+ex, Z0=cz-ez, Z1=cz+ez;
        for (const [x0,x1,z0,z1] of [[X0,X1,Z0,rim[2]],[X0,X1,rim[3],Z1],[X0,rim[0],rim[2],rim[3]],[rim[1],X1,rim[2],rim[3]]]) span(m,x0,x1,y,h,z0,z1);
      }
      conferenceShell(cx,cz);
      // Foyer: welcome desk (fluted front, marble top at 1.465 m), lounge corner with
      // armchairs, a side table and a refreshment console on the partition.
      furn(['counter',4.6,0.8,1.195],31.0,0.27,-33.5,180);
      block(31.0,-33.5,4.6,0.8,'desk');
      box('metalDark',31.7,1.575,-33.6,0.08,0.22,0.18);
      box('screen',31.7,1.84,-33.6,0.65,0.4,0.06);
      furn('orchid',29.4,1.465,-33.4);
      furn('confChair',31.0,0.27,-34.4,180,{mats:{shell:'leather'}});
      sign('artHaven',26.28,2.5,-33.5,2.0,2.5,90);
      box('rugTeal',45.0,0.275,-33.0,4.0,0.02,3.0);
      for (const x of [43.6,46.4]) {
        furn('armchair',x,0.27,-33.0,180,{mats:{upholstery:'fabricTeal',pillow:'fabricGold'}});
        block(x,-33.0,0.85,0.85,'chair');
      }
      furn(['cafeTable',0.3,0.55],45.0,0.27,-33.1);
      block(45.0,-33.1,0.6,0.6,'table');
      furn(['desk',1.6,0.45],46.3,0.27,-35.52,180);
      block(46.3,-35.52,1.6,0.45,'cabinet');
      furn('vase',45.75,1.03,-35.55);
      furn('coffeeMachine',46.6,1.03,-35.5,180);
      // Stage (2.6 m deep): boarded top, a light strip under the nosing, side steps.
      solid('woodDark',38,0.55,-45.7,14.0,0.6,2.6,'stage');
      box('deckWood',38,0.89,-45.7,14.2,0.07,2.7);
      box('gold',38,0.87,-44.34,14.2,0.03,0.04);
      box('lampCool',38,0.8,-44.36,13.9,0.025,0.02);
      for (const [x,top] of [[45.25,0.71],[45.65,0.49]]) box('deckWood',x,(top+0.27)/2,-45.7,0.4,top-0.27,1.0);
      block(45.45,-45.7,0.8,1.0,'step');
      // 12:5 artwork, with a 7 cm surround and 12.25 cm clear to deck and beam.
      // Board and side panels sit against the rear wall (inside face z = -46.95).
      const screenY=(0.925+4.21)/2;
      box('signBoard',cx,screenY,-46.91,7.1,3.04,0.08);
      sign('signPresentation',cx,screenY,-46.864,6.96,2.9);
      for (const s of sides) box('slats',cx+s*5.25,screenY,-46.93,3,3.04,0.04);
      furn('lectern',32.8,0.925,-45.35,180);
      block(32.8,-45.35,0.7,0.6,'lectern');
      // 32 seats in four rows of training desks (rows moved 0.5 m back to clear the
      // stage), each place with a notepad, pen and water glass.
      for (const z of [-37.7,-39.5,-41.3,-43.1]) {
        for (let i=0;i<8;i++) chair(30.5+i*2.14,0.27,z,0,'fabricTeal','metalDark');
        furn(['confDesk',15.8,0.55],38,0.27,z-0.68);
        furn(['confSettings',8,2.14],38,1.03,z-0.68);
        block(38,z-0.35,16.2,1.35,'desk');
      }
      for (const x of [27.5,48.5]) for (const z of [-31.5,-26.6]) planter(x,z);
      // Light strips either side of the light well.
      for (const z of [-33.0,-44.8]) box('lampCool',38,4.58,z,12,0.08,0.65);
      infoBoard('conference',42.8,0.06,-23.0,0);
      flowerStrip(29.5,-22.8,5,0,0.65,0.052);
      flowerStrip(46.5,-22.8,5,0,0.65,0.052);
      light(cx,3.6,-38.5,28,'#ffe6bd');
      // v4.9.6: air conditioning on both side walls of the hall (ceiling 4.21 m).
      airCon(26.25,3.35,-41.5,-90,0.27);
      airCon(49.75,3.35,-41.5,90,0.27);
    }
    /*
     * Stage G5: the Fitness & Wellness Centre as a contemporary tropical wellness
     * pavilion (from fitness()).
     *  - Roof: one mono-pitch standing-seam plane (shed()), 8.5 degrees, rising towards
     *    the wellness garden from 4.7 m at the rear eave to 7.2 m at its front edge,
     *    3.2 m beyond the glazing, with a metal fascia. Under it: a timber soffit lining
     *    inside and out, exposed rafters on the old pergola's 2.2 m rhythm, a glulam
     *    edge beam on twin timber posts (the two existing post colliders), and raking
     *    struts from the front piers.
     *  - Clerestory: glazing and a ventilation louvre band over the front wall, side
     *    clerestories rising with the roof under a raked head beam.
     *  - Elevations: stone pier bays on all four faces (L-shaped at the corners), with
     *    vertical timber fins between them, rising to the roof on the sides.
     *  - Yoga veranda: the west wall's two front bays open over the studio floor behind
     *    a stone sill, a glass balustrade and a timber rail (the wall's collider stays
     *    exactly as before), under a suspended slatted timber canopy.
     * No new walking colliders: outside, everything new stays within ~0.12 m of the
     * existing wall colliders, inside a post's collider, or above 2.6 m clear.
     */
    function fitnessShell(cx,cz) {
      const P=8.5, tp=Math.tan(P*rad), zR=-43.4, zF=-26.6, zm=(zR+zF)/2, xW=-48.4, xE=-23.9;
      const U=z=>4.9+(z+42.1)*tp;             // roof underside (4.9 m over the rear wall)
      shed({x:(xW+xE)/2,z:zm,w:xE-xW,d:zF-zR,low:U(zR),pitch:P,thickness:0.25,mat:'seamRoof',soffit:'ceilingWood',
        fascia:{mat:'metalDark',h:0.34,shape:'box'}});
      // Rafters (in the roof's indexed volume) from the rear eave to the edge beam, and
      // a wall plate on the rear wall's clerestory.
      for (let i=0;i<10;i++) {
        const x=-46.0+i*2.2;
        beam('woodDark',[x,U(-43.2)-0.17,-43.2],[x,U(-27.05)-0.17,-27.05],0.14,0.28,'trim',false);
      }
      box('woodDark',cx,(4.58+U(-42.1))/2,-42.1,22.6,U(-42.1)-4.58,0.34);
      // Front: glulam edge beam on twin timber posts (stone plinths, metal plates and
      // spacers), raking struts from the front piers, soffit downlights between rafters.
      box('woodDark',cx,U(-26.9)-0.25,-26.9,24.0,0.5,0.3);
      for (const px of [-46.8,-25.2]) {
        block(px,-26.8,0.65,0.65,'column');
        box('stone',px,0.45,-26.8,0.62,0.9,0.62);
        box('metalDark',px,0.93,-26.8,0.5,0.06,0.5);
        const top=U(-26.9)-0.5;
        for (const dx of [-0.13,0.13]) box('woodLight',px+dx,(0.96+top)/2,-26.8,0.14,top-0.96,0.2);
        for (const y of [2.6,4.6]) box('metalDark',px,y,-26.8,0.42,0.12,0.16);
        box('metalDark',px,top-0.03,-26.8,0.5,0.06,0.34);
      }
      for (const x of [-43.05,-39.35,-32.55,-28.95]) beam('woodDark',[x,4.5,-29.5],[x,U(-26.98)-0.45,-26.98],0.18,0.2);
      for (const x of [-42.7,-38.3,-33.9,-29.5]) downlight(x,U(-28.3)-0.03,-28.3,0.052,3.4,-28.3,-P,0.9);
      // Front clerestory over the band: wall plate, glass, a louvred ventilation band to
      // the soffit, and timber fins outside.
      const yH=U(-29.8)-0.03;
      box('woodDark',cx,4.625,-29.8,22.2,0.15,0.34);
      box('glass',cx,5.325,-29.8,22.2,1.25,0.06);
      screen('wood',[-47.0,-29.8],[-25.0,-29.8],5.98,yH,{type:'louvres',tilt:40,spacing:0.13,size:[0.12,0.02],
        frame:{mat:'woodDark',size:[0.05,0.06]},index:'members'});
      for (let i=0;i<=36;i++) box('woodLight',-46.8+i*0.6,(4.7+yH)/2,-29.55,0.06,yH-4.7,0.24);
      // Side clerestories rising with the roof (glass stepped per bay, behind a raked
      // head beam), on the 4.15 m wall tops.
      for (const s of sides) {
        const x=cx+s*11.1;
        for (let j=0;j<6;j++) {
          const za=-41.95+j*2.0, top=U(za)-0.02;
          box('glass',x,(4.15+top)/2,za+1.0,0.06,top-4.15,1.96);
        }
        for (let j=0;j<=6;j++) { const z=-41.95+j*2.0; box('metalDark',x,(4.15+U(z)-0.3)/2,z,0.1,U(z)-0.3-4.15,0.05); }
        beam('woodDark',[x,U(-42.25)-0.2,-42.25],[x,U(-29.65)-0.2,-29.65],0.36,0.4,'trim',false);
        box('metalDark',x,4.17,cz,0.34,0.05,11.9);
      }
      // Stone piers. Sides and rear: 0.35 m proud of the cladding to 4.15 m; front: on
      // the glazing line to the band (4.55 m); L-shaped at the corners.
      const pier=(x,z,w,d,top)=>{ box('stone',x,(0.1+top)/2,z,w,top-0.1,d); box('stoneDark',x,top+0.04,z,w+0.04,0.08,d+0.04); };
      for (const s of sides) {
        for (const z of [-38.0,-34.0]) pier(cx+s*11.425,z,0.35,0.6,4.15);
        pier(cx+s*11.425,-41.825,0.35,0.85,4.15);                  // rear corner, side arm
        pier(cx+s*11.0,-42.425,1.2,0.35,4.15);                     // rear corner, rear arm
        pier(cx+s*11.425,-30.06,0.35,1.08,4.55);                   // front corner, side arm
        pier(cx+s*10.825,-29.8,0.85,0.56,4.55);                    // front corner, front arm
      }
      for (const x of [-41.5,-36.0,-30.5]) pier(x,-42.425,0.6,0.35,4.15);
      for (const [x,w] of [[-43.05,0.7],[-39.35,0.7],[-32.55,0.7],[-28.95,0.7]]) pier(x,-29.8,w,0.56,4.55);
      // Timber fins between the piers: on the sides from the stone base up to the roof
      // (above the head beam in the veranda's open bays), on the rear to the wall top.
      for (const s of sides) for (const [z0,z1] of [[-41.4,-38.3],[-37.7,-34.3],[-33.7,-30.6]]) {
        const n=Math.round((z1-z0)/0.45), open=s<0 && z0>-38;
        for (let k=0;k<n;k++) {
          const z=z0+(k+0.5)*(z1-z0)/n, y0=open ? 4.15 : 0.82, y1=U(z)-0.05;
          box('woodLight',cx+s*11.43,(y0+y1)/2,z,0.2,y1-y0,0.06);
        }
      }
      for (const [x0,x1] of [[-46.4,-41.8],[-41.2,-36.3],[-35.7,-30.8],[-30.2,-25.6]]) {
        const n=Math.round((x1-x0)/0.45);
        for (let k=0;k<n;k++) box('woodLight',x0+(k+0.5)*(x1-x0)/n,2.485,-42.43,0.06,3.33,0.2);
      }
      // Yoga veranda (west, z -37.7..-34.3 and -33.7..-30.6): stone sill, glass
      // balustrade and timber rail on the wall line, a head beam under the clerestory,
      // and a slatted canopy hung from the roof over the studio floor.
      const xv=cx-11.1;
      for (const [z0,z1] of [[-37.7,-34.3],[-33.7,-30.6]]) {
        const zc=(z0+z1)/2, L=z1-z0;
        box('stone',xv,0.485,zc,0.3,0.67,L);
        box('glassRail',xv,0.97,zc,0.02,0.3,L);
        box('woodLight',xv,1.15,zc,0.12,0.06,L+0.02);
        box('woodDark',xv,4.025,zc,0.34,0.25,L);
      }
      box('slats',-44.975,3.62,-34.15,3.75,0.04,7.0);
      for (const x of [-46.6,-43.35]) for (const z of [-37.4,-30.9]) box('metalDark',x,(3.64+U(z))/2,z,0.025,U(z)-3.64,0.025);
      // Hall: the light strips hang on rods from the raked ceiling.
      for (const z of [-34.0,-39.5]) for (const x of [-42.6,-36.0,-29.4]) box('metalDark',x,(4.66+U(z))/2,z,0.02,U(z)-4.66,0.02);
    }
    function fitness() {
      const cx=-36, cz=-36.0;
      box('path',-26.6,0.025,-25.3,18.6,0.06,3.2);
      box('paving',-36,0.024,-26.0,22.0,0.055,6.2);
      box('stone',cx,0.11,cz,23.0,0.22,13.2);
      box('gymFloor',cx,0.245,cz,21.8,0.05,11.8);
      // Teal training zones under the cardio machines and free weights.
      box('gymLane',-41.6,0.273,-40.0,9.4,0.006,2.9);
      box('gymLane',-30.8,0.273,-36.5,7.6,0.006,2.2);
      box('gymLane',-28.8,0.273,-39.4,6.6,0.006,2.6);
      // Deep-teal feature wall behind the equipment.
      box('gymWall',cx,1.75,-41.93,21.6,2.6,0.05);
      box('woodLight',cx,0.255,-31.4,21.6,0.04,3.4);
      solid('plaster',cx,2.15,-42.1,22.2,4.0,0.3,'wall');
      // G5: the west wall opens in two bays onto the yoga veranda (fitnessShell());
      // its collider is unchanged.
      solid('plaster',cx+11.1,2.15,cz,0.3,4.0,11.9,'wall');
      block(cx-11.1,cz,0.3,11.9,'wall');
      // The piers between and beside the openings are stone right through.
      box('plaster',cx-11.1,2.15,-39.825,0.3,4.0,4.25);
      for (const [z0,z1] of [[-34.3,-33.7],[-30.6,-29.95]]) box('stone',cx-11.1,2.15,(z0+z1)/2,0.3,4.0,z1-z0);
      // Outside, the side and rear walls are clad in vertical timber battens above a
      // stone plinth, matching the slatted screens elsewhere in the resort.
      for (const s of sides) {
        box('stone',cx+s*11.31,0.46,cz,0.12,0.72,12.1);
        if (s>0) box('slats',cx+s*11.29,2.46,cz,0.08,3.28,11.9);
        else box('slats',cx+s*11.29,2.46,-39.875,0.08,3.28,4.35);
        block(cx+s*11.25,cz,0.5,12.1,'wall');
      }
      box('stone',cx,0.46,-42.31,22.5,0.72,0.12);
      box('slats',cx,2.46,-42.29,22.2,3.28,0.08);
      block(cx,-42.25,22.6,0.5,'wall');
      for (const [x,w] of [[-43.05,8.1],[-28.95,8.1]]) {
        solid('stone',x,0.55,-29.8,w,0.9,0.34,'wall');
        box('glass',x,2.3,-29.8,w-0.25,2.8,0.08);
        // G5: mullions 0, 2 and 4 give way to the stone piers (fitnessShell()).
        for (const i of [1,3]) box('woodDark',x-w/2+0.7+i*(w-1.4)/4,2.3,-29.8,0.1,2.85,0.16);
      }
      box('plaster',cx,4.05,-29.8,22.2,1.0,0.32);
      // Clerestory glazing above the back wall, under the roof's wall plate (G5: the
      // side clerestories rise with the roof, in fitnessShell()).
      box('glass',cx,4.365,-42.1,22.2,0.43,0.06);
      for (let i=0;i<=12;i++) box('metalDark',-47.1+i*1.85,4.365,-42.1,0.05,0.43,0.1);
      box('metalDark',cx,4.17,-42.1,22.2,0.05,0.34);
      // Fascia sign at the artwork's true 5.12:1 proportion (was stretched to 9.1:1).
      box('signBoard',cx,4.0,-29.6,5.3,1.04,0.12);
      signFrame(cx,4.0,-29.6,5.3,1.04,0.12);
      sign('signFitness',cx,4.0,-29.52,5.0,0.98);
      // G5: the flat ceiling, hipped roof, front pergola and its posts give way to the
      // mono-pitch roof, its raked soffit and the front overhang (fitnessShell()).
      fitnessShell(cx,cz);
      box('metalLight',-25.12,2.2,-36.0,0.05,2.6,8.0);
      // Full-height mirror wall, mounted on the room side of its backing panel.
      box('mirror',-25.16,2.2,-36.0,0.03,2.5,7.9);
      for (const y of [0.9,3.5]) box('gold',-25.16,y,-36.0,0.06,0.06,8.1);
      // Welcome desk (fluted front, marble top at 1.46 m) with towels, an orchid and a
      // chilled-water dispenser.
      furn(['counter',4.2,0.8,1.19],-30.0,0.27,-32.4,180);
      block(-30.0,-32.4,4.2,0.8,'desk');
      box('metalDark',-29.5,1.57,-32.5,0.08,0.22,0.18);
      box('screen',-29.5,1.83,-32.5,0.65,0.4,0.06);
      for (let i=0;i<3;i++) box(i%2?'towelTeal':'towel',-28.3,1.49+i*0.06,-32.4,0.42,0.055,0.34);
      furn('orchid',-31.6,1.46,-32.35);
      cyl('chrome',-32.6,0.82,-32.55,0.17,1.1);
      cyl('crystal',-32.6,1.57,-32.55,0.14,0.4);
      // v4.9.6: a glass of water from the dispenser (the guest stands on its open side).
      R.activities?.add({name:'water',kind:'drink',label:'Have a glass of water',leave:'Finish your water',
        x:-32.6,z:-31.95,y:0.27,yaw:0,toast:'Chilled water, freshly poured'});
      // Cardio: four treadmills along the back wall, three indoor cycles.
      for (const x of [-45.2,-42.8,-40.4,-38.0]) {
        furn('treadmill',x,0.27,-40.0);
        block(x,-40.0,1.0,2.1,'treadmill');
      }
      for (const x of [-33.5,-30.8,-28.1]) {
        furn('spinBike',x,0.27,-36.5);
        block(x,-36.5,0.72,1.3,'bike');
      }
      // Strength: two-tier dumbbell rack and a bench press with a loaded bar.
      furn(['dumbbellRack',3.0],-26.0,0.27,-39.0);
      block(-26.0,-39.0,0.8,3.4,'rack');
      furn('benchPress',-31.5,0.27,-39.8);
      block(-31.5,-39.8,2.4,1.8,'bench');
      // Wellness: two yoga mats, and a corner of rolled mats, balls, rollers,
      // kettlebells and towels against the west wall.
      // v4.9: a pale timber studio floor under the stretching area, and a potted palm.
      box('studioFloor',-44.78,0.275,-34.4,4.35,0.006,6.0);
      planter(-46.35,-31.0,0.27);
      for (const x of [-44.0,-45.2]) {
        box('fabricTeal',x,0.285,-33.2,0.78,0.02,2.0);
        // v4.9.6: a seated forward fold at the north end of each mat, legs along it.
        R.activities?.add({name:'yogaMat',kind:'stretch',label:'Stretch on the mat',x,z:-32.6,y:0.27,seat:0.295,yaw:0});
      }
      furn('wellness',-46.35,0.27,-36.1,-90);
      block(-46.35,-35.87,0.75,2.8,'wellness');
      cyl('stone',-40.0,0.3,-26.2,1.25,0.55);
      cyl('waterSmall',-40.0,0.605,-26.2,1.18,0.04);
      mesh('ring','stoneDark',-40.0,0.62,-26.2,1.28,1,1.28);
      block(-40.0,-26.2,2.6,2.6,'basin');
      furn(['parkBench',1.85],-43.8,0.02,-23.8,-90);
      block(-43.8,-23.8,0.6,1.85,'bench');
      for (const [x,z] of [[-41.8,-23.6],[-38.5,-23.6],[-45.5,-27.8]]) planter(x,z);
      flowerStrip(-43.5,-23.2,4,0,0.65,0.053);
      flowerStrip(-28.5,-23.2,4,0,0.65,0.053);
      for (const z of [-34.0,-39.5]) box('lampCool',cx,4.618,z,14,0.08,0.7);   // G5: on rods from the raked ceiling
      infoBoard('fitness',-28.5,0.06,-27.8,0);
      for (const [x,z,size] of [[-48.8,-28.2,0.85],[-23.0,-28.5,0.85],[-48.8,-43.5,0.9],[-23.5,-43.5,0.9]]) {
        model('palm',x,0,z,Math.round(x+z),size);
        block(x,z,0.55,0.55,'palm');
        foliage(x+0.3,z,0.72*size);
      }
      // Stage E: centred on the hall (was x -34), so the west wellness side is not left dim.
      light(cx,3.4,-35,26,'#fff2e0');
      // v4.9.6: air conditioning on the back wall above the gym panel (top 3.05 m).
      airCon(-34.6,3.3,-41.95,180,0.27);
      airCon(-28.6,3.3,-41.95,180,0.27);
    }
    function markers() {
      for(const f of R.facilityList()) {
        const {x,y,z}=f.marker;
        const visual = part('markerBeam',`cylinder; radius: 0.075; height: ${y-0.3}`,0,-(y-0.3)/2,0)+
          part('markerGold','torus; radius: 0.54; radiusTubular: 0.018',0,0,0)+
          part('markerGold','octahedron; radius: 0.27',0,0,0,'rotating-object="speed: 55"')+hit(0.62,1.25);
        attrs.push(group(`${point(x,y,z)} class="interactive marker" data-marker="${f.id}"
          interactive-object="action: visit; target: ${f.id}; label: Visit ${f.shortName}" facility-navigation="facility: ${f.id}"`,
          group('pulse-animation',visual)));
      }
    }
    // v4.9.5 garden lamps for the lawns and garden edges that were dark at night
    // (each is clear of paths, palms, beds and buildings by at least 1 m).
    const NIGHT_LAMPS = [
      [15,-20],[20,-40],[8,-49],[-8,-28],[36,-58],     // garden, conference and lagoon lawns
      [-32,-17],[46,-8],[-46,-8],                      // between dining, fitness and the pool
      [30,38],[-30,38],[47,28],[-47,28],               // the lawns either side of the arrival
    ];
    // Street lighting along the entrance road, plaza, every main path and the
    // facility forecourts, plus three real lights where the paths are longest.
    function streets() {
      for (const s of sides) {
        streetLamp(s*4.9,58.9);     // entrance road (behind the arrival point) and plaza
        streetLamp(s*13.6,43);
        streetLamp(s*15.6,22);      // reception side paths
        streetLamp(s*15.6,34);
      }
      streetLamp(-15.4,11.8);       // east-west promenade junctions
      streetLamp(10.2,11.9,11);     // its glow stays off the pool
      streetLamp(-2.5,6);           // central garden path
      streetLamp(2.5,-10);
      for (const z of [-6,-20,-34,-48]) streetLamp(-15.5,z);   // villa walk
      streetLamp(-20.2,-57.2);      // villa forecourt
      streetLamp(-0.6,-52.45,11);   // keep the entire glow pool west of x=5
      streetLamp(-11.95,-57.2);
      streetLamp(35.6,-9.5);        // conference walk
      streetLamp(40.4,-14.3);       // clear of the conference information board
      streetLamp(-21.5,-27.4);      // fitness walk
      streetLamp(-33.55,15.82);     // west side of the paved restaurant forecourt
      streetLamp(29.6,17.6,11);     // pool forecourt (the glow stays off the water)
      // v4.9.5: garden lamps on the open lawns and garden edges, which were dark at night.
      for (const [x,z] of NIGHT_LAMPS) streetLamp(x,z);
      light(0,3.6,50,16);
      light(-15.6,3.6,-13,14);
      light(-15.6,3.6,-41,14);
      // Stage G8 wayfinding on the junction lamps: [artwork, dx, dz, level], pointing
      // along the route that leaves the junction for each facility (-z runs into the
      // resort, away from the arrival plaza).
      fingerpost(13.6,43,[['signPool',0.8,-0.6,0],['signConference',0.8,-0.6,1]]);      // plaza: east side path
      fingerpost(-13.6,43,[['signDining',-0.8,-0.6,0],['signVillas',-0.8,-0.6,1]]);     // plaza: west side path
      fingerpost(10.2,11.9,[['signPool',1,0,0],['signConference',1,0,1],['signGarden',-1,0,0]]);   // promenade, east
      fingerpost(-15.4,11.8,[['signDining',-1,0,0],['signVillas',0,-1,0],['signFitness',0,-1,1]]); // promenade, west
      fingerpost(-2.5,6,[['signGarden',0,-1,0],['signPool',1,0,1]]);                     // central garden path
      fingerpost(35.6,-9.5,[['signConference',0,-1,0],['signPool',0,1,0]]);              // conference walk
      fingerpost(-15.5,-20,[['signFitness',-0.6,-0.8,0],['signVillas',0,-1,1]]);         // villa walk
      pathEdges();
    }
    /*
     * Stage G8: low dark-stone kerbs (8 cm wide, 8.5 cm high) just outside the long edges
     * of the main paths, broken at every junction, lamp and doorway. Under 0.4 m, narrower
     * than 0.4 m and not a paving finish, so the index adds no floor or obstacle.
     */
    function pathEdges() {
      const kx=(x,z0,z1)=>box('stoneDark',x,0.0425,(z0+z1)/2,0.08,0.085,z1-z0);
      const kz=(z,x0,x1)=>box('stoneDark',(x0+x1)/2,0.0425,z,x1-x0,0.085,0.08);
      kx(-1.84,-7.6,12.36); kx(1.84,-7.6,3.11); kx(1.84,5.89,12.36);         // central path (x +-1.8)
      kx(-1.84,-30.4,-20.6); kx(1.84,-30.4,-20.6);                            // to the pergola
      kz(12.36,-15.86,-1.88); kz(12.36,1.88,15.5);                            // promenade, north edge
      for (const s of sides) kx(s*15.86,14.0,38.36);                          // side paths, inner edges
      kx(19.14,17.89,40.0); kx(-19.14,16.14,40.0);                            // side paths, outer edges
      kx(-15.86,-53.36,12.36); kx(-18.94,-53.36,-26.94); kx(-18.94,-23.66,11.86);   // villa walk
      kx(35.96,-21.2,-4.55); kx(40.04,-21.2,-4.55);                           // conference walk
      kz(-26.94,-25.0,-18.94); kz(-23.66,-25.0,-18.94);                       // fitness walk
    }
    for (const [name,build] of Object.entries({grounds,reception,garden,pool,dining,villas,conference,fitness,landscape,streets,markers,villaGardens})) {
      zone = name;
      build();
    }
    if (extend) {
      zone = 'sandbox';
      extend({...kit, box, roof, post, solid, block, mesh});
    }
    for(let i=0;i<3;i++) attrs.push(group(`${point(0,70+i*10,-125+i*90)} cloud-drift="phase: ${i*100+35}"`,
      part('cloud','plane; width: 90; height: 42',0,0,0,'rotation="-90 0 0"')));
    return {batches, furniture, markup:attrs.join(''), walkable, poles};
  }

  // Unit-space roof shell for builders.roof(): flat-shaded faces (soffit, eave fascia,
  // slopes, flat top, optional light-well walls) with outward normals. Instance scale
  // (w, h, d) maps it onto the footprint, so the faces are built in that ratio.
  function roofGeometry({w,d,h,s,e,skirt,hole,open=null,top=true}) {
    const hx=Math.max(0,w/2-s), hz=Math.max(0,d/2-s);
    const yb=skirt-h/2, ye=skirt+e-h/2, yt=h/2;
    const pos=[], nrm=[], uvs=[];
    const P=(x,y,z)=>[x/w,y/h,z/d];
    function tri(a,b,c,inward=null) {
      const u=[b[0]-a[0],b[1]-a[1],b[2]-a[2]], v=[c[0]-a[0],c[1]-a[1],c[2]-a[2]];
      let n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
      const len=Math.hypot(...n);
      if (len<1e-9) return;
      n=n.map(k=>k/len);
      // Outward = away from the shell's centre line (or towards it for light-well walls).
      const f=[(a[0]+b[0]+c[0])/3,(a[1]+b[1]+c[1])/3,(a[2]+b[2]+c[2])/3];
      const ref=inward ? [inward[0]-f[0],0,inward[2]-f[2]] : [f[0],f[1]-(yb+yt)/2/h,f[2]];
      if (n[0]*ref[0]+n[1]*ref[1]+n[2]*ref[2]<0) { n=n.map(k=>-k); [b,c]=[c,b]; }
      for (const p of [a,b,c]) { pos.push(...p); nrm.push(...n); uvs.push(p[0]+.5,p[2]+.5); }
    }
    const quad=(a,b,c,d,inward)=>{ tri(a,b,c,inward); tri(a,c,d,inward); };
    const B=[[-w/2,-d/2],[w/2,-d/2],[w/2,d/2],[-w/2,d/2]], Q=[[-hx,-hz],[hx,-hz],[hx,hz],[-hx,hz]];
    // Horizontal face (soffit or top) over rectangle R, minus the light well (or,
    // for the soffit only, minus the `open` room under a raked ceiling).
    function flat(R,y,cut=hole) {
      if (!cut) return quad(...R.map(([x,z])=>P(x,y,z)));
      const [x0,x1,z0,z1]=cut, [ax,az]=R[0], [bx,bz]=R[2];
      for (const [p0,p1,q0,q1] of [[ax,bx,az,z0],[ax,bx,z1,bz],[ax,x0,z0,z1],[x1,bx,z0,z1]]) {
        quad(P(p0,y,q0),P(p1,y,q0),P(p1,y,q1),P(p0,y,q1));
      }
    }
    flat(B,yb,hole||open);
    for (let i=0;i<4;i++) {
      const [a,b]=[B[i],B[(i+1)%4]], [qa,qb]=[Q[i],Q[(i+1)%4]];
      quad(P(a[0],yb,a[1]),P(b[0],yb,b[1]),P(b[0],ye,b[1]),P(a[0],ye,a[1]));
      quad(P(a[0],ye,a[1]),P(b[0],ye,b[1]),P(qb[0],yt,qb[1]),P(qa[0],yt,qa[1]));
    }
    if (hx>1e-3 && hz>1e-3 && top) flat(Q,yt);
    if (hole) {
      const [x0,x1,z0,z1]=hole, c=[(x0+x1)/2/w,0,(z0+z1)/2/d];
      const W=[[x0,z0],[x1,z0],[x1,z1],[x0,z1]];
      for (let i=0;i<4;i++) {
        const [a,b]=[W[i],W[(i+1)%4]];
        quad(P(a[0],yb,a[1]),P(b[0],yb,b[1]),P(b[0],yt,b[1]),P(a[0],yt,a[1]),c);
      }
    }
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
    g.setAttribute('normal',new T.Float32BufferAttribute(nrm,3));
    g.setAttribute('uv',new T.Float32BufferAttribute(uvs,2));
    return g;
  }
  // Per-vertex flag read by the world-space texture shader (js/materials.js):
  // 1 = cylinder side whose u coordinate wraps around the circumference.
  // aoExt (zero here) is the per-part extent that merged furniture supplies instead.
  function wrapFlag(g,value) {
    const n=g.attributes.position.count;
    g.setAttribute('aoWrap',new T.Float32BufferAttribute(new Float32Array(n).fill(value),1));
    g.setAttribute('aoExt',new T.Float32BufferAttribute(new Float32Array(n*3),3));
    return g;
  }
  // v4.9 planting. Lobed broadleaf shrub in unit space, centred like the old unit
  // sphere so existing positions and radii still apply: a main dome plus `lobes`
  // smaller domes around it, each a low-poly sphere pushed in and out by a smooth
  // field of the vertex position (seam vertices move identically, so it stays
  // closed). UVs scale with each lobe's size, keeping the leaf texture's scale even.
  // Stage E: triangles that can never be seen are dropped after the normals are
  // computed (so the visible shading is unchanged): those wholly below `ground` (the
  // bed level in unit space, where border() seats the shape) and those wholly inside
  // another dome's solid core. The core radius, 0.72 r, stays inside the dome's
  // drawn surface everywhere: the displacement field never pulls it in by more than
  // 18 % and a low-poly facet sags at most 8 % below the true sphere.
  function shrubGeometry(seed,lobes,main=[10,7],seg=[8,5],ground=-0.61) {
    let st=seed*7919+13;
    const rnd=()=>((st=(st*16807)%2147483647)-1)/2147483646;
    const parts=[[0,0.04,0,0.8,main]];
    for (let i=0;i<lobes;i++) {
      const a=(i+rnd()*0.6)/lobes*Math.PI*2, d=0.36+rnd()*0.14;
      parts.push([Math.cos(a)*d,-0.12+rnd()*0.26,Math.sin(a)*d,0.48+rnd()*0.16,seg]);
    }
    const pos=[], uv=[], idx=[], owner=[];
    parts.forEach(([ox,oy,oz,r,[ws,hs]],part)=>{
      const g=new T.SphereGeometry(r,ws,hs), p=g.attributes.position, q=g.attributes.uv, base=pos.length/3;
      for (let i=0;i<p.count;i++) {
        const x=p.getX(i), y=p.getY(i), z=p.getZ(i);
        const k=1+0.11*Math.sin(x*7.3+seed)*Math.sin(y*6.1+1.7*seed)+0.07*Math.sin(z*8.9-y*3.3+0.5*seed);
        pos.push(ox+x*k,oy+y*k,oz+z*k);
        uv.push(q.getX(i)*r*2,q.getY(i)*r);
      }
      for (const i of g.index.array) { idx.push(base+i); owner.push(part); }
      g.dispose();
    });
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
    g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    g.setIndex(idx);
    g.computeVertexNormals();
    const below=v=>pos[v*3+1]<ground;
    const inside=(v,[ox,oy,oz,r])=>Math.hypot(pos[v*3]-ox,pos[v*3+1]-oy,pos[v*3+2]-oz)<0.72*r;
    const keep=[];
    for (let f=0;f<idx.length;f+=3) {
      const tri=[idx[f],idx[f+1],idx[f+2]];
      const hidden=tri.every(below) || parts.some((part,j)=>j!==owner[f] && tri.every(v=>inside(v,part)));
      if (!hidden) keep.push(...tri);
    }
    g.setIndex(keep);
    return g;
  }
  // A tuft of bent blades and a notched, slightly cupped lily leaf. Both reuse
  // the double-sided blossom material, tinted once per instance.
  function rushGeometry() {
    const pos=[],idx=[];
    for(let i=0;i<11;i++) {
      const x=Math.cos(i*2.4),z=Math.sin(i*2.4),r=0.13+0.04*(i%5),h=1.2-r*2;
      const a=pos.length/3;
      for(const [d,y,w] of [[0.04,0,0.026],[r*0.44,h*0.73,0.018]]) {
        for(const s of sides) pos.push(x*d+s*z*w,y,z*d-s*x*w);
      }
      pos.push(x*r,h,z*r);
      idx.push(a,a+1,a+2,a+2,a+1,a+3,a+2,a+3,a+4);
    }
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
    g.setIndex(idx); g.computeVertexNormals();
    return g;
  }
  function lilyGeometry() {
    const pos=[0,0,0],idx=[];
    for(let i=0;i<=12;i++) {
      const a=i*0.49;
      pos.push(Math.sin(a),0.045+0.02*Math.cos(a*3),Math.cos(a));
      if(i) idx.push(0,i,i+1);
    }
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
    g.setIndex(idx); g.computeVertexNormals();
    return g;
  }
  // Five-petal blossom facing +y (unit petal radius): a shallow cup of ten
  // triangles, rounded petal tips between notches (replaces the faceted gem).
  function blossomGeometry() {
    const pos=[], tip=[], notch=[];
    for (let i=0;i<5;i++) {
      const a=i/5*Math.PI*2, b=a+Math.PI/5;
      tip.push([Math.sin(a),0.22,Math.cos(a)]);
      notch.push([Math.sin(b)*0.66,0.08,Math.cos(b)*0.66]);
    }
    const c=[0,-0.12,0];
    for (let i=0;i<5;i++) {
      const prev=notch[(i+4)%5];
      pos.push(...c,...prev,...tip[i], ...c,...tip[i],...notch[i]);
    }
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
    g.setAttribute('uv',new T.Float32BufferAttribute(new Float32Array(pos.length/3*2),2));
    g.computeVertexNormals();
    return g;
  }

  // Stage G: unit right-triangular prism for builders' wedge() (gable and mono-pitch
  // infill). Right angle at (-0.5, -0.5) in x/y, hypotenuse falling to +x, depth z
  // -0.5..0.5; flat-shaded with outward normals (8 triangles). Created only when a
  // wedge is placed.
  function wedgeGeometry() {
    const A=[-.5,-.5], B=[.5,-.5], C=[-.5,.5], pos=[], nrm=[];
    const tri=(p,q,r,n)=>{ for (const v of [p,q,r]) { pos.push(...v); nrm.push(...n); } };
    const at=([x,y],z)=>[x,y,z];
    tri(at(A,.5),at(B,.5),at(C,.5),[0,0,1]);
    tri(at(A,-.5),at(C,-.5),at(B,-.5),[0,0,-1]);
    const quad=(p,q,r,s,n)=>{ tri(p,q,r,n); tri(p,r,s,n); };
    quad(at(A,-.5),at(B,-.5),at(B,.5),at(A,.5),[0,-1,0]);                 // base
    quad(at(A,-.5),at(A,.5),at(C,.5),at(C,-.5),[-1,0,0]);                 // vertical edge
    quad(at(B,-.5),at(C,-.5),at(C,.5),at(B,.5),[Math.SQRT1_2,Math.SQRT1_2,0]);   // hypotenuse
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
    g.setAttribute('normal',new T.Float32BufferAttribute(nrm,3));
    g.setAttribute('uv',new T.Float32BufferAttribute(pos.flatMap((v,i)=>i%3===2 ? [] : [v+.5]),2));
    return g;
  }

  A.registerComponent('resort-architecture', {
    init() {
      const hip = new T.CylinderGeometry(0.19,Math.SQRT1_2,1,4).rotateY(Math.PI/4);
      const geometry = {
        box:new T.BoxGeometry(), plane:new T.PlaneGeometry(), hip, bloom:blossomGeometry(),
        column:wrapFlag(new T.CylinderGeometry(1,1,1,32),1), ball:new T.SphereGeometry(1,10,7),
        bowl:wrapFlag(new T.CylinderGeometry(1,0.36,1,28),1), ring:new T.TorusGeometry(1,0.058,8,48).rotateX(Math.PI/2),
        // v4.9 planting forms (the boundary trees keep `ball`, unchanged).
        shrubA:shrubGeometry(3,3), shrubB:shrubGeometry(11,4), shrubLow:shrubGeometry(5,2,[6,4],[6,4],-0.41)
      };
      for (const key of ['box','plane','hip','bloom','ball','ring','shrubA','shrubB','shrubLow']) wrapFlag(geometry[key],0);
      // Stage G kit shapes: 'trim' draws the shared unit box (it differs only in being
      // left out of the collision index); 'wedge' is built the first time it is used.
      geometry.trim = geometry.box;
      const lazy = {wedge:()=>wrapFlag(wedgeGeometry(),0)};
      const unitGeometry = shape => geometry[shape] || (lazy[shape] && (geometry[shape] = lazy[shape]()));
      const roofs = new Map();
      const root = new T.Group();
      // Two rings of irregular ridges behind the palms, fading into the mist.
      for (let layer=0;layer<2;layer++) {
        const positions=[];
        const indices=[];
        for (let i=0;i<=240;i++) {
          const a=i*Math.PI/120;
          const r=119+layer*38+6*Math.sin(12*a);
          const h=19+13*layer+7*Math.sin(9*a+layer)+4*Math.sin(16*a)+2*Math.cos(35*a+layer);
          for (const [distance,y] of [[r-23,-3],[r-10,h*0.62],[r,h]]) {
            positions.push(Math.sin(a)*distance,y,Math.cos(a)*distance);
          }
          for(let j=0;i && j<2;j++) {
            const t=i*3+j;
            indices.push(t-3,t-2,t,t-2,t+1,t);
          }
        }
        const ridge = new T.BufferGeometry();
        ridge.setAttribute('position',new T.Float32BufferAttribute(positions,3));
        ridge.setIndex(indices);
        ridge.computeVertexNormals();
        root.add(new T.Mesh(ridge,new T.MeshLambertMaterial({color:layer?'#548292':'#315c54',side:T.DoubleSide})));
      }
      // Every instanced mesh carries a per-instance colour (white unless tinted), so
      // the tinted landscaping below compiles no extra shader variants of its own.
      const white=n=>new T.InstancedBufferAttribute(new Float32Array(n*3).fill(1),3);
      // Shrubs and blossoms in their several tones become one tinted batch per shape
      // (R.materials.tint); the source batches stay as they are for the collision index.
      const drawn=[], tinted=new Map();
      for (const b of R.builders.batches.values()) {
        const tint = ['shrubA','shrubB','shrubLow','bloom'].includes(b.shape) && !b.geo ? R.materials.tint(b.mat) : null;
        if (!tint) { drawn.push(b); continue; }
        const key=b.shape+':'+tint.material;
        if (!tinted.has(key)) { tinted.set(key,{shape:b.shape,mat:tint.material,matrices:[],colors:[]}); drawn.push(tinted.get(key)); }
        const t=tinted.get(key);
        for (const m of b.matrices) { t.matrices.push(m); t.colors.push(tint.color); }
      }
      const SMALL=new Set(['gold','lamp','lantern','lampCool','rail','screen','towel','towelTeal']);
      const FLAT=new Set(['rug','rugTeal','fabricTeal','gymLane','studioFloor','gymFloor','carpet','marble','poolFloor','paving','asphalt']);
      for(const {shape,mat,geo,spec,hidden,noShadow,matrices,colors,geometry:custom} of drawn) {
        if (hidden) continue;   // furniture bounds kept only for the collision index
        const material=R.materials.get(mat);
        if (geo && !roofs.has(geo)) roofs.set(geo,wrapFlag(roofGeometry(spec),0));
        if(custom && mat==='water') {
          const water=new T.Mesh(custom,material);
          water.name=shape;
          water.receiveShadow=true;
          root.add(water);
          continue;
        }
        const g=custom ? wrapFlag(custom,0) : geo ? roofs.get(geo) : unitGeometry(shape);
        const batch=new T.InstancedMesh(g,material,matrices.length);
        if(custom) batch.name=shape;
        matrices.forEach((m,i)=>batch.setMatrixAt(i,m));
        batch.instanceColor=white(matrices.length);
        if (colors) colors.forEach((c,i)=>batch.setColorAt(i,c));
        batch.receiveShadow = !material.isMeshBasicMaterial;
        // Ground surfaces, beds, groundcover and blossoms receive shadows but cast none.
        // Stage 2C: neither do small pieces and trim (brass bands, collars and finials,
        // lamp lenses, lanterns, rope rails, screens, towels) or the flat floor finishes
        // laid on a floor (rugs, mats, lanes, carpet, marble, paving, asphalt). The
        // fountain and basin rims keep theirs: it is their contact line on the stone.
        batch.castShadow = batch.receiveShadow && !material.transparent && !['field','grass','path','plaza','deck','mulch'].includes(mat) &&
          !['bloom','shrubLow'].includes(shape) && !SMALL.has(mat) && !FLAT.has(mat) && !noShadow;
        root.add(batch);
      }
      // Furniture: one merged mesh per facility and finish. It is a single-instance
      // InstancedMesh so the world-space texture mapping applies to it as well. It
      // receives shadows and casts them only outdoors.
      // Stage 2C: in a zone with indoor rooms the pieces are ordered [first building's
      // interior][outdoor pieces][second building's interior], so that any combination
      // of shown interiors is one contiguous draw range of the same mesh (no extra draw
      // calls when both villas are shown). interior-visibility sets the range.
      const identity=new T.Matrix4();
      for (const [key,{mat,outdoor,items:pieces}] of (R.builders.furniture || new Map())) {
        const material=R.materials.get(mat);
        const zone=key.split(':')[0], rooms=Object.keys(INTERIORS).filter(id=>INTERIORS[id].zone===zone);
        let items=pieces, interior=null;
        if (rooms.length) {
          const groups=[rooms[0],null,rooms[1]].map(room=>pieces.filter(it=>it.room===(room||null)));
          if (!rooms[1]) groups[2]=[];
          items=groups.flat();
          interior={rooms:[rooms[0],rooms[1]||null],
            sizes:groups.map(g=>g.reduce((n,it)=>n+it.geometry.attributes.position.count,0))};
        }
        const merged=new T.InstancedMesh(R.furniture.merge(items),material,1);
        if (interior) merged.userData.interior=interior;
        merged.setMatrixAt(0,identity);
        merged.instanceColor=white(1);
        merged.computeBoundingSphere();
        merged.receiveShadow=!material.isMeshBasicMaterial;
        merged.castShadow=merged.receiveShadow && !material.transparent && outdoor;
        merged.name='furniture:'+key;
        root.add(merged);
      }
      // v4.9.7: moving furniture parts, one group per building (userData.moverRoom),
      // shown and hidden with its interior by interior-visibility.
      R.activities?.mount?.(root);
      this.el.setObject3D('scenery',root);
      R.builders.batches.clear();
      if (R.builders.furniture) R.builders.furniture.clear();
    }
  });

  /*
   * Stage 2C: interior-visibility draws each building's merged indoor furniture only
   * while the active camera (guest or drone) is near it. The distance is measured to
   * the building's bounds (INTERIORS), with hysteresis: shown under the first
   * distance of its `range`, hidden over the second. It checks `interval` ms apart, and at once on teleports, tour
   * stops and drone entry or exit. It changes what is drawn and nothing else: the
   * colliders, the camera/drone index and the shader precompile (which runs before
   * the first tick, with everything drawn) are untouched.
   */
  A.registerComponent('interior-visibility', {
    dependencies: ['resort-architecture'],
    schema: {interval: {default: 200}},
    init() {
      const root = this.el.getObject3D('scenery');
      this.meshes = root ? root.children.filter(o => o.userData.interior) : [];
      this.movers = root ? root.children.filter(o => o.userData.moverRoom) : [];   // v4.9.7
      this.shown = Object.fromEntries(Object.keys(INTERIORS).map(id => [id, true]));
      this.distance = {};
      this.at = new T.Vector3();
      this.live = false;   // set by the first tick, after the shader precompile
      this.last = -Infinity;
      this.due = true;
      this.now = () => { this.due = true; if (this.live) this.refresh(null, true); };
      this.rig = this.el.sceneEl.querySelector('#camera-rig');
      this.rig?.addEventListener('resort-teleported', this.now);
      document.addEventListener('resort-tour', this.now);
      document.addEventListener('resort-drone', this.now);
      R.interiors = {
        refresh: camera => this.refresh(camera, true),
        state: () => ({shown: Object.keys(INTERIORS).filter(id => this.shown[id]),
          distance: {...this.distance},
          range: Object.fromEntries(Object.entries(INTERIORS).map(([id, {range}]) => [id, [...range]]))}),
      };
    },
    tick(time) {
      this.live = true;
      if (!this.due && time - this.last < this.data.interval) return;
      const fresh = this.due;
      this.due = false;
      this.last = time;
      this.refresh(null, fresh);
    },
    // `fresh` (first check, teleports, tour stops, drone entry/exit) decides from the
    // distance alone, keeping anything within `hide` drawn; otherwise the hysteresis
    // band holds the current state.
    refresh(camera, fresh) {
      const lens = camera || this.el.sceneEl.camera;
      if (!lens) return;
      lens.updateWorldMatrix(true, false);
      const p = lens.getWorldPosition(this.at);
      let changed = false;
      for (const [id, {bounds: [x0, x1, y0, y1, z0, z1], range: [show, hide]}] of Object.entries(INTERIORS)) {
        const d = Math.hypot(Math.max(x0 - p.x, 0, p.x - x1), Math.max(y0 - p.y, 0, p.y - y1), Math.max(z0 - p.z, 0, p.z - z1));
        const on = fresh || this.shown[id] ? d <= hide : d < show;
        this.distance[id] = +d.toFixed(2);
        if (on !== this.shown[id]) { this.shown[id] = on; changed = true; }
      }
      if (changed || !this.applied) this.apply();
    },
    apply() {
      this.applied = true;
      for (const m of this.meshes) {
        const {rooms: [a, b], sizes: [na, no, nb]} = m.userData.interior;
        const start = this.shown[a] ? 0 : na, end = b && this.shown[b] ? na + no + nb : na + no;
        m.geometry.setDrawRange(start, end - start);
        m.visible = end > start;
      }
      for (const g of this.movers) g.visible = !!this.shown[g.userData.moverRoom];
    },
    remove() {
      this.rig?.removeEventListener('resort-teleported', this.now);
      document.removeEventListener('resort-tour', this.now);
      document.removeEventListener('resort-drone', this.now);
    },
  });
  R.builders = { buildWorld, INTERIORS };
})(window.Resort, window.AFRAME);
