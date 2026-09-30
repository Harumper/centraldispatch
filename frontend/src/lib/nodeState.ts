/**
 * Canvas Lot 1 — pure state derivations for the nodes, from data the canvas already
 * receives (WAF runtime query, backend reachability sweep B3, domain certMode).
 */
import type { WafStatusData } from '../hooks/useWafStatus';
import type { CertMode } from '../types/models';

export type WafRuntime = 'running' | 'stopped' | 'missing' | 'error' | 'toDeploy' | 'loading';

/** Same reading as useWafSummary: never "running" from the container name alone. */
export function wafRuntime(q: { data?: WafStatusData; isError?: boolean; isLoading?: boolean }): WafRuntime {
  if (q.isError) return 'error';
  if (!q.data) return q.isLoading ? 'loading' : 'toDeploy';
  if (q.data.status === 'RUNNING') return 'running';
  if (q.data.status === 'STOPPED') return 'stopped';
  if (q.data.status === 'NOT_FOUND') return 'missing';
  return 'toDeploy';
}

export const WAF_RUNTIME_LABEL: Record<WafRuntime, string> = {
  running: 'Running', stopped: 'Stopped', missing: 'Container missing', error: 'Status unavailable', toDeploy: 'Not deployed', loading: 'Checking…',
};

/** Degraded = the WAF is wanted but not serving (stopped / missing / status error). */
export function isWafDegraded(r: WafRuntime): boolean {
  return r === 'stopped' || r === 'missing' || r === 'error';
}

export interface BackendReach { host?: string; reachable?: boolean; lastError?: string | null }

/** Backends the 5-min sweep (B3) could not reach; `reachable` undefined (never checked) is not a failure. */
export function unreachableBackends(backends: Array<{ backend?: BackendReach | null }>): BackendReach[] {
  return backends.map(b => b.backend).filter((b): b is BackendReach => !!b && b.reachable === false);
}

export const CERT_MODE_LABEL: Record<CertMode, string> = { DNS_WILDCARD: 'wildcard', HTTP_PER_HOST: 'per-host' };

/** SSL badge text: certificate type + how it is obtained (A1 certMode). */
export function sslBadgeText(certificateType: string, certMode?: CertMode | null): string | null {
  if (certificateType !== 'LETSENCRYPT') return null;
  return certMode ? `SSL · ${CERT_MODE_LABEL[certMode]}` : 'SSL';
}
