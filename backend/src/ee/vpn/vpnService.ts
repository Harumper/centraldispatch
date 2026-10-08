// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * VPN socle (L1): the Nebula CA and the CD node (lighthouse + relay). CD generates the CA
 * on first activation, signs its own node, writes the files into the volume shared with
 * the Nebula container, then signals it. Private keys are stored encrypted and only
 * leave the process as files for Nebula (0600).
 */
import { promises as fs } from 'fs';
import path from 'path';
import prisma from '../../config/database.js';
import { encrypt, decrypt } from '../../utils/encryption.js';
import { createCa, signCert, certInfo, type KeyPair } from './nebulaCert.js';
import { buildCdNodeConfig } from './nebulaConfig.js';
import { applyConfig, containerState, type ContainerState } from './vpnContainer.js';
import { readHostRoutes } from './hostRoutes.js';
import { parseCidr, formatCidr, cdNodeAddress, overlaps, pendingPool, intToIp } from './cidr.js';
import { runPreflight, type PreflightResult } from './preflight.js';
import { suggestPublicHost, type ZoneSource } from './endpointZone.js';
import { VPN_CONFIG_DIR, DEFAULT_VPN_CIDR, CA_NAME, CA_DURATION, CD_NODE_NAME, CD_NODE_GROUP, NODE_DURATION, NEBULA_INTERFACE, ENROLL_PORT, ENROLL_RELAY_FILE, listenPort, publicPort } from './vpnConstants.js';

const ID = 'vpn';

export interface VpnView {
  cidr: string;
  /** The public NAME the machines dial (settings); the port is infra, below. */
  publicHost: string | null;
  /** A DEDICATED vpn.<zone> name on this server's own zone (E1) — to create, never an existing DynHost. */
  suggestedHost: string | null;
  suggestionSource: ZoneSource | null;
  /** Other zones CD knows, as vpn.<zone> (when the guess is ambiguous). */
  hostAlternatives: string[];
  initialized: boolean;
  caExpiresAt: Date | null;
  nodeAddress: string | null;
  nodeExpiresAt: Date | null;
  /** VPN_LISTEN_PORT (.env): the UDP port the CD node listens on. */
  listenPort: number;
  /** VPN_PUBLIC_PORT (.env, default = listen): the port the machines dial. */
  publicPort: number;
  container: ContainerState;
  /** The host routing table shows nebula1 carrying the range (null = table not mounted). */
  interfaceUp: boolean | null;
  /** Remote backends (their machine's cert carries an address of the range). */
  remoteBackendCount: number;
  /** The range is frozen once a remote backend exists. */
  rangeLocked: boolean;
}

export class VpnSaveError extends Error {
  constructor(public code: 'INVALID_RANGE' | 'RANGE_LOCKED', public preflight?: PreflightResult) { super(code); }
}

function remoteBackendCount(): Promise<number> {
  return prisma.backend.count({ where: { meshNodeId: { not: null } } });
}

async function row() {
  return prisma.vpnSettings.upsert({ where: { id: ID }, update: {}, create: { id: ID, cidr: DEFAULT_VPN_CIDR } });
}


async function interfaceUp(cidr: string): Promise<boolean | null> {
  const routes = await readHostRoutes();
  const range = parseCidr(cidr);
  if (!routes || !range) return null;
  return routes.some((r) => r.iface === NEBULA_INTERFACE && overlaps(r.cidr, range));
}

/** The phase-2 relay's config (enrollRelay.ts): listen on the CD node's VPN address, accept the pending pool only. */
function relayConfig(cidr: string): string {
  const range = parseCidr(cidr)!;
  const pool = pendingPool(range);
  return `${JSON.stringify({ listenIp: intToIp(range.network + 1), port: ENROLL_PORT, pendingFirst: intToIp(pool.first), pendingLast: intToIp(pool.last) })}\n`;
}

/** Write the CD node's files (only those whose content differs); returns the names written. */
async function writeNodeFiles(caCert: string, node: KeyPair, blocklist: string[], cidr: string): Promise<string[]> {
  await fs.mkdir(VPN_CONFIG_DIR, { recursive: true });
  const files: Array<[string, string, number]> = [
    ['ca.crt', caCert, 0o644], ['node.crt', node.certPem, 0o644], ['node.key', node.keyPem, 0o600],
    ['config.yml', buildCdNodeConfig({ blocklist }), 0o644], [ENROLL_RELAY_FILE, relayConfig(cidr), 0o644],
  ];
  const written: string[] = [];
  for (const [f, data, mode] of files) {
    const target = path.join(VPN_CONFIG_DIR, f);
    if ((await fs.readFile(target, 'utf8').catch(() => null)) === data) continue;
    await fs.writeFile(target, data, { mode });
    written.push(f);
  }
  return written;
}

