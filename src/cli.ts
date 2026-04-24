#!/usr/bin/env node
import chalk from "chalk";
import { Command } from "commander";
import { applyCommand } from "./commands/apply.js";
import { initCommand } from "./commands/init.js";
import { statusCommand } from "./commands/status.js";
import { syncCommand } from "./commands/sync.js";

const program = new Command();

program
  .name("hearth")
  .description(
    "Carry your dev hearth — Claude Code, VSCode, shell, git — between machines via a private git repo.",
  )
  .version("0.1.0");

program
  .command("init")
  .description("Set up hearth on this machine (clone a data repo or start a local one)")
  .option("--from <url>", "clone the data repo from this git URL")
  .option("--branch <name>", "branch to track", "main")
  .option("--force", "reinitialize even if config / workspace exist")
  .option("--local", "create an empty local workspace with no remote (for testing)")
  .option(
    "--profiles <ids...>",
    "explicit profiles to enable; default is to auto-detect",
  )
  .action(async (opts) => {
    const code = await initCommand({
      from: opts.from,
      branch: opts.branch,
      force: opts.force,
      local: opts.local,
      profiles: opts.profiles,
    });
    process.exit(code);
  });

program
  .command("sync")
  .description("Pull remote, push local changes, materialize to disk")
  .option("--dry-run", "preview only; do not write anything")
  .option("--skip-apply", "do not materialize workspace to local filesystem")
  .action(async (opts) => {
    const code = await syncCommand({
      dryRun: !!opts.dryRun,
      skipApply: !!opts.skipApply,
    });
    process.exit(code);
  });

program
  .command("apply")
  .description("Materialize workspace state to local filesystem (does not sync with remote)")
  .option("--dry-run", "preview only")
  .action(async (opts) => {
    const code = await applyCommand({ dryRun: !!opts.dryRun });
    process.exit(code);
  });

program
  .command("status")
  .description("Show hearth state on this machine")
  .action(async () => {
    const code = await statusCommand();
    process.exit(code);
  });

program
  .command("doctor")
  .description("Stub — diagnose auth, scheduler, vault, lingering (coming in Phase 4)")
  .action(() => {
    console.log(chalk.yellow("hearth doctor is not yet implemented."));
  });

program
  .command("install")
  .description("Stub — register OS scheduler + file watcher (coming in Phase 4)")
  .action(() => {
    console.log(chalk.yellow("hearth install is not yet implemented."));
  });

program.parseAsync(process.argv).catch((err: unknown) => {
  console.error(chalk.red("hearth: fatal error"));
  console.error((err as Error).message);
  if (process.env["HEARTH_DEBUG"]) {
    console.error((err as Error).stack);
  }
  process.exit(1);
});
