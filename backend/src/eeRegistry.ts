// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Open-core boundary. The core never imports ee/ by name: the Pro modules
 * (ee/<name>/<name>Module.js, commercial license) are loaded here, optionally — in the core
 * edition the directory is absent and loading yields null, never an import error. The
 * delegation module also registers the hooks the core calls on a CLIENT request; without
 * it, a CLIENT is refused everywhere (middleware/clientGate.ts) and every hook fails closed.
 */
import type { Request, RequestHandler, Router } from 'express';
import type { Scope } from './utils/scope.js';
import type { SessionUser } from './types/api.js';

export type EeModuleName = 'vpn' | 'delegation' | 'masterHa';
export interface Mount { prefix: string; router: Router }
type Row = Record<string, unknown>;

/** What a CLIENT gets back from a scoped read (ee/delegation/scopeRedact.ts). Method syntax: rows may be narrower. */
export interface ClientViews {
  redactDeep<T>(value: T): T;
  clientInstanceList(rows: Row[], scope: Scope): Promise<unknown[]>;
  clientInstance(row: Row, scope: Scope): unknown;
  clientServices(req: Request, scope: Scope, rows: Row[]): Promise<unknown[]>;
  clientRoutes(req: Request, scope: Scope, rows: Row[]): Promise<unknown[]>;
}

export interface DelegationHooks {
  /** The allow-list gate for a CLIENT session (fail-closed). */
  gate: RequestHandler;
  /** Instances granted to a CLIENT account. */
  grantedInstances(user: SessionUser): Promise<string[]>;
  views: ClientViews;
  /** A CLIENT's ACME log lines for one of its domains (strictly filtered). */
  clientAcmeLogs(domainId: string, scope: Scope): Promise<unknown>;
}

/**
 * Master HA, one machine (ee/masterHa, lot 3): the touch points the core calls. Without the module
 * (core edition) every one falls back to the single Master: ports kept, static untouched, no
 * replica, the usual swap.
 */
export interface MasterHaHooks {
  /** A Master behind the edge publishes no public host port (`haFronted`). */
  withHaPorts<T extends { role: string }>(instance: T, settings: unknown): T & { haFronted?: boolean };
  /** Replicas' static config: /ping + PROXY protocol trusting the edge subnet only. */
  applyHaStatic<T extends object>(config: T, instance: { role: string; httpPort: number; httpsPort: number; entryPoints?: Array<{ name: string; port: number; transport: string }> | null }, settings: unknown): T;
  /** Is `name` one of `master`'s replicas (they ride along with it on a cd-ctrl)? */
  isReplicaOf(master: string, name: string): boolean;
  reconcile(master: { id: string; containerName: string }): Promise<void>;
  /** Lot C4: an interrupted recreate left the Master renamed `-rollback` — restored even when the Master container is gone. */
  repairMaster?(master: string): Promise<string[]>;
  attachReplicas(network: string, master: string): Promise<void>;
  detachReplicas(network: string, master: string): Promise<void>;
  teardown(master: string): Promise<void>;
  /** Rolling recreate over the replicas; `swap` = the single recreate of the Master container. */
  haSwap(instance: { role: string; containerName: string }, emit: (step: string, status: 'in_progress' | 'done' | 'error', message: string) => void, swap: () => Promise<void>): Promise<void>;
}

/**
 * Certificate broker (ee/delegation, lot 5): the machine identity a Dispatcher terminating TLS uses
 * to get DNS-01 certificates through CD. Without the module, such a Dispatcher issues over HTTP-01.
 */
export interface CertBrokerHooks {
  /** Ensure the Dispatcher's consumer (perimeter = `domainIds`) and return its lego httpreq env. */
  dispatcherEnv(instance: { id: string; containerName: string }, domainIds: string[], endpoint: string): Promise<string[]>;
  /** Lot C2: the Dispatcher's broker identity, for drift and status — never its secret (a hash of it). */
  identityState?(instanceId: string): Promise<BrokerIdentityState>;
}

