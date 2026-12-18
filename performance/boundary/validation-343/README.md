# Final #343 supplemental collection — partial failure

All 88 preregistered cases were attempted: **86 passed and two failed**. Candidate: 44/44 passed. Baseline: 42/44 passed. The two failed dense baseline memory cases remain invalid and were never retried. This is supplemental functional evidence. The [final evidence report](FINAL-REPORT.md) distinguishes completed collection, failed performance gates and remaining publication/review work. The live [#343 specification](https://github.com/SamEdwards-1/puncher-midi-sequencer/issues/343) permits documenting unmet gates; performance failures do not by themselves make the issue incomplete or authorize a Rust default change.

The separate canonical comparison has 128 frozen gate failures and an incomplete original LONG baseline matrix. Its raw evidence and PR #356 are separately owned; this report cannot establish a performance pass. All results below describe the pinned production revisions, regardless of any later documentation or integration commit.

| Phase | Valid / planned | Independent evidence |
|---|---:|---|
| Ordered events / MIDI | 16 / 16 | Full ordered payloads and MIDI bytes match across all eight source pairs and batch backends. |
| Real gestures / undo / redo | 32 / 32 | 96 real gestures, full history/admitted patches, 16 cross-source pairs, one terminal resident behavioral probe per case. |
| Exports / lifecycle | 16 / 16 | 368 artifacts, 192 outputs; full repeats and eight source pairs equal; cancellation/error/restart and slow-writer credits pass. |
| 31-second idle / restart | 16 / 16 | 64 full MIDI/WAV artifacts and eight source pairs equal; candidate MIDI resident eviction observed. |
| Sustained memory workload | 6 / 8 | 18 complete cycles, 67,500 edits, 2,106 progress samples and six terminal probes. |

## Failed memory cells and continuation

Original 84 (baseline TT, 256 points) and original 88 (baseline WW, 256 points) both surfaced the original `Playback worker timed out` failure. Each has **zero completed cycles and zero terminal probes**. Their first attempted-cycle evidence is retained; exact partial edit counts and startup-versus-edit origin are unknown because the active flag is set before startup and the frozen runner does not persist the failed cycle. Active-label samples are observations, not proof of edits.

Both failures finished before their fixed 480-second deadlines. Their raw temporal-window eligibility is separate from the failed health/validation ledgers (`quietValid:false`). Independent CIM checks found no owned Chrome/Node processes. No timeout, threshold, source or default changed. A separately reviewed, path-only continuation attempted untouched 85–88 in original order; 85–87 passed and 88 failed.

## Measurement limits and remaining proof gaps

The six complete memory cases preserve main/worker CDP heap, sampling overhead, known queue/buffer/credit counters and WASM capacity observations. Full two-point terminal patch/output/snapshot checks pass for TT and WW. TT validates each case's TS snapshot continuation; cross-source RNG lineage is not guaranteed equal. WW uses an equal seeded native reset. Both dense baseline denominators are absent; dense matched memory ratios are **null**.

The following are descriptive observations from the six complete cases, in bytes. Main JS heap is the cycle-three post-GC `usedSize`, not process memory. WASM capacity is the observed linear-memory range across the case. Flags list playback then batch; TT uses no WASM engine. Queue/credit maxima are sampled client counters and baseline support is unknown. The two failed cases cannot supply end-of-cycle values.

| Case | Source / flags / points | Main JS heap after GC | WASM capacity range | Queued patch references max | Flight credit bytes max |
|---|---|---:|---:|---:|---:|
| 81 | baseline / TT / 2 | 9,150,520 | null | null | null |
| 82 | candidate / TT / 2 | 9,774,780 | null | 1 | 128 |
| 83 | candidate / TT / 256 | 10,313,172 | null | 1 | 4,248 |
| 85 | baseline / WW / 2 | 9,133,656 | 1,245,184–1,245,184 | null | null |
| 86 | candidate / WW / 2 | 9,680,568 | 1,441,792–1,507,328 | 1 | 128 |
| 87 | candidate / WW / 256 | 10,269,596 | 8,126,464–8,192,000 | 1 | 4,248 |

Native allocator-live bytes, process RSS, unsupported baseline retained-byte counters and unobserved browser queues remain **null**. WASM capacity is not allocator-live memory or zero-allocation proof. Sampled zero decode bytes do not establish zero transient allocation; shared/main/worker backing storage must not be summed. These single-case GC observations do not prove leak freedom or real-time callback safety.

Baseline MIDI pool eviction is unsupported/unknown. Audio-owner targets were absent in idle snapshots, so audio-owner eviction is unobserved rather than zero. MP3 full bytes/header checks passed; complete-container/decode validation is null. Exports used an in-memory file stream; no native picker, physical device, native pointer/INP or field-performance claim is made.

Native callback readiness remains separate: caller-owned preallocated event/scratch buffers, written count/status/progress, bounded overflow/resume/order/sample-offset/note-off safety and proof of no alloc/realloc/free/serialization in the processing callback are still required. The frozen native engine still contains Vec/Map, sorting, clone and serialization paths; see the retained callback-blockers inventory.

## Provenance and durable retention proposal

Pinned baseline `2ca8dd4d8f4252f62bf313d20c13d3554494dc55`, candidate/full-suite `0322b97eafc813476e879d5c986abb4e442ae516`, identical overlay `5ea39174c4bb9f9d2b31ad2bb41928d5e27c01f1`; v8 critical digest `0ac1ac5f2eb0839d79bdf5d9097cc4cd13daef0f9d70c169b7a72b4550e7cffc`. Original compiled main/worker bundles and transform manifests were retained unchanged. Common CFT 151.0.7922.34 used both extension-disable flags, full 308-file runtime hashes and fatal origin/error guards. Each actual case had fresh peer ACKs and an immutable release.

[case-index.json](case-index.json) is the portable 88-case outcome index; it binds raw/release/log/ledger hashes and independent phase proofs. The complete original index and immutable prefix remain in the local archive. Required original performance-review and handoff reports remain applied and hash-bound; source pins are revalidated during report generation.

The complete local archive contains 1,427 files and is sealed by per-file hashes and archive SHA-256 `85312d556c2700d92947fa55d5b6901d7a61d885f13a9601765216efa6c796fe`. It is not uploaded or publicly downloadable. Browser executables and temporary profiles are excluded explicitly; canonical benchmark and PR #356 raw archives are separately owned. See [retention.json](retention.json) for exact availability and boundaries.

All 352 case raw/execution/release/log bindings are indexed in the archive manifest. Six of the seven referenced independent proof records are archived; `reviewer-memory-continuation-final.json` remains separately retained locally with its exact hash and size in retention.json. It is absent from the sealed archive.

[payload-manifest.json](payload-manifest.json) is the original archive payload manifest, containing relative member names, sizes and SHA-256 hashes. [SHA256SUMS.json](SHA256SUMS.json) binds the curated files in this directory; it excludes itself. Hashes establish byte identity and do not independently establish measurement validity.

[configuration.example.json](configuration.example.json), [source-and-fixtures.json](source-and-fixtures.json) and [reproduction.md](reproduction.md) use configurable paths. Historical attestations retain their original paths inside the private archive. A new machine/path/browser requires freshly reviewed provenance and authorizations; substitutions cannot relabel an old config SHA or reuse expired releases. Canonical per-run numerical projections are now committed; full event/audio/binary payloads remain locally retained. No compiled bundles, SoundFont files, browser executables or profiles are committed.

The user has authorized #333 when ready, after actual #343 completion and verification against the latest main integration. No additional user check-in is required by that authorization. This report does not start #333 or declare #343 complete.
