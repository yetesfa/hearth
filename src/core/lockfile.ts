import { existsSync } from "node:fs";
import { readFile, unlink, writeFile } from "node:fs/promises";
import { hearthLockFile } from "./paths.js";

const STALE_AFTER_MS = 5 * 60 * 1000;

interface LockContents {
  pid: number;
  host: string;
  acquiredAt: string;
}

export async function acquireLock(host: string): Promise<boolean> {
  const path = hearthLockFile();
  if (existsSync(path)) {
    try {
      const raw = await readFile(path, "utf8");
      const existing = JSON.parse(raw) as LockContents;
      const age = Date.now() - new Date(existing.acquiredAt).getTime();
      if (age < STALE_AFTER_MS && isPidAlive(existing.pid)) {
        return false;
      }
    } catch {
      // malformed lockfile → treat as stale
    }
  }
  const contents: LockContents = {
    pid: process.pid,
    host,
    acquiredAt: new Date().toISOString(),
  };
  await writeFile(path, JSON.stringify(contents), "utf8");
  return true;
}

export async function releaseLock(): Promise<void> {
  const path = hearthLockFile();
  if (existsSync(path)) {
    try {
      await unlink(path);
    } catch {
      /* swallow — lock may have been removed concurrently */
    }
  }
}

function isPidAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}