/** Lot C2: `none` = no identity yet; `unreadable` = its secret can no longer be decrypted (ENCRYPTION_KEY changed) — it is rotated at the next build. */
export interface BrokerIdentityState {
  state: 'none' | 'ok' | 'revoked' | 'unreadable';
  secretHash: string | null;
  lastAuthFailureAt: Date | null;
  lastAuthFailure: string | null;
}

/** Backend cert agents (lot 6b) — kept as an inert seam since the agent's removal (lots 3-4): no module registers it, certAgentHooks() is null. */
export interface CertAgentHooks {
  certificateStored(consumerId: string): Promise<void>;
}

export interface ModuleExports {
  router: Router;
  /** Mounted under the module prefix, WITHOUT session auth, before its router. */
  publicRoutes?: Mount[];
  /** Session-authenticated routes the module adds under core prefixes (absolute prefix). */
  protectedMounts?: Mount[];
  startBackground?: () => void;
  delegation?: DelegationHooks;
  masterHa?: MasterHaHooks;
  certBroker?: CertBrokerHooks;
  certAgent?: CertAgentHooks;
}

const loaded = new Set<EeModuleName>();
let delegation: DelegationHooks | null = null;
let masterHa: MasterHaHooks | null = null;
let certBroker: CertBrokerHooks | null = null;
let certAgent: CertAgentHooks | null = null;

/** Load a Pro module; null when it is not part of this edition (ee/ absent). */
export async function loadEeModule(name: EeModuleName): Promise<ModuleExports | null> {
  const spec = `./ee/${name}/${name}Module.js`; // not a literal: the core edition compiles without ee/
  try {
    const mod = (await import(spec)) as ModuleExports;
    loaded.add(name);
    if (mod.delegation) delegation = mod.delegation;
    if (mod.masterHa) masterHa = mod.masterHa;
    if (mod.certBroker) certBroker = mod.certBroker;
    if (mod.certAgent) certAgent = mod.certAgent;
    return mod;
  } catch (error) {
    const e = error as { code?: string; message?: string };
    const missing = e.code === 'ERR_MODULE_NOT_FOUND' || e.code === 'MODULE_NOT_FOUND' || /Could not locate module|Cannot find module/.test(String(e.message)); // the last: Jest's resolver
    if (missing && String(e.message).includes(`ee/${name}/`)) return null;
    throw error;
  }
}

export const isEeLoaded = (name: EeModuleName): boolean => loaded.has(name);
export const delegationHooks = (): DelegationHooks | null => delegation;
/** Master HA hooks; null in the core edition (single Master). */
export const masterHaHooks = (): MasterHaHooks | null => masterHa;
/** Tests (and only tests) wire the Master HA hooks without going through loadEeModule. */
export function registerMasterHaHooks(hooks: MasterHaHooks | null): void {
  masterHa = hooks;
  if (hooks) loaded.add('masterHa'); else loaded.delete('masterHa');
}

/** Cert broker hooks; null in the core edition (a terminating Dispatcher uses HTTP-01). */
export const certBrokerHooks = (): CertBrokerHooks | null => certBroker;
/** Tests (and only tests) wire the cert broker hooks without going through loadEeModule. */
export function registerCertBrokerHooks(hooks: CertBrokerHooks | null): void { certBroker = hooks; }

/** Backend cert agent hooks; null in the core edition (no agent). */
export const certAgentHooks = (): CertAgentHooks | null => certAgent;
export function registerCertAgentHooks(hooks: CertAgentHooks | null): void { certAgent = hooks; }

/** Tests (and only tests) wire the delegation hooks without going through loadEeModule. */
export function registerDelegationHooks(hooks: DelegationHooks | null): void {
  delegation = hooks;
  if (hooks) loaded.add('delegation'); else loaded.delete('delegation');
}

const NOTHING: ClientViews = {
  redactDeep: <T>() => null as T,
  clientInstanceList: async () => [],
  clientInstance: () => null,
  clientServices: async () => [],
  clientRoutes: async () => [],
};

/** Client views; without the delegation module, a scoped read returns nothing (fail-closed). */
export const clientViews = (): ClientViews => delegation?.views ?? NOTHING;
