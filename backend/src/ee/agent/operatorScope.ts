// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Lot T6a — who may manage a backend's cert agent, the « 1:1 » rule (JS, 1/11/2026). An agent acts on its backend's
 * HOST (a re-enrollment replaces its identity and receives every key pushed to it; a deployment writes there and restarts
 * a container / unit; a perimeter decides which domains' keys it may get): only an account the host is EXCLUSIVELY to may
 * manage it. Server-side, re-checked at EVERY request; nothing is stored (a grant change closes the management at once —
 * the agent and its deployments keep running, decision 3a).
 *
 * Access: an ADMIN and a GLOBAL operator (no scope) — every agent (decision 2); a SCOPED operator — the 1:1 rule below;
 * anyone else (viewer, client, scoped viewer) — nothing. A scoped operator manages the agent of backend B iff:
 *  1. it holds a FULL grant on B (PORT_SCOPED / LOCKED: it may use the host, not run things on it);
 *  2. no other account holds any grant on B;
 *  3. every service using B is EXCLUSIVELY in its perimeter (all its routes on its instances; a route-less one created by
 *     it) — no admin's or other perimeter's service on the host;
 *  4. the existing agent of B, if any, has its broker perimeter and its deployments on the operator's instances only;
 *  5. (a domain-level action) the domain is on its instances.
 * A refusal answers 404 like a missing id (no oracle). Pure rule here; the loader reads the database.
 */
import prisma from '../../config/database.js';
import { accessFor } from '../../middleware/roleAuth.js';
import { scopeFor, type Scope } from '../../utils/scope.js';
import type { SessionUser } from '../../types/api.js';

export type ExclusivityBlocker = 'NOT_FULL_GRANT' | 'SHARED_GRANT' | 'FOREIGN_SERVICE' | 'FOREIGN_AGENT_DOMAIN' | 'FOREIGN_DOMAIN';

export interface ExclusivityContext {
  userId: string;
  instanceIds: string[];
  backend: {
    grants: Array<{ userId: string; mode: string }>;
    /** Every service with a junction to the backend: its routes' instances, and its creator. */
    services: Array<{ createdById: string | null; routeInstanceIds: Array<string | null> }>;
  };
  /** The backend's agent, if any: the instances of its perimeter's and its deployments' domains. */
  agent?: { domainInstanceIds: Array<string | null> } | null;
  /** A domain-level action: the domain's instance. */
  domainInstanceId?: string | null;
}

const on = (ids: string[], id: string | null | undefined) => !!id && ids.includes(id);

/** Why this scoped operator may NOT manage the agent of this backend ([] = it may). Pure. */
export function exclusivityBlockers(ctx: ExclusivityContext): ExclusivityBlocker[] {
  const out: ExclusivityBlocker[] = [];
  const mine = ctx.backend.grants.find((g) => g.userId === ctx.userId);
  if (mine?.mode !== 'FULL') out.push('NOT_FULL_GRANT');
  if (ctx.backend.grants.some((g) => g.userId !== ctx.userId)) out.push('SHARED_GRANT');
  const exclusive = (s: ExclusivityContext['backend']['services'][number]) => (s.routeInstanceIds.length
    ? s.routeInstanceIds.every((i) => on(ctx.instanceIds, i))
    : s.createdById === ctx.userId);
  if (!ctx.backend.services.every(exclusive)) out.push('FOREIGN_SERVICE');
  if (ctx.agent && !ctx.agent.domainInstanceIds.every((i) => on(ctx.instanceIds, i))) out.push('FOREIGN_AGENT_DOMAIN');
  if (ctx.domainInstanceId !== undefined && !on(ctx.instanceIds, ctx.domainInstanceId)) out.push('FOREIGN_DOMAIN');
  return out;
}

/** Who is asking: every agent (admin, global operator), the 1:1 rule (scoped operator), or nothing. */
export type AgentAccess = { kind: 'all' } | { kind: 'scoped'; scope: Scope & { grantee: string } } | { kind: 'none' };

export async function agentAccess(req: object): Promise<AgentAccess> {
  const user = (req as { session?: { user?: SessionUser } }).session?.user;
  const { role } = await accessFor(req, user as SessionUser); // like adminOnly: the auth middleware ran before
  if (role === 'ADMIN') return { kind: 'all' };
  if (role !== 'OPERATOR') return { kind: 'none' };
  const scope = await scopeFor(req);
  if (!scope) return { kind: 'all' }; // a GLOBAL operator (decision 2)
  return scope.grantee ? { kind: 'scoped', scope: scope as Scope & { grantee: string } } : { kind: 'none' };
}

/** The rule's inputs for backend `backendId` (null: no such backend). */
export async function exclusivityContext(scope: Scope & { grantee: string }, backendId: string, domainId?: string): Promise<ExclusivityContext | null> {
  const backend = await prisma.backend.findUnique({
    where: { id: backendId },
    select: {
      accessGrants: { select: { userId: true, mode: true } },
      services: { select: { service: { select: { createdById: true, routes: { select: { domain: { select: { traefikId: true } } } } } } } },
      certAgent: { select: { domains: { select: { domain: { select: { traefikId: true } } } }, agentDeployments: { select: { domain: { select: { traefikId: true } } } } } },
    },
  });
  if (!backend) return null;
  const domain = domainId ? await prisma.domain.findUnique({ where: { id: domainId }, select: { traefikId: true } }) : undefined;
  const agent = backend.certAgent;
  return {
    userId: scope.grantee,
    instanceIds: scope.instanceIds,
    backend: {
      grants: backend.accessGrants,
      services: backend.services.map(({ service }) => ({ createdById: service.createdById, routeInstanceIds: service.routes.map((r) => r.domain.traefikId) })),
    },
    agent: agent ? { domainInstanceIds: [...agent.domains, ...agent.agentDeployments].map((d) => d.domain.traefikId) } : null,
    ...(domainId ? { domainInstanceId: domain?.traefikId ?? null } : {}),
  };
}

/** May the request manage the agent of `backendId` (and, a domain-level action, touch `domainId`)? */
export async function mayManageAgent(req: object, backendId: string, domainId?: string): Promise<boolean> {
  const access = await agentAccess(req);
  if (access.kind === 'all') return true;
  if (access.kind === 'none') return false;
  const ctx = await exclusivityContext(access.scope, backendId, domainId);
  return !!ctx && exclusivityBlockers(ctx).length === 0;
}
