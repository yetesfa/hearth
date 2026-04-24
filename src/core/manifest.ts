import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import Ajv, { type JSONSchemaType } from "ajv";
import { parse as parseYaml, stringify as stringifyYaml } from "yaml";
import type { Manifest, ManifestEntry } from "./types.js";

const manifestSchema: JSONSchemaType<Manifest> = {
  type: "object",
  required: ["version", "entries"],
  additionalProperties: false,
  properties: {
    version: { type: "integer", const: 1 },
    entries: {
      type: "array",
      items: {
        type: "object",
        required: ["source", "repo", "scope", "merge"],
        additionalProperties: false,
        properties: {
          source: { type: "string", minLength: 1 },
          repo: { type: "string", minLength: 1 },
          scope: { type: "string", enum: ["shared", "host", "template"] },
          merge: {
            type: "string",
            enum: ["text3way", "json3way", "setunion", "lww"],
          },
          scrub: {
            type: "array",
            nullable: true,
            items: {
              type: "object",
              additionalProperties: false,
              properties: {
                jsonPath: { type: "string", nullable: true },
                regex: { type: "string", nullable: true },
              },
            },
          },
          encrypted: { type: "boolean", nullable: true },
          fragments: {
            type: "object",
            nullable: true,
            additionalProperties: false,
            properties: {
              shared: { type: "string", nullable: true },
              host: { type: "string", nullable: true },
            },
          },
          vars: { type: "array", nullable: true, items: { type: "string" } },
          recursive: { type: "boolean", nullable: true },
          excludePatterns: {
            type: "array",
            nullable: true,
            items: { type: "string" },
          },
        },
      },
    },
  },
};

const ajv = new Ajv({ allErrors: true, strict: false });
const validate = ajv.compile(manifestSchema);

export function manifestPath(workspaceDir: string): string {
  return join(workspaceDir, "manifest.yaml");
}

export async function loadManifest(workspaceDir: string): Promise<Manifest> {
  const path = manifestPath(workspaceDir);
  if (!existsSync(path)) {
    throw new Error(
      `manifest.yaml not found at ${path}. Run \`hearth init\` to create one.`,
    );
  }
  const raw = await readFile(path, "utf8");
  const data = parseYaml(raw);
  if (!validate(data)) {
    const errors = (validate.errors ?? [])
      .map((e) => `  - ${e.instancePath || "(root)"} ${e.message}`)
      .join("\n");
    throw new Error(`manifest.yaml is invalid:\n${errors}`);
  }
  return data;
}

export async function saveManifest(
  workspaceDir: string,
  manifest: Manifest,
): Promise<void> {
  if (!validate(manifest)) {
    const errors = (validate.errors ?? [])
      .map((e) => `  - ${e.instancePath || "(root)"} ${e.message}`)
      .join("\n");
    throw new Error(`refusing to write invalid manifest:\n${errors}`);
  }
  const yaml = stringifyYaml(manifest, { lineWidth: 0 });
  await writeFile(manifestPath(workspaceDir), yaml, "utf8");
}

export function emptyManifest(): Manifest {
  return { version: 1, entries: [] };
}

export function mergeEntries(
  base: ManifestEntry[],
  additions: ManifestEntry[],
): ManifestEntry[] {
  const seen = new Set(base.map((e) => `${e.source}→${e.repo}`));
  const result = [...base];
  for (const entry of additions) {
    const key = `${entry.source}→${entry.repo}`;
    if (!seen.has(key)) {
      result.push(entry);
      seen.add(key);
    }
  }
  return result;
}
