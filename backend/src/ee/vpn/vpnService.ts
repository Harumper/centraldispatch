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
import { applyConfig, type ContainerState } from './vpnContainer.js';
import { stackUp, stackDown, stackState, StackError } from './vpnStack.js';
import { readHostRoutes } from './hostRoutes.js';
import { parseCidr, formatCidr, cdNodeAddress, overlaps, pendingPool, intToIp } from './cidr.js';
import { runPreflight, type PreflightResult } from './preflight.js';
import { suggestPublicHost, type ZoneSource } from './endpointZone.js';
import { VPN_CONFIG_DIR, DEFAULT_VPN_CIDR, CA_NAME, CA_DURATION, CD_NODE_NAME, CD_NODE_GROUP, NODE_DURATION, NEBULA_INTERFACE, ENROLL_PORT, ENROLL_RELAY_FILE, BROKER_PORT, listenPort, publicPort } from './vpnConstants.js';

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
  /** « VPN service » switch: CentralDispatch keeps the node + relay containers up (true) or removed (false). */
  serviceEnabled: boolean;
  /** The VPN node container, and the enrollment relay container. */
  container: ContainerState;
  relay: ContainerState;
  /** Why the last attempt to bring the stack up failed (null = none). */
  stackError: string | null;
  /** Lot E1: a container still created by an older version — working; replaced by the compose one at the next deployment. */
  stackLegacy: boolean;
  /** The host routing table shows nebula1 carrying the range (null = table not mounted). */
  interfaceUp: boolean | null;
  /** Remote backends (their machine's cert carries an address of the range). */
  remoteBackendCount: number;
  /** The range is frozen once a remote backend exists. */
  rangeLocked: boolean;
}

export class VpnSaveError extends Error {
  constructor(public code: 'INVALID_RANGE' | 'RANGE_LOCKED' | 'VPN_NOT_READY', public preflight?: PreflightResult) { super(code); }
}

/** The last failure to bring the stack up — shown in Settings until a later attempt succeeds. */
let stackError: string | null = null;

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

/**
 * The relay's config (enrollRelay.ts): listen on the CD node's VPN address — phase 2 for the pending
 * pool only; the cert broker (lot 4) for the enrolled machines' addresses only (above the CD node,
 * below the pending pool).
 */
