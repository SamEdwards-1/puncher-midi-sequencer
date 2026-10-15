# Local ABI phase evidence

Run `node scripts/build-engine-wasm.mjs`, then
`node packages/core/src/wasm/measureAbi.mjs` from the repository root.
[abiMeasurements.json](abiMeasurements.json) contains the full sample counts,
min/median/p95/max for each phase and module memory high-water marks.

This capture used implementation head `1af1e75e21e5c220c3c7fe2b26196170c3f38b8a`,
Node 24.21.0, Windows x64 and an Intel i7-10750H. The later review corrections
(native nonfinite-event rollback and Clippy cleanup) have not been recaptured.
This is a local microbenchmark, not the schema2 production boundary harness or a performance
gate. Binary and explicit legacy JSON-debug use separate module instances and
identical finite fixtures. Each fixture has 64 steps, four notes per step and one
CC envelope per step with 2 or 256 points. Render state is reset identically before
each sample. First-create is one first invocation per module (instantiation and
compilation excluded); it is not a cold browser-start measurement. Warm operations
have 10 untimed warmups and 100 samples, except create (50 sparse/20 dense) and dense
JSON full-patch edits (20). Fixed operation order and uncontrolled OS/GC/frequency
mean these distributions cannot establish universal speedup or a causal
sparse-vs-dense scaling ratio.

Each call reports input/output bytes, TS encode, registered allocation, input
copy, native invoke, owned output copy, TS inspect/decode, and input free.
Native invoke includes full preflight validation, native conversion, rollback
state copy, engine work and output encoding; it is **not pure Rust compute**.
Cold binary patches use a bounded value tree followed by typed conversion and
index construction. Controls/scalars/points parse fixed records, with no
resident patch clone. A Snapshot/runtime copy is still made once per touched
existing engine per invocation for rollback; this fixture has only one active
envelope at a time. Point edits carry the selected envelope's full point array,
not one breakpoint alone.

`phaseSumMs` is the per-sample sum of the instrumented phases, then summarized,
not wall-clock end-to-end latency. It excludes patch-diff construction, rhythm
expansion, render-reset preparation and create-dispose cleanup. Codec/copy
allocation and validation inside the named phases are included. The object
facade's inspect and object decode are included; raw batchBuffer users omit the
event-object decode. JSON scalar/point edits use the old full-patch operation,
because ABI1 had no incremental edit operation. Render calls include the binary
facade's control resync after restore. Output byte counts differ because binary
returns typed records/final status while JSON returns its legacy object wrapper.

## Captured medians

All times below are milliseconds; copy is input+output copy medians. Separate
allocation/free distributions and tails are retained in the JSON.

