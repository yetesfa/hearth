import { randomBytes } from "node:crypto";
import { mkdir, rename, writeFile, chmod } from "node:fs/promises";
import { dirname, join } from "node:path";

export async function atomicWriteFile(
  path: string,
  content: Buffer | string,
  mode?: number,
): Promise<void> {
  const dir = dirname(path);
  await mkdir(dir, { recursive: true });
  const tmp = join(dir, `.hearth-tmp-${randomBytes(6).toString("hex")}`);
  await writeFile(tmp, content);
  if (typeof mode === "number") {
    await chmod(tmp, mode);
  }
  await rename(tmp, path);
}
