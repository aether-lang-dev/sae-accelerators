// SPDX-FileCopyrightText: 2026 Aether language developers and contributors
// SPDX-License-Identifier: MIT
/* sae-accelerators: io, the one thing a kernel or a route can touch.
 *
 * The dispatcher (accel_route.c) fills an AccelIo for each call: the
 * arrays the spec named (a typed array's own storage, or a copy the
 * dispatcher made), each with its length, element type and whether it may
 * be written, and the numbers the spec named. A kernel gets the AccelIo as
 * an opaque io.Io and reaches the arrays only through these accessors.
 * Every access is checked: the array number, the index, the element type,
 * and for a write that the array is writable. A failed check reads 0 and
 * writes nothing, and marks the call faulted; the dispatcher then disables
 * the route and throws. So a kernel cannot touch memory outside what it was
 * handed, however it is written.
 *
 * It also records whether anything was written: a kernel that declines
 * after writing has broken its contract (the JavaScript would then run on
 * half-written arrays), and the dispatcher treats that as a fault too.
 *
 * Field types are chosen so a store to a float array cannot alias them
 * (strict aliasing), so the compiler may keep lengths and types in
 * registers across a kernel's loop. */
#ifndef ACCEL_IO_H
#define ACCEL_IO_H
#include <stdint.h>
#include <math.h>

#define ACCEL_IO_ARRAYS 16
#define ACCEL_IO_NUMS 64

/* Element types: quickjs-ng's JSTypedArrayEnum values. */
enum { ACCEL_U8C = 0, ACCEL_I8 = 1, ACCEL_U8 = 2, ACCEL_I16 = 3, ACCEL_U16 = 4, ACCEL_I32 = 5, ACCEL_U32 = 6,
       ACCEL_F32 = 10, ACCEL_F64 = 11 };

typedef struct AccelIo {
    void *p[ACCEL_IO_ARRAYS];
    int64_t n[ACCEL_IO_ARRAYS];        /* length, in elements of the array's own type */
    /* How many elements of each width fit in the array's bytes, for reads
     * (r*) and for writes (w*: 0 when the array may not be written). An
     * access is safe when its index is below the limit for its width: one
     * comparison. Reading an array through another width's accessor stays
     * inside its bytes; the spec's declared types keep kernels from it. */
    int64_t r1[ACCEL_IO_ARRAYS], r2[ACCEL_IO_ARRAYS], r4[ACCEL_IO_ARRAYS], r8[ACCEL_IO_ARRAYS];
    int64_t w1[ACCEL_IO_ARRAYS], w2[ACCEL_IO_ARRAYS], w4[ACCEL_IO_ARRAYS], w8[ACCEL_IO_ARRAYS];
    int16_t type[ACCEL_IO_ARRAYS];     /* ACCEL_* */
    int16_t writable[ACCEL_IO_ARRAYS];
    double num[ACCEL_IO_NUMS];
    int16_t narrays, nnums;
    int32_t wrote;                     /* set by every write */
    int32_t fault;                     /* set by any failed check */
} AccelIo;

/* Fills the limits of array k from its length, element size and writability
 * (the dispatcher calls it; nothing else writes an AccelIo). */
static inline void accel_io_limits(AccelIo *t, int k, int64_t n, int size, int writable) {
    int64_t bytes = n * size;
    t->n[k] = n;
    t->r1[k] = bytes; t->r2[k] = bytes / 2; t->r4[k] = bytes / 4; t->r8[k] = bytes / 8;
    t->w1[k] = writable ? bytes : 0; t->w2[k] = writable ? bytes / 2 : 0;
    t->w4[k] = writable ? bytes / 4 : 0; t->w8[k] = writable ? bytes / 8 : 0;
    t->writable[k] = (int16_t)(writable ? 1 : 0);
}
/* Only the counts: an array number at or past narrays is refused by every
 * accessor, so the slots beyond it are never read. */
static inline void accel_io_clear(AccelIo *t) {
    t->narrays = 0; t->nnums = 0; t->wrote = 0; t->fault = 0;
}

/* narrays is 16-bit and nothing a kernel stores aliases it, so in a loop
 * the compiler keeps it, and k (a literal), in registers: the per-access
 * cost is the index's one comparison. */
#define ACCEL_IN(t, k, i, lim) __builtin_expect((uint32_t)(k) < (uint32_t)(t)->narrays && (uint64_t)(i) < (uint64_t)(t)->lim[k], 1)

