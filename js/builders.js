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

  function buildWorld() {
    const batches = new Map();
    const attrs = [];
    const unit = new T.Object3D();
    // Reuse unit geometry. Dimensions, pitch and yaw are baked into instance matrices.
    function mesh(shape, mat, x,y,z, w,h,d, yaw=0, pitch=0, roll=0) {
      const key = shape + ':' + mat;
      if (!batches.has(key)) batches.set(key, {shape, mat, matrices: []});
      unit.position.set(x,y,z);
      unit.rotation.set(pitch*rad,yaw*rad,roll*rad,'YXZ');
      unit.scale.set(w,h,d);
      unit.updateMatrix();
      batches.get(key).matrices.push(unit.matrix.clone());
    }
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
      const wind = name === 'palm' ? `sway-animation="amp: 0.65; phase: ${x+z}"` : '';
      attrs.push(group(`${point(x,y,z)} rotation="0 ${yaw} 0" scale="${size} ${size} ${size}" ${wind}
        data-model="${name}" gltf-model="url(assets/models/${name}.glb)" shadow="cast: true; receive: true"`, ''));
    }
    function light(x,y,z,power,color='#ffce88') {
      attrs.push(group(`${point(x,y,z)} data-night-light data-base-intensity="${power}"
        light="type: point; color: ${color}; intensity: 1; distance: 17; decay: 1.65"`,''));
    }
    // 3.6 m street lamp: slim post, lantern globe and a warm pool of light on the
    // ground. All parts are batched; the glow fades in with the day-night cycle.
    function streetLamp(x,z) {
      cyl('lampPost',x,0.15,z,0.17,0.3);
      cyl('lampPost',x,1.75,z,0.065,3.2);
      cyl('gold',x,0.32,z,0.18,0.05);
      cyl('lampPost',x,3.37,z,0.13,0.06);
      ball('streetLamp',x,3.56,z,0.19,1.15);
      cyl('lampPost',x,3.8,z,0.2,0.05);
      cyl('gold',x,3.86,z,0.06,0.08);
      mesh('plane','lightPool',x,0.1,z,11,11,1,0,-90);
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
      cyl('stoneDark',x,y+0.05,z,0.38,0.1);
      block(x,z,1,0.48,'directory',yaw);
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
    function chair(x,y,z,yaw=0,cushion='fabricIvory',frame='woodDark') {
      const c=Math.cos(yaw*rad), s=Math.sin(yaw*rad);
      const at=(ox,oy,oz)=>[x+ox*c+oz*s,y+oy,z-ox*s+oz*c];
      for (const ox of [-0.19,0.19]) for (const oz of [-0.19,0.19]) {
        box(frame,...at(ox,0.23,oz),0.045,0.46,0.045,yaw);
      }
      box(frame,...at(0,0.47,0),0.48,0.05,0.47,yaw);
      box(cushion,...at(0,0.515,0.01),0.42,0.045,0.4,yaw);
      for (const ox of [-0.19,0.19]) box(frame,...at(ox,0.73,0.21),0.045,0.5,0.045,yaw);
      box(frame,...at(0,0.76,0.22),0.44,0.085,0.032,yaw);
      box(frame,...at(0,0.93,0.22),0.44,0.075,0.032,yaw);
    }
    function table(x,y,z,w=1.8,d=0.9,top='wood') {
      box(top,x,y+0.75,z,w,0.06,d);
      box('metalDark',x,y+0.38,z,0.12,0.72,0.12);
      box('stoneDark',x,y+0.03,z,0.55,0.05,0.55);
    }
    function diningSet(x,y,z) {
      table(x,y,z);
      for (const ox of [-0.45,0.45]) {
        chair(x+ox,y,z-0.82,180,'fabricTeal');
        chair(x+ox,y,z+0.82,0,'fabricTeal');
      }
      cyl('gold',x,y+0.83,z,0.05,0.12);
      ball('flowerWhite',x,y+0.99,z,0.1,0.72);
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
    function flowerStrip(x,z,count,yaw=0,step=0.72) {
      const c=Math.cos(yaw*rad), s=Math.sin(yaw*rad);
      for (let i=0;i<count;i++) {
        const px=x+(i-(count-1)/2)*step*c, pz=z-(i-(count-1)/2)*step*s;
        ball(i%2?'leaf':'leafDark',px,0.36,pz,0.58,0.85);
        for (let j=0;j<4;j++) ball(['flowerPink','flowerWhite','flowerGold'][i%3],
          px+Math.sin(j*7+i)*0.33,0.8,pz+Math.sin(j*2+i)*0.28,0.095,0.75);
      }
    }
    function grounds() {
      // Split the lawn to leave an actual opening down to the tiled pool floor.
      box('field',0,-1.65,0,700,0.15,700);
      for (const [x,z,w,d] of [[-52.5,-6,135,250],[78.5,-6,83,250],[26,-65.75,22,130.5],[26,64.75,22,108.5]]) {
        box('grass',x,-0.11,z,w,0.22,d);
      }
      box('asphalt',0,0.016,58,8,0.04,24);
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
    }
    function lounge(x,y,z,garden=false) {
      box('rug',x,y+0.012,z,5.6,0.024,4.3);
      for (const s of sides) {
        if (!garden || s<0) {
          const sz = z+s*1.85;
          solid('woodDark',x,y+0.16,sz,2.85,0.28,0.95,'sofa');
          box('fabricIvory',x,y+0.405,sz,2.8,0.22,0.95);
          box('fabricIvory',x,y+0.67,sz+s*0.41,2.8,0.65,0.22);
          for (const end of sides) {
            box('fabricIvory',x+end*1.33,y+0.57,sz,0.2,0.46,0.94);
            box(end>0?'fabricGold':'fabricTeal',x+end*0.9,y+0.74,sz+s*0.19,0.47,0.46,0.22,0,s*9,end*12);
          }
        }
        model('chair',x+s*2.25,y+0.025,z,-90*s,1.23);
        block(x+s*2.25,z,0.65,0.65,'chair');
      }
      solid('wood',x,y+0.43,z,1.7,0.1,0.9,'table');
      for (const s of sides) box('woodDark',x+0.68*s,y+0.2,z,0.1,0.4,0.8);
      cyl('gold',x,y+0.62,z,0.09,0.3);
      ball('flowerWhite',x,y+0.82,z,0.16,0.8);
    }
    function reception() {
      box('stone',0,0.11,23,30.9,0.22,14.9);
      box('plaza',0,0.245,23,30.2,0.05,14.2);
      box('stone',0,0.12,30.8,7,0.14,0.9);
      for (const [x,w] of [[-13.55,2.5],[-6.8,8.4],[8.7,12.2]]) solid('plaster',x,2.445,16.2,w,4.35,0.25,'wall');
      box('plaster',-11.65,3.57,16.2,1.3,2.1,0.25);
      for (const s of sides) {
        box('woodDark',-11.65+s*0.715,1.4,16.2,0.13,2.3,0.34);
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
        for(let i=0;i<6;i++) box('woodDark',s*14.8,2.47,16.4+i*2.6,0.36,4.4,0.24);
        for (const offset of [3,8.8,14.6]) {
          const x=s*offset;
          cyl('stoneDark',x,0.5,29.7,0.47,0.48);
          cyl('woodLight',x,2.61,29.7,0.32,3.8);
          cyl('gold',x,0.82,29.7,0.34,0.14);
          box('woodDark',x,4.43,29.7,0.92,0.3,0.92);
          block(x,29.7,0.8,0.8,'column');
        }
        planter(s*4.1,30.95);
        planter(s*13.45,27.9,0.27);
        const xf = s*7;
        cyl('metalDark',xf,4.35,25,0.05,0.5);
        attrs.push(group(`${point(xf,4.1,25)} rotating-object="speed: 112"`,repeat(4,i=>group(`rotation="0 ${i*90} 0"`,
          part('woodDark','box; width: 1.26; height: 0.045; depth: 0.23',0.64,0,0)))));
      }
      // Deep eaves, stepped fascia and two overlapping hipped roofs.
      box('ceilingWood',0,4.63,23,33,0.16,17);
      box('woodDark',0,4.77,23,33.2,0.22,17.2);
      mesh('hip','tealRoof',0,6.13,23,33.4,2.52,17.4);
      box('gold',0,4.85,23,33.34,0.07,17.34);
      mesh('hip','tealRoof',0,7.35,23,16,1.32,8);
      box('signBoard',0,4.28,30.1,7.6,1.45,0.18);
      sign('signLogo',0,4.28,30.21,6.6,1.42);
      for(let i=0;i<27;i++) box('wood',-10.38+i*0.275,2.35,16.4,0.2,4.12,0.17);
      box('signBoard',-6.8,3,16.54,6.3,1.4,0.08);
      sign('signReception',-6.8,3,16.6,6,1.17);
      for(const x of [6,9,12]) sign('artHaven',x,2.5,16.35,2,2.5);
      solid('woodDark',-4.5,0.8,21.6,9,1.06,0.8,'desk');
      for(let i=0;i<36;i++) box('woodLight',-8.9+i*0.25,0.81,22,0.09,0.91,0.05);
      box('stone',-4.5,1.365,21.6,9.3,0.1,1);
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
    }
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
      const jets = (count, radius, height, offset) => repeat(count,i=> {
        const a=360*i/count;
        return group(`${point(x+radius*Math.sin(rad*a),y+offset,z+radius*Math.cos(rad*a))} rotation="12 ${a} 0" fountain-jet="phase: ${i}; speed: ${spa?5:2.5}"`,
          part('waterJet',`cone; radiusBottom: 0.055; radiusTop: 0.013; height: ${height}; segmentsRadial: 7`,0,height/2,0));
      });
      attrs.push(spa?jets(8,1.1,0.35,0.04):jets(8,0.8,0.95,0.86)+jets(4,0.36,0.88,1.72));
    }
    function garden() {
      fountain(0,43,0.09);
      fountain(0,-14,0.08);
      box('deckWood',0,0.12,-33,9,0.24,7);
      for (const s of sides) {
        for (const z of [-36.2,-29.8]) solid('wood',s*3.9,1.82,z,0.25,3.16,0.25,'post');
        box('woodDark',0,3.45,-33+3.2*s,9,0.26,0.26);
        cyl('metalDark',s*2.3,3.3,-33,0.025,0.65);
        box('lantern',s*2.3,2.8,-33,0.3,0.46,0.3);
        planter(s*3,-29.95,0.24);
        for (const z of [9,-3,-23]) {
          solid('woodLight',s*2.85,0.48,z,0.57,0.1,1.85,'bench');
          box('wood',s*3.12,0.78,z,0.09,0.46,1.85);
          for(const end of sides) box('metalDark',s*2.85,0.23,z+end*0.76,0.46,0.46,0.09);
        }
      }
      for(let i=-9;i<=9;i++) box('woodLight',i*0.47,3.64,-33,0.15,0.12,7.85);
      box('signBoard',0,3.34,-29.6,4,0.8,0.1);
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
        cyl('woodLight',x,0.71,z+0.72,0.27,0.07);
        cyl('metalDark',x,0.44,z+0.72,0.05,0.52);
      }
      solid('woodDark',37,0.73,-1.85,5.4,1.1,0.54,'bar');
      box('stone',37,1.31,-1.85,5.7,0.09,0.74);
      solid('wood',37,1.35,-4,5.2,2.34,0.28,'shelf');
      for (const y of [1.4,1.9]) {
        box('woodLight',37,y,-3.75,4.9,0.06,0.42);
        for(let i=0;i<12;i++) cyl(i%3?'bottleGreen':'bottleAmber',34.9+0.38*i,y+0.19,-3.66,0.067,0.32);
      }
      for (const x of [34.55,39.45]) for(const z of [-4,-1.3]) cyl('wood',x,1.48,z,0.11,2.6);
      for (const x of [35.55,37,38.45]) {
        cyl('metalDark',x,0.56,-1.04,0.056,0.76);
        cyl('woodLight',x,0.97,-1.04,0.24,0.1);
      }
      mesh('hip','thatch',37,3.38,-2.45,7.4,1.24,5.15);
      box('signBoard',37,2.56,-1.16,4.86,0.88,0.11);
      sign('signPool',37,2.56,-1.09,4.3,0.84);
      fountain(37.6,12.3,0.18,true);
      infoBoard('pool',19,0.06,16.3,16);
      light(26,1,5,52,'#62efff');
      light(37,2.3,-1,18);
    }
    function landscape() {
      const palms = [[17,-7],[25,-7.8],[32,-7],[41,-6],[45,0],[46,9],[43,17],[33,19],[23,20],[8,0]];
      for(const s of sides) {
        for(const [x,z] of [[5.8,55],[5.9,61],[9.4,49.6],[9.4,36.4],[19.8,24],[19.8,33],
          [6,-5],[9,-15],[6.4,-23],[9,-31],[14,-37],[3.5,-41],[25,48],[35,34]]) palms.push([s*x,z]);
        for(const [x,z] of [[4.6,57],[4.6,61],[19,20],[19,28],[19,38],[2.1,10],[2.1,3],[2.1,-6],[4,-20],[2,-26],[7,-14],[6,32]]) {
          cyl('metalDark',s*x,0.4,z,0.087,0.8);
          cyl('lamp',s*x,0.84,z,0.1,0.17);
          cyl('gold',s*x,0.96,z,0.12,0.07);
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
        const x=Math.cos(a)*r, z=Math.sin(a)*r-9;
        if(Math.abs(x)<57 && z>-77 && z<64) continue;
        cyl('trunk',x,2.6,z,0.43,5.2);
        ball('leafDark',x,5.4,z,4.7,0.82);
        ball('leaf',x+2,6+i%4,z,3.5);
      }
      for(const [x,z,count] of [[-13,32,9],[6.5,32,9],[-7,-8.5,6],[4,-8.5,6],[-8,-19,7],[4,-19,7],
        [-7,-26,6],[3,-26,6],[11,-5.8,45],[12,15.1,6],[30,15.4,8],[-11,12,11],[4,12,7]]) {
        for(let i=0;i<count;i++) {
          const px=x+i*0.72, pz=z+0.24*Math.cos(i*3);
          ball(i%2?'leaf':'leafDark',px,0.38,pz,0.65,0.9);
          for(let j=0;j<5;j++) ball(['flowerPink','flowerWhite','flowerGold'][i%3],px+Math.sin(j*7)*0.4,0.83+0.05*Math.cos(j*3),pz+Math.sin(j*2)*0.33,0.1,0.76);
        }
      }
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
      box('ceilingWood',cx,4.45,cz,21.4,0.16,15.4);
      box('woodDark',cx,4.6,cz,21.6,0.22,15.6);
      box('gold',cx,4.72,cz,21.65,0.06,15.65);
      mesh('hip','thatch',cx,6.2,cz,23.4,3.0,17.0);
      box('woodDark',cx,4.25,10.6,20.4,0.9,0.3);
      box('signBoard',cx,4.25,10.82,9.0,1.05,0.12);
      sign('signDining',cx,4.25,10.9,8.6,1.0);
      solid('woodDark',cx,0.78,-0.8,13.4,1.06,0.8,'counter');
      box('marble',cx,1.35,-0.8,13.8,0.1,1.0);
      for (let i=0;i<40;i++) box('woodLight',-35.4+i*0.33,0.8,-0.38,0.16,0.9,0.04);
      solid('wood',cx,1.4,-3.45,13.4,2.34,0.35,'shelf');
      for (const y of [1.45,2.0,2.55]) {
        box('woodLight',cx,y,-3.2,13.1,0.06,0.42);
        for (let i=0;i<14;i++) cyl(i%3?'bottleGreen':'bottleAmber',-35.0+0.47*i,y+0.19,-3.12,0.062,0.3);
      }
      box('metalLight',-36.3,0.7,-2.2,3.2,0.9,0.8);
      block(-36.3,-2.2,3.2,0.8,'kitchen');
      box('metalLight',-36.3,3.05,-2.0,3.4,0.32,0.9);
      cyl('metalDark',-36.3,3.65,-2.0,0.08,1.0);
      box('metalDark',-22.3,0.85,-2.8,1.5,1.2,0.8);
      box('screen',-22.3,0.9,-2.38,1.15,0.75,0.04);
      for (let i=0;i<6;i++) {
        const x=-34.25+i*2.1;
        cyl('metalDark',x,0.42,0.15,0.05,0.72);
        cyl('metalDark',x,0.08,0.15,0.25,0.05);
        cyl('woodLight',x,0.8,0.15,0.22,0.07);
        block(x,0.15,0.42,0.42,'stool');
      }
      for (const x of [-34.5,-23.5]) for (const z of [2.4,5.6,8.8]) diningSet(x,0.27,z);
      for (const x of [-34.5,-23.5]) for (const z of [2.4,5.6,8.8]) {
        cyl('metalDark',x,3.75,z,0.015,1.15);
        box('lantern',x,3.0,z,0.24,0.4,0.24);
        cyl('gold',x,3.22,z,0.16,0.05);
      }
      for (const [x,z] of [[-35.0,11.6],[-23.0,11.6],[-38.2,12.2],[-19.8,12.2]]) planter(x,z);
      flowerStrip(-37.0,13.8,5,90,0.62);
      flowerStrip(-21.0,13.8,5,90,0.62);
      infoBoard('dining',-20.5,0.06,13.9,0);
      light(cx,3.5,4.5,26);
      light(cx,3.0,-1.5,14);
    }
    function villas() {
      box('path',-17.4,0.025,-20.5,3.0,0.06,69);
      box('paving',-36.0,0.024,-55.0,38.0,0.055,3.2);
      box('paving',-29.5,0.03,-58.3,2.8,0.055,4.4);
      box('paving',-46.5,0.03,-58.3,2.8,0.055,4.4);
      box('hedge',-55.5,1,-68.5,0.8,2,15);
      box('hedge',-37,1,-75.8,36,2,0.8);
      for (const x of [-24,-32,-46,-53]) {
        cyl('metalDark',x,0.45,-53.2,0.08,0.9);
        box('lantern',x,1.0,-53.2,0.26,0.42,0.26);
        cyl('gold',x,1.24,-53.2,0.18,0.06);
      }
      flowerStrip(-25.5,-53.2,4,0,0.62);
      flowerStrip(-50.5,-53.2,4,0,0.62);

      // Garden Villa — single-storey thatched pavilion with veranda.
      const gx=-29.5, gz=-66.0;
      box('stone',gx,0.13,gz,14.8,0.26,12.6);
      box('woodLight',gx,0.285,gz,13.6,0.05,11.4);
      box('deckWood',gx,0.28,-58.8,11.2,0.18,2.4);
      box('stone',gx,0.1,-57.25,3.2,0.2,0.8);
      solid('plaster',gx,2.15,-72.0,14.4,3.9,0.3,'wall');
      for (const s of sides) {
        solid('stone',gx+s*7.1,0.55,gz,0.34,0.9,12.0,'wall');
        box('glass',gx+s*7.1,2.3,gz,0.08,2.75,11.8);
        for (let i=0;i<4;i++) box('woodDark',gx+s*7.1,2.3,-70.2+i*3.0,0.14,2.8,0.16);
      }
      for (const [x,w] of [[-33.475,6.25],[-25.525,6.25]]) {
        solid('stone',x,0.55,-60.0,w,0.7,0.3,'wall');
        box('glass',x,2.3,-60.0,w-0.2,2.75,0.08);
        box('woodDark',x,3.85,-60.0,w,0.18,0.2);
      }
      box('glass',gx-0.8,3.25,-60.0,1.7,0.85,0.06);
      box('woodDark',gx,4.15,-60.0,14.4,0.95,0.3);
      villaDoor('garden-villa-door',gx-0.8,-60.0,'Open Garden Villa door');
      box('signBoard',gx-3.6,4.12,-59.82,4.3,0.72,0.08);
      sign('signGardenVilla',gx-3.6,4.12,-59.76,4.0,0.66);
      box('ceilingWood',gx,4.55,gz,15.2,0.14,13.0);
      box('woodDark',gx,4.7,gz,15.4,0.22,13.2);
      box('gold',gx,4.78,gz,15.45,0.06,13.25);
      mesh('hip','thatch',gx,6.05,gz,16.6,2.7,14.4);
      for (const [x,z] of [[-36.6,-72.0],[-22.4,-72.0],[-36.6,-60.0],[-22.4,-60.0]]) post(x,z,0.26,4.0);
      box('rug',gx,0.315,-68.5,4.2,0.02,3.2);
      solid('woodDark',gx,0.48,-69.2,2.4,0.38,2.2,'bed');
      box('fabricWhite',gx,0.75,-69.2,2.25,0.28,2.05);
      box('fabricTeal',gx,0.9,-68.6,2.25,0.09,1.02);
      for (const s of sides) box('fabricIvory',gx+s*0.55,0.96,-70.0,0.9,0.16,0.45);
      box('woodLight',gx,1.35,-70.3,2.6,1.6,0.12);
      for (const s of sides) {
        solid('wood',gx+s*1.65,0.62,-69.8,0.6,0.58,0.5,'table');
        cyl('lamp',gx+s*1.65,1.05,-69.8,0.12,0.2);
        cyl('gold',gx+s*1.65,1.18,-69.8,0.14,0.04);
      }
      sign('artHaven',gx+3.6,2.3,-71.8,2.0,2.5);
      box('rug',-32.6,0.315,-63.2,3.6,0.02,2.8);
      box('woodDark',-34.3,0.62,-63.2,0.95,0.32,2.3);
      box('fabricIvory',-34.0,0.82,-63.2,0.24,0.22,2.2);
      box('fabricGold',-34.25,0.9,-63.8,0.26,0.4,0.75,0,0,8);
      chair(-30.8,0.31,-63.2,90,'fabricGold');
      table(-32.2,0.31,-63.2,0.8,0.65,'woodLight');
      solid('woodDark',-23.2,1.15,-66.5,0.75,1.8,2.4,'cabinet');
      box('mirror',-23.6,1.4,-66.5,0.05,1.2,1.8);
      cyl('metalDark',gx,4.0,-66.0,0.04,0.5);
      attrs.push(group(`${point(gx,3.75,-66.0)} rotating-object="speed: 95"`,repeat(4,i=>group(`rotation="0 ${i*90} 0"`,
        part('woodDark','box; width: 1.15; height: 0.045; depth: 0.2',0.6,0,0)))));
      model('lounger',gx-2.5,0.37,-58.8,0);
      block(gx-2.5,-58.8,0.71,1.95,'lounger');
      chair(gx+2.4,0.37,-58.8,0,'fabricGold');
      table(gx+2.4,0.37,-58.8,0.7,0.7,'woodLight');
      for (const [x,z] of [[-35.6,-58.2],[-23.4,-58.2]]) planter(x,z,0.37);
      light(gx,3.1,-62.5,16);

      // Lagoon Villa — two-level modern residence with upper balcony.
      const lx=-46.5, lz=-66.0;
      box('stone',lx,0.13,lz,13.8,0.26,12.2);
      box('marble',lx,0.285,lz,12.8,0.05,11.2);
      box('deckWood',lx,0.28,-58.8,10.8,0.18,2.4);
      box('stone',lx,0.1,-57.25,3.0,0.2,0.8);
      solid('plaster',lx,1.9,-71.9,13.4,3.5,0.3,'wall');
      for (const s of sides) {
        solid('stone',lx+s*6.6,0.55,lz,0.34,0.8,11.9,'wall');
        box('glass',lx+s*6.6,2.2,lz,0.08,2.5,11.7);
        for (let i=0;i<4;i++) box('woodDark',lx+s*6.6,2.2,-70.0+i*3.0,0.14,2.6,0.16);
      }
      for (const [x,w] of [[-50.225,5.75],[-42.775,5.75]]) {
        solid('stone',x,0.55,-60.0,w,0.7,0.3,'wall');
        box('glass',x,2.2,-60.0,w-0.2,2.5,0.08);
      }
      box('glass',lx-0.8,3.13,-60.0,1.7,0.55,0.06);
      villaDoor('lagoon-villa-door',lx-0.8,-60.0,'Open Lagoon Villa door');
      box('signBoard',lx-3.4,3.2,-59.82,4.0,0.66,0.08);
      sign('signLagoonVilla',lx-3.4,3.2,-59.76,3.7,0.6);
      // Upper floor slab and ceiling, split around the stairwell (x -42.6..-40.725, z -66.1..-62.4).
      for (const [x0,x1,z0,z1] of [[-53.4,-42.6,-72.1,-59.9],[-42.6,-39.6,-72.1,-66.1],[-42.6,-39.6,-62.4,-59.9],[-40.725,-39.6,-66.1,-62.4]]) {
        span('woodDark',x0,x1,3.55,0.28,z0,z1);
        span('ceilingWood',Math.max(x0,-53.25),Math.min(x1,-39.75),3.72,0.08,Math.max(z0,-71.95),Math.min(z1,-60.05));
      }
      // Walkable upper floor (top 3.89 m): bedroom, stair landing and balcony.
      for (const [x0,x1,z0,z1] of [[-52.3,-42.6,-71.3,-61.0],[-42.6,-40.725,-71.3,-66.1],[-42.6,-40.725,-62.4,-61.0]]) {
        span('woodLight',x0,x1,3.875,0.03,z0,z1);
        walk(x0,x1,z0,z1,3.89);
      }
      walk(-51.6,-41.4,-61.0,-57.6,3.88);
      // Staircase along the east wall: 17 treads of 0.2 m rising south to the
      // landing; the 18th rise is the upper floor. Bottom step at z -67.5.
      const rise=(3.89-0.31)/18, sx=-41.65;
      for (let k=1;k<=17;k++) {
        const top=0.31+k*rise, z0=-67.5+(k-1)*0.3, zc=z0+0.15;
        box('plaster',sx,(0.31+top-0.04)/2,zc,1.8,top-0.04-0.31,0.3);
        box('deckWood',sx,top-0.02,zc,1.82,0.04,0.32);
        walk(-42.55,-40.75,z0,z0+0.3,top);
        if (k%4===1) box('railPost',-42.6,top+0.475,zc,0.05,0.95,0.05);
      }
      // Sloped handrail (bottom 1.26 m at z -67.5, top 4.64 m at z -62.4), stair
      // wall under the upper east wall, and the wall closing the space under the landing.
      box('rail',-42.6,2.95,-64.95,0.06,0.06,6.12,0,-33.5);
      box('plaster',-40.62,1.86,-63.825,0.25,3.1,7.35);
      box('plaster',-42.6,1.86,-61.275,0.1,3.1,2.25);
      // Upstairs glass balustrade around the stairwell.
      box('glass',-42.6,4.39,-64.25,0.04,1.0,3.7);
      box('gold',-42.6,4.92,-64.25,0.08,0.06,3.75);
      box('glass',-41.66,4.39,-66.1,1.87,1.0,0.04);
      box('gold',-41.66,4.92,-66.1,1.95,0.06,0.08);
      for (const [x,z] of [[-42.6,-66.1],[-42.6,-62.4],[-40.75,-66.1]]) box('woodDark',x,4.4,z,0.07,1.04,0.07);
      // Stair colliders: a balustrade on every level, the walls at ground level and
      // the upstairs stairwell rail above head height of anyone on the stairs.
      levelBlock(-42.6,-64.95,0.1,5.1,'balustrade',-1,9);
      block(-42.6,-61.275,0.1,2.25,'wall');
      block(-40.62,-63.825,0.25,7.35,'wall');
      levelBlock(-41.66,-66.1,1.9,0.1,'rail',3.6,9);
      box('deckWood',lx,3.78,-59.3,10.4,0.2,3.4);
      for (const x of [-50.6,-42.4]) post(x,-57.8,0.2,2.9);
      box('glass',lx,4.35,-57.65,10.4,0.95,0.06);
      box('gold',lx,4.85,-57.65,10.5,0.06,0.12);
      for (const s of sides) {
        box('glass',lx+s*5.1,4.35,-59.3,0.06,0.95,3.3);
        box('gold',lx+s*5.1,4.85,-59.3,0.12,0.06,3.4);
      }
      for (const x of [-48.6,-44.4]) chair(x,3.88,-58.5,0,'fabricTeal','woodLight');
      table(lx,3.88,-58.3,0.9,0.65,'woodLight');
      for (const x of [-50.5,-42.5]) planter(x,-58.2,3.88);
      box('plaster',lx,5.3,-71.4,12.0,3.0,0.25);
      for (const s of sides) box('plaster',lx+s*5.9,5.3,-66.2,0.25,3.0,10.4);
      // Upstairs glass front with an open doorway (x -45.9..-44.35) onto the balcony.
      box('glass',-49.1,5.3,-61.0,6.4,2.7,0.08);
      box('glass',-42.525,5.3,-61.0,3.65,2.7,0.08);
      box('woodDark',-45.125,6.45,-61.0,1.55,0.4,0.16);
      for (const x of [-45.95,-44.3]) box('woodDark',x,5.3,-61.0,0.1,2.8,0.18);
      for (let i=0;i<5;i++) box('woodDark',-51.4+i*2.45,5.3,-61.0,0.12,2.8,0.16);
      box('ceilingWood',lx,6.85,lz,13.0,0.12,11.8);
      box('woodDark',lx,6.94,lz,13.4,0.18,12.2);
      box('gold',lx,7.03,lz,13.45,0.05,12.25);
      mesh('hip','tealRoof',lx,7.95,lz,15.2,2.2,13.8);
      box('rug',-49.5,0.315,-65.5,4.4,0.02,3.8);
      box('woodDark',-51.6,0.62,-65.5,0.95,0.32,2.8);
      box('fabricIvory',-51.3,0.82,-65.5,0.24,0.22,2.7);
      box('fabricTeal',-51.55,0.9,-65.0,0.26,0.4,1.7,0,0,8);
      table(-48.4,0.31,-65.5,0.9,0.8,'woodLight');
      chair(-47.0,0.31,-65.5,90,'fabricGold');
      // Dining table sits west of the staircase.
      table(-44.8,0.31,-64.0,1.5,0.85,'woodLight');
      chair(-44.8,0.31,-65.05,180,'fabricIvory');
      chair(-44.8,0.31,-62.95,0,'fabricIvory');
      solid('woodDark',-43.0,0.9,-70.2,3.2,1.3,0.7,'counter');
      box('marble',-43.0,1.58,-70.2,3.4,0.08,0.85);
      box('rug',lx,3.905,-68.2,3.8,0.02,3.0);
      solid('woodDark',lx,4.1,-68.6,2.2,0.34,2.0,'bed');
      box('fabricWhite',lx,4.35,-68.6,2.05,0.25,1.85);
      box('fabricGold',lx,4.49,-68.1,2.05,0.08,0.9);
      box('woodLight',lx,4.9,-69.6,2.35,1.3,0.12);
      cyl('lampCool',lx-1.6,5.4,-68.4,0.14,0.24);
      model('lounger',lx+2.2,0.37,-58.8,0);
      block(lx+2.2,-58.8,0.71,1.95,'lounger');
      for (const [x,z] of [[-52.6,-58.2],[-40.4,-58.2]]) planter(x,z,0.37);
      light(lx,3.0,-62.5,16);
      // Upper level colliders (apply only to a guest whose body reaches above 3 m).
      const up=(x,z,w,d,tag)=>levelBlock(x,z,w,d,tag,3,9);
      up(lx,-71.4,12.2,0.3,'wall');
      for (const s of sides) up(lx+s*5.9,-66.2,0.3,10.4,'wall');
      up(-49.1,-61.0,6.4,0.2,'glass');
      up(-42.525,-61.0,3.65,0.2,'glass');
      up(lx,-68.6,2.3,2.1,'bed');
      up(lx,-57.65,10.4,0.15,'rail');
      for (const s of sides) up(lx+s*5.1,-59.3,0.15,3.4,'rail');
      for (const x of [-50.5,-42.5]) up(x,-58.2,0.8,0.8,'pot');
      up(lx,-58.3,0.9,0.65,'table');
      light(lx,6.2,-66.5,12,'#ffe6bd');

      box('signBoard',-38,2.4,-60.2,3.2,0.7,0.1);
      sign('signVillas',-38,2.4,-60.12,3.0,0.64);
      for (const s of sides) box('woodDark',-38+s*1.6,1.2,-60.2,0.12,2.4,0.12);
      infoBoard('villas',-38,0.06,-59.6,0);
      for (const [x,z,size] of [[-38.0,-65.5,0.75],[-20.8,-63.0,0.9],[-54.8,-73.2,0.85],[-22.0,-73.5,0.85],[-38.0,-74.0,0.9]]) {
        model('palm',x,0,z,Math.round(x+z),size);
        block(x,z,0.55,0.55,'palm');
        foliage(x+0.3,z,0.72*size);
      }
      flowerStrip(-34.0,-57.6,2,0,0.6);
      flowerStrip(-42.0,-57.6,2,0,0.6);
    }
    function conference() {
      const cx=38, cz=-38.5;
      box('path',38,0.023,-13.0,4.0,0.06,17.0);
      box('paving',38,0.024,-24.5,20,0.055,6.5);
      box('stone',cx,0.11,cz,24.8,0.22,17.6);
      box('carpet',cx,0.245,-41.5,23.4,0.05,11.0);
      box('marble',cx,0.245,-33.0,23.4,0.05,6.0);
      solid('plaster',cx,2.4,-47.1,24.2,4.4,0.3,'wall');
      for (const s of sides) solid('plaster',cx+s*11.9,2.4,cz,0.3,4.4,17.0,'wall');
      for (const [x,w] of [[30.55,8.9],[45.45,8.9]]) {
        solid('stone',x,0.55,-30.0,w,0.9,0.34,'wall');
        box('glass',x,2.35,-30.0,w-0.25,2.9,0.08);
        for (let i=0;i<6;i++) box('woodDark',x-w/2+0.5+i*(w-1)/5,2.35,-30.0,0.1,2.95,0.16);
      }
      box('plaster',cx,4.1,-30.0,24.0,1.0,0.32);
      for (const [x,w] of [[29.65,7.1],[46.35,7.1]]) {
        solid('plaster',x,2.15,-36.0,w,3.9,0.28,'wall');
        for (let i=0;i<5;i++) box('woodLight',x-w/2+0.6+i*(w-1.2)/4,2.1,-35.82,0.14,3.2,0.08);
      }
      for (const x of [33.2,42.8]) box('woodDark',x,2.0,-36.0,0.22,3.8,0.32);
      box('ceilingWood',cx,4.7,cz,24.6,0.14,17.4);
      box('woodDark',cx,4.85,cz,25.0,0.25,17.8);
      box('tealRoof',cx,5.15,cz,26.0,0.4,18.4);
      box('gold',cx,4.95,cz,25.05,0.06,17.85);
      mesh('hip','tealRoof',cx,6.15,-40.0,13.0,1.6,8.0);
      box('ceilingWood',cx,4.75,-27.25,25.0,0.16,6.0);
      box('woodDark',cx,4.85,-24.2,25.2,1.0,0.25);
      box('tealRoof',cx,5.05,-27.25,26.0,0.34,6.4);
      box('gold',cx,4.9,-27.25,25.2,0.06,6.2);
      for (const x of [31.0,45.0]) post(x,-25.2,0.2,4.2);
      box('signBoard',cx,4.85,-24.04,9.8,1.2,0.14);
      sign('signConference',cx,4.85,-23.94,9.4,1.14);
      solid('woodDark',31.0,0.85,-33.5,4.6,1.05,0.8,'desk');
      box('marble',31.0,1.42,-33.5,4.8,0.09,1.0);
      for (let i=0;i<16;i++) box('woodLight',28.9+i*0.28,0.85,-33.08,0.12,0.88,0.04);
      box('metalDark',31.7,1.7,-33.5,0.08,0.22,0.18);
      box('screen',31.7,1.96,-33.5,0.65,0.4,0.06);
      sign('artHaven',26.28,2.5,-33.5,2.0,2.5,90);
      box('rug',45.0,0.275,-33.0,4.0,0.02,3.0);
      chair(43.5,0.27,-32.8,180,'fabricTeal','metalDark');
      chair(46.5,0.27,-32.8,180,'fabricTeal','metalDark');
      table(45.0,0.27,-33.6,0.85,0.7,'marble');
      solid('woodDark',38,0.55,-45.4,14.0,0.6,3.2,'stage');
      box('woodLight',38,0.89,-45.4,14.2,0.07,3.3);
      box('gold',38,0.55,-43.78,14.2,0.05,0.06);
      box('signBoard',38,3.15,-46.9,10.6,4.6,0.1);
      sign('signPresentation',38,3.15,-46.82,10.1,4.35);
      solid('woodDark',32.8,0.9,-44.8,0.7,1.3,0.5,'lectern');
      box('gold',32.8,1.58,-44.8,0.85,0.07,0.6);
      box('screen',32.8,1.72,-44.6,0.4,0.24,0.04);
      for (const z of [-38.2,-40.0,-41.8,-43.6]) {
        for (let i=0;i<8;i++) chair(30.5+i*2.14,0.27,z,0,'fabricTeal','metalDark');
        box('wood',38,1.0,z-0.68,15.8,0.06,0.55);
        for (const x of [30.5,35.3,40.7,45.5]) box('metalDark',x,0.62,z-0.68,0.07,0.7,0.07);
        block(38,z-0.35,16.2,1.35,'desk');
      }
      for (const x of [32.0,38.0,44.0]) cyl('lamp',x,1.12,-40.5,0.1,0.18);
      for (const x of [27.5,48.5]) for (const z of [-31.5,-26.6]) planter(x,z);
      for (const z of [-33.0,-41.5]) box('lampCool',38,4.58,z,12,0.08,0.65);
      infoBoard('conference',42.8,0.06,-23.0,0);
      flowerStrip(29.5,-22.8,5,0,0.65);
      flowerStrip(46.5,-22.8,5,0,0.65);
      light(cx,3.6,-38.5,28,'#ffe6bd');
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
      for (const s of sides) solid('plaster',cx+s*11.1,2.15,cz,0.3,4.0,11.9,'wall');
      for (const [x,w] of [[-43.05,8.1],[-28.95,8.1]]) {
        solid('stone',x,0.55,-29.8,w,0.9,0.34,'wall');
        box('glass',x,2.3,-29.8,w-0.25,2.8,0.08);
        for (let i=0;i<5;i++) box('woodDark',x-w/2+0.7+i*(w-1.4)/4,2.3,-29.8,0.1,2.85,0.16);
      }
      box('plaster',cx,4.05,-29.8,22.2,1.0,0.32);
      box('signBoard',cx,4.0,-29.6,9.0,1.0,0.12);
      sign('signFitness',cx,4.0,-29.52,8.6,0.94);
      box('ceilingWood',cx,4.65,cz,22.8,0.14,13.0);
      box('woodDark',cx,4.8,cz,23.2,0.24,13.4);
      box('gold',cx,4.9,cz,23.25,0.06,13.45);
      mesh('hip','tealRoof',cx,6.1,cz,25.0,2.6,15.2);
      for (let i=0;i<10;i++) box('woodLight',-46.0+i*2.2,4.55,-27.9,0.16,0.14,3.2);
      for (const x of [-46.8,-25.2]) post(x,-26.8,0.2,4.0);
      box('metalLight',-25.12,2.2,-36.0,0.05,2.6,8.0);
      box('glass',-25.06,2.2,-36.0,0.03,2.5,7.9);
      for (const y of [0.9,3.5]) box('gold',-25.05,y,-36.0,0.08,0.06,8.1);
      solid('woodDark',-30.0,0.85,-32.4,4.2,1.05,0.8,'desk');
      box('marble',-30.0,1.42,-32.4,4.4,0.08,1.0);
      for (let i=0;i<14;i++) box('woodLight',-31.8+i*0.28,0.85,-31.98,0.12,0.88,0.04);
      box('metalDark',-29.5,1.7,-32.4,0.08,0.22,0.18);
      box('screen',-29.5,1.96,-32.4,0.65,0.4,0.06);
      box('towel',-28.3,1.55,-32.4,0.45,0.22,0.38);
      cyl('metalLight',-32.5,0.85,-32.5,0.2,1.1);
      for (const x of [-45.2,-42.8,-40.4,-38.0]) {
        const z=-40.0;
        box('gymPad',x,0.38,z,0.78,0.14,1.85);
        for (const s of sides) box('gymFrame',x+s*0.36,0.48,z,0.06,0.12,1.85);
        box('gymAccent',x,0.48,z+0.78,0.78,0.22,0.45);
        for (const s of sides) box('gymFrame',x+s*0.32,1.0,z+0.7,0.07,1.0,0.07);
        box('screen',x,1.42,z+0.75,0.66,0.36,0.06);
        box('metalLight',x,1.12,z+0.62,0.78,0.05,0.06);
        block(x,z,1.0,2.1,'treadmill');
      }
      for (const x of [-33.5,-30.8,-28.1]) {
        const z=-36.5;
        box('gymFrame',x,0.3,z+0.45,0.55,0.08,0.1);
        box('gymFrame',x,0.3,z-0.45,0.55,0.08,0.1);
        box('gymFrame',x,0.34,z,0.1,0.1,1.0);
        mesh('column','gymAccent',x,0.6,z+0.42,0.24,0.1,0.24,0,0,90);
        box('gymFrame',x,0.85,z+0.42,0.08,0.95,0.08);
        box('gymFrame',x,1.3,z+0.38,0.55,0.06,0.08);
        for (const s of sides) box('gymPad',x+s*0.24,1.28,z+0.38,0.08,0.12,0.1);
        box('gymFrame',x,0.72,z-0.35,0.07,0.7,0.07);
        box('gymPad',x,1.08,z-0.35,0.2,0.07,0.36);
        mesh('column','gold',x,0.42,z-0.05,0.03,0.48,0.03,0,0,90);
        for (const s of sides) box('black',x+s*0.24,0.46,z-0.05,0.16,0.04,0.12);
        block(x,z,0.72,1.3,'bike');
      }
      for (const y of [0.62,1.05]) {
        box('gymFrame',-26.0,y,-39.0,0.55,0.07,3.2);
        for (const z of [-40.4,-39.3,-38.2,-37.6]) {
          mesh('column','gymFrame',-26.0,y+0.12,z,0.028,0.44,0.028,0,0,90);
          for (const s of sides) mesh('column','black',-26.0+s*0.2,y+0.12,z,0.1,0.08,0.1,0,0,90);
        }
      }
      for (const z of [-40.5,-37.5]) box('gymFrame',-26.0,0.8,z,0.08,1.2,0.08);
      block(-26.0,-39.0,0.8,3.4,'rack');
      box('gymPad',-31.5,0.62,-39.8,0.36,0.1,1.6);
      for (const z of [-40.5,-39.1]) box('gymFrame',-31.5,0.45,z,0.3,0.42,0.08);
      for (const z of [-40.7,-38.9]) box('gymFrame',-31.5,1.05,z,0.08,1.2,0.08);
      mesh('column','metalLight',-31.5,1.4,-40.6,0.028,2.2,0.028,0,0,90);
      for (const x of [-32.4,-32.2,-30.8,-30.6]) mesh('column','black',x,1.4,-40.6,0.24,0.07,0.24,0,0,90);
      block(-31.5,-39.8,2.4,1.8,'bench');
      for (const x of [-44.0,-45.2]) box('fabricTeal',x,0.285,-33.2,0.78,0.02,2.0);
      cyl('stone',-40.0,0.3,-26.2,1.25,0.55);
      cyl('waterSmall',-40.0,0.605,-26.2,1.18,0.04);
      mesh('ring','stoneDark',-40.0,0.62,-26.2,1.28,1,1.28);
      block(-40.0,-26.2,2.6,2.6,'basin');
      solid('woodLight',-43.8,0.45,-23.8,0.55,0.1,1.85,'bench');
      for (const s of sides) box('metalDark',-43.8,0.23,-23.8+s*0.72,0.45,0.46,0.08);
      for (const [x,z] of [[-41.8,-23.6],[-38.5,-23.6],[-45.5,-27.8]]) planter(x,z);
      flowerStrip(-43.5,-23.2,4,0,0.65);
      flowerStrip(-28.5,-23.2,4,0,0.65);
      for (const z of [-34.0,-39.5]) box('lampCool',cx,4.62,z,14,0.08,0.7);
      infoBoard('fitness',-28.5,0.06,-27.8,0);
      for (const [x,z,size] of [[-48.8,-28.2,0.85],[-23.0,-28.5,0.85],[-48.8,-43.5,0.9],[-23.5,-43.5,0.9]]) {
        model('palm',x,0,z,Math.round(x+z),size);
        block(x,z,0.55,0.55,'palm');
        foliage(x+0.3,z,0.72*size);
      }
      light(-34,3.4,-35,26,'#eaf4ff');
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
      streetLamp(10.2,11.9);
      streetLamp(-2.5,6);           // central garden path
      streetLamp(2.5,-10);
      for (const z of [-6,-20,-34,-48]) streetLamp(-15.5,z);   // villa walk
      streetLamp(-20.2,-57.2);      // villa forecourt
      streetLamp(-38,-52.6);
      streetLamp(-54.6,-57.2);
      streetLamp(35.6,-9.5);        // conference walk
      streetLamp(40.4,-17.5);
      streetLamp(-21.5,-27.4);      // fitness walk
      streetLamp(-28,16.7);         // restaurant forecourt
      streetLamp(29.6,17.6);        // pool forecourt
      light(0,3.6,50,16);
      light(-15.6,3.6,-13,14);
      light(-15.6,3.6,-41,14);
    }
    grounds(); reception(); garden(); pool(); dining(); villas(); conference(); fitness(); landscape(); streets(); markers();
    for(let i=0;i<3;i++) attrs.push(group(`${point(0,70+i*10,-125+i*90)} cloud-drift="phase: ${i*100+35}"`,
      part('cloud','plane; width: 90; height: 42',0,0,0,'rotation="-90 0 0"')));
    return {batches, markup:attrs.join(''), walkable, poles};
  }

  A.registerComponent('resort-architecture', {
    init() {
      const hip = new T.CylinderGeometry(0.19,Math.SQRT1_2,1,4).rotateY(Math.PI/4);
      const geometry = {
        box:new T.BoxGeometry(), plane:new T.PlaneGeometry(), hip, bloom:new T.IcosahedronGeometry(1,0),
        column:new T.CylinderGeometry(1,1,1,32), ball:new T.SphereGeometry(1,10,7),
        bowl:new T.CylinderGeometry(1,0.36,1,28), ring:new T.TorusGeometry(1,0.058,8,48).rotateX(Math.PI/2)
      };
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
      for(const {shape,mat,matrices} of R.builders.batches.values()) {
        const material=R.materials.get(mat);
        const batch=new T.InstancedMesh(geometry[shape],material,matrices.length);
        matrices.forEach((m,i)=>batch.setMatrixAt(i,m));
        batch.receiveShadow = !material.isMeshBasicMaterial;
        batch.castShadow = batch.receiveShadow && !material.transparent && !['field','grass','path','plaza','deck'].includes(mat);
        root.add(batch);
      }
      this.el.setObject3D('scenery',root);
      R.builders.batches.clear();
    }
  });
  R.builders = { buildWorld };
})(window.Resort, window.AFRAME);
