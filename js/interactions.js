(function (R) {
  'use strict';
  R.interactions = { bind(scene) {
    const tip=document.querySelector('#cursor-tooltip');
    let drag, moved=false;
    scene.addEventListener('pointerdown',e=>{ drag=[e.clientX,e.clientY]; moved=false; },true);
    scene.addEventListener('pointermove',e=>{
      if(drag && Math.hypot(e.clientX-drag[0],e.clientY-drag[1])>6) moved=true;
      tip.style.left=Math.min(innerWidth-240,e.clientX+16)+'px';
      tip.style.top=Math.min(innerHeight-52,e.clientY+14)+'px';
    });
    window.addEventListener('pointerup',()=>{ drag=null; });
    document.addEventListener('resort:hover',e=>{
      tip.textContent=e.detail.label;
      tip.hidden=false;
    });
    document.addEventListener('resort:hover-end',()=>{tip.hidden=true;});
    scene.addEventListener('resort-interact',e=>{
      if (moved || R.ui.blocked()) return;
      tip.hidden=true;
      const {el,action}=e.detail;
      switch(action) {
        case 'info': el.components['facility-info'].show(); break;
        case 'visit': el.components['facility-navigation'].go(); break;
        case 'door': R.ui.toast(el.components['door-interaction'].toggle()?'Door opening':'Door closing'); break;
        case 'bell':
          el.setAttribute('animation','property: rotation; from: 0 0 -15; to: 0 0 0; dur: 600; easing: easeOutElastic');
          R.ui.toast('Welcome to Algorithm Haven! How may we help?');
          R.ui.openInfo('reception');
          break;
      }
    });
  }};
})(window.Resort);
