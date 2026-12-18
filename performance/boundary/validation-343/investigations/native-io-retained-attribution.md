# Retained evidence attribution — PR361 remains HOLD

No new measurements or production changes were made. This uses all448 accepted rows/four matched units and the frozen0322/6d84580 source. Own and independent reductions agree: dense WASM10/24 failures, remaining57/1100, dense TS negative control0/8, count/byte0/6384 mismatches. Every failure remains. The complete analysis contains2464 warm/cold records (2016 primary plus448 secondary),2576 separate instrumented fields and224 capacity rows; independent supplemental reconciliation covers the extra fields.

## What the clocks include

`app/src/performance/boundary/engine.worker.ts:34–72` starts initMs after receiving/assigning the patch and covers `loadWasmRuntime()` plus setting factory/diagnostic closures. `WasmEngine.ts:952–961` performs fetch, response.arrayBuffer, WebAssembly.instantiate(bytes), and a runtime wrapper constructor. That constructor only records exports/options and checks ABI2 (`:183–190`). It calls neither reserve_io nor native create. Thus the failed init observations cannot be measured reserve/create costs. Fetch/body/compile+instantiate/wrapper are not separately retained; no cause among them is established.

`bench.ts:76–78` initRoundTripMs additionally includes request delivery/patch structured cloning/scheduling/reply. Clean run RTT is measured around ask and ends before canonical parity work (`:87–105`). Worker construct is the actual factory call (`engine.worker.ts:116–118`); native runtimeCreate is inside `WasmEngine.ts:525–527`. Clean render sums128 render calls. WorkerMs also contains startup, final snapshot and dispose (`engine.worker.ts:120–168`). The separate diagnostic flush explicitly excludes initial construction/startup and final snapshot/dispose from the instrumented boundary (`:120–164`); separate construction/setup endpoints exist but do not split constructor native create/reserve/model costs.

Dense resident observed values (milliseconds):

| Unit | init B→C | init RTT B→C | first actual construct B→C | warm render B→C | warm worker B→C | warm RTT B→C |
|---:|---|---|---|---|---|---|
|0|6.8→39.0|41.9→73.8|143.6→130.8|22.80→24.30|91.60→88.95|96.15→94.00|
|1|6.3→30.5|42.8→63.2|135.5→131.2|24.65→25.05|101.50→92.05|106.80→96.40|
|2|6.5→6.4|43.1→38.7|162.4→124.7|24.65→23.70|92.40→97.95|97.25→102.65|
|3|6.9→5.7|58.8→43.6|141.4→122.1|22.70→25.90|88.70→96.25|93.45→101.20|

All four first-construct bars pass. Init/RTT fail in units0/1; warm render fails0/3; warm worker/RTT fail2/3. This order-dependent mixed pattern does not isolate one cause. Dense TS controls pass, but12 other TS checks fail (10 RTT,1 render,1 worker; see complete failure matrix rather than inferring noise from the dense control). Of57 remaining failures,45 are WASM (5 construct,12 render,14 worker,14 RTT),12 TS. No normalization or dismissal is applied.

## Native invocation and JS work remain distinct

Separate instrumented128-render jobs, each on its own measured module, show:

|Unit|B input alloc→C reserve|native validation/compute/packing B→C|JS inspect+object decode B→C|whole diagnostic render B→C|
|---:|---|---|---|---|
|0|0.2→0.8|6.7→8.0|30.9→26.8|43.7→41.2|
|1|0.2→0.8|6.7→7.8|29.0→25.9|41.1→38.3|
|2|0.2→1.1|4.4→9.2|32.0→27.9|42.9→44.4|
|3|0.2→0.7|6.0→7.6|30.6→26.3|42.5→39.5|

`WasmEngine.ts:269–273` puts reserve_io in C's allocateMs; it is not the same operation as B input alloc. The native phase includes decoding/validation, Session/model/event allocations, scheduler work, rollback and response packing; no kernel-only claim. The combined JS phase does not separate inspect, full materialization and facade adaptation. Do not add medians or infer clean-run causation from these separate clocked jobs. Lower C instrumented decode or first construction does not rescue any clean bar failure.

## Exact source-derived reservation versus measured capacity

The reviewed fixture has four envelopes/step (`app/src/performance/fixtures.ts:35–43`), and the retained PLAN uses render budget4096. Current constants are header64 and record cap131072 (`packages/core/src/binary/types.ts:21–24`). The adapter (`WasmEngine.ts:238–271`) therefore derives:

```
count = 1 + [4096*(16+4) + 1] = 81922  (<131072)
output bound = 64 + 81922*40 = 3,276,944 bytes
rounded output reservation = ceil(bound/65536)*65536
                           = 3,342,336 bytes = 51 pages = 3.1875 MiB
```

All four dense resident units have initial linear memory1,179,648 bytes in BOTH sources, then warm B28,508,160 versus C31,981,568: +3,473,408 bytes/53 pages. The derived output request is51 pages; the observed total-capacity delta is53. Their similar scale is consistent with a reservation contribution, not proof of exact allocator attribution or RSS/live-heap growth. Initial equal memory further distinguishes init from later growth.

Each retained instrumented job emits191,976 bytes total over128 render calls, identical B/C. A single conservative output reservation is17.410 times that entire observed aggregate (average output1,499.8125 bytes/call). The maximum individual packet, exact native IO capacities/highwaters and native allocator peak/live bytes were not retained; no measured exact IO-capacity claim is made. The safe bound cannot be lowered to an observed average/highwater or given an automatic retry.

`lib.rs:238–253` stages fallible input/output growth and zero-fills the entire new vectors, then clears output length (`:274–279`). `WasmEngine.dispose():941–945` releases module IO after each engine; every clean harness job constructs and disposes an engine, so later jobs can repeat growth/zero-fill. Both are real source facts and plausible costs. Neither proves a particular clean timing failure or53-page delta. The64MiB rule is retained IO plus legacy inputs admission, not Session/allocator/RSS/peak memory.

## Supported disposition and smallest next step

Retain PR361 merge HOLD. The deterministic native IO-storage0alloc/0realloc/0free proof after reserve remains valid, with stable pointers/capacity; it excludes Session/model/events/rollback/JS and owned snapshot/debug paths and says nothing about callback realtime. Init regressions cannot be repaired by assuming reserve caused them. Reservation proof is safe but loose; no production sizing/lifetime/zero-fill change is authorized from correlation alone.

The smallest useful next action is a separately reviewed descriptive loader/IO diagnostic, specified in native-io-separate-diagnostic-plan.md. It splits currently bundled phases and records requested/actual IO capacities. It is not a repeat of any failed448 or original canonical cell, and cannot replace their failures. Root's #343 live-spec audit determines completion dependencies; held experimental361/362 are not automatically added as issue-completion gates.
