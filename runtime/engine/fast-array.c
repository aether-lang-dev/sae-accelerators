// SPDX-FileCopyrightText: 2026 Aether language developers and contributors
// SPDX-License-Identifier: MIT

/* ---- appended by sae-accelerators (runtime/engine/build-engine.sh) ---- */
/* A plain Array's own element storage, when it has one: quickjs-ng keeps a
 * dense Array whose elements are all ordinary writable data properties as
 * a C array of values (fast_array); defining an accessor, freezing,
 * sealing, a hole or a non-index key turns that off. True with *arrpp and
 * *countp set for such an Array (class Array, a subclass too), false for
 * anything else: a proxy, a typed array, arguments, a slow array.
 * Reading through it runs nothing a script wrote. */
JS_EXTERN bool JS_GetFastArray(JSContext *ctx, JSValueConst obj, JSValue **arrpp, uint32_t *countp)
{
    return js_get_fast_array(ctx, (JSValue)obj, arrpp, countp);
}

/* A typed array's own storage, without throwing (an exception can run
 * script code: Error.prepareStackTrace): true with *pp the first element,
 * *countp the length in elements, *typep its JSTypedArrayEnum and
 * *writablep 0 when the buffer is immutable; false for anything that is
 * not a typed array, or one whose buffer is detached, out of bounds or
 * shared (another thread could be writing it). DataView is not a typed
 * array here. Writing through it runs nothing a script wrote. */
JS_EXTERN bool JS_GetTypedArrayData(JSContext *ctx, JSValueConst obj, void **pp, uint32_t *countp,
                                    int *typep, int *writablep)
{
    (void)ctx;
    if (JS_VALUE_GET_TAG(obj) != JS_TAG_OBJECT) return false;
    JSObject *p = JS_VALUE_GET_OBJ(obj);
    if (!is_typed_array(p->class_id) || p->class_id == JS_CLASS_DATAVIEW) return false;
    if (typed_array_is_oob(p)) return false;
    JSArrayBuffer *abuf = p->u.typed_array->buffer->u.array_buffer;
    if (abuf->detached || abuf->shared || !abuf->data) return false;
    *pp = p->u.array.u.ptr;
    *countp = p->u.array.count;
    *typep = (int)(p->class_id - JS_CLASS_UINT8C_ARRAY);
    *writablep = abuf->immutable ? 0 : 1;
    return true;
}

/* An object's own data property, read straight from its shape when that
 * can be done without running anything: 1 with *out (a new reference) for
 * an ordinary data property, 0 when there is no such own property or it
 * is an accessor, -1 when the caller must ask the slow way
 * (JS_GetOwnProperty): an exotic object (an Array's index, a typed array,
 * a proxy is refused by the caller first), a module or global binding, a
 * lazily made built-in. Routes read every input this way: the slow way
 * builds a whole property descriptor, a fifth of a small kernel's call. */
JS_EXTERN int JS_GetOwnDataPropertyFast(JSContext *ctx, JSValueConst obj, JSAtom prop, JSValue *out)
{
    (void)ctx;
    if (JS_VALUE_GET_TAG(obj) != JS_TAG_OBJECT) return 0;
    JSObject *p = JS_VALUE_GET_OBJ(obj);
    JSProperty *pr;
    JSShapeProperty *prs = find_own_property(&pr, p, prop);
    if (prs) {
        int t = prs->flags & JS_PROP_TMASK;
        if (t == JS_PROP_NORMAL) { *out = js_dup(pr->u.value); return 1; }
        if (t == JS_PROP_GETSET) return 0;
        return -1;
    }
    return p->is_exotic ? -1 : 0;
}

/* The object on which a lookup of prop, the way a call finds a method,
 * stops: walking the prototype chain through ordinary objects only. 1
 * with *out (a new reference) the value of an ordinary data property, 0
 * when it is an accessor or nowhere on the chain, -1 when the caller must
 * walk the slow way (an exotic object or an unusual property on the way). */
JS_EXTERN int JS_LookupDataPropertyFast(JSContext *ctx, JSValueConst obj, JSAtom prop, JSValue *out)
{
    (void)ctx;
    if (JS_VALUE_GET_TAG(obj) != JS_TAG_OBJECT) return -1;
    JSObject *p = JS_VALUE_GET_OBJ(obj);
    for (int depth = 0; depth < 32 && p; depth++) {
        if (p->is_exotic) return -1;
        JSProperty *pr;
        JSShapeProperty *prs = find_own_property(&pr, p, prop);
        if (prs) {
            int t = prs->flags & JS_PROP_TMASK;
            if (t == JS_PROP_NORMAL) { *out = js_dup(pr->u.value); return 1; }
            if (t == JS_PROP_GETSET) return 0;
            return -1;
        }
        p = p->shape->proto;
    }
    return p ? -1 : 0;
}

/* Whether a string value is exactly these 8-bit characters, without
 * flattening or copying it: 1 yes, 0 no, -1 the caller must ask the slow
 * way (a rope). */
JS_EXTERN int JS_StringIsLatin1(JSValueConst v, const char *s, size_t n)
{
    if (JS_VALUE_GET_TAG(v) != JS_TAG_STRING) return -1;
    JSString *p = JS_VALUE_GET_STRING(v);
    if (p->len != n) return 0;
    if (p->is_wide_char) {
        const uint16_t *w = str16(p);
        for (size_t i = 0; i < n; i++) if (w[i] != (uint8_t)s[i]) return 0;
        return 1;
    }
    return memcmp(str8(p), s, n) == 0;
}

