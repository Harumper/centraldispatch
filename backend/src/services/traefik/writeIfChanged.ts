// SPDX-License-Identifier: AGPL-3.0-or-later
import fs from 'fs/promises';

/**
 * Write a config file only when its content differs: Traefik watches its dynamic files, so a
 * rewrite with the same content would still trigger a reload. Returns whether it wrote.
 */
export async function writeIfChanged(file: string, content: string): Promise<boolean> {
  if ((await fs.readFile(file, 'utf-8').catch(() => null)) === content) return false;
  await fs.writeFile(file, content);
  return true;
}
