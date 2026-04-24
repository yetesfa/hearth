export type Scope = "shared" | "host" | "template";
export type MergeStrategy = "text3way" | "json3way" | "setunion" | "lww";

export interface ScrubRule {
  jsonPath?: string;
  regex?: string;
}

export interface ManifestEntry {
  source: string;
  repo: string;
  scope: Scope;
  merge: MergeStrategy;
  scrub?: ScrubRule[];
  encrypted?: boolean;
  fragments?: { shared?: string; host?: string };
  vars?: string[];
  recursive?: boolean;
  excludePatterns?: string[];
}

export interface Manifest {
  version: 1;
  entries: ManifestEntry[];
}

export interface HearthConfig {
  repo: string;
  branch: string;
  hostname: string;
  profiles: string[];
  excludes: string[];
  encryptionEnabled: boolean;
  schedule: {
    watchDebounceMs: number;
    syncIntervalSec: number;
  };
}

export interface SyncSnapshot {
  files: Map<string, SnapshotFile>;
  capturedAt: string;
}

export interface SnapshotFile {
  sourcePath: string;
  repoPath: string;
  sha256: string;
  content: Buffer;
  scope: Scope;
  merge: MergeStrategy;
  scrub?: ScrubRule[];
}

export interface AuditEvent {
  ts: string;
  host: string;
  action: "init" | "sync" | "apply" | "push" | "pull" | "rollback" | "scrub" | "conflict" | "error";
  message: string;
  details?: Record<string, unknown>;
}
