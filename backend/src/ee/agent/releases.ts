// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Backend cert agent (lot 6b) — the signed releases CD serves. Layout (published by the offline
 * release step, `cd-agent-release sign`): <AGENT_RELEASES_DIR>/<version>/<os-arch>/{cd-agent,
 * manifest.json, manifest.sig}. manifest.json = { version, platform, sha256, minVersion? }, signed
 * (Ed25519) by the RELEASE key — neither the agents' CA nor ENCRYPTION_KEY; the private half stays
 * offline, its public half is pinned in every agent build and given to CD (AGENT_RELEASE_PUBKEY) so
 * CD only lists and serves releases that verify. The agent re-verifies everything before any swap.
 */
import { createHash, createPublicKey, verify, type KeyObject } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

export interface Release { version: string; platform: string; sha256: string; minVersion: string | null; size: number }
export const RELEASE_FILES = ['cd-agent', 'manifest.json', 'manifest.sig'] as const;
const VERSION = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;
const PLATFORM = /^[a-z0-9]+-[a-z0-9]+$/;
const ED25519_SPKI = Buffer.from('302a300506032b6570032100', 'hex');

export const releasesDir = () => process.env.AGENT_RELEASES_DIR || '/app/agent-releases';

function releaseKey(): KeyObject | null {
  const raw = Buffer.from(process.env.AGENT_RELEASE_PUBKEY ?? '', 'base64');
  return raw.length === 32 ? createPublicKey({ key: Buffer.concat([ED25519_SPKI, raw]), format: 'der', type: 'spki' }) : null;
}

/** x.y.z[-tag] — lot C3: what an anti-downgrade decision may compare (anything else is refused). */
export const isValidVersion = (v: unknown): v is string => typeof v === 'string' && VERSION.test(v);

/** SemVer 2.0 §11 pre-release order: dot identifiers, numeric ones as numbers and below alphanumeric ones, the shorter list lower. */
function comparePre(a: string, b: string): number {
  const xa = a.split('.'); const xb = b.split('.');
  for (let i = 0; i < Math.min(xa.length, xb.length); i++) {
    const na = /^\d+$/.test(xa[i]); const nb = /^\d+$/.test(xb[i]);
    if (na && nb && Number(xa[i]) !== Number(xb[i])) return Number(xa[i]) < Number(xb[i]) ? -1 : 1;
    if (na !== nb) return na ? -1 : 1;
    if (!na && xa[i] !== xb[i]) return xa[i] < xb[i] ? -1 : 1;
  }
  return Math.sign(xa.length - xb.length);
}

/** -1 / 0 / 1; a pre-release (x.y.z-tag) is lower than its release (lot C3: rc.9 < rc.10 — it was lexical). Throws on a malformed version. */
export function compareVersions(a: string, b: string): number {
  if (!isValidVersion(a) || !isValidVersion(b)) throw new Error(`malformed version: ${isValidVersion(a) ? b : a}`);
  const parse = (v: string) => { const i = v.indexOf('-'); return { n: (i < 0 ? v : v.slice(0, i)).split('.').map(Number), pre: i < 0 ? null : v.slice(i + 1) }; };
  const x = parse(a); const y = parse(b);
  for (let i = 0; i < 3; i++) if (x.n[i] !== y.n[i]) return x.n[i] < y.n[i] ? -1 : 1;
  if (x.pre === y.pre) return 0;
  if (x.pre === null) return 1;
  if (y.pre === null) return -1;
  return comparePre(x.pre, y.pre);
}

const cache = new Map<string, { mtimeMs: number; release: Release | null }>();

/** One release directory, verified (signature, names, binary digest); null when anything is off. */
async function verifyRelease(version: string, platform: string, key: KeyObject): Promise<Release | null> {
  const dir = path.join(releasesDir(), version, platform);
  const bin = await fs.stat(path.join(dir, 'cd-agent')).catch(() => null);
  if (!bin) return null;
  const cached = cache.get(dir);
  if (cached && cached.mtimeMs === bin.mtimeMs) return cached.release;
  let release: Release | null = null;
  try {
    const manifest = await fs.readFile(path.join(dir, 'manifest.json'));
    const sig = Buffer.from((await fs.readFile(path.join(dir, 'manifest.sig'), 'utf8')).trim(), 'base64');
    const m = JSON.parse(manifest.toString()) as { version?: string; platform?: string; sha256?: string; minVersion?: string };
    const digest = createHash('sha256').update(await fs.readFile(path.join(dir, 'cd-agent'))).digest('hex');
    if (verify(null, manifest, key, sig) && m.version === version && m.platform === platform && m.sha256 === digest) {
      release = { version, platform, sha256: digest, minVersion: m.minVersion && VERSION.test(m.minVersion) ? m.minVersion : null, size: bin.size };
    } else console.warn(`[Agent] release ${version}/${platform} does not verify — not served`);
  } catch { release = null; }
  cache.set(dir, { mtimeMs: bin.mtimeMs, release });
  return release;
}

/** Every verified release, newest first; none without AGENT_RELEASE_PUBKEY. */
export async function listReleases(): Promise<Release[]> {
  const key = releaseKey();
  if (!key) return [];
  const out: Release[] = [];
  for (const version of (await fs.readdir(releasesDir()).catch(() => [] as string[])).filter((v) => VERSION.test(v))) {
    for (const platform of (await fs.readdir(path.join(releasesDir(), version)).catch(() => [] as string[])).filter((p) => PLATFORM.test(p))) {
      const r = await verifyRelease(version, platform, key);
      if (r) out.push(r);
    }
  }
  return out.sort((a, b) => compareVersions(b.version, a.version));
}

export async function findRelease(version: string, platform: string): Promise<Release | null> {
  const key = releaseKey();
  return key && VERSION.test(version) && PLATFORM.test(platform) ? verifyRelease(version, platform, key) : null;
}

/** The newest verified release for a platform. */
export async function availableFor(platform: string | null): Promise<string | null> {
  return platform ? (await listReleases()).find((r) => r.platform === platform)?.version ?? null : null;
}

/** Path of a file of a VERIFIED release, else null. */
export async function releaseFilePath(version: string, platform: string, file: string): Promise<string | null> {
  if (!(RELEASE_FILES as readonly string[]).includes(file) || !(await findRelease(version, platform))) return null;
  return path.join(releasesDir(), version, platform, file);
}
