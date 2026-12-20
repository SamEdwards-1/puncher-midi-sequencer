/*
 * midiseq_engine.h: per-instance C ABI of the shared Rust sequencer engine
 * (#423). Implemented by packages/engine-wasm/native (static library
 * midiseq_native.lib, built with `cargo build --release -p midiseq-native`).
 *
 * Hand-written, and the contract: native/src/lib.rs implements it, and
 * compile-time asserts on both sides (lib.rs, instance.rs and
 * tests/c/two_instances.cpp) pin every size and offset below. Bump
 * MIDISEQ_ABI_VERSION for any change to a signature, layout, result code
 * or documented semantics.
 *
 * Model
 * - Handles are opaque and owned by the caller: an engine (one per plugin
 *   instance), a prepared patch and a prepared snapshot. Each comes from its
 *   create/prepare function and goes back through its destroy function,
 *   exactly once. Destroy functions accept NULL. Using a handle after
 *   destroying it is undefined behaviour.
 * - Engines share no state: no globals, no thread-locals. Different handles
 *   may be used on different threads at the same time. One handle must not
 *   be used by two threads at once; the caller serializes (a lock-free
 *   control/process handoff is #424's job).
 * - Control side vs process thread. Functions marked [control] allocate or
 *   free and belong off the audio callback: prepare, destroy, create,
 *   reserve_events, the document functions and snapshot export. Functions
 *   marked [process] allocate and free nothing, engine included (#424):
 *   swap_patch and swap_snapshot are O(1) swaps that hand the previous
 *   patch/state back for destruction on the control side, and reset (since
 *   ABI 2), start, render, stop and panic run on storage that
 *   create and prepare reserved to fixed bounds (4 voices, 64 steps, 16
 *   notes, MIDISEQ_MAX_STEP_ENVELOPES). They take no locks and do no I/O.
 * - Patches and snapshots arrive as MSQB v1 command messages (the browser's
 *   binary protocol, packages/core/src/binary/PROTOCOL.md) with exactly one
 *   `patch` (tag 2), `runtimePatch` (20) or `restore` (12) record, checked
 *   by the same validators as the browser's WASM receiver. Header sequence,
 *   revision, run, job and engine are ignored. The only JSON is a saved
 *   document (midiseq_document_prepare, #429), read on the control side.
 * - Events go to caller-provided arrays of MidiseqEvent (8-byte aligned),
 *   which may be uninitialised: slots are only written, never read.
 *   Nothing is dropped or split: a render runs only as many work units as
 *   fit; stop and panic release notes only if every note-off fits.
 * - Errors are result codes. A call that returns an error changes nothing
 *   and writes no event slot; `*out_written` (when non-NULL) is set to 0.
 * - A Rust panic is a bug. It aborts the process (panic = "abort"; Rust
 *   also aborts on any panic escaping an extern "C" function) and never
 *   unwinds into C++. Allocation failure while preparing or creating also
 *   aborts; only the event reservation reports MIDISEQ_ERR_ALLOCATION.
 */
#ifndef MIDISEQ_ENGINE_H
#define MIDISEQ_ENGINE_H

#include <stddef.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

/* 2 (#429): documents, snapshot export, MidiseqBytes, MIDISEQ_ERR_VERSION.
 * 3 (#457): midiseq_engine_set_host_meter; patches may carry signatures. */
#define MIDISEQ_ABI_VERSION 3u

/* ---- Result codes (int32_t) ------------------------------------------ */
typedef int32_t MidiseqResult;
#define MIDISEQ_OK 0                 /* complete */
#define MIDISEQ_PARTIAL 1            /* render stopped before its target; call again */
#define MIDISEQ_ERR_NULL (-1)        /* a required pointer was NULL */
#define MIDISEQ_ERR_ABI (-2)         /* struct_size or abi_version mismatch */
#define MIDISEQ_ERR_INVALID_ARGUMENT (-3) /* value outside its domain, misaligned buffer */
#define MIDISEQ_ERR_MALFORMED (-4)   /* message failed decoding or validation */
#define MIDISEQ_ERR_LIMIT (-5)       /* message over a size cap (32 MiB, record/item caps,
                                        MIDISEQ_MAX_STEP_ENVELOPES) */