function relayConfig(cidr: string): string {
  const range = parseCidr(cidr)!;
  const pool = pendingPool(range);
  const broker = { port: BROKER_PORT, machinesFirst: intToIp(range.network + 2), machinesLast: intToIp(pool.first - 1) };
  return `${JSON.stringify({ listenIp: intToIp(range.network + 1), port: ENROLL_PORT, pendingFirst: intToIp(pool.first), pendingLast: intToIp(pool.last), broker })}\n`;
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
    const [stack, up, suggested, remoteCount] = await Promise.all([
      stackState().catch(() => ({ node: 'absent' as const, relay: 'absent' as const, legacy: false })), interfaceUp(r.cidr), suggestPublicHost(hostHint), remoteBackendCount(),
    ]);
    return {
      cidr: r.cidr, publicHost: r.publicHost, suggestedHost: suggested?.host ?? null, suggestionSource: suggested?.source ?? null,
      hostAlternatives: suggested?.alternatives.filter((a) => a !== suggested.host) ?? [], initialized: !!(r.caCert && r.nodeCert),
      caExpiresAt: r.caExpiresAt, nodeAddress: r.nodeAddress, nodeExpiresAt: r.nodeExpiresAt,
      listenPort: listenPort(), publicPort: publicPort(),
      serviceEnabled: r.serviceEnabled, container: stack.node, relay: stack.relay, stackError, stackLegacy: stack.legacy, interfaceUp: up, remoteBackendCount: remoteCount, rangeLocked: remoteCount > 0,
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
        cidr: normalized, publicHost: publicHost?.trim().toLowerCase() || null, serviceEnabled: true,
        ...(caMeta ? { caCert: ca.certPem, caKeyEnc: encrypt(ca.keyPem), caExpiresAt: caMeta.notAfter } : {}),
        ...(nodeMeta ? { nodeAddress: address, nodeCert: node.certPem, nodeKeyEnc: encrypt(node.keyPem), nodeExpiresAt: nodeMeta.notAfter } : {}),
      },
    });
    await writeNodeFiles(ca.certPem, node, r.blocklist ?? [], normalized);
    await this.apply(true).catch(() => undefined); // saved anyway: the view carries stackError
    console.log(`[VPN] Socle saved (range ${normalized}, CD node ${address}${caMeta ? ', new CA' : ''}).`);
    return this.getView();
  }

  /** Re-write the files from the database (incl. the blocklist) and signal Nebula — revocation, container recreated. */
  async reload(): Promise<VpnView> {
    const r = await row();
    if (!r.caCert || !r.nodeCert || !r.nodeKeyEnc) return this.getView();
    await writeNodeFiles(r.caCert, { certPem: r.nodeCert, keyPem: decrypt(r.nodeKeyEnc)! }, r.blocklist ?? [], r.cidr);
    await this.apply(r.serviceEnabled).catch(() => undefined); // the view carries stackError
    return this.getView();
  }

  /** New files on disk: HUP a running stack, bring up one that should run but does not; never start a switched-off one. */
  private async apply(enabled: boolean): Promise<void> {
    if (!enabled) return;
    const s = await stackState();
    if (s.node === 'running' && s.relay === 'running') { await applyConfig(); return; }
    await this.up();
  }

  /** stackUp, remembering why it failed (shown in Settings) — never leaves a half stack behind. */
  private async up(): Promise<void> {
    try {
      await stackUp();
      stackError = null;
    } catch (e) {
      stackError = (e as Error).message;
      console.error('[VPN] Could not start the VPN stack:', stackError);
      if (!(e instanceof StackError && e.code === 'NOT_DECLARED')) await stackDown().catch(() => undefined);
      throw e;
    }
  }

  /** « Start the VPN service »: node files written FIRST (a config-less node crash-loops), then the containers. */
  async start(): Promise<VpnView> {
    const r = await row();
    if (!r.caCert || !r.nodeCert || !r.nodeKeyEnc) throw new VpnSaveError('VPN_NOT_READY');
    await writeNodeFiles(r.caCert, { certPem: r.nodeCert, keyPem: decrypt(r.nodeKeyEnc)! }, r.blocklist ?? [], r.cidr);
    await this.up();
    await prisma.vpnSettings.update({ where: { id: ID }, data: { serviceEnabled: true } });
    console.log('[VPN] VPN service started (node + enrollment relay).');
    return this.getView();
  }

  /** « Stop the VPN service »: both containers stopped (they stay declared); the setting remembers it. */
  async stop(): Promise<VpnView> {
    await stackDown();
    stackError = null;
    await prisma.vpnSettings.update({ where: { id: ID }, data: { serviceEnabled: false } });
    console.log('[VPN] VPN service stopped.');
    return this.getView();
  }

  /**
   * At start-up: bring the files on the volume in line with what THIS version generates (an
   * upgrade must not keep an older config — e.g. a firewall without the phase-2 rule, or no relay
   * config). Writes only what differs and signals Nebula only if its own files changed.
   */
  async syncOnStart(): Promise<string[]> {
    const r = await row();
    if (!r.caCert || !r.nodeCert || !r.nodeKeyEnc) { await stackDown().catch(() => undefined); return []; }
    const written = await writeNodeFiles(r.caCert, { certPem: r.nodeCert, keyPem: decrypt(r.nodeKeyEnc)! }, r.blocklist ?? [], r.cidr);
    if (written.length) console.log(`[VPN] Node files brought up to date at start-up: ${written.join(', ')}.`);
    // then the containers follow the setting (J5) — AFTER the files, so the node never starts config-less
    if (r.serviceEnabled) {
      const s = await stackState();
      if (s.node === 'running' && written.some((f) => f !== ENROLL_RELAY_FILE)) await applyConfig();
      await this.up().catch(() => undefined);
    } else await stackDown();
    return written;
  }
}

export default new VpnService();
