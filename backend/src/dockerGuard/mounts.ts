// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Docker guard — what a container may mount. Docker resolves a bind source ON THE HOST, symlinks included, and the API
 * writes into the very directories it binds (its instances volume, the certificates directory): a prefix allowlist alone
 * would let `<root>/x → /` mount the host's root. So a bind source must lie under an allowed root AND every component
 * from that root down must be a real directory or file, checked with lstat in the guard's read-only view of the root —
 * a symlink, an unreadable component or a `..` is refused. A component that does not exist yet ends the walk (Docker
 * creates it, below real directories). Named volumes: an allowlist; `VolumesFrom` is refused outright (it would mount
 * another container's volumes — the socket proxy's docker.sock). Residual race (swap between check and create): noted,
 * the future hardening is volume Subpath mounts.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import type { GuardConfig } from './config.js';

export interface MountContext { cfg: GuardConfig; devCertManager: boolean }

const ANONYMOUS_VOLUME = /^[0-9a-f]{64}$/;

export async function bindSourceReason(source: string, cfg: GuardConfig): Promise<string | null> {
  if (!source.startsWith('/') || source.split('/').includes('..')) return `bind source not absolute / canonical: ${source}`;
  const norm = path.posix.normalize(source).replace(/\/+$/, '') || '/';
  const root = cfg.bindRoots.find((r) => norm === r.host || norm.startsWith(`${r.host}/`));
  if (!root) return `bind source outside the allowed roots: ${source}`;
  const parts = norm.slice(root.host.length).split('/').filter(Boolean);
  let local = root.local;
  for (const part of parts) {
    local = path.posix.join(local, part);
    try {
      const st = await fs.lstat(local);
      if (st.isSymbolicLink()) return `bind source goes through a symlink: ${source}`;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null; // Docker creates the rest, under real directories
      return `bind source unverifiable (${(e as NodeJS.ErrnoException).code}): ${source}`;
    }
  }
  return null;
}

const volumeReason = (name: string, ctx: MountContext): string | null =>
  ctx.cfg.volumes.has(name) || (ctx.devCertManager && ANONYMOUS_VOLUME.test(name)) ? null : `volume not allowed: ${name}`;

interface MountSpec { Type?: string; Source?: string }
interface HostMounts { Binds?: string[] | null; Mounts?: MountSpec[] | null; VolumesFrom?: string[] | null }

export async function mountReasons(h: HostMounts, ctx: MountContext): Promise<string[]> {
  const reasons: string[] = [];
  if (h.VolumesFrom?.length) reasons.push(`VolumesFrom refused: ${h.VolumesFrom.join(', ')}`);
  for (const bind of h.Binds ?? []) {
    const source = bind.split(':')[0] ?? '';
    const r = source.startsWith('/') ? await bindSourceReason(source, ctx.cfg) : volumeReason(source, ctx);
    if (r) reasons.push(r);
  }
  for (const m of h.Mounts ?? []) {
    const type = m.Type ?? 'volume';
    if (type === 'tmpfs') continue;
    const r = type === 'bind' ? await bindSourceReason(m.Source ?? '', ctx.cfg)
      : type === 'volume' ? volumeReason(m.Source ?? '', ctx) : `mount type refused: ${type}`;
    if (r) reasons.push(r);
  }
  return reasons;
}
