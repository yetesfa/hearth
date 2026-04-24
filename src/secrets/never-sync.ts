/**
 * Source-path patterns that are NEVER synced, regardless of manifest.
 * Hard-coded; cannot be overridden by the user's manifest.
 */
export const NEVER_SYNC_PATTERNS: RegExp[] = [
  /\.credentials\.json$/,
  /\.ssh\/id_[^/]+$/,
  /\.ssh\/.*\.key$/,
  /\.gnupg(?:\/|$)/,
  /(^|\/)\.env(?:\.[^/]+)?$/,
  /\.pem$/,
  /\.p12$/,
  /\.pfx$/,
  /\.der$/,
  /(^|\/)private(?:\/|$)/i,
  /netrc$/,
  /\.aws\/credentials$/,
  /\.npmrc$/,
];

export function isNeverSyncPath(path: string): boolean {
  return NEVER_SYNC_PATTERNS.some((re) => re.test(path));
}
