// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Remote backends (F1): the ONE concept the user manages. A remote backend is a Backend
 * whose host is the VPN address of its machine — an internal 1-1 MeshNode (cert, state,
 * address). Enrollment creates both at once (pending), the presence detection feeds the
 * backend's reachability, "cut access" revokes without deleting, deletion revokes first.
 * The core Backend model, its services and the Traefik generation stay untouched.
 */
import prisma from '../../config/database.js';
import { checkTcpConnection } from '../../routes/services/healthCheck.js';
import machineService, { STATE_ERROR, type Probe } from './machineService.js';
import { probeMachine } from './machineProbe.js';
import enrollSessions, { type EnrollWindow } from './enrollSession.js';
import { buildEnrollCommand, buildInstallScript } from './enrollCommand.js';
import throwaway, { type ThrowawayView } from './throwawayService.js';

export type RemoteErrorCode = 'NOT_FOUND' | 'NOT_REMOTE' | 'NAME_TAKEN' | 'HAS_SERVICES' | 'NOT_PENDING';
export class RemoteBackendError extends Error {
  constructor(public code: RemoteErrorCode, public services?: Array<{ id: string; name: string; archived: boolean }>) { super(code); }
}

export type VpnState = 'PENDING' | 'ACTIVE' | 'REVOKED';
export interface RemoteState {
  backendId: string;
  state: VpnState;
  meshIp: string;
  lastSeenAt: Date | null;
  certExpiresAt: Date | null;
  revokedAt: Date | null;
  /** Latest just-in-time enrollment window (null = none opened). */
  enrollment: EnrollWindow | null;
  /** Latest throwaway-identity enrollment session (v2; null = none). */
  throwaway: ThrowawayView | null;
}

/** What the wizard shows: the short command, the exact script the link serves, the window end. */
export interface Enrollment { command: string; script: string; expiresAt: Date }

export type PortCheck = (host: string, port: number) => Promise<{ online: boolean; responseTime: number | null }>;
const defaultPortCheck: PortCheck = async (host, port) => (await checkTcpConnection(host, port)) as { online: boolean; responseTime: number | null };

async function remoteOf(backendId: string) {
  const backend = await prisma.backend.findUnique({ where: { id: backendId }, include: { meshNode: true } });
  if (!backend) throw new RemoteBackendError('NOT_FOUND');
  if (!backend.meshNode) throw new RemoteBackendError('NOT_REMOTE');
  return { backend, node: backend.meshNode };
}

type NodeRow = { id: string; name: string; status: VpnState; meshIp: string; lastSeenAt: Date | null; certExpiresAt: Date | null; revokedAt: Date | null };
const toState = async (backendId: string, n: NodeRow): Promise<RemoteState> =>
  ({ backendId, state: n.status, meshIp: n.meshIp, lastSeenAt: n.lastSeenAt, certExpiresAt: n.certExpiresAt, revokedAt: n.revokedAt,
    enrollment: await enrollSessions.latest(n.id), throwaway: await throwaway.latest(n.id) });

async function openWindow(node: { id: string; name: string }, baseUrl: string): Promise<Enrollment> {
  const { token, expiresAt } = await enrollSessions.open(node.id, baseUrl);
  return { command: buildEnrollCommand(baseUrl, token), script: buildInstallScript({ name: node.name, baseUrl, token }), expiresAt };
}

class RemoteBackendService {
  /** Enroll: address, then MeshNode AND Backend together (pending), then a just-in-time window (design A) unless throwaway (v2). */
  async enroll({ name, description, tags, enrollment = 'link' }: { name: string; description?: string | null; tags?: string[]; enrollment?: 'link' | 'throwaway' }, baseUrl: string) {
    if (await prisma.backend.findUnique({ where: { name }, select: { id: true } })) throw new RemoteBackendError('NAME_TAKEN');
    if (await prisma.meshNode.findUnique({ where: { name }, select: { id: true } })) throw new RemoteBackendError('NAME_TAKEN');
    const meshIp = await machineService.allocate();
    const { backend, node } = await prisma.$transaction(async (tx) => {
      const node = await tx.meshNode.create({ data: { name, meshIp } });
      const backend = await tx.backend.create({
        data: { name, host: meshIp, meshNodeId: node.id, description: description || null, tags: tags ?? [],
          reachable: false, lastError: STATE_ERROR.PENDING },
      });
      return { backend, node };
    });
    console.log(`[VPN] Remote backend "${name}" enrolled at ${meshIp} (pending${enrollment === 'link' ? ', enrollment window open' : ''}).`);
    return { backend, enrollment: enrollment === 'link' ? await openWindow(node, baseUrl) : null };
  }

  /** Relaunch: a new window for a machine that has not joined yet (the previous link stops working). */
  async relaunch(backendId: string, baseUrl: string): Promise<Enrollment> {
    const { node } = await remoteOf(backendId);
    if (node.status !== 'PENDING') throw new RemoteBackendError('NOT_PENDING');
    return openWindow(node, baseUrl);
  }

  async state(backendId: string): Promise<RemoteState> {
    const { node } = await remoteOf(backendId);
    return toState(backendId, node);
  }

  /** Probe its machine now (the wizard polls this while it waits for the join). */
  async check(backendId: string, probe: Probe = probeMachine): Promise<RemoteState> {
    const { node } = await remoteOf(backendId);
    if (node.status !== 'REVOKED') await machineService.refresh([node], probe);
    return this.state(backendId);
  }

  /** « Joined » + « the service port answers on its VPN address » (spike: CD↔machine is always direct). */
  async test(backendId: string, port: number, check: PortCheck = defaultPortCheck) {
    const { node } = await remoteOf(backendId);
    const joined = node.status === 'ACTIVE';
    const result = joined ? await check(node.meshIp, port) : { online: false, responseTime: null };
    return { state: node.status as VpnState, joined, port: { number: port, responds: result.online, responseTimeMs: result.responseTime }, reachable: joined && result.online };
  }

  /** Emergency: revoke the cert, KEEP the backend (marked access cut; its services fail visibly). */
  async cut(backendId: string): Promise<RemoteState> {
    const { node } = await remoteOf(backendId);
    await machineService.revoke(node.id);
    return this.state(backendId);
  }

  /** Delete: revoke FIRST, then remove the backend and its machine. Refused while services use it. */
  async remove(backendId: string): Promise<void> {
    const { backend, node } = await remoteOf(backendId);
    // An archived (soft-deleted) service still holds its junction until it is purged: say so.
    const services = await prisma.serviceBackend.findMany({ where: { backendId }, include: { service: { select: { id: true, name: true, archivedAt: true } } } });
    if (services.length) throw new RemoteBackendError('HAS_SERVICES', services.map((j) => ({ id: j.service.id, name: `${j.service.name} (:${j.port})`, archived: !!j.service.archivedAt })));
    await machineService.revoke(node.id);
    await prisma.$transaction([prisma.backend.delete({ where: { id: backend.id } }), prisma.meshNode.delete({ where: { id: node.id } })]);
    console.log(`[VPN] Remote backend "${backend.name}" deleted (cert revoked).`);
  }
}

export default new RemoteBackendService();