| Fixture | Format | Operation | Input B | Output B | Encode | Copy | Invoke | Decode | Phase sum |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 64x2 | binary | first-create | 21384 | 104 | 5.0274 | 0.0384 | 13.1750 | 1.2983 | 20.2817 |
| 64x2 | json-debug | first-create | 23458 | 69 | 0.6732 | 0.0168 | 5.1548 | 0.0879 | 5.9771 |
| 64x2 | binary | create | 21384 | 104 | 0.9579 | 0.0149 | 1.5149 | 0.0817 | 2.6958 |
| 64x2 | json-debug | create | 23458 | 70 | 0.5972 | 0.0079 | 0.3675 | 0.0212 | 1.0225 |
| 64x2 | binary | control | 88 | 88 | 0.0122 | 0.0025 | 0.0067 | 0.0152 | 0.0409 |
| 64x2 | json-debug | control | 48 | 72 | 0.0070 | 0.0031 | 0.0053 | 0.0063 | 0.0247 |
| 64x2 | binary | scalar-edit | 96 | 88 | 0.0137 | 0.0035 | 0.0100 | 0.0175 | 0.0478 |
| 64x2 | json-debug | scalar-edit | 23454 | 72 | 0.4128 | 0.0053 | 0.2435 | 0.0130 | 0.6901 |
| 64x2 | binary | point-edit | 128 | 88 | 0.0162 | 0.0032 | 0.0094 | 0.0150 | 0.0467 |
| 64x2 | json-debug | point-edit | 23455 | 72 | 0.6224 | 0.0088 | 0.3577 | 0.0238 | 1.0363 |
| 64x2 | binary | render | 112 | 312 | 0.0300 | 0.0057 | 0.0845 | 0.0865 | 0.2154 |
| 64x2 | json-debug | render | 48 | 552 | 0.0083 | 0.0045 | 0.0593 | 0.0235 | 0.0970 |
| 64x2 | binary | snapshot | 72 | 1688 | 0.0153 | 0.0050 | 0.0797 | 0.1271 | 0.2309 |
| 64x2 | json-debug | snapshot | 24 | 1549 | 0.0063 | 0.0037 | 0.0183 | 0.0293 | 0.0607 |
| 64x2 | binary | restore | 1552 | 88 | 0.0719 | 0.0050 | 0.0826 | 0.0220 | 0.1870 |
| 64x2 | json-debug | restore | 1076 | 71 | 0.0552 | 0.0040 | 0.0272 | 0.0082 | 0.0973 |
| 64x256 | binary | first-create | 460296 | 104 | 22.6900 | 0.0459 | 26.0133 | 0.0900 | 49.0821 |
| 64x256 | json-debug | first-create | 546978 | 69 | 17.7444 | 0.0623 | 5.4838 | 0.0346 | 23.5451 |
| 64x256 | binary | create | 460296 | 104 | 10.4341 | 0.0335 | 11.6647 | 0.0417 | 24.1538 |
| 64x256 | json-debug | create | 546978 | 70 | 10.1409 | 0.0364 | 3.7488 | 0.0264 | 14.2346 |
| 64x256 | binary | control | 88 | 88 | 0.0059 | 0.0013 | 0.0031 | 0.0066 | 0.0179 |
| 64x256 | json-debug | control | 48 | 72 | 0.0026 | 0.0013 | 0.0016 | 0.0024 | 0.0087 |
| 64x256 | binary | scalar-edit | 96 | 88 | 0.0048 | 0.0013 | 0.0034 | 0.0056 | 0.0159 |
| 64x256 | json-debug | scalar-edit | 546974 | 72 | 8.1316 | 0.0324 | 2.7764 | 0.0259 | 11.2346 |
| 64x256 | binary | point-edit | 4192 | 88 | 0.0735 | 0.0024 | 0.0146 | 0.0108 | 0.1032 |
| 64x256 | json-debug | point-edit | 546975 | 72 | 7.9385 | 0.0302 | 2.7601 | 0.0245 | 10.6283 |
| 64x256 | binary | render | 112 | 664 | 0.0159 | 0.0034 | 0.0521 | 0.0731 | 0.1480 |
| 64x256 | json-debug | render | 48 | 1670 | 0.0042 | 0.0026 | 0.0382 | 0.0228 | 0.0724 |
| 64x256 | binary | snapshot | 72 | 1688 | 0.0047 | 0.0016 | 0.0326 | 0.0386 | 0.0791 |
| 64x256 | json-debug | snapshot | 24 | 1551 | 0.0037 | 0.0021 | 0.0119 | 0.0219 | 0.0409 |
| 64x256 | binary | restore | 1552 | 88 | 0.0498 | 0.0029 | 0.0563 | 0.0113 | 0.1251 |
| 64x256 | json-debug | restore | 1076 | 71 | 0.0351 | 0.0021 | 0.0153 | 0.0048 | 0.0647 |

The compact edits reduce this fixture's synchronous encoding and native
conversion work substantially: scalar input is 96 bytes regardless of patch
point count; point input is 128/4192 bytes versus 23455/546975 JSON bytes. **Cold
binary create is slower here**, as are several control/render/snapshot/restore
comparisons despite fewer bytes. Smaller payloads alone do not fix main-thread
full-patch cloning, stale queued revisions, styling or animation. Later ingress
must bound admission before encoding; final schema2 paired production captures
must measure queue depth, stale replies, scheduling health and continuous 8 ms
edits before drawing end-to-end conclusions. No app/runtime benchmark files or
historical raw captures are changed by this ABI microbenchmark.
