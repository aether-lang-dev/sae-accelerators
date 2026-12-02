// SPDX-FileCopyrightText: 2026 Aether language developers and contributors
// SPDX-License-Identifier: MIT
/* sae-accelerators: the route dispatcher, __ae_route.
 *
 * A marked function's body is replaced by
 *     return __ae_route(<index>, this, <fallback>, a, b, ...);
 * where <fallback> is the original function, hoisted by the marker. This
 * file is the engine-owned half of a route: it reads the route's inputs
 * from the JavaScript values the way its spec says, checks every
 * assumption the spec states BEFORE anything a script could observe,
 * hands plain doubles to the route (Aether, through one function the host
 * installs), and writes the route's outputs back. When an assumption does
 * not hold, or the route itself declines, it calls the fallback with the
 * same `this` and arguments: the original JavaScript, as if nothing had
 * happened. Nothing before that point can be seen by a script (no getter,
 * no setter, no proxy trap is run; only own data properties are read), so
 * falling back is always clean.
 *
 * The spec (one per route, given at install: the `spec` lines of its meta.txt):
 *     params a b                 the function's parameters, in order
 *     in  a.elements f64x16      an own data property of a parameter (or
 *                                this) holding a fast Array (dense, every
 *                                element an ordinary data property) of at
 *                                least 16 elements, each a Number: read
 *                                into the route's input
 *     in  s num                  a parameter that is a Number
 *     in  q._x num               an own data property of a parameter (or
 *                                this) that is a Number
 *     out this.elements f64x16   an own data property holding a fast Array
 *                                of at least 16 elements: the route's
 *                                output is written there
 *     ret this | undefined | f64 what the call returns (f64: the next output)
 * A path may go deeper (a.b.c.d, up to four names): each step an own data
 * property, read the same way.
 * Inputs are laid out in `in` order in one double array, outputs in `out`
 * order (then the f64 return) in another.
 *
 * The JS engine is contrib.quickjs's, compiled from its amalgamation in the
 * same program; quickjs.h is a copy of that amalgamation's header
 * (runtime/gen-header.sh), so the two always agree.
 *
 * STAND-IN: contrib.quickjs has no way to register a raw C function or to
 * reach the JSContext, so accel_install reads the context from the head of
 * contrib.quickjs's private AeQjs struct (its first two fields, rt and
 * ctx). docs/route-abi.md, "What contrib.quickjs should grow", is the
 * change that retires this.
 */
#include "quickjs.h"
#include "io/accel_io.h"
#include <stdint.h>
#include <stdlib.h>
#include <string.h>

typedef struct { JSRuntime *rt; JSContext *ctx; } AeQjsHead;   /* STAND-IN, see above */
typedef int (*AccelCall)(int idx, double *in, double *out);      /* every route's one entry */

extern const char *aether_string_data(const void *s);
extern size_t aether_string_length(const void *s);

enum { OP_IN = 1, OP_OUT = 2,
       /* a kernel's lines (a spec whose first line is `kernel`) */
       OP_SAME = 3, OP_FALSE = 4, OP_INT = 5, OP_NUM = 6, OP_TA = 7, OP_NUMARR = 8, OP_DISTINCT = 9, OP_ENUM = 10,
       OP_WRITABLE = 11, OP_GLOBAL = 12, OP_CLOSURE = 13, OP_ABSENT = 14, OP_OBJARR = 15 };
#define MAX_ENUM 8
enum { EN_STR = 0, EN_UNDEFINED = 1, EN_TRUE = 2, EN_FALSE = 3, EN_NULL = 4 };
enum { K_F64S = 1, K_NUM = 2 };
/* OP_TA's element types: a bit per JSTypedArrayEnum it accepts */
#define TA_BIT(t) (1u << (t))
enum { RET_UNDEFINED = 0, RET_THIS = 1, RET_F64 = 2 };

#define MAX_PATH 4
#define MAX_PATHS 8

/* A value a spec line names: this or a parameter, then up to MAX_PATH
 * steps, each an own data property (a name) or an element of a fast Array
 * (`[n]`, a parameter holding a whole Number: `colors[ci].r`). */
typedef struct {
    int base;               /* -1 = this, else the parameter's index */
    JSAtom path[MAX_PATH];  /* a step's name (JS_ATOM_NULL for an index step) */
    int idx[MAX_PATH];      /* an index step's parameter, else -1 */
    int npath;              /* 0: the base value itself */
} AccelPath;

typedef struct {
    int op, kind;
    AccelPath p[MAX_PATHS];  /* p[0] the value the line is about; distinct and
                                writable list more, closure its variables' */
    int np;
    int count;         /* elements, for K_F64S */
    int at;            /* first slot in the input or output array */
    /* kernels */
    unsigned types;    /* OP_TA: the element types accepted */
    int writable;      /* OP_TA: the buffer must be writable */
    int refs_base;     /* OP_SAME, OP_GLOBAL, OP_CLOSURE: the refs parameter */
    uint32_t ref;      /* ... and the index in refs */
    int pslot;         /* OP_TA: its pointer's slot */
    int writeback;     /* OP_NUMARR: numarr:w, stored back after the kernel; OP_OBJARR: always */
    JSAtom name;       /* OP_GLOBAL: the global's name; OP_CLOSURE: the function's */
    JSAtom vars[MAX_PATHS];  /* OP_CLOSURE: the captured variables, p[1..] their values */
    int nenum;         /* OP_ENUM: the values it may be, each as a number */
    int enum_kind[MAX_ENUM];
    char enum_str[MAX_ENUM][24];
} AccelOp;

#define MAX_OPS 128
#define MAX_SLOTS 256

typedef struct {
    int nops;
    AccelOp ops[MAX_OPS];
    int nin, nout;     /* slots */
    int ret;
    int nparams;
    int kernel;        /* a kernel: called by __ae_kernel, not __ae_route */
    int disabled;      /* it broke the io contract once: never called again */
    int nptrs;
    int64_t hits, falls;
    char *name;
} AccelRoute;

typedef struct {
    JSContext *ctx;
    AccelCall call;    /* (index, in, out) -> 0 done, else declined */
    AccelRoute *routes;
    int nroutes;
    int enabled;
} Accel;

static Accel *accel_of_(JSContext *ctx) { return (Accel *)JS_GetRuntimeOpaque(JS_GetRuntime(ctx)); }

/* Reads base's own data property `prop` without running anything a script
 * wrote: no proxy, no getter. 1 with *out owned, 0 when the assumption
 * fails, -1 on an exception (none is expected: only exotic objects throw). */
extern int JS_GetOwnDataPropertyFast(JSContext *ctx, JSValueConst obj, JSAtom prop, JSValue *out);
extern int JS_LookupDataPropertyFast(JSContext *ctx, JSValueConst obj, JSAtom prop, JSValue *out);
extern int JS_GetOwnWritableDataPropertyFast(JSContext *ctx, JSValueConst obj, JSAtom prop, JSValue *out,
                                             int *writable);
extern int JS_StringIsLatin1(JSValueConst v, const char *s, size_t n);
extern int JS_IsClosureOf(JSContext *ctx, JSValueConst fn, JSValueConst parent, JSAtom name);
extern int JS_GetClosureVar(JSContext *ctx, JSValueConst fn, JSAtom var, JSValue *out);
extern int JS_GlobalLexicalHas(JSContext *ctx, JSAtom name);
extern int JS_LookupAbsentFast(JSContext *ctx, JSValueConst obj, JSAtom prop);

