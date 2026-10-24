// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Docker guard (containment lot E3) — what a created container may be, derived (read only) from every spec CentralDispatch
 * builds: Traefik instances and their HA replicas (2000:2000, NET_BIND_SERVICE), the WAF and its pre-test (101), the
 * error pages (65534), the HA edge (99:<API gid>, NET_BIND_SERVICE), cd-certs (the API's uid; CHOWN / DAC_OVERRIDE /
 * FOWNER today — lot E5, journalled). Never: root, privileged, a device, host namespaces, `container:` sharing, a
 * weakened security profile, a sysctl, another runtime, a protected network, a mount outside mounts.ts.
 */
import type { GuardConfig } from './config.js';
import { mountReasons } from './mounts.js';

export const ALLOWED_CAPS: ReadonlySet<string> = new Set(['NET_BIND_SERVICE']);
const CERT_MANAGER_LABEL = 'centraldispatch.certmanager';
const SAFE_SECURITY_OPTS = new Set(['no-new-privileges', 'no-new-privileges:true']);
const NAMESPACE_MODES = ['PidMode', 'IpcMode', 'UsernsMode', 'UTSMode', 'CgroupnsMode'] as const;

interface HostConfig {
  Privileged?: boolean; CapAdd?: string[] | null; Devices?: unknown[] | null; DeviceRequests?: unknown[] | null; DeviceCgroupRules?: string[] | null;
  NetworkMode?: string; SecurityOpt?: string[] | null; Sysctls?: Record<string, string> | null; Runtime?: string; CgroupParent?: string;
  Binds?: string[] | null; Mounts?: Array<{ Type?: string; Source?: string }> | null; VolumesFrom?: string[] | null;
  PidMode?: string; IpcMode?: string; UsernsMode?: string; UTSMode?: string; CgroupnsMode?: string;
}
export interface CreateBody { User?: string; Labels?: Record<string, string>; HostConfig?: HostConfig; NetworkingConfig?: { EndpointsConfig?: Record<string, unknown> } }

/** A non-root numeric `uid[:gid]` — an empty User runs the image's own (often root). */
export function userReason(user: string | undefined): string | null {
  if (!user) return 'User missing (the image default may be root)';
  const m = /^(\d+)(?::(\d+))?$/.exec(user);
  if (!m) return `User not numeric: ${user}`;
  return m[1] === '0' ? 'User is root (uid 0)' : null;
}

const sharesHost = (mode: string | undefined) => !!mode && (mode === 'host' || mode.startsWith('container:') || mode.startsWith('service:'));

function networkReasons(b: CreateBody, cfg: GuardConfig, certManager: boolean): string[] {
  const reasons: string[] = [];
  const mode = b.HostConfig?.NetworkMode;
  if (sharesHost(mode)) reasons.push(`NetworkMode refused: ${mode}`);
  for (const net of [mode, ...Object.keys(b.NetworkingConfig?.EndpointsConfig ?? {})]) {
    if (!net) continue;
    if (cfg.protectedNetworks.has(net)) reasons.push(`protected network refused: ${net}`);
    if (net === cfg.dataNetwork && !certManager) reasons.push(`database network reserved to cd-certs: ${net}`);
  }
  return reasons;
}

function hostReasons(h: HostConfig): string[] {
  const reasons: string[] = [];
  if (h.Privileged) reasons.push('Privileged refused');
  const caps = (h.CapAdd ?? []).filter((c) => !ALLOWED_CAPS.has(c.replace(/^CAP_/, '')));
  if (caps.length) reasons.push(`CapAdd beyond NET_BIND_SERVICE: ${caps.join(', ')}`);
  if (h.Devices?.length || h.DeviceRequests?.length || h.DeviceCgroupRules?.length) reasons.push('devices refused');
  for (const k of NAMESPACE_MODES) if (sharesHost(h[k])) reasons.push(`${k} refused: ${h[k]}`);
  const weak = (h.SecurityOpt ?? []).filter((o) => !SAFE_SECURITY_OPTS.has(o));
  if (weak.length) reasons.push(`SecurityOpt refused: ${weak.join(', ')}`);
  if (h.Sysctls && Object.keys(h.Sysctls).length) reasons.push('Sysctls refused');
  if (h.Runtime && h.Runtime !== 'runc') reasons.push(`Runtime refused: ${h.Runtime}`);
  if (h.CgroupParent) reasons.push('CgroupParent refused');
  return reasons;
}

export async function createReasons(b: CreateBody, cfg: GuardConfig): Promise<string[]> {
  const certManager = !!b.Labels?.[CERT_MANAGER_LABEL];
  const devCertManager = cfg.dev && certManager;
  const h = b.HostConfig ?? {};
  const user = devCertManager && (!b.User || b.User === '0' || b.User.startsWith('0:')) ? null : userReason(b.User);
  return [
    ...(user ? [user] : []),
    ...hostReasons(h),
    ...networkReasons(b, cfg, certManager),
    ...(await mountReasons(h, { cfg, devCertManager })),
  ];
}
