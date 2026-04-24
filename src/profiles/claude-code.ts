import { existsSync } from "node:fs";
import { claudeHome } from "../core/paths.js";
import type { ManifestEntry } from "../core/types.js";
import type { Profile } from "./types.js";

export const claudeCodeProfile: Profile = {
  id: "claude-code",
  name: "Claude Code",

  async detect(): Promise<boolean> {
    return existsSync(claudeHome());
  },

  entries(): ManifestEntry[] {
    return [
      {
        source: "~/.claude/CLAUDE.md",
        repo: "shared/claude/CLAUDE.md",
        scope: "shared",
        merge: "text3way",
      },
      {
        source: "~/.claude/agents/",
        repo: "shared/claude/agents/",
        scope: "shared",
        merge: "text3way",
        recursive: true,
      },
      {
        source: "~/.claude/skills/",
        repo: "shared/claude/skills/",
        scope: "shared",
        merge: "text3way",
        recursive: true,
      },
      {
        source: "~/.claude/team-memory/",
        repo: "shared/claude/team-memory/",
        scope: "shared",
        merge: "text3way",
        recursive: true,
      },
      {
        source: "~/.claude/commands/",
        repo: "shared/claude/commands/",
        scope: "shared",
        merge: "text3way",
        recursive: true,
      },
      {
        source: "~/.claude/plugins/installed_plugins.json",
        repo: "shared/claude/plugins/installed_plugins.json",
        scope: "shared",
        merge: "setunion",
      },
      {
        source: "~/.claude/settings.json",
        repo: "shared/claude/settings.json",
        scope: "shared",
        merge: "json3way",
        scrub: [
          { jsonPath: "$.env.ANTHROPIC_API_KEY" },
          { jsonPath: "$.env.OPENAI_API_KEY" },
          { jsonPath: "$.env.GEMINI_API_KEY" },
          { jsonPath: "$.apiKeyHelper" },
        ],
      },
    ];
  },
};
