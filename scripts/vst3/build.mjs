// Builds the "Puncher (dev)" VST3 bundle (Release, Windows x64) with the
// toolchain pinned in scripts/vst3/pins.json, then runs the plug-in's C++
// tests through CTest. Fetches the pinned SDKs first (fetch.mjs is a no-op
// when they are current).
//
//   node scripts/vst3/build.mjs
//   node scripts/vst3/build.mjs --experiment-silent-stereo-out   # L1 comparison only
//   node scripts/vst3/build.mjs --allow-toolchain-drift          # report, don't fail
//
// Output: plugin/build/default/out/PuncherDev.vst3, or for the experiment
// plugin/build/experiment-silent-stereo-out/out/PuncherDevSilentOut.vst3.
// Each variant has its own build folder, bundle name and class ID, so the
// experiment can never overwrite or impersonate the default bundle.
//
// Invariants: never installs or copies the bundle anywhere (IPLUG_DEPLOY_PLUGINS
// is OFF); never downloads during configure (see plugin/CMakeLists.txt).
import { cpSync, existsSync, mkdirSync } from "node:fs"
import { join } from "node:path"
import {
  buildDir,
  bundlePath,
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

const { variant, name, experiment } = variantFromArgs()

// CMake reads backslashes in -D values as escapes ("\U..."): pass forward slashes
const cmakePath = (p) => p.replaceAll("\\", "/")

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

function main() {
  const tc = findToolchain()
  const problems = checkToolchain(tc)
  if (problems.length) {
    const message = `Toolchain differs from scripts/vst3/pins.json:\n  ${problems.join("\n  ")}`
    if (!hasFlag("--allow-toolchain-drift")) throw new Error(message)
    console.warn(`WARNING (--allow-toolchain-drift): ${message}`)
  }

  run(process.execPath, [join(repoRoot, "scripts", "vst3", "fetch.mjs")])

  const build = buildDir(variant)
  // iPlug2's WebView.cmake skips its own download when this header exists
  const webview2 = join(build, "_deps", "webview2")
  if (!existsSync(join(webview2, "build", "native", "include", "WebView2.h"))) {
    mkdirSync(webview2, { recursive: true })
    cpSync(paths.webview2(), webview2, { recursive: true })
  }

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
  ])
  run(tc.ctest, ["--test-dir", build, "-C", "Release", "--output-on-failure"])

  const bundle = bundlePath(variant)
  if (!existsSync(join(bundle, "Contents", "x86_64-win", `${name}.vst3`))) {
    throw new Error(`Bundle missing: ${bundle}`)
  }
  console.log(`\nBuilt ${variant}: ${bundle}`)
  if (experiment) {
    console.log("EXPERIMENT build: one silent stereo output bus. Not for release.")
  }
}

try {
  main()
} catch (error) {
  console.error(error.message)
  process.exit(1)
}
