(function (R) {
  'use strict';
  const $ = id => document.getElementById(id);
  const all = selector => [...document.querySelectorAll(selector)];
  const tour=$('tour'), help=$('help-modal'), panel=$('info-panel'), loading=$('tour-loading');
  let scene, trigger, fadeTimer, toastTimer, scrollY;
  const blocked=()=>tour.hidden || !loading.hidden || help.open;
  const walk=()=>$('camera-rig')?.components?.['resort-walk'];

  function toast(text) {
    clearTimeout(toastTimer);
    const el=$('tour-toast');
    el.textContent=text;
    el.hidden=false;
    toastTimer=setTimeout(()=>{el.hidden=true;},2500);
  }
  function fadeThen(action) {
    clearTimeout(fadeTimer);
    $('fade-veil').classList.add('active');
    fadeTimer=setTimeout(()=>{
      action();
      $('fade-veil').classList.remove('active');
    },180);
  }
  function setActiveFacility(id) {
    all('[data-place]').forEach(btn=>btn.classList.toggle('is-active',btn.dataset.place===id));
  }
  function openInfo(id, {guided=false}={}) {
    const f=R.getFacility(id);
    if(!f) return;
    if(!guided && R.navigation?.isTourActive()) R.navigation.stopGuidedTour();
    $('info-photo').src=f.image;
    $('info-body').innerHTML=`<div class="eyebrow">${f.kicker}</div><h2 id="info-title">${f.shortName}</h2>
      <p>${f.summary}</p><ul>${f.highlights.map(line=>`<li>${line}</li>`).join('')}</ul>
      <dl>${f.facts.map(fact=>`<dt>${fact.label}</dt><dd>${fact.value}</dd>`).join('')}</dl>`;
    panel.hidden=false;
    panel.scrollTop=0;
    lighting(false);
  }
  function closeInfo() {panel.hidden=true;}
  function lighting(show) {
    $('lighting').hidden=!show;
    $('clock').setAttribute('aria-expanded',show);
  }
  function progress(p,label) {
    const percent=Math.round(p*100);
    loading.querySelector('progress').value=percent;
    $('stage').textContent=`${label} · ${percent}%`;
  }
  async function enter(id,entrance) {
    if(!tour.hidden) return;
    trigger=document.activeElement;
    scrollY=window.scrollY;
    document.body.classList.add('touring');
    $('site').inert=true;
    tour.hidden=false;
    scheduleSlide();
    loading.hidden=false;
    try {
      await R.loadEngine();
      scene=await R.scene.start($('scene-mount'),progress);
      scene.resize();
      scene.play();
      loading.hidden=true;
      $('hud').hidden=false;
      $('scene-mount').focus({preventScroll:true});
      if (id) R.navigation.teleportTo(id,{instant:true,openInfo:true,entrance});
      else {
        R.navigation.teleportToStart();
        setActiveFacility(null);
        toast(matchMedia('(pointer:coarse)').matches?'Walk through the gate · Drag the joystick to move · Swipe to look':'Walk through the gate · Click the scene for mouse look · Drag to look');
      }
    } catch(err) {
      console.error(err);
      $('stage').textContent=err.message;
      $('reload').hidden=false;
    }
  }
  function exit() {
    // Leave the tour in guest view, so the next entry starts from the guest camera.
    R.drone?.exit({instant:true,quiet:true});
    R.navigation.stopGuidedTour();
    clearTimeout(fadeTimer);
    $('fade-veil').classList.remove('active');
    lighting(false);
    closeInfo();
    scene.pause();
    $('cursor-tooltip').hidden=tour.hidden=$('hud').hidden=true;
    scheduleSlide();
    $('site').inert=false;
    document.body.classList.remove('touring');
    window.scrollTo({top:scrollY,behavior:'instant'});
    trigger?.focus({preventScroll:true});
  }
  const slides=all('.slides img');
  const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)');
  let photo=0, slideTimer, leavingTimer;
  function scheduleSlide() {
    clearTimeout(slideTimer);
    if (document.hidden || !tour.hidden || reducedMotion.matches) return;
    slideTimer=setTimeout(()=>changeSlide(1,true),3000);
  }
  function changeSlide(delta,automatic=false) {
    const previous=slides[photo];
    photo=(photo+delta+slides.length)%slides.length;
    const current=slides[photo];
    slides.forEach((el,i)=>{
      el.classList.toggle('selected',i===photo);
      el.classList.toggle('leaving',el===previous && previous!==current);
    });
    clearTimeout(leavingTimer);
    leavingTimer=setTimeout(()=>slides.forEach(el=>el.classList.remove('leaving')),1250);
    $('current-slide').setAttribute('aria-live',automatic?'off':'polite');
    $('current-slide').textContent=String(photo+1).padStart(2,'0');
    document.querySelector('.slider').style.setProperty('--progress',`${100*(photo+1)/slides.length}%`);
    scheduleSlide();
  }
  function updateTourGuide(detail) {
    document.body.classList.toggle('tour-active',detail.active);
    $('guided').textContent=detail.active?'End tour':'Guided tour';
    $('guided').setAttribute('aria-expanded',String(detail.active));
    const card=$('tour-guide');
    if(!detail.active && card.contains(document.activeElement)) $('guided').focus({preventScroll:true});
    card.hidden=!detail.active;
    if(!detail.active) return;
    $('tour-toast').hidden=true;
    const f=R.getFacility(detail.id);
    if(!f) return;
    $('tour-stop-count').textContent=`${detail.paused?'Paused':'Guided tour'} · Stop ${detail.index+1} of ${detail.total}`;
    $('tour-stop-title').textContent=f.name;
    $('tour-commentary').textContent=f.commentary||f.summary;
    const last=detail.index+1>=detail.total;
    $('tour-next').textContent=last?'Finish':'Next stop';
    $('tour-next-name').textContent=last?'End of tour — explore freely':R.getFacility(R.tourOrder[detail.index+1]).shortName;
    $('tour-pause').textContent=detail.paused?'Resume':'Pause';
    $('tour-pause').setAttribute('aria-pressed',String(!!detail.paused));
  }
  function scrollspy() {
    const links=all('#primary a[href^="#"]');
    const sections=links.map(a=>document.querySelector(a.getAttribute('href'))).filter(Boolean);
    if(!('IntersectionObserver' in window)) return;
    const obs=new IntersectionObserver(entries=>{
      for(const e of entries) if(e.isIntersecting) {
        links.forEach(a=>{
          if(a.getAttribute('href')==='#'+e.target.id) a.setAttribute('aria-current','page');
          else a.removeAttribute('aria-current');
        });
      }
    },{rootMargin:'-35% 0px -55% 0px'});
    sections.forEach(s=>obs.observe(s));
  }
  function landing() {
    $('prev').onclick=()=>changeSlide(-1);
    $('next').onclick=()=>changeSlide(1);
    document.addEventListener('visibilitychange',scheduleSlide);
    reducedMotion.addEventListener('change',scheduleSlide);
    scheduleSlide();
    if (!document.fullscreenEnabled) $('full').hidden=true;
    $('full').onclick=async()=>{
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    };
    document.addEventListener('fullscreenchange',()=>{
      $('full').querySelector('span').textContent=document.fullscreenElement?'Exit fullscreen':'Fullscreen';
    });
    $('menu').onclick=()=>$('menu').setAttribute('aria-expanded',$('primary').classList.toggle('open'));
    $('primary').onclick=()=>{
      $('primary').classList.remove('open');
      $('menu').setAttribute('aria-expanded',false);
    };
    $('cards').innerHTML=R.facilityList().map(f=>`<article><img src="${f.image}" loading="lazy" alt="${f.shortName} in the 3D tour">
      <h3>${f.shortName}</h3><p>${f.summary}</p><button class="text-link" data-enter="${f.id}">Visit in 3D <svg><use href="#arrow"/></svg></button></article>`).join('');
    all('[data-enter]').forEach(el=>el.onclick=()=>enter(el.dataset.enter,el.dataset.entrance));
    all('[data-help]').forEach(el=>el.onclick=()=>{
      walk()?.onBlur();
      R.navigation?.pauseGuidedTour();
      $('guide-start').textContent=tour.hidden?'Enter Virtual Tour':'Continue exploring';
      help.showModal();
    });
    $('guide-start').onclick=()=>{help.close(); if(tour.hidden) enter();};
    help.querySelector('.dismiss').onclick=()=>help.close();
    scrollspy();
  }
  function init() {
    landing();
    $('exit').onclick=exit;
    $('reload').onclick=()=>location.reload();
    panel.querySelector('.dismiss').onclick=closeInfo;
    $('places').innerHTML=R.facilityList().map(f=>`<button data-place="${f.id}">${f.shortName}</button>`).join('')+
      '<button id="arrival" aria-label="Return to the resort entrance" title="Resort entrance"><svg><use href="#guide"/></svg></button>';
    $('arrival').onclick=()=>R.navigation.returnToReception();
    all('[data-place]').forEach(btn=>btn.onclick=()=>R.navigation.teleportTo(btn.dataset.place,{openInfo:true}));
    $('clock').onclick=()=>lighting($('lighting').hidden);
    all('[data-time-preset]').forEach(btn=>btn.onclick=()=>R.animations.setTimePreset(btn.dataset.timePreset));
    $('btn-auto-cycle').onclick=()=>R.animations.toggleAuto();
    $('guided').onclick=()=>R.navigation.toggleGuidedTour();
    $('tour-pause').onclick=()=>{
      if(R.navigation.tour.paused) R.navigation.resumeGuidedTour();
      else R.navigation.pauseGuidedTour();
    };
    $('tour-next').onclick=()=>R.navigation.nextGuidedStop();
    $('tour-end').onclick=()=>R.navigation.stopGuidedTour();
    document.addEventListener('resort-tour',({detail})=>updateTourGuide(detail));
    $('perspective').onclick=()=>{
      const camera=walk().camera;
      camera.setFirst(!camera.first);
      $('scene-mount').focus({preventScroll:true});
    };
    $('interact').onclick=()=>R.interactions.useNearby();
    const pad=$('touch-pad'), stick=pad.firstElementChild;
    let pointer=null, cx,cz,radius;
    // The same joystick walks the guest or, in drone mode, flies the drone.
    const steerInput=(x,y)=>R.drone?.active ? R.drone.setInput(x,y) : walk()?.setVirtualInput(x,y);
    function steer(e) {
      if(pointer!==e.pointerId) return;
      const dx=e.clientX-cx, dy=e.clientY-cz;
      const distance=Math.hypot(dx,dy), scale=Math.max(radius,distance);
      const x=dx/scale,y=dy/scale;
      stick.style.transform=`translate(${x*radius}px,${y*radius}px)`;
      if(distance<radius*.12) steerInput(0,0);
      else steerInput(x,-y);
    }
    function releaseStick(e) {
      if(e.pointerId!==undefined && pointer!==e.pointerId) return;
      pointer=null;
      stick.style.transform='';
      walk()?.setVirtualInput(0,0);
      R.drone?.setInput(0,0);
    }
    // Switching modes mid-drag releases the stick, so no input carries over.
    document.addEventListener('resort-drone',()=>releaseStick({}));
    pad.onpointerdown=e=>{
      if(pointer!==null || blocked()) return;
      const rect=pad.getBoundingClientRect();
      cx=rect.x+rect.width/2; cz=rect.y+rect.height/2; radius=rect.width*.36;
      pointer=e.pointerId;
      pad.setPointerCapture(pointer);
      steer(e);
    };
    pad.onpointermove=steer;
    pad.onpointerup=pad.onpointercancel=pad.onlostpointercapture=releaseStick;
    window.addEventListener('blur',releaseStick);
    window.addEventListener('keydown',e=>{
      if (e.key!=='Escape' || help.open) return;
      if (tour.hidden) $('primary').onclick();
      else if (R.drone?.active) R.drone.exit();
      else if (R.navigation?.isTourActive()) R.navigation.stopGuidedTour();
      else if (!panel.hidden) closeInfo();
      else if (!$('lighting').hidden) lighting(false);
      else if(!blocked()) exit();
    });
  }
  R.ui={init,blocked,openInfo,closeInfo,setActiveFacility,toast,fadeThen};
})(window.Resort);
