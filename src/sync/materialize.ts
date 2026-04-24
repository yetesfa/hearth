import { existsSync, statSync } from "node:fs";
import { readFile, readdir } from "node:fs/promises";
import { join, relative } from "node:path";
import { atomicWriteFile } from "../core/fs-atomic.js";
import { expandHome, resolveHostPlaceholder } from "../core/paths.js";
import type { Manifest, ManifestEntry } from "../core/types.js";
import { secretAccount, vaultGet } from "../secrets/vault.js";
import { hasUnresolvedPlaceholders } from "./snapshot.js";

export interface MaterializePlan {
  writes: Array<{
    target: string;
    fromRepoPath: string;
    bytes: number;
    unresolvedPlaceholders: boolean;
  }>;
  skipped: Array<{ reason: string; path: string }>;
}

export interface MaterializeOptions {
  dryRun: boolean;
  hostname: string;
}

/**
 * Walk the manifest, read each entry from the workspace, reinject secrets,
 * and write to the local filesystem. Returns a plan describing everything
 * that would be (or was) written.
 */
export async function materialize(
  workspaceDir: string,
  manifest: Manifest,
  opts: MaterializeOptions,
): Promise<MaterializePlan> {
  const plan: MaterializePlan = { writes: [], skipped: [] };

  for (const entry of manifest.entries) {
    if (entry.scope === "template") {
      plan.skipped.push({
        reason: "template scope not yet implemented",
        path: entry.source,
      });
      continue;
    }

    const repoBase = join(
      workspaceDir,
      resolveHostPlaceholder(entry.repo, opts.hostname),
    );

    if (!existsSync(repoBase)) {
      plan.skipped.push({
        reason: "repo path missing (not yet synced)",
        path: entry.repo,
      });
      continue;
    }

    const repoStat = statSync(repoBase);
    if (repoStat.isDirectory()) {
      await materializeDir(repoBase, entry, opts, plan);
    } else {
      await materializeFile(repoBase, entry, opts, plan);
    }
  }

  return plan;
}

async function materializeDir(
  repoDir: string,
  entry: ManifestEntry,
  opts: MaterializeOptions,
  plan: MaterializePlan,
): Promise<void> {
  const stack = [repoDir];
  const targetBase = expandHome(entry.source);

  while (stack.length > 0) {
    const current = stack.pop()!;
    const children = await readdir(current, { withFileTypes: true });
    for (const child of children) {
      const full = join(current, child.name);
      if (child.isDirectory()) {
        stack.push(full);
        continue;
      }
      if (!child.isFile()) continue;
      const relFromRepo = relative(repoDir, full);
      const target = join(targetBase, relFromRepo);
      await writeOne(full, target, entry, opts, plan);
    }
  }
}

async function materializeFile(
  repoFile: string,
  entry: ManifestEntry,
  opts: MaterializeOptions,
  plan: MaterializePlan,
): Promise<void> {
  const target = expandHome(entry.source);
  await writeOne(repoFile, target, entry, opts, plan);
}

async function writeOne(
  sourceInRepo: string,
  target: string,
  entry: ManifestEntry,
  opts: MaterializeOptions,
  plan: MaterializePlan,
): Promise<void> {
  let content: Buffer = await readFile(sourceInRepo);
  const relativeInRepo = sourceInRepo;

  content = await reinjectSecrets(content, entry.source, relativeInRepo);

  const unresolved = hasUnresolvedPlaceholders(content);
  plan.writes.push({
    target,
    fromRepoPath: sourceInRepo,
    bytes: content.length,
    unresolvedPlaceholders: unresolved,
  });

  if (!opts.dryRun) {
    await atomicWriteFile(target, content);
  }
}

async function reinjectSecrets(
  content: Buffer,
  sourcePath: string,
  _repoPath: string,
): Promise<Buffer> {
  const text = content.toString("utf8");
  if (!text.includes("<<HEARTH:")) return content;

  const re = /<<HEARTH:([^>]+)>>/g;
  const accountsToFetch = new Set<string>();
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    const identifier = m[1];
    if (identifier) accountsToFetch.add(secretAccount(sourcePath, identifier));
  }

  const resolved = new Map<string, string>();
  for (const acct of accountsToFetch) {
    try {
      const v = await vaultGet(acct);
      if (v !== null) resolved.set(acct, v);
    } catch {
      // keychain unavailable; leave placeholder in place
    }
  }

  const out = text.replace(/<<HEARTH:([^>]+)>>/g, (full, id: string) => {
    const acct = secretAccount(sourcePath, id);
    return resolved.get(acct) ?? full;
  });
  return Buffer.from(out, "utf8");
}