/* JS_GetOwnDataPropertyFast, and whether the property is writable: 1 with
 * *out and *writablep for an ordinary data property, 0 for none or an
 * accessor, -1 when the caller must ask the slow way. */
JS_EXTERN int JS_GetOwnWritableDataPropertyFast(JSContext *ctx, JSValueConst obj, JSAtom prop, JSValue *out,
                                                int *writablep)
{
    (void)ctx;
    if (JS_VALUE_GET_TAG(obj) != JS_TAG_OBJECT) return 0;
    JSObject *p = JS_VALUE_GET_OBJ(obj);
    JSProperty *pr;
    JSShapeProperty *prs = find_own_property(&pr, p, prop);
    if (prs) {
        int t = prs->flags & JS_PROP_TMASK;
        if (t == JS_PROP_NORMAL) {
            *out = js_dup(pr->u.value);
            *writablep = (prs->flags & JS_PROP_WRITABLE) != 0;
            return 1;
        }
        if (t == JS_PROP_GETSET) return 0;
        return -1;
    }
    return p->is_exotic ? -1 : 0;
}

/* Whether fn is a closure made from the function named `name` whose code
 * is in parent's own code: an ordinary bytecode function (not bound, not a
 * C function, not a proxy) whose bytecode is one of the functions parent's
 * bytecode creates (its constant pool), so it runs exactly that source.
 * parent must be an ordinary bytecode function too (a class is its
 * constructor's). 1 yes, 0 no. Reads nothing a script wrote. */
JS_EXTERN int JS_IsClosureOf(JSContext *ctx, JSValueConst fn, JSValueConst parent, JSAtom name)
{
    (void)ctx;
    if (JS_VALUE_GET_TAG(fn) != JS_TAG_OBJECT || JS_VALUE_GET_TAG(parent) != JS_TAG_OBJECT) return 0;
    JSObject *f = JS_VALUE_GET_OBJ(fn), *pp = JS_VALUE_GET_OBJ(parent);
    if (f->class_id != JS_CLASS_BYTECODE_FUNCTION || pp->class_id != JS_CLASS_BYTECODE_FUNCTION) return 0;
    JSFunctionBytecode *b = f->u.func.function_bytecode, *pb = pp->u.func.function_bytecode;
    if (!b || !pb || b->func_name != name) return 0;
    for (int i = 0; i < pb->cpool_count; i++)
        if (JS_VALUE_GET_TAG(pb->cpool[i]) == JS_TAG_FUNCTION_BYTECODE &&
            JS_VALUE_GET_PTR(pb->cpool[i]) == (void *)b) return 1;
    return 0;
}

/* The value closure fn's captured variable named var holds now: 1 with
 * *out (a new reference), 0 when fn is not an ordinary bytecode function,
 * captured no variable of that name, or it is not yet initialised. */
JS_EXTERN int JS_GetClosureVar(JSContext *ctx, JSValueConst fn, JSAtom var, JSValue *out)
{
    (void)ctx;
    if (JS_VALUE_GET_TAG(fn) != JS_TAG_OBJECT) return 0;
    JSObject *f = JS_VALUE_GET_OBJ(fn);
    if (f->class_id != JS_CLASS_BYTECODE_FUNCTION) return 0;
    JSFunctionBytecode *b = f->u.func.function_bytecode;
    if (!b || !f->u.func.var_refs) return 0;
    for (int i = 0; i < b->closure_var_count; i++) {
        if (b->closure_var[i].var_name != var) continue;
        JSVarRef *r = f->u.func.var_refs[i];
        if (!r || !r->pvalue) return 0;
        JSValue v = *r->pvalue;
        if (JS_VALUE_GET_TAG(v) == JS_TAG_UNINITIALIZED) return 0;
        *out = js_dup(v);
        return 1;
    }
    return 0;
}

/* Whether a global let, const or class of this name exists (it shadows the
 * global object's property for code that names it). */
JS_EXTERN int JS_GlobalLexicalHas(JSContext *ctx, JSAtom name)
{
    JSProperty *pr;
    return find_own_property(&pr, JS_VALUE_GET_OBJ(ctx->global_var_obj), name) != NULL;
}

/* 1 when a get of prop on obj, the way `obj.prop` reads it, finds nothing:
 * no own property of any kind on obj or along its prototype chain, every
 * object on it ordinary (not exotic, not a proxy). 0 otherwise. */
JS_EXTERN int JS_LookupAbsentFast(JSContext *ctx, JSValueConst obj, JSAtom prop)
{
    (void)ctx;
    if (JS_VALUE_GET_TAG(obj) != JS_TAG_OBJECT) return 0;
    JSObject *p = JS_VALUE_GET_OBJ(obj);
    for (int depth = 0; depth < 32 && p; depth++) {
        if (p->is_exotic || p->class_id == JS_CLASS_PROXY) return 0;
        JSProperty *pr;
        if (find_own_property(&pr, p, prop)) return 0;
        p = p->shape->proto;
    }
    return p ? 0 : 1;
}
