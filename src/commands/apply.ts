import chalk from "chalk";
import { appendAudit } from "../core/audit.js";
import { requireConfig } from "../core/config.js";
import { loadManifest } from "../core/manifest.js";
import { Workspace } from "../core/workspace.js";
import { writePreApplyBackup } from "../sync/backup.js";
import { materialize } from "../sync/materialize.js";

export interface ApplyOptions {
  dryRun: boolean;
}

export async function applyCommand(opts: ApplyOptions): Promise<number> {
  const config = await requireConfig();
  const workspace = new Workspace();
  if (!workspace.exists()) {
    console.error(chalk.red("workspace not found. Run `hearth init` first."));
    return 1;
  }
  const manifest = await loadManifest(workspace.path);

  const backupPath = opts.dryRun ? undefined : await writePreApplyBackup(manifest);
  const plan = await materialize(workspace.path, manifest, {
    dryRun: opts.dryRun,
    hostname: config.hostname,
  });

  console.log(chalk.bold(opts.dryRun ? "apply (dry-run):" : "apply:"));
  for (const w of plan.writes.slice(0, 30)) {
    const flag = w.unresolvedPlaceholders ? chalk.yellow(" [placeholders]") : "";
    console.log(`  ${w.target} (${w.bytes} bytes)${flag}`);
  }
  if (plan.writes.length > 30) {
    console.log(chalk.gray(`  …and ${plan.writes.length - 30} more`));
  }
  for (const s of plan.skipped) {
    console.log(chalk.gray(`  skipped: ${s.path} — ${s.reason}`));
  }
  if (backupPath) console.log(chalk.gray(`  backup: ${backupPath}`));

  await appendAudit({
    action: "apply",
    message: `applied ${plan.writes.length} file(s)${opts.dryRun ? " (dry-run)" : ""}`,
    details: { writes: plan.writes.length, skipped: plan.skipped.length },
  });

  return 0;
}
