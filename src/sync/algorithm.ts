import { appendAudit } from "../core/audit.js";
import { acquireLock, releaseLock } from "../core/lockfile.js";
import type { HearthConfig } from "../core/types.js";
import { Workspace } from "../core/workspace.js";
import { loadManifest } from "../core/manifest.js";
import { writePreApplyBackup } from "./backup.js";
import { materialize, type MaterializePlan } from "./materialize.js";
import {
  pushSnapshotToWorkspace,
  SecretLeakError,
  type PushPlan,
} from "./push.js";
import { takeSnapshot } from "./snapshot.js";

export interface SyncResult {
  pulled: boolean;
  pushed: boolean;
  diverged: boolean;
  pushPlan?: PushPlan;
  applyPlan?: MaterializePlan;
  backupPath?: string;
  message: string;
}

export interface SyncOptions {
  dryRun: boolean;
  skipApply?: boolean;
}

/**
 * Phase-1 sync: fast-forward only.
 * - Pull if remote ahead.
 * - Push if we're ahead.
 * - Abort with a clear message if both sides diverged. 3-way merge lands in Phase 2.
 */
export async function sync(
  config: HearthConfig,
  opts: SyncOptions,
): Promise<SyncResult> {
  const workspace = new Workspace();
  if (!workspace.exists()) {
    throw new Error(
      `workspace at ${workspace.path} does not exist. Run \`hearth init\` first.`,
    );
  }

  const locked = await acquireLock(config.hostname);
  if (!locked) {
    return {
      pulled: false,
      pushed: false,
      diverged: false,
      message: "another sync is in progress on this machine; skipping.",
    };
  }

  try {
    const manifest = await loadManifest(workspace.path);
    const backupPath = opts.dryRun ? undefined : await writePreApplyBackup(manifest);

    await workspace.fetch();

    const hasCommits = await workspace.hasCommits();
    const branch = config.branch;
    const ahead = hasCommits ? await workspace.ahead() : 0;
    const behind = hasCommits ? await workspace.behind() : 0;

    let pulled = false;
    if (behind > 0 && ahead === 0) {
      if (!opts.dryRun) await workspace.pullFastForward(branch);
      pulled = true;
    }

    const snapshot = await takeSnapshot(manifest, {
      hostname: config.hostname,
      scrub: true,
    });

    const managedRepoPrefixes = uniqueRepoPrefixes(manifest, config.hostname);

    let pushPlan: PushPlan | undefined;
    let pushed = false;

    try {
      pushPlan = await pushSnapshotToWorkspace(workspace, snapshot, {
        hostname: config.hostname,
        branch,
        dryRun: opts.dryRun,
        managedRepoPrefixes,
      });
    } catch (err) {
      if (err instanceof SecretLeakError) {
        await appendAudit({
          action: "error",
          message: "secret leak detected; aborting push",
          details: { repoPath: err.repoPath, findings: err.findings },
        });
      }
      throw err;
    }

    const workspaceDirty = await workspace.hasUncommittedChanges();

    if (behind > 0 && ahead > 0) {
      return {
        pulled: false,
        pushed: false,
        diverged: true,
        pushPlan,
        backupPath,
        message:
          "remote and local have both diverged. Phase 2 (3-way merge) not yet implemented. Run `hearth pull` or `hearth push` explicitly to pick a side.",
      };
    }

    if (workspaceDirty && !opts.dryRun) {
      await workspace.stageAll();
      await workspace.commit(pushPlan!.commitMessage);
      if (await workspace.hasRemote()) {
        await workspace.push(branch);
      }
      pushed = true;
    } else if (workspaceDirty && opts.dryRun) {
      pushed = true; // would push
    }

    let applyPlan: MaterializePlan | undefined;
    if (!opts.skipApply) {
      applyPlan = await materialize(workspace.path, manifest, {
        dryRun: opts.dryRun,
        hostname: config.hostname,
      });
    }

    await appendAudit({
      action: "sync",
      message: `sync complete (pulled=${pulled}, pushed=${pushed}, dryRun=${opts.dryRun})`,
      details: {
        changed: pushPlan?.changedPaths,
        writes: applyPlan?.writes.length ?? 0,
      },
    });

    return {
      pulled,
      pushed,
      diverged: false,
      pushPlan,
      applyPlan,
      backupPath,
      message: summarize(pulled, pushed, opts.dryRun),
    };
  } finally {
    await releaseLock();
  }
}

function summarize(pulled: boolean, pushed: boolean, dryRun: boolean): string {
  if (dryRun) {
    if (pulled && pushed) return "dry-run: would pull then push.";
    if (pulled) return "dry-run: would pull.";
    if (pushed) return "dry-run: would push.";
    return "dry-run: nothing to do.";
  }
  if (pulled && pushed) return "pulled remote, then pushed local changes.";
  if (pulled) return "pulled remote.";
  if (pushed) return "pushed local changes.";
  return "already up to date.";
}

function uniqueRepoPrefixes(
  manifest: import("../core/types.js").Manifest,
  host: string,
): string[] {
  const prefixes = new Set<string>();
  for (const entry of manifest.entries) {
    if (entry.scope === "template") continue;
    const resolved = entry.repo.replaceAll("{host}", host);
    const top = resolved.split("/").slice(0, 2).join("/");
    prefixes.add(top);
  }
  return Array.from(prefixes);
}
