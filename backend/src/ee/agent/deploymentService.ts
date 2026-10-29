// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Backend cert agent (lot 6) — what an agent installs, and how its service picks the certificate up.
 * A deployment = names (inside the agent's broker perimeter), install paths (absolute; the agent
 * itself only accepts them under its local --install-root), and a reload STRATEGY — never a shell:
 * DOCKER_SIGNAL / DOCKER_RESTART (container), SYSTEMD_RELOAD / SYSTEMD_RESTART (unit), COMMAND (an
 * argv the agent runs only when started with --allow-command-reload), NONE. `checkAddress` (host:port)
 * = after the reload the agent must see the new certificate there, else it rolls back.
 * Custody: CENTRAL, always — CD issues and pushes the certificate (centralService.ts); the ISOLATED mode of agents
 * (the agent ordering its own certificate through the broker) was removed.
 * Lot T3.1 — a deployment serves ONE domain (`domainId`, unique): every write sets it, from the names by lot T1's rule
 * (the most specific domain), or the domain the request names — all the names must then belong to it. A domain
 * already attached to another deployment is refused (409 DOMAIN_TAKEN), never a database error.
 */
import prisma from '../../config/database.js';
import { normalizeNames } from '../../services/certSocle/certNames.js';
import { inPerimeter } from '../delegation/certBroker/consumerService.js';
import { allDomainNames, mostSpecificDomain } from '../../services/certSocle/domainOwnership.js';

export class DeploymentError extends Error { constructor(public code: 'NOT_FOUND' | 'INVALID' | 'OUT_OF_PERIMETER' | 'DOMAIN_TAKEN', message: string) { super(message); } }

export type ReloadKind = 'NONE' | 'DOCKER_SIGNAL' | 'DOCKER_RESTART' | 'SYSTEMD_RELOAD' | 'SYSTEMD_RESTART' | 'COMMAND';
export interface DeploymentInput {
  names: string[]; certPath: string; keyPath: string; reloadKind: ReloadKind;
  reloadTarget?: string | null; reloadArgs?: string[]; checkAddress?: string | null; serviceId?: string | null;
  /** Lot T3.1: the domain the deployment is attached from (its Termination tab); absent = derived from the names. */
  domainId?: string | null;
}

const PATH = /^\/(?:[A-Za-z0-9._@-]+\/)*[A-Za-z0-9._@-]+$/;
const CONTAINER = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$/;
const UNIT = /^[A-Za-z0-9@_.:-]{1,128}$/;
const ADDRESS = /^[A-Za-z0-9.-]{1,253}:\d{1,5}$/;

function invalid(msg: string): never { throw new DeploymentError('INVALID', msg); }

/** Shape checks; names must lie in the perimeter (BOLA — the broker re-checks at every challenge). */
export function validateDeployment(input: DeploymentInput, perimeter: string[], all: string[] = perimeter): DeploymentInput & { names: string[] } {
  let names: string[];
  try { names = normalizeNames(input.names); } catch (e) { invalid((e as Error).message); }
  if (!names.length || names.length > 20) invalid('1 to 20 names');
  const outside = names.filter((n) => !inPerimeter(n, perimeter, all)); // lot C2: the most specific domain
  if (outside.length) throw new DeploymentError('OUT_OF_PERIMETER', `outside the agent's perimeter: ${outside.join(', ')}`);
  for (const p of [input.certPath, input.keyPath]) if (!PATH.test(p) || p.split('/').includes('..')) invalid(`not an absolute, plain path: ${p}`);
  if (input.certPath === input.keyPath) invalid('certificate and key need distinct paths');
  const target = input.reloadTarget ?? null;
  if (input.reloadKind.startsWith('DOCKER_') && !(target && CONTAINER.test(target))) invalid('a container name is expected');
  if (input.reloadKind.startsWith('SYSTEMD_') && !(target && UNIT.test(target))) invalid('a systemd unit is expected');
  if (input.reloadKind.startsWith('SYSTEMD_') && target!.endsWith('.target')) invalid('a systemd target is never reloaded (the agent refuses it too)'); // lot C3
  const args = input.reloadArgs ?? [];
  if (input.reloadKind === 'COMMAND' && (!args.length || !PATH.test(args[0]) || args.length > 16 || args.some((a) => a.length > 256))) invalid('COMMAND needs an argv whose first element is an absolute path');
  if (input.checkAddress && !ADDRESS.test(input.checkAddress)) invalid('checkAddress is host:port');
  return { ...input, names, reloadTarget: input.reloadKind === 'NONE' || input.reloadKind === 'COMMAND' ? null : target, reloadArgs: input.reloadKind === 'COMMAND' ? args : [] };
}

async function perimeterOf(consumerId: string): Promise<string[]> {
  const rows = await prisma.certConsumerDomain.findMany({ where: { consumerId }, select: { domain: { select: { name: true } } } });
  return rows.map((r) => r.domain.name.toLowerCase());
}

