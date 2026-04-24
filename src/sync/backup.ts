import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { existsSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { hearthBackupsDir } from "../core/paths.js";
import { expandHome } from "../core/paths.js";
import type { Manifest } from "../core/types.js";

export async function writePreApplyBackup(
  manifest: Manifest,
): Promise<string> {
  const ts = new Date().toISOString().replaceAll(":", "-");
  const dir = join(hearthBackupsDir(), ts);
  await mkdir(dir, { recursive: true });

  for (const entry of manifest.entries) {
    if (entry.scope === "template") continue;
    const abs = expandHome(entry.source);
    if (!existsSync(abs)) continue;
    const stat = statSync(abs);
    if (stat.isDirectory()) {
      await copyDir(abs, join(dir, encodeRelative(entry.source)));
    } else {
      const dest = join(dir, encodeRelative(entry.source));
      await mkdir(dirname(dest), { recursive: true });
      const raw = await readFile(abs);
      await writeFile(dest, raw);
    }
  }

  return dir;
}

async function copyDir(src: string, dst: string): Promise<void> {
  await mkdir(dst, { recursive: true });
  const entries = await readdir(src, { withFileTypes: true });
  for (const entry of entries) {
    const from = join(src, entry.name);
    const to = join(dst, entry.name);
    if (entry.isDirectory()) {
      await copyDir(from, to);
    } else if (entry.isFile()) {
      const raw = await readFile(from);
      await writeFile(to, raw);
    }
  }
}

function encodeRelative(source: string): string {
  // Replace ~/ with "HOME/" and drop leading slashes so it's safe as a relative path.
  return source
    .replace(/^~[\\/]/, "HOME/")
    .replace(/^[\\/]/, "ROOT/")
    .replace(/[\\/]+$/, "");
}
