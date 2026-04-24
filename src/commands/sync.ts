import chalk from "chalk";
import { requireConfig } from "../core/config.js";
import { sync } from "../sync/algorithm.js";
import { SecretLeakError } from "../sync/push.js";

export interface SyncCommandOptions {
  dryRun: boolean;
  skipApply: boolean;
}

export async function syncCommand(opts: SyncCommandOptions): Promise<number> {
  const config = await requireConfig();

  try {
    const result = await sync(config, {
      dryRun: opts.dryRun,
      skipApply: opts.skipApply,
    });

    if (result.diverged) {
      console.log(chalk.yellow(result.message));
      return 2;
    }

    console.log(result.message);

    if (result.pushPlan && result.pushPlan.changedPaths.length > 0) {
      console.log();
      console.log(chalk.bold("repo changes:"));
      for (const p of result.pushPlan.changedPaths.slice(0, 20)) {
        console.log(`  ${p}`);
      }
      if (result.pushPlan.changedPaths.length > 20) {
        console.log(chalk.gray(`  …and ${result.pushPlan.changedPaths.length - 20} more`));
      }
    }

    if (result.applyPlan && result.applyPlan.writes.length > 0) {
      console.log();
      console.log(chalk.bold("local writes:"));
      const unresolved = result.applyPlan.writes.filter(
        (w) => w.unresolvedPlaceholders,
      );
      if (unresolved.length > 0) {
        console.log(
          chalk.yellow(
            `  ${unresolved.length} file${unresolved.length === 1 ? "" : "s"} written with unresolved secret placeholders. Run \`hearth secret set\` to populate the keychain.`,
          ),
        );
      }
      console.log(`  ${result.applyPlan.writes.length} file(s) ${opts.dryRun ? "would be" : "were"} written`);
    }

    if (result.backupPath) {
      console.log(chalk.gray(`  backup: ${result.backupPath}`));
    }

    return 0;
  } catch (err) {
    if (err instanceof SecretLeakError) {
      console.error(chalk.red("✗ secret leak detected — push aborted"));
      console.error(`  repo path: ${err.repoPath}`);
      for (const f of err.findings) {
        console.error(`  - ${f.patternId}: ${f.description} (${f.excerpt})`);
      }
      console.error(
        "\nFix: add a scrub rule in manifest.yaml for the offending key, or remove the secret from the source file.",
      );
      return 3;
    }
    console.error(chalk.red("✗ sync failed:"), (err as Error).message);
    return 1;
  }
}