/** Lot T3.1 — the ONE domain the names belong to (lot T1's rule), checked against the requested one when given. */
async function domainOf(names: string[], requested: string | null | undefined): Promise<string> {
  const domains = await prisma.domain.findMany({ select: { id: true, name: true } });
  const byName = new Map(domains.map((d) => [d.name.trim().toLowerCase().replace(/\.$/, ''), d.id]));
  const owners = new Set(names.map((n) => mostSpecificDomain(n, [...byName.keys()])));
  if (owners.size !== 1 || owners.has(null)) invalid('a deployment serves the names of ONE domain');
  const id = byName.get([...owners][0]!)!;
  if (requested && requested !== id) invalid('the names do not belong to this domain');
  return id;
}

/** Lot T3.1 — refuse a domain another deployment is already attached to (409), whoever holds it. */
async function assertDomainFree(domainId: string, self?: string): Promise<void> {
  const other = await prisma.agentDeployment.findFirst({ where: { domainId, ...(self ? { id: { not: self } } : {}) }, select: { consumer: { select: { name: true, revokedAt: true } } } });
  if (!other) return;
  throw new DeploymentError('DOMAIN_TAKEN', other.consumer.revokedAt
    ? `this domain is still attached to a deployment of the revoked agent ${other.consumer.name} — delete it first`
    : `this domain is already attached to the agent ${other.consumer.name}`);
}

/** A concurrent write that won the unique index (domainId) → the same 409. */
const taken = (e: unknown): never => {
  if ((e as { code?: string }).code === 'P2002') throw new DeploymentError('DOMAIN_TAKEN', 'this domain is already attached to another deployment');
  throw e;
};

const fields = (v: ReturnType<typeof validateDeployment>, domainId: string) => ({ domainId, names: v.names, certPath: v.certPath, keyPath: v.keyPath, reloadKind: v.reloadKind, reloadTarget: v.reloadTarget, reloadArgs: v.reloadArgs, checkAddress: v.checkAddress ?? null, serviceId: v.serviceId ?? null });

export async function createDeployment(consumerId: string, input: DeploymentInput) {
  const v = validateDeployment(input, await perimeterOf(consumerId), await allDomainNames());
  const domainId = await domainOf(v.names, input.domainId);
  await assertDomainFree(domainId);
  return prisma.agentDeployment.create({ data: { consumerId, custody: 'CENTRAL', ...fields(v, domainId) } }).catch(taken);
}

export async function updateDeployment(consumerId: string, id: string, input: DeploymentInput) {
  if (!(await prisma.agentDeployment.findFirst({ where: { id, consumerId }, select: { id: true } }))) throw new DeploymentError('NOT_FOUND', 'deployment not found');
  const v = validateDeployment(input, await perimeterOf(consumerId), await allDomainNames());
  const domainId = await domainOf(v.names, input.domainId);
  await assertDomainFree(domainId, id);
  return prisma.agentDeployment.update({ where: { id }, data: fields(v, domainId) }).catch(taken);
}

export async function deleteDeployment(consumerId: string, id: string): Promise<void> {
  if ((await prisma.agentDeployment.deleteMany({ where: { id, consumerId } })).count !== 1) throw new DeploymentError('NOT_FOUND', 'deployment not found');
}

/**
 * Lot UI-4b — the deployments whose names are no longer all in the agent's perimeter (it was narrowed):
 * no certificate is issued nor pushed for them any more (centralService re-checks at every issuance and
 * push; the broker refuses an isolated agent's challenge) — said in the UI, by deployment.
 */
export function outsidePerimeter(deployments: Array<{ id: string; names: string[] }>, perimeter: string[], all: string[]): string[] {
  const scope = perimeter.map((n) => n.toLowerCase());
  return deployments.filter((d) => d.names.some((n) => !inPerimeter(n, scope, all))).map((d) => d.id);
}

/** What the agent must hold — pushed on connect and after every change. */
export async function desiredConfig(consumerId: string) {
  const rows = await prisma.agentDeployment.findMany({ where: { consumerId }, orderBy: { createdAt: 'asc' } });
  return {
    type: 'config' as const,
    deployments: rows.map((d) => ({ id: d.id, names: d.names, custody: d.custody, certPath: d.certPath, keyPath: d.keyPath, reload: { kind: d.reloadKind, target: d.reloadTarget, args: d.reloadArgs }, checkAddress: d.checkAddress })),
  };
}

/** The agent's report after an install attempt (never a key: the fingerprint and expiry only). */
export async function recordStatus(consumerId: string, s: { deploymentId?: unknown; ok?: unknown; error?: unknown; fingerprint?: unknown; notAfter?: unknown }): Promise<void> {
  if (typeof s.deploymentId !== 'string') throw new DeploymentError('INVALID', 'deploymentId expected');
  const ok = s.ok === true;
  const data = ok
    ? { lastError: null, lastFingerprint: typeof s.fingerprint === 'string' ? s.fingerprint.slice(0, 128) : null, lastNotAfter: typeof s.notAfter === 'string' ? new Date(s.notAfter) : null, lastInstalledAt: new Date() }
    : { lastError: typeof s.error === 'string' ? s.error.slice(0, 500) : 'failed' };
  if ((await prisma.agentDeployment.updateMany({ where: { id: s.deploymentId, consumerId }, data })).count !== 1) throw new DeploymentError('NOT_FOUND', 'deployment not found');
}
