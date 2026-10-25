// Shared helpers for the VST3 scripts (fetch, build, validate). Paths, the
// pins in pins.json, a spawn wrapper and the Visual Studio toolchain lookup.
//
// Invariants:
// - Third-party trees live under depsDir() (default plugin/.deps, gitignored)
//   and build output under buildDir() (default plugin/build, gitignored), both
//   inside the current worktree, so parallel lanes never share binaries.
//   PUNCHER_VST3_DEPS points the deps at a shared cache outside the repo.
// - Windows only. The toolchain is the one pinned in pins.json; a mismatch is
//   an error unless --allow-toolchain-drift is passed (and then reported).
import { execFileSync, spawnSync } from "node:child_process"
import { existsSync, readFileSync, readdirSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"

export const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..")
export const pluginDir = join(repoRoot, "plugin")

export const pins = JSON.parse(
  readFileSync(join(repoRoot, "scripts", "vst3", "pins.json"), "utf8"),
)

export function depsDir() {
  return process.env.PUNCHER_VST3_DEPS
    ? resolve(process.env.PUNCHER_VST3_DEPS)
    : join(pluginDir, ".deps")
}

export function buildDir(variant = "default") {
  return join(pluginDir, "build", variant)
}

// Build variants: the default zero-audio-bus shell, and the L1 experiment,
// which is a separate plug-in (own bundle name and class ID, config.h) so
// both can be loaded in one Live set. Names match plugin/CMakeLists.txt.
// The release variant (#432) is the default plug-in built with
// -DPUNCHER_RELEASE=ON in its own folder: no dev bridge probe, version
// resource and PDB (outside the bundle), checked by package-check.mjs.
export const VARIANTS = {
  default: { name: "PuncherDev", experiment: false, release: false },
  "experiment-silent-stereo-out": {
    name: "PuncherDevSilentOut",
    experiment: true,
    release: false,
  },
  release: { name: "PuncherDev", experiment: false, release: true },
}

export function variantFromArgs() {
  if (process.argv.includes("--release") && process.argv.includes("--experiment-silent-stereo-out")) {
    throw new Error("--release and --experiment-silent-stereo-out exclude each other")
  }
  const variant = process.argv.includes("--experiment-silent-stereo-out")
    ? "experiment-silent-stereo-out"
    : process.argv.includes("--release")
      ? "release"
      : "default"
  return { variant, ...VARIANTS[variant] }
}

export function bundlePath(variant) {
  return join(buildDir(variant), "out", `${VARIANTS[variant].name}.vst3`)
}

export const paths = {
  iplug2: () => join(depsDir(), "iPlug2"),
  // iPlug2's VST3.cmake only looks here, so the SDK goes inside the iPlug2 copy
  vst3sdk: () => join(depsDir(), "iPlug2", "Dependencies", "IPlug", "VST3_SDK"),
  wil: () => join(depsDir(), "wil"),
  webview2: () => join(depsDir(), "webview2", pins.sources.webview2.version),
}

/** Runs a command, inheriting stdio; throws on a non-zero exit. */
export function run(cmd, args, options = {}) {
  const shown = [cmd, ...args].join(" ")
  console.log(`> ${shown}`)
  const result = spawnSync(cmd, args, {
    stdio: "inherit",
    windowsHide: true,
    ...options,
  })
  if (result.error) throw result.error
  if (result.status !== 0) {
    throw new Error(`exit ${result.status}: ${shown}`)
  }
  return result
}

/** Runs a command and returns trimmed stdout; throws on failure. */
export function capture(cmd, args, options = {}) {
  return execFileSync(cmd, args, {
    encoding: "utf8",
    windowsHide: true,
    ...options,
  }).trim()
}

// Git with LF checkouts: the source edits in fetch.mjs match upstream bytes,
// whatever core.autocrlf the machine has.
export function git(args, cwd) {
  return run("git", ["-c", "core.autocrlf=false", ...args], { cwd })
}

export function gitCapture(args, cwd) {
  return capture("git", ["-c", "core.autocrlf=false", ...args], { cwd })
}

/**
 * Finds Visual Studio 2022 with vswhere and returns the paths of the tools the
 * build uses. Throws when no VS 2022 with the C++ workload is installed.
 */
export function findToolchain() {
  if (process.platform !== "win32") {
    throw new Error("The VST3 build is Windows x64 only (#422).")
  }
  const vswhere = join(
    process.env["ProgramFiles(x86)"] ?? "C:\\Program Files (x86)",
    "Microsoft Visual Studio",
    "Installer",
    "vswhere.exe",
  )
  if (!existsSync(vswhere)) throw new Error(`vswhere not found at ${vswhere}`)
  const vs = capture(vswhere, [
    "-version",
    "[17.0,18.0)",
    "-products",
    "*",
    "-requires",
    "Microsoft.VisualStudio.Component.VC.Tools.x86.x64",
    "-latest",
    "-property",
    "installationPath",
  ])
  if (!vs) throw new Error("No Visual Studio 2022 with the C++ tools found.")
  const cmakeBin = join(
    vs,
    "Common7",
    "IDE",
    "CommonExtensions",
    "Microsoft",
    "CMake",
    "CMake",
    "bin",
  )
  const msvcRoot = join(vs, "VC", "Tools", "MSVC")
  const msvcVersions = existsSync(msvcRoot) ? readdirSync(msvcRoot) : []
  const sdkInclude = join(
    process.env["ProgramFiles(x86)"] ?? "C:\\Program Files (x86)",
    "Windows Kits",
    "10",
    "Include",
  )
  const sdkVersions = existsSync(sdkInclude) ? readdirSync(sdkInclude) : []
  return {
    vs,
    cmake: join(cmakeBin, "cmake.exe"),
    ctest: join(cmakeBin, "ctest.exe"),
    msvcVersions,
    sdkVersions,
  }
}

export const CMAKE_DRIFT = "CMake is "

/**
 * Compares the installed toolchain with pins.json. Returns a list of
 * human-readable problems (empty when everything matches).
 */
export function checkToolchain(tc) {
  const want = pins.toolchain
  const problems = []
  if (!existsSync(tc.cmake)) {
    problems.push(`CMake not found at ${tc.cmake}`)
  } else {
    const version = capture(tc.cmake, ["--version"]).split(/\r?\n/)[0]
    if (!version.includes(want.cmake)) {
      // the prefix is what build.mjs --allow-cmake-drift matches
      problems.push(`${CMAKE_DRIFT}"${version}", pinned ${want.cmake}`)
    }
  }
  if (!tc.msvcVersions.some((v) => v.startsWith(`${want.msvc}.`))) {
    problems.push(
      `MSVC ${want.msvc} not installed (have ${tc.msvcVersions.join(", ") || "none"})`,
    )
  }
  if (!tc.sdkVersions.includes(want.windowsSdk)) {
    problems.push(`Windows SDK ${want.windowsSdk} not installed`)
  }
  return problems
}

export function hasFlag(name) {
  return process.argv.includes(name)
}

export function flagValue(name) {
  const index = process.argv.indexOf(name)
  return index >= 0 ? process.argv[index + 1] : undefined
}
