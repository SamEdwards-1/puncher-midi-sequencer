import { execFileSync, spawnSync } from "node:child_process"
import { createHash } from "node:crypto"
import { existsSync, mkdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

const version = "8.30.1"
const checksums = {
  darwin_arm64: "b40ab0ae55c505963e365f271a8d3846efbc170aa17f2607f13df610a9aeb6a5",
  darwin_x64: "dfe101a4db2255fc85120ac7f3d25e4342c3c20cf749f2c20a18081af1952709",
  linux_arm64: "e4a487ee7ccd7d3a7f7ec08657610aa3606637dab924210b3aee62570fb4b080",
  linux_x64: "551f6fc83ea457d62a0d98237cbad105af8d557003051f41f3e7ca7b3f2470eb",
  windows_arm64: "b95f5e4f5c425cedca7ee203d9afd29597e692c4924a12ed42f970537c72cc0f",
  windows_x64: "d29144deff3a68aa93ced33dddf84b7fdc26070add4aa0f4513094c8332afc4e",
}
const windows = process.platform === "win32"
const platform = (windows ? "windows" : process.platform) + "_" + process.arch
const dir = fileURLToPath(new URL("../node_modules/.cache/gitleaks-" + version + "/", import.meta.url))
const name = windows ? "gitleaks.exe" : "gitleaks"
const binary = join(dir, name)
if (!existsSync(binary)) {
  if (!checksums[platform]) throw new Error("Unsupported scanner platform: " + platform)
  const archive = "gitleaks_" + version + "_" + platform + (windows ? ".zip" : ".tar.gz")
  const response = await fetch("https://github.com/gitleaks/gitleaks/releases/download/v" + version + "/" + archive)
  if (!response.ok) throw new Error("Gitleaks download failed: " + response.status)
  const data = Buffer.from(await response.arrayBuffer())
  if (createHash("sha256").update(data).digest("hex") !== checksums[platform]) {
    throw new Error("Wrong Gitleaks checksum")
  }
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, archive), data)
  // Git runs hooks with its own GNU tar first on PATH, which can't read a zip.
  const tar = windows ? join(process.env.SystemRoot ?? "C:/Windows", "System32", "tar.exe") : "tar"
  execFileSync(tar, ["-xf", archive, name], { cwd: dir })
}

const range = process.argv[2]
const args = range ? ["--log-opts=" + range] : ["--pre-commit", "--staged"]
const scan = spawnSync(binary, ["git", "--redact", "--no-banner", "--verbose", ...args], { stdio: "inherit" })
if (scan.error) throw scan.error
process.exitCode = scan.status ?? 1
