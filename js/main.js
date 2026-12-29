(function (R) {
  'use strict';
  // The landing page requires neither WebGL nor the 3D bundle.
  const scripts=['vendor/aframe.min.js','js/materials.js','js/components.js','js/animations.js',
    'js/navigation.js','js/player.js','js/drone.js','js/activities.js','js/furniture.js','js/builders.js','js/interactions.js','js/fountains.js','js/audio.js','js/scene.js'];
  // Cache-busting: reuse this file's ?v= query (set once in index.html) so the
  // engine scripts are never served stale alongside a newer page.
  const build=document.currentScript ? new URL(document.currentScript.src).search : '';
  let engine;
  R.loadEngine=()=>engine ||= (async()=>{
    for (const src of scripts) {
      await new Promise((resolve,reject)=>{
        const script=document.createElement('script');
        script.onload=resolve;
        script.onerror=()=>reject(new Error(`Unable to load ${src}`));
        script.src=src+build;
        document.head.appendChild(script);
      });
    }
  })();
  R.inquiry.init();
  R.ui.init();
})(window.Resort);
