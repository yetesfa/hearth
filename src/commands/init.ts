import chalk from "chalk";
import { existsSync } from "node:fs";
import { ensureHearthHome, loadConfig, newConfig, saveConfig } from "../core/config.js";
import { emptyManifest, loadManifest, mergeEntries, saveManifest } from "../core/manifest.js";
import { hearthWorkspaceDir } from "../core/paths.js";
import { Workspace } from "../core/workspace.js";
import { detectProfiles, findProfile } from "../profiles/index.js";
import type { Profile } from "../profiles/types.js";
import { appendAudit } from "../core/audit.js";

export interface InitOptions {
  from?: string;
  branch: string;
  force?: boolean;
  local?: boolean;
  profiles?: string[];
}

export async function initCommand(opts: InitOptions): Promise<number> {
  await ensureHearthHome();

  const existing = await loadConfig();
  if (existing && !opts.force) {
    console.log(
      chalk.yellow("hearth is already initialized on this machine."),
    );
    console.log("Pass --force to reinitialize.");
    return 1;
  }

  if (existsSync(hearthWorkspaceDir()) && !opts.force) {
    console.log(
      chalk.yellow(
        `workspace already exists at ${hearthWorkspaceDir()}. Pass --force to reuse.`,
      ),
    );
    return 1;
  }

  const workspace = new Workspace();
  if (opts.from) {
    console.log(chalk.cyan(`cloning ${opts.from} → ${workspace.path}`));
    await workspace.cloneOrInit(opts.from, opts.branch);
  } else {
    console.log(chalk.cyan(`initializing local workspace at ${workspace.path}`));
    await workspace.init(opts.branch);
  }

  const profiles = await resolveProfiles(opts.profiles);
  if (profiles.length === 0) {
    console.log(chalk.yellow("no profiles selected — workspace created but empty."));
  }

  let manifest;
  try {
    manifest = await loadManifest(workspace.path);
  } catch {
    manifest = emptyManifest();
  }

  const newEntries = profiles.flatMap((p) => p.entries());
  manifest.entries = mergeEntries(manifest.entries, newEntries);
  await saveManifest(workspace.path, manifest);

  const config = newConfig({
    repo: opts.from ?? "",
    branch: opts.branch,
    profiles: profiles.map((p) => p.id),
  });
  await saveConfig(config);

  await appendAudit({
    action: "init",
    message: `initialized${opts.from ? ` from ${opts.from}` : " locally"}`,
    details: { profiles: config.profiles, manifestEntries: manifest.entries.length },
  });

  console.log();
  console.log(chalk.green("✓ hearth initialized"));
  console.log(`  workspace:       ${workspace.path}`);
  console.log(`  manifest:        ${manifest.entries.length} entries`);
  console.log(`  profiles:        ${config.profiles.join(", ") || "(none)"}`);
  console.log();
  console.log("Next steps:");
  console.log(`  ${chalk.cyan("hearth sync --dry-run")}   ${chalk.gray("# preview what will be pushed")}`);
  console.log(`  ${chalk.cyan("hearth sync")}             ${chalk.gray("# push for real")}`);
  return 0;
}

async function resolveProfiles(explicit?: string[]): Promise<Profile[]> {
  if (explicit && explicit.length > 0) {
    const resolved: Profile[] = [];
    for (const id of explicit) {
      const p = findProfile(id);
      if (!p) {
        console.warn(chalk.yellow(`unknown profile: ${id}`));
        continue;
      }
      resolved.push(p);
    }
    return resolved;
  }
  const detected = await detectProfiles();
  return detected.filter((d) => d.detected).map((d) => d.profile);
}
