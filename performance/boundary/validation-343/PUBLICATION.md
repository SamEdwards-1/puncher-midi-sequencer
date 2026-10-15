# Portable numerical publication and reproduction

This directory publishes numerical raw results rather than only medians or a private archive index. `canonical/` contains all24 original command raw JSONs, every invocation/outcome, original source/backend/offset mapping, fixed gates, accepted combined ENGINE+SERVICE+SHORT inputs and final failure/coverage audits. Warmups, measured samples, pings, cold fields, component diagnostics, active/drain observations and failed partial rows remain present. Failed chunks are retained for investigation and are excluded wholesale from valid summaries. Final valid coverage is720/740 rows, with candidate LONG20/20 and baseline LONG0/20; no matched LONG comparison exists.

`main-phase-counters.json` is the independently extracted retained candidate/baseline active-window counter appendix. `investigations/native-io-complete-paired-analysis.json` preserves all per-unit and aggregate numerical comparisons from the separate unmerged IO experiment, including all67 failures. That experiment's four original raw files remain locally retained and hash-bound inside its analysis; its publication here does not replace the canonical comparison or provide a final #343 full-value parity proof.

## Exact projection

`projection-manifest.json` binds88 original files to their explicitly derived portable JSON files by original relative name, original SHA-256/size, projected SHA-256/size and every changed JSON pointer. The original files are immutable and locally retained. Projected bytes are not labelled original bytes. Its preparation-status field records the projection snapshot; final attempt coverage comes from `canonical/final-audit/`.

Only string values containing absolute local paths change. Longest matching path prefixes are replaced first: the evidence root→`${EVIDENCE_ROOT}`, frozen baseline/candidate checkout roots→`${BASELINE_REPO}`/`${CANDIDATE_REPO}`, Node directory→`${NODE_HOME}`, and operator home→`${USER_HOME}`. Both slash forms are recognized. Actual temporary `midiseq-boundary-*` profile paths are normalized to forward slashes, sorted lexicographically and mapped injectively to `${PROFILE_001}`…`${PROFILE_024}`; each original normalized path has a separate SHA binding. Remaining path suffixes, argv flags, ports, browser/target identities and error text remain. No measurement or failure string is replaced with a favorable outcome.

Objects retain key order, arrays retain order/length, and every number/boolean/null and all other strings remain unchanged. UTF-8 JSON is re-emitted with two-space indentation and one final newline. Independent verification compared470,814 numbers including signed zero,29,977 nulls and all types/order relationships; only517 approved path strings changed. Negative controls rejected a numerical mutation, sample deletion, nonpath failure mutation and negative-zero loss. Hashes prove identity, not measurement validity; independent runtime, release and failure audits establish the latter scope.

`SHA256SUMS.json` covers every curated publication file except itself. The original full event/audio/container payload archive remains locally sealed, indexed by `payload-manifest.json`/`retention.json`, and is not publicly downloadable. Compiled assets, SoundFont, browser files and profile directories are excluded. Original local source/compiler gaps remain unknown; portable path aliases do not make the historical build hermetic.

## Reproduce the accepted numerical comparison

Use the recorded Node24.21.0 environment from repository root. No browser, native build, SoundFont or fresh benchmark measurement is needed to analyze the published data. The executable analyzer is unchanged from the captured candidate through tested integration26355. Replace `<scratch>` with a new directory outside the repository:

```text
node performance/boundary/analyze.mjs performance/boundary/validation-343/canonical/analysis/baseline-short-combined.json > <scratch>/baseline-summary.json
node performance/boundary/analyze.mjs performance/boundary/validation-343/canonical/analysis/candidate-short-combined.json --compare performance/boundary/validation-343/canonical/analysis/gates-short-partial.json > <scratch>/candidate-summary.json 2> <scratch>/failures.txt
node --test performance/boundary/analyze.test.mjs
```

The first command exits0. The candidate comparison must exit1 and emit the exact128 lines in `canonical/analysis/unchanged-128-failures.txt`; that expected failure is not a broken reproduction. Its summary matches `candidate-summary.json`; every baseline summary matches the corresponding frozen gate baseline. `all-before-after-and-gates.json`/`.csv` contain all975 unchanged threshold comparisons, directions, counts, p50/max values, ratios (null at baseline zero), limits and decisions. Unsupported cross-worker tails remain null. Do not refreeze gates, erase slow samples, admit failed LONG rows or reinterpret this as a full LONG pass.

To verify the committed curated bytes, save this small script outside the repository and run it with Node from repository root:

```javascript
import { readFileSync } from "node:fs"
import { createHash } from "node:crypto"
import { join } from "node:path"
const root = "performance/boundary/validation-343"
const manifest = JSON.parse(readFileSync(join(root, "SHA256SUMS.json"), "utf8"))
for (const file of manifest.files) {
  const bytes = readFileSync(join(root, file.path))
  const hash = createHash("sha256").update(bytes).digest("hex")
  if (bytes.length !== file.bytes || hash !== file.sha256) {
    throw new Error(`Integrity mismatch: ${file.path}`)
  }
}
console.log(`Verified ${manifest.files.length} files`)
```

## Reproduce a new collection

The [original supplemental recipe](reproduction.md), [configuration templates](configuration.example.json), [source/fixture pins](source-and-fixtures.json), canonical plan and invocation arrays specify fixed work, flags, alternation, deadlines and aliases. Use separate clean pinned worktrees with their own dependencies/SoundFont and the complete approved harness inventory. Verify actual native-crate compiler/proxy/config selection, optimized main/worker assets, full browser inventory, observed backend and origins. Historical global1.99 seals do not establish actual historical native-crate compiler selection; do not substitute a current toolchain and relabel an old artifact or configuration hash.

A new capture is a separate experiment requiring newly reviewed provenance, an absent output path and fresh operation-specific quiet releases. These recipes do not authorize it. No failed canonical/supplemental/IO cell may be retried to repair the published matrix. Original timeouts, all failures and null denominators remain. Real-device/default rollout and any optional loader/IO diagnostic require separate evidence and authorization.
