// SPDX-FileCopyrightText: 2026 Aether language developers and contributors
// SPDX-License-Identifier: MIT
import fs from 'fs';
const demo = process.argv[2], mode = process.argv[3], host = process.argv[4] || 'mac';
const root = '/Users/paul/scm/three.js/sae-port/';
const here = '/Volumes/Mini3/claude-scratch/accel-profile/';
let b = fs.readFileSync(root + demo + '/dist/three-sae.js', 'utf8');
const ex = b.lastIndexOf('\nexport {');
if (ex < 0 || b.indexOf('\nexport', 0) !== ex) throw new Error('export shape');
const exportBlock = b.slice(ex + 1).replace(/^export \{/, 'globalThis.THREE = {');
b = b.slice(0, ex + 1);
function discover(src, indent) {
  const internals = new Set(), frees = new Set();
  const re = new RegExp('^ {0,' + indent + '}(?:var (\\w+) = class\\b|class (\\w+)\\b|function ([a-z]\\w*)\\()', 'gm');
  let m;
  while ((m = re.exec(src))) { if (m[1]) internals.add(m[1]); else if (m[2]) internals.add(m[2]); else if (m[3]) frees.add(m[3]); }
  return { internals: [...internals], frees: [...frees] };
}
function installCode(d, tag) {
  let s = '';
  if (mode === 'fine') {
    s += `P.install(globalThis.THREE_, [${d.internals.map(n => `["${n}", typeof ${n} === "function" ? ${n} : null]`).join(',')}]);\n`;
    for (const f of d.frees) if (!f.startsWith('_')) s += `try { ${f} = P.wrap("${tag}${f}", ${f}); } catch (e) {}\n`;
  }
  return s;
}
// the three bundle: collect exports as an object first so install can see it
const d = discover(b, 0);
let wrapOnly = `P.wrapOnly(globalThis.THREE_, [["AeRenderer", globalThis.AeRenderer_]].filter(x=>false), []);`;
const exportsObj = exportBlock.replace('globalThis.THREE = {', 'globalThis.THREE_ = {').replace(/^(\s*)(\w+) as (\w+)/gm, '$1$3: $2');
let coarse = '';
if (mode === 'coarse') {
  coarse = `P.wrapOnly(globalThis.THREE_, [], [["AeRenderer","render"],["AeRenderer","_mesh"],["AeRenderer","_write"],["AeRenderer","_versions"],["Object3D","updateMatrixWorld"],["Object3D","traverseVisible"],["AnimationMixer","update"]]);`;
}
const three = `(function(){\n${b}\n${exportsObj}\n${installCode(d, '')}\n${coarse}\nglobalThis.THREE = globalThis.THREE_;\n})();\n`;
let worker = '';
if (demo === 'spotlight') {
  let w = fs.readFileSync(root + 'spotlight/dist/ply-worker.js', 'utf8');
  const wd = discover(w, 2);
  const marker = w.indexOf('  // sae-port/spotlight/ply-worker.js');
  let ins = '';
  if (mode === 'fine') {
    ins += `P.install({}, [${wd.internals.map(n => `["w:${n}", typeof ${n} === "function" ? ${n} : null]`).join(',')}]);\n`;
    for (const f of wd.frees) if (!f.startsWith('_')) ins += `try { ${f} = P.wrap("w:${f}", ${f}); } catch (e) {}\n`;
  }
  if (mode === 'coarse') ins += `P.wrapOnly({}, [["PLYLoader", PLYLoader], ["BufferGeometry", BufferGeometry]], [["PLYLoader","parse"],["BufferGeometry","computeVertexNormals"],["BufferGeometry","computeBoundingSphere"],["BufferGeometry","scale"]]);\n`;
  w = w.slice(0, marker) + ins + w.slice(marker);
  worker = w + '\n';
}
const data = {
  cube: {}, crate: { crate_gif: '../examples/textures/crate.gif' },
  horse: { horse_glb: '../examples/models/gltf/Horse.glb', flamingo_glb: '../examples/models/gltf/Flamingo.glb' },
  hemisphere: { flamingo_glb: '../examples/models/gltf/Flamingo.glb' },
  spotlight: { lucy_ply: '../examples/models/ply/binary/Lucy100k.ply', disturb_jpg: '../examples/textures/disturb.jpg' },
}[demo];
let dj = '';
for (const [k, p] of Object.entries(data)) dj += `__B.${k} = "${fs.readFileSync('/Users/paul/scm/three.js/' + p.replace('../', '')).toString('base64')}";\n`;
const out = mode === 'micro' ? [fs.readFileSync(here + 'src/harness.js', 'utf8'), dj, three, fs.readFileSync(here + 'src/micro.js', 'utf8')].join('\n') : [fs.readFileSync(here + 'src/harness.js', 'utf8'), dj, three, worker, fs.readFileSync(here + 'src/scenes.js', 'utf8'),
  `var __DEMO="${demo}", __MODE="${mode}", __HOST="${host}";\n`, fs.readFileSync(here + 'src/driver.js', 'utf8')].join('\n');
fs.mkdirSync(here + 'out', { recursive: true });
fs.writeFileSync(here + `out/prof_${demo}_${mode}.js`, out);
console.log(demo, mode, 'internals', d.internals.length, 'frees', d.frees.length, 'bytes', out.length);
