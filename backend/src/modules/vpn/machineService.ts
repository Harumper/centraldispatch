// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * INTERNAL machine layer of the VPN module (F1): a machine is never managed on its own —
 * it is the hidden 1-1 detail of a remote backend (remoteBackendService). This service
 * prepares enrollments (address + cert + one-time command), revokes certificates, and
 * runs the presence detection that feeds the remote backends' reachability.
 */
import prisma from '../../config/database.js';
import { decrypt } from '../../utils/encryption.js';
import { signCert, certInfo } from './nebulaCert.js';
import { buildMachineConfig } from './machineConfig.js';
import { buildEnrollCommand } from './enrollCommand.js';
import { probeMachine } from './machineProbe.js';
import { parseCidr, allocateHostIp } from './cidr.js';
import vpnService from './vpnService.js';
import { MACHINE_GROUP, NODE_DURATION, publicPort } from './vpnConstants.js';

export type MachineErrorCode = 'VPN_NOT_READY' | 'NO_ENDPOINT' | 'RANGE_FULL';
export class MachineError extends Error {
  constructor(public code: MachineErrorCode) { super(code); }
}

export type Probe = (ip: string) => Promise<boolean>;

/** Reachability written on the remote backend for each VPN state (checkHost is blind to IPs). */
export const STATE_ERROR = {
  PENDING: 'VPN: waiting for the machine to join',
  UNREACHABLE: 'VPN: machine not reachable',
  REVOKED: 'VPN: access cut',
} as const;

export interface PreparedEnrollment {
  meshIp: string;
  certFingerprint: string;
  certExpiresAt: Date;
  /** One-time: carries the machine's private key. Never stored. */
  command: string;
}

class MachineService {
  /** Allocate the next VPN address and sign a cert — writes nothing (the caller persists). */
  async prepareEnrollment(name: string): Promise<PreparedEnrollment> {
    const vpn = await prisma.vpnSettings.findUnique({ where: { id: 'vpn' } });
    if (!vpn?.caCert || !vpn.caKeyEnc || !vpn.nodeAddress) throw new MachineError('VPN_NOT_READY');
    if (!vpn.publicHost) throw new MachineError('NO_ENDPOINT');
    const range = parseCidr(vpn.cidr)!;
    const cdIp = vpn.nodeAddress.split('/')[0];
    const used = (await prisma.meshNode.findMany({ select: { meshIp: true } })).map((m) => m.meshIp);
    const meshIp = allocateHostIp(range, [cdIp, ...used]);
    if (!meshIp) throw new MachineError('RANGE_FULL');
    const ca = { certPem: vpn.caCert, keyPem: decrypt(vpn.caKeyEnc)! };
    const signed = await signCert({ name, address: `${meshIp}/${range.prefix}`, groups: [MACHINE_GROUP], duration: NODE_DURATION, ca });
    const info = await certInfo(signed.certPem);
    const command = buildEnrollCommand({
      name, caCert: vpn.caCert, cert: signed.certPem, key: signed.keyPem,
      // Derived, never typed: the public host (settings) + the real public port (.env).
      config: buildMachineConfig({ lighthouseIp: cdIp, endpoint: `${vpn.publicHost}:${publicPort()}` }),
    });
    return { meshIp, certFingerprint: info.fingerprint, certExpiresAt: info.notAfter, command };
  }

  /** Blocklist the machine's cert and reload Nebula (its tunnel is torn down). Idempotent. */
  async revoke(meshNodeId: string): Promise<void> {
    const node = await prisma.meshNode.findUnique({ where: { id: meshNodeId } });
    if (!node || node.status === 'REVOKED') return;
    const vpn = await prisma.vpnSettings.findUnique({ where: { id: 'vpn' }, select: { blocklist: true } });
    const blocklist = [...new Set([...(vpn?.blocklist ?? []), node.certFingerprint])];
    await prisma.$transaction([
      prisma.vpnSettings.update({ where: { id: 'vpn' }, data: { blocklist } }),
      prisma.meshNode.update({ where: { id: meshNodeId }, data: { status: 'REVOKED', revokedAt: new Date() } }),
      prisma.backend.updateMany({ where: { meshNodeId }, data: { reachable: false, lastCheckedAt: new Date(), lastError: STATE_ERROR.REVOKED } }),
    ]);
    await vpnService.reload().catch((e) => console.error('[VPN] Revocation saved but Nebula not signalled:', (e as Error).message));
    console.log(`[VPN] Access cut for machine "${node.name}" (${node.meshIp}).`);
  }

  /** Probe machines and write the outcome on them AND on their remote backend. */
  async refresh(nodes: Array<{ id: string; meshIp: string; status: string }>, probe: Probe = probeMachine): Promise<string[]> {
    const now = new Date();
    const seen: string[] = [];
    await Promise.all(nodes.map(async (n) => {
      const alive = await probe(n.meshIp);
      if (alive) seen.push(n.id);
      await prisma.$transaction([
        ...(alive ? [prisma.meshNode.update({ where: { id: n.id }, data: { status: 'ACTIVE', lastSeenAt: now } })] : []),
        prisma.backend.updateMany({
          where: { meshNodeId: n.id },
          data: { reachable: alive, lastCheckedAt: now, lastError: alive ? null : n.status === 'PENDING' ? STATE_ERROR.PENDING : STATE_ERROR.UNREACHABLE },
        }),
      ]);
    }));
    return seen;
  }

  /** Background sweep over every non-revoked machine. */
  async sweep(probe: Probe = probeMachine): Promise<number> {
    const nodes = await prisma.meshNode.findMany({ where: { status: { in: ['PENDING', 'ACTIVE'] } }, select: { id: true, meshIp: true, status: true } });
    return (await this.refresh(nodes, probe)).length;
  }

  startSweep(intervalMs = 20_000): NodeJS.Timeout {
    const timer = setInterval(() => { this.sweep().catch((e) => console.error('[VPN] Presence sweep failed:', (e as Error).message)); }, intervalMs);
    timer.unref();
    return timer;
  }
}

export default new MachineService();
