// Runs the headless checks on a built "Puncher (dev)" bundle:
//   1. Steinberg's VST 3 SDK `validator` (built once from the pinned SDK);
//   2. plugin/tests/host/HostSmokeTest, which loads the bundle like a host,
//      drives process() playing / stopped / without a ProcessContext and
//      checks the MIDI it emits and the state chunk; then the editor-bridge
//      checks (#426): the protocol through the dev-build probe, playback
//      unchanged by the editor, and real WebView2 editor open/close cycles
//      (20 by default; --editor-cycles 0 skips the webview, e.g. on a
//      machine without the WebView2 runtime); then the saved-state checks
//      (#429): restore with no editor, older files, refused chunks; then the
//      stress checks (#431): a stalled editor, host bypass, unload/reload;
//   3. scripts/vst3/absence.mjs (#431): no SoundFont, synth or audio export
//      in the bundle's files, its binary or the editor's code.
// Full output goes to plugin/build/<variant>/; a copy with repo paths made
// relative goes to plugin/qualification/validator/<variant>.txt (a few KB;
// commit it as evidence).
//
//   node scripts/vst3/validate.mjs                      # default bundle
//   node scripts/vst3/validate.mjs --experiment-silent-stereo-out
//   node scripts/vst3/validate.mjs --no-save            # don't write evidence
//   node scripts/vst3/validate.mjs --editor-cycles 5    # fewer editor cycles
//   node scripts/vst3/validate.mjs --release            # release bundle (#432)
//
// --release runs the validator and HostSmokeTest's host checks only: the
// bridge and saved-state checks drive the dev-only probe, which the release
// DLL must not contain (package-check.mjs proves it), and HostSmokeTest's
// L3-L7 checks play the dev-only test generator, so with --release it checks
// instead that the generator stays silent.
//
// Exit code: 0 only when every check passes.
import { spawnSync } from "node:child_process"
import { existsSync, mkdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import {
  buildDir,
  bundlePath,
  capture,
  findToolchain,
  flagValue,
  hasFlag,
  paths,
  pins,
  pluginDir,
  repoRoot,
  run,
  variantFromArgs,
} from "./lib.mjs"

const { variant, experiment, release } = variantFromArgs()
const cmakePath = (p) => p.replaceAll("\\", "/")

function buildHostTools(tc) {
  const build = join(pluginDir, "build", "host-tools")
  const bin = join(build, "bin", "Release")
  const t = pins.toolchain
  run(tc.cmake, [
    "-S",
    join(pluginDir, "tests", "host"),
    "-B",
    build,
    "-G",
    t.generator,
    "-A",
    t.platform,
    "-T",
    `version=${t.msvc},host=x64`,
    `-DCMAKE_SYSTEM_VERSION=${t.windowsSdk}`,
    `-DVST3_SDK_DIR=${cmakePath(paths.vst3sdk())}`,
    `-DNLOHMANN_DIR=${cmakePath(join(paths.iplug2(), "Dependencies", "Extras", "nlohmann"))}`,
  ])
  run(tc.cmake, [
    "--build",
    build,
    "--config",
    "Release",
    "--parallel",
    "--target",
    "validator",
    "HostSmokeTest",
  ])
  const validator = join(bin, "validator.exe")
  // HostSmokeTest is not an SDK target, so it lands in CMake's default folder
  const smoke = join(build, "Release", "HostSmokeTest.exe")
  for (const exe of [validator, smoke]) {
    if (!existsSync(exe)) throw new Error(`not built: ${exe}`)
  }
  return { validator, smoke }
}

function runTool(label, exe, args) {
  console.log(`> ${exe} ${args.join(" ")}`)
  const result = spawnSync(exe, args, { encoding: "utf8", windowsHide: true })
  const output = `${result.stdout ?? ""}${result.stderr ?? ""}`
  process.stdout.write(output)
  return { label, status: result.status, output }
}

function main() {
  const tc = findToolchain()
  const bundle = bundlePath(variant)
  if (!existsSync(bundle)) {
    throw new Error(`No bundle at ${bundle}; run node scripts/vst3/build.mjs first`)
  }
  const tools = buildHostTools(tc)
  const results = [
    runTool("Steinberg validator", tools.validator, [bundle]),
    runTool("HostSmokeTest", tools.smoke, release ? [bundle, "0", "--release"] : [
      bundle,
      experiment ? "2" : "0",
      // real engine messages for the bridge's patch checks (#423's fixture)
      join(repoRoot, "packages", "core", "src", "wasm", "fixtures", "native-events-v1.json"),
      flagValue("--editor-cycles") ?? "20",
      // documents with their engine messages, and the browser's older files,
      // for the saved-state checks (#429)
      join(repoRoot, "packages", "core", "src", "wasm", "fixtures", "native-engine-patches-v1.json"),
      join(repoRoot, "packages", "core", "src", "file", "fixtures", "native-files-v1.json"),
    ]),
    // no SoundFont, synth or audio export in the bundle, binary or editor (#431)
    runTool("Absence check", process.execPath, [join(repoRoot, "scripts", "vst3", "absence.mjs"), bundle]),
  ]

  let commit = "unknown"
  try {
    commit = capture("git", ["rev-parse", "--short=12", "HEAD"], { cwd: repoRoot })
  } catch {}
  const header = [
    `# Headless checks for ${bundle.replace(repoRoot, "<repo>")} (variant ${variant})`,
    `# VST 3 SDK ${pins.sources.vst3sdk.describe}; repo HEAD at validation: ${commit}`,
    ...results.map((r) => `# ${r.label}: exit ${r.status}`),
    "",
  ].join("\n")
  const body = results
    .map((r) => `\n===== ${r.label} =====\n${r.output}`)
    .join("")
  writeFileSync(join(buildDir(variant), "validator.txt"), header + body)
  if (!hasFlag("--no-save")) {
    const dir = join(pluginDir, "qualification", "validator")
    mkdirSync(dir, { recursive: true })
    const relative = body.replaceAll("\r\n", "\n").replaceAll(repoRoot, "<repo>")
    writeFileSync(join(dir, `${variant}.txt`), header + relative)
    console.log(`\nSaved plugin/qualification/validator/${variant}.txt`)
  }
  const failed = results.filter((r) => r.status !== 0)
  for (const r of results) console.log(`${r.label}: exit ${r.status}`)
  process.exit(failed.length ? 1 : 0)
}

try {
  main()
} catch (error) {
  console.error(error.message)
  process.exit(1)
}
