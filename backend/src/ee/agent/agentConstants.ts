// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Backend cert agent (lot 6) — constants. The agent channel is its OWN listener (mTLS, outbound from
 * the backend), apart from the VPN and from the UI's nginx: control and certificates keep flowing
 * when the VPN is down.
 */
import os from 'node:os';

/** The mTLS port agents dial (registration + WebSocket channel). */
export const agentPort = (): number => Number(process.env.AGENT_PORT || 4245);
/** DNS names the agents use to reach CD — the SANs of the channel's server certificate. */
export function agentServerNames(): string[] {
  const env = (process.env.AGENT_SERVER_NAMES ?? '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  const names = env.length ? env : [process.env.SERVER_HOST, 'traefik-manager-api', os.hostname(), 'localhost'];
  return [...new Set(names.filter((n): n is string => !!n && /^[a-z0-9.-]{1,253}$/i.test(n)))].sort();
}

export const REGISTRATION_TTL_MS = 15 * 60_000;
export const CLIENT_CERT_DAYS = 365;
export const SERVER_CERT_DAYS = 825;
export const CA_YEARS = 10;
/** An agent silent for longer is shown stale (it pings every 30 s). */
export const STALE_AFTER_MS = 90_000;
/** URI SAN of an agent's client certificate — its identity (the consumer id). */
export const agentUri = (consumerId: string) => `urn:centraldispatch:agent:${consumerId}`;
