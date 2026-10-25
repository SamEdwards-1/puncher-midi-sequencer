// Builds the "Puncher (dev)" VST3 bundle (Release, Windows x64) with the
// toolchain pinned in scripts/vst3/pins.json, then runs the plug-in's C++
// tests through CTest. Fetches the pinned SDKs first (fetch.mjs is a no-op
// when they are current).
//
//   node scripts/vst3/build.mjs
//   node scripts/vst3/build.mjs --experiment-silent-stereo-out   # L1 comparison only
//   node scripts/vst3/build.mjs --allow-toolchain-drift          # report, don't fail
//   node scripts/vst3/build.mjs --skip-editor   # reuse app/dist-plugin; fails if it is stale
//   node scripts/vst3/build.mjs --release       # release config, then package-check.mjs
//   node scripts/vst3/build.mjs --allow-cmake-drift   # CI: only CMake's version may differ
//
// Before CMake it builds the two prebuilt inputs the shell links or bundles
// (#426): the editor (`pnpm --dir app build:plugin` -> app/dist-plugin) and
// the Rust engine's static library, built alone (so the workspace doesn't
// turn json-debug on, see AGENTS.md) with +crt-static to match iPlug2's /MT,
// into plugin/build/rust so the browser's cargo target dir is never rebuilt
// with other flags.
//
// Output: plugin/build/default/out/PuncherDev.vst3, or for the experiment
// plugin/build/experiment-silent-stereo-out/out/PuncherDevSilentOut.vst3,
// or for --release plugin/build/release/out/PuncherDev.vst3 with its PDB in
// plugin/build/release/symbols/ (#432; scripts/vst3/package.mjs packages it).
// Each variant has its own build folder, bundle name and class ID, so the
// experiment can never overwrite or impersonate the default bundle.
//
// Invariants: never installs or copies the bundle anywhere (IPLUG_DEPLOY_PLUGINS
// is OFF); never downloads during configure (see plugin/CMakeLists.txt).
import { cpSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import {
  buildDir,
  bundlePath,
  CMAKE_DRIFT,
  capture,
  checkToolchain,
  findToolchain,
  hasFlag,
  paths,
  pins,
  pluginDir,
  repoRoot,
  run,
  variantFromArgs,
} from "./lib.mjs"
import { checkReleaseBuild, pluginVersion } from "./package-check.mjs"
import { pluginNotices } from "./package-notices.mjs"

const { variant, name, experiment, release } = variantFromArgs()

// CMake reads backslashes in -D values as escapes ("\U..."): pass forward slashes
const cmakePath = (p) => p.replaceAll("\\", "/")

// What `pnpm --dir app build:plugin` reads (tests excluded): the --skip-editor
// staleness check compares these against app/dist-plugin.
const editorSources = [
  "app/src",
  "app/plugin.html",
  "app/vite.plugin.config.ts",
  "app/package.json",
  "packages/core/src",
  "packages/engine-wasm/src",
].map((p) => join(repoRoot, p))

/** The first source (file or file under a folder) modified after `mtimeMs`. */
function newerThan(mtimeMs, sources) {
  for (const source of sources) {
    if (!existsSync(source)) continue
    const files = statSync(source).isDirectory()
      ? readdirSync(source, { recursive: true, withFileTypes: true })
          .filter((e) => e.isFile() && !/\.test\.[cm]?[jt]sx?$/.test(e.name))
          .map((e) => join(e.parentPath, e.name))
      : [source]
    const newer = files.find((file) => statSync(file).mtimeMs > mtimeMs)
    if (newer) return newer
  }
  return null
}

function buildCommit() {
  try {
    const sha = capture("git", ["rev-parse", "--short=12", "HEAD"], { cwd: repoRoot })
    // evidence files under plugin/qualification don't change the binary
    const dirty = capture(
      "git",
      ["status", "--porcelain", "--", "plugin", "scripts/vst3", ":(exclude)plugin/qualification"],
      { cwd: repoRoot },
    )
    return dirty ? `${sha}-dirty` : sha
  } catch {
    return "unknown"
  }
}

async function main() {
  const tc = findToolchain()
  let problems = checkToolchain(tc)
  if (hasFlag("--allow-cmake-drift")) {
    // GitHub's windows-2022 image bundles a newer CMake with Visual Studio.
    // MSVC and the Windows SDK, which decide the binary, stay enforced.
    for (const p of problems.filter((p) => p.startsWith(CMAKE_DRIFT))) {
      console.warn(`WARNING (--allow-cmake-drift): ${p}`)
    }
    problems = problems.filter((p) => !p.startsWith(CMAKE_DRIFT))
  }
  if (problems.length) {
    const message = `Toolchain differs from scripts/vst3/pins.json:\n  ${problems.join("\n  ")}`
    if (!hasFlag("--allow-toolchain-drift")) throw new Error(message)
    console.warn(`WARNING (--allow-toolchain-drift): ${message}`)
  }

  run(process.execPath, [join(repoRoot, "scripts", "vst3", "fetch.mjs")])

  const editorDir = join(repoRoot, "app", "dist-plugin")
  const editorEntry = join(editorDir, "plugin.html")
  if (!hasFlag("--skip-editor") || !existsSync(editorEntry)) {
    run("pnpm", ["--dir", "app", "build:plugin"], { cwd: repoRoot, shell: true })
  } else {
    // --skip-editor never ships a stale editor silently: a source the
    // editor build reads that is newer than its output fails the build.
    const stale = newerThan(statSync(editorEntry).mtimeMs, editorSources)
    if (stale) {
      throw new Error(
        `--skip-editor: app/dist-plugin is older than ${stale}. Drop --skip-editor, or run pnpm --dir app build:plugin.`,
      )
    }
  }
  const rustTarget = pins.toolchain.rustTarget
  const rustDir = join(pluginDir, "build", "rust")
  run(
    "cargo",
    [
      "rustc", "--locked", "--release", "-p", "midiseq-native", "--lib",
      "--crate-type", "staticlib", "--target", rustTarget, "--target-dir", rustDir,
    ],
    {
      cwd: join(repoRoot, "packages", "engine-wasm"),
      env: { ...process.env, RUSTFLAGS: "-C target-feature=+crt-static" },
    },
  )
  const engineLib = join(rustDir, rustTarget, "release", "midiseq_native.lib")
  if (!existsSync(engineLib)) throw new Error(`Engine library missing: ${engineLib}`)

  const build = buildDir(variant)
  // iPlug2's WebView.cmake skips its own download when this header exists
  const webview2 = join(build, "_deps", "webview2")
  if (!existsSync(join(webview2, "build", "native", "include", "WebView2.h"))) {
    mkdirSync(webview2, { recursive: true })
    cpSync(paths.webview2(), webview2, { recursive: true })
  }

  // The bundle ships the plug-in's own notices, not the browser app's that
  // app/dist-plugin stages (they name the synth and SoundFont the plug-in
  // never carries; absence.mjs fails on them). CMake copies this file over
  // Contents/Resources/web/THIRD-PARTY-NOTICES.txt, the copy the editor's
  // Settings dialog links, so every build is complete without package.mjs.
  const noticesFile = join(build, "THIRD-PARTY-NOTICES.txt")
  mkdirSync(build, { recursive: true })
  const { text: notices } = pluginNotices({
    distDir: editorDir,
    plugin: { name: "Puncher (dev)", bundle: `${name}.vst3`, version: pluginVersion().fromConfig, commit: buildCommit() },
  })
  writeFileSync(noticesFile, notices)

  const t = pins.toolchain
  run(tc.cmake, [
    "-S",
    pluginDir,
    "-B",
    build,
    "-G",
    t.generator,
    "-A",
    t.platform,
    "-T",
    `version=${t.msvc},host=x64`,
    `-DCMAKE_SYSTEM_VERSION=${t.windowsSdk}`,
    `-DIPLUG2_DIR=${cmakePath(paths.iplug2())}`,
    `-DFETCHCONTENT_SOURCE_DIR_WIL=${cmakePath(paths.wil())}`,
    "-DFETCHCONTENT_FULLY_DISCONNECTED=ON",
    "-DIPLUG_DEPLOY_PLUGINS=OFF",
    "-DIPLUG2_DISABLE_DEPRECATION_WARNINGS=ON",
    `-DPUNCHER_BUILD_COMMIT=${buildCommit()}`,
    `-DPUNCHER_EXPERIMENT_SILENT_STEREO_OUT=${experiment ? "ON" : "OFF"}`,
    `-DPUNCHER_RELEASE=${release ? "ON" : "OFF"}`,
    `-DPUNCHER_DEV_BRIDGE_PROBE=${release ? "OFF" : "ON"}`,
    `-DMIDISEQ_NATIVE_LIB=${cmakePath(engineLib)}`,
    `-DMIDISEQ_NATIVE_INCLUDE=${cmakePath(join(repoRoot, "packages", "engine-wasm", "native", "include"))}`,
    `-DPUNCHER_EDITOR_DIR=${cmakePath(editorDir)}`,
    `-DPUNCHER_NOTICES_FILE=${cmakePath(noticesFile)}`,
  ])
  run(tc.cmake, [
    "--build",
    build,
    "--config",
    "Release",
    "--parallel",
    "--target",
    `${name}-vst3`,
    "TestGeneratorTest",
    "EditorBridgeTest",
    "EngineRunnerTest",
    "HostParityTest",
    "BudgetBench",
    "StateChunkTest",
  ])
  run(tc.ctest, ["--test-dir", build, "-C", "Release", "--output-on-failure"])

  const bundle = bundlePath(variant)
  if (!existsSync(join(bundle, "Contents", "x86_64-win", `${name}.vst3`))) {
    throw new Error(`Bundle missing: ${bundle}`)
  }
  if (!existsSync(join(bundle, "Contents", "Resources", "web", "index.html"))) {
    throw new Error(`Editor missing from the bundle: ${bundle}`)
  }
  if (release) {
    const report = await checkReleaseBuild({
      outDir: join(build, "out"),
      bundle,
      name,
      symbolsDir: join(build, "symbols"),
    })
    for (const line of report.lines) console.log(line)
    if (!report.ok) throw new Error("Release checks failed (package-check.mjs, above).")
  }
  console.log(`\nBuilt ${variant}: ${bundle}`)
  if (experiment) {
    console.log("EXPERIMENT build: one silent stereo output bus. Not for release.")
  }
}

try {
  await main()
} catch (error) {
  console.error(error.message)
  process.exit(1)
}
