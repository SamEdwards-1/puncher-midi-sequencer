import { execFileSync, spawnSync } from "node:child_process"
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs"
import { join } from "node:path"

// Installs .githooks/pre-commit into the hooks folder every worktree shares.
// It sets no Git config: `git config --worktree` fails in a clone with linked
// worktrees unless extensions.worktreeConfig is on, and would fail the install.
const marker = "puncher-pre-commit"
const git = (...args) => spawnSync("git", args, { encoding: "utf8" })
const custom = () => git("config", "--get", "core.hooksPath").stdout.trim()

if (!process.env.CI && existsSync(".git")) {
  // an earlier version of this script pointed Git into the tree
  if (custom() === ".githooks") {
    for (const scope of ["--worktree", "--local"]) git("config", scope, "--unset", "core.hooksPath")
  }
  const common = execFileSync("git", ["rev-parse", "--git-common-dir"], { encoding: "utf8" }).trim()
  const hook = join(common, "hooks", "pre-commit")
  const kept = hook + ".local"
  const foreign = existsSync(hook) && !readFileSync(hook, "utf8").includes(marker)
  if (custom() || (foreign && existsSync(kept))) {
    console.warn("Custom Git hooks detected. Add node scripts/secrets.mjs to your pre-commit hook.")
  } else {
    mkdirSync(join(common, "hooks"), { recursive: true })
    if (foreign) renameSync(hook, kept)
    // sh can't run a script checked out with CRLF
    writeFileSync(hook, readFileSync(".githooks/pre-commit", "utf8").replaceAll("\r\n", "\n"))
    chmodSync(hook, 0o755)
  }
}
