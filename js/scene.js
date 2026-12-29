(function (R) {
  'use strict';
  const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
  let ready;
  async function build(mount, progress) {
    await R.materials.preload(p => progress(0.52*p,'Preparing textures'));
    progress(0.55,'Building the resort');
    await frame();
    const world=R.builders.buildWorld();
    R.builders.batches=world.batches;
    R.builders.furniture=world.furniture;
    const start=R.navigation.START;
    const template=document.createElement('template');
    // F is the drone key: A-Frame's own F-to-enter-VR shortcut (which pins the canvas
    // above the HUD in fullscreen styling) is switched off; VR is not offered anyway.
    // resort-audio (v4.9.8, js/audio.js) drives the synthesised tour sound each frame.
    template.innerHTML=`<a-scene embedded resort-audio loading-screen="enabled: false" xr-mode-ui="enabled: false" keyboard-shortcuts="enterVR: false"
        device-orientation-permission-ui="enabled: false" background="color: #cfe3ec"
        renderer="antialias: true; colorManagement: true; toneMapping: ACESFilmic; exposure: 1.12; maxCanvasWidth: 1920; maxCanvasHeight: 1080"
        shadow="type: pcfsoft; enabled: true" fog="type: linear; near: 76; far: 235; color: #cfe3ec">
      <a-sky id="sky-day" radius="450" src="assets/textures/sky-day.png" material="fog: false"></a-sky>
      <a-sky id="sky-night" radius="445" src="assets/textures/sky-night.png" material="fog: false; transparent: true; opacity: 0; depthWrite: false"></a-sky>
      <a-entity id="sun" position="-40 85 34" light="type: directional; intensity: 2; castShadow: true; shadowMapWidth: 2048; shadowMapHeight: 2048; shadowCameraLeft: -68; shadowCameraRight: 68; shadowCameraTop: 68; shadowCameraBottom: -68; shadowCameraFar: 230; shadowBias: -0.0004"></a-entity>
      <a-entity id="hemi" light="type: hemisphere; intensity: 1.4"></a-entity>
      <a-entity id="ambient" light="type: ambient; intensity: 0.2"></a-entity>
      <a-entity id="camera-rig" position="${start.x} 0 ${start.z}" resort-walk>
        <a-entity id="guest" guest-motion data-model="guest" gltf-model="url(assets/models/guest.glb)" shadow="cast: true; receive: true"></a-entity>
        <a-entity id="camera" camera="fov: 70; near: 0.045; far: 600" position="0 1.64 0"></a-entity>
      </a-entity>
      <a-entity id="drone-rig" drone-flight position="0 60 90">
        <a-entity id="drone-camera" camera="active: false; fov: 60; near: 0.1; far: 900"></a-entity>
      </a-entity>
      <a-entity cursor="rayOrigin: mouse; fuse: false" raycaster="objects: .interactive [geometry]; far: 31; interval: 40"></a-entity>
      <a-entity id="architecture" resort-architecture interior-visibility></a-entity>
      ${world.markup}
      <a-entity id="environment" day-night-cycle="time: 14; auto: true; cycleSeconds: 600"></a-entity>
    </a-scene>`;
    const scene=template.content.querySelector('a-scene');
    R.player.indexWorld(world.batches,world.walkable,world.poles);
    const models=Array.from(scene.querySelectorAll('[data-model]'));
    let count=0;
    const pending=models.map(el=>new Promise((resolve,reject)=>{
      el.addEventListener('model-loaded',()=>{
        progress(0.6+0.37*++count/models.length,'Preparing the guest and grounds');
        resolve();
      },{once:true});
      el.addEventListener('model-error',()=>reject(new Error(`Could not load ${el.dataset.model}.glb`)),{once:true});
    }));
    // Stage E: before the first frame, hold the render loop and compile every shader
    // program (asynchronously where KHR_parallel_shader_compile is available). This
    // also sets up the lights first, so the first shadow pass does not compile its
    // depth programs for an empty light list and then again for the real one.
    // The two sky domes load their images asynchronously; wait for them (they are in
    // the browser cache from the texture preload) so the night sky, hidden by day,
    // is compiled with its map now rather than at dusk.
    const skyReady=id=>new Promise(done=>{
      const el=scene.querySelector(id), mesh=el && el.getObject3D('mesh');
      if (!el || (mesh && mesh.material.map && mesh.material.map.image)) { done(); return; }
      el.addEventListener('materialtextureloaded',done,{once:true});
      setTimeout(done,4000);
    });
    pending.push(new Promise(resolve=>scene.addEventListener('renderstart',()=>{
      const renderer=scene.renderer;
      if (!renderer.compileAsync || !scene.camera) { resolve(); return; }
      renderer.setAnimationLoop(null);
      Promise.all([skyReady('#sky-day'),skyReady('#sky-night')])
        .then(()=>renderer.compileAsync(scene.object3D,scene.camera))
        .catch(err=>console.warn('[scene] Shader precompile skipped:',err))
        .then(()=>{ renderer.setAnimationLoop(scene.render); resolve(); });
    },{once:true})));
    R.interactions.bind(scene);
    let timeout;
    try {
      const loaded=Promise.all(pending);
      mount.appendChild(scene);
      await Promise.race([loaded, new Promise((_,reject)=>{
        timeout=setTimeout(()=>reject(new Error('The 3D scene did not start. Check WebGL and reload.')),45000);
      })]);
    } finally { clearTimeout(timeout); }
    progress(1,'Welcome to Algorithm Oasis');
    await frame();
    await frame();
    return scene;
  }
  R.scene={start(mount,progress) { return ready ||= build(mount,progress); }};
})(window.Resort);