#define MIDISEQ_ERR_CAPACITY (-6)    /* event buffer or reservation too small; nothing changed */
#define MIDISEQ_ERR_STATE (-7)       /* refused now: it would drop a held note */
#define MIDISEQ_ERR_ALLOCATION (-8)  /* event reservation refused by the allocator */
#define MIDISEQ_ERR_VERSION (-9)     /* a document saved by a newer version (#429) */

/* ---- Handles ---------------------------------------------------------- */
typedef struct MidiseqEngine MidiseqEngine;
typedef struct MidiseqPatch MidiseqPatch;
typedef struct MidiseqSnapshot MidiseqSnapshot;

/* ---- Records ---------------------------------------------------------- */
#define MIDISEQ_EVENT_NOTE_ON 1
#define MIDISEQ_EVENT_NOTE_OFF 2
#define MIDISEQ_EVENT_PROGRAM 3
#define MIDISEQ_EVENT_CC 4
#define MIDISEQ_EVENT_STEP 5
#define MIDISEQ_EVENT_DOT 6
#define MIDISEQ_NO_VOICE 255u /* MidiseqEvent.voice of CC and step events */
#define MIDISEQ_NONE 255u     /* "none" for optional step/voice arguments */
#define MIDISEQ_CC_SOURCE_STEP 0
#define MIDISEQ_CC_SOURCE_MODULATION 1 /* step envelope on a modulation CC */
#define MIDISEQ_CC_SOURCE_MOD_OUT 2

/*
 * One event, 40 bytes. Field use by kind:
 *   NOTE_ON   value=note velocity=velocity voice channel
 *   NOTE_OFF  value=note voice channel
 *   PROGRAM   number=program voice channel
 *   CC        value=cc value number=cc detail=source channel voice=255
 *   STEP      number=step detail=position voice_dots[4] voice=255 channel=0
 *   DOT       number=dot voice
 * Unused fields are 0. note, velocity and cc value are integral 0..127;
 * voice 0..3; channel 1..16. `beat` is in the beats passed to start/render.
 */
typedef struct MidiseqEvent {
  double beat;      /* 0 */
  double value;     /* 8 */
  double velocity;  /* 16 */
  uint8_t kind;     /* 24 */
  uint8_t voice;    /* 25 */
  uint8_t channel;  /* 26 */
  uint8_t number;   /* 27 */
  uint8_t detail;   /* 28 */
  uint8_t reserved0[3];
  uint8_t voice_dots[4]; /* 32 */
  uint32_t reserved1;
} MidiseqEvent;

typedef struct MidiseqEngineConfig {
  uint32_t struct_size;    /* sizeof(MidiseqEngineConfig) */
  uint32_t abi_version;    /* MIDISEQ_ABI_VERSION */
  uint32_t seed;           /* RNG seed; the browser default is 1 */
  uint32_t event_capacity; /* largest event array the caller will pass, max 1048576;
                              at least 4 are reserved, so stop/panic always fit */
  double accent_amount;    /* finite; the browser default is 20 */
} MidiseqEngineConfig;

/* Performance controls, as the binary `controls` record carries them. */
#define MIDISEQ_ACTION_HOLD 1u
#define MIDISEQ_ACTION_SYNC 2u
#define MIDISEQ_ACTION_FLIP 4u
#define MIDISEQ_ACTION_TRANSPOSE 8u
typedef struct MidiseqControls {
  uint32_t struct_size;   /* sizeof(MidiseqControls) */
  uint8_t present;        /* MIDISEQ_ACTION_* bits to set */
  uint8_t values;         /* their values; no bit outside `present` */
  uint8_t selected_voice; /* 0..3, or MIDISEQ_NONE to keep */
  uint8_t has_accent;     /* 0 keep accent, 1 set accent_amount */
  double accent_amount;   /* finite when has_accent */
} MidiseqControls;

