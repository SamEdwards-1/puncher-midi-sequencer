// Builds the native engine library (packages/engine-wasm/native, #423) the way
// the VST3 shell links it, checks it carries no JSON debug entry point, then
// compiles and runs the C++ link test (native/tests/c/two_instances.cpp)
// against it with MSVC. Windows only (the plugin's first target).
//
//   pnpm test:native
//
// Steps and why:
// - `cargo rustc -p midiseq-native` alone: building the whole workspace would
//   unify the engine's default `json-debug` feature into the library.
// - `--print native-static-libs` gives the system libraries the static library
//   needs; the shell must link the same list (printed below).
// - The Rust static library uses the dynamic CRT, so the test compiles with /MD.
// - Everything is written under packages/engine-wasm/target (gitignored).
import { spawnSync } from "node:child_process"
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { dirname } from "node:path"
import { fileURLToPath } from "node:url"

if (process.platform !== "win32") {
  console.error("test:native needs Windows and MSVC (the plugin's first target).")
  process.exit(1)
}
const path = (relative) =>
  fileURLToPath(new URL(relative, new URL("../", import.meta.url)))
const crate = path("packages/engine-wasm/")
const out = path("packages/engine-wasm/target/ctest/")
mkdirSync(out, { recursive: true })

const run = (command, args, options = {}) => {
  const result = spawnSync(command, args, { encoding: "utf8", ...options })
  if (result.error) throw result.error
  return result
}

// 1. Build, capturing the native-static-libs note from rustc.
const build = run(
  "cargo",
  [
    "rustc", "--locked", "--release", "-p", "midiseq-native", "--lib",
    "--crate-type", "staticlib", "--", "--print", "native-static-libs",
  ],
  { cwd: crate },
)
process.stderr.write(build.stderr.replace(/^.*native-static-libs.*$/m, ""))
if (build.status !== 0) process.exit(build.status ?? 1)
const note = build.stderr.match(/native-static-libs: (.*)/)
// Cargo replays the note on a no-op rebuild; the fallback is what rustc 1.90
// printed for this crate, in case a future cargo stops replaying it.
const systemLibs = (
  note?.[1] ??
  "kernel32.lib ntdll.lib userenv.lib ws2_32.lib dbghelp.lib /defaultlib:msvcrt"
)
  .split(/\s+/)
  .filter(Boolean)
console.log(`native-static-libs: ${systemLibs.join(" ")}`)
const library = path("packages/engine-wasm/target/release/midiseq_native.lib")

// 2. The production library exports the ABI and is built without the engine's
// JSON debug feature. Asked of cargo's resolver, not of the .lib's bytes: LTO
// strips unreferenced code either way, so a symbol scan would pass regardless.
// (The WASM exports, `invoke_json_debug` among them, are wasm32-only anyway.)
if (!readFileSync(library).toString("latin1").includes("midiseq_engine_render")) {
  console.error("midiseq_native.lib does not export midiseq_engine_render")
  process.exit(1)
}
const features = run(
  "cargo",
  [
    "tree", "--locked", "-p", "midiseq-native",
    "-e", "features", "-i", "midiseq-engine", "--prefix", "none",
  ],
  { cwd: crate },
)
if (features.status !== 0) {
  process.stderr.write(features.stderr)
  process.exit(1)
}
if (/midiseq-engine feature "(json-debug|default)"/.test(features.stdout)) {
  console.error("midiseq-native enables the engine's json-debug feature:")
  console.error(features.stdout)
  process.exit(1)
}
console.log("library: exports the C ABI, built without json-debug")

// 3. A runtimePatch message from the TS-generated fixture.
const fixture = JSON.parse(
  readFileSync(path("packages/core/src/wasm/fixtures/native-events-v1.json"), "utf8"),
)
const patch = `${out}patch.msqb`
writeFileSync(patch, Buffer.from(fixture.cases[1].message, "base64"))

// 4. Compile and link with MSVC through vcvars64.
const vswhere = "C:\\Program Files (x86)\\Microsoft Visual Studio\\Installer\\vswhere.exe"
const install = run(vswhere, [
  "-latest", "-products", "*",
  "-requires", "Microsoft.VisualStudio.Component.VC.Tools.x86.x64",
  "-property", "installationPath",
]).stdout.trim()
const vcvars = `${install}\\VC\\Auxiliary\\Build\\vcvars64.bat`
if (!install || !existsSync(vcvars)) {
  console.error("MSVC x64 build tools not found (vswhere)")
  process.exit(1)
}
const exe = `${out}two_instances.exe`
const script = `${out}build.cmd`
writeFileSync(
  script,
  [
    "@echo off",
    // vcvars64 looks for vswhere on PATH.
    `set "PATH=%PATH%;${dirname(vswhere)}"`,
    `call "${vcvars}" >nul || exit /b 1`,
    `cl /nologo /std:c++17 /EHsc /MD /W4 /WX /I "${crate}native\\include" ` +
      `"${crate}native\\tests\\c\\two_instances.cpp" /Fo"${out}two_instances.obj" /Fe"${exe}" ` +
      `/link "${library}" ${systemLibs.filter((l) => !l.startsWith("/")).join(" ")}`,
  ].join("\r\n"),
)
const compile = run("cmd.exe", ["/d", "/c", script], { stdio: "inherit" })
if (compile.status !== 0) process.exit(compile.status ?? 1)

// 5. Run it.
const test = run(exe, [patch], { stdio: "inherit" })
process.exit(test.status ?? 1)
