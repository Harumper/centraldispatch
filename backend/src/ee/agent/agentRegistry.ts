// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Backend cert agent (lot 6) — the live channels, by consumer id (one per agent: a reconnecting agent
 * replaces its previous socket). Used to push a new desired config, and to cut a revoked agent.
 */
import type { WebSocket } from 'ws';
import { desiredConfig } from './deploymentService.js';
import { STALE_AFTER_MS } from './agentConstants.js';

const live = new Map<string, WebSocket>();

export function attach(consumerId: string, ws: WebSocket): void {
  const previous = live.get(consumerId);
  if (previous && previous !== ws) previous.close(4000, 'replaced by a new connection');
  live.set(consumerId, ws);
  ws.on('close', () => { if (live.get(consumerId) === ws) live.delete(consumerId); });
}

export const isOnline = (consumerId: string): boolean => live.has(consumerId);

/** Send one frame to a connected agent; false when it is offline. */
export function send(consumerId: string, frame: Record<string, unknown>): boolean {
  const ws = live.get(consumerId);
  if (!ws) return false;
  ws.send(JSON.stringify(frame));
  return true;
}

/** Send the current desired config to the agent, if connected. */
export async function pushConfig(consumerId: string): Promise<boolean> {
  const ws = live.get(consumerId);
  if (!ws) return false;
  ws.send(JSON.stringify(await desiredConfig(consumerId)));
  return true;
}

/** Revocation: the channel closes at once (its certificate no longer opens a new one). */
export function cut(consumerId: string, reason = 'revoked'): void {
  live.get(consumerId)?.close(4001, reason);
  live.delete(consumerId);
}

/** Health of an agent as the UI shows it: online and recently heard of, no failing deployment, no failed update. */
export function agentHealth(a: { id: string; revokedAt: Date | null; lastUsedAt: Date | null; agentUpdateError?: string | null }, deployments: Array<{ lastError: string | null }>): 'revoked' | 'offline' | 'degraded' | 'healthy' {
  if (a.revokedAt) return 'revoked';
  if (!isOnline(a.id) || !a.lastUsedAt || Date.now() - a.lastUsedAt.getTime() > STALE_AFTER_MS) return 'offline';
  return deployments.some((d) => d.lastError) || a.agentUpdateError ? 'degraded' : 'healthy';
}
