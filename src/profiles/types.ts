import type { ManifestEntry } from "../core/types.js";

export interface Profile {
  id: string;
  name: string;
  detect(): Promise<boolean>;
  entries(): ManifestEntry[];
}
