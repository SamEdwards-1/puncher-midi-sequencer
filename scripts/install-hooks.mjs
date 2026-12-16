import { execFileSync, spawnSync } from "node:child_process"
import { existsSync } from "node:fs"

if (!process.env.CI && existsSync(".git")) {
  const existing = spawnSync("git", ["config", "--get", "core.hooksPath"], { encoding: "utf8" })
  if (existing.status === 1) {
    execFileSync("git", ["config", "--worktree", "core.hooksPath", ".githooks"])
  } else if (existing.stdout.trim() !== ".githooks") {
    console.warn("Custom Git hooks detected. Add node scripts/secrets.mjs to your pre-commit hook.")
  }
}
