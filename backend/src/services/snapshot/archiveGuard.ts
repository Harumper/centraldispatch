// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * What a snapshot archive may put on disk when it is read. A v3 snapshot only ever holds regular files
 * (manifest.json, data.json[.enc], instances/<name>/*.yml) — and an uploaded one (backup:write) was not written by
 * this server. So, independently of what `tar` itself normalises or refuses:
 *  - entryRefusal() is the `filter` of the extraction: a link (symbolic or hard), any non-regular entry (device,
 *    FIFO…), an absolute path, a `..` segment or a path resolving outside the root is NEVER written;
 *  - assertContained() re-checks the extracted tree afterwards: no link, every real path inside the root.
 * The filter never throws (a throw inside tar's entry handling left the extraction hanging): it records the refusal,
 * and the reader rejects the whole archive once tar is done.
 */
import fs from 'fs/promises';
import path from 'path';

/**
 * Decompression limits (tar-bomb protection). A full-level snapshot rarely exceeds a few MB in memory; 200 MB + 5k
 * entries is well above any legit case but shuts down archives that expand thousands of times their size.
 */
export const MAX_DECOMPRESSED_BYTES = 200 * 1024 * 1024;
export const MAX_ENTRIES = 5000;

const REGULAR = new Set(['File', 'OldFile', 'ContiguousFile']);

export interface ArchiveEntryLike { path: string; type: string; size?: number }

function pathRefusal(root: string, p: string): string | null {
  if (!p || p.includes('\0') || p.includes('\\')) return `unsafe entry path "${p}"`;
  if (path.isAbsolute(p) || /^[A-Za-z]:/.test(p)) return `absolute entry path "${p}"`;
  if (p.split('/').includes('..')) return `parent-escape entry path "${p}"`;
  const rel = path.relative(root, path.resolve(root, p));
  if (rel.startsWith('..') || path.isAbsolute(rel)) return `entry path "${p}" leaves the extraction root`;
  return null;
}

/** Why this entry must not be extracted under `root` (its real path), or null when it may. */
export function entryRefusal(root: string, entry: ArchiveEntryLike): string | null {
  if (entry.type === 'SymbolicLink' || entry.type === 'Link') return `link entry "${entry.path}" (${entry.type})`;
  if (!REGULAR.has(entry.type) && entry.type !== 'Directory') return `entry type ${entry.type} ("${entry.path}")`;
  return pathRefusal(root, entry.path);
}

/** A tar `filter` enforcing entryRefusal() and the limits; `refusals` collects why entries were skipped. */
export function extractionFilter(root: string, refusals: string[]) {
  let entries = 0;
  let bytes = 0;
  return (_p: string, entry: unknown): boolean => {
    const e = entry as ArchiveEntryLike;
    entries++;
    bytes += typeof e.size === 'number' ? e.size : 0;
    const why = entries > MAX_ENTRIES ? `too many entries (> ${MAX_ENTRIES})`
      : bytes > MAX_DECOMPRESSED_BYTES ? `decompressed size exceeds ${MAX_DECOMPRESSED_BYTES} bytes`
        : entryRefusal(root, e);
    if (why) refusals.push(why);
    return why === null;
  };
}

/** The extracted tree holds only directories and regular files, all really inside `root`. */
export async function assertContained(root: string, dir = root): Promise<void> {
  for (const d of await fs.readdir(dir, { withFileTypes: true })) {
    const p = path.join(dir, d.name);
    const st = await fs.lstat(p);
    if (!st.isFile() && !st.isDirectory()) throw new Error(`Snapshot rejected: "${path.relative(root, p)}" is not a regular file`);
    const rel = path.relative(root, await fs.realpath(p));
    if (rel.startsWith('..') || path.isAbsolute(rel)) throw new Error(`Snapshot rejected: "${path.relative(root, p)}" leaves the extraction root`);
    if (st.isDirectory()) await assertContained(root, p);
  }
}
