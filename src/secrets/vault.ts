/**
 * Thin wrapper around the OS keychain (keytar).
 *
 * keytar is a native module; we lazy-load it so the CLI can boot (and print
 * a helpful error) even on systems where the native build failed. Production
 * operations that require the vault will throw with a clear message.
 */

const SERVICE = "hearth";

type Keytar = {
  getPassword(service: string, account: string): Promise<string | null>;
  setPassword(service: string, account: string, password: string): Promise<void>;
  deletePassword(service: string, account: string): Promise<boolean>;
  findCredentials(service: string): Promise<Array<{ account: string; password: string }>>;
};

let cached: Keytar | null = null;
let loadError: Error | null = null;

async function getKeytar(): Promise<Keytar> {
  if (cached) return cached;
  if (loadError) throw loadError;
  try {
    const mod = (await import("keytar")) as unknown as { default?: Keytar } & Keytar;
    cached = mod.default ?? (mod as Keytar);
    return cached;
  } catch (err) {
    loadError = new Error(
      `keytar (OS keychain) is unavailable: ${
        (err as Error).message
      }. hearth needs the OS keychain to store secrets; install the keytar native build or run \`npm rebuild keytar\`.`,
    );
    throw loadError;
  }
}

export async function vaultGet(account: string): Promise<string | null> {
  const kt = await getKeytar();
  return kt.getPassword(SERVICE, account);
}

export async function vaultSet(account: string, value: string): Promise<void> {
  const kt = await getKeytar();
  await kt.setPassword(SERVICE, account, value);
}

export async function vaultDelete(account: string): Promise<boolean> {
  const kt = await getKeytar();
  return kt.deletePassword(SERVICE, account);
}

export async function vaultList(): Promise<string[]> {
  const kt = await getKeytar();
  const creds = await kt.findCredentials(SERVICE);
  return creds.map((c) => c.account);
}

/**
 * Secret "account" names are structured: <sourcePath>#<jsonPath or "regex:...">
 * so vault entries are addressable by where they came from.
 */
export function secretAccount(sourcePath: string, identifier: string): string {
  return `${sourcePath}#${identifier}`;
}