typedef struct MidiseqRender {
  double beat;              /* target when done, else the next pending unit's beat */
  uint32_t spent;           /* work units run */
  uint32_t written;         /* events written to the front of the array */
  uint8_t done;             /* 1 when the target beat was reached */
  uint8_t capacity_limited; /* 1 when capacity, not budget, stopped it */
  uint8_t reserved[6];
} MidiseqRender;

typedef struct MidiseqEngineStatus {
  double next_step_beat;
  uint32_t position;
  uint8_t is_started;
  uint8_t reserved[3];
} MidiseqEngineStatus;

typedef struct MidiseqCapacity {
  uint32_t events_per_unit; /* event slots one render work unit can need now */
  uint32_t event_capacity;  /* slots reserved; no call uses more */
  uint32_t held_notes;      /* slots a stop or panic needs now */
  uint32_t reserved;
} MidiseqCapacity;

#define MIDISEQ_ERROR_MESSAGE_BYTES 248
typedef struct MidiseqError {
  uint32_t wire_code;   /* MSQB error code: 0 malformed, 2 limit, ... */
  uint32_t message_len; /* bytes before the NUL */
  char message[MIDISEQ_ERROR_MESSAGE_BYTES]; /* UTF-8, NUL-terminated, truncated */
} MidiseqError;

/* ---- Version ---------------------------------------------------------- */
/* Returns MIDISEQ_ABI_VERSION of the linked library; refuse to run on a mismatch. */
uint32_t midiseq_abi_version(void);

/* ---- Preparation [control] -------------------------------------------- */
/*
 * Decode, validate and index a patch message. On MIDISEQ_OK *out_patch owns a
 * new handle; otherwise it is NULL. `out_error` (optional) is filled on
 * MALFORMED and LIMIT and left untouched on any other result, including OK.
 * `bytes` may be NULL only when `len` is 0. Returns MALFORMED or LIMIT for
 * bad input; a message with a `restore` record is MALFORMED here. A patch
 * with a step of more than MIDISEQ_MAX_STEP_ENVELOPES envelopes is LIMIT:
 * the bound the engine's per-step CC dedupe store is reserved for.
 */
#define MIDISEQ_MAX_STEP_ENVELOPES 2048u /* one per CC (128) and channel (16) */
MidiseqResult midiseq_patch_prepare(const uint8_t* bytes, size_t len,
                                    MidiseqPatch** out_patch,
                                    MidiseqError* out_error);
void midiseq_patch_destroy(MidiseqPatch* patch);

/* As midiseq_patch_prepare, for a message whose one record is `restore`. */
MidiseqResult midiseq_snapshot_prepare(const uint8_t* bytes, size_t len,
                                       MidiseqSnapshot** out_snapshot,
                                       MidiseqError* out_error);
void midiseq_snapshot_destroy(MidiseqSnapshot* snapshot);

/* ---- Lifetime [control] ----------------------------------------------- */
/*
 * Create an engine, stopped, from a prepared patch. On MIDISEQ_OK the engine
 * owns the patch and *patch_inout is set to NULL; on any error the caller
 * still owns the patch and *patch_inout is unchanged (same pointer).
 * Reserves config->event_capacity event slots.
 */
MidiseqResult midiseq_engine_create(const MidiseqEngineConfig* config,
                                    MidiseqPatch** patch_inout,
                                    MidiseqEngine** out_engine);
void midiseq_engine_destroy(MidiseqEngine* engine);

/* Grow the reserved event capacity (never shrinks). */
MidiseqResult midiseq_engine_reserve_events(MidiseqEngine* engine,
                                            uint32_t capacity);

/*
 * Return the transport to a new engine's state: stopped, RNG at the creation
 * seed. Actions, selected voice and accent are kept. MIDISEQ_ERR_STATE while
 * a note is held: stop or panic first.
 * [process] since ABI 2 (#429): in place, allocating and freeing nothing,
 * so the host transport can reset at every play from the top and render
 * the same notes each time — also after a restored snapshot, whose RNG a
 * reset replaces with the creation seed (see midiseq_engine_snapshot_export).
 */
MidiseqResult midiseq_engine_reset(MidiseqEngine* engine);

