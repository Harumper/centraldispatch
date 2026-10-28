// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial
/**
 * Backend cert agent (lot 6) — the live channels, by consumer id (one per agent: a reconnecting agent
 * replaces its previous socket). Used to push a new desired config, and to cut a revoked agent.
 */
import type { WebSocket } from 'ws';
import { desiredConfig } from './deploymentService.js';
import { STALE_AFTER_MS } from './agentConstants.js';
import type { SealRecipient } from './agentSeal.js';

/** A live channel, with the sealing half of ITS client certificate (lot E1: the CENTRAL key push is sealed to it). */
const live = new Map<string, { ws: WebSocket; seal: SealRecipient | null }>();

export function attach(consumerId: string, ws: WebSocket, seal: SealRecipient | null = null): void {
  const previous = live.get(consumerId)?.ws;
  if (previous && previous !== ws) previous.close(4000, 'replaced by a new connection');
  live.set(consumerId, { ws, seal });
  ws.on('close', () => { if (live.get(consumerId)?.ws === ws) live.delete(consumerId); });
}

export const isOnline = (consumerId: string): boolean => live.has(consumerId);

/** The key a push to this agent is sealed to — its current connection's; null when offline or none usable. */
export const sealRecipient = (consumerId: string): SealRecipient | null => live.get(consumerId)?.seal ?? null;

/** Send one frame to a connected agent; false when it is offline. */
export function send(consumerId: string, frame: Record<string, unknown>): boolean {
  const ws = live.get(consumerId)?.ws;
  if (!ws) return false;
  ws.send(JSON.stringify(frame));
  return true;
}

/** Send the current desired config to the agent, if connected. */
export async function pushConfig(consumerId: string): Promise<boolean> {
  const ws = live.get(consumerId)?.ws;
  if (!ws) return false;
  ws.send(JSON.stringify(await desiredConfig(consumerId)));
  return true;
}

/** Revocation: the channel closes at once (its certificate no longer opens a new one). */
export function cut(consumerId: string, reason = 'revoked'): void {
  live.get(consumerId)?.ws.close(4001, reason);
  live.delete(consumerId);
}

/** Health of an agent as the UI shows it: online and recently heard of, no failing deployment, no failed update. */
export function agentHealth(a: { id: string; revokedAt: Date | null; lastUsedAt: Date | null; agentUpdateError?: string | null }, deployments: Array<{ lastError: string | null }>): 'revoked' | 'offline' | 'degraded' | 'healthy' {
  if (a.revokedAt) return 'revoked';
  if (!isOnline(a.id) || !a.lastUsedAt || Date.now() - a.lastUsedAt.getTime() > STALE_AFTER_MS) return 'offline';
  return deployments.some((d) => d.lastError) || a.agentUpdateError ? 'degraded' : 'healthy';
}
