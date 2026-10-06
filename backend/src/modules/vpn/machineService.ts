// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Machines outside the local network (L2): enroll (one command, key shown once), list,
 * detect when they join (pending → active), revoke (blocklist + SIGHUP), purge history.
 */
import prisma from '../../config/database.js';
import { decrypt } from '../../utils/encryption.js';
import { signCert, certInfo } from './nebulaCert.js';
import { buildMachineConfig } from './machineConfig.js';
import { buildEnrollCommand, UNINSTALL_COMMAND } from './enrollCommand.js';
import { probeMachine } from './machineProbe.js';
import { parseCidr, allocateHostIp } from './cidr.js';
import vpnService from './vpnService.js';
import { MACHINE_GROUP, NODE_DURATION } from './vpnConstants.js';

export type MachineErrorCode = 'VPN_NOT_READY' | 'NO_ENDPOINT' | 'NAME_TAKEN' | 'RANGE_FULL' | 'NOT_FOUND' | 'NOT_REVOKED' | 'HAS_BACKENDS';
export class MachineError extends Error {
  constructor(public code: MachineErrorCode, public backends?: Array<{ id: string; name: string }>) { super(code); }
}

/** Everything about a machine that may leave the API (never a key, never the command again). */
const PUBLIC = {
  id: true, name: true, meshIp: true, status: true, certFingerprint: true, certExpiresAt: true,
  platform: true, lastSeenAt: true, revokedAt: true, createdAt: true,
  _count: { select: { backends: true } },
} as const;

export type Probe = (ip: string) => Promise<boolean>;

class MachineService {
  list() {
    return prisma.meshNode.findMany({ select: PUBLIC, orderBy: [{ status: 'asc' }, { name: 'asc' }] });
  }

  async enroll({ name }: { name: string }) {
    const vpn = await prisma.vpnSettings.findUnique({ where: { id: 'vpn' } });
    if (!vpn?.caCert || !vpn.caKeyEnc || !vpn.nodeAddress) throw new MachineError('VPN_NOT_READY');
    if (!vpn.publicEndpoint) throw new MachineError('NO_ENDPOINT');
    if (await prisma.meshNode.findUnique({ where: { name } })) throw new MachineError('NAME_TAKEN');
    const range = parseCidr(vpn.cidr)!;
    const cdIp = vpn.nodeAddress.split('/')[0];
    const used = (await prisma.meshNode.findMany({ select: { meshIp: true } })).map((m) => m.meshIp);
    const ip = allocateHostIp(range, [cdIp, ...used]);
    if (!ip) throw new MachineError('RANGE_FULL');
    const ca = { certPem: vpn.caCert, keyPem: decrypt(vpn.caKeyEnc)! };
    const signed = await signCert({ name, address: `${ip}/${range.prefix}`, groups: [MACHINE_GROUP], duration: NODE_DURATION, ca });
    const info = await certInfo(signed.certPem);
    const machine = await prisma.meshNode.create({
      data: { name, meshIp: ip, certFingerprint: info.fingerprint, certExpiresAt: info.notAfter },
      select: PUBLIC,
    });
    const command = buildEnrollCommand({
      name, caCert: vpn.caCert, cert: signed.certPem, key: signed.keyPem,
      config: buildMachineConfig({ lighthouseIp: cdIp, endpoint: vpn.publicEndpoint }),
    });
    console.log(`[VPN] Machine "${name}" enrolled at ${ip} (pending).`);
    return { machine, command };
  }

  async revoke(id: string) {
    const node = await prisma.meshNode.findUnique({ where: { id } });
    if (!node) throw new MachineError('NOT_FOUND');
    if (node.status !== 'REVOKED') {
      const vpn = await prisma.vpnSettings.findUnique({ where: { id: 'vpn' }, select: { blocklist: true } });
      const blocklist = [...new Set([...(vpn?.blocklist ?? []), node.certFingerprint])];
      await prisma.$transaction([
        prisma.vpnSettings.update({ where: { id: 'vpn' }, data: { blocklist } }),
        prisma.meshNode.update({ where: { id }, data: { status: 'REVOKED', revokedAt: new Date() } }),
      ]);
      // Rewrites the CD node config with the blocklist and sends SIGHUP: its tunnel is torn down.
      await vpnService.reload().catch((e) => console.error('[VPN] Revocation saved but Nebula not signalled:', (e as Error).message));
      console.log(`[VPN] Machine "${node.name}" (${node.meshIp}) revoked.`);
    }
    const machine = await prisma.meshNode.findUnique({ where: { id }, select: PUBLIC });
    return { machine, uninstallCommand: UNINSTALL_COMMAND };
  }

  /** Purge a REVOKED machine from the list (frees its name and IP; its cert stays blocklisted). */
  async remove(id: string) {
    const node = await prisma.meshNode.findUnique({ where: { id } });
    if (!node) throw new MachineError('NOT_FOUND');
    if (node.status !== 'REVOKED') throw new MachineError('NOT_REVOKED');
    // Backend → machine is Restrict: say which backends block the purge instead of a raw FK error.
    const backends = await prisma.backend.findMany({ where: { meshNodeId: id }, select: { id: true, name: true } });
    if (backends.length) throw new MachineError('HAS_BACKENDS', backends);
    await prisma.meshNode.delete({ where: { id } });
  }

  /** Probe one machine now (the enrollment page polls this while it waits). */
  async check(id: string, probe: Probe = probeMachine) {
    const node = await prisma.meshNode.findUnique({ where: { id } });
    if (!node) throw new MachineError('NOT_FOUND');
    if (node.status !== 'REVOKED' && await probe(node.meshIp)) {
      await prisma.meshNode.update({ where: { id }, data: { status: 'ACTIVE', lastSeenAt: new Date() } });
    }
    return prisma.meshNode.findUnique({ where: { id }, select: PUBLIC });
  }

  /** Background sweep: pending machines become active when seen; active ones refresh lastSeenAt. */
  async sweep(probe: Probe = probeMachine): Promise<number> {
    const nodes = await prisma.meshNode.findMany({ where: { status: { in: ['PENDING', 'ACTIVE'] } }, select: { id: true, meshIp: true } });
    const seen = (await Promise.all(nodes.map(async (n) => ((await probe(n.meshIp)) ? n.id : null)))).filter((x): x is string => !!x);
    if (seen.length) await prisma.meshNode.updateMany({ where: { id: { in: seen } }, data: { status: 'ACTIVE', lastSeenAt: new Date() } });
    return seen.length;
  }

  startSweep(intervalMs = 20_000): NodeJS.Timeout {
    const timer = setInterval(() => { this.sweep().catch((e) => console.error('[VPN] Machine sweep failed:', (e as Error).message)); }, intervalMs);
    timer.unref();
    return timer;
  }
}

export default new MachineService();
