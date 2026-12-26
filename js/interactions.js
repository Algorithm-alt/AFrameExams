(function (R) {
  'use strict';
  R.interactions = { bind(scene) {
    const tip=document.querySelector('#cursor-tooltip');
    const button=document.getElementById('interact'), label=button.querySelector('span');
    const targets=Array.from(scene.querySelectorAll('.interactive'));
    const T=window.AFRAME.THREE, origin=new T.Vector3(), delta=new T.Vector3();
    const rig=scene.querySelector('#camera-rig');
    let nearest=null, lastScan=-Infinity;
    function score(el,cam,pointed=false) {
      const door=el.components['door-interaction'];
      const marker=el.hasAttribute('data-marker');
      origin.copy(rig.object3D.position);
      origin.y+=1.5;
      delta.copy(el.object3D.position).sub(origin);
      if(door) {
        delta.x+=door.data.width*.5;
        delta.y+=1.15;
      }
      const distance=Math.hypot(delta.x,delta.z);
      if(marker && pointed) return distance<=24 ? distance : Infinity;
      if(distance>(marker?8:4.5)) return Infinity;
      const facing=-(delta.x*Math.sin(cam.yaw)+delta.z*Math.cos(cam.yaw))/(distance||1);
      if(!pointed && distance>1.2 && facing<.28) return Infinity;
      if(R.player.clearance(origin,delta,true,el)<delta.length()-.08) return Infinity;
      return distance+(1-facing)*2+(marker?1:0);
    }
    function scan(cam) {
      nearest=null;
      let best=Infinity;
      for(let i=0;i<targets.length;i++) {
        const el=targets[i];
        if(!el.components['interactive-object']?.data.enabled) continue;
        const value=score(el,cam);
        if(value<best) {nearest=el; best=value;}
      }
      const door=nearest?.components['door-interaction'];
      const text=door?(door.isOpen()?'Close door':'Open door'):
        nearest?.components['interactive-object'].data.label || 'Interact';
      if(label.textContent!==text) {
        label.textContent=text;
        button.setAttribute('aria-label',text);
      }
      if(button.disabled===Boolean(nearest)) button.disabled=!nearest;
    }
    this.updateNearby=(time,cam)=>{
      if(time-lastScan<100) return;
      lastScan=time;
      scan(cam);
    };
    rig.addEventListener('resort-teleported',()=>{lastScan=-Infinity;});
    this.useNearby=()=>{
      if(R.ui.blocked()) return;
      scan(rig.components['resort-walk'].camera);
      if(!nearest) return R.ui.toast('Move closer and face a marker, board, door or bell');
      nearest.components['interactive-object'].onClick();
    };
    let drag, moved=false;
    this.wasDragging=()=>moved;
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
      // Gold reticle feedback is only for the centre ray in first-person mouse look;
      // an unlocked mouse hovering the scene must not mark the centre reticle.
      const body=document.body.classList;
      if(body.contains('mouse-look') && body.contains('first-view')) body.add('aim-hover');
    });
    document.addEventListener('resort:hover-end',()=>{
      tip.hidden=true;
      document.body.classList.remove('aim-hover');
    });
    scene.addEventListener('resort-interact',e=>{
      if (R.ui.blocked()) return;
      tip.hidden=true;
      const {el,action}=e.detail;
      // Marker clicks retain their original long range. Physical objects must
      // be within reach of the guest, independent of the orbit camera position.
      if(!Number.isFinite(score(el,rig.components['resort-walk'].camera,true))) {
        R.ui.toast('Move closer to the object');
        return;
      }
      switch(action) {
        case 'info': el.components['facility-info'].show(); break;
        case 'visit': el.components['facility-navigation'].go(); break;
        case 'door': R.ui.toast(el.components['door-interaction'].toggle()?'Door opening':'Door closing'); break;
        case 'bell':
          el.setAttribute('animation','property: rotation; from: 0 0 -15; to: 0 0 0; dur: 600; easing: easeOutElastic');
          R.ui.toast('Welcome to Algorithm Oasis! How may we help?');
          R.ui.openInfo('reception');
          break;
      }
    });
  }};
})(window.Resort);