static int own_data_(JSContext *ctx, JSValueConst base, JSAtom prop, JSValue *out, int *writable) {
    if (!JS_IsObject(base) || JS_IsProxy(base)) return 0;
    /* the shape's own entry when it is plain (runtime/engine/fast-array.c) */
    int f = writable ? JS_GetOwnWritableDataPropertyFast(ctx, base, prop, out, writable)
                     : JS_GetOwnDataPropertyFast(ctx, base, prop, out);
    if (f >= 0) return f;
    JSPropertyDescriptor d;
    int r = JS_GetOwnProperty(ctx, &d, base, prop);
    if (r <= 0) return r;
    if (d.flags & JS_PROP_GETSET) {
        JS_FreeValue(ctx, d.getter); JS_FreeValue(ctx, d.setter); JS_FreeValue(ctx, d.value);
        return 0;
    }
    JS_FreeValue(ctx, d.getter); JS_FreeValue(ctx, d.setter);
    if (writable) *writable = (d.flags & JS_PROP_WRITABLE) != 0;
    *out = d.value;
    return 1;
}

extern bool JS_GetFastArray(JSContext *ctx, JSValueConst obj, JSValue **arrpp, uint32_t *countp);

/* An index step's index: a parameter holding a whole Number in 0..2^31-1,
 * else -1. */
static int64_t index_arg_(JSValueConst *args, int nargs, int k) {
    if (k < 0 || k >= nargs) return -1;
    JSValueConst v = args[k];
    if (JS_VALUE_GET_TAG(v) == JS_TAG_INT) return JS_VALUE_GET_INT(v) >= 0 ? JS_VALUE_GET_INT(v) : -1;
    if (JS_TAG_IS_FLOAT64(JS_VALUE_GET_TAG(v))) {
        double d = JS_VALUE_GET_FLOAT64(v);
        if (d >= 0 && d <= 2147483647.0 && d == (double)(int64_t)d) return (int64_t)d;
    }
    return -1;
}

/* base, then each step of path in turn (the first n of them), every step
 * an own data property, or an element of a fast Array whose elements are
 * all ordinary data properties: nothing a script wrote runs. 1 with *out
 * owned, 0 when an assumption fails, -1 on an exception. */
static int walk_(JSContext *ctx, JSValueConst base, const AccelPath *pa, int n, JSValueConst *args, int nargs,
                 JSValue *out) {
    JSValue v = JS_DupValue(ctx, base);
    for (int i = 0; i < n; i++) {
        JSValue next;
        int r;
        if (pa->idx[i] >= 0) {
            JSValue *vals; uint32_t count;
            int64_t at = index_arg_(args, nargs, pa->idx[i]);
            r = 0;
            if (at >= 0 && JS_GetFastArray(ctx, v, &vals, &count) && (uint64_t)at < count) {
                next = JS_DupValue(ctx, vals[at]);
                r = 1;
            }
        } else r = own_data_(ctx, v, pa->path[i], &next, NULL);
        JS_FreeValue(ctx, v);
        if (r <= 0) return r;
        v = next;
    }
    *out = v;
    return 1;
}

static int ends_in_name_(const AccelPath *pa);

static JSValueConst base_of_(const AccelPath *pa, JSValueConst this_val, int argc, JSValueConst *args) {
    if (pa->base < 0) return this_val;
    if (pa->base < argc) return args[pa->base];
    return JS_UNDEFINED;
}

/* The value a path names: this, or a parameter, then its steps. */
static int path_value_(JSContext *ctx, const AccelPath *pa, JSValueConst this_val, int argc, JSValueConst *args,
                       JSValue *out) {
    if (pa->base >= argc) return 0;
    return walk_(ctx, base_of_(pa, this_val, argc, args), pa, pa->npath, args, argc, out);
}

static int op_value_(JSContext *ctx, const AccelOp *o, JSValueConst this_val, int argc, JSValueConst *args,
                     JSValue *out) {
    return path_value_(ctx, &o->p[0], this_val, argc, args, out);
}

/* The engine change routes need (runtime/engine/fast-array.c): a plain
 * Array's own element storage (JS_GetFastArray, above), when it is a dense
 * array of ordinary writable data properties, and a typed array's. Reading
 * either runs nothing a script wrote. */
extern bool JS_GetTypedArrayData(JSContext *ctx, JSValueConst obj, void **pp, uint32_t *countp,
                                 int *typep, int *writablep);

/* A fast Array with at least n elements; for an input, each a Number, its
 * doubles into dst. For an output, *vals is where the route's results go
 * (the elements are overwritten, whatever they held). */
static int f64s_(JSContext *ctx, JSValueConst arr, int n, double *dst, JSValue **vals) {
    JSValue *v;
    uint32_t count;
    if (!JS_GetFastArray(ctx, arr, &v, &count) || count < (uint32_t)n) return 0;
    if (dst) {
        for (int i = 0; i < n; i++) {
            int tag = JS_VALUE_GET_TAG(v[i]);
            if (tag == JS_TAG_INT) dst[i] = (double)JS_VALUE_GET_INT(v[i]);
            else if (JS_TAG_IS_FLOAT64(tag)) dst[i] = JS_VALUE_GET_FLOAT64(v[i]);
            else return 0;
        }
    }
    if (vals) *vals = v;
    return 1;
}

static JSValue fallback_(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv) {
    return JS_Call(ctx, argv[2], this_val, argc - 3, argv + 3);
}

/* A kernel or route that touched outside what it was handed (io refused
 * it, so nothing outside was touched), or declined after writing (the
 * JavaScript would run on half-written arrays): never called again in this
 * runtime, and the call throws. A broken accelerator is a bug to find, not
 * to hide behind its fallback. */
static JSValue broke_(JSContext *ctx, AccelRoute *rt, int fault) {
    rt->disabled = 1;
    return JS_ThrowInternalError(ctx, "accelerator %s %s; disabled", rt->name ? rt->name : "?",
                                 fault ? "reached outside the arrays it was given" : "declined after writing");
}

/* __ae_route(index, this, fallback, ...args) -- `this` arrives as the
 * call's own receiver; argv[1] is kept for clarity and ignored. */
