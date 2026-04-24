import { createHash } from "node:crypto";
import { existsSync, statSync } from "node:fs";
import { readFile, readdir } from "node:fs/promises";
import { extname, join, relative } from "node:path";
import { expandHome, resolveHostPlaceholder } from "../core/paths.js";
import type { Manifest, ManifestEntry, SnapshotFile, SyncSnapshot } from "../core/types.js";
import { isNeverSyncPath } from "../secrets/never-sync.js";
import { scrubJson, scrubText } from "../secrets/scrubber.js";

interface SnapshotOptions {
  hostname: string;
  scrub: boolean;
}

/**
 * Read every file declared by the manifest from the local filesystem
 * and return a map keyed by repo path. When scrub=true, JSON / text rules
 * from the manifest are applied before hashing.
 */
export async function takeSnapshot(
  manifest: Manifest,
  opts: SnapshotOptions,
): Promise<SyncSnapshot> {
  const files = new Map<string, SnapshotFile>();

  for (const entry of manifest.entries) {
    if (entry.scope === "template") continue; // template rendering is apply-only for now
    const sourceRoot = expandHome(entry.source);

    if (!existsSync(sourceRoot)) continue;

    const stat = statSync(sourceRoot);
    if (stat.isDirectory()) {
      await walkDir(sourceRoot, entry, opts, files);
    } else {
      const snap = await fileToSnapshot(sourceRoot, sourceRoot, entry, opts);
      if (snap) files.set(resolveRepoPath(snap.repoPath, opts.hostname), snap);
    }
  }

  return { files, capturedAt: new Date().toISOString() };
}

async function walkDir(
  dirRoot: string,
  entry: ManifestEntry,
  opts: SnapshotOptions,
  out: Map<string, SnapshotFile>,
): Promise<void> {
  const stack: string[] = [dirRoot];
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
      const snap = await fileToSnapshot(full, dirRoot, entry, opts);
      if (snap) out.set(resolveRepoPath(snap.repoPath, opts.hostname), snap);
    }
  }
}

async function fileToSnapshot(
  absPath: string,
  sourceRoot: string,
  entry: ManifestEntry,
  opts: SnapshotOptions,
): Promise<SnapshotFile | null> {
  if (isNeverSyncPath(absPath)) return null;
  if (isExcluded(absPath, entry.excludePatterns)) return null;

  const raw = await readFile(absPath);

  let processed: Buffer = raw;
  if (opts.scrub && entry.scrub && entry.scrub.length > 0) {
    const isJson = extname(absPath).toLowerCase() === ".json";
    const text = raw.toString("utf8");
    const { scrubbed } = isJson ? scrubJson(text, entry.scrub) : scrubText(text, entry.scrub);
    processed = Buffer.from(scrubbed, "utf8");
  }

  // Compute relative piece for directory entries
  let repoRelative = entry.repo;
  if (absPath !== sourceRoot) {
    const rel = relative(sourceRoot, absPath);
    repoRelative = join(entry.repo, rel);
  }

  // Normalize: directory entries in manifest should end with `/` for clarity
  repoRelative = repoRelative.replace(/\\/g, "/");

  const sha256 = createHash("sha256").update(processed).digest("hex");
  return {
    sourcePath: absPath,
    repoPath: repoRelative,
    sha256,
    content: processed,
    scope: entry.scope,
    merge: entry.merge,
    scrub: entry.scrub,
  };
}

function isExcluded(path: string, patterns?: string[]): boolean {
  if (!patterns || patterns.length === 0) return false;
  return patterns.some((p) => path.includes(p));
}

function resolveRepoPath(repoPath: string, host: string): string {
  return resolveHostPlaceholder(repoPath, host);
}

/**
 * Detect placeholders left in content after apply so callers can warn the user.
 */
export function hasUnresolvedPlaceholders(content: Buffer): boolean {
  return content.includes("<<HEARTH:");
}
