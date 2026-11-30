<!-- SPDX-FileCopyrightText: 2026 Aether language developers and contributors -->
<!-- SPDX-License-Identifier: MIT -->
# index/

Append-only: one file per target hash, `index/<first two hex>/<hash>`,
naming each route made for that function, the commit that last held it
and its path:

```
route d69150c79fd6...  commit <sha>  path packs/github.com/mrdoob/three.js/src/math/Matrix4.js/multiplyMatrices
```

Routes leave HEAD when the package versions they serve are no longer in
use; their index entries stay, so `git archive <commit>:<path>` still
brings one back for an app pinned to an old release. Nothing in history is
ever rewritten.

Not populated yet: the prototype's four routes are all at HEAD. `accel build`
will read this when a manifest's route is not at HEAD.