static JSValue route_(JSContext *ctx, JSValueConst this_unused, int argc, JSValueConst *argv) {
    (void)this_unused;
    Accel *a = accel_of_(ctx);
    if (argc < 3) return JS_ThrowTypeError(ctx, "__ae_route: index, this and fallback first");
    JSValueConst this_val = argv[1];
    int32_t idx = -1;
    if (JS_VALUE_GET_TAG(argv[0]) == JS_TAG_INT) idx = JS_VALUE_GET_INT(argv[0]);
    if (!a || !a->enabled || idx < 0 || idx >= a->nroutes || a->routes[idx].disabled) return fallback_(ctx, this_val, argc, argv);
    AccelRoute *rt = &a->routes[idx];
    int nargs = argc - 3;
    JSValueConst *args = argv + 3;
    double in[MAX_SLOTS], out[MAX_SLOTS];
    JSValue outs[MAX_OPS];
    JSValue *outv[MAX_OPS];
    int nouts = 0, ok = 1;

    for (int k = 0; k < rt->nops && ok; k++) {
        const AccelOp *o = &rt->ops[k];
        JSValue v;
        int r = op_value_(ctx, o, this_val, nargs, args, &v);
        if (r < 0) { ok = -1; break; }
        if (r == 0) { ok = 0; break; }
        if (o->kind == K_NUM) {
            if (o->op != OP_IN || !JS_IsNumber(v)) { JS_FreeValue(ctx, v); ok = 0; break; }
            JS_ToFloat64(ctx, &in[o->at], v);
            JS_FreeValue(ctx, v);
            continue;
        }
        JSValue *vals = NULL;
        r = f64s_(ctx, v, o->count, o->op == OP_IN ? &in[o->at] : NULL, o->op == OP_OUT ? &vals : NULL);
        if (r <= 0) { JS_FreeValue(ctx, v); ok = r; break; }
        if (o->op == OP_OUT) { outv[nouts] = vals; outs[nouts++] = v; } else JS_FreeValue(ctx, v);
    }
    if (ok == 1) {
        /* The route's io: its inputs as array 0 (read-only), its outputs
         * (and an f64 return) as array 1. */
        AccelIo io;
        accel_io_clear(&io);
        io.narrays = 2;
        io.p[0] = in; io.type[0] = ACCEL_F64; accel_io_limits(&io, 0, rt->nin, 8, 0);
        io.p[1] = out; io.type[1] = ACCEL_F64; accel_io_limits(&io, 1, rt->nout + (rt->ret == RET_F64 ? 1 : 0), 8, 1);
        int rc = a->call(idx, (double *)&io, NULL);
        if (io.fault || (rc != 0 && io.wrote)) {
            for (int i = 0; i < nouts; i++) JS_FreeValue(ctx, outs[i]);
            return broke_(ctx, rt, io.fault);
        }
        if (rc != 0) ok = 0;
    }
    if (ok != 1) {
        for (int i = 0; i < nouts; i++) JS_FreeValue(ctx, outs[i]);
        if (ok < 0) return JS_EXCEPTION;
        rt->falls++;
        return fallback_(ctx, this_val, argc, argv);
    }
    /* Every output is a fast Array, checked above: its elements are
     * ordinary writable data properties, so storing into them runs nothing
     * and cannot fail. Nothing has run since the check (the route is pure
     * Aether), so the storage is still the array's. */
    int j = 0;
    for (int k = 0; k < rt->nops; k++) {
        const AccelOp *o = &rt->ops[k];
        if (o->op != OP_OUT) continue;
        JSValue *dst = outv[j];
        for (int i = 0; i < o->count; i++) {
            JS_FreeValue(ctx, dst[i]);
            dst[i] = JS_NewFloat64(ctx, out[o->at + i]);
        }
        JS_FreeValue(ctx, outs[j++]);
    }
    rt->hits++;
    if (rt->ret == RET_THIS) return JS_DupValue(ctx, this_val);
    if (rt->ret == RET_F64) return JS_NewFloat64(ctx, out[rt->nout]);
    return JS_UNDEFINED;
}


/* ---- kernels: __ae_kernel ------------------------------------------------- */

/* Looks a property up the way a call would find it, without running
 * anything: own data properties along the prototype chain, no proxy, no
 * getter. 1 with *out owned, 0 when that cannot be done safely or it is
 * not there. */
static int lookup_(JSContext *ctx, JSValueConst obj, JSAtom prop, JSValue *out) {
    if (JS_IsObject(obj) && !JS_IsProxy(obj)) {
        int f = JS_LookupDataPropertyFast(ctx, obj, prop, out);
        if (f >= 0) return f;
    }
    JSValue o = JS_DupValue(ctx, obj);
    for (int depth = 0; depth < 32; depth++) {
        if (!JS_IsObject(o) || JS_IsProxy(o)) { JS_FreeValue(ctx, o); return 0; }
        JSPropertyDescriptor d;
        int r = JS_GetOwnProperty(ctx, &d, o, prop);
        if (r < 0) { JS_FreeValue(ctx, o); return -1; }
        if (r > 0) {
            JS_FreeValue(ctx, o);
            JS_FreeValue(ctx, d.getter); JS_FreeValue(ctx, d.setter);
            if (d.flags & JS_PROP_GETSET) { JS_FreeValue(ctx, d.value); return 0; }
            *out = d.value;
            return 1;
        }
        JSValue proto = JS_GetPrototype(ctx, o);   /* an ordinary object's: runs nothing */
        JS_FreeValue(ctx, o);
        if (JS_IsException(proto)) return -1;
        o = proto;
    }
    JS_FreeValue(ctx, o);
    return 0;
}

/* Room for a numarr's copy: from the call's pool while it lasts, else
 * malloc'ed (and listed, to be freed after the call). NULL if neither. */
static double *copy_buf_(double *pool, int *pooled, uint32_t count, double **copies, int *ncopies) {
    if (count <= (uint32_t)(256 - *pooled)) { double *d = pool + *pooled; *pooled += (int)count; return d; }
    if (*ncopies == MAX_OPS) return NULL;
    double *d = (double *)malloc(sizeof(double) * (count ? count : 1));
    if (d) copies[(*ncopies)++] = d;
    return d;
}

/* An objarr's slot: the object holding a field, owned, and the field's
 * name, and the Number it held. */
typedef struct { JSValue holder; JSAtom atom; double was; } ObjSlot;
typedef struct { uintptr_t obj; JSAtom atom; } SlotKey;
typedef struct { const AccelOp *o; double *d; ObjSlot *sl; size_t filled; SlotKey *keys; size_t nkeys; } ObjArr;

static int slot_cmp_(const void *a, const void *b) {
    const SlotKey *x = (const SlotKey *)a, *y = (const SlotKey *)b;
    if (x->obj != y->obj) return x->obj < y->obj ? -1 : 1;
    return x->atom < y->atom ? -1 : x->atom > y->atom ? 1 : 0;
}

/* __ae_kernel(index, ...args): true when kernel `index` did the work,
 * false when an assumption did not hold or it declined (the shell then
 * runs the original JavaScript). Nothing before that can be observed. */
