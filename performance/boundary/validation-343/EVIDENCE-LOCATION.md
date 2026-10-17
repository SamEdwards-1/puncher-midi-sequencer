# Where the raw #343 captures live

The raw capture JSON (about 22 MB: `canonical/`, `investigations/native-io-complete-paired-analysis.json`,
and `baseline/{engine-phase,live-phase,app-stress,summary}.json`) was removed from the tree to keep clones
small (#386). Nothing was rewritten in history: `git show ca854d9:<path>` still returns every file.

They are published as the `evidence-343` release asset `evidence-343.zip`, extracted at the repository root
so paths match (`performance/boundary/validation-343/canonical/...`). `SHA256SUMS.json` still lists the
`canonical/` files; verify an extraction against it. `payload-manifest.json` and `projection-manifest.json` stay in-tree.

`baseline/results.json` and `baseline/gates.json` stay because `analyze.test.mjs` reads them.
`pnpm check` runs `scripts/check-evidence-size.mjs`, which fails on any file over 1 MB under `performance/`.
