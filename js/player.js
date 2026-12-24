// Camera and guest presentation share the existing walk rig and its world coordinates.
(function (R,A) {
  'use strict';
  const T=A.THREE, clamp=T.MathUtils.clamp;
  const floors=[], grid=new Map(), doors=[];
  const cell=x=>Math.floor(x/8);
  const key=(x,z)=>x*128+z;
  const unit=new T.Box3(new T.Vector3(-.5,-.5,-.5),new T.Vector3(.5,.5,.5));
  const round=new T.Box3(new T.Vector3(-1,-.5,-1),new T.Vector3(1,.5,1));
  const surfaces=new Set(['plaza','paving','path','asphalt','deck','stone','deckWood',
    'woodLight','marble','carpet','rubber','rug','fabricTeal']);
  const ray=new T.Ray(), hit=new T.Vector3(), direction=new T.Vector3();
  const empty=[];

  // Index once, before resort-architecture releases the instance matrices. Expand
  // cell coverage by the maximum boom length, so one lookup covers the entire ray.
  function addBox(bounds,structural=false) {
    const shape={bounds, padded:bounds.clone().expandByScalar(.15),structural};
    for(let x=cell(bounds.min.x-7);x<=cell(bounds.max.x+7);x++) {
      for(let z=cell(bounds.min.z-7);z<=cell(bounds.max.z+7);z++) {
        const id=key(x,z);
        if(!grid.has(id)) grid.set(id,[]);
        grid.get(id).push(shape);
      }
    }
  }
  function indexWorld(batches) {
    grid.clear(); floors.length=doors.length=0;
    for(const {shape,mat,matrices} of batches.values()) {
      if(!['box','hip','column'].includes(shape) || mat==='grass' || mat==='field') continue;
      for(const matrix of matrices) {
        const bounds=(shape==='column'?round:unit).clone().applyMatrix4(matrix);
        const {min,max}=bounds;
        if(max.y<=.4) {
          if(max.y>0 && surfaces.has(mat) && max.x-min.x>.4 && max.z-min.z>.4) {
            floors.push({min,max,round:shape==='column'});
          }
          continue;
        }
        if(min.y>7 || (max.y-min.y<.18 && max.x-min.x<.5 && max.z-min.z<.5)) continue;
        addBox(bounds, max.y-min.y>1 && (max.x-min.x>1 || max.z-min.z>1));
      }
    }
  }
  function groundAt(x,z) {
    let height=0; // The lawn is level; the pool cut-out is excluded by resort-walk.
    for(let i=0;i<floors.length;i++) {
      const {min,max,round}=floors[i];
      if(height>=max.y || x<min.x || x>max.x || z<min.z || z>max.z) continue;
      if(round && ((2*x-min.x-max.x)/(max.x-min.x))**2+((2*z-min.z-max.z)/(max.z-min.z))**2>1) continue;
      height=max.y;
    }
    return height;
  }
  function nearby(x,z) {return grid.get(key(cell(x),cell(z))) || empty;}
  function headroom(x,z) {
    const shapes=nearby(x,z);
    let ceiling=Infinity;
    for(let i=0;i<shapes.length;i++) {
      const {min,max}=shapes[i].bounds;
      if(min.y>1.8 && x>min.x-.24 && x<max.x+.24 && z>min.z-.24 && z<max.z+.24) ceiling=Math.min(ceiling,min.y);
    }
    return ceiling;
  }
  function indexEntities(scene) {
    for(const el of scene.querySelectorAll('[door-interaction]')) {
      const width=el.components['door-interaction'].data.width;
      doors.push({el, local:new T.Box3(new T.Vector3(-.14,-.12,-.19),new T.Vector3(width+.14,2.65,.19))});
    }
    for(const el of scene.querySelectorAll('[data-model="palm"],[data-model="umbrella"],[facility-info]')) {
      const p=el.object3D.position, tree=el.dataset.model==='palm', shade=el.dataset.model==='umbrella';
      const r=tree ? .32 : shade ? 1.75 : .5;
      const bottom=shade ? 2 : p.y-.75, top=tree ? 6 : shade ? 2.78 : p.y+.75;
      addBox(new T.Box3(new T.Vector3(p.x-r,bottom,p.z-r),new T.Vector3(p.x+r,top,p.z+r)));
    }
  }
  // Swept near-plane approximation, no raycasts against the rendered resort meshes.
  const localRay=new T.Ray(), inverse=new T.Matrix4();
  function clearance(origin,delta,interaction=false,ignore=null) {
    let limit=delta.length();
    ray.set(origin,direction.copy(delta).normalize());
    const shapes=nearby(origin.x,origin.z);
    for(let i=0;i<shapes.length;i++) {
      const shape=shapes[i];
      if(interaction && !shape.structural) continue;
      const box=interaction?shape.bounds:shape.padded;
      if(box.containsPoint(origin)) return 0;
      if(ray.intersectBox(box,hit)) limit=Math.min(limit,origin.distanceTo(hit));
    }
    for(let i=0;i<doors.length;i++) {
      const {el,local}=doors[i];
      if(el===ignore) continue;
      el.object3D.updateMatrix();
      localRay.copy(ray).applyMatrix4(inverse.copy(el.object3D.matrix).invert());
      if(local.containsPoint(localRay.origin)) return 0;
      if(localRay.intersectBox(local,hit)) limit=Math.min(limit,localRay.origin.distanceTo(hit));
    }
    return Math.max(0,limit-.015);
  }

  A.registerComponent('guest-motion',{
    init() {
      this.phase=0;
      this.state='Idle';
      this.el.addEventListener('model-loaded',({detail})=>{
        const model=detail.model;
        this.mixer=new T.AnimationMixer(model);
        this.actions={};
        for(const clip of model.animations) this.actions[clip.name]=this.mixer.clipAction(clip).play();
        this.actions.Walk.paused=this.actions.Run.paused=true;
        this.move(0,0,0,true);
      },{once:true});
    },
    move(dt,distance,speed,reset=false) {
      if(!this.mixer) return;
      const {Idle,Walk,Run}=this.actions;
      this.state=speed<.05?'Idle':speed>2.6?'Run':'Walk';
      const moving=clamp(speed/.42,0,1), run=T.MathUtils.smoothstep(speed,1.85,3.45);
      const weight=reset?1:1-Math.exp(-dt*23);
      Walk.weight+=(moving*(1-run)-Walk.weight)*weight;
      Run.weight+=(moving*run-Run.weight)*weight;
      Idle.weight=Math.max(0,1-Walk.weight-Run.weight);
      // The authored cycles advance 1.52 and 2.64 metres. Drive phase from accepted
      // travel, not input time, so hitting a wall cannot keep the feet marching.
      this.phase=(this.phase+distance/(1.52+1.12*run))%1;
      Walk.time=this.phase*Walk.getClip().duration;
      Run.time=this.phase*Run.getClip().duration;
      this.mixer.update(dt);
    },
    remove() {this.mixer?.stopAllAction();}
  });

  class GuestCamera {
    constructor(rig) {
      this.rig=rig;
      this.camera=rig.querySelector('#camera').object3D;
      this.guest=rig.querySelector('#guest');
      this.first=false;
      this.zoom=this.distance=3.65;
      this.arm=0;
      this.yaw=this.pitch=0;
      this.origin=new T.Vector3();
      this.offset=new T.Vector3();
      this.drag=null;
      const scene=rig.sceneEl;
      this.events=new AbortController();
      const listen=(name,fn)=>scene.addEventListener(name,fn,{signal:this.events.signal,passive:false});
      listen('pointerdown',e=>{
        if(this.drag || e.button!==0 || R.ui.blocked() || e.target!==scene.canvas) return;
        this.drag={id:e.pointerId,x:e.clientX,y:e.clientY};
        scene.canvas.setPointerCapture(e.pointerId);
      });
      listen('pointermove',e=>{
        const drag=this.drag;
        if(!drag || e.pointerId!==drag.id || R.ui.blocked()) return;
        const gain=e.pointerType==='touch' ? .006 : .0035;
        this.yaw-=(e.clientX-drag.x)*gain;
        this.pitch=clamp(this.pitch-(e.clientY-drag.y)*gain,this.first?-1.35:-.85,this.first?1.35:.55);
        drag.x=e.clientX; drag.y=e.clientY;
      });
      const release=e=>{if(e.pointerId===this.drag?.id) this.drag=null;};
      listen('pointerup',release); listen('pointercancel',release); listen('lostpointercapture',release);
      listen('wheel',e=>{
        if(this.first || R.ui.blocked() || e.ctrlKey) return;
        e.preventDefault();
        this.zoom=clamp(this.zoom+Math.sign(e.deltaY)*.4,2.6,6.25);
      });
      scene.addEventListener('loaded',()=>indexEntities(scene),{once:true});
    }
    reset(view) {
      this.yaw=view.yaw||0;
      this.pitch=view.pitch||0;
      this.guest.object3D.rotation.y=this.yaw;
      this.update(0,true);
    }
    setFirst(first) {
      this.first=first;
      if(!first) this.pitch=clamp(this.pitch,-.85,.55);
      this.update(0,true);
      const button=document.getElementById('perspective');
      button.setAttribute('aria-pressed',String(first));
      button.querySelector('span').textContent=first?'First person':'Third person';
    }
    update(dt,snap=false) {
      const feet=this.rig.object3D.position;
      const camera=this.camera;
      const pitch=this.first?this.pitch:this.pitch-.21;
      camera.rotation.set(pitch,this.yaw,0,'YXZ');
      if(this.first) {
        camera.position.set(0,R.navigation.EYE_HEIGHT,0);
        this.guest.object3D.visible=false;
        return;
      }
      const blend=snap?1:1-Math.exp(-12*dt);
      this.distance+=(this.zoom-this.distance)*blend;
      this.focusY=snap?feet.y:this.focusY+(feet.y-this.focusY)*blend;
      const height=1.25+this.focusY-feet.y;
      this.origin.set(feet.x,feet.y+height,feet.z);
      const back=Math.cos(pitch)*this.distance, shoulder=Math.min(.58,this.distance*.15);
      const s=Math.sin(this.yaw), c=Math.cos(this.yaw);
      const delta=this.offset.set(back*s+shoulder*c,-Math.sin(pitch)*this.distance,back*c-shoulder*s);
      const length=delta.length();
      let allowed=clearance(this.origin,delta);
      if(delta.y<0) allowed=Math.min(allowed,(this.origin.y-.55)*length/-delta.y);
      // Retract immediately; ease out only when the path clears. The rig carries
      // horizontal travel directly so orbit and movement never trail the player.
      this.arm=Math.min(allowed,this.arm+(allowed-this.arm)*blend);
      camera.position.copy(delta).multiplyScalar(this.arm/length);
      camera.position.y+=height;
      this.guest.object3D.visible=this.arm>1.05;
      if(this.arm<1.05) camera.position.y+=(R.navigation.EYE_HEIGHT-height)*(1-this.arm/1.05);
    }
  }
  R.player={GuestCamera,indexWorld,groundAt,headroom,clearance};
})(window.Resort,window.AFRAME);