class VpnService {
  async getView(hostHint?: string | null): Promise<VpnView> {
    const r = await row();
    const [container, up, suggested, remoteCount] = await Promise.all([
      containerState().catch(() => 'absent' as const), interfaceUp(r.cidr), suggestPublicHost(hostHint), remoteBackendCount(),
    ]);
    return {
      cidr: r.cidr, publicHost: r.publicHost, suggestedHost: suggested?.host ?? null, suggestionSource: suggested?.source ?? null,
      hostAlternatives: suggested?.alternatives.filter((a) => a !== suggested.host) ?? [], initialized: !!(r.caCert && r.nodeCert),
      caExpiresAt: r.caExpiresAt, nodeAddress: r.nodeAddress, nodeExpiresAt: r.nodeExpiresAt,
      listenPort: listenPort(), publicPort: publicPort(), container, interfaceUp: up, remoteBackendCount: remoteCount, rangeLocked: remoteCount > 0,
    };
  }

  preflight(cidr: string): Promise<PreflightResult> {
    return runPreflight(cidr);
  }

  /** Save range + endpoint; create the CA on first save, (re)sign the CD node when its address changes. */
  async save({ cidr, publicHost }: { cidr: string; publicHost: string | null }): Promise<VpnView> {
    const range = parseCidr(cidr);
    const check = await runPreflight(cidr);
    if (!range || check.problem) throw new VpnSaveError('INVALID_RANGE', check);
    const normalized = formatCidr(range);
    const r = await row();
    if (normalized !== r.cidr && (await remoteBackendCount()) > 0) throw new VpnSaveError('RANGE_LOCKED', check);
    const ca = r.caCert && r.caKeyEnc ? { certPem: r.caCert, keyPem: decrypt(r.caKeyEnc)! } : await createCa({ name: CA_NAME, duration: CA_DURATION });
    const address = cdNodeAddress(range);
    const keepNode = r.nodeCert && r.nodeKeyEnc && r.nodeAddress === address && r.caCert === ca.certPem;
    const node = keepNode ? { certPem: r.nodeCert!, keyPem: decrypt(r.nodeKeyEnc!)! }
      : await signCert({ name: CD_NODE_NAME, address, groups: [CD_NODE_GROUP], duration: NODE_DURATION, ca });
    const [caMeta, nodeMeta] = await Promise.all([r.caExpiresAt ? null : certInfo(ca.certPem), keepNode ? null : certInfo(node.certPem)]);
    await prisma.vpnSettings.update({
      where: { id: ID },
      data: {
        cidr: normalized, publicHost: publicHost?.trim().toLowerCase() || null,
        ...(caMeta ? { caCert: ca.certPem, caKeyEnc: encrypt(ca.keyPem), caExpiresAt: caMeta.notAfter } : {}),
        ...(nodeMeta ? { nodeAddress: address, nodeCert: node.certPem, nodeKeyEnc: encrypt(node.keyPem), nodeExpiresAt: nodeMeta.notAfter } : {}),
      },
    });
    await writeNodeFiles(ca.certPem, node, r.blocklist ?? [], normalized);
    await applyConfig().catch((e) => console.error('[VPN] Could not signal the Nebula container:', (e as Error).message));
    console.log(`[VPN] Socle saved (range ${normalized}, CD node ${address}${caMeta ? ', new CA' : ''}).`);
    return this.getView();
  }

  /** Re-write the files from the database (incl. the blocklist) and signal Nebula — revocation, container recreated. */
  async reload(): Promise<VpnView> {
    const r = await row();
    if (!r.caCert || !r.nodeCert || !r.nodeKeyEnc) return this.getView();
    await writeNodeFiles(r.caCert, { certPem: r.nodeCert, keyPem: decrypt(r.nodeKeyEnc)! }, r.blocklist ?? [], r.cidr);
    await applyConfig();
    return this.getView();
  }

  /**
   * At start-up: bring the files on the volume in line with what THIS version generates (an
   * upgrade must not keep an older config — e.g. a firewall without the phase-2 rule, or no relay
   * config). Writes only what differs and signals Nebula only if its own files changed.
   */
  async syncOnStart(): Promise<string[]> {
    const r = await row();
    if (!r.caCert || !r.nodeCert || !r.nodeKeyEnc) return [];
    const written = await writeNodeFiles(r.caCert, { certPem: r.nodeCert, keyPem: decrypt(r.nodeKeyEnc)! }, r.blocklist ?? [], r.cidr);
    if (written.some((f) => f !== ENROLL_RELAY_FILE)) await applyConfig();
    if (written.length) console.log(`[VPN] Node files brought up to date at start-up: ${written.join(', ')}.`);
    return written;
  }
}

export default new VpnService();
