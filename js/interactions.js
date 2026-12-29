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
    // v4.9.5: seats, beds, loungers and gym stations (js/activities.js) compete with
    // the interactive objects; while one is in use the prompt is "Get up".
    let activity=null;
    function scan(cam) {
      nearest=null; activity=null;
      const acts=R.activities, busy=!!acts?.active;
      let best=Infinity;
      if(!busy) {
        for(let i=0;i<targets.length;i++) {
          const el=targets[i];
          if(!el.components['interactive-object']?.data.enabled) continue;
          const value=score(el,cam);
          if(value<best) {nearest=el; best=value;}
        }
        if(!(R.drone && R.drone.active)) {
          const found=acts?.nearest(rig.object3D.position,cam.yaw);
          if(found && found.score<best) {activity=found.anchor; nearest=null;}
        }
      }
      const door=nearest?.components['door-interaction'];
      const text=busy?acts.leaveLabel:activity?acts.labelOf(activity):door?(door.isOpen()?'Close door':'Open door'):
        nearest?.components['interactive-object'].data.label || 'Interact';
      if(label.textContent!==text) {
        label.textContent=text;
        button.setAttribute('aria-label',text);
      }
      const on=Boolean(nearest||activity||busy);
      if(button.disabled===on) button.disabled=!on;
    }
    this.refresh=()=>{lastScan=-Infinity;};
    // v4.9.6: a small "E · label" tag floats over whatever E would use (seat, station,
    // switch, door, board), so the objects the guest can use are easy to find. It
    // follows the object every frame; the choice itself is rescanned every 100 ms.
    const hint=document.getElementById('act-hint'), hintText=hint?.querySelector('span');
    const at=new T.Vector3();
    function hintPoint() {
      const a=activity;
      if(a) {
        if(a.zone) {
          const p=rig.object3D.position, [x0,x1,z0,z1]=a.zone;
          return at.set(Math.min(Math.max(p.x,x0+.4),x1-.4),a.water+.7,Math.min(Math.max(p.z,z0+.4),z1-.4));
        }
        if(a.seg) {   // a curtain: over the cloth, level with the guest
          const p=rig.object3D.position, [x0,z0,x1,z1]=a.seg, dx=x1-x0, dz=z1-z0;
          const t=Math.min(Math.max(((p.x-x0)*dx+(p.z-z0)*dz)/(dx*dx+dz*dz||1),.08),.92);
          return at.set(x0+dx*t,a.y+1.9,z0+dz*t);
        }
        if(a.tag) return at.set(a.tag[0],a.tag[1],a.tag[2]);
        if(a.toggle==='airCon' && a.kit) return at.set(a.kit.x,a.kit.y+.55,a.kit.z);
        if(a.toggle==='fan') return at.set(a.x,a.y+2.7,a.z);
        if(a.kind==='toggle') return at.set(a.x,a.y+.85,a.z);
        return at.set(a.x,Math.max(a.seat,a.y+.5)+.75,a.z);
      }
      if(!nearest) return null;
      nearest.object3D.getWorldPosition(at);
      const door=nearest.components['door-interaction'];
      if(door) {
        at.add(delta.set(door.data.width*.5,0,0).applyQuaternion(nearest.object3D.getWorldQuaternion(new T.Quaternion())));
        at.y+=1.9;
      } else at.y+=.55;
      return at;
    }
    function placeHint(cam) {
      if(!hint) return;
      const busy=R.activities?.active, show=!busy && !(R.drone&&R.drone.active) && !R.ui.blocked() && (activity||nearest);
      const p=show && hintPoint();
      if(p) {
        p.project(cam.cameraEl.getObject3D('camera'));
        if(p.z<1 && Math.abs(p.x)<1.05 && Math.abs(p.y)<1.05) {
          hint.style.transform=`translate(${((p.x+1)/2*innerWidth).toFixed(1)}px,${((1-p.y)/2*innerHeight).toFixed(1)}px) translate(-50%,-100%)`;
          if(hintText.textContent!==label.textContent) hintText.textContent=label.textContent;
          if(hint.hidden) hint.hidden=false;
          return;
        }
      }
      if(!hint.hidden) hint.hidden=true;
    }
    this.updateNearby=(time,cam)=>{
      if(time-lastScan>=100) {
        lastScan=time;
        scan(cam);
      }
      placeHint(cam);
    };
    rig.addEventListener('resort-teleported',()=>{lastScan=-Infinity;});
    this.useNearby=()=>{
      if(R.ui.blocked()) return;
      const walk=rig.components['resort-walk'];
      if(R.activities?.active) {R.activities.stop(); return;}
      scan(walk.camera);
      if(activity) {R.activities.start(activity,walk); return;}   // toggles switch in start()
      if(!nearest) return R.ui.toast('Move closer and face a marker, board, door, bell or seat');
      nearest.components['interactive-object'].onClick();
    };
    // v4.9.6: in third person (no mouse look), clicking a seat, station, switch or the
    // pool uses it when the guest is within reach, or says to walk closer.
    const ray=new T.Raycaster();
    // The usable object under a screen point (third person, no mouse look), or null.
    // js/player.js asks first, so such a click does not also start mouse look.
    this.objectAt=(cx,cy)=>{
      const walk=rig.components['resort-walk'], acts=R.activities;
      if(!acts || !walk || walk.camera.first || document.pointerLockElement || R.drone?.active || R.ui.blocked()) return null;
      if(!tip.hidden) return null;   // a marker, door or board has the click
      const camera=walk.camera.cameraEl.getObject3D('camera'), rect=scene.canvas.getBoundingClientRect();
      ray.setFromCamera({x:(cx-rect.left)/rect.width*2-1,y:-(cy-rect.top)/rect.height*2+1},camera);
      const hit=acts.pick(ray.ray.origin,ray.ray.direction,rig.object3D.position);
      // Walls between the lens and the object rule it out.
      if(!hit || R.player.clearance(ray.ray.origin,delta.copy(ray.ray.direction).multiplyScalar(hit.distance),true)<hit.distance-.6) return null;
      return hit;
    };
    scene.addEventListener('click',e=>{
      const walk=rig.components['resort-walk'], acts=R.activities;
      if(moved || e.target!==scene.canvas) return;
      const hit=this.objectAt(e.clientX,e.clientY);
      if(!hit) return;
      if(acts.active) {acts.stop(); return;}
      const p=rig.object3D.position, a=hit.anchor, near=acts.nearest(p,walk.camera.yaw);
      const close=near?.anchor===a || (a.zone ? true : Math.hypot(a.x-p.x,a.z-p.z)<=(a.reach||1.5)+.3 && Math.abs(p.y-a.y)<.7);
      const edge=a.zone ? Math.hypot(p.x-Math.min(Math.max(p.x,a.zone[0]),a.zone[1]),p.z-Math.min(Math.max(p.z,a.zone[2]),a.zone[3])) : 0;
      if(close && edge<=1.6) acts.start(a,walk);
      else R.ui.toast(`Walk closer first · ${acts.labelOf(a)}`);
    });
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
          // v4.9.8: it rings, and the welcome is spoken as the chime fades (no panel;
          // the reception board and marker still open the reception details).
          R.audio?.cue('bell',el.object3D.getWorldPosition(new T.Vector3()),{ref:3,far:40});
          R.ui.toast('Welcome to Algorithm Oasis! How may we help?');
          R.audio?.say('Welcome to Algorithm Oasis! How may we help?',{delay:900});
          break;
        case 'fountain': R.fountains?.next(+el.dataset.fountain); break;   // v4.9.8: the next water show
      }
    });
  }};
})(window.Resort);
