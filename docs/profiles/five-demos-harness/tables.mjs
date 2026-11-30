// SPDX-FileCopyrightText: 2026 Aether language developers and contributors
// SPDX-License-Identifier: MIT
import fs from 'fs';
const demos = ['cube','crate','horse','hemisphere','spotlight'];
const pureMean = {};
for (const d of demos) { const l = fs.readFileSync(`out/${d}.coarse.txt`,'utf8').split('\n').find(x=>x.startsWith('SUMMARY ')); pureMean[d] = JSON.parse(l.slice(8)).pure_frame_ms.mean*1000; }
const cat = (n) => /^AeRenderer\.(_mesh|blend)|^blend$|^floats$|^ints$/.test(n) ? 'AeRenderer mesh build (_mesh, blend, floats)' :
  /^AeRenderer\./.test(n) ? 'AeRenderer other (render, _write, _versions, _map...)' :
  /^Object3D\.(traverse|traverseVisible)$/.test(n) ? 'scene walk (traverseVisible)' :
  /^(Matrix4|Matrix3|Quaternion|Euler|Vector3|Vector2|Vector4|Color|Plane|Frustum|Box3|Sphere)\./.test(n) ? 'math classes (Matrix4/Quaternion/Vector3/Euler/...)' :
  /^Object3D\.|^Camera\.|^PerspectiveCamera\.|^Light|^SpotLight|^DirectionalLight|^SpotLightShadow|^LightShadow/.test(n) ? 'Object3D / camera / light shadow (matrix updates)' :
  /^(AnimationMixer|AnimationAction|PropertyMixer|PropertyBinding|LinearInterpolant|Interpolant|.*KeyframeTrack)/.test(n) ? 'animation (mixer, action, interpolants, bindings)' :
  /^BufferAttribute|^BufferGeometry/.test(n) ? 'BufferAttribute accessors' : 'other';
for (const d of demos) {
  const lines = fs.readFileSync(`out/${d}.fine.txt`,'utf8').split('\n');
  const steady = lines.filter(l=>l.startsWith('PROFILE ')).map(l=>JSON.parse(l.slice(8))).find(o=>/steady/.test(o.tag));
  const tot = steady.rows.reduce((a,r)=>a+r.excl_us_frame,0);
  console.log(`\n### ${d}: pure frame ${pureMean[d].toFixed(1)} us (unwrapped, Mac); wrapped-corrected sum ${tot.toFixed(1)} us (x${(tot/pureMean[d]).toFixed(2)})`);
  console.log('| rank | function | calls/frame | self us/call (corrected) | self us/frame (scaled) | share |\n|--|--|--:|--:|--:|--:|');
  steady.rows.slice(0,12).forEach((r,i)=>console.log(`| ${i+1} | \`${r.name}\` | ${r.calls_per_frame.toFixed(1)} | ${r.excl_us_call.toFixed(3)} | ${(r.excl_us_frame/tot*pureMean[d]).toFixed(1)} | ${(r.excl_us_frame/tot*100).toFixed(1)}% |`));
  const c = {}; for (const r of steady.rows) c[cat(r.name)] = (c[cat(r.name)]||0) + r.excl_us_frame;
  console.log('categories: ' + Object.entries(c).sort((a,b)=>b[1]-a[1]).map(([k,v])=>`${k} ${(v/tot*100).toFixed(1)}% (${(v/tot*pureMean[d]).toFixed(1)} us)`).join('; '));
}
