export interface SecretPattern {
  id: string;
  description: string;
  regex: RegExp;
}

export const BUILTIN_SECRET_PATTERNS: SecretPattern[] = [
  {
    id: "anthropic-api-key",
    description: "Anthropic API key",
    regex: /sk-ant-[a-zA-Z0-9_-]{20,}/g,
  },
  {
    id: "openai-api-key",
    description: "OpenAI API key",
    regex: /sk-(?:proj-)?[a-zA-Z0-9_-]{20,}/g,
  },
  {
    id: "gemini-api-key",
    description: "Google Gemini API key",
    regex: /AIza[0-9A-Za-z_-]{35}/g,
  },
  {
    id: "github-pat",
    description: "GitHub personal access token",
    regex: /gh[pousr]_[A-Za-z0-9_]{36,}/g,
  },
  {
    id: "github-fine-grained",
    description: "GitHub fine-grained PAT",
    regex: /github_pat_[A-Za-z0-9_]{80,}/g,
  },
  {
    id: "slack-token",
    description: "Slack token",
    regex: /xox[baprs]-[A-Za-z0-9-]{10,}/g,
  },
  {
    id: "aws-access-key",
    description: "AWS access key id",
    regex: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g,
  },
  {
    id: "stripe-key",
    description: "Stripe API key",
    regex: /\b(?:sk|rk|pk)_(?:live|test)_[A-Za-z0-9]{20,}\b/g,
  },
  {
    id: "firebase-service-account",
    description: "Firebase private key",
    regex: /-----BEGIN (?:RSA |EC )?PRIVATE KEY-----/g,
  },
  {
    id: "generic-jwt",
    description: "JWT (may be sensitive)",
    regex: /eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g,
  },
];
