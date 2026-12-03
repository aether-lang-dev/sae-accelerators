// SPDX-FileCopyrightText: 2026 Aether language developers and contributors
// SPDX-License-Identifier: MIT
// Bundles one demo page of thrae.js (sae-port/<demo>/page/index.ts, the page
// itself, types erased by esbuild) with its three-sae.js, from a tree (the
// checkout as written, or the copy `accel build` marked), as one classic
// script, and inserts the profiler's install call just before the page's
// own module runs (after every three.js module has loaded, so a route's
// references are already taken). Also its worker (spotlight's ply-worker.js).
//   node bundle.mjs <tree> <demo> <out.js>
// ESBUILD: the esbuild to use.
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';

const [tree, demo, outArg] = process.argv.slice(2);
const out = path.resolve(outArg);
const esbuild = process.env.ESBUILD || 'esbuild';
const root = path.resolve(tree);
const dir = path.join(root, 'sae-port', demo);
const work = path.join(path.dirname(path.resolve(out)), 'entry-' + path.basename(out, '.js'));
fs.mkdirSync(work, { recursive: true });
// The page as written, beside a three-sae.js that is the demo's own.
fs.copyFileSync(path.join(dir, 'page', 'index.ts'), path.join(work, 'index.ts'));
fs.writeFileSync(path.join(work, 'three-sae.js'), `export * from ${JSON.stringify(path.join(dir, 'three-sae.js'))};\n`);
const core = fs.existsSync(path.join(dir, 'three-core.js')) ? path.join(dir, 'three-core.js') : path.join(root, 'src', 'Three.Core.js');
// helmet's `three` is its three-core.js: the core, with AeTextureLoader as
// TextureLoader (GLTFLoader's images through sae's http.get).
const alias = core;
function bundle(entry, outfile, extra) {
  const args = [entry, '--bundle', '--format=iife', '--target=es2020', '--log-level=error', '--loader:.ts=ts',
    `--alias:three=${alias}`, `--outfile=${outfile}`, ...(extra || [])];
  execFileSync(esbuild, args, { stdio: 'inherit', cwd: root });
}
const inject = fs.existsSync(path.join(dir, 'dom.js')) ? [`--inject:${path.join(dir, 'dom.js')}`] : [];
const raw = out + '.raw';
bundle(path.join(work, 'index.ts'), raw, inject);

// Each module's top-level classes and functions, with the module they are in
// (esbuild writes `// <path>` before each module), and the routes' reference
// arrays (`__ae_refs_<n>`), whose functions the profiler must not wrap: a
// shell route's kernel checks that each is still the very function.
function instrument(src, entryMarker, tag) {
  const lines = src.split('\n');
  let mod = '?', at = -1;
  const classes = [], frees = [], refs = new Set();
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    let m = /^  \/\/ (\S+\.(?:js|ts))$/.exec(l);
    if (m) { mod = m[1]; if (entryMarker(mod)) { at = i; break; } continue; }
    m = /^  (?:var (\w+) = class\b|class (\w+)\b)/.exec(l);
    if (m) { classes.push([m[1] || m[2], mod]); continue; }
    m = /^  function (\w+)\(/.exec(l);
    if (m) { frees.push([m[1], mod]); continue; }
    m = /^  var (__ae_refs_\w+) = /.exec(l);
    if (m) refs.add(m[1]);
  }
  if (at < 0) throw new Error(`${demo}: no page module marker`);
  const norm = (p) => p.replace(/^(\.\.\/)+/, '').replace(/^.*?\b(src|examples|sae-port)\//, '$1/');
  const cls = classes.map(([n, mo]) => `[${JSON.stringify(n)}, ${JSON.stringify(norm(mo))}, typeof ${n} === "function" ? ${n} : null, (c) => { ${n} = c; }]`);
  const fr = frees.map(([n, mo]) => `[${JSON.stringify(n)}, ${JSON.stringify(norm(mo))}, typeof ${n} === "function" ? ${n} : null, (f) => { ${n} = f; }]`);
  const rf = [...refs].map((n) => `typeof ${n} !== "undefined" ? ${n} : []`);
  const call = `  __P.install(${JSON.stringify(tag)}, [${cls.join(',\n    ')}], [${fr.join(',\n    ')}], [${rf.join(', ')}]);`;
  lines.splice(at, 0, call);
  return lines.join('\n');
}
const isPage = (mo) => /(^|\/)index\.ts$/.test(mo) && mo.indexOf('entry-') >= 0;
fs.writeFileSync(out, instrument(fs.readFileSync(raw, 'utf8'), isPage, ''));
fs.unlinkSync(raw);
if (demo === 'spotlight') {
  const wout = out.replace(/\.js$/, '.worker.js');
  bundle(path.join(dir, 'ply-worker.js'), wout + '.raw', []);
  fs.writeFileSync(wout, instrument(fs.readFileSync(wout + '.raw', 'utf8'), (mo) => /ply-worker\.js$/.test(mo), 'w:'));
  fs.unlinkSync(wout + '.raw');
}