/* ---- Adoption [process] ----------------------------------------------- */
/*
 * Adopt the patch in *patch_inout and put the engine's previous patch into
 * that same handle (the pointer does not change), for the caller to destroy
 * on the control side. Transport state is kept (as the browser's
 * runtimePatch does).
 */
MidiseqResult midiseq_engine_swap_patch(MidiseqEngine* engine,
                                        MidiseqPatch** patch_inout);
/*
 * Adopt the state in *snapshot_inout and put the engine's previous state into
 * that same handle, to destroy on the control side. MIDISEQ_ERR_STATE, with
 * the handle untouched, while a note is held.
 */
MidiseqResult midiseq_engine_swap_snapshot(MidiseqEngine* engine,
                                           MidiseqSnapshot** snapshot_inout);

/* ---- Performance and transport [process] ------------------------------ */
MidiseqResult midiseq_engine_set_controls(MidiseqEngine* engine,
                                          const MidiseqControls* controls);
/*
 * Follow the host's time signature (#457): `numerator` (1..99) over
 * `denominator` (1, 2, 4, 8, 16 or 32), with a bar starting on
 * `anchor_beat` (VST3 barPositionMusic), replaces the patch's signatures for
 * every pace counted in bars; `numerator` 0 goes back to the patch's.
 * `now_beat` is where the next render starts: a step or dot paced in bars
 * that is still pending is re-timed from where it started under the new
 * signature, landing no earlier than `now_beat`, so a change the host
 * reports a block late still lands on its bar line. Call it each block
 * before rendering; an unchanged meter changes nothing.
 * MIDISEQ_ERR_INVALID_ARGUMENT, changing nothing, for anything else or a
 * non-finite beat.
 */
MidiseqResult midiseq_engine_set_host_meter(MidiseqEngine* engine, uint32_t numerator,
                                            uint32_t denominator, double anchor_beat,
                                            double now_beat);
/* Queue step 0..63 to enter next, or MIDISEQ_NONE to clear the queue. */
MidiseqResult midiseq_engine_queue(MidiseqEngine* engine, uint8_t step);
/*
 * Start at `beat` (finite) from step 0..63, or MIDISEQ_NONE for the first
 * playable step. Resets the transport state in place. MIDISEQ_ERR_STATE,
 * changing nothing, while a note is held (capacity's held_notes > 0): a
 * restart would forget the note without its note-off and leave it stuck in
 * the instrument. Call stop or panic first; they emit the note-offs.
 */
MidiseqResult midiseq_engine_start(MidiseqEngine* engine, double beat,
                                   uint8_t from_step);
/*
 * Release every held note at `beat` (finite) and halt the transport.
 * MIDISEQ_ERR_CAPACITY, changing nothing, unless all note-offs fit
 * (MidiseqCapacity.held_notes, at most 4).
 */
MidiseqResult midiseq_engine_stop(MidiseqEngine* engine, double beat,
                                  MidiseqEvent* events, uint32_t capacity,
                                  uint32_t* out_written);
/* midiseq_engine_stop that also clears the queued step (host MIDI panic). */
MidiseqResult midiseq_engine_panic(MidiseqEngine* engine, double beat,
                                   MidiseqEvent* events, uint32_t capacity,
                                   uint32_t* out_written);
/*
 * Render towards `to_beat` (finite), running at most `budget` work units and
 * at most min(capacity, reserved) / events_per_unit of them. MIDISEQ_OK when
 * the target was reached; MIDISEQ_PARTIAL when budget or capacity stopped it
 * (call again with the same target to continue, nothing is lost).
 * MIDISEQ_ERR_CAPACITY, changing nothing, when the transport is started and
 * not even one work unit fits. A stopped engine renders nothing and is done.
 * *out_render is zeroed on error.
 */
MidiseqResult midiseq_engine_render(MidiseqEngine* engine, double to_beat,
                                    uint32_t budget, MidiseqEvent* events,
                                    uint32_t capacity,
                                    MidiseqRender* out_render);

/* ---- Status [process] ------------------------------------------------- */
MidiseqResult midiseq_engine_status(const MidiseqEngine* engine,
                                    MidiseqEngineStatus* out_status);
