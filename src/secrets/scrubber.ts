import type { ScrubRule } from "../core/types.js";
import { BUILTIN_SECRET_PATTERNS } from "./patterns.js";

export interface ScrubResult {
  scrubbed: string;
  redactions: Redaction[];
}

export interface Redaction {
  method: "jsonPath" | "regex" | "pattern";
  identifier: string;
  valueLength: number;
}

export interface LeakScanFinding {
  patternId: string;
  description: string;
  excerpt: string;
  index: number;
}

const PLACEHOLDER_PREFIX = "<<HEARTH:";
const PLACEHOLDER_SUFFIX = ">>";

export function placeholderFor(location: string): string {
  return `${PLACEHOLDER_PREFIX}${location}${PLACEHOLDER_SUFFIX}`;
}

export function scrubText(content: string, rules: ScrubRule[] = []): ScrubResult {
  let out = content;
  const redactions: Redaction[] = [];

  for (const rule of rules) {
    if (rule.regex) {
      const re = new RegExp(rule.regex, "g");
      out = out.replace(re, (match) => {
        redactions.push({
          method: "regex",
          identifier: rule.regex!,
          valueLength: match.length,
        });
        return placeholderFor(`regex:${rule.regex}`);
      });
    }
  }

  return { scrubbed: out, redactions };
}

/**
 * Scrub JSON content by JSON-path-like rules.
 * For simplicity we support only `$.a.b.c` style paths (no filters, no slices).
 */
export function scrubJson(content: string, rules: ScrubRule[] = []): ScrubResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(content);
  } catch {
    return { scrubbed: content, redactions: [] };
  }

  const redactions: Redaction[] = [];
  for (const rule of rules) {
    if (rule.jsonPath) {
      const path = parseJsonPath(rule.jsonPath);
      if (path.length === 0) continue;
      const redacted = redactAtPath(parsed, path, rule.jsonPath, redactions);
      parsed = redacted;
    }
  }

  const regexRules = rules.filter((r) => r.regex);
  let serialized = JSON.stringify(parsed, null, 2);
  if (regexRules.length > 0) {
    const textResult = scrubText(serialized, regexRules);
    serialized = textResult.scrubbed;
    redactions.push(...textResult.redactions);
  }

  return { scrubbed: serialized, redactions };
}

function parseJsonPath(path: string): string[] {
  if (!path.startsWith("$")) return [];
  const rest = path.slice(1);
  if (rest.length === 0) return [];
  return rest
    .split(/[.[\]]+/)
    .filter((s) => s.length > 0)
    .map((s) => s.replace(/^["']|["']$/g, ""));
}

function redactAtPath(
  obj: unknown,
  path: string[],
  fullPath: string,
  redactions: Redaction[],
): unknown {
  if (obj === null || typeof obj !== "object") return obj;
  if (path.length === 0) return obj;
  const [head, ...tail] = path;
  if (head === undefined) return obj;
  const container = obj as Record<string, unknown>;
  if (!(head in container)) return obj;
  if (tail.length === 0) {
    const value = container[head];
    if (typeof value === "string" && value.length > 0) {
      redactions.push({
        method: "jsonPath",
        identifier: fullPath,
        valueLength: value.length,
      });
      container[head] = placeholderFor(`jsonPath:${fullPath}`);
    }
    return container;
  }
  container[head] = redactAtPath(container[head], tail, fullPath, redactions);
  return container;
}

/**
 * Scan already-scrubbed content for residual secrets using builtin patterns.
 * Any finding indicates a scrub miss — the caller should abort the push.
 */
export function scanForLeaks(content: string): LeakScanFinding[] {
  const findings: LeakScanFinding[] = [];
  for (const pattern of BUILTIN_SECRET_PATTERNS) {
    const re = new RegExp(pattern.regex);
    let match: RegExpExecArray | null;
    while ((match = re.exec(content)) !== null) {
      findings.push({
        patternId: pattern.id,
        description: pattern.description,
        excerpt: match[0].slice(0, 8) + "…",
        index: match.index,
      });
      if (!pattern.regex.global) break;
    }
  }
  return findings;
}
