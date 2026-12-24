// Run with puppeteer-core on NODE_PATH. --capture refreshes facility and villa previews.
const puppeteer = require('puppeteer-core');
const assert = require('node:assert/strict');
const path = require('node:path');
const capture = process.argv.includes('--capture');
const url = 'http://localhost/Examination/';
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
  await page.keyboard.press('v'); await frame();
  const movingFirst=await controller();
  assert(movingFirst.firstPerson && movingFirst.z<walking.z && movingFirst.speed>=walking.speed);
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
  await page.keyboard.press('v'); await frame();
  const first=await controller();
  assert(first.firstPerson && !first.visible && Math.abs(first.camera[1]-first.y-1.64)<.001);
  assert.deepEqual([first.x,first.y,first.z],[stopped.x,stopped.y,stopped.z]);
  await page.keyboard.press('v'); await frame();
  const third=await controller();
  assert(!third.firstPerson && third.visible);
  assert.deepEqual([third.x,third.y,third.z],[first.x,first.y,first.z]);
  console.log('Idle, walking, running, turn, jump, floors, camera, obstruction and V OK');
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
  await page.keyboard.press('v'); await frame();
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
  await click('[data-time-preset="golden"]'); await click('#btn-auto-cycle');
  assert(await page.evaluate(()=>Resort.animations.getCycle().autoTime));
  await click('[data-time-preset="day"]'); await click('#clock');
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
  await page.waitForFunction(()=>Resort.navigation.getView().z < -60.7,{timeout:15000});
  await page.keyboard.up('w'); await frame(); await frame();
  assert(Math.abs((await view()).y-.31)<.001,'Villa floor');
  await snapshot('villa-inside');
  console.log('Planted clip keys, switching in motion and walking through Garden Villa door OK');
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
  await frame(); await frame();
  const mobileMoved=await controller();
  assert(mobileMoved.z<mobileStart.z && Math.abs(mobileMoved.yaw-mobileStart.yaw)>.1 && mobileMoved.speed===0,'Touch walking, orbit and release');
  await page.tap('#perspective'); await frame();
  assert((await view()).firstPerson);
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