static JSValue kernel_(JSContext *ctx, JSValueConst this_unused, int argc, JSValueConst *argv) {
    (void)this_unused;
    Accel *a = accel_of_(ctx);
    int32_t idx = -1;
    if (argc >= 1 && JS_VALUE_GET_TAG(argv[0]) == JS_TAG_INT) idx = JS_VALUE_GET_INT(argv[0]);
    if (!a || !a->enabled || idx < 0 || idx >= a->nroutes || !a->routes[idx].kernel || a->routes[idx].disabled) return JS_FALSE;
    AccelRoute *rt = &a->routes[idx];
    int nargs = argc - 1;
    JSValueConst *args = argv + 1;
    AccelIo io;
    accel_io_clear(&io);
    double *copies[MAX_OPS];
    int ncopies = 0;
    /* small copies come from here, not malloc: a per-call 4x4 matrix is
     * the common case, and malloc was a fifth of such a call */
    double pool[256];
    int pooled = 0;
    /* numarr:w: the Arrays to store back into, once the kernel is done */
    JSValue wb_arr[ACCEL_IO_ARRAYS];
    JSValue *wb_vals[ACCEL_IO_ARRAYS];
    double *wb_src[ACCEL_IO_ARRAYS];
    uint32_t wb_n[ACCEL_IO_ARRAYS];
    int nwb = 0;
    /* every numarr's Array, so that no Array is copied twice: two copies
     * of one Array would not see each other's writes as the loop does */
    void *seen[ACCEL_IO_ARRAYS];
    int nseen = 0;
    /* the bytes of every typed array a numarr copied, and of every typed
     * array the kernel may write: a copy taken before the kernel would not
     * see the loop's own writes to the same bytes, so the two must not
     * share one */
    uintptr_t cp_lo[ACCEL_IO_ARRAYS], cp_hi[ACCEL_IO_ARRAYS], wr_lo[ACCEL_IO_ARRAYS], wr_hi[ACCEL_IO_ARRAYS];
    int ncp = 0, nwr = 0;
    /* objarr:w: each one's gathered fields, their slots, and the slots
     * sorted (no slot gathered twice; nothing else read from one) */
    ObjArr ob[ACCEL_IO_ARRAYS];
    int nob = 0;
    static const int tsize[12] = { 1, 1, 1, 2, 2, 4, 4, 8, 8, 2, 4, 8 };
    int ok = 1;
    for (int k = 0; k < rt->nops && ok == 1; k++) {
        const AccelOp *o = &rt->ops[k];
        if (o->op == OP_SAME || o->op == OP_GLOBAL || o->op == OP_CLOSURE) {
            /* refs[ref]: what the value must be (SAME, GLOBAL), or the
             * function whose code made the closure (CLOSURE) */
            JSValueConst refs = o->refs_base < nargs ? args[o->refs_base] : JS_UNDEFINED;
            JSValue *rv; uint32_t rc;
            if (!JS_GetFastArray(ctx, refs, &rv, &rc) || o->ref >= rc) { ok = 0; break; }
            JSValue m;
            int r;
            if (o->op == OP_SAME) {
                /* the holder, then the last name looked up as a call finds it */
                const AccelPath *pa = &o->p[0];
                JSValue holder;
                if (pa->base >= nargs) { ok = 0; break; }
                r = walk_(ctx, base_of_(pa, this_unused, nargs, args), pa, pa->npath - 1, args, nargs, &holder);
                if (r <= 0) { ok = r; break; }
                r = lookup_(ctx, holder, pa->path[pa->npath - 1], &m);
                JS_FreeValue(ctx, holder);
            } else if (o->op == OP_GLOBAL) {
                /* what code at module level finds for the name: no global
                 * let/const shadows it, and the global object's own data
                 * property holds it */
                r = 0;
                if (!JS_GlobalLexicalHas(ctx, o->name)) {
                    JSValue g = JS_GetGlobalObject(ctx);
                    r = own_data_(ctx, g, o->name, &m, NULL);
                    JS_FreeValue(ctx, g);
                }
            } else {
                r = op_value_(ctx, o, this_unused, nargs, args, &m);
            }
            if (r <= 0) { ok = r; break; }
            int same;
            if (o->op != OP_CLOSURE) {
                same = JS_IsObject(m) && JS_IsObject(rv[o->ref]) && JS_VALUE_GET_PTR(m) == JS_VALUE_GET_PTR(rv[o->ref]);
            } else {
                /* a closure made by refs[ref]'s own code, from the function
                 * named o->name, whose captured variables hold exactly the
                 * values p[1..] name (the same objects) */
                same = JS_IsClosureOf(ctx, m, rv[o->ref], o->name);
                for (int i = 1; i < o->np && same; i++) {
                    JSValue cv, want;
                    if (JS_GetClosureVar(ctx, m, o->vars[i], &cv) != 1) { same = 0; break; }
                    int r2 = path_value_(ctx, &o->p[i], this_unused, nargs, args, &want);
                    if (r2 < 0) { JS_FreeValue(ctx, cv); JS_FreeValue(ctx, m); ok = -1; break; }
                    same = r2 == 1 && JS_IsObject(cv) && JS_IsObject(want) && JS_VALUE_GET_PTR(cv) == JS_VALUE_GET_PTR(want);
                    JS_FreeValue(ctx, cv);
                    if (r2 == 1) JS_FreeValue(ctx, want);
                }
                if (ok < 0) break;
            }
            JS_FreeValue(ctx, m);
            if (!same) ok = 0;
            continue;
        }
        if (o->op == OP_DISTINCT) {
            /* objects that must not be one another: a kernel reading one
             * while it writes another would see neither as the loop does */
            JSValue vs[MAX_PATHS];
            int nv = 0;
            for (int i = 0; i < o->np && ok == 1; i++) {
                int r = path_value_(ctx, &o->p[i], this_unused, nargs, args, &vs[nv]);
                if (r <= 0) { ok = r; break; }
                if (!JS_IsObject(vs[nv])) ok = 0;
                for (int j = 0; j < nv && ok == 1; j++)
                    if (JS_VALUE_GET_PTR(vs[j]) == JS_VALUE_GET_PTR(vs[nv])) ok = 0;
                nv++;
            }
            for (int i = 0; i < nv; i++) JS_FreeValue(ctx, vs[i]);
            continue;
        }
        if (o->op == OP_WRITABLE) {
            /* each an own data property, writable, of a non-proxy object:
             * the shell may store into it, and the store runs nothing */
            for (int i = 0; i < o->np && ok == 1; i++) {
                const AccelPath *pa = &o->p[i];
                JSValue holder, val;
                int w = 0;
                if (pa->base >= nargs) { ok = 0; break; }
                int r = walk_(ctx, base_of_(pa, this_unused, nargs, args), pa, pa->npath - 1, args, nargs, &holder);
                if (r <= 0) { ok = r; break; }
                r = own_data_(ctx, holder, pa->path[pa->npath - 1], &val, &w);
                JS_FreeValue(ctx, holder);
                if (r <= 0) { ok = r; break; }
                JS_FreeValue(ctx, val);
                if (!w) ok = 0;
            }
            continue;
        }
        if (o->op == OP_ABSENT) {
            /* a get of the name, the way `x.name` reads it, finds nothing:
             * no property of any kind along a chain of ordinary objects */
            const AccelPath *pa = &o->p[0];
            JSValue holder;
            if (pa->base >= nargs) { ok = 0; break; }
            int r = walk_(ctx, base_of_(pa, this_unused, nargs, args), pa, pa->npath - 1, args, nargs, &holder);
            if (r <= 0) { ok = r; break; }
            if (JS_LookupAbsentFast(ctx, holder, pa->path[pa->npath - 1]) != 1) ok = 0;
            JS_FreeValue(ctx, holder);
            continue;
        }
        JSValue v;
        int r = op_value_(ctx, o, JS_UNDEFINED, nargs, args, &v);
        if (r <= 0) { ok = r; break; }
        if (o->op == OP_ENUM) {
            /* one of a few fixed values (strings, undefined, true, false):
             * its position in the list, as the next number. A string
             * primitive's bytes are read without running anything. */
            int found = -1;
            for (int e = 0; e < o->nenum && found < 0; e++) {
                int k = o->enum_kind[e];
                if (k == EN_UNDEFINED) { if (JS_IsUndefined(v)) found = e; }
                else if (k == EN_NULL) { if (JS_IsNull(v)) found = e; }
                else if (k == EN_TRUE || k == EN_FALSE) {
                    if (JS_IsBool(v) && JS_ToBool(ctx, v) == (k == EN_TRUE)) found = e;
                } else if (JS_IsString(v) && JS_StringIsLatin1(v, o->enum_str[e], strlen(o->enum_str[e])) >= 0) {
                    if (JS_StringIsLatin1(v, o->enum_str[e], strlen(o->enum_str[e]))) found = e;
                } else if (JS_IsString(v)) {
                    size_t len;
                    const char *str = JS_ToCStringLen(ctx, &len, v);
                    if (!str) { ok = -1; break; }
                    if (len == strlen(o->enum_str[e]) && memcmp(str, o->enum_str[e], len) == 0) found = e;
                    JS_FreeCString(ctx, str);
                }
            }
            if (ok == 1 && (found < 0 || io.nnums == ACCEL_IO_NUMS)) ok = 0;
            if (ok == 1) io.num[io.nnums++] = (double)found;
        } else if (o->op == OP_FALSE) {
            if (!JS_IsBool(v) || JS_ToBool(ctx, v)) ok = 0;
        } else if (o->op == OP_INT || o->op == OP_NUM) {
            double d;
            if (!JS_IsNumber(v) || io.nnums == ACCEL_IO_NUMS) ok = 0;
            else {
                JS_ToFloat64(ctx, &d, v);
                if (o->op == OP_INT && !(d == (double)(int64_t)d && d >= 0 && d <= 2147483647.0)) ok = 0;
                io.num[io.nnums++] = d;
            }
        } else if (o->op == OP_NUMARR) {
            /* A dense Array of Numbers, or a typed array of numbers (not
             * BigInt): its values as doubles, in a copy the kernel may use
             * as scratch. */
            JSValue *fv; uint32_t count; void *tp; int type, writable;
            double *d = NULL;
            if (JS_IsObject(v)) {
                for (int i = 0; i < nseen; i++) if (seen[i] == JS_VALUE_GET_PTR(v)) ok = 0;
                if (nseen < ACCEL_IO_ARRAYS) seen[nseen++] = JS_VALUE_GET_PTR(v);
            }
            if (ok != 1) {
                /* refused above */
            } else if (JS_GetFastArray(ctx, v, &fv, &count)) {
                d = copy_buf_(pool, &pooled, count, copies, &ncopies);
                if (!d) ok = 0;
                for (uint32_t i = 0; i < count && ok == 1; i++) {
                    int tag = JS_VALUE_GET_TAG(fv[i]);
                    if (tag == JS_TAG_INT) d[i] = (double)JS_VALUE_GET_INT(fv[i]);
                    else if (JS_TAG_IS_FLOAT64(tag)) d[i] = JS_VALUE_GET_FLOAT64(fv[i]);
                    else ok = 0;
                }
                if (ok == 1 && o->writeback) {
                    if (nwb == ACCEL_IO_ARRAYS) ok = 0;
                    else {
                        wb_arr[nwb] = JS_DupValue(ctx, v); wb_vals[nwb] = fv;
                        wb_src[nwb] = d; wb_n[nwb] = count; nwb++;
                    }
                }
            } else if (!o->writeback && JS_GetTypedArrayData(ctx, v, &tp, &count, &type, &writable) &&
                       type != JS_TYPED_ARRAY_BIG_INT64 && type != JS_TYPED_ARRAY_BIG_UINT64 &&
                       type != JS_TYPED_ARRAY_FLOAT16) {
                d = copy_buf_(pool, &pooled, count, copies, &ncopies);
                if (!d) ok = 0;
                if (ncp < ACCEL_IO_ARRAYS) {
                    cp_lo[ncp] = (uintptr_t)tp; cp_hi[ncp] = (uintptr_t)tp + (uintptr_t)count * tsize[type % 12]; ncp++;
                }
                for (uint32_t i = 0; d && i < count; i++) {
                    switch (type) {
                    case JS_TYPED_ARRAY_UINT8C: case JS_TYPED_ARRAY_UINT8: d[i] = ((uint8_t *)tp)[i]; break;
                    case JS_TYPED_ARRAY_INT8: d[i] = ((int8_t *)tp)[i]; break;
                    case JS_TYPED_ARRAY_INT16: d[i] = ((int16_t *)tp)[i]; break;
                    case JS_TYPED_ARRAY_UINT16: d[i] = ((uint16_t *)tp)[i]; break;
                    case JS_TYPED_ARRAY_INT32: d[i] = ((int32_t *)tp)[i]; break;
                    case JS_TYPED_ARRAY_UINT32: d[i] = ((uint32_t *)tp)[i]; break;
                    case JS_TYPED_ARRAY_FLOAT32: d[i] = ((float *)tp)[i]; break;
                    default: d[i] = ((double *)tp)[i]; break;
                    }
                }
            } else ok = 0;
            if (ok == 1 && io.narrays == ACCEL_IO_ARRAYS) ok = 0;
            if (ok == 1) {
                /* the copy: read-only, but for numarr:w, which is stored back */
                io.p[io.narrays] = d; io.type[io.narrays] = (int16_t)ACCEL_F64;
                accel_io_limits(&io, io.narrays, count, 8, o->writeback); io.narrays++;
            }
        } else if (o->op == OP_OBJARR) {
            /* A fast Array of objects: each element's fields (paths of own
             * data properties of non-proxy objects, the last writable and
             * holding a Number) gathered as doubles, element after element,
             * the kernel may write them; when it did the work, each one it
             * changed is stored back (an own writable data property of an
             * ordinary object: the store runs nothing). No field slot is
             * gathered twice, or the kernel would not see the loop's own
             * writes to it. */
            JSValue *fv; uint32_t count;
            int nf = o->np - 1;
            if (JS_IsObject(v)) {
                for (int i = 0; i < nseen; i++) if (seen[i] == JS_VALUE_GET_PTR(v)) ok = 0;
                if (nseen < ACCEL_IO_ARRAYS) seen[nseen++] = JS_VALUE_GET_PTR(v);
            }
            if (ok != 1 || !JS_GetFastArray(ctx, v, &fv, &count) || nob == ACCEL_IO_ARRAYS || io.narrays == ACCEL_IO_ARRAYS) ok = 0;
            else {
                size_t slots = (size_t)count * (size_t)nf;
                ObjArr *oa = &ob[nob++];
                memset(oa, 0, sizeof *oa);
                oa->o = o;
                oa->d = (double *)malloc(sizeof(double) * (slots ? slots : 1));
                oa->sl = (ObjSlot *)malloc(sizeof(ObjSlot) * (slots ? slots : 1));
                oa->keys = (SlotKey *)malloc(sizeof(SlotKey) * (slots ? slots : 1));
                if (!oa->d || !oa->sl || !oa->keys) ok = 0;
                for (uint32_t i = 0; i < count && ok == 1; i++) {
                    JSValueConst e = fv[i];
                    if (!JS_IsObject(e)) { ok = 0; break; }
                    for (int f = 0; f < nf && ok == 1; f++) {
                        const AccelPath *fp = &o->p[1 + f];
                        JSValue holder, val;
                        int wr = 0;
                        int rr = walk_(ctx, e, fp, fp->npath - 1, args, nargs, &holder);
                        if (rr <= 0) { ok = rr; break; }
                        rr = own_data_(ctx, holder, fp->path[fp->npath - 1], &val, &wr);
                        if (rr <= 0) { JS_FreeValue(ctx, holder); ok = rr; break; }
                        int tag = JS_VALUE_GET_TAG(val);
                        double x = 0;
                        int num = 1;
                        if (tag == JS_TAG_INT) x = (double)JS_VALUE_GET_INT(val);
                        else if (JS_TAG_IS_FLOAT64(tag)) x = JS_VALUE_GET_FLOAT64(val);
                        else num = 0;
                        JS_FreeValue(ctx, val);
                        if (!num || !wr) { JS_FreeValue(ctx, holder); ok = 0; break; }
                        size_t at = (size_t)i * (size_t)nf + (size_t)f;
                        oa->d[at] = x;
                        oa->sl[at].holder = holder;
                        oa->sl[at].atom = fp->path[fp->npath - 1];
                        oa->sl[at].was = x;
                        oa->keys[at].obj = (uintptr_t)JS_VALUE_GET_PTR(holder);
                        oa->keys[at].atom = fp->path[fp->npath - 1];
                        oa->filled = at + 1;
                    }
                }
                if (ok == 1) {
                    oa->nkeys = slots;
                    qsort(oa->keys, slots, sizeof(SlotKey), slot_cmp_);
                    for (size_t i = 1; i < slots && ok == 1; i++)
                        if (slot_cmp_(&oa->keys[i - 1], &oa->keys[i]) == 0) ok = 0;
                }
                if (ok == 1) {
                    io.p[io.narrays] = oa->d; io.type[io.narrays] = (int16_t)ACCEL_F64;
                    accel_io_limits(&io, io.narrays, (int64_t)slots, 8, 1); io.narrays++;
                }
            }
        } else if (o->op == OP_TA) {
            void *p; uint32_t count; int type, writable;
            if (!JS_GetTypedArrayData(ctx, v, &p, &count, &type, &writable) || !(o->types & TA_BIT(type)) ||
                (o->writable && !writable) || io.narrays == ACCEL_IO_ARRAYS) ok = 0;
            else {
                /* writable only where the spec says w: least privilege */
                io.p[io.narrays] = p; io.type[io.narrays] = (int16_t)type;
                accel_io_limits(&io, io.narrays, count, tsize[type % 12], o->writable ? 1 : 0); io.narrays++;
                if (o->writable && nwr < ACCEL_IO_ARRAYS) {
                    wr_lo[nwr] = (uintptr_t)p; wr_hi[nwr] = (uintptr_t)p + (uintptr_t)count * tsize[type % 12]; nwr++;
                }
            }
        }
        JS_FreeValue(ctx, v);
    }
    for (int i = 0; i < ncp && ok == 1; i++)
        for (int j = 0; j < nwr; j++)
            if (cp_lo[i] < wr_hi[j] && wr_lo[j] < cp_hi[i]) ok = 0;
    /* Nothing the spec reads or stores by name elsewhere (a number, an
     * enum, a writable store) is a slot an objarr gathered: the kernel
     * would not see it change, nor the slot the store. Two different
     * arrays' slots are not one another either. */
    for (int a = 0; a < nob && ok == 1; a++) {
        for (int k = 0; k < rt->nops && ok == 1; k++) {
            const AccelOp *o = &rt->ops[k];
            if (o->op != OP_INT && o->op != OP_NUM && o->op != OP_ENUM && o->op != OP_FALSE && o->op != OP_WRITABLE) continue;
            for (int i = 0; i < o->np && ok == 1; i++) {
                const AccelPath *pa = &o->p[i];
                if (!ends_in_name_(pa) || pa->base >= nargs) continue;
                JSValue holder;
                int r = walk_(ctx, base_of_(pa, this_unused, nargs, args), pa, pa->npath - 1, args, nargs, &holder);
                if (r < 0) { ok = -1; break; }
                if (r == 0) continue;
                SlotKey want = { (uintptr_t)(JS_IsObject(holder) ? JS_VALUE_GET_PTR(holder) : NULL), pa->path[pa->npath - 1] };
                if (want.obj && bsearch(&want, ob[a].keys, ob[a].nkeys, sizeof(SlotKey), slot_cmp_)) ok = 0;
                JS_FreeValue(ctx, holder);
            }
        }
        for (int b = a + 1; b < nob && ok == 1; b++)
            for (size_t i = 0; i < ob[b].nkeys && ok == 1; i++)
                if (bsearch(&ob[b].keys[i], ob[a].keys, ob[a].nkeys, sizeof(SlotKey), slot_cmp_)) ok = 0;
    }
    int rc = 1;
    if (ok == 1) rc = a->call(idx, (double *)&io, NULL);
    if (ok == 1 && rc == 0 && !io.fault) {
        /* numarr:w. Each is a fast Array of Numbers, checked above, and
         * nothing has run since (the kernel is pure Aether): its storage is
         * still its own, its elements ordinary writable data properties,
         * so these stores run nothing and cannot fail. */
        for (int w = 0; w < nwb; w++)
            for (uint32_t i = 0; i < wb_n[w]; i++) {
                JS_FreeValue(ctx, wb_vals[w][i]);
                wb_vals[w][i] = JS_NewFloat64(ctx, wb_src[w][i]);
            }
        /* objarr:w. Each slot was an own writable data property of a
         * non-proxy object holding a Number, and nothing has run since:
         * a store to it is the ordinary one and runs nothing. Only the
         * ones whose bits changed are stored. */
        for (int a = 0; a < nob; a++)
            for (size_t i = 0; i < ob[a].filled; i++)
                if (memcmp(&ob[a].d[i], &ob[a].sl[i].was, sizeof(double)) != 0)
                    JS_SetProperty(ctx, ob[a].sl[i].holder, ob[a].sl[i].atom, JS_NewFloat64(ctx, ob[a].d[i]));
    }
    for (int a = 0; a < nob; a++) {
        for (size_t i = 0; i < ob[a].filled; i++) JS_FreeValue(ctx, ob[a].sl[i].holder);
        free(ob[a].d); free(ob[a].sl); free(ob[a].keys);
    }
    for (int w = 0; w < nwb; w++) JS_FreeValue(ctx, wb_arr[w]);
    for (int i = 0; i < ncopies; i++) free(copies[i]);
    if (ok < 0) return JS_EXCEPTION;
    if (ok == 1 && (io.fault || (rc != 0 && io.wrote))) return broke_(ctx, rt, io.fault);
    if (ok == 1 && rc == 0) { rt->hits++; return JS_TRUE; }
    rt->falls++;
    return JS_FALSE;
}

