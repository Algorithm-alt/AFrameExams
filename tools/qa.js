// Run with puppeteer-core on NODE_PATH. --capture refreshes facility and villa previews.
const puppeteer = require('puppeteer-core');
const assert = require('node:assert/strict');
const path = require('node:path');
const capture = process.argv.includes('--capture');
const url = process.env.QA_URL || 'http://localhost/Examination/';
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
    // Lazy images can still shift the layout under the pointer; retry once, by name.
    await link.click().catch(async e=>{
      console.warn(`Link ${href} not clickable yet (${e.message}); retrying`);
      await sleep(400); await link.evaluate(a=>a.scrollIntoView({block:'center',behavior:'instant'})); await link.click();
    });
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
    contact:['contact-address','contact-phone','contact-email'].map(id=>document.getElementById(id).textContent.trim()),
    socialLinks:document.querySelectorAll('#contact-social a[href^="https://"]').length,
    inquiryTypes:document.querySelectorAll('#inq-type option').length,
  }));
  console.log('Website:',site);
  assert.equal(site.villas,2);
  assert(site.villaImages.every(Boolean));
  assert.equal(site.diningFacts,4);
  assert.equal(site.experiences,4);
  assert.equal(site.cardLinks,7);
  assert.equal(site.placeholders,0);
  assert(site.contact.every(t=>t && !/not yet/i.test(t)));
  assert.equal(site.socialLinks,3);
  assert(site.inquiryTypes>2);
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
  // Reduced motion stops autoplay live (the crossfade is off too) and leaving it resumes autoplay.
  await page.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'reduce'}]);
  const slideReduce=await page.$eval('.slides img',el=>getComputedStyle(el).transitionDuration);
  await sleep(3600);
  const heldSlide=Number(await page.$eval('#current-slide',el=>el.textContent));
  assert(heldSlide===beforeSlide && slideReduce==='0s','Reduced motion stops the slideshow autoplay and crossfade');
  await page.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'no-preference'}]);
  await page.waitForFunction(n=>Number(document.querySelector('#current-slide').textContent)===n,{timeout:5000},beforeSlide%3+1);
  assert.equal(await page.$eval('.slides .selected',el=>getComputedStyle(el).transitionDuration),'1.2s','Slideshow crossfade returns with normal motion');
  console.log('Slideshow autoplay follows the reduced-motion preference OK');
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
  // v4.9.10: the walk begins on the approach drive outside the gate (asphalt top 0.036 m).
  const startGround=await page.evaluate(()=>Resort.player.groundAt(Resort.navigation.START.x,Resort.navigation.START.z));
  assert.equal(idle.y,startGround);
  assert(startGround>0 && startGround<.09,'Start stands on the approach drive');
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
  // The palm beside the arrival plaza fades rather than filling the frame when the
  // lens is next to it (the walk now starts outside the gate, so check at the plaza
  // point beside the palm, then return to the entrance).
  const arrivalPalm=()=>{
    const el=[...document.querySelectorAll('[data-model="palm"]')].find(e=>Math.hypot(e.object3D.position.x+5.8,e.object3D.position.z-55)<.2);
    let opacity=1; el.getObject3D('mesh').traverse(n=>{if(n.isMesh) opacity=Math.min(opacity,n.material.opacity);});
    return opacity;
  };
  await page.evaluate(()=>Resort.navigation.applyView({x:-5,z:51.5,yaw:-0.18,pitch:0.065},true));
  await page.waitForFunction(`(${arrivalPalm})()<.3`,{timeout:3000}).catch(()=>assert.fail('Palm beside the lens must fade'));
  await page.evaluate(()=>Resort.navigation.teleportToStart());
  await page.waitForFunction(`(${arrivalPalm})()===1`,{timeout:3000}).catch(()=>assert.fail('Palm restores once the lens is back at the entrance'));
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
      ['dining',-29,18.2,0,0.1],['villas',-16.3,-39.8,0.015,0.13],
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
  assert(walking.animation==='Walk' && walking.speed>0 && walking.speed<=2+1e-9 && walking.weight>.5);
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
  const landedView=await view();
  assert.equal(landedView.y, await page.evaluate(({x,z})=>Resort.player.groundAt(x,z),{x:landedView.x,z:landedView.z}));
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
  // The eye sits at 1.64 m above the feet with optional bob/idle breathing;
  // allow a few millimetres for the idle sway envelope in these stationary checks.
  assert(first.firstPerson && !first.visible && Math.abs(first.camera[1]-first.y-1.64)<.006);
  assert.deepEqual([first.x,first.y,first.z],[stopped.x,stopped.y,stopped.z]);
  await page.keyboard.press('v'); await switched(); await frame();
  const third=await controller();
  assert(!third.firstPerson && third.visible);
  assert.deepEqual([third.x,third.y,third.z],[first.x,first.y,first.z]);
  console.log('Idle, walking, running, turn, jump, floors, camera, obstruction and V OK');

  // ---- Entrance (v4.9.10): walk starts outside the gate; the road between the piers is the way in ----
  const gate=await page.evaluate(()=>{
    const N=Resort.navigation;
    return {start:{...N.START},
      clear:N.collides(0,64)===false && N.collides(-3.6,64)===false && N.collides(3.6,64)===false,
      solid:N.collides(-5.3,64) && N.collides(5.3,64) && N.collides(-9,64) && N.collides(9,64)};
  });
  assert(gate.start.x===0 && gate.start.z>64,'The walk starts on the approach drive outside the entrance gate');
  assert(gate.clear && gate.solid,'The gate opening is clear and the piers and wing walls are solid');
  await page.evaluate(()=>Resort.navigation.teleportToStart()); await frame();
  await page.keyboard.down('w');
  await page.waitForFunction(()=>Resort.navigation.getView().z<63.5,{timeout:15000});
  await page.keyboard.up('w'); await frame();
  const entered=await view();
  assert(entered.z<63.5 && Math.abs(entered.x)<.5,'Walking forward passes through the gate into the resort');
  await snapshot('gate-entry');
  await page.evaluate(()=>Resort.navigation.teleportToStart()); await frame();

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
  // Camera-dynamics manoeuvres (lateral arcs, sprint arcs, headings) use the open
  // arrival plaza so they have room clear of the entrance walls; the gate entry is
  // checked above.
  const fromStart=async()=>{await page.evaluate(()=>Resort.navigation.applyView({x:-5,z:51.5,yaw:-0.18,pitch:0.065},true)); await frame();};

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
  // v4.9.5: the 2 m/s Normal pace (1.6 before) tows the lens slightly more while the
  // guest pivots, so the bound is 0.07 rad (was 0.05). The per-frame step bound (0.01 rad)
  // is now the same limit as a rate (0.6 rad/s = 0.01 rad per 60 Hz frame), so slow
  // software-rendered frames do not inflate it.
  assert(chaseS.travel>1.8 && Math.abs(chaseS.yaw)<.07 && chaseS.yawRate<.6,'Backward travel must not rotate the camera');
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
  // v4.9.5: the per-frame yaw bound (0.01 rad) is applied as the same rate (0.6 rad/s).
  assert(Math.abs(wallBack.yaw)<.05 && wallBack.yawRate<.6 && wallBack.liftStep<.2,'Camera snapped while retracting');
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
  // Markers are selectable within 24 m; the reception marker is ~38 m from the
  // entrance drive, so move to the plaza to pick it (a visitor walks through the
  // gate first, as checked above).
  await page.evaluate(()=>Resort.navigation.applyView({x:-5,z:51.5,yaw:-0.18,pitch:0.065},true));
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
  const heard=await page.evaluate(()=>Resort.audio.state().counts);
  await pick('#service-bell');
  // v4.9.8: the bell rings and the welcome is spoken; no information panel opens.
  await page.waitForFunction(n=>(Resort.audio.state().counts.say||0)>n,{timeout:4500,polling:100},heard.say||0);
  const bellSaid=await page.evaluate(()=>({panel:!document.getElementById('info-panel').hidden,spoken:Resort.audio.state().spoken}));
  assert(!bellSaid.panel && bellSaid.spoken==='Welcome to Algorithm Oasis! How may we help?',
    `The bell speaks its welcome without opening a panel: ${JSON.stringify(bellSaid)}`);
  // v4.9.8: the staff door clicked open and the bell rang, audibly.
  const bellPeak=await page.evaluate(async()=>{let m=0;for(let i=0;i<14;i++){await new Promise(r=>setTimeout(r,40));m=Math.max(m,Resort.audio.state().rms);}return m;});
  const heard2=await page.evaluate(()=>Resort.audio.state());
  console.log('Bell and door sounds:',{door:heard2.counts.door,bell:heard2.counts.bell,running:heard2.running,peak:+bellPeak.toFixed(4)});
  assert(heard.door>=1 && heard2.counts.bell===(heard.bell||0)+1 && heard2.running==='running' && bellPeak>0.02,
    `The staff door sounds and the service bell rings out: ${JSON.stringify({heard,counts:heard2.counts,bellPeak})}`);
  await page.evaluate(()=>Resort.navigation.applyView({x:19,z:19}));
  await frame();
  await pick('[facility-info="facility: pool"]');
  assert.equal(await page.$eval('#info-title',el=>el.textContent),'Pool & Poolside');
  await click('#info-panel .dismiss');
  await page.evaluate(()=>Resort.navigation.applyView({x:-3,z:-56.8}));
  await frame(); await page.keyboard.press('e');
  await page.waitForFunction(()=>!Resort.navigation.collides(-3,-60),{timeout:5000});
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
    ['villas','Luxury Villas',-16.3,-39.8,0.015,0.13],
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
  await page.evaluate(()=>Resort.navigation.applyView({x:1.85,z:-68.6,yaw:Math.PI}));
  await frame();
  const climbed=await route(Math.PI,4500);
  assert(Math.abs(climbed.y-3.89)<.001 && climbed.z>-62.4,`Stairs lead to the upper landing: ${JSON.stringify(climbed)}`);
  const landing=await route(Math.PI/2,1500);
  assert(landing.x<0.3 && Math.abs(landing.y-3.89)<.001,'Landing opens into the upstairs bedroom');
  await page.evaluate(()=>{const p=document.querySelector('#camera-rig').object3D.position; p.x=-1.6; p.z=-63;});
  const balcony=await route(Math.PI,2500);
  assert(balcony.z>-60.2 && Math.abs(balcony.y-3.88)<.001 && balcony.z<-57.8,'Balcony reachable through the doorway, rail holds');
  await snapshot('lagoon-balcony');
  await page.evaluate(()=>{const p=document.querySelector('#camera-rig').object3D.position; p.x=1.85; p.z=-61.7;});
  const descended=await route(0,4500);
  assert(Math.abs(descended.y-.31)<.001 && descended.z<-67.5,'Walk back down to the ground floor');
  // Ground floor under the upper level: the guest stays on the ground, and the
  // balustrade stops a side entry onto the stairs.
  await page.evaluate(()=>Resort.navigation.applyView({x:0.1,z:-64.5,yaw:-Math.PI/2}));
  const side=await route(-Math.PI/2,1500);
  assert(side.x<0.5 && Math.abs(side.y-.31)<.001,'Stair balustrade blocks a side entry');
  const levels=await page.evaluate(()=>({
    upstairsIgnoresGround:!Resort.navigation.collides(0.5,-70.2,undefined,3.89),
    groundCounter:Resort.navigation.collides(0.5,-70.2,undefined,.31),
    groundIgnoresBed:!Resort.navigation.collides(-3,-68.6,undefined,.31),
    upstairsBed:Resort.navigation.collides(-3,-68.6,undefined,3.89),
    floorBelow:Resort.player.groundAt(-3,-66,.31), floorAbove:Resort.player.groundAt(-3,-66,3.89),
  }));
  console.log('Lagoon Villa levels:',levels);
  assert(levels.upstairsIgnoresGround && levels.groundCounter && levels.groundIgnoresBed && levels.upstairsBed,'Colliders apply per level');
  assert(Math.abs(levels.floorBelow-.31)<.02 && levels.floorAbove===3.89,'Floors resolve per level');
  console.log('Lagoon Villa staircase, upper floor, balcony and level-aware collisions OK');

  // ---- Stage 2B: the lagoon and its boardwalk, and the Garden Villa plunge pool ----
  const walkFrom=async(x,z,yaw,ms)=>{
    await page.evaluate(v=>Resort.navigation.applyView(v),{x,z,yaw,pitch:0});
    await frame();
    return route(yaw,ms);
  };
  // Walking straight at the lagoon from each side stops on the bank, at lawn level:
  // the guest reaches the stone rim (within 0.5 m of the water) and goes no further.
  const shore={west:await walkFrom(5,-65,-Math.PI/2,3000),east:await walkFrom(29.5,-66,Math.PI/2,3000),
    north:await walkFrom(12,-74.5,Math.PI,3000),south:await walkFrom(11,-57,0,3000)};
  console.log('Lagoon shore:',Object.fromEntries(Object.entries(shore).map(([k,v])=>[k,[+v.x.toFixed(2),+v.z.toFixed(2),v.y]])));
  assert(shore.west.x<7.75 && shore.west.x>7.25 && shore.east.x>27.05 && shore.east.x<27.55 &&
    shore.north.z<-71.9 && shore.north.z>-72.4 && shore.south.z>-59.85 && shore.south.z<-59.35 &&
    Object.values(shore).every(v=>v.y===0 && v.low===0),'Lagoon blocks walking from every side');
  assert(await page.evaluate(()=>[[17,-67],[10,-65],[24,-62],[22,-71]].every(([x,z])=>Resort.navigation.collides(x,z))),'Open water is solid');
  // The path's end steps up onto the boardwalk; the platform holds the guest at 0.30 m.
  const jetty=await walkFrom(17,-57.2,0,3000);
  assert(Math.abs(jetty.y-.3)<.001 && jetty.z<-61 && jetty.z>-62.2 && jetty.low>=.05,`Boardwalk is walkable to the table: ${JSON.stringify(jetty)}`);
  const railEast=await walkFrom(17,-60.6,-Math.PI/2,3000);
  assert(Math.abs(railEast.y-.3)<.001 && railEast.low>=.3 && railEast.x<20.3 && railEast.x>20.1,`Platform rail holds the guest on the deck: ${JSON.stringify(railEast)}`);
  // Plunge pool: the raised stone edge stops the guest on all four sides.
  const plunge={south:await walkFrom(-47.5,-63.2,0,3000),north:await walkFrom(-47.5,-68.8,Math.PI,3000),
    west:await walkFrom(-53,-66,-Math.PI/2,3000),east:await walkFrom(-42.6,-66,Math.PI/2,3000)};
  console.log('Plunge pool:',Object.fromEntries(Object.entries(plunge).map(([k,v])=>[k,[+v.x.toFixed(2),+v.z.toFixed(2),v.y]])));
  assert(plunge.south.z>-64.06 && plunge.south.z<-63.6 && plunge.north.z<-67.94 && plunge.north.z>-68.4 &&
    plunge.west.x<-50.94 && plunge.west.x>-51.4 && plunge.east.x>-44.06 && plunge.east.x<-43.6 &&
    Object.values(plunge).every(v=>v.y<=.06),'Plunge pool blocks walking from every side');
  console.log('Lagoon, boardwalk and plunge pool collisions OK');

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
  assert(lastFirst.first && !lastFirst.visible && Math.abs(switchFirst.eye-1.64)<.006 && Math.abs(lastFirst.fov-70)<.01,'First-person eye, lens and hidden body');
  assert(switchFirst.direction>.9999 && switchFirst.moved===0,'Switching keeps the guest position and view direction');
  assert(switchFirst.eased>=2 && switchFirst.maxHop<boom*.75,'Perspective switch eases instead of cutting');
  // Movement relative to the view: forward, back, left, right, run, and run backwards
  // (refused: backpedalling stays at its walking pace). yaw 0 looks along -z.
  const moves={};
  for(const [label,keys,dir,speed] of [
    ['W',['KeyW'],[0,-1],2.0],['S',['KeyS'],[0,1],1.4],['A',['KeyA'],[-1,0],1.7],['D',['KeyD'],[1,0],1.7],
    ['Shift+W',['KeyW','ShiftLeft'],[0,-1],4.0],['Shift+S',['KeyS','ShiftLeft'],[0,1],1.4],
  ]) {
    await place(-5,48,0); await still();
    const s=await fp(keys,1300);
    const a=s[0], b=s.at(-1), travel=Math.hypot(b.x-a.x,b.z-a.z);
    const half=s.slice(Math.floor(s.length/2));
    moves[label]={speed:r3(b.speed),along:r3(((b.x-a.x)*dir[0]+(b.z-a.z)*dir[1])/travel),
      rampMs:Math.round(s.find(p=>p.speed>=.9*speed)?.t??Infinity),bob:r3(range(half,'eye')),roll:Math.max(...s.map(p=>Math.abs(p.roll)))};
    assert(Math.abs(b.speed-speed)<.015 && moves[label].along>.999,`First-person ${label} moves relative to the view: ${JSON.stringify(moves[label])}`);
    assert(moves[label].rampMs>55 && moves[label].rampMs<700,`First-person ${label} accelerates smoothly`);
    assert(moves[label].roll===0,`First-person ${label} keeps the horizon level`);
  }
  console.log('First-person movement:',moves);
  assert(moves.W.bob>.008 && moves.W.bob<.04 && moves['Shift+W'].bob>moves.W.bob*1.5 && moves['Shift+W'].bob<.07,'Subtle walking and running camera bob');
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
  await place(1.85,-68.6,Math.PI); await still();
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
  // The look filter (Light) trails a moving turn by a few frames, so let the
  // captured turn settle before sampling the heading and walking back in.
  await page.waitForFunction(()=>{const c=document.querySelector('#camera-rig').components['resort-walk'].camera;return Math.abs(c.yaw-c.yawTarget)<.01;},{timeout:3000});
  const turnedYaw=await page.evaluate(()=>document.querySelector('#camera-rig').components['resort-walk'].camera.yaw);
  const inDoor=(await fp(['KeyW'],3000)).at(-1);
  console.log('First-person doorway:',{out:r3(outDoor.z),turned:r3(around.yaw),settled:r3(turnedYaw),back:r3(inDoor.z)});
  assert(Math.abs(turnedYaw)<.02 && outDoor.z>-58.5 && inDoor.z<-60.7 && Math.abs(inDoor.y-.31)<.001,'First-person walk through the villa doorway and back');
  // Switching while moving keeps momentum both ways; the body reappears in third
  // person. W is held and V is dispatched inside the page so round-trip latency
  // cannot let the guest brake between samples.
  const moving=await page.evaluate(()=>new Promise(resolve=>{
    const rig=document.getElementById('camera-rig'), w=rig.components['resort-walk'], cam=w.camera, p=rig.object3D.position;
    for(const k in w.keys) w.keys[k]=false;
    Resort.navigation.applyView({x:-5,z:48,yaw:0,pitch:0},false);
    cam.setFirst(true,true);
    const pressV=()=>window.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyV',key:'v',bubbles:true}));
    const rec=t=>({t,speed:Math.hypot(w.vx,w.vz),x:p.x,z:p.z,first:cam.first,blend:cam.blend,visible:cam.guest.object3D.visible});
    const toThird=[], backFirst=[];
    let t0=rig.sceneEl.time, t1=null, t2=null;
    w.keys.KeyW=true;
    (function frame(){
      const t=rig.sceneEl.time-t0;
      if(t1===null) {
        if(Math.hypot(w.vx,w.vz)>=1.85) {pressV(); t1=t;}
      } else if(t2===null) {
        toThird.push(rec(t));
        if(t-t1>750 && !cam.first && cam.blend>=1) {pressV(); t2=t; backFirst.push(rec(t));}
      } else {
        backFirst.push(rec(t));
        if(t-t2>750 && cam.first && cam.blend>=1) {w.keys.KeyW=false; return resolve({toThird,backFirst,timeout:false});}
      }
      if(t>6000) {w.keys.KeyW=false; return resolve({toThird,backFirst,timeout:true});}
      requestAnimationFrame(frame);
    })();
  }));
  const movingSwitch={timeout:moving.timeout,frames:[moving.toThird.length,moving.backFirst.length],
    thirdSpeedMin:r3(Math.min(...moving.toThird.map(p=>p.speed))),thirdVisible:moving.toThird.at(-1).visible,
    thirdFirst:moving.toThird.at(-1).first,thirdBlend:moving.toThird.filter(p=>p.blend>0&&p.blend<1).length,
    firstSpeedMin:r3(Math.min(...moving.backFirst.map(p=>p.speed))),firstVisible:moving.backFirst.at(-1).visible,
    firstFirst:moving.backFirst.at(-1).first,firstBlend:moving.backFirst.filter(p=>p.blend>0&&p.blend<1).length,
    travel:r3(moving.toThird[0].z-moving.backFirst.at(-1).z),
    noBack:moving.toThird.concat(moving.backFirst).every((p,i,a)=>i===0||p.z<=a[i-1].z+.01)};
  console.log('Switching while moving:',movingSwitch);
  assert(!movingSwitch.timeout && !movingSwitch.thirdFirst && movingSwitch.thirdVisible && movingSwitch.thirdSpeedMin>1.5 && movingSwitch.thirdBlend>=2,'Moving switch to third person keeps momentum and eases');
  assert(movingSwitch.firstFirst && !movingSwitch.firstVisible && movingSwitch.firstSpeedMin>1.5 && movingSwitch.firstBlend>=2,'Moving switch to first person keeps momentum and eases');
  assert(movingSwitch.noBack && movingSwitch.travel>2.2,'Switching while moving keeps travelling forward');
  await still();
  // Deterministic fixed-step checks (120 Hz, no render timing): speeds, braking,
  // reversal, bob/FOV, landing dip, stair smoothing, look smoothing, synthetic
  // collision sliding and gaps, and the eased perspective switch.
  const det=await page.evaluate(H=>{
    const R=Resort, nav=R.navigation, rig=document.getElementById('camera-rig');
    const walk=rig.components['resort-walk'], cam=walk.camera, p=rig.object3D.position, lens=rig.sceneEl.camera;
    const r3=v=>+Number(v).toFixed(3), res={};
    function prep(o){
      for(const k in walk.keys) walk.keys[k]=false;
      nav.applyView({x:o.x??-5,z:o.z??48,yaw:o.yaw??0,pitch:o.pitch??0},false);
      cam.setFirst(o.first??true,true);
      cam.setBob(o.bob??true,false); cam.setSmoothing(o.smoothing??'light',false);
      cam.instantSwitch=o.instant??false; cam.setSensitivity(1,false);
      cam.setEffects(o.effects??true,false);
      cam.update(0,true);
    }
    function pose(){
      lens.updateWorldMatrix(true,false);
      const wp=new THREE.Vector3(), dir=new THREE.Vector3();
      lens.getWorldPosition(wp); lens.getWorldDirection(dir);
      return {cx:wp.x,cy:wp.y,cz:wp.z,dx:dir.x,dy:dir.y,dz:dir.z};
    }
    function sim(keys,ms){
      const n=Math.round(ms/1000/H); for(const k of keys) walk.keys[k]=true;
      const s=[];
      for(let i=0;i<n;i++){
        walk.stepPhysics(H);
        const speed=Math.hypot(walk.vx,walk.vz);
        cam.smoothLook(H); cam.update(H,false,speed,walk.vx,walk.vz);
        const q=pose();
        s.push({t:(i+1)*H*1000,x:p.x,y:p.y,z:p.z,v:speed,vx:walk.vx,vz:walk.vz,...q,
          eyeAbove:q.cy-p.y,fov:lens.fov,vis:cam.guest.object3D.visible,blend:cam.blend,dip:cam.dipY,distance:cam.distance});
      }
      for(const k of keys) walk.keys[k]=false;
      return s;
    }
    prep({}); let s=sim(['KeyW'],900);
    res.walk={v:r3(s.at(-1).v),t90:r3(s.find(q=>q.v>=.9*1.9)?.t)};
    for(let i=0;i<120;i++){walk.stepPhysics(H); if(!walk.vx&&!walk.vz){res.walk.stopMs=r3((i+1)*H*1000); break;}}
    prep({}); s=sim(['KeyW','ShiftLeft'],1600);
    res.run={v:r3(s.at(-1).v),t90:r3(s.find(q=>q.v>=.9*4.3)?.t),leaveWalk:r3(s.find(q=>q.v>1.9001)?.t)};
    for(const [keys,label] of [[['KeyS'],'S'],[['KeyD'],'D'],[['KeyS','ShiftLeft'],'shiftS'],[['KeyD','ShiftLeft'],'shiftD'],[['KeyW','KeyD'],'WD'],[['KeyS','KeyD'],'SD']]){
      prep({}); res['v_'+label]=r3(sim(keys,1600).at(-1).v);
    }
    // Reversal and a 90-degree direction change.
    prep({}); sim(['KeyW'],1100); walk.keys.KeyW=false; walk.keys.KeyS=true;
    let rev=null; for(let i=0;i<240;i++){walk.stepPhysics(H); const v=Math.hypot(walk.vx,walk.vz); cam.update(H,false,v,walk.vx,walk.vz); if(rev===null&&walk.vz>=.9*1.33) rev=(i+1)*H*1000;} walk.keys.KeyS=false;
    res.reverseT90=r3(rev);
    prep({}); sim(['KeyW'],1100); walk.keys.KeyW=false; walk.keys.KeyD=true;
    let dch=null; for(let i=0;i<240;i++){walk.stepPhysics(H); const v=Math.hypot(walk.vx,walk.vz); cam.update(H,false,v,walk.vx,walk.vz); if(dch===null&&walk.vx>=.9*1.615&&Math.abs(walk.vz)<.12) dch=(i+1)*H*1000;} walk.keys.KeyD=false;
    res.dirT90=r3(dch);
    // Bob, idle sway and sprint FOV (only while running forward).
    prep({}); s=sim(['KeyW'],1500); let q=s.slice(s.length/2);
    res.bobWalk={y:r3(Math.max(...q.map(a=>a.cy))-Math.min(...q.map(a=>a.cy))),x:r3(Math.max(...q.map(a=>a.cx))-Math.min(...q.map(a=>a.cx)))};
    prep({}); s=sim(['KeyW','ShiftLeft'],1800); q=s.slice(s.length/2);
    res.bobRun={y:r3(Math.max(...q.map(a=>a.cy))-Math.min(...q.map(a=>a.cy))),x:r3(Math.max(...q.map(a=>a.cx))-Math.min(...q.map(a=>a.cx))),fovEnd:r3(s.at(-1).fov)};
    prep({bob:false}); s=sim(['KeyW'],1000); q=s.slice(s.length/2);
    res.bobOff={y:r3(Math.max(...q.map(a=>a.cy))-Math.min(...q.map(a=>a.cy)))};
    prep({}); s=sim([],3000);
    res.idle={y:r3(Math.max(...s.map(a=>a.cy))-Math.min(...s.map(a=>a.cy))),x:r3(Math.max(...s.map(a=>a.cx))-Math.min(...s.map(a=>a.cx)))};
    prep({bob:false}); s=sim(['KeyS','ShiftLeft'],1400); res.fovBackRun=r3(s.at(-1).fov);
    // Jump: separate landing dip relative to the resting eye, and bounded air lag.
    prep({bob:false}); const floor0=p.y; walk.jump(); s=sim([],1600);
    let dip=0, dipAt=0; for(const a of s){const off=a.cy-(floor0+1.64); if(off<dip){dip=off;dipAt=a.t;}}
    const rec=s.find(a=>a.t>dipAt&&a.cy-(floor0+1.64)>=dip*.1)?.t;
    res.landing={dipCm:r3(dip*100),dipAt:r3(dipAt),recoverMs:r3(rec-dipAt),apexFeet:r3(Math.max(...s.map(a=>a.y))-floor0),
      lagMin:r3(Math.min(...s.map(a=>a.cy-a.y-1.64))),lagMax:r3(Math.max(...s.map(a=>a.cy-a.y-1.64))),endAbove:r3(s.at(-1).eyeAbove)};
    // Camera effects off (the reduced-motion default): no sprint widening in either
    // perspective, no third-person sprint pull-back and no landing dip, while run
    // speed, the jump arc, the eye spring and the resting eye height are unchanged.
    const jumpOn=s;
    prep({bob:false,effects:false}); walk.jump(); s=sim([],1600);
    let feetDiff=0; for(let i=0;i<s.length;i++) feetDiff=Math.max(feetDiff,Math.abs(s[i].y-jumpOn[i].y));
    const fxLanding={dipMinCm:r3(Math.min(...s.map(a=>a.dip))*100),onDipMinCm:r3(Math.min(...jumpOn.map(a=>a.dip))*100),feetDiff:r3(feetDiff),
      apexFeet:r3(Math.max(...s.map(a=>a.y))-floor0),lagMin:r3(Math.min(...s.map(a=>a.cy-a.y-1.64))),lagMax:r3(Math.max(...s.map(a=>a.cy-a.y-1.64))),endAbove:r3(s.at(-1).eyeAbove)};
    prep({bob:false,effects:false}); s=sim(['KeyW','ShiftLeft'],1800);
    const fxFirst={fov:r3(s.at(-1).fov),fovMax:r3(Math.max(...s.map(a=>a.fov))),v:r3(s.at(-1).v)};
    const zoom0=cam.zoom; cam.zoom=4;
    prep({first:false}); s=sim(['KeyW','ShiftLeft'],2000);
    const fxThirdOn={fov:r3(s.at(-1).fov),distance:r3(s.at(-1).distance),v:r3(s.at(-1).v)};
    prep({first:false,effects:false}); s=sim(['KeyW','ShiftLeft'],2000);
    const fxThirdOff={fov:r3(s.at(-1).fov),fovMax:r3(Math.max(...s.map(a=>a.fov))),distance:r3(s.at(-1).distance),distanceMax:r3(Math.max(...s.map(a=>a.distance))),v:r3(s.at(-1).v)};
    cam.zoom=zoom0;
    res.effectsOff={first:fxFirst,thirdOn:fxThirdOn,thirdOff:fxThirdOff,landing:fxLanding};
    // Stairs: the eye eases over each 0.2 m tread while the feet step.
    prep({x:1.85,z:-68.6,yaw:Math.PI,bob:false}); s=sim(['KeyW'],4500);
    let feetStep=0,eyeStep=0;
    for(let i=1;i<s.length;i++){feetStep=Math.max(feetStep,Math.abs(s[i].y-s[i-1].y)); eyeStep=Math.max(eyeStep,Math.abs(s[i].cy-s[i-1].cy));}
    res.stairs={top:r3(s.at(-1).y),feetStep:r3(feetStep),eyeStep:r3(eyeStep),eyeMinAbove:r3(Math.min(...s.map(a=>a.eyeAbove)))};
    // Look smoothing: Off is direct, Light and Standard ease to the target.
    for(const mode of ['off','light','standard']){
      prep({smoothing:mode}); cam.look(100,0,.0022);
      const target=cam.yawTarget; let t90=null, ms=0;
      for(let i=0;i<240;i++){cam.smoothLook(H); ms=(i+1)*H*1000; if(t90===null&&Math.abs(cam.yaw)>=.9*Math.abs(target)) t90=ms; if(Math.abs(cam.yaw-target)<1e-6) break;}
      res['look_'+mode]={target:r3(target),t90:r3(t90),settleMs:r3(ms),yaw:r3(cam.yaw)};
    }
    prep({smoothing:'light'}); cam.setSensitivity(2,false); cam.look(100,0,.0022); for(let i=0;i<240;i++) cam.smoothLook(H);
    res.sens2=Math.abs(r3(cam.yaw)); cam.setSensitivity(1,false);
    // Synthetic colliders (removed again before restoring the page state).
    const tests=[];
    const add=(x,z,hw,hd,y0,y1)=>{const c={id:'qa45-'+tests.length,x,z,hw,hd,y0,y1,active:true};nav.addStaticCollider(c);tests.push(c);return c;};
    const cleanup=()=>{for(const c of [...tests]) nav.removeStaticCollider(c); tests.length=0;};
    add(0,6,2,.5,-1,3.4);
    prep({x:0,z:9,yaw:0}); s=sim(['KeyW'],2000);
    res.wall={z:r3(s.at(-1).z),v:r3(s.at(-1).v)};
    // Grazing the rounded corner at several lateral offsets slides around it without penetration.
    res.graze={};
    for(const off of [2.02,2.06,2.12,2.20,2.30,2.37]){
      prep({x:off,z:9,yaw:0}); s=sim(['KeyW'],3400);
      let minDist=Infinity;
      for(const a of s){const px=Math.max(-2,Math.min(2,a.x)),pz=Math.max(5.5,Math.min(6.5,a.z)); minDist=Math.min(minDist,Math.hypot(a.x-px,a.z-pz));}
      res.graze[off]={endZ:r3(s.at(-1).z),minDist:r3(minDist),vmin:r3(Math.min(...s.slice(120).map(a=>a.v))),pass:s.at(-1).z<5.5&&minDist>=.378};
    }
    // Body-width gaps: 0.80 m passes, 0.72 m stays blocked.
    let g1=add(-1.05,-3,.65,1,-1,3.4), g2=add(1.05,-3,.65,1,-1,3.4);
    prep({x:0,z:1,yaw:0}); s=sim(['KeyW'],3400); res.gap080={endZ:r3(s.at(-1).z),passed:s.at(-1).z<-5};
    nav.removeStaticCollider(g1); nav.removeStaticCollider(g2);
    g1=add(-1.01,-3,.65,1,-1,3.4); g2=add(1.01,-3,.65,1,-1,3.4);
    prep({x:0,z:1,yaw:0}); s=sim(['KeyW'],3400); res.gap072={endZ:r3(s.at(-1).z),minZ:r3(Math.min(...s.map(a=>a.z))),passed:s.at(-1).z<-3};
    nav.removeStaticCollider(g1); nav.removeStaticCollider(g2);
    // Diagonal walk into the wall slides along its face.
    prep({x:-1.5,z:9,yaw:-.6}); s=sim(['KeyW'],2000);
    res.slide={endX:r3(s.at(-1).x),endZ:r3(s.at(-1).z),vEnd:r3(s.at(-1).v)};
    // A 0.12 m collider is not tunneled at run speed.
    add(0,-6,.06,4,-1,3.4);
    prep({x:-2,z:-6,yaw:-Math.PI/2}); s=sim(['KeyW','ShiftLeft'],1600);
    let minThin=Infinity; for(const a of s){const px=Math.max(-.06,Math.min(.06,a.x)),pz=Math.max(-10,Math.min(-2,a.z)); minThin=Math.min(minThin,Math.hypot(a.x-px,a.z-pz));}
    res.thin={endX:r3(s.at(-1).x),minDist:r3(minThin)};
    cleanup();
    // Height-aware collider: an overhead box (y0=2.1) does not block ground walking.
    add(0,3,2,.5,2.1,3.4);
    prep({x:0,z:6,yaw:0}); s=sim(['KeyW'],2400); res.highBox={endZ:r3(s.at(-1).z)};
    cleanup();
    // Eased perspective switch (stationary): direction kept, body hidden at the
    // end, eased frames mid-blend, finite per-step camera motion.
    prep({first:false,x:-5,z:48,yaw:0,pitch:0});
    const before=pose(), dir0=new THREE.Vector3(before.dx,before.dy,before.dz);
    cam.setFirst(true,false);
    let steps=0, maxStep=0, prev=pose(), hiddenAt=null, mid=0;
    for(let i=0;i<80;i++){
      cam.smoothLook(H); cam.update(H,false,0,0,0);
      const q=pose(), hop=Math.hypot(q.cx-prev.cx,q.cy-prev.cy,q.cz-prev.cz); maxStep=Math.max(maxStep,hop); prev=q; steps++;
      if(cam.blend>0&&cam.blend<1) mid++;
      if(hiddenAt===null&&!cam.guest.object3D.visible) hiddenAt=steps*H*1000;
      if(cam.blend>=1) break;
    }
    const q1=pose();
    res.toFirst={ms:r3(steps*H*1000),easedFrames:mid,hiddenAt:r3(hiddenAt),maxStep:r3(maxStep),
      dirDot:r3(dir0.x*q1.dx+dir0.y*q1.dy+dir0.z*q1.dz),eye:r3(q1.cy-p.y),fov:r3(lens.fov),visible:cam.guest.object3D.visible};
    cam.setFirst(false,false);
    steps=0; maxStep=0; prev=pose(); let shownAt=null, showClear=null; mid=0;
    for(let i=0;i<80;i++){
      cam.smoothLook(H); cam.update(H,false,0,0,0);
      const q=pose(), hop=Math.hypot(q.cx-prev.cx,q.cy-prev.cy,q.cz-prev.cz); maxStep=Math.max(maxStep,hop); prev=q; steps++;
      if(cam.blend>0&&cam.blend<1) mid++;
      if(shownAt===null&&cam.guest.object3D.visible){shownAt=steps*H*1000; showClear=Math.hypot(q.cx-p.x,q.cy-(p.y+1.64),q.cz-p.z);}
      if(cam.blend>=1) break;
    }
    res.toThird={ms:r3(steps*H*1000),easedFrames:mid,shownAt:r3(shownAt),showClear:r3(showClear),maxStep:r3(maxStep),fov:r3(lens.fov),visible:cam.guest.object3D.visible};
    // Repeated rapid toggles while blending stay finite and settle cleanly.
    prep({first:true,x:-5,z:48,yaw:0,pitch:0});
    let bad=false;
    for(let k=0;k<7;k++){cam.setFirst(!cam.first,false); for(let i=0;i<12;i++){cam.smoothLook(H); cam.update(H,false,0,0,0);}
      if(!Number.isFinite(cam.camera.position.x+cam.camera.position.y+cam.camera.position.z)) bad=true;}
    for(let i=0;i<80;i++){cam.smoothLook(H); cam.update(H,false,0,0,0); if(cam.blend>=1) break;}
    res.repeat={endFirst:cam.first,blend:r3(cam.blend),bad,visible:cam.guest.object3D.visible,fov:r3(lens.fov)};
    // A wall behind the chase camera: the blend keeps the lens out of the wall.
    prep({first:false,x:-6.8,z:17.2,yaw:Math.PI,pitch:0});
    cam.setFirst(true,false);
    let wallHit=false;
    for(let i=0;i<80;i++){cam.smoothLook(H); cam.update(H,false,0,0,0); const q=pose(); if(nav.collides(q.cx,q.cz,.02,p.y)) wallHit=true; if(cam.blend>=1) break;}
    res.wallSwitch={wallHit,blend:r3(cam.blend),visible:cam.guest.object3D.visible,eye:r3(pose().cy-p.y)};
    // Restore first person at the plaza with default comfort settings.
    cam.instantSwitch=false; cam.resetComfort(); cam.setFirst(true,true);
    nav.applyView({x:-5,z:48,yaw:0,pitch:0});
    return res;
  },1/120);
  console.log('Deterministic fixed-step (120 Hz):',JSON.stringify(det));
  assert(Math.abs(det.walk.v-2.0)<.002 && det.walk.t90>70 && det.walk.t90<150 && det.walk.stopMs>40 && det.walk.stopMs<120,'Deterministic walk ramp and stop');
  assert(Math.abs(det.run.v-4.0)<.002 && det.run.t90>240 && det.run.t90<400 && det.run.leaveWalk>80 && det.run.leaveWalk<180,'Deterministic run ramp');
  assert(Math.abs(det.v_S-1.4)<.002 && Math.abs(det.v_D-1.7)<.002 && Math.abs(det.v_shiftS-1.4)<.002 && Math.abs(det.v_shiftD-1.7)<.002,'First-person backpedal and strafe are slower than walking; Shift does not sprint backwards or sideways');
  assert(Math.abs(det.v_WD-1.912)<.005 && Math.abs(det.v_SD-1.488)<.005,'First-person diagonal speeds');
  assert(det.reverseT90>0 && det.reverseT90<220 && det.dirT90>0 && det.dirT90<170,'Reversal and direction change are quick but eased');
  assert(det.bobWalk.y>.022 && det.bobWalk.y<.042 && det.bobWalk.x>.01 && det.bobWalk.x<.022,'Deterministic walk bob envelope');
  assert(det.bobRun.y>.045 && det.bobRun.y<.072 && det.bobRun.y>det.bobWalk.y*1.5 && det.bobOff.y===0,'Deterministic run bob and bob-off');
  assert(det.idle.y>.002 && det.idle.y<.013 && det.idle.x<.006,'Subtle idle sway');
  assert(det.bobRun.fovEnd>72.8 && det.bobRun.fovEnd<74.2 && det.fovBackRun===70,'Sprint widens the first-person lens only while running forward');
  assert(det.landing.dipCm<-3.5 && det.landing.dipCm>-6.2 && det.landing.dipAt>500 && det.landing.dipAt<800 && det.landing.recoverMs<300,'Landing dips gently and recovers quickly');
  assert(det.landing.apexFeet>.38 && det.landing.apexFeet<.5 && det.landing.lagMin>=-.24 && det.landing.lagMax<=.2 && Math.abs(det.landing.endAbove-1.64)<.002,'Jump arc and bounded eye lag');
  const fx=det.effectsOff;
  assert(fx.first.fov===70 && fx.first.fovMax===70 && Math.abs(fx.first.v-4.0)<.002,'Camera effects off: first-person sprint keeps the 70° lens and full run speed');
  assert(fx.thirdOn.fov>65.5 && fx.thirdOn.distance>4.25,'Camera effects on: third-person sprint widens the lens and pulls the camera back');
  assert(fx.thirdOff.fov===62 && fx.thirdOff.fovMax===62 && fx.thirdOff.distance===4 && fx.thirdOff.distanceMax===4 && Math.abs(fx.thirdOff.v-fx.thirdOn.v)<.002,
    'Camera effects off: third-person sprint keeps 62° and a 4.0 m camera distance');
  assert(fx.landing.dipMinCm===0 && fx.landing.onDipMinCm<-2 && fx.landing.feetDiff===0 && fx.landing.apexFeet===det.landing.apexFeet &&
    fx.landing.lagMin>=-.24 && fx.landing.lagMax<=.2 && Math.abs(fx.landing.endAbove-1.64)<.002,'Camera effects off: no landing dip; jump arc and landing eye height unchanged');
  assert(Math.abs(det.stairs.top-3.89)<.002 && det.stairs.eyeStep<.04 && det.stairs.eyeStep<det.stairs.feetStep*.5 && det.stairs.eyeMinAbove>1.38,'Deterministic stair eye easing');
  assert(det.look_off.t90<=17 && det.look_off.settleMs<=17 && det.look_off.yaw===det.look_off.target,'Look smoothing Off is direct');
  assert(det.look_light.t90>55 && det.look_light.t90<100 && det.look_light.settleMs>250 && det.look_light.settleMs<400 && det.look_light.t90>det.look_off.t90,'Light look smoothing');
  assert(det.look_standard.t90>120 && det.look_standard.t90<190 && det.look_standard.settleMs>500 && det.look_standard.settleMs<750 && det.look_standard.t90>det.look_light.t90,'Standard look smoothing');
  assert(det.look_light.yaw===det.look_light.target && det.look_standard.yaw===det.look_standard.target && Math.abs(det.sens2-.44)<.002,'Smoothed look settles and sensitivity scales turn');
  assert(Math.abs(det.wall.z-6.88)<.002 && det.wall.v===0,'Deterministic wall stop at the body radius');
  for(const off of [2.02,2.06,2.12,2.20,2.30,2.37]) {
    const g=det.graze[off];
    assert(g.pass && g.minDist>=.378 && g.vmin>.05,`Corner graze ${off} slides around without penetration: ${JSON.stringify(g)}`);
  }
  assert(det.gap080.passed && !det.gap072.passed && Math.abs(det.gap072.minZ+1.878)<.05,'Body-width gap passes, narrower gap stays blocked');
  assert(det.slide.endX>.4 && Math.abs(det.slide.endZ-6.88)<.002 && det.slide.vEnd>.5,'Diagonal wall contact slides along the face');
  assert(det.thin.endX<-.4 && det.thin.minDist>=.378,'Thin collider is not tunneled at run speed');
  assert(det.highBox.endZ<2,'Overhead-only collider does not block ground walking');
  assert(det.toFirst.ms>280 && det.toFirst.ms<380 && det.toFirst.easedFrames>=20 && det.toFirst.maxStep<.3 && det.toFirst.dirDot>.9999 && det.toFirst.visible===false && Math.abs(det.toFirst.eye-1.64)<.006 && Math.abs(det.toFirst.fov-70)<.02,'Eased switch to first person');
  assert(det.toThird.ms>280 && det.toThird.ms<380 && det.toThird.easedFrames>=20 && det.toThird.maxStep<.3 && det.toThird.visible===true && det.toThird.showClear>.9 && Math.abs(det.toThird.fov-62)<.02,'Eased switch to third person reveals the body only once clear of the head');
  assert(det.toFirst.hiddenAt>0 && det.toFirst.hiddenAt<det.toFirst.ms && det.toThird.shownAt>0 && det.toThird.shownAt<det.toThird.ms,'Body visibility switches during the blend');
  assert(!det.repeat.bad && det.repeat.endFirst===false && det.repeat.blend===1 && det.repeat.visible===true && Math.abs(det.repeat.fov-62)<.02,'Rapid perspective toggles stay finite');
  assert(!det.wallSwitch.wallHit && det.wallSwitch.blend===1 && det.wallSwitch.visible===false && Math.abs(det.wallSwitch.eye-1.64)<.006,'Perspective blend near a wall keeps the lens clear');
  // Interactions in first person. The centre reticle is always visible; during
  // mouse look a click selects what it rests on (every facility marker, and the
  // villa door). E still works.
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
    assert(state.shown && !state.hidden,`Reticle is visible in first person (${id})`);
    await page.waitForFunction(t=>document.querySelector('#info-title')?.textContent===t && !document.querySelector('#info-panel').hidden,{timeout:4500},title)
      .catch(()=>assert.fail(`First-person reticle selects the ${id} marker`));
    await click('#info-panel .dismiss');
  }
  // Reticle states: faint when unlocked, brighter with mouse look, gold and
  // scaled only when the locked centre ray hovers something; hidden in third.
  const reticleState=await page.evaluate(async()=>{
    const until=(fn,ms=1000)=>new Promise(resolve=>{const t0=performance.now();(function poll(){if(fn()||performance.now()-t0>ms)resolve();else setTimeout(poll,20);})();});
    const cam=document.querySelector('#camera-rig').components['resort-walk'].camera;
    const body=document.body.classList, dot=document.getElementById('reticle');
    const snap=()=>({display:getComputedStyle(dot).display,opacity:getComputedStyle(dot).opacity,
      scale:getComputedStyle(dot).transform,classes:[...body].filter(c=>['first-view','mouse-look','aim-hover'].includes(c)).sort()});
    const out={};
    cam.setFirst(true,true); await until(()=>snap().opacity==='0.4'); out.fpUnlocked=snap();
    // Unlocked hover must not mark the centre reticle.
    document.dispatchEvent(new CustomEvent('resort:hover',{detail:{label:'Test'}})); await new Promise(r=>setTimeout(r,60));
    out.unlockedHover=snap();
    document.dispatchEvent(new CustomEvent('resort:hover-end'));
    const canvas=document.querySelector('#camera-rig').sceneEl.canvas;
    let element=null; const exit=document.exitPointerLock;
    Object.defineProperty(document,'pointerLockElement',{configurable:true,get:()=>element});
    document.exitPointerLock=()=>{element=null; document.dispatchEvent(new Event('pointerlockchange'));};
    element=canvas; document.dispatchEvent(new Event('pointerlockchange')); await until(()=>snap().opacity==='0.9'); out.fpLocked=snap();
    document.dispatchEvent(new CustomEvent('resort:hover',{detail:{label:'Test'}}));
    await until(()=>snap().classes.includes('aim-hover')&&snap().opacity==='1'&&/matrix\(1\.7/.test(snap().scale)); out.lockedHover=snap();
    document.dispatchEvent(new CustomEvent('resort:hover-end'));
    await until(()=>!snap().classes.includes('aim-hover')&&snap().opacity==='0.9'); out.hoverEnd=snap();
    document.exitPointerLock(); delete document.pointerLockElement; document.exitPointerLock=exit; await new Promise(r=>setTimeout(r,260));
    cam.setFirst(false,true); await new Promise(r=>setTimeout(r,260)); out.tp=snap();
    cam.setFirst(true,true); await new Promise(r=>setTimeout(r,260));
    return out;
  });
  console.log('Reticle states:',JSON.stringify(reticleState));
  assert(reticleState.fpUnlocked.display==='block' && reticleState.fpUnlocked.opacity==='0.4' && !reticleState.fpUnlocked.classes.includes('mouse-look'),'Reticle is always visible but faint in first person');
  assert(!reticleState.unlockedHover.classes.includes('aim-hover'),'Unlocked hover does not mark the centre reticle');
  assert(reticleState.fpLocked.opacity==='0.9' && reticleState.fpLocked.classes.includes('mouse-look'),'Mouse look brightens the reticle');
  assert(reticleState.lockedHover.classes.includes('aim-hover') && reticleState.lockedHover.opacity==='1' && /matrix\(1\.7/.test(reticleState.lockedHover.scale),'Locked centre hover turns the reticle gold and larger');
  assert(!reticleState.hoverEnd.classes.includes('aim-hover') && reticleState.hoverEnd.opacity==='0.9','Reticle hover feedback clears');
  assert(reticleState.tp.display==='none','Reticle hidden in third person');
  const doorOpen=await page.evaluate(()=>!Resort.navigation.collides(-29.5,-60));
  await place(-29.5,-57.4,0); await still();
  await reticle('#garden-villa-door',[0.8,1.25,0]);
  await page.waitForFunction(open=>Resort.navigation.collides(-29.5,-60)===open,{timeout:4500},doorOpen)
    .catch(()=>assert.fail('First-person reticle toggles the villa door'));
  await sleep(1300);
  await reticle('#garden-villa-door',[0.8,1.25,0]);
  await page.waitForFunction(open=>Resort.navigation.collides(-29.5,-60)!==open,{timeout:4500},doorOpen);
  await sleep(1300);
  // The open door leaf is a rotated dynamic collider: walking out near its hinge
  // slides around it, and walking into its face slides along it toward the tip.
  const leafDist=(samples,leaf)=>{
    const dx=Math.cos(leaf.angle), dz=-Math.sin(leaf.angle);
    let min=Infinity;
    for(const p of samples){
      const vx=p.x-leaf.hx, vz=p.z-leaf.hz, t=Math.max(0,Math.min(leaf.width,vx*dx+vz*dz));
      min=Math.min(min,Math.hypot(vx-t*dx,vz-t*dz));
    }
    return min;
  };
  await page.evaluate(()=>{const d=document.querySelector('#garden-villa-door').components['door-interaction']; if(!d.openState) d.open();});
  await page.waitForFunction(()=>{const d=document.querySelector('#garden-villa-door').components['door-interaction'];return d.openState&&!d.animating;},{timeout:4000});
  const leaf=await page.evaluate(()=>{const d=document.querySelector('#garden-villa-door').components['door-interaction']; const pos=d.el.getAttribute('position'); return {hx:pos.x,hz:pos.z,angle:d.el.object3D.rotation.y,width:d.data.width};});
  await place(-30.12,-62.2,Math.PI); await still();
  const slideHinge=await fp(['KeyW'],2400);
  const hingeMin=r3(leafDist(slideHinge,leaf));
  const hingeEnd=slideHinge.at(-1);
  await place(-29.2,-58.75,Math.PI/2); await still();
  const slideFace=await fp(['KeyW'],2400);
  const faceMin=r3(leafDist(slideFace,leaf));
  const faceEnd=slideFace.at(-1);
  const alongLeaf=p=>((p.x-leaf.hx)*Math.cos(leaf.angle)+(p.z-leaf.hz)*-Math.sin(leaf.angle));
  const doorSlide={hingeEnd:[r3(hingeEnd.x),r3(hingeEnd.z)],hingeMin,faceMin,faceAlong:[r3(alongLeaf(slideFace[0])),r3(alongLeaf(faceEnd))],faceEnd:[r3(faceEnd.x),r3(faceEnd.z)]};
  console.log('Open door leaf sliding:',doorSlide);
  assert(hingeEnd.z>-58.3 && hingeMin>=.43,'Walking out near the hinge slides around the open door leaf');
  assert(faceMin>=.43 && alongLeaf(faceEnd)>alongLeaf(slideFace[0])+.3,'Walking into the open door face slides along it toward the free end');
  await page.evaluate(()=>document.querySelector('#garden-villa-door').components['door-interaction'].close());
  await page.waitForFunction(()=>{const d=document.querySelector('#garden-villa-door').components['door-interaction'];return !d.openState&&!d.animating&&d.collider?.active;},{timeout:4000});
  // Comfort settings: defaults, working controls, persistence, explicit values
  // surviving OS preference changes, reduced-motion defaults and reset.
  const comfortRead=()=>page.evaluate(()=>{
    const cam=document.querySelector('#camera-rig').components['resort-walk'].camera;
    return {bob:cam.bob,sensitivity:cam.sensitivity,smoothing:cam.smoothing,instant:cam.instantSwitch,
      uiBob:document.querySelector('#camera-bob').checked,uiSmooth:document.querySelector('#look-smoothing').value,
      uiSens:document.querySelector('#look-sensitivity').value,uiSensOut:document.querySelector('#look-sensitivity-value').textContent,
      uiInstant:document.querySelector('#camera-instant').checked,
      effects:cam.effects,uiEffects:document.querySelector('#camera-effects').checked,
      stored:['ah-camera-bob','ah-camera-sensitivity','ah-camera-smoothing','ah-camera-instant','ah-camera-effects'].map(k=>localStorage.getItem(k))};
  });
  // Teleport fade: samples the veil's opacity through one fadeThen().
  const veilFade=()=>page.evaluate(()=>new Promise(resolve=>{
    const veil=document.getElementById('fade-veil'), samples=[], t0=performance.now();
    const style={veil:getComputedStyle(veil).transitionDuration,slides:getComputedStyle(document.querySelector('.slides img')).transitionDuration};
    Resort.ui.fadeThen(()=>{});
    // The opacity transition actually started (deterministic, unlike frame sampling under load).
    samples.push(+getComputedStyle(veil).opacity);
    const started=veil.getAnimations().filter(a=>a.transitionProperty==='opacity').map(a=>a.effect.getTiming().duration);
    (function frame(){
      samples.push(+getComputedStyle(veil).opacity);
      if(performance.now()-t0<700) requestAnimationFrame(frame);
      else resolve({...style,started,first:samples[0],partial:samples.filter(o=>o>.02&&o<.98).length,max:Math.max(...samples),last:samples.at(-1),frames:samples.length});
    })();
  }));
  // A black cut would read opacity 1 immediately with no transition; a fade starts at 0
  // with a 170 ms opacity transition and passes through intermediate values.
  const fades=v=>v.veil==='0.17s' && v.started.length===1 && v.started[0]===170 && v.first<.05 && v.partial>=1 && v.max>.5 && v.last===0;
  await page.evaluate(()=>{
    for(const k of ['ah-camera-bob','ah-camera-sensitivity','ah-camera-smoothing','ah-camera-instant','ah-camera-effects']) localStorage.removeItem(k);
    document.querySelector('#comfort-reset').click();
  });
  const comfort0=await comfortRead();
  assert(comfort0.bob && comfort0.sensitivity===1 && comfort0.smoothing==='light' && !comfort0.instant &&
    comfort0.uiBob && comfort0.uiSmooth==='light' && comfort0.uiSens==='1' && comfort0.uiSensOut==='1.0×' && !comfort0.uiInstant &&
    comfort0.effects===true && comfort0.uiEffects===true &&
    comfort0.stored.every(v=>v===null),'Comfort defaults are bob on, sensitivity 1.0, light smoothing, blended switch, camera effects on');
  const comfort1=await page.evaluate(()=>{
    document.querySelector('#camera-bob').click();
    const range=document.querySelector('#look-sensitivity'); range.value='1.6'; range.dispatchEvent(new Event('input',{bubbles:true}));
    const sel=document.querySelector('#look-smoothing'); sel.value='standard'; sel.dispatchEvent(new Event('change',{bubbles:true}));
    document.querySelector('#camera-instant').click();
    const cam=document.querySelector('#camera-rig').components['resort-walk'].camera;
    // Camera effects: toggled off, then explicitly back on (the normal default),
    // which must still be saved as an explicit choice.
    const fxBox=document.querySelector('#camera-effects');
    fxBox.click(); const effectsOff={effects:cam.effects,ui:fxBox.checked,stored:localStorage.getItem('ah-camera-effects')};
    fxBox.click();
    cam.setFirst(false,true); cam.setFirst(true,false);
    const instantBlend=cam.blend, yawBefore=cam.yaw;
    cam.look(100,0,1); const targetDelta=cam.yawTarget-yawBefore; cam.smoothLook(1/120);
    const easedDelta=cam.yaw-yawBefore;
    Resort.navigation.applyView({x:-5,z:48,yaw:0,pitch:0});
    return {bob:cam.bob,sensitivity:cam.sensitivity,smoothing:cam.smoothing,instantSwitch:cam.instantSwitch,
      effects:cam.effects,uiEffects:fxBox.checked,effectsOff,
      uiSensOut:document.querySelector('#look-sensitivity-value').textContent,
      stored:['ah-camera-bob','ah-camera-sensitivity','ah-camera-smoothing','ah-camera-instant','ah-camera-effects'].map(k=>localStorage.getItem(k)),
      instantBlend,targetDelta:+Number(targetDelta).toFixed(3),easedDelta:+Number(easedDelta).toFixed(3)};
  });
  console.log('Comfort settings changed:',comfort1);
  assert(!comfort1.bob && comfort1.sensitivity===1.6 && comfort1.smoothing==='standard' && comfort1.instantSwitch===true &&
    comfort1.uiSensOut==='1.6×' && comfort1.stored.join('|')==='off|1.6|standard|on|on','Comfort controls save their changes');
  assert(comfort1.effectsOff.effects===false && comfort1.effectsOff.ui===false && comfort1.effectsOff.stored==='off' &&
    comfort1.effects===true && comfort1.uiEffects===true,'Camera effects setting toggles and saves both ways');
  assert(comfort1.instantBlend===1 && comfort1.targetDelta===-160 && comfort1.easedDelta<-10 && comfort1.easedDelta>-30,
    'Comfort settings change switch and look behaviour');
  await page.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'reduce'}]); await sleep(220);
  const reduceKeep=await comfortRead();
  assert(!reduceKeep.bob && reduceKeep.instant===true && reduceKeep.smoothing==='standard' && reduceKeep.sensitivity===1.6 &&
    reduceKeep.effects===true && reduceKeep.uiEffects===true && reduceKeep.stored.join('|')==='off|1.6|standard|on|on',
    'Explicit comfort choices are kept when the OS preference changes');
  await page.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'no-preference'}]); await sleep(220);
  await page.evaluate(()=>document.querySelector('#comfort-reset').click());
  const resetNormal=await comfortRead();
  assert(resetNormal.bob && resetNormal.sensitivity===1 && resetNormal.smoothing==='light' && !resetNormal.instant &&
    resetNormal.effects===true && resetNormal.uiEffects===true && resetNormal.stored.every(v=>v===null),
    'Reset restores normal defaults and clears saved values');
  await page.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'reduce'}]); await sleep(260);
  const reduceAuto=await comfortRead();
  assert(!reduceAuto.bob && reduceAuto.smoothing==='off' && reduceAuto.instant===true && reduceAuto.sensitivity===1 &&
    !reduceAuto.uiBob && reduceAuto.uiSmooth==='off' && reduceAuto.uiInstant===true &&
    reduceAuto.effects===false && reduceAuto.uiEffects===false && reduceAuto.stored.every(v=>v===null),
    'Reduced motion applies comfort defaults to untouched settings');
  // Under reduced motion the teleport veil still fades instead of cutting to black,
  // and the other transitions (slideshow crossfade) stay off.
  const veilReduce=await veilFade();
  console.log('Teleport fade (reduced motion):',veilReduce);
  assert(fades(veilReduce) && veilReduce.slides==='0s',
    'Reduced motion keeps a gentle teleport fade instead of a black cut');
  await page.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'no-preference'}]); await sleep(260);
  const normalAuto=await comfortRead();
  assert(normalAuto.bob && normalAuto.smoothing==='light' && !normalAuto.instant && normalAuto.uiBob && !normalAuto.uiInstant &&
    normalAuto.effects===true && normalAuto.uiEffects===true,
    'Leaving reduced motion restores normal defaults');
  const veilNormal=await veilFade();
  console.log('Teleport fade (normal motion):',veilNormal);
  assert(fades(veilNormal) && veilNormal.slides==='1.2s',
    'Normal motion teleport fade and slideshow crossfade are unchanged');
  await page.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'reduce'}]); await sleep(200);
  await page.evaluate(()=>{
    document.querySelector('#camera-bob').click();
    const sel=document.querySelector('#look-smoothing'); sel.value='standard'; sel.dispatchEvent(new Event('change',{bubbles:true}));
    document.querySelector('#camera-effects').click();
    document.querySelector('#comfort-reset').click();
  });
  const reduceReset=await comfortRead();
  assert(!reduceReset.bob && reduceReset.smoothing==='off' && reduceReset.instant===true &&
    reduceReset.effects===false && reduceReset.uiEffects===false && reduceReset.stored.every(v=>v===null),
    'Reset under reduced motion restores its defaults and clears saved values');
  await page.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'no-preference'}]); await sleep(240);
  await page.evaluate(()=>{
    document.querySelector('#comfort-reset').click();
    const cam=document.querySelector('#camera-rig').components['resort-walk'].camera;
    cam.setFirst(true,true);
    Resort.navigation.applyView({x:-5,z:48,yaw:0,pitch:0});
  });
  await place(19,19,-.6); await page.keyboard.press('e');
  await page.waitForFunction(()=>document.querySelector('#info-title')?.textContent==='Pool & Poolside' && !document.querySelector('#info-panel').hidden,{timeout:4500});
  await click('#info-panel .dismiss');
  // Facility travel keeps the chosen perspective.
  await click('[data-place="fitness"]');
  await page.waitForFunction(()=>document.querySelector('#info-title')?.textContent==='Fitness Centre',{timeout:4500});
  const arrived=await controller();
  assert(arrived.firstPerson && !arrived.visible && Math.abs(arrived.camera[1]-arrived.y-1.64)<.006,'Facility travel stays in first person');
  await click('#info-panel .dismiss');
  await page.evaluate(()=>Resort.navigation.teleportToStart()); await frame();
  await page.keyboard.press('v'); await switched(); await frame();
  const backThird=await controller();
  assert(!backThird.firstPerson && backThird.visible,'Back in third person');
  console.log('First person: eye, eased switching, view-relative movement, look, bob, collisions, corner assist, stairs, doorway and reticle selection OK');
  console.log('3D picking, panel, door, water, lighting and collisions OK');
  // Drone / aerial free camera: its own rig and lens; the guest stays exactly put.
  const drone=()=>page.evaluate(()=>{
    const scene=document.querySelector('a-scene');
    return {...Resort.drone.state(),guestCam:scene.camera===document.getElementById('camera').getObject3D('camera'),
      body:document.body.classList.contains('drone-mode'),hud:!document.getElementById('drone-hud').hidden,
      cursor:document.querySelector('[cursor]').getAttribute('raycaster').enabled,info:!document.getElementById('info-panel').hidden};
  });
  const guestPose=()=>page.evaluate(()=>{
    const w=document.getElementById('camera-rig').components['resort-walk'], c=w.camera, p=w.el.object3D.position;
    return {x:p.x,y:p.y,z:p.z,yaw:c.yaw,pitch:c.pitch,zoom:c.zoom,first:c.first,body:c.guest.object3D.rotation.y,
      vx:w.vx,vz:w.vz,grounded:w.grounded,visible:c.guest.object3D.visible,lens:c.camera.getWorldPosition(new THREE.Vector3()).toArray()};
  });
  const sameGuest=(a,b,lens=1e-9)=>['x','y','z','yaw','pitch','zoom','first','body'].every(k=>a[k]===b[k]) &&
    a.lens.every((v,i)=>Math.abs(v-b.lens[i])<lens);
  const landed=()=>page.waitForFunction(()=>!Resort.drone.active && !Resort.drone.component.exiting,{timeout:4000});
  const baseFog=await page.evaluate(()=>{const f=document.querySelector('a-scene').object3D.fog; return {near:f.near,far:f.far};});
  await page.evaluate(()=>{
    const cam=document.querySelector('#camera-rig').components['resort-walk'].camera;
    window.qaBob=cam.bob; cam.setBob(false,false);
    Resort.navigation.applyView({x:-5,z:48,yaw:0,pitch:0});
  });
  await sleep(300); await frame();
  const guest0=await guestPose();
  assert(!guest0.first,'Drone tests start in third person');
  await page.keyboard.press('f'); await frame();
  const flying=await drone(), takeoffFrom=await page.evaluate(()=>Resort.drone.component.takeoff?.y0);
  assert(flying.active && flying.cameraActive && !flying.guestCam && flying.body && flying.hud && !flying.cursor && flying.takeoff,
    `F enters drone view on its own lens: ${JSON.stringify(flying)}`);
  assert.equal(await page.$eval('#drone',e=>e.getAttribute('aria-pressed')),'true');
  assert(await page.$eval('#perspective',e=>e.disabled),'Perspective switch is disabled while flying');
  await page.waitForFunction(()=>!Resort.drone.state().takeoff,{timeout:4000});
  const lifted=await drone();
  assert(Math.abs(takeoffFrom-guest0.lens[1])<1e-3 && Math.abs(lifted.y-takeoffFrom-3)<1e-6,
    `Cinematic take-off starts at the guest lens and climbs 3 m: ${JSON.stringify({from:takeoffFrom,lens:guest0.lens[1],to:lifted.y})}`);
  // Guest keys do nothing while flying; flight keys move only the drone.
  const guestFly=await guestPose();
  await page.keyboard.press('Space'); await page.keyboard.press('e'); await page.keyboard.press('v'); await sleep(200);
  await page.keyboard.down('w'); await sleep(600); await page.keyboard.up('w');
  await page.keyboard.down('Space'); await sleep(400); await page.keyboard.up('Space');
  await sleep(150);
  const flown=await drone(), guestStill=await guestPose();
  assert(sameGuest(guest0,guestFly) && sameGuest(guest0,guestStill) && guestStill.visible && guestStill.grounded && !flown.info,
    `The guest stays exactly in place and visible while the drone flies: ${JSON.stringify({guest0,guestStill})}`);
  assert(flown.z<lifted.z-1 && flown.y>lifted.y+.5,`W and Space fly the drone: ${JSON.stringify({lifted,flown})}`);
  // Mouse drag looks and the wheel zooms the drone lens, never the guest camera.
  await page.mouse.move(640,380); await page.mouse.down(); await page.mouse.move(700,360,{steps:5}); await page.mouse.up();
  await page.mouse.wheel({deltaY:120}); await sleep(60); await page.mouse.wheel({deltaY:120}); await sleep(60);
  const looked=await drone(), guestLook=await guestPose();
  assert(looked.yawTarget<flown.yawTarget-.05 && looked.fovTarget===flown.fovTarget+10 && sameGuest(guest0,guestLook),
    `Drag look and wheel zoom drive only the drone: ${JSON.stringify({yaw:[flown.yawTarget,looked.yawTarget],fov:[flown.fovTarget,looked.fovTarget]})}`);
  // Speed levels: [ and ], and the speed chip.
  await page.keyboard.press('BracketRight'); const levelUp=(await drone()).level;
  await page.keyboard.press('BracketLeft'); await page.keyboard.press('BracketLeft'); const levelDown=(await drone()).level;
  await page.click('#drone-speed');
  const speedChip=await page.evaluate(()=>({level:Resort.drone.state().level,text:document.getElementById('drone-speed').textContent}));
  assert(levelUp===1 && levelDown===0 && speedChip.level===1 && speedChip.text==='Fast',`Speed levels: ${JSON.stringify({levelUp,levelDown,speedChip})}`);
  // Ctrl shortcuts are held back while flying; closing the tab asks first.
  const flightGuards=await page.evaluate(()=>{
    const key=new KeyboardEvent('keydown',{code:'KeyS',key:'s',ctrlKey:true,bubbles:true,cancelable:true}); window.dispatchEvent(key);
    window.dispatchEvent(new KeyboardEvent('keyup',{code:'KeyS',key:'s',bubbles:true}));
    const unload=new Event('beforeunload',{cancelable:true}); window.dispatchEvent(unload);
    return {ctrl:key.defaultPrevented,unload:unload.defaultPrevented};
  });
  assert(flightGuards.ctrl && flightGuards.unload,`Ctrl shortcut and tab-close guards in drone view: ${JSON.stringify(flightGuards)}`);
  // F returns: guest camera, exact pose, previous perspective, fog and cursor.
  await page.keyboard.press('f'); await landed(); await frame();
  const landedState=await drone(), guestBack=await guestPose();
  assert(landedState.guestCam && !landedState.cameraActive && !landedState.body && !landedState.hud && landedState.cursor &&
    landedState.fog.near===baseFog.near && landedState.fog.far===baseFog.far,
    `F exits to the guest camera and restores the fog: ${JSON.stringify(landedState)}`);
  assert(sameGuest(guest0,guestBack) && guestBack.visible && !guestBack.first,
    `Third person returns exactly: ${JSON.stringify({guest0,guestBack})}`);
  assert(await page.evaluate(()=>{const e=new Event('beforeunload',{cancelable:true}); window.dispatchEvent(e); return !e.defaultPrevented;}),
    'The tab-close guard is removed after landing');
  // First person: drone and back with Esc returns the same eye.
  await page.keyboard.press('v'); await switched(); await sleep(150); await frame();
  const first0=await guestPose();
  await page.keyboard.press('f'); await sleep(400);
  assert((await drone()).active,'F enters drone view from first person');
  await page.keyboard.press('Escape'); await landed(); await frame();
  const first1=await guestPose();
  assert(first1.first && !first1.visible && (await drone()).guestCam && sameGuest(first0,first1,1e-6),
    `Esc returns to the same first-person eye: ${JSON.stringify({first0,first1})}`);
  await page.keyboard.press('v'); await switched(); await frame();
  assert(!(await guestPose()).first,'V still switches perspective after a flight');
  // Entering mid-walk: the guest stops exactly where it is and stays there.
  await page.evaluate(()=>Resort.navigation.applyView({x:-5,z:48,yaw:0,pitch:0})); await frame();
  await page.keyboard.down('w'); await sleep(700);
  const walkIn=await guestPose();
  await page.keyboard.press('f');
  const stopIn=await guestPose(); await sleep(400); await page.keyboard.up('w');
  const heldIn=await guestPose();
  await page.keyboard.press('f'); await landed(); await sleep(150);
  const resumeIn=await guestPose();
  assert(Math.hypot(walkIn.vx,walkIn.vz)>1 && stopIn.vx===0 && stopIn.vz===0 && heldIn.x===stopIn.x && heldIn.z===stopIn.z &&
    resumeIn.x===stopIn.x && resumeIn.z===stopIn.z && resumeIn.vx===0 && resumeIn.vz===0,
    `Entering while walking stops the guest in place: ${JSON.stringify({walkIn,stopIn,resumeIn})}`);
  // Deterministic flight model: fixed steps on a paused scene.
  const flight=await page.evaluate(()=>{
    const D=Resort.drone, c=D.component, L=D.limits, H=1/120, scene=document.querySelector('a-scene');
    scene.pause();
    D.enter({takeoff:false});
    const at=(x,y,z,yaw=0,pitch=0)=>{c.pos.set(x,y,z); c.vel.set(0,0,0); c.yaw=c.yawTarget=yaw; c.pitch=c.pitchTarget=pitch; c.takeoff=null; c.release(); c.level=0; c.hit=false;};
    let deepest=0;
    const fly=(keys,ms)=>{ for(const k of keys) c.keys[k]=true; const out=[];
      for(let i=0;i<Math.round(ms/1000/H);i++){ D.step(H); deepest=Math.max(deepest,Resort.player.solidDepth(c.pos,L.RADIUS));
        out.push({x:c.pos.x,y:c.pos.y,z:c.pos.z,v:Math.hypot(c.vel.x,c.vel.z),hit:c.hit}); }
      for(const k of keys) c.keys[k]=false; return out; };
    const r={levels:[]};
    for(let lv=0;lv<3;lv++){at(-5,20,40); c.level=lv; r.levels.push(fly(['KeyW'],3000).at(-1).v);}
    at(-5,20,40); r.boost=fly(['KeyW','ShiftLeft'],3000).at(-1).v;
    at(-5,20,40); let s=fly(['KeyW'],3000); r.ramp=s.findIndex(a=>a.v>=7.2)*H;
    s=fly([],1500); r.stop=s.findIndex(a=>a.v<.06)*H;
    at(-5,20,40,0,-1.2); s=fly(['KeyW'],2000); r.level={dy:s.at(-1).y-20,dz:s.at(-1).z-40};
    at(-5,20,40); r.climb=fly(['Space'],2000).at(-1).y-20;
    at(-5,20,40); r.ctrl=fly(['ControlLeft'],2000).at(-1).y-20;
    at(-5,20,40); r.c=fly(['KeyC'],2000).at(-1).y-20;
    at(-5,84,40); c.level=2; s=fly(['Space','ShiftLeft'],5000); r.ceiling=Math.max(...s.map(a=>a.y));
    at(-5,8,40); c.level=2; s=fly(['ControlLeft','ShiftLeft'],5000); r.ground={min:Math.min(...s.map(a=>a.y)),floor:c.floor()};
    at(100,30,0,-Math.PI/2); c.level=2; s=fly(['KeyW','ShiftLeft'],5000); r.edge=Math.max(...s.map(a=>a.x));
    at(-5,20,40); c.look(0,-1e5,.0022); r.pitchUp=c.pitchTarget; c.look(0,1e5,.0022); r.pitchDown=c.pitchTarget;
    for(let i=0;i<30;i++) c.zoomBy(1); r.zoomMax=c.fovTarget; for(let i=0;i<30;i++) c.zoomBy(-1); r.zoomMin=c.fovTarget;
    c.fovTarget=60; c.yawTarget=.7; fly([],1000); r.roll=c.cameraEl.object3D.rotation.z;
    // Obstacles: reception colonnade and roof, a palm trunk, a boundary-tree canopy.
    at(-5,3,26); c.level=2; s=fly(['KeyW','ShiftLeft'],3000); r.porch={end:s.at(-1).z,hit:s.some(a=>a.hit),last:s.at(-1).v};
    at(-5,14,30); c.level=1; s=fly(['ControlLeft'],4000); r.roof={min:Math.min(...s.map(a=>a.y)),hit:s.some(a=>a.hit)};
    at(-5.8,3,59); s=fly(['KeyW'],3000); r.trunk={gap:Math.min(...s.map(a=>Math.hypot(a.x+5.8,a.z-55))),hit:s.some(a=>a.hit)};
    at(60,5.4,-9,-Math.PI/2); s=fly(['KeyW'],3000); r.canopy={max:Math.max(...s.map(a=>a.x)),hit:s.some(a=>a.hit)};
    r.deepest=deepest;
    // Starting inside a structure's reach, the drone can always back out.
    at(-5,2,16.45); const d0=Resort.player.solidDepth(c.pos,L.RADIUS); fly(['KeyS'],1500);
    r.escape={start:d0,end:Resort.player.solidDepth(c.pos,L.RADIUS)};
    at(0,90,40); c.updateFog(0,true); r.fogHigh=c.state().fog;
    at(-5,1.7,48); c.takeoff={t:0,y0:1.7}; s=fly([],1200); r.takeoff={half:s[59].y-1.7,end:s.at(-1).y-1.7};
    D.exit({instant:true,quiet:true});
    const f=scene.object3D.fog; r.fogAfter={near:f.near,far:f.far};
    scene.play();
    return r;
  });
  console.log('Drone flight:',JSON.stringify(flight,(k,v)=>typeof v==='number'?+v.toFixed(3):v));
  const close=(a,b,e)=>Math.abs(a-b)<e;
  assert(flight.levels.length===3 && flight.levels.every((v,i)=>close(v,[8,20,40][i],.03)) && close(flight.boost,16,.03),'Drone speed levels and Shift boost');
  assert(flight.ramp>.5 && flight.ramp<1.4 && flight.stop>.6 && flight.stop<2,'Drone accelerates and brakes smoothly');
  assert(flight.level.dy===0 && flight.level.dz<-5,'Looking down still flies level');
  assert(flight.climb>6 && flight.ctrl<-6 && close(flight.ctrl,flight.c,1e-9) && close(flight.climb,-flight.ctrl,1e-6),'Space climbs, Ctrl and C descend');
  assert(flight.ceiling===90 && close(flight.ground.min,flight.ground.floor+1.2,1e-9) && flight.edge===115,'Altitude ceiling, ground clearance and boundary hold');
  assert(close(flight.pitchUp,.35,1e-9) && close(flight.pitchDown,-1.48,1e-9) && flight.zoomMax===75 && flight.zoomMin===25 && flight.roll===0,
    'Pitch limits, zoom limits and a level horizon');
  assert(flight.porch.hit && flight.porch.end>21 && flight.porch.last<.05 && flight.roof.hit && flight.roof.min>7.6 &&
    flight.trunk.hit && flight.trunk.gap>.6 && flight.canopy.hit && flight.canopy.max<68-4.7-.45+.01 && flight.deepest<=1e-4,
    'Columns, roofs, palm trunks and tree canopies stop the drone without entering them');
  assert(flight.escape.start>.1 && flight.escape.end===0,'A drone touching a structure can always back out');
  assert(flight.fogHigh.far>baseFog.far*1.25 && flight.fogHigh.far<=340 && flight.fogHigh.near>baseFog.near &&
    flight.fogAfter.near===baseFog.near && flight.fogAfter.far===baseFog.far,'Fog opens up at altitude and is restored on landing');
  assert(close(flight.takeoff.half,1.5,.05) && close(flight.takeoff.end,3,1e-6),'Take-off eases up 3 m over one second');
  // Facility buttons while flying (v4.9.5: behind the Places button): back to the
  // guest, then the normal teleport.
  await page.keyboard.press('f'); await sleep(300);
  await click('#places-toggle');
  await click('[data-place="pool"]');
  await page.waitForFunction(()=>!Resort.drone.active && document.querySelector('#info-title')?.textContent==='Pool & Poolside' &&
    !document.getElementById('info-panel').hidden,{timeout:4500});
  const poolView=await page.evaluate(()=>Resort.getFacility('pool').view), atPool=await view(), poolDrone=await drone();
  assert(atPool.x===poolView.x && atPool.z===poolView.z && poolDrone.guestCam && !poolDrone.body && poolDrone.cursor &&
    poolDrone.fog.far===baseFog.far,`Facility travel from the drone lands the guest normally: ${JSON.stringify({atPool,poolView})}`);
  await click('#info-panel .dismiss');
  await page.keyboard.press('f'); await sleep(300);
  await click('#places-toggle');
  await click('#arrival');
  await page.waitForFunction(()=>!Resort.drone.active,{timeout:4500});
  assert((await drone()).guestCam,'Arrival button from the drone returns to the guest');
  await page.keyboard.press('f'); await sleep(300);
  await click('#guided');
  await page.waitForFunction(()=>!Resort.drone.active && Resort.navigation.isTourActive(),{timeout:5000});
  await page.keyboard.press('f'); await sleep(200);
  assert(await page.evaluate(()=>Resort.drone.active && !Resort.navigation.isTourActive()),'Starting the drone ends a guided tour');
  await page.keyboard.press('f'); await landed();
  // Reduced motion: no take-off climb, and look smoothing Off is direct.
  await page.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'reduce'}]); await sleep(200);
  await page.keyboard.press('f'); await frame();
  const calm0=await drone(); await sleep(700); const calm1=await drone();
  const directLook=await page.evaluate(()=>{const c=Resort.drone.component; c.look(100,0,.0022); Resort.drone.step(1/120); return c.yaw===c.yawTarget;});
  assert(calm0.active && !calm0.takeoff && calm1.y===calm0.y && directLook,
    `Reduced motion skips the take-off and eases nothing: ${JSON.stringify({calm0:calm0.y,calm1:calm1.y,directLook})}`);
  await page.keyboard.press('f'); await landed();
  await page.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'no-preference'}]); await sleep(240);
  await page.evaluate(()=>{
    const cam=document.querySelector('#camera-rig').components['resort-walk'].camera;
    cam.setBob(window.qaBob,false);
    Resort.navigation.teleportToStart();
  });
  await frame();
  assert(!(await guestPose()).first && (await drone()).guestCam,'Back in third person after the drone tests');
  console.log('Drone view: enter/exit, guest preservation, flight, limits, obstacles, fog, navigation and reduced motion OK');
  // ---- Stage 2C: indoor furniture is drawn only near its building; trim casts no shadow ----
  const interiors=await page.evaluate(async()=>{
    const R=Resort, shown=()=>R.interiors.state().shown.join(','), scene=document.querySelector('a-scene');
    const comp=document.querySelector('#architecture').components['interior-visibility'];
    const range=name=>{const m=comp.meshes.find(o=>o.name===name);return [m.visible,m.geometry.drawRange.start,m.geometry.drawRange.count,...m.userData.interior.sizes]};
    const programs=scene.renderer.info.programs.length, colliders=R.navigation.getColliders().static.length;
    const out={arrival:shown()};
    R.navigation.applyView(R.getFacility('villas').view,true);
    out.villas=shown(); out.villasFabric=range('furniture:villas:famFabric');
    R.navigation.applyView(R.getFacility('villas').entrances.lagoon,true); out.lagoonEntrance=shown();
    R.drone.enter({takeoff:false}); out.droneEnter=shown();
    R.drone.component.pos.set(0,62,78); R.drone.component.apply();
    await new Promise(r=>setTimeout(r,600));
    out.aerial=shown(); out.aerialTimber=range('furniture:villas:famTimber'); out.aerialDining=range('furniture:dining:famTimber');
    R.drone.exit({instant:true}); out.droneExit=shown();
    R.navigation.teleportToStart(); out.start=shown();
    await new Promise(r=>setTimeout(r,300));
    const root=document.querySelector('#architecture').getObject3D('scenery');
    out.trimCasting=root.children.filter(o=>o.castShadow&&!/^furniture:/.test(o.name)&&/^ah_(gold|lamp|lantern|lampCool|rail|screen|towel|towelTeal|rug|rugTeal|fabricTeal|gymLane|studioFloor|gymFloor|carpet|marble|poolFloor|paving|asphalt)$/.test(o.material.name)).length;
    out.rocks=['bankRock','bankStone'].map(n=>root.children.find(o=>o.name===n)).map(o=>o&&[o.castShadow,o.count]);
    out.programs=[programs,scene.renderer.info.programs.length]; out.colliders=[colliders,R.navigation.getColliders().static.length];
    return out;
  });
  console.log('Interiors:',interiors);
  const [tv,ts,tc,ta,to]=interiors.aerialTimber, [fv,fs,fc,fa,fo,fb]=interiors.villasFabric;
  assert(interiors.arrival==='reception,dining' && interiors.start==='reception,dining','Only the reception and restaurant interiors are drawn at the arrival plaza');
  assert(/gardenVilla,lagoonVilla/.test(interiors.villas) && fv && fs===0 && fc===fa+fo+fb && /lagoonVilla/.test(interiors.lagoonEntrance),
    'Both villa interiors are drawn in one range from the villas view');
  assert(interiors.droneEnter===interiors.lagoonEntrance && interiors.aerial==='reception' && interiors.droneExit===interiors.lagoonEntrance,
    'Drone entry and exit update at once; only the reception interior is drawn from the aerial view');
  assert(tv && ts===ta && tc===to && to>0 && !interiors.aerialDining[0],'Verandas and the balcony stay drawn when the villa interiors are hidden');
  assert(interiors.rocks[0]&&interiors.rocks[0][0]&&interiors.rocks[1]&&!interiors.rocks[1][0]&&interiors.rocks[0][1]+interiors.rocks[1][1]===112,
    'Lagoon boulders cast shadows; the 112 bank stones in total are kept, the small ones casting none');
  assert(interiors.trimCasting===0 && interiors.programs[0]===interiors.programs[1] && interiors.colliders[0]===interiors.colliders[1],
    'Trim casts no shadow; no new shader programs or collider changes');
  console.log('Interior visibility and shadow trim OK');
  // ---- v4.9.5: walking paces, drone HUD, night lighting, activities, villa rooms ----
  const programs495=await page.evaluate(()=>document.querySelector('a-scene').renderer.info.programs.length);
  // Paces: [ ] and the chip cycle Normal / Fast / Fastest; Shift doubles each, in both views.
  await page.evaluate(()=>Resort.navigation.applyView({x:-5,z:48,yaw:0,pitch:0})); await frame();
  await page.keyboard.press('BracketRight');
  const paceUp=await page.evaluate(()=>[document.querySelector('#camera-rig').components['resort-walk'].pace,document.querySelector('#pace span').textContent]);
  await click('#pace');
  const paceChip=await page.evaluate(()=>[document.querySelector('#camera-rig').components['resort-walk'].pace,document.querySelector('#pace span').textContent,document.getElementById('pace').getAttribute('aria-label')]);
  await click('#pace');
  await page.keyboard.press('BracketLeft');
  const paceFloor=await page.evaluate(()=>document.querySelector('#camera-rig').components['resort-walk'].pace);
  assert(paceUp[0]===1 && paceUp[1]==='Fast' && paceChip[0]===2 && paceChip[1]==='Fastest' && /Fastest, 3 of 3/.test(paceChip[2]) && paceFloor===0,
    `Walking pace levels: ${JSON.stringify({paceUp,paceChip,paceFloor})}`);
  const paces=await page.evaluate(H=>{
    const scene=document.querySelector('a-scene'), w=document.querySelector('#camera-rig').components['resort-walk'], cam=w.camera;
    scene.pause();
    const out={};
    for(const first of [true,false]) for(const lv of [0,1,2]) for(const shift of [false,true]) {
      Resort.navigation.applyView({x:45,z:50,yaw:0,pitch:0},true); cam.setFirst(first,true); w.setPace(lv);
      w.keys={KeyW:true,ShiftLeft:shift};
      for(let i=0;i<144;i++) w.stepPhysics(H);
      out[`${first?'first':'third'}-${lv}${shift?'-shift':''}`]=+Math.hypot(w.vx,w.vz).toFixed(3);
      w.keys={};
    }
    w.setPace(0); cam.setFirst(false,true); Resort.navigation.applyView({x:-5,z:48,yaw:0,pitch:0},true);
    scene.play();
    return out;
  },1/120);
  console.log('Walking paces (m/s):',paces);
  for(const view of ['first','third']) [2,4,7].forEach((v,lv)=>{
    assert(Math.abs(paces[`${view}-${lv}`]-v)<.01 && Math.abs(paces[`${view}-${lv}-shift`]-2*v)<.01,`${view}-person pace ${lv}: ${v} m/s, Shift ${2*v} m/s`);
  });
  // Drone HUD: a compact chip at the top, keys that fade and return (H or ?), Places folded.
  await page.keyboard.press('f');
  await page.waitForFunction(()=>Resort.drone.active && !Resort.drone.state().takeoff,{timeout:4000});
  const hud=async()=>page.evaluate(()=>{
    const box=s=>{const b=document.querySelector(s).getBoundingClientRect(); return {l:b.left,t:b.top,r:b.right,b:b.bottom};};
    const vis=s=>{const e=document.querySelector(s); const c=getComputedStyle(e); return c.display!=='none' && c.visibility!=='hidden' && e.getBoundingClientRect().width>0;};
    const top=[...document.querySelectorAll('.hud-top button')].filter(e=>e.getBoundingClientRect().width>0).map(e=>{const b=e.getBoundingClientRect(); return {l:b.left,t:b.top,r:b.right,b:b.bottom};});
    const s=box('.drone-status'), hit=(a,b)=>a.l<b.r && b.l<a.r && a.t<b.b && b.t<a.b;
    return {status:s, keys:vis('.drone-keys') && !document.querySelector('.drone-keys').classList.contains('faded'), places:vis('#places'), toggle:vis('#places-toggle'), pace:vis('#pace'), clash:top.some(b=>hit(b,s)),
      help:document.getElementById('drone-help').getAttribute('aria-expanded'), speed:document.getElementById('drone-speed').textContent};
  });
  const hudIn=await hud();
  await page.evaluate(()=>{const c=Resort.drone.component; c.keysUntil=performance.now()-1; c.updateHud(performance.now());}); await sleep(100);
  const hudFaded=await hud();
  await page.keyboard.press('h'); await sleep(100); const hudH=await hud();
  await click('#drone-help'); await sleep(100); const hudQ=await hud();
  await click('#places-toggle'); const hudPlaces=await hud();
  await click('#places-toggle');
  console.log('Drone HUD:',JSON.stringify({hudIn,hudFaded:hudFaded.keys,hudH:hudH.keys,hudQ:hudQ.keys,places:hudPlaces.places}));
  assert(hudIn.status.b<90 && !hudIn.clash && hudIn.keys && hudIn.help==='true' && !hudIn.places && hudIn.toggle && !hudIn.pace,
    'Drone status sits at the top centre; the places bar folds into one Places button');
  assert(!hudFaded.keys && hudFaded.help==='false' && hudH.keys && !hudQ.keys && hudPlaces.places,'The flight keys fade, and H or ? brings them back; Places opens the bar');
  await page.keyboard.press('f'); await page.waitForFunction(()=>!Resort.drone.active,{timeout:4000}); await sleep(250);
  const hudOut=await page.evaluate(()=>({places:getComputedStyle(document.getElementById('places')).display!=='none',toggle:getComputedStyle(document.getElementById('places-toggle')).display!=='none'}));
  assert(hudOut.places && !hudOut.toggle,'The places bar returns after landing');
  // Night: brighter moon, sky fill and lamp pools; more garden lamps; still 15 point lights.
  const night=await page.evaluate(()=>{
    const R=Resort, cyc=R.animations.getCycle(), scene=document.querySelector('a-scene');
    const L=id=>document.getElementById(id).components.light.light;
    cyc.setTime(23,{auto:false});
    const pool=R.materials.getLive('lightPool'), points=[];
    scene.object3D.traverse(o=>{if(o.isPointLight) points.push(o);});
    const lit=[...scene.querySelectorAll('[data-night-light]')].map(el=>[el.components.light.light.intensity,+el.dataset.baseIntensity,el.components.light.light.distance]);
    const out={moon:L('sun').intensity,hemi:L('hemi').intensity,ambient:L('ambient').intensity,pool:pool.opacity,points:points.length,
      lit:lit.every(([i,b,d])=>Math.abs(i-b*1.4)<1e-6 && d===24)};
    cyc.setTime(13,{auto:false});
    out.day={sun:+L('sun').intensity.toFixed(3),hemi:+L('hemi').intensity.toFixed(3),ambient:+L('ambient').intensity.toFixed(3)};
    return out;
  });
  console.log('Night lighting:',night);
  assert(night.moon>=.5 && night.hemi>=1.4 && night.ambient>=.28 && night.pool>=.79 && night.lit && night.points===15,'Night lighting is brighter without new light sources');
  assert(Math.abs(night.day.sun-2.23)<.02 && Math.abs(night.day.hemi-1.7)<.02 && Math.abs(night.day.ambient-.2)<.01,'Daylight levels are unchanged');
  // Activities: every seat, bed, lounger and gym station type has anchors and a pose.
  const acts=await page.evaluate(async()=>{
    const A=Resort.activities, w=document.querySelector('#camera-rig').components['resort-walk'];
    const wait=f=>new Promise((res,rej)=>{const t0=performance.now();(function p(){if(f()) res(); else if(performance.now()-t0>5000) rej(new Error('timeout')); else setTimeout(p,30);})();});
    const counts={}; A.anchors.forEach(a=>{counts[a.name]=(counts[a.name]||0)+1;});
    const poses={};
    const bones={}; document.querySelector('#guest').getObject3D('mesh').traverse(o=>{if(o.isBone) bones[o.name]=o;});
    const rest=Object.fromEntries(Object.entries(bones).map(([k,b])=>[k,b.quaternion.clone()]));
    for(const name of Object.keys(counts)) {
      const a=A.anchors.find(x=>x.name===name);
      if(a.kind==='toggle' || a.zone) continue;   // v4.9.6: switches and the pool are tested below
      Resort.navigation.applyView({x:a.x-Math.sin(a.yaw),z:a.z-Math.cos(a.yaw),yaw:a.yaw+Math.PI,pitch:0},true);
      const p0=w.el.object3D.position.clone();
      A.start(a,w);
      await wait(()=>A.state().ready);
      await new Promise(r=>setTimeout(r,250));
      A.tick(.3);
      const s=A.state(), head=document.querySelector('#guest').getObject3D('mesh').getObjectByName('Head').getWorldPosition(new AFRAME.THREE.Vector3());
      poses[name]={kind:s.kind,head:+(head.y-a.seat).toFixed(2),third:!w.camera.first,visible:document.querySelector('#guest').object3D.visible};
      A.stop({instant:true});
      poses[name].back=w.el.object3D.position.equals(p0);
      await new Promise(r=>setTimeout(r,60));
      poses[name].restored=Object.entries(bones).every(([k,b])=>k!=='Pelvis'||b.quaternion.angleTo(rest[k])<1e-6);
    }
    return {counts,poses};
  });
  console.log('Activities:',JSON.stringify(acts));
  for(const n of ['bench','parkBench','sofa','armchair','outdoorChair','diningChair','confChair','lounger','daybed','bed','treadmill','spinBike','benchPress'])
    assert(acts.counts[n]>0 && acts.poses[n] && acts.poses[n].third && acts.poses[n].restored && acts.poses[n].back,`Activity anchors and pose: ${n}`);
  const headOK=(n,lo,hi)=>assert(acts.poses[n].head>lo && acts.poses[n].head<hi,`${n} head height ${acts.poses[n].head} m above the seat`);
  headOK('parkBench',.5,.85); headOK('diningChair',.5,.85); headOK('sofa',.45,.85); headOK('bed',-.05,.4); headOK('lounger',.25,.75);
  headOK('benchPress',-.05,.35); headOK('spinBike',.3,.8); headOK('treadmill',1.2,1.6);
  // E sits, the prompt says Get up, W stands back exactly where the guest was.
  const bench=await page.evaluate(()=>{
    const a=Resort.activities.anchors.find(x=>x.name==='parkBench');
    const v={x:a.x-Math.sin(a.yaw)*1.1,z:a.z-Math.cos(a.yaw)*1.1,yaw:a.yaw+Math.PI,pitch:0};
    Resort.navigation.applyView(v,true); return v;
  });
  await sleep(300);
  const offer=await page.$eval('#interact span',e=>e.textContent), benchFrom=await view();
  await page.keyboard.press('e');
  await page.waitForFunction(()=>Resort.activities.state().ready && document.querySelector('#interact span').textContent==='Get up',{timeout:5000});
  const seated=await page.evaluate(()=>({s:Resort.activities.state(),p:document.querySelector('#camera-rig').object3D.position.toArray()}));
  await page.keyboard.down('w'); await page.waitForFunction(()=>!Resort.activities.active,{timeout:4000});
  const stood=await view(); await sleep(400); await page.keyboard.up('w');
  const walked=await view();
  assert(offer==='Sit on the bench' && Math.hypot(seated.p[0]-seated.s.seat.x,seated.p[2]-seated.s.seat.z)<1e-6 &&
    Math.hypot(stood.x-benchFrom.x,stood.z-benchFrom.z)<.5 && Math.hypot(walked.x-stood.x,walked.z-stood.z)>.2,
    `E sits on a bench and W gets up where the guest stood: ${JSON.stringify({offer,seated,bench,benchFrom,stood,walked})}`);
  // From first person: lying on a bed switches to third person; Space gets up and returns.
  await page.evaluate(()=>{
    const a=Resort.activities.anchors.find(x=>x.name==='bed'), w=document.querySelector('#camera-rig').components['resort-walk'];
    Resort.navigation.applyView({x:a.x-Math.cos(a.yaw)*1.25,z:a.z+Math.sin(a.yaw)*1.25,yaw:a.yaw-Math.PI/2,pitch:0},true);
    w.camera.setFirst(true,true);
  });
  await sleep(300);
  const bedOffer=await page.$eval('#interact span',e=>e.textContent);
  await page.keyboard.press('e');
  await page.waitForFunction(()=>Resort.activities.state().ready,{timeout:5000}); await sleep(200);
  const lying=await guestPose();
  await page.keyboard.press('Space'); await page.waitForFunction(()=>!Resort.activities.active,{timeout:4000}); await sleep(100);
  const upFirst=await guestPose();
  // A teleport while seated ends the activity at the new view.
  await page.evaluate(()=>{const a=Resort.activities.anchors.find(x=>x.name==='sofa'); Resort.activities.start(a,document.querySelector('#camera-rig').components['resort-walk']);});
  await page.waitForFunction(()=>Resort.activities.state().ready,{timeout:4000}); await sleep(100);
  await page.evaluate(()=>Resort.navigation.applyView({x:-5,z:48,yaw:0,pitch:0}));
  const afterTeleport=await page.evaluate(()=>({active:Resort.activities.active,pos:document.querySelector('#camera-rig').object3D.position.toArray()}));
  assert(bedOffer==='Lie on the bed' && !lying.first && upFirst.first && !afterTeleport.active && afterTeleport.pos[0]===-5 && afterTeleport.pos[2]===48,
    `Bed from first person, Space gets up, a teleport ends an activity: ${JSON.stringify({bedOffer,lying:lying.first,upFirst:upFirst.first,afterTeleport})}`);
  await page.evaluate(()=>document.querySelector('#camera-rig').components['resort-walk'].camera.setFirst(false,true));
  // Stage 3 rooms: 1.2 m routes into both bathrooms, and a usable chase camera inside.
  const rooms=await page.evaluate(()=>{
    const N=Resort.navigation, w=document.querySelector('#camera-rig').components['resort-walk'], cam=w.camera;
    const route=(pts,r,y)=>pts.filter(([x,z])=>N.collides(x,z,r,y)).map(p=>p.join(','));
    const out={
      garden:route([[-29.5,-61.5],[-29.5,-64],[-29.5,-66.5],[-29.5,-67.31],[-29.5,-68.16],[-28.0,-68.16],[-27.0,-68.1],[-24.5,-69.4]],.6,.31),
      gardenDoor:route([[-26.0,-67.96]],.58,.31),
      lagoon:route([[-4.5,-69.36],[-5.6,-69.36],[-7.6,-69.6]],.6,.31),
      lagoonDoor:route([[-6.4,-69.36]],.58,.31),
      gardenLiving:route([[-31.5,-65.5],[-33.8,-66.4],[-26.0,-62.4]],.6,.31),
    };
    const lensIn=(x,z,b)=>{
      const res=[];
      for(const yaw of [0,Math.PI/2,Math.PI,-Math.PI/2]) {
        N.applyView({x,z,yaw,pitch:0},true); cam.setFirst(false,true); cam.update(0,true);
        const l=cam.cameraEl.object3D.getWorldPosition(new AFRAME.THREE.Vector3());
        // solid: the lens is inside real geometry (walking colliders are full-height
        // columns, so a lens above the bath would count as inside one).
        res.push({inside:l.x>b[0]&&l.x<b[1]&&l.z>b[2]&&l.z<b[3], solid:Resort.player.solidDepth(l,.03)>0, shown:cam.guest.object3D.visible});
      }
      return res;
    };
    out.gardenCam=lensIn(-24.5,-69.4,[-25.95,-22.6,-71.85,-67.3]);
    out.lagoonCam=lensIn(-7.7,-69.7,[-9.43,-6.4,-71.75,-68.7]);
    N.applyView({x:-5,z:48,yaw:0,pitch:0},true);
    return out;
  });
  console.log('Stage 3 rooms:',JSON.stringify(rooms));
  assert(!rooms.garden.length && !rooms.gardenDoor.length && !rooms.lagoon.length && !rooms.lagoonDoor.length && !rooms.gardenLiving.length,
    `1.2 m routes through both villas and into the bathrooms: ${JSON.stringify(rooms)}`);
  for(const k of ['gardenCam','lagoonCam']) assert(rooms[k].every(c=>!c.solid) && rooms[k].filter(c=>c.inside).length>=3 && rooms[k].filter(c=>c.shown).length>=3,
    `The chase camera stays inside the ${k==='gardenCam'?'Garden':'Lagoon'} Villa bathroom and keeps the guest in view`);
  // ---- v4.9.6: air conditioning, and third-person use of the fitness centre, pool and villas ----
  const use496=await page.evaluate(async()=>{
    const A=Resort.activities, w=document.querySelector('#camera-rig').components['resort-walk'];
    const wait=f=>new Promise((res,rej)=>{const t0=performance.now();(function p(){if(f()) res(); else if(performance.now()-t0>8000) rej(new Error('timeout')); else setTimeout(p,30);})();});
    const counts={}; A.anchors.forEach(a=>{counts[a.name]=(counts[a.name]||0)+1;});
    const bones={}; document.querySelector('#guest').getObject3D('mesh').traverse(o=>{if(o.isBone) bones[o.name]=o;});
    const rest=Object.fromEntries(Object.entries(bones).map(([k,b])=>[k,b.quaternion.clone()]));
    const head=()=>bones.Head.getWorldPosition(new AFRAME.THREE.Vector3());
    const inHand=()=>[...bones.LeftForearm.children,...bones.RightForearm.children].some(c=>c.visible);
    const poses={};
    for(const name of ['dumbbellRack','yogaMat','water','barStool','spa','bathtub','rainShower','vanity','teaCabinet','kitchenRun']) {
      const a=A.anchors.find(x=>x.name===name);
      Resort.navigation.applyView({x:a.x-Math.sin(a.yaw)*0.9,z:a.z-Math.cos(a.yaw)*0.9,yaw:a.yaw+Math.PI,pitch:0},true);
      A.start(a,w);
      await wait(()=>A.state().ready);
      for(let i=0;i<4;i++) A.tick(.3);
      const s=A.state();
      poses[name]={kind:s.kind,head:+(head().y-a.y).toFixed(2),effect:s.effect,held:s.held.join(','),third:!w.camera.first,shown:document.querySelector('#guest').object3D.visible};
      A.stop({instant:true});
      await new Promise(r=>setTimeout(r,60));
      poses[name].cleared=!A.active && !(a.fx&&a.fx.visible) && !inHand() &&
        Object.entries(bones).every(([k,b])=>k!=='Pelvis'||b.quaternion.angleTo(rest[k])<1e-6);
    }
    // Swimming: in from the west deck, east at Normal then Shift, then still (standing).
    Resort.navigation.applyView({x:14.2,z:5,yaw:-Math.PI/2,pitch:0},true);
    const pool=A.anchors.find(x=>x.name==='pool'), offer=A.nearest(w.el.object3D.position,w.camera.yaw)?.anchor.name;
    A.start(pool,w); await wait(()=>A.state().ready);
    const x0=A.state().swim.x;
    A.steer(1,0,false); for(let i=0;i<60;i++) A.tick(.05);
    const swum=A.state().swim, y=w.el.object3D.position.y;
    A.steer(1,0,true); for(let i=0;i<40;i++) A.tick(.05);
    const fast=A.state().swim.x-swum.x;
    A.steer(0,0,false); for(let i=0;i<80;i++) A.tick(.05);
    const still=A.state().swim.w, standY=w.el.object3D.position.y;
    A.stop({instant:true});
    const o=w.el.object3D.position;
    const swim={offer,x0:+x0.toFixed(2),x1:+swum.x.toFixed(2),w:swum.w,y:+y.toFixed(3),fast:+fast.toFixed(2),still,standY:+standY.toFixed(2),
      out:[+o.x.toFixed(2),+o.z.toFixed(2)],outside:!(o.x>15.07&&o.x<36.93&&o.z>-0.45&&o.z<10.45),clear:!Resort.navigation.collides(o.x,o.z)};
    // Switches.
    const acs=A.anchors.filter(a=>a.toggle==='airCon'), ac=acs[0];
    const l0=A.labelOf(ac); A.use(ac); const on={on:ac.on,shown:!!ac.fx?.visible,label:A.labelOf(ac)}; A.use(ac); const off={on:ac.on,shown:!!ac.fx?.visible};
    const fan=A.anchors.find(a=>a.toggle==='fan'), fanEl=document.getElementById('garden-villa-fan');
    A.use(fan); const fanOff=fanEl.getAttribute('rotating-object').enabled; A.use(fan); const fanOn=fanEl.getAttribute('rotating-object').enabled;
    const t=A.anchors.find(a=>a.toggle==='towel'); A.use(t); const towelOn=A.state().towel; A.use(t); const towelOff=A.state().towel;
    const rooms={};
    for(const a of acs) {
      const id=Object.entries(Resort.builders.INTERIORS).find(([,v])=>a.kit.x>=v.walls[0]&&a.kit.x<=v.walls[1]&&a.kit.z>=v.walls[2]&&a.kit.z<=v.walls[3])?.[0];
      rooms[id]=(rooms[id]||0)+1;
    }
    Resort.navigation.applyView({x:-5,z:48,yaw:0,pitch:0},true);
    return {counts,poses,swim,ac:{l0,on,off},fan:[fanOff,fanOn],towel:[towelOn,towelOff],rooms};
  });
  console.log('Air conditioning, fitness, pool and villa use:',JSON.stringify(use496));
  const want496={airCon:12,towelBasket:2,barStool:11,pool:1,spa:6,rainShower:2,bathtub:1,vanity:2,teaCabinet:1,fan:1,kitchenRun:1,water:1,dumbbellRack:2,yogaMat:2};
  for(const [n,c] of Object.entries(want496)) assert.equal(use496.counts[n],c,`${n}: ${c} anchors`);
  for(const [n,p] of Object.entries(use496.poses)) assert(p.third && p.shown && p.cleared,`${n}: third person, guest shown, everything put away afterwards`);
  const range496={dumbbellRack:[1.4,1.6],water:[1.4,1.6],rainShower:[1.4,1.6],vanity:[1.3,1.6],teaCabinet:[1.4,1.6],kitchenRun:[1.4,1.6],
    yogaMat:[.45,.9],barStool:[1.3,1.65],spa:[.95,1.25],bathtub:[.55,.9]};
  for(const [n,[lo,hi]] of Object.entries(range496)) assert(use496.poses[n].head>lo && use496.poses[n].head<hi,`${n} head ${use496.poses[n].head} m above the floor`);
  assert(use496.poses.dumbbellRack.held==='dumbbells' && use496.poses.teaCabinet.held==='cup' && use496.poses.water.held==='glass','Dumbbells, a cup and a glass are held');
  assert(['bathtub','rainShower','vanity','barStool'].every(n=>use496.poses[n].effect),'The bath fills, the shower and tap run, a drink is served');
  const S=use496.swim;
  assert(S.offer==='pool' && S.x1-S.x0>2.5 && S.w>.9 && Math.abs(S.y-.055)<.08 && S.fast>3 && S.still<.2 && S.standY<0 && S.outside && S.clear,
    `Swimming: offered from the deck, swims with the keys, faster with Shift, stands when still, climbs out onto clear deck: ${JSON.stringify(S)}`);
  assert(use496.ac.l0==='Turn on the air conditioning' && use496.ac.on.on && use496.ac.on.shown && use496.ac.on.label==='Turn off the air conditioning' &&
    !use496.ac.off.on && !use496.ac.off.shown,'Air conditioners switch on and off');
  assert(use496.fan[0]===false && use496.fan[1]===true && use496.towel[0]===true && use496.towel[1]===false,'The fan and a towel switch');
  assert(Object.keys(use496.rooms).length===6 && !use496.rooms.undefined && Object.values(use496.rooms).every(n=>n===2),
    `Two air conditioners inside each building: ${JSON.stringify(use496.rooms)}`);
  // E at an air conditioner (with its floating E tag), and a click on a bench in third person.
  const acAt=await page.evaluate(()=>{
    const a=Resort.activities.anchors.filter(x=>x.toggle==='airCon').find(x=>x.kit.z<-41);
    Resort.navigation.applyView({x:a.x,z:a.z+0.4,yaw:Math.atan2(-(a.kit.x-a.x),-(a.kit.z-a.z-0.4)),pitch:0},true);
    return Resort.activities.anchors.indexOf(a);
  });
  await sleep(400);
  const acOffer=await page.evaluate(()=>({label:document.querySelector('#interact span').textContent,hint:!document.getElementById('act-hint').hidden,
    tag:document.querySelector('#act-hint span').textContent}));
  await page.keyboard.press('e'); await sleep(200);
  const acPressed=await page.evaluate(i=>({on:Resort.activities.anchors[i].on,toast:document.getElementById('tour-toast').textContent}),acAt);
  await page.keyboard.press('e'); await sleep(200);
  const acAgain=await page.evaluate(i=>Resort.activities.anchors[i].on,acAt);
  assert(acOffer.label==='Turn on the air conditioning' && acOffer.hint && acOffer.tag===acOffer.label && acPressed.on && /22 °C/.test(acPressed.toast) && !acAgain,
    `E switches an air conditioner, with the E tag over it: ${JSON.stringify({acOffer,acPressed,acAgain})}`);
  const benchAt=await page.evaluate(()=>{
    const a=Resort.activities.anchors.find(x=>x.name==='parkBench'), w=document.querySelector('#camera-rig').components['resort-walk'];
    w.camera.setFirst(false,true);
    Resort.navigation.applyView({x:a.x-Math.sin(a.yaw)*1.2,z:a.z-Math.cos(a.yaw)*1.2,yaw:a.yaw+Math.PI,pitch:0},true);
    w.camera.update(0,true);
    const cam=w.camera.cameraEl.getObject3D('camera'); cam.updateMatrixWorld();
    const p=new AFRAME.THREE.Vector3(a.x,a.seat+0.15,a.z).project(cam), r=document.querySelector('a-scene').canvas.getBoundingClientRect();
    return {x:r.left+(p.x+1)/2*r.width,y:r.top+(1-p.y)/2*r.height};
  });
  await page.mouse.click(benchAt.x,benchAt.y);
  await page.waitForFunction(()=>Resort.activities.state().ready && Resort.activities.state().name==='parkBench',{timeout:5000});
  await page.evaluate(()=>Resort.activities.stop({instant:true}));
  console.log('Air conditioning, fitness, pool and villa use OK');
  // ---- v4.9.7: wardrobes open, curtains draw, lamps switch, AC airflow, the bar moves ----
  const move497=await page.evaluate(()=>{
    const A=Resort.activities, T=AFRAME.THREE, w=document.querySelector('#camera-rig').components['resort-walk'];
    const settle=()=>{for(let i=0;i<40;i++) A.animate(.1);};
    const n={}; for(const a of A.anchors) if(['wardrobe','lamp','curtain'].includes(a.toggle)) n[a.toggle]=(n[a.toggle]||0)+1;
    const rest=A.movers();
    const wardrobe=A.anchors.find(a=>a.toggle==='wardrobe'), doors=wardrobe.mover.parts;
    const wl=[A.labelOf(wardrobe)]; A.use(wardrobe); settle();
    const opened=[+(doors.doorL.ry/Math.PI*180).toFixed(1),+(doors.doorR.ry/Math.PI*180).toFixed(1)]; wl.push(A.labelOf(wardrobe));
    A.use(wardrobe); settle();
    const shut=[doors.doorL.ry,doors.doorR.ry];
    const lamp=A.anchors.find(a=>a.toggle==='lamp'&&a.mover.room==='gardenVilla');
    const ll=[A.labelOf(lamp)]; A.use(lamp); const off={on:lamp.on,fabric:A.movers().gardenVilla.meshes.famFabric||0,label:A.labelOf(lamp)};
    A.use(lamp); const on={on:lamp.on,fabric:A.movers().gardenVilla.meshes.famFabric||0};
    const front=A.anchors.filter(a=>a.pair==='gardenFront'), cl=[A.labelOf(front[0])];
    A.use(front[0]); settle();
    const drawn=front.map(a=>({on:a.on,sx:+a.mover.parts.cloth.sx.toFixed(2),want:+(Math.abs(a.span)/a.cw).toFixed(2),
      len:+Math.hypot(a.seg[2]-a.seg[0],a.seg[3]-a.seg[1]).toFixed(2)})); cl.push(A.labelOf(front[1]));
    A.use(front[1]); settle();
    const reopened=front.every(a=>!a.on && a.mover.parts.cloth.sx===1);
    // E finds a drawn curtain anywhere along it: in the bedroom, 1 m from the west glazing
    // and 1.3 m past the open panel's end, only the drawn panel is in reach.
    const west=A.anchors.filter(a=>a.pair==='gardenWest'), spot=new T.Vector3(-35.3,0.31,-69.5);
    const openOffer=A.nearest(spot,Math.PI/2)?.anchor.toggle;
    A.use(west[0]); settle();
    const midOffer=A.nearest(spot,Math.PI/2)?.anchor.pair; A.use(west[0]); settle();
    // Air conditioning: the airflow drifts while the unit runs.
    const ac=A.anchors.find(a=>a.toggle==='airCon'); A.use(ac);
    const flow=ac.fx.userData.flow, f0=flow.position.length(); A.animate(.07); const f1=flow.position.length();
    const airflow={shown:ac.fx.visible&&flow.visible,moved:Math.abs(f1-f0)>1e-4}; A.use(ac);
    return {n,rest,wl,opened,shut,ll,off,on,cl,drawn,reopened,openOffer:openOffer||null,midOffer,airflow,programs:document.querySelector('a-scene').renderer.info.programs.length};
  });
  console.log('Wardrobes, lamps, curtains and airflow:',JSON.stringify(move497));
  assert(move497.n.wardrobe===2 && move497.n.lamp===10 && move497.n.curtain===8,`Two wardrobes, ten lamps and eight curtains switch: ${JSON.stringify(move497.n)}`);
  assert(['gardenVilla','lagoonVilla','fitness'].every(r=>move497.rest[r]) && move497.rest.gardenVilla.meshes.curtain && move497.rest.gardenVilla.meshes.lampShade &&
    move497.rest.gardenVilla.meshes.famTimber && move497.rest.fitness.meshes.famMetal && !move497.rest.gardenVilla.meshes.famFabric,
    `Moving parts drawn per building: ${JSON.stringify(move497.rest)}`);
  assert(move497.wl[0]==='Open the wardrobe' && move497.wl[1]==='Close the wardrobe' && move497.opened[0]===95 && move497.opened[1]===-95 &&
    move497.shut.every(v=>v===0),`A wardrobe opens and closes: ${JSON.stringify([move497.wl,move497.opened,move497.shut])}`);
  assert(move497.ll[0]==='Switch off the lamp' && !move497.off.on && move497.off.fabric>0 && move497.off.label==='Switch on the lamp' &&
    move497.on.on && move497.on.fabric===0,'A lamp switches off (plain shade) and on (glowing shade)');
  assert(move497.cl[0]==='Draw the curtains' && move497.cl[1]==='Open the curtains' && move497.drawn.every(d=>d.on && d.sx===d.want && d.len>5.8) &&
    move497.reopened && move497.openOffer!=='curtain' && move497.midOffer==='gardenWest',`Curtain pairs draw together and open, reachable along their length: ${JSON.stringify(move497)}`);
  assert(move497.airflow.shown && move497.airflow.moved,'A running air conditioner shows drifting airflow');
  // The bench press: the bar leaves the hooks with the hands, reaches the chest, goes back on the hooks.
  const bar497=await page.evaluate(async()=>{
    const A=Resort.activities, T=AFRAME.THREE, w=document.querySelector('#camera-rig').components['resort-walk'];
    const a=A.anchors.find(x=>x.name==='benchPress'), bar=a.mover.parts.bar, inv=a.mover.matrix.clone().invert();
    const bones={}; document.querySelector('#guest').getObject3D('mesh').traverse(o=>{if(o.isBone) bones[o.name]=o;});
    Resort.navigation.applyView({x:a.x+1,z:a.z,yaw:Math.PI/2,pitch:0},true);
    A.start(a,w);
    await new Promise((res,rej)=>{const t0=performance.now();(function p(){if(A.state().ready) res(); else if(performance.now()-t0>8000) rej(new Error('timeout')); else setTimeout(p,30);})();});
    const gap=()=>{
      document.querySelector('#guest').object3D.updateMatrixWorld(true);
      const h=bones.RightForearm.localToWorld(new T.Vector3(0,-0.27,0)).applyMatrix4(inv);
      return +Math.hypot(h.y-(1.17+bar.dy),h.z-(-0.71+bar.dz)).toFixed(3);
    };
    const out={};
    for(const [k,dt] of [['top',0.8],['bottom',1.65]]) {A.tick(dt); out[k]={dy:+bar.dy.toFixed(3),dz:+bar.dz.toFixed(3),gap:gap()};}
    A.stop({instant:true});
    out.racked=bar.dy===0 && bar.dz===0;
    return out;
  });
  console.log('Bench-press bar:',JSON.stringify(bar497));
  assert(Math.abs(bar497.top.dy)<0.01 && Math.abs(bar497.top.dz-0.11)<0.01 && Math.abs(bar497.bottom.dy+0.33)<0.01 && bar497.top.gap<0.1 &&
    bar497.bottom.gap<0.1 && bar497.racked,`The bar comes off the hooks in the guest's hands, down to the chest and back on the hooks: ${JSON.stringify(bar497)}`);
  console.log('Wardrobes, curtains, lamps, airflow and the bench-press bar OK');
  // ---- v4.9.8: tour sound (js/audio.js) ----
  const sound498=await page.evaluate(async()=>{
    const S=Resort.audio, A=Resort.activities, nav=Resort.navigation, cycle=Resort.animations.getCycle(), hours=cycle.hours;
    const settle=async(f)=>{f?.(); for(let i=0;i<24;i++) S.update(0.05); await new Promise(r=>setTimeout(r,350)); S.update(0.05); return S.state();};
    const out={};
    cycle.setTime(13,{auto:false});
    let s=await settle(()=>nav.applyView({x:0,z:-10.5,yaw:0,pitch:0},true));
    out.fountain={near:s.beds['fountain:1'],rms:s.rms,birds:s.day};
    s=await settle(()=>nav.applyView({x:0,z:-40,yaw:0,pitch:0},true));
    out.fountain.far=s.beds['fountain:1'];
    s=await settle(()=>nav.applyView({x:26,z:-2.5,yaw:Math.PI,pitch:0},true));
    out.pool=s.beds.pool;
    s=await settle(()=>nav.applyView({x:-30,z:-68,yaw:0,pitch:0},true));
    out.villa={room:s.room,fountains:(s.beds['fountain:0']||0)+(s.beds['fountain:1']||0)};
    const ac=A.anchors.find(a=>a.toggle==='airCon'&&Math.abs(a.kit.z+71.85)<.01), key='ac:'+A.anchors.indexOf(ac);
    A.use(ac); s=await settle(); out.ac={on:s.beds[key],beep:s.counts.beep};
    A.use(ac); s=await settle(); out.ac.off=s.beds[key]===undefined;
    s=await settle(()=>{cycle.setTime(22.5,{auto:false}); nav.applyView({x:-5,z:30,yaw:0,pitch:0},true);});
    out.night=s.beds.crickets;
    s=await settle(()=>cycle.setTime(13,{auto:false}));
    out.day=s.beds.crickets;
    // Footsteps follow the walk cycle: about two per 1.52 m stride at walking pace.
    const gm=document.querySelector('#guest').components['guest-motion'], walk=document.querySelector('#camera-rig').components['resort-walk'];
    nav.applyView({x:0,z:30,yaw:0,pitch:0},true); walk.grounded=true; S.update(0.05);
    const n0=S.state().counts.step||0;
    for(let i=0;i<46;i++) {gm.move(0.05,0.1,2); S.update(0.05);}
    gm.move(0,0,0,true);
    out.steps=(S.state().counts.step||0)-n0;
    out.surfaces=[S.surface(-30,0.8,-68),S.surface(-3,0.8,-66),S.surface(-3,4.4,-66),S.surface(-36,0.8,-36),S.surface(26,0.7,-2.5),S.surface(0,0.6,30)];
    cycle.setTime(hours,{auto:false});
    return out;
  });
  console.log('Sound levels:',JSON.stringify(sound498));
  const F=sound498.fountain;
  assert(F.near>0.1 && F.far<F.near*0.15 && F.rms>0.002,`The garden fountain is heard nearby and fades with distance: ${JSON.stringify(F)}`);
  assert(sound498.pool>0.15 && sound498.villa.room==='gardenVilla' && sound498.villa.fountains===0,'The pool is heard from its deck; indoors the fountains fall away');
  assert(sound498.ac.on>0.02 && sound498.ac.beep>=1 && sound498.ac.off,`A running air conditioner hums (and beeps when switched): ${JSON.stringify(sound498.ac)}`);
  assert(sound498.night>0.01 && sound498.day===0,'Crickets at night, not by day');
  assert(sound498.steps>=4 && sound498.steps<=8,`Footsteps keep time with the walk (${sound498.steps} in 4.6 m)`);
  assert.deepEqual(sound498.surfaces,['timber','stone','timber','soft','stone','path'],'Footsteps change with the floor');
  // Mute: the speaker button and M, saved in this browser.
  await click('#sound');
  const mute1=await page.evaluate(async()=>{for(let i=0;i<6;i++) Resort.audio.update(0.05); await new Promise(r=>setTimeout(r,500));
    return {muted:Resort.audio.muted,stored:localStorage.getItem('ah-sound'),pressed:document.getElementById('sound').getAttribute('aria-pressed'),master:Resort.audio.state().master};});
  await page.keyboard.press('m');
  const mute2=await page.evaluate(async()=>{for(let i=0;i<6;i++) Resort.audio.update(0.05); await new Promise(r=>setTimeout(r,600));
    return {muted:Resort.audio.muted,stored:localStorage.getItem('ah-sound'),master:Resort.audio.state().master};});
  assert(mute1.muted && mute1.stored==='off' && mute1.pressed==='true' && mute1.master<0.05 && !mute2.muted && mute2.stored==='on' && mute2.master>0.5,
    `The speaker button mutes and M turns sound back on, saved: ${JSON.stringify({mute1,mute2})}`);
  console.log('Tour sound OK');
  // ---- v4.9.8: the garden fountains (js/fountains.js) ----
  const fountain498=await page.evaluate(async()=>{
    const F=Resort.fountains, S=Resort.audio, nav=Resort.navigation, cycle=Resort.animations.getCycle(), hours=cycle.hours, out={};
    const run=(s)=>{for(let i=0;i<s*20;i++) F.tick(0.05);};
    const bed=async()=>{for(let i=0;i<24;i++) S.update(0.05); await new Promise(r=>setTimeout(r,300)); S.update(0.05); return S.state().beds['fountain:1'];};
    cycle.setTime(13,{auto:false});
    nav.applyView({x:0,z:-10.5,yaw:0,pitch:0},true);
    F.set(1,'flow',false); run(3); out.flow=F.state()[1]; out.flowBed=await bed();
    F.set(1,'dance',false);
    let lo=9,hi=0,spread=0,colMax=0;
    for(let k=0;k<40;k++){run(0.7); const s=F.state()[1]; lo=Math.min(lo,s.jets); hi=Math.max(hi,s.jets); spread=Math.max(spread,s.tallest-s.shortest); colMax=Math.max(colMax,s.col);}
    out.dance={lo,hi,spread,colMax};
    F.set(1,'plume',false); run(5); out.plume=F.state()[1];
    F.set(1,'rest',false); run(7); out.rest=F.state()[1]; out.restBed=await bed();
    cycle.setTime(22,{auto:false}); F.set(1,'flow',false); run(3); out.night=F.state()[1];
    cycle.setTime(13,{auto:false}); run(1); out.day=F.state()[1];
    // The water geometry stays inside its bounds (frustum culling) and is finite.
    const f=F.list[1], pos=f.water.geometry.attributes.position.array, box=f.water.geometry.boundingBox;
    let bad=0; for(let i=0;i<pos.length;i+=3){const x=pos[i],y=pos[i+1],z=pos[i+2]; if(!Number.isFinite(x+y+z)||x<box.min.x||x>box.max.x||y<box.min.y||y>box.max.y||z<box.min.z||z>box.max.z) bad++;}
    out.outside=bad;
    cycle.setTime(hours,{auto:false});
    return out;
  });
  console.log('Fountains:',JSON.stringify(fountain498));
  const FW=fountain498;
  assert(FW.flow.show==='flow' && Math.abs(FW.flow.jets-0.95)<0.06 && FW.flow.sheet>0.95 && FW.flow.col>0.2 && FW.flowBed>0.1,'Garden flow: arching jets, a crown and full bowls, heard nearby');
  assert(FW.dance.spread>0.8 && FW.dance.hi-FW.dance.lo>0.4 && FW.dance.colMax>1.2,`Dancing waters vary jet by jet and leap: ${JSON.stringify(FW.dance)}`);
  assert(FW.plume.col>2 && FW.plume.jets<0.7,'Grand plume rises over lowered jets');
  assert(FW.rest.jets<0.02 && FW.rest.col<0.02 && FW.rest.sheet<0.05 && FW.rest.flow<0.05 && FW.restBed<FW.flowBed*0.1,`Still water: the jets stop, the bowls drain and the sound falls away: ${JSON.stringify({rest:FW.rest,bed:FW.restBed})}`);
  assert(FW.night.glow>0.3 && FW.day.glow===0,'Underwater lamps after dusk only');
  assert.equal(FW.outside,0,'Fountain water stays within its culling bounds');
  // At the fountain, E changes the show (label, show and the surge of water).
  await page.evaluate(()=>Resort.navigation.applyView({x:0,z:-10.2,yaw:0,pitch:0},true));
  await frame(); await frame();
  const fountainE=await page.evaluate(()=>({label:document.querySelector('#interact span').textContent,surge:Resort.audio.state().counts.surge||0}));
  await page.keyboard.press('e');
  await frame();
  const fountainE2=await page.evaluate(()=>({show:Resort.fountains.state()[1].show,label:Resort.fountains.state()[1].label,surge:Resort.audio.state().counts.surge||0}));
  assert(fountainE.label==='Start the dancing waters' && fountainE2.show==='dance' && fountainE2.label==='Raise the grand plume' && fountainE2.surge===fountainE.surge+1,
    `E at the fountain starts the dancing waters: ${JSON.stringify({fountainE,fountainE2})}`);
  await page.evaluate(()=>Resort.fountains.set(1,'flow',false));
  console.log('Fountains OK');
  const programsAfter=await page.evaluate(()=>document.querySelector('a-scene').renderer.info.programs.length);
  assert(programsAfter===programs495,`No new shader programs (${programs495} -> ${programsAfter})`);
  console.log('Paces, drone HUD, night lighting, activities and villa rooms OK');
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
  // The action button rings the bell (v4.9.8: no panel, a spoken welcome).
  const tapBell=await page.evaluate(()=>({label:document.querySelector('#interact span').textContent,bell:Resort.audio.state().counts.bell||0}));
  await page.tap('#interact');
  await page.waitForFunction(n=>(Resort.audio.state().counts.bell||0)>n,{timeout:4000,polling:100},tapBell.bell);
  assert(tapBell.label==='Ring service bell' && await page.$eval('#info-panel',el=>el.hidden),'Tapping the action button rings the service bell');
  // Drone view on touch: joystick flies, the rocker changes altitude, a swipe looks,
  // and the top-bar button (labelled "Exit drone") returns to the same first-person eye.
  await page.evaluate(()=>Resort.navigation.applyView({x:-5,z:48,yaw:0,pitch:0})); await frame();
  const touchGuest=await guestPose();
  await page.tap('#drone');
  await page.waitForFunction(()=>Resort.drone.active && !Resort.drone.state().takeoff,{timeout:4000});
  const touchLayout=await page.evaluate(()=>{
    const box=s=>{const b=document.querySelector(s).getBoundingClientRect(); return {l:b.left,t:b.top,r:b.right,b:b.bottom,w:b.width};};
    const shown=s=>{const e=document.querySelector(s); return getComputedStyle(e).display!=='none' && e.getBoundingClientRect().width>0;};
    const hit=(a,b)=>a.l<b.r && b.l<a.r && a.t<b.b && b.t<a.b;
    const top=[...document.querySelectorAll('.hud-top button')].filter(e=>e.getBoundingClientRect().width>0).map(e=>{const b=e.getBoundingClientRect(); return {l:b.left,t:b.top,r:b.right,b:b.bottom};});
    const status=box('.drone-status'), lift=box('#drone-lift'), pad=box('#touch-pad'), places=box('#places');
    return {label:document.querySelector('#drone span').textContent, labelShown:shown('#drone span'), rocker:shown('#drone-lift'),
      interact:shown('#interact'), keys:shown('.drone-keys'), overflow:document.documentElement.scrollWidth>innerWidth,
      inView:top.every(b=>b.l>=0 && b.r<=innerWidth), clash:top.some(b=>hit(b,status)) || hit(status,pad) || hit(lift,pad) || hit(lift,places)};
  });
  assert(touchLayout.label==='Exit drone' && touchLayout.labelShown && touchLayout.rocker && !touchLayout.interact && !touchLayout.keys &&
    !touchLayout.overflow && touchLayout.inView && !touchLayout.clash,`Mobile drone controls: ${JSON.stringify(touchLayout)}`);
  await snapshot('mobile-drone');
  const touchStart=await drone();
  await touch('touchStart',[stick]); await sleep(600);
  await touch('touchStart',[stick,{x:230,y:420,id:2}]);
  await touch('touchMove',[stick,{x:300,y:420,id:2}]);
  await frame(); await touch('touchEnd',[]); await sleep(300);
  const touchFlown=await drone();
  const centreOf=sel=>page.$eval(sel,el=>{const b=el.getBoundingClientRect(); return [b.x+b.width/2,b.y+b.height/2];});
  const [upX,upY]=await centreOf('#drone-up'), [downX,downY]=await centreOf('#drone-down');
  await touch('touchStart',[{x:upX,y:upY,id:3}]); await sleep(600); await touch('touchEnd',[]); await sleep(400);
  const touchUp=await drone();
  await touch('touchStart',[{x:downX,y:downY,id:4}]); await sleep(500); await touch('touchEnd',[]); await sleep(400);
  const touchDown=await drone();
  const touchHeld=await guestPose();
  assert(touchStart.z-touchFlown.z>1 && touchFlown.yawTarget<touchStart.yawTarget-.1 && touchUp.y>touchFlown.y+1 && touchDown.y<touchUp.y-.5 &&
    await page.evaluate(()=>Resort.drone.component.lift===0 && !Resort.drone.component.stick.x && !Resort.drone.component.stick.y),
    `Joystick, swipe and altitude rocker fly the drone: ${JSON.stringify({start:[touchStart.z,touchStart.yawTarget],flown:[touchFlown.z,touchFlown.yawTarget,touchFlown.y],up:touchUp.y,down:touchDown.y})}`);
  assert(touchHeld.x===touchGuest.x && touchHeld.z===touchGuest.z && touchHeld.yaw===touchGuest.yaw,'The guest stays put while flying on touch');
  await page.tap('#drone'); await landed(); await frame();
  const touchBack=await guestPose();
  assert(touchBack.first && touchBack.x===touchGuest.x && touchBack.z===touchGuest.z && touchBack.yaw===touchGuest.yaw && touchBack.pitch===touchGuest.pitch &&
    (await drone()).guestCam && await page.$eval('#drone span',e=>e.textContent==='Drone' && getComputedStyle(e).display==='none'),
    'Exit drone returns to the same first-person view on touch');
  console.log('Mobile drone joystick, rocker, swipe look and exit OK');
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
