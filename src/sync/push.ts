import { existsSync } from "node:fs";
import { mkdir, readFile, readdir, unlink, writeFile } from "node:fs/promises";
import { dirname, join, relative } from "node:path";
import type { Workspace } from "../core/workspace.js";
import type { SyncSnapshot } from "../core/types.js";
import { scanForLeaks } from "../secrets/scrubber.js";

export interface PushPlan {
  willWriteCount: number;
  willDeleteCount: number;
  changedPaths: string[];
  commitMessage: string;
}

export interface PushOptions {
  hostname: string;
  branch: string;
  dryRun: boolean;
  managedRepoPrefixes: string[];
}

export class SecretLeakError extends Error {
  readonly findings: ReturnType<typeof scanForLeaks>;
  readonly repoPath: string;
  constructor(repoPath: string, findings: ReturnType<typeof scanForLeaks>) {
    super(
      `secret leak detected in ${repoPath}: ${findings
        .map((f) => `${f.patternId} (${f.excerpt})`)
        .join(", ")}`,
    );
    this.findings = findings;
    this.repoPath = repoPath;
  }
}

/**
 * Write the snapshot into the workspace, removing files no longer in the
 * snapshot (under managed prefixes), then stage/commit. Leak scan runs
 * on the final on-disk content as a final safety net.
 */
export async function pushSnapshotToWorkspace(
  workspace: Workspace,
  snapshot: SyncSnapshot,
  opts: PushOptions,
): Promise<PushPlan> {
  const plan: PushPlan = {
    willWriteCount: 0,
    willDeleteCount: 0,
    changedPaths: [],
    commitMessage: "",
  };

  const existingManagedFiles = await collectManagedFiles(
    workspace.path,
    opts.managedRepoPrefixes,
  );

  for (const [repoPath, file] of snapshot.files) {
    const target = join(workspace.path, repoPath);
    const exists = existsSync(target);
    const currentContent = exists ? await readFile(target) : null;
    const nextContent = file.content;
    const differs = !currentContent || !currentContent.equals(nextContent);

    if (differs) {
      const leaks = scanForLeaks(nextContent.toString("utf8"));
      if (leaks.length > 0) {
        throw new SecretLeakError(repoPath, leaks);
      }
      plan.willWriteCount++;
      plan.changedPaths.push(repoPath);
      if (!opts.dryRun) {
        await mkdir(dirname(target), { recursive: true });
        await writeFile(target, nextContent);
      }
    }
    existingManagedFiles.delete(relative(workspace.path, target));
  }

  for (const leftover of existingManagedFiles) {
    plan.willDeleteCount++;
    plan.changedPaths.push(leftover);
    if (!opts.dryRun) {
      try {
        await unlink(join(workspace.path, leftover));
      } catch {
        /* missing file on disk — ignore */
      }
    }
  }

  plan.commitMessage = `sync: ${opts.hostname} pushed ${
    plan.willWriteCount + plan.willDeleteCount
  } file${plan.willWriteCount + plan.willDeleteCount === 1 ? "" : "s"} (${
    plan.willWriteCount
  } changed, ${plan.willDeleteCount} removed)`;

  return plan;
}

async function collectManagedFiles(
  root: string,
  prefixes: string[],
): Promise<Set<string>> {
  const out = new Set<string>();
  for (const prefix of prefixes) {
    const base = join(root, prefix);
    if (!existsSync(base)) continue;
    await walk(base, root, out);
  }
  return out;
}

async function walk(
  dir: string,
  root: string,
  out: Set<string>,
): Promise<void> {
  const entries = await readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === ".git") continue;
      await walk(full, root, out);
    } else if (entry.isFile()) {
      out.add(relative(root, full));
    }
  }
}