/* ---- the spec ------------------------------------------------------------ */

static int word_(const char **p, const char *end, char *buf, int cap) {
    while (*p < end && (**p == ' ' || **p == '\t')) (*p)++;
    int n = 0;
    while (*p < end && **p != ' ' && **p != '\t' && **p != '\n' && **p != ';') {
        if (n < cap - 1) buf[n++] = **p;
        (*p)++;
    }
    buf[n] = 0;
    return n;
}

/* Parses "base.a[k].b" into pa: base is `this` (when this_ok) or a
 * parameter, then each step a name, or `[k]`, an element of a fast Array
 * at parameter k's value. "" when good, else why not. */
static const char *path_(JSContext *ctx, const char *text, char params[][64], int np, int this_ok, AccelPath *pa) {
    char buf[128];
    if (strlen(text) >= sizeof buf) return "a path is too long";
    strcpy(buf, text);
    memset(pa, 0, sizeof *pa);
    for (int i = 0; i < MAX_PATH; i++) pa->idx[i] = -1;
    char *s = buf;
    size_t bl = strcspn(s, ".[");
    char save = s[bl];
    s[bl] = 0;
    pa->base = -2;
    if (this_ok && strcmp(s, "this") == 0) pa->base = -1;
    for (int i = 0; i < np; i++) if (strcmp(params[i], s) == 0) pa->base = i;
    if (pa->base == -2) return this_ok ? "names something that is not a parameter or this" : "names something that is not a parameter";
    s[bl] = save;
    s += bl;
    while (*s) {
        if (pa->npath == MAX_PATH) return "a path is at most four steps after its base";
        if (*s == '.') {
            s++;
            size_t n = strcspn(s, ".[");
            if (n == 0) return "an empty name in a path";
            char c = s[n];
            s[n] = 0;
            pa->path[pa->npath] = JS_NewAtom(ctx, s);
            pa->idx[pa->npath++] = -1;
            s[n] = c;
            s += n;
        } else if (*s == '[') {
            char *close = strchr(s, ']');
            if (!close) return "a path's [ has no ]";
            *close = 0;
            int k = -1;
            for (int i = 0; i < np; i++) if (strcmp(params[i], s + 1) == 0) k = i;
            if (k < 0) return "a path's [k] names something that is not a parameter";
            pa->path[pa->npath] = JS_ATOM_NULL;
            pa->idx[pa->npath++] = k;
            s = close + 1;
        } else return "a path's steps are .name or [param]";
    }
    return "";
}

