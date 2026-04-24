import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { currentHostname, hearthConfigFile, hearthHome } from "./paths.js";
import type { HearthConfig } from "./types.js";

const DEFAULT_CONFIG = (): HearthConfig => ({
  repo: "",
  branch: "main",
  hostname: currentHostname(),
  profiles: [],
  excludes: [],
  encryptionEnabled: false,
  schedule: {
    watchDebounceMs: 60_000,
    syncIntervalSec: 6 * 60 * 60,
  },
});

export async function ensureHearthHome(): Promise<void> {
  if (!existsSync(hearthHome())) {
    await mkdir(hearthHome(), { recursive: true });
  }
}

export async function loadConfig(): Promise<HearthConfig | null> {
  const path = hearthConfigFile();
  if (!existsSync(path)) return null;
  const raw = await readFile(path, "utf8");
  return JSON.parse(raw) as HearthConfig;
}

export async function saveConfig(config: HearthConfig): Promise<void> {
  const path = hearthConfigFile();
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, JSON.stringify(config, null, 2) + "\n", "utf8");
}

export function newConfig(overrides: Partial<HearthConfig> = {}): HearthConfig {
  return { ...DEFAULT_CONFIG(), ...overrides };
}

export async function requireConfig(): Promise<HearthConfig> {
  const cfg = await loadConfig();
  if (!cfg) {
    throw new Error(
      "hearth is not initialized on this machine. Run `hearth init` first.",
    );
  }
  return cfg;
}
