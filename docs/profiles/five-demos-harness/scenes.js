// SPDX-FileCopyrightText: 2026 Aether language developers and contributors
// SPDX-License-Identifier: MIT
// The five demos' init + per-frame JS, copied from sae-port/<demo>/page/index.ts
// (types and ui/vg/http chrome removed; the page's own three.js calls kept).
var W = 640, H = 400;
var S = {};   // S[demo] = function(THREE) -> { load: async fn }

S.cube = function (THREE) {
  W = 320; H = 240;
  const camera = new THREE.PerspectiveCamera(70, W / H, 0.01, 10);
  camera.position.z = 1;
  const scene = new THREE.Scene();
  const geometry = new THREE.BoxGeometry(0.2, 0.2, 0.2);
  const material = new THREE.MeshNormalMaterial();
  const mesh = new THREE.Mesh(geometry, material);
  scene.add(mesh);
  const renderer = new THREE.AeRenderer({ width: W, height: H });
  const pose = (t) => { mesh.rotation.x = t / 2000; mesh.rotation.y = t / 1000; };
  return { renderer, load: async () => {}, start: () => {
    renderer.setAnimationLoop((time) => { pose(time); renderer.render(scene, camera); });
  } };
};

S.crate = function (THREE) {
  W = 640; H = 400;
  const camera = new THREE.PerspectiveCamera(70, W / H, 0.1, 100);
  camera.position.z = 2;
  const scene = new THREE.Scene();
  const texture = new THREE.Texture();
  texture.image = { aeBytes: __b64(__B.crate_gif), width: 0, height: 0 };   // what AeTextureLoader leaves
  texture.needsUpdate = true;
  texture.colorSpace = THREE.SRGBColorSpace;
  const geometry = new THREE.BoxGeometry();
  const material = new THREE.MeshBasicMaterial({ map: texture });
  const mesh = new THREE.Mesh(geometry, material);
  scene.add(mesh);
  const renderer = new THREE.AeRenderer({ width: W, height: H });
  return { renderer, load: async () => {}, start: () => {
    renderer.setAnimationLoop(() => { mesh.rotation.x += 0.005; mesh.rotation.y += 0.01; renderer.render(scene, camera); });
  } };
};

function parseGlb(THREE, bytes) {
  const loader = new THREE.GLTFLoader();
  return new Promise((res, rej) => loader.parse(bytes.buffer, '', res, rej));
}

S.horse = function (THREE) {
  W = 640; H = 400;
  const camera = new THREE.PerspectiveCamera(50, W / H, 1, 10000);
  camera.position.y = 300;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xf0f0f0);
  const light1 = new THREE.DirectionalLight(0xefefff, 5);
  light1.position.set(1, 1, 1).normalize(); scene.add(light1);
  const light2 = new THREE.DirectionalLight(0xffefef, 5);
  light2.position.set(-1, -1, -1).normalize(); scene.add(light2);
  const glbBytes = __b64(__B.horse_glb);
  const renderer = new THREE.AeRenderer({ width: W, height: H });
  let mesh, mixer, theta = 0, prevTime = Date.now();
  const radius = 600;
  const animate = () => {
    theta += 0.1;
    camera.position.x = radius * Math.sin(THREE.MathUtils.degToRad(theta));
    camera.position.z = radius * Math.cos(THREE.MathUtils.degToRad(theta));
    camera.lookAt(0, 150, 0);
    if (mixer) { const time = Date.now(); mixer.update((time - prevTime) * 0.001); prevTime = time; }
    renderer.render(scene, camera);
  };
  return { renderer, load: async () => {
    const gltf = await parseGlb(THREE, glbBytes);
    mesh = gltf.scene.children[0];
    mesh.scale.set(1.5, 1.5, 1.5);
    scene.add(mesh);
    mixer = new THREE.AnimationMixer(mesh);
    mixer.clipAction(gltf.animations[0]).setDuration(1).play();
    print(`horse: ${mesh.geometry.attributes.position.count} vertices, ${mesh.geometry.morphAttributes.position.length} morph targets, ${mesh.material.type}, flat=${mesh.material.flatShading}, index=${mesh.geometry.index ? mesh.geometry.index.count : 'none'}, tracks=${gltf.animations[0].tracks.length}`);
  }, start: () => renderer.setAnimationLoop(animate) };
};

