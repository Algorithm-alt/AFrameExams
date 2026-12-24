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
  function openInfo(id) {
    const f=R.getFacility(id);
    if(!f) return;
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
  async function enter(id) {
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
      $('exit').focus({preventScroll:true});
      if (id) R.navigation.teleportTo(id,{instant:true,openInfo:true});
      else {
        R.navigation.teleportToStart();
        setActiveFacility(null);
        toast(matchMedia('(pointer:coarse)').matches?'Swipe to look · Use the arrows to walk':'Drag to look · WASD to walk · Click gold markers');
      }
    } catch(err) {
      console.error(err);
      $('stage').textContent=err.message;
      $('reload').hidden=false;
    }
  }
  function exit() {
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
    all('[data-enter]').forEach(el=>el.onclick=()=>enter(el.dataset.enter));
    all('[data-help]').forEach(el=>el.onclick=()=>{
      walk()?.onBlur();
      R.navigation?.stopGuidedTour();
      $('guide-start').textContent=tour.hidden?'Enter Virtual Tour':'Continue exploring';
      help.showModal();
    });
    $('guide-start').onclick=()=>{help.close(); if(tour.hidden) enter();};
    help.querySelector('.dismiss').onclick=()=>help.close();
  }
  function init() {
    landing();
    $('exit').onclick=exit;
    $('reload').onclick=()=>location.reload();
    panel.querySelector('.dismiss').onclick=closeInfo;
    $('places').innerHTML=R.facilityList().map(f=>`<button data-place="${f.id}">${f.shortName}</button>`).join('')+
      '<button id="arrival" aria-label="Return to arrival plaza" title="Arrival plaza"><svg><use href="#guide"/></svg></button>';
    $('arrival').onclick=()=>R.navigation.returnToReception();
    all('[data-place]').forEach(btn=>btn.onclick=()=>R.navigation.teleportTo(btn.dataset.place,{openInfo:true}));
    $('clock').onclick=()=>lighting($('lighting').hidden);
    all('[data-time-preset]').forEach(btn=>btn.onclick=()=>R.animations.setTimePreset(btn.dataset.timePreset));
    $('btn-auto-cycle').onclick=()=>R.animations.toggleAuto();
    $('guided').onclick=()=>R.navigation.toggleGuidedTour();
    document.addEventListener('resort-tour',({detail})=>{
      $('guided').textContent=detail.active?`Stop tour · ${detail.index+1}/${detail.total}`:'Guided tour';
    });
    all('[data-move]').forEach(btn=>{
      btn.onpointerdown=e=>{
        btn.setPointerCapture(e.pointerId);
        walk()?.setVirtualInput(...btn.dataset.move.split(',').map(Number));
      };
      btn.onlostpointercapture=()=>walk()?.setVirtualInput(0,0);
    });
    window.addEventListener('keydown',e=>{
      if (e.key!=='Escape' || help.open) return;
      if (tour.hidden) $('primary').onclick();
      else if (!panel.hidden) closeInfo();
      else if (!$('lighting').hidden) lighting(false);
      else if(!blocked()) exit();
    });
  }
  R.ui={init,blocked,openInfo,closeInfo,setActiveFacility,toast,fadeThen};
})(window.Resort);
