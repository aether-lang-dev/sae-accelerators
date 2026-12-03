// SPDX-FileCopyrightText: 2026 Aether language developers and contributors
// SPDX-License-Identifier: MIT
// sae-accelerators' source side: content hashes of functions, and marking.
// Runs on sae's engine (QuickJS) with acorn (third_party/acorn) loaded
// first; the host gives __sha256(text) -> hex. tools/accel.ae drives it.
//
// A function's hash is the SHA-256 of its canonical syntax tree (acorn's
// ESTree with positions and raw spellings dropped, keys sorted: so
// whitespace, comments and `0x10` versus `16` do not count, and anything
// else does) followed by the hashes of the module-level bindings it names,
// recursively (a Merkle hash: change a helper the function calls and the
// function's hash changes too). A name it uses that the module imports
// counts as "import <source> <name>": the imported module's content is not
// in the hash yet (docs/design.md, "What the hash covers").
//
// Names are over-approximated on purpose: every identifier the function
// writes that is also a module-level binding is a dependency, even where a
// local shadows it. That can only make a hash change more often, never let
// a changed function keep its route.
"use strict";
var accelTool = (function () {
  const DROP = new Set(["start", "end", "loc", "range", "raw"]);

  function canon(node) {
    if (node === null || node === undefined) return "null";
    if (typeof node !== "object") return JSON.stringify(node);
    if (Array.isArray(node)) return "[" + node.map(canon).join(",") + "]";
    if (node instanceof RegExp) return JSON.stringify(String(node));
    const keys = Object.keys(node).filter((k) => !DROP.has(k)).sort();
    // A literal's value: a bigint or regex literal has its own field.
    return "{" + keys.map((k) => JSON.stringify(k) + ":" +
      (k === "value" && (node.regex || node.bigint) ? "null" : canon(node[k]))).join(",") + "}";
  }

  function children(node, f) {
    for (const k of Object.keys(node)) {
      if (DROP.has(k)) continue;
      const v = node[k];
      if (Array.isArray(v)) { for (const c of v) if (c && typeof c.type === "string") f(c, node, k); }
      else if (v && typeof v.type === "string") f(v, node, k);
    }
  }

  function walk(node, f, parent, key) {
    if (f(node, parent, key) === false) return;
    children(node, (c, p, k) => walk(c, f, p, k));
  }

  // Identifiers used as names, not as a property key or member name.
  function namesUsed(node) {
    const out = new Set();
    walk(node, (n, p, k) => {
      if (n.type !== "Identifier") return;
      if (p && p.type === "MemberExpression" && k === "property" && !p.computed) return;
      if (p && (p.type === "Property" || p.type === "MethodDefinition" || p.type === "PropertyDefinition") &&
          k === "key" && !p.computed) return;
      out.add(n.name);
    });
    return out;
  }

  function parse(src) {
    return acorn.parse(src, { ecmaVersion: "latest", sourceType: "module", allowHashBang: true });
  }

  // The module's top-level bindings: name -> {node} or {import: "src name"}.
  function bindings(prog) {
    const b = new Map();
    const declared = (decl) => {
      if (!decl) return;
      if (decl.type === "FunctionDeclaration" || decl.type === "ClassDeclaration") {
        if (decl.id) b.set(decl.id.name, { node: decl });
      } else if (decl.type === "VariableDeclaration") {
        for (const d of decl.declarations) for (const name of patternNames(d.id)) b.set(name, { node: d });
      }
    };
    for (const s of prog.body) {
      if (s.type === "ImportDeclaration") {
        for (const sp of s.specifiers) {
          const imported = sp.type === "ImportDefaultSpecifier" ? "default" :
            sp.type === "ImportNamespaceSpecifier" ? "*" : (sp.imported.name || sp.imported.value);
          b.set(sp.local.name, { import: s.source.value + " " + imported });
        }
      } else if (s.type === "ExportNamedDeclaration" || s.type === "ExportDefaultDeclaration") {
        declared(s.declaration);
      } else declared(s);
    }
    return b;
  }

  function patternNames(p) {
    const out = [];
    walk(p, (n, parent, k) => {
      if (n.type === "Identifier" && !(parent && parent.type === "Property" && k === "key" && !parent.computed) &&
          !(parent && parent.type === "AssignmentPattern" && k === "right")) out.push(n.name);
      if (n.type === "AssignmentPattern") { walk(n.left, (m) => { if (m.type === "Identifier") out.push(m.name); }); return false; }
    });
    return out;
  }

  function hasher(binds) {
    const memo = new Map(), busy = new Set();
    function bindingHash(name) {
      if (memo.has(name)) return memo.get(name);
      const b = binds.get(name);
      if (b.import) { const h = __sha256("import " + b.import); memo.set(name, h); return h; }
      if (busy.has(name)) return "cycle:" + name;   // a back edge: the binding is already being hashed
      busy.add(name);
      const h = nodeHash(b.node);
      busy.delete(name);
      memo.set(name, h);
      return h;
    }
    function nodeHash(node, self) {
      const deps = [...namesUsed(node)].filter((n) => binds.has(n) && n !== self).sort();
      return __sha256(canon(node) + "\n" + deps.map((d) => d + "=" + bindingHash(d)).join("\n"));
    }
    return { nodeHash, bindingHash };
  }

  // Why a function cannot be marked, or "" when it can: a plain function or
  // method the marker can hoist, whose body keeps its meaning when it runs
  // as a separate function called with the same this and arguments.
  function unroutable(fn) {
    if (fn.async) return "async";
    if (fn.generator) return "generator";
    for (const p of fn.params) if (p.type !== "Identifier") return "a parameter that is not a plain name";
    let why = "";
    walk(fn.body, (n) => {
      if (why) return false;
      if (n.type === "Identifier" && n.name === "arguments") why = "uses arguments";
      else if (n.type === "Super") why = "uses super";
      else if (n.type === "MetaProperty") why = "uses new.target or import.meta";
      // Nested functions have their own this/arguments; not a reason to refuse.
    });
    return why;
  }

  // Every function the marker could find: top-level function declarations
  // and the methods of top-level classes.
  function functions(src) {
    const prog = parse(src);
    const binds = bindings(prog);
    const h = hasher(binds);
    const out = [];
    const topDecl = (s) => (s.type === "ExportNamedDeclaration" || s.type === "ExportDefaultDeclaration") ? s.declaration : s;
    for (const s0 of prog.body) {
      const s = topDecl(s0);
      if (!s) continue;
      if (s.type === "FunctionDeclaration" && s.id) {
        out.push({ name: s.id.name, node: s, fn: s, hash: h.nodeHash(s, s.id.name), why: unroutable(s) });
      } else if (s.type === "ClassDeclaration" && s.id) {
        for (const m of s.body.body) {
          if (m.type !== "MethodDefinition" || m.computed || m.key.type !== "Identifier") continue;
          const name = s.id.name + (m.static ? ".static." : ".") + m.key.name;
          let why = m.kind === "method" ? unroutable(m.value) : m.kind;
          const ctorHash = h.nodeHash(m.value);
          out.push({ name, node: m, fn: m.value, hash: ctorHash, why });
          if (m.kind !== "constructor") continue;
          // Functions a constructor makes, each as a statement of its own
          // body: `this.<name> = function (...) {...}` (three.js's
          // MarchingCubes makes its methods so, closures over its scope).
          // Named <Class>.this.<name>. A closure means what its
          // constructor's scope gives it, so its hash is its own and the
          // constructor's: any change around it skips its route. Marked
          // only as a shell route: its body replaced in place, where the
          // closure's variables are still in scope (a plain route's
          // fallback could not be hoisted out of it).
          for (const st of m.value.body.body) {
            const e = st.type === "ExpressionStatement" ? st.expression : null;
            if (!e || e.type !== "AssignmentExpression" || e.operator !== "=" || e.right.type !== "FunctionExpression") continue;
            const l = e.left;
            if (l.type !== "MemberExpression" || l.computed || l.object.type !== "ThisExpression" || l.property.type !== "Identifier") continue;
            out.push({ name: s.id.name + ".this." + l.property.name, node: st, fn: e.right, closure: true,
              hash: __sha256("closure\n" + h.nodeHash(e.right) + "\nin " + ctorHash), why: unroutable(e.right) });
          }
        }
      }
    }
    return { prog, out };
  }

  function list(src) {
    return functions(src).out.map((f) => ({ name: f.name, hash: f.hash, routable: f.why === "", why: f.why,
      params: f.fn.params.map((p) => p.name || "") }));
  }

  // marks: [{name, hash, index}] or, for a shell route, [{name, hash,
  // shell, refsVar, refs}]. A plain route's function becomes a stub calling
  // __ae_route(index, this, fallback, ...params); its original body moves,
  // unchanged, into the fallback, a function declaration at the end of the
  // module. A shell route's function body becomes the pack's shell (its
  // own JavaScript, the hot loop guarded by __ae_kernel), and the
  // references it checks methods against are captured once, when the
  // module has loaded, in `var <refsVar> = [<refs>]` at its end (a var, so
  // a call before then sees undefined and every kernel declines).
  // Returns {text, marked, missed}.
  function mark(src, marks) {
    const { prog, out } = functions(src);
    const edits = [], tail = [], marked = [], missed = [], imports = new Map();
    for (const m of marks) {
      const f = out.find((x) => x.name === m.name);
      if (!f) { missed.push(m.name + ": not in this module"); continue; }
      if (f.hash !== m.hash) { missed.push(m.name + ": hash " + f.hash.slice(0, 12) + ", the route's " + m.hash.slice(0, 12)); continue; }
      if (f.why) { missed.push(m.name + ": " + f.why); continue; }
      if (f.closure && m.shell === undefined) { missed.push(m.name + ": a function its constructor makes is marked only as a shell route"); continue; }
      const params = f.fn.params.map((p) => p.name);
      if (m.shell !== undefined) {
        edits.push({ start: f.fn.body.start, end: f.fn.body.end, text: "{\n" + m.shell + "\n}" });
        tail.push("var " + m.refsVar + " = [" + m.refs.join(", ") + "];");
        for (const [name, from] of m.imports || []) {
          if (!/^[A-Za-z_$][\w$]*$/.test(name) || typeof from !== "string" || !/^\.\.?\//.test(from)) { missed.push(m.name + ": refimport " + name + " " + from + ": a name and a relative path"); continue; }
          const was = imports.get(name);
          if (was !== undefined && was !== from) { missed.push(m.name + ": refimport " + name + " from two paths"); continue; }
          imports.set(name, from);
        }
        marked.push(m.name);
        continue;
      }
      const fb = "__ae_fallback_" + m.index;
      edits.push({ start: f.fn.body.start, end: f.fn.body.end,
        text: "{ return __ae_route(" + m.index + ", this, " + fb + (params.length ? ", " + params.join(", ") : "") + "); }" });
      tail.push("function " + fb + "(" + params.join(", ") + ") " + src.slice(f.fn.body.start, f.fn.body.end));
      marked.push(m.name);
    }
    if (!marked.length) return { text: src, marked, missed };
    edits.sort((a, b) => b.start - a.start);
    let text = src;
    for (const e of edits) text = text.slice(0, e.start) + e.text + text.slice(e.end);
    // Without sae (Node, a browser, a test) every route is its fallback.
    // It goes after a hashbang and the directive prologue ("use strict"),
    // which must stay first; edits only follow it, so its offset holds.
    const head = "const __ae_route = globalThis.__ae_route || function (i, t, f, ...a) { return f.apply(t, a); };\n" +
      "const __ae_kernel = globalThis.__ae_kernel || function () { return false; };\n";
    let at = src.startsWith("#!") ? src.indexOf("\n") + 1 : 0;
    for (const st of prog.body) { if (st.type === "ExpressionStatement" && st.directive !== undefined) at = st.end; else break; }
    const sep = at > 0 ? "\n" : "";
    // A shell's refimports, after the module's own imports (so that the
    // order its imports are evaluated in is unchanged), as names of their
    // own: __ae_import_<Name>.
    if (imports.size) {
      let after = -1;
      for (const st of prog.body) if (st.type === "ImportDeclaration") after = st.end;
      if (after < 0) after = at;
      // Every edit is in a function body, after the module's imports.
      const decl = [...imports].map(([name, from]) => "import { " + name + " as __ae_import_" + name + " } from " + JSON.stringify(from) + ";").join("\n");
      text = text.slice(0, after) + "\n" + decl + text.slice(after);
    }
    text = text.slice(0, at) + sep + head + text.slice(at) +
      "\n\n// sae-accelerators: the original bodies of the marked functions, and the\n// references shell routes check methods against.\n" + tail.join("\n") + "\n";
    return { text, marked, missed };
  }

  // ---- templates: statements with their names taken out ----------------
  //
  // A loop's template is its syntax tree with every name the code declares
  // (a parameter, a local, a module binding) replaced by a slot, v001,
  // v002, ..., numbered by first appearance in the source; names it does
  // not declare (Math, undefined: globals) stay, since they are part of
  // what the loop means. Two loops whose templates hash alike do the same
  // thing to whatever their slots hold, so one kernel serves both.

  // The names a function declares: parameters, and var/let/const/function
  // and class names anywhere in its body (not in nested functions).
  function declaredIn(fn) {
    const out = new Set();
    for (const p of fn.params) for (const n of patternNames(p)) out.add(n);
    walk(fn.body, (n) => {
      if (n !== fn.body && /Function/.test(n.type)) {
        if (n.type === "FunctionDeclaration" && n.id) out.add(n.id.name);
        return false;
      }
      if (n.type === "VariableDeclarator") for (const name of patternNames(n.id)) out.add(name);
      if (n.type === "ClassDeclaration" && n.id) out.add(n.id.name);
    });
    return out;
  }

  // Identifier nodes that are names (not property keys), in source order.
  function nameNodes(node) {
    const out = [];
    walk(node, (n, p, k) => {
      if (n.type !== "Identifier") return;
      if (p && p.type === "MemberExpression" && k === "property" && !p.computed) return;
      if (p && (p.type === "Property" || p.type === "MethodDefinition" || p.type === "PropertyDefinition") &&
          k === "key" && !p.computed) return;
      out.push(n);
    });
    return out.sort((a, b) => a.start - b.start);
  }

  function slotName(i) { return "v" + String(i + 1).padStart(3, "0"); }

  // The template of one statement: {hash, text, slots: [name...], kinds:
  // [how each slot's name is declared: param, var, let, const, module,
  // inner (declared inside the statement by let/const)]}.
  function template(src, stmt, declared, fn, binds) {
    const ids = nameNodes(stmt);
    const slotOf = new Map();
    for (const id of ids) {
      if (!declared.has(id.name) && !binds.has(id.name)) continue;   // a global: stays
      if (!slotOf.has(id.name)) slotOf.set(id.name, slotName(slotOf.size));
    }
    // Canonical: a deep copy with slot names in place of the names.
    const renamed = JSON.parse(JSON.stringify(stmt, (k, v) => (k === "loc" ? undefined : v)));
    walk(renamed, (n, p, k) => {
      if (n.type !== "Identifier") return;
      if (p && p.type === "MemberExpression" && k === "property" && !p.computed) return;
      if (p && (p.type === "Property" || p.type === "MethodDefinition") && k === "key" && !p.computed) return;
      if (slotOf.has(n.name)) n.name = slotOf.get(n.name);
    });
    // Readable text: the source with the names replaced, whitespace kept.
    let text = "", at = stmt.start;
    for (const id of ids) {
      if (!slotOf.has(id.name)) continue;
      text += src.slice(at, id.start) + slotOf.get(id.name);
      at = id.end;
    }
    text += src.slice(at, stmt.end);
    // How each slot is declared, which decides whether a site may pass it
    // in and assign it back outside the statement.
    const inner = new Set();
    walk(stmt, (n) => {
      if (/Function/.test(n.type)) return false;
      if (n.type === "VariableDeclaration" && n.kind !== "var")
        for (const d of n.declarations) for (const nm of patternNames(d.id)) inner.add(nm);
    });
    const constNames = new Set();
    walk(fn.body, (n) => {
      if (n !== fn.body && /Function/.test(n.type)) return false;
      if (n.type === "VariableDeclaration" && n.kind === "const")
        for (const d of n.declarations) for (const nm of patternNames(d.id)) constNames.add(nm);
    });
    const slots = [...slotOf.keys()];
    const kinds = slots.map((nm) => inner.has(nm) ? "inner" : constNames.has(nm) ? "const" :
      declared.has(nm) ? "local" : "module");
    return { hash: __sha256("template\n" + canon(renamed)), text, slots, kinds };
  }

  // Every loop in the module's functions (top-level functions, methods of
  // top-level classes, and functions nested in them), with its template.
  function loops(src) {
    const prog = parse(src);
    const binds = bindings(prog);
    const out = [];
    const visitFn = (fn, name) => {
      const declared = declaredIn(fn);
      let k = 0;
      walk(fn.body, (n) => {
        if (n !== fn.body && /Function/.test(n.type)) {
          visitFn(n, name + "/" + (n.id ? n.id.name : "fn@" + n.start));
          return false;
        }
        if (n.type === "ForStatement" || n.type === "WhileStatement" || n.type === "DoWhileStatement") {
          const t = template(src, n, declared, fn, binds);
          out.push(Object.assign({ fn: name, loop: k++, start: n.start, end: n.end }, t));
        }
      });
    };
    walk(prog, (n) => {
      if (/Function/.test(n.type)) { visitFn(n, n.id ? n.id.name : "fn@" + n.start); return false; }
      if (n.type === "MethodDefinition" && n.key && n.key.type === "Identifier") {
        visitFn(n.value, "method " + n.key.name); return false;
      }
    });
    return out;
  }

  // Wraps each loop of `sites` ([{start, end, index, args: [slot value
  // expression or "undefined"], outs: [[out index, name]...], outVar}]) as
  //   if (__ae_kernel(index, outVar, ...args)) { name = outVar[k]; ... } else <the loop>
  // Edits are applied from the end, so offsets hold; a site inside another
  // edit is left alone (reported as missed).
  function markLoops(src, sites, outVar) {
    const edits = sites.slice().sort((a, b) => b.start - a.start);
    const missed = [];
    let text = src, lastStart = Infinity;
    for (const e of edits) {
      if (e.end > lastStart) { missed.push("loop at " + e.start + ": inside another"); continue; }
      const back = e.outs.map(([k, nm]) => nm + " = " + outVar + "[" + k + "];").join(" ");
      const call = "if (__ae_kernel(" + e.index + ", " + outVar + (e.args.length ? ", " + e.args.join(", ") : "") +
        ")) { " + back + " } else ";
      text = text.slice(0, e.start) + call + text.slice(e.start, e.end) + text.slice(e.end);
      lastStart = e.start;
    }
    return { text, missed };
  }

  // Applies templates to a module's loops. temps: {hash: {index, outs:
  // [slot names the kernel writes back, in order]}}. The prelude goes in
  // if marking did not already put it there, and the out array at the end.
  // Returns {text, applied: [{fn, loop, hash, slots}], missed: [why]}.
  function applyTemplates(src, temps, outVar) {
    const found = loops(src).filter((l) => temps[l.hash]);
    const sites = [], applied = [], missed = [];
    for (const l of found) {
      const t = temps[l.hash];
      const args = l.slots.map((nm, i) => l.kinds[i] === "inner" ? "undefined" : nm);
      const outs = [];
      let bad = "";
      t.outs.forEach((v, k) => {
        const i = parseInt(v.slice(1), 10) - 1;
        if (l.kinds[i] !== "local") bad = "it would assign " + l.slots[i] + ", which is " + l.kinds[i];
        else outs.push([k, l.slots[i]]);
      });
      if (bad) { missed.push(l.fn + " loop " + l.loop + ": " + bad); continue; }
      sites.push({ start: l.start, end: l.end, index: t.index, args, outs });
      applied.push({ fn: l.fn, loop: l.loop, hash: l.hash, slots: l.slots });
    }
    if (!sites.length) return { text: src, applied, missed };
    const r = markLoops(src, sites, outVar);
    let text = r.text;
    if (text.indexOf("const __ae_kernel = ") < 0) {
      const prog = parse(text);
      let at = text.startsWith("#!") ? text.indexOf("\n") + 1 : 0;
      for (const st of prog.body) { if (st.type === "ExpressionStatement" && st.directive !== undefined) at = st.end; else break; }
      const head = "const __ae_kernel = globalThis.__ae_kernel || function () { return false; };\n";
      text = text.slice(0, at) + (at > 0 ? "\n" : "") + head + text.slice(at);
    }
    text += "\n// sae-accelerators: where template kernels leave the values a loop assigns.\nvar " + outVar + " = new Float64Array(16);\n";
    return { text, applied, missed: missed.concat(r.missed) };
  }

  // ---- what a kernel may be ---------------------------------------------
  //
  // A kernel or route (Aether) is checked before it is compiled, and every
  // function in it is then sealed: it may reach only the io facade, the
  // allowed standard modules, and its own file's names. The scan refuses
  // what a seal cannot express; the seal, enforced by the compiler, catches
  // what a text scan could miss (an aliased import, a name taken as a
  // value). Returns {text, problems: [why...]}.
  const KERNEL_IMPORTS = { "io": "io", "std.math": "math" };
  function prepareKernel(src) {
    const problems = [];
    const lines = src.split("\n");
    const code = lines.map((l) => {
      // Code only: strings and // comments out of the way.
      let t = l.replace(/"(?:[^"\\]|\\.)*"/g, '""');
      const c = t.indexOf("//");
      return c >= 0 ? t.slice(0, c) : t;
    });
    const allowed = new Set();
    code.forEach((l, i) => {
      const at = "line " + (i + 1) + ": ";
      const imp = /^\s*import\s+(.+?)\s*$/.exec(l);
      if (imp) {
        if (KERNEL_IMPORTS[imp[1]]) allowed.add(KERNEL_IMPORTS[imp[1]]);
        else problems.push(at + "imports " + imp[1] + " (a kernel may import only " + Object.keys(KERNEL_IMPORTS).join(", ") + ")");
        return;
      }
      if (/@\w+/.test(l)) problems.push(at + "an annotation (" + /@\w+/.exec(l)[0] + "): C bindings belong in the io facade");
      if (/\bextern\b/.test(l)) problems.push(at + "declares an extern: a C function belongs in the io facade");
      if (/\bptr\b/.test(l)) problems.push(at + "names ptr: a kernel reaches memory only through io");
      if (/\bmem\./.test(l)) problems.push(at + "uses std.mem");
      if (/\bas\s+io\./.test(l)) problems.push(at + "casts to an io type");
      if (/\b(actor|spawn|send|receive)\b/.test(l)) problems.push(at + "uses actors: a kernel only computes");
      if (/^\s*(type|struct)\b/.test(l)) problems.push(at + "declares a type");
    });
    if (!allowed.has("io")) problems.push("does not import io");
    if (!/SPDX-License-Identifier:\s*\S/.test(lines.slice(0, 12).join("\n")))
      problems.push("no SPDX-License-Identifier in its first lines (every source declares its licence: README, Licensing)");
    // The file's own names: top-level functions and constants.
    const own = [];
    code.forEach((l) => {
      let m = /^([A-Za-z_]\w*)\s*\(/.exec(l);
      if (m && /\{/.test(l)) own.push(m[1]);
      m = /^const\s+([A-Za-z_]\w*)/.exec(l);
      if (m) own.push(m[1]);
    });
    const seal = "seal except " + [...allowed, ...own].join(", ");
    // Each top-level function's body opens with the seal.
    const out = lines.map((l, i) => {
      const m = /^([A-Za-z_]\w*)\s*\(.*\{/.exec(code[i]);
      if (!m) return l;
      const b = l.indexOf("{", l.indexOf(")"));
      return l.slice(0, b + 1) + " " + seal + ";" + l.slice(b + 1);
    });
    return { text: out.join("\n"), problems };
  }

  // ---- orig.js ------------------------------------------------------------
  //
  // A pack's orig.js is the upstream function as written (a method inside
  // its class, `class C { m() {...} }`, or the function declaration), for
  // review beside aot.ae; origOf writes it. sameAsOrig checks it is still
  // exactly the function the package has: the same syntax tree (positions,
  // spellings, comments and whitespace aside). A template's orig.js is its
  // loop with the slots as names (v001...); templateHashOf hashes it as a
  // template, which must give the hash the template is named by.
  function origOf(src, name) {
    const f = functions(src).out.find((x) => x.name === name);
    if (!f) return "";
    const dot = name.indexOf(".");
    if (dot < 0) return src.slice(f.node.start, f.node.end) + "\n";
    // Indent as the method was, inside a bare class of the same name.
    const lineStart = src.lastIndexOf("\n", f.node.start) + 1;
    // A function a constructor makes: its statement, inside a bare
    // constructor of a bare class.
    if (f.closure) return "class " + name.slice(0, dot) + " {\n\n\tconstructor() {\n\n" + src.slice(lineStart, f.node.end) + "\n\n\t}\n\n}\n";
    return "class " + name.slice(0, dot) + " {\n\n" + src.slice(lineStart, f.node.end) + "\n\n}\n";
  }
  function sameAsOrig(src, orig, name) {
    const a = functions(src).out.find((x) => x.name === name);
    const b = functions(orig).out.find((x) => x.name === name);
    if (!a || !b) return false;
    return canon(a.node) === canon(b.node);
  }
  function templateHashOf(text) {
    const prog = parse(text);
    const st = prog.body.find((n) => /Statement$/.test(n.type) && n.type !== "EmptyStatement");
    if (!st) return "";
    // Its names are already the slots, and undeclared here, so they stay
    // as they are: what renaming makes of a site's loop.
    return __sha256("template\n" + canon(JSON.parse(JSON.stringify(st, (k, v) => (k === "loc" ? undefined : v)))));
  }

  return { list, mark, canon, loops, markLoops, applyTemplates, prepareKernel, origOf, sameAsOrig, templateHashOf };
})();