/* An objarr's field: a path from each element, names only (velocity.x),
 * up to MAX_PATH of them; its base is the element. */
static const char *field_(JSContext *ctx, const char *text, AccelPath *pa) {
    char buf[128];
    if (strlen(text) >= sizeof buf) return "an objarr field is too long";
    strcpy(buf, text);
    memset(pa, 0, sizeof *pa);
    for (int i = 0; i < MAX_PATH; i++) pa->idx[i] = -1;
    pa->base = -3;
    char *s = buf;
    for (;;) {
        size_t n = strcspn(s, ".");
        if (n == 0) return "an empty name in an objarr field";
        if (pa->npath == MAX_PATH) return "an objarr field is at most four names";
        char c = s[n];
        s[n] = 0;
        if (strchr(s, '[') || strchr(s, ']')) return "an objarr field's steps are names";
        pa->path[pa->npath++] = JS_NewAtom(ctx, s);
        if (c == 0) break;
        s += n + 1;
    }
    return "";
}

/* The last step of pa must be a name: the property looked up or stored. */
static int ends_in_name_(const AccelPath *pa) { return pa->npath > 0 && pa->idx[pa->npath - 1] < 0; }

/* Parses one route's spec. "" when it is good, else why not (static text). */
static const char *parse_spec_(JSContext *ctx, AccelRoute *r, const char *s, size_t n) {
    const char *p = s, *end = s + n;
    char params[24][64];
    int np = 0;
    const char *why;
    memset(r, 0, sizeof *r);
    while (p < end) {
        char w[128];
        if (*p == '\n' || *p == ';' || *p == ' ' || *p == '\t') { p++; continue; }
        word_(&p, end, w, sizeof w);
        if (strcmp(w, "params") == 0) {
            while (p < end && *p != '\n' && *p != ';') {
                char x[64];
                if (word_(&p, end, x, sizeof x) == 0) break;
                if (np == 24) return "too many params";
                strcpy(params[np++], x);
            }
            r->nparams = np;
        } else if (strcmp(w, "in") == 0 || strcmp(w, "out") == 0) {
            if (r->nops == MAX_OPS) return "too many in/out lines";
            AccelOp *o = &r->ops[r->nops++];
            o->op = w[0] == 'i' ? OP_IN : OP_OUT;
            char path[128], kind[32];
            word_(&p, end, path, sizeof path);
            word_(&p, end, kind, sizeof kind);
            if (*(why = path_(ctx, path, params, np, 1, &o->p[0]))) return why;
            o->np = 1;
            for (int i = 0; i < o->p[0].npath; i++) if (o->p[0].idx[i] >= 0) return "in/out paths are names only";
            if (strcmp(kind, "num") == 0) {
                if (o->op != OP_IN) return "num is an input (a parameter, or an own data property of one)";
                o->kind = K_NUM; o->count = 1;
            } else if (strncmp(kind, "f64x", 4) == 0) {
                o->kind = K_F64S; o->count = atoi(kind + 4);
                if (o->count <= 0) return "f64xN needs N > 0";
            } else return "unknown kind (num, f64xN)";
            int *slots = o->op == OP_IN ? &r->nin : &r->nout;
            o->at = *slots;
            *slots += o->count;
            if (*slots >= MAX_SLOTS) return "too many slots";
        } else if (strcmp(w, "kernel") == 0) {
            r->kernel = 1;
        } else if (r->kernel && (strcmp(w, "same") == 0 || strcmp(w, "false") == 0 || strcmp(w, "int") == 0 ||
                                 strcmp(w, "num") == 0 || strcmp(w, "numarr") == 0 || strcmp(w, "numarr:w") == 0 ||
                                 strcmp(w, "objarr:w") == 0 ||
                                 strcmp(w, "distinct") == 0 || strcmp(w, "enum") == 0 || strncmp(w, "ta:", 3) == 0 ||
                                 strcmp(w, "writable") == 0 || strcmp(w, "global") == 0 ||
                                 strcmp(w, "closure") == 0 || strcmp(w, "absent") == 0)) {
            if (r->nops == MAX_OPS) return "too many lines";
            AccelOp *o = &r->ops[r->nops++];
            char path[128];
            word_(&p, end, path, sizeof path);
            if (strcmp(w, "global") == 0) {
                /* global <name> <refs>.<n> */
                char ref[64];
                word_(&p, end, ref, sizeof ref);
                char *rdot = strchr(ref, '.');
                if (!path[0] || !rdot) return "global <name> <refs>.<n>";
                *rdot = 0;
                o->op = OP_GLOBAL;
                o->name = JS_NewAtom(ctx, path);
                o->refs_base = -2;
                for (int i = 0; i < np; i++) if (strcmp(params[i], ref) == 0) o->refs_base = i;
                if (o->refs_base == -2) return "global: the refs are not a parameter";
                o->ref = (uint32_t)atoi(rdot + 1);
                continue;
            }
            if (*(why = path_(ctx, path, params, np, 0, &o->p[0]))) return why;
            o->np = 1;
            if (strcmp(w, "enum") == 0) {
                /* enum <path> a b =undefined ...: bare words are strings */
                o->op = OP_ENUM;
                while (p < end && *p != '\n' && *p != ';') {
                    char x[64];
                    if (word_(&p, end, x, sizeof x) == 0) break;
                    if (o->nenum == MAX_ENUM) return "enum: at most 8 values";
                    int e = o->nenum++;
                    if (strcmp(x, "=undefined") == 0) o->enum_kind[e] = EN_UNDEFINED;
                    else if (strcmp(x, "=null") == 0) o->enum_kind[e] = EN_NULL;
                    else if (strcmp(x, "=true") == 0) o->enum_kind[e] = EN_TRUE;
                    else if (strcmp(x, "=false") == 0) o->enum_kind[e] = EN_FALSE;
                    else {
                        if (strlen(x) >= sizeof o->enum_str[e]) return "enum: a string too long";
                        o->enum_kind[e] = EN_STR;
                        strcpy(o->enum_str[e], x);
                    }
                }
                if (o->nenum == 0) return "enum <path> <value>...";
                o->at = r->nin++;
            } else if (strcmp(w, "distinct") == 0 || strcmp(w, "writable") == 0) {
                /* distinct <path> <path>...: objects none of which is another;
                 * writable <path>...: own writable data properties */
                o->op = w[0] == 'd' ? OP_DISTINCT : OP_WRITABLE;
                while (p < end && *p != '\n' && *p != ';') {
                    char x[128];
                    if (word_(&p, end, x, sizeof x) == 0) break;
                    if (o->np == MAX_PATHS) return "at most eight paths on a line";
                    if (*(why = path_(ctx, x, params, np, 0, &o->p[o->np]))) return why;
                    o->np++;
                }
                if (o->op == OP_DISTINCT && o->np < 2) return "distinct <path> <path>...";
                if (o->op == OP_WRITABLE)
                    for (int i = 0; i < o->np; i++) if (!ends_in_name_(&o->p[i])) return "writable: each path ends in a name";
            } else if (strcmp(w, "same") == 0 || strcmp(w, "closure") == 0) {
                /* same <path> <refs>.<n>
                 * closure <path> <refs>.<n> <function name> <var>=<path>... */
                char ref[64];
                word_(&p, end, ref, sizeof ref);
                char *rdot = strchr(ref, '.');
                if (!rdot) return "same|closure <path> <refs>.<n> ...";
                *rdot = 0;
                o->op = w[0] == 's' ? OP_SAME : OP_CLOSURE;
                if (o->op == OP_SAME && !ends_in_name_(&o->p[0])) return "same <param>.<name> <refs>.<n>";
                o->refs_base = -2;
                for (int i = 0; i < np; i++) if (strcmp(params[i], ref) == 0) o->refs_base = i;
                if (o->refs_base == -2) return "same|closure: the refs are not a parameter";
                o->ref = (uint32_t)atoi(rdot + 1);
                if (o->op == OP_CLOSURE) {
                    char fname[64];
                    if (word_(&p, end, fname, sizeof fname) == 0) return "closure: the function's name";
                    o->name = JS_NewAtom(ctx, fname);
                    while (p < end && *p != '\n' && *p != ';') {
                        char x[160];
                        if (word_(&p, end, x, sizeof x) == 0) break;
                        char *eq = strchr(x, '=');
                        if (!eq) return "closure: each variable is <name>=<path>";
                        *eq = 0;
                        if (o->np == MAX_PATHS) return "closure: at most seven variables";
                        if (*(why = path_(ctx, eq + 1, params, np, 0, &o->p[o->np]))) return why;
                        o->vars[o->np] = JS_NewAtom(ctx, x);
                        o->np++;
                    }
                }
            } else if (strcmp(w, "absent") == 0) {
                o->op = OP_ABSENT;
                if (!ends_in_name_(&o->p[0])) return "absent <param>.<name>";
            } else if (strcmp(w, "false") == 0) {
                o->op = OP_FALSE;
            } else if (strcmp(w, "objarr:w") == 0) {
                /* objarr:w <array> <field>...: a fast Array of objects, each
                 * field (a path of names from an element, its last an own
                 * writable data property holding a Number) gathered */
                o->op = OP_OBJARR;
                o->writeback = 1;
                while (p < end && *p != '\n' && *p != ';') {
                    char x[128];
                    if (word_(&p, end, x, sizeof x) == 0) break;
                    if (o->np == MAX_PATHS) return "objarr: at most seven fields";
                    if (*(why = field_(ctx, x, &o->p[o->np]))) return why;
                    o->np++;
                }
                if (o->np < 2) return "objarr:w <array> <field>...";
                o->pslot = r->nptrs++;
                o->at = r->nin;
                r->nin += 2;   /* as a numarr's */
            } else if (strncmp(w, "numarr", 6) == 0) {
                o->op = OP_NUMARR;
                o->writeback = w[6] == ':';
                o->pslot = r->nptrs++;
                o->at = r->nin;
                r->nin += 2;   /* its length, then -1 */
            } else if (strcmp(w, "int") == 0 || strcmp(w, "num") == 0) {
                o->op = w[0] == 'i' ? OP_INT : OP_NUM;
                o->at = r->nin++;
            } else {
                /* ta:f32, ta:f32w, ta:u16|u32 ... : a typed array of those types; w = writable */
                o->op = OP_TA;
                const char *t = w + 3;
                while (*t) {
                    int n = 0;
                    while (t[n] && t[n] != '|') n++;
                    char one[16];
                    if (n >= 16) return "ta: a type name too long";
                    memcpy(one, t, n); one[n] = 0;
                    size_t ol = strlen(one);
                    if (ol > 0 && one[ol - 1] == 'w') { o->writable = 1; one[ol - 1] = 0; }
                    if (strcmp(one, "u8") == 0) o->types |= TA_BIT(JS_TYPED_ARRAY_UINT8);
                    else if (strcmp(one, "u8c") == 0) o->types |= TA_BIT(JS_TYPED_ARRAY_UINT8C);
                    else if (strcmp(one, "u16") == 0) o->types |= TA_BIT(JS_TYPED_ARRAY_UINT16);
                    else if (strcmp(one, "u32") == 0) o->types |= TA_BIT(JS_TYPED_ARRAY_UINT32);
                    else if (strcmp(one, "i32") == 0) o->types |= TA_BIT(JS_TYPED_ARRAY_INT32);
                    else if (strcmp(one, "f32") == 0) o->types |= TA_BIT(JS_TYPED_ARRAY_FLOAT32);
                    else if (strcmp(one, "f64") == 0) o->types |= TA_BIT(JS_TYPED_ARRAY_FLOAT64);
                    else return "ta: types are u8 u8c u16 u32 i32 f32 f64 (w: writable)";
                    t += n;
                    if (*t == '|') t++;
                }
                o->pslot = r->nptrs++;
                o->at = r->nin;
                r->nin += 2;   /* its length, then its JSTypedArrayEnum */
            }
            if (r->nin >= MAX_SLOTS || r->nptrs >= MAX_OPS) return "too many slots";
        } else if (strcmp(w, "ret") == 0) {
            char x[32];
            word_(&p, end, x, sizeof x);
            if (strcmp(x, "this") == 0) r->ret = RET_THIS;
            else if (strcmp(x, "undefined") == 0) r->ret = RET_UNDEFINED;
            else if (strcmp(x, "f64") == 0) r->ret = RET_F64;
            else return "ret is this, undefined or f64";
        } else if (w[0] == '#') {
            while (p < end && *p != '\n') p++;
        } else {
            return "unknown spec line (params, in, out, ret)";
        }
    }
    return "";
}

