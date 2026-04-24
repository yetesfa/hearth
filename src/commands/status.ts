import chalk from "chalk";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { loadConfig } from "../core/config.js";
import { loadManifest } from "../core/manifest.js";
import { hearthAuditLog, hearthLockFile } from "../core/paths.js";
import { Workspace } from "../core/workspace.js";

export async function statusCommand(): Promise<number> {
  const config = await loadConfig();
  if (!config) {
    console.log(chalk.yellow("hearth is not initialized on this machine."));
    console.log("Run " + chalk.cyan("hearth init") + " to set it up.");
    return 1;
  }

  console.log(chalk.bold("hearth status"));
  console.log(`  host:       ${config.hostname}`);
  console.log(`  repo:       ${config.repo || chalk.gray("(not set)")}`);
  console.log(`  branch:     ${config.branch}`);
  console.log(`  profiles:   ${config.profiles.join(", ") || chalk.gray("(none)")}`);

  const workspace = new Workspace();
  if (!workspace.exists()) {
    console.log(chalk.yellow(`  workspace:  missing at ${workspace.path}`));
    return 1;
  }

  try {
    const manifest = await loadManifest(workspace.path);
    console.log(`  manifest:   ${manifest.entries.length} entries`);
  } catch (err) {
    console.log(chalk.yellow(`  manifest:   ${(err as Error).message}`));
  }

  if (existsSync(hearthLockFile())) {
    console.log(chalk.yellow("  lock:       in-progress sync or stale lock"));
  }

  const lastSync = await readLastSync();
  if (lastSync) {
    console.log(`  last sync:  ${lastSync}`);
  }

  try {
    await workspace.fetch();
    const ahead = await workspace.ahead();
    const behind = await workspace.behind();
    const dirty = await workspace.hasUncommittedChanges();
    console.log(`  git:        ahead ${ahead}, behind ${behind}${dirty ? ", dirty" : ""}`);
  } catch (err) {
    console.log(chalk.gray(`  git:        ${(err as Error).message}`));
  }

  return 0;
}

async function readLastSync(): Promise<string | null> {
  try {
    const raw = await readFile(hearthAuditLog(), "utf8");
    const lines = raw.trim().split("\n").reverse();
    for (const line of lines) {
      try {
        const entry = JSON.parse(line) as { action: string; ts: string };
        if (entry.action === "sync") return entry.ts;
      } catch {
        continue;
      }
    }
    return null;
  } catch {
    return null;
  }
}
