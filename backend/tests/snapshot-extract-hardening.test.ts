// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Snapshot upload (backup:write) extracts an archive the server did not write. A v3 snapshot only ever holds
 * regular files (manifest.json, data.json[.enc], instances/<name>/*.yml), so reading one refuses — BEFORE anything is
 * written — every link (symbolic or hard), every non-regular entry and every path leaving the extraction root, and
 * re-checks the extracted tree (no link, real path inside the root). The archives are forged byte by byte (raw ustar
 * headers), so the guard does not depend on what `tar` itself would normalise or refuse.
 */
import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import zlib from 'zlib';
import { readSnapshot } from '../src/services/snapshot/snapshotReader.js';

type Entry = { name: string; type?: '0' | '1' | '2' | '5' | '6'; body?: string; link?: string };

function header(e: Entry, size: number): Buffer {
  const h = Buffer.alloc(512);
  const put = (s: string, off: number, len: number) => h.write(s.slice(0, len), off, 'utf8');
  const oct = (n: number, len: number) => n.toString(8).padStart(len - 1, '0') + '\0';
  put(e.name, 0, 100);
  put(oct(0o644, 8), 100, 8);
  put(oct(0, 8), 108, 8);
  put(oct(0, 8), 116, 8);
  put(oct(size, 12), 124, 12);
  put(oct(1_700_000_000, 12), 136, 12);
  h.fill(' ', 148, 156);
  put(e.type ?? '0', 156, 1);
  put(e.link ?? '', 157, 100);
  put('ustar\0', 257, 6);
  put('00', 263, 2);
  let sum = 0;
  for (const b of h) sum += b;
  put(sum.toString(8).padStart(6, '0') + '\0 ', 148, 8);
  return h;
}

/** A gzip'd ustar archive with exactly these entries, in this order. */
function forge(entries: Entry[]): Buffer {
  const parts: Buffer[] = [];
  for (const e of entries) {
    const body = Buffer.from(e.body ?? '');
    const size = (e.type ?? '0') === '0' ? body.length : 0;
    parts.push(header(e, size));
    if (size) parts.push(body, Buffer.alloc((512 - (size % 512)) % 512));
  }
  parts.push(Buffer.alloc(1024));
  return zlib.gzipSync(Buffer.concat(parts));
}

const data = JSON.stringify({ hello: 'snapshot' });
const manifest = JSON.stringify({
  createdAt: '2026-12-02T00:00:00.000Z', level: 'config', stats: {},
  checksum: { algorithm: 'sha256', data: crypto.createHash('sha256').update(data).digest('hex') },
});

let base: string; // base/storage = the snapshot directory, base/outside = what an archive must never reach
let storage: string;
let outside: string;

beforeEach(async () => {
  base = await fs.mkdtemp(path.join(os.tmpdir(), 'snap-harden-'));
  storage = path.join(base, 'storage');
  outside = path.join(base, 'outside');
  await fs.mkdir(storage);
  await fs.mkdir(outside);
  // A valid snapshot lying OUTSIDE the root: a link to it must not be read as the snapshot.
  await fs.writeFile(path.join(outside, 'manifest.json'), manifest);
  await fs.writeFile(path.join(outside, 'data.json'), data);
});
afterEach(async () => { await fs.rm(base, { recursive: true, force: true }); });

async function read(entries: Entry[]) {
  await fs.writeFile(path.join(storage, 'up.tar.gz'), forge(entries));
  return readSnapshot(storage, 'up.tar.gz');
}
const outsideNames = async () => (await fs.readdir(outside)).sort();
const leftovers = async () => (await fs.readdir(storage)).filter((n) => n !== 'up.tar.gz');

describe('snapshot extraction refuses what a v3 snapshot never holds', () => {
  it('a regular snapshot (files, instance configs) still loads', async () => {
    const loaded = await read([
      { name: 'manifest.json', body: manifest },
      { name: 'data.json', body: data },
      { name: 'instances/master/traefik.yml', body: 'entryPoints: {}\n' },
    ]);
    expect(loaded.payload).toEqual({ hello: 'snapshot' });
    expect(await leftovers()).toEqual([]);
  });

  it('symbolic links to files outside the root are refused — never read as the snapshot', async () => {
    await expect(read([
      { name: 'manifest.json', type: '2', link: path.join(outside, 'manifest.json') },
      { name: 'data.json', type: '2', link: '../outside/data.json' },
    ])).rejects.toThrow(/Snapshot rejected: .*link/);
    expect(await leftovers()).toEqual([]);
  });

  it('a directory symlink leading outside, then a file through it: refused, nothing written outside', async () => {
    await expect(read([
      { name: 'esc', type: '2', link: outside },
      { name: 'esc/pwned', body: 'x' },
      { name: 'manifest.json', body: manifest },
      { name: 'data.json', body: data },
    ])).rejects.toThrow(/Snapshot rejected/);
    expect(await outsideNames()).toEqual(['data.json', 'manifest.json']);
  });

  it('a hard link is refused', async () => {
    await expect(read([
      { name: 'manifest.json', body: manifest },
      { name: 'data.json', type: '1', link: path.join(outside, 'data.json') },
    ])).rejects.toThrow(/Snapshot rejected: .*link/);
  });

  it('a non-regular entry (FIFO) is refused', async () => {
    await expect(read([
      { name: 'manifest.json', body: manifest },
      { name: 'data.json', body: data },
      { name: 'pipe', type: '6' },
    ])).rejects.toThrow(/Snapshot rejected: .*type/);
  });

  it('the entry-count limit rejects the archive (it used to throw inside tar and hang)', async () => {
    const many: Entry[] = Array.from({ length: 5001 }, () => ({ name: 'd/', type: '5' as const }));
    await expect(read(many)).rejects.toThrow(/Snapshot rejected: too many entries/);
    expect(await leftovers()).toEqual([]);
  }, 30_000);

  it.each([
    ['a parent escape', '../outside/pwned'],
    ['a nested parent escape', 'instances/../../outside/pwned'],
    ['an absolute path', '/__ABS__/pwned'],
  ])('%s is refused and writes nothing outside', async (_label, name) => {
    const target = name.replace('/__ABS__', outside);
    await expect(read([
      { name: target, body: 'x' },
      { name: 'manifest.json', body: manifest },
      { name: 'data.json', body: data },
    ])).rejects.toThrow(/Snapshot rejected/);
    expect(await outsideNames()).toEqual(['data.json', 'manifest.json']);
    expect(await leftovers()).toEqual([]);
  });
});