S.hemisphere = function (THREE) {
  W = 640; H = 360;
  const vertexShader = 'void main(){}', fragmentShader = 'void main(){}';
  const camera = new THREE.PerspectiveCamera(30, W / H, 1, 5000);
  camera.position.set(0, 0, 250);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color().setHSL(0.6, 0, 1);
  scene.fog = new THREE.Fog(scene.background, 1, 5000);
  const hemiLight = new THREE.HemisphereLight(0xffffff, 0xffffff, 2);
  hemiLight.color.setHSL(0.6, 1, 0.6); hemiLight.groundColor.setHSL(0.095, 1, 0.75);
  hemiLight.position.set(0, 50, 0); scene.add(hemiLight);
  const hemiLightHelper = new THREE.HemisphereLightHelper(hemiLight, 10); scene.add(hemiLightHelper);
  const dirLight = new THREE.DirectionalLight(0xffffff, 3);
  dirLight.color.setHSL(0.1, 1, 0.95); dirLight.position.set(-1, 1.75, 1); dirLight.position.multiplyScalar(30);
  scene.add(dirLight);
  dirLight.castShadow = true;
  dirLight.shadow.mapSize.width = 2048; dirLight.shadow.mapSize.height = 2048;
  const d = 50;
  dirLight.shadow.camera.left = -d; dirLight.shadow.camera.right = d; dirLight.shadow.camera.top = d; dirLight.shadow.camera.bottom = -d;
  dirLight.shadow.camera.far = 3500; dirLight.shadow.bias = -0.0001;
  const dirLightHelper = new THREE.DirectionalLightHelper(dirLight, 10); scene.add(dirLightHelper);
  const groundGeo = new THREE.PlaneGeometry(10000, 10000);
  const groundMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  groundMat.color.setHSL(0.095, 1, 0.75);
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.position.y = -33; ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
  const uniforms = { topColor: { value: new THREE.Color(0x0077ff) }, bottomColor: { value: new THREE.Color(0xffffff) }, offset: { value: 33 }, exponent: { value: 0.6 } };
  uniforms.topColor.value.copy(hemiLight.color);
  scene.fog.color.copy(uniforms.bottomColor.value);
  const skyGeo = new THREE.SphereGeometry(4000, 32, 15);
  const skyMat = new THREE.ShaderMaterial({ uniforms, vertexShader, fragmentShader, side: THREE.BackSide });
  skyMat.userData.aeShader = 'sky';
  scene.add(new THREE.Mesh(skyGeo, skyMat));
  const renderer = new THREE.AeRenderer({ width: W, height: H });
  renderer.shadowMap.enabled = true;
  const glbBytes = __b64(__B.flamingo_glb);
  const mixers = []; let last = Date.now();
  const animate = () => {
    const now = Date.now(); const delta = (now - last) * 0.001; last = now;
    for (let i = 0; i < mixers.length; i++) mixers[i].update(delta);
    renderer.render(scene, camera);
  };
  return { renderer, load: async () => {
    const gltf = await parseGlb(THREE, glbBytes);
    const mesh = gltf.scene.children[0];
    const s = 0.35; mesh.scale.set(s, s, s); mesh.position.y = 15; mesh.rotation.y = -1;
    mesh.castShadow = true; mesh.receiveShadow = true; scene.add(mesh);
    const mixer = new THREE.AnimationMixer(mesh);
    mixer.clipAction(gltf.animations[0]).setDuration(1).play(); mixers.push(mixer);
    print(`hemisphere flamingo: ${mesh.geometry.attributes.position.count} vertices, ${mesh.geometry.morphAttributes.position.length} morph targets, ${mesh.material.type}, flat=${mesh.material.flatShading}, index=${mesh.geometry.index ? mesh.geometry.index.count : 'none'}, tracks=${gltf.animations[0].tracks.length}`);
  }, start: () => renderer.setAnimationLoop(animate) };
};

