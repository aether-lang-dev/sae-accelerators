#!/bin/sh
# SPDX-FileCopyrightText: 2026 Aether language developers and contributors
# SPDX-License-Identifier: MIT
# The content hash does what docs/design.md says: formatting, comments and a
# literal's spelling do not change it; the code, and a module-level helper
# it uses, do. Each case is a copy of three's Vector3.js changed one way.
#   tools/test_hash.sh        (after ae build tools/accel.ae -o target/accel)
set -eu
cd "$(dirname "$0")/.."
src='fixtures/github.com/mrdoob/three.js@r187/src/math/Vector3.js'
t=target/hash-test
mkdir -p $t
h() { target/accel hash "$1" | grep "\"$2\"" | sed 's/.*"hash":"\([0-9a-f]*\)".*/\1/'; }
fails=0
same() { if [ "$(h $2 $3)" = "$(h $src $3)" ]; then echo "ok   $1"; else echo "FAIL $1 (should keep $3's hash)"; fails=$((fails+1)); fi; }
diff_() { if [ "$(h $2 $3)" != "$(h $src $3)" ]; then echo "ok   $1"; else echo "FAIL $1 (should change $3's hash)"; fails=$((fails+1)); fi; }

# Whitespace and comments.
sed 's/^\t\t/  /; s/ ( / (/g' $src > $t/ws.js
same "reindented, spaces inside parentheses removed" $t/ws.js Vector3.applyMatrix4
awk '{print} /applyMatrix4\( m \) \{/{print "\t\t// a comment\n\t\t/* and another */"}' $src > $t/comment.js
same "comments added in the body" $t/comment.js Vector3.applyMatrix4
# A literal's spelling: 1 written as 0x1.
perl -pe "s#const w = 1 / #const w = 0x1 / #" $src > $t/lit0.js
cp $src $t/lit1.js
if cmp -s $t/lit0.js $src; then echo "FAIL the 0x1 copy is unchanged"; fails=$((fails+1)); fi
if [ "$(h $t/lit0.js Vector3.applyMatrix4)" = "$(h $t/lit1.js Vector3.applyMatrix4)" ]; then echo "ok   0x1 and 1 hash alike"; else echo "FAIL 0x1 and 1 differ"; fails=$((fails+1)); fi
# The code itself.
perl -pe 's/const w = 1 \/ \( e\[ 3 \] \* x/const w = 1 \/ ( e[ 7 ] * x/' $src > $t/code.js
diff_ "one index changed in the body" $t/code.js Vector3.applyMatrix4
# A module-level helper a method uses: applyEuler calls _quaternion.
perl -pe 's/^const _quaternion = \/\*\@__PURE__\*\/ new Quaternion\(\);/const _quaternion = \/*\@__PURE__*\/ new Quaternion( 0, 0, 0, 2 );/' $src > $t/helper.js
diff_ "a module-level binding the method uses changed" $t/helper.js Vector3.applyEuler
same "...while a method not using it keeps its hash" $t/helper.js Vector3.applyMatrix4
# An import it uses, renamed at the source.
perl -pe "s#from './MathUtils.js'#from './MathUtils2.js'#" $src > $t/import.js
diff_ "an imported name's module changed (clamp, via clampLength)" $t/import.js Vector3.clampLength
# A function its constructor makes (`this.<name> = function`, a closure, as
# three.js's MarchingCubes makes its methods): named <Class>.this.<name>,
# hashed with the constructor around it.
cat > $t/ctor.js <<'JS'
const table = [ 1, 2, 3 ];
class Field {
	constructor( n ) {
		let count = 0;
		const scope = this;
		function cell( i ) { return table[ i % 3 ] * scope.k; }
		this.k = n;
		this.fill = function ( a ) { for ( let i = 0; i < a.length; i ++ ) a[ i ] = cell( i ); count = a.length; };
		this.reset = function () { count = 0; };
	}
}
export { Field };
JS
cmp_() { if [ "$(h $2 $3)" = "$(h $t/ctor.js $3)" ]; then r=same; else r=changed; fi
  if [ "$r" = "$4" ]; then echo "ok   $1"; else echo "FAIL $1 ($3's hash $r)"; fails=$((fails+1)); fi; }
if [ -n "$(h $t/ctor.js Field.this.fill)" ] && target/accel hash $t/ctor.js | grep -q '"name":"Field.this.fill".*"routable":true'; then echo "ok   Field.this.fill listed, routable"; else echo "FAIL Field.this.fill not listed"; fails=$((fails+1)); fi
sed 's/a\[ i \] = cell( i );/a[ i ] = cell( i + 1 );/' $t/ctor.js > $t/ctor-body.js
cmp_ "a constructor-made function's body changed" $t/ctor-body.js Field.this.fill changed
sed 's/return table\[ i % 3 \] \* scope.k;/return table[ i % 3 ] + scope.k;/' $t/ctor.js > $t/ctor-helper.js
cmp_ "a closure it calls changed (in the constructor)" $t/ctor-helper.js Field.this.fill changed
cmp_ "...which changes its sibling's too (the same constructor)" $t/ctor-helper.js Field.this.reset changed
sed 's/^const table = \[ 1, 2, 3 \];/const table = [ 1, 2, 4 ];/' $t/ctor.js > $t/ctor-table.js
cmp_ "a module-level binding the constructor uses changed" $t/ctor-table.js Field.this.fill changed
awk '{print} /this.fill = function/{print "\t\t// a comment"}' $t/ctor.js | sed 's/^\t\t/    /' > $t/ctor-ws.js
cmp_ "reindented, a comment added in the constructor" $t/ctor-ws.js Field.this.fill same
echo "$fails failure(s)"
[ $fails -eq 0 ]
