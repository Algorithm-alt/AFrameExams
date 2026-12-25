// Run with puppeteer-core on NODE_PATH. --capture refreshes facility and villa previews.
const puppeteer = require('puppeteer-core');
const assert = require('node:assert/strict');
const path = require('node:path');
const capture = process.argv.includes('--capture');
const url = process.env.QA_URL || 'http://localhost/AFrameExams/';
const sleep = ms => new Promise(resolve => setTimeout(resolve,ms));

async function run(browser) {
  const page=await browser.newPage();
  const errors=[];
  const error = message => {if(errors.length<10) console.error(message); errors.push(message);};
  page.on('pageerror',e=>error(e.stack));
  page.on('requestfailed',r=>error(`${r.failure()?.errorText} ${r.url()}`));
  page.on('request',r=>{
    // A-Frame checks the sky textures with HEAD before loading them.
    if (!['GET','HEAD'].includes(r.method()) || /alex(%40|@)example\.com/i.test(r.url())) {
      error(`Unexpected ${r.method()} request to ${new URL(r.url()).pathname}`);
    }
  });
  page.on('response',r=>{if(r.status()>=400) error(`${r.status()} ${r.url()}`);});
  page.on('console',msg=>{
    if(msg.type()==='error') error(msg.text());
    if(msg.type()==='warn' && !msg.text().includes('GPU stall')) console.warn(msg.text());
  });
  const frame=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
  const click=async selector=>{await page.waitForSelector(selector,{visible:true}); await page.click(selector);};
  const view=()=>page.evaluate(()=>Resort.navigation.getView());
  const snapshot=async name=>{
    if (process.env.QA_SCREENSHOTS) await page.screenshot({path:path.join(process.env.QA_SCREENSHOTS,name+'.jpg'),quality:85});
  };
  await page.setViewport({width:1280,height:760});
  assert.equal((await page.goto(url,{waitUntil:'networkidle0'})).status(),200);
  await snapshot('landing');
  assert.equal(await page.$$eval('#cards article',els=>els.length),7);
  await page.evaluate(()=>window.scrollTo({top:document.querySelector('#facilities').offsetTop,behavior:'instant'}));
  await frame();
  await snapshot('cards');
  await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));
  const links=await page.$$('#site a[href^="#"]');
  assert(links.length>=17);
  for (const link of links) {
    const href=await link.evaluate(a=>a.hash);
    assert(await page.$(href),`Missing navigation target ${href}`);
    await link.evaluate(a=>a.scrollIntoView({block:'center',behavior:'instant'}));
    await link.click();
    await page.waitForFunction(h=>location.hash===h,{timeout:3000},href);
  }
  console.log(`Checked ${links.length} website links`);
  await page.evaluate(()=>window.scrollTo({top:document.querySelector('#accommodation').offsetTop,behavior:'instant'}));
  await page.waitForFunction(()=>[...document.querySelectorAll('#accommodation .villa img')].every(i=>i.complete&&i.naturalWidth>0),{timeout:10000});
  const site=await page.evaluate(()=>({
    villas:document.querySelectorAll('#accommodation .villa').length,
    villaImages:[...document.querySelectorAll('#accommodation .villa img')].map(i=>i.naturalWidth>0),
    diningFacts:document.querySelectorAll('#dining .facts div').length,
    experiences:document.querySelectorAll('#experiences .experience').length,
    cardLinks:document.querySelectorAll('#cards [data-enter]').length,
    placeholders:document.querySelectorAll('#contact .placeholder').length,
    inquiryTypes:document.querySelectorAll('#inq-type option').length,
  }));
  console.log('Website:',site);
  assert.equal(site.villas,2);
  assert(site.villaImages.every(Boolean));
  assert.equal(site.diningFacts,4);
  assert.equal(site.experiences,4);
  assert.equal(site.cardLinks,7);
  assert(site.placeholders>0 && site.inquiryTypes>2);
  await snapshot('accommodation');
  for (const [name,id] of [['dining-section','dining'],['experiences-section','experiences'],['contact-section','contact']]) {
    await page.evaluate(id=>window.scrollTo({top:document.querySelector('#'+id).offsetTop,behavior:'instant'}),id);
    await frame(); await snapshot(name);
  }
  await page.evaluate(()=>window.scrollTo({top:document.querySelector('#inquiry').offsetTop,behavior:'instant'}));
  await page.click('#inquiry-form button[type="submit"]');
  assert.equal(await page.$eval('#inquiry-feedback',e=>e.dataset.state),'error');
  assert.equal(await page.$eval('#inq-name',e=>e.getAttribute('aria-invalid')),'true');
  for (const choice of ['villa-garden','dining','villa-lagoon']) {
    await click(`[data-inquiry="${choice}"]`);
    assert.equal(await page.$eval('#inq-type',e=>e.value),choice);
    await page.evaluate(()=>document.querySelector('#inquiry-form').scrollIntoView({behavior:'instant'}));
  }
  await page.evaluate(()=>{
    const fields=document.querySelector('#inquiry-form').elements;
    fields.namedItem('name').value='  ';
    fields.email.value='invalid';
    fields.date.value='2000-01-01';
    fields.guests.value='1.5';
  });
  await click('#inquiry-form [type="submit"]');
  assert.deepEqual(await page.$$eval('#inquiry-form [aria-invalid]',els=>els.map(e=>e.name)),['name','email','date','guests']);
  await page.$eval('#inq-email',e=>{e.value='';});
  await page.type('#inq-name','Alex Guest');
  await page.type('#inq-email','alex@example.com');
  await page.type('#inq-requests','Window table <if available>');
  await page.evaluate(()=>{const d=new Date(Date.now()+30*864e5);document.querySelector('#inq-date').value=d.toISOString().slice(0,10);});
  await page.$eval('#inq-guests',e=>{e.value='3';});
  await page.click('#inquiry-form button[type="submit"]');
  assert.equal(await page.$eval('#inquiry-feedback',e=>e.dataset.state),'success');
  const feedback=await page.$eval('#inquiry-feedback',e=>e.textContent);
  assert(feedback.includes('no reservation has been made') && feedback.includes('Alex Guest') && feedback.includes('Window table <if available>'));
  await page.evaluate(()=>document.querySelector('#inquiry-feedback').scrollIntoView({behavior:'instant',block:'center'}));
  // Capture the copy payload without changing the developer's clipboard.
  await page.evaluate(()=>{navigator.clipboard.writeText=async text=>{window.testDraft=text;};});
  await click('#copy-enquiry');
  await page.waitForFunction(()=>document.querySelector('#copy-enquiry').textContent.includes('Copied'),{timeout:4000});
  const draft=await page.evaluate(()=>window.testDraft);
  assert(draft.includes('Lagoon Villa') && draft.includes('Guests: 3') && draft.includes('Window table'));
  await snapshot('inquiry');
  await page.type('#inq-requests',' please');
  assert(await page.$eval('#inquiry-feedback',el=>el.hidden),'Stale enquiry summary');
  await click('#inquiry-form [type="submit"]');
  await page.evaluate(()=>document.querySelector('#new-enquiry').scrollIntoView({behavior:'instant'}));
  await page.click('#new-enquiry');
  assert(await page.$eval('#inquiry-feedback',e=>e.hidden));
  assert.equal(await page.$eval('#inq-name',el=>el.value),'');
  await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));
  console.log('Website sections, links and enquiry validation OK');
  // Test autoplay first, then use its fresh three-second window for manual controls.
  const startSlide=Number(await page.$eval('#current-slide',el=>el.textContent));
  const beforeSlide=startSlide%3+1;
  await page.waitForFunction(n=>Number(document.querySelector('#current-slide').textContent)===n,{timeout:5000},beforeSlide);
  await click('#next');
  assert.equal(await page.$eval('#current-slide',el=>el.textContent),String(beforeSlide%3+1).padStart(2,'0'));
  await click('#prev');
  assert.equal(await page.$eval('#current-slide',el=>el.textContent),String(beforeSlide).padStart(2,'0'));
  await click('header [data-help]');
  await click('#help-modal .dismiss');
  await click('#enter-tour');
  await page.waitForFunction(()=>!document.querySelector('#hud').hidden || !document.querySelector('#reload').hidden,{timeout:65000});
  assert(await page.$eval('#reload',el=>el.hidden),await page.$eval('#stage',el=>el.textContent));
  await frame();
  const state=await page.evaluate(()=>{
    const scene=document.querySelector('a-scene');
    return {version:AFRAME.version, models:[...document.querySelectorAll('[data-model]')].filter(el=>el.getObject3D('mesh')).length,
      colliders:Resort.navigation.getColliders().static.length, renderer:scene.renderer.info.render,
      water:document.querySelector('#pool-water').getObject3D('mesh').material.name,
      facilities:Resort.facilityList().length,
      markers:document.querySelectorAll('[data-marker]').length,
      pathsClear:Resort.facilityList().every(f=>!Resort.navigation.collides(f.view.x,f.view.z))};
  });
  console.log('Scene:',state);
  // Cache-busting: every local stylesheet and script, including the lazily
  // loaded engine scripts, carries the same ?v= build as js/main.js.
  const versions=await page.evaluate(()=>[...document.querySelectorAll('script[src],link[rel="stylesheet"]')]
    .map(el=>new URL(el.src||el.href,location.href)).filter(u=>u.origin===location.origin)
    .map(u=>[u.pathname.split('/').pop(),u.searchParams.get('v')]));
  const build=versions.find(([file])=>file==='main.js')?.[1];
  assert(build && versions.length>=17 && versions.every(([,v])=>v===build),`Cache-busting versions: ${JSON.stringify(versions)}`);
  console.log(`Cache-busting: ${versions.length} local files at v=${build}`);
  await snapshot('arrival');
  assert.equal(state.facilities,7);
  assert.equal(state.markers,7);
  assert(state.models>60 && state.colliders>150 && state.pathsClear);
  assert.equal(state.water,'ah_water');
  const controller=()=>page.evaluate(()=>{
    const walk=document.getElementById('camera-rig').components['resort-walk'];
    const cam=walk.camera, guest=cam.guest, motion=guest.components['guest-motion'];
    const mesh=guest.getObject3D('mesh');
    return {...Resort.navigation.getView(),animation:motion.state,weight:motion.actions[motion.state].weight,
      speed:Math.hypot(walk.vx,walk.vz),grounded:walk.grounded, visible:guest.object3D.visible,
      pose:mesh.getObjectByName('LeftUpperArm').quaternion.x, turn:guest.object3D.rotation.y,
      camera:cam.camera.getWorldPosition(new THREE.Vector3()).toArray(),arm:cam.arm,zoom:cam.zoom};
  });
  const asset=await page.$eval('#guest',el=>{
    const model=el.getObject3D('mesh');
    const skin=model.getObjectByProperty('isSkinnedMesh',true);
    return {bones:skin.skeleton.bones.length,clips:model.animations.map(c=>c.name),triangles:skin.geometry.index.count/3};
  });
  console.log('Guest:',asset);
  assert(asset.bones>=12 && asset.triangles<10000);
  assert.deepEqual(asset.clips,['Idle','Walk','Run']);
  const plantError=await page.$eval('#guest',el=>{
    // Check the decoded GLB itself: planted ankle height and fore/aft travel, in metres.
    const motion=el.components['guest-motion'], model=el.getObject3D('mesh');
    const foot=model.getObjectByName('LeftFoot'), point=new THREE.Vector3();
    let error=0;
    for(const [clip,stride,stance] of [['Walk',1.52,.51],['Run',2.64,.29]]) {
      const {Idle,Walk,Run}=motion.actions;
      Idle.weight=0; Walk.weight=Number(clip==='Walk'); Run.weight=1-Walk.weight;
      const action=motion.actions[clip];
      for(let i=0;i<=32*stance;i++) {
        action.time=action.getClip().duration*i/32;
        motion.mixer.update(0);
        model.worldToLocal(foot.getWorldPosition(point));
        error=Math.max(error,Math.abs(point.y-.096),Math.abs(point.z-stride*(i/32-stance/2)));
      }
    }
    motion.move(0,0,0,true);
    return error;
  });
  assert(plantError<.001,`Planted ankle drift at clip keys: ${plantError}`);
  const idle=await controller();
  assert(!idle.firstPerson && idle.visible && idle.grounded && idle.arm>3 && idle.animation==='Idle');
  assert.equal(idle.y,.09);
  // Framing: guest fully visible, horizontally central (subtle shoulder offset) and
  // slightly below the centre of the screen. NDC: x right, y up, both -1..1.
  const framing=()=>page.evaluate(()=>{
    const rig=document.getElementById('camera-rig'), lens=rig.sceneEl.camera;
    lens.updateWorldMatrix(true,false);
    const inverse=lens.matrixWorld.clone().invert(), p=rig.object3D.position;
    const ndc=y=>{const v=new THREE.Vector3(p.x,p.y+y,p.z).applyMatrix4(inverse).applyMatrix4(lens.projectionMatrix);return [+v.x.toFixed(3),+v.y.toFixed(3)];};
    return {feet:ndc(0),hip:ndc(.95),head:ndc(1.8),fov:+lens.fov.toFixed(2),aspect:+lens.aspect.toFixed(2)};
  });
  // V eases between perspectives over 0.3 s; wait for it before checking the final pose.
  const switched=()=>page.waitForFunction(()=>document.querySelector('#camera-rig').components['resort-walk'].camera.blend>=1,{timeout:5000});
  const framed=await framing();
  console.log('Framing:',framed);
  assert(Math.abs(framed.hip[0])<.15 && framed.hip[0]<0,'Guest horizontally central with a subtle right-shoulder lens');
  assert(framed.hip[1]<-.05 && framed.hip[1]>-.4,'Guest centre slightly below the middle of the screen');
  assert(framed.head[1]<.5 && framed.feet[1]>-.85,'Guest fully visible with headroom');
  assert(Math.abs(framed.fov-62)<.5,'Third-person field of view');
  // The palm beside the arrival point fades rather than filling the frame.
  const arrivalPalm=()=>{
    const el=[...document.querySelectorAll('[data-model="palm"]')].find(e=>Math.hypot(e.object3D.position.x+5.8,e.object3D.position.z-55)<.2);
    let opacity=1; el.getObject3D('mesh').traverse(n=>{if(n.isMesh) opacity=Math.min(opacity,n.material.opacity);});
    return opacity;
  };
  assert(await page.evaluate(arrivalPalm)<.3,'Arrival palm beside the lens must fade');
  await frame();
  assert.notEqual((await controller()).pose,idle.pose);
  await page.evaluate(()=>Resort.animations.setTimePreset('day'));
  if(capture) {
    await page.evaluate(()=>{
      document.querySelector('#camera-rig').components['resort-walk'].camera.setFirst(true);
      document.querySelector('#hud').style.visibility='hidden';
      document.querySelectorAll('.marker').forEach(el=>{el.object3D.visible=false;});
    });
    const entrances=await page.evaluate(()=>Resort.getFacility('villas').entrances);
    for(const [id,x,z,yaw,pitch] of [
      ['reception',-5.6,40,-0.34,0.15],['pool',17.1,13.1,-0.63,-0.1],['garden',0,-5,0,0.04],
      ['dining',-29,18.2,0,0.1],['villas',-39.5,-48.0,-0.06,0.15],
      ['conference',38,-16.0,0,0.11],['fitness',-35.5,-20.0,0.04,0.09],
      ...Object.entries(entrances).map(([key,v])=>['villa-'+key,v.x,v.z,v.yaw,v.pitch]),
    ]) {
      await page.evaluate((x,z,yaw,pitch)=>Resort.navigation.applyView({x,z,yaw,pitch}),x,z,yaw,pitch);
      await frame(); await frame();
      const file=id.startsWith('villa-')?id:'facility-'+id;
      await page.screenshot({path:path.join(__dirname,'../assets/images/'+file+'.jpg'),quality:90});
    }
    await page.evaluate(()=>{
      document.querySelector('#hud').style.visibility='';
      document.querySelectorAll('.marker').forEach(el=>{el.object3D.visible=true;});
      document.querySelector('#camera-rig').components['resort-walk'].camera.setFirst(false);
      Resort.navigation.teleportToStart();
    });
    await frame();
  }
  const initial=await view();
  await page.keyboard.down('w');
  await frame(); await frame();
  const walking=await controller();
  assert(walking.animation==='Walk' && walking.speed>0 && walking.speed<2 && walking.weight>.5);
  assert(walking.camera[2]<idle.camera[2]);
  await snapshot('walking');
  await page.keyboard.press('v'); await switched(); await frame();
  assert.equal(await page.evaluate(()=>document.querySelector('a-scene').camera.fov),70,'First-person field of view');
  const movingFirst=await controller();
  // Speeds are recomputed from sin/cos each tick; allow one-ulp float noise.
  assert(movingFirst.firstPerson && movingFirst.z<walking.z && movingFirst.speed>=walking.speed-1e-9,
    `V while walking: ${JSON.stringify({walking,movingFirst})}`);
  await page.keyboard.press('v'); await frame();
  assert((await controller()).z<movingFirst.z,'V interrupted forward movement');
  await page.keyboard.down('Shift');
  await page.waitForFunction(()=>document.querySelector('#guest').components['guest-motion'].actions.Run.weight>.85);
  const running=await controller();
  assert(running.animation==='Run' && running.speed>walking.speed && running.z<walking.z);
  await snapshot('running');
  await page.keyboard.up('Shift');
  await page.keyboard.up('w');
  await page.waitForFunction(()=>!document.querySelector('#camera-rig').components['resort-walk'].vx);
  assert((await view()).z<initial.z);
  await page.keyboard.down('d');
  await page.waitForFunction(()=>document.querySelector('#guest').object3D.rotation.y<-1.2);
  await page.keyboard.up('d');
  await page.waitForFunction(()=>!document.querySelector('#camera-rig').components['resort-walk'].vx);
  const right=await controller();
  assert(right.turn<initial.yaw-.8 && right.x>running.x && right.speed===0);
  await page.keyboard.press('Space'); await frame();
  assert(!(await controller()).grounded);
  await page.waitForFunction(()=>document.querySelector('#camera-rig').components['resort-walk'].grounded);
  assert.equal((await view()).y,.09);
  await page.mouse.move(500,400); await page.mouse.down();
  await page.mouse.move(610,390,{steps:4}); await page.mouse.up();
  await frame();
  assert(Math.abs((await view()).yaw-initial.yaw)>0.04);
  await page.mouse.wheel({deltaY:-120}); await frame();
  const orbit=await controller();
  assert(orbit.arm<idle.arm && orbit.camera[0]!==right.camera[0]);
  await page.mouse.wheel({deltaY:120});
  await page.evaluate(()=>Resort.navigation.applyView({x:-7,z:17,yaw:0}));
  await frame();
  assert.equal((await view()).y,.27);
  await page.evaluate(()=>Resort.navigation.applyView({x:-7,z:17,yaw:Math.PI}));
  await frame();
  const wall=await controller();
  assert(wall.arm<.8 && wall.camera[2]>16.4,'Boom passed through reception wall');
  await snapshot('wall');
  await page.evaluate(()=>Resort.navigation.applyView({x:-7,z:17,yaw:0}));
  await page.keyboard.down('w');
  await page.waitForFunction(()=>Resort.navigation.getView().z<16.79 && !document.querySelector('#camera-rig').components['resort-walk'].vz,{timeout:5000});
  await page.keyboard.up('w'); await frame();
  const stopped=await controller();
  assert(stopped.z>=16.705 && stopped.animation==='Idle' && stopped.speed===0,'Wall collision and idle');
  await page.keyboard.press('v'); await switched(); await frame();
  const first=await controller();
  assert(first.firstPerson && !first.visible && Math.abs(first.camera[1]-first.y-1.64)<.001);
  assert.deepEqual([first.x,first.y,first.z],[stopped.x,stopped.y,stopped.z]);
  await page.keyboard.press('v'); await switched(); await frame();
  const third=await controller();
  assert(!third.firstPerson && third.visible);
  assert.deepEqual([third.x,third.y,third.z],[first.x,first.y,first.z]);
  console.log('Idle, walking, running, turn, jump, floors, camera, obstruction and V OK');

  // ---- Chase camera: sustained movement, tracking, distance, heading, obstruction and orbit ----
  // Every rendered frame is sampled in the page while keys are held. Duration is
  // simulated time with resort-walk's 80 ms step cap, so a slow or busy machine
  // simulates the same motion as a fast one (wall-clock safety limit applies).
  const track=ms=>page.evaluate(ms=>new Promise(resolve=>{
    const rig=document.getElementById('camera-rig'), cam=rig.components['resort-walk'].camera;
    const palms=[...document.querySelectorAll('[data-model="palm"]')]
      .map(el=>[el.object3D.position.x,el.object3D.position.z,.27*el.object3D.scale.x]);
    const scene=rig.sceneEl, walk=rig.components['resort-walk'], view=scene.camera;
    const lens=new THREE.Vector3(), point=new THREE.Vector3(), inverse=new THREE.Matrix4(), out=[], limit=performance.now()+ms*10+5000;
    let sim=0, last=scene.time;
    (function sample() {
      sim+=Math.min(80,scene.time-last); last=scene.time;
      const p=rig.object3D.position;
      cam.camera.getWorldPosition(lens);
      let trunk=Infinity;   // gap between the lens and the nearest rendered palm trunk base
      for(const [x,z,r] of palms) trunk=Math.min(trunk,Math.hypot(lens.x-x,lens.z-z)-r);
      // Screen position of the guest's feet and head (NDC) in the frame being rendered.
      view.updateWorldMatrix(true,false);
      inverse.copy(view.matrixWorld).invert();
      const ndc=y=>point.set(p.x,p.y+y,p.z).applyMatrix4(inverse).applyMatrix4(view.projectionMatrix).toArray();
      const [fx,fy,fz]=ndc(0), [hx,hy,hz]=ndc(1.8);
      out.push({t:sim,x:p.x,y:p.y,z:p.z,lx:lens.x,ly:lens.y-p.y,cy:lens.y,lz:lens.z,yaw:cam.yaw,speed:Math.hypot(walk.vx,walk.vz),
        body:cam.guest.object3D.rotation.y,visible:cam.guest.object3D.visible,arm:cam.arm,lift:cam.lift,trunk,
        offscreen:Math.max(Math.abs(fx),Math.abs(fy),Math.abs(hx),Math.abs(hy))>1 || fz>1 || hz>1, frameX:Math.max(Math.abs(fx),Math.abs(hx))});
      if(sim<ms && performance.now()<limit) requestAnimationFrame(sample); else resolve(out);
    })();
  }),ms);
  const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
  const summarise=s=>{
    const a=s[0], b=s.at(-1);
    const r={frames:s.length,seconds:(b.t-a.t)/1000,travel:Math.hypot(b.x-a.x,b.z-a.z),yaw:wrap(b.yaw-a.yaw),
      heading:Math.abs(wrap(b.body-b.yaw)),boomMin:Infinity,boomMax:0,behindMin:1,yawStep:0,yawRate:0,liftStep:0,trunk:Infinity,hidden:0,
      offscreen:0,frameX:0,speedMin:Infinity,bodyRate:0,armGrow:0};
    s.forEach((p,i)=>{
      const dx=p.lx-p.x, dz=p.lz-p.z, boom=Math.hypot(dx,dz);
      r.boomMin=Math.min(r.boomMin,boom); r.boomMax=Math.max(r.boomMax,boom);
      // 1 = directly behind the orbit heading; the 0.3 m shoulder offset alone gives ~0.997.
      r.behindMin=Math.min(r.behindMin,(dx*Math.sin(p.yaw)+dz*Math.cos(p.yaw))/boom);
      r.trunk=Math.min(r.trunk,p.trunk);
      r.speedMin=Math.min(r.speedMin,p.speed);
      if(!p.visible) r.hidden++;
      else {
        if(p.offscreen) r.offscreen++;
        r.frameX=Math.max(r.frameX,p.frameX);
      }
      if(i) {
        const step=Math.abs(wrap(p.yaw-s[i-1].yaw)), dt=Math.max(.016,(p.t-s[i-1].t)/1000);
        r.yawStep=Math.max(r.yawStep,step);
        // Frame-rate independent smoothness: peak automatic turn rate in rad/s.
        r.yawRate=Math.max(r.yawRate,step/dt);
        r.bodyRate=Math.max(r.bodyRate,Math.abs(wrap(p.body-s[i-1].body))/dt);
        r.armGrow=Math.max(r.armGrow,(p.arm-s[i-1].arm)/dt);
        r.liftStep=Math.max(r.liftStep,Math.abs(p.lift-s[i-1].lift));
      }
    });
    for(const k of Object.keys(r)) if(typeof r[k]==='number') r[k]=+r[k].toFixed(3);
    return r;
  };
  const halted=()=>page.waitForFunction(()=>{
    const w=document.querySelector('#camera-rig').components['resort-walk'];
    return !w.vx && !w.vz;
  });
  const hold=async(keys,ms)=>{
    for(const k of keys) await page.keyboard.down(k);
    const samples=await track(ms);
    for(const k of [...keys].reverse()) await page.keyboard.up(k);
    await halted();
    return [summarise(samples),samples];
  };
  const fromStart=async()=>{await page.evaluate(()=>Resort.navigation.teleportToStart()); await frame();};

  // Forward: camera follows directly behind at the selected distance, no yaw change.
  await fromStart();
  const [chaseW]=await hold(['w'],1800);
  console.log('Chase W:',chaseW);
  assert(chaseW.travel>1.8 && Math.abs(chaseW.yaw)<.01,'Forward travel and steady heading');
  assert(chaseW.boomMin>3.5 && chaseW.boomMax<4.5 && chaseW.behindMin>.95 && !chaseW.hidden,'Forward chase distance and position');
  assert(!chaseW.offscreen && chaseW.frameX<.3,'Guest framed while walking forward');
  await page.waitForFunction(`(${arrivalPalm})()===1`,{timeout:3000}).catch(()=>assert.fail('Arrival palm restored once the lens moved away'));
  // Backward toward the lens past the arrival palm: the guest pivots to face the
  // camera and walks toward it; no swing, no pinning, no collapse.
  await fromStart();
  const [chaseS]=await hold(['s'],1800);
  console.log('Chase S:',chaseS);
  assert(chaseS.travel>1.8 && Math.abs(chaseS.yaw)<.05 && chaseS.yawStep<.01,'Backward travel must not rotate the camera');
  assert(chaseS.heading>2.9,'Guest turns to face the camera when walking back');
  assert(chaseS.boomMin>3 && chaseS.behindMin>.9 && !chaseS.hidden && !chaseS.offscreen,'Arrival palm pinned or collapsed the camera');
  assert(chaseS.trunk>.05,'Lens entered a palm trunk');
  // Sideways: smooth GTA-style arc in the direction of travel; the guest stays framed.
  const arcs={};
  for(const [key,sign] of [['a',1],['d',-1]]) {
    await fromStart();
    const [side]=await hold([key],2600);
    console.log(`Chase ${key.toUpperCase()}:`,side);
    assert(side.travel>2.4 && side.yaw*sign>.3,`Sideways ${key} realignment`);
    assert(side.travel/Math.abs(side.yaw)>3,`Sideways ${key} arc is too tight`);
    assert(side.yawRate<.65 && side.boomMin>2.9 && side.behindMin>.9 && !side.hidden && side.trunk>.05,`Sideways ${key} camera`);
    assert(!side.offscreen && side.frameX<.35,`Sideways ${key} framing`);
    arcs[key]=side;
  }
  // Speed-dependent turning: sprinting turns faster in rad/s, along a wider arc.
  await fromStart();
  const [sprintSide]=await hold(['Shift','a'],2600);
  console.log('Chase Shift+A:',sprintSide);
  const walkRate=arcs.a.yaw/arcs.a.seconds, sprintRate=sprintSide.yaw/sprintSide.seconds;
  assert(sprintRate>walkRate*1.15 && sprintSide.travel/sprintSide.yaw>arcs.a.travel/arcs.a.yaw,'Speed-dependent realignment');
  assert(sprintSide.yawRate<1.3 && sprintSide.behindMin>.9 && !sprintSide.hidden && sprintSide.trunk>.05,'Sprinting arc camera');
  assert(!sprintSide.offscreen && sprintSide.frameX<.35,'Guest framed while sprinting');
  // Turning on the move: W then D. The guest carves a short arc with momentum
  // (never stops dead) at a bounded turn rate, and the camera follows.
  await fromStart();
  await page.keyboard.down('w');
  await track(700);
  const carveStart=await page.evaluate(()=>document.querySelector('#guest').object3D.rotation.y);
  await page.keyboard.down('d'); await page.keyboard.up('w');
  const carveSamples=await track(1000);
  await page.keyboard.up('d'); await halted();
  const carve=summarise(carveSamples);
  const carveTurn=wrap(carveSamples.at(-1).body-carveStart);
  console.log('Turn W to D:',{speedMin:carve.speedMin,bodyRate:carve.bodyRate,turn:+carveTurn.toFixed(3),yaw:carve.yaw,offscreen:carve.offscreen});
  assert(carve.speedMin>.3,'Direction change must keep momentum');
  assert(carve.bodyRate<13 && carveTurn<-1.2,'Turn toward the new direction at a bounded rate');
  assert(carve.yaw<-.1 && !carve.offscreen,'Camera follows the turn and keeps the guest framed');
  // Jump: the camera follows only part of a hop so the view does not bounce.
  await fromStart();
  const takeoff=await view();
  await page.keyboard.press('Space');
  const hop=await track(900);
  await page.waitForFunction(()=>document.querySelector('#camera-rig').components['resort-walk'].grounded);
  const guestRise=Math.max(...hop.map(p=>p.y))-takeoff.y, lensRise=Math.max(...hop.map(p=>p.cy))-hop[0].cy;
  console.log('Jump:',{guestRise:+guestRise.toFixed(3),lensRise:+lensRise.toFixed(3)});
  assert(guestRise>.3 && lensRise<guestRise*.45,'Camera must damp the hop');
  // Heading alignment: after sideways travel, walking forward puts the guest straight ahead of the lens.
  await fromStart();
  await hold(['a'],1400);
  const [aligned,alignedSamples]=await hold(['w'],1400);
  const settled=summarise(alignedSamples.slice(Math.floor(alignedSamples.length/2)));
  console.log('Heading after A then W:',aligned);
  assert(aligned.heading<.05 && settled.behindMin>.95,'Guest heading aligned with the chase camera');
  // Manual orbit: responsive, then automatic realignment pauses ~1 s and resumes.
  await fromStart();
  await page.keyboard.down('d');
  await track(900);
  const beforeOrbit=(await view()).yaw;
  await page.mouse.move(500,400); await page.mouse.down();
  await page.mouse.move(620,400,{steps:6}); await page.mouse.up();
  const afterOrbit=(await view()).yaw;
  const held=summarise(await track(800));
  const resumed=summarise(await track(1700));
  await page.keyboard.up('d'); await halted();
  console.log('Orbit:',{drag:+(afterOrbit-beforeOrbit).toFixed(3),held:held.yaw,resumed:resumed.yaw});
  assert(afterOrbit-beforeOrbit<-.35,'Manual orbit must respond immediately');
  assert(Math.abs(held.yaw)<.005,'Automatic realignment must pause after manual orbit');
  assert(resumed.yaw<-.08 && resumed.yawRate<.5,'Automatic realignment must resume smoothly');
  // Obstruction: back toward the reception's rear wall. The boom retracts in front
  // of the wall, the lift toward eye height is gradual, and the yaw never swings.
  await page.evaluate(()=>Resort.navigation.applyView({x:-7,z:19.6,yaw:Math.PI}));
  await frame();
  const [wallBack,wallSamples]=await hold(['s'],2600);
  const lensMinZ=Math.min(...wallSamples.map(p=>p.lz));
  console.log('Backing to wall:',{...wallBack,lensMinZ:+lensMinZ.toFixed(3),finalZ:+wallSamples.at(-1).z.toFixed(3)});
  assert(wallSamples.at(-1).z<17.2 && wallBack.boomMin<1,'Guest reached the wall and the boom retracted');
  assert(lensMinZ>16.4,'Camera passed through the reception wall');
  // The guest pivots to face the lens before walking back (a short real arc), so allow 0.05 rad.
  assert(Math.abs(wallBack.yaw)<.05 && wallBack.yawStep<.01 && wallBack.liftStep<.2,'Camera snapped while retracting');
  await snapshot('wall-back');
  // Walking away from the wall: the boom opens out gently, never pops.
  const [leaveWall]=await hold(['w'],1800);
  console.log('Leaving wall:',{armGrow:leaveWall.armGrow,boomMax:leaveWall.boomMax,hidden:leaveWall.hidden});
  // Free space only grows as fast as the guest walks away (1.6 m/s, after the pivot).
  assert(leaveWall.armGrow<3 && leaveWall.boomMax>1.8,'Boom must ease back out at a bounded rate');
  // Free mouse look (desktop). Pointer lock cannot be granted to headless Chrome, so
  // the browser API is stubbed; the handlers under test are the real ones.
  await fromStart();
  const look=await page.evaluate(async()=>{
    const scene=document.querySelector('a-scene'), canvas=scene.canvas;
    const cam=document.querySelector('#camera-rig').components['resort-walk'].camera;
    let requested=0, element=null;
    const original={request:canvas.requestPointerLock, exit:document.exitPointerLock};
    canvas.requestPointerLock=()=>{requested++; return Promise.resolve();};
    document.exitPointerLock=()=>{element=null; document.dispatchEvent(new Event('pointerlockchange'));};
    Object.defineProperty(document,'pointerLockElement',{configurable:true,get:()=>element});
    const fire=(type,x,y,extra={})=>canvas.dispatchEvent(new PointerEvent(type,{bubbles:true,pointerId:7,pointerType:'mouse',button:0,clientX:x,clientY:y,...extra}));
    fire('pointerdown',900,160); fire('pointerup',900,160);
    const clicked=requested;
    fire('pointerdown',900,160); fire('pointermove',960,160); fire('pointerup',960,160);
    const dragged=requested;
    element=canvas; document.dispatchEvent(new Event('pointerlockchange'));
    const yaw=cam.yaw, pitch=cam.pitch;
    canvas.dispatchEvent(new MouseEvent('mousemove',{bubbles:true,movementX:100,movementY:-40}));
    const turned={yaw:yaw-cam.yaw,pitch:cam.pitch-pitch,manual:cam.manual,body:document.body.classList.contains('mouse-look')};
    document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',code:'Escape',bubbles:true}));
    const result={clicked,dragged,turned,released:!cam.locked,tourOpen:!document.querySelector('#tour').hidden};
    delete document.pointerLockElement;
    canvas.requestPointerLock=original.request; document.exitPointerLock=original.exit;
    return result;
  });
  console.log('Mouse look:',look);
  assert(look.clicked===1 && look.dragged===1,'A plain click requests mouse look; a drag does not');
  assert(Math.abs(look.turned.yaw-.22)<1e-6 && Math.abs(look.turned.pitch-.088)<1e-6 && look.turned.manual===0 && look.turned.body,'Locked mouse motion turns the camera');
  assert(look.released && look.tourOpen,'Esc releases the cursor without leaving the tour');
  console.log('Chase camera: framing, 4-direction tracking, turning momentum, jump damping, speed arcs, orbit hold, palm fade, wall and mouse look OK');
  await page.evaluate(()=>Resort.navigation.teleportToStart());
  await frame();
  async function pick(selector,offset=[0,0,0]) {
    const coords=await page.$eval(selector,(el,offset)=>{
      const p=el.object3D.localToWorld(new THREE.Vector3(...offset)).project(el.sceneEl.camera);
      return [(p.x+1)*innerWidth/2,(1-p.y)*innerHeight/2];
    },offset);
    await page.mouse.move(...coords); await frame();
    await page.waitForFunction(selector=>document.querySelector('[cursor]').components.cursor.intersectedEl?.closest('.interactive')?.matches(selector),{timeout:4500},selector);
    await page.mouse.click(...coords);
  }
  await pick('[data-marker="reception"]');
  await page.waitForSelector('#info-panel:not([hidden])',{timeout:4500});
  assert.equal(await page.$eval('#info-title',el=>el.textContent),'Grand Reception');
  await snapshot('panel');
  await click('#info-panel .dismiss');
  await page.evaluate(()=>Resort.navigation.applyView({x:19,z:19}));
  await frame(); await page.keyboard.press('e');
  await page.waitForSelector('#info-panel:not([hidden])',{timeout:4500});
  assert.equal(await page.$eval('#info-title',el=>el.textContent),'Pool & Poolside');
  await click('#info-panel .dismiss');
  await page.keyboard.press('v'); await switched(); await frame();
  await snapshot('first-person');
  await click('[data-place="pool"]');
  await page.waitForSelector('#info-panel:not([hidden])',{timeout:4500});
  assert.equal((await view()).y,.18);
  await page.keyboard.press('Escape');
  await frame();
  const water=()=>page.evaluate(()=>Resort.materials.get('water').normalMap.offset.x);
  const before=await water(); await frame(); assert.notEqual(await water(),before);
  await page.evaluate(()=>Resort.navigation.applyView({x:26,z:11}));
  await page.keyboard.down('w'); await frame(); await frame(); await frame();
  await page.keyboard.up('w');
  assert((await view()).z>=10.88,'Pool collision');
  await click('#clock'); await click('[data-time-preset="night"]');
  await frame();
  assert.equal(await page.evaluate(()=>Resort.animations.getCycle().getPhaseLabel()),'Night');
  await snapshot('night');
  // Street lighting: lamp heads glow and pools of light appear on the paths at night.
  const streets=()=>page.evaluate(()=>{
    const meshes=[];
    document.querySelector('#architecture').getObject3D('scenery').traverse(n=>{if(n.isInstancedMesh) meshes.push(n);});
    const find=name=>meshes.find(m=>m.material.name===name);
    const pool=find('ah_lightPool'), lamp=find('ah_streetLamp');
    return {lamps:lamp.count,pools:pool.count,visible:pool.material.visible,opacity:pool.material.opacity,glow:lamp.material.emissiveIntensity};
  });
  const nightStreets=await streets();
  console.log('Street lights at night:',nightStreets);
  assert(nightStreets.lamps>=20 && nightStreets.pools===nightStreets.lamps,'Street lamps along the paths');
  assert(nightStreets.visible && nightStreets.opacity>.5 && nightStreets.glow>2,'Street lamps lit at night');
  const poles=await page.evaluate(()=>[[-15.5,-20],[4.9,58.9],[35.6,-9.5]].every(([x,z])=>Resort.navigation.collides(x,z,.1)));
  assert(poles,'Lamp posts are solid');
  await click('[data-time-preset="golden"]'); await click('#btn-auto-cycle');
  assert(await page.evaluate(()=>Resort.animations.getCycle().autoTime));
  await click('[data-time-preset="day"]'); await click('#clock');
  await frame();
  const dayStreets=await streets();
  assert(!dayStreets.visible && dayStreets.glow<.5,'Street lamps off in daylight');
  // Fitness centre contrast: light floor, bright frames and dark pads are clearly distinct.
  const gym=await page.evaluate(()=>{
    const lum=name=>{const c=Resort.materials.get(name).color; return .2126*c.r+.7152*c.g+.0722*c.b;};
    return {floor:lum('gymFloor'),frame:lum('gymFrame'),pad:lum('gymPad'),wall:lum('gymWall'),oldFloor:lum('rubber')};
  });
  console.log('Fitness contrast (linear luminance):',gym);
  assert(gym.floor>gym.pad*5 && gym.frame>gym.floor*1.3 && gym.wall>gym.pad*3,'Gym equipment contrasts with the floor and wall');
  await page.evaluate(()=>Resort.navigation.applyView({x:-35,z:-35.2,yaw:0,pitch:-.25}));
  await frame(); await snapshot('gym-equipment');
  await page.evaluate(()=>Resort.navigation.applyView({x:-11.65,z:20}));
  await frame(); await snapshot('inside');
  assert(await page.evaluate(()=>Resort.navigation.collides(-11.65,16.2)));
  await pick('#staff-door',[0.65,1.1,0]);
  await page.waitForFunction(()=>!Resort.navigation.collides(-11.65,16.2),{timeout:4500});
  await sleep(1300); await frame();
  assert(await page.$eval('#staff-door',el=>Math.abs(el.object3D.rotation.y)>1.6));
  await page.evaluate(()=>Resort.navigation.applyView({x:-1,z:25}));
  await frame();
  await pick('#service-bell');
  await page.waitForSelector('#info-panel:not([hidden])',{timeout:4500});
  assert.equal(await page.$eval('#info-title',el=>el.textContent),'Grand Reception');
  await click('#info-panel .dismiss');
  await page.evaluate(()=>Resort.navigation.applyView({x:19,z:19}));
  await frame();
  await pick('[facility-info="facility: pool"]');
  assert.equal(await page.$eval('#info-title',el=>el.textContent),'Pool & Poolside');
  await click('#info-panel .dismiss');
  await page.evaluate(()=>Resort.navigation.applyView({x:-46.5,z:-56.8}));
  await frame(); await page.keyboard.press('e');
  await page.waitForFunction(()=>!Resort.navigation.collides(-46.5,-60),{timeout:5000});
  await page.keyboard.press('v'); await frame();
  await page.evaluate(()=>Resort.navigation.applyView({x:-29,z:18.5,yaw:0,pitch:.11}));
  await frame(); await pick('[data-marker="dining"]');
  await page.waitForSelector('#info-panel:not([hidden])',{timeout:4500});
  await click('#info-panel .dismiss');
  for (const [id,title] of [['reception','Grand Reception'],['pool','Pool & Poolside'],['garden','Tropical Garden'],
    ['dining','Restaurant'],['villas','Luxury Villas'],['conference','Conference Centre'],['fitness','Fitness Centre']]) {
    await click(`[data-place="${id}"]`);
    await page.waitForFunction(t=>document.querySelector('#info-title')?.textContent===t,{timeout:4500},title);
    await click('#info-panel .dismiss');
  }
  for (const [id,title,x,z,yaw,pitch] of [
    ['dining','Restaurant',-29,18.5,0,0.11],
    ['villas','Luxury Villas',-38,-51.5,0,0.16],
    ['conference','Conference Centre',38,-17.0,0,0.1],
    ['fitness','Fitness Centre',-35.5,-21.0,0.04,0.09],
  ]) {
    await page.evaluate((x,z,yaw,pitch)=>Resort.navigation.applyView({x,z,yaw,pitch}),x,z,yaw,pitch);
    await frame(); await snapshot(id);
    await pick(`[data-marker="${id}"]`);
    await page.waitForFunction(t=>document.querySelector('#info-title')?.textContent===t,{timeout:4500},title);
    await click('#info-panel .dismiss');
  }
  await page.evaluate(()=>Resort.navigation.applyView({x:-29.5,z:-56.8,yaw:0,pitch:0}));
  await frame();
  assert(await page.evaluate(()=>Resort.navigation.collides(-29.5,-60)),'Villa door closed collider');
  await pick('#garden-villa-door',[0.8,1.25,0]);
  await page.waitForFunction(()=>!Resort.navigation.collides(-29.5,-60),{timeout:4500});
  await sleep(1300); await frame();
  assert(await page.$eval('#garden-villa-door',el=>Math.abs(el.object3D.rotation.y)>1.6));
  await page.keyboard.down('w');
  await page.waitForFunction(()=>Resort.navigation.getView().z < -60.7,{timeout:15000}).catch(async err=>{
    console.error('Villa walk state:',await page.evaluate(()=>{
      const w=document.querySelector('#camera-rig').components['resort-walk'];
      return {view:Resort.navigation.getView(),v:[w.vx,w.vz],keys:w.keys,body:w.camera.guest.object3D.rotation.y,
        locked:w.camera.locked,blocked:Resort.ui.blocked(),panel:!document.querySelector('#info-panel').hidden};
    }));
    throw err;
  });
  await page.keyboard.up('w'); await frame(); await frame();
  assert(Math.abs((await view()).y-.31)<.001,'Villa floor');
  await snapshot('villa-inside');
  console.log('Planted clip keys, switching in motion and walking through Garden Villa door OK');
  // Lagoon Villa staircase: climb to the upper floor, cross the landing into the
  // bedroom, step out onto the balcony and walk back down. Keys are held for
  // simulated time with the camera heading pinned, so the route is deterministic.
  const route=(yaw,ms)=>page.evaluate((yaw,ms)=>new Promise(resolve=>{
    const rig=document.getElementById('camera-rig'), w=rig.components['resort-walk'];
    let sim=0, last=rig.sceneEl.time, low=Infinity;
    w.keys.KeyW=true;
    (function step(){
      sim+=Math.min(80,rig.sceneEl.time-last); last=rig.sceneEl.time;
      w.camera.yaw=yaw; w.camera.manual=0;
      low=Math.min(low,rig.object3D.position.y);
      if(sim<ms) requestAnimationFrame(step);
      else {w.keys.KeyW=false; const p=rig.object3D.position; resolve({x:p.x,y:p.y,z:p.z,low});}
    })();
  }),yaw,ms);
  await page.evaluate(()=>Resort.navigation.applyView({x:-41.65,z:-68.6,yaw:Math.PI}));
  await frame();
  const climbed=await route(Math.PI,4500);
  assert(Math.abs(climbed.y-3.89)<.001 && climbed.z>-62.4,`Stairs lead to the upper landing: ${JSON.stringify(climbed)}`);
  const landing=await route(Math.PI/2,1500);
  assert(landing.x<-43.2 && Math.abs(landing.y-3.89)<.001,'Landing opens into the upstairs bedroom');
  await page.evaluate(()=>{const p=document.querySelector('#camera-rig').object3D.position; p.x=-45.1; p.z=-63;});
  const balcony=await route(Math.PI,2500);
  assert(balcony.z>-60.2 && Math.abs(balcony.y-3.88)<.001 && balcony.z<-57.8,'Balcony reachable through the doorway, rail holds');
  await snapshot('lagoon-balcony');
  await page.evaluate(()=>{const p=document.querySelector('#camera-rig').object3D.position; p.x=-41.65; p.z=-61.7;});
  const descended=await route(0,4500);
  assert(Math.abs(descended.y-.31)<.001 && descended.z<-67.5,'Walk back down to the ground floor');
  // Ground floor under the upper level: the guest stays on the ground, and the
  // balustrade stops a side entry onto the stairs.
  await page.evaluate(()=>Resort.navigation.applyView({x:-43.4,z:-64.5,yaw:-Math.PI/2}));
  const side=await route(-Math.PI/2,1500);
  assert(side.x<-43.0 && Math.abs(side.y-.31)<.001,'Stair balustrade blocks a side entry');
  const levels=await page.evaluate(()=>({
    upstairsIgnoresGround:!Resort.navigation.collides(-43.0,-70.2,undefined,3.89),
    groundCounter:Resort.navigation.collides(-43.0,-70.2,undefined,.31),
    groundIgnoresBed:!Resort.navigation.collides(-46.5,-68.6,undefined,.31),
    upstairsBed:Resort.navigation.collides(-46.5,-68.6,undefined,3.89),
    floorBelow:Resort.player.groundAt(-46.5,-66,.31), floorAbove:Resort.player.groundAt(-46.5,-66,3.89),
  }));
  console.log('Lagoon Villa levels:',levels);
  assert(levels.upstairsIgnoresGround && levels.groundCounter && levels.groundIgnoresBed && levels.upstairsBed,'Colliders apply per level');
  assert(Math.abs(levels.floorBelow-.31)<.02 && levels.floorAbove===3.89,'Floors resolve per level');
  console.log('Lagoon Villa staircase, upper floor, balcony and level-aware collisions OK');

  // ---- First person: eye, switching, movement, look, bob, collisions, stairs and selection ----
  // Keys are held for simulated time and every rendered frame is sampled in the page.
  // `turn` (rad per simulated ms) applies mouse-style look while moving.
  const fp=(keys,ms,turn=0)=>page.evaluate((keys,ms,turn)=>new Promise(resolve=>{
    const rig=document.getElementById('camera-rig'), w=rig.components['resort-walk'], cam=w.camera;
    const lens=rig.sceneEl.camera, at=new THREE.Vector3(), dir=new THREE.Vector3(), out=[];
    for(const k of keys) w.keys[k]=true;
    let sim=0, last=rig.sceneEl.time;
    (function sample(){
      const dt=Math.min(80,rig.sceneEl.time-last); sim+=dt; last=rig.sceneEl.time;
      // The last frame's turn is clipped so the total look rotation is exactly turn * ms.
      if(turn) cam.look(turn*Math.max(0,dt-Math.max(0,sim-ms)),0,1);
      lens.updateWorldMatrix(true,false);
      lens.getWorldPosition(at); lens.getWorldDirection(dir);
      const p=rig.object3D.position;
      out.push({t:sim,x:p.x,y:p.y,z:p.z,cx:at.x,cy:at.y,cz:at.z,d:dir.toArray(),speed:Math.hypot(w.vx,w.vz),vx:w.vx,vz:w.vz,
        yaw:cam.yaw,eye:cam.camera.position.y,roll:cam.camera.rotation.z,visible:cam.guest.object3D.visible,blend:cam.blend,fov:lens.fov,first:cam.first});
      if(sim<ms) requestAnimationFrame(sample); else {for(const k of keys) w.keys[k]=false; resolve(out);}
    })();
  }),keys,ms,turn);
  const still=()=>page.waitForFunction(()=>{
    const w=document.querySelector('#camera-rig').components['resort-walk'];
    return !w.vx && !w.vz && w.camera.blend>=1;
  },{timeout:5000});
  const place=async(x,z,yaw,pitch=0)=>{await page.evaluate((x,z,yaw,pitch)=>Resort.navigation.applyView({x,z,yaw,pitch}),x,z,yaw,pitch); await frame();};
  const range=(s,key)=>Math.max(...s.map(p=>p[key]))-Math.min(...s.map(p=>p[key]));
  const r3=v=>+v.toFixed(3);
  // Switching while stationary: same position and view direction, eased (not cut),
  // the body hidden at the end, eye at 1.64 m and the 70 degree first-person lens.
  await place(-5,48,0,.065);
  const beforeSwitch=await fp([],50);
  await page.keyboard.press('v');
  const toFirst=await fp([],600);
  const lastFirst=toFirst.at(-1), startDir=beforeSwitch.at(-1).d;
  const hops=toFirst.slice(1).map((p,i)=>Math.hypot(p.cx-toFirst[i].cx,p.cy-toFirst[i].cy,p.cz-toFirst[i].cz));
  const boom=Math.hypot(beforeSwitch.at(-1).cx-lastFirst.cx,beforeSwitch.at(-1).cy-lastFirst.cy,beforeSwitch.at(-1).cz-lastFirst.cz);
  const switchFirst={boom:r3(boom),maxHop:r3(Math.max(...hops)),eased:toFirst.filter(p=>p.blend>0&&p.blend<1).length,
    direction:r3(startDir.reduce((a,v,i)=>a+v*lastFirst.d[i],0)),eye:r3(lastFirst.cy-lastFirst.y),fov:r3(lastFirst.fov),visible:lastFirst.visible,
    moved:r3(Math.hypot(lastFirst.x+5,lastFirst.z-48))};
  console.log('Switch to first person (stationary):',switchFirst);
  assert(lastFirst.first && !lastFirst.visible && Math.abs(switchFirst.eye-1.64)<.001 && Math.abs(lastFirst.fov-70)<.01,'First-person eye, lens and hidden body');
  assert(switchFirst.direction>.9999 && switchFirst.moved===0,'Switching keeps the guest position and view direction');
  assert(switchFirst.eased>=2 && switchFirst.maxHop<boom*.75,'Perspective switch eases instead of cutting');
  // Movement relative to the view: forward, back, left, right, run, and run backwards
  // (refused: backpedalling stays at its walking pace). yaw 0 looks along -z.
  const moves={};
  for(const [label,keys,dir,speed] of [
    ['W',['KeyW'],[0,-1],1.6],['S',['KeyS'],[0,1],1.152],['A',['KeyA'],[-1,0],1.44],['D',['KeyD'],[1,0],1.44],
    ['Shift+W',['KeyW','ShiftLeft'],[0,-1],4],['Shift+S',['KeyS','ShiftLeft'],[0,1],1.152],
  ]) {
    await place(-5,48,0); await still();
    const s=await fp(keys,1300);
    const a=s[0], b=s.at(-1), travel=Math.hypot(b.x-a.x,b.z-a.z);
    const half=s.slice(Math.floor(s.length/2));
    moves[label]={speed:r3(b.speed),along:r3(((b.x-a.x)*dir[0]+(b.z-a.z)*dir[1])/travel),
      rampMs:Math.round(s.find(p=>p.speed>=.9*speed)?.t??Infinity),bob:r3(range(half,'eye')),roll:Math.max(...s.map(p=>Math.abs(p.roll)))};
    assert(Math.abs(b.speed-speed)<.01 && moves[label].along>.999,`First-person ${label} moves relative to the view: ${JSON.stringify(moves[label])}`);
    assert(moves[label].rampMs>60 && moves[label].rampMs<700,`First-person ${label} accelerates smoothly`);
    assert(moves[label].roll===0,`First-person ${label} keeps the horizon level`);
  }
  console.log('First-person movement:',moves);
  assert(moves.W.bob>.008 && moves.W.bob<.035 && moves['Shift+W'].bob>moves.W.bob && moves['Shift+W'].bob<.06,'Subtle walking and running camera bob');
  // Deceleration: a short, smooth stop, then the eye settles exactly at eye height.
  await place(-5,48,0); await still();
  await fp(['KeyW'],900);
  const braking=await fp([],700);
  const stopMs=braking.find(p=>p.speed===0)?.t??Infinity;
  const stopDistance=Math.hypot(braking.at(-1).x-braking[0].x,braking.at(-1).z-braking[0].z);
  console.log('First-person stop:',{stopMs:Math.round(stopMs),distance:r3(stopDistance)});
  assert(stopMs<400 && stopDistance<.2,'First-person deceleration is short and smooth');
  // Looking around while moving: travel follows the view as it turns (90 degrees in 1 s).
  await place(-5,48,0); await still();
  const turning=await fp(['KeyW'],1400,-Math.PI/2/1000);
  const lastTurn=turning.at(-1);
  const heading=(-lastTurn.vx*Math.sin(lastTurn.yaw)-lastTurn.vz*Math.cos(lastTurn.yaw))/lastTurn.speed;
  console.log('Look while moving:',{yaw:r3(lastTurn.yaw),heading:r3(heading),speed:r3(lastTurn.speed),roll:Math.max(...turning.map(p=>Math.abs(p.roll)))});
  assert(heading>.98 && lastTurn.speed>1.5 && turning.every(p=>p.roll===0),'Movement follows the view while looking around');
  // Camera bob is optional: switched off, the eye stays exactly level while walking.
  await page.evaluate(()=>document.querySelector('#camera-rig').components['resort-walk'].camera.setBob(false));
  await place(-5,48,0); await still();
  const steady=await fp(['KeyW'],1000);
  await page.evaluate(()=>document.querySelector('#camera-rig').components['resort-walk'].camera.setBob(true));
  assert(range(steady,'eye')<1e-9 && await page.$eval('#camera-bob',el=>el.checked),'Camera bob can be switched off and on');
  // Collisions: reception wall, palm trunk and lamp post stop the guest; grazing a
  // post's edge eases around it instead of stopping dead.
  await place(-7,17,0); await still();
  const fpWall=(await fp(['KeyW'],1500)).at(-1);
  await place(-5.8,57.2,0); await still();
  const fpPalm=(await fp(['KeyW'],1500)).at(-1);
  await place(-15.5,-17,0); await still();
  const fpPost=(await fp(['KeyW'],2200)).at(-1);
  await place(-15.03,-17,0); await still();
  const graze=await fp(['KeyW'],3000);
  const fpGraze=graze.at(-1);
  const collisions={wall:r3(fpWall.z),palm:r3(fpPalm.z),post:r3(fpPost.z),graze:[r3(fpGraze.x),r3(fpGraze.z)],
    grazeSpeedMin:r3(Math.min(...graze.filter(p=>p.t>400).map(p=>p.speed)))};
  console.log('First-person collisions:',collisions);
  assert(fpWall.z>=16.705 && fpWall.z<16.8 && fpWall.speed===0,'First-person wall collision');
  assert(fpPalm.z>55.6 && fpPalm.z<56 && fpPalm.speed===0,'First-person palm collision');
  assert(fpPost.z>-19.5 && fpPost.speed===0,'First-person lamp post collision');
  assert(fpGraze.z<-20.8 && Math.abs(fpGraze.x+15.03)<.2 && collisions.grazeSpeedMin>1.5,'Corner assist eases past an edge without stopping');
  // Stairs in first person: the eye eases over each 0.2 m tread instead of popping.
  await place(-41.65,-68.6,Math.PI); await still();
  const climb=await fp(['KeyW'],4500);
  let feetStep=0, eyeStep=0;
  climb.slice(1).forEach((p,i)=>{feetStep=Math.max(feetStep,Math.abs(p.y-climb[i].y)); eyeStep=Math.max(eyeStep,Math.abs(p.cy-climb[i].cy));});
  const stairs={top:r3(climb.at(-1).y),feetStep:r3(feetStep),eyeStep:r3(eyeStep),lowestEye:r3(Math.min(...climb.map(p=>p.cy-p.y)))};
  console.log('First-person stairs:',stairs);
  assert(Math.abs(stairs.top-3.89)<.001 && eyeStep<feetStep*.85 && stairs.lowestEye>1.3,'First-person stair climb is smooth');
  await snapshot('first-person-landing');
  // Narrow opening and turning around: walk out of the Garden Villa's doorway, turn
  // back with the mouse and walk in again.
  await place(-29.5,-62.5,Math.PI); await still();
  const outDoor=(await fp(['KeyW'],3000)).at(-1);
  const around=(await fp([],500,Math.PI/500)).at(-1);
  const inDoor=(await fp(['KeyW'],3000)).at(-1);
  console.log('First-person doorway:',{out:r3(outDoor.z),turned:r3(around.yaw),back:r3(inDoor.z)});
  assert(Math.abs(around.yaw)<.02 && outDoor.z>-58.5 && inDoor.z<-60.7 && Math.abs(inDoor.y-.31)<.001,'First-person walk through the villa doorway and back');
  // Switching while moving keeps momentum both ways; the body reappears in third person.
  await place(-5,48,0); await still();
  await fp(['KeyW'],600);
  // W stays held across each switch (fp releases it after sampling).
  const holdW=()=>page.evaluate(()=>{document.querySelector('#camera-rig').components['resort-walk'].keys.KeyW=true;});
  await holdW(); await page.keyboard.press('v');
  const toThird=await fp(['KeyW'],700);
  await holdW(); await page.keyboard.press('v');
  const backFirst=await fp(['KeyW'],700);
  const movingSwitch={thirdSpeedMin:r3(Math.min(...toThird.map(p=>p.speed))),thirdVisible:toThird.at(-1).visible,thirdFirst:toThird.at(-1).first,
    firstSpeedMin:r3(Math.min(...backFirst.map(p=>p.speed))),firstVisible:backFirst.at(-1).visible};
  console.log('Switching while moving:',movingSwitch);
  assert(!movingSwitch.thirdFirst && movingSwitch.thirdVisible && movingSwitch.thirdSpeedMin>1.5,'Moving switch to third person');
  assert(backFirst.at(-1).first && !movingSwitch.firstVisible && movingSwitch.firstSpeedMin>1.5,'Moving switch to first person');
  await still();
  // Interactions in first person. Mouse look shows a centre reticle; a click selects
  // what it rests on (every facility marker, and the villa door). E still works.
  const reticle=(selector,offset=[0,0,0],standoff=null)=>page.evaluate(async(selector,offset,standoff)=>{
    const el=document.querySelector(selector), rig=document.getElementById('camera-rig'), cam=rig.components['resort-walk'].camera;
    const target=el.object3D.localToWorld(new THREE.Vector3(...offset));
    if(standoff) Resort.navigation.applyView({x:standoff[0],z:standoff[1],yaw:0,pitch:0});
    const p=rig.object3D.position, eye=p.y+Resort.navigation.EYE_HEIGHT, dx=target.x-p.x, dz=target.z-p.z;
    cam.yaw=Math.atan2(-dx,-dz); cam.pitch=Math.atan2(target.y-eye,Math.hypot(dx,dz));
    const canvas=rig.sceneEl.canvas; let element=null;
    const exit=document.exitPointerLock;
    Object.defineProperty(document,'pointerLockElement',{configurable:true,get:()=>element});
    document.exitPointerLock=()=>{element=null; document.dispatchEvent(new Event('pointerlockchange'));};
    element=canvas; document.dispatchEvent(new Event('pointerlockchange'));
    await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
    const shown=getComputedStyle(document.getElementById('reticle')).display==='block';
    canvas.dispatchEvent(new MouseEvent('mousedown',{bubbles:true,button:0}));
    canvas.dispatchEvent(new MouseEvent('mouseup',{bubbles:true,button:0}));
    document.exitPointerLock(); delete document.pointerLockElement; document.exitPointerLock=exit;
    return {shown,hidden:getComputedStyle(document.getElementById('reticle')).display==='none'};
  },selector,offset,standoff);
  for (const [id,title] of [['reception','Grand Reception'],['pool','Pool & Poolside'],['garden','Tropical Garden'],
    ['dining','Restaurant'],['villas','Luxury Villas'],['conference','Conference Centre'],['fitness','Fitness Centre']]) {
    const v=await page.evaluate(id=>Resort.getFacility(id).view,id);
    const state=await reticle(`[data-marker="${id}"]`,[0,0,0],[v.x,v.z]);
    assert(state.shown && state.hidden,`Reticle shown only during first-person mouse look (${id})`);
    await page.waitForFunction(t=>document.querySelector('#info-title')?.textContent===t && !document.querySelector('#info-panel').hidden,{timeout:4500},title)
      .catch(()=>assert.fail(`First-person reticle selects the ${id} marker`));
    await click('#info-panel .dismiss');
  }
  const doorOpen=await page.evaluate(()=>!Resort.navigation.collides(-29.5,-60));
  await place(-29.5,-57.4,0); await still();
  await reticle('#garden-villa-door',[0.8,1.25,0]);
  await page.waitForFunction(open=>Resort.navigation.collides(-29.5,-60)===open,{timeout:4500},doorOpen)
    .catch(()=>assert.fail('First-person reticle toggles the villa door'));
  await sleep(1300);
  await reticle('#garden-villa-door',[0.8,1.25,0]);
  await page.waitForFunction(open=>Resort.navigation.collides(-29.5,-60)!==open,{timeout:4500},doorOpen);
  await sleep(1300);
  await place(19,19,-.6); await page.keyboard.press('e');
  await page.waitForFunction(()=>document.querySelector('#info-title')?.textContent==='Pool & Poolside' && !document.querySelector('#info-panel').hidden,{timeout:4500});
  await click('#info-panel .dismiss');
  // Facility travel keeps the chosen perspective.
  await click('[data-place="fitness"]');
  await page.waitForFunction(()=>document.querySelector('#info-title')?.textContent==='Fitness Centre',{timeout:4500});
  const arrived=await controller();
  assert(arrived.firstPerson && !arrived.visible && Math.abs(arrived.camera[1]-arrived.y-1.64)<.001,'Facility travel stays in first person');
  await click('#info-panel .dismiss');
  await page.evaluate(()=>Resort.navigation.teleportToStart()); await frame();
  await page.keyboard.press('v'); await switched(); await frame();
  const backThird=await controller();
  assert(!backThird.firstPerson && backThird.visible,'Back in third person');
  console.log('First person: eye, eased switching, view-relative movement, look, bob, collisions, corner assist, stairs, doorway and reticle selection OK');
  console.log('3D picking, panel, door, water, lighting and collisions OK');
  await page.evaluate(()=>{
    Resort.navigation.tour.dwell=1900;
    window.visited=[];
    document.addEventListener('resort-tour',({detail})=>{
      if (!detail.active || window.visited.at(-1)?.id===detail.id) return;
      const text=id=>document.getElementById(id).textContent;
      window.visited.push({id:detail.id,title:text('tour-stop-title'),comment:text('tour-commentary'),next:text('tour-next-name'),panel:text('info-title')});
    });
  });
  await click('#guided');
  await page.waitForFunction(()=>document.querySelector('#info-title').textContent==='Tropical Garden',{timeout:10000});
  assert(await page.$eval('#tour-guide',e=>!e.hidden));
  assert.equal(await page.$eval('#tour-stop-title',e=>e.textContent),'Tropical Garden & Promenade');
  assert((await page.$eval('#tour-commentary',e=>e.textContent)).length>60);
  assert.equal(await page.$eval('#tour-next-name',e=>e.textContent),'Restaurant');
  await click('#tour-pause');
  assert(await page.evaluate(()=>Resort.navigation.tour.paused));
  assert.equal(await page.$eval('#tour-pause',e=>e.textContent),'Resume');
  const pausedIndex=await page.evaluate(()=>Resort.navigation.tour.index);
  await sleep(2100); await frame();
  assert.equal(await page.evaluate(()=>Resort.navigation.tour.index),pausedIndex,'Paused tour advanced');
  await click('#tour-pause');
  assert(await page.evaluate(()=>!Resort.navigation.tour.paused));
  await click('#tour-next');
  await page.waitForFunction(()=>document.querySelector('#tour-stop-title').textContent==='The Canopy Restaurant & Dining',{timeout:4500});
  await sleep(250); await frame();
  await snapshot('tour-guide');
  await page.waitForFunction(()=>!Resort.navigation.isTourActive(),{timeout:20000});
  assert(await page.$eval('#tour-guide',e=>e.hidden));
  const stops=await page.evaluate(()=>Resort.facilityList());
  const visited=await page.evaluate(()=>window.visited);
  assert.deepEqual(visited.map(v=>v.id),stops.map(s=>s.id));
  visited.forEach((v,i)=>{
    assert.equal(v.title,stops[i].name);
    assert.equal(v.panel,stops[i].shortName);
    assert(v.comment.length>60);
    assert.equal(v.next,stops[i+1]?.shortName || 'End of tour — explore freely');
  });
  await click('#guided');
  await click('#tour-end');
  assert(await page.evaluate(()=>!Resort.navigation.isTourActive() && !document.querySelector('#tour').hidden));
  await click('#guided');
  await click('#tour-pause');
  await click('[data-place="pool"]');
  await page.waitForFunction(()=>!Resort.navigation.isTourActive() && document.querySelector('#info-title').textContent==='Pool & Poolside');
  console.log('Guided tour commentary and pause/resume/next/end OK');
  await click('#exit');
  assert(await page.$eval('a-scene',el=>!el.isPlaying));
  const entries=await page.$$('#site [data-enter]:not([data-enter=""])');
  assert.equal(entries.length,14);
  for (const entry of entries) {
    const {id,entrance}=await entry.evaluate(el=>{
      el.scrollIntoView({behavior:'instant',block:'center'});
      return {id:el.dataset.enter,entrance:el.dataset.entrance};
    });
    const stop=stops.find(s=>s.id===id);
    await entry.click();
    await page.waitForSelector('#info-panel:not([hidden])',{timeout:5000});
    assert.equal(await page.$eval('#info-title',e=>e.textContent),stop.shortName);
    const arrived=await view();
    const destination=entrance?stop.entrances[entrance]:stop.view;
    assert.equal(arrived.x,destination.x);
    assert.equal(arrived.z,destination.z);
    assert(await page.evaluate(({x,z})=>!Resort.navigation.collides(x,z),arrived));
    await click('#exit');
    assert(await page.evaluate(()=>!document.getElementById('site').inert));
  }
  console.log('Opened and exited all 7 cards, 2 villa, 1 dining and 4 experience links');
  await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));
  await page.setViewport({width:900,height:1024});
  await frame();
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth && getComputedStyle(document.querySelector('.footer-links')).position==='static'));
  await click('#menu'); await click('#primary a[href="#dining"]');
  assert.equal(await page.evaluate(()=>location.hash),'#dining');
  await page.evaluate(()=>window.scrollTo({top:document.querySelector('#facilities').offsetTop,behavior:'instant'}));
  await snapshot('tablet');
  console.log('Tablet layout and menu OK');
  await page.setViewport({width:390,height:844,isMobile:true,hasTouch:true});
  await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));
  await sleep(450);await snapshot('mobile');
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  for (const id of ['accommodation','dining','experiences','inquiry','contact']) {
    await page.evaluate(id=>window.scrollTo({top:document.querySelector('#'+id).offsetTop,behavior:'instant'}),id);
    await frame();
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`Mobile overflow at ${id}`);
  }
  await snapshot('mobile-contact');
  await page.evaluate(()=>window.scrollTo({top:document.querySelector('#inquiry').offsetTop,behavior:'instant'}));
  await frame(); await snapshot('mobile-inquiry');
  await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));
  await click('#menu');
  assert(await page.$eval('#primary',e=>e.classList.contains('open')));
  assert.equal(await page.$$eval('#primary a',els=>els.filter(e=>e.getBoundingClientRect().height>0).length),8);
  await click('#primary a[href="#accommodation"]');
  assert(await page.evaluate(()=>location.hash==='#accommodation' && !document.querySelector('#primary').classList.contains('open')));
  await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));
  await click('#menu');
  await click('#primary [data-enter]');
  await page.waitForSelector('#hud:not([hidden])'); await frame();
  await snapshot('mobile-tour');
  const mobileFrame=await framing();
  console.log('Mobile framing:',mobileFrame);
  assert(Math.abs(mobileFrame.hip[0])<.15 && mobileFrame.hip[1]<0 && mobileFrame.head[1]<.6 && mobileFrame.feet[1]>-.85,'Portrait framing');
  assert(mobileFrame.fov>70,'Portrait field of view widens to keep the resort in view');
  assert.equal(await page.$$eval('a-scene',els=>els.length),1);
  assert(await page.$eval('a-scene',el=>el.isPlaying));
  const forward=await page.$eval('#touch-pad',el=>{const b=el.getBoundingClientRect();return [b.x+b.width/2,b.y+b.height*.2];});
  const mobileStart=await view();
  const client=await page.createCDPSession();
  const touch=(type,touchPoints)=>client.send('Input.dispatchTouchEvent',{type,touchPoints});
  const stick={x:forward[0],y:forward[1],id:1};
  await touch('touchStart',[stick]);
  await touch('touchStart',[stick,{x:230,y:360,id:2}]);
  await touch('touchMove',[stick,{x:310,y:390,id:2}]);
  await frame(); await frame();
  await touch('touchEnd',[]);
  // Braking from walking pace takes ~0.07 s; two short frames are not always enough.
  await page.waitForFunction(()=>{const w=document.querySelector('#camera-rig').components['resort-walk'];return !w.vx && !w.vz;},{timeout:3000});
  const mobileMoved=await controller();
  assert(mobileMoved.z<mobileStart.z && Math.abs(mobileMoved.yaw-mobileStart.yaw)>.1 && mobileMoved.speed===0,
    `Touch walking, orbit and release: ${JSON.stringify({mobileStart,mobileMoved})}`);
  await page.tap('#perspective'); await switched(); await frame();
  assert((await view()).firstPerson);
  // First person on touch: a swipe looks around, the joystick walks along the view.
  const touchFirstStart=await controller();
  await touch('touchStart',[stick]);
  await touch('touchStart',[stick,{x:230,y:360,id:2}]);
  await touch('touchMove',[stick,{x:300,y:340,id:2}]);
  await frame(); await frame(); await frame();
  await touch('touchEnd',[]);
  await page.waitForFunction(()=>{const w=document.querySelector('#camera-rig').components['resort-walk'];return !w.vx && !w.vz;},{timeout:3000});
  const touchFirst=await controller();
  const moved=[touchFirst.x-touchFirstStart.x,touchFirst.z-touchFirstStart.z], travel=Math.hypot(...moved);
  const along=-(moved[0]*Math.sin(touchFirst.yaw)+moved[1]*Math.cos(touchFirst.yaw))/(travel||1);
  console.log('Touch first person:',{travel:+travel.toFixed(3),along:+along.toFixed(3),yaw:+(touchFirst.yaw-touchFirstStart.yaw).toFixed(3),pitch:+(touchFirst.pitch-touchFirstStart.pitch).toFixed(3)});
  assert(touchFirst.firstPerson && !touchFirst.visible && travel>.02 && along>.9,'Touch joystick walks along the first-person view');
  assert(touchFirst.yaw<touchFirstStart.yaw-.1 && touchFirst.pitch>touchFirstStart.pitch,'Touch swipe looks around in first person');
  await page.evaluate(()=>Resort.navigation.applyView({x:-1,z:25}));
  await page.waitForSelector('#interact:enabled');
  await page.tap('#interact');
  await page.waitForSelector('#info-panel:not([hidden])',{timeout:4000});
  assert.equal(await page.$eval('#info-title',el=>el.textContent),'Grand Reception');
  await click('#info-panel .dismiss');
  await page.tap('#perspective');
  await click('#guided'); await click('#tour-pause');
  await frame(); await snapshot('mobile-guide');
  assert(await page.evaluate(()=>Resort.navigation.tour.paused && document.querySelector('#tour-end').getBoundingClientRect().right<=innerWidth));
  await click('#tour-end');
  await click('#exit');
  console.log('Guided tour and mobile-width re-entry OK');
  assert.equal(errors.length,0,'Browser errors');
  console.log(`PASS ${url}`);
}
(async()=>{
  const browser=await puppeteer.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',
    headless:true,args:['--enable-unsafe-swiftshader','--enable-webgl','--ignore-gpu-blocklist']});
  try {await run(browser);} finally {await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
