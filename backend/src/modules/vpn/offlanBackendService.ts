// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Off-LAN backends (L3): a Backend whose host is the VPN address of an enrolled machine.
 * The core (Backend model, ServiceBackend, Traefik generation, health checks) is untouched:
 * this module only CREATES such backends and tests them first. One backend per machine —
 * a backend is a host in CentralDispatch; services attach to it on their own ports.
 */
import prisma from '../../config/database.js';
import { checkTcpConnection } from '../../routes/services/healthCheck.js';

export type OffLanErrorCode = 'MACHINE_NOT_FOUND' | 'MACHINE_REVOKED' | 'MACHINE_NOT_ACTIVE' | 'BACKEND_EXISTS' | 'NAME_TAKEN';
export class OffLanError extends Error {
  constructor(public code: OffLanErrorCode, public backendId?: string) { super(code); }
}

export interface ConnectivityResult {
  machine: { name: string; meshIp: string; status: string; joined: boolean };
  port: { number: number; responds: boolean; responseTimeMs: number | null };
  /** Both checks pass: the backend is reachable through the VPN. */
  reachable: boolean;
}

export type PortCheck = (host: string, port: number) => Promise<{ online: boolean; responseTime: number | null }>;
const defaultPortCheck: PortCheck = async (host, port) => (await checkTcpConnection(host, port)) as { online: boolean; responseTime: number | null };

async function machineOf(meshNodeId: string) {
  const node = await prisma.meshNode.findUnique({ where: { id: meshNodeId } });
  if (!node) throw new OffLanError('MACHINE_NOT_FOUND');
  if (node.status === 'REVOKED') throw new OffLanError('MACHINE_REVOKED');
  return node;
}

class OffLanBackendService {
  /** « The machine has joined » + « the port answers on its VPN address » (spike: CD↔machine is always direct). */
  async test({ meshNodeId, port }: { meshNodeId: string; port: number }, check: PortCheck = defaultPortCheck): Promise<ConnectivityResult> {
    const node = await machineOf(meshNodeId);
    const joined = node.status === 'ACTIVE';
    const result = joined ? await check(node.meshIp, port) : { online: false, responseTime: null };
    return {
      machine: { name: node.name, meshIp: node.meshIp, status: node.status, joined },
      port: { number: port, responds: result.online, responseTimeMs: result.responseTime },
      reachable: joined && result.online,
    };
  }

  /** Create the backend: host = the machine's VPN IP (never typed), meshNodeId set. */
  async create({ meshNodeId, name, description, tags }: { meshNodeId: string; name: string; description?: string | null; tags?: string[] }) {
    const node = await machineOf(meshNodeId);
    if (node.status !== 'ACTIVE') throw new OffLanError('MACHINE_NOT_ACTIVE');
    const existing = await prisma.backend.findUnique({ where: { host: node.meshIp }, select: { id: true } });
    if (existing) throw new OffLanError('BACKEND_EXISTS', existing.id);
    if (await prisma.backend.findUnique({ where: { name }, select: { id: true } })) throw new OffLanError('NAME_TAKEN');
    const backend = await prisma.backend.create({
      data: { name, host: node.meshIp, meshNodeId: node.id, description: description || null, tags: tags ?? [] },
    });
    console.log(`[VPN] Off-LAN backend "${name}" created on machine "${node.name}" (${node.meshIp}).`);
    return backend;
  }
}

export default new OffLanBackendService();
