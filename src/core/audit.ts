import { appendFile, mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import { currentHostname, hearthAuditLog } from "./paths.js";
import type { AuditEvent } from "./types.js";

export async function appendAudit(
  event: Omit<AuditEvent, "ts" | "host">,
): Promise<void> {
  const full: AuditEvent = {
    ts: new Date().toISOString(),
    host: currentHostname(),
    ...event,
  };
  const path = hearthAuditLog();
  await mkdir(dirname(path), { recursive: true });
  await appendFile(path, JSON.stringify(full) + "\n", "utf8");
}