static inline int64_t accel_io_len(void *io, int k) {
    AccelIo *t = (AccelIo *)io;
    if ((uint32_t)k >= (uint32_t)t->narrays) { t->fault = 1; return 0; }
    return t->n[k];
}
static inline int accel_io_type(void *io, int k) {
    AccelIo *t = (AccelIo *)io;
    if ((uint32_t)k >= (uint32_t)t->narrays) { t->fault = 1; return -1; }
    return t->type[k];
}
static inline double accel_io_num(void *io, int s) {
    AccelIo *t = (AccelIo *)io;
    if ((uint32_t)s >= (uint32_t)t->nnums) { t->fault = 1; return 0; }
    return t->num[s];
}
static inline double accel_io_f32(void *io, int k, int64_t i) {
    AccelIo *t = (AccelIo *)io;
    if (!ACCEL_IN(t, k, i, r4)) { t->fault = 1; return 0; }
    return ((const float *)t->p[k])[i];
}
static inline void accel_io_set_f32(void *io, int k, int64_t i, double v) {
    AccelIo *t = (AccelIo *)io;
    if (!ACCEL_IN(t, k, i, w4)) { t->fault = 1; return; }
    ((float *)t->p[k])[i] = (float)v;
    t->wrote = 1;
}
static inline double accel_io_f64(void *io, int k, int64_t i) {
    AccelIo *t = (AccelIo *)io;
    if (!ACCEL_IN(t, k, i, r8)) { t->fault = 1; return 0; }
    return ((const double *)t->p[k])[i];
}
static inline void accel_io_set_f64(void *io, int k, int64_t i, double v) {
    AccelIo *t = (AccelIo *)io;
    if (!ACCEL_IN(t, k, i, w8)) { t->fault = 1; return; }
    ((double *)t->p[k])[i] = v;
    t->wrote = 1;
}
/* An integer element of a Uint8/Uint8Clamped/Uint16/Uint32/Int32 array,
 * whichever it is (an index array, a byte buffer). */
static inline int64_t accel_io_int(void *io, int k, int64_t i) {
    AccelIo *t = (AccelIo *)io;
    if ((uint32_t)k >= (uint32_t)t->narrays) { t->fault = 1; return 0; }
    switch (t->type[k]) {
    case ACCEL_U8: case ACCEL_U8C:
        if ((uint64_t)i < (uint64_t)t->r1[k]) return ((const uint8_t *)t->p[k])[i];
        break;
    case ACCEL_U16:
        if ((uint64_t)i < (uint64_t)t->r2[k]) return ((const uint16_t *)t->p[k])[i];
        break;
    case ACCEL_U32:
        if ((uint64_t)i < (uint64_t)t->r4[k]) return ((const uint32_t *)t->p[k])[i];
        break;
    case ACCEL_I32:
        if ((uint64_t)i < (uint64_t)t->r4[k]) return ((const int32_t *)t->p[k])[i];
        break;
    }
    t->fault = 1;
    return 0;
}
/* ECMAScript's ToInt32's bits (ToUint32): NaN and the infinities 0, else
 * the number truncated, modulo 2^32. */
static inline uint32_t accel_io_uint32_of(double v) {
    if (!isfinite(v)) return 0;
    double d = fmod(trunc(v), 4294967296.0);
    if (d < 0) d += 4294967296.0;
    return (uint32_t)d;
}
/* A Number stored into an integer element of a Uint8/Uint8Clamped/Uint16/
 * Uint32/Int32 array, whichever it is, converted as a typed array's store
 * converts it (quickjs-ng's): a Uint8ClampedArray's ToUint8Clamp (NaN and
 * anything not over 0 is 0, 255 and over 255, else rounded to the nearest,
 * a half to even: lrint in the default rounding mode, as quickjs-ng's),
 * the others' low bits of ToInt32. */
static inline void accel_io_set_int(void *io, int k, int64_t i, double v) {
    AccelIo *t = (AccelIo *)io;
    if ((uint32_t)k >= (uint32_t)t->narrays) { t->fault = 1; return; }
    switch (t->type[k]) {
    case ACCEL_U8C:
        if ((uint64_t)i < (uint64_t)t->w1[k]) {
            ((uint8_t *)t->p[k])[i] = !(v > 0) ? 0 : v >= 255 ? 255 : (uint8_t)lrint(v);
            t->wrote = 1;
            return;
        }
        break;
    case ACCEL_U8:
        if ((uint64_t)i < (uint64_t)t->w1[k]) { ((uint8_t *)t->p[k])[i] = (uint8_t)accel_io_uint32_of(v); t->wrote = 1; return; }
        break;
    case ACCEL_U16:
        if ((uint64_t)i < (uint64_t)t->w2[k]) { ((uint16_t *)t->p[k])[i] = (uint16_t)accel_io_uint32_of(v); t->wrote = 1; return; }
        break;
    case ACCEL_U32:
        if ((uint64_t)i < (uint64_t)t->w4[k]) { ((uint32_t *)t->p[k])[i] = accel_io_uint32_of(v); t->wrote = 1; return; }
        break;
    case ACCEL_I32:
        if ((uint64_t)i < (uint64_t)t->w4[k]) { ((int32_t *)t->p[k])[i] = (int32_t)accel_io_uint32_of(v); t->wrote = 1; return; }
        break;
    }
    t->fault = 1;
}
/* Whether two arrays share any byte (a kernel that writes one while
 * reading the other declines when they do). */
static inline int accel_io_overlap(void *io, int a, int b) {
    AccelIo *t = (AccelIo *)io;
    if ((uint32_t)a >= (uint32_t)t->narrays || (uint32_t)b >= (uint32_t)t->narrays) { t->fault = 1; return 1; }
    if (t->r1[a] == 0 || t->r1[b] == 0) return 0;
    uintptr_t pa = (uintptr_t)t->p[a], pb = (uintptr_t)t->p[b];
    return pa < pb + (uintptr_t)t->r1[b] && pb < pa + (uintptr_t)t->r1[a];
}
/* Maths a kernel may need that std.math lacks, the C library's own, as
 * quickjs-ng calls it (Math.hypot(x, y, z) is hypot(hypot(x, y), z)). */
static inline double accel_io_hypot(double x, double y) { return hypot(x, y); }
#endif
