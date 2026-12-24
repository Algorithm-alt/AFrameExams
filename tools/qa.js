// Run with puppeteer-core on NODE_PATH. --capture refreshes the facility cards.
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
  await click('#next');
  assert.equal(await page.$eval('#current-slide',el=>el.textContent),'02');
  await click('#prev');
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
  await page.evaluate(()=>Resort.animations.setTimePreset('day'));
  if(capture) {
    await page.evaluate(()=>{
      document.querySelector('#hud').style.visibility='hidden';
      document.querySelectorAll('.marker').forEach(el=>{el.object3D.visible=false;});
    });
    for(const [id,x,z,yaw,pitch] of [
      ['reception',-5.6,40,-0.34,0.15],['pool',17.1,13.1,-0.63,-0.1],['garden',0,-5,0,0.04],
      ['dining',-29,18.2,0,0.1],['villas',-39.5,-48.0,-0.06,0.15],
      ['conference',38,-16.0,0,0.11],['fitness',-35.5,-20.0,0.04,0.09],
    ]) {
      await page.evaluate((x,z,yaw,pitch)=>Resort.navigation.applyView({x,z,yaw,pitch}),x,z,yaw,pitch);
      await frame(); await frame();
      await page.screenshot({path:path.join(__dirname,'../assets/images/facility-'+id+'.jpg'),quality:90});
    }
    await page.evaluate(()=>{
      document.querySelector('#hud').style.visibility='';
      document.querySelectorAll('.marker').forEach(el=>{el.object3D.visible=true;});
      Resort.navigation.teleportToStart();
    });
    await frame();
  }
  const initial=await view();
  await page.keyboard.down('w');
  await frame(); await frame();
  await page.keyboard.up('w');
  assert((await view()).z<initial.z);
  await page.mouse.move(500,400); await page.mouse.down();
  await page.mouse.move(610,390,{steps:4}); await page.mouse.up();
  await frame();
  assert(Math.abs((await view()).yaw-initial.yaw)>0.04);
  console.log('Walk and drag OK');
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
  await click('[data-place="pool"]');
  await page.waitForFunction(()=>document.querySelector('#info-title').textContent==='Pool & Poolside');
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
  console.log('3D picking, panel, door, water, lighting and collisions OK');
  await page.evaluate(()=>{Resort.navigation.tour.dwell=1500;});
  await click('#guided');
  await page.waitForFunction(()=>document.querySelector('#info-title').textContent==='Tropical Garden',{timeout:10000});
  await page.waitForFunction(()=>!Resort.navigation.isTourActive());
  await click('#exit');
  assert(await page.$eval('a-scene',el=>!el.isPlaying));
  await page.setViewport({width:390,height:844,isMobile:true,hasTouch:true});
  await sleep(450);await snapshot('mobile');
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await click('#menu');await click('#primary [data-enter]');
  await page.waitForSelector('#hud:not([hidden])'); await frame();
  await snapshot('mobile-tour');
  assert.equal(await page.$$eval('a-scene',els=>els.length),1);
  assert(await page.$eval('a-scene',el=>el.isPlaying));
  const forward=await page.$eval('[data-move="0,1"]',el=>{const b=el.getBoundingClientRect();return [b.x+b.width/2,b.y+b.height/2];});
  const mobileStart=await view();
  await page.touchscreen.touchStart(...forward);
  await frame();await frame();
  await page.touchscreen.touchEnd();
  assert((await view()).z<mobileStart.z,'Touch walking');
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
