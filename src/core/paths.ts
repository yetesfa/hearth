import { homedir, hostname, platform } from "node:os";
import { join, resolve, isAbsolute } from "node:path";

export type OS = "darwin" | "linux" | "win32";

export function currentOS(): OS {
  const p = platform();
  if (p === "darwin" || p === "linux" || p === "win32") return p;
  throw new Error(`hearth does not support platform: ${p}`);
}

export function currentHostname(): string {
  return hostname();
}

const HEARTH_DIR_NAME = ".hearth";

export function hearthHome(): string {
  return join(homedir(), HEARTH_DIR_NAME);
}

export function hearthConfigFile(): string {
  return join(hearthHome(), "config.json");
}

export function hearthWorkspaceDir(): string {
  return join(hearthHome(), "repo");
}

export function hearthBackupsDir(): string {
  return join(hearthHome(), "backups");
}

export function hearthLockFile(): string {
  return join(hearthHome(), "sync.lock");
}

export function hearthAuditLog(): string {
  return join(hearthHome(), "log.jsonl");
}

export function hearthConflictsDir(): string {
  return join(hearthHome(), "conflicts");
}

export function expandHome(path: string): string {
  if (path === "~") return homedir();
  if (path.startsWith("~/")) return join(homedir(), path.slice(2));
  if (path.startsWith("~\\")) return join(homedir(), path.slice(2));
  if (isAbsolute(path)) return path;
  return resolve(path);
}

export function vscodeUserDir(): string {
  const os = currentOS();
  if (os === "darwin") {
    return join(homedir(), "Library", "Application Support", "Code", "User");
  }
  if (os === "win32") {
    const appdata = process.env["APPDATA"];
    if (!appdata) throw new Error("%APPDATA% not set — cannot locate VSCode user dir");
    return join(appdata, "Code", "User");
  }
  return join(homedir(), ".config", "Code", "User");
}

export function ghConfigDir(): string {
  const os = currentOS();
  if (os === "win32") {
    const appdata = process.env["APPDATA"];
    if (!appdata) throw new Error("%APPDATA% not set — cannot locate gh config dir");
    return join(appdata, "GitHub CLI");
  }
  return join(homedir(), ".config", "gh");
}

export function claudeHome(): string {
  return join(homedir(), ".claude");
}

export function geminiHome(): string {
  return join(homedir(), ".gemini");
}

export function resolveHostPlaceholder(repoPath: string, host: string): string {
  return repoPath.replaceAll("{host}", host);
}
