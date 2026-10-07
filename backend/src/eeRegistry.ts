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

export type EeModuleName = 'vpn' | 'delegation';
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

export interface ModuleExports {
  router: Router;
  /** Mounted under the module prefix, WITHOUT session auth, before its router. */
  publicRoutes?: Mount[];
  /** Session-authenticated routes the module adds under core prefixes (absolute prefix). */
  protectedMounts?: Mount[];
  startBackground?: () => void;
  delegation?: DelegationHooks;
}

const loaded = new Set<EeModuleName>();
let delegation: DelegationHooks | null = null;

/** Load a Pro module; null when it is not part of this edition (ee/ absent). */
export async function loadEeModule(name: EeModuleName): Promise<ModuleExports | null> {
  const spec = `./ee/${name}/${name}Module.js`; // not a literal: the core edition compiles without ee/
  try {
    const mod = (await import(spec)) as ModuleExports;
    loaded.add(name);
    if (mod.delegation) delegation = mod.delegation;
    return mod;
  } catch (error) {
    const e = error as { code?: string; message?: string };
    if ((e.code === 'ERR_MODULE_NOT_FOUND' || e.code === 'MODULE_NOT_FOUND') && String(e.message).includes(`ee/${name}/`)) return null;
    throw error;
  }
}

export const isEeLoaded = (name: EeModuleName): boolean => loaded.has(name);
export const delegationHooks = (): DelegationHooks | null => delegation;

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
