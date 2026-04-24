import { claudeCodeProfile } from "./claude-code.js";
import type { Profile } from "./types.js";

export const ALL_PROFILES: Profile[] = [claudeCodeProfile];

export function findProfile(id: string): Profile | undefined {
  return ALL_PROFILES.find((p) => p.id === id);
}

export async function detectProfiles(): Promise<
  Array<{ profile: Profile; detected: boolean }>
> {
  return Promise.all(
    ALL_PROFILES.map(async (profile) => ({
      profile,
      detected: await profile.detect(),
    })),
  );
}
