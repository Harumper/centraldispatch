// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * API start-up: bring the branded error pages to every DEPLOYED Master and its deployed
 * dispatchers — no manual redeploy of the edge Traefik needed (a redeploy cuts every site).
 *  1. the « ‹master›-errors » container first (ensureErrorPages: created / adopted by spec hash,
 *     the Master hot-attached to its network — never recreated), since the config points at it;
 *  2. then the generated dynamic config, rewritten ONLY when it differs from the file on disk:
 *     Traefik hot-reloads it; an instance already up to date sees no write at all.
 * A standalone instance (no Master) has no error pages: untouched. Never throws.
 */
import { promises as fs } from 'fs';
import path from 'path';
import yaml from 'js-yaml';
import prisma from '../../config/database.js';
import { findContainerByName, CONFIG_BASE_PATH } from './dockerClient.js';
import { ensureErrorPages } from './errorPagesContainer.js';
import { ensureAcmeChannelIfFiles } from '../certSocle/master/acmeChannel.js';
import { masterHaHooks } from '../../eeRegistry.js';

export interface ConfigOps {
  /** Compute an instance's configs without writing them. */
  build: (id: string) => Promise<{ dynamicConfig: unknown }>;
  /** Compute AND write them (Traefik hot-reloads the dynamic files). */
  generate: (id: string) => Promise<unknown>;
}

const dynamicFile = (containerName: string, role: string) =>
  path.join(CONFIG_BASE_PATH, containerName, role === 'MASTER' ? 'dynamic/generated.yml' : 'dynamic.yml');

/** Rewrite the instance's dynamic config if (and only if) the generated one differs from disk. Returns whether it did. */
async function syncDynamic(inst: { id: string; containerName: string; role: string }, ops: ConfigOps): Promise<boolean> {
  const { dynamicConfig } = await ops.build(inst.id);
  const onDisk = await fs.readFile(dynamicFile(inst.containerName, inst.role), 'utf-8').catch(() => null);
  if (onDisk === yaml.dump(dynamicConfig)) return false;
  await ops.generate(inst.id);
  return true;
}

export async function reconcileErrorPagesOnStart(ops: ConfigOps): Promise<{ masters: number; rewritten: string[] }> {
  const rewritten: string[] = [];
  let masters = 0;
  try {
    const rows = await prisma.traefikInstance.findMany({
      where: { role: 'MASTER' },
      select: { id: true, containerName: true, role: true, children: { select: { id: true, containerName: true, role: true } } },
    });
    for (const m of rows) {
      // lot C4: a Master an interrupted recreate left as `<master>-rollback` comes back BEFORE the « not deployed » skip
      for (const r of await masterHaHooks()?.repairMaster?.(m.containerName).catch(() => [] as string[]) ?? []) console.warn(`[MasterHA] repaired: ${r}`);
      if (!(await findContainerByName(m.containerName))) continue; // not deployed: done at its deploy
      masters++;
      await ensureErrorPages(m);
      await ensureAcmeChannelIfFiles(m); // lot 2: Master ↔ API channel for HTTP-01 (files mode only)
      await masterHaHooks()?.reconcile(m); // ee Master HA: replicas + edge (HA only)
      for (const inst of [m, ...m.children]) {
        if (inst !== m && !(await findContainerByName(inst.containerName))) continue;
        if (await syncDynamic(inst, ops).catch((e) => { console.error(`[ErrorPages] ${inst.containerName}: config not synced:`, (e as Error).message); return false; })) rewritten.push(inst.containerName);
      }
    }
    if (masters) console.log(`[ErrorPages] Start-up reconcile: ${masters} Master(s) checked${rewritten.length ? `, config updated for ${rewritten.join(', ')}` : ', already up to date'}.`);
  } catch (e) {
    console.error('[ErrorPages] Start-up reconcile failed:', (e as Error).message);
  }
  return { masters, rewritten };
}
