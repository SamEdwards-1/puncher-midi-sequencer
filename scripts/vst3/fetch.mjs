// Fetches the VST3 plugin's third-party sources at the revisions pinned in
// scripts/vst3/pins.json: iPlug2, the VST 3 SDK (and the submodules the build
// needs), WIL and the WebView2 SDK NuGet package. Nothing here is committed;
// everything lands in plugin/.deps (gitignored) or $PUNCHER_VST3_DEPS.
//
//   node scripts/vst3/fetch.mjs            # fetch what is missing or stale
//   node scripts/vst3/fetch.mjs --force    # refetch everything
//
// Invariants:
// - Git sources are fetched by commit SHA (shallow), checked out detached
//   with core.autocrlf=false, then verified with rev-parse. An archive is
//   verified by sha256 before it is extracted.
// - SOURCE_EDITS below are the only changes made to a fetched tree. Each
//   edited file is restored from the pinned commit once, then each of its
//   edits replaces an exact upstream snippet that must occur exactly once,
//   failing loudly otherwise, so a pin
//   bump that moves the code cannot silently drop an edit, and rerunning with
//   a changed edit never stacks it on the old one.
// - A stamp file records the pins a deps folder was fetched for; a matching
//   stamp makes the script a no-op.
import { createHash } from "node:crypto"
import {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { join } from "node:path"
import {
  depsDir,
  git,
  gitCapture,
  hasFlag,
  paths,
  pins,
  run,
} from "./lib.mjs"

const force = hasFlag("--force")
const stampPath = join(depsDir(), ".stamp.json")

// L10 (plugin/PLAN.md): the pinned iPlug2 puts every plugin's WebView2 user
// data in %APPDATA%\iPlug2\WebViewCache, shared by all iPlug2 plugins and
// roaming. This edit lets the plugin supply its own per-user folder (under
// %LOCALAPPDATA%) through a hook it defines, when it compiles with
// PUNCHER_WEBVIEW_USER_DATA_HOOK. Without the define, upstream behaviour.
const SOURCE_EDITS = [
  {
    file: "IPlug/IPlugPaths.cpp",
    find: [
      "void WebViewCachePath(WDL_String& path)",
      "{",
      "  GetKnownFolder(path, CSIDL_APPDATA);",
      '  path.Append("\\\\iPlug2\\\\WebViewCache"); // tmp',
      "}",
    ].join("\n"),
    replace: [
      "#ifdef PUNCHER_WEBVIEW_USER_DATA_HOOK // edit by puncher scripts/vst3/fetch.mjs (L10)",
      "void PuncherWebViewUserDataFolder(WDL_String& path);",
      "void WebViewCachePath(WDL_String& path)",
      "{",
      "  PuncherWebViewUserDataFolder(path);",
      "}",
      "#else",
      "void WebViewCachePath(WDL_String& path)",
      "{",
      "  GetKnownFolder(path, CSIDL_APPDATA);",
      '  path.Append("\\\\iPlug2\\\\WebViewCache"); // tmp',
      "}",
      "#endif",
    ].join("\n"),
  },
  // #466: the pinned iPlug2 keeps the editor's ICoreWebView2 private
  // (IWebViewImpl), and the plug-in's audition sound needs it for a shared
  // buffer (PuncherDev.cpp "audition sound"). These two hand it, once the
  // controller exists, to a hook the plugin defines when it compiles with
  // PUNCHER_WEBVIEW_CREATED_HOOK. Without the define, upstream behaviour.
  {
    file: "IPlug/Extras/WebView/IPlugWebView_win.cpp",
    find: ["using namespace iplug;", "using namespace Microsoft::WRL;"].join(
      "\n",
    ),
    replace: [
      "using namespace iplug;",
      "using namespace Microsoft::WRL;",
      "#ifdef PUNCHER_WEBVIEW_CREATED_HOOK // edit by puncher scripts/vst3/fetch.mjs (#466)",
      "void PuncherWebViewCreated(iplug::IWebView* owner, ICoreWebView2Environment* environment, ICoreWebView2* webview);",
      "#endif",
    ].join("\n"),
  },
  {
    file: "IPlug/Extras/WebView/IPlugWebView_win.cpp",
    find: [
      "            mWebViewCtrlr->put_Bounds(mWebViewBounds);",
      "            mIWebView->OnWebViewReady();",
    ].join("\n"),
    replace: [
      "            mWebViewCtrlr->put_Bounds(mWebViewBounds);",
      "#ifdef PUNCHER_WEBVIEW_CREATED_HOOK // edit by puncher scripts/vst3/fetch.mjs (#466)",
      "            PuncherWebViewCreated(mIWebView, mWebViewEnvironment.get(), mCoreWebView.get());",
      "#endif",
      "            mIWebView->OnWebViewReady();",
    ].join("\n"),
  },
  // Port test (branch vst3/port-test, an experiment): five named event output
  // buses, to see whether Live 11 lists them. IMidiMsg's spare byte (its size
  // doesn't change) says which voice bus a message also goes out on: the
  // copy is written right after bus 0's, so the list stays in offset order
  // and the queue's 512-message bound still holds.
  {
    file: "IPlug/VST3/IPlugVST3_ProcessorBase.h",
    find: '      pPlug->addEventOutput(STR16("MIDI Output"), VST3_NUM_MIDI_OUT_CHANS);',
    replace: [
      "    {",
      '      pPlug->addEventOutput(STR16("Puncher All"), VST3_NUM_MIDI_OUT_CHANS);',
      '      pPlug->addEventOutput(STR16("Puncher Voice 1"), VST3_NUM_MIDI_OUT_CHANS);',
      '      pPlug->addEventOutput(STR16("Puncher Voice 2"), VST3_NUM_MIDI_OUT_CHANS);',
      '      pPlug->addEventOutput(STR16("Puncher Voice 3"), VST3_NUM_MIDI_OUT_CHANS);',
      '      pPlug->addEventOutput(STR16("Puncher Voice 4"), VST3_NUM_MIDI_OUT_CHANS);',
      "    }",
    ].join("\n"),
  },
  {
    file: "IPlug/IPlugMidi.h",
    find: "  uint8_t mStatus, mData1, mData2;",
    replace: [
      "  uint8_t mStatus, mData1, mData2;",
      "  uint8_t mPuncherBus = 0; // edit by puncher scripts/vst3/fetch.mjs: also send on this event bus (0 none)",
    ].join("\n"),
  },
  {
    file: "IPlug/VST3/IPlugVST3_ProcessorBase.cpp",
    find: "      mMidiOutputQueue.Remove();",
    replace: [
      "      if (msg.mPuncherBus > 0) // edit by puncher scripts/vst3/fetch.mjs (port test)",
      "      {",
      "        toAdd.busIndex = msg.mPuncherBus;",
      "        pOutputEvents->addEvent(toAdd);",
      "        toAdd.busIndex = 0;",
      "      }",
      "      mMidiOutputQueue.Remove();",
    ].join("\n"),
  },
]

function fetchGit(dir, repo, commit) {
  if (existsSync(join(dir, ".git"))) {
    try {
      if (gitCapture(["rev-parse", "HEAD"], dir) === commit && !force) {
        return false
      }
    } catch {
      // a broken clone: fall through and refetch
    }
  }
  // the VST3 SDK goes into iPlug2's placeholder folder, which holds a README
  // from iPlug2; only the nested .git is ours to replace
  if (existsSync(join(dir, ".git"))) {
    rmSync(join(dir, ".git"), { recursive: true, force: true })
  }
  mkdirSync(dir, { recursive: true })
  git(["init", "-q"], dir)
  git(["remote", "add", "origin", repo], dir)
  git(["fetch", "-q", "--depth", "1", "origin", commit], dir)
  git(["checkout", "-q", "-f", "--detach", "FETCH_HEAD"], dir)
  const head = gitCapture(["rev-parse", "HEAD"], dir)
  if (head !== commit) {
    throw new Error(`${repo}: checked out ${head}, pinned ${commit}`)
  }
  return true
}

function applySourceEdits(root) {
  for (const name of new Set(SOURCE_EDITS.map((edit) => edit.file))) {
    const file = join(root, name)
    // Start from the pinned upstream bytes every time. A matching HEAD skips
    // the refetch, so the file may still carry an older version of an edit,
    // and every `replace` contains its own `find`: editing in place would nest
    // the new edit inside the old one. Once per file, so its edits then apply
    // in turn, none undoing another.
    git(["checkout", "--", name], root)
    let text = readFileSync(file, "utf8")
    // some upstream files are committed with CRLF; keep each file's own EOL
    const eol = text.includes("\r\n") ? "\r\n" : "\n"
    for (const edit of SOURCE_EDITS.filter((each) => each.file === name)) {
      const find = edit.find.replaceAll("\n", eol)
      const replace = edit.replace.replaceAll("\n", eol)
      if (text.split(find).length !== 2) {
        throw new Error(
          `Source edit for ${name} no longer matches the pinned iPlug2 exactly once. ` +
            "Re-derive it in scripts/vst3/fetch.mjs before changing the pin.",
        )
      }
      text = text.replace(find, replace)
    }
    writeFileSync(file, text)
    console.log(`edited ${name}`)
  }
}

async function fetchWebView2() {
  const { url, sha256, version } = pins.sources.webview2
  const dir = paths.webview2()
  const header = join(dir, "build", "native", "include", "WebView2.h")
  if (existsSync(header) && !force) return
  rmSync(dir, { recursive: true, force: true })
  mkdirSync(dir, { recursive: true })
  console.log(`> GET ${url}`)
  const response = await fetch(url)
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`)
  const bytes = Buffer.from(await response.arrayBuffer())
  const actual = createHash("sha256").update(bytes).digest("hex")
  if (actual !== sha256) {
    throw new Error(`WebView2 ${version}: sha256 ${actual}, pinned ${sha256}`)
  }
  const zip = join(dir, "..", `webview2-${version}.zip`)
  writeFileSync(zip, bytes)
  // Windows' own bsdtar reads zip; a Git Bash GNU tar on PATH would not
  const tar = join(process.env.SystemRoot ?? "C:\\Windows", "System32", "tar.exe")
  run(tar, ["-xf", zip, "-C", dir])
  rmSync(zip)
  if (!existsSync(header)) throw new Error(`WebView2.h missing in ${dir}`)
}

async function main() {
  // the stamp covers the edits too, so changing one refetches existing deps
  const pinsHash = createHash("sha256")
    .update(JSON.stringify(pins.sources))
    .update(JSON.stringify(SOURCE_EDITS))
    .digest("hex")
  if (!force && existsSync(stampPath)) {
    const stamp = JSON.parse(readFileSync(stampPath, "utf8"))
    if (stamp.pinsHash === pinsHash) {
      console.log(`VST3 deps up to date in ${depsDir()}`)
      return
    }
  }
  mkdirSync(depsDir(), { recursive: true })
  const { iplug2, vst3sdk, wil } = pins.sources

  fetchGit(paths.iplug2(), iplug2.repo, iplug2.commit)
  applySourceEdits(paths.iplug2())

  fetchGit(paths.vst3sdk(), vst3sdk.repo, vst3sdk.commit)
  git(
    ["submodule", "update", "--init", "--depth", "1", "--", ...vst3sdk.submodules],
    paths.vst3sdk(),
  )
  const submodules = gitCapture(["submodule", "status"], paths.vst3sdk())
  for (const name of vst3sdk.submodules) {
    const line = submodules.split(/\r?\n/).find((l) => l.endsWith(` ${name}`) || l.includes(` ${name} `))
    // "-" not checked out, "+" not at the commit the pinned SDK records,
    // "U" conflicted. (trim() above eats the first line's leading space.)
    if (!line || /^[-+U]/.test(line)) {
      throw new Error(`VST3 SDK submodule ${name} is not checked out at the pinned commit`)
    }
  }

  fetchGit(paths.wil(), wil.repo, wil.commit)
  await fetchWebView2()

  writeFileSync(
    stampPath,
    `${JSON.stringify({ pinsHash, submodules: submodules.split(/\r?\n/).map((l) => l.trim()) }, null, 2)}\n`,
  )
  console.log(`VST3 deps fetched into ${depsDir()}`)
  console.log(submodules)
}

main().catch((error) => {
  console.error(error.message)
  process.exit(1)
})
