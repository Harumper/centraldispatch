// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * INTERNAL machine layer of the VPN module (F1): a machine is never managed on its own —
 * it is the hidden 1-1 detail of a remote backend (remoteBackendService). This service
 * reserves addresses, signs a machine's cert when it fetches it (JIT), revokes certificates, and
 * runs the presence detection that feeds the remote backends' reachability.
 */
import prisma from '../../config/database.js';
import { decrypt } from '../../utils/encryption.js';
import { signCert, certInfo } from './nebulaCert.js';
import { buildMachineConfig } from './machineConfig.js';
import type { MachineFiles } from './enrollCommand.js';
import { probeMachine } from './machineProbe.js';
import { parseCidr, allocateHostIp, pendingPoolIps } from './cidr.js';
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

interface NodeForBundle { id: string; name: string; meshIp: string; certFingerprint: string | null }

class MachineService {
  private async readyVpn() {
    const vpn = await prisma.vpnSettings.findUnique({ where: { id: 'vpn' } });
    if (!vpn?.caCert || !vpn.caKeyEnc || !vpn.nodeAddress) throw new MachineError('VPN_NOT_READY');
    if (!vpn.publicHost) throw new MachineError('NO_ENDPOINT');
    return { ...vpn, caCert: vpn.caCert, caKeyEnc: vpn.caKeyEnc, nodeAddress: vpn.nodeAddress, publicHost: vpn.publicHost };
  }

  /** Reserve the next VPN address — no cert yet: it is signed when the machine fetches it. */
  async allocate(): Promise<string> {
    const vpn = await this.readyVpn();
    const range = parseCidr(vpn.cidr)!;
    const used = (await prisma.meshNode.findMany({ select: { meshIp: true } })).map((m) => m.meshIp);
    // the pending pool is reserved for throwaway identities (never a real machine's address)
    const meshIp = allocateHostIp(range, [vpn.nodeAddress.split('/')[0], ...used, ...pendingPoolIps(range)]);
    if (!meshIp) throw new MachineError('RANGE_FULL');
    return meshIp;
  }

  /**
   * Sign the machine's cert at fetch time and return its files (served once, never stored).
   * A previously fetched cert of the same machine (relaunch) is blocklisted: one live cert per machine.
   */
  async issueBundle(node: NodeForBundle): Promise<MachineFiles> {
    const vpn = await this.readyVpn();
    const range = parseCidr(vpn.cidr)!;
    const cdIp = vpn.nodeAddress.split('/')[0];
    const ca = { certPem: vpn.caCert, keyPem: decrypt(vpn.caKeyEnc)! };
    const signed = await signCert({ name: node.name, address: `${node.meshIp}/${range.prefix}`, groups: [MACHINE_GROUP], duration: NODE_DURATION, ca });
    const info = await certInfo(signed.certPem);
    const blocklist = node.certFingerprint ? [...new Set([...(vpn.blocklist ?? []), node.certFingerprint])] : null;
    await prisma.$transaction([
      prisma.meshNode.update({ where: { id: node.id }, data: { certFingerprint: info.fingerprint, certExpiresAt: info.notAfter } }),
      ...(blocklist ? [prisma.vpnSettings.update({ where: { id: 'vpn' }, data: { blocklist } })] : []),
    ]);
    if (blocklist) await vpnService.reload().catch((e) => console.error('[VPN] Previous cert blocklisted but Nebula not signalled:', (e as Error).message));
    return {
      caCert: vpn.caCert, cert: signed.certPem, key: signed.keyPem,
      // Derived, never typed: the public host (settings) + the real public port (.env).
      config: buildMachineConfig({ lighthouseIp: cdIp, endpoint: `${vpn.publicHost}:${publicPort()}` }),
    };
  }

  /** Blocklist the machine's cert and reload Nebula (its tunnel is torn down). Idempotent. */
  async revoke(meshNodeId: string): Promise<void> {
    const node = await prisma.meshNode.findUnique({ where: { id: meshNodeId } });
    if (!node || node.status === 'REVOKED') return;
    const vpn = await prisma.vpnSettings.findUnique({ where: { id: 'vpn' }, select: { blocklist: true } });
    // A machine that never fetched its cert has nothing to blocklist (its window is dropped with it).
    const blocklist = [...new Set([...(vpn?.blocklist ?? []), ...(node.certFingerprint ? [node.certFingerprint] : [])])];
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
