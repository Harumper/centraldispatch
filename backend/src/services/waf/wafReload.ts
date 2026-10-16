// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Brique 4-ter — apply a Dispatcher's WAF rules IN PLACE: same container, no dropped connection (NGINX graceful
 * reload — new workers, the old ones drain). Proven on the pinned image: nginx is PID 1 (entrypoint `exec "$@"`), so
 * SIGHUP through the Docker API (`kill?signal=HUP`, `top` to prove it — no exec into the WAF, the most exposed
 * container) reloads the rules; a bad config keeps the previous workers and rules serving. Fail-closed, in order:
 *  1. pre-test the candidate in a THROWAWAY container (same image, env, network, posture, `nginx -t`) — never a served
 *     file that would brick the WAF at its next restart → WAF_CONFIG_INVALID, nothing applied;
 *  2. atomic swap of the served file (the previous one kept);
 *  3. SIGHUP, then proof: new worker processes. None → the previous file restored → WAF_RELOAD_FAILED.
 * The lifecycle (first domain on, last off, image update, legacy file-bind layout) stays a recreation (deploy).
 */
import Docker from 'dockerode';
import fs from 'fs/promises';
import path from 'path';
import prisma from '../../config/database.js';
import { renderRulesConfig, wafRulesDir, writeFileAtomic, WAF_RULES_FILE, WAF_RULES_MOUNT } from './wafConfigGenerator.js';

const docker: Docker = new Docker({ socketPath: '/var/run/docker.sock' });
const VALIDATE_TIMEOUT_MS = 60_000;
/** How long a SIGHUP has to show new workers, and the polling step (tests shrink them). */
export const reloadTiming = { proofMs: 5_000, pollMs: 200 };

export type WafReloadCode = 'WAF_CONFIG_INVALID' | 'WAF_RELOAD_FAILED';
export class WafReloadError extends Error {
  constructor(readonly code: WafReloadCode, message: string) { super(message); }
}

/** 'ready' = running AND in the hot-reload layout (rules directory on the plugins hook); else the lifecycle path. */
export async function hotReloadState(containerName: string): Promise<'ready' | 'legacy-layout' | 'not-running'> {
  try {
    const info = await docker.getContainer(containerName).inspect();
    if (!info.State?.Running) return 'not-running';
    return (info.Mounts ?? []).some((m) => m.Destination === WAF_RULES_MOUNT) ? 'ready' : 'legacy-layout';
  } catch (e) {
    if ((e as { statusCode?: number }).statusCode === 404) return 'not-running';
    throw e;
  }
}

/** The serving workers ("nginx: worker process" — a draining one reads "... is shutting down"). */
async function workerPids(c: Docker.Container): Promise<Set<string>> {
  const top = await c.top() as { Titles: string[]; Processes: string[][] };
  const pid = top.Titles.indexOf('PID');
  const cmd = top.Titles.findIndex((t) => t === 'CMD' || t === 'COMMAND');
  return new Set(top.Processes.filter((p) => /nginx: worker process$/.test(p[cmd] ?? '')).map((p) => p[pid]));
}

async function reloadProven(c: Docker.Container, before: Set<string>): Promise<boolean> {
  const deadline = Date.now() + reloadTiming.proofMs;
  while (Date.now() < deadline) {
    if ([...(await workerPids(c))].some((p) => !before.has(p))) return true;
    await new Promise((r) => setTimeout(r, reloadTiming.pollMs));
  }
  return false;
}

const emergLine = (logs: string): string =>
  (logs.match(/\[emerg\][^\n]*/)?.[0] ?? logs.split('\n').filter(Boolean).pop() ?? 'nginx -t failed').replace(/[^\x20-\x7e]/g, '').slice(0, 400);

/** `nginx -t` on the candidate, in a throwaway twin of the running WAF (its exact image, env, network and posture). */
async function pretest(info: Docker.ContainerInspectInfo, candidateHostDir: string): Promise<void> {
  const name = `${info.Name.replace(/^\//, '')}-validate`;
  await docker.getContainer(name).remove({ force: true }).catch(() => {});
  const v = await docker.createContainer({
    name, Image: info.Image, User: info.Config.User, Env: info.Config.Env, Cmd: ['nginx', '-t'],
    Labels: { 'traefik-manager': 'waf-validate' },
    HostConfig: { NetworkMode: info.HostConfig.NetworkMode, Binds: [`${candidateHostDir}:${WAF_RULES_MOUNT}:ro`], CapDrop: ['ALL'], SecurityOpt: ['no-new-privileges'] },
  });
  try {
    await v.start();
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new WafReloadError('WAF_CONFIG_INVALID', 'nginx -t timed out')), VALIDATE_TIMEOUT_MS); });
    const r = await Promise.race([v.wait() as Promise<{ StatusCode: number }>, timeout]).finally(() => clearTimeout(timer));
    if (r.StatusCode !== 0) throw new WafReloadError('WAF_CONFIG_INVALID', emergLine((await v.logs({ stdout: true, stderr: true })).toString('utf8')));
  } finally {
    await v.remove({ force: true }).catch(() => {});
  }
}

/** Re-generate and hot-apply a Dispatcher's WAF rules (its container must be hotReloadState 'ready'). */
export async function reloadWafRules(dispatcherId: string): Promise<void> {
  const d = await prisma.traefikInstance.findUnique({
    where: { id: dispatcherId },
    include: { domains: { select: { name: true, wafEnabled: true, wafMode: true, wafLevel: true, wafExclusions: true } } },
  });
  if (!d?.wafContainerName) throw new WafReloadError('WAF_RELOAD_FAILED', 'This Dispatcher has no WAF container');
  let content: string;
  try { content = renderRulesConfig(d); } catch (e) { throw new WafReloadError('WAF_CONFIG_INVALID', (e as Error).message); }
  const c = docker.getContainer(d.wafContainerName);

  const candidateDir = wafRulesDir(d.containerName, 'candidate');
  await writeFileAtomic(candidateDir, WAF_RULES_FILE, content);
  try { await pretest(await c.inspect(), wafRulesDir(d.containerName, 'candidate', true)); } finally { await fs.rm(candidateDir, { recursive: true, force: true }).catch(() => {}); }

  const liveDir = wafRulesDir(d.containerName);
  const previous = await fs.readFile(path.join(liveDir, WAF_RULES_FILE), 'utf8').catch(() => null);
  await writeFileAtomic(liveDir, WAF_RULES_FILE, content);
  try {
    const before = await workerPids(c);
    await c.kill({ signal: 'HUP' });
    if (!(await reloadProven(c, before))) throw new Error('nginx kept its previous workers after SIGHUP (reload refused — see the WAF logs)');
    console.log(`[WafReload] ${d.wafContainerName}: rules reloaded in place`);
  } catch (e) {
    if (previous !== null) await writeFileAtomic(liveDir, WAF_RULES_FILE, previous); // the file again equals what serves
    console.error(`[WafReload] ${d.wafContainerName}: reload failed, previous rules kept:`, (e as Error).message);
    throw new WafReloadError('WAF_RELOAD_FAILED', (e as Error).message);
  }
}