/* ---- the host's side ------------------------------------------------------ */

/* Installs __ae_route on q's global object, with `call` the routes' one
 * entry: call(index, in, out) -> 0 when it wrote out, else it declined. */
int accel_install(void *q, AccelCall call, int nroutes) {
    JSContext *ctx = ((AeQjsHead *)q)->ctx;
    JSRuntime *rt = JS_GetRuntime(ctx);
    if (JS_GetRuntimeOpaque(rt)) return -1;
    Accel *a = (Accel *)calloc(1, sizeof *a);
    a->ctx = ctx;
    a->call = call;
    a->nroutes = nroutes;
    a->routes = (AccelRoute *)calloc((size_t)(nroutes > 0 ? nroutes : 1), sizeof(AccelRoute));
    a->enabled = 1;
    JS_SetRuntimeOpaque(rt, a);
    JSValue g = JS_GetGlobalObject(ctx);
    JSValue f = JS_NewCFunction(ctx, route_, "__ae_route", 3);
    JS_SetPropertyStr(ctx, g, "__ae_route", f);
    JS_SetPropertyStr(ctx, g, "__ae_kernel", JS_NewCFunction(ctx, kernel_, "__ae_kernel", 1));
    JS_FreeValue(ctx, g);
    return 0;
}

static Accel *accel_q_(void *q) { return accel_of_(((AeQjsHead *)q)->ctx); }

/* Route idx's spec; "" when good, else why not. */
const char *accel_spec(void *q, int idx, const void *name_s, const void *spec_s) {
    Accel *a = accel_q_(q);
    if (!a || idx < 0 || idx >= a->nroutes) return "no such route";
    AccelRoute *r = &a->routes[idx];
    const char *why = parse_spec_(a->ctx, r, aether_string_data(spec_s), aether_string_length(spec_s));
    size_t nn = aether_string_length(name_s);
    r->name = (char *)malloc(nn + 1);
    memcpy(r->name, aether_string_data(name_s), nn);
    r->name[nn] = 0;
    return why;
}

void accel_set_enabled(void *q, int on) { Accel *a = accel_q_(q); if (a) a->enabled = on; }
long accel_hits(void *q, int idx) { Accel *a = accel_q_(q); return (a && idx >= 0 && idx < a->nroutes) ? (long)a->routes[idx].hits : -1; }
long accel_falls(void *q, int idx) { Accel *a = accel_q_(q); return (a && idx >= 0 && idx < a->nroutes) ? (long)a->routes[idx].falls : -1; }