S.spotlight = function (THREE) {
  W = 640; H = 300;
  const renderer = new THREE.AeRenderer({ width: W, height: H });
  renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 1;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, W / H, 0.1, 100);
  camera.position.set(7, 4, 1); camera.lookAt(0, 1, 0);
  const mk = (b64) => { const t = new THREE.Texture(); t.image = { aeBytes: __b64(b64), width: 0, height: 0 }; t.needsUpdate = true;
    t.minFilter = THREE.LinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = false; t.colorSpace = THREE.SRGBColorSpace; return t; };
  const disturb = mk(__B.disturb_jpg);
  const ambient = new THREE.HemisphereLight(0xffffff, 0x8d8d8d, 0.25); scene.add(ambient);
  const spotLight = new THREE.SpotLight(0xffffff, 100);
  spotLight.name = 'spotLight'; spotLight.map = disturb; spotLight.position.set(2.5, 5, 2.5);
  spotLight.angle = Math.PI / 6; spotLight.penumbra = 1; spotLight.decay = 2; spotLight.distance = 0;
  spotLight.castShadow = true;
  spotLight.shadow.mapSize.width = 1024; spotLight.shadow.mapSize.height = 1024;
  spotLight.shadow.camera.near = 2; spotLight.shadow.camera.far = 10; spotLight.shadow.focus = 1;
  spotLight.shadow.bias = -.003; spotLight.shadow.intensity = 1;
  scene.add(spotLight);
  spotLight.lightHelper = new THREE.SpotLightHelper(spotLight); spotLight.lightHelper.visible = false; scene.add(spotLight.lightHelper);
  spotLight.shadowCameraHelper = new THREE.CameraHelper(spotLight.shadow.camera); spotLight.shadowCameraHelper.visible = false; scene.add(spotLight.shadowCameraHelper);
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(10, 10), new THREE.MeshLambertMaterial({ color: 0xbcbcbc }));
  mesh.position.set(0, -1, 0); mesh.rotation.x = -Math.PI / 2; mesh.receiveShadow = true; scene.add(mesh);
  const bytes = __b64(__B.lucy_ply);
  let elapsed = 0, last = Date.now();
  const place = (time) => { spotLight.position.x = Math.cos(time) * 2.5; spotLight.position.z = Math.sin(time) * 2.5; spotLight.lightHelper.update(); };
  const animate = () => { const now = Date.now(); elapsed += now - last; last = now; place(elapsed / 3000); renderer.render(scene, camera); };
  return { renderer, load: async () => {
    // the worker half: ply-worker.js's onmessage, run on this engine
    let d;
    self.postMessage = (m) => { d = m; };
    self.onmessage({ data: { buffer: bytes.buffer } });
    const g = new THREE.BufferGeometry();
    for (const name in d.attributes) { const a = d.attributes[name]; g.setAttribute(name, new THREE.BufferAttribute(a.array, a.itemSize, a.normalized)); }
    if (d.index) g.setIndex(new THREE.BufferAttribute(d.index, 1));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(d.sphere[0], d.sphere[1], d.sphere[2]), d.sphere[3]);
    const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial());
    m.rotation.y = -Math.PI / 2; m.position.y = 0.8; m.castShadow = true; m.receiveShadow = true; scene.add(m);
    print(`spotlight lucy: ${g.attributes.position.count} vertices, ${g.index ? g.index.count / 3 : 0} triangles, worker parse ${d.ms.toFixed(0)} ms`);
  }, start: () => renderer.setAnimationLoop(animate) };
};