MidiseqResult midiseq_engine_capacity(const MidiseqEngine* engine,
                                      MidiseqCapacity* out_capacity);

/* ---- Saved state [control] (#429) -------------------------------------- */
/*
 * Documents. A document is a midiseq patch file, exactly as the browser app
 * saves one: UTF-8 JSON {"format":"midiseq","version":N,"patch":{...}}, any
 * N from 1 to MIDISEQ_FILE_VERSION (extra fields such as app, savedAt, ui
 * are ignored). Preparing one does on the control side what the browser
 * does on open and the editor does on every edit, with no editor:
 *   1. parseFile: the pre-check renames, the full patch schema (with its
 *      normalisations) and every version migration up to the current one;
 *   2. enginePatch: the Preset/Euclidean rhythms the engine plays;
 *   3. midiseq_patch_prepare's decoder and validators on the result.
 * The Rust port (packages/engine-wasm/src/document) is held to the
 * TypeScript by fixtures the TypeScript tests generate, error text included.
 * Browser instrument metadata is not part of a patch and is dropped (#425).
 *
 * Results: OK; MALFORMED (not JSON, not a midiseq file, a field out of
 * range; out_error says where, e.g. "patch.tempo: Too big: expected at most
 * 400"); VERSION (saved by a newer version: keep what you have); LIMIT (over
 * MIDISEQ_MAX_FILE_BYTES or an engine bound). `len` 0 is MALFORMED.
 * On error *out_document is NULL and out_error (optional) is filled.
 */
#define MIDISEQ_FILE_VERSION 14u
#define MIDISEQ_MAX_FILE_BYTES (16u * 1024u * 1024u)
typedef struct MidiseqDocument MidiseqDocument;
MidiseqResult midiseq_document_prepare(const uint8_t* bytes, size_t len,
                                       MidiseqDocument** out_document,
                                       MidiseqError* out_error);
/* The version the document was saved at (before migration); 0 for NULL. */
uint32_t midiseq_document_saved_version(const MidiseqDocument* document);
/*
 * The migrated patch as compact UTF-8 JSON (object keys sorted): the patch
 * object alone, what native keeps as its document and the editor adopts.
 * Valid until the document is destroyed.
 */
MidiseqResult midiseq_document_patch_json(const MidiseqDocument* document,
                                          const uint8_t** out_bytes, size_t* out_len);
/*
 * Moves the prepared engine patch out into *out_patch, a handle owned by the
 * caller as from midiseq_patch_prepare (create an engine from it or swap it
 * in). Once only: a second call is MIDISEQ_ERR_STATE with *out_patch NULL.
 */
MidiseqResult midiseq_document_take_patch(MidiseqDocument* document,
                                          MidiseqPatch** out_patch);
void midiseq_document_destroy(MidiseqDocument* document);

/* Owned bytes from an export; data stays valid until destroyed. */
typedef struct MidiseqBytes MidiseqBytes;
MidiseqResult midiseq_bytes_data(const MidiseqBytes* bytes, const uint8_t** out_data,
                                 size_t* out_len);
void midiseq_bytes_destroy(MidiseqBytes* bytes);

/*
 * The engine's state for a saved project, as an MSQB message with one
 * `restore` record: midiseq_snapshot_prepare reads it back, and
 * midiseq_engine_swap_snapshot adopts it. Saved-state policy: the transport
 * is stopped and reset as start would reset it (no held notes, no queued
 * step, no transport beats); the RNG, actions, navigation direction and
 * selected voice are kept, so a restored project plays on as the saved one
 * would have. [control]: allocates, and must not overlap a process call on
 * the same engine — export from whichever thread owns the engine at that
 * moment (the plug-in's process thread lends it to the control side while
 * the host is stopped: plugin/EngineRunner.h).
 */
MidiseqResult midiseq_engine_snapshot_export(const MidiseqEngine* engine,
                                             MidiseqBytes** out_bytes,
                                             MidiseqError* out_error);

#ifdef __cplusplus
} /* extern "C" */
#endif

#endif /* MIDISEQ_ENGINE_H */
