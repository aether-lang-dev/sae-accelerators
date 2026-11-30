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
